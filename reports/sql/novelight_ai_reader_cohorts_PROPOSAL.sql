-- LOCAL IMPLEMENTATION ONLY. Not applied to any database.
-- Existing 10-second exposure conversions, not completed reads or demographics.
begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
do $$ begin
  if pg_catalog.to_regprocedure('public.novelight_author_reader_cohorts(text,integer)') is not null then
    raise exception 'Existing cohort RPC must not be overwritten'; end if;
end $$;
create or replace function public.novelight_author_reader_cohorts(
  p_novel_id text, p_days integer default 30
) returns table(novel_id text, days integer, cohort_group text, started bigint, continued bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_start timestamptz := now() - pg_catalog.make_interval(days => p_days);
begin
  if v_uid is null or p_days not in (7,30,90) or p_days is null
    or not exists(select 1 from public.novels n where n.id::text=p_novel_id and n.user_id=v_uid)
    or not exists(select 1 from public.profiles p where p.id=v_uid and p.plan in('standard','premium'))
  then raise exception using errcode='42501', message='Author cohort access unavailable'; end if;
  -- Do not infer historical episode positions from today's edited metadata.
  if exists(select 1 from public.novel_exposure_conversions c
    where c.author_id_snapshot=v_uid and c.novel_id_snapshot=p_novel_id
      and c.event_type='episode_read_10s'
      and (c.episode_number_snapshot is null or nullif(c.viewer_key_snapshot,'') is null))
  then raise exception using errcode='22023', message='Cohort evidence incomplete'; end if;
  return query
  with reads as materialized (
    select c.viewer_key_snapshot as viewer,c.episode_number_snapshot as number,c.converted_at as at
    from public.novel_exposure_conversions c
    where c.author_id_snapshot=v_uid and c.novel_id_snapshot=p_novel_id
      and c.event_type='episode_read_10s' and c.converted_at < now()
  ), anchors as (
    select r.viewer,min(r.at) filter(where r.number=1) as first_ever,
      min(r.at) filter(where r.number=1 and r.at>=v_start) as first_in_window
    from reads r group by r.viewer
  ), cohorts as (
    select a.viewer,case when a.first_ever<v_start then 'returning_to_work' else 'new_to_work' end as label,
      exists(select 1 from reads r where r.viewer=a.viewer and r.number=2 and r.at>a.first_in_window) as did_continue
    from anchors a where a.first_in_window is not null
  ), counts as (
    select g.label,count(c.viewer) as starts,count(c.viewer) filter(where c.did_continue) as continuations
    from (values ('new_to_work'::text),('returning_to_work'::text)) g(label)
    left join cohorts c on c.label=g.label group by g.label
  ), permitted as (
    select pg_catalog.bool_and(starts>=50 and continuations>=10 and starts-continuations>=10) as safe from counts
  )
  select p_novel_id,p_days,c.label,
    case when p.safe then c.starts else 0 end,
    case when p.safe then c.continuations else 0 end
  from counts c cross join permitted p;
end $$;
revoke all on function public.novelight_author_reader_cohorts(text,integer) from public,anon,authenticated,service_role;
grant execute on function public.novelight_author_reader_cohorts(text,integer) to authenticated;
commit;
-- Restoration after a separately approved application, if needed:
-- drop function public.novelight_author_reader_cohorts(text,integer);
