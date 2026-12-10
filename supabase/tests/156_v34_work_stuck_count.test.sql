-- v3.4 the Reports brief's stuck line (migration v34_work_stuck_count; DATA-MODEL
-- "report_work_stuck_count"). Who may call it (the Owner only: an Admin, Crew and a freelancer get
-- FORBIDDEN; anon and service_role have no execute; security invoker, stable), and that it is
-- report_work_stuck's 'stuck' rows counted: total, and red (5 days or more as the report rounds
-- them), on fixtures placed relative to now() beside whatever else the database holds. Neutral names.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner',  '10000000-0000-4000-8000-000000000001'),
  ('admin',  '10000000-0000-4000-8000-000000000002'),
  ('staff',  '10000000-0000-4000-8000-000000000003'),
  ('free',   '00000000-0000-4000-8000-000000156003'),
  ('client', '00000000-0000-4000-8000-000000156010'),
  ('proj',   '00000000-0000-4000-8000-000000156020'),
  ('cycle',  '00000000-0000-4000-8000-000000156030'),
  ('red',    '00000000-0000-4000-8000-000000156201'),
  ('amber',  '00000000-0000-4000-8000-000000156202'),
  ('fresh',  '00000000-0000-4000-8000-000000156203');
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
create function pg_temp.ago(days numeric) returns timestamptz language sql stable as $$
  select now() - make_interval(secs => days * 86400);
$$;

alter table public.projects disable trigger user;
alter table public.project_cycles disable trigger user;
alter table public.project_items disable trigger user;
alter table public.project_item_stage_list disable trigger user;

insert into public.members (id, org_id, full_name, email, role, engagement, status, joined_at) values
  (pg_temp.fx('free'), pg_temp.fx('org'), 'Count freelancer 156', null, 'staff', 'freelance', 'active', now());
insert into public.clients (id, org_id, name, state, admin_id, activated_at) values
  (pg_temp.fx('client'), pg_temp.fx('org'), 'Count client 156', 'active', pg_temp.fx('admin'), now());
insert into public.projects (id, org_id, client_id, name, recurrence, delivery_date, state, created_by) values
  (pg_temp.fx('proj'), pg_temp.fx('org'), pg_temp.fx('client'), 'Count project 156', 'monthly', null, 'in_progress', pg_temp.fx('owner'));
insert into public.project_cycles (id, org_id, project_id, period_start, period_end, label, state, generated_by) values
  (pg_temp.fx('cycle'), pg_temp.fx('org'), pg_temp.fx('proj'), app.today_ist() - 1, app.today_ist() + 20, 'Now', 'open', 'manual');
-- red: Shoot ticked 6 days ago, Edit waits (6 days); amber: 4 days; fresh: 2 days (not stuck).
insert into public.project_items (id, org_id, project_id, cycle_id, origin_cycle_id, title, position, state, created_at) values
  (pg_temp.fx('red'),   pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('cycle'), pg_temp.fx('cycle'), 'Reel 156 red', 'a', 'open', pg_temp.ago(20)),
  (pg_temp.fx('amber'), pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('cycle'), pg_temp.fx('cycle'), 'Reel 156 amber', 'b', 'open', pg_temp.ago(20)),
  (pg_temp.fx('fresh'), pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('cycle'), pg_temp.fx('cycle'), 'Reel 156 fresh', 'c', 'open', pg_temp.ago(20));
insert into public.project_item_stage_list (org_id, project_id, item_id, name, position, done_at, done_by) values
  (pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('red'),   'Shoot', 'a', pg_temp.ago(6), pg_temp.fx('admin')),
  (pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('red'),   'Edit',  'b', null, null),
  (pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('amber'), 'Shoot', 'a', pg_temp.ago(4), pg_temp.fx('admin')),
  (pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('amber'), 'Edit',  'b', null, null),
  (pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('fresh'), 'Shoot', 'a', pg_temp.ago(2), pg_temp.fx('admin')),
  (pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('fresh'), 'Edit',  'b', null, null);

select pg_temp.as_member('owner');
select results_eq(
  $$ select total, red from public.report_work_stuck_count() $$,
  $$ select count(*)::integer, (count(*) filter (where waiting_days >= 5))::integer
     from public.report_work_stuck(app.today_ist(), app.today_ist()) where kind = 'stuck' $$,
  'the count is report_work_stuck''s stuck rows: total and red (5 days or more)');
select ok((select total from public.report_work_stuck_count()) >= 2,
  'this file''s two stuck deliverables are counted (the 2-day one is not stuck)');
select ok((select red from public.report_work_stuck_count()) >= 1, 'the 6-day one is red');

-- Ticking the red one's Edit leaves it with no next stage: one fewer, and one fewer red.
select pg_temp.as_system();
create temporary table before_tick (total integer, red integer);
grant all on before_tick to authenticated;
select pg_temp.as_member('owner');
insert into before_tick select * from public.report_work_stuck_count();
select pg_temp.as_system();
update public.project_item_stage_list set done_at = now(), done_by = pg_temp.fx('admin')
  where item_id = pg_temp.fx('red') and name = 'Edit';
select pg_temp.as_member('owner');
select results_eq(
  $$ select total, red from public.report_work_stuck_count() $$,
  $$ select total - 1, red - 1 from before_tick $$,
  'a deliverable with every stage ticked is no longer stuck');

select pg_temp.as_member('admin');
select throws_ok($$ select * from public.report_work_stuck_count() $$, 'P0001', null, 'Admin: refused');
select pg_temp.as_member('staff');
select throws_ok($$ select * from public.report_work_stuck_count() $$, 'P0001', null, 'Crew: refused');
select pg_temp.as_member('free');
select throws_ok($$ select * from public.report_work_stuck_count() $$, 'P0001', null, 'a freelancer: refused');
select pg_temp.as_system();
select ok(not has_function_privilege('anon', 'public.report_work_stuck_count()', 'execute'),
  'anon may not call it');
select ok(not has_function_privilege('service_role', 'public.report_work_stuck_count()', 'execute'),
  'service_role may not call it');
select is((select provolatile from pg_proc where oid = 'public.report_work_stuck_count()'::regprocedure), 's',
  'read only (stable)');
select is((select prosecdef from pg_proc where oid = 'public.report_work_stuck_count()'::regprocedure), false,
  'security invoker (rows as the caller may read them)');

select * from finish();
rollback;
