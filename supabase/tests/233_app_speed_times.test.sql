-- App speed, the times (migration app_speed; owner 2, 3 and 23 Dec 2026): it measures the app, never a
-- person. (1) The table: no column, trigger or privilege that could say who. (2) app_speed_add for each
-- role: an active permanent member adds, everyone else is refused. (3) What is not a time is refused
-- whole. (4) Kept 30 days. Neutral names only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(41);

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner', '10000000-0000-4000-8000-000000000001'),
  ('admin', '10000000-0000-4000-8000-000000000002'),
  ('staff', '10000000-0000-4000-8000-000000000003'),
  ('free',  '00000000-0000-4000-8000-000000233001'),
  ('left',  '00000000-0000-4000-8000-000000233002'),
  ('other', '00000000-0000-4000-8000-000000233003');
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

insert into public.members (id, org_id, full_name, email, role, engagement, status, joined_at, deactivated_at) values
  (pg_temp.fx('free'), pg_temp.fx('org'), 'Speed freelancer 233', null, 'staff', 'freelance', 'active', now(), null);
insert into auth.users (id, email) values (pg_temp.fx('left'), 'speed-left-233@maxoff.local');
insert into public.members (id, org_id, full_name, email, role, engagement, status, joined_at, deactivated_at) values
  (pg_temp.fx('left'), pg_temp.fx('org'), 'Speed left 233', 'speed-left-233@maxoff.local', 'staff', 'permanent', 'deactivated', now(), now());
delete from public.app_speed_times;
create temporary table log_before as select count(*) as n from public.activity_log;

-- 1. The table -------------------------------------------------------------------------------------------
select columns_are('public', 'app_speed_times', array['org_id', 'day', 'version', 'screen', 'answer_ms', 'openings'],
  'a time has a day, a version, a screen and how long it took: no person, phone or clock time');
select ok((select relrowsecurity from pg_class where oid = 'public.app_speed_times'::regclass), 'RLS is on');
select is((select count(*) from pg_policy where polrelid = 'public.app_speed_times'::regclass), 0::bigint,
  'no policy: nobody reads the table itself');
select is((select count(*) from pg_trigger where tgrelid = 'public.app_speed_times'::regclass and not tgisinternal), 0::bigint,
  'no audit trigger: the log would name the member');
select ok(not has_table_privilege('authenticated', 'public.app_speed_times',
  'select, insert, update, delete, truncate, references, trigger'), 'authenticated: no privilege on the table');
select ok(not has_table_privilege('anon', 'public.app_speed_times',
  'select, insert, update, delete, truncate, references, trigger'), 'anon: no privilege on the table');
select pg_temp.as_member('owner');
select throws_ok($$ select * from public.app_speed_times $$, '42501', null, 'the Owner cannot read it either');
select throws_ok($$ delete from public.app_speed_times $$, '42501', null, 'nor delete from it');
select pg_temp.as_member('admin');
select throws_ok($$ select * from public.app_speed_times $$, '42501', null, 'an Admin cannot read it');
select pg_temp.as_member('staff');
select throws_ok($$ insert into public.app_speed_times values
  ((select id from fx where key = 'org'), app.today_ist(), 'v1.0.0', '/tasks', 1, 1) $$, '42501', null,
  'Crew cannot write it themselves');

-- 2. app_speed_add, each role ----------------------------------------------------------------------------
select lives_ok($$ select public.app_speed_add('v4.12.0', '{"/tasks":[210],"/tasks/:id":[180.4]}') $$,
  'Crew''s phone adds its two times');
select pg_temp.as_member('admin');
select lives_ok($$ select public.app_speed_add('v4.12.0', '{"/tasks":[210,210],"/calendar":[0]}') $$,
  'an Admin''s phone adds three');
select pg_temp.as_member('owner');
select lives_ok($$ select public.app_speed_add('v4.12.0', '{"/tasks":[211],"/today":[]}') $$, 'the Owner''s phone adds one');
select pg_temp.as_system();
select results_eq(
  $$ select day, version, screen, answer_ms, openings from public.app_speed_times order by screen, answer_ms $$,
  $$ values (app.today_ist(), 'v4.12.0', '/calendar', 0, 1), (app.today_ist(), 'v4.12.0', '/tasks', 210, 3),
       (app.today_ist(), 'v4.12.0', '/tasks', 211, 1), (app.today_ist(), 'v4.12.0', '/tasks/:id', 180, 1) $$,
  'the same time from two phones is one row, counted: today''s IST date, the version, whole milliseconds');
select is((select count(*) from public.activity_log), (select n from log_before), 'nothing is written in the history');
select is(pg_get_function_result('public.app_speed_add(text, jsonb)'::regprocedure), 'void', 'and nothing is answered');

select pg_temp.as_member('free');
select throws_ok($$ select public.app_speed_add('v4.12.0', '{"/tasks":[210]}') $$, 'P0001', 'UNAUTHENTICATED',
  'a freelancer (no sign-in) is refused');
select pg_temp.as_member('left');
select throws_ok($$ select public.app_speed_add('v4.12.0', '{"/tasks":[210]}') $$, 'P0001', 'UNAUTHENTICATED',
  'someone who has left is refused');
select pg_temp.as_system();
set local role anon;
select throws_ok($$ select public.app_speed_add('v4.12.0', '{"/tasks":[210]}') $$, '42501', null, 'anon is refused');
reset role;
select ok(not has_function_privilege('service_role', 'public.app_speed_add(text, jsonb)', 'execute'), 'no job adds times');

-- 3. Not a time ------------------------------------------------------------------------------------------
select pg_temp.as_member('staff');
select throws_ok(format('select public.app_speed_add(%L, %L)', v, t), 'P0001', 'VALIDATION', why)
from (values
  ('v4.12.0', '[{"/tasks":[210]}]', 'a list'),
  ('v4.12.0', null, 'nothing'),
  ('v4.12.0', '{}', 'no screen'),
  ('v4.12.0', '{"/tasks":[]}', 'a screen with no time'),
  ('v4.12.0', '{"/tasks":210}', 'a time that is not in a list'),
  ('v4.12.0', '{"/tasks":["210"]}', 'words for a time'),
  ('v4.12.0', '{"/tasks":[null]}', 'an empty time'),
  ('v4.12.0', '{"/tasks":[-1]}', 'a time before the tap'),
  ('v4.12.0', '{"/tasks":[120001]}', 'a phone that slept'),
  ('v4.12.0', '{"/tasks/10000000-0000-4000-8000-000000000003":[210]}', 'a screen with a record''s id'),
  ('v4.12.0', '{"/tasks?q=name":[210]}', 'a screen with what was searched for'),
  ('v4.12.0', '{"/tasks":[210],"A name":[210]}', 'one wrong entry among good ones'),
  ('', '{"/tasks":[210]}', 'no version'),
  (repeat('v', 41), '{"/tasks":[210]}', 'a version too long to be one'),
  (E'v4\n12', '{"/tasks":[210]}', 'a version on two lines')) c(v, t, why);
select throws_ok(format('select public.app_speed_add(%L, %L)', 'v4.12.0', jsonb_build_object(
    '/tasks', (select jsonb_agg(n) from generate_series(1, 40) n), '/today', jsonb_build_array(41))),
  'P0001', 'VALIDATION', 'more than a phone holds at once, however they are shared out');
select pg_temp.as_system();
select is((select sum(openings) from public.app_speed_times), 6::bigint, 'a refused list leaves nothing behind');
select pg_temp.as_member('staff');
select lives_ok(format('select public.app_speed_add(%L, %L)', 'v4.12.0', jsonb_build_object(
    '/people', (select jsonb_agg(n) from generate_series(1, 40) n))), 'as many as a phone holds are taken');
select pg_temp.as_system();

-- 4. Kept 30 days ----------------------------------------------------------------------------------------
insert into public.organizations (id, name) values (pg_temp.fx('other'), 'Speed other 233');
insert into public.app_speed_times (org_id, day, version, screen, answer_ms, openings) values
  (pg_temp.fx('org'), app.today_ist() - 29, 'v4.1.0', '/tasks', 300, 1),
  (pg_temp.fx('org'), app.today_ist() - 30, 'v4.1.0', '/tasks', 300, 1),
  (pg_temp.fx('org'), app.today_ist() - 90, 'v4.0.0', '/tasks', 300, 1),
  (pg_temp.fx('other'), app.today_ist() - 90, 'v4.0.0', '/tasks', 300, 1);
select pg_temp.as_member('staff');
select lives_ok($$ select public.app_speed_add('v4.12.0', '{"/today":[150]}') $$, 'the next phone put away');
select pg_temp.as_system();
select results_eq(
  $$ select day from public.app_speed_times where org_id = pg_temp.fx('org') and version <> 'v4.12.0' $$,
  $$ values (app.today_ist() - 29) $$, 'takes away what is older than 30 days, and keeps the 29 days before today');
select is((select count(*) from public.app_speed_times where org_id = pg_temp.fx('other')), 1::bigint,
  'and touches no other organization''s');

select * from finish();
rollback;
