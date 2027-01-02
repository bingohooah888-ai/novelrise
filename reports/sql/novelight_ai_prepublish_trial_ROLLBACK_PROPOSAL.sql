-- First apply STOP.sql. After any real/reserved/settled history, retain schema
-- and financial/idempotency evidence. Never delete ledger rows to force rollback.
begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
select pg_advisory_xact_lock(471927,20261027);
do $$ begin
 if public.novelight_ai_trial_scope() is not null or exists(select 1 from public.novelight_ai_usage_requests)
 or exists(select 1 from public.novelight_ai_runtime_settings where enabled or user_day_cap_micros<>0 or user_month_cap_micros<>0 or global_day_cap_micros<>0 or global_month_cap_micros<>0)
 then raise exception 'Retain stopped schema and financial history'; end if;
end $$;
drop function public.novelight_ai_claim_trial(uuid,uuid,text,bigint,text);
drop function public.novelight_ai_reserve_trial(uuid,text,bigint,bigint,text);
drop function public.novelight_ai_trial_allowed(uuid,text,bigint,text,bigint);
drop function public.novelight_ai_trial_scope();
alter table public.novelight_ai_usage_requests drop column trial_receipt;
-- dispatch_claimed/index may predate this proposal. Leave them for the exact
-- captured baseline restoration, only when ledger is empty and dependency safe.
commit;
