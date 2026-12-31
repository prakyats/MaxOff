-- A closed month keeps every report (migration month_close_saves_reports, 22 Dec 2026; WORKFLOWS §7.1 and §7.4;
-- DATA-MODEL §9a): the team's month, the people report and the client work, beside the revenue v3.5 saved.
--   0. the functions: definer and search_path, who may execute;
--   1. who reads a saved report: the Owner only (Admin, Crew, a freelancer, a deactivated member and no sign-in get one
--      refusal, before and after the close, whichever report; anon has no privilege);
--   2. what may be asked: a month, and one of the three reports; never the revenue or the expense totals;
--   3. what the close stores: the live reads' own rows at that moment, without what belongs to the month after (a task or
--      a deliverable due after it, a person or a client who came after it) and the Owner's own late task (never listed); no
--      amount, no other organization's;
--   4. what is not a change: a rename, a promotion, someone who left or came back, a client handed over, a task opened since,
--      a person or a client that came since;
--   5. what is: a day decided, a task finished or cancelled, a deliverable reopened or sent back: the saved reports stay,
--      "Changed since close" names who moved, and only the Owner is told;
--   6. a correction saves today's three reports as the next version and keeps the first;
--   7. a month closed before the reports were kept: none of them, and a correction saves them;
--   8. Revenue's month rows: the saved figure, not today's;
--   9. the comparison by itself: by what was saved, so a figure added to a read later moves nobody.
-- Every name here is neutral. It must pass on any day of any month: "after the month" is this month's first instant.
begin;
create extension if not exists pgtap with schema extensions;
select plan(93);

-- Every scalar value of a document, joined, without uuids, ISO dates and timestamps: an amount or a note
-- check searches this, so a random id or time that happens to contain "700" never fails it (main's CI,
-- run 47861296348, 7 Dec 2026), while every figure, note, meta and diff value is still searched.
create function pg_temp.values_text(j jsonb) returns text language sql immutable as $$
  select coalesce(string_agg(v #>> '{}', ' '), '')
  from jsonb_path_query(j, 'strict $.**') v
  where jsonb_typeof(v) in ('string', 'number', 'boolean')
    and not (jsonb_typeof(v) = 'string'
             and (v #>> '{}') ~* '^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9]{4}-[0-9]{2}-[0-9]{2}([ T].*)?)$');
$$;

delete from public.month_snapshots;

delete from public.deliverable_templates;
delete from public.item_reviews;
delete from public.project_item_stage_list;
delete from public.project_item_stages;
delete from public.revenue_overrides;
delete from public.project_advances;
delete from public.item_billing;
delete from public.cycle_billing;
delete from public.project_billing;
delete from public.project_items;
delete from public.project_cycles;
delete from public.project_item_blueprints;
delete from public.project_stages;
delete from public.projects;
delete from public.project_templates;
delete from public.stage_presets;
delete from public.client_work_alerts;
delete from public.task_requests;
delete from public.task_warnings;
delete from public.task_reviews;
delete from public.task_submissions;
delete from public.task_comments;
delete from public.task_stages;
delete from public.task_assignees;
delete from public.tasks;
delete from public.task_templates;
delete from public.member_coordinators;
delete from public.attendance_events;
delete from public.attendance_days;
delete from public.expense_claims;
delete from public.comp_leave_credit_uses;
delete from public.comp_leave_credits;
delete from public.extra_work_notes;
delete from public.leave_requests;
delete from public.session_events;
delete from public.activity_log;
delete from public.field_definitions;
delete from public.client_contacts;
delete from public.client_admin_assignments;
delete from public.client_brand;
delete from public.client_private;
delete from public.client_close_reasons;
delete from public.clients;
update public.organizations set logo_file_id = null;
delete from public.files;
delete from public.eod_reports;
delete from public.notification_deliveries;
delete from public.notifications;
delete from public.push_subscriptions;
delete from public.member_reachability;
delete from public.members;
delete from auth.identities;

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner',    '00000000-0000-4000-8000-000000220901'),
  ('admin',    '00000000-0000-4000-8000-000000220902'),
  ('staff',    '00000000-0000-4000-8000-000000220903'),
  ('free',     '00000000-0000-4000-8000-000000220904'),
  ('gone',     '00000000-0000-4000-8000-000000220905'),
  ('org_b',    '00000000-0000-4000-8000-000000220910'),
  ('b_owner',  '00000000-0000-4000-8000-000000220911'),
  ('b_admin',  '00000000-0000-4000-8000-000000220912'),
  ('client',   '00000000-0000-4000-8000-0000002209c1'),
  ('b_client', '00000000-0000-4000-8000-0000002209c2'),
  ('idle',       '00000000-0000-4000-8000-0000022090c3'),
  ('came',       '00000000-0000-4000-8000-0000022090c4'),
  ('later',      '00000000-0000-4000-8000-0000022090c5'),
  ('t_own',      '00000000-0000-4000-8000-0000022090d7'),
  ('new',        '00000000-0000-4000-8000-0000022090a1'),
  ('new_client', '00000000-0000-4000-8000-0000022090a2'),
  ('day_ok',     '00000000-0000-4000-8000-0000022090b1'),
  ('day_late',   '00000000-0000-4000-8000-0000022090b2'),
  ('day_wait',   '00000000-0000-4000-8000-0000022090b3'),
  ('t_ok',       '00000000-0000-4000-8000-0000022090d1'),
  ('t_late',     '00000000-0000-4000-8000-0000022090d2'),
  ('t_open',     '00000000-0000-4000-8000-0000022090d3'),
  ('t_free',     '00000000-0000-4000-8000-0000022090d4'),
  ('t_new',      '00000000-0000-4000-8000-0000022090d5'),
  ('t_old',      '00000000-0000-4000-8000-0000022090d6'),
  ('t_next',     '00000000-0000-4000-8000-0000022090d8'),
  ('t_due',      '00000000-0000-4000-8000-0000022090d9'),
  ('t_done',     '00000000-0000-4000-8000-0000022090da'),
  ('t_left',     '00000000-0000-4000-8000-0000022090db'),
  ('t_after',    '00000000-0000-4000-8000-0000022090dc'),
  ('left_on',    '00000000-0000-4000-8000-0000022090e1'),
  ('back',       '00000000-0000-4000-8000-0000022090e2'),
  ('hire',       '00000000-0000-4000-8000-0000022090e3'),
  ('x_due',      '00000000-0000-4000-8000-0000022090e4'),
  ('x_done',     '00000000-0000-4000-8000-0000022090e5'),
  ('x_help',     '00000000-0000-4000-8000-0000022090e6'),
  ('x_note',     '00000000-0000-4000-8000-0000022090e7'),
  ('x_open',     '00000000-0000-4000-8000-0000022090e8'),
  ('x_after',    '00000000-0000-4000-8000-0000022090e9'),
  ('c_after',    '00000000-0000-4000-8000-0000022090f1'),
  ('c_held',     '00000000-0000-4000-8000-0000022090f2'),
  ('c_done',     '00000000-0000-4000-8000-0000022090f3'),
  ('c_sent',     '00000000-0000-4000-8000-0000022090f4'),
  ('c_drop',     '00000000-0000-4000-8000-0000022090f5'),
  ('c_prev',     '00000000-0000-4000-8000-0000022090f6'),
  ('c_last',     '00000000-0000-4000-8000-0000022090f7'),
  ('x_last',     '00000000-0000-4000-8000-0000022090ea'),
  ('t_last',     '00000000-0000-4000-8000-0000022090dd'),
  ('t_held',     '00000000-0000-4000-8000-0000022090de');
insert into fx select 'org', id from public.organizations limit 1;
grant select, insert on fx to authenticated, anon, service_role;

-- The months, from the real IST date: this month, last month, the month before.
create temporary table mo (key text primary key, d date not null);
insert into mo values ('m0', app.month_start(app.today_ist()));
insert into mo values ('m1', app.month_start((select d from mo where key = 'm0') - 1));
insert into mo values ('m2', app.month_start((select d from mo where key = 'm1') - 1));
grant select on mo to authenticated, anon, service_role;

create function pg_temp.fx(k text) returns uuid language sql stable as $$
  select id from fx where key = k;
$$;
create function pg_temp.mo(k text) returns date language sql stable as $$
  select d from mo where key = k;
$$;
create function pg_temp.name(k text) returns text language sql stable as $$
  select to_char(pg_temp.mo(k), 'FMMonth YYYY');
$$;
create function pg_temp.as_member(k text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', pg_temp.fx(k)::text, true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.fx(k), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end;
$$;
-- The Owner's sign-in on the database's own role: what month_close itself runs as (security definer), so
-- the internal builder and helper can be asked directly and compared.
create function pg_temp.as_owner_inside(k text) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claim.sub', pg_temp.fx(k)::text, true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.fx(k), 'role', 'authenticated')::text, true);
end;
$$;
create function pg_temp.as_system() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end;
$$;
create function pg_temp.as_nobody() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end;
$$;
create function pg_temp.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end;
$$;
-- How a call ends: 'ok', NO_PRIVILEGE, or "CODE: the reason".
create function pg_temp.err(sql text) returns text language plpgsql as $$
declare
  v_detail text;
begin
  execute sql;
  return 'ok';
exception
  when sqlstate 'P0001' then
    get stacked diagnostics v_detail = pg_exception_detail;
    return sqlerrm || coalesce(': ' || nullif(v_detail, ''), '');
  when insufficient_privilege then return 'NO_PRIVILEGE';
end;
$$;

-- A saved report as the caller reads it, and its rows.
create function pg_temp.saved(k text, r text) returns jsonb language sql volatile as $$
  select public.month_saved_report(pg_temp.mo(k), r);
$$;
create function pg_temp.rd(k text) returns jsonb language sql volatile as $$
  select public.month_close_read(pg_temp.mo(k));
$$;
-- 'team staff, people staff': who moved, by report, in the read's order.
create function pg_temp.moved(k text) returns text language sql volatile as $$
  select string_agg(r.key || ': ' || coalesce((select string_agg(m ->> 'name', ', ' order by n)
                                               from jsonb_array_elements(r.value) with ordinality e(m, n)), 'nobody'), ' | '
                    order by array_position(array['team', 'people', 'client_work'], r.key))
  from jsonb_each(pg_temp.rd(k) -> 'changed_reports') r;
$$;
-- An IST instant of last month: day 1 to 28, an hour.
create function pg_temp.at(p_day integer, p_time text) returns timestamptz language sql stable as $$
  select ((pg_temp.mo('m1') + p_day - 1)::text || ' ' || p_time || '+05:30')::timestamptz;
$$;

-- People: org A (the seed's organization) and org B.
insert into public.organizations (id, name) values (pg_temp.fx('org_b'), 'Other org 220');
insert into auth.users (id, email)
select id, key || '-220@example.com' from fx where key in ('owner', 'admin', 'staff', 'free', 'gone', 'b_owner', 'b_admin');
insert into public.members (id, org_id, full_name, email, role, status, engagement, joined_at, deactivated_at) values
  (pg_temp.fx('owner'),   pg_temp.fx('org'),   'Test Owner',  'owner-220@example.com',   'owner', 'active',      'permanent', now() - interval '120 days', null),
  (pg_temp.fx('admin'),   pg_temp.fx('org'),   'Zed Admin',   'admin-220@example.com',   'admin', 'active',      'permanent', now() - interval '120 days', null),
  (pg_temp.fx('staff'),   pg_temp.fx('org'),   'Test Crew',   'staff-220@example.com',   'staff', 'active',      'permanent', now() - interval '120 days', null),
  (pg_temp.fx('free'),    pg_temp.fx('org'),   'Test Free',   null,                      'staff', 'active',      'freelance', now() - interval '120 days', null),
  (pg_temp.fx('gone'),    pg_temp.fx('org'),   'Test Gone',   'gone-220@example.com',    'admin', 'deactivated', 'permanent', now(), now()),
  (pg_temp.fx('b_owner'), pg_temp.fx('org_b'), 'Other Owner', 'b_owner-220@example.com', 'owner', 'active',      'permanent', now() - interval '120 days', null),
  (pg_temp.fx('b_admin'), pg_temp.fx('org_b'), 'Other Admin', 'b_admin-220@example.com', 'admin', 'active',      'permanent', now(), null);
select pg_temp.as_owner_inside('owner');
insert into public.clients (id, org_id, name, state, admin_id, activated_at) values
  (pg_temp.fx('client'),   pg_temp.fx('org'),   'Client 220',       'active', pg_temp.fx('admin'),   now()),
  (pg_temp.fx('idle'),     pg_temp.fx('org'),   'Idle client 220',  'active', pg_temp.fx('admin'),   now() - interval '120 days'),
  (pg_temp.fx('later'),    pg_temp.fx('org'),   'Later work 220',   'active', pg_temp.fx('admin'),   now() - interval '120 days'),
  (pg_temp.fx('came'),     pg_temp.fx('org'),   'Came after 220',   'active', pg_temp.fx('admin'),   now());
select pg_temp.as_owner_inside('b_owner');
insert into public.clients (id, org_id, name, state, admin_id, activated_at) values
  (pg_temp.fx('b_client'), pg_temp.fx('org_b'), 'Other client 220', 'active', pg_temp.fx('b_admin'), now());

-- Org A's client work and money, last month: a monthly retainer priced at 6,000; A done (3,000), B open and past its cycle.
-- The two months before have the same two deliverables each and no amount (last month compares with the nearer one only);
-- the idle client has none, "Later" has this month's only, and the last came after the month. One deliverable of this month
-- each, the client's and Later's, is dated its 1st: overdue by now, or due today on the 1st itself, never last month's. The
-- oldest one of all is dated too; the rest have their cycle's end for a date.
select pg_temp.as_member('admin');
insert into fx values ('p', public.project_create(pg_temp.fx('client'), 'Monthly 220', 'monthly', null, null,
  array['Stage 1'], array['A', 'B']));
insert into fx values ('q', public.project_create(pg_temp.fx('later'), 'Later monthly 220', 'monthly', null, null,
  array['Stage 1'], array['A', 'B']));
select pg_temp.as_member('owner');
select public.billing_set_project(pg_temp.fx('p'), 9000, true, null);
select pg_temp.as_system();
insert into fx select 'past', (app.cycle_create((select p from public.projects p where p.id = pg_temp.fx('p')),
  pg_temp.mo('m1'), 'schedule', null, true)).id;
insert into fx select 'older', (app.cycle_create((select p from public.projects p where p.id = pg_temp.fx('p')),
  pg_temp.mo('m2'), 'schedule', null, true)).id;
insert into fx select 'oldest', (app.cycle_create((select p from public.projects p where p.id = pg_temp.fx('p')),
  app.month_start(pg_temp.mo('m2') - 1), 'schedule', null, true)).id;
select pg_temp.as_owner_inside('owner');
update public.project_items set planned_date = pg_temp.mo('m0')
where project_id in (pg_temp.fx('p'), pg_temp.fx('q')) and title = 'A'
  and cycle_id in (select y.id from public.project_cycles y where y.period_start = pg_temp.mo('m0'));
update public.project_items set planned_date = app.month_start(pg_temp.mo('m2') - 1) + 9 where cycle_id = pg_temp.fx('oldest') and title = 'A';
select pg_temp.as_system();
insert into fx select 'item_old', i.id from public.project_items i where i.cycle_id = pg_temp.fx('older') and i.title = 'A';
insert into fx select 'item_a', i.id from public.project_items i where i.cycle_id = pg_temp.fx('past') and i.title = 'A';
insert into fx select 'item_b', i.id from public.project_items i where i.cycle_id = pg_temp.fx('past') and i.title = 'B';
select pg_temp.as_member('owner');
select public.billing_set_cycle_amount(pg_temp.fx('past'), 6000);
select pg_temp.as_member('admin');
select public.item_mark_done(pg_temp.fx('item_a'));

-- Last month's people side. Crew: one day approved, one late, one still waiting; an expense. Tasks: one on time (the Admin
-- helped), one late, one still open; a freelancer's, late.
select pg_temp.as_owner_inside('owner');
insert into public.attendance_days (id, member_id, work_date, state, submitted_choice, submitted_at, final_status, late_minutes, decided_by, decided_at) values
  (pg_temp.fx('day_ok'),   pg_temp.fx('staff'), pg_temp.mo('m1') + 1, 'approved',       'present', now(), 'present', null, pg_temp.fx('owner'), now()),
  (pg_temp.fx('day_late'), pg_temp.fx('staff'), pg_temp.mo('m1') + 2, 'approved',       'present', now(), 'present', 25,   pg_temp.fx('owner'), now()),
  (pg_temp.fx('day_wait'), pg_temp.fx('staff'), pg_temp.mo('m1') + 3, 'pending_review', 'present', now(), null,      null, null, null);
insert into public.comp_leave_credits (member_id, days, granted_by, granted_on, expires_on, note) values
  (pg_temp.fx('staff'), 1, pg_temp.fx('owner'), pg_temp.mo('m1') + 5, pg_temp.mo('m1') + 200, 'A Sunday worked');
insert into public.expense_claims (member_id, expense_date, amount, category_id, note, state, decided_by, decided_at) values
  (pg_temp.fx('staff'), pg_temp.mo('m1') + 6, 700, (select id from public.list_items where list_key = 'expense_category' limit 1),
   'Lunch', 'approved', pg_temp.fx('owner'), now());
select pg_temp.as_system();
insert into fx select 'type', id from public.task_types where archived_at is null order by position limit 1;
alter table public.tasks disable trigger user;
alter table public.task_assignees disable trigger user;
alter table public.task_submissions disable trigger user;
insert into public.tasks (id, org_id, title, task_type_id, primary_owner_id, created_by, due_at, state, completed_at) values
  (pg_temp.fx('t_ok'),   pg_temp.fx('org'), 'Task 220 on time', pg_temp.fx('type'), pg_temp.fx('staff'), pg_temp.fx('owner'),
    pg_temp.at(10, '18:00'), 'completed', pg_temp.at(11, '12:00')),
  (pg_temp.fx('t_late'), pg_temp.fx('org'), 'Task 220 late', pg_temp.fx('type'), pg_temp.fx('staff'), pg_temp.fx('owner'),
    pg_temp.at(5, '18:00'), 'completed', pg_temp.at(8, '12:00')),
  (pg_temp.fx('t_open'), pg_temp.fx('org'), 'Task 220 open', pg_temp.fx('type'), pg_temp.fx('staff'), pg_temp.fx('owner'),
    pg_temp.at(20, '18:00'), 'in_progress', null),
  (pg_temp.fx('t_own'),  pg_temp.fx('org'), 'Task 220 the Owner''s', pg_temp.fx('type'), pg_temp.fx('owner'), pg_temp.fx('owner'),
    pg_temp.at(6, '18:00'), 'completed', pg_temp.at(9, '12:00')),
  (pg_temp.fx('t_free'), pg_temp.fx('org'), 'Task 220 freelance', pg_temp.fx('type'), pg_temp.fx('free'), pg_temp.fx('owner'),
    pg_temp.at(11, '18:00'), 'completed', pg_temp.at(14, '12:00'));
insert into public.task_assignees (task_id, member_id, is_primary, assigned_at, acknowledged_at, acknowledged_by) values
  (pg_temp.fx('t_ok'),   pg_temp.fx('staff'), true,  pg_temp.at(1, '10:00'), pg_temp.at(1, '12:00'), pg_temp.fx('staff')),
  (pg_temp.fx('t_ok'),   pg_temp.fx('admin'), false, pg_temp.at(1, '10:00'), null, null),
  (pg_temp.fx('t_late'), pg_temp.fx('staff'), true,  pg_temp.at(1, '10:00'), null, null),
  (pg_temp.fx('t_open'), pg_temp.fx('staff'), true,  pg_temp.at(2, '10:00'), null, null),
  (pg_temp.fx('t_own'),  pg_temp.fx('owner'), true,  pg_temp.at(1, '10:00'), null, null),
  (pg_temp.fx('t_free'), pg_temp.fx('free'),  true,  pg_temp.at(1, '10:00'), null, null);
insert into public.task_submissions (task_id, submitted_by, at, version) values
  (pg_temp.fx('t_ok'),   pg_temp.fx('staff'), pg_temp.at(9, '10:00'), 1),
  (pg_temp.fx('t_late'), pg_temp.fx('staff'), pg_temp.at(7, '10:00'), 1),
  (pg_temp.fx('t_own'),  pg_temp.fx('owner'), pg_temp.at(8, '10:00'), 1),
  (pg_temp.fx('t_free'), pg_temp.fx('free'),  pg_temp.at(13, '10:00'), 1);

-- Org B: its own person's task, its own client's work; a cycle priced last month.
insert into public.tasks (org_id, title, task_type_id, primary_owner_id, created_by, due_at, state, completed_at) values
  (pg_temp.fx('org_b'), 'Other task 220', pg_temp.fx('type'), pg_temp.fx('b_admin'), pg_temp.fx('b_owner'),
    pg_temp.at(12, '18:00'), 'completed', pg_temp.at(13, '12:00'));
select pg_temp.as_member('b_admin');
insert into fx values ('bp', public.project_create(pg_temp.fx('b_client'), 'Other monthly 220', 'monthly', null, null,
  array['Stage 1'], array['X']));
select pg_temp.as_system();
insert into fx select 'b_past', (app.cycle_create((select p from public.projects p where p.id = pg_temp.fx('bp')),
  pg_temp.mo('m1'), 'schedule', null, true)).id;
select pg_temp.as_member('b_owner');
select public.billing_set_cycle_amount(pg_temp.fx('b_past'), 7777);

-- Who is in the month, and who is on its live pages for something else. Crew who leaves later, was away then, or joined after
-- it; and freelancers who have left since, each with one thing only: a task due in it, one finished in it, one helped on, one
-- noted, one handed in before it and still waiting (open, never overdue), and (the last) one due after it. One more freelancer
-- joined on its last day and has nothing yet.
select pg_temp.as_system();
insert into auth.users (id, email)
select id, key || '-220@example.com' from fx where key in ('left_on', 'back', 'hire', 'x_due', 'x_done', 'x_help', 'x_note', 'x_open', 'x_after', 'x_last');
select pg_temp.as_owner_inside('owner');
insert into public.members (id, org_id, full_name, email, role, status, engagement, joined_at, deactivated_at) values
  (pg_temp.fx('left_on'), pg_temp.fx('org'), 'Test Leaver',    'left_on-220@example.com', 'staff', 'active',      'permanent', now() - interval '120 days', null),
  (pg_temp.fx('back'),    pg_temp.fx('org'), 'Test Returner',  'back-220@example.com',    'staff', 'deactivated', 'permanent', now() - interval '120 days', pg_temp.at(1, '12:00') - interval '3 days'),
  (pg_temp.fx('hire'),    pg_temp.fx('org'), 'Test Hire',      'hire-220@example.com',    'staff', 'active',      'permanent', now(), null),
  (pg_temp.fx('x_due'),   pg_temp.fx('org'), 'Past due',       null, 'staff', 'deactivated', 'freelance', now() - interval '120 days', now()),
  (pg_temp.fx('x_done'),  pg_temp.fx('org'), 'Past done',      null, 'staff', 'deactivated', 'freelance', now() - interval '120 days', now()),
  (pg_temp.fx('x_help'),  pg_temp.fx('org'), 'Past helper',    null, 'staff', 'deactivated', 'freelance', now() - interval '120 days', now()),
  (pg_temp.fx('x_note'),  pg_temp.fx('org'), 'Past noted',     null, 'staff', 'deactivated', 'freelance', now() - interval '120 days', now()),
  (pg_temp.fx('x_open'),  pg_temp.fx('org'), 'Past open',      null, 'staff', 'deactivated', 'freelance', now() - interval '120 days', now()),
  (pg_temp.fx('x_after'), pg_temp.fx('org'), 'Past later',     null, 'staff', 'deactivated', 'freelance', now() - interval '120 days', now()),
  (pg_temp.fx('x_last'),  pg_temp.fx('org'), 'Last day',       null, 'staff', 'active',      'freelance', app.ist_day_start(pg_temp.mo('m0')) - interval '1 hour', null);
insert into public.attendance_days (member_id, work_date, state, submitted_choice, submitted_at, final_status, decided_by, decided_at) values
  (pg_temp.fx('left_on'), pg_temp.mo('m1') + 1, 'approved', 'present', now(), 'present', pg_temp.fx('owner'), now());
select pg_temp.as_system();
insert into public.tasks (id, org_id, title, task_type_id, primary_owner_id, created_by, due_at, state, completed_at) values
  -- The Crew member's, due at the very first instant after the month: overdue by now on any day.
  (pg_temp.fx('t_next'),  pg_temp.fx('org'), 'Task 220 next month''s', pg_temp.fx('type'), pg_temp.fx('staff'), pg_temp.fx('owner'),
    app.ist_day_start(pg_temp.mo('m0')), 'in_progress', null),
  (pg_temp.fx('t_due'),   pg_temp.fx('org'), 'Task 220 due', pg_temp.fx('type'), pg_temp.fx('x_due'), pg_temp.fx('owner'),
    pg_temp.at(12, '18:00'), 'completed', now()),
  (pg_temp.fx('t_done'),  pg_temp.fx('org'), 'Task 220 done', pg_temp.fx('type'), pg_temp.fx('x_done'), pg_temp.fx('owner'),
    pg_temp.at(1, '18:00') - interval '4 days', 'completed', pg_temp.at(6, '12:00')),
  (pg_temp.fx('t_left'),  pg_temp.fx('org'), 'Task 220 left open', pg_temp.fx('type'), pg_temp.fx('x_open'), pg_temp.fx('owner'),
    pg_temp.at(1, '18:00') - interval '5 days', 'submitted', null),
  (pg_temp.fx('t_after'), pg_temp.fx('org'), 'Task 220 after', pg_temp.fx('type'), pg_temp.fx('x_after'), pg_temp.fx('owner'),
    app.ist_day_start(pg_temp.mo('m0')), 'todo', null),
  -- The Admin's, due on the month's last evening: the month's own.
  (pg_temp.fx('t_last'),  pg_temp.fx('org'), 'Task 220 last evening', pg_temp.fx('type'), pg_temp.fx('admin'), pg_temp.fx('owner'),
    app.ist_day_start(pg_temp.mo('m0')) - interval '1 hour', 'todo', null);
-- The freelancer's, on hold: open, never overdue.
insert into public.tasks (id, org_id, title, task_type_id, primary_owner_id, created_by, due_at, state, held_at, held_by, hold_reason) values
  (pg_temp.fx('t_held'),  pg_temp.fx('org'), 'Task 220 on hold', pg_temp.fx('type'), pg_temp.fx('free'), pg_temp.fx('owner'),
    pg_temp.at(15, '18:00'), 'in_progress', now(), pg_temp.fx('owner'), 'Waiting for the client');
insert into public.task_assignees (task_id, member_id, is_primary, assigned_at, acknowledged_at, acknowledged_by) values
  (pg_temp.fx('t_next'),  pg_temp.fx('staff'),   true,  pg_temp.at(3, '10:00'), null, null),
  (pg_temp.fx('t_next'),  pg_temp.fx('x_note'),  false, pg_temp.at(3, '10:00'), pg_temp.at(3, '12:00'), pg_temp.fx('x_note')),
  (pg_temp.fx('t_ok'),    pg_temp.fx('x_help'),  false, pg_temp.at(1, '10:00'), null, null),
  (pg_temp.fx('t_due'),   pg_temp.fx('x_due'),   true,  pg_temp.at(1, '10:00') - interval '20 days', null, null),
  (pg_temp.fx('t_done'),  pg_temp.fx('x_done'),  true,  pg_temp.at(1, '10:00') - interval '20 days', null, null),
  (pg_temp.fx('t_left'),  pg_temp.fx('x_open'),  true,  pg_temp.at(1, '10:00') - interval '20 days', null, null),
  (pg_temp.fx('t_after'), pg_temp.fx('x_after'), true,  pg_temp.at(1, '10:00') - interval '20 days', null, null),
  (pg_temp.fx('t_last'),  pg_temp.fx('admin'),   true,  pg_temp.at(1, '10:00'), null, null),
  (pg_temp.fx('t_held'),  pg_temp.fx('free'),    true,  pg_temp.at(1, '10:00'), null, null);
insert into public.task_submissions (task_id, submitted_by, at, version) values
  (pg_temp.fx('t_due'),  pg_temp.fx('x_due'),  now(), 1),
  (pg_temp.fx('t_done'), pg_temp.fx('x_done'), pg_temp.at(1, '18:00') - interval '6 days', 1);

-- The clients the same way: one who left, with work of after the month only; one whose project is on hold (its open work is
-- never overdue; one deliverable was approved in the month, a day after it was done); and four who came or left since, each
-- here by one thing only: a project completed in it, a deliverable of after it sent back in it, one of it dropped, one of the
-- month before (what By Admin compares with) done. The last became Active on its last day and has nothing yet.
alter table public.clients disable trigger user;
alter table public.projects disable trigger user;
alter table public.project_cycles disable trigger user;
alter table public.project_items disable trigger user;
alter table public.project_item_stage_list disable trigger user;
insert into public.clients (id, org_id, name, state, admin_id, activated_at) values
  (pg_temp.fx('c_after'), pg_temp.fx('org'), 'Left since 220',   'inactive', pg_temp.fx('admin'), now() - interval '120 days'),
  (pg_temp.fx('c_held'),  pg_temp.fx('org'), 'On hold 220',      'active',   pg_temp.fx('admin'), now() - interval '120 days'),
  (pg_temp.fx('c_done'),  pg_temp.fx('org'), 'Finished 220',     'inactive', pg_temp.fx('admin'), now()),
  (pg_temp.fx('c_sent'),  pg_temp.fx('org'), 'Sent back 220',    'inactive', pg_temp.fx('admin'), now()),
  (pg_temp.fx('c_drop'),  pg_temp.fx('org'), 'Dropped 220',      'inactive', pg_temp.fx('admin'), now()),
  (pg_temp.fx('c_prev'),  pg_temp.fx('org'), 'Month before 220', 'inactive', pg_temp.fx('admin'), now()),
  (pg_temp.fx('c_last'),  pg_temp.fx('org'), 'Last day 220',     'active',   pg_temp.fx('admin'), app.ist_day_start(pg_temp.mo('m0')) - interval '1 hour');
create function pg_temp.work(p_client text, p_title text, p_day date, p_state public.item_state) returns uuid language plpgsql as $$
declare
  v_project uuid; v_cycle uuid; v_item uuid;
begin
  select p.id into v_project from public.projects p where p.client_id = pg_temp.fx(p_client) and p.state <> 'completed' limit 1;
  if v_project is null then
    insert into public.projects (org_id, client_id, name, recurrence, state, created_by)
    values (pg_temp.fx('org'), pg_temp.fx(p_client), p_title, 'monthly', 'in_progress', pg_temp.fx('owner')) returning id into v_project;
  end if;
  insert into public.project_cycles (org_id, project_id, period_start, period_end, label, state, generated_by)
  values (pg_temp.fx('org'), v_project, app.month_start(p_day), (app.month_start(p_day) + interval '1 month')::date - 1, 'M', 'open', 'manual')
  on conflict do nothing;
  select y.id into v_cycle from public.project_cycles y where y.project_id = v_project and y.period_start = app.month_start(p_day);
  insert into public.project_items (org_id, project_id, cycle_id, origin_cycle_id, title, position, state, planned_date,
    done_at, done_by, approved_at, approved_by, cancelled_at, cancelled_by, cancelled_reason)
  values (pg_temp.fx('org'), v_project, v_cycle, v_cycle, p_title, 'a', p_state, p_day,
    case when p_state = 'approved' then pg_temp.at(5, '10:00') end, case when p_state = 'approved' then pg_temp.fx('admin') end,
    case when p_state = 'approved' then pg_temp.at(6, '10:00') end, case when p_state = 'approved' then pg_temp.fx('admin') end,
    case when p_state = 'cancelled' then now() end, case when p_state = 'cancelled' then pg_temp.fx('admin') end,
    case when p_state = 'cancelled' then 'Not needed' end)
  returning id into v_item;
  return v_item;
end;
$$;
select pg_temp.work('came', 'After 1', pg_temp.mo('m0'), 'open');
select pg_temp.work('c_after', 'After 2', pg_temp.mo('m0'), 'open');
select pg_temp.work('c_held', 'Held of the month', pg_temp.mo('m1') + 9, 'open');
select pg_temp.work('c_held', 'Held from before', pg_temp.mo('m2') + 9, 'open');
select pg_temp.work('c_held', 'Approved', pg_temp.mo('m1') + 9, 'approved');
update public.projects set held_at = now(), held_by = pg_temp.fx('owner'), hold_reason = 'Waiting for footage' where client_id = pg_temp.fx('c_held');
insert into public.projects (org_id, client_id, name, recurrence, state, created_by, completed_at, completed_by) values
  (pg_temp.fx('org'), pg_temp.fx('c_done'), 'Finished', 'monthly', 'completed', pg_temp.fx('owner'), pg_temp.at(9, '12:00'), pg_temp.fx('admin'));
insert into fx select 'item_sent', pg_temp.work('c_sent', 'After 3', pg_temp.mo('m0'), 'open');
insert into public.item_reviews (org_id, item_id, decision, reason, reviewer_id, at) values
  (pg_temp.fx('org'), pg_temp.fx('item_sent'), 'rejected', 'Brighter', pg_temp.fx('admin'), pg_temp.at(20, '12:00'));
select pg_temp.work('c_drop', 'Dropped', pg_temp.mo('m1') + 9, 'cancelled');
select pg_temp.work('c_prev', 'Done before', pg_temp.mo('m2') + 9, 'approved');
-- "Later"'s deliverable of this month has waited 20 days at its next step: stuck by now, on any day. So have 200 more of this
-- month, 10 days each, longer than the client's own B of last month (5 days): the live lists stop at the 200 longest waits.
insert into public.project_item_stage_list (org_id, project_id, item_id, name, position, done_at, done_by)
select i.org_id, i.project_id, i.id, 'Stage 0', '0', now() - interval '20 days', pg_temp.fx('admin')
from public.project_items i where i.project_id = pg_temp.fx('q') and i.title = 'A';
insert into public.project_item_stage_list (org_id, project_id, item_id, name, position, done_at, done_by)
select i.org_id, i.project_id, i.id, 'Stage 0', '0', now() - interval '5 days', pg_temp.fx('admin')
from public.project_items i where i.id = pg_temp.fx('item_b');
-- The A of the month before moved on yesterday. What is on hold has waited all along.
insert into public.project_item_stage_list (org_id, project_id, item_id, name, position, done_at, done_by)
select i.org_id, i.project_id, i.id, 'Stage 0', '0', now() - interval '1 day', pg_temp.fx('admin')
from public.project_items i where i.id = pg_temp.fx('item_old');
insert into public.project_item_stage_list (org_id, project_id, item_id, name, position)
select i.org_id, i.project_id, i.id, 'Stage 1', '1' from public.project_items i join public.projects p on p.id = i.project_id
where p.client_id = pg_temp.fx('c_held') and i.state = 'open';
-- The client's oldest B is through its steps (the one not ticked is archived): open, waiting at none.
update public.project_item_stage_list set done_at = now() - interval '30 days', done_by = pg_temp.fx('admin')
where item_id in (select i.id from public.project_items i where i.cycle_id = pg_temp.fx('oldest') and i.title = 'B');
insert into public.project_item_stage_list (org_id, project_id, item_id, name, position, archived_at)
select i.org_id, i.project_id, i.id, 'Stage 9', '9', now() from public.project_items i where i.cycle_id = pg_temp.fx('oldest') and i.title = 'B';
with p as (select i.project_id, i.cycle_id from public.project_items i join public.projects j on j.id = i.project_id where j.client_id = pg_temp.fx('c_after')),
many as (
  insert into public.project_items (org_id, project_id, cycle_id, origin_cycle_id, title, position, state, planned_date)
  select pg_temp.fx('org'), p.project_id, p.cycle_id, p.cycle_id, 'After ' || g, 'b', 'open', pg_temp.mo('m0') from p, generate_series(1, 200) g
  returning id, org_id, project_id)
insert into public.project_item_stage_list (org_id, project_id, item_id, name, position, done_at, done_by)
select m.org_id, m.project_id, m.id, s.name, s.position, case when s.position = '0' then now() - interval '10 days' end,
  case when s.position = '0' then pg_temp.fx('admin') end
from many m, (values ('Stage 0', '0'), ('Stage 1', '1')) s(name, position);
-- Planned at its month's start, as live: work made later in a cycle waits from its own day (v4.25).
update public.project_items i set created_at = app.ist_day_start(y.period_start)
from public.project_cycles y
where y.id = i.cycle_id and y.period_start is not null and i.org_id = pg_temp.fx('org');
alter table public.clients enable trigger user;
alter table public.projects enable trigger user;
alter table public.project_cycles enable trigger user;
alter table public.project_items enable trigger user;
alter table public.project_item_stage_list enable trigger user;

-- The live reads of last month, as the three pages make them, kept to compare: taken by the Owner through the app's own role.
create function pg_temp.live() returns jsonb language sql volatile as $$
  select jsonb_build_object(
    'team', (select jsonb_agg(to_jsonb(s) order by s.id) from public.month_summary_v2(pg_temp.mo('m1')) s),
    'hours', (select jsonb_agg(to_jsonb(h) order by h.id) from public.month_summary_hours(pg_temp.mo('m1')) h),
    'days', (select jsonb_agg(to_jsonb(d) order by d.member_id) from public.report_people_days_v2(pg_temp.mo('m1'), pg_temp.mo('m0') - 1) d),
    'rows', (select jsonb_agg(to_jsonb(r) order by r.member_id) from public.report_people_v2(pg_temp.mo('m1'), pg_temp.mo('m0') - 1) r),
    'late', (select jsonb_agg(to_jsonb(l) order by l.task_id) from public.report_task_delays_v2(pg_temp.mo('m1'), pg_temp.mo('m0') - 1) l),
    'clients', (select jsonb_agg(to_jsonb(c) - array['project_id', 'project_name', 'recurrence', 'delivery_date'] order by c.client_id)
                from public.report_client_board_v3(pg_temp.mo('m1'), pg_temp.mo('m0') - 1, pg_temp.mo('m2'), pg_temp.mo('m1') - 1) c
                where c.project_id is null),
    'board', (select jsonb_agg(to_jsonb(b) order by b.client_id)
              from public.report_client_board_v2(pg_temp.mo('m1'), pg_temp.mo('m0') - 1, pg_temp.mo('m2'), pg_temp.mo('m1') - 1) b),
    'stuck_list', (select jsonb_agg(w.item_id) from public.report_work_stuck(app.today_ist(), app.today_ist()) w where w.kind = 'stuck'),
    'admins', (select jsonb_agg(jsonb_build_object('admin_id', a.admin_id, 'sent_back', a.sent_back,
                 'approve_median_hours', a.approve_median_hours, 'overdue_earlier', a.overdue_earlier) order by a.admin_id nulls last)
               from public.report_admin_facts_v2(pg_temp.mo('m1'), pg_temp.mo('m0') - 1) a));
$$;

-- ===========================================================================================================
-- 0. The functions
-- ===========================================================================================================
select has_function('public', 'month_saved_report', array['date', 'text'], 'month_saved_report(month date, report text) exists');
select ok((select p.prosecdef and p.provolatile = 's' and p.proconfig @> array['search_path=""'] and p.prorettype = 'jsonb'::regtype
           from pg_proc p where p.oid = 'public.month_saved_report(date, text)'::regprocedure),
  'month_saved_report: security definer, stable, empty search_path, returns jsonb');
select ok(has_function_privilege('authenticated', 'public.month_saved_report(date, text)', 'execute')
          and not has_function_privilege('anon', 'public.month_saved_report(date, text)', 'execute'),
  'month_saved_report: authenticated may call it, anon may not');
select ok(not has_function_privilege('authenticated', 'app.month_snapshot_reports(uuid, date)', 'execute')
          and not has_function_privilege('anon', 'app.month_snapshot_reports(uuid, date)', 'execute')
          and not has_function_privilege('authenticated', 'app.month_report_changes(jsonb, jsonb)', 'execute')
          and not has_function_privilege('anon', 'app.month_report_changes(jsonb, jsonb)', 'execute'),
  'the builder and the comparison: never authenticated or anon');
select pg_temp.as_member('owner');
select is(pg_temp.err(format('select app.month_snapshot_reports(%L, %L)', pg_temp.fx('org'), pg_temp.mo('m1'))), 'NO_PRIVILEGE',
  'not even the Owner builds the reports directly');
select pg_temp.as_owner_inside('owner');
select is(pg_temp.err(format('select app.month_snapshot_reports(%L, %L)', pg_temp.fx('org_b'), pg_temp.mo('m1'))),
  'FORBIDDEN: Only the Owner closes a month.', 'the builder answers only for the caller''s own organization');
select pg_temp.as_owner_inside('admin');
select is(pg_temp.err(format('select app.month_snapshot_reports(%L, %L)', pg_temp.fx('org'), pg_temp.mo('m1'))),
  'FORBIDDEN: Only the Owner closes a month.', 'and only for its Owner');

-- ===========================================================================================================
-- 1. Who reads (before the close: the refusal says nothing about the month)
-- ===========================================================================================================
create temporary table refused (who text, report text, before_close text, after_close text);
grant select, insert, update on refused to authenticated, anon;
create function pg_temp.ask(p_after boolean) returns void language plpgsql as $$
declare
  v_who text;
  v_report text;
  v_said text;
begin
  foreach v_who in array array['admin', 'staff', 'free', 'gone', 'nobody'] loop
    foreach v_report in array array['team', 'people', 'client_work', 'revenue', ''] loop
      if v_who = 'nobody' then perform pg_temp.as_nobody(); else perform pg_temp.as_member(v_who); end if;
      v_said := pg_temp.err(format('select public.month_saved_report(%L, %L)', pg_temp.mo('m1'), v_report));
      perform pg_temp.as_system();
      if p_after then
        update refused r set after_close = v_said where r.who = v_who and r.report = v_report;
      else
        insert into refused values (v_who, v_report, v_said);
      end if;
    end loop;
  end loop;
end;
$$;
select pg_temp.ask(false);
select is((select count(*)::integer from refused where before_close = 'FORBIDDEN: Only the Owner sees which months are closed.'), 25,
  'the client''s Admin, Crew, a freelancer, a deactivated member and no sign-in: one refusal for every report, a wrong one included');
select pg_temp.as_anon();
select is(pg_temp.err(format('select public.month_saved_report(%L, %L)', pg_temp.mo('m1'), 'team')), 'NO_PRIVILEGE', 'anon has no privilege');
select pg_temp.as_member('owner');
select is(pg_temp.saved('m1', 'team'), null, 'the Owner: a month not closed has no saved report');
select is(pg_temp.saved('m0', 'people'), null, 'nor has this month');

-- ===========================================================================================================
-- 2. What may be asked
-- ===========================================================================================================
select is(pg_temp.err('select public.month_saved_report(null, ''team'')'), 'VALIDATION: Pick a month.', 'no month is refused');
select is(pg_temp.err(format('select public.month_saved_report(%L, null)', pg_temp.mo('m1'))), 'VALIDATION: Pick a report.', 'no report is refused');
select is((select count(*)::integer from unnest(array['revenue', 'expenses', 'month_summary', 'data', 'Team', '']) r
           where pg_temp.err(format('select public.month_saved_report(%L, %L)', pg_temp.mo('m1'), r)) = 'VALIDATION: Pick a report.'), 6,
  'and so is any other part of the document: the revenue, the expense totals, the old month summary');

-- ===========================================================================================================
-- 3. What the close stores
-- ===========================================================================================================
create temporary table kept (key text primary key, j jsonb not null);
grant select, insert on kept to authenticated, anon, service_role;
insert into kept select 'live', pg_temp.live();
select is(public.month_close(pg_temp.mo('m1')), 1, 'the Owner closes last month');
insert into kept select 'team', pg_temp.saved('m1', 'team');
insert into kept select 'people', pg_temp.saved('m1', 'people');
insert into kept select 'client_work', pg_temp.saved('m1', 'client_work');
create function pg_temp.kept(k text) returns jsonb language sql stable as $$ select j from kept where key = k; $$;
-- What the close should keep of the live reads: Tasks by person's rows without the people named, Open and Overdue counted
-- again among the tasks due by the month's end; its late list without the Owner's own and without an open task of after it.
create function pg_temp.own_rows(p_rows jsonb, variadic p_without text[]) returns jsonb language sql stable as $$
  select jsonb_agg(r || (select jsonb_build_object('open_now', count(*),
                                                    'overdue_now', count(*) filter (where t.state <> 'submitted' and t.held_at is null))
                         from public.tasks t
                         where t.primary_owner_id::text = r ->> 'member_id' and t.state not in ('completed', 'cancelled')
                           and app.to_ist_date(t.due_at) < pg_temp.mo('m0'))
                   order by r ->> 'member_id')
  from jsonb_array_elements(p_rows) r
  where r ->> 'member_id' not in (select pg_temp.fx(k)::text from unnest(p_without) k);
$$;
create function pg_temp.own_late(p_late jsonb) returns jsonb language sql stable as $$
  select jsonb_agg(l order by l ->> 'task_id') from jsonb_array_elements(p_late) l
  where l ->> 'primary_owner_id' <> pg_temp.fx('owner')::text
    and (l ->> 'open' = 'false' or app.to_ist_date((l ->> 'due_at')::timestamptz) < pg_temp.mo('m0'));
$$;
create function pg_temp.row_of(p_rows jsonb, p_id text, k text) returns jsonb language sql stable as $$
  select r from jsonb_array_elements(p_rows) r where r ->> p_id = pg_temp.fx(k)::text;
$$;
insert into kept select 'own_rows', pg_temp.own_rows(pg_temp.kept('live') -> 'rows', 'hire', 'x_after');
insert into kept select 'own_late', pg_temp.own_late(pg_temp.kept('live') -> 'late');
select pg_temp.as_system();
select is(pg_temp.kept('team') - 'report',
  (select jsonb_build_object('version', 1, 'saved_at', s.closed_at) from public.month_snapshots s where s.org_id = pg_temp.fx('org')),
  'a saved report says its version and when it was saved');
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.kept('team')) k), array['report', 'saved_at', 'version'],
  'and nothing else: no amount, no note');
select is((select jsonb_agg(p - array['hours', 'days'] order by p ->> 'id') from jsonb_array_elements(pg_temp.kept('team') -> 'report') p),
  pg_temp.kept('live') -> 'team', 'team: Month''s own figures at that moment, everyone in it');
select is((select jsonb_agg((p -> 'hours') || jsonb_build_object('id', p -> 'id') order by p ->> 'id')
           from jsonb_array_elements(pg_temp.kept('team') -> 'report') p),
  pg_temp.kept('live') -> 'hours', 'with their late starts and early leaves');
select is((select jsonb_agg(jsonb_build_object('member_id', p -> 'id', 'statuses', p -> 'days') order by p ->> 'id')
           from jsonb_array_elements(pg_temp.kept('team') -> 'report') p),
  pg_temp.kept('live') -> 'days', 'and a word for each day of the month');
select is((select array_agg(p ->> 'full_name' order by n) from jsonb_array_elements(pg_temp.kept('team') -> 'report') with ordinality e(p, n)),
  array['Test Crew', 'Test Leaver', 'Zed Admin'],
  'in the page''s order, by name: no freelancer, nobody who had left before it or joined after it, as on the page');
select ok((select (p ->> 'days_worked')::numeric = 2 and (p ->> 'pending_days')::numeric = 1 and (p #>> '{hours,late_days}')::int = 1
                  and p #>> '{days,1}' = 'in' and p #>> '{days,2}' = 'late' and p #>> '{days,3}' = 'waiting'
           from jsonb_array_elements(pg_temp.kept('team') -> 'report') p where p ->> 'id' = pg_temp.fx('staff')::text),
  'the fixture''s Crew member: 2 worked, 1 late, 1 not decided');
select is(pg_temp.kept('people') #> '{report,rows}', pg_temp.kept('own_rows'),
  'people: Tasks by person''s rows, everyone with anything of the month and whoever was on the team by then');
select is((select count(*)::integer from unnest(array['hire', 'x_after']) k where pg_temp.row_of(pg_temp.kept('live') -> 'rows', 'member_id', k) is not null), 2,
  'the live page also lists someone who joined after the month, and one whose only task is of after it');
select is(pg_temp.kept('people') #> '{report,late}', pg_temp.kept('own_late'), 'and its late and overdue tasks, as the page lists them');
select is(jsonb_array_length(pg_temp.kept('live') -> 'late'), 7,
  'the read behind it holds the Owner''s own late task too, which the page never lists, and two of after the month');
select is((select jsonb_build_object('on_time', r -> 'on_time', 'late', r -> 'completed_late', 'open', r -> 'open_now', 'overdue', r -> 'overdue_now')
           from pg_temp.row_of(pg_temp.kept('people') #> '{report,rows}', 'member_id', 'staff') r),
  '{"on_time": 1, "late": 1, "open": 1, "overdue": 1}'::jsonb, 'the fixture''s Crew member: one on time, one late, one open and overdue');
select is((select jsonb_build_object('open', r -> 'open_now', 'overdue', r -> 'overdue_now')
           from pg_temp.row_of(pg_temp.kept('live') -> 'rows', 'member_id', 'staff') r),
  '{"open": 2, "overdue": 2}'::jsonb, 'where the live page counts next month''s task beside it');
select is((select jsonb_build_object('open', r -> 'open_now', 'overdue', r -> 'overdue_now')
           from pg_temp.row_of(pg_temp.kept('people') #> '{report,rows}', 'member_id', 'x_open') r),
  '{"open": 1, "overdue": 0}'::jsonb, 'a task handed in and still waiting is open, not overdue');
select is((select jsonb_object_agg(k, jsonb_build_array(r -> 'open_now', r -> 'overdue_now'))
           from unnest(array['admin', 'free', 'x_last']) k,
             lateral pg_temp.row_of(pg_temp.kept('people') #> '{report,rows}', 'member_id', k) r),
  '{"admin": [1, 1], "free": [1, 0], "x_last": [0, 0]}'::jsonb,
  'one due on the last evening is the month''s, one on hold is not overdue, and who joined on the last day is in it');
select is((select jsonb_agg(c - array['on_board', 'overdue_earlier', 'oldest_overdue_days', 'stuck'] order by c ->> 'client_id')
           from jsonb_array_elements(pg_temp.kept('client_work') #> '{report,clients}') c),
  (select jsonb_agg(c - array['overdue_outside', 'due_next_3_days', 'oldest_overdue_days', 'stuck', 'stuck_oldest_days', 'stuck_oldest_stage']
                    order by c ->> 'client_id')
   from jsonb_array_elements(pg_temp.kept('live') -> 'clients') c
   where c ->> 'client_id' not in (pg_temp.fx('came')::text, pg_temp.fx('c_after')::text)),
  'client_work: By client''s rows, without a client who came after the month or is here for later work alone');
select is((select count(*)::integer from unnest(array['came', 'c_after']) k where pg_temp.row_of(pg_temp.kept('live') -> 'clients', 'client_id', k) is not null), 2,
  'both of whom the live page does list');
-- By Admin lists the clients marked on_board, and reads from the same row what its own live read says.
select is((select jsonb_agg((select jsonb_object_agg(k, c -> k) from jsonb_object_keys(pg_temp.kept('live') #> '{board,0}') k
                             where k not in ('overdue_outside', 'due_next_3_days', 'oldest_overdue_days'))
                            order by c ->> 'client_id')
           from jsonb_array_elements(pg_temp.kept('client_work') #> '{report,clients}') c where (c ->> 'on_board')::boolean),
  (select jsonb_agg(b - array['overdue_outside', 'due_next_3_days', 'oldest_overdue_days'] order by b ->> 'client_id')
   from jsonb_array_elements(pg_temp.kept('live') -> 'board') b
   where b ->> 'client_id' not in (select pg_temp.fx(k)::text from unnest(array['later', 'came', 'c_after', 'c_sent']) k)),
  'By Admin''s clients are those marked on_board, figure for figure its own live read, without those it lists for later work alone');
select is(pg_temp.kept('client_work') #> '{report,admins}', pg_temp.kept('live') -> 'admins', 'and each card''s own facts of the month');
select is((select a - 'overdue_earlier' from jsonb_array_elements(pg_temp.kept('client_work') #> '{report,admins}') a
           where a ->> 'admin_id' = pg_temp.fx('admin')::text),
  jsonb_build_object('admin_id', pg_temp.fx('admin'), 'sent_back', 1, 'approve_median_hours', 24.0), 'the fixture''s Admin: 1 sent back, approves in a day');
select ok((select (c ->> 'planned')::int = 2 and (c ->> 'done')::int = 1 and (c ->> 'overdue')::int = 1
           from jsonb_array_elements(pg_temp.kept('client_work') #> '{report,clients}') c where c ->> 'client_id' = pg_temp.fx('client')::text),
  'the fixture''s client: 1 of 2 done, 1 overdue');
select ok((select (c ->> 'prev_planned')::int = 2 and (c ->> 'prev_done')::int = 0
           from jsonb_array_elements(pg_temp.kept('client_work') #> '{report,clients}') c where c ->> 'client_id' = pg_temp.fx('client')::text),
  'compared with the whole month before, and that month only: 0 of 2');
-- Overdue from before the month: A and B of the two months before. This month's own, overdue or due by now, is nowhere.
select is((select jsonb_build_object('earlier', c -> 'overdue_earlier', 'oldest', c -> 'oldest_overdue_days')
           from jsonb_array_elements(pg_temp.kept('client_work') #> '{report,clients}') c where c ->> 'client_id' = pg_temp.fx('client')::text),
  jsonb_build_object('earlier', 4, 'oldest', app.today_ist() - (app.month_start(pg_temp.mo('m2') - 1) + 9)),
  'overdue from before the month: 4, the oldest from two months before it');
select is((select jsonb_build_object('planned', c -> 'planned', 'earlier', c -> 'overdue_earlier', 'oldest', c -> 'oldest_overdue_days', 'stuck', c -> 'stuck')
           from pg_temp.row_of(pg_temp.kept('client_work') #> '{report,clients}', 'client_id', 'later') c),
  '{"planned": 0, "earlier": 0, "oldest": null, "stuck": 0}'::jsonb, 'a client whose only work is of this month has nothing overdue or stuck in last month''s');
select ok((select (c ->> 'overdue_outside')::int + (c ->> 'due_next_3_days')::int > 4
           from pg_temp.row_of(pg_temp.kept('live') -> 'clients', 'client_id', 'client') c)
          and (select (c ->> 'overdue_outside')::int + (c ->> 'due_next_3_days')::int > 0 and (c ->> 'stuck')::int >= 1
               from pg_temp.row_of(pg_temp.kept('live') -> 'clients', 'client_id', 'later') c)
          and (select bool_and(not c ?| array['overdue_outside', 'due_next_3_days', 'stuck_oldest_days', 'stuck_oldest_stage'])
               from jsonb_array_elements(pg_temp.kept('client_work') #> '{report,clients}') c),
  'the live rows also count this month''s deliverables, overdue, due or stuck by now; the saved ones have no such count');
select is((select c -> 'stuck' from pg_temp.row_of(pg_temp.kept('client_work') #> '{report,clients}', 'client_id', 'client') c), '3'::jsonb,
  'stuck: the month''s open deliverable and two of the four from before it (one moved on yesterday, one is through its steps), whatever '
  'waits longer since');
select ok(jsonb_array_length(pg_temp.kept('live') -> 'stuck_list') = 200 and not pg_temp.kept('live') -> 'stuck_list' ? pg_temp.fx('item_b')::text,
  'where the live list, full with later work, no longer has the month''s own');
select is((select jsonb_build_object('planned', c -> 'planned', 'done', c -> 'done', 'held', c -> 'held', 'before', c -> 'prev_planned',
                                     'earlier', c -> 'overdue_earlier', 'oldest', c -> 'oldest_overdue_days', 'stuck', c -> 'stuck')
           from pg_temp.row_of(pg_temp.kept('client_work') #> '{report,clients}', 'client_id', 'c_held') c),
  '{"planned": 2, "done": 1, "held": 1, "before": 1, "earlier": 0, "oldest": null, "stuck": 0}'::jsonb,
  'work on hold is neither overdue nor stuck, of the month or from before it');
select is((select sum((a ->> 'overdue_earlier')::int) from jsonb_array_elements(pg_temp.kept('client_work') #> '{report,admins}') a),
  (select sum((c ->> 'overdue_earlier')::int) from jsonb_array_elements(pg_temp.kept('client_work') #> '{report,clients}') c),
  'and the cards'' "from earlier" is the sum of their clients''');
select is((select array_agg(c ->> 'client_id' order by c ->> 'client_id') from jsonb_array_elements(pg_temp.kept('client_work') #> '{report,clients}') c
           where not (c ->> 'on_board')::boolean),
  (select array_agg(pg_temp.fx(k)::text order by pg_temp.fx(k)::text) from unnest(array['idle', 'later', 'c_sent', 'c_last']) k),
  'a client with nothing planned (since the last day too), one with later work alone and one with only something sent back are on By client, '
  'off By Admin''s list');
-- Written alike from any session, and with a word for every day of a month of 30 or of 31.
select pg_temp.as_owner_inside('owner');
set local timezone = 'Asia/Kolkata';
select is(app.month_snapshot_reports(pg_temp.fx('org'), pg_temp.mo('m1')) -> 'people', pg_temp.kept('people') -> 'report',
  'the times in it are written alike from a session in IST');
reset timezone;
select is((select array_agg(jsonb_array_length(app.month_snapshot_reports(pg_temp.fx('org'), pg_temp.mo(k)) #> '{team,0,days}') order by k)
           from unnest(array['m1', 'm2']) k),
  array[pg_temp.mo('m0') - pg_temp.mo('m1'), pg_temp.mo('m1') - pg_temp.mo('m2')], 'every day of last month, and of the month before');
select pg_temp.as_system();
select ok((select bool_and(pg_temp.values_text(k.j -> 'report') !~ '(^| )(700|3000|6000|9000|7777)(\.0+)?( |$)')
           from kept k where k.key in ('team', 'people', 'client_work')),
  'no amount in any of the three: not the cycle''s, not the deliverable''s, not the expense');
select ok((select bool_and(k.j::text not like '%' || pg_temp.fx('b_admin') || '%' and k.j::text not like '%' || pg_temp.fx('b_client') || '%'
                           and k.j::text not like '%Other%') from kept k),
  'and no other organization''s person, task or client');
select pg_temp.as_member('owner');
select is(pg_temp.saved('m1', 'people'), public.month_saved_report(pg_temp.mo('m1') + 9, 'people'), 'any date of the month means that month');
select is(pg_temp.rd('m1') #> '{latest,data}' ?| array['team', 'people', 'client_work'], false,
  'the close screen''s read does not carry the three reports');
select is(pg_temp.rd('m1') -> 'changed_reports', '{"team": [], "people": [], "client_work": []}'::jsonb, 'nobody has moved since the close');

-- After the close, the same refusals, word for word.
select pg_temp.as_system();
select pg_temp.ask(true);
select is((select count(*)::integer from refused where after_close = before_close), 25, 'once it is closed, everyone else gets the very same refusal');
select pg_temp.as_member('admin');
select is((select count(*)::integer from public.month_snapshots), 0, 'an Admin reads no row of the table either');
-- The money key alone does not open the people's side: the three keys are asked for together.
select pg_temp.as_system();
insert into public.role_permissions (role, permission) values ('admin', 'finance.view');
select pg_temp.as_member('admin');
select is(pg_temp.err(format('select public.month_saved_report(%L, %L)', pg_temp.mo('m1'), 'team')),
  'FORBIDDEN: Only the Owner sees which months are closed.', 'nor with the money key alone');
select pg_temp.as_system();
delete from public.role_permissions where role = 'admin' and permission = 'finance.view';

-- ===========================================================================================================
-- 4. What is not a change
-- ===========================================================================================================
select pg_temp.as_owner_inside('owner');
update public.members set full_name = 'Alpha Crew' where id = pg_temp.fx('staff');
update public.clients set name = 'Client 220 renamed' where id = pg_temp.fx('client');
insert into auth.users (id, email) values (pg_temp.fx('new'), 'new-220@example.com');
insert into public.members (id, org_id, full_name, email, role, status, engagement, joined_at) values
  (pg_temp.fx('new'), pg_temp.fx('org'), 'Test Newcomer', 'new-220@example.com', 'staff', 'active', 'permanent', now());
insert into public.clients (id, org_id, name, state, admin_id, activated_at) values
  (pg_temp.fx('new_client'), pg_temp.fx('org'), 'New client 220', 'active', pg_temp.fx('owner'), now());
-- One was made an Admin and has left; one who was away all that month is back: last month's list has them now, with nothing.
update public.members set role = 'admin', status = 'deactivated', deactivated_at = now() where id = pg_temp.fx('left_on');
update public.members set status = 'active', deactivated_at = null where id = pg_temp.fx('back');
select pg_temp.as_system();
alter table public.clients disable trigger user;
alter table public.projects disable trigger user;
alter table public.project_cycles disable trigger user;
alter table public.project_items disable trigger user;
alter table public.project_item_stage_list disable trigger user;
-- A client handed to the Owner and paused; another gets a deliverable of the month before (By Admin lists it from then on); a
-- stuck one of the month before is through its steps.
update public.project_item_stage_list set done_at = now(), done_by = pg_temp.fx('admin')
where item_id in (select i.id from public.project_items i where i.cycle_id = pg_temp.fx('older') and i.title = 'B');
update public.clients set admin_id = pg_temp.fx('owner'), state = 'paused' where id = pg_temp.fx('c_held');
select pg_temp.work('c_sent', 'From before', pg_temp.mo('m2') + 9, 'open');
insert into public.tasks (id, org_id, title, task_type_id, primary_owner_id, created_by, due_at, state) values
  (pg_temp.fx('t_new'), pg_temp.fx('org'), 'Task 220 new', pg_temp.fx('type'), pg_temp.fx('staff'), pg_temp.fx('owner'),
    now() + interval '20 days', 'todo');
insert into public.task_assignees (task_id, member_id, is_primary, assigned_at) values (pg_temp.fx('t_new'), pg_temp.fx('staff'), true, now());
-- Another, long overdue: due before the month began, so none of the month's own.
insert into public.tasks (id, org_id, title, task_type_id, primary_owner_id, created_by, due_at, state) values
  (pg_temp.fx('t_old'), pg_temp.fx('org'), 'Task 220 long overdue', pg_temp.fx('type'), pg_temp.fx('staff'), pg_temp.fx('owner'),
    pg_temp.at(1, '18:00') - interval '12 days', 'in_progress');
insert into public.task_assignees (task_id, member_id, is_primary, assigned_at) values
  (pg_temp.fx('t_old'), pg_temp.fx('staff'), true, pg_temp.at(1, '18:00') - interval '20 days');
-- And a deliverable of the month before, done since.
select pg_temp.as_member('admin');
select public.item_mark_done(pg_temp.fx('item_old'));
select pg_temp.as_member('owner');
select isnt((select x.open_now from public.report_people_v2(pg_temp.mo('m1'), pg_temp.mo('m0') - 1) x where x.member_id = pg_temp.fx('staff')),
  (select (r ->> 'open_now')::int from jsonb_array_elements(pg_temp.kept('people') #> '{report,rows}') r where r ->> 'member_id' = pg_temp.fx('staff')::text),
  'the Crew member has more open tasks than at the close');
select ok((select x.overdue_now from public.report_people_v2(pg_temp.mo('m1'), pg_temp.mo('m0') - 1) x where x.member_id = pg_temp.fx('staff')) = 3
          and exists (select 1 from public.report_task_delays_v2(pg_temp.mo('m1'), pg_temp.mo('m0') - 1) d where d.task_id = pg_temp.fx('t_old'))
          and (select c.prev_done from public.report_client_board_v3(pg_temp.mo('m1'), pg_temp.mo('m0') - 1, pg_temp.mo('m2'), pg_temp.mo('m1') - 1) c
               where c.client_id = pg_temp.fx('client') and c.project_id is null) = 1,
  'one of them overdue on the live page, on its late list too, and the client''s month before has one more done');
select is(pg_temp.moved('m1'), 'team: nobody | people: nobody | client_work: nobody',
  'a rename, a promotion, someone who left or came back, a client handed over, a task opened since, one long overdue, the month '
  'before, a person who joined and a client who came since: nobody moved');
select ok(pg_temp.row_of(pg_temp.live() -> 'team', 'id', 'back') is not null
          and (select b ->> 'admin_id' = pg_temp.fx('owner')::text from pg_temp.row_of(pg_temp.live() -> 'board', 'client_id', 'c_held') b),
  'though the live month now lists the one who came back, and the client under the Owner');
-- Comp leave earned in the month and used after it: true of today, not of the month.
select pg_temp.as_owner_inside('owner');
-- Since v5.1.0 its last day may be the next month's: granted in December, used in January, December closed.
update public.comp_leave_credits set used_days = 1, expires_on = app.ist_month_end(app.ist_month_end(granted_on) + 1)
where member_id = pg_temp.fx('staff');
select pg_temp.as_member('owner');
select is((select x.credits_used from public.month_summary_v2(pg_temp.mo('m1')) x where x.id = pg_temp.fx('staff')), 1::numeric,
  'the day''s comp leave earned in the month has been used since');
select is(pg_temp.moved('m1'), 'team: nobody | people: nobody | client_work: nobody', 'and nobody moved in the month');
select is(pg_temp.err(format('select public.month_correct(%L, %L)', pg_temp.mo('m1'), 'Checking the month again')),
  'INVALID_STATE: Nothing changed.', 'and a correction is refused: nothing changed');

-- ===========================================================================================================
-- 5. What is a change, each on its own report
-- ===========================================================================================================
select pg_temp.as_owner_inside('owner');
update public.attendance_days set state = 'approved', final_status = 'present', decided_by = pg_temp.fx('owner'), decided_at = now()
where id = pg_temp.fx('day_wait');
select pg_temp.as_member('owner');
select is(pg_temp.moved('m1'), 'team: Alpha Crew | people: nobody | client_work: nobody',
  'a day decided after the close moves Month: who, in today''s name');
-- The late list on its own: the late task's deadline a day earlier leaves every count of the row as it was.
select pg_temp.as_system();
update public.tasks set due_at = due_at - interval '1 day' where id = pg_temp.fx('t_late');
select pg_temp.as_member('owner');
select is(pg_temp.moved('m1'), 'team: Alpha Crew | people: Alpha Crew | client_work: nobody',
  'a late task''s deadline changed since moves Tasks by person, though no count of the row does');
select pg_temp.as_system();
update public.tasks set due_at = due_at + interval '1 day' where id = pg_temp.fx('t_late');
select pg_temp.as_member('owner');
select is(pg_temp.moved('m1'), 'team: Alpha Crew | people: nobody | client_work: nobody', 'put back, it has not moved');
select pg_temp.as_system();
update public.tasks set state = 'completed', completed_at = now() where id = pg_temp.fx('t_open');
insert into public.task_submissions (task_id, submitted_by, at, version) values (pg_temp.fx('t_open'), pg_temp.fx('staff'), now(), 1);
select pg_temp.as_member('owner');
select is(pg_temp.moved('m1'), 'team: Alpha Crew | people: Alpha Crew | client_work: nobody',
  'a task of the month finished after the close moves Tasks by person (due and done)');
select pg_temp.as_member('admin');
select public.item_reopen(pg_temp.fx('item_a'), 'Needs another cut');
select pg_temp.as_member('owner');
select is(pg_temp.moved('m1'), 'team: Alpha Crew | people: Alpha Crew | client_work: Client 220 renamed',
  'a deliverable reopened after the close moves Client work');
-- A row that had nothing of the month and has now, a row that has nothing any more, and a client's two figures that no
-- deliverable of the month gives.
select pg_temp.as_owner_inside('owner');
insert into public.attendance_days (member_id, work_date, state, submitted_choice, submitted_at, final_status, decided_by, decided_at) values
  (pg_temp.fx('admin'), pg_temp.mo('m1') + 1, 'approved', 'present', now(), 'present', pg_temp.fx('owner'), now());
select pg_temp.as_system();
update public.tasks set state = 'cancelled', completed_at = null, cancelled_at = now(), cancelled_reason = 'Not needed' where id = pg_temp.fx('t_free');
update public.projects set state = 'in_progress', completed_at = null, completed_by = null where client_id = pg_temp.fx('c_done');
insert into public.item_reviews (org_id, item_id, decision, reason, reviewer_id, at) values
  (pg_temp.fx('org'), pg_temp.fx('item_sent'), 'rejected', 'Brighter still', pg_temp.fx('admin'), pg_temp.at(21, '12:00'));
select pg_temp.as_member('owner');
select is(pg_temp.moved('m1'),
  'team: Alpha Crew, Zed Admin | people: Alpha Crew, Test Free | client_work: Client 220 renamed, Finished 220, Sent back 220',
  'a first day decided, an only task cancelled, a finished project reopened, a deliverable sent back again: each moves whose it is');
select is((select array_agg(distinct k order by k) from jsonb_each(pg_temp.rd('m1') -> 'changed_reports') r, jsonb_array_elements(r.value) m,
             jsonb_object_keys(m) k), array['id', 'name'], 'who moved is an id and a name, never a figure');
select ok(pg_temp.saved('m1', 'team') = pg_temp.kept('team') and pg_temp.saved('m1', 'people') = pg_temp.kept('people')
          and pg_temp.saved('m1', 'client_work') = pg_temp.kept('client_work'),
  'the three saved reports are byte for byte what the close stored');
select ok(pg_temp.live() -> 'team' <> pg_temp.kept('live') -> 'team' and pg_temp.live() -> 'rows' <> pg_temp.kept('live') -> 'rows'
          and pg_temp.live() -> 'clients' <> pg_temp.kept('live') -> 'clients', 'while the live reads have all moved');
select pg_temp.as_member('admin');
select is(pg_temp.err(format('select public.month_close_read(%L)', pg_temp.mo('m1'))),
  'FORBIDDEN: Only the Owner sees a month''s close.', 'who moved is the Owner''s: the Admin who reopened it is refused');
select pg_temp.as_member('staff');
select is(pg_temp.err(format('select public.month_close_read(%L)', pg_temp.mo('m1'))),
  'FORBIDDEN: Only the Owner sees a month''s close.', 'and so is the Crew member it names');

-- ===========================================================================================================
-- 8. Revenue's month rows (before the correction, then after it)
-- ===========================================================================================================
select pg_temp.as_member('owner');
select is((select (m ->> 'achieved')::numeric from jsonb_array_elements(public.month_close_states() -> 'months') m
           where (m ->> 'month')::date = pg_temp.mo('m1')), 3000::numeric, 'Revenue''s month row keeps the closed month''s Achieved, 3,000');
select is((select (t.achieved)::numeric from public.revenue_months_summary() t where t.month = pg_temp.mo('m1')), 0::numeric,
  'while the live month now says 0');

-- ===========================================================================================================
-- 6. A correction
-- ===========================================================================================================
select pg_temp.as_system();
update public.month_snapshots set closed_at = closed_at - interval '3 days' where org_id = pg_temp.fx('org') and version = 1;
select pg_temp.as_member('owner');
select is((pg_temp.saved('m1', 'team') ->> 'saved_at')::timestamptz, now() - interval '3 days', 'the close was three days ago');
select is(public.month_correct(pg_temp.mo('m1'), 'A day decided, a task finished, A reopened'), 2, 'the Owner corrects: version 2');
select ok((pg_temp.saved('m1', 'team') ->> 'version')::int = 2
          and pg_temp.saved('m1', 'people') #> '{report,rows}' = pg_temp.own_rows(pg_temp.live() -> 'rows', 'hire', 'x_after', 'new')
          and pg_temp.saved('m1', 'people') #> '{report,late}' = pg_temp.own_late(pg_temp.live() -> 'late'),
  'the saved reports are now version 2''s: today''s rows, still without later work and the people who came after the month');
select is((pg_temp.saved('m1', 'team') ->> 'saved_at')::timestamptz, now(), 'saved when the correction was, not when the month was closed');
select is(pg_temp.moved('m1'), 'team: nobody | people: nobody | client_work: nobody', 'and compared with it, nobody has moved');
select is((select (m ->> 'achieved')::numeric from jsonb_array_elements(public.month_close_states() -> 'months') m
           where (m ->> 'month')::date = pg_temp.mo('m1')), 0::numeric, 'Revenue''s month row says version 2''s Achieved');
select pg_temp.as_system();
select ok((select s.data -> 'team' = pg_temp.kept('team') -> 'report' and s.data -> 'people' = pg_temp.kept('people') -> 'report'
                  and s.data -> 'client_work' = pg_temp.kept('client_work') -> 'report'
           from public.month_snapshots s where s.org_id = pg_temp.fx('org') and s.version = 1), 'version 1 still holds what the close stored');

-- ===========================================================================================================
-- 7. A month closed before the reports were kept (org B, as v3.5 stored it), and another organization's Owner
-- ===========================================================================================================
select pg_temp.as_member('b_owner');
select is(pg_temp.saved('m1', 'team'), null, 'org B''s Owner: org A''s closed month is not theirs');
select pg_temp.as_owner_inside('b_owner');
insert into public.month_snapshots (org_id, month, version, data, closed_by)
values (pg_temp.fx('org_b'), pg_temp.mo('m1'), 1, app.month_snapshot_build(pg_temp.fx('org_b'), pg_temp.mo('m1')), pg_temp.fx('b_owner'));
select pg_temp.as_member('b_owner');
select is((select count(*)::integer from unnest(array['team', 'people', 'client_work']) r
           where pg_temp.saved('m1', r) - 'saved_at' = '{"version": 1, "report": null}'::jsonb), 3,
  'closed before: the month is closed, and none of its three reports was kept');
select is(pg_temp.rd('m1') -> 'changed_reports', 'null'::jsonb, 'nothing to compare: who moved is null, not "nobody"');
select is(public.month_correct(pg_temp.mo('m1'), 'Keeping every report of this month'), 2, 'a correction is allowed with no figure changed');
select ok(jsonb_typeof(pg_temp.saved('m1', 'team') -> 'report') = 'array'
          and jsonb_array_length(pg_temp.saved('m1', 'people') #> '{report,rows}') = 1
          and jsonb_typeof(pg_temp.saved('m1', 'client_work') #> '{report,clients}') = 'array', 'and saves the three');
select is(pg_temp.rd('m1') -> 'changed_reports', '{"team": [], "people": [], "client_work": []}'::jsonb, 'from then on they are compared too');
select ok((select count(*) = 1 and bool_and(n #>> '{}' = 'Other Admin')
           from unnest(array['team', 'people', 'client_work']) r,
             jsonb_path_query(pg_temp.saved('m1', r) -> 'report', 'strict $.**.full_name') n)
          and (select count(*) = 1 and bool_and(c ->> 'client_name' = 'Other client 220')
               from jsonb_array_elements(pg_temp.saved('m1', 'client_work') #> '{report,clients}') c),
  'with org B''s own people and clients only');

-- ===========================================================================================================
-- 9. The comparison by itself
-- ===========================================================================================================
select pg_temp.as_system();
create function pg_temp.doc(p_days jsonb, p_more jsonb) returns jsonb language sql immutable as $$
  select jsonb_build_object(
    'team', jsonb_build_array(p_more || jsonb_build_object('id', 'a', 'full_name', 'Ann', 'days_worked', 1, 'days', p_days,
                                                           'hours', p_more || '{"late_days": 1}'::jsonb)),
    'people', jsonb_build_object(
      'rows', jsonb_build_array(p_more || '{"member_id": "b", "full_name": "Bea", "due": 1}'::jsonb),
      'late', jsonb_build_array(p_more || '{"task_id": "t", "primary_owner_id": "b", "open": false}'::jsonb)),
    'client_work', jsonb_build_object(
      'clients', jsonb_build_array(p_more || '{"client_id": "c", "client_name": "Cee", "planned": 1}'::jsonb), 'admins', '[]'::jsonb));
$$;
select is(app.month_report_changes(pg_temp.doc('["in", "off"]', '{}'), pg_temp.doc('["in", "off"]', '{"added_later": 3}')),
  '{"team": [], "people": [], "client_work": []}'::jsonb, 'a figure the reads gain in a later release moves nobody in a month closed before it');
select is(app.month_report_changes(pg_temp.doc('["in", "off"]', '{"kept": 2}'), pg_temp.doc('["in", "off"]', '{"kept": 3}')),
  '{"team": [{"id": "a", "name": "Ann"}], "people": [{"id": "b", "name": "Bea"}], "client_work": [{"id": "c", "name": "Cee"}]}'::jsonb,
  'a saved figure that differs moves whose it is');
select is(app.month_report_changes(pg_temp.doc('["in", "off"]', '{}'), pg_temp.doc('["off", "in"]', '{}')),
  '{"team": [{"id": "a", "name": "Ann"}], "people": [], "client_work": []}'::jsonb, 'and the days are compared one by one, in their order');
-- A row with one figure and nothing else: is it compared? Every figure of the month, and every one that is not.
create function pg_temp.counts(p_report text, p_key text) returns boolean language sql stable as $$
  select jsonb_path_exists(app.month_snapshot_figures(
    case p_report
      when 'people' then jsonb_build_object('people', jsonb_build_object('rows', jsonb_build_array(jsonb_build_object('member_id', 'a', p_key, 1))))
      when 'client_work' then jsonb_build_object('client_work', jsonb_build_object('clients', jsonb_build_array(jsonb_build_object('client_id', 'a', p_key, 1))))
      else jsonb_build_object(p_report, jsonb_build_array(jsonb_build_object('id', 'a', p_key, 1))) end),
    'strict $.**[*] ? (@.member_id == "a" || @.client_id == "a" || @.id == "a")', '{}', true);
$$;
create temporary table figures (report text, key text, is_figure boolean);
insert into figures
select r, k, true from unnest(array['team', 'month_summary']) r,
  unnest(array['days_worked', 'additional_leave', 'comp_leave_days', 'days_off_worked', 'pending_days', 'overtime_notes', 'credits_granted']) k
union all select r, k, false from unnest(array['team', 'month_summary']) r, unnest(array['working_days', 'credits_used', 'credits_expired']) k
union all select 'people', k, true from unnest(array['due', 'due_done', 'owned_completed', 'on_time', 'completed_late', 'helped', 'revision_loops',
                                                     'hand_in_hours', 'noted_in_hours']) k
union all select 'people', k, false from unnest(array['open_now', 'overdue_now']) k
union all select 'client_work', k, true from unnest(array['planned', 'done', 'overdue', 'no_date', 'held', 'on_track', 'done_on_time',
                                                          'projects_completed', 'sent_back']) k
union all select 'client_work', k, false from unnest(array['overdue_earlier', 'oldest_overdue_days', 'due_so_far', 'prev_planned', 'prev_done',
                                                           'prev_done_on_time', 'prev_open', 'stuck']) k;
select is((select string_agg(f.report || '.' || f.key, ', ') from figures f where pg_temp.counts(f.report, f.key) is distinct from f.is_figure), null,
  'each figure of the month alone makes a row count, and no figure that is only true at the moment does');

select * from finish();
rollback;
