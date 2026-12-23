-- v7.2 Clear Late and its Undo (migration v72_clear_late; WORKFLOWS §1; owner 14 Nov and 23 Dec 2026):
-- attendance_clear_late() per role; only a Late first tried in time with no network, only while the day waits,
-- both ways; what was recorded stays; one history row and one audit row each way; nobody is told; the day is
-- not decided by it; and who can read the new columns. Neutral names only.
begin;
\ir lib/lock-job-tables.psql
create extension if not exists pgtap with schema extensions;
select plan(36);

delete from public.approval_reminder_sends;
delete from public.early_leave_requests;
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
delete from public.attendance_stay_plans;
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
-- v3.5 U4: a Playwright run can leave a closed month behind (closed_by -> members).
delete from public.month_snapshots;
delete from public.members;
delete from auth.identities;
delete from auth.users;
delete from public.holidays;

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner',  '00000000-0000-4000-8000-000000025101'),
  ('admin1', '00000000-0000-4000-8000-000000025102'),
  ('staff1', '00000000-0000-4000-8000-000000025103'),
  ('staff2', '00000000-0000-4000-8000-000000025104'),
  ('staff3', '00000000-0000-4000-8000-000000025105'),
  ('staff4', '00000000-0000-4000-8000-000000025106'),
  ('staff5', '00000000-0000-4000-8000-000000025107'),
  ('staff6', '00000000-0000-4000-8000-000000025108'),
  ('gone',   '00000000-0000-4000-8000-000000025109');
insert into fx select 'org', id from public.organizations limit 1;
grant select, insert on fx to authenticated, anon;

create function pg_temp.fx(k text) returns uuid language sql stable as $$ select id from fx where key = k; $$;
grant execute on function pg_temp.fx(text) to authenticated, anon;
create function pg_temp.as_member(k text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', pg_temp.fx(k)::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.fx(k), 'role', 'authenticated')::text, true);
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
create function pg_temp.as_system() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end;
$$;
create function pg_temp.ist(t text) returns timestamptz language sql immutable as $$
  select (t::timestamp at time zone 'Asia/Kolkata');
$$;
create function pg_temp.h(k text, d date) returns record language sql stable as $$
  select row(h.rules_on, h.late_applies, h.early_applies, h.half, h.end_source) from app.attendance_hours(pg_temp.fx(k), d) h;
$$;
create function pg_temp.src(k text, d date) returns text language sql stable as $$
  select h.end_source from app.attendance_hours(pg_temp.fx(k), d) h;
$$;
-- A working date at least n days ahead (never a Sunday, the fixture's weekly off): request dates that stay
-- in the future whenever the test runs.
create function pg_temp.wd(n integer) returns date language sql stable as $$
  select case when extract(dow from app.today_ist() + n) = 0 then app.today_ist() + n + 1 else app.today_ist() + n end;
$$;
create function pg_temp.end_at(k text, d date) returns timestamptz language sql stable as $$
  select h.end_at from app.attendance_hours(pg_temp.fx(k), d) h;
$$;
create function pg_temp.notes(who text, kind text) returns bigint language sql stable as $$
  select count(*) from public.notifications n where n.recipient_id = pg_temp.fx(who) and n.kind = $2;
$$;
-- An approved leave for `k` on `d`.
create function pg_temp.leave(k text, d date, t public.leave_type, half text default null) returns void language sql as $$
  insert into public.leave_requests (member_id, type, start_date, end_date, state, source, decided_by, decided_at, half)
  values (pg_temp.fx(k), t, d, d, 'approved', 'owner', pg_temp.fx('owner'), now(), half);
$$;
-- A started day for `k` on `d` (IST wall times).
create function pg_temp.day(k text, d date, started text, ended text default null) returns uuid language sql as $$
  insert into public.attendance_days (member_id, work_date, state, submitted_choice, submitted_at, started_at, ended_at)
  values (pg_temp.fx(k), d, 'pending_review', 'present', pg_temp.ist(d || ' ' || started), pg_temp.ist(d || ' ' || started),
          case when ended is null then null else pg_temp.ist(d || ' ' || ended) end)
  returning id;
$$;
create function pg_temp.req(k text, d date, asked text, state text default 'waiting', left_at text default null) returns uuid
language sql as $$
  insert into public.early_leave_requests (org_id, member_id, day_id, requested_at, reason, end_at, state, left_at,
                                          decided_by, decided_at)
  select pg_temp.fx('org'), pg_temp.fx(k), dd.id, pg_temp.ist(d || ' ' || asked), 'A reason', pg_temp.ist(d || ' 18:00'), $4,
         case when $5 is null then null else pg_temp.ist(d || ' ' || $5) end,
         case when $4 in ('approved', 'stay', 'corrected') then pg_temp.fx('owner') end,
         case when $4 in ('approved', 'stay', 'corrected') then now() end
  from public.attendance_days dd where dd.member_id = pg_temp.fx(k) and dd.work_date = d
  returning id;
$$;

insert into auth.users (id, email) select id, key || '-251@example.com' from fx where key <> 'org';
insert into public.members (id, org_id, full_name, email, role, status, joined_at, deactivated_at)
select pg_temp.fx(k), pg_temp.fx('org'), initcap(k), k || '-251@example.com', r::public.member_role, s::public.member_status,
       pg_temp.ist('2026-09-01 09:00'), case when s = 'deactivated' then now() - interval '1 day' end
from (values ('owner', 'owner', 'active'), ('admin1', 'admin', 'active'), ('staff1', 'staff', 'active'),
             ('staff2', 'staff', 'active'), ('staff3', 'staff', 'active'), ('staff4', 'staff', 'active'),
             ('staff5', 'staff', 'active'), ('staff6', 'staff', 'active'), ('gone', 'staff', 'deactivated')) as v(k, r, s);
insert into public.task_types (org_id, name, kind, shows_on_calendar, has_location, position)
values (pg_temp.fx('org'), 'Type 251', 'event', true, false, 'z251');
insert into fx select 'type', id from public.task_types where org_id = pg_temp.fx('org') and name = 'Type 251';
update public.org_settings set weekly_off_days = '{0}', work_start_time = '10:00', work_end_time = '18:00'
where org_id = pg_temp.fx('org');
select pg_temp.as_member('owner');
insert into fx select 'free', public.member_add_freelancer('Free 251', null, null, pg_temp.fx('staff2'));
select pg_temp.as_system();

delete from public.notifications; -- the freelancer's coordinator was told
-- Every working-hours function reads this transaction-local clock (app.now(), migration w0_test_clock).
create function pg_temp.at(t text) returns void language sql as $$
  select set_config('app.test_now', pg_temp.ist(t)::text, true);
$$;
grant execute on function pg_temp.at(text) to authenticated;
create function pg_temp.the_day(k text, d date) returns uuid language sql stable security definer as $$
  select dd.id from public.attendance_days dd where dd.member_id = pg_temp.fx(k) and dd.work_date = d;
$$;
grant execute on function pg_temp.the_day(text, date), pg_temp.ist(text), pg_temp.notes(text, text) to authenticated, anon;

-- Fixtures: Wed 11 Nov 2026. staff1 tried in time, staff2 too late already, staff3 no note, staff4 on time.
select pg_temp.at('2026-11-11 10:22');
select pg_temp.as_member('staff1');
select public.attendance_start_day();
select public.attendance_late_reason('No network. First tried 9:52 am (phone time)');
select public.attendance_note_offline_try(pg_temp.ist('2026-11-11 09:52'), pg_temp.ist('2026-11-11 10:22'));
select pg_temp.as_member('staff3');
select public.attendance_start_day();
select pg_temp.at('2026-11-11 10:50');
select pg_temp.as_member('staff2');
select public.attendance_start_day();
select public.attendance_note_offline_try(pg_temp.ist('2026-11-11 10:40'), pg_temp.ist('2026-11-11 10:50'));
select pg_temp.at('2026-11-11 10:05');
select pg_temp.as_member('staff4');
select public.attendance_start_day();
select pg_temp.at('2026-11-11 11:30');
select pg_temp.as_system();
create temporary table was as select d.* from public.attendance_days d where d.id = pg_temp.the_day('staff1', '2026-11-11');

-- 1. Who may ----------------------------------------------------------------------------------------------
select pg_temp.as_member('admin1');
select throws_ok($$ select public.attendance_clear_late(pg_temp.the_day('staff1', '2026-11-11')) $$, 'P0001', 'FORBIDDEN', 'an Admin can''t clear a Late');
select pg_temp.as_member('staff1');
select throws_ok($$ select public.attendance_clear_late(pg_temp.the_day('staff1', '2026-11-11')) $$, 'P0001', 'FORBIDDEN', 'nor the person their own');
select pg_temp.as_member('gone');
select throws_ok($$ select public.attendance_clear_late(pg_temp.the_day('staff1', '2026-11-11')) $$, 'P0001', 'UNAUTHENTICATED', 'nor a deactivated member');
select pg_temp.as_anon();
select throws_ok($$ select public.attendance_clear_late(gen_random_uuid()) $$, '42501', null, 'anon can''t call it');

-- 2. What can be cleared ----------------------------------------------------------------------------------
select pg_temp.as_member('owner');
select throws_ok($$ select public.attendance_clear_late(gen_random_uuid()) $$, 'P0001', 'NOT_FOUND', 'a day that doesn''t exist');
select throws_ok($$ select public.attendance_clear_late(pg_temp.the_day('staff2', '2026-11-11')) $$, 'P0001', 'INVALID_STATE', 'a first try that was late already');
select throws_ok($$ select public.attendance_clear_late(pg_temp.the_day('staff3', '2026-11-11')) $$, 'P0001', 'INVALID_STATE', 'a Late with no note');
select throws_ok($$ select public.attendance_clear_late(pg_temp.the_day('staff4', '2026-11-11')) $$, 'P0001', 'INVALID_STATE', 'a day that isn''t Late');
select throws_ok($$ select public.attendance_clear_late(pg_temp.the_day('staff1', '2026-11-11'), true) $$, 'P0001', 'INVALID_STATE', 'nothing to undo yet');

-- 3. Cleared ----------------------------------------------------------------------------------------------
select lives_ok($$ select public.attendance_clear_late(pg_temp.the_day('staff1', '2026-11-11')) $$, 'the Owner clears it');
select pg_temp.as_system();
select is((select row(d.late_cleared_at is not null, d.late_cleared_by, d.late_clear_reason)::text from public.attendance_days d
           where d.id = pg_temp.the_day('staff1', '2026-11-11')),
  row(true, pg_temp.fx('owner'), 'No network: first tried 9:52 am, by their phone.'::text)::text, 'who, when and why, in words that prove nothing');
select is((select (to_jsonb(d) - array['late_cleared_at', 'late_cleared_by', 'late_clear_reason', 'updated_at']) from public.attendance_days d
           where d.id = pg_temp.the_day('staff1', '2026-11-11')),
  (select to_jsonb(w) - array['late_cleared_at', 'late_cleared_by', 'late_clear_reason', 'updated_at'] from was w),
  'every other column is as it was: the start, 22 minutes, their reason, still waiting for the Owner');
select is((select count(*) from public.attendance_events e where e.attendance_day_id = pg_temp.the_day('staff1', '2026-11-11')
           and e.action = 'late_cleared' and e.actor_id = pg_temp.fx('owner')), 1::bigint, 'one line in the day''s history, by the Owner');
select is((select count(*) from public.activity_log a where a.entity_id = pg_temp.the_day('staff1', '2026-11-11') and a.action = 'late_cleared'),
  1::bigint, 'and one in the activity log');
select is((select count(*) from public.notifications), 0::bigint, 'nobody is told');
select pg_temp.as_member('owner');
select throws_ok($$ select public.attendance_clear_late(pg_temp.the_day('staff1', '2026-11-11')) $$, 'P0001', 'INVALID_STATE', 'not twice');

-- 4. Undo -------------------------------------------------------------------------------------------------
select pg_temp.as_member('staff1');
select throws_ok($$ select public.attendance_clear_late(pg_temp.the_day('staff1', '2026-11-11'), true) $$, 'P0001', 'FORBIDDEN', 'Undo is the Owner''s too');
select pg_temp.as_member('owner');
select lives_ok($$ select public.attendance_clear_late(pg_temp.the_day('staff1', '2026-11-11'), true) $$, 'the Owner takes it back');
select pg_temp.as_system();
select is((select to_jsonb(d) - 'updated_at' from public.attendance_days d where d.id = pg_temp.the_day('staff1', '2026-11-11')),
  (select to_jsonb(w) - 'updated_at' from was w), 'the day is exactly as before');
select is((select string_agg(e.action, ',' order by e.id) from public.attendance_events e
           where e.attendance_day_id = pg_temp.the_day('staff1', '2026-11-11')), 'started,late_cleared,late_clear_undone', 'both stay in its history');

-- 5. Once decided, only a correction ----------------------------------------------------------------------
select pg_temp.as_member('owner');
select public.attendance_clear_late(pg_temp.the_day('staff1', '2026-11-11'));
select is(public.attendance_decide(pg_temp.the_day('staff1', '2026-11-11'), 'approve')::text, 'approved', 'a cleared day still waits for Approve, and takes it');
select throws_ok($$ select public.attendance_clear_late(pg_temp.the_day('staff1', '2026-11-11'), true) $$, 'P0001', 'INVALID_STATE', 'no Undo after Approve');
select pg_temp.as_system();
update public.attendance_days set offline_tried_at = pg_temp.ist('2026-11-11 09:50'), offline_clock_off_seconds = 0, offline_in_time = true
where id = pg_temp.the_day('staff3', '2026-11-11');
select pg_temp.as_member('owner');
select public.attendance_decide(pg_temp.the_day('staff3', '2026-11-11'), 'approve');
select throws_ok($$ select public.attendance_clear_late(pg_temp.the_day('staff3', '2026-11-11')) $$, 'P0001', 'INVALID_STATE', 'approved as late: no Clear Late');
select is(public.attendance_decide(pg_temp.the_day('staff3', '2026-11-11'), 'correct', 'absent', 'Checked again')::text, 'corrected', 'Correct works as before');
select pg_temp.as_system();
select is((select row(d.late_minutes, d.late_cleared_at)::text from public.attendance_days d where d.id = pg_temp.the_day('staff3', '2026-11-11')),
  row(22, null::timestamptz)::text, 'and leaves the minutes, as before');
select is((select row(d.state, d.final_status, d.late_minutes, d.late_cleared_at is not null)::text from public.attendance_days d
           where d.id = pg_temp.the_day('staff1', '2026-11-11')), row('approved', 'present', 22, true)::text,
  'the approved one: Present, 22 minutes kept, the Late cleared');

-- 6. The rows themselves ----------------------------------------------------------------------------------
select throws_ok($$ update public.attendance_days set late_cleared_at = now() where id = pg_temp.the_day('staff2', '2026-11-11') $$, '23514', null,
  'a Late cleared by nobody is refused');
select throws_ok(format($$ update public.attendance_days set late_cleared_at = now(), late_cleared_by = %L, late_clear_reason = 'x'
  where id = pg_temp.the_day('staff4', '2026-11-11') $$, pg_temp.fx('owner')), '23514', null, 'nor on a day that isn''t Late');
select throws_ok(format($$ insert into public.attendance_events (attendance_day_id, action) values (%L, 'logout') $$, pg_temp.the_day('staff1', '2026-11-11')),
  '23514', null, 'the history still refuses the old logout');
select pg_temp.as_member('owner');
select throws_ok($$ update public.attendance_days set late_cleared_at = null $$, '42501', null, 'not even the Owner writes past the function');

-- 7. Who can read them: their own row on purpose (PERMISSIONS), nobody else's -----------------------------
select is((select count(*) from public.attendance_days d where d.late_cleared_at is not null), 1::bigint, 'the Owner reads it');
select pg_temp.as_member('staff1');
select is((select row(d.offline_tried_at is not null, d.late_clear_reason is not null)::text from public.attendance_days d
           where d.id = pg_temp.the_day('staff1', '2026-11-11')), row(true, true)::text, 'they can read their own');
select is((select count(*) from public.attendance_days d where d.member_id <> pg_temp.fx('staff1')), 0::bigint, 'and nobody else''s');
select pg_temp.as_member('staff2');
select is((select count(*) from public.attendance_days d where d.late_cleared_at is not null), 0::bigint, 'another Crew member reads none of it');
select pg_temp.as_member('admin1');
select is((select count(*) from public.attendance_days d where d.offline_tried_at is not null), 0::bigint, 'nor an Admin');
select is((select count(*) from public.attendance_events e where e.action like 'late_clear%'), 0::bigint, 'nor the history of it');
select pg_temp.as_system();

select * from finish();
rollback;
