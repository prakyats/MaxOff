-- v7.2 Clear Late, the phone's note (migration v72_clear_late; WORKFLOWS §1; owner 14 Nov and 23 Dec 2026):
-- attendance_note_offline_try() keeps, once, when the caller's own phone first tried Start day today with no
-- network. Who may (Admin and Crew, their own day; the Owner, a freelancer and anon not); what is passed over
-- (on time, decided, a second note, after the start, another day, no sense); the two clocks' difference; and
-- that the start, the minutes late and the reason never change by it. Neutral names only.
begin;
\ir lib/lock-job-tables.psql
create extension if not exists pgtap with schema extensions;
select plan(30);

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
  ('owner',  '00000000-0000-4000-8000-000000025001'),
  ('admin1', '00000000-0000-4000-8000-000000025002'),
  ('staff1', '00000000-0000-4000-8000-000000025003'),
  ('staff2', '00000000-0000-4000-8000-000000025004'),
  ('staff3', '00000000-0000-4000-8000-000000025005'),
  ('staff4', '00000000-0000-4000-8000-000000025006'),
  ('staff5', '00000000-0000-4000-8000-000000025007'),
  ('staff6', '00000000-0000-4000-8000-000000025008'),
  ('gone',   '00000000-0000-4000-8000-000000025009');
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

insert into auth.users (id, email) select id, key || '-250@example.com' from fx where key <> 'org';
insert into public.members (id, org_id, full_name, email, role, status, joined_at, deactivated_at)
select pg_temp.fx(k), pg_temp.fx('org'), initcap(k), k || '-250@example.com', r::public.member_role, s::public.member_status,
       pg_temp.ist('2026-09-01 09:00'), case when s = 'deactivated' then now() - interval '1 day' end
from (values ('owner', 'owner', 'active'), ('admin1', 'admin', 'active'), ('staff1', 'staff', 'active'),
             ('staff2', 'staff', 'active'), ('staff3', 'staff', 'active'), ('staff4', 'staff', 'active'),
             ('staff5', 'staff', 'active'), ('staff6', 'staff', 'active'), ('gone', 'staff', 'deactivated')) as v(k, r, s);
insert into public.task_types (org_id, name, kind, shows_on_calendar, has_location, position)
values (pg_temp.fx('org'), 'Type 250', 'event', true, false, 'z250');
insert into fx select 'type', id from public.task_types where org_id = pg_temp.fx('org') and name = 'Type 250';
update public.org_settings set weekly_off_days = '{0}', work_start_time = '10:00', work_end_time = '18:00'
where org_id = pg_temp.fx('org');
select pg_temp.as_member('owner');
insert into fx select 'free', public.member_add_freelancer('Free 250', null, null, pg_temp.fx('staff2'));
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

-- 1. The ordinary case: Wed 11 Nov 2026, tried 9:52, started 10:22 ------------------------------------
select pg_temp.at('2026-11-11 10:22');
select pg_temp.as_member('staff1');
select public.attendance_start_day();
select public.attendance_late_reason('No network. First tried 9:52 am (phone time)');
select pg_temp.as_system();
create temporary table was as select d.* from public.attendance_days d where d.id = pg_temp.the_day('staff1', '2026-11-11');
select is((select late_minutes from was), 22, 'the start is recorded as ever: 22 minutes late');
select pg_temp.as_member('staff1');
select is(public.attendance_note_offline_try(pg_temp.ist('2026-11-11 09:52'), pg_temp.ist('2026-11-11 10:22')), true, 'their note is kept');
select pg_temp.as_system();
select is((select row(d.offline_tried_at, d.offline_clock_off_seconds, d.offline_in_time)::text from public.attendance_days d
           where d.id = pg_temp.the_day('staff1', '2026-11-11')),
  row(pg_temp.ist('2026-11-11 09:52'), 0, true)::text, 'the phone''s time, no difference, and in time');
select is((select row(d.started_at, d.late_minutes, d.late_reason, d.state, d.final_status, d.late_cleared_at)::text
           from public.attendance_days d where d.id = pg_temp.the_day('staff1', '2026-11-11')),
  (select row(w.started_at, w.late_minutes, w.late_reason, w.state, w.final_status, w.late_cleared_at)::text from was w),
  'the start, the minutes, the reason and the day''s standing are as they were');
select is((select a.actor_id from public.activity_log a where a.action = 'offline_try_noted'
           and a.entity_id = pg_temp.the_day('staff1', '2026-11-11')), pg_temp.fx('staff1'), 'the note is in the activity log, by them');
select is((select count(*) from public.notifications), 0::bigint, 'and nobody is told');
select pg_temp.as_member('staff1');
select is(public.attendance_note_offline_try(pg_temp.ist('2026-11-11 08:00'), pg_temp.ist('2026-11-11 10:22')), false, 'a second note is passed over');
select pg_temp.as_system();
select is((select d.offline_tried_at from public.attendance_days d where d.id = pg_temp.the_day('staff1', '2026-11-11')),
  pg_temp.ist('2026-11-11 09:52'), 'the first one stays');

-- 2. In time, or not: the grace ends at 10:15 -------------------------------------------------------------
select pg_temp.at('2026-11-11 10:50');
select pg_temp.as_member('admin1');
select public.attendance_start_day();
select is(public.attendance_note_offline_try(pg_temp.ist('2026-11-11 10:40'), pg_temp.ist('2026-11-11 10:50')), true, 'an Admin''s own note, tried 10:40');
select pg_temp.as_member('staff2');
select public.attendance_start_day();
select is(public.attendance_note_offline_try(pg_temp.ist('2026-11-11 10:15'), pg_temp.ist('2026-11-11 10:50')), true, 'tried 10:15 exactly');
select pg_temp.as_system();
select is((select d.offline_in_time from public.attendance_days d where d.id = pg_temp.the_day('admin1', '2026-11-11')), false,
  'a first try at 10:40 was late already: kept, not in time');
select is((select d.offline_in_time from public.attendance_days d where d.id = pg_temp.the_day('staff2', '2026-11-11')), true,
  'at the grace''s last minute it was in time');

-- 3. A phone whose clock is wrong -------------------------------------------------------------------------
-- 40 minutes fast: it says 10:32 for a try at 9:52, after the 10:22 start by its own words.
select pg_temp.at('2026-11-11 10:22');
select pg_temp.as_member('staff3');
select public.attendance_start_day();
select is(public.attendance_note_offline_try(pg_temp.ist('2026-11-11 10:32'), pg_temp.ist('2026-11-11 11:02')), true, 'a fast phone''s note is kept');
-- 30 minutes slow: it says 10:05 for a try at 10:35, which was late.
select pg_temp.at('2026-11-11 10:50');
select pg_temp.as_member('staff4');
select public.attendance_start_day();
select is(public.attendance_note_offline_try(pg_temp.ist('2026-11-11 10:05'), pg_temp.ist('2026-11-11 10:20')), true, 'a slow phone''s note is kept');
select pg_temp.as_system();
select is((select row(d.offline_tried_at, d.offline_clock_off_seconds, d.offline_in_time)::text from public.attendance_days d
           where d.id = pg_temp.the_day('staff3', '2026-11-11')),
  row(pg_temp.ist('2026-11-11 10:32'), 2400, true)::text, 'its own time as it said it, 40 minutes ahead, and in time once that is taken off');
select is((select row(d.offline_clock_off_seconds, d.offline_in_time)::text from public.attendance_days d
           where d.id = pg_temp.the_day('staff4', '2026-11-11')), row(-1800, false)::text,
  'a slow clock can''t make a late try look in time');

-- 4. What is passed over, never an error ------------------------------------------------------------------
select pg_temp.at('2026-11-11 10:05');
select pg_temp.as_member('staff5');
select is(public.attendance_note_offline_try(pg_temp.ist('2026-11-11 09:52'), pg_temp.ist('2026-11-11 10:05')), false, 'no day started: nothing to note');
select public.attendance_start_day();
select is(public.attendance_note_offline_try(pg_temp.ist('2026-11-11 09:52'), pg_temp.ist('2026-11-11 10:05')), false, 'a start in time keeps no note');
select pg_temp.at('2026-11-11 10:30');
select pg_temp.as_member('staff6');
select public.attendance_start_day();
select is(public.attendance_note_offline_try(pg_temp.ist('2026-11-11 10:30'), pg_temp.ist('2026-11-11 10:30')), false, 'a try that is not before the start');
select is(public.attendance_note_offline_try(pg_temp.ist('2026-11-10 23:50'), pg_temp.ist('2026-11-11 10:30')), false, 'yesterday''s try');
select is(public.attendance_note_offline_try(pg_temp.ist('2026-11-11 10:40'), pg_temp.ist('2026-11-11 10:30')), false, 'a try later than the phone''s own clock');
select is(public.attendance_note_offline_try(null, pg_temp.ist('2026-11-11 10:30')), false, 'no time');
select is(public.attendance_note_offline_try('-infinity', 'infinity'), false, 'no time that means anything');
select is(public.attendance_note_offline_try(pg_temp.ist('1970-01-01 05:40'), pg_temp.ist('1970-01-01 05:45')), false, 'a phone years away');
select pg_temp.as_member('owner');
select public.attendance_decide(pg_temp.the_day('staff6', '2026-11-11'), 'approve');
select pg_temp.as_member('staff6');
select is(public.attendance_note_offline_try(pg_temp.ist('2026-11-11 09:52'), pg_temp.ist('2026-11-11 10:30')), false, 'a day the Owner has decided keeps no note');
select pg_temp.as_system();
select is((select count(*) from public.attendance_days d where d.offline_tried_at is not null), 5::bigint, 'five notes in all');

-- 5. Who may ----------------------------------------------------------------------------------------------
select pg_temp.as_member('owner');
select throws_ok($$ select public.attendance_note_offline_try(now(), now()) $$, 'P0001', 'FORBIDDEN', 'the Owner has no day');
select pg_temp.as_member('gone');
select throws_ok($$ select public.attendance_note_offline_try(now(), now()) $$, 'P0001', 'UNAUTHENTICATED', 'nor a deactivated member');
select pg_temp.as_anon();
select throws_ok($$ select public.attendance_note_offline_try(now(), now()) $$, '42501', null, 'anon can''t call it');
select pg_temp.as_member('staff1');
select throws_ok($$ update public.attendance_days set offline_tried_at = now(), offline_in_time = true $$, '42501', null, 'nobody writes it past the function');
select pg_temp.as_system();

select * from finish();
rollback;
