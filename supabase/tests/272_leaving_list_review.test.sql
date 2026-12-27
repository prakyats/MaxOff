-- What the review of the leaving list asked for (migration leaving_list; WORKFLOWS §1a, §3.1): the busy
-- rule of every other assignment (an hour without an end, half days, nothing once it is over) and its
-- record, a split day as one, the oldest waiting day, each claim and note by its state, who only
-- was invited, the lead's change told, the report's hand-in time, a checker made Crew, and a day
-- still open from yesterday.
begin;
\ir lib/lock-job-tables.psql
create extension if not exists pgtap with schema extensions;
select plan(34);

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
values (pg_temp.fx('client_a'), pg_temp.fx('org'), 'Alpha', 'active', pg_temp.fx('admin2'), now(), pg_temp.fx('owner')),
       (pg_temp.fx('client_b'), pg_temp.fx('org'), 'Beta', 'active', pg_temp.fx('admin2'), now(), pg_temp.fx('owner'));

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

-- The review of the leaving list (26 Dec 2026), each point by itself -------------------------------------
select pg_temp.as_member('owner');
-- One left alone: admin5 leads a task with staff1 and staff2; admin5's shoots tomorrow and one over today.
create function pg_temp.at(h numeric, d int default 1) returns timestamptz language sql stable as $$
  select app.ist_day_start(app.today_ist() + d) + make_interval(mins => (h * 60)::int);
$$;
create function pg_temp.shoot(k text, people text[], s timestamptz, e timestamptz default null) returns void language plpgsql as $$
declare v uuid;
begin
  v := public.task_create('Task ' || k, null, pg_temp.type_id('Meeting'), null, 'medium', pg_temp.due(),
    array(select pg_temp.fx(a) from unnest(people) a), pg_temp.fx(people[1]), null,
    event_date => app.to_ist_date(s), event_start_at => s, event_end_at => e);
  insert into fx values (k, v);
end;
$$;
select pg_temp.mk('led', null, array['admin5', 'staff1', 'staff2']);
select pg_temp.shoot('open_end', array['admin5'], pg_temp.at(14));
select pg_temp.shoot('soon', array['staff1'], pg_temp.at(14.5), pg_temp.at(15.5));
select pg_temp.shoot('after', array['staff2'], pg_temp.at(15), pg_temp.at(16));
select pg_temp.shoot('over', array['admin5'], pg_temp.at(10), pg_temp.at(11));
select pg_temp.shoot('over_too', array['staff1'], pg_temp.at(10), pg_temp.at(11));
select pg_temp.mk('handed', null, array['admin5']);
select pg_temp.as_system();
-- "over" was yesterday.
set local session_replication_role = replica;
update public.tasks set event_date = event_date - 2, event_start_at = event_start_at - interval '2 days',
  event_end_at = event_end_at - interval '2 days' where id in (pg_temp.fx('over'), pg_temp.fx('over_too'));
set local session_replication_role = origin;
insert into public.leave_requests (member_id, type, half, start_date, end_date, state, source, decided_at, decided_by) values
  (pg_temp.fx('admin2'), 'half_day', 'morning', app.today_ist() + 1, app.today_ist() + 1, 'approved', 'form', now(), pg_temp.fx('owner')),
  (pg_temp.fx('admin3'), 'leave', null, app.today_ist() + 1, app.today_ist() + 1, 'approved', 'form', now(), pg_temp.fx('owner')),
  (pg_temp.fx('admin5'), 'half_day', 'afternoon', app.today_ist(), app.today_ist(), 'approved', 'form', now(), pg_temp.fx('owner'));
-- A split day waiting and one approved ahead: two rows, one day (pair_id).
insert into public.leave_requests (member_id, type, half, start_date, end_date, state, source, pair_id, decided_at, decided_by)
select pg_temp.fx('admin5'), 'half_day', h, app.today_ist() + d, app.today_ist() + d, st::public.leave_state, 'form', p::uuid,
  case when st = 'approved' then now() end, case when st = 'approved' then pg_temp.fx('owner') end
from (values ('morning', 5, 'submitted', '00000000-0000-4000-8000-0000000000a1'), ('afternoon', 5, 'submitted', '00000000-0000-4000-8000-0000000000a1'),
             ('morning', 9, 'approved', '00000000-0000-4000-8000-0000000000a2'), ('afternoon', 9, 'approved', '00000000-0000-4000-8000-0000000000a2')) v(h, d, st, p);
insert into public.attendance_days (member_id, work_date, state, submitted_choice, submitted_at)
select pg_temp.fx('admin5'), app.today_ist() - n, 'pending_review', 'present', now() from unnest(array[40, 3]) n;
insert into public.expense_claims (member_id, expense_date, amount, category_id, note, state, decided_at, decided_by, decision_reason, paid_on, paid_by, paid_at)
select pg_temp.fx('admin5'), app.today_ist(), 100, l.id, 'x', v.st, case when v.st <> 'submitted' then now() end,
  case when v.st <> 'submitted' then pg_temp.fx('owner') end, case when v.st = 'rejected' then 'no' end,
  case when v.st = 'paid' then app.today_ist() end, case when v.st = 'paid' then pg_temp.fx('owner') end, case when v.st = 'paid' then now() end
from (select id from public.list_items where list_key = 'expense_category' limit 1) l,
     (values ('submitted'), ('submitted'), ('approved'), ('paid'), ('rejected')) v(st);
insert into public.extra_work_notes (member_id, work_date, kind, duration_minutes, note, state, decision, decided_by, decided_at) values
  (pg_temp.fx('admin5'), app.today_ist() - 1, 'overtime', 60, 'late', 'submitted', null, null, null),
  (pg_temp.fx('admin5'), app.today_ist() - 2, 'overtime', 60, 'late', 'reviewed', 'no_comp_leave', pg_temp.fx('owner'), now());
insert into public.early_leave_requests (org_id, member_id, day_id, reason, end_at, state, left_at)
select pg_temp.fx('org'), d.member_id, d.id, 'train', now(), 'left_unanswered', now() from public.attendance_days d where d.member_id = pg_temp.fx('admin5');
insert into public.early_leave_requests (org_id, member_id, day_id, reason, end_at, state)
select pg_temp.fx('org'), d.member_id, d.id, 'train', now(), 'waiting' from public.attendance_days d where d.member_id = pg_temp.fx('admin5') limit 1;

select pg_temp.as_member('owner');
create temporary table r as select public.member_leaving(pg_temp.fx('admin5')) as j;
grant select on r to authenticated;
create function pg_temp.busy(k text, who text) returns jsonb language sql stable as $$
  select b from r, jsonb_array_elements(j -> 'busy') b
  where b ->> 'task_id' = pg_temp.fx(k)::text and b ->> 'member_id' = pg_temp.fx(who)::text;
$$;
select ok(pg_temp.busy('open_end', 'staff1') is not null, 'a shoot without an end lasts an hour: half an hour in, somebody is booked');
select ok(pg_temp.busy('open_end', 'staff2') is null, 'and is over an hour later');
select is((select count(*)::int from r, jsonb_array_elements(j -> 'busy') b where b ->> 'task_id' = pg_temp.fx('over')::text), 0, 'a shoot already over warns of nothing');
select is(pg_temp.busy('open_end', 'admin2') ->> 'leave', 'half_day', 'half a day off is said as half a day');
select is(pg_temp.busy('open_end', 'admin3') ->> 'leave', 'leave', 'a day off as leave');
select is((select j ->> 'today' from r), 'not_started', 'the person''s own half day today: they haven''t started');
select is((select j ->> 'leave_requests' from r), '1', 'a split day waiting is one request');
select is((select jsonb_array_length(j -> 'leave_ahead') from r), 1, 'and one line ahead');
select is((select row(j ->> 'days', j ->> 'days_from')::text from r), row('2', (app.today_ist() - 40)::text)::text, 'the oldest waiting day beside the count');
select is((select row(j ->> 'claims', j ->> 'claims_to_pay', j ->> 'notes')::text from r), '(2,1,1)', 'waiting claims, approved and unpaid ones, waiting notes: each by its own state');

select is((select j ->> 'left_early' from r), '2', 'left early and never answered: said');
select is((select j ->> 'leaving_early' from r), '1', 'an ask waiting now: said');

-- Kept on in spite of a clash or leave: recorded, as Edit task does; the alert for those who stay.
select is(public.member_leave(pg_temp.fx('admin5'), null, '[]', '[]',
  pg_temp.mv('led>staff1', 'open_end>staff1', 'over>staff1', 'handed>admin3')) ->> 'tasks', '4', 'they leave');
select is((select string_agg(w.kind || ' ' || (w.details ->> 'date') || ' ' || (w.details ? 'start_at'), ',') from public.task_warnings w where w.task_id = pg_temp.fx('open_end') and w.member_id = pg_temp.fx('staff1')),
  'overlap ' || (app.today_ist() + 1) || ' true', 'the clash is in the task''s record');
select is((select count(*) from public.task_warnings w where w.task_id in (pg_temp.fx('over'), pg_temp.fx('led'), pg_temp.fx('handed'))), 0::bigint, 'nothing where nothing was said');
select pg_temp.as_system();
select ok(exists (select 1 from public.activity_log a where a.action = 'warning_overridden' and a.meta ->> 'member_id' = pg_temp.fx('staff1')::text), 'and in its history');
select is((select n.title || ' | ' || n.body from public.notifications n where n.recipient_id = pg_temp.fx('staff2') and n.kind = 'task_changed'),
  'Task changed: Task led | Changed: primary owner', 'who stays on it reads that its lead changed, as from Edit task');
select is((select count(*) from public.notifications n where n.recipient_id = pg_temp.fx('staff1') and n.kind = 'task_changed'), 0::bigint, 'the new lead has their own alert');

-- Leave of a taker is recorded too; somebody invited has not left.
select pg_temp.as_member('owner');
select pg_temp.shoot('away', array['staff2'], pg_temp.at(18), pg_temp.at(19));
select pg_temp.mk('invited', null, array['coord', 'staff2']);
select pg_temp.as_system();
set local session_replication_role = replica;
update public.members set status = 'invited', joined_at = null, invited_at = now() where id = pg_temp.fx('coord');
set local session_replication_role = origin;
select pg_temp.as_member('owner');
select is((select (t ->> 'leads') from jsonb_array_elements(public.member_leaving(pg_temp.fx('staff2')) -> 'tasks') t where t ->> 'title' = 'Task invited'),
  'false', 'a task led by somebody invited is still theirs');
select is(public.member_leave(pg_temp.fx('staff2'), null, '[]', '[]', pg_temp.mv('away>admin3', 'invited>admin2', 'after>admin2', 'led>staff1')) ->> 'tasks', '4', 'another leaves');
select is(pg_temp.lead('invited'), 'coord', 'and stays theirs');
select is((select string_agg(w.kind || ' ' || (w.details ->> 'leave'), ',') from public.task_warnings w where w.task_id = pg_temp.fx('away')), 'on_leave leave', 'leave in the record');
select is((select string_agg(w.kind || ' ' || (w.details ->> 'leave'), ',') from public.task_warnings w where w.task_id = pg_temp.fx('after')), 'on_leave half_day', 'half a day too');

-- A checker made Crew checks nothing either.
-- Whoever stays on several of the leaver's tasks: one alert, however many. Two halves of one day asked for
-- one by one are one day ahead.
select pg_temp.as_system();
set local session_replication_role = replica;
update public.members set status = 'active', joined_at = now() - interval '30 days' where id = pg_temp.fx('coord');
set local session_replication_role = origin;
insert into public.leave_requests (member_id, type, half, start_date, end_date, state, source, decided_at, decided_by)
select pg_temp.fx('coord'), 'half_day', h, app.today_ist() + 9, app.today_ist() + 9, 'approved', 'form', now(), pg_temp.fx('owner')
from unnest(array['morning', 'afternoon']) h;
select pg_temp.as_member('owner');
select pg_temp.mk('m1', null, array['coord', 'admin4', 'admin3']);
select pg_temp.mk('m2', null, array['coord', 'admin4', 'admin3']);
select pg_temp.mk('m3', null, array['coord', 'admin3']);
select is((select jsonb_array_length(public.member_leaving(pg_temp.fx('coord')) -> 'leave_ahead')), 1, 'two halves asked for one by one: one line');
select public.member_leave(pg_temp.fx('coord'), null, '[]', '[]', pg_temp.mv('invited>staff1', 'm1>staff1', 'm2>staff1', 'm3>admin4'));
select pg_temp.as_system();
create function pg_temp.stays(k text) returns text language sql stable security definer as $$
  select string_agg(n.kind || ' | ' || n.title || ' | ' || n.body || ' | ' || n.link, ' ;; ' order by n.title)
  from public.notifications n where n.recipient_id = pg_temp.fx(k)
    and (n.kind = 'task_changed' or n.title like '%lead%') and n.title !~ 'Task led';
$$;
select ok(pg_temp.stays('admin4') ~ '^tasks_handed_over \| staff1 now leads 2 tasks you''re on \| (Task m1, Task m2|Task m2, Task m1) · by owner\. \| /tasks$', 'one new lead for them all: by name, once');
select ok(pg_temp.stays('admin3') ~ '^tasks_handed_over \| 3 tasks you''re on have a new lead \| Task m., Task m., Task m. · by owner\. \| /tasks$', 'different ones: how many, once');
select ok(pg_temp.stays('admin2') ~ '^task_changed \| Task changed: Task invited \| Changed: primary owner \| /tasks/', 'one task: as from Edit task');
select is((select count(*) from public.notifications n where n.recipient_id = pg_temp.fx('admin4') and n.kind = 'tasks_handed_over'), 2::bigint, 'what they are given themselves is an alert of its own');
select pg_temp.as_member('owner');

select pg_temp.mk('ended', 'admin4', array['staff1']);
select pg_temp.mk('ended_old', 'admin4', array['staff1']);
select public.task_cancel(pg_temp.fx('ended'), 'no');
select pg_temp.as_system();
update public.members set role = 'staff' where id = pg_temp.fx('admin4');
set local session_replication_role = replica;
update public.tasks set approving_admin_id = pg_temp.fx('admin4'), admin_step = 'required' where id = pg_temp.fx('ended_old');
set local session_replication_role = origin;
select pg_temp.as_member('owner');
select public.task_reopen(pg_temp.fx('ended'), 'again');
select is(pg_temp.route('ended'), 'todo,none,-', 'reopened: a checker made Crew is off it');
select is((select meta ->> 'reason' from public.activity_log where entity_id = pg_temp.fx('ended') and action = 'approver_changed'), 'approver_role_changed', 'and the history says why');
select pg_temp.as_member('staff1');
select is(public.task_submit_done(pg_temp.fx('ended_old')), 'admin_approved'::public.task_state, 'done: straight to the Owner');

-- Reports: what was handed in before the new person had the task is not their "First handed in".
select pg_temp.as_member('owner');
select pg_temp.mk('reel', null, array['admin2']);
select pg_temp.mk('own_work', null, array['staff1']);
select pg_temp.as_member('admin2'); select public.task_submit_done(pg_temp.fx('reel'));
select pg_temp.as_member('staff1'); select public.task_submit_done(pg_temp.fx('own_work'));
select pg_temp.as_system();
set local session_replication_role = replica;
update public.task_submissions set at = now() - interval '30 hours' where task_id = pg_temp.fx('reel');
update public.task_assignees set assigned_at = now() - interval '5 hours' where task_id = pg_temp.fx('own_work');
update public.task_submissions set at = now() - interval '1 hour' where task_id = pg_temp.fx('own_work');
set local session_replication_role = origin;
select pg_temp.as_member('owner');
select public.member_leave(pg_temp.fx('admin2'), null, pg_temp.clients_to('admin3'), '[]',
  (select jsonb_agg(jsonb_build_object('task_id', t ->> 'id', 'member_id', pg_temp.fx('staff1'))) from jsonb_array_elements(public.member_leaving(pg_temp.fx('admin2')) -> 'tasks') t));
select public.task_review(pg_temp.fx('reel'), 'approved');
select public.task_review(pg_temp.fx('own_work'), 'approved');
select is((select row(x.owned_completed, round(x.hand_in_hours::numeric, 1))::text from public.report_people_v2(app.today_ist(), app.today_ist()) x where x.member_id = pg_temp.fx('staff1')),
  '(2,4.0)', 'both count as theirs, the time only of what they handed in themselves');

-- After midnight, still in from yesterday.
select pg_temp.as_system();
insert into public.attendance_days (member_id, work_date, state, submitted_choice, submitted_at, started_at, end_not_recorded)
values (pg_temp.fx('admin3'), app.today_ist() - 1, 'pending_review', 'present', now(), app.ist_day_start(app.today_ist() - 1) + interval '10 hours', true);
update public.org_settings set end_day_cutoff_time = '23:59:59';
select pg_temp.as_member('owner');
select ok((select j ->> 'today' = 'started' and (j ->> 'started_at')::timestamptz = app.ist_day_start(app.today_ist() - 1) + interval '10 hours'
  from (select public.member_leaving(pg_temp.fx('admin3')) j) x), 'still in from yesterday, before the cutoff: since then');
select pg_temp.as_system();
update public.org_settings set end_day_cutoff_time = '00:00';
select pg_temp.as_member('owner');
select isnt((select public.member_leaving(pg_temp.fx('admin3')) ->> 'today'), 'started', 'after the cutoff that day is closed');

select * from finish();
rollback;
