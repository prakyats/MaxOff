-- The emails the daily limit held back, in Settings → Notifications (migration settings_overview, 23 Dec 2026, "Move it
-- to Settings"; DATA-MODEL §6 "The calm Settings' reads"): public.emails_held_back() is today's and yesterday's (IST), by
-- the limit that held them. The Owner's (settings.manage); an Admin, whose page asks too, gets no row and no refusal; Crew,
-- somebody deactivated and a signed-out caller are refused. Never the day before yesterday's, a sent or failed one, or a push. Neutral names only.
begin;
\ir lib/lock-job-tables.psql
create extension if not exists pgtap with schema extensions;
select plan(19);

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner', '10000000-0000-4000-8000-000000000001'),
  ('admin', '10000000-0000-4000-8000-000000000002'),
  ('staff', '10000000-0000-4000-8000-000000000003'),
  ('gone',  '00000000-0000-4000-8000-000000023701');
insert into fx select 'org', id from public.organizations limit 1;
grant select on fx to authenticated, anon;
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
-- "today member_cap=1 …", as the caller reads it.
create function pg_temp.held() returns text language sql stable as $$
  select coalesce(string_agg(case when yesterday then 'yesterday ' else 'today ' end || cap || '=' || held, ', ' order by yesterday, cap), '')
  from public.emails_held_back();
$$;
-- One delivery, recorded at a moment given from the start of today (IST).
create sequence pg_temp.held_no;
create function pg_temp.delivery(after interval, state text, error text, channel text default 'email') returns void language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into public.notifications (id, org_id, recipient_id, kind, title, created_at)
  values (v_id, pg_temp.fx('org'), pg_temp.fx('staff'), 'end_day_reminder', 'held ' || nextval('pg_temp.held_no'),
          app.ist_day_start(app.today_ist()) + after);
  insert into public.notification_deliveries (notification_id, channel, state, last_error, created_at)
  values (v_id, channel, state, error, app.ist_day_start(app.today_ist()) + after);
end;
$$;

insert into auth.users (id, email) values (pg_temp.fx('gone'), 'gone-237@example.com');
insert into public.members (id, org_id, full_name, email, role, status, joined_at, deactivated_at) values
  (pg_temp.fx('gone'), pg_temp.fx('org'), 'Gone', 'gone-237@example.com', 'admin', 'deactivated', now() - interval '60 days', now());
delete from public.notification_deliveries where channel = 'email' and state = 'skipped_cap';

-- 1. Its shape ----------------------------------------------------------------------------------------------
select has_function('public', 'emails_held_back', array[]::text[], 'emails_held_back() exists');
select is((select prosecdef from pg_proc where oid = 'public.emails_held_back()'::regprocedure), true,
  'security definer: the deliveries themselves have no API access');
select is((select provolatile from pg_proc where oid = 'public.emails_held_back()'::regprocedure), 's', 'a stable read');
select ok(not has_table_privilege('authenticated', 'public.notification_deliveries', 'select'), 'and still have none');
select ok(has_function_privilege('authenticated', 'public.emails_held_back()', 'execute'), 'the API role may call it');
select ok(not has_function_privilege('anon', 'public.emails_held_back()', 'execute'), 'anon may not');

-- 2. The two days, by limit -----------------------------------------------------------------------------------
select pg_temp.as_member('owner');
select is(pg_temp.held(), '', 'nothing held: no row');
select pg_temp.as_system();
select pg_temp.delivery(interval '1 minute', 'skipped_cap', 'member_cap');
select pg_temp.delivery(interval '2 minutes', 'skipped_cap', 'org_cap');
select pg_temp.delivery(interval '3 minutes', 'skipped_cap', 'org_cap');
select pg_temp.as_member('owner');
select is(pg_temp.held(), 'today member_cap=1, today org_cap=2', 'the Owner: today''s, by the limit that held them');
select pg_temp.as_system();
select pg_temp.delivery(interval '-1 minute', 'skipped_cap', 'org_cap');
select pg_temp.delivery(interval '-24 hours', 'skipped_cap', 'member_cap');
select pg_temp.as_member('owner');
select is(pg_temp.held(), 'today member_cap=1, today org_cap=2, yesterday member_cap=1, yesterday org_cap=1',
  'and yesterday''s, from its first minute to its last, India time');
select is((select string_agg(cap || '=' || held, ', ' order by cap) from public.emails_held_back() where not yesterday),
  (select string_agg(cap || '=' || held, ', ' order by cap) from public.emails_held_today()),
  'today''s part is emails_held_today()''s answer, for the app version before');
select is((public.settings_overview()->>'emails_held_today')::integer, 3, 'the Settings line counts today''s alone, never yesterday''s');
select pg_temp.as_system();

-- 3. What never counts -----------------------------------------------------------------------------------------
select pg_temp.delivery(interval '-24 hours -1 minute', 'skipped_cap', 'org_cap');
select pg_temp.delivery(interval '4 minutes', 'sent', null);
select pg_temp.delivery(interval '5 minutes', 'failed', 'not_configured');
select pg_temp.delivery(interval '6 minutes', 'skipped_cap', 'org_cap', 'push');
select pg_temp.delivery(interval '7 minutes', 'skipped_cap', 'something_else');
select pg_temp.as_member('owner');
select is(pg_temp.held(), 'today member_cap=1, today org_cap=2, yesterday member_cap=1, yesterday org_cap=1',
  'never the day before yesterday''s, a sent or failed email, a push, or one held for another reason');

-- 4. Who gets nothing, who is refused --------------------------------------------------------------------------------------------
select pg_temp.as_member('admin');
select is_empty($$ select * from public.emails_held_back() $$, 'an Admin gets no row while some are held, and is not refused');
select ok(not (public.settings_overview() ? 'emails_held_today'), 'and their Settings line has no such number');
select pg_temp.as_member('staff');
select throws_ok($$ select * from public.emails_held_back() $$, 'P0001', 'FORBIDDEN', 'Crew are refused');
select pg_temp.as_member('gone');
select throws_ok($$ select * from public.emails_held_back() $$, 'P0001', 'UNAUTHENTICATED', 'somebody deactivated is refused');
select pg_temp.as_system();
set local role anon;
select throws_ok($$ select * from public.emails_held_back() $$, '42501', null, 'signed out: no such call');
reset role;

-- 5. The function before stays for the version before ----------------------------------------------------------
select has_function('public', 'emails_held_today', array[]::text[], 'emails_held_today() is still there (expand-only)');
select ok(has_function_privilege('authenticated', 'public.emails_held_today()', 'execute'), 'and still answers');

select * from finish();
rollback;
