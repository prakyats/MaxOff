-- v3.4 the By Admin card's next action (migration v34_admin_facts_v2; DATA-MODEL "report_admin_facts_v2").
-- Who may call it (the Owner only: an Admin, Crew and a freelancer get FORBIDDEN; anon and
-- service_role have no execute; security definer, stable), and each path on fixtures placed relative
-- to app.today_ist(), each Admin of this file's own so no other row reaches their cards: the oldest
-- overdue (dated, or undated past its period end; a held project's and a cancelled one never), the
-- overdue from before p_from, the next due from today and what is due by Sunday; an Admin whose open
-- deliverables are all undated gets no row; report_admin_facts' columns ride along. Neutral names only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner',   '10000000-0000-4000-8000-000000000001'),
  ('admin',   '10000000-0000-4000-8000-000000000002'),
  ('staff',   '10000000-0000-4000-8000-000000000003'),
  ('free',    '00000000-0000-4000-8000-000000155003'),
  ('adm_a',   '00000000-0000-4000-8000-000000155004'),
  ('adm_b',   '00000000-0000-4000-8000-000000155005'),
  ('adm_c',   '00000000-0000-4000-8000-000000155006'),
  ('client_a','00000000-0000-4000-8000-000000155010'),
  ('client_b','00000000-0000-4000-8000-000000155011'),
  ('client_c','00000000-0000-4000-8000-000000155012'),
  ('proj_a',  '00000000-0000-4000-8000-000000155020'),
  ('held_a',  '00000000-0000-4000-8000-000000155021'),
  ('proj_b',  '00000000-0000-4000-8000-000000155022'),
  ('proj_c',  '00000000-0000-4000-8000-000000155023'),
  ('cyc_a',   '00000000-0000-4000-8000-000000155030'),
  ('cyc_u',   '00000000-0000-4000-8000-000000155031'),
  ('cyc_h',   '00000000-0000-4000-8000-000000155032'),
  ('cyc_b',   '00000000-0000-4000-8000-000000155033'),
  ('cyc_c',   '00000000-0000-4000-8000-000000155034'),
  ('a1',      '00000000-0000-4000-8000-000000155201'),
  ('a2',      '00000000-0000-4000-8000-000000155202'),
  ('a3',      '00000000-0000-4000-8000-000000155203'),
  ('a4',      '00000000-0000-4000-8000-000000155204'),
  ('a5',      '00000000-0000-4000-8000-000000155205'),
  ('a6',      '00000000-0000-4000-8000-000000155206'),
  ('a7',      '00000000-0000-4000-8000-000000155207'),
  ('b1',      '00000000-0000-4000-8000-000000155211'),
  ('c1',      '00000000-0000-4000-8000-000000155221'),
  ('c2',      '00000000-0000-4000-8000-000000155222');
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
create function pg_temp.as_system() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end;
$$;
-- The period asked for: from 5 days ago to 20 days on.
create function pg_temp.d(n integer) returns date language sql stable as $$ select app.today_ist() + n; $$;

alter table public.projects disable trigger user;
alter table public.project_cycles disable trigger user;
alter table public.project_items disable trigger user;

insert into public.members (id, org_id, full_name, email, role, engagement, status, joined_at) values
  (pg_temp.fx('free'),  pg_temp.fx('org'), 'Facts freelancer 155', null, 'staff', 'freelance', 'active', now()),
  (pg_temp.fx('adm_a'), pg_temp.fx('org'), 'Facts Admin A 155', 'facts-a-155@maxoff.local', 'admin', 'permanent', 'active', now()),
  (pg_temp.fx('adm_b'), pg_temp.fx('org'), 'Facts Admin B 155', 'facts-b-155@maxoff.local', 'admin', 'permanent', 'active', now()),
  (pg_temp.fx('adm_c'), pg_temp.fx('org'), 'Facts Admin C 155', 'facts-c-155@maxoff.local', 'admin', 'permanent', 'active', now());

insert into public.clients (id, org_id, name, state, admin_id, activated_at) values
  (pg_temp.fx('client_a'), pg_temp.fx('org'), 'Facts client 155 a', 'active', pg_temp.fx('adm_a'), now()),
  (pg_temp.fx('client_b'), pg_temp.fx('org'), 'Facts client 155 b', 'active', pg_temp.fx('adm_b'), now()),
  (pg_temp.fx('client_c'), pg_temp.fx('org'), 'Facts client 155 c', 'active', pg_temp.fx('adm_c'), now());

insert into public.projects (id, org_id, client_id, name, recurrence, delivery_date, state, created_by,
  held_at, held_by, hold_reason) values
  (pg_temp.fx('proj_a'), pg_temp.fx('org'), pg_temp.fx('client_a'), 'Facts project 155 a', 'monthly', null, 'in_progress',
    pg_temp.fx('owner'), null, null, null),
  (pg_temp.fx('held_a'), pg_temp.fx('org'), pg_temp.fx('client_a'), 'Facts held 155', 'monthly', null, 'in_progress',
    pg_temp.fx('owner'), now(), pg_temp.fx('owner'), 'Client paused'),
  (pg_temp.fx('proj_b'), pg_temp.fx('org'), pg_temp.fx('client_b'), 'Facts project 155 b', 'monthly', null, 'in_progress',
    pg_temp.fx('owner'), null, null, null),
  (pg_temp.fx('proj_c'), pg_temp.fx('org'), pg_temp.fx('client_c'), 'Facts project 155 c', 'monthly', null, 'in_progress',
    pg_temp.fx('owner'), null, null, null);

insert into public.project_cycles (id, org_id, project_id, period_start, period_end, label, state, generated_by) values
  (pg_temp.fx('cyc_a'), pg_temp.fx('org'), pg_temp.fx('proj_a'), pg_temp.d(-30), pg_temp.d(20), 'Now', 'open', 'manual'),
  (pg_temp.fx('cyc_u'), pg_temp.fx('org'), pg_temp.fx('proj_a'), pg_temp.d(-10), pg_temp.d(-3), 'Ended', 'open', 'manual'),
  (pg_temp.fx('cyc_h'), pg_temp.fx('org'), pg_temp.fx('held_a'), pg_temp.d(-30), pg_temp.d(20), 'Held', 'open', 'manual'),
  (pg_temp.fx('cyc_b'), pg_temp.fx('org'), pg_temp.fx('proj_b'), pg_temp.d(-5), pg_temp.d(10), 'Undated', 'open', 'manual'),
  (pg_temp.fx('cyc_c'), pg_temp.fx('org'), pg_temp.fx('proj_c'), pg_temp.d(-5), pg_temp.d(20), 'Ahead', 'open', 'manual');

-- Admin A: a1 planned 10 days ago (overdue, before the period: earlier), a2 2 days ago (overdue, in
-- the period), a3 today (due this week, the next due), a4 in 8 days (never this week), a5 the held
-- project's 20 days ago (never), a6 undated in a cycle that ended 3 days ago (overdue, 3 days, in the
-- period), a7 cancelled 30 days ago (never).
-- Admin B: b1 undated, its period not ended: no date, so no row at all.
-- Admin C: c1 in 3 days and c2 in 12 days: no overdue; the next due is c1.
insert into public.project_items (id, org_id, project_id, cycle_id, origin_cycle_id, title, position, planned_date,
  state, cancelled_at, cancelled_by, cancelled_reason) values
  (pg_temp.fx('a1'), pg_temp.fx('org'), pg_temp.fx('proj_a'), pg_temp.fx('cyc_a'), pg_temp.fx('cyc_a'), 'Reel 155 a1', 'a', pg_temp.d(-10), 'open', null, null, null),
  (pg_temp.fx('a2'), pg_temp.fx('org'), pg_temp.fx('proj_a'), pg_temp.fx('cyc_a'), pg_temp.fx('cyc_a'), 'Reel 155 a2', 'b', pg_temp.d(-2), 'open', null, null, null),
  (pg_temp.fx('a3'), pg_temp.fx('org'), pg_temp.fx('proj_a'), pg_temp.fx('cyc_a'), pg_temp.fx('cyc_a'), 'Reel 155 a3', 'c', pg_temp.d(0), 'open', null, null, null),
  (pg_temp.fx('a4'), pg_temp.fx('org'), pg_temp.fx('proj_a'), pg_temp.fx('cyc_a'), pg_temp.fx('cyc_a'), 'Reel 155 a4', 'd', pg_temp.d(8), 'open', null, null, null),
  (pg_temp.fx('a5'), pg_temp.fx('org'), pg_temp.fx('held_a'), pg_temp.fx('cyc_h'), pg_temp.fx('cyc_h'), 'Reel 155 a5', 'a', pg_temp.d(-20), 'open', null, null, null),
  (pg_temp.fx('a6'), pg_temp.fx('org'), pg_temp.fx('proj_a'), pg_temp.fx('cyc_u'), pg_temp.fx('cyc_u'), 'Reel 155 a6', 'e', null, 'open', null, null, null),
  (pg_temp.fx('a7'), pg_temp.fx('org'), pg_temp.fx('proj_a'), pg_temp.fx('cyc_a'), pg_temp.fx('cyc_a'), 'Reel 155 a7', 'f', pg_temp.d(-30), 'cancelled', now(), pg_temp.fx('owner'), 'Not needed'),
  (pg_temp.fx('b1'), pg_temp.fx('org'), pg_temp.fx('proj_b'), pg_temp.fx('cyc_b'), pg_temp.fx('cyc_b'), 'Post 155 b1', 'a', null, 'open', null, null, null),
  (pg_temp.fx('c1'), pg_temp.fx('org'), pg_temp.fx('proj_c'), pg_temp.fx('cyc_c'), pg_temp.fx('cyc_c'), 'Film 155 c1', 'a', pg_temp.d(3), 'open', null, null, null),
  (pg_temp.fx('c2'), pg_temp.fx('org'), pg_temp.fx('proj_c'), pg_temp.fx('cyc_c'), pg_temp.fx('cyc_c'), 'Film 155 c2', 'b', pg_temp.d(12), 'open', null, null, null);

create temporary table got as select * from public.report_admin_facts_v2(app.today_ist(), app.today_ist()) limit 0;
grant all on got to authenticated;

select pg_temp.as_member('owner');
insert into got select * from public.report_admin_facts_v2(pg_temp.d(-5), pg_temp.d(20));

-- Admin A ------------------------------------------------------------------------------------------
select results_eq(
  $$ select oldest_overdue_item_id, oldest_overdue_project_id, oldest_overdue_cycle_id, oldest_overdue_client_id,
       oldest_overdue_title, oldest_overdue_client_name, oldest_overdue_days
     from got where admin_id = pg_temp.fx('adm_a') $$,
  $$ values (pg_temp.fx('a1'), pg_temp.fx('proj_a'), pg_temp.fx('cyc_a'), pg_temp.fx('client_a'),
       'Reel 155 a1'::text, 'Facts client 155 a'::text, 10) $$,
  'the oldest overdue: the dated one 10 days ago, never the held project''s (20) or the cancelled one (30)');
select is((select overdue_earlier from got where admin_id = pg_temp.fx('adm_a')), 1,
  'overdue from earlier: only the one before the period (a2 and the undated a6 are in it)');
select results_eq(
  $$ select next_due_item_id, next_due_title, next_due_client_name, next_due_date
     from got where admin_id = pg_temp.fx('adm_a') $$,
  $$ values (pg_temp.fx('a3'), 'Reel 155 a3'::text, 'Facts client 155 a'::text, app.today_ist()) $$,
  'the next due: today''s');
select is((select due_this_week from got where admin_id = pg_temp.fx('adm_a')), 1,
  'due this week: today''s; the one in 8 days is next week whatever today is');
select results_eq(
  $$ select sent_back, approve_median_hours, escalated, told_at from got where admin_id = pg_temp.fx('adm_a') $$,
  $$ values (0, null::numeric, 0, null::timestamptz) $$,
  'report_admin_facts'' columns ride along (nothing reviewed here)');

-- The undated overdue one is the oldest once the dated ones are done.
select pg_temp.as_system();
update public.project_items set state = 'done', done_at = now(), done_by = pg_temp.fx('adm_a')
  where id in (pg_temp.fx('a1'), pg_temp.fx('a2'));
select pg_temp.as_member('owner');
select results_eq(
  $$ select oldest_overdue_item_id, oldest_overdue_days, overdue_earlier
     from public.report_admin_facts_v2(pg_temp.d(-5), pg_temp.d(20)) where admin_id = pg_temp.fx('adm_a') $$,
  $$ values (pg_temp.fx('a6'), 3, 0) $$,
  'an undated deliverable past its period end is overdue from that end (3 days)');

-- Admin B and C ------------------------------------------------------------------------------------
select is((select count(*)::integer from got where admin_id = pg_temp.fx('adm_b')), 0,
  'an Admin whose open deliverables are all undated has no row (the card says to add dates)');
select results_eq(
  $$ select oldest_overdue_item_id, overdue_earlier, next_due_item_id, next_due_date
     from got where admin_id = pg_temp.fx('adm_c') $$,
  $$ values (null::uuid, 0, pg_temp.fx('c1'), pg_temp.d(3)) $$,
  'nothing overdue: the next due is the earliest from today');
select is((select due_this_week from got where admin_id = pg_temp.fx('adm_c')),
  (case when pg_temp.d(3) <= app.today_ist() + (7 - extract(isodow from app.today_ist())::integer) then 1 else 0 end),
  'due this week counts only to Sunday of this IST week');

-- Who may call it ----------------------------------------------------------------------------------
select pg_temp.as_member('admin');
select throws_ok($$ select * from public.report_admin_facts_v2(app.today_ist(), app.today_ist()) $$,
  'P0001', null, 'Admin: refused');
select pg_temp.as_member('staff');
select throws_ok($$ select * from public.report_admin_facts_v2(app.today_ist(), app.today_ist()) $$,
  'P0001', null, 'Crew: refused');
select pg_temp.as_member('free');
select throws_ok($$ select * from public.report_admin_facts_v2(app.today_ist(), app.today_ist()) $$,
  'P0001', null, 'a freelancer: refused');
select pg_temp.as_system();
select ok(not has_function_privilege('anon', 'public.report_admin_facts_v2(date, date)', 'execute'),
  'anon may not call it');
select ok(not has_function_privilege('service_role', 'public.report_admin_facts_v2(date, date)', 'execute'),
  'service_role may not call it');
select is((select provolatile from pg_proc where oid = 'public.report_admin_facts_v2(date, date)'::regprocedure), 's',
  'read only (stable)');
select ok((select prosecdef from pg_proc where oid = 'public.report_admin_facts_v2(date, date)'::regprocedure),
  'security definer (as report_admin_facts)');

select * from finish();
rollback;
