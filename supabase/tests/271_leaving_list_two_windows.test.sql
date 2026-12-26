-- "When somebody leaves" from two windows at once (migration leaving_list): the second waits on the
-- person's row and then reads that they have left, so nothing moves twice and nobody is told twice; and
-- a task given to somebody else while the window's call runs moves nothing. Two real connections, as
-- 09_start_day_concurrency: the fixture is COMMITTED through c0 and removed at the start and the end.
begin;
create extension if not exists pgtap with schema extensions;
create extension if not exists dblink with schema extensions;
select plan(9);

create function pg_temp.conninfo() returns text language sql stable as $$
  select format('hostaddr=%s port=%s dbname=%s user=postgres password=postgres',
                host(inet_server_addr()), inet_server_port(), current_database());
$$;
create function pg_temp.id(k text) returns uuid language sql immutable as $$
  select ('0e000000-0000-4000-8000-0000000027' || case k when 'leaver' then '01' when 'taker' then '02' when 'task' then '03' end)::uuid;
$$;
create function pg_temp.cleanup() returns void language plpgsql as $$
begin
  perform extensions.dblink_exec('c0', format($q$
    delete from public.notifications where recipient_id in (%1$L, %2$L);
    delete from public.activity_log where entity_id in (%1$L, %2$L, %3$L) or actor_id in (%1$L, %2$L);
    delete from public.task_reminder_arms where task_id = %3$L;
    delete from public.task_assignees where task_id = %3$L;
    delete from public.tasks where id = %3$L;
    delete from public.members where id in (%1$L, %2$L);
    delete from public.activity_log where entity_id in (%1$L, %2$L, %3$L);
    delete from auth.users where id in (%1$L, %2$L);
  $q$, pg_temp.id('leaver'), pg_temp.id('taker'), pg_temp.id('task')));
end;
$$;
create function pg_temp.begin_as_owner(c text) returns void language plpgsql as $$
declare
  v uuid := (select id from public.members where role = 'owner' and status = 'active' limit 1);
begin
  perform extensions.dblink_exec(c, 'begin');
  perform extensions.dblink_exec(c, format(
    'set local request.jwt.claim.sub = %L; set local request.jwt.claims = %L; set local role authenticated',
    v, json_build_object('sub', v, 'role', 'authenticated')::text));
end;
$$;
create function pg_temp.lock_wait_of(p integer) returns text language plpgsql as $$
declare
  v text;
begin
  for i in 1..250 loop
    perform pg_stat_clear_snapshot();
    select a.wait_event_type into v from pg_stat_activity a where a.pid = p and a.wait_event_type = 'Lock';
    if v is not null then return v; end if;
    perform pg_sleep(0.02);
  end loop;
  return null;
end;
$$;
create function pg_temp.leave_sql() returns text language sql stable as $$
  select format('select public.member_leave(%L, null, ''[]'', ''[]'', %L)::text', pg_temp.id('leaver'),
    jsonb_build_array(jsonb_build_object('task_id', pg_temp.id('task'), 'member_id', pg_temp.id('taker'))));
$$;

select extensions.dblink_connect('c0', pg_temp.conninfo());
select extensions.dblink_connect('a', pg_temp.conninfo());
select extensions.dblink_connect('b', pg_temp.conninfo());
select pg_temp.cleanup();
select extensions.dblink_exec('c0', format($q$
  insert into auth.users (id, email) values (%2$L, 'taker-27@example.com');
  -- A freelancer: no alert of their own makes the other call wait on their row before the lists are read.
  insert into public.members (id, org_id, full_name, email, role, status, engagement, joined_at)
  select v.id::uuid, o.id, v.n, v.e, 'staff', 'active', v.g::public.engagement, now() from (select id from public.organizations limit 1) o,
    (values (%1$L, 'Leaver 27', null, 'freelance'), (%2$L, 'Taker 27', 'taker-27@example.com', 'permanent')) v(id, n, e, g);
  insert into public.tasks (id, org_id, title, task_type_id, due_at, created_by, primary_owner_id)
  select %3$L, tt.org_id, 'Two windows', tt.id, now() + interval '2 days', m.id, %1$L
  from public.task_types tt join public.members m on m.org_id = tt.org_id and m.role = 'owner' where tt.name = 'Normal' limit 1;
  insert into public.task_assignees (task_id, member_id, is_primary) values (%3$L, %1$L, true);
$q$, pg_temp.id('leaver'), pg_temp.id('taker'), pg_temp.id('task')));

-- Edit task gives the task to the taker; the window's call has compared its list by then. -----------------
create temporary table pid as select p from extensions.dblink('b', 'select pg_backend_pid()') as t(p integer);
select pg_temp.begin_as_owner('a');
select r from extensions.dblink('a', format('select public.task_update_assignment(%L, %L)::text', pg_temp.id('task'),
  jsonb_build_object('assignee_ids', jsonb_build_array((select id from public.members where role = 'owner' and status = 'active' limit 1)),
                     'primary_owner_id', (select id from public.members where role = 'owner' and status = 'active' limit 1)))) as t(r text);
select pg_temp.begin_as_owner('b');
select extensions.dblink_send_query('b', pg_temp.leave_sql());
select is(pg_temp.lock_wait_of((select p from pid)), 'Lock', 'the window''s call waits for the task');
select extensions.dblink_exec('a', 'commit');
select throws_ok($$ select r from extensions.dblink_get_result('b') as t(r text) $$, 'P0001', 'CONFLICT', 'then it reads that the task is somebody else''s');
select count(*) from extensions.dblink_get_result('b', false) as t(r text);
select extensions.dblink_exec('b', 'rollback');
select is((select status::text from public.members where id = pg_temp.id('leaver')), 'active', 'and nothing has moved');
-- Back as it was, for the two windows.
select extensions.dblink_exec('c0', format($q$
  delete from public.task_assignees where task_id = %1$L;
  insert into public.task_assignees (task_id, member_id, is_primary) values (%1$L, %2$L, true);
  update public.tasks set primary_owner_id = %2$L where id = %1$L;
$q$, pg_temp.id('task'), pg_temp.id('leaver')));

-- Two windows ------------------------------------------------------------------------------------------
select pg_temp.begin_as_owner('a');
select is((select r from extensions.dblink('a', pg_temp.leave_sql()) as t(r text)), '{"tasks": 1, "clients": 0, "freelancers": 0}', 'the first window moves the task');
select pg_temp.begin_as_owner('b');
select extensions.dblink_send_query('b', pg_temp.leave_sql());
select is(pg_temp.lock_wait_of((select p from pid)), 'Lock', 'the second waits');
select extensions.dblink_exec('a', 'commit');
select throws_ok($$ select r from extensions.dblink_get_result('b') as t(r text) $$, 'P0001', 'INVALID_STATE', 'then it reads that they have left');
select count(*) from extensions.dblink_get_result('b', false) as t(r text);
select extensions.dblink_exec('b', 'rollback');
select is((select count(*) from public.notifications where recipient_id = pg_temp.id('taker') and kind = 'tasks_handed_over'), 1::bigint, 'one alert, not two');
select is((select primary_owner_id from public.tasks where id = pg_temp.id('task')), pg_temp.id('taker'), 'the task moved once');
select is((select count(*) from public.activity_log where entity = 'members' and entity_id = pg_temp.id('leaver') and action = 'deactivated'), 1::bigint, 'one line in the history');

select pg_temp.cleanup();
select extensions.dblink_disconnect(c) from unnest(array['a', 'b', 'c0']) c;
select * from finish();
rollback;
