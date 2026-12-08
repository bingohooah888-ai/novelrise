-- SCOUT Stage 1 consolidated REVIEW ONLY: DRAFT, DO NOT APPLY to Staging beta or Production.
-- This file is deliberately outside supabase/migrations.
-- Requires a separately approved formal release cutover.
-- Pinned PR #2935 HEAD 5cdf0d0c1ac4a33c95eec759efb586ed99f68cd6.
-- Existing historical Point and XP rows remain unchanged; the old Point unit is unverified.
-- S1-S6, O1-O4, T1-T7 are isolated component/integration evidence, not a release approval.
-- Only Level progression, read rewards and formal-only Wallet are in Stage 1.
-- Maintenance, comment rewards, exchange and AI remain disabled. No automatic activation.
-- Requires candidate-specific full cohort reconciliation, writer fence, restore proof,
-- trusted fixed release timestamp, verified existing ACL, real source ordering, read-only
-- API integration and explicit approval before actual cutover. No executable attachments.
-- This combined draft is untested as a whole; ROLLBACK is mandatory.

begin;

-- Future release: remove the *beta XP cap and discovery exclusion* only at launch.
-- The existing trigger scout_xp_beta_level_cap remains attached, using this
-- replacement function. The historical beta record/ledger is never rewritten.
create or replace function public.novelight_cap_scout_xp_beta()
returns trigger
language plpgsql security definer set search_path = ''
as $formal_cutover$
begin
  -- Negative adjustment policy is unresolved: do not silently alter old ledger semantics.
  return new;
end
$formal_cutover$;


-- New readers need their formal state before the first authoritative XP event.
-- Do not attach an auth.users trigger before formal release approval.
create or replace function novelight_formal_private.initialize_beta_level(
  p_user_id uuid, p_release_at timestamptz
) returns jsonb
language plpgsql security definer set search_path = ''
as $stage1_beta$
declare
  v_created_at timestamptz;
  v_beta_xp bigint;
  v_level smallint;
  v_floor integer;
  v_next integer;
  v_has_level boolean;
  v_has_wallet boolean;
begin
  if p_user_id is null or p_release_at is null or p_release_at > clock_timestamp() then
    raise exception 'Verified account and elapsed release timestamp required';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'novelight:scout-formal-xp-review:v1:' || p_user_id::text,0));
  select created_at into v_created_at from auth.users where id=p_user_id;
  if v_created_at is null or v_created_at >= p_release_at then
    raise exception 'Not an eligible pre-release beta account';
  end if;
  select exists(select 1 from novelight_formal_private.scout_level_state where user_id=p_user_id),
         exists(select 1 from novelight_formal_private.scout_point_usage_wallets where user_id=p_user_id)
    into v_has_level,v_has_wallet;
  if v_has_level <> v_has_wallet then
    return jsonb_build_object('status','partial_opening_hold');
  end if;
  if exists(select 1 from public.scout_xp_ledger x where x.user_id=p_user_id and (x.occurred_at>=p_release_at or x.xp_value<0))
     or exists(select 1 from public.scout_point_ledger p where p.user_id=p_user_id and (p.occurred_at>=p_release_at or p.point_kind like 'formal_%' or (p.point_kind='level_up' and p.metadata->>'rule_version'='formal-scout-level-100-owner-20261110')))
     or exists(select 1 from novelight_formal_private.scout_xp_claim where user_id=p_user_id)
     or exists(select 1 from novelight_formal_private.scout_point_usage_credit_claims where user_id=p_user_id) then
    return jsonb_build_object('status','opening_history_requires_reconciliation');
  end if;
  select least(9570::bigint,greatest(0::bigint,coalesce(sum(x.xp_value),0)))
    into v_beta_xp from public.scout_xp_ledger x
   where x.user_id=p_user_id and x.xp_kind<>'light_seed_discovery' and x.occurred_at<p_release_at;
  select t.level,t.cumulative_xp into v_level,v_floor from public.scout_level_thresholds t
   where t.level<=30 and t.cumulative_xp<=v_beta_xp order by t.level desc limit 1;
  if v_level is null then raise exception 'Beta thresholds unavailable'; end if;
  if v_level<30 then
    select cumulative_xp into v_next from public.scout_level_thresholds where level=v_level+1;
    if v_next is null or v_next<=v_beta_xp then raise exception 'Beta threshold inconsistency'; end if;
  end if;
  -- Only an unused, independently reconciled pair may adopt the release anchor.
  -- This changes no economic amount or historical ledger row.
  if v_has_level then
    if not exists (
      select 1 from novelight_formal_private.scout_level_state s
      join novelight_formal_private.scout_point_usage_wallets w using(user_id)
      where s.user_id=p_user_id and s.current_level=v_level
        and s.highest_level=v_level and s.level_progress_xp=v_beta_xp-v_floor
        and s.revision=0 and s.last_review_end_at is null
        and s.review_anchor_at between v_created_at and p_release_at
        and w.available_points=0 and w.exchange_eligible_points=0
        and w.reserved_points=0 and w.held_points=0 and w.revision=0
        and not exists(select 1 from public.scout_xp_ledger x
          where x.user_id=p_user_id and x.occurred_at>=s.review_anchor_at)
    ) or exists(select 1 from novelight_formal_private.scout_review_claim c where c.user_id=p_user_id)
      or exists(select 1 from novelight_formal_private.scout_read_level_evidence e where e.reader_id=p_user_id)
      or exists(select 1 from novelight_formal_private.scout_point_usage_operations o where o.user_id=p_user_id)
    then
      return jsonb_build_object('status','existing_pair_requires_reconciliation');
    end if;
    update novelight_formal_private.scout_level_state
      set review_anchor_at=p_release_at where user_id=p_user_id;
    return jsonb_build_object('status','stage1_existing_pair_adopted','level',v_level,'progress',v_beta_xp-v_floor,'formal_available_points',0,'legacy_history_preserved',true);
  end if;
  insert into novelight_formal_private.scout_level_state(user_id,current_level,highest_level,level_progress_xp,review_anchor_at)
    values(p_user_id,v_level,v_level,(v_beta_xp-v_floor)::integer,p_release_at);
  insert into novelight_formal_private.scout_point_usage_wallets(user_id,available_points,exchange_eligible_points,reserved_points,held_points,revision)
    values(p_user_id,0,0,0,0,0);
  return jsonb_build_object('status','stage1_opening_initialized','level',v_level,'progress',v_beta_xp-v_floor,'formal_available_points',0,'legacy_history_preserved',true);
end
$stage1_beta$;


create or replace function novelight_formal_private.initialize_new_reader(
  p_user_id uuid, p_release_at timestamptz
) returns jsonb
language plpgsql security definer set search_path = ''
as $stage1_new$
declare
  v_signup timestamptz;
  v_has_level boolean;
  v_has_wallet boolean;
begin
  if p_user_id is null or p_release_at is null or p_release_at > clock_timestamp() then
    raise exception 'Verified account and elapsed release timestamp required';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'novelight:scout-formal-xp-review:v1:' || p_user_id::text,0));
  select created_at into v_signup from auth.users where id=p_user_id;
  if v_signup is null or v_signup<p_release_at or v_signup>clock_timestamp() then
    raise exception 'Not a post-release registered account';
  end if;
  select exists(select 1 from novelight_formal_private.scout_level_state where user_id=p_user_id),
         exists(select 1 from novelight_formal_private.scout_point_usage_wallets where user_id=p_user_id)
    into v_has_level,v_has_wallet;
  if v_has_level or v_has_wallet then
    return jsonb_build_object('status',case when v_has_level and v_has_wallet then 'existing_pair_requires_reconciliation' else 'partial_opening_hold' end);
  end if;
  if exists(select 1 from public.scout_xp_ledger where user_id=p_user_id)
     or exists(select 1 from public.scout_point_ledger where user_id=p_user_id)
     or exists(select 1 from novelight_formal_private.scout_xp_claim where user_id=p_user_id)
     or exists(select 1 from novelight_formal_private.scout_point_usage_credit_claims where user_id=p_user_id) then
    return jsonb_build_object('status','opening_history_requires_reconciliation');
  end if;
  insert into novelight_formal_private.scout_level_state(user_id,current_level,highest_level,level_progress_xp,review_anchor_at)
    values(p_user_id,1,1,0,v_signup);
  insert into novelight_formal_private.scout_point_usage_wallets(user_id,available_points,exchange_eligible_points,reserved_points,held_points,revision)
    values(p_user_id,0,0,0,0,0);
  return jsonb_build_object('status','stage1_new_reader_initialized','level',1,'formal_available_points',0);
end
$stage1_new$;

revoke all on function novelight_formal_private.initialize_beta_level(uuid,timestamptz)
  from public, anon, authenticated;
revoke all on function novelight_formal_private.initialize_new_reader(uuid,timestamptz)
  from public, anon, authenticated;
-- Proposed release-only grant (not executed):
-- grant execute on function novelight_formal_private.initialize_new_reader(uuid,timestamptz)
--   to service_role;

-- The live beta Level reward trigger uses lifetime XP and must not coexist
-- with formal Level reward issuance after the release cutover.
-- Release attachment step only, NOT executed by this review draft:
-- drop trigger if exists scout_xp_level_up_points on public.scout_xp_ledger;

-- Extend the previously verified private state writer, without replacing its
-- existing XP claim/review locks or changing the cumulative historical XP ledger.
create or replace function novelight_formal_private.apply_scout_xp(
  p_xp_id uuid
) returns jsonb
language plpgsql security definer set search_path = ''
as $formal_progress$
declare
  v_xp public.scout_xp_ledger%rowtype;
  v_state novelight_formal_private.scout_level_state%rowtype;
  v_progress integer;
  v_level smallint;
  v_required integer;
  v_promoted smallint;
  v_point_id uuid;
  v_lock_user uuid;
begin
  select * into v_xp from public.scout_xp_ledger where id=p_xp_id;
  if not found then raise exception 'source XP row not found'; end if;
  v_lock_user:=v_xp.user_id;
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'SCOUT formal review requires read committed isolation';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'novelight:scout-formal-xp-review:v1:' || v_lock_user::text,0));
  select * into v_xp from public.scout_xp_ledger where id=p_xp_id;
  if not found or v_xp.user_id is distinct from v_lock_user then
    raise exception 'SCOUT XP source changed during lock acquisition';
  end if;
  select * into v_state from novelight_formal_private.scout_level_state
    where user_id=v_xp.user_id for update;
  if not found then raise exception 'formal state not initialized'; end if;
  if exists(select 1 from novelight_formal_private.scout_xp_claim where xp_id=p_xp_id) then
    return jsonb_build_object('status','already_applied');
  end if;
  if v_xp.xp_value <= 0 then return jsonb_build_object('status','adjustment_policy_pending'); end if;
  if v_xp.occurred_at < v_state.review_anchor_at or
     (v_state.last_review_end_at is not null and v_xp.occurred_at < v_state.last_review_end_at) then
    return jsonb_build_object('status','closed_or_pre_release_window');
  end if;
  -- Stage 1: no maintenance boundary blocks progression. Preserve the
  -- original earning anchor and any genuine historic closed-window guard.
  -- OWNER-approved cap: a Lv.100 XP ledger event still gets a unique claim
  -- and counts in its 30-day maintenance window. Only Level progress stops.
  if v_state.current_level = 100 and v_state.level_progress_xp <> 0 then
    return jsonb_build_object('status','level_100_progress_invalid');
  end if;
  v_level := v_state.current_level;
  v_progress := v_state.level_progress_xp + v_xp.xp_value;
  if v_progress < 0 then raise exception 'XP integer overflow'; end if;
  while v_level < 100 loop
    if v_level < 30 then
      select next_t.cumulative_xp-current_t.cumulative_xp into v_required
        from public.scout_level_thresholds current_t
        join public.scout_level_thresholds next_t on next_t.level=current_t.level+1
       where current_t.level=v_level;
    else
      v_required := 400;
    end if;
    if v_required is null or v_required <= 0 then
      raise exception 'Formal threshold unavailable';
    end if;
    if v_progress < v_required then exit; end if;
    v_progress := v_progress-v_required;
    v_level := v_level+1;
  end loop;
  -- Keep the verified source XP unchanged in public.scout_xp_ledger.
  -- Surplus XP is discarded from *progression* only. The same transaction
  -- below records the xp_id claim and prevents another 50 Point award.
  if v_level=100 then v_progress:=0; end if;

  -- A level can be regained after demotion, but the original first-time
  -- reward is never paid twice. Existing event_key UNIQUE is reused.
  for v_promoted in (v_state.current_level+1)..v_level loop
    v_point_id:=null;
    insert into public.scout_point_ledger(
      user_id,source_xp_id,point_kind,point_value,status,event_key,occurred_at,metadata
    ) values (
      v_xp.user_id,v_xp.id,'level_up',50,'confirmed',
      'level_up:'||v_xp.user_id::text||':'||v_promoted::text,
      v_xp.occurred_at,
      jsonb_build_object('level',v_promoted,'rule_version','formal-scout-level-100-owner-20261110')
    ) on conflict(event_key) do nothing returning id into v_point_id;
    if v_point_id is not null then
      perform novelight_formal_private.credit_confirmed_formal_point_draft(
        v_point_id,v_state.review_anchor_at
      );
    end if;
  end loop;
  insert into novelight_formal_private.scout_xp_claim(xp_id,user_id)
  values(p_xp_id,v_xp.user_id);
  update novelight_formal_private.scout_level_state set
    current_level=v_level,
    highest_level=greatest(highest_level,v_level),
    level_progress_xp=v_progress,
    revision=revision+1
  where user_id=v_xp.user_id;
  return jsonb_build_object('status','applied','level',v_level,'progress',v_progress);
end
$formal_progress$;

revoke all on function novelight_formal_private.apply_scout_xp(uuid)
  from public, anon, authenticated;
-- Proposed release-only grant (not executed):
-- grant execute on function novelight_formal_private.apply_scout_xp(uuid)
--   to service_role;

create or replace function novelight_formal_private.review_scout_30_days(
  p_user_id uuid,
  p_as_of timestamptz
) returns jsonb
language plpgsql security definer
set search_path = ''
as $maintenance_deferred$
begin
  -- Stage 1: hard OFF, including direct RPC invocations. No review or claim.
  -- Stage 2 requires a separately approved maintenance start anchor,
  -- the F1-F6 source-finality protections and no retrospective demotion.
  return jsonb_build_object('status','maintenance_deferred');
end
$maintenance_deferred$;

-- Stage 1: bounded replay of pending XP without running maintenance.
-- Explicit service-side invocation only, no new Cron or automatic scheduler.
create or replace function novelight_formal_private.resume_pending_scout_xp(
  p_user_id uuid,p_as_of timestamptz,p_limit integer default 100
) returns jsonb
language plpgsql security definer set search_path = ''
as $resume_formal$
declare
  v_state novelight_formal_private.scout_level_state%rowtype;
  v_xp record;
  v_apply jsonb;
  v_seen integer:=0;
  v_applied integer:=0;
begin
  if p_user_id is null or p_as_of is null or p_as_of > clock_timestamp()
     or p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'Verified bounded replay request required';
  end if;
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'SCOUT formal review requires read committed isolation';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'novelight:scout-formal-xp-review:v1:' || p_user_id::text,0));
  select * into v_state from novelight_formal_private.scout_level_state
    where user_id=p_user_id for update;
  if not found then raise exception 'Formal state not initialized'; end if;
  for v_xp in
    select x.id,x.occurred_at from public.scout_xp_ledger x
    where x.user_id=p_user_id and x.occurred_at>=v_state.review_anchor_at
      and x.occurred_at<=p_as_of and not exists (
        select 1 from novelight_formal_private.scout_xp_claim cl where cl.xp_id=x.id
      )
    order by x.occurred_at,x.id limit p_limit
  loop
    v_seen:=v_seen+1;
    v_apply:=novelight_formal_private.apply_scout_xp(v_xp.id);
    if v_apply->>'status'<>'applied' and v_apply->>'status'<>'already_applied' then
      return jsonb_build_object('status','xp_hold','reason',v_apply->>'status',
        'xp_applied',v_applied,'reviews',0);
    end if;
    v_applied:=v_applied+1;
  end loop;
  -- A subsequent bounded page resumes the same unclaimed XP queue.
  if exists (
    select 1 from public.scout_xp_ledger x
    where x.user_id=p_user_id and x.occurred_at>=v_state.review_anchor_at
      and x.occurred_at<=p_as_of
      and not exists (
        select 1 from novelight_formal_private.scout_xp_claim cl where cl.xp_id=x.id
      )
  ) then
    return jsonb_build_object('status','more_pending','xp_applied',v_applied,
      'reviews',0,'candidates',v_seen);
  end if;
  return jsonb_build_object('status','caught_up','xp_applied',v_applied,
    'reviews',0,'candidates',v_seen);
end
$resume_formal$;

revoke all on function novelight_formal_private.resume_pending_scout_xp(uuid,timestamptz,integer)
  from public,anon,authenticated;
-- Proposed release-only grant (not executed):
-- grant execute on function novelight_formal_private.resume_pending_scout_xp(uuid,timestamptz,integer)
--   to service_role;

-- No new XP ledger, no duplicate XP source and no new scheduler.
-- Reuse the existing formal private apply_scout_xp() row lock and XP claim.
create or replace function novelight_formal_private.on_scout_xp_insert()
returns trigger
language plpgsql security definer set search_path = ''
as $formal_capture$
declare
  v_result jsonb;
begin
  -- Historical accounts must be initialized first. An uninitialized new user
  -- retains the XP ledger entry for explicit catch-up; do not auto-assign a level.
  if not exists (
    select 1 from novelight_formal_private.scout_level_state s
    where s.user_id = new.user_id
  ) then
    return new;
  end if;
  v_result := novelight_formal_private.apply_scout_xp(new.id);
  -- Closed/pre-release, invalid Lv100 and adjustment cases remain unclaimed.
  -- Stage 1 never invokes maintenance implicitly.
  if v_result->>'status' not in (
    'applied',
    'already_applied',
    'review_due_first',
    'closed_or_pre_release_window',
    'level_100_progress_invalid',
    'adjustment_policy_pending'
  ) then
    raise exception 'Unexpected formal XP application status: %',v_result->>'status';
  end if;
  return new;
end
$formal_capture$;

revoke all on function novelight_formal_private.on_scout_xp_insert()
  from public, anon, authenticated;
-- Proposed release-only grant (not executed):
-- grant execute on function novelight_formal_private.on_scout_xp_insert()
--   to service_role;

-- This trigger MUST be created only during the separately approved release
-- transaction: enabling it now would change the existing beta XP behavior.
-- Release attachment step only, NOT executed by this review draft:
-- create trigger scout_formal_xp_after_insert
-- after insert on public.scout_xp_ledger
-- for each row
-- execute function novelight_formal_private.on_scout_xp_insert();

-- Formal point rewards are issued atomically from the formal current Level state.\n-- This remains dormant; release sequencing and rollback require separate OWNER approval.

-- Stage 1 registration and read capture review delta.
-- Proposed release-only Auth hook, ordered before the existing Auth INSERT hooks.
-- The authoritative release instant is fixed in the future trigger definition,
-- never passed by an ordinary client. The existing initializer owns both writes.
CREATE OR REPLACE FUNCTION novelight_formal_private.on_auth_user_stage1_draft()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $stage1_signup$
DECLARE
  v_release_at timestamptz;
  v_result jsonb;
BEGIN
  IF TG_NARGS <> 1 THEN
    RAISE EXCEPTION 'Stage1 registration cutoff missing';
  END IF;
  v_release_at := TG_ARGV[0]::timestamptz;
  IF v_release_at IS NULL OR v_release_at > clock_timestamp()
     OR new.created_at IS NULL OR new.created_at < v_release_at THEN
    RAISE EXCEPTION 'Stage1 registration cutoff invalid';
  END IF;
  v_result := novelight_formal_private.initialize_new_reader(new.id,v_release_at);
  IF v_result->>'status' IS DISTINCT FROM 'stage1_new_reader_initialized' THEN
    RAISE EXCEPTION 'Stage1 registration initialization incomplete';
  END IF;
  RETURN new;
END
$stage1_signup$;
REVOKE ALL ON FUNCTION novelight_formal_private.on_auth_user_stage1_draft()
  FROM PUBLIC, anon, authenticated, service_role;

-- Replace only the existing read-capture function, keeping the original
-- award writer and durable read replay. Take the XP advisory lock BEFORE
-- the state-row lock. A missing initialized reader is not silently ignored.
CREATE OR REPLACE FUNCTION novelight_formal_private.on_valid_read_formal_draft()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $capture_read$
DECLARE
  v_state novelight_formal_private.scout_level_state%rowtype;
  v_award jsonb;
  v_queue jsonb;
BEGIN
  IF new.reader_id=new.author_id_snapshot THEN RETURN new; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'novelight:scout-formal-xp-review:v1:'||new.reader_id::text,0));
  SELECT * INTO v_state FROM novelight_formal_private.scout_level_state
    WHERE user_id=new.reader_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Stage1 reader not initialized'; END IF;
  IF new.qualified_at < v_state.review_anchor_at THEN RETURN new; END IF;
  INSERT INTO novelight_formal_private.scout_read_level_evidence(
    read_event_id,reader_id,qualified_at,scout_level,level_revision
  ) VALUES(new.id,new.reader_id,new.qualified_at,v_state.current_level,v_state.revision)
  ON CONFLICT(read_event_id) DO NOTHING;
  v_award:=novelight_formal_private.award_read_points_draft(new.id,v_state.review_anchor_at);
  IF v_award->>'status' NOT IN ('recorded','already_recorded')
     OR v_award->>'status' IS NULL THEN
    v_queue:=novelight_formal_private.enqueue_earning_draft('valid_read_qualified',new.id);
    IF v_queue->>'status' IS NULL OR v_queue->>'status' NOT IN
        ('pending','retry','leased','held','completed') THEN
      RAISE EXCEPTION 'Stage1 read award and replay unavailable';
    END IF;
  END IF;
  RETURN new;
END
$capture_read$;

-- Stage1 queue ingress is restricted to read events. No comment-award SQL
-- is invoked, copied or executed. Existing comment history is untouched.
CREATE OR REPLACE FUNCTION novelight_formal_private.enqueue_earning_draft(
  p_event_type text,p_event_id uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $earning_enqueue$
DECLARE v_state text;
BEGIN
  IF p_event_type IS DISTINCT FROM 'valid_read_qualified' OR p_event_id IS NULL THEN
    RETURN jsonb_build_object('status','unsupported_event');
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.valid_read_events WHERE id=p_event_id) THEN
    RETURN jsonb_build_object('status','source_missing');
  END IF;
  INSERT INTO novelight_formal_private.scout_earning_delivery(event_type,event_id,state)
    VALUES(p_event_type,p_event_id,'pending') ON CONFLICT(event_type,event_id) DO NOTHING;
  SELECT state INTO v_state FROM novelight_formal_private.scout_earning_delivery
    WHERE event_type=p_event_type AND event_id=p_event_id;
  RETURN jsonb_build_object('status',v_state);
END
$earning_enqueue$;

-- Reuse the existing lease protocol, but never select a comment event.
CREATE OR REPLACE FUNCTION novelight_formal_private.claim_earning_draft()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $earning_claim$
DECLARE v_row novelight_formal_private.scout_earning_delivery%rowtype;
DECLARE v_token uuid;
BEGIN
  SELECT * INTO v_row FROM novelight_formal_private.scout_earning_delivery
    WHERE event_type='valid_read_qualified'
      AND ((state IN ('pending','retry') AND next_attempt_at<=now())
        OR (state='leased' AND leased_until<now()))
    ORDER BY next_attempt_at,created_at,event_id
    FOR UPDATE SKIP LOCKED LIMIT 1;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','no_due_event'); END IF;
  v_token:=pg_catalog.gen_random_uuid();
  UPDATE novelight_formal_private.scout_earning_delivery
    SET state='leased',lease_token=v_token,leased_until=now()+interval '5 minutes',
        attempt_count=attempt_count+1,updated_at=now()
    WHERE event_type=v_row.event_type AND event_id=v_row.event_id;
  RETURN jsonb_build_object('status','leased','event_type',v_row.event_type,
    'event_id',v_row.event_id,'lease_token',v_token,
    'attempt_count',v_row.attempt_count+1,
    'moderation_decision',v_row.moderation_decision,
    'moderation_rule',v_row.moderation_rule);
END
$earning_claim$;

-- CREATE OR REPLACE preserves the prior owners and ACLs on existing functions.
-- Never grant a comment reward or moderation RPC in stage1.
-- Future candidate-specific acceptance must verify that all other comment
-- callers are disabled, not merely that the queue will not select them.

/* PROPOSED ATTACHMENTS, INTENTIONALLY NOT EXECUTABLE HERE.
   Integrate into a single separately approved cutover transaction only after
   complete cohort reconciliation, source trigger ordering review, bounded
   locking, atomic signup rollback, read-level evidence timing, and API tests.

CREATE TRIGGER novelight_00_scout_formal_reader_on_signup
AFTER INSERT ON auth.users FOR EACH ROW
EXECUTE FUNCTION novelight_formal_private.on_auth_user_stage1_draft('<fixed approved release timestamp>');

CREATE TRIGGER scout_formal_read_level_capture
AFTER INSERT ON public.valid_read_events FOR EACH ROW
EXECUTE FUNCTION novelight_formal_private.on_valid_read_formal_draft();

   Do not mount scout_formal_comment_enqueue. Do not activate a worker until
   its application ingress/dispatch gates independently enforce read-only
   event type. Do not enable the existing manual onboarding write endpoint
   alongside the Auth hook. Test these choices before any actual activation.
*/

rollback;
