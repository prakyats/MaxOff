-- v3.0.2's no-date nudge, as v3.16 "Dates first" replaced it (owner 17 Dec 2026, Option B): the last
-- section of app.client_work_alerts now tells each Admin, every working morning while any deliverable of a
-- client they run has no date, ONE deliverables_need_dates for all their clients (no longer once per
-- client per cycle). The Admin gets it; Crew never; a second run the same morning sends nothing; the next
-- working morning sends again while any are left; a day off sends nothing; nothing for a client with none
-- undated, one the Owner runs, one with no Admin, or a held project. The once-a-cycle kind is never
-- written any more. (The Owner's 2-working-day notice and the read: pgTAP 184.)
begin;
create extension if not exists pgtap;
select plan(18);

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

-- A planned date no simulated morning passes: this month's last day, or a week from today where that is
-- later. Dated on the last day itself, these deliverables turn overdue inside the test on a month's last
-- days, and the job sends the overdue notice on the day off too (every day, unlike the dates notice).
create function pg_temp.dated() returns date language sql stable as $$
  select greatest((date_trunc('month', app.today_ist()) + interval '1 month - 1 day')::date, app.today_ist() + 7);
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
  ('proj', 'cyc', 'Dated 152 c', 'c', pg_temp.dated()),
  ('proj2', 'cyc2', 'Dated 152 d', 'a', pg_temp.dated()),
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

-- Every day a working day, so the run does not depend on the weekday the suite runs on.
update public.org_settings set weekly_off_days = '{}' where org_id = pg_temp.fx('org');
delete from public.holidays where org_id = pg_temp.fx('org');

select ok(exists (select 1 from public.notification_kinds k where k.kind = 'deliverables_need_dates'
                  and not k.actionable and not k.always_email and k.in_app),
  'the kind: in-app and push, never email');

-- Outside the morning window (08:00 to before 08:30 IST) the job sends nothing, the notice included.
select is(app.client_work_alerts(pg_temp.morning() + interval '2 hours 25 minutes'), 0,
  'at 10:30 IST the job sends nothing');
select is((select count(*)::integer from public.notifications n where n.kind = 'deliverables_need_dates'), 0,
  'and no deliverables_need_dates notice is written outside the window');

select lives_ok($$ select app.client_work_alerts(pg_temp.morning()) $$, 'the 08:00 job runs');

select results_eq(
  $$ select n.recipient_id, n.title, n.body, n.link from public.notifications n
     where n.kind = 'deliverables_need_dates' $$,
  $$ values (pg_temp.fx('admin'), '2 deliverables need a date'::text,
             'Nudge client 152 2. Set them on Today.'::text, '/today?dates=1'::text) $$,
  'one notice, to the Admin: "2 deliverables need a date", by client, opening Today''s Set dates');
select is((select count(*)::integer from public.notifications n
           join public.members m on m.id = n.recipient_id
           where n.kind = 'deliverables_need_dates' and m.role = 'staff'),
  0, 'Crew are never told');
select is((select count(*)::integer from public.notifications n
           where n.kind = 'deliverables_need_dates' and n.recipient_id = pg_temp.fx('owner')),
  0, 'not the Owner: a client he runs, or one with no Admin, is never chased');
select is((select count(*)::integer from public.notifications n where n.kind = 'deliverables_no_date'), 0,
  'the once-a-cycle deliverables_no_date is never written any more');

select lives_ok($$ select app.client_work_alerts(pg_temp.morning() + interval '10 minutes') $$, 'a second run');
select is((select count(*)::integer from public.notifications n where n.kind = 'deliverables_need_dates'),
  1, 'no duplicate: once per Admin per morning');
select is((select count(*)::integer from public.client_work_alerts a
           where a.kind = 'no_date_daily' and a.entity_id = pg_temp.fx('admin') and a.armed_for = app.today_ist()),
  1, 'the Admin is marked told for the day');

-- A date for one: the next working morning names the one left.
update public.project_items set planned_date = pg_temp.dated()
  where title = 'Undated 152 a' and project_id = pg_temp.fx('proj');
-- The next morning, if this month still runs then; otherwise the same check on this morning's date
-- would be another month, so the test moves the cycle's end with it.
update public.project_cycles set period_end = greatest(period_end, app.today_ist() + 2)
  where id = pg_temp.fx('cyc');
select lives_ok($$ select app.client_work_alerts(pg_temp.morning() + interval '1 day') $$, 'the next morning''s run');
select is((select count(*)::integer from public.notifications n where n.kind = 'deliverables_need_dates'),
  2, 'the next working morning: told again while any are left');
select is((select n.title from public.notifications n where n.kind = 'deliverables_need_dates'
           order by n.created_at desc, n.title limit 1),
  '1 deliverable needs a date', 'naming the one left (Nudge client 152 1)');

-- A day off: nothing.
update public.org_settings set weekly_off_days = array[extract(dow from app.today_ist() + 2)::smallint]
  where org_id = pg_temp.fx('org');
select is(app.client_work_alerts(pg_temp.morning() + interval '2 days'), 0, 'a day off: the job sends nothing');
select is((select count(*)::integer from public.notifications n where n.kind = 'deliverables_need_dates'),
  2, 'and no dates notice on a day off');

-- Every one dated: nothing more.
update public.org_settings set weekly_off_days = '{}' where org_id = pg_temp.fx('org');
update public.project_items set planned_date = app.today_ist() + 2
  where title = 'Undated 152 b' and project_id = pg_temp.fx('proj');
select lives_ok($$ select app.client_work_alerts(pg_temp.morning() + interval '3 days') $$, 'a morning with none left');
select is((select count(*)::integer from public.notifications n where n.kind = 'deliverables_need_dates'),
  2, 'none undated: nothing sent');

select * from finish();
rollback;
