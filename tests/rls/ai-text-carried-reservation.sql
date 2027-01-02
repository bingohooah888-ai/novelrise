-- Synthetic replay rows only, under the existing CI localhost DB guard.
-- The incident IDs identify a fixture here, never a connection to Staging.
begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
do $$ begin
  if current_database()<>'novelight_migration_replay'
    or exists(select 1 from public.novelight_ai_usage_requests)
    or exists(select 1 from public.novels where id=5991)
  then raise exception 'Empty disposable replay fixture required'; end if;
end $$;
insert into auth.users(id,email) values
 ('5ba99840-d3e9-4761-8986-9d33b13b79a3','carry-owner@example.invalid'),
 ('77777777-7777-4777-8777-777777777772','carry-other@example.invalid');
insert into public.novels(id,user_id) values(5991,'5ba99840-d3e9-4761-8986-9d33b13b79a3');
insert into public.novelight_ai_usage_requests
 (id,actor_id,work_id,feature_key,request_hash,requested_jst_day,ceiling_micros,dispatch_claimed)
 values('e7a12451-34a6-427d-bfb2-89fcffd8dd5d','5ba99840-d3e9-4761-8986-9d33b13b79a3',5991,
 'prepublish-check','95a639a4cc3e594970e234ee9e54f9b067b7d9990694d3438030da06efc7bd2b',
 (timezone('Asia/Tokyo',now()))::date-40,250000000,true);
set local role service_role;
update public.novelight_ai_runtime_settings set enabled=true,
 user_day_cap_micros=588886259,user_month_cap_micros=588886259,
 global_day_cap_micros=588886259,global_month_cap_micros=588886259 where singleton=1;
do $$ declare a uuid;b uuid;c uuid;old_charge bigint;begin
  a:=public.novelight_ai_reserve_usage('77777777-7777-4777-8777-777777777772','title-synopsis-ab',null,250000000,repeat('a',64));
  if public.novelight_ai_reserve_usage('77777777-7777-4777-8777-777777777772','title-synopsis-ab',null,250000000,repeat('b',64)) is not null
  then raise exception 'Unclaimed new reservation allowed another worker'; end if;
  if a is null or not public.novelight_ai_claim_dispatch(a,'77777777-7777-4777-8777-777777777772','title-synopsis-ab',null,repeat('a',64))
  then raise exception 'Exact old carry-over blocked one new request'; end if;
  if public.novelight_ai_claim_dispatch(a,'77777777-7777-4777-8777-777777777772','title-synopsis-ab',null,repeat('a',64))
    or public.novelight_ai_reserve_usage('77777777-7777-4777-8777-777777777772','title-synopsis-ab',null,250000000,repeat('b',64)) is not null
  then raise exception 'New unknown/duplicate failed to block next operation'; end if;
  perform public.novelight_ai_settle_usage(a,10);
  -- The same old row remains claimed when official settlement later succeeds.
  perform public.novelight_ai_settle_usage('e7a12451-34a6-427d-bfb2-89fcffd8dd5d',0);
  b:=public.novelight_ai_reserve_usage('77777777-7777-4777-8777-777777777772','title-synopsis-ab',null,250000000,repeat('b',64));
  if b is null or not public.novelight_ai_claim_dispatch(b,'77777777-7777-4777-8777-777777777772','title-synopsis-ab',null,repeat('b',64))
  then raise exception 'Known settlement did not permit next bounded request'; end if;
  perform public.novelight_ai_settle_usage(b,40);
  if not exists(select 1 from public.novelight_ai_usage_requests
    where id='e7a12451-34a6-427d-bfb2-89fcffd8dd5d' and status='settled' and dispatch_claimed and ceiling_micros=250000000)
  then raise exception 'Old claim/ceiling changed'; end if;
  -- All history remains in this finite batch, including settled rows >1month
  -- old. At the exact boundary, the next full reservation is still safe.
  insert into public.novelight_ai_usage_requests
    (actor_id,feature_key,request_hash,requested_jst_day,ceiling_micros,charged_micros,status,settled_at)
    values('77777777-7777-4777-8777-777777777772','title-synopsis-ab',repeat('d',64),
      (timezone('Asia/Tokyo',now()))::date-40,88886209,88886209,'settled',now()-interval '40 days');
  c:=public.novelight_ai_reserve_usage('77777777-7777-4777-8777-777777777772','title-synopsis-ab',null,250000000,repeat('c',64));
  if c is null then raise exception 'Exact carry cap boundary refused'; end if;
  update public.novelight_ai_usage_requests set request_hash=repeat('f',64)
    where id='e7a12451-34a6-427d-bfb2-89fcffd8dd5d';
  if public.novelight_ai_claim_dispatch(c,'77777777-7777-4777-8777-777777777772','title-synopsis-ab',null,repeat('c',64))
  then raise exception 'Old row drift admitted claim'; end if;
  update public.novelight_ai_usage_requests set request_hash='95a639a4cc3e594970e234ee9e54f9b067b7d9990694d3438030da06efc7bd2b'
    where id='e7a12451-34a6-427d-bfb2-89fcffd8dd5d';
  if not public.novelight_ai_claim_dispatch(c,'77777777-7777-4777-8777-777777777772','title-synopsis-ab',null,repeat('c',64))
  then raise exception 'Restored exact carry row refused claim'; end if;
  perform public.novelight_ai_settle_usage(c,1);
  foreach old_charge in array array[0::bigint,236153629::bigint,250000000::bigint] loop
    -- Synthetic fixture mutation only: proves settlement never frees the old
    -- 250JPY slot, for zero, quoted maximum and full reservation alike.
    update public.novelight_ai_usage_requests set charged_micros=old_charge,
      settled_at=now()-interval '40 days'
      where id='e7a12451-34a6-427d-bfb2-89fcffd8dd5d';
    if public.novelight_ai_reserve_usage('77777777-7777-4777-8777-777777777772','title-synopsis-ab',null,250000000,repeat('e',64)) is not null
    then raise exception 'Old settlement released budget or date reset the cap'; end if;
  end loop;
  update public.novelight_ai_runtime_settings set global_month_cap_micros=588886260 where singleton=1;
  if public.novelight_ai_reserve_usage('77777777-7777-4777-8777-777777777772','title-synopsis-ab',null,250000000,repeat('e',64)) is not null
  then raise exception 'Oversized carry cap accepted'; end if;
end $$;
reset role;
rollback;
