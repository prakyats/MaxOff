-- Master export (migration export_record): who may record and read an export (the Owner only: an
-- Admin and Crew get FORBIDDEN; anon and service_role have no execute; both security definer); the
-- row holds the kind, mode, size and section names and nothing else (no content, no amounts);
-- export_state returns the caller's latest of that kind and nothing of another kind; bad input is
-- refused. Neutral names only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner', '10000000-0000-4000-8000-000000000001'),
  ('admin', '10000000-0000-4000-8000-000000000002'),
  ('staff', '10000000-0000-4000-8000-000000000003');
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

create temporary table got (at timestamptz);
-- The expected suggestion, worked out as the system (v7.5 revokes app.is_working_day from members).
create temporary table expected as
select extract(isodow from app.today_ist()) = 1
    or app.today_ist() in (
      select x from (
        select min(g.d::date) as lo, max(g.d::date) as hi
        from generate_series(date_trunc('month', app.today_ist()),
          date_trunc('month', app.today_ist()) + interval '1 month - 1 day', interval '1 day') g(d)
        where app.is_working_day(g.d::date) is not false
      ) w, unnest(array[w.lo, w.hi]) x
    ) as full_today;
grant select on expected to authenticated;
grant all on got to authenticated;

-- Definer, both.
select ok((select prosecdef from pg_proc where oid = 'public.export_record(text, text, integer, text[])'::regprocedure),
  'export_record is security definer');
select ok((select prosecdef from pg_proc where oid = 'public.export_state(text)'::regprocedure),
  'export_state is security definer');

-- The Owner: none yet, then one recorded and read back.
delete from public.activity_log where entity = 'export';
select pg_temp.as_member('owner');
select is((select last_at from public.export_state('everything')), null::timestamptz, 'Owner: no export yet');
insert into got select public.export_record('everything', 'full', 51234, array['today', 'waiting', 'revenue']);
select is((select last_at from public.export_state('everything')), (select max(at) from got), 'Owner: the last export is the one just recorded');
select is((select last_at from public.export_state('other')), null::timestamptz, 'Owner: another kind has none');
select is((select suggest_full from public.export_state('everything')), (select full_today from expected),
  'Owner: Full is suggested on a Monday and the month''s first and last working day');
select lives_ok($$ select public.export_record('everything', 'since_last', 900, array['today']) $$,
  'Owner: Since my last export is recorded');
select pg_temp.as_system();

-- The row: the caller, entity export, the four facts only.
select is((select count(*)::integer from public.activity_log where entity = 'export'), 2, 'two rows');
select is(
  (select meta from public.activity_log where entity = 'export' and meta ->> 'mode' = 'full'),
  '{"kind": "everything", "mode": "full", "bytes": 51234, "sections": ["today", "waiting", "revenue"]}'::jsonb,
  'the row holds kind, mode, size and section names, nothing else');
select is(
  (select array_agg(distinct actor_id) from public.activity_log where entity = 'export'),
  array[pg_temp.fx('owner')], 'the actor is the Owner');
select is((select diff from public.activity_log where entity = 'export' limit 1), '{}'::jsonb, 'no diff');

-- Bad input.
select pg_temp.as_member('owner');
select throws_ok($$ select public.export_record('everything', 'weekly', 1, array['x']) $$, 'P0001', 'INVALID_INPUT', 'a bad mode is refused');
select throws_ok($$ select public.export_record('books', 'full', 1, array['x']) $$, 'P0001', 'INVALID_INPUT', 'an unknown kind is refused');

-- Everyone else.
select pg_temp.as_member('admin');
select throws_ok($$ select public.export_record('everything', 'full', 1, array['x']) $$, 'P0001', 'FORBIDDEN', 'Admin: record refused');
select throws_ok($$ select * from public.export_state('everything') $$, 'P0001', 'FORBIDDEN', 'Admin: read refused');
select pg_temp.as_member('staff');
select throws_ok($$ select public.export_record('everything', 'full', 1, array['x']) $$, 'P0001', 'FORBIDDEN', 'Crew: record refused');
select pg_temp.as_system();
-- v7.5 revokes app.is_working_day from members: export_state still answers (definer).
revoke execute on function app.is_working_day(date) from public, anon, authenticated;
select pg_temp.as_member('owner');
select is((select suggest_full from public.export_state('everything')), (select full_today from expected),
  'with app.is_working_day revoked from authenticated, the suggestion is unchanged');
select pg_temp.as_system();
select ok(not has_function_privilege('anon', 'public.export_record(text, text, integer, text[])', 'execute')
  and not has_function_privilege('service_role', 'public.export_record(text, text, integer, text[])', 'execute')
  and not has_function_privilege('anon', 'public.export_state(text)', 'execute')
  and not has_function_privilege('service_role', 'public.export_state(text)', 'execute'),
  'anon and service_role: no execute');

select * from finish();
rollback;
