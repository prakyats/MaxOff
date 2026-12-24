-- The calm Settings (migration settings_overview, 23 Dec 2026; DATA-MODEL §6 "The calm Settings' reads"):
-- public.settings_overview() is what each line of the Settings page says is set now, in one read. Who may call it,
-- which keys each role gets (a key only for a section they may open), and each fact equal to what that section's own
-- page reads for the same person: archived and deleted entries left out, another Admin's client's fields never
-- counted for an Admin, a holiday that is over never "next". Neutral names only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(42);

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner',  '10000000-0000-4000-8000-000000000001'),
  ('admin1', '00000000-0000-4000-8000-000000023601'),
  ('admin2', '00000000-0000-4000-8000-000000023602'),
  ('staff1', '00000000-0000-4000-8000-000000023603'),
  ('staff2', '00000000-0000-4000-8000-000000023604'),
  ('gone',   '00000000-0000-4000-8000-000000023605'),
  ('client1', '00000000-0000-4000-8000-000000023611'),
  ('client2', '00000000-0000-4000-8000-000000023612');
insert into fx select 'org', id from public.organizations limit 1;
insert into fx select 'type', id from public.task_types where org_id = (select id from fx where key = 'org') and archived_at is null order by position limit 1;
grant select on fx to authenticated, anon;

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
-- One fact as a number, for the member acting.
create function pg_temp.n(path text[]) returns integer language sql stable as $$
  select (public.settings_overview() #>> path)::integer;
$$;
-- What the caller's own pages count (the API reads of Job titles, Custom fields and Templates), as the caller.
create function pg_temp.fields_api() returns jsonb language sql stable as $$
  select coalesce(jsonb_object_agg(entity, n), '{}') from (
    select entity, count(*) as n from public.field_definitions where archived_at is null group by entity) d;
$$;
create function pg_temp.templates_api() returns integer language sql stable as $$
  select sum(n)::integer from (
    select count(*) as n from jsonb_array_elements(public.templates_library()->'task_templates') e where e->>'archived_at' is null
    union all select count(*) from jsonb_array_elements(public.templates_library()->'project_templates') e where e->>'archived_at' is null
    union all select count(*) from jsonb_array_elements(public.templates_library()->'deliverable_templates') e where e->>'archived_at' is null) c;
$$;

insert into auth.users (id, email) select id, key || '-236@example.com' from fx where key in ('admin1', 'admin2', 'staff1', 'staff2', 'gone');
insert into public.members (id, org_id, full_name, email, role, status, joined_at, deactivated_at)
select pg_temp.fx(k), pg_temp.fx('org'), initcap(k), k || '-236@example.com', r::public.member_role, s::public.member_status,
       now() - interval '60 days', case when s = 'deactivated' then now() end
from (values ('admin1', 'admin', 'active'), ('admin2', 'admin', 'active'), ('staff1', 'staff', 'active'),
             ('staff2', 'staff', 'active'), ('gone', 'admin', 'deactivated')) as v(k, r, s);
insert into public.clients (id, org_id, name, state, admin_id, activated_at) values
  (pg_temp.fx('client1'), pg_temp.fx('org'), 'Client one 236', 'active', pg_temp.fx('admin1'), now()),
  (pg_temp.fx('client2'), pg_temp.fx('org'), 'Client two 236', 'active', pg_temp.fx('admin2'), now());

-- 1. Who may call it --------------------------------------------------------------------------------
select has_function('public', 'settings_overview', array[]::text[], 'settings_overview() exists');
select is((select prosecdef from pg_proc where oid = 'public.settings_overview()'::regprocedure), false,
  'it runs as the caller (security invoker): each table''s policy decides');
select is((select provolatile from pg_proc where oid = 'public.settings_overview()'::regprocedure), 's', 'a stable read');
select is((select proconfig from pg_proc where oid = 'public.settings_overview()'::regprocedure), array['search_path=""'],
  'the empty search_path');
select ok(has_function_privilege('authenticated', 'public.settings_overview()', 'execute'), 'authenticated may call it');
select ok(not has_function_privilege('anon', 'public.settings_overview()', 'execute'), 'anon may not');
select ok(not has_function_privilege('service_role', 'public.settings_overview()', 'execute'), 'service_role may not');
select pg_temp.as_member('staff1');
select throws_ok($$ select public.settings_overview() $$, 'P0001', 'FORBIDDEN', 'Crew have no Settings: refused');
select pg_temp.as_member('gone');
select throws_ok($$ select public.settings_overview() $$, 'P0001', 'UNAUTHENTICATED', 'a deactivated Admin is refused');
select pg_temp.as_system();

-- 2. Which keys each role gets ------------------------------------------------------------------------
select pg_temp.as_member('owner');
select is((select array_agg(k order by k) from jsonb_object_keys(public.settings_overview()) k),
  array['company', 'drive', 'emails_held_today', 'fields', 'job_titles', 'late_grace_minutes', 'next_holiday', 'pay_day',
        'receipt_above', 'stage_presets', 'task_types', 'templates', 'two_step', 'unreachable', 'weekly_off_days', 'work_end_time',
        'work_start_time', 'working_hours_on'],
  'the Owner: every section''s facts, nothing else');
select pg_temp.as_member('admin1');
select is((select array_agg(k order by k) from jsonb_object_keys(public.settings_overview()) k),
  array['fields', 'job_titles', 'stage_presets', 'templates', 'unreachable'],
  'an Admin: only the four sections they have; no company, hours, days off, receipt, emails or Drive');
select pg_temp.as_system();

-- 3. The Owner's lines: each fact as that section's page reads it -----------------------------------------
select pg_temp.as_member('owner');
select is(public.settings_overview()->>'company', (select name from public.organizations limit 1), 'Company: its name');
select is(public.settings_overview()->'weekly_off_days', (select to_jsonb(weekly_off_days) from public.org_settings limit 1),
  'Days off: the weekly off days');
select is(jsonb_build_array(o->'working_hours_on', o->'work_start_time', o->'work_end_time', o->'late_grace_minutes'),
  (select jsonb_build_array(working_hours_on, work_start_time, work_end_time, late_grace_minutes) from public.org_settings limit 1),
  'Thresholds: the hours and the late grace') from (select public.settings_overview() as o) s;
select is(jsonb_build_array(o->'receipt_above', o->'pay_day'),
  (select jsonb_build_array(expense_receipt_above, expense_pay_day) from public.org_settings limit 1),
  'Expenses: the receipt amount and the pay day') from (select public.settings_overview() as o) s;
select is(public.settings_overview()->'drive', public.drive_status(), 'Google Drive: drive_status() as it is');
select is(pg_temp.n('{job_titles}'), (select count(*)::integer from public.list_items where list_key = 'job_title' and archived_at is null),
  'Job titles: the active ones');
select is(pg_temp.n('{task_types}'), (select count(*)::integer from public.task_types where archived_at is null), 'Task types: the active ones');
select is(public.settings_overview()->'fields', pg_temp.fields_api(), 'Custom fields: active ones by what they are for');
select is(pg_temp.n('{templates}'), pg_temp.templates_api(), 'Templates: the three kinds together');
select is(pg_temp.n('{unreachable}'), (select count(*)::integer from public.reachability_overview() where state <> 'ok'),
  'Notifications: who can''t be reached, as on that page');
select is(pg_temp.n('{emails_held_today}'), (select coalesce(sum(held), 0)::integer from public.emails_held_today()),
  'Notifications: today''s held emails, both limits together');
select pg_temp.as_system();

-- 4. What is added, archived and deleted ----------------------------------------------------------------------
select pg_temp.as_member('owner');
create temporary table before_owner as select public.settings_overview() as o;
select pg_temp.as_member('admin1');
create temporary table before_admin as select public.settings_overview() as o;
select pg_temp.as_system();
grant select on before_owner, before_admin to authenticated;
create function pg_temp.more(who text, path text[]) returns integer language plpgsql stable as $$
declare v integer;
begin
  if who = 'owner' then select coalesce((o #>> path)::integer, 0) into v from before_owner;
  else select coalesce((o #>> path)::integer, 0) into v from before_admin; end if;
  return coalesce(pg_temp.n(path), 0) - v;
end;
$$;

insert into public.list_items (org_id, list_key, name, position, archived_at) values
  (pg_temp.fx('org'), 'job_title', 'Title 236', 'z1', null),
  (pg_temp.fx('org'), 'job_title', 'Archived title 236', 'z2', now()),
  (pg_temp.fx('org'), 'expense_category', 'Category 236', 'z3', null);
insert into public.field_definitions (org_id, entity, client_id, key, label, type, position, archived_at) values
  (pg_temp.fx('org'), 'client', null, 'global_236', 'Global 236', 'text', 'z1', null),
  (pg_temp.fx('org'), 'client', pg_temp.fx('client1'), 'one_236', 'One 236', 'text', 'z2', null),
  (pg_temp.fx('org'), 'client', pg_temp.fx('client2'), 'two_236', 'Two 236', 'text', 'z3', null),
  (pg_temp.fx('org'), 'client', null, 'old_236', 'Old 236', 'text', 'z4', now()),
  (pg_temp.fx('org'), 'item', null, 'item_236', 'Item 236', 'text', 'z5', null);
-- Presets and templates carry their author; the guards that let only that person write one are off for these rows.
set local session_replication_role = replica;
insert into public.stage_presets (org_id, name, stages, created_by, archived_at) values
  (pg_temp.fx('org'), 'Preset 236', array['One'], pg_temp.fx('admin2'), null),
  (pg_temp.fx('org'), 'Archived preset 236', array['One'], pg_temp.fx('admin2'), now());
insert into public.task_templates (org_id, name, task_type_id, created_by, archived_at, deleted_at, deleted_by) values
  (pg_temp.fx('org'), 'Template 236', pg_temp.fx('type'), pg_temp.fx('admin2'), null, null, null),
  (pg_temp.fx('org'), 'Archived template 236', pg_temp.fx('type'), pg_temp.fx('admin2'), now(), null, null),
  (pg_temp.fx('org'), 'Deleted template 236', pg_temp.fx('type'), pg_temp.fx('admin2'), now(), now(), pg_temp.fx('owner'));
insert into public.deliverable_templates (org_id, name, stage_groups, created_by) values
  (pg_temp.fx('org'), 'Deliverable 236', '[{"label":null,"stages":["One"]}]', pg_temp.fx('admin1'));
insert into public.project_templates (org_id, name, recurrence, stages, items, stage_groups, deliverables, created_by) values
  (pg_temp.fx('org'), 'Project 236', 'monthly', '{}', '{}', '[]', '[{"title":"One","stage_groups":null}]', pg_temp.fx('admin1'));
insert into public.task_types (org_id, name, kind, position, archived_at) values
  (pg_temp.fx('org'), 'Type 236', 'normal', 'z1', null),
  (pg_temp.fx('org'), 'Archived type 236', 'normal', 'z2', now());
set local session_replication_role = origin;

select pg_temp.as_member('owner');
select is(pg_temp.more('owner', '{job_titles}'), 1, 'one more title: an archived one and an expense category don''t count');
select is(pg_temp.more('owner', '{task_types}'), 1, 'one more task type, not the archived one');
select is(pg_temp.more('owner', '{fields,client}'), 3, 'the Owner''s client fields: the global one and both clients'', not the archived one');
select is(pg_temp.more('owner', '{fields,item}'), 1, 'and the deliverables'' one');
select is(pg_temp.more('owner', '{stage_presets}'), 1, 'one more preset, not the archived one');
select is(pg_temp.more('owner', '{templates}'), 3, 'one more of each kind of template, not the archived or the deleted one');
select pg_temp.as_member('admin1');
select is(pg_temp.more('admin1', '{job_titles}'), 1, 'an Admin: the same titles');
select is(pg_temp.more('admin1', '{fields,client}'), 2, 'an Admin''s client fields: the global one and their client''s, never another Admin''s client''s');
select is(public.settings_overview()->'fields', pg_temp.fields_api(), 'as their own page reads them');
select is(pg_temp.more('admin1', '{stage_presets}'), 1, 'an Admin: every preset, another''s too, as their page shows them');
select is(pg_temp.more('admin1', '{templates}'), 3, 'and every template');
select pg_temp.as_system();

-- 5. Who can't be reached: the Owner everyone, an Admin the people on their open tasks -------------------------
create function pg_temp.mk(k text, by text, assignee text) returns void language plpgsql as $$
begin
  perform pg_temp.as_member(by);
  perform public.task_create(k, null, pg_temp.fx('type'), null, 'medium', now() + interval '3 days',
    array[pg_temp.fx(assignee)], pg_temp.fx(assignee), null);
  perform pg_temp.as_system();
end;
$$;
select pg_temp.as_member('admin1');
select is(pg_temp.n('{unreachable}'), 0, 'an Admin with no open task: nobody of theirs, although others can''t be reached');
select pg_temp.mk('task one 236', 'admin1', 'staff1');
select pg_temp.mk('task two 236', 'admin2', 'staff2');
select pg_temp.as_member('admin1');
select is(pg_temp.n('{unreachable}'), 1, 'an Admin: the one person on their open task, never the one on another Admin''s');
select is(pg_temp.n('{unreachable}'), (select count(*)::integer from public.reachability_overview() where state <> 'ok'),
  'the number of rows their Notifications page lists');
select pg_temp.as_member('owner');
select is(pg_temp.n('{unreachable}'), (select count(*)::integer from public.reachability_overview() where state <> 'ok'),
  'the Owner: everyone, as their page lists them');
select pg_temp.as_system();

-- 6. The next holiday -------------------------------------------------------------------------------------------
delete from public.holidays;
select pg_temp.as_member('owner');
select is(public.settings_overview()->'next_holiday', 'null'::jsonb, 'no holiday ahead: null, and the line says only the weekly off days');
select pg_temp.as_system();
insert into public.holidays (org_id, date, name) values
  (pg_temp.fx('org'), app.today_ist() - 1, 'Over 236'),
  (pg_temp.fx('org'), app.today_ist() + 40, 'Later 236'),
  (pg_temp.fx('org'), app.today_ist() + 9, 'Next 236');
select pg_temp.as_member('owner');
select is(public.settings_overview()->'next_holiday', jsonb_build_object('date', app.today_ist() + 9, 'name', 'Next 236'),
  'the nearest one ahead, never one that is over');
select pg_temp.as_system();
insert into public.holidays (org_id, date, name) values (pg_temp.fx('org'), app.today_ist(), 'Today 236');
select pg_temp.as_member('owner');
select is(public.settings_overview()->'next_holiday'->>'name', 'Today 236', 'today''s own holiday counts until it is over');
select pg_temp.as_system();

-- 7. A role that loses a key loses its line, and only that one --------------------------------------------------
delete from public.role_permissions where role = 'admin' and permission in ('notifications.reachability', 'templates.manage');
select pg_temp.as_member('admin1');
select is((select array_agg(k order by k) from jsonb_object_keys(public.settings_overview()) k),
  array['fields', 'job_titles', 'stage_presets'], 'without reachability and templates.manage: those two facts are gone, nothing fails');
select pg_temp.as_system();
delete from public.role_permissions where role = 'admin' and permission = 'lists.manage';
select pg_temp.as_member('admin1');
select throws_ok($$ select public.settings_overview() $$, 'P0001', 'FORBIDDEN', 'with no Settings key left: refused');
select pg_temp.as_system();

select * from finish();
rollback;
