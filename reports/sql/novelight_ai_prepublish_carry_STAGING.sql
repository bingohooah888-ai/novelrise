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
create or replace function public.novelight_ai_trial_allowed(p_actor_id uuid,p_feature_key text,p_work_id bigint,p_request_hash text,p_ceiling_micros bigint)
returns boolean language plpgsql security invoker set search_path='' as $$
declare s jsonb;
begin
 if current_user<>'service_role' then return false; end if;
 s:=public.novelight_ai_trial_scope();
 return coalesce(s is not null and s->>'actor_id'=p_actor_id::text and p_feature_key='prepublish-check'
 and p_work_id=5991 and (s->>'work_id')::bigint=p_work_id and s->>'request_hash'=p_request_hash
 -- All historical charges, not just this month. Exclude the exact current
 -- reservation only when rechecking it; always add its full ceiling below.
 and p_actor_id='5ba99840-d3e9-4761-8986-9d33b13b79a3'
 and p_request_hash<>'95a639a4cc3e594970e234ee9e54f9b067b7d9990694d3438030da06efc7bd2b'
 and p_ceiling_micros=250000000
 and exists(select 1 from public.novelight_ai_usage_requests where id='e7a12451-34a6-427d-bfb2-89fcffd8dd5d'
      and actor_id='5ba99840-d3e9-4761-8986-9d33b13b79a3' and work_id=5991
      and feature_key='prepublish-check' and request_hash='95a639a4cc3e594970e234ee9e54f9b067b7d9990694d3438030da06efc7bd2b'
      and ceiling_micros=250000000 and charged_micros=0 and status='reserved'
      and dispatch_claimed and trial_receipt is null and settled_at is null)
 and not exists(select 1 from public.novelight_ai_usage_requests
    where status='reserved' and id<>'e7a12451-34a6-427d-bfb2-89fcffd8dd5d'
    and (actor_id=p_actor_id and request_hash=p_request_hash and work_id=5991
         and feature_key='prepublish-check' and ceiling_micros=250000000
         and charged_micros=0 and trial_receipt is null) is not true)
 and (select coalesce(sum(case when status='reserved' then ceiling_micros else charged_micros end),0)
    from public.novelight_ai_usage_requests
    where not (status='reserved' and actor_id=p_actor_id and request_hash=p_request_hash))
    + 250000000 <= 588886259
 and p_request_hash ~ '^[a-f0-9]{64}$'
 and (s->>'cap_micros')::bigint between p_ceiling_micros and 250000000
 and (s->>'issued_at')::timestamptz<=clock_timestamp() and (s->>'expires_at')::timestamptz>clock_timestamp()
 and (s->>'expires_at')::timestamptz-(s->>'issued_at')::timestamptz between interval '1 second' and interval '1 hour'
 -- Ownership/session are verified by the existing JWT/RLS Reader at the host.
 -- This service-only budget boundary consumes an exact pre-approved identity;
 -- it must not acquire business-table RLS bypass or extra grants.
 and (select count(*)=1 and bool_and(not enabled and user_day_cap_micros=0 and user_month_cap_micros=0 and global_day_cap_micros=0 and global_month_cap_micros=0) from public.novelight_ai_runtime_settings),false);
exception when others then return false;
end $$;
create or replace function public.novelight_ai_reserve_trial(p_actor_id uuid,p_feature_key text,p_work_id bigint,p_ceiling_micros bigint,p_request_hash text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare v_id uuid;
begin
 if current_user<>'service_role' then raise exception using errcode='42501',message='Service required'; end if;
 perform pg_advisory_xact_lock(471927,20261027);
 perform 1 from public.novelight_ai_runtime_settings where singleton=1 for update;
 perform 1 from public.novelight_ai_usage_requests where id='e7a12451-34a6-427d-bfb2-89fcffd8dd5d' for share;
 if not public.novelight_ai_trial_allowed(p_actor_id,p_feature_key,p_work_id,p_request_hash,p_ceiling_micros)
 or exists(select 1 from public.novelight_ai_usage_requests where (actor_id=p_actor_id and request_hash=p_request_hash) or (status='reserved' and id<>'e7a12451-34a6-427d-bfb2-89fcffd8dd5d')) then return null; end if;
 insert into public.novelight_ai_usage_requests(actor_id,work_id,feature_key,request_hash,requested_jst_day,ceiling_micros)
 values(p_actor_id,p_work_id,p_feature_key,p_request_hash,(timezone('Asia/Tokyo',now()))::date,p_ceiling_micros) returning id into v_id;
 return v_id;
end $$;
create or replace function public.novelight_ai_claim_trial(p_reservation_id uuid,p_actor_id uuid,p_feature_key text,p_work_id bigint,p_request_hash text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare r public.novelight_ai_usage_requests%rowtype; v_id uuid;
begin
 if current_user<>'service_role' then raise exception using errcode='42501',message='Service required'; end if;
 perform pg_advisory_xact_lock(471927,20261027);
 perform 1 from public.novelight_ai_runtime_settings where singleton=1 for update;
 perform 1 from public.novelight_ai_usage_requests where id='e7a12451-34a6-427d-bfb2-89fcffd8dd5d' for share;
 select * into r from public.novelight_ai_usage_requests where id=p_reservation_id for update;
 if not found or not public.novelight_ai_trial_allowed(p_actor_id,p_feature_key,p_work_id,p_request_hash,r.ceiling_micros)
 or exists(select 1 from public.novelight_ai_usage_requests where status='reserved' and id not in (p_reservation_id,'e7a12451-34a6-427d-bfb2-89fcffd8dd5d')) then return false; end if;
 update public.novelight_ai_usage_requests set dispatch_claimed=true
 where id=p_reservation_id and actor_id=p_actor_id and work_id=p_work_id and feature_key=p_feature_key and request_hash=p_request_hash and status='reserved' and not dispatch_claimed returning id into v_id;
 return v_id is not null;
end $$;
commit;
