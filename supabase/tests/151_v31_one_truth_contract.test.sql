-- v3.1 "One truth" contract test (owner-approved 30 Nov 2026; PRODUCT §2.1; docs/handoff/one-truth-spec.md §D):
-- ONE fixture, and every surface reports the same counts: the decisions waiting (the shared definition, the
-- Approvals badge's session_bundle, the end-of-day strip, the morning message), the overdue tasks (the shared
-- definition, the weekly digest's daily payload, the end-of-day report, the morning message; a handed-in task,
-- a held one and one whose pasted files Google is still copying never count) and the overdue deliverables (per Admin: the shared definition, the end-of-day
-- report's rows and strip, the morning message's "who is behind"); a waiting day never counts as present.
begin;
\ir lib/lock-job-tables.psql
create extension if not exists pgtap with schema extensions;
select plan(38);

delete from public.early_leave_requests;
delete from public.client_work_alerts;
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
delete from public.notification_deliveries;
delete from public.notifications;
delete from public.push_subscriptions;
delete from public.members;
delete from auth.identities;
delete from auth.users;
delete from public.activity_log;
delete from public.holidays;
update public.org_settings set weekly_off_days = '{}';

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner', '00000000-0000-4000-8000-000000015101'), ('ravi', '00000000-0000-4000-8000-000000015102'),
  ('asha', '00000000-0000-4000-8000-000000015103'), ('kiran', '00000000-0000-4000-8000-000000015104'),
  ('lata', '00000000-0000-4000-8000-000000015105'), ('mohan', '00000000-0000-4000-8000-000000015106'),
  ('c_sharma', '00000000-0000-4000-8000-000000015111'), ('c_bakery', '00000000-0000-4000-8000-000000015112'),
  ('c_own', '00000000-0000-4000-8000-000000015113');
insert into fx select 'org', id from public.organizations limit 1;
grant all on fx to authenticated, anon, service_role;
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
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
  perform set_config('role', 'postgres', true);
end;
$$;

insert into auth.users (id, email) select id, key || '@example.com' from fx where key not in ('org') and key not like 'c\_%';
insert into public.members (id, org_id, full_name, email, role, status, joined_at) values
  (pg_temp.fx('owner'), pg_temp.fx('org'), 'Prishit', 'owner@example.com', 'owner', 'active', now() - interval '60 days'),
  (pg_temp.fx('ravi'),  pg_temp.fx('org'), 'Ravi',    'ravi@example.com',  'admin', 'active', now() - interval '60 days'),
  (pg_temp.fx('asha'),  pg_temp.fx('org'), 'Asha',    'asha@example.com',  'admin', 'active', now() - interval '60 days'),
  (pg_temp.fx('kiran'), pg_temp.fx('org'), 'Kiran',   'kiran@example.com', 'staff', 'active', now() - interval '60 days'),
  (pg_temp.fx('lata'),  pg_temp.fx('org'), 'Lata',    'lata@example.com',  'staff', 'active', now() - interval '60 days'),
  (pg_temp.fx('mohan'), pg_temp.fx('org'), 'Mohan',   'mohan@example.com', 'staff', 'active', now() - interval '60 days');
insert into public.clients (id, org_id, name, state, admin_id, activated_at) values
  (pg_temp.fx('c_sharma'), pg_temp.fx('org'), 'Sharma Weddings', 'active', pg_temp.fx('ravi'), now()),
  (pg_temp.fx('c_bakery'), pg_temp.fx('org'), 'Blue Bakery',     'active', pg_temp.fx('asha'), now()),
  (pg_temp.fx('c_own'),    pg_temp.fx('org'), 'Studio Reel',     'draft',  null,               null);
update public.client_admin_assignments set from_at = app.ist_day_start(app.today_ist() - 30);

-- Deliverables. Ravi: 2 done today, 3 overdue, 1 on track due in 2 days (Behind). Asha: 1 done, 1 due
-- tomorrow (At risk). The Owner's own client: 1 overdue. Asha also has a held project with an item past its
-- date: On hold, never overdue.
select pg_temp.as_member('ravi');
select public.project_create(pg_temp.fx('c_sharma'), 'Wedding film', 'one_time', null, app.today_ist() + 10,
  '{}'::text[], array['R done 1', 'R done 2', 'R late 1', 'R late 2', 'R late 3', 'R soon']);
select pg_temp.as_member('asha');
select public.project_create(pg_temp.fx('c_bakery'), 'Menu reels', 'one_time', null, app.today_ist() + 10,
  '{}'::text[], array['A done', 'A tomorrow']);
select public.project_create(pg_temp.fx('c_bakery'), 'Held reel', 'one_time', null, app.today_ist() + 10,
  '{}'::text[], array['A held late']);
select pg_temp.as_member('owner');
select public.project_create(pg_temp.fx('c_own'), 'Showreel', 'one_time', null, app.today_ist() + 10,
  '{}'::text[], array['O late']);
select pg_temp.as_system();
create function pg_temp.item(t text) returns uuid language sql stable as $$ select id from public.project_items where title = t; $$;
select pg_temp.as_member('ravi');
select public.item_mark_done(pg_temp.item('R done 1'));
select public.item_mark_done(pg_temp.item('R done 2'));
select public.item_update(pg_temp.item(t), jsonb_build_object('planned_date', app.today_ist() - 2))
from unnest(array['R late 1', 'R late 2', 'R late 3']) t;
select public.item_update(pg_temp.item('R soon'), jsonb_build_object('planned_date', app.today_ist() + 2));
select pg_temp.as_member('asha');
select public.item_mark_done(pg_temp.item('A done'));
select public.item_update(pg_temp.item('A tomorrow'), jsonb_build_object('planned_date', app.today_ist() + 1));
select public.item_update(pg_temp.item('A held late'), jsonb_build_object('planned_date', app.today_ist() - 1));
select public.project_hold((select id from public.projects where name = 'Held reel'), 'Client on a break');
select pg_temp.as_member('owner');
select public.item_update(pg_temp.item('O late'), jsonb_build_object('planned_date', app.today_ist() - 1));
select pg_temp.as_system();

-- Tasks: one overdue (to do, past due), one held past due, one handed in to the Admin past due, one approved by
-- the Admin past due (the Owner's decision), one on track, and one past due whose Drive link was pasted in time and
-- is still being copied by Google (v5.5, tasks.copying_since).
create function pg_temp.task(t text, who text, due timestamptz) returns uuid language plpgsql as $$
declare v_id uuid;
begin
  perform pg_temp.as_member('owner');
  v_id := public.task_create(t, null, (select id from public.task_types where org_id = pg_temp.fx('org') and name = 'Normal'),
    null, 'medium', now() + interval '3 days', array[pg_temp.fx(who)], pg_temp.fx(who), null);
  perform pg_temp.as_system();
  update public.tasks set due_at = due where id = v_id;
  insert into fx values (t, v_id);
  return v_id;
end;
$$;
select pg_temp.task('t_overdue', 'kiran', now() - interval '5 hours');
select pg_temp.task('t_held', 'lata', now() - interval '5 hours');
select pg_temp.task('t_submitted', 'mohan', now() - interval '1 day');
select pg_temp.task('t_admin_approved', 'kiran', now() - interval '1 day');
select pg_temp.task('t_ahead', 'lata', now() + interval '2 days');
select pg_temp.task('t_copying', 'kiran', now() - interval '5 hours');
update public.tasks set copying_since = now() - interval '6 hours' where id = pg_temp.fx('t_copying');
select pg_temp.as_member('owner');
select public.task_hold(pg_temp.fx('t_held'), 'Waiting for the client');
select pg_temp.as_system();
update public.tasks set state = 'submitted', submitted_at = now() - interval '2 hours' where id = pg_temp.fx('t_submitted');
update public.tasks set state = 'admin_approved', submitted_at = now() - interval '3 hours', admin_approved_at = now() - interval '1 hour'
where id = pg_temp.fx('t_admin_approved');

-- Attendance today: two started and waiting for the Owner (In, never present), one decided present, one not started.
insert into public.attendance_days (member_id, work_date, state, submitted_choice, submitted_at, started_at)
values (pg_temp.fx('kiran'), app.today_ist(), 'pending_review', 'present', now() - interval '3 hours', now() - interval '3 hours'),
       (pg_temp.fx('lata'),  app.today_ist(), 'pending_review', 'present', now() - interval '2 hours', now() - interval '2 hours');
insert into public.attendance_days (member_id, work_date, state, submitted_choice, submitted_at, final_status, decided_at, started_at)
values (pg_temp.fx('mohan'), app.today_ist(), 'approved', 'present', now() - interval '4 hours', 'present', now() - interval '1 hour', now() - interval '4 hours');
insert into public.attendance_days (member_id, work_date, state) values (pg_temp.fx('ravi'), app.today_ist(), 'awaiting_choice');

create temporary table surf as select
  app.decisions_waiting(pg_temp.fx('org')) as dw,
  app.morning_message_payload(pg_temp.fx('org'), now()) as mm,
  app.eod_report_payload(pg_temp.fx('org'), app.today_ist(), now()) as eod,
  app.owner_digest_payload(pg_temp.fx('org'), now()) as dg;
grant all on surf to authenticated;
create temporary table by_admin as select * from app.deliverables_by_admin(pg_temp.fx('org'), app.today_ist());

-- 1. The decisions waiting: one number everywhere.
select is((select (dw ->> 'total')::int from surf), 3, 'decisions waiting: 2 attendance days + 1 task at the Owner''s step');
select is((select (mm #>> '{decisions,total}')::int from surf), 3, 'the morning message says the same');
select is((select (eod #>> '{strip,wait_for_you}')::int from surf), 3, 'the end-of-day strip says the same');
select pg_temp.as_member('owner');
select is((select pending_days + pending_requests + pending_notes + pending_claims + pending_early_leaves + to_decide
           from public.session_bundle()), 3, 'the Approvals tab badge (session_bundle) counts the same for the Owner');
select pg_temp.as_system();
select is((select (dw ->> 'tasks')::int from surf), 1, 'the task waiting is the one the Admin approved; the one handed in to the Admin is not the Owner''s yet');

-- 2. Overdue tasks: never handed in, never held, never while Google copies a link pasted in time.
select is((select count(*)::int from app.tasks_overdue(pg_temp.fx('org'), now())), 1, 'one task is overdue (to do, past its deadline)');
select is((select (dg #>> '{tasks,overdue}')::int from surf), 1, 'the digest payload (the weekly digest reads it) says the same');
select is((select (mm ->> 'tasks_overdue')::int from surf), 1, 'the morning message says the same');
select is((select (eod #>> '{tasks,overdue,count}')::int from surf), 1, 'the end-of-day report says the same');
-- As the Owner in name only: the snapshot is the database's own, no member calls it.
select pg_temp.as_member('owner');
select set_config('role', 'postgres', true);
create temporary table closed as select app.month_snapshot_reports(pg_temp.fx('org'), app.today_ist()) as data;
select pg_temp.as_system();
select is((select sum((x ->> 'overdue_now')::int)::int from closed, jsonb_array_elements(data #> '{people,rows}') x), 1,
  'and so does a month as it is closed');
select is((select (eod #>> '{tasks,handed_in,count}')::int from surf), 2, 'the handed-in tasks are waiting, in their own list');
select ok((select not exists (
  select 1 from jsonb_array_elements(eod #> '{tasks,overdue,items}') x
  where (x ->> 'id')::uuid in (pg_temp.fx('t_submitted'), pg_temp.fx('t_admin_approved'), pg_temp.fx('t_held'), pg_temp.fx('t_copying'))) from surf),
  'no handed-in or held task sits in the overdue list, nor one whose files are still being copied');

-- 3. Overdue deliverables per Admin: one number everywhere.
select is((select sum(overdue)::int from by_admin), 4, 'four deliverables are overdue (3 of Ravi''s, 1 of the Owner''s own; the held one is on hold)');
select is((select (eod #>> '{strip,overdue_now}')::int from surf), 4, 'the end-of-day strip says the same');
select is((select sum((x ->> 'overdue')::int)::int from surf, jsonb_array_elements(mm -> 'behind') x), 4, 'the morning message''s "who is behind" says the same');
select is((select overdue from by_admin where admin_id = pg_temp.fx('ravi')), 3, 'Ravi: 3 overdue');
select is((select (x #>> '{pace,overdue}')::int from surf, jsonb_array_elements(eod #> '{client_work,admins}') x
           where x ->> 'admin_id' = pg_temp.fx('ravi')::text), 3, 'Ravi''s end-of-day row says the same');
select is((select (x ->> 'overdue')::int from surf, jsonb_array_elements(mm -> 'behind') x
           where x ->> 'admin_id' = pg_temp.fx('ravi')::text), 3, 'and so does the morning message');
select is((select array_agg(status order by status) from by_admin where admin_id in (pg_temp.fx('ravi'), pg_temp.fx('asha'))),
  array['at_risk', 'behind'], 'Ravi is Behind, Asha At risk (the By Admin rule)');
select is((select array_agg(x ->> 'status' order by x ->> 'status') from surf, jsonb_array_elements(eod #> '{client_work,admins}') x
           where x ->> 'admin_id' in (pg_temp.fx('ravi')::text, pg_temp.fx('asha')::text)),
  array['at_risk', 'behind'], 'the end-of-day rows carry the same status');
select is((select on_hold from by_admin where admin_id = pg_temp.fx('asha')), 1, 'held work is on hold, never overdue');

-- 4. The numbers on a card add up: Done + Overdue + On track + On hold = Planned (Ravi's project).
select is((select count(*)::int from public.project_items i join public.projects p on p.id = i.project_id
           where p.name = 'Wedding film'
             and app.deliverable_status(i.state, i.planned_date, p.state, p.held_at, app.today_ist()) is not null),
  6, 'every planned deliverable has exactly one status');
select is((select (eod #>> '{strip,deliverables_done}')::int from surf), 3, 'deliverables done today: 2 of Ravi''s, 1 of Asha''s');

-- 5. Waiting is never present.
select is((select (eod #>> '{attendance,counts,present}')::int from surf), 1, 'present: only the decided day');
select is((select (eod #>> '{attendance,counts,in}')::int from surf), 3, 'In: the decided day and the two started days waiting for the Owner');

-- 6. Escalated (advisor 30 Nov): Ravi was told about two of his overdue deliverables; at the next morning's
-- 08:00 IST (a fixed instant, so the threshold has passed) they read as escalated, told 2 days before.
insert into public.client_work_alerts (org_id, kind, entity_id, armed_for, sent_at, recipient_id, answers_at)
select i.org_id, 'item_overdue', i.id, i.planned_date, app.ist_day_start(app.today_ist() - 1) + interval '8 hours',
       pg_temp.fx('ravi'), app.ist_day_start(app.today_ist() - 1)
from public.project_items i where i.title in ('R late 1', 'R late 2');
create temporary table mm2 as
select x from jsonb_array_elements(app.morning_message_payload(pg_temp.fx('org'),
  app.ist_day_start(app.today_ist() + 1) + interval '8 hours') -> 'behind') x;
select is((select (x ->> 'escalated')::int from mm2 where x ->> 'admin_id' = pg_temp.fx('ravi')::text), 2,
  'Ravi: 2 escalated (told, the threshold passed, still not done)');
select is((select (x ->> 'told_days')::int from mm2 where x ->> 'admin_id' = pg_temp.fx('ravi')::text), 2,
  'told 2 days before that morning');
select is(app.morning_message_text(jsonb_build_object('behind', (select jsonb_agg(x) from mm2), 'yesterday_line', '{}'::jsonb)),
  E'Ravi: 3 overdue · 2 escalated (told 2 days ago) · Yours: 1 overdue\nYesterday: 0 in, 0 deliverables done',
  'the escalated row first, in words; the Owner''s own clients never escalate');

-- 7. v3.0.1 + v3.1 together: a client the Owner runs himself is his own, "Yours", with the clients that have no
-- Admin: one row everywhere, never a group under his id, never escalated.
insert into public.clients (id, org_id, name, state, admin_id, activated_at) values
  ('00000000-0000-4000-8000-000000015114', pg_temp.fx('org'), 'Owner Run Co', 'active', pg_temp.fx('owner'), now());
select pg_temp.as_member('owner');
select public.project_create('00000000-0000-4000-8000-000000015114', 'Owner film', 'one_time', null, app.today_ist() + 10,
  '{}'::text[], array['OR late']);
select public.item_update(pg_temp.item('OR late'), jsonb_build_object('planned_date', app.today_ist() - 1));
select pg_temp.as_system();
create temporary table surf2 as select
  app.eod_report_payload(pg_temp.fx('org'), app.today_ist(), now()) as eod,
  app.morning_message_payload(pg_temp.fx('org'), now()) as mm;
select is((select overdue from app.deliverables_by_admin(pg_temp.fx('org'), app.today_ist()) where admin_id is null), 2,
  '"Yours": the Owner-run client''s overdue deliverable joins his draft client''s');
select ok(not exists (select 1 from app.deliverables_by_admin(pg_temp.fx('org'), app.today_ist()) where admin_id = pg_temp.fx('owner')),
  'never a group under the Owner''s id');
select is((select (x #>> '{pace,overdue}')::int from surf2, jsonb_array_elements(eod #> '{client_work,admins}') x
           where x -> 'admin_id' = 'null'::jsonb), 2, 'the end-of-day report''s "Yours" row says the same');
select is((select (x ->> 'overdue')::int from surf2, jsonb_array_elements(mm -> 'behind') x
           where x -> 'admin_id' = 'null'::jsonb), 2, 'and so does the morning message');

-- 8. v3.0.2 (owner 1 Dec 2026): undated deliverables count. Asha gets a monthly client whose last month's
-- cycle still holds an undated, unfinished deliverable (overdue: its period ended) and this month's an
-- undated one (No date). A new Admin, Mira, has only an undated one this month: At risk, never Behind.
insert into auth.users (id, email) values ('00000000-0000-4000-8000-000000015107', 'mira@example.com');
insert into public.members (id, org_id, full_name, email, role, status, joined_at) values
  ('00000000-0000-4000-8000-000000015107', pg_temp.fx('org'), 'Mira', 'mira@example.com', 'admin', 'active', now() - interval '60 days');
insert into public.clients (id, org_id, name, state, admin_id, activated_at) values
  ('00000000-0000-4000-8000-000000015115', pg_temp.fx('org'), 'Undated Asha Co', 'active', pg_temp.fx('asha'), now()),
  ('00000000-0000-4000-8000-000000015116', pg_temp.fx('org'), 'Undated Mira Co', 'active', '00000000-0000-4000-8000-000000015107', now());
insert into public.projects (id, org_id, client_id, name, recurrence, state, created_by) values
  ('00000000-0000-4000-8000-000000015120', pg_temp.fx('org'), '00000000-0000-4000-8000-000000015115', 'Undated Asha', 'monthly', 'in_progress', pg_temp.fx('owner')),
  ('00000000-0000-4000-8000-000000015121', pg_temp.fx('org'), '00000000-0000-4000-8000-000000015116', 'Undated Mira', 'monthly', 'in_progress', pg_temp.fx('owner'));
insert into public.project_cycles (id, org_id, project_id, period_start, period_end, label, state, generated_by) values
  ('00000000-0000-4000-8000-000000015130', pg_temp.fx('org'), '00000000-0000-4000-8000-000000015120',
    (date_trunc('month', app.today_ist()) - interval '1 month')::date, (date_trunc('month', app.today_ist()) - interval '1 day')::date,
    'Last month', 'open', 'manual'),
  ('00000000-0000-4000-8000-000000015131', pg_temp.fx('org'), '00000000-0000-4000-8000-000000015120',
    date_trunc('month', app.today_ist())::date, (date_trunc('month', app.today_ist()) + interval '1 month - 1 day')::date,
    'This month', 'open', 'manual'),
  ('00000000-0000-4000-8000-000000015132', pg_temp.fx('org'), '00000000-0000-4000-8000-000000015121',
    date_trunc('month', app.today_ist())::date, (date_trunc('month', app.today_ist()) + interval '1 month - 1 day')::date,
    'This month', 'open', 'manual');
insert into public.project_items (org_id, project_id, cycle_id, origin_cycle_id, title, position, planned_date, state) values
  (pg_temp.fx('org'), '00000000-0000-4000-8000-000000015120', '00000000-0000-4000-8000-000000015130',
    '00000000-0000-4000-8000-000000015130', 'U past', 'a', null, 'open'),
  (pg_temp.fx('org'), '00000000-0000-4000-8000-000000015120', '00000000-0000-4000-8000-000000015131',
    '00000000-0000-4000-8000-000000015131', 'U now', 'a', null, 'open'),
  (pg_temp.fx('org'), '00000000-0000-4000-8000-000000015121', '00000000-0000-4000-8000-000000015132',
    '00000000-0000-4000-8000-000000015132', 'M now', 'a', null, 'open');
create temporary table by_admin3 as select * from app.deliverables_by_admin(pg_temp.fx('org'), app.today_ist());
create temporary table surf3 as select
  app.eod_report_payload(pg_temp.fx('org'), app.today_ist(), now()) as eod,
  app.morning_message_payload(pg_temp.fx('org'), now()) as mm;
select results_eq(
  $$ select overdue, status from by_admin3 where admin_id = pg_temp.fx('asha') $$,
  $$ values (1, 'behind') $$,
  'Asha: last month''s undated deliverable, not done when the month ended, is overdue: Behind');
select results_eq(
  $$ select overdue, on_track, status from by_admin3 where admin_id = '00000000-0000-4000-8000-000000015107' $$,
  $$ values (0, 1, 'at_risk') $$,
  'Mira: an undated deliverable this month is pending (no date): At risk, never Behind');
select is((select (eod #>> '{strip,overdue_now}')::int from surf3), (select sum(overdue)::int from by_admin3),
  'the end-of-day strip counts the undated overdue one too');
select is((select sum((x ->> 'overdue')::int)::int from surf3, jsonb_array_elements(mm -> 'behind') x),
  (select sum(overdue)::int from by_admin3), 'and so does the morning message''s "who is behind"');
select ok(not exists (select 1 from app.client_items_overdue_due(pg_temp.fx('org'), app.today_ist()) o
                      where o.title in ('U past', 'U now', 'M now')),
  'E1 stays dated-only: no per-item overdue notice for an undated deliverable (advisor option a)');
select is(app.deliverable_status('open', null, (date_trunc('month', app.today_ist()) - interval '1 day')::date,
  'in_progress', null, app.today_ist()), 'overdue', 'the six-argument status the rollup reads');

select * from finish();
rollback;
