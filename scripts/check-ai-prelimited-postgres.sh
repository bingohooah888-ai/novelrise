#!/usr/bin/env bash
set -euo pipefail
# Existing CI service only. No hosted DB, new service, credentials or real AI.
[[ "${CI:-}" == true ]] || { echo 'CI disposable PostgreSQL required' >&2; exit 1; }
[[ "${PGHOST:-127.0.0.1}" == 127.0.0.1 && "${NOVELIGHT_REPLAY_DB:-novelight_migration_replay}" == novelight_migration_replay ]] || exit 1
export PGCONNECT_TIMEOUT=3
export PGOPTIONS='-c statement_timeout=15000 -c lock_timeout=2000'
DB=(psql -X -q -h 127.0.0.1 -U "${PGUSER:-postgres}" -d novelight_migration_replay -v ON_ERROR_STOP=1)
"${DB[@]}" -f reports/sql/novelight_ai_prelimited_runtime_PROPOSAL.sql
"${DB[@]}" -f tests/rls/ai-prelimited-runtime.sql
# Persist only synthetic replay rows to test two real connections / worker exit.
# Refuse to delete any pre-existing row or ledger history.
"${DB[@]}" <<'SQL'
do $$ begin
 if exists(select 1 from public.novelight_ai_usage_requests)
   or exists(select 1 from auth.users where id='77777777-7777-4777-8777-777777777773')
 then raise exception 'Replay fixture already exists'; end if;
end $$;
insert into auth.users(id,email) values('77777777-7777-4777-8777-777777777773','minimum-ai-race@example.invalid');
update public.novelight_ai_runtime_settings set enabled=true,user_day_cap_micros=100,user_month_cap_micros=100,
 global_day_cap_micros=100,global_month_cap_micros=100 where singleton=1;
SQL
for key in e f; do
  "${DB[@]}" >/dev/null <<SQL &
set role service_role;
select public.novelight_ai_claim_dispatch(
 public.novelight_ai_reserve_usage('77777777-7777-4777-8777-777777777773','prepublish-check',null,40,repeat('$key',64)),
 '77777777-7777-4777-8777-777777777773','prepublish-check',null,repeat('$key',64));
SQL
  if [[ "$key" == e ]]; then first=$!; else second=$!; fi
done
wait "$first"
wait "$second"
"${DB[@]}" <<'SQL'
do $$ begin
 if (select count(*) from public.novelight_ai_usage_requests)<>2
   or (select count(*) from public.novelight_ai_usage_requests where dispatch_claimed)<>1
 then raise exception 'Concurrent global claim invariant failed'; end if;
end $$;
-- Workers have exited. Unknown dispatch remains durably blocking.
set role service_role;
do $$ declare pending record; begin
 select * into pending from public.novelight_ai_usage_requests where not dispatch_claimed;
 if public.novelight_ai_claim_dispatch(pending.id,pending.actor_id,pending.feature_key,pending.work_id,pending.request_hash)
 then raise exception 'Worker exit released unknown dispatch'; end if;
end $$;
reset role;
update public.novelight_ai_runtime_settings set enabled=false,user_day_cap_micros=0,user_month_cap_micros=0,
 global_day_cap_micros=0,global_month_cap_micros=0 where singleton=1;
-- These are known synthetic financial rows, never real billing history.
delete from public.novelight_ai_usage_requests where actor_id='77777777-7777-4777-8777-777777777773' and request_hash in(repeat('e',64),repeat('f',64));
delete from auth.users where id='77777777-7777-4777-8777-777777777773';
SQL
"${DB[@]}" -f reports/sql/novelight_ai_prelimited_runtime_ROLLBACK_PROPOSAL.sql
# Compile the aggregate proposal against the real replay schema; no user data.
"${DB[@]}" -f reports/sql/novelight_ai_reader_cohorts_PROPOSAL.sql
"${DB[@]}" <<'SQL'
do $$ begin
 if has_function_privilege('anon','public.novelight_author_reader_cohorts(text,integer)','EXECUTE')
   or has_function_privilege('service_role','public.novelight_author_reader_cohorts(text,integer)','EXECUTE')
   or not has_function_privilege('authenticated','public.novelight_author_reader_cohorts(text,integer)','EXECUTE')
 then raise exception 'Cohort role boundary failed'; end if;
end $$;
set role authenticated;
do $$ begin
 begin
  perform public.novelight_author_reader_cohorts('1',30);
  raise exception 'Unauthenticated cohort call admitted';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
drop function public.novelight_author_reader_cohorts(text,integer);
do $$ begin
 if exists(select 1 from public.novelight_ai_usage_requests)
   or exists(select 1 from public.novelight_ai_runtime_settings where enabled or user_day_cap_micros<>0 or user_month_cap_micros<>0 or global_day_cap_micros<>0 or global_month_cap_micros<>0)
   or exists(select 1 from auth.users where id in('77777777-7777-4777-8777-777777777771','77777777-7777-4777-8777-777777777772','77777777-7777-4777-8777-777777777773'))
 then raise exception 'Disposable AI candidate cleanup failed'; end if;
end $$;
SQL
