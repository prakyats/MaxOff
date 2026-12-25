-- App speed on laptops (migration app_speed_laptops; owner 24 Dec 2026): as the phones, counted apart. (1) The table: no
-- column, trigger or privilege that could say who. (2) app_speed_add_laptop for each role, and what is no time. (3)
-- app_speed_devices for each role: the phones' figures and the laptops', by the same rules and never mixed. (4) Kept 30
-- days, one organization. Neutral names only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(39);

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner', '10000000-0000-4000-8000-000000000001'),
  ('admin', '10000000-0000-4000-8000-000000000002'),
  ('staff', '10000000-0000-4000-8000-000000000003'),
  ('free',  '00000000-0000-4000-8000-000000260001'),
  ('left',  '00000000-0000-4000-8000-000000260002'),
  ('other', '00000000-0000-4000-8000-000000260003');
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
  (pg_temp.fx('free'), pg_temp.fx('org'), 'Speed freelancer 260', null, 'staff', 'freelance', 'active', now(), null);
insert into auth.users (id, email) values (pg_temp.fx('left'), 'speed-left-260@maxoff.local');
insert into public.members (id, org_id, full_name, email, role, engagement, status, joined_at, deactivated_at) values
  (pg_temp.fx('left'), pg_temp.fx('org'), 'Speed left 260', 'speed-left-260@maxoff.local', 'staff', 'permanent', 'deactivated', now(), now());
-- `n` openings of a screen, `ago` days back, one millisecond apart from `ms` up: the median is ms + (n-1)/2.
create function pg_temp.opened(laptops boolean, ver text, scr text, ago integer, ms integer, n integer, org text default 'org')
returns void language plpgsql as $$
begin
  execute format('insert into public.%I (org_id, day, version, screen, answer_ms, openings)
    select $1, app.today_ist() - $2, $3, $4, $5 + i, 1 from generate_series(0, $6 - 1) i',
    case when laptops then 'app_speed_laptop_times' else 'app_speed_times' end)
  using pg_temp.fx(org), ago, ver, scr, ms, n;
end;
$$;
insert into public.organizations (id, name) values (pg_temp.fx('other'), 'Speed other 260');
delete from public.app_speed_times;
delete from public.app_speed_laptop_times;
create temporary table log_before as select count(*) as n from public.activity_log;

-- 1. The table -------------------------------------------------------------------------------------------
select columns_are('public', 'app_speed_laptop_times', array['org_id', 'day', 'version', 'screen', 'answer_ms', 'openings'],
  'a time has a day, a version, a screen and how long it took: no person, laptop or clock time');
select ok((select relrowsecurity from pg_class where oid = 'public.app_speed_laptop_times'::regclass), 'RLS is on');
select is((select count(*) from pg_policy where polrelid = 'public.app_speed_laptop_times'::regclass), 0::bigint,
  'no policy: nobody reads the table itself');
select is((select count(*) from pg_trigger where tgrelid = 'public.app_speed_laptop_times'::regclass and not tgisinternal), 0::bigint,
  'no audit trigger: the log would name the member');
select ok(not has_table_privilege('authenticated', 'public.app_speed_laptop_times',
  'select, insert, update, delete, truncate, references, trigger'), 'authenticated: no privilege on the table');
select ok(not has_table_privilege('anon', 'public.app_speed_laptop_times',
  'select, insert, update, delete, truncate, references, trigger'), 'anon: no privilege on the table');
select pg_temp.as_member('owner');
select throws_ok($$ select * from public.app_speed_laptop_times $$, '42501', null, 'the Owner cannot read it either');
select pg_temp.as_member('admin');
select throws_ok($$ select * from public.app_speed_laptop_times $$, '42501', null, 'nor an Admin');
select pg_temp.as_member('staff');
select throws_ok($$ insert into public.app_speed_laptop_times values
  ((select id from fx where key = 'org'), app.today_ist(), 'v1.0.0', '/tasks', 1, 1) $$, '42501', null,
  'and Crew cannot write it themselves');

-- 2. app_speed_add_laptop, each role ---------------------------------------------------------------------
select lives_ok($$ select public.app_speed_add_laptop('v4.28.0', '{"/tasks":[110],"/tasks/:id":[95.4]}') $$,
  'Crew''s laptop adds its two times');
select pg_temp.as_member('admin');
select lives_ok($$ select public.app_speed_add_laptop('v4.28.0', '{"/tasks":[110,110]}') $$, 'an Admin''s laptop adds two');
select pg_temp.as_member('owner');
select lives_ok($$ select public.app_speed_add_laptop('v4.28.0', '{"/tasks":[111],"/today":[]}') $$, 'the Owner''s adds one');
select pg_temp.as_system();
select results_eq(
  $$ select day, version, screen, answer_ms, openings from public.app_speed_laptop_times order by screen, answer_ms $$,
  $$ values (app.today_ist(), 'v4.28.0', '/tasks', 110, 3), (app.today_ist(), 'v4.28.0', '/tasks', 111, 1),
       (app.today_ist(), 'v4.28.0', '/tasks/:id', 95, 1) $$,
  'the same time from two laptops is one row, counted');
select is((select count(*) from public.app_speed_times), 0::bigint, 'and none of it is among the phones');
select is((select count(*) from public.activity_log), (select n from log_before), 'nothing is written in the history');
select is(pg_get_function_result('public.app_speed_add_laptop(text, jsonb)'::regprocedure), 'void', 'and nothing is answered');
select pg_temp.as_member('free');
select throws_ok($$ select public.app_speed_add_laptop('v4.28.0', '{"/tasks":[110]}') $$, 'P0001', 'UNAUTHENTICATED',
  'a freelancer (no sign-in) is refused');
select pg_temp.as_member('left');
select throws_ok($$ select public.app_speed_add_laptop('v4.28.0', '{"/tasks":[110]}') $$, 'P0001', 'UNAUTHENTICATED',
  'someone who has left is refused');
select pg_temp.as_system();
set local role anon;
select throws_ok($$ select public.app_speed_add_laptop('v4.28.0', '{"/tasks":[110]}') $$, '42501', null, 'anon is refused');
reset role;
select ok(not has_function_privilege('service_role', 'public.app_speed_add_laptop(text, jsonb)', 'execute'), 'no job adds times');
select ok(not has_function_privilege('authenticated', 'app.app_speed_counted(text, jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'app.app_speed_of(uuid, boolean)', 'execute')
  and not has_function_privilege('anon', 'app.app_speed_of(uuid, boolean)', 'execute'),
  'the two helpers are for these functions alone');
select pg_temp.as_member('staff');
select throws_ok(format('select public.app_speed_add_laptop(%L, %L)', v, t), 'P0001', 'VALIDATION', why)
from (values
  ('v4.28.0', '{}', 'no screen'),
  ('v4.28.0', '{"/tasks":["110"]}', 'words for a time'),
  ('v4.28.0', '{"/tasks/10000000-0000-4000-8000-000000000003":[110]}', 'a screen with a record''s id'),
  ('v4.28.0', '{"/tasks":[110],"A name":[110]}', 'one wrong entry among good ones'),
  (repeat('v', 41), '{"/tasks":[110]}', 'a version too long to be one')) c(v, t, why);
select throws_ok(format('select public.app_speed_add_laptop(%L, %L)', 'v4.28.0', jsonb_build_object(
    '/tasks', (select jsonb_agg(n) from generate_series(1, 41) n))), 'P0001', 'VALIDATION', 'more than one device holds at once');
select pg_temp.as_system();

-- 3. app_speed_devices -----------------------------------------------------------------------------------
delete from public.app_speed_laptop_times;
select pg_temp.as_member('owner');
select is_empty($$ select * from public.app_speed_devices() $$, 'the Owner, before any device has sent a time: no rows');
select pg_temp.as_member('admin');
select throws_ok($$ select * from public.app_speed_devices() $$, 'P0001', 'FORBIDDEN', 'an Admin is refused');
select pg_temp.as_member('staff');
select throws_ok($$ select * from public.app_speed_devices() $$, 'P0001', 'FORBIDDEN', 'Crew are refused');
select pg_temp.as_system();
set local role anon;
select throws_ok($$ select * from public.app_speed_devices() $$, '42501', null, 'anon is refused');
reset role;
select ok(not has_function_privilege('service_role', 'public.app_speed_devices()', 'execute'), 'and no job reads it');

-- Calendar on both; Tasks nineteen on phones and nineteen on laptops: together 38, but they are never together.
select pg_temp.opened(false, 'v4.28.0', '/calendar', 0, 330, 21);  -- 340
select pg_temp.opened(true, 'v4.27.0', '/calendar', 3, 190, 21);   -- 200
select pg_temp.opened(true, 'v4.28.0', '/calendar', 0, 170, 21);   -- 180
select pg_temp.opened(false, 'v4.28.0', '/tasks', 0, 200, 19);
select pg_temp.opened(true, 'v4.28.0', '/tasks', 0, 100, 19);
select pg_temp.as_member('owner');
create temporary table g as select * from public.app_speed_devices();
create temporary table phones as select * from public.app_speed_recent();
select pg_temp.as_system();
select results_eq($$ select laptop, now_ms, since, before_ms from g where screen = '/calendar' order by laptop $$,
  $$ values (false, 340, app.today_ist(), null::integer), (true, 180, app.today_ist(), 200) $$,
  'each its own time and its own release before');
select is_empty($$ select * from g where screen = '/tasks' $$, 'nineteen and nineteen are never thirty-eight');
select results_eq($$ select screen, now_ms, since, before_ms, days from g where not laptop order by screen $$,
  $$ select screen, now_ms, since, before_ms, days from phones order by screen $$,
  'the phones'' rows are what app_speed_recent says, which the version before still reads');
select is((select days[14] from g where laptop and screen = '/calendar'), 180, 'the laptops'' days are their own');
-- The last 7 days together, for laptops too.
delete from public.app_speed_laptop_times;
select pg_temp.opened(true, 'v4.2' || i || '.0', '/people', i, 150, 7) from generate_series(4, 6) i;
select pg_temp.as_member('owner');
select results_eq($$ select now_ms, since, before_ms from public.app_speed_devices() where laptop and screen = '/people' $$,
  $$ values (153, null::date, null::integer) $$, 'no release with twenty of its own: the last 7 days together');
select pg_temp.as_system();

-- 4. 30 days, one organization -----------------------------------------------------------------------------
delete from public.app_speed_laptop_times;
delete from public.app_speed_times;
select pg_temp.opened(true, 'v4.1.0', '/tasks', 30, 100, 2);
select pg_temp.opened(true, 'v4.1.0', '/tasks', 29, 100, 2);
select pg_temp.opened(false, 'v4.1.0', '/tasks', 30, 100, 2);
select pg_temp.opened(true, 'v4.1.0', '/tasks', 0, 100, 40, 'other');
select pg_temp.as_member('owner');
select is_empty($$ select * from public.app_speed_devices() $$, 'another organization''s laptops are not the caller''s');
select public.app_speed_add('v4.28.0', '{"/today":[200]}');
select pg_temp.as_system();
select is((select array_agg(distinct day order by day) from public.app_speed_laptop_times where org_id = pg_temp.fx('org')),
  array[app.today_ist() - 29], 'a phone''s sending clears the laptops'' 31st day too');

select * from finish();
rollback;
