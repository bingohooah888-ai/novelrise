-- New cohort RPC only, in the existing disposable CI replay DB. No external IO.
begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
do $$ begin
 if current_database()<>'novelight_migration_replay' then raise exception 'Disposable DB required'; end if;
end $$;
insert into auth.users(id,email) values
 ('77777777-7777-4777-8777-777777777774','minimum-cohort-owner@example.invalid'),
 ('77777777-7777-4777-8777-777777777775','minimum-cohort-other@example.invalid');
insert into public.profiles(id,display_name,plan) values
 ('77777777-7777-4777-8777-777777777774','Synthetic cohort owner','standard')
on conflict(id) do update set plan=excluded.plan;
insert into public.novels(id,user_id) values(876123456789002,'77777777-7777-4777-8777-777777777774');
create temporary table minimum_cohort_seed on commit drop as
 select gen_random_uuid() as exposure_id,'visitor:minimum:'||g.label||':'||viewer as viewer,
   event.number,now()-event.age as occurred_at
 from (values('new'),('returning')) g(label)
 cross join generate_series(1,50) as series(viewer)
 cross join (values(1,interval '40 days'),(1,interval '5 days'),(2,interval '3 days')) event(number,age)
 where not(g.label='new' and event.age=interval '40 days')
   and not(event.number=2 and viewer>25);
-- Omit one returning viewer initially: suppression must hide BOTH groups.
insert into public.novel_exposure_events
 (id,viewer_key,viewer_id,surface,novel_id_snapshot,author_id_snapshot,plan_snapshot,rule_version,exposed_at,exposure_hour,allocation_reason)
 select exposure_id,viewer,null,'home_discovery','876123456789002','77777777-7777-4777-8777-777777777774',
   'standard','minimum-ai',occurred_at,date_trunc('hour',occurred_at),'balanced'
 from minimum_cohort_seed where viewer<>'visitor:minimum:returning:50';
insert into public.novel_exposure_conversions
 (exposure_id,viewer_key_snapshot,novel_id_snapshot,author_id_snapshot,event_type,episode_id_snapshot,episode_number_snapshot,converted_at)
 select s.exposure_id,s.viewer,'876123456789002','77777777-7777-4777-8777-777777777774',
   'episode_read_10s','synthetic-episode-'||s.number,s.number,s.occurred_at
 from minimum_cohort_seed s where s.viewer<>'visitor:minimum:returning:50';
set local role authenticated;
select set_config('request.jwt.claim.sub','77777777-7777-4777-8777-777777777774',true);
do $$ declare rows integer; total bigint; begin
 select count(*),sum(started)+sum(continued) into rows,total from public.novelight_author_reader_cohorts('876123456789002',30);
 if rows<>2 or total<>0 then raise exception 'Small comparison cell leaked'; end if;
end $$;
reset role;
insert into public.novel_exposure_events
 (id,viewer_key,viewer_id,surface,novel_id_snapshot,author_id_snapshot,plan_snapshot,rule_version,exposed_at,exposure_hour,allocation_reason)
 select exposure_id,viewer,null,'home_discovery','876123456789002','77777777-7777-4777-8777-777777777774',
   'standard','minimum-ai',occurred_at,date_trunc('hour',occurred_at),'balanced'
 from minimum_cohort_seed where viewer='visitor:minimum:returning:50';
insert into public.novel_exposure_conversions
 (exposure_id,viewer_key_snapshot,novel_id_snapshot,author_id_snapshot,event_type,episode_id_snapshot,episode_number_snapshot,converted_at)
 select s.exposure_id,s.viewer,'876123456789002','77777777-7777-4777-8777-777777777774',
   'episode_read_10s','synthetic-episode-'||s.number,s.number,s.occurred_at
 from minimum_cohort_seed s where s.viewer='visitor:minimum:returning:50';
set local role authenticated;
do $$ declare rows integer; low_start bigint; high_start bigint; low_cont bigint; high_cont bigint; begin
 select count(*),min(started),max(started),min(continued),max(continued)
 into rows,low_start,high_start,low_cont,high_cont from public.novelight_author_reader_cohorts('876123456789002',30);
 if rows<>2 or low_start<>50 or high_start<>50 or low_cont<>25 or high_cont<>25
 then raise exception 'Owned Standard cohort aggregation incorrect'; end if;
end $$;
-- A real authenticated different subject must not read the owned cohorts.
select set_config('request.jwt.claim.sub','77777777-7777-4777-8777-777777777775',true);
do $$ begin
 begin perform public.novelight_author_reader_cohorts('876123456789002',30); raise exception 'Other owner admitted';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.profiles set plan='free' where id='77777777-7777-4777-8777-777777777774';
set local role authenticated;
select set_config('request.jwt.claim.sub','77777777-7777-4777-8777-777777777774',true);
do $$ begin
 begin perform public.novelight_author_reader_cohorts('876123456789002',30); raise exception 'Free plan admitted';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
