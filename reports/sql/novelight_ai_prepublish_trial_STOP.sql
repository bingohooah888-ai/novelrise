-- Always safe after real billing: disarm this trial, preserve all evidence.
begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
select pg_advisory_xact_lock(471927,20261027);
create or replace function public.novelight_ai_trial_scope() returns jsonb language sql security invoker set search_path='' as $$select null::jsonb$$;
drop table if exists novelight_ai_session_private.owner_trial_start;
update public.novelight_ai_runtime_settings set enabled=false,user_day_cap_micros=0,user_month_cap_micros=0,global_day_cap_micros=0,global_month_cap_micros=0 where singleton=1;
commit;
