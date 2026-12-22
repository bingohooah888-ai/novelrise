-- Staging only. Inspect one NEW grant after closing dispatch and waiting for
-- in-flight requests. Bind the approved UID, operationHash and original UTC
-- window locally in a trusted SQL session. Never use a previous reservation.
-- No returned state authorizes retry, release, refund, or another settlement.
begin read only;
set local statement_timeout = '4s';
with grant_input as (
  select null::uuid as actor, null::text as operation_hash,
         null::timestamptz as issued, null::timestamptz as expires
), valid as (
  select * from grant_input
  where encode(sha256(convert_to(actor::text,'UTF8')),'hex')='d67f8174e98f0df7e13e2341d3a40e24bd782f65acff77ae25f73686f960dccd'
    and operation_hash ~ '^[a-f0-9]{64}$'
    and issued >= timestamptz '2026-12-21 00:00:00+09'
    and expires - issued between interval '1 second' and interval '10 minutes'
    and expires <= now()
), candidate as (
  select r.status, r.dispatch_claimed, r.charged_micros, r.settled_at,
         r.trial_receipt ->> 'outcome' as receipt
  from valid v join public.novelight_ai_usage_requests r
    on r.actor_id = v.actor and r.request_hash = v.operation_hash
  where r.feature_key = 'prepublish-check' and r.work_id = 7072
    and r.created_at between v.issued and v.expires
    and r.ceiling_micros = 250000000
)
select (select count(*) = 1 and bool_and(not enabled and
         user_day_cap_micros = 0 and user_month_cap_micros = 0 and
         global_day_cap_micros = 0 and global_month_cap_micros = 0)
        from public.novelight_ai_runtime_settings) as global_stop,
       case
         when not exists (select 1 from valid) then 'invalid_or_unexpired_scope'
         when (select count(*) from candidate) <> 1 then 'missing_or_ambiguous_hold'
         when exists (select 1 from candidate where status = 'settled'
           and dispatch_claimed and receipt = 'terminal_receipt'
           and settled_at is not null and charged_micros between 0 and 250000000)
           then 'settled_recorded_verify_amount'
         when exists (select 1 from candidate where status = 'reserved'
           and dispatch_claimed and receipt = 'terminal_receipt')
           then 'terminal_receipt_hold_for_review'
         when exists (select 1 from candidate where status = 'reserved'
           and not dispatch_claimed and receipt is null) then 'unclaimed_hold'
         else 'uncertain_hold'
       end as disposition;
rollback;
