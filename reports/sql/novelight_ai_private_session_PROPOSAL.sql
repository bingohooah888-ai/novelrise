-- Unapplied server-only boolean capability. Never expose auth schema or rows.
-- Needed by the existing signed-session Reader contract; no raw auth grants.
begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
do $$ begin
 if current_user in('anon','authenticated','service_role')
   or to_regclass('auth.sessions') is null
   or not has_table_privilege(current_user,'auth.sessions','SELECT')
   or not exists(select 1 from information_schema.columns where table_schema='auth' and table_name='sessions' and column_name='not_after' and data_type='timestamp with time zone')
 then raise exception 'Authorized session observer owner/shape required'; end if;
 if to_regnamespace('novelight_ai_session_private') is not null
   or to_regprocedure('public.novelight_ai_session_exists(uuid,uuid)') is not null
 then raise exception 'Existing observer must not be overwritten'; end if;
 if exists(select 1 from public.novelight_ai_runtime_settings where enabled or
   user_day_cap_micros<>0 or user_month_cap_micros<>0 or global_day_cap_micros<>0 or global_month_cap_micros<>0)
 then raise exception 'AI must remain stopped with zero budgets'; end if;
end $$;
create schema novelight_ai_session_private;
revoke all on schema novelight_ai_session_private from public,anon,authenticated;
grant usage on schema novelight_ai_session_private to service_role;
create function novelight_ai_session_private.session_exists(p_session_id uuid,p_actor_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.sessions s where s.id=p_session_id and s.user_id=p_actor_id
   and (s.not_after is null or s.not_after>pg_catalog.now()));
$$;
revoke all on function novelight_ai_session_private.session_exists(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function novelight_ai_session_private.session_exists(uuid,uuid) to service_role;
-- Public Data API facade is INVOKER, service-only. The privileged body remains
-- private and is NOT an exposed SECURITY DEFINER RPC or browser capability.
create function public.novelight_ai_session_exists(p_session_id uuid,p_actor_id uuid)
returns boolean language plpgsql stable security invoker set search_path='' as $$
begin
 if current_user<>'service_role' then raise exception using errcode='42501',message='AI server observer required'; end if;
 return novelight_ai_session_private.session_exists(p_session_id,p_actor_id);
end;
$$;
revoke all on function public.novelight_ai_session_exists(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.novelight_ai_session_exists(uuid,uuid) to service_role;
commit;
