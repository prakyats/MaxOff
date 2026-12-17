-- v3.6 (migration v36_month_summary_v2): month_summary_v2 counts a waiting half day as ½. On a person
-- of this file's own, in a past month: a waiting full day (1), a waiting half day (½), decided days
-- (0), so pending_days = 1.5 where month_summary says 2; every other column equal to month_summary's
-- for every person of the month; who may call it (the Owner; an Admin and Crew FORBIDDEN; anon no
-- execute), security definer and stable as month_summary. Neutral names.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner', '10000000-0000-4000-8000-000000000001'),
  ('admin', '10000000-0000-4000-8000-000000000002'),
  ('staff', '10000000-0000-4000-8000-000000000003'),
  ('p',     '00000000-0000-4000-8000-000000170001');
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
-- The month two months back, and its n-th working day.
create function pg_temp.m() returns date language sql stable as $$
  select (date_trunc('month', app.today_ist()::timestamp) - interval '2 months')::date;
$$;
create function pg_temp.wd(n integer) returns date language sql stable as $$
  select d::date from generate_series(pg_temp.m(), app.ist_month_end(pg_temp.m()), interval '1 day') d
  where app.is_working_day(d::date) is not false order by d offset n - 1 limit 1;
$$;

alter table public.attendance_days disable trigger user;
insert into public.members (id, org_id, full_name, email, role, engagement, status, joined_at) values
  (pg_temp.fx('p'), pg_temp.fx('org'), 'Summary person 170', 'summary-170@maxoff.local', 'staff', 'permanent', 'active', now() - interval '200 days');
insert into public.attendance_days (member_id, work_date, state, final_status, decided_by, decided_at, submitted_at) values
  (pg_temp.fx('p'), pg_temp.wd(1), 'pending_review', 'present', null, null, now()),
  (pg_temp.fx('p'), pg_temp.wd(2), 'pending_review', 'half_day', null, null, now()),
  (pg_temp.fx('p'), pg_temp.wd(3), 'approved', 'present', pg_temp.fx('owner'), now(), now()),
  (pg_temp.fx('p'), pg_temp.wd(4), 'approved', 'half_day', pg_temp.fx('owner'), now(), now());

select pg_temp.as_member('owner');
select is((select pending_days from public.month_summary_v2(pg_temp.m(), pg_temp.fx('p'))), 1.5::numeric,
  'a waiting full day is 1, a waiting half day ½, decided days 0');
select is((select pending_days from public.month_summary(pg_temp.m(), pg_temp.fx('p'))), 2,
  'month_summary (unchanged) counts both waiting days whole');
select is_empty($$
  select id, full_name, role, status, working_days, days_worked, present_days, leave_days, half_days,
         absent_days, comp_leave_days, additional_leave, days_off_worked, overtime_notes,
         overtime_granted, credits_granted, credits_used, credits_expired
  from public.month_summary_v2(pg_temp.m())
  except
  select id, full_name, role, status, working_days, days_worked, present_days, leave_days, half_days,
         absent_days, comp_leave_days, additional_leave, days_off_worked, overtime_notes,
         overtime_granted, credits_granted, credits_used, credits_expired
  from public.month_summary(pg_temp.m())
$$, 'every other column equals month_summary''s, for everyone of the month');
select is((select count(*) from public.month_summary_v2(pg_temp.m())),
          (select count(*) from public.month_summary(pg_temp.m())),
  'the same people');

select pg_temp.as_member('admin');
select throws_ok($$ select * from public.month_summary_v2(pg_temp.m()) $$, 'P0001', null, 'Admin: refused');
select pg_temp.as_member('staff');
select throws_ok($$ select * from public.month_summary_v2(pg_temp.m()) $$, 'P0001', null, 'Crew: refused');
select pg_temp.as_system();
select ok(not has_function_privilege('anon', 'public.month_summary_v2(date, uuid)', 'execute'),
  'anon may not call it');
select ok((select prosecdef and provolatile = 's' from pg_proc
           where oid = 'public.month_summary_v2(date, uuid)'::regprocedure),
  'security definer and stable, as month_summary');

select * from finish();
rollback;
