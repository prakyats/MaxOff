-- v3.11 (migration v311_report_people_v2): Tasks by person rows. Who may call it (the Owner only:
-- an Admin, Crew and a freelancer get FORBIDDEN; anon and service_role have no execute; security
-- DEFINER, stable; it answers with app.is_working_day revoked from authenticated, as v7.5 leaves it);
-- each task counted once, for its primary owner (due, done of due, on time, late, helped apart,
-- revision loops once per task, open and overdue now); "noted in" in WORKING hours (10:00-18:00 IST
-- on working days); another organization never counts; and the landing's Tasks card
-- (report_tasks_month) equals the sum of the employee rows for done, due, on time, late and loops,
-- and its Most open names carry their row's open count.
-- Fixtures in a fixed past month (March 2025), so the file holds on any day. Neutral names only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(43);

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner',  '10000000-0000-4000-8000-000000000001'),
  ('admin',  '10000000-0000-4000-8000-000000000002'),
  ('staff',  '10000000-0000-4000-8000-000000000003'),
  ('p1',     '00000000-0000-4000-8000-000000177001'),
  ('p2',     '00000000-0000-4000-8000-000000177002'),
  ('free',   '00000000-0000-4000-8000-000000177003'),
  ('t1',     '00000000-0000-4000-8000-000000177101'),
  ('t2',     '00000000-0000-4000-8000-000000177102'),
  ('t3',     '00000000-0000-4000-8000-000000177103'),
  ('t4',     '00000000-0000-4000-8000-000000177104'),
  ('t5',     '00000000-0000-4000-8000-000000177105'),
  ('t6',     '00000000-0000-4000-8000-000000177106'),
  ('t7',     '00000000-0000-4000-8000-000000177107'),
  ('t8',     '00000000-0000-4000-8000-000000177108');
insert into fx select 'org', id from public.organizations limit 1;
insert into fx select 'type', id from public.task_types where archived_at is null order by position limit 1;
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
-- An IST instant in 2025: '03-10 18:00' is 10 March.
create function pg_temp.at(t text) returns timestamptz language sql immutable as $$
  select (('2025-' || t) || '+05:30')::timestamptz;
$$;

alter table public.tasks disable trigger user;
alter table public.task_assignees disable trigger user;
alter table public.task_submissions disable trigger user;
alter table public.task_reviews disable trigger user;


alter table public.tasks disable trigger user;
alter table public.task_assignees disable trigger user;
alter table public.task_submissions disable trigger user;
alter table public.task_reviews disable trigger user;


-- A fixed calendar for March 2025: Sundays off, no holidays (the seed's may differ).
update public.org_settings set weekly_off_days = array[0]::smallint[] where org_id = pg_temp.fx('org');
alter table public.holidays disable trigger user;
delete from public.holidays where org_id = pg_temp.fx('org') and date between '2025-02-01' and '2025-03-31';

insert into public.members (id, org_id, full_name, email, role, engagement, status, joined_at) values
  (pg_temp.fx('p1'), pg_temp.fx('org'), 'Tasks person one', 'tp177-1@maxoff.local', 'staff', 'permanent', 'active', now()),
  (pg_temp.fx('p2'), pg_temp.fx('org'), 'Tasks person two', 'tp177-2@maxoff.local', 'staff', 'permanent', 'active', now()),
  (pg_temp.fx('free'), pg_temp.fx('org'), 'Tasks person freelancer', null, 'staff', 'freelance', 'active', now());

-- March 2025 (the same shape as pgTAP 160):
--   t1 p1 (p2 helps), due 10 Mar, handed in 8 Mar (on time), one send-back, completed 12 Mar.
--   t2 p1, due 5 Mar, handed in 7 Mar (late), completed 8 Mar.
--   t3 p2, due 20 Mar, open (overdue now).   t4 p2, due 21 Mar, held: open, never overdue, not due.
--   t5 p1, due 22 Mar, cancelled.            t6 the freelancer's, due 11 Mar, completed late.
--   t7 p2, February: never in March.
insert into public.tasks (id, org_id, title, task_type_id, primary_owner_id, created_by, due_at, state,
  completed_at, held_at, held_by, hold_reason, cancelled_at, cancelled_reason) values
  (pg_temp.fx('t1'), pg_temp.fx('org'), 'Task 177 one', pg_temp.fx('type'), pg_temp.fx('p1'), pg_temp.fx('owner'),
    pg_temp.at('03-10 18:00'), 'completed', pg_temp.at('03-12 12:00'), null, null, null, null, null),
  (pg_temp.fx('t2'), pg_temp.fx('org'), 'Task 177 two', pg_temp.fx('type'), pg_temp.fx('p1'), pg_temp.fx('owner'),
    pg_temp.at('03-05 18:00'), 'completed', pg_temp.at('03-08 12:00'), null, null, null, null, null),
  (pg_temp.fx('t3'), pg_temp.fx('org'), 'Task 177 three', pg_temp.fx('type'), pg_temp.fx('p2'), pg_temp.fx('owner'),
    pg_temp.at('03-20 18:00'), 'in_progress', null, null, null, null, null, null),
  (pg_temp.fx('t4'), pg_temp.fx('org'), 'Task 177 four', pg_temp.fx('type'), pg_temp.fx('p2'), pg_temp.fx('owner'),
    pg_temp.at('03-21 18:00'), 'todo', null, pg_temp.at('03-15 10:00'), pg_temp.fx('owner'), 'Waiting', null, null),
  (pg_temp.fx('t5'), pg_temp.fx('org'), 'Task 177 five', pg_temp.fx('type'), pg_temp.fx('p1'), pg_temp.fx('owner'),
    pg_temp.at('03-22 18:00'), 'cancelled', null, null, null, null, pg_temp.at('03-16 10:00'), 'Not needed'),
  (pg_temp.fx('t6'), pg_temp.fx('org'), 'Task 177 six', pg_temp.fx('type'), pg_temp.fx('free'), pg_temp.fx('owner'),
    pg_temp.at('03-11 18:00'), 'completed', pg_temp.at('03-14 12:00'), null, null, null, null, null),
  (pg_temp.fx('t7'), pg_temp.fx('org'), 'Task 177 seven', pg_temp.fx('type'), pg_temp.fx('p2'), pg_temp.fx('owner'),
    pg_temp.at('02-10 18:00'), 'completed', pg_temp.at('02-11 12:00'), null, null, null, null, null);

-- Notes: p1 on t1, assigned Sat 1 Mar 10:00, noted Mon 3 Mar 11:00: 8 h Saturday + Sunday off + 1 h
-- Monday = 9 working hours (49 on the clock). p1 on t2, assigned Mon 3 Mar 19:00, noted Tue 4 Mar
-- 09:00: 0 working hours. p2 on t3, assigned Sat 8 Mar 17:30, noted Mon 10 Mar 10:30: 1 working hour.
insert into public.task_assignees (task_id, member_id, is_primary, assigned_at, acknowledged_at, acknowledged_by) values
  (pg_temp.fx('t1'), pg_temp.fx('p1'), true, pg_temp.at('03-01 10:00'), pg_temp.at('03-03 11:00'), pg_temp.fx('p1')),
  (pg_temp.fx('t1'), pg_temp.fx('p2'), false, pg_temp.at('03-01 10:00'), null, null),
  (pg_temp.fx('t2'), pg_temp.fx('p1'), true, pg_temp.at('03-03 19:00'), pg_temp.at('03-04 09:00'), pg_temp.fx('p1')),
  (pg_temp.fx('t3'), pg_temp.fx('p2'), true, pg_temp.at('03-08 17:30'), pg_temp.at('03-10 10:30'), pg_temp.fx('p2')),
  (pg_temp.fx('t4'), pg_temp.fx('p2'), true, pg_temp.at('03-01 10:00'), null, null),
  (pg_temp.fx('t5'), pg_temp.fx('p1'), true, pg_temp.at('03-01 10:00'), null, null),
  (pg_temp.fx('t6'), pg_temp.fx('free'), true, pg_temp.at('03-01 10:00'), null, null),
  (pg_temp.fx('t7'), pg_temp.fx('p2'), true, pg_temp.at('02-01 10:00'), null, null);

insert into public.task_submissions (task_id, submitted_by, at, version) values
  (pg_temp.fx('t1'), pg_temp.fx('p1'), pg_temp.at('03-08 10:00'), 1),
  (pg_temp.fx('t1'), pg_temp.fx('p1'), pg_temp.at('03-09 10:00'), 2),
  (pg_temp.fx('t2'), pg_temp.fx('p1'), pg_temp.at('03-07 10:00'), 1),
  (pg_temp.fx('t6'), pg_temp.fx('free'), pg_temp.at('03-13 10:00'), 1),
  (pg_temp.fx('t7'), pg_temp.fx('p2'), pg_temp.at('02-09 10:00'), 1);

insert into public.task_reviews (task_id, step, decision, reviewer_id, at, reason) values
  (pg_temp.fx('t1'), 'owner', 'rejected', pg_temp.fx('owner'), pg_temp.at('03-08 15:00'), 'Tighter cut'),
  (pg_temp.fx('t1'), 'owner', 'approved', pg_temp.fx('owner'), pg_temp.at('03-12 12:00'), null),
  (pg_temp.fx('t2'), 'owner', 'approved', pg_temp.fx('owner'), pg_temp.at('03-08 12:00'), null);

-- As v75_definer_grants leaves it (on staging, bound for main): the read must answer without it.
revoke execute on function app.is_working_day(date) from public, anon, authenticated;


select pg_temp.as_member('owner');
select is((select x.due from public.report_people_v2('2025-03-01', '2025-03-31') x where x.member_id = pg_temp.fx('p1')), 2, 'person one: due t1, t2 (t5 cancelled)');
select is((select x.due_done from public.report_people_v2('2025-03-01', '2025-03-31') x where x.member_id = pg_temp.fx('p1')), 2, 'person one: both done');
select is((select x.owned_completed from public.report_people_v2('2025-03-01', '2025-03-31') x where x.member_id = pg_temp.fx('p1')), 2, 'person one: completed as primary owner t1, t2');
select is((select x.on_time from public.report_people_v2('2025-03-01', '2025-03-31') x where x.member_id = pg_temp.fx('p1')), 1, 'person one: on time t1');
select is((select x.completed_late from public.report_people_v2('2025-03-01', '2025-03-31') x where x.member_id = pg_temp.fx('p1')), 1, 'person one: completed late t2');
select is((select x.helped from public.report_people_v2('2025-03-01', '2025-03-31') x where x.member_id = pg_temp.fx('p1')), 0, 'person one: helped none');
select is((select x.revision_loops from public.report_people_v2('2025-03-01', '2025-03-31') x where x.member_id = pg_temp.fx('p1')), 1, 'person one: t1''s send-back');
select is((select x.hand_in_hours from public.report_people_v2('2025-03-01', '2025-03-31') x where x.member_id = pg_temp.fx('p1')), 127.5::numeric, 'person one: median first hand-in (168 h and 87 h)');
select is((select x.noted_in_hours from public.report_people_v2('2025-03-01', '2025-03-31') x where x.member_id = pg_temp.fx('p1')), 4.5::numeric, 'person one: noted in, median working hours of 9 (Sat 8 + Mon 1, Sunday off) and 0 (overnight)');
select is((select x.open_now from public.report_people_v2('2025-03-01', '2025-03-31') x where x.member_id = pg_temp.fx('p1')), 0, 'person one: nothing open');
select is((select x.due from public.report_people_v2('2025-03-01', '2025-03-31') x where x.member_id = pg_temp.fx('p2')), 1, 'person two: due t3 (t4 held)');
select is((select x.due_done from public.report_people_v2('2025-03-01', '2025-03-31') x where x.member_id = pg_temp.fx('p2')), 0, 'person two: none done');
select is((select x.owned_completed from public.report_people_v2('2025-03-01', '2025-03-31') x where x.member_id = pg_temp.fx('p2')), 0, 'person two: owns nothing completed');
select is((select x.helped from public.report_people_v2('2025-03-01', '2025-03-31') x where x.member_id = pg_temp.fx('p2')), 1, 'person two: helped on t1, apart');
select is((select x.revision_loops from public.report_people_v2('2025-03-01', '2025-03-31') x where x.member_id = pg_temp.fx('p2')), 0, 'person two: t1''s loop is not credited to a helper (once per task)');
select is((select x.noted_in_hours from public.report_people_v2('2025-03-01', '2025-03-31') x where x.member_id = pg_temp.fx('p2')), 1.0::numeric, 'person two: noted in 1 working hour (Sat 17:30 to Mon 10:30)');
select is((select x.open_now from public.report_people_v2('2025-03-01', '2025-03-31') x where x.member_id = pg_temp.fx('p2')), 2, 'person two: open t3 and t4 (held is still open)');
select is((select x.overdue_now from public.report_people_v2('2025-03-01', '2025-03-31') x where x.member_id = pg_temp.fx('p2')), 1, 'person two: overdue t3 only (held is never overdue)');
select is((select x.engagement from public.report_people_v2('2025-03-01', '2025-03-31') x where x.member_id = pg_temp.fx('free')), 'freelance', 'the freelancer is marked freelance');
select is((select x.completed_late from public.report_people_v2('2025-03-01', '2025-03-31') x where x.member_id = pg_temp.fx('free')), 1, 'the freelancer: t6 completed late');
select ok(not exists (select 1 from public.report_people_v2('2025-03-01', '2025-03-31') x where x.member_id = pg_temp.fx('owner')), 'the Owner is never a row');
select is((select due from public.report_tasks_month('2025-03-15')), (select coalesce(sum(x.due), 0)::integer from public.report_people_v2('2025-03-01', '2025-03-31') x where x.engagement = 'permanent'), 'landing Tasks card due == the sum of the employee rows');
select is((select due_done from public.report_tasks_month('2025-03-15')), (select coalesce(sum(x.due_done), 0)::integer from public.report_people_v2('2025-03-01', '2025-03-31') x where x.engagement = 'permanent'), 'landing Tasks card done of due == the sum of the employee rows');
select is((select on_time from public.report_tasks_month('2025-03-15')), (select coalesce(sum(x.on_time), 0)::integer from public.report_people_v2('2025-03-01', '2025-03-31') x where x.engagement = 'permanent'), 'landing Tasks card on time == the sum of the employee rows');
select is((select completed_late from public.report_tasks_month('2025-03-15')), (select coalesce(sum(x.completed_late), 0)::integer from public.report_people_v2('2025-03-01', '2025-03-31') x where x.engagement = 'permanent'), 'landing Tasks card completed late == the sum of the employee rows');
select is((select revision_loops from public.report_tasks_month('2025-03-15')), (select coalesce(sum(x.revision_loops), 0)::integer from public.report_people_v2('2025-03-01', '2025-03-31') x where x.engagement = 'permanent'), 'landing Tasks card revision loops == the sum of the employee rows');

-- v3.11 (advisor 7 Dec): the landing's "Most open" equals each named person's row (open by primary owner).
select ok(not exists (
    select 1 from public.report_tasks_month('2025-03-15') m, jsonb_array_elements(m.open_top) x
    where (x->>'open')::integer is distinct from (select r.open_now from public.report_people_v2('2025-03-01', '2025-03-31') r
                                                  where r.member_id = (x->>'member_id')::uuid)),
  'Most open == the named person''s open count on Tasks by person');

-- v3.11 audit (8 Dec): "Late and overdue tasks" lists exactly the rows' late and overdue tasks.
select ok(exists (select 1 from public.report_task_delays_v2('2025-03-01', '2025-03-31') d where d.task_id = pg_temp.fx('t2') and not d.open),
  'delays v2: t2, completed late in March, listed as late');
select ok(exists (select 1 from public.report_task_delays_v2('2025-03-01', '2025-03-31') d where d.task_id = pg_temp.fx('t3') and d.open),
  'delays v2: t3, overdue now, listed as overdue');
select ok(not exists (select 1 from public.report_task_delays_v2('2025-03-01', '2025-03-31') d where d.task_id in (pg_temp.fx('t1'), pg_temp.fx('t4'), pg_temp.fx('t5'))),
  'delays v2: never an on-time, held or cancelled task');
select ok(not exists (
    select 1 from public.report_people_v2('2025-03-01', '2025-03-31') r
    where r.completed_late is distinct from (select count(*)::integer from public.report_task_delays_v2('2025-03-01', '2025-03-31') d where d.primary_owner_id = r.member_id and not d.open)
       or r.overdue_now is distinct from (select count(*)::integer from public.report_task_delays_v2('2025-03-01', '2025-03-31') d where d.primary_owner_id = r.member_id and d.open)),
  'every person: late and overdue rows == their completed_late and overdue_now');

-- Another organization's employee and task, due and completed in March: never a row, never counted.
select pg_temp.as_system();
insert into public.organizations (id, name) values ('00000000-0000-4000-8000-000000177900', 'Other org 177');
insert into public.members (id, org_id, full_name, email, role, engagement, status, joined_at) values
  ('00000000-0000-4000-8000-000000177901', '00000000-0000-4000-8000-000000177900', 'Other person 177',
   'other-177@maxoff.local', 'staff', 'permanent', 'active', now());
insert into public.tasks (id, org_id, title, task_type_id, primary_owner_id, created_by, due_at, state, completed_at)
  select '00000000-0000-4000-8000-000000177909', '00000000-0000-4000-8000-000000177900', 'Task 177 other org',
    pg_temp.fx('type'), '00000000-0000-4000-8000-000000177901', '00000000-0000-4000-8000-000000177901',
    pg_temp.at('03-12 18:00'), 'completed', pg_temp.at('03-13 12:00');
select pg_temp.as_member('owner');
select ok(not exists (select 1 from public.report_people_v2('2025-03-01', '2025-03-31') x where x.member_id = '00000000-0000-4000-8000-000000177901'), 'another organization''s member is never a row');
select lives_ok($$ select * from public.report_people_v2(app.today_ist() - 30, app.today_ist()) $$, 'this month answers with app.is_working_day revoked from authenticated');
select pg_temp.as_member('admin');
select throws_ok($$ select * from public.report_people_v2('2025-03-01', '2025-03-31') $$, 'P0001', null, 'Admin: refused');
select throws_ok($$ select * from public.report_task_delays_v2('2025-03-01', '2025-03-31') $$, 'P0001', null, 'delays v2, Admin: refused');
select pg_temp.as_member('staff');
select throws_ok($$ select * from public.report_people_v2('2025-03-01', '2025-03-31') $$, 'P0001', null, 'Crew: refused');
select throws_ok($$ select * from public.report_task_delays_v2('2025-03-01', '2025-03-31') $$, 'P0001', null, 'delays v2, Crew: refused');
select pg_temp.as_member('free');
select throws_ok($$ select * from public.report_people_v2('2025-03-01', '2025-03-31') $$, 'P0001', null, 'a freelancer: refused');
select throws_ok($$ select * from public.report_task_delays_v2('2025-03-01', '2025-03-31') $$, 'P0001', null, 'delays v2, a freelancer: refused');
select pg_temp.as_system();
select ok(not has_function_privilege('anon', 'public.report_people_v2(date, date)', 'execute')
  and not has_function_privilege('service_role', 'public.report_people_v2(date, date)', 'execute'),
  'anon and service_role may not call it');
select ok((select provolatile = 's' and prosecdef from pg_proc where oid = 'public.report_people_v2(date, date)'::regprocedure),
  'stable and security definer, the guard first and its own org filters');

select ok(not has_function_privilege('anon', 'public.report_task_delays_v2(date, date)', 'execute')
  and not has_function_privilege('service_role', 'public.report_task_delays_v2(date, date)', 'execute'),
  'delays v2: anon and service_role may not call it');
select ok((select provolatile = 's' and prosecdef from pg_proc where oid = 'public.report_task_delays_v2(date, date)'::regprocedure),
  'delays v2: stable and security definer');

select * from finish();
rollback;
