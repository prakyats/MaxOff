-- v3.14 (migration v314_admin_reports): the Admin's Reports reads. Who may call them (an Admin and
-- the Owner; Crew and a freelancer get FORBIDDEN; anon and service_role have no execute; security
-- DEFINER, stable); what each caller gets (an Admin only the clients they run, never another
-- Admin's, by list or by id; the Owner only the clients the Owner runs); one truth with the
-- Owner's By client read (owner, 3 Dec 2026: the Admin's card is the card the Owner sees for that
-- Admin): an Admin's rows equal report_client_board_v3's rows for the same clients, stuck and sent
-- back included; the facts row (sent back, done-to-approved median, the oldest overdue and the
-- next due deliverable) is the Admin's own. Fixtures beside whatever else the database holds,
-- placed relative to now(); both Admins are the file's own, so the seed's clients never count. Neutral
-- names only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(28);

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner',  '10000000-0000-4000-8000-000000000001'),
  ('admin',  '00000000-0000-4000-8000-000000182001'),
  ('staff',  '10000000-0000-4000-8000-000000000003'),
  ('admin2', '00000000-0000-4000-8000-000000182002'),
  ('free',   '00000000-0000-4000-8000-000000182003'),
  ('mine',   '00000000-0000-4000-8000-000000182010'),
  ('theirs', '00000000-0000-4000-8000-000000182011'),
  ('owners', '00000000-0000-4000-8000-000000182012'),
  ('pm',     '00000000-0000-4000-8000-000000182020'),
  ('pt',     '00000000-0000-4000-8000-000000182021'),
  ('po',     '00000000-0000-4000-8000-000000182022'),
  ('cm',     '00000000-0000-4000-8000-000000182030'),
  ('ct',     '00000000-0000-4000-8000-000000182031'),
  ('co',     '00000000-0000-4000-8000-000000182032'),
  ('stuck',  '00000000-0000-4000-8000-000000182040'),
  ('late',   '00000000-0000-4000-8000-000000182041'),
  ('soon',   '00000000-0000-4000-8000-000000182042'),
  ('done',   '00000000-0000-4000-8000-000000182043'),
  ('other',  '00000000-0000-4000-8000-000000182044'),
  ('own',    '00000000-0000-4000-8000-000000182045');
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
-- This IST month and the one before, as the page asks.
create function pg_temp.m(k text) returns date language sql stable as $$
  select case k
    when 'from' then date_trunc('month', app.today_ist())::date
    when 'to' then (date_trunc('month', app.today_ist()) + interval '1 month - 1 day')::date
    when 'pfrom' then (date_trunc('month', app.today_ist()) - interval '1 month')::date
    else (date_trunc('month', app.today_ist()) - interval '1 day')::date end;
$$;
grant execute on function pg_temp.m(text) to authenticated;

alter table public.projects disable trigger user;
alter table public.project_cycles disable trigger user;
alter table public.project_items disable trigger user;
alter table public.project_item_stage_list disable trigger user;

insert into public.members (id, org_id, full_name, email, role, engagement, status, joined_at) values
  (pg_temp.fx('admin'), pg_temp.fx('org'), 'First Admin 182', null, 'admin', 'permanent', 'active', now()),
  (pg_temp.fx('admin2'), pg_temp.fx('org'), 'Second Admin 182', null, 'admin', 'permanent', 'active', now()),
  (pg_temp.fx('free'), pg_temp.fx('org'), 'Freelancer 182', null, 'staff', 'freelance', 'active', now());
insert into public.clients (id, org_id, name, state, admin_id, activated_at) values
  (pg_temp.fx('mine'),   pg_temp.fx('org'), 'Admin client 182 mine',   'active', pg_temp.fx('admin'),  now()),
  (pg_temp.fx('theirs'), pg_temp.fx('org'), 'Admin client 182 theirs', 'active', pg_temp.fx('admin2'), now()),
  (pg_temp.fx('owners'), pg_temp.fx('org'), 'Admin client 182 owners', 'active', pg_temp.fx('owner'),  now());
insert into public.projects (id, org_id, client_id, name, recurrence, delivery_date, state, created_by) values
  (pg_temp.fx('pm'), pg_temp.fx('org'), pg_temp.fx('mine'),   'Project 182 mine',   'monthly', null, 'in_progress', pg_temp.fx('owner')),
  (pg_temp.fx('pt'), pg_temp.fx('org'), pg_temp.fx('theirs'), 'Project 182 theirs', 'monthly', null, 'in_progress', pg_temp.fx('owner')),
  (pg_temp.fx('po'), pg_temp.fx('org'), pg_temp.fx('owners'), 'Project 182 owners', 'monthly', null, 'in_progress', pg_temp.fx('owner'));
insert into public.project_cycles (id, org_id, project_id, period_start, period_end, label, state, generated_by) values
  (pg_temp.fx('cm'), pg_temp.fx('org'), pg_temp.fx('pm'), pg_temp.m('from'), pg_temp.m('to'), 'Now', 'open', 'manual'),
  (pg_temp.fx('ct'), pg_temp.fx('org'), pg_temp.fx('pt'), pg_temp.m('from'), pg_temp.m('to'), 'Now', 'open', 'manual'),
  (pg_temp.fx('co'), pg_temp.fx('org'), pg_temp.fx('po'), pg_temp.m('from'), pg_temp.m('to'), 'Now', 'open', 'manual');
-- Mine: one stuck (6 days at Edit, dated today), one overdue (dated last month, still open), one due
-- in two days (or at month end), one approved two hours after done. Theirs and the Owner's: one each.
insert into public.project_items (id, org_id, project_id, cycle_id, origin_cycle_id, title, position, state, planned_date, created_at, done_at, done_by, approved_at, approved_by) values
  (pg_temp.fx('stuck'), pg_temp.fx('org'), pg_temp.fx('pm'), pg_temp.fx('cm'), pg_temp.fx('cm'), 'Reel 182 stuck', 'a', 'open', app.today_ist(), pg_temp.ago(20), null, null, null, null),
  (pg_temp.fx('late'),  pg_temp.fx('org'), pg_temp.fx('pm'), pg_temp.fx('cm'), pg_temp.fx('cm'), 'Reel 182 late',  'b', 'open', pg_temp.m('pto'), pg_temp.ago(40), null, null, null, null),
  (pg_temp.fx('soon'),  pg_temp.fx('org'), pg_temp.fx('pm'), pg_temp.fx('cm'), pg_temp.fx('cm'), 'Reel 182 soon',  'c', 'open', least(app.today_ist() + 2, pg_temp.m('to')), pg_temp.ago(1), null, null, null, null),
  (pg_temp.fx('done'),  pg_temp.fx('org'), pg_temp.fx('pm'), pg_temp.fx('cm'), pg_temp.fx('cm'), 'Reel 182 done',  'd', 'approved', app.today_ist(), pg_temp.ago(1), now() - interval '3 hours', pg_temp.fx('admin'), now() - interval '1 hour', pg_temp.fx('admin')),
  (pg_temp.fx('other'), pg_temp.fx('org'), pg_temp.fx('pt'), pg_temp.fx('ct'), pg_temp.fx('ct'), 'Reel 182 theirs', 'a', 'open', app.today_ist(), pg_temp.ago(1), null, null, null, null),
  (pg_temp.fx('own'),   pg_temp.fx('org'), pg_temp.fx('po'), pg_temp.fx('co'), pg_temp.fx('co'), 'Reel 182 owners', 'a', 'open', app.today_ist(), pg_temp.ago(1), null, null, null, null);
insert into public.project_item_stage_list (org_id, project_id, item_id, name, position, done_at, done_by) values
  (pg_temp.fx('org'), pg_temp.fx('pm'), pg_temp.fx('stuck'), 'Shoot', 'a', pg_temp.ago(6), pg_temp.fx('admin')),
  (pg_temp.fx('org'), pg_temp.fx('pm'), pg_temp.fx('stuck'), 'Edit',  'b', null, null);
insert into public.item_reviews (org_id, item_id, decision, reason, reviewer_id, at) values
  (pg_temp.fx('org'), pg_temp.fx('stuck'), 'rejected', 'Recut the ending', pg_temp.fx('owner'), now() - interval '1 minute'),
  (pg_temp.fx('org'), pg_temp.fx('other'), 'rejected', 'Brighter', pg_temp.fx('owner'), now() - interval '1 minute');

-- The Owner's By client read, for comparison.
select pg_temp.as_member('owner');
create temporary table v3 as select * from public.report_client_board_v3(pg_temp.m('from'), pg_temp.m('to'), pg_temp.m('pfrom'), pg_temp.m('pto'));
grant select on v3 to authenticated;
-- The Owner's By Admin card for the first Admin: its board rows and its facts row.
create temporary table v2 as select * from public.report_client_board_v2(pg_temp.m('from'), pg_temp.m('to'), pg_temp.m('pfrom'), pg_temp.m('pto'));
create temporary table f2 as select * from public.report_admin_facts_v2(pg_temp.m('from'), pg_temp.m('to'));
grant select on v2, f2 to authenticated;

-- An Admin: only the clients they run.
select pg_temp.as_member('admin');
create temporary table a1 as select * from public.report_my_client_board(pg_temp.m('from'), pg_temp.m('to'), pg_temp.m('pfrom'), pg_temp.m('pto'));
select pg_temp.as_system();
select is((select count(*)::integer from a1 where client_id in (pg_temp.fx('theirs'), pg_temp.fx('owners'))), 0,
  'Admin: another Admin''s client and the Owner''s client never show');
select is((select count(*)::integer from a1 where client_id <> all (select c.id from public.clients c where c.admin_id = pg_temp.fx('admin'))), 0,
  'Admin: every row is a client the Admin runs');
select is((select count(*)::integer from a1 where client_id = pg_temp.fx('mine') and project_id is null), 1,
  'Admin: their client has its row');
select results_eq(
  $$ select client_id, planned, done, overdue, no_date, held, on_track, done_on_time, overdue_outside,
       oldest_overdue_days, due_next_3_days, prev_planned, prev_done, stuck, stuck_oldest_days,
       stuck_oldest_stage, sent_back
     from a1 where project_id is null order by client_id $$,
  $$ select client_id, planned, done, overdue, no_date, held, on_track, done_on_time, overdue_outside,
       oldest_overdue_days, due_next_3_days, prev_planned, prev_done, stuck, stuck_oldest_days,
       stuck_oldest_stage, sent_back
     from v3 where project_id is null
       and client_id in (select c.id from public.clients c where c.admin_id = pg_temp.fx('admin'))
     order by client_id $$,
  'one truth: the Admin''s rows are the Owner''s By client rows for the same clients');
select results_eq(
  $$ select planned, done, overdue, on_track, overdue_outside, stuck, round(stuck_oldest_days), stuck_oldest_stage, sent_back
     from a1 where client_id = pg_temp.fx('mine') and project_id is null $$,
  $$ values (3, 1, 0, 2, 1, 1, 6::numeric, 'Edit'::text, 1) $$,
  'their client: 3 this month (1 done, 2 on track), 1 overdue from earlier, 1 stuck 6 days at Edit, sent back once');

-- One truth with the Owner's By Admin card for this same Admin (advisor, 10 Dec 2026).
select results_eq(
  $$ select sum(planned)::integer, sum(done)::integer, sum(overdue)::integer, sum(no_date)::integer,
       sum(held)::integer, sum(on_track)::integer, sum(done_on_time)::integer, sum(overdue_outside)::integer,
       sum(prev_planned)::integer, sum(prev_done)::integer, sum(prev_done_on_time)::integer
     from a1 where project_id is null $$,
  $$ select sum(planned)::integer, sum(done)::integer, sum(overdue)::integer, sum(no_date)::integer,
       sum(held)::integer, sum(on_track)::integer, sum(done_on_time)::integer, sum(overdue_outside)::integer,
       sum(prev_planned)::integer, sum(prev_done)::integer, sum(prev_done_on_time)::integer
     from v2 where admin_id = pg_temp.fx('admin') $$,
  'one truth: the Admin''s card totals are the Owner''s By Admin card for that Admin');
select pg_temp.as_member('admin');
select results_eq(
  $$ select sent_back, approve_median_hours, overdue_earlier, due_this_week, oldest_overdue_item_id,
       oldest_overdue_days, next_due_item_id, next_due_date
     from public.report_my_admin_facts(pg_temp.m('from'), pg_temp.m('to'), pg_temp.m('pfrom'), pg_temp.m('pto')) $$,
  $$ select sent_back, approve_median_hours, overdue_earlier, due_this_week, oldest_overdue_item_id,
       oldest_overdue_days, next_due_item_id, next_due_date
     from f2 where admin_id = pg_temp.fx('admin') $$,
  'one truth: the Admin''s facts are the Owner''s By Admin facts for that Admin');
select pg_temp.as_system();

-- By id: their own client with its projects; another Admin's client gives nothing.
select pg_temp.as_member('admin');
select is((select count(*)::integer from public.report_my_client_board(pg_temp.m('from'), pg_temp.m('to'), pg_temp.m('pfrom'), pg_temp.m('pto'), pg_temp.fx('mine')) where project_id is not null), 1,
  'Admin: their client by id carries its project row');
select is((select count(*)::integer from public.report_my_client_board(pg_temp.m('from'), pg_temp.m('to'), pg_temp.m('pfrom'), pg_temp.m('pto'), pg_temp.fx('theirs'))), 0,
  'Admin: another Admin''s client by id gives nothing');

-- The facts row.
select results_eq(
  $$ select sent_back, approve_median_hours, overdue_earlier, oldest_overdue_item_id, oldest_overdue_title,
       next_due_item_id, next_due_date
     from public.report_my_admin_facts(pg_temp.m('from'), pg_temp.m('to'), pg_temp.m('pfrom'), pg_temp.m('pto')) $$,
  $$ values (1, 2.0::numeric, 1, pg_temp.fx('late'), 'Reel 182 late'::text, pg_temp.fx('stuck'), app.today_ist()) $$,
  'Admin facts: sent back once, approved in 2 h, 1 overdue from earlier (the oldest), next due today (the soonest on track)');
select is((select count(*)::integer from public.report_my_admin_facts(pg_temp.m('from'), pg_temp.m('to'), pg_temp.m('pfrom'), pg_temp.m('pto'))), 1,
  'Admin facts: always one row');
select pg_temp.as_system();
create temporary table wd as
  with n as (
    select count(*)::integer as k from generate_series(pg_temp.m('from'), app.today_ist(), interval '1 day') g(d)
    where app.is_working_day(g.d::date) is not false
  ),
  prev as (
    select g.d::date as d, row_number() over (order by g.d) as k
    from generate_series(pg_temp.m('pfrom'), pg_temp.m('pto'), interval '1 day') g(d)
    where app.is_working_day(g.d::date) is not false
  )
  select (select count(*)::integer from generate_series(pg_temp.m('from'), app.today_ist() - 1, interval '1 day') g(d)
            where app.is_working_day(g.d::date) is not false) as gone,
    case when app.today_ist() >= pg_temp.m('to') then pg_temp.m('pto')
      when (select k from n) = 0 then pg_temp.m('pfrom')
      else coalesce((select prev.d from prev where prev.k = (select k from n)), pg_temp.m('pto')) end as sp;
grant select on wd to authenticated;
-- As staging since phase-v75: the caller may not execute app.is_working_day (rolled back at the end).
revoke execute on function app.is_working_day(date) from authenticated;
select pg_temp.as_member('admin');
select ok((select working_days > 0 and working_days_gone = (select gone from wd)
  from public.report_my_admin_facts(pg_temp.m('from'), pg_temp.m('to'), pg_temp.m('pfrom'), pg_temp.m('pto'))),
  'Admin facts: the month''s working days, and those before today, with app.is_working_day revoked from the caller');
select is((select same_point_to from public.report_my_admin_facts(pg_temp.m('from'), pg_temp.m('to'), pg_temp.m('pfrom'), pg_temp.m('pto'))),
  (select sp from wd),
  'Admin facts: the same point last month is its working day N, N = this month''s working days so far');

-- The second Admin: only theirs.
select pg_temp.as_member('admin2');
select results_eq(
  $$ select client_id from public.report_my_client_board(pg_temp.m('from'), pg_temp.m('to'), pg_temp.m('pfrom'), pg_temp.m('pto')) $$,
  $$ values (pg_temp.fx('theirs')) $$,
  'a second Admin: only their own client');
select results_eq(
  $$ select sent_back, oldest_overdue_item_id, next_due_item_id
     from public.report_my_admin_facts(pg_temp.m('from'), pg_temp.m('to'), pg_temp.m('pfrom'), pg_temp.m('pto')) $$,
  $$ values (1, null::uuid, pg_temp.fx('other')) $$,
  'a second Admin''s facts: their own sent back and next due, none of the first Admin''s deliverables');

-- The Owner: allowed, the clients the Owner runs.
select pg_temp.as_member('owner');
select is((select count(*)::integer from public.report_my_client_board(pg_temp.m('from'), pg_temp.m('to'), pg_temp.m('pfrom'), pg_temp.m('pto'))
  where client_id in (pg_temp.fx('mine'), pg_temp.fx('theirs'))), 0,
  'the Owner: allowed, and gets no Admin''s client');
select is((select count(*)::integer from public.report_my_client_board(pg_temp.m('from'), pg_temp.m('to'), pg_temp.m('pfrom'), pg_temp.m('pto'))
  where client_id = pg_temp.fx('owners')), 1,
  'the Owner: the client the Owner runs');
select lives_ok($$ select * from public.report_my_admin_facts(current_date, current_date, current_date, current_date) $$,
  'the Owner: facts allowed');

-- Refused.
select pg_temp.as_member('staff');
select throws_ok($$ select * from public.report_my_client_board(current_date, current_date, current_date, current_date) $$,
  'P0001', null, 'Crew: board refused');
select throws_ok($$ select * from public.report_my_admin_facts(current_date, current_date, current_date, current_date) $$,
  'P0001', null, 'Crew: facts refused');
select pg_temp.as_member('free');
select throws_ok($$ select * from public.report_my_client_board(current_date, current_date, current_date, current_date) $$,
  'P0001', null, 'a freelancer: refused');
select pg_temp.as_member('admin');
select throws_ok($$ select * from public.report_my_client_board(current_date - 400, current_date, current_date, current_date) $$,
  'P0001', null, 'Admin: a period over 366 days is refused');

select pg_temp.as_system();
select ok(not has_function_privilege('anon', 'public.report_my_client_board(date, date, date, date, uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.report_my_client_board(date, date, date, date, uuid)', 'execute'),
  'board: anon and service_role may not call it');
select ok(not has_function_privilege('anon', 'public.report_my_admin_facts(date, date, date, date)', 'execute')
  and not has_function_privilege('service_role', 'public.report_my_admin_facts(date, date, date, date)', 'execute'),
  'facts: anon and service_role may not call it');
select ok(not has_function_privilege('anon', 'app.report_scoped_window(date, date)', 'execute'),
  'the guard: anon may not call it');
select is((select prosecdef from pg_proc where oid = 'public.report_my_client_board(date, date, date, date, uuid)'::regprocedure), true,
  'board: security definer, the guard first and its own org and client filters');
select is((select prosecdef from pg_proc where oid = 'public.report_my_admin_facts(date, date, date, date)'::regprocedure), true,
  'facts: security definer');
select is((select provolatile from pg_proc where oid = 'public.report_my_client_board(date, date, date, date, uuid)'::regprocedure), 's',
  'read only (stable)');

select * from finish();
rollback;
