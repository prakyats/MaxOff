-- v3.6 (migration v36_report_people_days): the People report's day strips. Who may call it (the
-- Owner only: an Admin, Crew and a freelancer get FORBIDDEN; security definer since 20261203100200, so
-- another org's people never appear and it answers with app.is_working_day revoked (v7.5); anon and service_role have no execute;
-- stable), the people (month_summary's: a freelancer and someone who joined after the period are not
-- in it), and each word on a person of this file's own, on days placed relative to app.today_ist():
-- in, late, half, leave (and comp leave), absent, waiting, waiting_half, off (app.is_working_day false), none (a
-- past working day with nothing) and ahead. Neutral names.
begin;
create extension if not exists pgtap with schema extensions;
select plan(26);

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner', '10000000-0000-4000-8000-000000000001'),
  ('admin', '10000000-0000-4000-8000-000000000002'),
  ('staff', '10000000-0000-4000-8000-000000000003'),
  ('free',  '00000000-0000-4000-8000-000000158003'),
  ('p',     '00000000-0000-4000-8000-000000158004'),
  ('late',  '00000000-0000-4000-8000-000000158005');
insert into fx select 'org', id from public.organizations limit 1;
grant select on fx to authenticated;

create function pg_temp.fx(k text) returns uuid language sql stable as $$ select id from fx where key = k; $$;
create function pg_temp.as_member(k text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', pg_temp.fx(k)::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.fx(k), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end;
$$;
create function pg_temp.as_system() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end;
$$;
-- The working days before today, newest first (1 = the last one), and whether a date is off, worked
-- out here as the system: the Owner's calls below run with app.is_working_day revoked (v7.5).
create temporary table wd_fx as
  select row_number() over (order by d desc)::integer as n, d::date as d
  from generate_series(app.today_ist() - 60, app.today_ist() - 1, interval '1 day') d
  where app.is_working_day(d::date) is not false;
create temporary table off_fx as
  select d::date as d from generate_series(app.today_ist() - 60, app.today_ist() + 3, interval '1 day') d
  where app.is_working_day(d::date) is false;
grant select on wd_fx, off_fx to authenticated;
create function pg_temp.wd(n integer) returns date language sql stable as $$
  select w.d from wd_fx w where w.n = $1;
$$;
-- One person's word for one day, read as the Owner.
create function pg_temp.word(k text, d date) returns text language sql stable as $$
  select status from public.report_people_days(app.today_ist() - 60, app.today_ist() + 3)
  where member_id = pg_temp.fx(k) and work_date = d;
$$;

alter table public.attendance_days disable trigger user;
insert into public.members (id, org_id, full_name, email, role, engagement, status, joined_at) values
  (pg_temp.fx('free'), pg_temp.fx('org'), 'Strip freelancer 158', null, 'staff', 'freelance', 'active', now() - interval '90 days'),
  (pg_temp.fx('p'), pg_temp.fx('org'), 'Strip person 158', 'strip-158@maxoff.local', 'staff', 'permanent', 'active', now() - interval '90 days'),
  (pg_temp.fx('late'), pg_temp.fx('org'), 'Strip newcomer 158', 'strip-new-158@maxoff.local', 'staff', 'permanent', 'active', now() + interval '10 days');

insert into public.attendance_days (member_id, work_date, state, final_status, decided_by, decided_at, late_minutes, submitted_at) values
  (pg_temp.fx('p'), pg_temp.wd(1), 'approved', 'present', pg_temp.fx('owner'), now(), null, now()),
  (pg_temp.fx('p'), pg_temp.wd(2), 'approved', 'present', pg_temp.fx('owner'), now(), 25, now()),
  (pg_temp.fx('p'), pg_temp.wd(3), 'approved', 'half_day', pg_temp.fx('owner'), now(), null, now()),
  (pg_temp.fx('p'), pg_temp.wd(4), 'approved', 'leave', pg_temp.fx('owner'), now(), null, now()),
  (pg_temp.fx('p'), pg_temp.wd(5), 'corrected', 'comp_leave', pg_temp.fx('owner'), now(), null, now()),
  (pg_temp.fx('p'), pg_temp.wd(6), 'approved', 'absent', pg_temp.fx('owner'), now(), null, now()),
  (pg_temp.fx('p'), pg_temp.wd(7), 'pending_review', null, null, null, null, now()),
  (pg_temp.fx('p'), pg_temp.wd(9), 'pending_review', 'half_day', null, null, null, now());

-- Another organization's person with a decided day: never in this Owner's strips (the function is a
-- security definer since 20261203100200, so its own org filter is what keeps them out).
insert into public.organizations (id, name) values ('00000000-0000-4000-8000-000000158900', 'Other org 158');
insert into public.members (id, org_id, full_name, email, role, engagement, status, joined_at) values
  ('00000000-0000-4000-8000-000000158901', '00000000-0000-4000-8000-000000158900', 'Other person 158',
   'other-158@maxoff.local', 'staff', 'permanent', 'active', now() - interval '90 days');
insert into public.attendance_days (member_id, work_date, state, final_status, decided_by, decided_at, submitted_at) values
  ('00000000-0000-4000-8000-000000158901', pg_temp.wd(1), 'approved', 'present', null, now(), now());

-- As on staging and, once v7.5 merges, production: authenticated may not execute app.is_working_day
-- (v75_definer_grants). Red with the security-invoker version (permission denied), green as definer.
revoke execute on function app.is_working_day(date) from public, anon, authenticated;

select pg_temp.as_member('owner');
select is(pg_temp.word('p', pg_temp.wd(1)), 'in', 'decided Present: in');
select is(pg_temp.word('p', pg_temp.wd(2)), 'late', 'decided Present with a late start: late');
select is(pg_temp.word('p', pg_temp.wd(3)), 'half', 'decided Half day: half');
select is(pg_temp.word('p', pg_temp.wd(4)), 'leave', 'decided Leave: leave');
select is(pg_temp.word('p', pg_temp.wd(5)), 'leave', 'Comp leave (corrected) reads as leave');
select is(pg_temp.word('p', pg_temp.wd(6)), 'absent', 'decided Absent: absent');
select is(pg_temp.word('p', pg_temp.wd(7)), 'waiting', 'waiting for the Owner: waiting');
select is(pg_temp.word('p', pg_temp.wd(8)), 'none', 'a past working day with nothing: none');
select is(pg_temp.word('p', pg_temp.wd(9)), 'waiting_half', 'waiting, its choice a half day: waiting_half');
select is(pg_temp.word('p', app.today_ist() + 1),
  case when exists (select 1 from off_fx where d = app.today_ist() + 1) then 'off' else 'ahead' end,
  'tomorrow, nothing yet: ahead (or off when it is a day off)');
select ok(not exists (
    select 1 from public.report_people_days(app.today_ist() - 60, app.today_ist() - 1) d
    where d.member_id = pg_temp.fx('p') and d.work_date in (select o.d from off_fx o) and d.status <> 'off'),
  'every day off with nothing on it reads off');
select ok(not exists (select 1 from public.report_people_days(app.today_ist() - 60, app.today_ist())
                      where member_id in (pg_temp.fx('free'), pg_temp.fx('late'))),
  'a freelancer and someone who joins after the period are not in it');
select ok(not exists (select 1 from public.report_people_days(app.today_ist() - 60, app.today_ist())
                      where member_id = '00000000-0000-4000-8000-000000158901'),
  'another organization''s people never appear (the definer''s own org filter)');
select isnt_empty($$ select 1 from public.report_people_days(app.today_ist() - 7, app.today_ist())
                    where member_id = pg_temp.fx('p') $$,
  'the Owner reads the strips with app.is_working_day revoked from authenticated (v7.5)');

-- report_people_days_v2 (20261203100300, the speed A/B): one row per person, the same words in
-- date order; it equals v1 regrouped, for every person and day of the period.
select is_empty($$
  select v.member_id, v.statuses
  from public.report_people_days_v2(app.today_ist() - 60, app.today_ist() + 3) v
  except
  select d.member_id, array_agg(d.status order by d.work_date)
  from public.report_people_days(app.today_ist() - 60, app.today_ist() + 3) d
  group by d.member_id
$$, 'v2 equals v1 regrouped: the same people, the same words in date order');
select is((select count(*) from public.report_people_days_v2(app.today_ist() - 60, app.today_ist() + 3)),
          (select count(distinct member_id) from public.report_people_days(app.today_ist() - 60, app.today_ist() + 3)),
  'v2: one row per person');
select is((select array_length(statuses, 1) from public.report_people_days_v2(app.today_ist() - 60, app.today_ist() + 3)
           where member_id = pg_temp.fx('p')), 64,
  'v2: one word for each day of the period');
select ok(not exists (select 1 from public.report_people_days_v2(app.today_ist() - 60, app.today_ist())
                      where member_id = '00000000-0000-4000-8000-000000158901'),
  'v2: another organization''s people never appear (with app.is_working_day revoked)');

select pg_temp.as_member('admin');
select throws_ok($$ select * from public.report_people_days(app.today_ist() - 7, app.today_ist()) $$, 'P0001', null, 'Admin: refused');
select throws_ok($$ select * from public.report_people_days_v2(app.today_ist() - 7, app.today_ist()) $$, 'P0001', null, 'v2, Admin: refused');
select pg_temp.as_member('staff');
select throws_ok($$ select * from public.report_people_days(app.today_ist() - 7, app.today_ist()) $$, 'P0001', null, 'Crew: refused');
select pg_temp.as_member('free');
select throws_ok($$ select * from public.report_people_days(app.today_ist() - 7, app.today_ist()) $$, 'P0001', null, 'a freelancer: refused');
select pg_temp.as_system();
select ok(not has_function_privilege('anon', 'public.report_people_days(date, date)', 'execute')
  and not has_function_privilege('service_role', 'public.report_people_days(date, date)', 'execute'),
  'anon and service_role may not call it');
select ok((select prosecdef and provolatile = 's' from pg_proc where oid = 'public.report_people_days_v2(date, date)'::regprocedure)
      and not has_function_privilege('anon', 'public.report_people_days_v2(date, date)', 'execute')
      and not has_function_privilege('service_role', 'public.report_people_days_v2(date, date)', 'execute'),
  'v2: security definer, stable, no anon or service_role execute');
select is((select provolatile from pg_proc where oid = 'public.report_people_days(date, date)'::regprocedure), 's',
  'read only (stable)');
select is((select prosecdef from pg_proc where oid = 'public.report_people_days(date, date)'::regprocedure), true,
  'security definer (20261203100200), the guard first and its own org filter');

select * from finish();
rollback;
