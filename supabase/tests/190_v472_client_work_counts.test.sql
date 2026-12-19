-- v4.7.2 (the Owner's audit of 19 Dec 2026; migration v472_client_work_counts; DATA-MODEL §5
-- "client_work_counts"): public.client_work_counts() is the Clients list's read. Who may call it
-- (authenticated only), that it runs as the caller (security invoker), what each role reads (the
-- Owner every client, an Admin their own, Crew nothing), total/done/closed over the current cycles as
-- client_work_summary gives them, and open_items, late and next_planned over ANY cycle of a working
-- project: an earlier period's open and late items counted, carried, cancelled and done ones left
-- out, a held project's late left out, a finished project left out. Neutral names only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner',    '10000000-0000-4000-8000-000000000001'),
  ('admin',    '10000000-0000-4000-8000-000000000002'),
  ('staff',    '10000000-0000-4000-8000-000000000003'),
  ('admin2',   '00000000-0000-4000-8000-000000019002'),
  ('client_a', '00000000-0000-4000-8000-0000000190a1'),
  ('client_b', '00000000-0000-4000-8000-0000000190b1'),
  ('client_c', '00000000-0000-4000-8000-0000000190c1'),
  ('client_d', '00000000-0000-4000-8000-0000000190d1'),
  ('client_e', '00000000-0000-4000-8000-0000000190e1');
insert into fx select 'org', id from public.organizations limit 1;
grant select, insert on fx to authenticated, anon;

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
create function pg_temp.item(t text) returns uuid language sql stable security definer as $$
  select i.id from public.project_items i where i.title = $1 order by i.created_at desc, i.id limit 1;
$$;
-- This file's clients' rows only, as "key:total/done/closed/open/late/next".
create function pg_temp.counts(on_date date default app.today_ist()) returns text[] language sql stable as $$
  select coalesce(array_agg(f.key || ':' || s.total || '/' || s.done || '/' || s.closed || '/' || s.open_items
                            || '/' || s.late || '/' || coalesce(s.next_planned::text, '-') order by f.key), '{}')
  from public.client_work_counts(on_date) s join fx f on f.id = s.client_id;
$$;

-- Fixtures, written as the migration owner -------------------------------------------------------------
insert into auth.users (id, email) values (pg_temp.fx('admin2'), 'admin2-19002@example.com');
insert into public.members (id, org_id, full_name, email, role, status, joined_at) values
  (pg_temp.fx('admin2'), pg_temp.fx('org'), 'Second Admin', 'admin2-19002@example.com', 'admin', 'active', now());
insert into public.clients (id, org_id, name, state, admin_id, activated_at) values
  (pg_temp.fx('client_a'), pg_temp.fx('org'), 'Counts Alpha',   'active', pg_temp.fx('admin'),  now()),
  (pg_temp.fx('client_b'), pg_temp.fx('org'), 'Counts Bravo',   'active', pg_temp.fx('admin2'), now()),
  (pg_temp.fx('client_c'), pg_temp.fx('org'), 'Counts Charlie', 'active', pg_temp.fx('admin'),  now()),
  (pg_temp.fx('client_d'), pg_temp.fx('org'), 'Counts Delta',   'active', pg_temp.fx('admin'),  now()),
  (pg_temp.fx('client_e'), pg_temp.fx('org'), 'Counts Echo',    'active', pg_temp.fx('admin'),  now());

select pg_temp.as_member('admin');
select public.project_create(pg_temp.fx('client_a'), 'Alpha film', 'one_time', null, app.today_ist() + 20,
  '{}'::text[], array['A late', 'A soon', 'A later', 'A done', 'A closed', 'A undated', 'A carried']);
select public.project_create(pg_temp.fx('client_a'), 'Alpha dropped', 'one_time', null, app.today_ist() + 20,
  '{}'::text[], array['Dropped one', 'Dropped two']);
select public.project_create(pg_temp.fx('client_c'), 'Charlie film', 'one_time', null, app.today_ist() + 20,
  '{}'::text[], array['C one']);
select public.project_create(pg_temp.fx('client_e'), 'Echo reels', 'monthly', null, null,
  '{}'::text[], array['E reel']);
select public.project_create(pg_temp.fx('client_d'), 'Delta posts', 'monthly', null, null,
  '{}'::text[], array['D undated']);
select public.item_update(pg_temp.item('A late'),  jsonb_build_object('planned_date', app.today_ist() - 2));
select public.item_update(pg_temp.item('A soon'),  jsonb_build_object('planned_date', app.today_ist() + 3));
select public.item_update(pg_temp.item('A later'), jsonb_build_object('planned_date', app.today_ist() + 5));
select public.item_update(pg_temp.item('A done'),  jsonb_build_object('planned_date', app.today_ist() + 1));
select public.item_mark_done(pg_temp.item('A done'));
select public.item_cancel(pg_temp.item('A closed'), 'Not needed');
select pg_temp.as_member('admin2');
select public.project_create(pg_temp.fx('client_b'), 'Bravo film', 'one_time', null, app.today_ist() + 20,
  '{}'::text[], array['B one']);
select pg_temp.as_system();
-- A carried item (carry_forward), a cancelled project and a completed one, as the system.
update public.project_items
set state = 'carried', carry_decision = 'carry_forward', carry_decided_by = pg_temp.fx('owner'), carry_decided_at = now()
where id = pg_temp.item('A carried');
update public.projects set state = 'cancelled', cancelled_at = now(), cancelled_by = pg_temp.fx('owner'),
  cancelled_reason = 'Dropped'
where name = 'Alpha dropped';
update public.projects set state = 'completed', completed_at = now(), completed_by = pg_temp.fx('owner')
where name = 'Charlie film';

-- Echo's monthly cycle moved into an earlier period: its open item is now earlier-period work.
update public.project_cycles
set period_start = app.today_ist() - 60, period_end = app.today_ist() - 31
where project_id = (select id from public.projects where name = 'Echo reels');
update public.project_items set planned_date = app.today_ist() - 40 where title = 'E reel';
-- Delta's monthly cycle ended last month with its one item still open and never dated: a forgotten,
-- uncarried leftover (owner decision 19 Dec 2026: overdue everywhere).
update public.project_cycles
set period_start = app.today_ist() - 45, period_end = app.today_ist() - 15
where project_id = (select id from public.projects where name = 'Delta posts');

-- Who may call it ---------------------------------------------------------------------------------------
select has_function('public', 'client_work_counts', array['date'], 'client_work_counts(date) exists');
select is((select prosecdef from pg_proc where oid = 'public.client_work_counts(date)'::regprocedure), false,
  'client_work_counts() is security invoker: RLS decides every row it adds up');
select ok(has_function_privilege('authenticated', 'public.client_work_counts(date)', 'execute'),
  'authenticated may execute client_work_counts()');
select ok(not has_function_privilege('anon', 'public.client_work_counts(date)', 'execute'),
  'anon may not execute client_work_counts()');
select ok(not has_function_privilege('service_role', 'public.client_work_counts(date)', 'execute'),
  'service_role may not execute client_work_counts()');
set local role anon;
select set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
select throws_ok($$ select * from public.client_work_counts() $$, '42501', null, 'anon is refused');
select pg_temp.as_system();

-- The Owner: every client ------------------------------------------------------------------------------
select pg_temp.as_member('owner');
select is(pg_temp.counts(),
  array['client_a:5/1/1/4/1/' || (app.today_ist() + 3), 'client_b:1/0/0/1/0/' || (app.today_ist() + 20),
        'client_d:0/0/0/1/1/-', 'client_e:0/0/0/1/1/-'],
  'Owner: every client; open and late over any cycle, done/total over the current ones');
select is((select late from public.client_work_counts() where client_id = pg_temp.fx('client_d')), 1,
  'an undated open item of an ended cycle is late: it takes its cycle''s end as its date (the Overview''s rule)');
select is(
  (select late from public.client_work_counts() where client_id = pg_temp.fx('client_d')),
  (select sum(b.overdue_outside + b.overdue)::integer from public.report_client_board_v3(
     date_trunc('month', app.today_ist())::date, app.today_ist(),
     (date_trunc('month', app.today_ist()) - interval '1 month')::date,
     (date_trunc('month', app.today_ist()) - interval '1 day')::date) b
   where b.client_id = pg_temp.fx('client_d')),
  'the list''s late equals the Overview''s overdue for that client (one definition)');
select is((select open_items from public.client_work_counts() where client_id = pg_temp.fx('client_a')), 4,
  'open: the four open items (late, soon, later, undated); not the done, cancelled or carried one');
select is((select total - done - closed from public.client_work_counts() where client_id = pg_temp.fx('client_a')), 3,
  'the old total − done − closed fell one short (the cancelled item subtracted twice)');
select is((select late from public.client_work_counts() where client_id = pg_temp.fx('client_e')), 1,
  'an earlier period''s open item past its date is late (the list said Nothing due)');
select is((select total from public.client_work_counts() where client_id = pg_temp.fx('client_e')), 0,
  'and it is not in this cycle''s total');
select ok(not exists (select 1 from public.client_work_counts() where client_id = pg_temp.fx('client_c')),
  'a client whose only project is completed has no row');
select pg_temp.as_system();

-- A held project's late items read On hold, not late ---------------------------------------------------
update public.projects set held_at = now(), held_by = pg_temp.fx('owner'), hold_reason = 'Waiting' where name = 'Echo reels';
select pg_temp.as_member('owner');
select is((select open_items || '/' || late from public.client_work_counts() where client_id = pg_temp.fx('client_e')),
  '1/0', 'a held project''s item stays open but is not counted late');
select pg_temp.as_system();
update public.projects set held_at = null, held_by = null, hold_reason = null where name = 'Echo reels';

-- An Admin: their own clients only --------------------------------------------------------------------
select pg_temp.as_member('admin');
select is(pg_temp.counts(), array['client_a:5/1/1/4/1/' || (app.today_ist() + 3), 'client_d:0/0/0/1/1/-', 'client_e:0/0/0/1/1/-'],
  'Admin: their own clients, counted the same; not another Admin''s');
select pg_temp.as_member('admin2');
select is(pg_temp.counts(), array['client_b:1/0/0/1/0/' || (app.today_ist() + 20)], 'the other Admin: their client only; an undated item is due on the delivery date');
select pg_temp.as_system();
update public.client_admin_assignments set to_at = now() where client_id = pg_temp.fx('client_b') and to_at is null;
update public.clients set admin_id = null where id = pg_temp.fx('client_b');
select pg_temp.as_member('admin2');
select is(pg_temp.counts(), '{}'::text[], 'an Admin no longer assigned reads nothing of that client');
select pg_temp.as_system();

-- Crew: nothing ---------------------------------------------------------------------------------------
select pg_temp.as_member('staff');
select is((select count(*) from public.client_work_counts())::integer, 0, 'Crew: no row (no projects.manage)');
select pg_temp.as_system();

select * from finish();
rollback;
