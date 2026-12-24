-- v7.5 (migration v75_two_step_helpers; ADR-0019, WORKFLOWS §1c): the one rule of two-step sign-in, in every
-- table, view and function a signed-in person can reach:
--   0. all of them stand on the two helpers that hold it, by the catalogue, so what is added later does too;
--      while somebody has it off the helpers do not call it;
--   1. each kind of sign-in: before it was turned on, after it without and with a code, a refreshed token, off, and
--      off, on, off, on;
--   2. a sign-in that owes its code reads exactly what an account that is switched off reads;
--   3. and gets exactly its answer from every function; with the code, exactly the answers of before, as does
--      whoever did not choose it; a session that a reset has ended likewise;
--   4. it writes nothing;
--   5. what has no signed-in person (the jobs, the alerts, the upload links, the server's own calls) answers
--      the same, on and off.
-- pgTAP 207 has the choice itself. Neutral names only.
begin;
-- This file runs every scheduled job itself, so the scheduler stands still meanwhile: two runs of one job would
-- wait for each other (the job's own lock, this file's table locks). It writes a line before it starts a job,
-- so it waits here; one that has already started finishes first.
lock table cron.job_run_details in exclusive mode;
do $$
begin
  for i in 1..400 loop
    exit when not exists (select 1 from pg_stat_activity a where a.application_name = 'pg_cron' and a.state <> 'idle');
    perform pg_sleep(0.05), pg_stat_clear_snapshot();
  end loop;
end;
$$;
\ir lib/lock-job-tables.psql
create extension if not exists pgtap with schema extensions;
select plan(61);

create temporary table fx (key text primary key, id uuid);
insert into fx values
  ('owner', '10000000-0000-4000-8000-000000000001'),
  ('admin', '10000000-0000-4000-8000-000000000002'),
  ('staff', '10000000-0000-4000-8000-000000000003'),
  ('gone',  '10000000-0000-4000-8000-000000000004'),
  ('client', '70000000-0000-4000-8000-000000020801'),
  ('task', '70000000-0000-4000-8000-000000020802');
insert into fx select 'org', org_id from public.members where id = '10000000-0000-4000-8000-000000000001';
insert into fx select 'type', id from public.task_types
  where org_id = (select id from fx where key = 'org') and kind = 'normal' and archived_at is null order by name limit 1;
grant select on fx to authenticated, service_role;
create function pg_temp.fx(k text) returns uuid language sql stable as $$ select id from fx where key = k; $$;

-- A person with a session: when it signed in, whether it has passed the code, and when its token was made.
create function pg_temp.as_member(k text, signed_in timestamptz, code boolean default false, token_at timestamptz default now())
returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claim.sub', pg_temp.fx(k)::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object(
    'sub', pg_temp.fx(k), 'role', 'authenticated', 'aal', case when code then 'aal2' else 'aal1' end,
    'iat', extract(epoch from token_at)::bigint, 'exp', extract(epoch from token_at)::bigint + 3600,
    'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', floor(extract(epoch from signed_in))::bigint))
      || case when code then jsonb_build_array(jsonb_build_object('method', 'totp', 'timestamp', floor(extract(epoch from signed_in))::bigint + 20)) else '[]'::jsonb end)::text, true);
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
create function pg_temp.as_service() returns void language plpgsql as $$
begin
  perform pg_temp.as_system();
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform set_config('role', 'service_role', true);
end;
$$;
-- The choice, straight in its column (pgTAP 207 has the way it is made), and no history row, so the counts
-- below compare.
-- On since then, or off: as if each of them had chosen it, in every role.
create function pg_temp.turn(since timestamptz) returns void language plpgsql as $$
begin
  perform pg_temp.as_system();
  update public.members set second_step_since = since where org_id = pg_temp.fx('org');
  delete from public.activity_log where entity = 'members' and at = now();
end;
$$;
create function pg_temp.h(t text) returns bytea language sql immutable as $$ select sha256(convert_to(t, 'UTF8')); $$;

-- How many rows the caller reads in every table and view a signed-in person may read.
create function pg_temp.reads() returns jsonb language plpgsql as $$
declare
  t record;
  n bigint;
  v jsonb := '{}';
begin
  for t in
    select c.relname from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v')
      and has_table_privilege('authenticated', c.oid, 'select')
  loop
    begin
      execute format('select count(*) from public.%I', t.relname) into n;
      v := v || jsonb_build_object(t.relname, n);
    exception when others then
      v := v || jsonb_build_object(t.relname, sqlerrm);
    end;
  end loop;
  return v;
end;
$$;
-- What a function answers with nothing given, and nothing kept of what it did. Its new ids are left out.
create function pg_temp.answer(call text, is_void boolean) returns text language plpgsql as $$
declare
  v text := '';
begin
  begin
    if is_void then
      execute 'select ' || call;
    else
      execute format('select coalesce(string_agg(r::text, E''\n'' order by r::text), '''') from %s r', call) into v;
    end if;
    raise exception 'answered' using errcode = 'ZZ001';
  exception
    when sqlstate 'ZZ001' then
      return 'ok ' || regexp_replace(v, '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', '#', 'g');
    when others then
      return sqlstate || ' ' || sqlerrm;
  end;
end;
$$;
-- Every function of `public` this role may call, but the ones named.
create function pg_temp.answers(for_role text, but text[] default '{}') returns jsonb language plpgsql as $$
declare
  f record;
  v jsonb := '{}';
begin
  for f in
    select p.oid::regprocedure::text as name, p.prorettype = 'void'::regtype as is_void,
           format('public.%I(%s)', p.proname, (select string_agg('null::' || format_type(a.t, null), ', ' order by a.n)
                                               from unnest(p.proargtypes) with ordinality a(t, n))) as call
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and has_function_privilege(for_role, p.oid, 'execute')
      and (for_role = 'authenticated' or not has_function_privilege('authenticated', p.oid, 'execute'))
      and p.prorettype <> 'trigger'::regtype and not p.proname = any (but)
  loop
    v := v || jsonb_build_object(f.name, pg_temp.answer(f.call, f.is_void));
  end loop;
  return v;
end;
$$;
-- Where two such lists differ, by name.
create function pg_temp.differ(a jsonb, b jsonb) returns text language sql immutable as $$
  select string_agg(format('%s: %s / %s', coalesce(x.key, y.key), left(x.value, 80), left(y.value, 80)), E'\n' order by coalesce(x.key, y.key))
  from jsonb_each_text(a) x full join jsonb_each_text(b) y on y.key = x.key
  where x.value is distinct from y.value;
$$;
create temporary table kept (key text primary key, v jsonb);
grant select, insert on kept to authenticated, service_role;
create function pg_temp.kept(k text) returns jsonb language sql stable as $$ select v from kept where key = k; $$;
grant execute on all functions in schema pg_temp to authenticated, service_role;

-- Something to read: a client the Admin runs, a task of theirs for a Crew member, and what goes with them.
insert into public.clients (id, org_id, name, state, admin_id, activated_at)
values (pg_temp.fx('client'), pg_temp.fx('org'), 'Client 208', 'active', pg_temp.fx('admin'), now());
insert into public.tasks (id, org_id, title, task_type_id, priority, due_at, state, created_by, primary_owner_id, client_id)
values (pg_temp.fx('task'), pg_temp.fx('org'), 'Task 208', pg_temp.fx('type'), 'medium', now() + interval '3 days', 'todo',
        pg_temp.fx('admin'), pg_temp.fx('staff'), pg_temp.fx('client'));
insert into public.task_assignees (task_id, member_id, is_primary) values (pg_temp.fx('task'), pg_temp.fx('staff'), true);
insert into public.task_comments (task_id, author_id, body) values (pg_temp.fx('task'), pg_temp.fx('staff'), 'Comment 208');
insert into public.leave_requests (member_id, type, start_date, end_date, reason, source)
values (pg_temp.fx('admin'), 'leave', app.today_ist() + 20, app.today_ist() + 20, 'Leave 208', 'form');
insert into public.notifications (org_id, recipient_id, kind, title) values
  (pg_temp.fx('org'), pg_temp.fx('owner'), 'task_unassigned', 'Alert 208'), (pg_temp.fx('org'), pg_temp.fx('admin'), 'task_unassigned', 'Alert 208');

-- 0. Nothing asks for the caller but the two helpers -----------------------------------------------------------
-- Every function that stands on them, however many steps away.
create temporary table fn as
  select (n.nspname || '.' || p.proname)::text collate "default" as name, p.prosrc as src,
         n.nspname = 'public' and p.prosecdef and has_function_privilege('authenticated', p.oid, 'execute') as in_the_api
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('app', 'public') and p.prokind = 'f' and p.prorettype <> 'trigger'::regtype;
create temporary table stands as
  with recursive s (name) as (
    values ('app.current_member'), ('app.has_permission')
    union
    select f.name from s join fn f on position(s.name || '(' in f.src) > 0
  )
  select name from s;
select is((select string_agg(distinct f.name, ', ' order by f.name) from fn f where f.in_the_api and f.name not in (select name from stands)),
  'public.member_accept_invite, public.member_self_status, public.sign_in_status',
  'every function of the API that runs with rights of its own asks them, but the three for a sign-in that is none yet');
create temporary table rules as
  select p.tablename || '.' || p.policyname as name, concat(p.qual, ' ', p.with_check) as says from pg_policies p where p.schemaname = 'public';
select is((select string_agg(r.name, ', ' order by r.name) from rules r
           where r.says ~ '(auth\.(uid|jwt|role|email)|current_org_id|current_setting)\('), null,
  'no policy names the caller''s id, token or organisation itself: a helper answers for it');
select is((select string_agg(r.name, ', ' order by r.name) from rules r
           where not exists (select 1 from stands s where position(s.name || '(' in r.says) > 0)
             and r.says !~ 'FROM (attendance_days|comp_leave_credits|project_items|projects) '),
  'holidays.holidays_delete_before_date, notification_kinds.notification_kinds_select',
  'every policy asks one of them, or reads by a row of a table that does; but the day a holiday may be deleted until, and the names of the kinds of alert');

-- Off, neither calls the rule at all, so a call costs what it always did; on, each calls it once.
create function pg_temp.rule_calls() returns bigint language sql volatile as $$
  select coalesce(sum(s.calls), 0)::bigint from pg_stat_xact_user_functions s
  where s.schemaname = 'app' and s.funcname in ('session_counts', 'sign_in_owed', 'signed_in_at');
$$;
create function pg_temp.ask_both() returns text language plpgsql as $$
begin
  return (select count(*) from app.current_member()) || ' ' || app.has_permission('tasks.create');
end;
$$;
grant execute on function pg_temp.ask_both() to authenticated;
set local track_functions = 'pl';
select pg_temp.turn(null);
select pg_temp.as_member('admin', now());
select is(pg_temp.ask_both(), '1 true', 'off: both helpers answer for an Admin');
select pg_temp.as_system();
select is(pg_temp.rule_calls(), 0::bigint, 'and nothing of the rule was called');
select pg_temp.turn(now() - interval '1 hour');
select pg_temp.as_member('admin', now(), true);
select is(pg_temp.ask_both(), '1 true', 'on, with the code: the same answers');
select pg_temp.as_system();
select is((select s.calls from pg_stat_xact_user_functions s where s.schemaname = 'app' and s.funcname = 'session_counts'), 2::bigint,
  'and each asked it once');
set local track_functions = 'none';

-- 1. Each kind of sign-in ------------------------------------------------------------------------------------
-- Off, as it is for everybody until the Owner turns it on.
select pg_temp.turn(null);
select pg_temp.as_member('owner', now()); insert into kept values ('owner', pg_temp.reads()), ('owner says', pg_temp.answers('authenticated'));
select pg_temp.as_member('admin', now()); insert into kept values ('admin', pg_temp.reads()), ('admin says', pg_temp.answers('authenticated'));
select pg_temp.as_member('staff', now()); insert into kept values ('staff', pg_temp.reads()), ('staff says', pg_temp.answers('authenticated'));
select pg_temp.as_system();
select cmp_ok((select count(*) from jsonb_each_text(pg_temp.kept('owner')) x where x.value ~ '^[1-9]'), '>=', 15::bigint, 'off: the Owner reads what is theirs');
select ok((pg_temp.kept('admin') ->> 'clients')::int >= 1 and (pg_temp.kept('admin') ->> 'tasks')::int >= 1
          and (pg_temp.kept('admin') ->> 'leave_requests')::int >= 1 and (pg_temp.kept('admin') ->> 'notifications')::int >= 1, 'and an Admin');
select ok((pg_temp.kept('staff') ->> 'tasks')::int >= 1 and (pg_temp.kept('staff') ->> 'clients')::int = 0, 'and Crew');

-- An account that is switched off, for the comparison.
select pg_temp.as_member('gone', now());
insert into kept values ('switched off', pg_temp.reads()),
  ('switched off says', pg_temp.answers('authenticated', array['sign_in_status', 'member_self_status', 'member_accept_invite']));
select pg_temp.as_system();
select is((pg_temp.kept('switched off') ->> 'clients') || (pg_temp.kept('switched off') ->> 'tasks') || (pg_temp.kept('switched off') ->> 'members'), '000',
  'an account that is switched off reads none of it');

-- On, since an hour ago.
select pg_temp.turn(now() - interval '1 hour');
select pg_temp.as_member('owner', now() - interval '2 days');
select is(pg_temp.differ(pg_temp.reads(), pg_temp.kept('owner')), null, 'signed in before it was turned on, without a code: the Owner carries on');
select pg_temp.as_member('admin', now() - interval '2 days');
select is(pg_temp.differ(pg_temp.reads(), pg_temp.kept('admin')), null, 'and an Admin');
select pg_temp.as_member('admin', now() - interval '2 days', false, now() + interval '50 minutes');
select is(pg_temp.differ(pg_temp.reads(), pg_temp.kept('admin')), null, 'with a refreshed token too: it still says when they signed in');
select pg_temp.as_member('owner', now(), true);
select is(pg_temp.differ(pg_temp.reads(), pg_temp.kept('owner')), null, 'signed in since, with a code: the Owner reads all that is theirs');
select pg_temp.as_member('admin', now(), true);
select is(pg_temp.differ(pg_temp.reads(), pg_temp.kept('admin')), null, 'and an Admin');
select pg_temp.as_member('staff', now(), true);
select is(pg_temp.differ(pg_temp.reads(), pg_temp.kept('staff')), null, 'and Crew');
select pg_temp.as_member('staff', now() - interval '2 days');
select is(pg_temp.differ(pg_temp.reads(), pg_temp.kept('staff')), null, 'signed in before too');

-- 2. Signed in since, without a code ---------------------------------------------------------------------------
select pg_temp.as_member('owner', now());
select is(pg_temp.differ(pg_temp.reads(), pg_temp.kept('switched off')), null, 'the Owner reads what an account that is switched off reads, in every table and view');
select is((select count(*) from app.current_member()), 0::bigint, 'nobody');
select is((select bool_or(app.has_permission(k.key)) from (values ('settings.manage'), ('team.manage'), ('tasks.create'), ('clients.manage')) k(key)), false, 'with no permission');
select pg_temp.as_member('admin', now());
select is(pg_temp.differ(pg_temp.reads(), pg_temp.kept('switched off')), null, 'and so does an Admin');
select pg_temp.as_member('staff', now());
select is(pg_temp.differ(pg_temp.reads(), pg_temp.kept('switched off')), null, 'and Crew');
select pg_temp.as_member('admin', now(), false, now() + interval '50 minutes');
select is(pg_temp.differ(pg_temp.reads(), pg_temp.kept('switched off')), null, 'a refreshed token changes nothing');
select pg_temp.as_member('owner', now() - interval '59 minutes');
select is(pg_temp.differ(pg_temp.reads(), pg_temp.kept('switched off')), null, 'nor a sign-in a minute after it was turned on');

-- 3. Every function ------------------------------------------------------------------------------------------
select cmp_ok((select count(*) from jsonb_object_keys(pg_temp.kept('switched off says'))), '>=', 200::bigint, 'the functions a signed-in person may call were asked');
select pg_temp.as_member('admin', now());
select is(pg_temp.differ(pg_temp.answers('authenticated', array['sign_in_status', 'member_self_status', 'member_accept_invite']), pg_temp.kept('switched off says')), null,
  'an Admin who owes the code gets the answer of an account that is switched off, from every one');
select pg_temp.as_member('owner', now());
select is(pg_temp.differ(pg_temp.answers('authenticated', array['sign_in_status', 'member_self_status', 'member_accept_invite']), pg_temp.kept('switched off says')), null,
  'and so does the Owner');
select pg_temp.as_member('staff', now());
select is(pg_temp.differ(pg_temp.answers('authenticated', array['sign_in_status', 'member_self_status', 'member_accept_invite']), pg_temp.kept('switched off says')), null,
  'and so do Crew');
select pg_temp.as_member('owner', now(), true);
select is(pg_temp.differ(pg_temp.answers('authenticated'),
    -- But one word: what Settings' read still says of the Owner's own.
    pg_temp.kept('owner says') || jsonb_build_object('settings_overview()',
      replace(pg_temp.kept('owner says') ->> 'settings_overview()', '"two_step": false', '"two_step": true'))),
  null, 'with the code, the Owner gets the answers of before');
select pg_temp.as_member('admin', now(), true);
select is(pg_temp.differ(pg_temp.answers('authenticated'), pg_temp.kept('admin says')), null, 'and an Admin');
select pg_temp.as_member('admin', now() - interval '2 days');
select is(pg_temp.differ(pg_temp.answers('authenticated'), pg_temp.kept('admin says')), null, 'and one who signed in before');
select pg_temp.as_member('staff', now(), true);
select is(pg_temp.differ(pg_temp.answers('authenticated'), pg_temp.kept('staff says')), null, 'and Crew');
-- Their own choice: whoever did not make it signs in as always, whatever everybody else has.
select pg_temp.as_system();
update public.members set second_step_since = null where id in (pg_temp.fx('admin'), pg_temp.fx('staff'));
delete from public.activity_log where entity = 'members' and at = now();
select pg_temp.as_member('admin', now());
select is(pg_temp.differ(pg_temp.reads(), pg_temp.kept('admin')), null, 'an Admin who did not choose it reads all that is theirs with a password alone');
select is(pg_temp.differ(pg_temp.answers('authenticated'), pg_temp.kept('admin says')), null, 'and gets the answers of before, from every function');
select pg_temp.as_member('staff', now());
select is(pg_temp.differ(pg_temp.reads(), pg_temp.kept('staff')), null, 'Crew who did not, the same');
select is(pg_temp.differ(pg_temp.answers('authenticated'), pg_temp.kept('staff says')), null, 'from every function too');

-- A reset (members.signed_out_at) ends a session the same way, at once, on or off, whatever it has passed.
select pg_temp.turn(null);
update public.members set signed_out_at = now() - interval '1 hour' where id = pg_temp.fx('admin');
delete from public.activity_log where entity = 'members' and at = now();
select pg_temp.as_member('admin', now() - interval '2 hours', true);
select is(pg_temp.differ(pg_temp.reads(), pg_temp.kept('switched off')), null, 'a session from before a reset reads what an account that is switched off reads');
select is(pg_temp.differ(pg_temp.answers('authenticated', array['sign_in_status', 'member_self_status', 'member_accept_invite']), pg_temp.kept('switched off says')), null,
  'and gets its answers');
select pg_temp.as_member('admin', now() - interval '30 minutes');
select is(pg_temp.differ(pg_temp.reads(), pg_temp.kept('admin')), null, 'the next sign-in has everything');
select pg_temp.as_system();
update public.members set signed_out_at = null where id = pg_temp.fx('admin');
delete from public.activity_log where entity = 'members' and at = now();

-- Off, on, off, on: a sign-in is asked when it was made while the switch it meets now was on.
select pg_temp.turn(now() - interval '4 hours');
select pg_temp.as_member('admin', now() - interval '3 hours');
select is((select count(*) from app.current_member()), 0::bigint, 'on: a new sign-in owes the code');
select pg_temp.turn(null);
select pg_temp.as_member('admin', now() - interval '3 hours');
select is(pg_temp.differ(pg_temp.reads(), pg_temp.kept('admin')), null, 'off again: it is asked for nothing');
select pg_temp.as_member('admin', now() - interval '2 hours');
select is(pg_temp.differ(pg_temp.reads(), pg_temp.kept('admin')), null, 'nor is one made while it is off');
select pg_temp.turn(now() - interval '1 hour');
select pg_temp.as_member('admin', now() - interval '3 hours');
select is(pg_temp.differ(pg_temp.reads(), pg_temp.kept('admin')), null, 'on again: whoever was signed in carries on, from the first time');
select pg_temp.as_member('admin', now() - interval '2 hours');
select is(pg_temp.differ(pg_temp.reads(), pg_temp.kept('admin')), null, 'and from between');
select pg_temp.as_member('admin', now() - interval '30 minutes');
select is(pg_temp.differ(pg_temp.reads(), pg_temp.kept('switched off')), null, 'the next sign-in owes the code');
select pg_temp.as_member('admin', now() - interval '30 minutes', true);
select is(pg_temp.differ(pg_temp.reads(), pg_temp.kept('admin')), null, 'and has everything with it');

-- 4. It writes nothing -----------------------------------------------------------------------------------------
create function pg_temp.wrote(sql text) returns text language plpgsql as $$
declare
  n bigint;
begin
  execute sql;
  get diagnostics n = row_count;
  return n::text;
exception when others then
  return sqlstate;
end;
$$;
grant execute on function pg_temp.wrote(text) to authenticated;
create temporary table writes (n integer primary key, sql text);
insert into writes values
  (1, format('update public.members set phone = %L where id = %L', '90000 00208', pg_temp.fx('admin'))),
  (2, format('update public.clients set name = %L where id = %L', 'Client 208 b', pg_temp.fx('client'))),
  (3, format('insert into public.task_comments (task_id, body) values (%L, %L)', pg_temp.fx('task'), 'Hello 208')),
  (4, format('update public.notifications set read_at = now() where recipient_id = %L and title = %L', pg_temp.fx('admin'), 'Alert 208'));
grant select on writes to authenticated;
savepoint writes_with_code;
select pg_temp.as_member('admin', now(), true);
select is((select string_agg(pg_temp.wrote(w.sql), ',' order by w.n) from writes w), '1,1,1,1', 'with the code, an Admin changes what is theirs');
rollback to savepoint writes_with_code;
select pg_temp.as_member('admin', now());
select is((select string_agg(pg_temp.wrote(w.sql), ',' order by w.n) from writes w), '0,0,42501,0', 'without it, nothing');
select pg_temp.as_system();
select is((select concat_ws(',', (select name from public.clients where id = pg_temp.fx('client')), (select count(*) from public.task_comments where body = 'Hello 208'))),
  'Client 208,0', 'and nothing was kept');

-- 5. What has no signed-in person ---------------------------------------------------------------------------------
-- The jobs, each run off and on, with nobody's code set up; what they write is undone each time.
create function pg_temp.job(command text) returns text language plpgsql as $$
declare
  v text;
  n bigint;
begin
  begin
    execute command into v;
    select count(*) into n from public.notifications where created_at >= now();
    raise exception 'ran' using errcode = 'ZZ001';
  exception
    when sqlstate 'ZZ001' then
      return coalesce(regexp_replace(v, '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', '#', 'g'), '') || ' / ' || n;
    when others then return sqlstate || ' ' || sqlerrm;
  end;
end;
$$;
-- One task late since yesterday, so the reminders have something to say to the Admin and the Owner; and the
-- day's message not written yet, on a database whose own job has run.
delete from public.notifications where kind = 'owner_digest';
insert into public.tasks (org_id, title, task_type_id, priority, due_at, state, created_by, primary_owner_id)
values (pg_temp.fx('org'), 'Late 208', pg_temp.fx('type'), 'urgent', now() - interval '25 hours', 'todo', pg_temp.fx('admin'), pg_temp.fx('staff'));
select pg_temp.turn(null);
create temporary table job_runs as select j.jobname, pg_temp.job(j.command) as off, null::text as "on" from cron.job j;
insert into job_runs select 'the 8 am message', pg_temp.job('select public.digest_daily(now())'), null;
select pg_temp.turn(now() - interval '1 hour');
update job_runs r set "on" = pg_temp.job(j.command) from cron.job j where j.jobname = r.jobname;
update job_runs set "on" = pg_temp.job('select public.digest_daily(now())') where jobname = 'the 8 am message';
select cmp_ok((select count(*) from job_runs), '>=', 16::bigint, 'every job, and the 8 am message, was run');
select is((select string_agg(format('%s: %s / %s', jobname, off, "on"), E'\n') from job_runs where off is distinct from "on"), null, 'on, each does what it does off');
select is((select string_agg(jobname, ', ') from job_runs where "on" ~ '^[0-9A-Z]{5} '), null, 'and none fails');
select is((select split_part("on", ' / ', 1) from job_runs where jobname = 'the 8 am message'), '1', 'the Owner gets the 8 am message');

-- An alert to the Owner and an Admin, and its way to their phones.
select is(app.notify(array[pg_temp.fx('owner'), pg_temp.fx('admin')], 'task_changed', 'Changed 208', null, '/tasks/x', 'tasks', pg_temp.fx('task'), '{}'::jsonb, null), 2,
  'an alert is written for both');
insert into public.push_subscriptions (member_id, endpoint, p256dh, auth, platform, is_standalone) values
  (pg_temp.fx('owner'), 'https://push.example/20801', 'p', 'a', 'android', true), (pg_temp.fx('admin'), 'https://push.example/20802', 'p', 'a', 'android', true);
-- Quiet hours that are never now, whenever this runs.
update public.org_settings set quiet_hours_start = (now() at time zone 'Asia/Kolkata' + interval '2 hours')::time(0),
  quiet_hours_end = (now() at time zone 'Asia/Kolkata' + interval '3 hours')::time(0) where org_id = pg_temp.fx('org');
select pg_temp.as_service();
-- 1000, not the app's 50: the five-minute job may have run since the reset, and then an alert for each of the
-- seed's people (131 "start your day") stands in the queue before these two.
select is((select count(distinct c.recipient_id) from public.push_claim(now(), 1000) c where c.recipient_id in (pg_temp.fx('owner'), pg_temp.fx('admin'))), 2::bigint,
  'and sent to both');

-- An upload by link, from the name to the last byte.
select pg_temp.as_system();
insert into public.drive_account (org_id, google_email, google_sub, refresh_token_encrypted, state, connected_by, connected_at,
  quota_total_bytes, quota_used_bytes, quota_checked_at)
values (pg_temp.fx('org'), 'studio-208@example.com', 'sub-208', 'sealed-208', 'connected', pg_temp.fx('owner'), now(), 2000000000000, 1000000000000, now())
on conflict (org_id) do update set state = 'connected', refresh_token_encrypted = 'sealed-208', quota_total_bytes = 2000000000000,
  quota_used_bytes = 1000000000000, quota_checked_at = now();
insert into public.upload_links (org_id, task_id, token_hash, token_salt, created_by)
values (pg_temp.fx('org'), pg_temp.fx('task'), pg_temp.h('tok-208'), extensions.gen_random_bytes(16), pg_temp.fx('admin'));
select pg_temp.as_service();
select is(public.upload_register(pg_temp.h('tok-208'), pg_temp.h('dev-208'), 'Sam', '198.51.100.8', 'Mozilla/5.0 (Android 14; Mobile)') ? 'uploader_id', true,
  'somebody with the link says who they are');
create temporary table started as
  select public.upload_file_start(pg_temp.h('tok-208'), pg_temp.h('dev-208'), 'clip.mp4', '', 1048576, 'video/mp4', '198.51.100.8', 'Mozilla/5.0 (Android 14; Mobile)') as v;
select is((select v ->> 'result' from started), 'start', 'and starts a file');
select lives_ok($$ select public.upload_session_set((select (v ->> 'file_id')::uuid from started), 'sub-208', 'parent-208', 'sealed-208') $$, 'its place in Drive is kept');
select is(public.upload_file_done((select (v ->> 'file_id')::uuid from started), 'drive-208', 1048576, null, 'parent-208', null), 'done', 'and it is done');

-- Every other call the server makes for itself.
select pg_temp.turn(null);
select pg_temp.as_service();
insert into kept values ('server says', pg_temp.answers('service_role'));
select pg_temp.turn(now() - interval '1 hour');
select pg_temp.as_service();
select is(pg_temp.differ(pg_temp.answers('service_role'), pg_temp.kept('server says')), null, 'the server''s own calls answer the same');
select pg_temp.as_system();

select * from finish();
rollback;
