-- Read-only Staging snapshot. Compare to authenticated host ledgerBase.
begin read only;
set local timezone='UTC';
with rows_after_trial as (
  select * from public.novelight_ai_usage_requests
  where created_at > timestamptz '2026-12-24 06:32:36.248821+00'
), counts as (
  select feature_key, count(*) as uses from rows_after_trial
  where status='settled' group by feature_key
)
select
  encode(sha256(convert_to(string_agg(to_jsonb(t)::text,',' order by t.id),'UTF8')),'hex') as digest,
  count(*) as rows,
  count(*) filter(where status='reserved') as held,
  sum(case when status='reserved' then ceiling_micros else charged_micros end) as "totalMicros",
  (select coalesce(jsonb_object_agg(feature_key,uses),'{}') from counts) as counts,
  (select 824468322-coalesce(sum(case when feature_key='art-generation'
    then (trial_receipt->>'inputTokens')::bigint*5000+(trial_receipt->>'outputTokens')::bigint*30000
    else ceil(charged_micros::numeric*1000/231) end),0)
    from rows_after_trial where status='settled') as remaining
from public.novelight_ai_usage_requests t;
rollback;
