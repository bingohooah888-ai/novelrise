-- PROPOSAL ONLY. Set transaction-local novelight.cover_action to install or stop.
-- STOP uses this same file without an approval payload. Never applied by the launcher. Staging operator supplies
-- separately approved transaction-local settings AFTER login and billing checks.
-- No API key, JWT or password is ever part of this definition.
begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
select pg_advisory_xact_lock(471927,20261027);
do $install$
declare
 a uuid; sid uuid; checked timestamptz; issued timestamptz:=clock_timestamp();
 spec jsonb:=current_setting('novelight.approved_owner_cover',true)::jsonb;
 op uuid:=gen_random_uuid(); base jsonb;
begin
 if current_setting('novelight.cover_action',true)='stop' then
   if not exists(select 1 from pg_proc where oid='public.novelight_ai_trial_scope()'::regprocedure
      and position('local-owner-cover-v1' in prosrc)>0)
   then raise exception 'Unrelated scope';end if;
   create or replace function public.novelight_ai_trial_scope() returns jsonb
     language sql security invoker set search_path='' as $$select null::jsonb$$;
   drop table if exists novelight_ai_session_private.owner_trial_start;
   return;
 end if;
 if (spec->>'approval'='owner-cover-v1' and spec->>'sha' ~ '^[0-9a-f]{40}$'
   and spec->>'project'='proj_rTaPIZwK7EAgtwQDAggih2s8'
   and spec @> '{"rights_confirmed":true,"moderation_approved":true,"single_image_exception":true,
    "provider_verified":true,"micro_jpy_per_usd":231000000,
    "approvals":{"paidContractVerified":true,"modelEntitlementVerified":true,"retentionAccepted":true,
    "adultOperatorOnly":true,"currencyQuoteVerified":true}}'::jsonb
   and (select count(*)=103 and sum(case when status='reserved' then ceiling_micros else charged_micros end)=300214373 from public.novelight_ai_usage_requests)) is not true
 then raise exception 'Missing approval or ledger changed';end if;
 checked:=(spec->>'usage_checked_at')::timestamptz;
 if checked is null or checked>issued or issued-checked>interval '60 seconds'
 then raise exception 'Fresh usage required';end if;
 if not exists(select 1 from pg_proc where oid='public.novelight_ai_trial_allowed(uuid,text,bigint,text,bigint)'::regprocedure
     and md5(prosrc)='cbffe63ace4caf7b74aaedad8d52423d')
 or not exists(select 1 from pg_proc where oid='public.novelight_ai_trial_scope()'::regprocedure
     and md5(prosrc)='71381218b41ceddbc5ab18f6e6932e6f' and not prosecdef
     and has_function_privilege('service_role',oid,'execute')
     and not has_function_privilege('authenticated',oid,'execute')
     and not has_function_privilege('anon',oid,'execute'))
 or public.novelight_ai_trial_scope() is not null
 or not exists(select 1 from public.novelight_ai_runtime_settings where singleton=1 and not enabled
     and user_day_cap_micros=0 and user_month_cap_micros=0 and global_day_cap_micros=0 and global_month_cap_micros=0 for update)
 or (select count(*) from public.novelight_ai_usage_requests where status='reserved')<>1
 then raise exception 'Scope or accounting changed';end if;
 select user_id into strict a from public.novels where id=7072 and status='draft'
 and encode(sha256(convert_to(user_id::text,'UTF8')),'hex')='d67f8174e98f0df7e13e2341d3a40e24bd782f65acff77ae25f73686f960dccd';
 select id into strict sid from auth.sessions where user_id=a and created_at>=issued-interval '10 minutes';
 set local role service_role;
 if public.novelight_ai_session_exists(sid,a) is not true then raise exception 'Inactive session';end if;
 reset role;
 if sid::text is distinct from spec->>'session_id'
 or exists(select 1 from public.novelight_ai_usage_requests where actor_id=a and feature_key='art-generation')
 then raise exception 'Session changed or cover attempted';end if;
 base:=jsonb_build_object('actor_id',a,'session_id',sid,'work_id',7072,'episode_id',9324,
  'sha',spec->>'sha','provider_project_id',spec->>'project','provider_prerequisites_verified',true,
  'batch_id',gen_random_uuid(),'prepared_at',issued,'start_by',issued+interval '10 minutes',
  'provider_checked_at',checked,'model','gpt-image-2.5-sunburst-2026-09-08',
  'feature_key','art-generation','operation_id',op,'single_image_exception',true,'rights_confirmed',true,
  'moderation_approved',true,'micro_jpy_per_usd',231000000,'approvals',spec->'approvals','cap_micros',250000000);
 -- One insert per approval. No caller may supply or update the server clock.
 create table novelight_ai_session_private.owner_trial_start (
   batch_id uuid primary key, started_at timestamptz not null default clock_timestamp()
 );
 revoke all on novelight_ai_session_private.owner_trial_start from public,anon,authenticated,service_role;
 grant select,insert(batch_id) on novelight_ai_session_private.owner_trial_start to service_role;
 execute format($ddl$
 create or replace function public.novelight_ai_trial_scope() returns jsonb
 language plpgsql security invoker set search_path='' as $scope$
 declare
   b jsonb:=%L::jsonb;
   a uuid:=(b->>'actor_id')::uuid; k text; op uuid:=(b->>'operation_id')::uuid;
   batch uuid:=(b->>'batch_id')::uuid; started timestamptz;
 begin
   if current_user<>'service_role'
      or public.novelight_ai_session_exists((b->>'session_id')::uuid,a) is not true
   then return null; end if;
   -- Service-only header selects an already approved entry. Never accept a
   -- browser header, operation, price, balance, deadline or actor from a caller.
   k:=current_setting('request.headers',true)::jsonb->>'x-novelight-owner-feature';
   if k='start-'||batch::text then
     -- Check the ledger again under the reservation lock before stamping the
     -- one immutable execution window. No permission to dispatch before this.
     perform pg_advisory_xact_lock(471927,20261027);
     if public.novelight_ai_session_exists((b->>'session_id')::uuid,a) is not true
       or not exists(select 1 from public.novelight_ai_runtime_settings where singleton=1 and not enabled
         and user_day_cap_micros=0 and user_month_cap_micros=0 and global_day_cap_micros=0 and global_month_cap_micros=0)
       or (select count(*)<>103 or count(*) filter(where status='reserved')<>1
          or count(*) filter(where actor_id=a and feature_key='art-generation')<>0
          or sum(case when status='reserved' then ceiling_micros else charged_micros end)<>300214373
          or coalesce(sum(ceil(charged_micros::numeric*1000/231)) filter(where actor_id=a and feature_key<>'prepublish-check' and status='settled'),0)<>34042878
          from public.novelight_ai_usage_requests)
     then return null;end if;
     insert into novelight_ai_session_private.owner_trial_start(batch_id)
       select batch where clock_timestamp() < (b->>'start_by')::timestamptz
       on conflict do nothing returning started_at into started;
     if started is null then return null;end if;
     return jsonb_build_object('target','owner-session-started','batch_id',batch,
       'issued_at',started,'expires_at',started+interval '10 minutes');
   end if;
   select started_at into started from novelight_ai_session_private.owner_trial_start where batch_id=batch;
   if started is null then
     if k is not null or clock_timestamp()>=(b->>'start_by')::timestamptz then return null;end if;
     return jsonb_build_object('target','owner-session-prepared','feature_key','art-generation','batch_id',batch,
       'actor_id',a,'session_id',b->>'session_id','sha',b->>'sha',
       'prepared_at',b->>'prepared_at','start_by',b->>'start_by');
   end if;
   if clock_timestamp()>=started+interval '10 minutes' then return null;end if;
   b:=b||jsonb_build_object('usage_checked_at',started,'issued_at',started,'expires_at',started+interval '10 minutes');
   if k is distinct from 'art-generation' then return null;end if;
   return b||jsonb_build_object('target','local-owner-cover-v1',
     'prior_nano_usd',665314578,'remaining_nano_usd',830668322,
     'request_hash',encode(sha256(convert_to('{"actorId":"'||a::text||'","operationId":"'||op::text||'"}','UTF8')),'hex'));
 end $scope$
 $ddl$,base::text);
end $install$;
-- Caller wraps the policy switch and clock change in a single transaction.
do $switch$
declare
 fn regprocedure:='public.novelight_ai_trial_allowed(uuid,text,bigint,text,bigint)'::regprocedure;
 restore boolean:=current_setting('novelight.cover_action',true)='stop';
 ddl text;
 before0 text:=$old$ if (s->>'synthetic_only'='true' and s->>'batch_id' is not null
     and s->>'fixture_role'=('{"analytics-copilot":"author","reader-dropoff-analysis":"author","target-reader-analysis":"author","natural-search-ai":"reader","discovery-assistant":"reader","who-is-this-character":"reader","spoiler-safe-recap":"reader","spoiler-safe-glossary":"reader","comment-summary":"author","comment-reply-assistant":"author","spoiler-comment-detection":"reader","author-growth-report":"author","comment-moderation":"admin","report-triage":"admin","abuse-analysis":"admin","classification-anomaly":"admin","policy-risk-review":"admin","inquiry-assistant":"admin","official-faq-assistant":"admin","error-log-summary":"admin","kpi-anomaly":"admin"}'::jsonb->>p_feature_key)) is not true
 or (select count(distinct feature_key) from public.novelight_ai_usage_requests
     where actor_id=p_actor_id and status='settled' and feature_key in ('work-analysis','novel-bible','character-consistency','timeline-foreshadowing',
   'writing-assistant','promotion-assistant','virtual-beta-reader','thumbnail-coordinator',
   'title-synopsis-ab','publishing-preparation'))<>10
 then return false; end if;
$old$;
 after0 text:=$new$ if p_feature_key is distinct from 'art-generation' or
    (s @> '{"rights_confirmed":true,"single_image_exception":true,"moderation_approved":true,"micro_jpy_per_usd":231000000}'::jsonb) is not true
 then return false; end if;
$new$;
 before1 text:=$old$prior_count>=31 or spent<0$old$;
 after1 text:=$new$prior_count<>31 or spent<>34042878$new$;
 before2 text:=$old$and s->>'model'='gpt-5.6-luna'$old$;
 after2 text:=$new$and s->>'model'='gpt-image-2.5-sunburst-2026-09-08'$new$;
 before3 text:=$old$local-owner-text-v1$old$;
 after3 text:=$new$local-owner-cover-v1$new$;
begin
 if restore is null or current_setting('novelight.cover_action') not in ('install','stop')
 or not exists(select 1 from pg_proc where oid=fn and not prosecdef
   and md5(prosrc)=case when restore then 'ca2aaec83561af88d893f645b77ea1b5' else 'cbffe63ace4caf7b74aaedad8d52423d' end
   and has_function_privilege('service_role',oid,'execute')
   and not has_function_privilege('anon',oid,'execute')
   and not has_function_privilege('authenticated',oid,'execute'))
 then raise exception 'Unexpected policy';end if;
 ddl:=pg_get_functiondef(fn);
 ddl:=case when restore then replace(ddl,after0,before0) else replace(ddl,before0,after0) end;
 ddl:=case when restore then replace(ddl,after1,before1) else replace(ddl,before1,after1) end;
 ddl:=case when restore then replace(ddl,after2,before2) else replace(ddl,before2,after2) end;
 ddl:=case when restore then replace(ddl,after3,before3) else replace(ddl,before3,after3) end;
 execute ddl;
 if not exists(select 1 from pg_proc where oid=fn and not prosecdef
   and md5(prosrc)=case when restore then 'cbffe63ace4caf7b74aaedad8d52423d' else 'ca2aaec83561af88d893f645b77ea1b5' end)
 then raise exception 'Policy mismatch';end if;
end $switch$;
select md5(prosrc) as policy,public.novelight_ai_trial_scope() is null as closed_to_operator
 from pg_proc where oid='public.novelight_ai_trial_allowed(uuid,text,bigint,text,bigint)'::regprocedure;
commit;
