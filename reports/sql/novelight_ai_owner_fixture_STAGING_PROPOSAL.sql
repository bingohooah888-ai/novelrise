-- Staging only. No grant, session, account, data or runtime change.
begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
select pg_advisory_xact_lock(471927,20261027);
do $policy$
declare
 fn regprocedure:='public.novelight_ai_trial_allowed(uuid,text,bigint,text,bigint)'::regprocedure;
 ddl text;
begin
 if not exists(select 1 from pg_proc where oid=fn and md5(prosrc)='1cdbeab58f3dd8623ed165d770593b27'
    and not prosecdef and has_function_privilege('service_role',oid,'execute')
    and not has_function_privilege('anon',oid,'execute')
    and not has_function_privilege('authenticated',oid,'execute'))
 or not exists(select 1 from pg_proc where oid='public.novelight_ai_trial_scope()'::regprocedure
    and md5(prosrc)='71381218b41ceddbc5ab18f6e6932e6f')
 or public.novelight_ai_trial_scope() is not null
 or not exists(select 1 from public.novelight_ai_runtime_settings where singleton=1 and not enabled
    and user_day_cap_micros=0 and user_month_cap_micros=0 and global_day_cap_micros=0 and global_month_cap_micros=0 for update)
 or (select count(*) from public.novelight_ai_usage_requests where status='reserved')<>1
 then raise exception 'Unexpected policy or active trial';end if;
 ddl:=replace(pg_get_functiondef(fn),$before$ if p_feature_key not in ('work-analysis','novel-bible','character-consistency','timeline-foreshadowing',
   'writing-assistant','promotion-assistant','virtual-beta-reader','thumbnail-coordinator',
   'title-synopsis-ab','publishing-preparation') then return false; end if;
$before$,$after$ if (s->>'synthetic_only'='true' and s->>'batch_id' is not null
     and s->>'fixture_role'=('{"analytics-copilot":"author","reader-dropoff-analysis":"author","target-reader-analysis":"author","natural-search-ai":"reader","discovery-assistant":"reader","who-is-this-character":"reader","spoiler-safe-recap":"reader","spoiler-safe-glossary":"reader","comment-summary":"author","comment-reply-assistant":"author","spoiler-comment-detection":"reader","author-growth-report":"author","comment-moderation":"admin","report-triage":"admin","abuse-analysis":"admin","classification-anomaly":"admin","policy-risk-review":"admin","inquiry-assistant":"admin","official-faq-assistant":"admin","error-log-summary":"admin","kpi-anomaly":"admin"}'::jsonb->>p_feature_key)) is not true
 or (select count(distinct feature_key) from public.novelight_ai_usage_requests
     where actor_id=p_actor_id and status='settled' and feature_key in ('work-analysis','novel-bible','character-consistency','timeline-foreshadowing',
   'writing-assistant','promotion-assistant','virtual-beta-reader','thumbnail-coordinator',
   'title-synopsis-ab','publishing-preparation'))<>10
 then return false; end if;
$after$);
 execute replace(ddl,'prior_count>=10','prior_count>=31');
 if not exists(select 1 from pg_proc where oid=fn and md5(prosrc)='cbffe63ace4caf7b74aaedad8d52423d' and not prosecdef)
 or public.novelight_ai_trial_scope() is not null
 then raise exception 'Policy mismatch';end if;
end $policy$;
commit;
