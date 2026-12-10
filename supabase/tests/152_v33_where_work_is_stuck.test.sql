-- v3.3 "Where work is stuck" (migration v33_where_work_is_stuck; DATA-MODEL §9x): report_work_stuck.
-- Who may call it (the Owner only: an Admin, Crew and a freelancer get FORBIDDEN, anon has no execute,
-- service_role is refused by the guard; security invoker, stable), the period guard, and each path of
-- the 'stuck' rows on fixtures placed relative to now(): the next unticked stage in stage order, the
-- wait from the latest earlier tick, else the cycle's start, else the creation; only waits over 3
-- days; never a held, finished or cancelled project's item, a cancelled or approved item, or an item
-- with every stage ticked; an archived stage is skipped; oldest first; the client's Admin. The
-- 'stage' rows are report_stage_durations' rows. Neutral names only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner',   '10000000-0000-4000-8000-000000000001'),
  ('admin',   '10000000-0000-4000-8000-000000000002'),
  ('staff',   '10000000-0000-4000-8000-000000000003'),
  ('free',    '00000000-0000-4000-8000-000000152003'),
  ('client',  '00000000-0000-4000-8000-000000152010'),
  ('client2', '00000000-0000-4000-8000-000000152011'),
  ('proj',    '00000000-0000-4000-8000-000000152020'),
  ('once',    '00000000-0000-4000-8000-000000152021'),
  ('held',    '00000000-0000-4000-8000-000000152022'),
  ('done',    '00000000-0000-4000-8000-000000152023'),
  ('cycle',   '00000000-0000-4000-8000-000000152030'),
  ('cycle4',  '00000000-0000-4000-8000-000000152031'),
  ('cycleo',  '00000000-0000-4000-8000-000000152032'),
  ('cycleh',  '00000000-0000-4000-8000-000000152033'),
  ('cycled',  '00000000-0000-4000-8000-000000152034'),
  ('a',       '00000000-0000-4000-8000-000000152201'),
  ('b',       '00000000-0000-4000-8000-000000152202'),
  ('c',       '00000000-0000-4000-8000-000000152203'),
  ('d',       '00000000-0000-4000-8000-000000152204'),
  ('e',       '00000000-0000-4000-8000-000000152205'),
  ('f',       '00000000-0000-4000-8000-000000152206'),
  ('g',       '00000000-0000-4000-8000-000000152207'),
  ('h',       '00000000-0000-4000-8000-000000152208'),
  ('k',       '00000000-0000-4000-8000-000000152209'),
  ('m',       '00000000-0000-4000-8000-000000152210'),
  ('n',       '00000000-0000-4000-8000-000000152211');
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
-- An instant some days before now.
create function pg_temp.ago(days numeric) returns timestamptz language sql stable as $$
  select now() - make_interval(secs => days * 86400);
$$;

-- Fixtures (written as the database owner: RLS and the transition guards are not what is tested here).
alter table public.projects disable trigger user;
alter table public.project_cycles disable trigger user;
alter table public.project_items disable trigger user;
alter table public.project_item_stage_list disable trigger user;

insert into public.members (id, org_id, full_name, email, role, engagement, status, joined_at) values
  (pg_temp.fx('free'), pg_temp.fx('org'), 'Stuck freelancer', null, 'staff', 'freelance', 'active', now());

-- client is run by the seeded Admin; client2 has none.
insert into public.clients (id, org_id, name, state, admin_id, activated_at) values
  (pg_temp.fx('client'),  pg_temp.fx('org'), 'Stuck client 152', 'active', pg_temp.fx('admin'), now()),
  (pg_temp.fx('client2'), pg_temp.fx('org'), 'Stuck client 152 b', 'active', null, now());

insert into public.projects (id, org_id, client_id, name, recurrence, delivery_date, state, created_by,
  completed_at, completed_by, held_at, held_by, hold_reason) values
  (pg_temp.fx('proj'), pg_temp.fx('org'), pg_temp.fx('client'), 'Stuck project 152', 'monthly', null, 'in_progress',
    pg_temp.fx('owner'), null, null, null, null, null),
  (pg_temp.fx('once'), pg_temp.fx('org'), pg_temp.fx('client2'), 'Stuck one-time 152', 'one_time', app.today_ist() + 30, 'open',
    pg_temp.fx('owner'), null, null, null, null, null),
  (pg_temp.fx('held'), pg_temp.fx('org'), pg_temp.fx('client'), 'Stuck held 152', 'weekly', null, 'in_progress',
    pg_temp.fx('owner'), null, null, now(), pg_temp.fx('owner'), 'Client paused'),
  (pg_temp.fx('done'), pg_temp.fx('org'), pg_temp.fx('client'), 'Stuck completed 152', 'weekly', null, 'completed',
    pg_temp.fx('owner'), now(), pg_temp.fx('owner'), null, null, null);

-- cycle starts 1 day ago (IST), cycle4 4 days ago; the one-time cycle has no start.
insert into public.project_cycles (id, org_id, project_id, period_start, period_end, label, state, generated_by) values
  (pg_temp.fx('cycle'),  pg_temp.fx('org'), pg_temp.fx('proj'), app.today_ist() - 1, app.today_ist() + 20, 'Now', 'open', 'manual'),
  (pg_temp.fx('cycle4'), pg_temp.fx('org'), pg_temp.fx('proj'), app.today_ist() - 4, app.today_ist() - 2, 'Before', 'open', 'manual'),
  (pg_temp.fx('cycleo'), pg_temp.fx('org'), pg_temp.fx('once'), null, null, null, 'open', 'create'),
  (pg_temp.fx('cycleh'), pg_temp.fx('org'), pg_temp.fx('held'), app.today_ist() - 1, app.today_ist() + 5, 'Held', 'open', 'manual'),
  (pg_temp.fx('cycled'), pg_temp.fx('org'), pg_temp.fx('done'), app.today_ist() - 1, app.today_ist() + 5, 'Done', 'open', 'manual');

-- a: Shoot ticked 6 days ago, Edit open → stuck at Edit, 6 days (red).
-- b: no tick, in cycle4 → stuck at Brief since the cycle's start (4 to 5 days, amber).
-- c: Shoot ticked 2 days ago, Edit open → 2 days: not stuck.
-- d: the held project's, Shoot open since its creation 10 days ago → never.
-- e: the completed project's → never.
-- f: cancelled → never.  g: approved → never.
-- h: every stage ticked, still open → never (no next stage).
-- k: an archived open stage first, then Shoot ticked 8 days ago, then Edit open → stuck at Edit, 8 days.
-- m: Shoot open, then Edit ticked 1 day ago, created 10 days ago in the one-time project (no cycle
--    start) → stuck at Shoot since its creation, 10 days, client2 (no Admin).
-- n: no stages at all → never.
insert into public.project_items (id, org_id, project_id, cycle_id, origin_cycle_id, title, position, planned_date,
  state, done_at, done_by, approved_at, approved_by, cancelled_at, cancelled_by, cancelled_reason, created_at) values
  (pg_temp.fx('a'), pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('cycle'), pg_temp.fx('cycle'), 'Reel 152 a', 'a',
    null, 'open', null, null, null, null, null, null, null, pg_temp.ago(20)),
  (pg_temp.fx('b'), pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('cycle4'), pg_temp.fx('cycle4'), 'Reel 152 b', 'a',
    null, 'open', null, null, null, null, null, null, null, pg_temp.ago(20)),
  (pg_temp.fx('c'), pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('cycle'), pg_temp.fx('cycle'), 'Reel 152 c', 'b',
    null, 'open', null, null, null, null, null, null, null, pg_temp.ago(20)),
  (pg_temp.fx('d'), pg_temp.fx('org'), pg_temp.fx('held'), pg_temp.fx('cycleh'), pg_temp.fx('cycleh'), 'Reel 152 d', 'a',
    null, 'open', null, null, null, null, null, null, null, pg_temp.ago(10)),
  (pg_temp.fx('e'), pg_temp.fx('org'), pg_temp.fx('done'), pg_temp.fx('cycled'), pg_temp.fx('cycled'), 'Reel 152 e', 'a',
    null, 'open', null, null, null, null, null, null, null, pg_temp.ago(10)),
  (pg_temp.fx('f'), pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('cycle'), pg_temp.fx('cycle'), 'Reel 152 f', 'c',
    null, 'cancelled', null, null, null, null, now(), pg_temp.fx('admin'), 'Not needed', pg_temp.ago(20)),
  (pg_temp.fx('g'), pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('cycle'), pg_temp.fx('cycle'), 'Reel 152 g', 'd',
    null, 'approved', now(), pg_temp.fx('admin'), now(), pg_temp.fx('admin'), null, null, null, pg_temp.ago(20)),
  (pg_temp.fx('h'), pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('cycle'), pg_temp.fx('cycle'), 'Reel 152 h', 'e',
    null, 'open', null, null, null, null, null, null, null, pg_temp.ago(20)),
  (pg_temp.fx('k'), pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('cycle'), pg_temp.fx('cycle'), 'Reel 152 k', 'f',
    null, 'open', null, null, null, null, null, null, null, pg_temp.ago(20)),
  (pg_temp.fx('m'), pg_temp.fx('org'), pg_temp.fx('once'), pg_temp.fx('cycleo'), pg_temp.fx('cycleo'), 'Film 152 m', 'a',
    null, 'open', null, null, null, null, null, null, null, pg_temp.ago(10)),
  (pg_temp.fx('n'), pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('cycle4'), pg_temp.fx('cycle4'), 'Reel 152 n', 'b',
    null, 'open', null, null, null, null, null, null, null, pg_temp.ago(20));

insert into public.project_item_stage_list (org_id, project_id, item_id, name, position, done_at, done_by, archived_at) values
  (pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('a'), 'Shoot', 'a', pg_temp.ago(6), pg_temp.fx('admin'), null),
  (pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('a'), 'Edit',  'b', null, null, null),
  (pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('b'), 'Brief', 'a', null, null, null),
  (pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('c'), 'Shoot', 'a', pg_temp.ago(2), pg_temp.fx('admin'), null),
  (pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('c'), 'Edit',  'b', null, null, null),
  (pg_temp.fx('org'), pg_temp.fx('held'), pg_temp.fx('d'), 'Shoot', 'a', null, null, null),
  (pg_temp.fx('org'), pg_temp.fx('done'), pg_temp.fx('e'), 'Shoot', 'a', null, null, null),
  (pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('f'), 'Shoot', 'a', null, null, null),
  (pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('g'), 'Shoot', 'a', null, null, null),
  (pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('h'), 'Shoot', 'a', pg_temp.ago(9), pg_temp.fx('admin'), null),
  (pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('k'), 'Old',   'a', null, null, pg_temp.ago(1)),
  (pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('k'), 'Shoot', 'b', pg_temp.ago(8), pg_temp.fx('admin'), null),
  (pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('k'), 'Edit',  'c', null, null, null),
  (pg_temp.fx('org'), pg_temp.fx('once'), pg_temp.fx('m'), 'Shoot', 'a', null, null, null),
  (pg_temp.fx('org'), pg_temp.fx('once'), pg_temp.fx('m'), 'Edit',  'b', pg_temp.ago(1), pg_temp.fx('admin'), null);

alter table public.projects enable trigger user;
alter table public.project_cycles enable trigger user;
alter table public.project_items enable trigger user;
alter table public.project_item_stage_list enable trigger user;

-- 1. Who may call it ------------------------------------------------------------------------------
select is((select prosecdef from pg_proc where oid = 'public.report_work_stuck(date, date)'::regprocedure), false,
  'runs as the caller (security invoker)');
select is((select provolatile from pg_proc where oid = 'public.report_work_stuck(date, date)'::regprocedure), 's',
  'read only (stable)');
select ok(has_function_privilege('authenticated', 'public.report_work_stuck(date, date)', 'execute'), 'authenticated may call it');
select ok(not has_function_privilege('anon', 'public.report_work_stuck(date, date)', 'execute'), 'anon may not call it');

set local role service_role;
select throws_ok($$ select * from public.report_work_stuck(app.today_ist() - 30, app.today_ist()) $$, 'P0001', null,
  'service_role: refused by the guard (no reports.all)');
reset role;
select pg_temp.as_member('admin');
select throws_ok($$ select * from public.report_work_stuck(app.today_ist() - 30, app.today_ist()) $$, 'P0001', null,
  'Admin: refused (FORBIDDEN), even on their own client');
select pg_temp.as_member('staff');
select throws_ok($$ select * from public.report_work_stuck(app.today_ist() - 30, app.today_ist()) $$, 'P0001', null,
  'Crew: refused');
select pg_temp.as_member('free');
select throws_ok($$ select * from public.report_work_stuck(app.today_ist() - 30, app.today_ist()) $$, 'P0001', null,
  'a freelancer: refused');

-- 2. The period guard -----------------------------------------------------------------------------
select pg_temp.as_member('owner');
select throws_ok($$ select * from public.report_work_stuck(app.today_ist(), app.today_ist() - 1) $$, 'P0001', null,
  'a period that ends before it starts is refused');
select throws_ok($$ select * from public.report_work_stuck(app.today_ist() - 400, app.today_ist()) $$, 'P0001', null,
  'a period over 366 days is refused');

-- 3. Stuck now ------------------------------------------------------------------------------------
create temporary table got as
  select * from public.report_work_stuck(app.today_ist() - 30, app.today_ist());
create temporary table stuck as
  select * from got where kind = 'stuck' and item_id in (select id from fx);

select is((select stage_name from stuck where item_id = pg_temp.fx('a')), 'Edit', 'a: stuck at its next unticked stage');
select is((select waiting_days from stuck where item_id = pg_temp.fx('a')), 6.0::numeric, 'a: 6 days since the previous tick');
select is((select stage_name from stuck where item_id = pg_temp.fx('b')), 'Brief', 'b: no tick, stuck at its first stage');
select ok((select waiting_days between 4 and 5 from stuck where item_id = pg_temp.fx('b')),
  'b: waiting since its cycle''s start (4 days ago, IST)');
select ok(not exists (select 1 from stuck where item_id = pg_temp.fx('c')), 'c: 2 days is not stuck (more than 3 only)');
select ok(not exists (select 1 from stuck where item_id = pg_temp.fx('d')), 'd: a held project''s deliverable never');
select ok(not exists (select 1 from stuck where item_id = pg_temp.fx('e')), 'e: a completed project''s deliverable never');
select ok(not exists (select 1 from stuck where item_id = pg_temp.fx('f')), 'f: a cancelled deliverable never');
select ok(not exists (select 1 from stuck where item_id = pg_temp.fx('g')), 'g: a done (approved) deliverable never');
select ok(not exists (select 1 from stuck where item_id = pg_temp.fx('h')), 'h: every stage ticked: nothing waits');
select ok(not exists (select 1 from stuck where item_id = pg_temp.fx('n')), 'n: no stages: nothing waits');
select is((select row(stage_name, waiting_days)::text from stuck where item_id = pg_temp.fx('k')), '(Edit,8.0)',
  'k: an archived stage is skipped; 8 days since Shoot');
select is((select row(stage_name, waiting_days)::text from stuck where item_id = pg_temp.fx('m')), '(Shoot,10.0)',
  'm: the first unticked stage, a later tick does not count; since its creation (no cycle start)');
select is((select array_agg(item_id order by waiting_days desc) from stuck),
  array[pg_temp.fx('m'), pg_temp.fx('k'), pg_temp.fx('a'), pg_temp.fx('b')], 'four stuck, oldest first');
select is((select row(client_id, client_name, project_id, project_name, cycle_id, item_title, admin_id, admin_name)::text
  from stuck where item_id = pg_temp.fx('a')),
  row(pg_temp.fx('client'), 'Stuck client 152', pg_temp.fx('proj'), 'Stuck project 152', pg_temp.fx('cycle'), 'Reel 152 a',
    pg_temp.fx('admin'), (select full_name from public.members where id = pg_temp.fx('admin')))::text,
  'a: its client, project, cycle, title and the client''s Admin');
select is((select row(admin_id, admin_name)::text from stuck where item_id = pg_temp.fx('m')), '(,)',
  'm: a client with no Admin');
select is((select stage_key from stuck where item_id = pg_temp.fx('a')), 'edit', 'the stage key is the name in lower case');
select ok(not exists (select 1 from got where kind = 'stuck' and (ticks is not null or median_days is not null)),
  'stuck rows carry no durations');

-- 4. The period's stage durations ------------------------------------------------------------------
select is((select count(*)::integer from got where kind = 'stage'),
  (select count(*)::integer from public.report_stage_durations(app.today_ist() - 30, app.today_ist())),
  'stage rows: exactly report_stage_durations'' rows');
select ok(exists (select 1 from got where kind = 'stage' and project_id is null and stage_key = 'shoot'),
  'stage rows: the overall Shoot, ticked in the period');
select ok(not exists (select 1 from got where kind = 'stage' and item_id is not null),
  'stage rows carry no deliverable');

select * from finish();
rollback;
