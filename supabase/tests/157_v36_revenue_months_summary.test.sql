-- v3.6 (migration v36_revenue_months_summary): the Revenue page's six month rows. Six IST months
-- ending at the asked month, oldest first, a month with nothing a row of zeros; each month's
-- figures equal the Revenue page's own read of that month (revenue_month_read's cycles and project
-- lines, added up as `totalsOf` does). The Owner reads it; the client's Admin, Crew and anon are
-- refused; service_role has no execute; security invoker, stable. Seed members, neutral names.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner', '10000000-0000-4000-8000-000000000001'),
  ('admin', '10000000-0000-4000-8000-000000000002'),
  ('staff', '10000000-0000-4000-8000-000000000003'),
  ('client', '00000000-0000-4000-8000-0000001579a1');
grant select, insert on fx to authenticated, anon, service_role;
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
create function pg_temp.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end;
$$;
create function pg_temp.code(sql text) returns text language plpgsql as $$
begin
  execute sql;
  return 'ok';
exception
  when sqlstate 'P0001' then return sqlerrm;
  when insufficient_privilege then return 'NO_PRIVILEGE';
end;
$$;
-- One month as the Revenue page adds it up: every cycle and project line of revenue_month_read.
create function pg_temp.page_totals(m date) returns table (
  potential numeric, achieved numeric, remaining numeric, on_hold numeric, closed_not_achieved numeric)
language sql stable as $$
  with r as (select public.revenue_month_read(m) as j),
  lines as (
    select (e ->> 'potential')::numeric as potential, (e ->> 'achieved')::numeric as achieved,
      (e ->> 'remaining')::numeric as remaining,
      case when (e ->> 'held')::boolean then (e ->> 'remaining')::numeric else 0 end as on_hold,
      (e ->> 'closed_not_achieved')::numeric as closed_not_achieved
    from r, jsonb_array_elements(r.j -> 'cycles') e
    union all
    select (e ->> 'potential')::numeric, (e ->> 'achieved')::numeric,
      greatest((e ->> 'potential')::numeric - (e ->> 'achieved')::numeric, 0),
      case when (e ->> 'held')::boolean
        then greatest((e ->> 'potential')::numeric - (e ->> 'achieved')::numeric, 0) else 0 end,
      (e ->> 'closed_not_achieved')::numeric
    from r, jsonb_array_elements(r.j -> 'projects') e
  )
  select coalesce(sum(potential), 0)::numeric(12, 2), coalesce(sum(achieved), 0)::numeric(12, 2),
    coalesce(sum(remaining), 0)::numeric(12, 2), coalesce(sum(on_hold), 0)::numeric(12, 2),
    coalesce(sum(closed_not_achieved), 0)::numeric(12, 2)
  from lines;
$$;

insert into public.clients (id, org_id, name, state, admin_id, activated_at)
select pg_temp.fx('client'), m.org_id, 'Months summary 157', 'active', pg_temp.fx('admin'), now()
from public.members m where m.id = pg_temp.fx('owner');

select pg_temp.as_member('admin');
insert into fx values ('p', public.project_create(pg_temp.fx('client'), 'Monthly 157', 'monthly', null, null,
  array['Stage 1'], array['A', 'B']));
insert into fx values ('h', public.project_create(pg_temp.fx('client'), 'Held 157', 'monthly', null, null,
  array['Stage 1'], array['C']));
select pg_temp.as_member('owner');
select public.billing_set_project(pg_temp.fx('p'), 9000, true, null);
select public.billing_set_project(pg_temp.fx('h'), 4000, true, null);
select public.project_hold(pg_temp.fx('h'), 'Client away');

select pg_temp.as_member('owner');
select is((select count(*)::integer from public.revenue_months_summary()), 6, 'six months come back');
select is((select min(month) from public.revenue_months_summary()),
  (app.month_start(app.today_ist()) - interval '5 months')::date, 'oldest first, five months back');
select is((select max(month) from public.revenue_months_summary()), app.month_start(app.today_ist()),
  'ending with this IST month');
select is((select count(*)::integer from public.revenue_months_summary(app.month_start(app.today_ist()) - 40)), 6,
  'any day of a month ends the six at that month');
select results_eq(
  $$ select potential, achieved, remaining, on_hold, closed_not_achieved from public.revenue_months_summary()
     where month = app.month_start(app.today_ist()) $$,
  $$ select * from pg_temp.page_totals(app.month_start(app.today_ist())) $$,
  'this month equals the Revenue page''s own read of it (the held project counted On hold)');
select ok((select on_hold from public.revenue_months_summary() where month = app.month_start(app.today_ist())) >= 4000,
  'a held project''s Remaining is On hold');
select results_eq(
  $$ select potential, achieved, remaining, on_hold, closed_not_achieved from public.revenue_months_summary()
     where month = (app.month_start(app.today_ist()) - interval '3 months')::date $$,
  $$ select * from pg_temp.page_totals((app.month_start(app.today_ist()) - interval '3 months')::date) $$,
  'an earlier month equals the page''s read of it too');

select pg_temp.as_member('admin');
select is(pg_temp.code('select * from public.revenue_months_summary()'), 'FORBIDDEN', 'the client''s Admin is refused');
select pg_temp.as_member('staff');
select is(pg_temp.code('select * from public.revenue_months_summary()'), 'FORBIDDEN', 'Crew are refused');
select pg_temp.as_anon();
select is(pg_temp.code('select * from public.revenue_months_summary()'), 'NO_PRIVILEGE', 'anon may not call it');
select pg_temp.as_system();
select ok(not has_function_privilege('service_role', 'public.revenue_months_summary(date)', 'execute'),
  'service_role may not call it');
select is((select provolatile from pg_proc where oid = 'public.revenue_months_summary(date)'::regprocedure), 's',
  'read only (stable)');
select is((select prosecdef from pg_proc where oid = 'public.revenue_months_summary(date)'::regprocedure), false,
  'security invoker (rows as the caller may read them)');

select * from finish();
rollback;
