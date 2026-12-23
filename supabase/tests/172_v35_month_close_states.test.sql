-- v3.5 "Month close" (migration v35_month_close_states; the locked Reports design, page 11; advisor 3 Dec 2026):
-- public.month_close_states(last_month), the close state of Revenue's six month rows.
--   0. the function: security definer, empty search_path, jsonb; authenticated may call it, anon and PUBLIC not;
--   1. the answer: the first priced month and the closed months of the six only (none before a close);
--   2. a closed month: its latest version and its first close's time, after a correction too; months outside
--      the six are left out; the default is the six ending this month;
--   3. who reads it: the Owner only (Admin, Crew, a freelancer, a deactivated member, no sign-in refused with one
--      wording; anon has no privilege); another organization's Owner sees only their own (nothing).
-- Every name here is neutral.
begin;
create extension if not exists pgtap with schema extensions;
select plan(23);

delete from public.month_snapshots;

delete from public.deliverable_templates;
delete from public.item_reviews;
delete from public.project_item_stage_list;
delete from public.project_item_stages;
delete from public.revenue_overrides;
delete from public.project_advances;
delete from public.item_billing;
delete from public.cycle_billing;
delete from public.project_billing;
delete from public.project_items;
delete from public.project_cycles;
delete from public.project_item_blueprints;
delete from public.project_stages;
delete from public.projects;
delete from public.project_templates;
delete from public.stage_presets;
delete from public.client_work_alerts;
delete from public.task_requests;
delete from public.task_warnings;
delete from public.task_reviews;
delete from public.task_submissions;
delete from public.task_comments;
delete from public.task_stages;
delete from public.task_assignees;
delete from public.tasks;
delete from public.task_templates;
delete from public.member_coordinators;
delete from public.attendance_events;
delete from public.attendance_days;
delete from public.expense_claims;
delete from public.comp_leave_credit_uses;
delete from public.comp_leave_credits;
delete from public.extra_work_notes;
delete from public.leave_requests;
delete from public.session_events;
delete from public.activity_log;
delete from public.field_definitions;
delete from public.client_contacts;
delete from public.client_admin_assignments;
delete from public.client_brand;
delete from public.client_private;
delete from public.client_close_reasons;
delete from public.clients;
update public.organizations set logo_file_id = null;
delete from public.files;
delete from public.eod_reports;
delete from public.notification_deliveries;
delete from public.notifications;
delete from public.push_subscriptions;
delete from public.member_reachability;
delete from public.members;
delete from auth.identities;
create function pg_temp.keys(j jsonb) returns text[] language sql immutable as $$
  select array_agg(k order by k) from jsonb_object_keys(j) k;
$$;
delete from public.holidays;

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner',    '00000000-0000-4000-8000-000000170901'),
  ('admin',    '00000000-0000-4000-8000-000000170902'),
  ('staff',    '00000000-0000-4000-8000-000000170903'),
  ('free',     '00000000-0000-4000-8000-000000170904'),
  ('gone',     '00000000-0000-4000-8000-000000170905'),
  ('org_b',    '00000000-0000-4000-8000-000000170910'),
  ('b_owner',  '00000000-0000-4000-8000-000000170911'),
  ('client',   '00000000-0000-4000-8000-0000001709c1');
insert into fx select 'org', id from public.organizations limit 1;
grant select, insert on fx to authenticated, anon, service_role;

-- The months, from the real IST date: this month (m0) and four before it.
create temporary table mo (key text primary key, d date not null);
insert into mo values ('m0', app.month_start(app.today_ist()));
insert into mo values ('m1', app.month_start((select d from mo where key = 'm0') - 1));
insert into mo values ('m2', app.month_start((select d from mo where key = 'm1') - 1));
insert into mo values ('m3', app.month_start((select d from mo where key = 'm2') - 1));
insert into mo values ('m4', app.month_start((select d from mo where key = 'm3') - 1));
grant select on mo to authenticated, anon, service_role;

create function pg_temp.fx(k text) returns uuid language sql stable as $$
  select id from fx where key = k;
$$;
create function pg_temp.mo(k text) returns date language sql stable as $$
  select d from mo where key = k;
$$;
-- An instant: day `n` (1-based) of this month at an IST time.
create function pg_temp.at(n int, t text) returns timestamptz language sql stable as $$
  select ((pg_temp.mo('m0') + (n - 1))::text || ' ' || t || '+05:30')::timestamptz;
$$;
create function pg_temp.now_at(n int, t text) returns void language sql as $$
  select set_config('app.test_now', pg_temp.at(n, t)::text, true);
$$;
-- The month's word as the reminder says it on day 6 of this month (the year only when it is not today's).
create function pg_temp.word(k text) returns text language sql stable as $$
  select to_char(pg_temp.mo(k), 'FMMonth')
    || case when extract(year from pg_temp.mo(k)) <> extract(year from pg_temp.mo('m0') + 5)
            then to_char(pg_temp.mo(k), ' YYYY') else '' end;
$$;
create function pg_temp.as_member(k text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', pg_temp.fx(k)::text, true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.fx(k), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end;
$$;
create function pg_temp.as_owner_inside(k text) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claim.sub', pg_temp.fx(k)::text, true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.fx(k), 'role', 'authenticated')::text, true);
end;
$$;
create function pg_temp.as_system() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end;
$$;
create function pg_temp.as_nobody() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end;
$$;
create function pg_temp.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end;
$$;
create function pg_temp.err(sql text) returns text language plpgsql as $$
declare
  v_detail text;
begin
  execute sql;
  return 'ok';
exception
  when sqlstate 'P0001' then
    get stacked diagnostics v_detail = pg_exception_detail;
    return sqlerrm || coalesce(': ' || nullif(v_detail, ''), '');
  when insufficient_privilege then return 'NO_PRIVILEGE';
end;
$$;
-- The Owner's reminder now (as the Owner; the caller's role is restored by the next as_*).
create function pg_temp.reminder() returns jsonb language sql as $$
  select public.month_close_reminder();
$$;

-- People: org A (the seed's organization) and org B.
insert into public.organizations (id, name) values (pg_temp.fx('org_b'), 'Other org 170');
insert into auth.users (id, email)
select id, key || '-170@example.com' from fx where key in ('owner', 'admin', 'staff', 'free', 'gone', 'b_owner');
insert into public.members (id, org_id, full_name, email, role, status, engagement, joined_at, deactivated_at) values
  (pg_temp.fx('owner'),   pg_temp.fx('org'),   'Test Owner',  'owner-170@example.com',   'owner', 'active',      'permanent', now() - interval '200 days', null),
  (pg_temp.fx('admin'),   pg_temp.fx('org'),   'Test Admin',  'admin-170@example.com',   'admin', 'active',      'permanent', now(), null),
  (pg_temp.fx('staff'),   pg_temp.fx('org'),   'Test Crew',   'staff-170@example.com',   'staff', 'active',      'permanent', now() - interval '200 days', null),
  (pg_temp.fx('free'),    pg_temp.fx('org'),   'Test Free',   null,                      'staff', 'active',      'freelance', now(), null),
  (pg_temp.fx('gone'),    pg_temp.fx('org'),   'Test Gone',   'gone-170@example.com',    'admin', 'deactivated', 'permanent', now() - interval '9 days', now()),
  (pg_temp.fx('b_owner'), pg_temp.fx('org_b'), 'Other Owner', 'b_owner-170@example.com', 'owner', 'active',      'permanent', now(), null);
select pg_temp.as_owner_inside('owner');
insert into public.clients (id, org_id, name, state, admin_id, activated_at) values
  (pg_temp.fx('client'), pg_temp.fx('org'), 'Client 170', 'active', pg_temp.fx('admin'), now());

-- Org A's money: a monthly retainer with no deliverables (so the digest has no client work to count), its
-- cycles of m1..m4; m3 priced at 7,777 and m1 at 8,888, m2 and m4 with no amount. So the first priced month
-- is m3: m4 is before it, m2 is after it (in the reminder though unpriced).
select pg_temp.as_member('admin');
insert into fx values ('p', public.project_create(pg_temp.fx('client'), 'Monthly 170', 'monthly', null, null,
  array['Stage 1'], array[]::text[]));
select pg_temp.as_member('owner');
select public.billing_set_project(pg_temp.fx('p'), 9000, true, null);
select pg_temp.as_system();
insert into fx select 'c' || k, (app.cycle_create((select p from public.projects p where p.id = pg_temp.fx('p')),
  pg_temp.mo('m' || k), 'schedule', null, true)).id
from generate_series(1, 4) k;
select pg_temp.as_member('owner');
select public.billing_set_cycle_amount(pg_temp.fx('c3'), 7777);
select public.billing_set_cycle_amount(pg_temp.fx('c1'), 8888);
select pg_temp.as_system();



-- ===========================================================================================================
-- 0. The function
-- ===========================================================================================================
select pg_temp.as_system();
select has_function('public', 'month_close_states', array['date'], 'month_close_states(date) exists');
select ok((select p.prosecdef and p.proconfig @> array['search_path=""'] and p.prorettype = 'jsonb'::regtype
           from pg_proc p where p.oid = 'public.month_close_states(date)'::regprocedure),
  'month_close_states: security definer, empty search_path, returns jsonb');
select ok(has_function_privilege('authenticated', 'public.month_close_states(date)', 'execute')
          and not has_function_privilege('anon', 'public.month_close_states(date)', 'execute'),
  'month_close_states: authenticated may call it, anon may not');
select is_empty(
  $$ select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
     where p.oid = 'public.month_close_states(date)'::regprocedure and a.grantee = 0 $$,
  'month_close_states: PUBLIC holds no execute');

-- ===========================================================================================================
-- 1. The answer before any close
-- ===========================================================================================================
select pg_temp.as_member('owner');
select is(pg_temp.keys(public.month_close_states()), array['first_priced_month', 'months'],
  'the answer holds the first priced month and the closed months, nothing else');
select is((public.month_close_states() ->> 'first_priced_month')::date, pg_temp.mo('m3'),
  'the first priced month is m3');
select is(public.month_close_states() -> 'months', '[]'::jsonb, 'nothing closed yet: no month');

-- ===========================================================================================================
-- 2. Closed months: the latest version and the first close
-- ===========================================================================================================
select is(public.month_close(pg_temp.mo('m3')), 1, 'the Owner closes m3');
select is(public.month_close(pg_temp.mo('m1')), 1, 'and m1');
select is(public.month_close_states() -> 'months',
  (select jsonb_agg(jsonb_build_object('month', s.month, 'version', s.version, 'first_closed_at', s.closed_at,
       'potential', s.data #> '{revenue,totals,potential}', 'achieved', s.data #> '{revenue,totals,achieved}')
     order by s.month)
   from public.month_snapshots s where s.org_id = pg_temp.fx('org')),
  'the two closed months, oldest first: version 1, its close time and its saved Potential and Achieved');
select is(pg_temp.keys(public.month_close_states() -> 'months' -> 0),
  array['achieved', 'first_closed_at', 'month', 'potential', 'version'],
  'a month holds its month, version, first close and those two figures only (no other data, no note)');
select public.billing_set_cycle_amount(pg_temp.fx('c3'), 7000);
select is(public.month_correct(pg_temp.mo('m3'), 'The amount was agreed lower.'), 2, 'the Owner corrects m3');
select ok((select (m ->> 'version')::int = 2
                  and (m ->> 'first_closed_at')::timestamptz =
                      (select s.closed_at from public.month_snapshots s where s.month = pg_temp.mo('m3') and s.version = 1)
           from jsonb_array_elements(public.month_close_states() -> 'months') m
           where (m ->> 'month')::date = pg_temp.mo('m3')),
  'after the correction: version 2, with the first close''s time');
select is(jsonb_array_length(public.month_close_states(pg_temp.mo('m2')) -> 'months'), 1,
  'the six months ending at m2 hold m3 only (m1 is later)');
select is(public.month_close_states((pg_temp.mo('m3') - interval '6 months')::date) -> 'months', '[]'::jsonb,
  'six months that end before m3 hold none');
select is(public.month_close_states(pg_temp.mo('m0') + 9), public.month_close_states(),
  'any date of a month means that month; the default is this month');

-- ===========================================================================================================
-- 3. Who reads it
-- ===========================================================================================================
select pg_temp.as_member('admin');
select is(pg_temp.err('select public.month_close_states()'),
  'FORBIDDEN: Only the Owner sees which months are closed.', 'an Admin is refused');
select pg_temp.as_member('staff');
select is(pg_temp.err('select public.month_close_states()'),
  'FORBIDDEN: Only the Owner sees which months are closed.', 'a Crew member is refused');
select pg_temp.as_member('free');
select is(pg_temp.err('select public.month_close_states()'),
  'FORBIDDEN: Only the Owner sees which months are closed.', 'a freelancer is refused');
select pg_temp.as_member('gone');
select is(pg_temp.err('select public.month_close_states()'),
  'FORBIDDEN: Only the Owner sees which months are closed.', 'a deactivated member is refused');
select pg_temp.as_nobody();
select is(pg_temp.err('select public.month_close_states()'),
  'FORBIDDEN: Only the Owner sees which months are closed.', 'no sign-in is refused');
select pg_temp.as_anon();
select is(pg_temp.err('select public.month_close_states()'), 'NO_PRIVILEGE', 'anon has no privilege');
select pg_temp.as_member('b_owner');
select is(public.month_close_states(),
  jsonb_build_object('first_priced_month', null, 'months', '[]'::jsonb),
  'another organization''s Owner sees only their own: nothing priced, nothing closed');

select * from finish();
rollback;
