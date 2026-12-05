-- UNEXECUTED rollback for a separately approved empty, stopped Staging trial.
-- Refuses to remove any real financial/dispatch history. With real history,
-- stop execution and retain the ledger/schema for manual reconciliation.
begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
do $$ begin
 if exists(select 1 from public.novelight_ai_runtime_settings where enabled
  or user_day_cap_micros<>0 or user_month_cap_micros<>0
  or global_day_cap_micros<>0 or global_month_cap_micros<>0)
  or exists(select 1 from public.novelight_ai_usage_requests)
 then raise exception 'Rollback requires OFF, zero budgets and empty ledger'; end if;
end $$;
drop function if exists public.novelight_ai_claim_dispatch(uuid,uuid,text,bigint,text);
drop index if exists public.novelight_ai_operation_once;
alter table public.novelight_ai_usage_requests drop column if exists dispatch_claimed;
create or replace function public.novelight_ai_reserve_usage(
  p_actor_id uuid,
  p_feature_key text,
  p_work_id bigint,
  p_ceiling_micros bigint,
  p_request_hash text
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_config public.novelight_ai_runtime_settings%rowtype;
  v_today date := (pg_catalog.timezone('Asia/Tokyo', now()))::date;
  v_user_day bigint;
  v_user_month bigint;
  v_global_day bigint;
  v_global_month bigint;
  v_id uuid;
begin
  if current_user <> 'service_role' then
    raise exception using errcode = '42501', message = 'AI service access required';
  end if;
  if p_actor_id is null or p_feature_key is null
    or pg_catalog.char_length(p_feature_key) not between 1 and 80
    or p_request_hash is null or p_request_hash !~ '^[a-f0-9]{64}$'
    or p_ceiling_micros is null or p_ceiling_micros not between 1 and 10000000000
  then
    raise exception using errcode = '22023', message = 'Invalid AI usage request';
  end if;

  -- Serialized admission across instances: no in-memory billing counters.
  perform pg_catalog.pg_advisory_xact_lock(471927, 20261027);
  select * into v_config from public.novelight_ai_runtime_settings
    where singleton = 1 for update;
  if not found or v_config.enabled is not true then return null; end if;

  if exists (
    select 1 from public.novelight_ai_usage_requests
    where actor_id = p_actor_id and request_hash = p_request_hash
      and requested_jst_day = v_today
  ) then
    return null;
  end if;

  select
    coalesce(sum(case when status = 'reserved' then ceiling_micros else charged_micros end)
      filter (where actor_id = p_actor_id and requested_jst_day = v_today), 0),
    coalesce(sum(case when status = 'reserved' then ceiling_micros else charged_micros end)
      filter (where actor_id = p_actor_id and date_trunc('month', requested_jst_day::timestamp) =
        date_trunc('month', v_today::timestamp)), 0),
    coalesce(sum(case when status = 'reserved' then ceiling_micros else charged_micros end)
      filter (where requested_jst_day = v_today), 0),
    coalesce(sum(case when status = 'reserved' then ceiling_micros else charged_micros end)
      filter (where date_trunc('month', requested_jst_day::timestamp) =
        date_trunc('month', v_today::timestamp)), 0)
  into v_user_day, v_user_month, v_global_day, v_global_month
  from public.novelight_ai_usage_requests
  where requested_jst_day >= date_trunc('month', v_today::timestamp)::date
    and requested_jst_day <= v_today;

  if v_user_day + p_ceiling_micros > v_config.user_day_cap_micros
    or v_user_month + p_ceiling_micros > v_config.user_month_cap_micros
    or v_global_day + p_ceiling_micros > v_config.global_day_cap_micros
    or v_global_month + p_ceiling_micros > v_config.global_month_cap_micros
  then
    return null;
  end if;

  insert into public.novelight_ai_usage_requests (
    actor_id, work_id, feature_key, request_hash, requested_jst_day, ceiling_micros
  ) values (
    p_actor_id, p_work_id, p_feature_key, p_request_hash, v_today, p_ceiling_micros
  ) returning id into v_id;
  return v_id;
end
$$;


commit;
