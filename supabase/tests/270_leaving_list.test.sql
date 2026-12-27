-- "When somebody leaves" (migration leaving_list; WORKFLOWS §1a, PERMISSIONS §2): member_leaving and
-- member_leave for each role, every path of a move (alone, led with others, helping, led by somebody
-- who had left, on hold, handed in, to the Owner, to a freelancer), all or nothing, the one alert,
-- and a finished task reopened after its checker left.
begin;
\ir lib/lock-job-tables.psql
create extension if not exists pgtap with schema extensions;
select plan(76);

-- Fixtures as 41. Rolled back at the end.
-- Fixtures as 40. Rolled back at the end.
delete from public.task_reads;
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
-- v3.5 U4: a Playwright run can leave a closed month behind (closed_by -> members).
delete from public.month_snapshots;
delete from public.members;
delete from auth.identities;
delete from auth.users;
delete from public.activity_log;
delete from public.holidays;
update public.org_settings set weekly_off_days = '{}';

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner',    '00000000-0000-4000-8000-000000000f01'),
  ('admin1',   '00000000-0000-4000-8000-000000000f02'),
  ('admin2',   '00000000-0000-4000-8000-000000000f03'),
  ('admin3',   '00000000-0000-4000-8000-000000000f04'),
  ('admin4',   '00000000-0000-4000-8000-000000000f05'),
  ('admin5',   '00000000-0000-4000-8000-000000000f06'),
  ('staff1',   '00000000-0000-4000-8000-000000000f07'),
  ('staff2',   '00000000-0000-4000-8000-000000000f08'),
  ('coord',    '00000000-0000-4000-8000-000000000f09'),
  ('client_a', '00000000-0000-4000-8000-000000000f21'),
  ('client_b', '00000000-0000-4000-8000-000000000f22'),
  ('free',     '00000000-0000-4000-8000-000000000f0a');
insert into fx select 'org', id from public.organizations limit 1;
grant all on fx to authenticated, anon, service_role;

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

create function pg_temp.type_id(n text) returns uuid language sql stable as $$
  select tt.id from public.task_types tt where tt.org_id = pg_temp.fx('org') and tt.name = n;
$$;

create function pg_temp.due() returns timestamptz language sql stable as $$
  select app.ist_day_start(app.today_ist() + 1) + interval '18 hours';
$$;

-- The task's route as the database holds it (past RLS): state, admin_step, approver key.
create function pg_temp.route(k text) returns text language sql stable security definer as $$
  select t.state || ',' || t.admin_step || ',' || coalesce((select f.key from fx f where f.id = t.approving_admin_id), '-')
  from public.tasks t where t.id = pg_temp.fx(k);
$$;

insert into auth.users (id, email)
select id, key || '@example.com' from fx where key not like 'client%' and key not in ('org', 'free');

insert into public.members (id, org_id, full_name, email, role, status, joined_at)
select pg_temp.fx(k), pg_temp.fx('org'), k, k || '@example.com', r::public.member_role, 'active', now() - interval '30 days'
from (values ('owner', 'owner'), ('admin1', 'admin'), ('admin2', 'admin'), ('admin3', 'admin'),
             ('admin4', 'admin'), ('admin5', 'admin'), ('staff1', 'staff'), ('staff2', 'staff'),
             ('coord', 'staff')) as v(k, r);

insert into public.members (id, org_id, full_name, role, status, engagement, joined_at)
values (pg_temp.fx('free'), pg_temp.fx('org'), 'free', 'staff', 'active', 'freelance', now() - interval '30 days');
insert into public.clients (id, org_id, name, state, admin_id, activated_at, created_by)
values (pg_temp.fx('client_a'), pg_temp.fx('org'), 'Alpha', 'active', pg_temp.fx('admin1'), now(), pg_temp.fx('owner')),
       (pg_temp.fx('client_b'), pg_temp.fx('org'), 'Beta', 'active', pg_temp.fx('admin1'), now(), pg_temp.fx('owner'));

create function pg_temp.mk(k text, approver text, people text[], ev timestamptz default null) returns void language plpgsql as $$
declare v uuid;
begin
  v := public.task_create('Task ' || k, null, pg_temp.type_id(case when ev is null then 'Normal' else 'Meeting' end), null,
    'medium', pg_temp.due(), array(select pg_temp.fx(a) from unnest(people) a), pg_temp.fx(people[1]), pg_temp.fx(approver),
    event_date => app.to_ist_date(ev), event_start_at => ev, event_end_at => ev + interval '1 hour');
  insert into fx values (k, v);
end;
$$;
-- Who is on a task now, whoever leads first, "*" = has noted it.
create function pg_temp.on_it(k text) returns text language sql stable security definer as $$
  select string_agg(f.key || case when a.acknowledged_at is not null then '*' else '' end, ',' order by a.is_primary desc, f.key)
  from public.task_assignees a join fx f on f.id = a.member_id where a.task_id = pg_temp.fx(k) and a.removed_at is null;
$$;
create function pg_temp.lead(k text) returns text language sql stable security definer as $$
  select f.key from public.tasks t join fx f on f.id = t.primary_owner_id where t.id = pg_temp.fx(k);
$$;
create function pg_temp.told(k text) returns text language sql stable security definer as $$
  select string_agg(n.title || ' | ' || n.body || ' | ' || n.link, ' ;; ' order by n.title)
  from public.notifications n where n.recipient_id = pg_temp.fx(k) and n.kind = 'tasks_handed_over';
$$;
create function pg_temp.mv(variadic pairs text[]) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(jsonb_build_object('task_id', pg_temp.fx(split_part(p, '>', 1)), 'member_id', pg_temp.fx(split_part(p, '>', 2)))), '[]')
  from unnest(pairs) p;
$$;
create function pg_temp.clients_to(k text) returns jsonb language sql stable as $$
  select jsonb_build_array(jsonb_build_object('client_id', pg_temp.fx('client_a'), 'admin_id', pg_temp.fx(k)),
                           jsonb_build_object('client_id', pg_temp.fx('client_b'), 'admin_id', pg_temp.fx(k)));
$$;
create function pg_temp.free_to(k text) returns jsonb language sql stable as $$
  select jsonb_build_array(jsonb_build_object('member_id', pg_temp.fx('free'), 'coordinator_id', pg_temp.fx(k)));
$$;
create function pg_temp.status_of(k text) returns text language sql stable security definer as $$
  select m.status::text from public.members m where m.id = pg_temp.fx(k);
$$;

-- What admin1 has: 7 open tasks, 2 clients, a freelancer, 2 tasks to check, one finished task ---------
select pg_temp.as_member('owner');
select public.member_set_coordinator(pg_temp.fx('free'), pg_temp.fx('admin1'));
select pg_temp.mk('plain', null, array['admin1']);
select pg_temp.mk('led', null, array['admin1', 'staff1']);
select pg_temp.mk('helped', null, array['staff1', 'admin1']);
select pg_temp.mk('held', null, array['admin1']);
select pg_temp.mk('handed', 'admin2', array['admin1']);
select pg_temp.mk('orphan', null, array['staff2', 'admin1']);
select pg_temp.mk('shoot', null, array['admin1'], app.ist_day_start(app.today_ist() + 1) + interval '10 hours');
select pg_temp.mk('clash', null, array['staff1'], app.ist_day_start(app.today_ist() + 1) + interval '10 hours 30 minutes');
select pg_temp.mk('later', null, array['admin3'], app.ist_day_start(app.today_ist() + 1) + interval '11 hours');
select pg_temp.mk('check1', 'admin1', array['staff1']);
select pg_temp.mk('check2', 'admin1', array['staff1']);
select pg_temp.mk('own', 'admin1', array['admin1']);
select pg_temp.mk('ended', 'admin1', array['staff1']);
select public.task_hold(pg_temp.fx('held'), 'waits');
select pg_temp.as_member('staff1');
select public.task_acknowledge(pg_temp.fx('led'));
select public.task_acknowledge(pg_temp.fx('helped'));
select public.task_submit_done(pg_temp.fx('check1'));
select public.task_submit_done(pg_temp.fx('ended'));
select pg_temp.as_member('admin1');
select public.task_acknowledge(pg_temp.fx('plain'));
select public.task_submit_done(pg_temp.fx('handed'));
select public.task_review(pg_temp.fx('ended'), 'approved');
select pg_temp.as_member('owner');
select public.task_review(pg_temp.fx('ended'), 'approved');
select public.member_deactivate(pg_temp.fx('staff2'));

-- Who may -------------------------------------------------------------------------------------------
select pg_temp.as_member('admin2');
select throws_ok($$ select public.member_leaving(pg_temp.fx('admin1')) $$, 'P0001', 'FORBIDDEN', 'an Admin cannot read what is open for a person');
select throws_ok($$ select public.member_leave(pg_temp.fx('staff1')) $$, 'P0001', 'FORBIDDEN', 'an Admin cannot do it');
select pg_temp.as_member('admin1');
select throws_ok($$ select public.member_leaving(pg_temp.fx('admin1')) $$, 'P0001', 'FORBIDDEN', 'nor read their own');
select throws_ok($$ select public.member_leave(pg_temp.fx('admin1')) $$, 'P0001', 'FORBIDDEN', 'nor leave by themselves');
select pg_temp.as_member('staff1');
select throws_ok($$ select public.member_leaving(pg_temp.fx('staff1')) $$, 'P0001', 'FORBIDDEN', 'the Crew cannot read it, their own neither');
select throws_ok($$ select public.member_leave(pg_temp.fx('staff1')) $$, 'P0001', 'FORBIDDEN', 'nor do it');
select pg_temp.as_member('staff2');
select throws_ok($$ select public.member_leaving(pg_temp.fx('admin1')) $$, 'P0001', 'UNAUTHENTICATED', 'somebody who has left cannot read it');
select throws_ok($$ select public.member_leave(pg_temp.fx('admin1')) $$, 'P0001', 'UNAUTHENTICATED', 'nor do it');
select pg_temp.as_system();
select ok(not has_function_privilege('anon', 'public.member_leaving(uuid)', 'execute')
      and not has_function_privilege('anon', 'public.member_leave(uuid, text, jsonb, jsonb, jsonb)', 'execute'), 'signed out: neither');
select pg_temp.as_member('owner');
select throws_ok($$ select public.member_leave(pg_temp.fx('owner')) $$, 'P0001', 'FORBIDDEN', 'the Owner never deactivates themselves');
select throws_ok($$ select public.member_leave(gen_random_uuid()) $$, 'P0001', 'NOT_FOUND', 'nobody by that id');
select throws_ok($$ select public.member_leaving(gen_random_uuid()) $$, 'P0001', 'NOT_FOUND', 'nor to read');

-- The read -------------------------------------------------------------------------------------------
create temporary table r as select public.member_leaving(pg_temp.fx('admin1')) as j;
grant select on r to authenticated;
select is((select jsonb_array_length(j -> 'tasks') from r), 8, 'every open task they are on, handed in and on hold too');
select is((select string_agg(t ->> 'title', ',' order by t ->> 'title') from r, jsonb_array_elements(j -> 'tasks') t
           where (t ->> 'handed_in')::boolean or (t ->> 'held')::boolean), 'Task handed,Task held', 'each said');
select is((select (t -> 'others')::text || (t ->> 'leads') from r, jsonb_array_elements(j -> 'tasks') t where t ->> 'title' = 'Task helped'),
  '["' || pg_temp.fx('staff1') || '"]false', 'a task somebody else leads: who, and that they do');
select is((select (t -> 'others')::text || (t ->> 'leads') from r, jsonb_array_elements(j -> 'tasks') t where t ->> 'title' = 'Task orphan'),
  '[]true', 'one led by somebody who has left has nobody');
select is((select (j ->> 'checks')::int from r), 2, 'what they check for others, not their own task');
select is((select count(*)::int from r, jsonb_array_elements(j -> 'busy') b), 1, 'one person is booked at the shoot''s time; one who starts as it ends is not');
select is((select b ->> 'member_id' from r, jsonb_array_elements(j -> 'busy') b), pg_temp.fx('staff1')::text, 'that person');
select ok((select not j::text ~* 'amount' and (select bool_and(k in ('tasks', 'people', 'busy', 'checks', 'days', 'days_from', 'leave_requests', 'leaving_early', 'left_early',
    'notes', 'claims', 'claims_to_pay', 'comp_leave', 'leave_ahead', 'today', 'started_at')) from jsonb_object_keys(j) k) from r), 'counts, never an amount');
select ok((select jsonb_typeof(j -> 'claims') = 'number' and jsonb_typeof(j -> 'claims_to_pay') = 'number' from r), 'claims are two numbers');
select is((select j -> 'people' -> 0 ->> 'name' from r), 'owner', 'the Owner is offered first');
select ok((select not exists (select 1 from jsonb_array_elements(j -> 'people') p where p ->> 'name' in ('staff2', 'admin1')) from r),
  'nobody who has left, nor the person');

-- Waiting things and today's day
select pg_temp.as_system();
insert into public.attendance_days (member_id, work_date, state, submitted_choice, submitted_at, started_at, ended_at)
values (pg_temp.fx('coord'), app.today_ist() - 1, 'pending_review', 'present', now(), now() - interval '26 hours', now() - interval '20 hours');
insert into public.leave_requests (member_id, type, start_date, end_date, state, source, decided_at, decided_by) values
  (pg_temp.fx('coord'), 'leave', app.today_ist() + 3, app.today_ist() + 4, 'submitted', 'form', null, null),
  (pg_temp.fx('coord'), 'leave', app.today_ist(), app.today_ist() + 1, 'approved', 'form', now(), pg_temp.fx('owner'));
insert into public.comp_leave_credits (member_id, days, granted_by, granted_on, expires_on)
values (pg_temp.fx('coord'), 1, pg_temp.fx('owner'), app.today_ist(), app.today_ist()),
       (pg_temp.fx('coord'), 1, pg_temp.fx('owner'), app.today_ist() - 9, app.today_ist() - 1);
insert into public.expense_claims (member_id, expense_date, amount, category_id, note)
select pg_temp.fx('coord'), app.today_ist(), 777, l.id, 'Cab' from public.list_items l where l.list_key = 'expense_category' limit 1;
select pg_temp.as_member('owner');
truncate r; insert into r select public.member_leaving(pg_temp.fx('coord'));
select is((select row(j ->> 'days', j ->> 'leave_requests', j ->> 'claims', j ->> 'claims_to_pay', j ->> 'notes')::text from r), '(1,1,1,0,0)', 'what waits, counted');
select ok((select j::text not like '%777%' from r), 'the claim''s amount is not in it');
select is((select j -> 'comp_leave' from r), jsonb_build_array(jsonb_build_object('days', 1.0, 'use_by', app.today_ist())), 'unused comp leave with its last day; expired is not told');
select is((select j -> 'leave_ahead' from r), jsonb_build_array(jsonb_build_object('from', app.today_ist() + 1, 'to', app.today_ist() + 1)), 'approved leave after today');
select is((select j ->> 'today' from r), 'leave', 'on leave today: no leave record would be written');
select is((select public.member_leaving(pg_temp.fx('admin4')) ->> 'today'), 'not_started', 'not started on a working day');
select is((select public.member_leaving(pg_temp.fx('free')) ->> 'today'), null, 'a freelancer has no day');
select pg_temp.as_system();
update public.org_settings set weekly_off_days = array[0,1,2,3,4,5,6];
select pg_temp.as_member('owner');
select is((select public.member_leaving(pg_temp.fx('admin4')) ->> 'today'), null, 'a day off: nothing to say');
select pg_temp.as_system();
update public.org_settings set weekly_off_days = '{}';
select pg_temp.as_member('admin4');
select public.attendance_start_day();
select pg_temp.as_member('owner');
select ok((select j ->> 'today' = 'started' and j ->> 'started_at' is not null from (select public.member_leaving(pg_temp.fx('admin4')) j) x), 'in since');

-- Refused: nothing moves ------------------------------------------------------------------------------
create function pg_temp.full_moves() returns jsonb language sql stable as $$
  select pg_temp.mv('plain>admin2', 'led>staff1', 'helped>staff1', 'held>admin2', 'handed>admin2', 'orphan>free', 'shoot>owner', 'own>coord');
$$;
select throws_ok($$ select public.member_leave(pg_temp.fx('admin1'), null, pg_temp.clients_to('admin2'), pg_temp.free_to('coord'), pg_temp.full_moves() - 0) $$,
  'P0001', 'CONFLICT', 'a task nobody was chosen for');
select throws_ok($$ select public.member_leave(pg_temp.fx('admin1'), null, pg_temp.clients_to('admin2'), pg_temp.free_to('coord'), pg_temp.full_moves() || pg_temp.mv('check1>admin2')) $$,
  'P0001', 'CONFLICT', 'a task they are not on');
select throws_ok($$ select public.member_leave(pg_temp.fx('admin1'), null, pg_temp.clients_to('admin2'), pg_temp.free_to('coord'), pg_temp.full_moves() || pg_temp.mv('plain>staff1')) $$,
  'P0001', 'CONFLICT', 'one task twice');
select throws_ok($$ select public.member_leave(pg_temp.fx('admin1'), null, '[]', pg_temp.free_to('coord'), pg_temp.full_moves()) $$,
  'P0001', 'CONFLICT', 'clients left out');
select throws_ok($$ select public.member_leave(pg_temp.fx('admin1'), null, pg_temp.clients_to('admin2'), '[]', pg_temp.full_moves()) $$,
  'P0001', 'CONFLICT', 'a freelancer left out');
select throws_ok($$ select public.member_leave(pg_temp.fx('admin1'), null, pg_temp.clients_to('admin2'), pg_temp.free_to('coord'), (pg_temp.full_moves() - 0) || pg_temp.mv('plain>staff2')) $$,
  'P0001', 'VALIDATION', 'to somebody who has left');
select throws_ok($$ select public.member_leave(pg_temp.fx('admin1'), null, pg_temp.clients_to('admin2'), pg_temp.free_to('coord'), (pg_temp.full_moves() - 0) || pg_temp.mv('plain>admin1')) $$,
  'P0001', 'VALIDATION', 'to the person themselves');
select throws_ok($$ select public.member_leave(pg_temp.fx('admin1'), null, pg_temp.clients_to('staff1'), pg_temp.free_to('coord'), pg_temp.full_moves()) $$,
  'P0001', 'VALIDATION', 'a client to one of the Crew');
select throws_ok($$ select public.member_leave(pg_temp.fx('admin1'), null, '{}', '[]', '[]') $$, 'P0001', 'VALIDATION', 'not a list');
select throws_ok($$ select public.member_leave(pg_temp.fx('admin1'), null, '[{"client_id":"x"}]', '[]', '[]') $$, 'P0001', 'VALIDATION', 'not an id');
select throws_ok($$ select public.member_leave(pg_temp.fx('admin1'), repeat('x', 1001), pg_temp.clients_to('admin2'), pg_temp.free_to('coord'), pg_temp.full_moves()) $$,
  'P0001', 'VALIDATION', 'refused at the very last step');
select is(pg_temp.status_of('admin1') || (select count(*) from public.clients where admin_id = pg_temp.fx('admin1')) || pg_temp.on_it('plain'),
  'active2admin1*', 'and nothing had moved');
select is((select count(*) from public.notifications where kind = 'tasks_handed_over'), 0::bigint, 'nobody was told');

-- Everything moves ------------------------------------------------------------------------------------
select is(public.member_leave(pg_temp.fx('admin1'), 'Moving away', pg_temp.clients_to('admin2'), pg_temp.free_to('coord'), pg_temp.full_moves()),
  '{"clients": 2, "freelancers": 1, "tasks": 8}'::jsonb, 'the Owner: how many of each moved');
select is(pg_temp.status_of('admin1'), 'deactivated', 'they have left');
select is(pg_temp.on_it('plain') || '/' || pg_temp.lead('plain'), 'admin2/admin2', 'a task of their own: the new person leads it, not noted yet');
select is(pg_temp.on_it('led') || '/' || pg_temp.lead('led'), 'staff1/staff1', 'one they led with somebody: that person leads it and notes it afresh');
select is(pg_temp.on_it('helped') || '/' || pg_temp.lead('helped'), 'staff1*/staff1', 'one somebody else led: nothing changes for them, their note stays');
select is(pg_temp.on_it('orphan') || '/' || pg_temp.lead('orphan'), 'free,staff2/free', 'one whose leader had left: led again');
select is((select state || ',' || (held_at is not null) from public.tasks where id = pg_temp.fx('held')), 'todo,true', 'on hold stays on hold');
select is(pg_temp.route('handed'), 'admin_approved,skipped,admin2', 'handed in, now with the Admin who would check it: the Owner checks');
select is(pg_temp.route('check1'), 'admin_approved,none,-', 'waiting for their check: it waits for the Owner');
select is(pg_temp.route('check2'), 'todo,none,-', 'not handed in yet: no checker any more');
select is(pg_temp.lead('shoot'), 'owner', 'the Owner can take one');
select is((select count(*) from public.clients where admin_id = pg_temp.fx('admin2')), 2::bigint, 'the clients moved');
select pg_temp.as_system();
select is(app.coordinator_of(pg_temp.fx('free')), pg_temp.fx('coord'), 'the freelancer moved');
select is((select count(*) from public.notifications where kind = 'tasks_handed_over'), 4::bigint, 'one alert each: admin2, staff1, coord for their own and for the freelancer');
select ok(pg_temp.told('admin2') like '3 tasks were handed to you | Task % · by owner. | /tasks', 'three tasks, one alert');
select ok(pg_temp.told('staff1') like 'Handed to you: Task led | Due % · by owner. | /tasks/%', 'one task opens it; the one they already led is not told');
select ok(pg_temp.told('coord') like '%Handed to you: Task orphan · for free%', 'a freelancer''s goes to their new coordinator');
select is(pg_temp.told('owner'), null, 'the Owner, who did it, is not told');
select is((select count(*) from public.notifications n where n.recipient_id = pg_temp.fx('admin1') and n.kind like 'task%' and n.kind <> 'task_assigned'
           and n.created_at = now() and n.kind in ('tasks_handed_over', 'task_unassigned')), 0::bigint, 'nor the person, about tasks');
select is((select count(*) from public.task_assignees where member_id = pg_temp.fx('admin1') and removed_at is not null), 8::bigint, 'their rows stay, closed');
select is((select meta ->> 'reason' from public.activity_log where entity = 'members' and entity_id = pg_temp.fx('admin1') and action = 'deactivated'), 'Moving away', 'the reason is kept');
select pg_temp.as_member('owner');
select throws_ok($$ select public.member_leave(pg_temp.fx('admin1')) $$, 'P0001', 'INVALID_STATE', 'a second time: already deactivated');

-- Somebody with nothing open, a freelancer, and today's own call ----------------------------------------
select is(public.member_leave(pg_temp.fx('admin5')), '{"clients": 0, "freelancers": 0, "tasks": 0}'::jsonb, 'with nothing open it only deactivates');
select is(public.member_leave(pg_temp.fx('free'), null, '[]', '[]', pg_temp.mv('orphan>staff1')) ->> 'tasks', '1', 'a freelancer''s tasks move too');
select is(public.member_deactivate(pg_temp.fx('admin4')), 'deactivated', 'the build before this one still deactivates');

-- A finished task reopened after its checker left --------------------------------------------------------
select public.task_reopen(pg_temp.fx('ended'), 'One more change');
select is(pg_temp.route('ended'), 'in_progress,none,-', 'reopened: whoever has left does not check it');
select is((select count(*) from public.activity_log where entity = 'tasks' and entity_id = pg_temp.fx('ended')
           and action = 'approver_changed' and meta ->> 'reason' = 'approver_deactivated'), 1::bigint, 'the history says so');
select pg_temp.as_member('staff1');
select is(public.task_submit_done(pg_temp.fx('ended')), 'admin_approved'::public.task_state, 'done again: it waits for the Owner');
select pg_temp.as_system();
select ok(exists (select 1 from public.notifications n where n.recipient_id = pg_temp.fx('owner') and n.kind = 'task_submitted'
                  and n.entity_id = pg_temp.fx('ended')), 'who is told');
-- One reopened before this release, its checker still on it.
select pg_temp.as_member('owner');
select pg_temp.mk('old', null, array['staff1']);
select pg_temp.as_system();
set local session_replication_role = replica;
update public.tasks set approving_admin_id = pg_temp.fx('admin1'), admin_step = 'required' where id = pg_temp.fx('old');
set local session_replication_role = origin;
select pg_temp.as_member('staff1');
select is(public.task_submit_done(pg_temp.fx('old')), 'admin_approved'::public.task_state, 'one reopened earlier: the Owner too');
-- A checker still here keeps checking.
select pg_temp.as_member('owner');
select pg_temp.mk('kept', 'admin2', array['staff1']);
select public.task_cancel(pg_temp.fx('kept'), 'no');
select public.task_reopen(pg_temp.fx('kept'), 'yes');
select is(pg_temp.route('kept'), 'todo,required,admin2', 'reopened with its checker still here: they check it');

select * from finish();
rollback;
