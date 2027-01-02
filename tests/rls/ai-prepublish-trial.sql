-- This is a new scoped-trial test, not a replay of the old runtime proof.
begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
do $$ begin
 if current_database()<>'novelight_migration_replay' then raise exception 'Disposable replay DB required'; end if;
 if has_function_privilege('anon','public.novelight_ai_reserve_trial(uuid,text,bigint,bigint,text)','EXECUTE') or has_function_privilege('authenticated','public.novelight_ai_claim_trial(uuid,uuid,text,bigint,text)','EXECUTE') then raise exception 'Trial role boundary'; end if;
end $$;
insert into auth.users(id,email) values('77777777-7777-4777-8777-777777777778','trial-scope@example.invalid');
insert into public.novels(id,user_id) values(5991,'77777777-7777-4777-8777-777777777778');
insert into public.episodes(id,novel_id,user_id,episode_number,status,title,content) values(8151,5991,'77777777-7777-4777-8777-777777777778',1,'draft','Synthetic','Synthetic');
create or replace function public.novelight_ai_trial_scope() returns jsonb language sql security invoker set search_path='' as $$
 select jsonb_build_object('actor_id','77777777-7777-4777-8777-777777777778','work_id',5991,'request_hash',repeat('7',64),'cap_micros',250000000,'issued_at',now(),'expires_at',now()+interval '10 minutes')
$$;
set local role service_role;
do $$ declare r uuid; begin
 if public.novelight_ai_reserve_usage('77777777-7777-4777-8777-777777777778','prepublish-check',5991,1,repeat('8',64)) is not null then raise exception 'Normal route escaped STOP'; end if;
 if public.novelight_ai_reserve_trial('77777777-7777-4777-8777-777777777778','other',5991,1,repeat('7',64)) is not null
 or public.novelight_ai_reserve_trial('77777777-7777-4777-8777-777777777778','prepublish-check',5991,250000001,repeat('7',64)) is not null
 or public.novelight_ai_reserve_trial('77777777-7777-4777-8777-777777777778','prepublish-check',5991,1,repeat('8',64)) is not null
 then raise exception 'Scope/ceiling failed'; end if;
 r:=public.novelight_ai_reserve_trial('77777777-7777-4777-8777-777777777778','prepublish-check',5991,250000000,repeat('7',64));
 if r is null then raise exception 'Exact trial denied'; end if;
 if public.novelight_ai_claim_trial(r,'77777777-7777-4777-8777-777777777778','prepublish-check',6041,repeat('7',64)) then raise exception 'Other work claimed'; end if;
 if not public.novelight_ai_claim_trial(r,'77777777-7777-4777-8777-777777777778','prepublish-check',5991,repeat('7',64)) then raise exception 'Exact claim denied'; end if;
 if public.novelight_ai_claim_trial(r,'77777777-7777-4777-8777-777777777778','prepublish-check',5991,repeat('7',64)) then raise exception 'Duplicate claim'; end if;
 if public.novelight_ai_reserve_trial('77777777-7777-4777-8777-777777777778','prepublish-check',5991,1,repeat('7',64)) is not null then raise exception 'Duplicate reserve'; end if;
 if not public.novelight_ai_settle_usage(r,1) then raise exception 'Settlement failed'; end if;
 if public.novelight_ai_reserve_trial('77777777-7777-4777-8777-777777777778','prepublish-check',5991,1,repeat('7',64)) is not null then raise exception 'Settled operation replay'; end if;
 if exists(select 1 from public.novelight_ai_runtime_settings where enabled or user_day_cap_micros<>0 or global_day_cap_micros<>0) then raise exception 'Global STOP changed'; end if;
end $$;
reset role;
create or replace function public.novelight_ai_trial_scope() returns jsonb language sql security invoker set search_path='' as $$select null::jsonb$$;
set local role service_role;
do $$ begin
 if public.novelight_ai_trial_allowed('77777777-7777-4777-8777-777777777778','prepublish-check',5991,repeat('7',64),1) then raise exception 'Disarmed trial admitted'; end if;
end $$;
rollback;
