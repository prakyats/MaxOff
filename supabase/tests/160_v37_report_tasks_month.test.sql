-- v3.7 (migration v37_report_tasks_month): the Reports landing's Tasks card. Who may call it (the
-- Owner only: an Admin, Crew and a freelancer get FORBIDDEN; anon and service_role have no execute;
-- security DEFINER since the advisor's approval of 3 Dec (guard first, explicit org filters), stable;
-- another org's tasks never count; it answers with app.is_working_day revoked from authenticated (v7.5);
-- its figures equal an invoker reference read the same way as the Owner (direct counts under RLS, and
-- report_people's employee rows summed); the month before is cut at the same working day), and each figure on fixtures in a fixed past month (March 2025, with
-- February before it), so the file holds on any day: due this month (not cancelled, archived or held;
-- a freelancer's not counted), done of due, completed late, on time this month and last, revision
-- loops once per task, and the two employees with the most open tasks (a freelancer never listed).
-- Neutral names only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner',  '10000000-0000-4000-8000-000000000001'),
  ('admin',  '10000000-0000-4000-8000-000000000002'),
  ('staff',  '10000000-0000-4000-8000-000000000003'),
  ('p1',     '00000000-0000-4000-8000-000000160001'),
  ('p2',     '00000000-0000-4000-8000-000000160002'),
  ('free',   '00000000-0000-4000-8000-000000160003'),
  ('t1',     '00000000-0000-4000-8000-000000160101'),
  ('t2',     '00000000-0000-4000-8000-000000160102'),
  ('t3',     '00000000-0000-4000-8000-000000160103'),
  ('t4',     '00000000-0000-4000-8000-000000160104'),
  ('t5',     '00000000-0000-4000-8000-000000160105'),
  ('t6',     '00000000-0000-4000-8000-000000160106'),
  ('t7',     '00000000-0000-4000-8000-000000160107'),
  ('t8',     '00000000-0000-4000-8000-000000160108');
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

insert into public.members (id, org_id, full_name, email, role, engagement, status, joined_at) values
  (pg_temp.fx('p1'), pg_temp.fx('org'), 'Tasks month person one', 'tm160-1@maxoff.local', 'staff', 'permanent', 'active', now()),
  (pg_temp.fx('p2'), pg_temp.fx('org'), 'Tasks month person two', 'tm160-2@maxoff.local', 'staff', 'permanent', 'active', now()),
  (pg_temp.fx('free'), pg_temp.fx('org'), 'Tasks month freelancer', null, 'staff', 'freelance', 'active', now());

-- March: t1 p1, due 10 Mar, handed in 9 Mar (on time), one send-back, completed 12 Mar.
--        t2 p1, due 5 Mar, handed in 7 Mar (late), completed 8 Mar.
--        t3 p2, due 20 Mar, open (due, not done).
--        t4 p2, due 21 Mar, held: not due.  t5 p1, due 22 Mar, cancelled: not due.
--        t6 the freelancer's, due 11 Mar, completed late: never counted.
-- February: t7 p2, due 10 Feb, handed in 9 Feb (on time), completed 11 Feb.
--           t8 p2, due 12 Feb, handed in 14 Feb (late), completed 15 Feb.
insert into public.tasks (id, org_id, title, task_type_id, primary_owner_id, created_by, due_at, state,
  completed_at, held_at, held_by, hold_reason, cancelled_at, cancelled_reason) values
  (pg_temp.fx('t1'), pg_temp.fx('org'), 'Task 160 one', pg_temp.fx('type'), pg_temp.fx('p1'), pg_temp.fx('owner'),
    pg_temp.at('03-10 18:00'), 'completed', pg_temp.at('03-12 12:00'), null, null, null, null, null),
  (pg_temp.fx('t2'), pg_temp.fx('org'), 'Task 160 two', pg_temp.fx('type'), pg_temp.fx('p1'), pg_temp.fx('owner'),
    pg_temp.at('03-05 18:00'), 'completed', pg_temp.at('03-08 12:00'), null, null, null, null, null),
  (pg_temp.fx('t3'), pg_temp.fx('org'), 'Task 160 three', pg_temp.fx('type'), pg_temp.fx('p2'), pg_temp.fx('owner'),
    pg_temp.at('03-20 18:00'), 'in_progress', null, null, null, null, null, null),
  (pg_temp.fx('t4'), pg_temp.fx('org'), 'Task 160 four', pg_temp.fx('type'), pg_temp.fx('p2'), pg_temp.fx('owner'),
    pg_temp.at('03-21 18:00'), 'todo', null, pg_temp.at('03-15 10:00'), pg_temp.fx('owner'), 'Waiting', null, null),
  (pg_temp.fx('t5'), pg_temp.fx('org'), 'Task 160 five', pg_temp.fx('type'), pg_temp.fx('p1'), pg_temp.fx('owner'),
    pg_temp.at('03-22 18:00'), 'cancelled', null, null, null, null, pg_temp.at('03-16 10:00'), 'Not needed'),
  (pg_temp.fx('t6'), pg_temp.fx('org'), 'Task 160 six', pg_temp.fx('type'), pg_temp.fx('free'), pg_temp.fx('owner'),
    pg_temp.at('03-11 18:00'), 'completed', pg_temp.at('03-14 12:00'), null, null, null, null, null),
  (pg_temp.fx('t7'), pg_temp.fx('org'), 'Task 160 seven', pg_temp.fx('type'), pg_temp.fx('p2'), pg_temp.fx('owner'),
    pg_temp.at('02-10 18:00'), 'completed', pg_temp.at('02-11 12:00'), null, null, null, null, null),
  (pg_temp.fx('t8'), pg_temp.fx('org'), 'Task 160 eight', pg_temp.fx('type'), pg_temp.fx('p2'), pg_temp.fx('owner'),
    pg_temp.at('02-12 18:00'), 'completed', pg_temp.at('02-15 12:00'), null, null, null, null, null);

insert into public.task_assignees (task_id, member_id, is_primary, assigned_at) values
  (pg_temp.fx('t1'), pg_temp.fx('p1'), true, pg_temp.at('03-01 10:00')),
  (pg_temp.fx('t1'), pg_temp.fx('p2'), false, pg_temp.at('03-01 10:00')),
  (pg_temp.fx('t2'), pg_temp.fx('p1'), true, pg_temp.at('03-01 10:00')),
  (pg_temp.fx('t3'), pg_temp.fx('p2'), true, pg_temp.at('03-01 10:00')),
  (pg_temp.fx('t4'), pg_temp.fx('p2'), true, pg_temp.at('03-01 10:00')),
  (pg_temp.fx('t5'), pg_temp.fx('p1'), true, pg_temp.at('03-01 10:00')),
  (pg_temp.fx('t6'), pg_temp.fx('free'), true, pg_temp.at('03-01 10:00')),
  (pg_temp.fx('t7'), pg_temp.fx('p2'), true, pg_temp.at('02-01 10:00')),
  (pg_temp.fx('t8'), pg_temp.fx('p2'), true, pg_temp.at('02-01 10:00'));

insert into public.task_submissions (task_id, submitted_by, at, version) values
  (pg_temp.fx('t1'), pg_temp.fx('p1'), pg_temp.at('03-08 10:00'), 1),
  (pg_temp.fx('t1'), pg_temp.fx('p1'), pg_temp.at('03-09 10:00'), 2),
  (pg_temp.fx('t2'), pg_temp.fx('p1'), pg_temp.at('03-07 10:00'), 1),
  (pg_temp.fx('t6'), pg_temp.fx('free'), pg_temp.at('03-13 10:00'), 1),
  (pg_temp.fx('t7'), pg_temp.fx('p2'), pg_temp.at('02-09 10:00'), 1),
  (pg_temp.fx('t8'), pg_temp.fx('p2'), pg_temp.at('02-14 10:00'), 1);

insert into public.task_reviews (task_id, step, decision, reviewer_id, at, reason) values
  (pg_temp.fx('t1'), 'owner', 'rejected', pg_temp.fx('owner'), pg_temp.at('03-08 15:00'), 'Tighter cut'),
  (pg_temp.fx('t1'), 'owner', 'approved', pg_temp.fx('owner'), pg_temp.at('03-12 12:00'), null),
  (pg_temp.fx('t2'), 'owner', 'approved', pg_temp.fx('owner'), pg_temp.at('03-08 12:00'), null);

select pg_temp.as_member('owner');
select is((select due from public.report_tasks_month('2025-03-15')), 3, 'due this month: t1, t2, t3 (held, cancelled and the freelancer''s left out)');
select is((select due_done from public.report_tasks_month('2025-03-15')), 2, 'of those, done: t1 and t2');
select is((select completed_late from public.report_tasks_month('2025-03-15')), 1, 'completed late: t2 (first hand-in after its deadline)');
select is((select on_time from public.report_tasks_month('2025-03-15')), 1, 'on time this month: t1 (its first hand-in, 8 Mar, before 10 Mar)');
select is((select owned_completed from public.report_tasks_month('2025-03-15')), 2, 'completed this month with the primary owner on it: t1, t2');
select is((select prev_on_time from public.report_tasks_month('2025-03-15')), 1, 'on time in February: t7');
select is((select prev_owned_completed from public.report_tasks_month('2025-03-15')), 2, 'completed in February: t7, t8');
select is((select revision_loops from public.report_tasks_month('2025-03-15')), 1, 'revision loops: t1''s one send-back, once per task');

-- Equal to an invoker reference, read the same way as the Owner under RLS (the definer bypasses RLS).
select is((select due from public.report_tasks_month('2025-03-15')),
  (select count(*)::integer from public.tasks t join public.members m on m.id = t.primary_owner_id
   where m.engagement = 'permanent' and m.role <> 'owner' and t.state <> 'cancelled' and t.archived_at is null
     and t.held_at is null and t.due_at >= pg_temp.at('03-01 00:00') and t.due_at < pg_temp.at('04-01 00:00')),
  'due equals the Owner''s own count under RLS');
-- Landing total == the sum of the employee rows of the page it opens (report_people, invoker).
select is((select owned_completed from public.report_tasks_month('2025-03-15')),
  (select coalesce(sum(r.owned_completed), 0)::integer from public.report_people('2025-03-01', '2025-03-31') r
   join public.members m on m.id = r.member_id where m.engagement = 'permanent' and m.role <> 'owner'),
  'completed as primary owner == the sum of report_people''s employee rows');
select is((select on_time from public.report_tasks_month('2025-03-15')),
  (select coalesce(sum(r.on_time), 0)::integer from public.report_people('2025-03-01', '2025-03-31') r
   join public.members m on m.id = r.member_id where m.engagement = 'permanent' and m.role <> 'owner'),
  'on time == the sum of report_people''s employee rows');
select is((select completed_late from public.report_tasks_month('2025-03-15')),
  (select owned_completed - on_time from public.report_tasks_month('2025-03-15')),
  'completed late == completed as primary owner − on time');

-- Another organization's employee and task, due and completed in March: never counted.
select pg_temp.as_system();
insert into public.organizations (id, name) values ('00000000-0000-4000-8000-000000160900', 'Other org 160');
insert into public.members (id, org_id, full_name, email, role, engagement, status, joined_at) values
  ('00000000-0000-4000-8000-000000160901', '00000000-0000-4000-8000-000000160900', 'Other person 160',
   'other-160@maxoff.local', 'staff', 'permanent', 'active', now());
insert into public.tasks (id, org_id, title, task_type_id, primary_owner_id, created_by, due_at, state, completed_at)
  select '00000000-0000-4000-8000-000000160909', '00000000-0000-4000-8000-000000160900', 'Task 160 other org',
    pg_temp.fx('type'), '00000000-0000-4000-8000-000000160901', '00000000-0000-4000-8000-000000160901',
    pg_temp.at('03-12 18:00'), 'completed', pg_temp.at('03-13 12:00');
-- As v75_definer_grants leaves it (on staging, bound for main).
revoke execute on function app.is_working_day(date) from public, anon, authenticated;
select pg_temp.as_member('owner');
select is((select due from public.report_tasks_month('2025-03-15')), 3, 'another organization''s task is never due here');
-- The same point last month: two tasks of person one completed last month, on its first working day
-- (always inside the cut) and on its last day (inside only when today is this month's last working
-- day or later in the count); worked out here, as the system, from this organization's calendar (with
-- the second organization above, app.is_working_day no longer knows whose: every Sunday counted, and the
-- last day of a month shorter in working days than the one before it, 31 Jan 2027, went red).
select pg_temp.as_system();
create temporary table cut_fx as
  with cal as (
    select (date_trunc('month', app.today_ist()) - interval '1 month')::date as prev_from,
           date_trunc('month', app.today_ist())::date as this_from
  ),
  point as (
    select count(*) as n from cal, generate_series(cal.this_from, app.today_ist(), interval '1 day') g(d)
    where app.org_is_working_day(pg_temp.fx('org'), g.d::date) is not false
  ),
  prev_days as (
    select g.d::date as d, row_number() over (order by g.d) as k
    from cal, generate_series(cal.prev_from, cal.this_from - 1, interval '1 day') g(d)
    where app.org_is_working_day(pg_temp.fx('org'), g.d::date) is not false
  )
  select (select min(d) from prev_days) as first_day,
         (select this_from - 1 from cal) as last_day,
         coalesce((select d from prev_days, point where k = point.n), (select this_from - 1 from cal)) as cut;
grant select on cut_fx to authenticated;
insert into public.tasks (id, org_id, title, task_type_id, primary_owner_id, created_by, due_at, state, completed_at)
  select gen_random_uuid(), pg_temp.fx('org'), 'Task 160 last month ' || x.n, pg_temp.fx('type'), pg_temp.fx('p1'),
    pg_temp.fx('owner'), app.ist_day_start(x.d) + interval '20 hours', 'completed', app.ist_day_start(x.d) + interval '12 hours'
  from cut_fx c, lateral (values (1, c.first_day), (2, c.last_day)) x(n, d);
insert into public.task_assignees (task_id, member_id, is_primary, assigned_at)
  select t.id, t.primary_owner_id, true, t.completed_at - interval '2 days'
  from public.tasks t where t.title like 'Task 160 last month %';
select pg_temp.as_member('owner');
select is((select prev_owned_completed from public.report_tasks_month(app.today_ist())),
  (select case when c.last_day <= c.cut then 2 else 1 end from cut_fx c),
  'last month counts only up to the same working day as today');
select lives_ok($$ select * from public.report_tasks_month(app.today_ist()) $$,
  'this month (the same-point cut runs app.is_working_day) answers with the helper revoked from authenticated');

-- Most open: give p1 and p2 more open tasks than anyone the seed holds, the freelancer more still.
select pg_temp.as_system();
insert into public.tasks (id, org_id, title, task_type_id, primary_owner_id, created_by, due_at, state)
  select gen_random_uuid(), pg_temp.fx('org'), 'Task 160 open ' || n, pg_temp.fx('type'),
    case when n <= 60 then pg_temp.fx('free') when n <= 100 then pg_temp.fx('p2') else pg_temp.fx('p1') end,
    pg_temp.fx('owner'), now() + interval '30 days', 'todo'
  from generate_series(1, 145) n;
insert into public.task_assignees (task_id, member_id, is_primary, assigned_at)
  select t.id, t.primary_owner_id, true, now() from public.tasks t where t.title like 'Task 160 open %';
select pg_temp.as_member('owner');
-- p1: 45 open; p2: 40 + t3 (t4 is held but still open) = 42; the freelancer: 60, never listed.
select is((select jsonb_array_length(open_top) from public.report_tasks_month('2025-03-15')), 2, 'most open: two names');
select is((select open_top->0->>'full_name' from public.report_tasks_month('2025-03-15')), 'Tasks month person one', 'most open first: person one');
select is((select (open_top->0->>'open')::integer from public.report_tasks_month('2025-03-15')), 45, 'with 45 open');
select is((select open_top->1->>'full_name' from public.report_tasks_month('2025-03-15')), 'Tasks month person two', 'then person two');
select is((select (open_top->1->>'open')::integer from public.report_tasks_month('2025-03-15')), 42, 'with 42 open (a held task is still open)');
select ok(not exists (select 1 from public.report_tasks_month('2025-03-15') m, jsonb_array_elements(m.open_top) x
                      where x->>'member_id' = pg_temp.fx('free')::text),
  'a freelancer is never listed');

select pg_temp.as_member('admin');
select throws_ok($$ select * from public.report_tasks_month('2025-03-15') $$, 'P0001', null, 'Admin: refused');
select pg_temp.as_member('staff');
select throws_ok($$ select * from public.report_tasks_month('2025-03-15') $$, 'P0001', null, 'Crew: refused');
select pg_temp.as_member('free');
select throws_ok($$ select * from public.report_tasks_month('2025-03-15') $$, 'P0001', null, 'a freelancer: refused');
select pg_temp.as_system();
select ok(not has_function_privilege('anon', 'public.report_tasks_month(date)', 'execute')
  and not has_function_privilege('service_role', 'public.report_tasks_month(date)', 'execute'),
  'anon and service_role may not call it');
select is((select provolatile from pg_proc where oid = 'public.report_tasks_month(date)'::regprocedure), 's',
  'read only (stable)');
select is((select prosecdef from pg_proc where oid = 'public.report_tasks_month(date)'::regprocedure), true,
  'security definer, the guard first and its own org filters (advisor, 3 Dec 2026)');

select * from finish();
rollback;
