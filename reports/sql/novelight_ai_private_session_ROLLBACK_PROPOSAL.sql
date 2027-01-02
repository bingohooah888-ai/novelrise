-- Unapplied, exact observer-only restoration; never changes auth objects.
begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
do $$ begin
 if exists(select 1 from public.novelight_ai_runtime_settings where enabled or
   user_day_cap_micros<>0 or user_month_cap_micros<>0 or global_day_cap_micros<>0 or global_month_cap_micros<>0)
 then raise exception 'AI must remain stopped'; end if;
end $$;
drop function public.novelight_ai_session_exists(uuid,uuid);
drop function novelight_ai_session_private.session_exists(uuid,uuid);
drop schema novelight_ai_session_private;
commit;
