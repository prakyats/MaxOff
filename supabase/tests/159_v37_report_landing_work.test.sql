-- v3.7 (migration v37_report_landing_work): the Reports landing's Work card footer. Who may call it
-- (the Owner only: an Admin, Crew and a freelancer get FORBIDDEN; anon and service_role have no
-- execute; security invoker, stable); total and red equal report_work_stuck_count's; and
-- unplanned_clients counted against a baseline taken first, beside whatever else the database holds:
-- an Active client with nothing planned this month counts, one with a deliverable this month does
-- not, a paused one does not, and one whose only deliverable this month is cancelled counts.
-- Neutral names only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner',   '10000000-0000-4000-8000-000000000001'),
  ('admin',   '10000000-0000-4000-8000-000000000002'),
  ('staff',   '10000000-0000-4000-8000-000000000003'),
  ('free',    '00000000-0000-4000-8000-000000159003'),
  ('empty',   '00000000-0000-4000-8000-000000159010'),
  ('busy',    '00000000-0000-4000-8000-000000159011'),
  ('paused',  '00000000-0000-4000-8000-000000159012'),
  ('gone',    '00000000-0000-4000-8000-000000159013'),
  ('pbusy',   '00000000-0000-4000-8000-000000159020'),
  ('pgone',   '00000000-0000-4000-8000-000000159021'),
  ('ibusy',   '00000000-0000-4000-8000-000000159030'),
  ('igone',   '00000000-0000-4000-8000-000000159031'),
  ('cbusy',   '00000000-0000-4000-8000-000000159040'),
  ('cgone',   '00000000-0000-4000-8000-000000159041');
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

alter table public.projects disable trigger user;
alter table public.project_cycles disable trigger user;
alter table public.project_items disable trigger user;

create temporary table baseline (unplanned integer);
grant all on baseline to authenticated;
select pg_temp.as_member('owner');
insert into baseline select unplanned_clients from public.report_landing_work();
select pg_temp.as_system();

insert into public.members (id, org_id, full_name, email, role, engagement, status, joined_at) values
  (pg_temp.fx('free'), pg_temp.fx('org'), 'Landing freelancer 159', null, 'staff', 'freelance', 'active', now());
insert into public.clients (id, org_id, name, state, admin_id, activated_at) values
  (pg_temp.fx('empty'),  pg_temp.fx('org'), 'Landing client 159 empty',  'active', pg_temp.fx('admin'), now()),
  (pg_temp.fx('busy'),   pg_temp.fx('org'), 'Landing client 159 busy',   'active', pg_temp.fx('admin'), now()),
  (pg_temp.fx('paused'), pg_temp.fx('org'), 'Landing client 159 paused', 'paused', pg_temp.fx('admin'), now()),
  (pg_temp.fx('gone'),   pg_temp.fx('org'), 'Landing client 159 gone',   'active', pg_temp.fx('admin'), now());
-- One-time projects, one cycle each around today; each deliverable is planned today.
insert into public.projects (id, org_id, client_id, name, recurrence, delivery_date, state, created_by) values
  (pg_temp.fx('pbusy'), pg_temp.fx('org'), pg_temp.fx('busy'), 'Landing project 159 busy', 'one_time', app.today_ist(), 'in_progress', pg_temp.fx('owner')),
  (pg_temp.fx('pgone'), pg_temp.fx('org'), pg_temp.fx('gone'), 'Landing project 159 gone', 'one_time', app.today_ist(), 'in_progress', pg_temp.fx('owner'));
insert into public.project_cycles (id, org_id, project_id, period_start, period_end, label, state, generated_by) values
  (pg_temp.fx('cbusy'), pg_temp.fx('org'), pg_temp.fx('pbusy'), app.today_ist(), app.today_ist(), 'Now', 'open', 'manual'),
  (pg_temp.fx('cgone'), pg_temp.fx('org'), pg_temp.fx('pgone'), app.today_ist(), app.today_ist(), 'Now', 'open', 'manual');
insert into public.project_items (id, org_id, project_id, cycle_id, origin_cycle_id, title, position, state, planned_date,
  cancelled_at, cancelled_by, cancelled_reason) values
  (pg_temp.fx('ibusy'), pg_temp.fx('org'), pg_temp.fx('pbusy'), pg_temp.fx('cbusy'), pg_temp.fx('cbusy'), 'Landing reel 159', 'a', 'open', app.today_ist(),
    null, null, null),
  (pg_temp.fx('igone'), pg_temp.fx('org'), pg_temp.fx('pgone'), pg_temp.fx('cgone'), pg_temp.fx('cgone'), 'Landing reel 159 cancelled', 'a', 'cancelled', app.today_ist(),
    now(), pg_temp.fx('owner'), 'Not needed');

select pg_temp.as_member('owner');
select results_eq(
  $$ select total, red from public.report_landing_work() $$,
  $$ select total, red from public.report_work_stuck_count() $$,
  'total and red are report_work_stuck_count''s');
select is((select unplanned_clients from public.report_landing_work()) - (select unplanned from baseline), 2,
  'two more with nothing planned: the empty Active client and the one whose only deliverable is cancelled');
select ok((select unplanned_clients from public.report_landing_work()) >= 2, 'never below this file''s two');

-- Its deliverable live again, the second client has work planned this month.
select pg_temp.as_system();
update public.project_items set state = 'open', cancelled_at = null, cancelled_by = null, cancelled_reason = null
  where id = pg_temp.fx('igone');
select pg_temp.as_member('owner');
select is((select unplanned_clients from public.report_landing_work()) - (select unplanned from baseline), 1,
  'once its deliverable is live again, that client has work planned');

select pg_temp.as_member('admin');
select throws_ok($$ select * from public.report_landing_work() $$, 'P0001', null, 'Admin: refused');
select pg_temp.as_member('staff');
select throws_ok($$ select * from public.report_landing_work() $$, 'P0001', null, 'Crew: refused');
select pg_temp.as_member('free');
select throws_ok($$ select * from public.report_landing_work() $$, 'P0001', null, 'a freelancer: refused');
select pg_temp.as_system();
select ok(not has_function_privilege('anon', 'public.report_landing_work()', 'execute')
  and not has_function_privilege('service_role', 'public.report_landing_work()', 'execute'),
  'anon and service_role may not call it');
select is((select provolatile from pg_proc where oid = 'public.report_landing_work()'::regprocedure), 's',
  'read only (stable)');
select is((select prosecdef from pg_proc where oid = 'public.report_landing_work()'::regprocedure), false,
  'security invoker (rows as the caller may read them)');

select * from finish();
rollback;
