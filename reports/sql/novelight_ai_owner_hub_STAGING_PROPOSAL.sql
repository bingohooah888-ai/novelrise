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
     and md5(prosrc)='023f7d8c92df3df0038fa48e2347c7dd')
    or exists(select 1 from public.novelight_ai_usage_requests where status='reserved' and id<>'e7a12451-34a6-427d-bfb2-89fcffd8dd5d')
 then raise exception 'Trial definition or pending ledger changed';end if;
end $guard$;
create or replace function public.novelight_ai_trial_allowed(p_actor_id uuid,p_feature_key text,p_work_id bigint,p_request_hash text,p_ceiling_micros bigint)
returns boolean language plpgsql security invoker set search_path='' as $$
declare s jsonb; spent bigint; booked bigint; prior_count integer; baseline_count integer;
begin
 if current_user<>'service_role' then return false; end if;
 s:=public.novelight_ai_trial_scope();
 if s is null then return false; end if;
 -- Existing reserve and claim RPCs take the same advisory lock. Closed attempts
 -- stay consumed even if the operation ID or the next approval changes.
 if p_feature_key not in ('work-analysis','novel-bible','character-consistency','timeline-foreshadowing',
   'writing-assistant','promotion-assistant','virtual-beta-reader','thumbnail-coordinator',
   'title-synopsis-ab','publishing-preparation') then return false; end if;
 select count(*),coalesce(sum(case when status='reserved' then ceiling_micros else charged_micros end),0)
 into baseline_count,booked from public.novelight_ai_usage_requests
 where actor_id is distinct from p_actor_id or feature_key='prepublish-check';
 if baseline_count<>72 or booked<>292350471 or not exists(
   select 1 from public.novelight_ai_usage_requests where actor_id=p_actor_id and work_id=7072
   and feature_key='prepublish-check' and status='settled' and dispatch_claimed and charged_micros=167300
   and trial_receipt->>'outcome'='terminal_receipt') then return false; end if;
 select count(*),coalesce(sum(ceil(charged_micros::numeric*1000/231)),0)
 into prior_count,spent from public.novelight_ai_usage_requests where actor_id=p_actor_id
 and feature_key<>'prepublish-check' and status='settled';
 if prior_count>=10 or spent<0 or spent+515211000>864711200
 or exists(select 1 from public.novelight_ai_usage_requests where actor_id=p_actor_id
   group by feature_key having count(*)>1)
 or exists(select 1 from public.novelight_ai_usage_requests where actor_id=p_actor_id
   and (work_id=7072 and ceiling_micros=250000000 and
   ((status='reserved' and request_hash=p_request_hash and feature_key=p_feature_key)
   or (status='settled' and settled_at is not null and dispatch_claimed
     and trial_receipt->>'outcome'='terminal_receipt' and trial_receipt->>'model'='gpt-5.6-luna'
     and trial_receipt->>'serviceTier'='default'
     and (trial_receipt->>'inputTokens')::integer between 0 and 922000
     and (trial_receipt->>'outputTokens')::integer between 0 and 4096
     and charged_micros=ceil(((trial_receipt->>'inputTokens')::numeric*254100000+
       (trial_receipt->>'outputTokens')::numeric*457380000)/1000000)))) is not true)
 then return false; end if;
 return coalesce(s is not null and s->>'actor_id'=p_actor_id::text and s->>'feature_key'=p_feature_key
 and (s->>'prior_nano_usd')::bigint=631271700+spent
 and (s->>'remaining_nano_usd')::bigint=864711200-spent
 and s->>'sha' ~ '^[0-9a-f]{40}$'
 and s->>'model'='gpt-5.6-luna'
 and s->>'provider_prerequisites_verified'='true'
 and (s->>'usage_checked_at')::timestamptz between clock_timestamp()-interval '10 minutes' and clock_timestamp()
 and public.novelight_ai_session_exists((s->>'session_id')::uuid,p_actor_id)
 and p_request_hash=encode(sha256(convert_to('{"actorId":"'||p_actor_id::text||'","operationId":"'||(s->>'operation_id')::uuid::text||'"}','UTF8')),'hex')
 and p_work_id=7072 and (s->>'work_id')::bigint=p_work_id and s->>'request_hash'=p_request_hash
 -- All historical charges, not just this month. Exclude the exact current
 -- reservation only when rechecking it; always add its full ceiling below.
 and encode(sha256(convert_to(p_actor_id::text,'UTF8')),'hex')='d67f8174e98f0df7e13e2341d3a40e24bd782f65acff77ae25f73686f960dccd'
 and s->>'target'='local-owner-text-v1' and (s->>'episode_id')::bigint=9324
 -- This owner gets one attempt for this draft, even across grant rotation.
 -- Only the same in-flight reservation can pass the claim/dispatch recheck.
 and not exists(select 1 from public.novelight_ai_usage_requests
    where actor_id=p_actor_id and feature_key=p_feature_key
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
         and feature_key=p_feature_key and ceiling_micros=250000000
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
do $$ begin
  if pg_catalog.to_regprocedure('public.novelight_author_reader_cohorts(text,integer)') is not null then
    raise exception 'Existing cohort RPC must not be overwritten'; end if;
end $$;
create or replace function public.novelight_author_reader_cohorts(
  p_novel_id text, p_days integer default 30
) returns table(novel_id text, days integer, cohort_group text, started bigint, continued bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_start timestamptz := now() - pg_catalog.make_interval(days => p_days);
begin
  if v_uid is null or pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(v_uid::text,'UTF8')),'hex') <> 'd67f8174e98f0df7e13e2341d3a40e24bd782f65acff77ae25f73686f960dccd' or p_days not in (7,30,90) or p_days is null
    or not exists(select 1 from public.novels n where n.id::text=p_novel_id and n.user_id=v_uid and n.status='published')
    or not exists(select 1 from public.profiles p where p.id=v_uid and p.plan in('standard','premium'))
  then raise exception using errcode='42501', message='Author cohort access unavailable'; end if;
  -- Do not infer historical episode positions from today's edited metadata.
  if exists(select 1 from public.novel_exposure_conversions c
    where c.author_id_snapshot=v_uid and c.novel_id_snapshot=p_novel_id
      and c.event_type='episode_read_10s'
      and (c.episode_number_snapshot is null or nullif(c.viewer_key_snapshot,'') is null))
  then raise exception using errcode='22023', message='Cohort evidence incomplete'; end if;
  return query
  with reads as materialized (
    select c.viewer_key_snapshot as viewer,c.episode_number_snapshot as number,c.converted_at as at
    from public.novel_exposure_conversions c
    where c.author_id_snapshot=v_uid and c.novel_id_snapshot=p_novel_id
      and c.event_type='episode_read_10s' and c.converted_at < now()
  ), anchors as (
    select r.viewer,min(r.at) filter(where r.number=1) as first_ever,
      min(r.at) filter(where r.number=1 and r.at>=v_start) as first_in_window
    from reads r group by r.viewer
  ), cohorts as (
    select a.viewer,case when a.first_ever<v_start then 'returning_to_work' else 'new_to_work' end as label,
      exists(select 1 from reads r where r.viewer=a.viewer and r.number=2 and r.at>a.first_in_window) as did_continue
    from anchors a where a.first_in_window is not null
  ), counts as (
    select g.label,count(c.viewer) as starts,count(c.viewer) filter(where c.did_continue) as continuations
    from (values ('new_to_work'::text),('returning_to_work'::text)) g(label)
    left join cohorts c on c.label=g.label group by g.label
  ), permitted as (
    select pg_catalog.bool_and(starts>=50 and continuations>=10 and starts-continuations>=10) as safe from counts
  )
  select p_novel_id,p_days,c.label,
    case when p.safe then c.starts else 0 end,
    case when p.safe then c.continuations else 0 end
  from counts c cross join permitted p;
end $$;
revoke all on function public.novelight_author_reader_cohorts(text,integer) from public,anon,authenticated,service_role;
grant execute on function public.novelight_author_reader_cohorts(text,integer) to authenticated;
commit;
