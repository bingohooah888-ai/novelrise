-- Disposable compatibility Auth table only; not real JWT or hosted privilege proof.
begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
do $$ begin
 if current_database()<>'novelight_migration_replay'
   or has_table_privilege('service_role','auth.sessions','SELECT')
   or has_function_privilege('authenticated','public.novelight_ai_session_exists(uuid,uuid)','EXECUTE')
   or has_function_privilege('anon','public.novelight_ai_session_exists(uuid,uuid)','EXECUTE')
   or has_schema_privilege('authenticated','novelight_ai_session_private','USAGE')
   or has_schema_privilege('anon','novelight_ai_session_private','USAGE')
   or has_schema_privilege('service_role','novelight_ai_session_private','CREATE')
   or (select prosecdef from pg_proc where oid='public.novelight_ai_session_exists(uuid,uuid)'::regprocedure)
   or not (select prosecdef from pg_proc where oid='novelight_ai_session_private.session_exists(uuid,uuid)'::regprocedure)
 then raise exception 'Private observer privilege boundary failed'; end if;
end $$;
insert into auth.users(id,email) values
 ('77777777-7777-4777-8777-777777777776','minimum-session-owner@example.invalid'),
 ('77777777-7777-4777-8777-777777777778','minimum-session-other@example.invalid');
insert into auth.sessions(id,user_id,not_after) values
 ('66666666-6666-4666-8666-666666666661','77777777-7777-4777-8777-777777777776',null),
 ('66666666-6666-4666-8666-666666666662','77777777-7777-4777-8777-777777777776',now()-interval '1 second');
set local role service_role;
do $$ begin
 if not public.novelight_ai_session_exists('66666666-6666-4666-8666-666666666661','77777777-7777-4777-8777-777777777776')
   or public.novelight_ai_session_exists('66666666-6666-4666-8666-666666666661','77777777-7777-4777-8777-777777777778')
   or public.novelight_ai_session_exists('66666666-6666-4666-8666-666666666662','77777777-7777-4777-8777-777777777776')
   or public.novelight_ai_session_exists(null,'77777777-7777-4777-8777-777777777776')
 then raise exception 'Observer tuple/expiry boundary failed'; end if;
end $$;
reset role;
delete from auth.sessions where id='66666666-6666-4666-8666-666666666661';
set local role service_role;
do $$ begin
 if public.novelight_ai_session_exists('66666666-6666-4666-8666-666666666661','77777777-7777-4777-8777-777777777776')
 then raise exception 'Deleted session still active'; end if;
end $$;
reset role;
set local role authenticated;
do $$ begin
 begin perform public.novelight_ai_session_exists(null,null); raise exception 'Browser observer admitted';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
