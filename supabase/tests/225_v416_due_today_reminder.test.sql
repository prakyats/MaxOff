-- v4.16 (owner 23 Dec 2026; migration v416_due_today_reminder): on a deliverable's planned day its client's
-- Admin is reminded, once, at 08:00 IST, to mark it done. One notice per Admin a morning with all of that
-- day's: one opens the deliverable, several of one month open that list, otherwise All deliverables; in the
-- app and push, never email; on a day off too. Exactly the deliverables the overdue notice would tell the
-- next morning: never one done, closed, undated, of a held or finished project, or planned for another day.
-- Never the Owner (a client he runs), nobody for a client with no Admin, never Crew. A second run, a run
-- before 08:00 or from 08:30 sends nothing; a moved date is told on its new day, a day already told is not
-- told again; whoever runs the client that morning is the one told. A date set after 08:00 for that same day
-- brings no second notice that morning; one set before 08:00 is told.
-- Simulated runs at explicit times. Fixtures beside whatever else the database holds. Neutral names only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

create temporary table fx (key text primary key, id uuid not null);
insert into fx select k, ('00000000-0000-4000-8000-0000002250' || lpad(n::text, 2, '0'))::uuid
from unnest(array['admin', 'admin2', 'admin3', 'c_a', 'c_b', 'c_theirs', 'c_month', 'c_owner', 'c_none',
                  'p_a', 'p_b', 'p_held', 'p_over', 'p_theirs', 'p_month', 'p_owner', 'p_none',
                  'y_a', 'y_b', 'y_held', 'y_over', 'y_theirs', 'y_month', 'y_owner', 'y_none',
                  'a1', 'a2', 'b1', 'theirs', 'm1', 'm2', 'moved', 'later', 'after']) with ordinality as x(k, n);
insert into fx values ('owner', '10000000-0000-4000-8000-000000000001'), ('staff', '10000000-0000-4000-8000-000000000003');
insert into fx select 'org', id from public.organizations limit 1;

create function pg_temp.fx(k text) returns uuid language sql stable as $$ select id from fx where key = k; $$;
-- A moment of a day from today, IST: the job is run "at" it.
create function pg_temp.at(p_days integer, p_time time) returns timestamptz language sql stable as $$
  select ((app.today_ist() + p_days)::timestamp + p_time) at time zone 'Asia/Kolkata';
$$;
-- What an Admin was told by this reminder, newest last.
create function pg_temp.told(k text) returns table (title text, body text, link text, entity text, entity_id uuid)
language sql stable as $$
  select n.title, n.body, n.link, n.entity, n.entity_id from public.notifications n
  where n.kind = 'reminder_item_due_today' and n.recipient_id = pg_temp.fx(k)
  order by n.created_at, n.title;
$$;
create function pg_temp.told_count(k text) returns integer language sql stable as $$
  select count(*)::integer from pg_temp.told(k);
$$;

-- Every day a day off: the reminder goes all the same, as the overdue notice does (and the dates notices,
-- which wait for a working day, stay out of this file).
update public.org_settings set weekly_off_days = '{0,1,2,3,4,5,6}' where org_id = pg_temp.fx('org');

alter table public.projects disable trigger user;
alter table public.project_cycles disable trigger user;
alter table public.project_items disable trigger user;
alter table public.clients disable trigger user;

insert into public.members (id, org_id, full_name, email, role, engagement, status, joined_at)
select pg_temp.fx(k), pg_temp.fx('org'), nm, lower(replace(nm, ' ', '-')) || '@example.com', 'admin', 'permanent', 'active', now()
from (values ('admin', 'First Admin 225'), ('admin2', 'Second Admin 225'), ('admin3', 'Third Admin 225')) as x(k, nm);
insert into public.clients (id, org_id, name, state, admin_id, activated_at)
select pg_temp.fx(k), pg_temp.fx('org'), nm, 'active', pg_temp.fx(a), now()
from (values ('c_a', 'Client 225 A', 'admin'), ('c_b', 'Client 225 B', 'admin'), ('c_theirs', 'Client 225 theirs', 'admin2'),
             ('c_month', 'Client 225 month', 'admin3'), ('c_owner', 'Client 225 owner', 'owner'),
             ('c_none', 'Client 225 none', null)) as x(k, nm, a);
insert into public.projects (id, org_id, client_id, name, recurrence, state, created_by, held_at, held_by, hold_reason, completed_at, completed_by)
select pg_temp.fx(k), pg_temp.fx('org'), pg_temp.fx(c), nm, 'monthly', st::public.project_state, pg_temp.fx('owner'),
       case when k = 'p_held' then now() end, case when k = 'p_held' then pg_temp.fx('owner') end,
       case when k = 'p_held' then 'Client away' end, case when st = 'completed' then now() end,
       case when st = 'completed' then pg_temp.fx('admin') end
from (values ('p_a', 'c_a', 'Reels 225', 'in_progress'), ('p_b', 'c_b', 'Posters 225', 'open'),
             ('p_held', 'c_a', 'Held 225', 'in_progress'), ('p_over', 'c_a', 'Finished 225', 'completed'),
             ('p_theirs', 'c_theirs', 'Theirs 225', 'in_progress'), ('p_month', 'c_month', 'Month 225', 'in_progress'),
             ('p_owner', 'c_owner', 'Owner 225', 'in_progress'), ('p_none', 'c_none', 'None 225', 'open')) as x(k, c, nm, st);
insert into public.project_cycles (id, org_id, project_id, period_start, period_end, label, state, generated_by)
select pg_temp.fx(replace(k, 'p_', 'y_')), pg_temp.fx('org'), pg_temp.fx(k), app.today_ist() - 10, app.today_ist() + 20, 'Now', 'open', 'manual'
from unnest(array['p_a', 'p_b', 'p_held', 'p_over', 'p_theirs', 'p_month', 'p_owner', 'p_none']) as k;

-- The first Admin: two today in one project and one in another, beside every kind that is not told.
insert into public.project_items (id, org_id, project_id, cycle_id, origin_cycle_id, title, position, state, planned_date,
                                  done_at, done_by, approved_at, approved_by, cancelled_at, cancelled_by, cancelled_reason)
select coalesce(pg_temp.fx(k), gen_random_uuid()), pg_temp.fx('org'), pg_temp.fx('p_' || pr), pg_temp.fx('y_' || pr), pg_temp.fx('y_' || pr),
       title, pos, st::public.item_state, app.today_ist() + d,
       case when st = 'approved' then now() end, case when st = 'approved' then pg_temp.fx('admin') end,
       case when st = 'approved' then now() end, case when st = 'approved' then pg_temp.fx('admin') end,
       case when st = 'cancelled' then now() end, case when st = 'cancelled' then pg_temp.fx('admin') end,
       case when st = 'cancelled' then 'Not needed' end
from (values
  ('a1', 'a', 'Reel 1', 'a', 'open', 0), ('a2', 'a', 'Reel 2', 'b', 'open', 0), ('b1', 'b', 'Poster 1', 'a', 'open', 0),
  ('', 'a', 'Done today', 'c', 'approved', 0), ('', 'a', 'Closed today', 'd', 'cancelled', 0),
  ('', 'a', 'Tomorrow', 'e', 'open', 1), ('', 'a', 'Undated', 'f', 'open', null),
  ('', 'held', 'Held today', 'a', 'open', 0), ('', 'over', 'Of a finished project', 'a', 'open', 0),
  ('theirs', 'theirs', 'Their reel', 'a', 'open', 0),
  ('m1', 'month', 'Month 1', 'a', 'open', 0), ('m2', 'month', 'Month 2', 'b', 'open', 0),
  ('', 'owner', 'The Owner''s own', 'a', 'open', 0), ('', 'none', 'With no Admin', 'a', 'open', 0)
) as x(k, pr, title, pos, st, d);

-- Planned that very morning, before 08:00 (the armed trigger is off in this file).
update public.project_items set overdue_armed_at = pg_temp.at(0, '07:30') where id = pg_temp.fx('theirs');

-- The kind ------------------------------------------------------------------------------------------------
select ok(exists (select 1 from public.notification_kinds k where k.kind = 'reminder_item_due_today'
                  and k.in_app and not k.actionable and not k.always_email),
  'the reminder is in the app and push, never email');

-- Only the morning window -----------------------------------------------------------------------------------
select is(app.client_work_alerts(pg_temp.at(0, '07:59')), 0, 'before 08:00 IST the job sends nothing');
select is(app.client_work_alerts(pg_temp.at(0, '08:30')), 0, 'nor from 08:30: a missed morning is not sent late');
select is(pg_temp.told_count('admin'), 0, 'so nobody was reminded yet');

-- 08:00 on the day -------------------------------------------------------------------------------------------
select lives_ok($$ select app.client_work_alerts(pg_temp.at(0, '08:00')) $$, 'the 08:00 run, on a day off');
select results_eq($$ select * from pg_temp.told('admin') $$,
  $$ values ('3 deliverables are due today'::text,
             'Reel 1 (Reels 225 · Client 225 A); Reel 2 (Reels 225 · Client 225 A); Poster 1 (Posters 225 · Client 225 B). Mark each one done when it is delivered.'::text,
             '/clients/items'::text, null::text, null::uuid) $$,
  'an Admin with three in two projects: one notice, by client, opening All deliverables; never one done, closed, undated, for another day, of a held or a finished project');
select results_eq($$ select * from pg_temp.told('admin2') $$,
  $$ select 'Due today: Their reel'::text, 'Theirs 225 · Client 225 theirs. Mark it done when it is delivered.'::text,
       '/clients/' || pg_temp.fx('c_theirs') || '/projects/' || pg_temp.fx('p_theirs') || '?cycle=' || pg_temp.fx('y_theirs')
         || '&item=' || pg_temp.fx('theirs'), 'projects'::text, pg_temp.fx('p_theirs') $$,
  'one deliverable, planned only that morning at 07:30: named, and the notice opens it');
select results_eq($$ select title, link, entity_id from pg_temp.told('admin3') $$,
  $$ select '2 deliverables are due today'::text,
       '/clients/' || pg_temp.fx('c_month') || '/projects/' || pg_temp.fx('p_month') || '?cycle=' || pg_temp.fx('y_month'),
       pg_temp.fx('p_month') $$,
  'several of one month of a project: the notice opens that list');
select is(pg_temp.told_count('owner'), 0, 'the Owner is not reminded about a client he runs');
select is((select count(*)::integer from public.notifications n join public.members m on m.id = n.recipient_id
           where n.kind = 'reminder_item_due_today' and m.role <> 'admin'), 0, 'only Admins are, never Crew');
select is((select count(*)::integer from public.notifications n
           where n.kind = 'reminder_item_due_today' and (n.body like '%With no Admin%' or n.title like '%With no Admin%')), 0,
  'a client with no Admin: nobody');

-- What was sent is recorded, once ----------------------------------------------------------------------------
select results_eq(
  $$ select a.entity_id, a.armed_for, a.recipient_id from public.client_work_alerts a
     where a.kind = 'item_due_today' and a.recipient_id in (pg_temp.fx('admin'), pg_temp.fx('admin2')) order by a.entity_id $$,
  $$ select id, app.today_ist(), pg_temp.fx(case when key = 'theirs' then 'admin2' else 'admin' end)
     from fx where key in ('a1', 'a2', 'b1', 'theirs') order by id $$,
  'one row per deliverable told, for its planned date and the Admin told');
select lives_ok($$ select app.client_work_alerts(pg_temp.at(0, '08:05')) $$, 'the next run of the same morning');
select is(pg_temp.told_count('admin') + pg_temp.told_count('admin2') + pg_temp.told_count('admin3'), 3, 'tells nobody again');

-- Planned for today after 08:00: whoever planned it knows, and one notice a morning stays one ------------------
insert into public.project_items (id, org_id, project_id, cycle_id, origin_cycle_id, title, position, state, planned_date, overdue_armed_at) values
  (pg_temp.fx('after'), pg_temp.fx('org'), pg_temp.fx('p_a'), pg_temp.fx('y_a'), pg_temp.fx('y_a'), 'Planned at 08:03', 'g', 'open',
   app.today_ist(), pg_temp.at(0, '08:03'));
select lives_ok($$ select app.client_work_alerts(pg_temp.at(0, '08:05')) $$, 'the run after a deliverable was planned for today at 08:03');
select lives_ok($$ select app.client_work_alerts(pg_temp.at(0, '08:25')) $$, 'and the last one of the morning');
select is(pg_temp.told_count('admin'), 1, 'bring that Admin no second notice');
update public.project_items set state = 'approved', done_at = now(), done_by = pg_temp.fx('admin'), approved_at = now(), approved_by = pg_temp.fx('admin')
  where id = pg_temp.fx('after');

-- The next morning the overdue notice takes over ----------------------------------------------------------------
update public.project_items set state = 'approved', done_at = now(), done_by = pg_temp.fx('admin'), approved_at = now(), approved_by = pg_temp.fx('admin')
  where id in (pg_temp.fx('a1'), pg_temp.fx('m1'), pg_temp.fx('m2'));
select lives_ok($$ select app.client_work_alerts(pg_temp.at(1, '08:00')) $$, 'the next morning');
select results_eq(
  $$ select n.title, n.body from public.notifications n where n.kind = 'reminder_item_overdue' and n.recipient_id = pg_temp.fx('admin') $$,
  $$ select '2 deliverables overdue'::text,
       format('Poster 1 (Posters 225 · Client 225 B, %1$s); Reel 2 (Reels 225 · Client 225 A, %1$s).', app.notify_date(app.today_ist())) $$,
  'the ones reminded and still not done are the overdue notice''s: the same deliverables, less the one marked done');
select is((select title from pg_temp.told('admin') offset 1), 'Due today: Tomorrow', 'and the reminder names only that day''s own');
select is((select count(*)::integer from public.notifications n where n.kind = 'reminder_item_overdue' and n.recipient_id = pg_temp.fx('admin3')), 0,
  'all marked done: nothing the next morning');

-- A moved date --------------------------------------------------------------------------------------------------
update public.project_items set planned_date = app.today_ist() + 2 where id = pg_temp.fx('theirs');
select lives_ok($$ select app.client_work_alerts(pg_temp.at(2, '08:00')) $$, 'two days later');
select is(pg_temp.told_count('admin2'), 2, 'a deliverable moved to that day is told on its new day');
update public.project_items set planned_date = app.today_ist() where id = pg_temp.fx('theirs');
select lives_ok($$ select app.client_work_alerts(pg_temp.at(0, '08:10')) $$, 'moved back to a day already told');
select is(pg_temp.told_count('admin2'), 2, 'is not told again');

-- Whoever runs the client that morning ----------------------------------------------------------------------------
insert into public.project_items (id, org_id, project_id, cycle_id, origin_cycle_id, title, position, state, planned_date) values
  (pg_temp.fx('later'), pg_temp.fx('org'), pg_temp.fx('p_theirs'), pg_temp.fx('y_theirs'), pg_temp.fx('y_theirs'), 'Handed over', 'b', 'open', app.today_ist() + 3);
update public.clients set admin_id = pg_temp.fx('admin3') where id = pg_temp.fx('c_theirs');
select lives_ok($$ select app.client_work_alerts(pg_temp.at(3, '08:00')) $$, 'three days later, the client handed to another Admin');
select is((select body from pg_temp.told('admin3') offset 1), 'Theirs 225 · Client 225 theirs. Mark it done when it is delivered.',
  'the new Admin is told');
select is(pg_temp.told_count('admin2'), 2, 'the one before is not');

-- Only an Active client ----------------------------------------------------------------------------------------------
insert into public.project_items (id, org_id, project_id, cycle_id, origin_cycle_id, title, position, state, planned_date) values
  (gen_random_uuid(), pg_temp.fx('org'), pg_temp.fx('p_month'), pg_temp.fx('y_month'), pg_temp.fx('y_month'), 'While paused', 'c', 'open', app.today_ist() + 4),
  (gen_random_uuid(), pg_temp.fx('org'), pg_temp.fx('p_month'), pg_temp.fx('y_month'), pg_temp.fx('y_month'), 'Active again', 'd', 'open', app.today_ist() + 5);
update public.clients set state = 'paused' where id = pg_temp.fx('c_month');
select lives_ok($$ select app.client_work_alerts(pg_temp.at(4, '08:00')) $$, 'a day of a Paused client');
select is((select count(*)::integer from pg_temp.told('admin3') where title = 'Due today: While paused'), 0, 'its Admin is not reminded');
update public.clients set state = 'active' where id = pg_temp.fx('c_month');
do $$ begin perform app.client_work_alerts(pg_temp.at(5, '08:00')); end $$;
select is((select count(*)::integer from pg_temp.told('admin3') where title = 'Due today: Active again'), 1, 'and is again once it is Active');

select * from finish();
rollback;
