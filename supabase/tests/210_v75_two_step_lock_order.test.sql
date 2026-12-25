-- v7.5 (migrations v75_two_step_switch, v75_two_step_own): one person's own choice and the Owner's reset of their
-- lost phone, at the same moment, in two tabs or by two people. Both take that person's row before they look at who
-- has an authenticator app, so they wait for each other, and nobody waits for anybody else's. The reset takes the
-- Owner's row first, and a choice takes only one row, so no two of them can deadlock. Built like 12 (dblink), with no
-- fixtures: a holds the named row; b calls the function; then a lets go, b answers, and everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
create extension if not exists dblink with schema extensions;
select plan(7);

create function pg_temp.conninfo() returns text language sql stable as $$
  select format('hostaddr=%s port=%s dbname=%s user=postgres password=postgres',
                host(inet_server_addr()), inet_server_port(), current_database());
$$;
select extensions.dblink_connect(c, pg_temp.conninfo()) from unnest(array['a', 'b', 'c']) c;
create temporary table b_pid as select pid from extensions.dblink('b', 'select pg_backend_pid()') as t(pid integer);

-- What the function does while a holds that row, whether the other row is still free, and what it answers after.
create function pg_temp.order_of(q text, caller uuid, held uuid, other uuid) returns text language plpgsql as $$
declare
  v_now bigint := floor(extract(epoch from clock_timestamp()));
  v_wait text := 'does not wait';
  v_row text;
  v_answer text;
begin
  perform extensions.dblink_exec('a', 'begin');
  perform * from extensions.dblink('a', format('select id from public.members where id = %L for no key update', held)) as t(id uuid);
  -- Signed in with a code entered just now, as a choice asks.
  perform extensions.dblink_exec('b', 'begin');
  perform extensions.dblink_exec('b', format(
    'set local request.jwt.claim.sub = %L; set local request.jwt.claims = %L; set local role authenticated', caller,
    json_build_object('sub', caller, 'role', 'authenticated', 'aal', 'aal2', 'amr', json_build_array(
      json_build_object('method', 'password', 'timestamp', v_now), json_build_object('method', 'totp', 'timestamp', v_now)))::text));
  perform extensions.dblink_send_query('b', q);
  for i in 1..250 loop
    -- Answered already: it waits for nobody.
    exit when extensions.dblink_is_busy('b') = 0;
    perform pg_stat_clear_snapshot();
    if exists (select 1 from pg_stat_activity s where s.pid = (select pid from b_pid) and s.wait_event_type = 'Lock') then
      v_wait := 'waits';
      exit;
    end if;
    perform pg_sleep(0.02);
  end loop;
  perform extensions.dblink_exec('c', 'begin');
  begin
    perform * from extensions.dblink('c', format('select id from public.members where id = %L for update nowait', other)) as t(id uuid);
    v_row := 'the other row is free';
  exception when others then
    v_row := sqlerrm;
  end;
  perform extensions.dblink_exec('c', 'rollback');
  perform extensions.dblink_exec('a', 'rollback');
  begin
    perform * from extensions.dblink_get_result('b') as t(x text);
    v_answer := 'done';
  exception when others then
    v_answer := sqlerrm;
  end;
  perform * from extensions.dblink_get_result('b', false) as t(x text);
  perform extensions.dblink_exec('b', 'rollback');
  return concat_ws(', ', v_wait, v_row, v_answer);
end;
$$;

select is(pg_temp.order_of('select public.second_step_choose(false)', '10000000-0000-4000-8000-000000000002',
    '10000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001'),
  'waits, the other row is free, done', 'somebody''s own choice waits for their own row, and takes nobody else''s');
select is(pg_temp.order_of('select public.second_step_choose(false)', '10000000-0000-4000-8000-000000000003',
    '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002'),
  'does not wait, the other row is free, done', 'Crews never waits for the Owners');
select is(pg_temp.order_of('select public.second_step_choose(false)', '10000000-0000-4000-8000-000000000002',
    '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003'),
  'does not wait, the other row is free, done', 'nor an Admin''s');
select is(pg_temp.order_of('select public.second_step_switch(false)', '10000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000003'),
  'does not wait, the other row is free, done', 'nor the Owner''s for an Admin''s');
select is(pg_temp.order_of('select public.second_step_reset(''10000000-0000-4000-8000-000000000002'')', '10000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002'),
  'waits, the other row is free, INVALID_STATE', 'the reset of a lost phone (here with none to reset) takes the Owner''s row first');
select is(pg_temp.order_of('select public.second_step_reset(''10000000-0000-4000-8000-000000000002'')', '10000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000003'),
  'waits, the other row is free, INVALID_STATE', 'and waits for a choice that person is making');

-- The written step that turns everybody's off takes the Owner's row first too, as a reset does.
select matches(pg_get_functiondef('app.second_step_all_off()'::regprocedure), 'order by \(m\.role = ''owner''\) desc, m\.id for no key update',
  'and the step that turns it off for everybody starts at the Owner''s row');

select extensions.dblink_disconnect(c) from unnest(array['a', 'b', 'c']) c;
select * from finish();
rollback;
