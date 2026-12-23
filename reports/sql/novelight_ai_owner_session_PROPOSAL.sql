-- PROPOSAL ONLY. Never applied by the launcher. Staging operator supplies
-- separately approved transaction-local settings AFTER login and billing checks.
-- No API key, JWT or password is ever part of this definition.
begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
select pg_advisory_xact_lock(471927,20261027);
do $install$
declare
 a uuid; sid uuid; checked timestamptz; issued timestamptz:=clock_timestamp();
 spec jsonb:=current_setting('novelight.approved_owner_text',true)::jsonb;
 ops jsonb:='{}'; k text; base jsonb;
begin
 if (spec->>'approval'='owner-session-v1' and spec->>'sha' ~ '^[0-9a-f]{40}$'
     and spec->>'project' ~ '^proj_[a-zA-Z0-9]+$'
     and spec->>'provider_verified'='true'
     and jsonb_array_length(spec->'features') between 1 and 10) is not true
 then raise exception 'Missing owner approval';end if;
 checked:=(spec->>'usage_checked_at')::timestamptz;
 if checked is null or checked>issued or issued-checked>interval '60 seconds'
 then raise exception 'Fresh usage required';end if;
 if not exists(select 1 from pg_proc where oid='public.novelight_ai_trial_allowed(uuid,text,bigint,text,bigint)'::regprocedure
     and md5(prosrc)='1cdbeab58f3dd8623ed165d770593b27')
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
 select id into strict sid from auth.sessions where user_id=a and created_at>=issued-interval '10 minutes'
 and public.novelight_ai_session_exists(id,a);
 for k in select jsonb_array_elements_text(spec->'features') loop
   if k is null or k not in ('work-analysis','novel-bible','character-consistency','timeline-foreshadowing',
     'writing-assistant','promotion-assistant','virtual-beta-reader','thumbnail-coordinator',
     'title-synopsis-ab','publishing-preparation') or ops ? k
     or exists(select 1 from public.novelight_ai_usage_requests where actor_id=a and feature_key=k)
   then raise exception 'Invalid or used feature';end if;
   ops:=ops||jsonb_build_object(k,gen_random_uuid());
 end loop;
 base:=jsonb_build_object('actor_id',a,'session_id',sid,'work_id',7072,'episode_id',9324,
  'sha',spec->>'sha','provider_project_id',spec->>'project','provider_prerequisites_verified',true,
  'batch_id',gen_random_uuid(),'issued_at',issued,'expires_at',checked+interval '10 minutes',
  'usage_checked_at',checked,'model','gpt-5.6-luna','cap_micros',250000000);
 execute format($ddl$
 create or replace function public.novelight_ai_trial_scope() returns jsonb
 language plpgsql security invoker set search_path='' as $scope$
 declare
   b jsonb:=%L::jsonb; ops jsonb:=%L::jsonb;
   a uuid:=(b->>'actor_id')::uuid; k text; op uuid; spent bigint;
 begin
   if current_user<>'service_role' or clock_timestamp() >= (b->>'expires_at')::timestamptz
      or public.novelight_ai_session_exists((b->>'session_id')::uuid,a) is not true
   then return null; end if;
   -- Service-only header selects an already approved entry. Never accept a
   -- browser header, operation, price, balance, deadline or actor from a caller.
   k:=current_setting('request.headers',true)::jsonb->>'x-novelight-owner-feature';
   if k is null or not ops ? k then
     return jsonb_build_object('target','owner-session-locked','batch_id',b->>'batch_id');
   end if;
   op:=(ops->>k)::uuid;
   -- Keep the original grant stable through delivery of this one result.
   -- trial_allowed independently rejects reuse of every settled feature.
   select coalesce(sum(ceil(charged_micros::numeric*1000/231)),0) into spent
   from public.novelight_ai_usage_requests where actor_id=a and status='settled'
     and feature_key not in ('prepublish-check',k);
   return b||jsonb_build_object('target','local-owner-text-v1','feature_key',k,
     'operation_id',op,'prior_nano_usd',631271700+spent,'remaining_nano_usd',864711200-spent,
     'request_hash',encode(sha256(convert_to('{"actorId":"'||a::text||'","operationId":"'||op::text||'"}','UTF8')),'hex'));
 end $scope$
 $ddl$,base::text,ops::text);
end $install$;
commit;
