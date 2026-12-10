-- v3.10 (migration v310_report_work_waiting): Where work is stuck's Waiting by age and Open work by
-- stage. The advisor's conditions (7 Dec 2026): the scan is report_landing_work's (Σ of the two
-- buckets over 3 days == its total, Σ of 5 days or more == its red); Σ open == the open
-- deliverables of open, unheld projects that wait at a stage, counted directly; the buckets split
-- each stage's open count; every role allowed and refused, another organization never counted, with
-- app.is_working_day revoked from authenticated as v75_definer_grants leaves it. Fixtures placed
-- relative to now() beside whatever else the database holds. Neutral names only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner',  '10000000-0000-4000-8000-000000000001'),
  ('admin',  '10000000-0000-4000-8000-000000000002'),
  ('staff',  '10000000-0000-4000-8000-000000000003'),
  ('free',   '00000000-0000-4000-8000-000000176003'),
  ('client', '00000000-0000-4000-8000-000000176010'),
  ('proj',   '00000000-0000-4000-8000-000000176020'),
  ('held',   '00000000-0000-4000-8000-000000176021'),
  ('cycle',  '00000000-0000-4000-8000-000000176030'),
  ('hcycle', '00000000-0000-4000-8000-000000176031'),
  ('d05',    '00000000-0000-4000-8000-000000176040'),
  ('d15',    '00000000-0000-4000-8000-000000176041'),
  ('d25',    '00000000-0000-4000-8000-000000176042'),
  ('d40',    '00000000-0000-4000-8000-000000176043'),
  ('d60',    '00000000-0000-4000-8000-000000176044'),
  ('nostage','00000000-0000-4000-8000-000000176045'),
  ('onhold', '00000000-0000-4000-8000-000000176046');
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

-- What the database holds before the fixtures, per bucket.
create temporary table before (b_lt1 integer, b_1_2 integer, b_2_3 integer, b_3_5 integer, b_ge5 integer, open integer);
grant all on before to authenticated;
select pg_temp.as_member('owner');
insert into before select coalesce(sum(b_lt1), 0), coalesce(sum(b_1_2), 0), coalesce(sum(b_2_3), 0),
  coalesce(sum(b_3_5), 0), coalesce(sum(b_ge5), 0), coalesce(sum(open), 0) from public.report_work_waiting();
select pg_temp.as_system();

insert into public.members (id, org_id, full_name, email, role, engagement, status, joined_at) values
  (pg_temp.fx('free'), pg_temp.fx('org'), 'Waiting freelancer 176', null, 'staff', 'freelance', 'active', now());
insert into public.clients (id, org_id, name, state, admin_id, activated_at) values
  (pg_temp.fx('client'), pg_temp.fx('org'), 'Waiting client 176', 'active', pg_temp.fx('admin'), now());
insert into public.projects (id, org_id, client_id, name, recurrence, delivery_date, state, held_at, held_by, hold_reason, created_by) values
  (pg_temp.fx('proj'), pg_temp.fx('org'), pg_temp.fx('client'), 'Waiting project 176', 'monthly', null, 'in_progress', null, null, null, pg_temp.fx('owner')),
  (pg_temp.fx('held'), pg_temp.fx('org'), pg_temp.fx('client'), 'Waiting held 176', 'monthly', null, 'in_progress', now(), pg_temp.fx('owner'), 'Client asked to pause', pg_temp.fx('owner'));
insert into public.project_cycles (id, org_id, project_id, period_start, period_end, label, state, generated_by) values
  (pg_temp.fx('cycle'),  pg_temp.fx('org'), pg_temp.fx('proj'), app.today_ist() - 1, app.today_ist() + 20, 'Now', 'open', 'manual'),
  (pg_temp.fx('hcycle'), pg_temp.fx('org'), pg_temp.fx('held'), app.today_ist() - 1, app.today_ist() + 20, 'Now', 'open', 'manual');
insert into public.project_items (id, org_id, project_id, cycle_id, origin_cycle_id, title, position, state, created_at) values
  (pg_temp.fx('d05'), pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('cycle'), pg_temp.fx('cycle'), 'Reel 176 a', 'a', 'open', pg_temp.ago(20)),
  (pg_temp.fx('d15'), pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('cycle'), pg_temp.fx('cycle'), 'Reel 176 b', 'b', 'open', pg_temp.ago(20)),
  (pg_temp.fx('d25'), pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('cycle'), pg_temp.fx('cycle'), 'Reel 176 c', 'c', 'open', pg_temp.ago(20)),
  (pg_temp.fx('d40'), pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('cycle'), pg_temp.fx('cycle'), 'Reel 176 d', 'd', 'open', pg_temp.ago(20)),
  (pg_temp.fx('d60'), pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('cycle'), pg_temp.fx('cycle'), 'Reel 176 e', 'e', 'open', pg_temp.ago(20)),
  (pg_temp.fx('nostage'), pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('cycle'), pg_temp.fx('cycle'), 'Reel 176 f', 'f', 'open', pg_temp.ago(20)),
  (pg_temp.fx('onhold'), pg_temp.fx('org'), pg_temp.fx('held'), pg_temp.fx('hcycle'), pg_temp.fx('hcycle'), 'Reel 176 g', 'a', 'open', pg_temp.ago(20));
-- Waits at Edit since Shoot's tick: 0.5, 1.5, 2.5, 4 and 6 days; one with no stage; one in a held project.
insert into public.project_item_stage_list (org_id, project_id, item_id, name, position, done_at, done_by)
select pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx(k), 'Shoot 176', 'a', pg_temp.ago(d), pg_temp.fx('admin')
from (values ('d05', 0.5), ('d15', 1.5), ('d25', 2.5), ('d40', 4.0), ('d60', 6.0)) v(k, d)
union all
select pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx(k), 'Edit 176', 'b', null, null
from (values ('d05'), ('d15'), ('d25'), ('d40'), ('d60')) v(k)
union all
select pg_temp.fx('org'), pg_temp.fx('held'), pg_temp.fx('onhold'), 'Edit 176', 'a', null, null;

select pg_temp.as_member('owner');
create temporary table w as select * from public.report_work_waiting();

select results_eq(
  $$ select open, b_lt1, b_1_2, b_2_3, b_3_5, b_ge5 from w where stage_name = 'Edit 176' $$,
  $$ values (5, 1, 1, 1, 1, 1) $$,
  'one per bucket at Edit: 0.5, 1.5, 2.5, 4 and 6 days; no row for the held project''s or the stageless deliverable');
select results_eq(
  $$ select sum(open)::integer - (select open from before), sum(b_lt1)::integer - (select b_lt1 from before),
       sum(b_1_2)::integer - (select b_1_2 from before), sum(b_2_3)::integer - (select b_2_3 from before),
       sum(b_3_5)::integer - (select b_3_5 from before), sum(b_ge5)::integer - (select b_ge5 from before) from w $$,
  $$ values (5, 1, 1, 1, 1, 1) $$,
  'the fixtures add exactly their five');
select is((select count(*)::integer from w where b_lt1 + b_1_2 + b_2_3 + b_3_5 + b_ge5 <> open), 0,
  'every stage''s buckets add up to its open count');
select is((select sum(b_3_5 + b_ge5)::integer from w), (select total from public.report_landing_work()),
  'over 3 days == the landing''s "stuck over 3 days" (the same scan)');
select is((select sum(b_ge5)::integer from w), (select red from public.report_landing_work()),
  '5 days or more == the landing''s red');
select is((select sum(open)::integer from w),
  (select count(*)::integer from public.project_items i join public.projects p on p.id = i.project_id
   where i.state = 'open' and p.state in ('open', 'in_progress') and p.held_at is null
     and exists (select 1 from public.project_item_stage_list s
                 where s.item_id = i.id and s.archived_at is null and s.done_at is null)),
  'Σ open == the open deliverables of open, unheld projects that wait at a stage');

-- The stage ticked: the 6-day one moves on (Edit done now, Post waits since now).
select pg_temp.as_system();
update public.project_item_stage_list set done_at = now(), done_by = pg_temp.fx('admin')
  where item_id = pg_temp.fx('d60') and name = 'Edit 176';
insert into public.project_item_stage_list (org_id, project_id, item_id, name, position, done_at, done_by)
  values (pg_temp.fx('org'), pg_temp.fx('proj'), pg_temp.fx('d60'), 'Post 176', 'c', null, null);
select pg_temp.as_member('owner');
select results_eq(
  $$ select stage_name, open, b_lt1, b_ge5 from public.report_work_waiting() where stage_name in ('Edit 176', 'Post 176') order by stage_name $$,
  $$ values ('Edit 176'::text, 4, 1, 0), ('Post 176'::text, 1, 1, 0) $$,
  'a tick moves the deliverable to its next stage, its wait from that tick');

-- Another organization's open deliverable never counts; and it answers with app.is_working_day
-- revoked from authenticated (v75_definer_grants).
create temporary table base2 as select sum(open)::integer as open from public.report_work_waiting();
select pg_temp.as_system();
grant select on base2 to authenticated;
insert into public.organizations (id, name) values ('00000000-0000-4000-8000-000000176900', 'Other org 176');
alter table public.clients disable trigger user;
insert into public.clients (id, org_id, name, state, activated_at)
  values ('00000000-0000-4000-8000-000000176901', '00000000-0000-4000-8000-000000176900', 'Other org client 176', 'active', now());
insert into public.projects (id, org_id, client_id, name, recurrence, state, created_by) values
  ('00000000-0000-4000-8000-000000176902', '00000000-0000-4000-8000-000000176900', '00000000-0000-4000-8000-000000176901', 'Other 176', 'monthly', 'in_progress', pg_temp.fx('owner'));
insert into public.project_cycles (id, org_id, project_id, period_start, period_end, label, state, generated_by) values
  ('00000000-0000-4000-8000-000000176904', '00000000-0000-4000-8000-000000176900', '00000000-0000-4000-8000-000000176902', app.today_ist() - 1, app.today_ist() + 20, 'Now', 'open', 'manual');
insert into public.project_items (id, org_id, project_id, cycle_id, origin_cycle_id, title, position, state, created_at) values
  ('00000000-0000-4000-8000-000000176903', '00000000-0000-4000-8000-000000176900', '00000000-0000-4000-8000-000000176902',
   '00000000-0000-4000-8000-000000176904', '00000000-0000-4000-8000-000000176904', 'Other reel 176', 'a', 'open', pg_temp.ago(9));
insert into public.project_item_stage_list (org_id, project_id, item_id, name, position, done_at, done_by) values
  ('00000000-0000-4000-8000-000000176900', '00000000-0000-4000-8000-000000176902', '00000000-0000-4000-8000-000000176903', 'Edit 176', 'a', null, null);
revoke execute on function app.is_working_day(date) from public, anon, authenticated;
select pg_temp.as_member('owner');
select is((select sum(open)::integer from public.report_work_waiting()), (select open from base2),
  'another organization''s deliverable is never counted (and it answers with app.is_working_day revoked)');

select pg_temp.as_member('admin');
select throws_ok($$ select * from public.report_work_waiting() $$, 'P0001', null, 'Admin: refused');
select pg_temp.as_member('staff');
select throws_ok($$ select * from public.report_work_waiting() $$, 'P0001', null, 'Crew: refused');
select pg_temp.as_member('free');
select throws_ok($$ select * from public.report_work_waiting() $$, 'P0001', null, 'a freelancer: refused');
select pg_temp.as_system();
select ok(not has_function_privilege('anon', 'public.report_work_waiting()', 'execute'), 'anon may not call it');
select ok(not has_function_privilege('service_role', 'public.report_work_waiting()', 'execute'), 'nor service_role');
select ok(has_function_privilege('authenticated', 'public.report_work_waiting()', 'execute'), 'authenticated may (the guard decides)');
select is((select provolatile from pg_proc where oid = 'public.report_work_waiting()'::regprocedure), 's', 'read only (stable)');
select is((select prosecdef from pg_proc where oid = 'public.report_work_waiting()'::regprocedure), true,
  'security definer, the guard first and its own org filters');
select is((select proconfig from pg_proc where oid = 'public.report_work_waiting()'::regprocedure), array['search_path=""'],
  'search_path empty');

select * from finish();
rollback;
