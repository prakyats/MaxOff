-- v5.5, ADR-0020 (DATA-MODEL §8, migration drive_two_google_apps): each Drive connection says which Google app
-- issued it. The second signature of drive_connect_complete for each role and on every path, the first one as a
-- Worker from before this release calls it, an account never moved back to the main app, drive_status, the
-- history, and no token anywhere. Neutral names and example.com addresses only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(47);

create temporary table fx (key text primary key, id uuid);
insert into fx values
  ('owner',  '10000000-0000-4000-8000-000000000001'),
  ('admin',  '10000000-0000-4000-8000-000000000002'),
  ('staff',  '10000000-0000-4000-8000-000000000003'),
  ('gone',   '10000000-0000-4000-8000-000000000004'),
  ('nobody', null);
insert into fx select 'org', id from public.organizations order by created_at limit 1;
grant select on fx to authenticated, service_role;
create function pg_temp.fx(k text) returns uuid language sql stable as $$ select id from fx where key = k; $$;
create function pg_temp.as_member(k text) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claim.sub', coalesce(pg_temp.fx(k)::text, ''), true);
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
create function pg_temp.raised(sql text) returns text language plpgsql as $$
begin
  execute sql;
  return null;
exception when others then
  return sqlerrm;
end;
$$;
-- The sign-in as a Worker of this release reports it, and as one from before it does.
create function pg_temp.connect_sql(sub text, app_name text, refresh text, ends timestamptz default null) returns text language sql as $$
  select format('select public.drive_connect_complete(%L, %L, %L, %L, now() + interval ''1 hour'', '
                'array[''https://www.googleapis.com/auth/drive''], %L, %L, %L::timestamptz)',
                sub || '@example.com', sub, refresh, 'enc-access-' || refresh, 'root-' || sub, app_name, ends);
$$;
create function pg_temp.older_sql(sub text, refresh text) returns text language sql as $$
  select format('select public.drive_connect_complete(%L, %L, %L, %L, now() + interval ''1 hour'', '
                'array[''https://www.googleapis.com/auth/drive.file''], %L)',
                sub || '@example.com', sub, refresh, 'enc-access-' || refresh, 'root-' || sub);
$$;
create function pg_temp.answer(sql text) returns text language plpgsql as $$
declare v text;
begin
  execute sql into v;
  return v;
end;
$$;
grant execute on all functions in schema pg_temp to authenticated;
create function pg_temp.acct() returns public.drive_account language sql stable as $$
  select a from public.drive_account a where a.org_id = pg_temp.fx('org');
$$;
create function pg_temp.last_history() returns jsonb language sql stable as $$
  select jsonb_build_object('action', l.action, 'meta', l.meta) from public.activity_log l
  where l.entity = 'drive_account' and l.entity_id = pg_temp.fx('org') order by l.at desc, l.id desc limit 1;
$$;
select pg_temp.as_system();
delete from public.drive_account where org_id = pg_temp.fx('org');

-- 1. The columns and the rights --------------------------------------------------------------------------------
select col_not_null('public', 'drive_account', 'oauth_app', 'the app is always known');
select col_default_is('public', 'drive_account', 'oauth_app', 'main', 'a connection made before this is the main app''s');
select col_is_null('public', 'drive_account', 'grant_ends_at', 'an access that lasts has no end');
select is((select count(*) from unnest(array['anon', 'service_role']) r, unnest(array[
    'public.drive_connect_complete(text, text, text, text, timestamptz, text[], text)',
    'public.drive_connect_complete(text, text, text, text, timestamptz, text[], text, text, timestamptz)']) f
  where has_function_privilege(r, f, 'execute')), 0::bigint, 'neither signature for anon or the Worker''s key');
select is((select count(*) from unnest(array[
    'public.drive_connect_complete(text, text, text, text, timestamptz, text[], text)',
    'public.drive_connect_complete(text, text, text, text, timestamptz, text[], text, text, timestamptz)',
    'public.drive_status()']) f
  where has_function_privilege('authenticated', f, 'execute')), 3::bigint, 'both signatures and the status: a signed-in session');
select is((select count(*) from unnest(array['anon', 'authenticated']) r
  where has_function_privilege(r,
    'app.drive_connect_store(text, text, text, text, timestamptz, text[], text, text, timestamptz, boolean)', 'execute')),
  0::bigint, 'the shared half is not for a session');

-- 2. Only the Owner ----------------------------------------------------------------------------------------------
select pg_temp.as_member('admin');
select is(pg_temp.raised(pg_temp.connect_sql('sub-a', 'personal', 'enc-a1')), 'FORBIDDEN', 'an Admin can''t connect');
select pg_temp.as_member('staff');
select is(pg_temp.raised(pg_temp.connect_sql('sub-a', 'personal', 'enc-a1')), 'FORBIDDEN', 'Crew can''t connect');
select pg_temp.as_member('gone');
select is(pg_temp.raised(pg_temp.connect_sql('sub-a', 'personal', 'enc-a1')), 'UNAUTHENTICATED', 'nor a deactivated account');
select pg_temp.as_member('nobody');
select is(pg_temp.raised(pg_temp.connect_sql('sub-a', 'personal', 'enc-a1')), 'UNAUTHENTICATED', 'nor nobody');
select pg_temp.as_member('owner');
select is(pg_temp.raised(pg_temp.connect_sql('sub-a', null, 'enc-a1')), 'VALIDATION', 'the app must be named');
select is(pg_temp.raised(pg_temp.connect_sql('sub-a', 'Not an app!', 'enc-a1')), 'VALIDATION', 'and be a name');
select is(pg_temp.raised(pg_temp.connect_sql('sub-a', 'personal', '')), 'VALIDATION', 'an access that can''t be renewed is refused');
select pg_temp.as_system();
select is((select count(*) from public.drive_account where org_id = pg_temp.fx('org')), 0::bigint, 'nothing refused was stored');

-- 3. A Worker from before this release: the main app, exactly as before ---------------------------------------------
select pg_temp.as_member('owner');
select is(pg_temp.answer(pg_temp.older_sql('sub-a', 'enc-a1')), 'connected', 'the first signature still connects');
select is(public.drive_status() ->> 'oauth_app', 'main', 'and what it stores is the main app''s');
select ok(public.drive_status() -> 'grant_ends_at' = 'null'::jsonb, 'with no end');
select pg_temp.as_system();
select is(pg_temp.last_history(), jsonb_build_object('action', 'connected', 'meta', jsonb_build_object('email', 'sub-a@example.com')),
  'its history is what it was: the address only');
update public.drive_account set quota_total_bytes = 1000, quota_used_bytes = 850, quota_alert_level = 80 where org_id = pg_temp.fx('org');

-- 4. The same account moves to the other app ---------------------------------------------------------------------------
select pg_temp.as_member('owner');
select is(pg_temp.answer(pg_temp.connect_sql('sub-a', 'main', 'enc-a2')), 'reconnected', 'the main app again is a reconnect');
select is(pg_temp.answer(pg_temp.connect_sql('sub-a', 'personal', 'enc-a3')), 'reconnected', 'the same account through the other app too');
select is(public.drive_status() ->> 'oauth_app', 'personal', 'the status names the app');
select ok(public.drive_status()::text not like '%enc-%', 'and never carries a token');
select pg_temp.as_system();
select is((pg_temp.acct()).refresh_token_encrypted, 'enc-a3', 'the new access is the one stored');
select is((pg_temp.acct()).scopes, array['https://www.googleapis.com/auth/drive'], 'with what it may do');
select is((pg_temp.acct()).quota_used_bytes, 850::bigint, 'the space already read stays');
select is((pg_temp.acct()).quota_alert_level, 80::smallint, 'and so does the alert already sent');
select is(pg_temp.last_history(), jsonb_build_object('action', 'reconnected', 'meta', jsonb_build_object(
    'email', 'sub-a@example.com', 'app', 'personal', 'scopes', jsonb_build_array('https://www.googleapis.com/auth/drive'))),
  'the history says which app, and what it may do');
select is((select count(*) from public.activity_log l where l.entity = 'drive_account' and l.meta::text like '%enc-%'), 0::bigint,
  'no token in the history');

-- 5. Never back to the main app -------------------------------------------------------------------------------------------
select pg_temp.as_member('owner');
select is(pg_temp.raised(pg_temp.connect_sql('sub-a', 'main', 'enc-a4')), 'INVALID_STATE', 'the same account can''t go back to the main app');
select pg_temp.as_system();
select is((pg_temp.acct()).refresh_token_encrypted, 'enc-a3', 'and nothing of the refused sign-in is kept');
select pg_temp.as_member('owner');
select lives_ok('select public.drive_disconnect()', 'the Owner disconnects');
select is(pg_temp.raised(pg_temp.connect_sql('sub-a', 'main', 'enc-a4')), 'INVALID_STATE', 'not after a disconnect either');
select is(pg_temp.answer(pg_temp.connect_sql('sub-a', 'personal', 'enc-a5')), 'reconnected', 'through its own app it connects again');
select pg_temp.as_system();
set local role service_role;
select ok(public.drive_mark_needs_reconnect(pg_temp.fx('org'), 'enc-a5', 'Token has been expired or revoked.'), 'Google drops the access');
reset role;
select pg_temp.as_member('owner');
select is(public.drive_status() ->> 'state', 'needs_reconnect', 'it needs reconnecting');
select is(public.drive_status() ->> 'oauth_app', 'personal', 'and still names its app');
select is(pg_temp.raised(pg_temp.connect_sql('sub-a', 'main', 'enc-a6')), 'INVALID_STATE', 'the main app can''t take it over then either');

-- 6. Another account may use either app -----------------------------------------------------------------------------------------
select is(pg_temp.answer(pg_temp.connect_sql('sub-b', 'main', 'enc-b1')), 'account_switched', 'another account through the main app');
select pg_temp.as_system();
select is((pg_temp.acct()).oauth_app, 'main', 'is the main app''s');
select is((pg_temp.acct()).quota_total_bytes, null, 'and starts without the other account''s space');

-- 7. When Google says the access ends --------------------------------------------------------------------------------------------
select pg_temp.as_member('owner');
select is(pg_temp.answer(pg_temp.connect_sql('sub-b', 'personal', 'enc-b2', '2026-12-29 10:00+00')), 'reconnected', 'an access that ends');
select is((public.drive_status() ->> 'grant_ends_at')::timestamptz, '2026-12-29 10:00+00'::timestamptz, 'says when');
select is(pg_temp.answer(pg_temp.connect_sql('sub-b', 'personal', 'enc-b3')), 'reconnected', 'connected again, lasting');
select ok(public.drive_status() -> 'grant_ends_at' = 'null'::jsonb, 'no longer says so');

-- 8. After a rollback: the older Worker connects the account it finds, and says the app it used ------------------------------------
select is(pg_temp.answer(pg_temp.older_sql('sub-b', 'enc-b4')), 'reconnected', 'the first signature is never refused');
select is(public.drive_status() ->> 'oauth_app', 'main', 'so the next Worker renews with the app that issued it');
select pg_temp.as_system();
select is((pg_temp.acct()).refresh_token_encrypted, 'enc-b4', 'and the access is that sign-in''s');

select * from finish();
rollback;
