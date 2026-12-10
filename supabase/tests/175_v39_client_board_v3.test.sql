-- v3.9 (migration v39_client_board_v3): Client work · By client and the client page's card. Who
-- may call it (the Owner only: an Admin, Crew and a freelancer get FORBIDDEN; anon and service_role
-- have no execute; security DEFINER with its own org filters, stable); one truth with the landing
-- and By Admin (owner rule, 3 Dec 2026: landing total == Σ rows of the page it opens): the client
-- rows' parts add up to report_client_board_v2's, the Active rows with nothing planned are
-- report_landing_work's unplanned_clients, and their stuck add up to its total; per client, the
-- stuck count, oldest wait and stage, sent back in the period; with a client, its project rows add
-- up to its row; another organization's client never shows. Fixtures beside whatever else the
-- database holds, placed relative to now(). Neutral names only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner',  '10000000-0000-4000-8000-000000000001'),
  ('admin',  '10000000-0000-4000-8000-000000000002'),
  ('staff',  '10000000-0000-4000-8000-000000000003'),
  ('free',   '00000000-0000-4000-8000-000000175003'),
  ('empty',  '00000000-0000-4000-8000-000000175010'),
  ('busy',   '00000000-0000-4000-8000-000000175011'),
  ('pa',     '00000000-0000-4000-8000-000000175020'),
  ('pb',     '00000000-0000-4000-8000-000000175021'),
  ('ca',     '00000000-0000-4000-8000-000000175030'),
  ('cb',     '00000000-0000-4000-8000-000000175031'),
  ('red',    '00000000-0000-4000-8000-000000175040'),
  ('amber',  '00000000-0000-4000-8000-000000175041'),
  ('fresh',  '00000000-0000-4000-8000-000000175042'),
  ('undated','00000000-0000-4000-8000-000000175043');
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
  (pg_temp.fx('free'), pg_temp.fx('org'), 'Board freelancer 175', null, 'staff', 'freelance', 'active', now());
insert into public.clients (id, org_id, name, state, admin_id, activated_at) values
  (pg_temp.fx('empty'), pg_temp.fx('org'), 'Board client 175 empty', 'active', pg_temp.fx('admin'), now()),
  (pg_temp.fx('busy'),  pg_temp.fx('org'), 'Board client 175 busy',  'active', pg_temp.fx('admin'), now());
insert into public.projects (id, org_id, client_id, name, recurrence, delivery_date, state, created_by) values
  (pg_temp.fx('pa'), pg_temp.fx('org'), pg_temp.fx('busy'), 'Board project 175 A', 'monthly', null, 'in_progress', pg_temp.fx('owner')),
  (pg_temp.fx('pb'), pg_temp.fx('org'), pg_temp.fx('busy'), 'Board project 175 B', 'one_time', app.today_ist(), 'in_progress', pg_temp.fx('owner'));
insert into public.project_cycles (id, org_id, project_id, period_start, period_end, label, state, generated_by) values
  (pg_temp.fx('ca'), pg_temp.fx('org'), pg_temp.fx('pa'), pg_temp.m('from'), pg_temp.m('to'), 'Now', 'open', 'manual'),
  (pg_temp.fx('cb'), pg_temp.fx('org'), pg_temp.fx('pb'), app.today_ist(), app.today_ist(), 'Now', 'open', 'manual');
-- Project A: three dated today (red waits 6 days at Edit, amber 4, fresh 2); project B: one undated.
insert into public.project_items (id, org_id, project_id, cycle_id, origin_cycle_id, title, position, state, planned_date, created_at) values
  (pg_temp.fx('red'),   pg_temp.fx('org'), pg_temp.fx('pa'), pg_temp.fx('ca'), pg_temp.fx('ca'), 'Reel 175 red',   'a', 'open', app.today_ist(), pg_temp.ago(20)),
  (pg_temp.fx('amber'), pg_temp.fx('org'), pg_temp.fx('pa'), pg_temp.fx('ca'), pg_temp.fx('ca'), 'Reel 175 amber', 'b', 'open', app.today_ist(), pg_temp.ago(20)),
  (pg_temp.fx('fresh'), pg_temp.fx('org'), pg_temp.fx('pa'), pg_temp.fx('ca'), pg_temp.fx('ca'), 'Reel 175 fresh', 'c', 'open', app.today_ist(), pg_temp.ago(20)),
  (pg_temp.fx('undated'), pg_temp.fx('org'), pg_temp.fx('pb'), pg_temp.fx('cb'), pg_temp.fx('cb'), 'Film 175', 'a', 'open', null, pg_temp.ago(1));
insert into public.project_item_stage_list (org_id, project_id, item_id, name, position, done_at, done_by) values
  (pg_temp.fx('org'), pg_temp.fx('pa'), pg_temp.fx('red'),   'Shoot', 'a', pg_temp.ago(6), pg_temp.fx('admin')),
  (pg_temp.fx('org'), pg_temp.fx('pa'), pg_temp.fx('red'),   'Edit',  'b', null, null),
  (pg_temp.fx('org'), pg_temp.fx('pa'), pg_temp.fx('amber'), 'Shoot', 'a', pg_temp.ago(4), pg_temp.fx('admin')),
  (pg_temp.fx('org'), pg_temp.fx('pa'), pg_temp.fx('amber'), 'Review',  'b', null, null),
  (pg_temp.fx('org'), pg_temp.fx('pa'), pg_temp.fx('fresh'), 'Shoot', 'a', pg_temp.ago(2), pg_temp.fx('admin')),
  (pg_temp.fx('org'), pg_temp.fx('pa'), pg_temp.fx('fresh'), 'Edit',  'b', null, null);
insert into public.item_reviews (org_id, item_id, decision, reason, reviewer_id, at) values
  (pg_temp.fx('org'), pg_temp.fx('red'), 'rejected', 'Recut the ending', pg_temp.fx('owner'), now() - interval '1 minute'),
  (pg_temp.fx('org'), pg_temp.fx('amber'), 'rejected', 'Brighter', pg_temp.fx('owner'), now() - interval '1 minute');

select pg_temp.as_member('owner');
create temporary table v3 as select * from public.report_client_board_v3(pg_temp.m('from'), pg_temp.m('to'), pg_temp.m('pfrom'), pg_temp.m('pto'));

-- One truth with By Admin's read and the landing.
select results_eq(
  $$ select sum(planned)::integer, sum(done)::integer, sum(overdue)::integer, sum(no_date)::integer,
       sum(held)::integer, sum(on_track)::integer, sum(done_on_time)::integer, sum(overdue_outside)::integer
     from v3 where project_id is null $$,
  $$ select sum(planned)::integer, sum(done)::integer, sum(overdue)::integer, sum(no_date)::integer,
       sum(held)::integer, sum(on_track)::integer, sum(done_on_time)::integer, sum(overdue_outside)::integer
     from public.report_client_board_v2(pg_temp.m('from'), pg_temp.m('to'), pg_temp.m('pfrom'), pg_temp.m('pto')) $$,
  'the client rows add up to report_client_board_v2''s (the landing''s ring and By Admin''s tiles)');
select is((select count(*)::integer from v3 where project_id is null and active and planned = 0),
  (select unplanned_clients from public.report_landing_work()),
  'the Active rows with nothing planned are the landing''s "clients with nothing planned"');
select is((select sum(stuck)::integer from v3 where project_id is null),
  (select total from public.report_landing_work()),
  'the rows'' stuck add up to the landing''s "stuck over 3 days"');
select is((select count(*)::integer from v3 where project_id is not null), 0,
  'without a client: no project rows');

-- Per client.
select results_eq(
  $$ select active, planned, no_date, stuck, round(stuck_oldest_days), stuck_oldest_stage, sent_back
     from v3 where client_id = pg_temp.fx('busy') and project_id is null $$,
  $$ values (true, 4, 1, 2, 6::numeric, 'Edit', 2) $$,
  'the busy client: 4 planned (1 undated), 2 stuck (oldest 6 days at Edit), sent back twice');
select results_eq(
  $$ select active, planned, stuck, sent_back from v3 where client_id = pg_temp.fx('empty') $$,
  $$ values (true, 0, 0, 0) $$,
  'an Active client with nothing planned has its row');

-- The client page: one read, the client and its projects.
create temporary table one as select * from public.report_client_board_v3(pg_temp.m('from'), pg_temp.m('to'), pg_temp.m('pfrom'), pg_temp.m('pto'), pg_temp.fx('busy'));
select is((select count(*)::integer from one where project_id is null), 1, 'one client row');
select results_eq(
  $$ select project_name, recurrence, planned, no_date from one where project_id is not null order by project_name $$,
  $$ values ('Board project 175 A'::text, 'monthly'::text, 3, 0), ('Board project 175 B'::text, 'one_time'::text, 1, 1) $$,
  'one row per project, with its recurrence and parts');
select results_eq(
  $$ select sum(planned)::integer, sum(done)::integer, sum(overdue)::integer, sum(no_date)::integer,
       sum(held)::integer, sum(on_track)::integer from one where project_id is not null $$,
  $$ select planned, done, overdue, no_date, held, on_track from one where project_id is null $$,
  'the project rows add up to the client''s row');
select results_eq(
  $$ select planned, stuck, sent_back from one where project_id is null $$,
  $$ select planned, stuck, sent_back from v3 where client_id = pg_temp.fx('busy') and project_id is null $$,
  'the client page''s row is the By client row');

-- Another organization's client never shows.
select pg_temp.as_system();
insert into public.organizations (id, name) values ('00000000-0000-4000-8000-000000175900', 'Other org 175');
alter table public.clients disable trigger user;
insert into public.clients (id, org_id, name, state, activated_at)
  values ('00000000-0000-4000-8000-000000175901', '00000000-0000-4000-8000-000000175900', 'Other org client 175', 'active', now());
select pg_temp.as_member('owner');
select is((select count(*)::integer from public.report_client_board_v3(pg_temp.m('from'), pg_temp.m('to'), pg_temp.m('pfrom'), pg_temp.m('pto'))
  where client_id = '00000000-0000-4000-8000-000000175901'), 0, 'another organization''s client never shows');
select is((select count(*)::integer from public.report_client_board_v3(pg_temp.m('from'), pg_temp.m('to'), pg_temp.m('pfrom'), pg_temp.m('pto'),
  '00000000-0000-4000-8000-000000175901')), 0, 'nor when asked for by id');

select pg_temp.as_member('admin');
select throws_ok($$ select * from public.report_client_board_v3(current_date, current_date, current_date, current_date) $$,
  'P0001', null, 'Admin: refused');
select pg_temp.as_member('staff');
select throws_ok($$ select * from public.report_client_board_v3(current_date, current_date, current_date, current_date) $$,
  'P0001', null, 'Crew: refused');
select pg_temp.as_member('free');
select throws_ok($$ select * from public.report_client_board_v3(current_date, current_date, current_date, current_date) $$,
  'P0001', null, 'a freelancer: refused');
select pg_temp.as_system();
select ok(not has_function_privilege('anon', 'public.report_client_board_v3(date, date, date, date, uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.report_client_board_v3(date, date, date, date, uuid)', 'execute'),
  'anon and service_role may not call it');
select is((select provolatile from pg_proc where oid = 'public.report_client_board_v3(date, date, date, date, uuid)'::regprocedure), 's',
  'read only (stable)');
select is((select prosecdef from pg_proc where oid = 'public.report_client_board_v3(date, date, date, date, uuid)'::regprocedure), true,
  'security definer, the guard first and its own org filters');

select * from finish();
rollback;
