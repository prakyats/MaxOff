-- v7.5 (migration v75_two_step_switch): the Owner's switch, an Admin's own choice and the reset of somebody's
-- lost phone, at the same moment, in two tabs or by two people. Each takes the Owner's row before the row of the
-- person it is about, so they wait for each other, never deadlock, and the switch never counts an authenticator
-- app that is just going. Built like 12 (dblink), with no fixtures: a holds the Owner's row, as the switch does;
-- b calls the function and must be waiting; c can still lock the Admin's row (FOR UPDATE NOWAIT), which proves b
-- has not taken it. Then a lets go, b answers, and everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
create extension if not exists dblink with schema extensions;
select plan(3);

create function pg_temp.conninfo() returns text language sql stable as $$
  select format('hostaddr=%s port=%s dbname=%s user=postgres password=postgres',
                host(inet_server_addr()), inet_server_port(), current_database());
$$;
select extensions.dblink_connect(c, pg_temp.conninfo()) from unnest(array['a', 'b', 'c']) c;
create temporary table b_pid as select pid from extensions.dblink('b', 'select pg_backend_pid()') as t(pid integer);

-- What the function does while a holds the Owner's row, and what it answers after.
create function pg_temp.order_of(q text, caller uuid) returns text language plpgsql as $$
declare
  v_owner uuid := '10000000-0000-4000-8000-000000000001';
  v_admin uuid := '10000000-0000-4000-8000-000000000002';
  v_now bigint := floor(extract(epoch from clock_timestamp()));
  v_wait text := 'does not wait';
  v_row text;
  v_answer text;
begin
  perform extensions.dblink_exec('a', 'begin');
  perform * from extensions.dblink('a', format('select id from public.members where id = %L for no key update', v_owner)) as t(id uuid);
  -- Signed in with a code entered just now, as each of the three asks.
  perform extensions.dblink_exec('b', 'begin');
  perform extensions.dblink_exec('b', format(
    'set local request.jwt.claim.sub = %L; set local request.jwt.claims = %L; set local role authenticated', caller,
    json_build_object('sub', caller, 'role', 'authenticated', 'aal', 'aal2', 'amr', json_build_array(
      json_build_object('method', 'password', 'timestamp', v_now), json_build_object('method', 'totp', 'timestamp', v_now)))::text));
  perform extensions.dblink_send_query('b', q);
  for i in 1..250 loop
    perform pg_stat_clear_snapshot();
    if exists (select 1 from pg_stat_activity s where s.pid = (select pid from b_pid) and s.wait_event_type = 'Lock') then
      v_wait := 'waits';
      exit;
    end if;
    perform pg_sleep(0.02);
  end loop;
  perform extensions.dblink_exec('c', 'begin');
  begin
    perform * from extensions.dblink('c', format('select id from public.members where id = %L for update nowait', v_admin)) as t(id uuid);
    v_row := 'has not taken the Admin''s row';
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

select is(pg_temp.order_of('select public.second_step_switch(false)', '10000000-0000-4000-8000-000000000001'),
  'waits, has not taken the Admin''s row, done', 'the Owner''s switch takes the Owner''s row first');
select is(pg_temp.order_of('select public.second_step_choose(false)', '10000000-0000-4000-8000-000000000002'),
  'waits, has not taken the Admin''s row, done', 'so does an Admin''s own choice');
select is(pg_temp.order_of('select public.second_step_reset(''10000000-0000-4000-8000-000000000002'')', '10000000-0000-4000-8000-000000000001'),
  'waits, has not taken the Admin''s row, INVALID_STATE', 'and the reset of a lost phone (here with none to reset)');

select extensions.dblink_disconnect(c) from unnest(array['a', 'b', 'c']) c;
select * from finish();
rollback;
