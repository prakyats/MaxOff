-- v3.0.2 (owner 1 Dec 2026, "Nudge Admins about dates"; advisor 2 Dec): app.client_work_alerts's last
-- section tells a client's Admin, once per client per cycle, how many of that client's deliverables in a
-- running cycle have no planned date (deliverables_no_date). The Admin gets it; Crew never; a second run
-- sends nothing (armed once per cycle: no_date_notice); nothing for a client with none undated, for a
-- client the Owner runs, or for a held project.
begin;
create extension if not exists pgtap;
select plan(17);

create temp table fx (key text primary key, id uuid not null) on commit drop;
insert into fx values
  ('client',  '00000000-0000-4000-8000-000000152010'),
  ('client2', '00000000-0000-4000-8000-000000152011'),
  ('client3', '00000000-0000-4000-8000-000000152012'),
  ('client4', '00000000-0000-4000-8000-000000152013'),
  ('proj',    '00000000-0000-4000-8000-000000152020'),
  ('proj2',   '00000000-0000-4000-8000-000000152021'),
  ('proj3',   '00000000-0000-4000-8000-000000152022'),
  ('proj4',   '00000000-0000-4000-8000-000000152023'),
  ('cyc',     '00000000-0000-4000-8000-000000152030'),
  ('cyc2',    '00000000-0000-4000-8000-000000152031'),
  ('cyc3',    '00000000-0000-4000-8000-000000152032'),
  ('cyc4',    '00000000-0000-4000-8000-000000152033'),
  ('client5', '00000000-0000-4000-8000-000000152014'),
  ('proj5',   '00000000-0000-4000-8000-000000152024'),
  ('cyc5',    '00000000-0000-4000-8000-000000152034'),
  ('cycnext', '00000000-0000-4000-8000-000000152035');
insert into fx select 'org', id from public.organizations limit 1;
insert into fx select 'owner', app.org_owner_id((select id from fx where key = 'org'));
insert into fx select 'admin', m.id from public.members m
  where m.role = 'admin' and m.status = 'active' order by m.id limit 1;
create function pg_temp.fx(k text) returns uuid language sql stable as $$ select id from fx where key = k; $$;
-- This morning, 08:05 IST: inside the job's send window.
create function pg_temp.morning() returns timestamptz language sql stable as $$
  select (app.today_ist()::timestamp + time '08:05') at time zone 'Asia/Kolkata';
$$;

-- client (the Admin's): two undated deliverables and one dated this month. client2 (the Admin's): only
-- dated ones. client3: run by the Owner, one undated. client4 (the Admin's): a held project, one undated.
insert into public.clients (id, org_id, name, state, admin_id, activated_at) values
  (pg_temp.fx('client'),  pg_temp.fx('org'), 'Nudge client 152',  'active', pg_temp.fx('admin'), now()),
  (pg_temp.fx('client2'), pg_temp.fx('org'), 'Nudge client 152 b', 'active', pg_temp.fx('admin'), now()),
  (pg_temp.fx('client3'), pg_temp.fx('org'), 'Nudge client 152 c', 'active', pg_temp.fx('owner'), now()),
  (pg_temp.fx('client4'), pg_temp.fx('org'), 'Nudge client 152 d', 'active', pg_temp.fx('admin'), now());
insert into public.projects (id, org_id, client_id, name, recurrence, state, created_by) values
  (pg_temp.fx('proj'),  pg_temp.fx('org'), pg_temp.fx('client'),  'Nudge 152',   'monthly', 'in_progress', pg_temp.fx('owner')),
  (pg_temp.fx('proj2'), pg_temp.fx('org'), pg_temp.fx('client2'), 'Nudge 152 b', 'monthly', 'in_progress', pg_temp.fx('owner')),
  (pg_temp.fx('proj3'), pg_temp.fx('org'), pg_temp.fx('client3'), 'Nudge 152 c', 'monthly', 'in_progress', pg_temp.fx('owner')),
  (pg_temp.fx('proj4'), pg_temp.fx('org'), pg_temp.fx('client4'), 'Nudge 152 d', 'monthly', 'in_progress', pg_temp.fx('owner'));
insert into public.project_cycles (id, org_id, project_id, period_start, period_end, label, state, generated_by)
select pg_temp.fx(c), pg_temp.fx('org'), pg_temp.fx(p), date_trunc('month', app.today_ist())::date,
  (date_trunc('month', app.today_ist()) + interval '1 month - 1 day')::date, 'This month', 'open', 'manual'
from (values ('cyc', 'proj'), ('cyc2', 'proj2'), ('cyc3', 'proj3'), ('cyc4', 'proj4')) as x(c, p);
insert into public.project_items (org_id, project_id, cycle_id, origin_cycle_id, title, position, planned_date, state)
select pg_temp.fx('org'), pg_temp.fx(p), pg_temp.fx(c), pg_temp.fx(c), t, pos, d, 'open'
from (values
  ('proj', 'cyc', 'Undated 152 a', 'a', null::date),
  ('proj', 'cyc', 'Undated 152 b', 'b', null::date),
  ('proj', 'cyc', 'Dated 152 c', 'c', (date_trunc('month', app.today_ist()) + interval '1 month - 1 day')::date),
  ('proj2', 'cyc2', 'Dated 152 d', 'a', (date_trunc('month', app.today_ist()) + interval '1 month - 1 day')::date),
  ('proj3', 'cyc3', 'Undated 152 e', 'a', null::date),
  ('proj4', 'cyc4', 'Undated 152 f', 'a', null::date)) as x(p, c, t, pos, d);
update public.projects set held_at = now(), held_by = pg_temp.fx('owner'), hold_reason = 'Client away'
  where id = pg_temp.fx('proj4');
-- client5: Active with no Admin, one undated deliverable this month.
insert into public.clients (id, org_id, name, state, admin_id, activated_at) values
  (pg_temp.fx('client5'), pg_temp.fx('org'), 'Nudge client 152 e', 'active', null, now());
insert into public.projects (id, org_id, client_id, name, recurrence, state, created_by) values
  (pg_temp.fx('proj5'), pg_temp.fx('org'), pg_temp.fx('client5'), 'Nudge 152 e', 'monthly', 'in_progress', pg_temp.fx('owner'));
insert into public.project_cycles (id, org_id, project_id, period_start, period_end, label, state, generated_by) values
  (pg_temp.fx('cyc5'), pg_temp.fx('org'), pg_temp.fx('proj5'), date_trunc('month', app.today_ist())::date,
   (date_trunc('month', app.today_ist()) + interval '1 month - 1 day')::date, 'This month', 'open', 'manual');
insert into public.project_items (org_id, project_id, cycle_id, origin_cycle_id, title, position, planned_date, state)
values (pg_temp.fx('org'), pg_temp.fx('proj5'), pg_temp.fx('cyc5'), pg_temp.fx('cyc5'), 'Undated 152 g', 'a', null, 'open');

select ok(exists (select 1 from public.notification_kinds k where k.kind = 'deliverables_no_date'
                  and not k.actionable and not k.always_email and k.in_app),
  'the kind: in-app and push, never email');

-- Outside the morning window (08:00 to before 08:30 IST) the job sends nothing, the nudge included.
select is(app.client_work_alerts(pg_temp.morning() + interval '2 hours 25 minutes'), 0,
  'at 10:30 IST the job sends nothing');
select is((select count(*)::integer from public.notifications n where n.kind = 'deliverables_no_date'), 0,
  'and no deliverables_no_date notice is written outside the window');

select lives_ok($$ select app.client_work_alerts(pg_temp.morning()) $$, 'the 08:00 job runs');

select is((select count(*)::integer from public.notifications n
           where n.kind = 'deliverables_no_date' and n.entity_id = pg_temp.fx('client')),
  1, 'the client''s Admin is told once about the client''s undated deliverables');
select results_eq(
  $$ select n.recipient_id, n.title, n.link from public.notifications n
     where n.kind = 'deliverables_no_date' and n.entity_id = pg_temp.fx('client') $$,
  $$ values (pg_temp.fx('admin'), '2 deliverables in Nudge client 152 have no date'::text,
             '/clients/' || pg_temp.fx('client')) $$,
  'to the Admin: "2 deliverables in ‹client› have no date", opening the client');
select is((select count(*)::integer from public.notifications n
           join public.members m on m.id = n.recipient_id
           where n.kind = 'deliverables_no_date' and m.role = 'staff'),
  0, 'Crew are never told');
select is((select count(*)::integer from public.notifications n
           where n.kind = 'deliverables_no_date'
             and n.entity_id in (pg_temp.fx('client2'), pg_temp.fx('client3'), pg_temp.fx('client4'))),
  0, 'nothing for a client with none undated, one the Owner runs, or a held project');
select is((select count(*)::integer from public.notifications n
           where n.kind = 'deliverables_no_date' and n.entity_id = pg_temp.fx('client5')),
  0, 'nothing for a client with no Admin (nobody to tell; the Owner sees it on Today)');

select lives_ok($$ select app.client_work_alerts(pg_temp.morning() + interval '10 minutes') $$, 'a second run');
select is((select count(*)::integer from public.notifications n
           where n.kind = 'deliverables_no_date' and n.entity_id = pg_temp.fx('client')),
  1, 'no duplicate: once per client per cycle');
select is((select count(*)::integer from public.client_work_alerts a
           where a.kind = 'no_date_notice' and a.entity_id = pg_temp.fx('cyc')),
  1, 'the cycle is marked told once');

-- The next morning: the cycle was told, so nothing again.
select lives_ok($$ select app.client_work_alerts(pg_temp.morning() + interval '1 day') $$, 'the next morning''s run');
select is((select count(*)::integer from public.notifications n
           where n.kind = 'deliverables_no_date' and n.entity_id = pg_temp.fx('client')),
  1, 'the next morning: no repeat for the same cycle');

-- A new cycle (next month) with an undated deliverable: the client's Admin is told again, about it.
insert into public.project_cycles (id, org_id, project_id, period_start, period_end, label, state, generated_by) values
  (pg_temp.fx('cycnext'), pg_temp.fx('org'), pg_temp.fx('proj'),
   (date_trunc('month', app.today_ist()) + interval '1 month')::date,
   (date_trunc('month', app.today_ist()) + interval '2 months - 1 day')::date, 'Next month', 'open', 'manual');
insert into public.project_items (org_id, project_id, cycle_id, origin_cycle_id, title, position, planned_date, state)
values (pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('cycnext'), pg_temp.fx('cycnext'), 'Undated 152 h', 'a', null, 'open');
select lives_ok($$ select app.client_work_alerts(
  ((date_trunc('month', app.today_ist()) + interval '1 month')::date::timestamp + time '08:05') at time zone 'Asia/Kolkata') $$,
  'the first morning of the new cycle');
select is((select count(*)::integer from public.notifications n
           where n.kind = 'deliverables_no_date' and n.entity_id = pg_temp.fx('client')),
  2, 'a new cycle with undated deliverables: told again');
-- Both notices are written in this one transaction (the same created_at), so both titles are read.
select results_eq(
  $$ select n.title from public.notifications n
     where n.kind = 'deliverables_no_date' and n.entity_id = pg_temp.fx('client') order by n.title $$,
  $$ values ('1 deliverable in Nudge client 152 has no date'::text),
            ('2 deliverables in Nudge client 152 have no date') $$,
  'the new one names the running cycle''s undated deliverable (the first named this month''s two)');

select * from finish();
rollback;
