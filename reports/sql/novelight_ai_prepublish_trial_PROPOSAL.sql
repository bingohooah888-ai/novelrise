-- Inert proposal. Activate only by replacing the NULL scope with the exact
-- approved actor/work/operation hash, issued_at/expires_at and <=250 JPY cap.
-- Uses the existing ledger; global STOP and all normal budgets stay zero.
begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
do $$ begin
 if (select count(*) from public.novelight_ai_runtime_settings)<>1
 or exists(select 1 from public.novelight_ai_runtime_settings where enabled or user_day_cap_micros<>0 or user_month_cap_micros<>0 or global_day_cap_micros<>0 or global_month_cap_micros<>0)
 then raise exception 'Global STOP/zero budgets required'; end if;
 if to_regprocedure('public.novelight_ai_trial_scope()') is not null then raise exception 'Existing trial scope collision'; end if;
end $$;
alter table public.novelight_ai_usage_requests add column if not exists dispatch_claimed boolean not null default false;
alter table public.novelight_ai_usage_requests add column trial_receipt jsonb;
create unique index if not exists novelight_ai_operation_once on public.novelight_ai_usage_requests(actor_id,request_hash);
create function public.novelight_ai_trial_scope() returns jsonb language sql security invoker set search_path='' as $$select null::jsonb$$;
create function public.novelight_ai_trial_allowed(p_actor_id uuid,p_feature_key text,p_work_id bigint,p_request_hash text,p_ceiling_micros bigint)
returns boolean language plpgsql security invoker set search_path='' as $$
declare s jsonb;
begin
 if current_user<>'service_role' then return false; end if;
 s:=public.novelight_ai_trial_scope();
 return coalesce(s is not null and s->>'actor_id'=p_actor_id::text and p_feature_key='prepublish-check'
 and p_work_id=5991 and (s->>'work_id')::bigint=p_work_id and s->>'request_hash'=p_request_hash
 and p_request_hash ~ '^[a-f0-9]{64}$' and p_ceiling_micros between 1 and 250000000
 and (s->>'cap_micros')::bigint between p_ceiling_micros and 250000000
 and (s->>'issued_at')::timestamptz<=clock_timestamp() and (s->>'expires_at')::timestamptz>clock_timestamp()
 and (s->>'expires_at')::timestamptz-(s->>'issued_at')::timestamptz between interval '1 second' and interval '1 hour'
 -- Ownership/session are verified by the existing JWT/RLS Reader at the host.
 -- This service-only budget boundary consumes an exact pre-approved identity;
 -- it must not acquire business-table RLS bypass or extra grants.
 and (select count(*)=1 and bool_and(not enabled and user_day_cap_micros=0 and user_month_cap_micros=0 and global_day_cap_micros=0 and global_month_cap_micros=0) from public.novelight_ai_runtime_settings),false);
exception when others then return false;
end $$;
create function public.novelight_ai_reserve_trial(p_actor_id uuid,p_feature_key text,p_work_id bigint,p_ceiling_micros bigint,p_request_hash text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare v_id uuid;
begin
 if current_user<>'service_role' then raise exception using errcode='42501',message='Service required'; end if;
 perform pg_advisory_xact_lock(471927,20261027);
 perform 1 from public.novelight_ai_runtime_settings where singleton=1 for update;
 if not public.novelight_ai_trial_allowed(p_actor_id,p_feature_key,p_work_id,p_request_hash,p_ceiling_micros)
 or exists(select 1 from public.novelight_ai_usage_requests where (actor_id=p_actor_id and request_hash=p_request_hash) or status='reserved') then return null; end if;
 insert into public.novelight_ai_usage_requests(actor_id,work_id,feature_key,request_hash,requested_jst_day,ceiling_micros)
 values(p_actor_id,p_work_id,p_feature_key,p_request_hash,(timezone('Asia/Tokyo',now()))::date,p_ceiling_micros) returning id into v_id;
 return v_id;
end $$;
create function public.novelight_ai_claim_trial(p_reservation_id uuid,p_actor_id uuid,p_feature_key text,p_work_id bigint,p_request_hash text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare r public.novelight_ai_usage_requests%rowtype; v_id uuid;
begin
 if current_user<>'service_role' then raise exception using errcode='42501',message='Service required'; end if;
 perform pg_advisory_xact_lock(471927,20261027);
 perform 1 from public.novelight_ai_runtime_settings where singleton=1 for update;
 select * into r from public.novelight_ai_usage_requests where id=p_reservation_id for update;
 if not found or not public.novelight_ai_trial_allowed(p_actor_id,p_feature_key,p_work_id,p_request_hash,r.ceiling_micros)
 or exists(select 1 from public.novelight_ai_usage_requests where status='reserved' and dispatch_claimed) then return false; end if;
 update public.novelight_ai_usage_requests set dispatch_claimed=true
 where id=p_reservation_id and actor_id=p_actor_id and work_id=p_work_id and feature_key=p_feature_key and request_hash=p_request_hash and status='reserved' and not dispatch_claimed returning id into v_id;
 return v_id is not null;
end $$;
revoke all on function public.novelight_ai_trial_scope(),public.novelight_ai_trial_allowed(uuid,text,bigint,text,bigint),public.novelight_ai_reserve_trial(uuid,text,bigint,bigint,text),public.novelight_ai_claim_trial(uuid,uuid,text,bigint,text) from public,anon,authenticated;
grant execute on function public.novelight_ai_trial_scope(),public.novelight_ai_trial_allowed(uuid,text,bigint,text,bigint),public.novelight_ai_reserve_trial(uuid,text,bigint,bigint,text),public.novelight_ai_claim_trial(uuid,uuid,text,bigint,text) to service_role;
commit;
