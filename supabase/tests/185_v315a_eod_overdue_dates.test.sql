-- v3.15a E3 (Reports polish, owner 10 Dec 2026; migration v315_eod_overdue_dates): the end-of-day report's
-- overdue deliverables carry their date (the planned date, or an undated one's period date, IST) so the
-- Admin sheet can say "n days late"; every other group carries none. Fixtures beside whatever else the
-- database holds; the Admin and the client are the file's own. Neutral names only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner',   '10000000-0000-4000-8000-000000000001'),
  ('admin',   '00000000-0000-4000-8000-000000185001'),
  ('client',  '00000000-0000-4000-8000-000000185010'),
  ('project', '00000000-0000-4000-8000-000000185020'),
  ('cycle',   '00000000-0000-4000-8000-000000185030'),
  ('dated',   '00000000-0000-4000-8000-000000185040'),
  ('undated', '00000000-0000-4000-8000-000000185041'),
  ('done',    '00000000-0000-4000-8000-000000185042');
insert into fx select 'org', id from public.organizations limit 1;

create function pg_temp.fx(k text) returns uuid language sql stable as $$ select id from fx where key = k; $$;

alter table public.projects disable trigger user;
alter table public.project_cycles disable trigger user;
alter table public.project_items disable trigger user;

insert into public.members (id, org_id, full_name, email, role, engagement, status, joined_at) values
  (pg_temp.fx('admin'), pg_temp.fx('org'), 'Admin 185', 'admin-185@example.com', 'admin', 'permanent', 'active', now() - interval '30 days');
insert into public.clients (id, org_id, name, state, admin_id, activated_at) values
  (pg_temp.fx('client'), pg_temp.fx('org'), 'Late client 185', 'active', pg_temp.fx('admin'), now() - interval '30 days');
insert into public.projects (id, org_id, client_id, name, recurrence, delivery_date, state, created_by) values
  (pg_temp.fx('project'), pg_temp.fx('org'), pg_temp.fx('client'), 'Project 185', 'monthly', null, 'in_progress', pg_temp.fx('owner'));
-- The cycle ended 3 days ago: an undated deliverable still open is overdue from its period date.
insert into public.project_cycles (id, org_id, project_id, period_start, period_end, label, state, generated_by) values
  (pg_temp.fx('cycle'), pg_temp.fx('org'), pg_temp.fx('project'), app.today_ist() - 30, app.today_ist() - 3, 'Last', 'open', 'manual');
insert into public.project_items (id, org_id, project_id, cycle_id, origin_cycle_id, title, position, state, planned_date, done_at, done_by) values
  (pg_temp.fx('dated'),   pg_temp.fx('org'), pg_temp.fx('project'), pg_temp.fx('cycle'), pg_temp.fx('cycle'), 'Reel 185 dated',   'a', 'open', app.today_ist() - 2, null, null),
  (pg_temp.fx('undated'), pg_temp.fx('org'), pg_temp.fx('project'), pg_temp.fx('cycle'), pg_temp.fx('cycle'), 'Reel 185 undated', 'b', 'open', null, null, null),
  (pg_temp.fx('done'),    pg_temp.fx('org'), pg_temp.fx('project'), pg_temp.fx('cycle'), pg_temp.fx('cycle'), 'Reel 185 done',    'c', 'done', app.today_ist() - 1, now(), pg_temp.fx('admin'));
insert into public.activity_log (org_id, actor_id, entity, entity_id, action) values
  (pg_temp.fx('org'), pg_temp.fx('admin'), 'project_items', pg_temp.fx('done'), 'done');

create temporary table mine as
select x as admin_row
from jsonb_array_elements(app.eod_report_payload(pg_temp.fx('org'), app.today_ist(), now()) #> '{client_work,admins}') x
where x ->> 'admin_id' = pg_temp.fx('admin')::text;

select is((select i ->> 'date' from mine, jsonb_array_elements(admin_row #> '{overdue,items}') i where i ->> 'id' = pg_temp.fx('dated')::text),
  (app.today_ist() - 2)::text, 'an overdue deliverable with a date carries its planned date');
select is((select i ->> 'date' from mine, jsonb_array_elements(admin_row #> '{overdue,items}') i where i ->> 'id' = pg_temp.fx('undated')::text),
  (app.today_ist() - 3)::text, 'an undated overdue deliverable carries its period date');
select is((select count(*)::int from mine, jsonb_array_elements(admin_row #> '{done,items}') i where i ->> 'id' = pg_temp.fx('done')::text),
  1, 'the deliverable done today is in the Done group');
select ok(not exists (select 1 from mine, jsonb_array_elements(admin_row #> '{done,items}') i where i ? 'date'),
  'a done deliverable carries no date');

select * from finish();
rollback;
