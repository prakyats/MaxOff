-- v6.0, the owner's walk (19 Dec 2026): a whole day off made of two approved halves is leave, never
-- a half day, in member_availability() (an Admin's calendar and New task's people picker); one
-- approved half with the other still waiting, or a lone half, stays a half day; a full day of leave
-- stays leave. Migration v60_split_day_is_leave. Neutral names only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

create temporary table fx (key text primary key, id uuid);
insert into fx values
  ('owner', '10000000-0000-4000-8000-000000000001'),
  ('admin', '10000000-0000-4000-8000-000000000002'),
  ('staff', '10000000-0000-4000-8000-000000000003');
grant select on fx to authenticated;
create function pg_temp.fx(k text) returns uuid language sql stable as $$ select id from fx where key = k; $$;
create function pg_temp.as_member(k text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(pg_temp.fx(k)::text, ''), true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.fx(k), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end;
$$;
-- Working days far from the seed's leave, one per case.
create function pg_temp.d(n integer) returns date language plpgsql stable as $$
declare v date := app.today_ist() + 30; k integer := 0;
begin
  loop
    if extract(isodow from v) < 6 then
      if k = n then return v; end if;
      k := k + 1;
    end if;
    v := v + 1;
  end loop;
end;
$$;
create function pg_temp.off(day date, t public.leave_type, half text, st public.leave_state, pair uuid default null)
returns void language sql as $$
  insert into public.leave_requests (member_id, type, start_date, end_date, state, source, half, pair_id, decided_by, decided_at)
  values (pg_temp.fx('staff'), t, day, day, st, 'owner', half, pair,
          case when st = 'approved' then pg_temp.fx('owner') end, case when st = 'approved' then now() end);
$$;
create function pg_temp.leave_on(day date) returns text language sql stable as $$
  select leave from public.member_availability(day, day, array[pg_temp.fx('staff')]);
$$;

delete from public.leave_requests where member_id = pg_temp.fx('staff') and start_date between pg_temp.d(0) and pg_temp.d(4);
-- Day 0: "Full day: ½ comp + ½ leave", both halves approved (a pair).
select pg_temp.off(pg_temp.d(0), 'half_day', 'morning', 'approved', '00000000-0000-4000-8000-000000019001');
select pg_temp.off(pg_temp.d(0), 'half_day', 'afternoon', 'approved', '00000000-0000-4000-8000-000000019001');
-- Day 1: two half days, morning and afternoon, both approved (no pair).
select pg_temp.off(pg_temp.d(1), 'half_day', 'morning', 'approved');
select pg_temp.off(pg_temp.d(1), 'half_day', 'afternoon', 'approved');
-- Day 2: one half approved, the other still waiting.
select pg_temp.off(pg_temp.d(2), 'half_day', 'morning', 'approved');
select pg_temp.off(pg_temp.d(2), 'half_day', 'afternoon', 'submitted');
-- Day 3: one half day alone.
select pg_temp.off(pg_temp.d(3), 'half_day', 'afternoon', 'approved');
-- Day 4: a full day of leave.
select pg_temp.off(pg_temp.d(4), 'leave', null, 'approved');

select pg_temp.as_member('admin');
select is(pg_temp.leave_on(pg_temp.d(0)), 'leave', 'an Admin: both halves of a split day approved is leave, not a half day');
select is(pg_temp.leave_on(pg_temp.d(1)), 'leave', 'an Admin: two approved half days, morning and afternoon, are leave');
select is(pg_temp.leave_on(pg_temp.d(2)), 'half_day', 'an Admin: one half approved, the other waiting, is a half day');
select is(pg_temp.leave_on(pg_temp.d(3)), 'half_day', 'an Admin: a half day alone stays a half day');
select is(pg_temp.leave_on(pg_temp.d(4)), 'leave', 'an Admin: a full day of leave stays leave');

select * from finish();
rollback;
