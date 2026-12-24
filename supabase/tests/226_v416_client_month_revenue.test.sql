-- v4.16 (owner 23 Dec 2026; migration v416_client_month_revenue): revenue_client_month_read, the Owner's hidden
-- money line on a client. It is that client's part of the Revenue page's own month, to the last field, and never
-- another client's; no work this month is no lines; an unknown client is NOT_FOUND. The Admin who runs the
-- client, another Admin, Crew and anon are refused, and no refusal holds a figure. Seed members, neutral names.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner',  '10000000-0000-4000-8000-000000000001'),
  ('admin',  '10000000-0000-4000-8000-000000000002'),
  ('staff',  '10000000-0000-4000-8000-000000000003'),
  ('admin2', '00000000-0000-4000-8000-000000226001'),
  ('client', '00000000-0000-4000-8000-0000002260a1'),
  ('other',  '00000000-0000-4000-8000-0000002260a2'),
  ('quiet',  '00000000-0000-4000-8000-0000002260a3'),
  ('nobody', '00000000-0000-4000-8000-0000002260ff');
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
-- What a call answers when it is refused: its code, and whether its words hold a figure.
create function pg_temp.refused(k text) returns text language plpgsql as $$
declare
  v_detail text;
begin
  perform public.revenue_client_month_read(pg_temp.fx(k));
  return 'ok';
exception
  when sqlstate 'P0001' then
    get stacked diagnostics v_detail = pg_exception_detail;
    return sqlerrm || case when v_detail ~ '[0-9]' then ' with a figure' else '' end;
  when insufficient_privilege then return 'NO_PRIVILEGE';
end;
$$;
-- One client's part of the Revenue page's own read of this month.
create function pg_temp.of_the_page(k text, part text) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(e order by n), '[]'::jsonb)
  from jsonb_array_elements(public.revenue_month_read() -> part) with ordinality as x(e, n)
  where e ->> 'client_id' = pg_temp.fx(k)::text;
$$;

insert into public.members (id, org_id, full_name, email, role, engagement, status, joined_at)
select pg_temp.fx('admin2'), m.org_id, 'Second Admin 226', 'second-admin-226@example.com', 'admin', 'permanent', 'active', now()
from public.members m where m.id = pg_temp.fx('owner');
insert into public.clients (id, org_id, name, state, admin_id, activated_at)
select pg_temp.fx(k), m.org_id, nm, 'active', pg_temp.fx(a), now()
from public.members m, (values ('client', 'Money line 226', 'admin'), ('other', 'Another client 226', 'admin2'),
                               ('quiet', 'Quiet client 226', 'admin')) as x(k, nm, a)
where m.id = pg_temp.fx('owner');

-- The client: a monthly retainer half done with an extra not priced, a one-time film due this month, and one
-- due next month. The other client: a retainer of its own.
select pg_temp.as_member('admin');
insert into fx values ('retainer', public.project_create(pg_temp.fx('client'), 'Monthly 226', 'monthly', null, null,
  array['Stage 1'], array['A', 'B']));
insert into fx values ('film', public.project_create(pg_temp.fx('client'), 'Film 226', 'one_time', null,
  (app.month_start(app.today_ist()) + interval '1 month - 1 day')::date, array['Stage 1'], array['Cut']));
insert into fx values ('next', public.project_create(pg_temp.fx('client'), 'Next month 226', 'one_time', null,
  app.month_start(app.month_start(app.today_ist()) + 40) + 4, array['Stage 1'], array['Cut']));
select pg_temp.as_system();
insert into fx select 'cycle', c.id from public.project_cycles c where c.project_id = pg_temp.fx('retainer');
select pg_temp.as_member('admin');
select public.item_add(pg_temp.fx('cycle'), 'Extra');
select public.item_mark_done((select i.id from public.project_items i where i.cycle_id = pg_temp.fx('cycle') and i.title = 'A'));
select pg_temp.as_member('admin2');
insert into fx values ('theirs', public.project_create(pg_temp.fx('other'), 'Theirs 226', 'monthly', null, null,
  array['Stage 1'], array['A']));
select pg_temp.as_member('owner');
select public.billing_set_project(pg_temp.fx('retainer'), 9000, true, null);
select public.billing_set_project(pg_temp.fx('film'), 20000, true, null);
select public.billing_set_project(pg_temp.fx('next'), 70000, true, null);
select public.billing_set_project(pg_temp.fx('theirs'), 555000, true, null);

-- The Owner ------------------------------------------------------------------------------------------------
select is(public.revenue_client_month_read(pg_temp.fx('client')) ->> 'month', app.month_start(app.today_ist())::text,
  'the Owner: this IST month');
select is(public.revenue_client_month_read(pg_temp.fx('client')) -> 'cycles', pg_temp.of_the_page('client', 'cycles'),
  'its retainer cycles are the Revenue page''s own, field by field');
select is(public.revenue_client_month_read(pg_temp.fx('client')) -> 'projects', pg_temp.of_the_page('client', 'projects'),
  'and its one-time projects too');
select is(jsonb_array_length(public.revenue_client_month_read(pg_temp.fx('client')) -> 'cycles'), 1, 'one cycle this month');
select results_eq(
  $$ select (e ->> 'potential')::numeric, (e ->> 'achieved')::numeric, (e ->> 'not_priced_count')::integer
     from jsonb_array_elements(public.revenue_client_month_read(pg_temp.fx('client')) -> 'cycles') e $$,
  $$ values (9000::numeric, 4500::numeric, 1) $$, 'half of 9,000 done, one added and not priced');
select results_eq(
  $$ select e ->> 'project_name', (e ->> 'potential')::numeric
     from jsonb_array_elements(public.revenue_client_month_read(pg_temp.fx('client')) -> 'projects') e $$,
  $$ values ('Film 226'::text, 20000::numeric) $$, 'the film due this month, never the one of next month');
select ok(public.revenue_client_month_read(pg_temp.fx('client'))::text not like '%Another client 226%'
      and public.revenue_client_month_read(pg_temp.fx('client'))::text not like '%555000%',
  'never another client''s name or amount');
select is((select count(*)::integer from jsonb_array_elements(
    (public.revenue_client_month_read(pg_temp.fx('other')) -> 'cycles') || (public.revenue_client_month_read(pg_temp.fx('other')) -> 'projects')) e
  where e ->> 'client_id' <> pg_temp.fx('other')::text), 0, 'and the other client''s read holds only its own');
select is((public.revenue_client_month_read(pg_temp.fx('quiet')) -> 'cycles') || (public.revenue_client_month_read(pg_temp.fx('quiet')) -> 'projects'),
  '[]'::jsonb, 'a client with no work this month: no lines');
select is(pg_temp.refused('nobody'), 'NOT_FOUND', 'an unknown client: not found');

-- Everyone else --------------------------------------------------------------------------------------------
select pg_temp.as_member('admin');
select is(pg_temp.refused('client'), 'FORBIDDEN', 'the Admin who runs the client is refused, with no figure');
select is(pg_temp.refused('nobody'), 'FORBIDDEN', 'whether or not the client exists');
select pg_temp.as_member('admin2');
select is(pg_temp.refused('client'), 'FORBIDDEN', 'another Admin is refused');
select pg_temp.as_member('staff');
select is(pg_temp.refused('client'), 'FORBIDDEN', 'Crew are refused');
select pg_temp.as_anon();
select is(pg_temp.refused('client'), 'NO_PRIVILEGE', 'anon has no privilege');
select pg_temp.as_system();
select is(pg_temp.refused('client'), 'FORBIDDEN', 'and a caller who is no member is refused');

-- The function itself ----------------------------------------------------------------------------------------
select ok((select not p.prosecdef and p.provolatile = 's' and p.proconfig = array['search_path=""']
           from pg_proc p where p.oid = 'public.revenue_client_month_read(uuid)'::regprocedure),
  'security invoker (the money tables'' own rules stand behind it), stable, with an empty search path');
select ok(has_function_privilege('authenticated', 'public.revenue_client_month_read(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.revenue_client_month_read(uuid)', 'execute'),
  'signed-in members may ask; the function decides');

select * from finish();
rollback;
