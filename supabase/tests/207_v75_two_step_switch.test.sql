-- v7.5 (migrations v75_two_step_switch, v75_two_step_own; ADR-0019, WORKFLOWS §1c): two-step sign-in, off by
-- default, each person's own choice in every role, linked to nobody else's. (1) nobody writes it but its functions,
-- with a code entered just now; (2) the one rule: who owes a code, for each kind of sign-in; (3) the choice, every
-- path for every role; (4) nobody else's is touched; (5) the functions the version before still calls; (6) what a
-- sign-in is told about itself; (7) a new role, a new person, and who reads what; (8) the Owner resets somebody's
-- lost phone, whether it is on or off; (9) the Owner's own written way back in; (10) off for everybody, for
-- a version without the code's screen. Neutral names only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(189);

create temporary table fx (key text primary key, id uuid);
insert into fx values
  ('owner',  '10000000-0000-4000-8000-000000000001'),
  ('admin',  '10000000-0000-4000-8000-000000000002'),
  ('staff',  '10000000-0000-4000-8000-000000000003'),
  ('admin2', '20000000-0000-4000-8000-000000000002'),
  ('nobody', '70000000-0000-4000-8000-000000020701'),
  ('live',   '70000000-0000-4000-8000-000000020702'),
  ('gone',   '70000000-0000-4000-8000-000000020703'),
  ('laptop', '70000000-0000-4000-8000-000000020704');
insert into fx select 'org', org_id from public.members where id = '10000000-0000-4000-8000-000000000001';
grant select on fx to authenticated, anon;
create function pg_temp.fx(k text) returns uuid language sql stable as $$ select id from fx where key = k; $$;

-- A person with a session: when it signed in, whether and when it entered a code, and the session's id.
create function pg_temp.as_member(k text, signed_in timestamptz default now(), code_at timestamptz default null, session_key text default null)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', pg_temp.fx(k)::text, true);
  perform set_config('request.jwt.claims', jsonb_strip_nulls(jsonb_build_object(
    'sub', pg_temp.fx(k), 'role', 'authenticated', 'session_id', pg_temp.fx(session_key),
    'aal', case when code_at is null then 'aal1' else 'aal2' end,
    'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', floor(extract(epoch from signed_in))::bigint))
      || case when code_at is null then '[]'::jsonb
              else jsonb_build_array(jsonb_build_object('method', 'totp', 'timestamp', floor(extract(epoch from code_at))::bigint)) end))::text, true);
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
declare
  v_detail text;
begin
  execute sql;
  return null;
exception when others then
  get stacked diagnostics v_detail = pg_exception_detail;
  return sqlerrm;
end;
$$;
grant execute on function pg_temp.fx(text), pg_temp.raised(text) to authenticated, anon;
create function pg_temp.since(k text default 'owner') returns timestamptz language sql stable security definer as $$
  select second_step_since from public.members where id = pg_temp.fx(k); $$;
-- Turned by hand, for what comes after: as if the Owner, an Admin and a Crew member had each chosen it.
create function pg_temp.turn(since timestamptz) returns void language sql as $$
  update public.members set second_step_since = since where id in (pg_temp.fx('owner'), pg_temp.fx('admin'), pg_temp.fx('staff')); $$;
-- Who is asked for a code, by name.
create function pg_temp.asked() returns text language sql stable security definer as $$
  select string_agg(coalesce((select f.key from pg_temp.fx f where f.id = m.id), '?'), ', ' order by m.id)
  from public.members m where m.org_id = pg_temp.fx('org') and m.second_step_since is not null; $$;
-- What somebody has: sessions, refresh tokens, authenticator apps.
create function pg_temp.has(k text) returns text language sql stable security definer as $$
  select format('%s sessions, %s tokens, %s apps', (select count(*) from auth.sessions where user_id = pg_temp.fx(k)),
    (select count(*) from auth.refresh_tokens where user_id = pg_temp.fx(k)::text),
    (select count(*) from auth.mfa_factors where user_id = pg_temp.fx(k))); $$;
-- Their history since this test began, the oldest first: what, by whom.
create function pg_temp.history(k text) returns text language sql stable security definer as $$
  select string_agg(l.action || ' by ' || coalesce((select f.key from pg_temp.fx f where f.id = l.actor_id), 'nobody'), ', ' order by l.id)
  from public.activity_log l where l.entity = 'members' and l.entity_id = pg_temp.fx(k) and l.at = now(); $$;
create function pg_temp.app_code(k text, state auth.factor_status default 'verified') returns void language sql as $$
  insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
  values (gen_random_uuid(), pg_temp.fx(k), 'MaxOff ' || state, 'totp', state, now(), now(), 'x'); $$;

-- 1. Off by default, and nobody writes it by hand ------------------------------------------------------------
select is((select count(*) from public.members where second_step_since is not null or signed_out_at is not null), 0::bigint, 'off by default, for everybody');
select is((select count(column_default) from information_schema.columns
           where table_schema = 'public' and table_name = 'members' and column_name in ('second_step_since', 'signed_out_at')), 0::bigint,
  'and for a new person');
select pg_temp.as_member('owner', now(), now());
select matches(pg_temp.raised($$ update public.members set second_step_since = now() $$), 'permission denied',
  'the Owner does not write it by hand');
select matches(pg_temp.raised($$ update public.members set signed_out_at = null $$), 'permission denied', 'nor who is signed out');
select pg_temp.as_system();

-- 2. The rule, for each kind of sign-in ------------------------------------------------------
select pg_temp.as_member('owner', '2026-12-01 10:00+05:30');
reset role;
select is(app.signed_in_at(), '2026-12-01 10:00+05:30'::timestamptz, 'when the session signed in');
select is(app.signed_in_at('totp'), null, 'no code yet');
select pg_temp.as_member('owner', '2026-12-01 10:00+05:30', '2026-12-01 10:01+05:30');
reset role;
select is(app.signed_in_at('totp'), '2026-12-01 10:01+05:30'::timestamptz, 'when it entered one');
select pg_temp.as_system();
select is(app.signed_in_at(), null, 'no caller: nothing');
select set_config('request.jwt.claims', '{"sub":"x","amr":["pwd"]}', true);
select is(app.signed_in_at(), null, 'a token that does not say when: nothing');
select set_config('request.jwt.claims', '{"sub":"x","amr":"pwd"}', true);
select is(app.signed_in_at(), null, 'nor one that says it another way');

create function pg_temp.owed(signed_in timestamptz, code_at timestamptz, since timestamptz) returns boolean language plpgsql as $$
begin
  perform pg_temp.as_member('owner', signed_in, code_at);
  reset role;
  return app.sign_in_owed(since);
end;
$$;
select is(pg_temp.owed(now(), null, null), false, 'off: nothing is owed');
select is(pg_temp.owed(now(), null, now() - interval '1 day'), true, 'on, signed in since with a password: the code is owed');
select is(pg_temp.owed(now() - interval '2 days', null, now() - interval '1 day'), false, 'signed in before it was turned on: carries on');
select is(pg_temp.owed(date_trunc('second', now()) + interval '900 milliseconds', null, date_trunc('second', now())), true,
  'signed in within the second it was turned on, which is all a token says: owed');
select is(pg_temp.owed(now(), now(), now() - interval '1 day'), false, 'with the code: nothing owed');
select is(pg_temp.owed(now(), now() - interval '20 days', now() - interval '1 day'), false, 'whenever it was entered');
select set_config('request.jwt.claims', '{"sub":"x","role":"authenticated","aal":"aal1"}', true);
select is(app.sign_in_owed(now() - interval '1 day'), true, 'a token that does not say when it signed in: asked');
select is(app.sign_in_owed(null), false, 'and not while it is off');
select is(app.session_counts(null, now() - interval '1 day'), false, 'after a reset it is over: it may be from before');
select is(app.session_counts(null, null), true, 'and it counts while there is neither');
-- What the two helpers ask of a session, given both columns (pgTAP 208 has them in every table).
create function pg_temp.counts(signed_in timestamptz, code_at timestamptz, since timestamptz, signed_out timestamptz) returns boolean language plpgsql as $$
begin
  perform pg_temp.as_member('admin', signed_in, code_at);
  reset role;
  return app.session_counts(since, signed_out);
end;
$$;
select is(pg_temp.counts(now() - interval '2 days', now() - interval '2 days', null, now() - interval '1 day'), false,
  'from before a reset: over, whatever it has passed');
select is(pg_temp.counts(now(), null, null, now() - interval '1 day'), true, 'signed in after it: it counts');
select is(pg_temp.counts(now(), null, now() - interval '1 day', now() - interval '1 day'), false, 'but not while it owes the code');
select is(pg_temp.counts(now(), now(), now() - interval '1 day', now() - interval '1 day'), true, 'and with the code it does');
select pg_temp.as_system();

-- 3. Their own choice, every path for every role ------------------------------------------------------------
select is(pg_temp.raised($$ select public.second_step_choose(true) $$), 'UNAUTHENTICATED', 'nobody signed in: refused');
update public.members set status = 'deactivated', deactivated_at = now() where id = pg_temp.fx('admin2');
select pg_temp.as_member('admin2', now(), now());
select is(pg_temp.raised($$ select public.second_step_choose(true) $$), 'UNAUTHENTICATED', 'nor an account that is switched off');
select pg_temp.as_system();
update public.members set status = 'active', deactivated_at = null where id = pg_temp.fx('admin2');

create function pg_temp.choice_of(k text) returns setof text language plpgsql as $$
declare
  v_on constant text := 'select public.second_step_choose(true)';
  v_off constant text := 'select public.second_step_choose(false)';
  v_before text := pg_temp.asked();
begin
  delete from auth.refresh_tokens where user_id = pg_temp.fx(k)::text;
  delete from auth.sessions where user_id = pg_temp.fx(k);
  insert into auth.sessions (id, user_id, created_at, updated_at, aal)
  values (gen_random_uuid(), pg_temp.fx(k), now(), now(), 'aal2'), (gen_random_uuid(), pg_temp.fx(k), now(), now(), 'aal1');
  insert into auth.refresh_tokens (user_id, token, created_at, updated_at) values (pg_temp.fx(k)::text, 'pgtap-207-' || k, now(), now());

  -- On.
  perform pg_temp.as_member(k, now(), now());
  return next is(pg_temp.raised('select public.second_step_choose(null)'), 'VALIDATION', k || ': neither on nor off is refused');
  return next is(pg_temp.raised(v_on), 'INVALID_STATE', k || ': nor on without an app set up');
  perform pg_temp.as_system();
  perform pg_temp.app_code(k, 'unverified');
  perform pg_temp.as_member(k, now(), now());
  return next is(pg_temp.raised(v_on), 'INVALID_STATE', k || ': nor with one that never gave a code');
  perform pg_temp.as_system();
  perform pg_temp.app_code(k);
  perform pg_temp.as_member(k);
  return next is(pg_temp.raised(v_on), 'FORBIDDEN', k || ': nor without a code in this session');
  perform pg_temp.as_member(k, now(), now() - interval '11 minutes');
  return next is(pg_temp.raised(v_on), 'FORBIDDEN', k || ': nor with one entered a while ago');
  return next is(pg_temp.since(k), null, k || ': still their password alone');
  perform pg_temp.as_member(k, now(), now() - interval '1 minute');
  return next is(pg_temp.raised(v_on), null, k || ': with a code entered just now, on');
  return next is(pg_temp.since(k), date_trunc('second', now()), k || ': from this second, as a token says it');
  return next is(pg_temp.asked(), k, k || ': for them, and for nobody else');
  return next is(pg_temp.history(k), 'second_step_on by ' || k, k || ': in their history, by them');
  perform pg_temp.as_member(k);
  return next is(public.sign_in_status() ->> 'status', 'owed', k || ': their next sign-in owes the code');
  perform pg_temp.as_system();
  update public.members set second_step_since = now() - interval '2 days' where id = pg_temp.fx(k);
  perform pg_temp.as_member(k, now(), now());
  return next is(pg_temp.raised(v_on), null, k || ': turned on again');
  return next is(pg_temp.since(k), now() - interval '2 days', k || ': changes nothing, the first time stands');

  -- Off.
  perform pg_temp.as_member(k, now() - interval '30 days');
  return next is(pg_temp.raised(v_off), 'FORBIDDEN', k || ': off needs a code, whenever they signed in');
  perform pg_temp.as_member(k, now(), now() - interval '11 minutes');
  return next is(pg_temp.raised(v_off), 'FORBIDDEN', k || ': entered just now');
  perform pg_temp.as_member(k);
  return next is(pg_temp.raised(v_off), 'UNAUTHENTICATED', k || ': and a sign-in that owes its code is nobody yet');
  perform pg_temp.as_member(k, now(), now());
  return next is(pg_temp.raised(v_off), null, k || ': with one, off');
  return next is(pg_temp.asked(), v_before, k || ': for them alone');
  return next is(pg_temp.has(k), '2 sessions, 1 tokens, 0 apps', k || ': their app is gone, and no session of theirs ends');
  return next is(pg_temp.history(k), format('second_step_on by %1$s, update by nobody, second_step_off by %1$s', k), k || ': in their history, by them');
  return next is(pg_temp.raised(v_off), null, k || ': off again');
  return next is(pg_temp.history(k), format('second_step_on by %1$s, update by nobody, second_step_off by %1$s', k), k || ': changes nothing');
  perform pg_temp.as_member(k);
  return next is(public.sign_in_status() - 'role', '{"status":"active","code":false}'::jsonb, k || ': and their password alone signs them in');
  perform pg_temp.as_system();
end;
$$;
select * from pg_temp.choice_of('owner');
select * from pg_temp.choice_of('admin');
select * from pg_temp.choice_of('staff');

-- 4. Nobody else's ------------------------------------------------------------------------------------------
select pg_temp.app_code('owner'), pg_temp.app_code('admin'), pg_temp.app_code('staff');
select pg_temp.as_member('staff', now(), now());
select lives_ok($$ select public.second_step_choose(true) $$, 'Crew turns theirs on while the Owner''s is off');
select is(pg_temp.asked(), 'staff', 'they alone are asked');
select pg_temp.as_member('admin', now(), now());
select lives_ok($$ select public.second_step_choose(true) $$, 'an Admin too');
select pg_temp.as_member('owner', now(), now());
select lives_ok($$ select public.second_step_choose(true) $$, 'and the Owner');
select is(pg_temp.asked(), 'owner, admin, staff', 'all three, each by their own choice');
select lives_ok($$ select public.second_step_choose(false) $$, 'the Owner turns theirs off');
select is(pg_temp.asked(), 'admin, staff', 'and nobody else''s');
select is(pg_temp.has('admin') || ' / ' || pg_temp.has('staff'), '2 sessions, 1 tokens, 1 apps / 2 sessions, 1 tokens, 1 apps',
  'everybody else keeps their app and their sessions');
select pg_temp.as_member('admin', now(), now());
select lives_ok($$ select public.second_step_choose(false) $$, 'an Admin turns theirs off');
select is(pg_temp.asked(), 'staff', 'and not Crew''s');
-- An app set up and never turned on: off takes it, or a new password would still ask for its code.
select pg_temp.as_system();
select pg_temp.app_code('admin2');
select pg_temp.as_member('admin2', now(), now());
select lives_ok($$ select public.second_step_choose(false) $$, 'off, with an app set up and never turned on');
select is(pg_temp.has('admin2'), '0 sessions, 0 tokens, 0 apps', 'takes the app');
select matches(pg_temp.history('admin2'), 'second_step_off by admin2$', 'with a line in their history, by them');

-- 5. For the version before, which still calls these -----------------------------------------------------------
select pg_temp.as_system();
select is(pg_temp.raised($$ select public.second_step_switch(true) $$), 'UNAUTHENTICATED', 'the old switch, nobody signed in: refused');
select pg_temp.as_member('staff', now(), now());
select is(pg_temp.raised($$ select public.second_step_switch(false) $$), 'FORBIDDEN', 'Crew: refused');
select pg_temp.as_member('admin', now(), now());
select is(pg_temp.raised($$ select public.second_step_switch(false) $$), 'FORBIDDEN', 'an Admin: refused');
select pg_temp.as_system();
select pg_temp.app_code('owner');
select pg_temp.as_member('owner');
select is(pg_temp.raised($$ select public.second_step_switch(true) $$), 'FORBIDDEN', 'the Owner without a code: refused');
select pg_temp.as_member('owner', now(), now() - interval '11 minutes');
select is(pg_temp.raised($$ select public.second_step_switch(true) $$), 'FORBIDDEN', 'with one entered a while ago: refused');
select is(public.settings_overview()->'two_step', 'false'::jsonb, 'Settings'' read says off');
select pg_temp.as_member('owner', now(), now());
select lives_ok($$ select public.second_step_switch(true) $$, 'with a code entered just now: on');
select is(pg_temp.asked(), 'owner, staff', 'for the Owner, and nobody else''s changes');
select is(public.settings_overview()->'two_step', 'true'::jsonb, 'Settings'' read says on');
select lives_ok($$ select public.second_step_switch(false) $$, 'and off');
select is(pg_temp.asked(), 'staff', 'for the Owner alone: Crew''s stays on');
select is((select string_agg(m.two_step_offered::text, ', ' order by m.id) from public.members m where m.id in (pg_temp.fx('owner'), pg_temp.fx('admin'), pg_temp.fx('staff'))),
  'true, false, false', 'the Owner is offered their own, and nobody else''s');
select pg_temp.as_member('admin');
select is((select m.two_step_offered from public.members m where m.id = pg_temp.fx('admin')), true, 'an Admin theirs, whatever the Owner has');
select ok(not public.settings_overview() ? 'two_step', 'and their Settings has no such line');
select pg_temp.as_member('staff', now(), now());
select is((select m.two_step_offered from public.members m where m.id = pg_temp.fx('staff')), true, 'Crew theirs');
select pg_temp.as_system();
select ok((select not p.prosecdef and p.provolatile = 's' and p.proconfig = array['search_path=""']
             and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute')
             and not has_function_privilege('service_role', p.oid, 'execute')
           from pg_proc p where p.oid = 'public.settings_overview()'::regprocedure), 'Settings'' read keeps its attributes and grants');
select ok((select bool_and(p.prosecdef and p.proconfig = array['search_path=""'] and has_function_privilege('authenticated', p.oid, 'execute')
             and not has_function_privilege('anon', p.oid, 'execute'))
           from pg_proc p where p.oid in ('public.second_step_choose(boolean)'::regprocedure, 'public.second_step_switch(boolean)'::regprocedure,
             'public.two_step_offered(public.members)'::regprocedure)), 'and the three functions theirs');
-- As it was, for what comes after.
select pg_temp.turn(null);
delete from auth.mfa_factors where user_id in (pg_temp.fx('owner'), pg_temp.fx('admin'), pg_temp.fx('staff'));
delete from auth.refresh_tokens where user_id in (pg_temp.fx('owner')::text, pg_temp.fx('admin')::text, pg_temp.fx('staff')::text);
delete from auth.sessions where user_id in (pg_temp.fx('owner'), pg_temp.fx('admin'), pg_temp.fx('staff'));
select pg_temp.app_code('owner'), pg_temp.app_code('admin');

-- 6. What a sign-in is told about itself --------------------------------------------------------------------
insert into auth.sessions (id, user_id, created_at, updated_at, aal) values (pg_temp.fx('live'), pg_temp.fx('admin'), now(), now(), 'aal1');
select pg_temp.as_member('admin', now(), null, 'live');
select is(public.sign_in_status(), '{"status":"active","role":"admin","code":true}'::jsonb, 'off: active, with an authenticator set up');
select pg_temp.as_member('staff');
select is(public.sign_in_status(), '{"status":"active","role":"staff","code":false}'::jsonb, 'Crew: active, with none');
select pg_temp.as_member('admin', now(), null, 'gone');
select is(public.sign_in_status() ->> 'status', 'ended', 'a session Auth has ended says so');
select pg_temp.as_system();
select pg_temp.turn(now() - interval '1 day');
select pg_temp.as_member('admin', now(), null, 'live');
select is(public.sign_in_status(), '{"status":"owed","role":"admin","code":true}'::jsonb, 'on for an Admin: their new sign-in owes the code');
select is((select count(*) from public.members), 0::bigint, 'and reads nothing');
select is(pg_temp.raised($$ select public.session_login() $$), 'UNAUTHENTICATED', 'nor is it recorded as a sign-in yet');
select pg_temp.as_member('admin', now(), now(), 'live');
select is(public.sign_in_status() ->> 'status', 'active', 'with the code: active');
select is(pg_temp.raised($$ select public.session_login() $$), null, 'and recorded');
select pg_temp.as_member('admin', now() - interval '2 days', null, 'live');
select is(public.sign_in_status() ->> 'status', 'active', 'signed in before it was turned on: active');
select pg_temp.as_member('staff');
select is(public.sign_in_status() - 'code', '{"status":"owed","role":"staff"}'::jsonb, 'Crew who chose it: owed, as anybody''s');
select is((select count(*) from public.members), 0::bigint, 'and nothing read');
select pg_temp.as_member('staff', now(), now());
select is(public.sign_in_status() ->> 'status', 'active', 'with the code: active');
select pg_temp.as_member('nobody');
select is(public.sign_in_status(), null, 'somebody not on the team: nothing');
select pg_temp.as_system();
select is(public.sign_in_status(), null, 'nobody signed in: nothing');
update public.members set status = 'deactivated', deactivated_at = now() where id = pg_temp.fx('admin2');
select pg_temp.as_member('admin2', now(), null, 'gone');
select is(public.sign_in_status() ->> 'status', 'deactivated', 'an account that is switched off says that first');
select pg_temp.as_system();
update public.members set status = 'invited', deactivated_at = null where id = pg_temp.fx('admin2');
select pg_temp.as_member('admin2');
select is(public.sign_in_status() ->> 'status', 'invited', 'an invited Admin sets their password first');
select pg_temp.as_system();
update public.members set status = 'active' where id = pg_temp.fx('admin2');

-- 7. A new role, a new person, and who reads what ------------------------------------------------------------------------
select pg_temp.as_member('owner', now(), now());
select is((select m.two_step_set_up from public.members m where m.id = pg_temp.fx('admin')), true, 'the Owner sees that an Admin has set theirs up');
select is((select m.two_step_set_up from public.members m where m.id = pg_temp.fx('admin2')), false, 'and that another has not');
-- What somebody does in the studio changes nothing about how they sign in.
select pg_temp.as_system();
select pg_temp.app_code('staff');
insert into auth.sessions (id, user_id, created_at, updated_at, aal) values (gen_random_uuid(), pg_temp.fx('staff'), now(), now(), 'aal2');
create temporary table before_role as select pg_temp.since('staff') as since, pg_temp.has('staff') as has, pg_temp.history('staff') as history;
select pg_temp.as_member('owner', now(), now());
update public.members set role = 'admin' where id = pg_temp.fx('staff');
select pg_temp.as_system();
select is((pg_temp.since('staff'), pg_temp.has('staff')), (select (b.since, b.has) from before_role b), 'Crew made an Admin: theirs stays on, with their app and their sessions');
select pg_temp.as_member('staff');
select is(public.sign_in_status(), '{"status":"owed","role":"admin","code":true}'::jsonb, 'and their next sign-in owes the code');
select pg_temp.as_member('owner', now(), now());
update public.members set role = 'staff' where id = pg_temp.fx('staff');
select pg_temp.as_system();
select is((pg_temp.since('staff'), pg_temp.has('staff')), (select (b.since, b.has) from before_role b), 'made Crew again: the same');
select is(pg_temp.history('staff'), (select b.history || ', update by owner, update by owner' from before_role b), 'their history has the new roles, and nothing else');
insert into auth.users (id, email) values (pg_temp.fx('nobody'), 'admin-207@example.com');
insert into public.members (id, org_id, full_name, email, role, status, engagement, signed_out_at, second_step_since)
values (pg_temp.fx('nobody'), pg_temp.fx('org'), 'Admin 207', 'admin-207@example.com', 'admin', 'invited', 'permanent', now(), now());
select is(pg_temp.since('nobody'), null, 'somebody invited starts without it');
select is((select m.signed_out_at from public.members m where m.id = pg_temp.fx('nobody')), null, 'and nobody is added as signed out');
delete from public.members where id = pg_temp.fx('nobody');
select pg_temp.as_member('admin', now(), now());
select is((select m.second_step_since from public.members m where m.id = pg_temp.fx('admin')), pg_temp.since(), 'an Admin reads on their own row whether it is on for them');
select is((select count(*) from public.members m where m.id <> pg_temp.fx('admin')), 0::bigint, 'and on nobody else''s');
select is((select m.two_step_set_up from public.members m where m.id = pg_temp.fx('admin')), null, 'nor is told who has set one up');
select pg_temp.as_system();

-- 8. Somebody's lost phone -------------------------------------------------------------------------------------
-- Alerts reach the phone that is lost, the Owner's, and one that stopped long ago.
insert into public.push_subscriptions (member_id, endpoint, p256dh, auth, platform, is_standalone, disabled_at, disabled_reason) values
  (pg_temp.fx('admin'), 'https://push.example/20701', 'p', 'a', 'android', true, null, null),
  (pg_temp.fx('admin'), 'https://push.example/20702', 'p', 'a', 'android', true, now() - interval '9 days', 'gone'),
  (pg_temp.fx('owner'), 'https://push.example/20703', 'p', 'a', 'android', true, null, null);
create function pg_temp.push_of(k text) returns text language sql stable as $$
  select string_agg(coalesce(s.disabled_reason, 'on'), ', ' order by s.endpoint) from public.push_subscriptions s
  where s.member_id = pg_temp.fx(k) and s.endpoint like 'https://push.example/207%'; $$;
insert into auth.refresh_tokens (user_id, token, session_id, created_at, updated_at) values (pg_temp.fx('admin')::text, 'pgtap-207-reset', pg_temp.fx('live'), now(), now());
select pg_temp.as_member('admin', now(), now());
select is(pg_temp.raised(format('select public.second_step_reset(%L)', pg_temp.fx('admin2'))), 'FORBIDDEN', 'an Admin resets nobody''s');
select pg_temp.as_member('owner', now(), now());
select is(pg_temp.raised(format('select public.second_step_reset(%L)', pg_temp.fx('owner'))), 'FORBIDDEN', 'the Owner''s own is not reset there');
select is(pg_temp.raised(format('select public.second_step_reset(%L)', pg_temp.fx('nobody'))), 'NOT_FOUND', 'nor somebody not on the team');
select is(pg_temp.raised(format('select public.second_step_reset(%L)', pg_temp.fx('admin2'))), 'INVALID_STATE', 'nothing set up: nothing to reset');
select lives_ok(format('select public.second_step_reset(%L)', pg_temp.fx('admin')), 'the Owner resets an Admin''s');
select pg_temp.as_system();
select is((select (select count(*) from auth.mfa_factors where user_id = pg_temp.fx('admin'))
              + (select count(*) from auth.sessions where user_id = pg_temp.fx('admin'))
              + (select count(*) from auth.refresh_tokens where user_id = pg_temp.fx('admin')::text)), 0::bigint,
  'their authenticator is gone, and every session');
select is(pg_temp.push_of('admin') || ' / ' || pg_temp.push_of('owner'), 'signed_out, gone / on', 'and alerts no longer reach the lost phone');
select is((select string_agg(l.action || ' by ' || (select key from fx where id = l.actor_id), ', ') from public.activity_log l
           where l.entity = 'members' and l.entity_id = pg_temp.fx('admin') and l.at = now() and l.diff -> 'new' ? 'signed_out_at'),
  'second_step_reset by owner', 'one line in their history, by the Owner');
-- The lost phone is out at once, code or not, whatever its token says; a new sign-in is not.
select pg_temp.as_member('admin', now() - interval '1 minute', now() - interval '1 minute');
select is((select count(*) from public.members), 0::bigint, 'a session from before the reset reads nothing, at once');
select is(app.has_permission('tasks.create'), false, 'and may do nothing');
select is(public.sign_in_status() ->> 'status', 'ended', 'it is told it is over');
select pg_temp.as_member('admin', now() + interval '1 second');
select is(public.sign_in_status(), '{"status":"active","role":"admin","code":false}'::jsonb, 'signed in again, their password alone lets them in');
select is((select m.second_step_since is null and m.two_step_offered from public.members m where m.id = pg_temp.fx('admin')), true,
  'until they turn it on again, which they are offered');
select pg_temp.as_system();
select is((select count(*) from auth.mfa_factors where user_id = pg_temp.fx('owner')), 1::bigint, 'the Owner''s own stays');
-- Crew's, whatever the Owner has for themselves.
update public.members set second_step_since = null where id = pg_temp.fx('owner');
select pg_temp.as_member('owner');
select lives_ok(format('select public.second_step_reset(%L)', pg_temp.fx('staff')), 'Crew''s the same, by an Owner who has it off');
select is(pg_temp.since('staff') is null and pg_temp.has('staff') = '0 sessions, 0 tokens, 0 apps', true, 'off, their app and their sessions gone');
select pg_temp.as_member('staff', now() + interval '1 second');
select is(public.sign_in_status(), '{"status":"active","role":"staff","code":false}'::jsonb, 'and their password alone lets them in');
-- An app nobody is asked for at sign-in: Auth still wants its code when they set a password.
select pg_temp.as_system();
select pg_temp.app_code('staff');
select pg_temp.as_member('owner');
select lives_ok(format('select public.second_step_reset(%L)', pg_temp.fx('staff')), 'the same while theirs is off, for anybody who has an app');
select pg_temp.as_system();
select is((select count(*) from auth.mfa_factors where user_id = pg_temp.fx('staff')), 0::bigint, 'gone');

-- 9. The Owner's own way back in --------------------------------------------------------------------------------
select pg_temp.turn(now() - interval '1 day');
select pg_temp.app_code('admin');
insert into auth.sessions (id, user_id, created_at, updated_at, aal) values (gen_random_uuid(), pg_temp.fx('owner'), now(), now(), 'aal2');
select ok(not has_function_privilege('authenticated', 'app.second_step_recover()', 'execute') and not has_function_privilege('anon', 'app.second_step_recover()', 'execute'),
  'nobody runs it through the app');
update public.push_subscriptions set disabled_at = null, disabled_reason = null where endpoint = 'https://push.example/20701';
select matches(app.second_step_recover(), '^Your two-step sign-in is off, and you are signed out everywhere\..* in Me\.$', 'run from the dashboard, it says what it did');
select is(pg_temp.asked(), 'admin, staff', 'off for the Owner, and nobody else''s');
select is((select (select count(*) from auth.mfa_factors where user_id = pg_temp.fx('owner')) + (select count(*) from auth.sessions where user_id = pg_temp.fx('owner'))), 0::bigint,
  'the Owner''s authenticator is gone, and their sessions');
select is(pg_temp.push_of('owner') || ' / ' || pg_temp.push_of('admin'), 'signed_out / on, gone', 'and the alerts to their devices, nobody else''s');
select is((select count(*) from auth.mfa_factors where user_id = pg_temp.fx('admin')), 1::bigint, 'an Admin''s stays');
select is((select count(*) from public.activity_log l where l.entity = 'members' and l.entity_id = pg_temp.fx('owner') and l.action = 'second_step_recovered' and l.actor_id is null),
  1::bigint, 'in the history');
select pg_temp.as_member('owner', now() - interval '1 minute', now() - interval '1 minute');
select is((select count(*) from public.members), 0::bigint, 'the lost phone is out at once');
select pg_temp.as_member('owner', now() + interval '1 second');
select is((select m.role::text from public.members m where m.id = pg_temp.fx('owner')), 'owner', 'and a password signs the Owner in');
select pg_temp.as_system();

-- 10. Off for everybody, for a version without the code's screen -----------------------------------------------
select ok(not has_function_privilege('authenticated', 'app.second_step_all_off()', 'execute') and not has_function_privilege('anon', 'app.second_step_all_off()', 'execute'),
  'nobody runs it through the app');
select pg_temp.app_code('admin2'), pg_temp.app_code('owner', 'unverified');
insert into auth.sessions (id, user_id, created_at, updated_at, aal) values (gen_random_uuid(), pg_temp.fx('admin2'), now(), now(), 'aal2');
create temporary table before_off as select pg_temp.asked() as asked, (select count(*) from auth.sessions) as open;
select is((select asked from before_off), 'admin, staff', 'two have it on, and another has only set an app up');
select matches(app.second_step_all_off(), '^Two-step sign-in is off for everybody \(3 had it', 'run from the dashboard, it says for how many, a set-up never finished not counted');
select is(pg_temp.asked(), null, 'off for everybody');
select matches(app.second_step_all_off(), '\(0 had it', 'and run again, for nobody');
select is((select count(*) from auth.mfa_factors f join public.members m on m.id = f.user_id), 0::bigint, 'their apps are gone');
select is((select count(*) from auth.sessions), (select open from before_off), 'and nobody is signed out');
select matches(pg_temp.history('admin'), 'second_step_off by nobody$', 'with a line in their history');
select matches(pg_temp.history('admin2'), 'second_step_off by nobody$', 'and in theirs');

select * from finish();
rollback;
