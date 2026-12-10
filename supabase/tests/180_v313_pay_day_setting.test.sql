-- v3.13 pay-day reminder, the setting (migration v313_pay_day_reminder): org_settings.expense_pay_day,
-- default 1, 1..28, edited by the Owner (settings.manage, the existing org_settings_update policy) and
-- refused to every other role; audited; the notification kind in-app and push, never email; the job's
-- functions executable by service_role only. Run with app.is_working_day revoked from authenticated, as
-- v75_definer_grants leaves it: nothing here relies on it. The seed's members; neutral names.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner', '10000000-0000-4000-8000-000000000001'),
  ('admin', '10000000-0000-4000-8000-000000000002'),
  ('staff', '10000000-0000-4000-8000-000000000003');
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
create function pg_temp.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end;
$$;
create function pg_temp.as_system() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end;
$$;
-- An UPDATE as the current role, answering how many rows RLS let it touch.
create function pg_temp.set_pay_day(d integer) returns bigint language plpgsql as $$
declare n bigint;
begin
  update public.org_settings set expense_pay_day = d where org_id = pg_temp.fx('org');
  get diagnostics n = row_count;
  return n;
end;
$$;

-- As v75_definer_grants leaves production: nothing here may depend on it.
revoke execute on function app.is_working_day(date) from authenticated;

-- 1. The column ----------------------------------------------------------------------------------------------
select col_default_is('public', 'org_settings', 'expense_pay_day', '1', 'the pay day defaults to the 1st');
select col_not_null('public', 'org_settings', 'expense_pay_day', 'the pay day is never empty');
select throws_ok($$update public.org_settings set expense_pay_day = 0$$, '23514', null, 'the pay day is 1 or later');
select throws_ok($$update public.org_settings set expense_pay_day = 29$$, '23514', null, 'the pay day is 28 or earlier');

-- 2. Who edits it ------------------------------------------------------------------------------------------
delete from public.activity_log where entity = 'org_settings';
update public.org_settings set expense_pay_day = 1 where org_id = pg_temp.fx('org');
select pg_temp.as_member('owner');
select is(pg_temp.set_pay_day(10), 1::bigint, 'the Owner (settings.manage) sets the pay day');
select is((select expense_pay_day from public.org_settings), 10::smallint, 'and reads it back');
select pg_temp.as_member('admin');
select is(pg_temp.set_pay_day(5), 0::bigint, 'an Admin''s update matches no row (RLS)');
select pg_temp.as_member('staff');
select is(pg_temp.set_pay_day(5), 0::bigint, 'a Crew member''s update matches no row (RLS)');
select pg_temp.as_anon();
select throws_ok($$update public.org_settings set expense_pay_day = 5$$, '42501', null, 'a signed-out caller is refused');
select pg_temp.as_system();
select is((select expense_pay_day from public.org_settings where org_id = pg_temp.fx('org')), 10::smallint,
  'nobody but the Owner changed it');
select is(
  (select diff from public.activity_log where entity = 'org_settings' and action = 'update'
     and entity_id = pg_temp.fx('org') and actor_id = pg_temp.fx('owner') order by id desc limit 1),
  '{"old": {"expense_pay_day": 1}, "new": {"expense_pay_day": 10}}'::jsonb,
  'the Owner''s change is audited');

-- 3. The kind and the job's functions ----------------------------------------------------------------------
select is((select (actionable, always_email, in_app)::text from public.notification_kinds where kind = 'expense_pay_day'),
  '(f,f,t)', 'expense_pay_day: in-app and push, never email');
select ok(not has_function_privilege('authenticated', 'app.expense_pay_day_reminder(timestamptz)', 'execute'),
  'a signed-in member cannot run the job');
select ok(not has_function_privilege('anon', 'app.expense_pay_day_reminder(timestamptz)', 'execute'),
  'anon cannot run the job');
select ok(not has_function_privilege('authenticated', 'app.expense_pay_day_due(uuid, date)', 'execute'),
  'a signed-in member cannot call the due-day helper');
select ok(has_function_privilege('service_role', 'app.expense_pay_day_reminder(timestamptz)', 'execute'),
  'service_role runs the job');

select * from finish();
rollback;
