-- v3.2 "Today": public.deliverables_behind() (Attention's "Ravi's clients · n overdue"), per role and path.
-- Built on the v3.1 contract test's fixture. Formerly: v3.1 "One truth" contract test (owner-approved 30 Nov 2026; PRODUCT §2.1; docs/handoff/one-truth-spec.md §D):
-- ONE fixture, and every surface reports the same counts: the decisions waiting (the shared definition, the
-- Approvals badge's session_bundle, the end-of-day strip, the morning message), the overdue tasks (the shared
-- definition, the weekly digest's daily payload, the end-of-day report, the morning message; a handed-in task
-- and a held one never count) and the overdue deliverables (per Admin: the shared definition, the end-of-day
-- report's rows and strip, the morning message's "who is behind"); a waiting day never counts as present.
begin;
\ir lib/lock-job-tables.psql
create extension if not exists pgtap with schema extensions;
select plan(8);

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


-- 1. The Owner: every client Admin behind, from v3.1's app.deliverables_by_admin (the Owner's own: admin_id null).
select pg_temp.as_member('owner');
select is((select count(*)::int from public.deliverables_behind()), 2, 'the Owner: two rows (Ravi, and the Owner''s own)');
select is((select overdue from public.deliverables_behind() where admin_id = pg_temp.fx('ravi')), 3, 'Ravi: 3 overdue');
select is((select overdue from public.deliverables_behind() where admin_id is null), 1, 'the Owner''s own ("Yours"): 1 overdue');
select ok(not exists (select 1 from public.deliverables_behind() where admin_id = pg_temp.fx('asha')),
  'Asha is at risk, not behind: no row (overdue only)');
select pg_temp.as_system();
select is((select count(*)::int from public.deliverables_behind()), 0, 'no session (the service role, no member): no row');

-- 2. Anyone else: no row (reports.all only), never an error.
select pg_temp.as_member('ravi');
select is((select count(*)::int from public.deliverables_behind()), 0, 'an Admin: no row');
select pg_temp.as_member('kiran');
select is((select count(*)::int from public.deliverables_behind()), 0, 'Crew: no row');
select pg_temp.as_system();
select throws_ok($$ set local role anon; select * from public.deliverables_behind() $$, '42501', null,
  'anon: no privilege');

select * from finish();
rollback;
