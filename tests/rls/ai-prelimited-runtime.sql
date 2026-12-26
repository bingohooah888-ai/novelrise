-- Only the existing disposable CI replay DB. No Provider is involved.
begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
do $$ begin
  if current_database()<>'novelight_migration_replay' then raise exception 'Disposable replay DB required'; end if;
  if has_function_privilege('anon','public.novelight_ai_claim_dispatch(uuid,uuid,text,bigint,text)','EXECUTE')
    or has_function_privilege('authenticated','public.novelight_ai_claim_dispatch(uuid,uuid,text,bigint,text)','EXECUTE')
    or not has_function_privilege('service_role','public.novelight_ai_claim_dispatch(uuid,uuid,text,bigint,text)','EXECUTE')
    or (select prosecdef from pg_proc where oid='public.novelight_ai_claim_dispatch(uuid,uuid,text,bigint,text)'::regprocedure)
  then raise exception 'Dispatch claim role boundary failed'; end if;
end $$;
insert into auth.users(id,email) values
 ('77777777-7777-4777-8777-777777777771','minimum-ai-1@example.invalid'),
 ('77777777-7777-4777-8777-777777777772','minimum-ai-2@example.invalid');
set local role service_role;
do $$
declare a uuid; b uuid; old_request uuid;
begin
  if public.novelight_ai_reserve_usage('77777777-7777-4777-8777-777777777771','prepublish-check',null,1,repeat('a',64)) is not null
  then raise exception 'STOP admitted reserve'; end if;
  update public.novelight_ai_runtime_settings set enabled=true,
    user_day_cap_micros=338886259,user_month_cap_micros=338886259,
    global_day_cap_micros=338886259,global_month_cap_micros=338886260 where singleton=1;
  if public.novelight_ai_reserve_usage('77777777-7777-4777-8777-777777777771','prepublish-check',null,250000000,repeat('e',64)) is not null
  then raise exception 'Oversized batch cap admitted reservation'; end if;
  update public.novelight_ai_runtime_settings set enabled=true,
    user_day_cap_micros=1000,user_month_cap_micros=1000,
    global_day_cap_micros=1000,global_month_cap_micros=1000 where singleton=1;
  a:=public.novelight_ai_reserve_usage('77777777-7777-4777-8777-777777777771','prepublish-check',null,600,repeat('a',64));
  b:=public.novelight_ai_reserve_usage('77777777-7777-4777-8777-777777777772','prepublish-check',null,400,repeat('b',64));
  if a is null or b is null then raise exception 'Valid bounded reservations denied'; end if;
  if public.novelight_ai_claim_dispatch(a,'77777777-7777-4777-8777-777777777772','prepublish-check',null,repeat('a',64))
    or public.novelight_ai_claim_dispatch(a,'77777777-7777-4777-8777-777777777771','prepublish-check',99,repeat('a',64))
    or public.novelight_ai_claim_dispatch(a,'77777777-7777-4777-8777-777777777771','other-feature',null,repeat('a',64))
  then raise exception 'Mismatched dispatch scope admitted'; end if;
  if not public.novelight_ai_claim_dispatch(a,'77777777-7777-4777-8777-777777777771','prepublish-check',null,repeat('a',64))
  then raise exception 'First dispatch denied'; end if;
  if public.novelight_ai_claim_dispatch(a,'77777777-7777-4777-8777-777777777771','prepublish-check',null,repeat('a',64))
    or public.novelight_ai_claim_dispatch(b,'77777777-7777-4777-8777-777777777772','prepublish-check',null,repeat('b',64))
  then raise exception 'Duplicate/concurrent/unknown dispatch admitted'; end if;
  perform public.novelight_ai_settle_usage(a,10);
  update public.novelight_ai_runtime_settings set enabled=false where singleton=1;
  if public.novelight_ai_claim_dispatch(b,'77777777-7777-4777-8777-777777777772','prepublish-check',null,repeat('b',64))
  then raise exception 'STOP after reserve admitted claim'; end if;
  update public.novelight_ai_runtime_settings set enabled=true where singleton=1;
  if not public.novelight_ai_claim_dispatch(b,'77777777-7777-4777-8777-777777777772','prepublish-check',null,repeat('b',64))
  then raise exception 'Terminal receipt did not release global serialization'; end if;
  perform public.novelight_ai_settle_usage(b,40);
  update public.novelight_ai_usage_requests set requested_jst_day=(timezone('Asia/Tokyo',now()))::date-40 where id=a;
  if public.novelight_ai_reserve_usage('77777777-7777-4777-8777-777777777771','prepublish-check',null,1,repeat('a',64)) is not null
  then raise exception 'Date rollover replay admitted'; end if;
  insert into public.novelight_ai_usage_requests(actor_id,feature_key,request_hash,requested_jst_day,ceiling_micros)
    values('77777777-7777-4777-8777-777777777771','prepublish-check',repeat('c',64),
      (timezone('Asia/Tokyo',now()))::date-40,950) returning id into old_request;
  if public.novelight_ai_reserve_usage('77777777-7777-4777-8777-777777777772','prepublish-check',null,1,repeat('d',64)) is not null
  then raise exception 'Unknown reservation lost at day/month boundary'; end if;
  perform public.novelight_ai_settle_usage(old_request,20);
  update public.novelight_ai_runtime_settings set user_day_cap_micros=70,user_month_cap_micros=70,
    global_day_cap_micros=70,global_month_cap_micros=70 where singleton=1;
  if public.novelight_ai_reserve_usage('77777777-7777-4777-8777-777777777772','prepublish-check',null,1,repeat('d',64)) is not null
  then raise exception 'Late settlement escaped current-period cap'; end if;
end $$;
reset role;
-- Capability loss is fail-closed; no fallback to an elevated/browser role.
revoke execute on function public.novelight_ai_claim_dispatch(uuid,uuid,text,bigint,text) from service_role;
set local role service_role;
do $$ begin
 begin
  perform public.novelight_ai_claim_dispatch(null,'77777777-7777-4777-8777-777777777771','prepublish-check',null,repeat('a',64));
  raise exception 'Revoked dispatch capability still usable';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
