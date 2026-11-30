-- v3.0.1 The Owner as a client's assignee (owner decision 2026-11-30, GitHub #89 comment 7275905224;
-- migration owner_client_assignee). clients.admin_id may name the active Owner: he assigns himself
-- (a draft he creates, Assign / Change Admin, a hand-over target), the client activates and
-- reactivates, and he is never told about his own assignment. Only clients.manage assigns: an Admin
-- (or Crew) naming the Owner, or handing a client to him, is FORBIDDEN; an Admin's client_create still
-- assigns that Admin. An Admin never sees an Owner-run client. Crew are never a target. anon calls
-- nothing. The 08:00 alerts treat an Owner-run client as the Owner's own (Q9): the cycle-ready notice,
-- the E1 reminder, the unfinished-items prompt reach him; no E1 or E2 escalation about himself; E3
-- sends him the reminder, not the escalation. An Admin's client still escalates as before.
begin;
\ir lib/lock-job-tables.psql
create extension if not exists pgtap with schema extensions;
select plan(56);

-- 7A: client work rows reference clients and members, and the presets the organization (a
-- Playwright run leaves some behind).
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
delete from auth.users;
delete from public.activity_log;

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner',      '00000000-0000-4000-8000-000000009001'),
  ('admin',      '00000000-0000-4000-8000-000000009002'),
  ('admin2',     '00000000-0000-4000-8000-000000009003'),
  ('staff',      '00000000-0000-4000-8000-000000009004'),
  ('client_o',   '00000000-0000-4000-8000-0000000090a1'),
  ('client_a',   '00000000-0000-4000-8000-0000000090b1'),
  ('client_b',   '00000000-0000-4000-8000-0000000090c1');
insert into fx select 'org', id from public.organizations limit 1;
grant select, insert on fx to authenticated, anon, service_role;

create function pg_temp.fx(k text) returns uuid language sql stable as $$
  select id from fx where key = k;
$$;

create function pg_temp.as_member(k text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', pg_temp.fx(k)::text, true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.fx(k), 'role', 'authenticated')::text, true);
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

-- Reads as the system, whatever role the test is in.
create function pg_temp.n(k text, kind text default null) returns bigint language sql stable security definer as $$
  select count(*) from public.notifications x
  where x.recipient_id = pg_temp.fx(k) and ($2 is null or x.kind = $2);
$$;
create function pg_temp.last(k text, kind text) returns public.notifications language sql stable security definer as $$
  select x.* from public.notifications x
  where x.recipient_id = pg_temp.fx(k) and x.kind = $2 order by x.created_at desc, x.id desc limit 1;
$$;
create function pg_temp.project(p text) returns public.projects language sql stable security definer as $$
  select x.* from public.projects x where x.id = pg_temp.fx($1);
$$;
create function pg_temp.cycle_of(p text, d date) returns public.project_cycles language sql stable security definer as $$
  select c.* from public.project_cycles c where c.project_id = pg_temp.fx($1) and c.period_start is not distinct from $2;
$$;
create function pg_temp.clear() returns void language plpgsql security definer as $$
begin
  delete from public.notification_deliveries;
  delete from public.notifications;
end;
$$;
-- 08:00 IST on today + k.
create function pg_temp.s(k integer) returns timestamptz language sql stable as $$
  select ((app.today_ist() + k)::timestamp + time '08:00') at time zone 'Asia/Kolkata';
$$;

delete from public.client_work_alerts;
update public.org_settings set item_overdue_escalate_hours = 24, cycle_decide_escalate_days = 2;

insert into auth.users (id, email)
select id, key || '@example.com' from fx where key not in ('org') and key not like 'client_%';
insert into public.members (id, org_id, full_name, email, role, status, joined_at) values
  (pg_temp.fx('owner'),  pg_temp.fx('org'), 'Prishit Owner', 'owner@example.com',  'owner', 'active', now()),
  (pg_temp.fx('admin'),  pg_temp.fx('org'), 'Ravi Admin',    'admin@example.com',  'admin', 'active', now()),
  (pg_temp.fx('admin2'), pg_temp.fx('org'), 'Other Admin',   'admin2@example.com', 'admin', 'active', now()),
  (pg_temp.fx('staff'),  pg_temp.fx('org'), 'Test Crew',     'staff@example.com',  'staff', 'active', now());
insert into public.clients (id, org_id, name, state, admin_id, activated_at) values
  (pg_temp.fx('client_a'), pg_temp.fx('org'), 'Sharma Weddings', 'active', pg_temp.fx('admin'),  now()),
  (pg_temp.fx('client_b'), pg_temp.fx('org'), 'Blue Bakery',     'active', pg_temp.fx('admin2'), now());
update public.client_admin_assignments set from_at = now() - interval '90 days';
delete from public.activity_log;

-- The check: an active Admin or the Owner ------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'app.client_check_admin(uuid, uuid)', 'execute')
          and not has_function_privilege('anon', 'public.client_assign_admin(uuid, uuid)', 'execute')
          and not has_function_privilege('anon', 'public.client_hand_over(uuid, jsonb)', 'execute')
          and not has_function_privilege('anon', 'public.client_activate(uuid)', 'execute'),
  'anon calls none of the assigning functions');
select ok(has_function_privilege('authenticated', 'app.client_check_admin(uuid, uuid)', 'execute')
          and not has_function_privilege('authenticated', 'app.client_work_alerts(timestamptz)', 'execute')
          and has_function_privilege('service_role', 'app.client_work_alerts(timestamptz)', 'execute'),
  'the check stays callable by members; the alert job stays service_role only');

select pg_temp.as_member('owner');
select lives_ok(
  $$ insert into public.clients (id, name, admin_id) values (pg_temp.fx('client_o'), 'Owner Studio', pg_temp.fx('owner')) $$,
  'the Owner creates a draft he runs himself');
select pg_temp.as_system();
select results_eq(
  $$ select state::text, admin_id from public.clients where id = pg_temp.fx('client_o') $$,
  $$ values ('draft', pg_temp.fx('owner')) $$,
  'a draft, run by the Owner');
select results_eq(
  $$ select admin_id, assigned_by, to_at is null from public.client_admin_assignments where client_id = pg_temp.fx('client_o') $$,
  $$ values (pg_temp.fx('owner'), pg_temp.fx('owner'), true) $$,
  'its first assignment row names the Owner');
select pg_temp.as_member('owner');
select throws_ok(
  $$ insert into public.clients (name, admin_id) values ('Crew Run', pg_temp.fx('staff')) $$,
  'P0001', 'VALIDATION', 'Crew still cannot run a client');
select is(public.client_activate(pg_temp.fx('client_o')), 'active'::public.client_state,
  'an Owner-run client activates (it counts as assigned)');
select is(public.client_close(pg_temp.fx('client_o')), 'inactive'::public.client_state, 'closed');
select is(public.client_reactivate(pg_temp.fx('client_o')), 'active'::public.client_state,
  'and reactivates with the Owner running it');

-- Assigning himself, and back: never told about his own move ---------------------------------------------------
select pg_temp.as_system();
select pg_temp.clear();
select pg_temp.as_member('owner');
select isnt(public.client_assign_admin(pg_temp.fx('client_a'), pg_temp.fx('owner')), null,
  'the Owner takes an Admin''s client himself');
select pg_temp.as_system();
select is((select admin_id from public.clients where id = pg_temp.fx('client_a')), pg_temp.fx('owner'), 'he runs it now');
select is((select count(*) from public.client_admin_assignments where client_id = pg_temp.fx('client_a') and to_at is null
           and admin_id = pg_temp.fx('owner')), 1::bigint, 'the open assignment row names him');
select is(pg_temp.n('owner'), 0::bigint, 'no "You now run" to himself (the actor is never told)');
select is(pg_temp.n('admin', 'client_admin_removed'), 1::bigint, 'the previous Admin is told, as before');
select pg_temp.as_member('owner');
select throws_ok($$ select public.client_assign_admin(pg_temp.fx('client_a'), pg_temp.fx('owner')) $$,
  'P0001', 'INVALID_STATE', 'assigning him again is refused (he already runs it)');
select pg_temp.as_system();
select pg_temp.clear();
select pg_temp.as_member('owner');
select isnt(public.client_assign_admin(pg_temp.fx('client_a'), pg_temp.fx('admin')), null, 'and hands it back to Ravi');
select pg_temp.as_system();
select is(pg_temp.n('admin', 'client_admin_assigned'), 1::bigint, 'Ravi is told he runs it');
select is(pg_temp.n('owner'), 0::bigint, 'the Owner is not told he no longer does');

-- The hand-over: the Owner as a target, for the Owner only -------------------------------------------------------
select pg_temp.clear();
select pg_temp.as_member('owner');
select is(public.client_hand_over(pg_temp.fx('admin2'),
  jsonb_build_array(jsonb_build_object('client_id', pg_temp.fx('client_b'), 'admin_id', pg_temp.fx('owner')))), 1,
  'the Owner takes a departing Admin''s client in a hand-over');
select pg_temp.as_system();
select is((select admin_id from public.clients where id = pg_temp.fx('client_b')), pg_temp.fx('owner'), 'he runs it');
select is(pg_temp.n('owner'), 0::bigint, 'and is not told about his own hand-over');
select is(pg_temp.n('admin2', 'client_admin_removed'), 1::bigint, 'the departing Admin is told once');

-- Only the Owner assigns: an Admin or Crew never names the Owner -------------------------------------------------
select pg_temp.as_member('admin');
select throws_ok($$ select public.client_assign_admin(pg_temp.fx('client_a'), pg_temp.fx('owner')) $$,
  'P0001', 'FORBIDDEN', 'an Admin cannot hand their client to the Owner');
select throws_ok($$ select public.client_hand_over(pg_temp.fx('admin'),
  jsonb_build_array(jsonb_build_object('client_id', pg_temp.fx('client_a'), 'admin_id', pg_temp.fx('owner')))) $$,
  'P0001', 'FORBIDDEN', 'nor through a hand-over');
select throws_ok($$ insert into public.clients (name, admin_id) values ('Admin For Owner', pg_temp.fx('owner')) $$,
  '42501', null, 'nor create a client run by the Owner (the API insert is clients.manage)');
select pg_temp.as_member('staff');
select throws_ok($$ select public.client_assign_admin(pg_temp.fx('client_a'), pg_temp.fx('owner')) $$,
  'P0001', 'FORBIDDEN', 'Crew cannot either');
select pg_temp.as_member('admin');
select lives_ok($$ insert into fx values ('client_n', public.client_create(jsonb_build_object('name', 'Ravi New Cafe'))) $$,
  'an Admin creates a client');
select pg_temp.as_system();
select results_eq(
  $$ select state::text, admin_id from public.clients where id = pg_temp.fx('client_n') $$,
  $$ values ('active', pg_temp.fx('admin')) $$,
  'it is Active and the Admin''s own, as before');

-- Visibility: an Admin never sees an Owner-run client ---------------------------------------------------------------
select pg_temp.as_member('admin');
select is((select count(*) from public.clients where id in (pg_temp.fx('client_o'), pg_temp.fx('client_b'))), 0::bigint,
  'an Admin reads no Owner-run client');
select is(app.client_visible(pg_temp.fx('client_o')), false, 'app.client_visible says no');
select is((select count(*) from public.client_labels where id = pg_temp.fx('client_o')), 0::bigint, 'nor its label');
select is((select count(*) from public.client_admin_assignments where client_id = pg_temp.fx('client_o')), 0::bigint,
  'nor its assignment history');
select is((select count(*) from public.clients where id = pg_temp.fx('client_a')), 1::bigint, 'their own client, as before');
select pg_temp.as_member('admin2');
select is((select count(*) from public.clients where id = pg_temp.fx('client_b')), 0::bigint,
  'the Admin who handed it over no longer reads it');
select pg_temp.as_member('owner');
select is((select count(*) from public.clients where id in (pg_temp.fx('client_o'), pg_temp.fx('client_a'), pg_temp.fx('client_b'))),
  3::bigint, 'the Owner reads every client');

-- The 08:00 alerts: an Owner-run client is his own (Q9) --------------------------------------------------------------
select pg_temp.as_system();
create temporary table t as
select (app.period_start('monthly', app.today_ist()) - interval '3 month')::date as old_month;
grant select on t to authenticated;
select pg_temp.as_member('owner');
insert into fx values
  ('po', public.project_create(pg_temp.fx('client_o'), 'Owner reels', 'monthly', null, null, '{}', array['Reel 1'])),
  ('po1', public.project_create(pg_temp.fx('client_o'), 'Owner film', 'one_time', null, app.today_ist() + 30)),
  ('pa', public.project_create(pg_temp.fx('client_a'), 'Monthly reels', 'monthly', null, null, '{}', array['Reel 1']));
insert into fx values
  ('olate', public.item_add((pg_temp.cycle_of('po', app.period_start('monthly', app.today_ist()))).id, 'O late', app.today_ist() - 11));
select pg_temp.as_member('admin');
insert into fx values
  ('alate', public.item_add((pg_temp.cycle_of('pa', app.period_start('monthly', app.today_ist()))).id, 'A late', app.today_ist() - 11));
select pg_temp.as_system();
-- Made long ago (M1 arms at now(); these runs are on past mornings), and the clients have had their
-- current runner for months (Q11 counts a notice only after the assignment).
update public.client_admin_assignments
set from_at = now() - interval '90 days', to_at = case when to_at is not null then now() - interval '90 days' end;
update public.project_items set overdue_armed_at = now() - interval '90 days';
update public.projects set delivery_armed_at = now() - interval '90 days';
select app.cycle_create(pg_temp.project('po'), (select old_month from t), 'schedule', null);
select app.cycle_create(pg_temp.project('pa'), (select old_month from t), 'schedule', null);
update public.project_cycles set ready_armed_at = null;
select pg_temp.clear();

-- The unfinished-items prompt (08:05) and E2.
select app.cycle_close_prompt(pg_temp.s(-20));
select is(pg_temp.n('owner', 'items_to_decide'), 1::bigint, 'the unfinished-items prompt reaches the Owner for his client');
select is(pg_temp.n('admin', 'items_to_decide'), 1::bigint, 'and Ravi for his');
select pg_temp.clear();
select app.client_work_alerts(pg_temp.s(-18));
select is(pg_temp.n('owner', 'escalation_cycle_undecided'), 1::bigint, 'E2: one escalation, about Ravi''s cycle');
select is((pg_temp.last('owner', 'escalation_cycle_undecided')).payload ->> 'admin_id', pg_temp.fx('admin')::text,
  'naming Ravi');
select is((select count(*) from public.client_work_alerts where kind = 'cycle_undecided_escalation'
           and entity_id = (pg_temp.cycle_of('po', (select old_month from t))).id), 0::bigint,
  'never one about the Owner''s own cycle');

-- E1: the reminder to him, the escalation never.
select pg_temp.clear();
select app.client_work_alerts(pg_temp.s(-10));
-- v3.1 one truth (told once): the Owner's E1 reminder is recorded and carried by his 08:00 morning message
-- under "Yours", never sent apart.
select is(pg_temp.n('owner', 'reminder_item_overdue'), 0::bigint, 'E1: no separate reminder to the Owner for his client (v3.1: the morning message carries it)');
select is((select count(*) from public.client_work_alerts where kind = 'item_overdue' and entity_id = pg_temp.fx('olate')
           and recipient_id = pg_temp.fx('owner')), 1::bigint, 'it is recorded as told to him, about his item');
select is(pg_temp.n('admin', 'reminder_item_overdue'), 1::bigint, 'Ravi gets his, as before');
select pg_temp.clear();
select app.client_work_alerts(pg_temp.s(-9));
select is((select count(*) from public.client_work_alerts where kind = 'item_overdue_escalation' and entity_id = pg_temp.fx('alate')
           and recipient_id = pg_temp.fx('admin')), 1::bigint, 'a day later: one escalation recorded, about Ravi''s item');
select is(pg_temp.n('owner', 'escalation_item_overdue'), 0::bigint,
  'naming Ravi in the morning message, never as a separate notice (v3.1 told once)');
select ok(exists (select 1 from jsonb_array_elements(app.morning_message_payload(pg_temp.fx('org'), pg_temp.s(-9)) -> 'behind') x
                  where x ->> 'admin_id' = pg_temp.fx('admin')::text and (x ->> 'escalated')::int >= 1)
          and exists (select 1 from jsonb_array_elements(app.morning_message_payload(pg_temp.fx('org'), pg_temp.s(-9)) -> 'behind') x
                      where x ->> 'admin_id' is null and (x ->> 'overdue')::int >= 1 and (x ->> 'escalated')::int = 0),
  'the morning message: Ravi escalated; his own clients under "Yours", never escalated');
select is((select count(*) from public.client_work_alerts where kind = 'item_overdue_escalation' and entity_id = pg_temp.fx('olate')),
  0::bigint, 'never an escalation about the Owner''s own item');

-- E3: the reminder form, no Admin named.
select pg_temp.as_member('owner');
select public.project_update(pg_temp.fx('po1'), jsonb_build_object('delivery_date', app.today_ist() - 3));
select pg_temp.as_system();
update public.projects set delivery_armed_at = now() - interval '90 days' where id = pg_temp.fx('po1');
select pg_temp.clear();
select app.client_work_alerts(pg_temp.s(-1));
select is(pg_temp.n('owner', 'escalation_delivery_missed'), 0::bigint, 'E3: no escalation about the Owner''s own project');
select is(pg_temp.n('owner', 'reminder_delivery_missed'), 1::bigint, 'but his reminder');
select ok((pg_temp.last('owner', 'reminder_delivery_missed')).title = 'Past delivery: Owner film'
          and (pg_temp.last('owner', 'reminder_delivery_missed')).escalation_level = 0,
  'no Admin named, not an escalation');
select is((select recipient_id from public.client_work_alerts where kind = 'delivery_escalation' and entity_id = pg_temp.fx('po1')),
  pg_temp.fx('owner'), 'recorded as sent to him');

-- Cycle ready: to him, as to an Admin.
update public.project_cycles set ready_armed_at = now() - interval '30 days'
where project_id in (pg_temp.fx('po'), pg_temp.fx('pa'))
  and period_start = app.period_start('monthly', app.today_ist());
select pg_temp.clear();
select app.client_work_alerts(pg_temp.s(0));
select is(pg_temp.n('owner', 'cycle_generated'), 1::bigint, 'the cycle-ready notice reaches the Owner for his client');
select is(pg_temp.n('admin', 'cycle_generated'), 1::bigint, 'and Ravi for his');

-- The end-of-day report: one "Yours" group (admin_id null) for the Owner-run and the no-Admin clients ----
select pg_temp.as_system();
insert into public.clients (id, org_id, name, state, admin_id) values
  ('00000000-0000-4000-8000-0000000090d1', pg_temp.fx('org'), 'Draft Diner', 'draft', null);
insert into fx values ('client_d', '00000000-0000-4000-8000-0000000090d1');
select pg_temp.as_member('owner');
insert into fx values
  ('pd', public.project_create(pg_temp.fx('client_d'), 'Diner film', 'one_time', null, app.today_ist() + 30));
insert into fx values
  ('dnow', public.item_add((pg_temp.cycle_of('pd', null)).id, 'D now', app.today_ist()));
select public.item_mark_done(pg_temp.fx('olate'));
select public.item_mark_done(pg_temp.fx('dnow'));
select pg_temp.as_member('admin');
select public.item_mark_done(pg_temp.fx('alate'));
select pg_temp.as_system();
create temporary table eod as
select e from jsonb_array_elements(app.eod_report_payload(pg_temp.fx('org'), app.today_ist(), now()) #> '{client_work,admins}') e;
select is((select count(*) from eod where e ->> 'admin_id' = pg_temp.fx('owner')::text), 0::bigint,
  'the end-of-day report has no group under the Owner''s id');
select is((select (e #>> '{done,count}')::int from eod where e ->> 'admin_id' is null), 2,
  'his client and the no-Admin client share one group (admin_id null, "Yours")');
select is((select (e #>> '{done,count}')::int from eod where e ->> 'admin_id' = pg_temp.fx('admin')::text), 1,
  'Ravi keeps his own group');

select * from finish();
rollback;
