-- Staging only. Run as one transaction. No live grant, no persisted DDL.
begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
set local timezone='UTC';
select pg_advisory_xact_lock(471927,20261027);
do $pre$
begin
 if public.novelight_ai_trial_scope() is not null
 or (select count(*) from pg_proc where pronamespace='public'::regnamespace
 and (proname,md5(pg_get_functiondef(oid))) in (
   ('novelight_ai_claim_trial','715f63be4ebd55b3806f2655818d34d3'),
   ('novelight_ai_reserve_trial','ee5f8ce6b8a12965e508ca3bcf0306c3'),
   ('novelight_ai_settle_usage','d0e879f7d677b5735531afd5ef43ab08'),
   ('novelight_ai_trial_allowed','7ee493fa03ce7f2c70e4b9c3a2a7aabf'),
   ('novelight_ai_trial_scope','4bdaf0e6e4bfa50ac0a68dd0c2c2d453'))
 and proacl::text='{postgres=X/postgres,service_role=X/postgres}')<>5
 or (select encode(sha256(convert_to(string_agg(to_jsonb(t)::text,',' order by t.id),'UTF8')),'hex') from public.novelight_ai_usage_requests t)
 is distinct from '66eddeb44e64e4ca62aaaecef80ce9557733c0701b03f71ea4f28df1471b2b5e'
 then raise exception 'Staging baseline mismatch'; end if;
end $pre$;
CREATE OR REPLACE FUNCTION public.novelight_ai_trial_allowed(p_actor_id uuid, p_feature_key text, p_work_id bigint, p_request_hash text, p_ceiling_micros bigint)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
SET timezone TO 'UTC'
AS $function$
declare s jsonb; spent bigint; prior_count integer; role_key text;
 cutoff constant timestamptz := '2026-12-24 06:32:36.248821+00';
begin
 if current_user<>'service_role' then return false; end if;
 s:=public.novelight_ai_trial_scope();
 if s is null then return false; end if;
 if s->>'target' is distinct from 'local-owner-continuation-v1' then return false; end if;
 -- Freeze the complete 104-row baseline, including the carried reservation.
 if (select encode(sha256(convert_to(string_agg(to_jsonb(t)::text,',' order by t.id),'UTF8')),'hex')
   from public.novelight_ai_usage_requests t where t.created_at<=cutoff)
   is distinct from '66eddeb44e64e4ca62aaaecef80ce9557733c0701b03f71ea4f28df1471b2b5e' then return false; end if;
 role_key := '{"work-analysis":"owner","novel-bible":"owner","character-consistency":"owner","timeline-foreshadowing":"owner","writing-assistant":"owner","prepublish-check":"owner","promotion-assistant":"owner","analytics-copilot":"author","reader-dropoff-analysis":"author","target-reader-analysis":"author","virtual-beta-reader":"owner","natural-search-ai":"reader","discovery-assistant":"reader","who-is-this-character":"reader","spoiler-safe-recap":"reader","spoiler-safe-glossary":"reader","thumbnail-coordinator":"owner","title-synopsis-ab":"owner","comment-summary":"author","comment-reply-assistant":"author","spoiler-comment-detection":"reader","author-growth-report":"author","publishing-preparation":"owner","comment-moderation":"admin","report-triage":"admin","abuse-analysis":"admin","classification-anomaly":"admin","policy-risk-review":"admin","inquiry-assistant":"admin","official-faq-assistant":"admin","error-log-summary":"admin","kpi-anomaly":"admin","art-generation":"owner"}'::jsonb->>p_feature_key;
 if role_key is null or (s->'synthetic_only') is distinct from to_jsonb(role_key<>'owner')
 or (role_key<>'owner' and (s->>'fixture_role') is distinct from role_key)
 or s->>'source_hash' is null or s->>'source_hash' !~ '^[a-f0-9]{64}$'
 or s->>'provider_project_id' is distinct from 'proj_rTaPIZwK7EAgtwQDAggih2s8'
 then return false; end if;
 if exists(select from public.novelight_ai_usage_requests where created_at>cutoff and
   (actor_id=p_actor_id and work_id=7072 and ceiling_micros=250000000 and
   ((status='reserved' and request_hash=p_request_hash and feature_key=p_feature_key)
   or (status='settled' and dispatch_claimed and settled_at is not null and charged_micros between 1 and 250000000
   and trial_receipt->>'outcome'='terminal_receipt' and length(trial_receipt->>'responseId')>0
   and case when feature_key='art-generation' then
     trial_receipt->>'model'='gpt-image-2.5-sunburst-2026-09-08' and trial_receipt->>'serviceTier'='standard'
     and charged_micros=ceil(((trial_receipt->>'inputTokens')::numeric*5000+(trial_receipt->>'outputTokens')::numeric*30000)*231/1000)
   else trial_receipt->>'model'='gpt-5.6-luna' and trial_receipt->>'serviceTier'='default'
     and (trial_receipt->>'inputTokens')::integer between 0 and 922000
     and (trial_receipt->>'outputTokens')::integer between 0 and 4096
     and charged_micros=ceil(((trial_receipt->>'inputTokens')::numeric*254100000+
       (trial_receipt->>'outputTokens')::numeric*457380000)/1000000) end))) is not true)
 then return false; end if;
 select count(*) filter(where feature_key=p_feature_key),coalesce(sum(case when feature_key='art-generation'
    then (trial_receipt->>'inputTokens')::bigint*5000+(trial_receipt->>'outputTokens')::bigint*30000
    else ceil(charged_micros::numeric*1000/231) end),0) into prior_count,spent
 from public.novelight_ai_usage_requests where created_at>cutoff and status='settled';
 return coalesce(s->>'actor_id'=p_actor_id::text and s->>'feature_key'=p_feature_key
 and p_feature_key<>'art-generation'
 and (s->>'slot')::int between 1 and 3
 and (s->>'slot')::int=(select count(*)+1 from public.novelight_ai_usage_requests where created_at>cutoff and status='settled')
 and (s->>'started_at')::timestamptz <= (s->>'issued_at')::timestamptz
 and (s->>'expires_at')::timestamptz <= (s->>'started_at')::timestamptz + interval '60 minutes'
 and (s->>'ordinal')::bigint=prior_count+1 and spent>=0
 and (s->>'prior_nano_usd')::bigint=671514578+spent
 and (s->>'remaining_nano_usd')::bigint=824468322-spent
 and case when p_feature_key='art-generation' then
   spent+163840000<=824468322 and s->>'model'='gpt-image-2.5-sunburst-2026-09-08'
   and s->'rights_confirmed'='true'::jsonb and s->'moderation_approved'='true'::jsonb
   and s->'single_image_exception'='true'::jsonb
 else spent+515211000<=824468322 and s->>'model'='gpt-5.6-luna' end
 and s->>'sha' ~ '^[0-9a-f]{40}$'
 and s->'provider_prerequisites_verified'='true'::jsonb
 and (s->>'usage_checked_at')::timestamptz between clock_timestamp()-interval '10 minutes' and clock_timestamp()
 and public.novelight_ai_session_exists((s->>'session_id')::uuid,p_actor_id)
 and p_request_hash=encode(sha256(convert_to('{"actorId":"'||p_actor_id::text||'","operationId":"'||(s->>'operation_id')::uuid::text||'"}','UTF8')),'hex')
 and p_work_id=7072 and (s->>'work_id')::bigint=p_work_id and s->>'request_hash'=p_request_hash
 -- All historical charges, not just this month. Exclude the exact current
 -- reservation only when rechecking it; always add its full ceiling below.
 and encode(sha256(convert_to(p_actor_id::text,'UTF8')),'hex')='d67f8174e98f0df7e13e2341d3a40e24bd782f65acff77ae25f73686f960dccd'
 and (s->>'episode_id')::bigint=9324
 and not exists(select from public.novelight_ai_usage_requests where actor_id=p_actor_id
   and request_hash=p_request_hash and status<>'reserved')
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
end $function$
;
-- Exercise copies against a temporary ledger and simulated session only.
create temp table local_ledger (like public.novelight_ai_usage_requests including defaults) on commit drop;
insert into pg_temp.local_ledger select * from public.novelight_ai_usage_requests;
grant select,insert,update on pg_temp.local_ledger to service_role;

create function pg_temp.sim_session(uuid,uuid) returns boolean language sql as $$select $1='44444444-4444-4444-8444-444444444444'::uuid$$;
create or replace function pg_temp.sim_scope() returns jsonb
language plpgsql set search_path to '' as $scope$
declare g jsonb; stamp timestamptz;
begin
 if current_user<>'service_role' then return null; end if;
 g:=(current_setting('request.headers',true)::jsonb->>'x-novelight-window')::jsonb;
 if (g->>'sha'=repeat('b',40)
 and encode(sha256(convert_to(g->>'batch_id','UTF8')),'hex')=encode(sha256(convert_to('mock-run','UTF8')),'hex')
 and encode(sha256(convert_to(g->>'session_id','UTF8')),'hex')=encode(sha256(convert_to('44444444-4444-4444-8444-444444444444','UTF8')),'hex')
 and encode(sha256(convert_to(g->>'actor_id','UTF8')),'hex')='d67f8174e98f0df7e13e2341d3a40e24bd782f65acff77ae25f73686f960dccd'
 and pg_temp.sim_session((g->>'session_id')::uuid,(g->>'actor_id')::uuid)) is not true then return null; end if;
 if g->>'target'='owner-text-ready' and clock_timestamp() < now()+interval '5 minutes' then return g; end if;
 stamp:=(g->>'started_at')::timestamptz;
 if g->>'target'='local-owner-continuation-v1' and g->>'feature_key'<>'art-generation'
 and stamp between now()-interval '1 minute' and now()+interval '5 minutes'
 and clock_timestamp()>=stamp and clock_timestamp()<stamp+interval '60 minutes'
 and (g->>'expires_at')::timestamptz<=stamp+interval '60 minutes'
 and (g->>'expires_at')::timestamptz>clock_timestamp()
 and (g->>'slot')::int between 1 and 3 then return g; end if;
 return null;
exception when others then return null;
end $scope$;
do $copies$
declare f record;
begin
 for f in select pg_get_functiondef(oid) as src from pg_proc where pronamespace='public'::regnamespace and proname in ('novelight_ai_trial_allowed','novelight_ai_reserve_trial','novelight_ai_claim_trial')
 loop
 execute replace(replace(replace(replace(replace(replace(f.src,'public.novelight_ai_trial_scope','pg_temp.sim_scope'),'public.novelight_ai_session_exists','pg_temp.sim_session'),'public.novelight_ai_usage_requests','pg_temp.local_ledger'),'public.novelight_ai_trial_allowed','pg_temp.sim_allowed'),'public.novelight_ai_reserve_trial','pg_temp.sim_reserve'),'public.novelight_ai_claim_trial','pg_temp.sim_claim');
 end loop;
end $copies$;
set local role service_role;
do $proof$
declare
 i int;
 actor uuid;
 op uuid:=gen_random_uuid();
 req text;
 feat text:='writing-assistant';
 g jsonb;
 rid uuid;
begin
 select actor_id into strict actor from pg_temp.local_ledger where work_id=7072 and feature_key=feat;
 req:=encode(sha256(convert_to('{"actorId":"'||actor::text||'","operationId":"'||op::text||'"}','UTF8')),'hex');
 g:=jsonb_build_object('target','local-owner-continuation-v1','actor_id',actor,'session_id','44444444-4444-4444-8444-444444444444',
 'feature_key',feat,'source_hash',repeat('a',64),'sha',repeat('b',40),'request_hash',req,'operation_id',op,
 'provider_project_id','proj_rTaPIZwK7EAgtwQDAggih2s8','provider_prerequisites_verified',true,
 'work_id',7072,'episode_id',9324,'synthetic_only',false,'ordinal',1,'model','gpt-5.6-luna',
 'cap_micros',250000000,'prior_nano_usd',671514578,'remaining_nano_usd',824468322,
 'issued_at',now(),'usage_checked_at',now(),'expires_at',now()+interval '5 minutes');
 if public.novelight_ai_trial_allowed(actor,feat,7072,req,250000000) is not false then raise exception 'real scope must deny'; end if;
 g:=g||jsonb_build_object('batch_id','mock-run','slot',1,'started_at',now());
 perform set_config('request.headers',jsonb_build_object('x-novelight-window',(g||'{"ordinal":2}')::text)::text,true);
 if pg_temp.sim_allowed(actor,feat,7072,req,250000000) then raise exception 'wrong ordinal';end if;
 for i in 1..4 loop
 op:=gen_random_uuid();
 req:=encode(sha256(convert_to('{"actorId":"'||actor::text||'","operationId":"'||op::text||'"}','UTF8')),'hex');
 g:=g||jsonb_build_object('ordinal',i,'slot',i,'operation_id',op,'request_hash',req,'remaining_nano_usd',824468322-308000*(i-1),'prior_nano_usd',671514578+308000*(i-1));
 perform set_config('request.headers',jsonb_build_object('x-novelight-window',g::text)::text,true);
 rid:=pg_temp.sim_reserve(actor,feat,7072,250000000,req);
 if i=4 then
   if rid is not null then raise exception 'fourth admitted';end if;
   exit;
 end if;
 if rid is null then raise exception 'synthetic reserve denied'; end if;
 if pg_temp.sim_reserve(actor,feat,7072,250000000,req) is not null then raise exception 'duplicate reserve';end if;
 perform set_config('request.headers','{}',true);
 if pg_temp.sim_claim(rid,actor,feat,7072,req) then raise exception 'stop failed'; end if;
 perform set_config('request.headers',jsonb_build_object('x-novelight-window',g::text)::text,true);
 if pg_temp.sim_claim(rid,actor,feat,7072,req) is not true then raise exception 'synthetic claim denied'; end if;
 if pg_temp.sim_claim(rid,actor,feat,7072,req) then raise exception 'duplicate claim'; end if;
 update pg_temp.local_ledger set status='settled',charged_micros=71148,settled_at=now(),
 trial_receipt=jsonb_build_object('responseId','resp_sim_'||i,'outcome','terminal_receipt','model','gpt-5.6-luna','serviceTier','default','inputTokens',100,'outputTokens',100)
 where id=rid;
 end loop;
end $proof$;
reset role;
select true as stopped, 3 as same_feature_distinct, true as fourth_denied, true as replay_denied;
rollback;
