-- App speed, the page's read (migration app_speed; owner 23 Dec 2026, "the answer first"): app_speed(),
-- the Owner's only. (1) Each role. (2) The median since the newest release with 20 openings or more,
-- that release's first day and the median of the one before. (3) The last 14 days, each from 20 openings.
-- (4) 30 days, one organization. (5) Never how often a screen was opened. Neutral names only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner', '10000000-0000-4000-8000-000000000001'),
  ('admin', '10000000-0000-4000-8000-000000000002'),
  ('staff', '10000000-0000-4000-8000-000000000003'),
  ('free',  '00000000-0000-4000-8000-000000234001'),
  ('other', '00000000-0000-4000-8000-000000234002');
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
-- `n` openings of a screen, `ago` days back, one millisecond apart from `ms` up: the median is ms + (n-1)/2.
create function pg_temp.opened(ver text, scr text, ago integer, ms integer, n integer, org text default 'org')
returns void language sql as $$
  insert into public.app_speed_times (org_id, day, version, screen, answer_ms, openings)
  select pg_temp.fx(org), app.today_ist() - ago, ver, scr, ms + i, 1 from generate_series(0, n - 1) i;
$$;
insert into public.members (id, org_id, full_name, email, role, engagement, status, joined_at) values
  (pg_temp.fx('free'), pg_temp.fx('org'), 'Speed freelancer 234', null, 'staff', 'freelance', 'active', now());
insert into public.organizations (id, name) values (pg_temp.fx('other'), 'Speed other 234');
delete from public.app_speed_times;

-- 1. Each role -------------------------------------------------------------------------------------------
select pg_temp.as_member('owner');
select is((select count(*) from public.app_speed()), 0::bigint, 'the Owner, before any phone has sent a time: no rows');
select pg_temp.as_member('admin');
select throws_ok($$ select * from public.app_speed() $$, 'P0001', 'FORBIDDEN', 'an Admin is refused');
select pg_temp.as_member('staff');
select throws_ok($$ select * from public.app_speed() $$, 'P0001', 'FORBIDDEN', 'Crew are refused');
select pg_temp.as_member('free');
select throws_ok($$ select * from public.app_speed() $$, 'P0001', 'FORBIDDEN', 'a freelancer is refused');
select pg_temp.as_system();
set local role anon;
select throws_ok($$ select * from public.app_speed() $$, '42501', null, 'anon is refused');
reset role;
select ok(not has_function_privilege('service_role', 'public.app_speed()', 'execute'), 'and no job reads it');

-- 2. The releases ----------------------------------------------------------------------------------------
-- v4.9.2 from 20 days ago, v4.10.0 from 3 days ago, v4.11.0 today.
select pg_temp.opened('v4.9.2', '/calendar', 20, 281, 29);   -- 295
select pg_temp.opened('v4.10.0', '/calendar', 3, 326, 29);   -- 340
select pg_temp.opened('v4.11.0', '/calendar', 0, 900, 19);   -- one short of 20
select pg_temp.opened('v4.10.0', '/tasks', 2, 200, 20);      -- 209 (the lower of the two in the middle)
select pg_temp.opened('v4.9.2', '/people', 9, 100, 19);
select pg_temp.as_member('owner');
create temporary table w as select * from public.app_speed();
select pg_temp.as_system();
select results_eq($$ select now_ms, since, before_ms from w where screen = '/calendar' $$,
  $$ values (340, app.today_ist() - 3, 295) $$,
  'the newest release with 20 openings, from its first day, beside the one before; 19 openings since today''s are too few');
select results_eq($$ select now_ms, since, before_ms from w where screen = '/tasks' $$,
  $$ values (209, app.today_ist() - 3, null::integer) $$,
  'since that release came out, not since the screen''s own first opening; nothing before to compare with');
select is_empty($$ select * from w where screen = '/people' $$,
  'under 20 openings a screen is not even named: that would tell that somebody opened it');
-- 49 openings since v4.10.0: Tasks' 20 are the fastest, so the 25th is Calendar's fifth (326 + 4). Before it 48:
-- People's 19, so the 24th is Calendar's fifth (281 + 4).
select results_eq($$ select now_ms, since, before_ms from w where screen is null $$,
  $$ values (330, app.today_ist() - 3, 285) $$, 'every screen together, by the same rule');
select is((select count(*) from w), 3::bigint, 'a row a screen, and one for all of them');

select pg_temp.opened('v4.11.0', '/calendar', 0, 700, 1);
select pg_temp.as_member('owner');
select results_eq($$ select now_ms, since, before_ms from public.app_speed() where screen = '/calendar' $$,
  $$ values (908, app.today_ist(), 340) $$, 'the twentieth opening makes today''s release count');
select pg_temp.as_system();

-- Two releases seen first on one day: v4.10.0 is newer than v4.9.9, whatever their letters say.
delete from public.app_speed_times;
select pg_temp.opened('v4.9.9', '/tasks', 1, 100, 21);
select pg_temp.opened('v4.10.0', '/tasks', 1, 300, 21);
select pg_temp.as_member('owner');
select results_eq($$ select now_ms, before_ms from public.app_speed() where screen = '/tasks' $$,
  $$ values (310, 110) $$, 'two on one day: by their number');
select pg_temp.as_system();
-- A phone that kept an old copy open sends for it again: that release is no newer for it.
delete from public.app_speed_times;
select pg_temp.opened('v4.10.0', '/tasks', 6, 300, 21);
select pg_temp.opened('v4.9.9', '/tasks', 1, 100, 21);
select pg_temp.as_member('owner');
select results_eq($$ select now_ms, since, before_ms from public.app_speed() where screen = '/tasks' $$,
  $$ values (310, app.today_ist() - 6, 110) $$, 'the highest number is the newest, whichever was seen last');
select pg_temp.as_system();
-- A test copy's label is no number: by the day alone, and never before a release.
delete from public.app_speed_times;
select pg_temp.opened('staging · 36b4b95', '/tasks', 4, 100, 21);
select pg_temp.opened('staging · 0a1b2c3', '/tasks', 1, 300, 21);
select pg_temp.opened('v99999999999.1.1', '/tasks', 6, 500, 21);
select pg_temp.as_member('owner');
select results_eq($$ select now_ms, before_ms from public.app_speed() where screen = '/tasks' $$,
  $$ values (310, 110) $$, 'labels that are no release number: by their first day');
select pg_temp.as_system();
select pg_temp.opened('v4.9.9', '/tasks', 9, 700, 21);
select pg_temp.as_member('owner');
select results_eq($$ select now_ms, before_ms from public.app_speed() where screen = '/tasks' $$,
  $$ values (710, 310) $$, 'and a release comes before any of them');
select pg_temp.as_system();

-- Too few of everything, even across two releases: the Owner is told nothing, not even that there are some.
delete from public.app_speed_times;
select pg_temp.opened('v4.10.0', '/settings/job-titles', 1, 100, 19);
select pg_temp.opened('v4.11.0', '/tasks', 0, 100, 19);
select pg_temp.as_member('owner');
select is_empty($$ select * from public.app_speed() $$, 'nineteen openings of a release: no row at all');
select pg_temp.as_system();

-- One time opened often weighs as often as it was opened.
delete from public.app_speed_times;
insert into public.app_speed_times values
  (pg_temp.fx('org'), app.today_ist(), 'v4.11.0', '/tasks', 100, 30),
  (pg_temp.fx('org'), app.today_ist(), 'v4.11.0', '/tasks', 900, 10),
  (pg_temp.fx('org'), app.today_ist(), 'v4.11.0', '/tasks', 950, 1);
select pg_temp.as_member('owner');
select is((select now_ms from public.app_speed() where screen = '/tasks'), 100, 'the median counts every opening');
select pg_temp.as_system();

-- 3. The last 14 days ------------------------------------------------------------------------------------
delete from public.app_speed_times;
select pg_temp.opened('v4.10.0', '/calendar', 14, 500, 29);
select pg_temp.opened('v4.10.0', '/calendar', 13, 200, 20);  -- 209
select pg_temp.opened('v4.10.0', '/calendar', 5, 300, 19);   -- one short: one or two phones could be behind it
select pg_temp.opened('v4.10.0', '/calendar', 1, 100, 10);
select pg_temp.opened('v4.11.0', '/calendar', 1, 110, 11);   -- 110, the eleventh of the day's 21
select pg_temp.opened('v4.11.0', '/tasks', 0, 400, 21);      -- 410
select pg_temp.as_member('owner');
create temporary table d as select * from public.app_speed();
select pg_temp.as_system();
select is((select array_length(days, 1) from d where screen = '/calendar'), 14, 'fourteen days');
select is((select days[1] from d where screen = '/calendar'), 209, 'the first is 13 days ago');
select is((select days[9] from d where screen = '/calendar'), null, 'a day with 19 openings has no bar');
select is((select days[13] from d where screen = '/calendar'), 110, 'yesterday, both releases together');
select is((select days[14] from d where screen = '/calendar'), null, 'and nothing today');
select is((select days[14] from d where screen is null), 410, 'every screen together: today''s are the tasks''');
select is((select count(*) from d, unnest(days) x where screen = '/calendar' and x is not null), 2::bigint,
  'nothing of 14 days ago');

-- 4. 30 days, one organization ---------------------------------------------------------------------------
delete from public.app_speed_times;
select pg_temp.opened('v4.1.0', '/tasks', 30, 100, 40);
select pg_temp.opened('v4.2.0', '/tasks', 29, 300, 21);
select pg_temp.opened('v4.3.0', '/tasks', 0, 900, 40, 'other');
select pg_temp.as_member('owner');
select results_eq($$ select now_ms, since, before_ms from public.app_speed() where screen = '/tasks' $$,
  $$ values (310, app.today_ist() - 29, null::integer) $$,
  'today and the 29 days before, and only the caller''s organization');
select is((select count(*) from public.app_speed()), 2::bigint, 'the other organization''s screens are not named');
select pg_temp.as_system();

-- 5. What it says ----------------------------------------------------------------------------------------
select is((select array_agg(a.name order by a.n) from pg_proc p,
    unnest(p.proargnames, p.proargmodes) with ordinality a(name, mode, n)
    where p.oid = 'public.app_speed()'::regprocedure and a.mode = 't'),
  array['screen', 'now_ms', 'since', 'before_ms', 'days'],
  'a screen, its times and their days: never how often it was opened, nothing about who');
select is((select provolatile from pg_proc where oid = 'public.app_speed()'::regprocedure), 's'::"char", 'it only reads');
select is((select prosecdef from pg_proc where oid = 'public.app_speed()'::regprocedure), true,
  'it reads the table nobody may read themselves');
select is((select proconfig from pg_proc where oid = 'public.app_speed()'::regprocedure), array['search_path=""'],
  'with an empty search path');

select * from finish();
rollback;
