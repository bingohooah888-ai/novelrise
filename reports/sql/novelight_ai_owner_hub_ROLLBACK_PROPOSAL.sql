-- Staging only. Existing one-shot scope must be OFF throughout the change.
begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
select pg_advisory_xact_lock(471927,20261027);
do $check$
begin
  perform 1 from public.novelight_ai_runtime_settings where singleton=1 for update;
  if public.novelight_ai_trial_scope() is not null
    or not exists (select 1 from public.novelight_ai_runtime_settings where singleton=1
      and not enabled and greatest(user_day_cap_micros,user_month_cap_micros,global_day_cap_micros,global_month_cap_micros)=0)
    or not exists (select 1 from public.novelight_ai_usage_requests where id='e7a12451-34a6-427d-bfb2-89fcffd8dd5d'
      and actor_id='5ba99840-d3e9-4761-8986-9d33b13b79a3' and work_id=5991
      and feature_key='prepublish-check' and request_hash='95a639a4cc3e594970e234ee9e54f9b067b7d9990694d3438030da06efc7bd2b'
      and ceiling_micros=250000000 and charged_micros=0 and status='reserved'
      and dispatch_claimed and trial_receipt is null and settled_at is null for share)
    or not exists (select 1 from pg_index i where i.indrelid='public.novelight_ai_usage_requests'::regclass and i.indisunique and i.indisvalid and i.indpred is null and pg_get_indexdef(i.indexrelid) like '%(actor_id, request_hash)')
  then raise exception 'Stopped isolated trial with exact carry required'; end if;
end $check$;
do $guard$
begin
 if not exists(select 1 from pg_proc where oid='public.novelight_ai_trial_allowed(uuid,text,bigint,text,bigint)'::regprocedure
     and not prosecdef and has_function_privilege('service_role',oid,'execute')
     and not has_function_privilege('authenticated',oid,'execute')
     and not has_function_privilege('anon',oid,'execute')
     and md5(prosrc)='1cdbeab58f3dd8623ed165d770593b27')
    or exists(select 1 from public.novelight_ai_usage_requests where status='reserved' and id<>'e7a12451-34a6-427d-bfb2-89fcffd8dd5d')
 then raise exception 'Trial definition or pending ledger changed';end if;
end $guard$;
do $$ begin
 if not exists(select 1 from pg_proc where oid='public.novelight_author_reader_cohorts(text,integer)'::regprocedure and md5(prosrc)='9f2a410b18ebed8a9af0a132bd4fe8ea') then raise exception 'Cohort definition changed'; end if;
end $$;
drop function public.novelight_author_reader_cohorts(text,integer);
create or replace function public.novelight_ai_trial_allowed(p_actor_id uuid,p_feature_key text,p_work_id bigint,p_request_hash text,p_ceiling_micros bigint)
returns boolean language plpgsql security invoker set search_path='' as $$
declare s jsonb;
begin
 if current_user<>'service_role' then return false; end if;
 s:=public.novelight_ai_trial_scope();
 return coalesce(s is not null and s->>'actor_id'=p_actor_id::text and p_feature_key='prepublish-check'
 and p_work_id=7072 and (s->>'work_id')::bigint=p_work_id and s->>'request_hash'=p_request_hash
 -- All historical charges, not just this month. Exclude the exact current
 -- reservation only when rechecking it; always add its full ceiling below.
 and encode(sha256(convert_to(p_actor_id::text,'UTF8')),'hex')='d67f8174e98f0df7e13e2341d3a40e24bd782f65acff77ae25f73686f960dccd'
 and s->>'target'='local-prepublish-v1' and (s->>'episode_id')::bigint=9324
 -- This owner gets one attempt for this draft, even across grant rotation.
 -- Only the same in-flight reservation can pass the claim/dispatch recheck.
 and not exists(select 1 from public.novelight_ai_usage_requests
    where actor_id=p_actor_id and work_id=7072 and feature_key='prepublish-check'
    and (request_hash=p_request_hash and status='reserved') is not true)
 and p_request_hash<>'95a639a4cc3e594970e234ee9e54f9b067b7d9990694d3438030da06efc7bd2b'
 and p_ceiling_micros=250000000
 and exists(select 1 from public.novelight_ai_usage_requests where id='e7a12451-34a6-427d-bfb2-89fcffd8dd5d'
      and actor_id='5ba99840-d3e9-4761-8986-9d33b13b79a3' and work_id=5991
      and feature_key='prepublish-check' and request_hash='95a639a4cc3e594970e234ee9e54f9b067b7d9990694d3438030da06efc7bd2b'
      and ceiling_micros=250000000 and charged_micros=0 and status='reserved'
      and dispatch_claimed and trial_receipt is null and settled_at is null)
 and not exists(select 1 from public.novelight_ai_usage_requests
    where status='reserved' and id<>'e7a12451-34a6-427d-bfb2-89fcffd8dd5d'
    and (actor_id=p_actor_id and request_hash=p_request_hash and work_id=7072
         and feature_key='prepublish-check' and ceiling_micros=250000000
         and charged_micros=0 and trial_receipt is null) is not true)
 and (select coalesce(sum(case when status='reserved' then ceiling_micros else charged_micros end),0)
    from public.novelight_ai_usage_requests
    where not (status='reserved' and actor_id=p_actor_id and request_hash=p_request_hash))
    + 250000000 <= 588886259
 and p_request_hash ~ '^[a-f0-9]{64}$'
 and (s->>'cap_micros')::bigint between p_ceiling_micros and 250000000
 and (s->>'issued_at')::timestamptz<=clock_timestamp() and (s->>'expires_at')::timestamptz>clock_timestamp()
 and (s->>'expires_at')::timestamptz-(s->>'issued_at')::timestamptz between interval '1 second' and interval '10 minutes'
 -- Ownership/session are verified by the existing JWT/RLS Reader at the host.
 -- This service-only budget boundary consumes an exact pre-approved identity;
 -- it must not acquire business-table RLS bypass or extra grants.
 and (select count(*)=1 and bool_and(not enabled and user_day_cap_micros=0 and user_month_cap_micros=0 and global_day_cap_micros=0 and global_month_cap_micros=0) from public.novelight_ai_runtime_settings),false);
exception when others then return false;
end $$;
commit;
