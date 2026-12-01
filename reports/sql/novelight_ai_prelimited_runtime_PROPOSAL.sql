-- LOCAL PROPOSAL ONLY. Never applied by this change. Keep AI OFF and all
-- budgets zero. Reuses the existing runtime settings and usage request ledger.
begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
do $$ begin
  if exists(select 1 from public.novelight_ai_runtime_settings where enabled
    or user_day_cap_micros<>0 or user_month_cap_micros<>0
    or global_day_cap_micros<>0 or global_month_cap_micros<>0) then
    raise exception 'AI must remain stopped with zero budgets'; end if;
  if exists(select 1 from public.novelight_ai_usage_requests
    group by actor_id,request_hash having count(*)>1) then
    raise exception 'Existing duplicate history requires separate review'; end if;
end $$;
alter table public.novelight_ai_usage_requests
  add column if not exists dispatch_claimed boolean not null default false;
create unique index if not exists novelight_ai_operation_once
  on public.novelight_ai_usage_requests(actor_id,request_hash);

create or replace function public.novelight_ai_reserve_usage(
  p_actor_id uuid,p_feature_key text,p_work_id bigint,p_ceiling_micros bigint,p_request_hash text
) returns uuid language plpgsql security invoker set search_path='' as $$
declare
  v_config public.novelight_ai_runtime_settings%rowtype;
  v_today date := (pg_catalog.timezone('Asia/Tokyo',now()))::date;
  v_month date := date_trunc('month',v_today::timestamp)::date;
  v_user_day bigint;v_user_month bigint;v_global_day bigint;v_global_month bigint;v_id uuid;
begin
  if current_user<>'service_role' then raise exception using errcode='42501',message='AI service access required'; end if;
  if p_actor_id is null or p_feature_key is null or char_length(p_feature_key) not between 1 and 80
    or p_ceiling_micros is null or p_ceiling_micros not between 1 and 10000000000
    or p_request_hash is null or p_request_hash !~ '^[a-f0-9]{64}$'
  then raise exception using errcode='22023',message='Invalid AI reservation'; end if;
  perform pg_catalog.pg_advisory_xact_lock(471927,20261027);
  select * into v_config from public.novelight_ai_runtime_settings where singleton=1 for update;
  if not found or v_config.enabled is not true then return null; end if;
  -- Limited text rollout: enforce the proved 0.90USD batch bound UNDER the
  -- same lock as admission. The host also checks this immediately pre-send.
  -- These accounting units are not a statement of actual FX or JPY billing.
  if v_config.user_day_cap_micros>338886259
    or v_config.user_month_cap_micros>338886259
    or v_config.global_day_cap_micros>338886259
    or v_config.global_month_cap_micros>338886259 then return null; end if;
  -- Operation idempotency has no midnight/month reset.
  if exists(select 1 from public.novelight_ai_usage_requests
    where actor_id=p_actor_id and request_hash=p_request_hash) then return null; end if;
  -- Every unresolved reservation carries its full ceiling into every future
  -- period. A killed worker or timed-out POST is never assumed unbilled.
  select
    coalesce(sum(case when status='reserved' then ceiling_micros else charged_micros end)
      filter(where actor_id=p_actor_id and (requested_jst_day=v_today or
        (pg_catalog.timezone('Asia/Tokyo',settled_at))::date=v_today or status='reserved')),0),
    coalesce(sum(case when status='reserved' then ceiling_micros else charged_micros end)
      filter(where actor_id=p_actor_id and (requested_jst_day>=v_month or
        (pg_catalog.timezone('Asia/Tokyo',settled_at))::date>=v_month or status='reserved')),0),
    coalesce(sum(case when status='reserved' then ceiling_micros else charged_micros end)
      filter(where requested_jst_day=v_today or
        (pg_catalog.timezone('Asia/Tokyo',settled_at))::date=v_today or status='reserved'),0),
    coalesce(sum(case when status='reserved' then ceiling_micros else charged_micros end)
      filter(where requested_jst_day>=v_month or
        (pg_catalog.timezone('Asia/Tokyo',settled_at))::date>=v_month or status='reserved'),0)
    into v_user_day,v_user_month,v_global_day,v_global_month
  from public.novelight_ai_usage_requests
  where (requested_jst_day between v_month and v_today) or status='reserved'
    or (pg_catalog.timezone('Asia/Tokyo',settled_at))::date between v_month and v_today;
  if v_user_day+p_ceiling_micros>v_config.user_day_cap_micros
    or v_user_month+p_ceiling_micros>v_config.user_month_cap_micros
    or v_global_day+p_ceiling_micros>v_config.global_day_cap_micros
    or v_global_month+p_ceiling_micros>v_config.global_month_cap_micros then return null; end if;
  insert into public.novelight_ai_usage_requests(actor_id,work_id,feature_key,request_hash,requested_jst_day,ceiling_micros)
    values(p_actor_id,p_work_id,p_feature_key,p_request_hash,v_today,p_ceiling_micros) returning id into v_id;
  return v_id;
end $$;

create or replace function public.novelight_ai_claim_dispatch(
  p_reservation_id uuid,p_actor_id uuid,p_feature_key text,p_work_id bigint,p_request_hash text
) returns boolean language plpgsql security invoker set search_path='' as $$
declare
  v_enabled boolean;v_id uuid;
begin
  if current_user<>'service_role' then raise exception using errcode='42501',message='AI service access required'; end if;
  if p_reservation_id is null or p_actor_id is null or p_feature_key is null
    or p_request_hash is null or p_request_hash !~ '^[a-f0-9]{64}$' then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(471927,20261027);
  select enabled into v_enabled from public.novelight_ai_runtime_settings where singleton=1 for update;
  if v_enabled is not true then return false; end if;
  -- One active or uncertain POST globally. New dispatches remain blocked until
  -- a terminal usage receipt is settled or a separate operator review occurs.
  if exists(select 1 from public.novelight_ai_usage_requests
    where status='reserved' and dispatch_claimed) then return false; end if;
  update public.novelight_ai_usage_requests set dispatch_claimed=true
  where id=p_reservation_id and actor_id=p_actor_id and feature_key=p_feature_key
    and work_id is not distinct from p_work_id and request_hash=p_request_hash
    and status='reserved' and not dispatch_claimed returning id into v_id;
  return v_id is not null;
end $$;
revoke all on function public.novelight_ai_claim_dispatch(uuid,uuid,text,bigint,text) from public,anon,authenticated;
grant execute on function public.novelight_ai_claim_dispatch(uuid,uuid,text,bigint,text) to service_role;
-- No grants or RLS rules on existing tables are broadened. No setting is enabled.
do $$ begin
  if exists(select 1 from public.novelight_ai_runtime_settings where enabled
    or user_day_cap_micros<>0 or user_month_cap_micros<>0
    or global_day_cap_micros<>0 or global_month_cap_micros<>0) then
    raise exception 'Stop/zero-budget invariant changed'; end if;
end $$;
commit;
