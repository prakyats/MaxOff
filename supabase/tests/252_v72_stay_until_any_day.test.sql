-- v7.2 Stay until for any day (migration v72_stay_until_any_day; WORKFLOWS §1, §9; owner 12 Nov and 23 Dec 2026):
-- attendance_stay_plan_set / _clear / _ahead per role and every refusal (a day off, a holiday, leave of the full
-- day or the afternoon, over 60 days, the wrong time); one live plan a date, a changed one kept; the person told
-- once, never by email; a holiday or a leave added later leaves it unused; the start puts it on the day; and the
-- day's end before and after the start. Neutral names only.
begin;
\ir lib/lock-job-tables.psql
create extension if not exists pgtap with schema extensions;
select plan(101);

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
  ('owner',  '00000000-0000-4000-8000-000000025201'),
  ('admin1', '00000000-0000-4000-8000-000000025202'),
  ('staff1', '00000000-0000-4000-8000-000000025203'),
  ('staff2', '00000000-0000-4000-8000-000000025204'),
  ('staff3', '00000000-0000-4000-8000-000000025205'),
  ('staff4', '00000000-0000-4000-8000-000000025206'),
  ('staff5', '00000000-0000-4000-8000-000000025207'),
  ('staff6', '00000000-0000-4000-8000-000000025208'),
  ('gone',   '00000000-0000-4000-8000-000000025209');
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

insert into auth.users (id, email) select id, key || '-252@example.com' from fx where key <> 'org';
insert into public.members (id, org_id, full_name, email, role, status, joined_at, deactivated_at)
select pg_temp.fx(k), pg_temp.fx('org'), initcap(k), k || '-252@example.com', r::public.member_role, s::public.member_status,
       pg_temp.ist('2026-09-01 09:00'), case when s = 'deactivated' then now() - interval '1 day' end
from (values ('owner', 'owner', 'active'), ('admin1', 'admin', 'active'), ('staff1', 'staff', 'active'),
             ('staff2', 'staff', 'active'), ('staff3', 'staff', 'active'), ('staff4', 'staff', 'active'),
             ('staff5', 'staff', 'active'), ('staff6', 'staff', 'active'), ('gone', 'staff', 'deactivated')) as v(k, r, s);
insert into public.task_types (org_id, name, kind, shows_on_calendar, has_location, position)
values (pg_temp.fx('org'), 'Type 252', 'event', true, false, 'z252');
insert into fx select 'type', id from public.task_types where org_id = pg_temp.fx('org') and name = 'Type 252';
update public.org_settings set weekly_off_days = '{0}', work_start_time = '10:00', work_end_time = '18:00'
where org_id = pg_temp.fx('org');
select pg_temp.as_member('owner');
insert into fx select 'free', public.member_add_freelancer('Free 252', null, null, pg_temp.fx('staff2'));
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
grant execute on function pg_temp.err(text) to authenticated, anon;

-- Wed 11 Nov 2026, 9:00. 60 days on is Sun 10 Jan 2027; Sat 9 Jan is the last working day that can be chosen.
select pg_temp.at('2026-11-11 09:00');
create function pg_temp.setp(k text, d date, t text) returns text language sql as $$
  select pg_temp.err(format('select public.attendance_stay_plan_set(%L, %L, %L)', pg_temp.fx(k), d, pg_temp.ist(d || ' ' || t)));
$$;
create function pg_temp.live(k text, d date) returns uuid language sql stable security definer as $$
  select p.id from public.attendance_stay_plans p where p.member_id = pg_temp.fx(k) and p.work_date = d and p.cleared_at is null;
$$;
grant execute on function pg_temp.setp(text, date, text), pg_temp.live(text, date) to authenticated, anon;

-- 1. Who may ----------------------------------------------------------------------------------------------
select pg_temp.as_member('admin1');
select is(pg_temp.setp('staff1', '2026-11-12', '20:00'), 'FORBIDDEN: Only the Owner decides attendance and leave.', 'an Admin can''t set one');
select is(pg_temp.setp('admin1', '2026-11-12', '20:00'), 'FORBIDDEN: Only the Owner decides attendance and leave.', 'nor their own');
select is(pg_temp.err(format('select * from public.attendance_stay_plans_ahead(%L)', pg_temp.fx('admin1'))), 'FORBIDDEN: Only the Owner decides attendance and leave.', 'nor read the person''s page');
select pg_temp.as_member('staff1');
select is(pg_temp.setp('staff1', '2026-11-12', '20:00'), 'FORBIDDEN: Only the Owner decides attendance and leave.', 'nor may the Crew');
select pg_temp.as_member('gone');
select is(pg_temp.setp('staff1', '2026-11-12', '20:00'), 'UNAUTHENTICATED: Your account is not active.', 'nor a deactivated member');
select pg_temp.as_anon();
select is(pg_temp.setp('staff1', '2026-11-12', '20:00'), 'NO_PRIVILEGE', 'anon can''t call it');
select is(pg_temp.err('select public.attendance_stay_plan_clear(gen_random_uuid())'), 'NO_PRIVILEGE', 'nor take one back');
select is(pg_temp.err('select * from public.attendance_stay_plans'), 'NO_PRIVILEGE', 'nor read the table');

-- 2. What is refused --------------------------------------------------------------------------------------
select pg_temp.as_system();
insert into public.holidays (org_id, date, name) values (pg_temp.fx('org'), '2026-11-13', 'Holiday');
select pg_temp.leave('staff2', '2026-11-12', 'leave');
select pg_temp.leave('staff3', '2026-11-12', 'half_day', 'afternoon');
select pg_temp.leave('staff4', '2026-11-12', 'half_day', 'morning');
select pg_temp.leave('staff5', '2026-11-12', 'half_day', 'morning');
select pg_temp.leave('staff5', '2026-11-12', 'half_day', 'afternoon');
select pg_temp.as_member('owner');
select is(pg_temp.setp('staff1', '2026-11-15', '20:00'), 'INVALID_STATE: That''s a day off. There''s no end time to move.', 'a Sunday');
select is(pg_temp.setp('staff1', '2026-11-13', '20:00'), 'INVALID_STATE: That''s a day off. There''s no end time to move.', 'a holiday');
select is(pg_temp.setp('staff2', '2026-11-12', '20:00'), 'INVALID_STATE: Staff2 is on leave that day.', 'a day of approved leave');
select is(pg_temp.setp('staff3', '2026-11-12', '20:00'), 'INVALID_STATE: Staff3 is on leave that day.', 'the afternoon off (owner 23 Dec 2026)');
select is(pg_temp.setp('staff5', '2026-11-12', '20:00'), 'INVALID_STATE: Staff5 is on leave that day.', 'a day off made of two halves');
select is(pg_temp.setp('staff1', '2026-11-10', '20:00'), 'VALIDATION: Choose a day from today to 60 days ahead.', 'yesterday');
select is(pg_temp.setp('staff1', '2027-01-11', '20:00'), 'VALIDATION: Choose a day from today to 60 days ahead.', '61 days ahead');
select is(pg_temp.setp('staff1', '2026-11-12', '18:00'), 'VALIDATION: Choose a time on that day, after 6 pm.', 'the working end time itself');
select is(pg_temp.err(format('select public.attendance_stay_plan_set(%L, %L, %L)', pg_temp.fx('staff1'), '2026-11-12', pg_temp.ist('2026-11-13 00:30'))),
  'VALIDATION: Choose a time on that day, after 6 pm.', 'a time on another day');
select is(pg_temp.setp('owner', '2026-11-12', '20:00'), 'VALIDATION: Stay until is for an active member who records attendance.', 'the Owner, who has no day');
select is(pg_temp.setp('gone', '2026-11-12', '20:00'), 'VALIDATION: Stay until is for an active member who records attendance.', 'someone deactivated');
select is(pg_temp.setp('free', '2026-11-12', '20:00'), 'VALIDATION: Freelancers have no attendance in MaxOff.', 'a freelancer');
select is(pg_temp.setp('org', '2026-11-12', '20:00'), 'NOT_FOUND: That person isn''t in your team.', 'nobody of the team');
select is((select count(*) from public.attendance_stay_plans), 0::bigint, 'nothing was written by any of them');

-- 3. Set, set again, changed, taken back ------------------------------------------------------------------
select is(pg_temp.setp('staff1', '2026-11-12', '20:00'), 'ok', 'the Owner asks them to stay until 8 pm tomorrow');
select is(pg_temp.setp('staff1', '2027-01-09', '20:00'), 'ok', 'and on the last day that can be chosen');
select is(pg_temp.setp('staff4', '2026-11-12', '20:00'), 'ok', 'a morning off is no reason against it');
select pg_temp.as_system();
select is((select row(n.title, n.body, n.link)::text from public.notifications n where n.entity_id = pg_temp.live('staff1', '2026-11-12')),
  row('Please stay until 8 pm on Thu 12 Nov'::text, 'Your day ends at 8 pm.'::text, '/my-day'::text)::text, 'they are told at once, the day by name');
select is((select count(*) from public.notification_deliveries d join public.notifications n on n.id = d.notification_id
           where n.kind = 'stay_until_set' and d.channel = 'email'), 0::bigint, 'never by email');
select pg_temp.as_member('owner');
select is(pg_temp.setp('staff1', '2026-11-12', '20:00'), 'ok', 'the same again (a second tap)');
select is(pg_temp.notes('staff1', 'stay_until_set'), 0::bigint, 'the Owner reads nobody''s notifications');
select pg_temp.as_system();
select is(pg_temp.notes('staff1', 'stay_until_set'), 2::bigint, 'tells them nothing twice: one for each date');
select is((select count(*) from public.attendance_stay_plans p where p.member_id = pg_temp.fx('staff1')), 2::bigint, 'and writes nothing');
select pg_temp.as_member('owner');
select is(pg_temp.setp('staff1', '2026-11-12', '21:00'), 'ok', 'changed to 9 pm');
select pg_temp.as_system();
select is((select string_agg(app.ist_time(p.until) || case when p.cleared_at is null then '' else ' (kept)' end, ', ' order by p.until)
           from public.attendance_stay_plans p where p.member_id = pg_temp.fx('staff1') and p.work_date = '2026-11-12'), '8 pm (kept), 9 pm',
  'one live, the one before it kept');
select pg_temp.as_member('admin1');
select is(pg_temp.err(format('select public.attendance_stay_plan_clear(%L)', pg_temp.live('staff1', '2027-01-09'))), 'FORBIDDEN: Only the Owner decides attendance and leave.', 'an Admin can''t take one back');
select pg_temp.as_member('owner');
select is(pg_temp.err(format('select public.attendance_stay_plan_clear(%L)', pg_temp.live('staff1', '2027-01-09'))), 'ok', 'the Owner can: back to 6 pm');
select is(pg_temp.err('select public.attendance_stay_plan_clear(gen_random_uuid())'), 'NOT_FOUND: That Stay until doesn''t exist.', 'one that isn''t there');
select pg_temp.as_system();
select is((select count(*) from public.notifications n where n.recipient_id = pg_temp.fx('staff1') and n.title = 'Your Stay until on Sat 9 Jan was removed'), 1::bigint, 'and they are told');
select is((select string_agg(a.action, ',' order by a.id) from public.activity_log a where a.entity = 'attendance_stay_plans'
           and a.diff #>> '{new,member_id}' = pg_temp.fx('staff1')::text), 'set,set,set', 'each one set is in the activity log');

-- 3b. Moved: one step, one alert -------------------------------------------------------------------------
create function pg_temp.move(k text, d date, d2 date, t text) returns text language sql as $$
  select pg_temp.err(format('select public.attendance_stay_plan_move(%L, %L, %L)', pg_temp.live(k, d), d2, pg_temp.ist(d2 || ' ' || t)));
$$;
create function pg_temp.lives(k text) returns text language sql stable as $$
  select string_agg(p.work_date || ' ' || app.ist_time(p.until), ', ' order by p.work_date) from public.attendance_stay_plans p
  where p.member_id = pg_temp.fx(k) and p.cleared_at is null;
$$;
grant execute on function pg_temp.move(text, date, date, text) to authenticated;
select pg_temp.as_member('owner');
select is(pg_temp.setp('staff5', '2026-11-17', '20:00'), 'ok', 'one to move');
select pg_temp.as_member('admin1');
select is(pg_temp.err(format('select public.attendance_stay_plan_move(%L, %L, %L)', gen_random_uuid(), '2026-11-18', pg_temp.ist('2026-11-18 20:00'))),
  'FORBIDDEN: Only the Owner decides attendance and leave.', 'an Admin can''t move one');
select pg_temp.as_anon();
select is(pg_temp.err('select public.attendance_stay_plan_move(gen_random_uuid(), current_date, now())'), 'NO_PRIVILEGE', 'nor anon');
select pg_temp.as_member('owner');
select is(pg_temp.err(format('select public.attendance_stay_plan_move(%L, %L, %L)', gen_random_uuid(), '2026-11-18', pg_temp.ist('2026-11-18 20:00'))),
  'NOT_FOUND: That Stay until doesn''t exist.', 'one that isn''t there');
select is(pg_temp.move('staff5', '2026-11-17', '2026-11-13', '20:00'), 'INVALID_STATE: That''s a day off. There''s no end time to move.', 'onto a holiday: refused');
select pg_temp.as_system();
select is(pg_temp.lives('staff5'), '2026-11-17 8 pm', 'and the old day stands');
delete from public.notifications where recipient_id = pg_temp.fx('staff5');
select pg_temp.as_member('owner');
select is(pg_temp.move('staff5', '2026-11-17', '2026-11-20', '20:00'), 'ok', 'from Tuesday to Friday');
select pg_temp.as_system();
select is(pg_temp.lives('staff5'), '2026-11-20 8 pm', 'one is live, on the new day');
select is((select string_agg(n.title || ' / ' || n.body, '; ') from public.notifications n where n.recipient_id = pg_temp.fx('staff5')),
  'Stay until moved from Tue 17 to Fri 20 Nov / Your day ends at 8 pm.', 'one alert says both days');
select is((select count(*) from public.attendance_stay_plans p where p.member_id = pg_temp.fx('staff5') and p.cleared_at is not null), 1::bigint, 'the old one is kept');
select pg_temp.as_member('owner');
select is(pg_temp.move('staff5', '2026-11-20', '2026-12-02', '21:00'), 'ok', 'over the month''s end, and later');
select is(pg_temp.move('staff5', '2026-12-02', '2026-12-02', '20:30'), 'ok', 'the same day, another time');
select is(pg_temp.move('staff5', '2026-12-02', '2026-12-02', '20:30'), 'ok', 'and the same again');
select pg_temp.as_system();
select is((select string_agg(n.title, '; ' order by n.title) from public.notifications n where n.recipient_id = pg_temp.fx('staff5')),
  'Please stay until 8:30 pm on Wed 2 Dec; Stay until moved from Fri 20 Nov to Wed 2 Dec; Stay until moved from Tue 17 to Fri 20 Nov',
  'each change is one alert, the same again none');

-- 4. Who reads them ---------------------------------------------------------------------------------------
select pg_temp.as_member('staff1');
select is((select count(*) from public.attendance_stay_plans), 3::bigint, 'a person reads their own');
select throws_ok($$ insert into public.attendance_stay_plans (org_id, member_id, work_date, until, set_by) select p.org_id, p.member_id, '2026-12-01', p.until, p.set_by from public.attendance_stay_plans p limit 1 $$, '42501', null, 'and writes none');
select pg_temp.as_member('staff2');
select is((select count(*) from public.attendance_stay_plans), 0::bigint, 'nobody else''s');
select pg_temp.as_member('admin1');
select is((select count(*) from public.attendance_stay_plans), 0::bigint, 'nor does an Admin');

-- 5. The day's end, before and after the start ------------------------------------------------------------
select pg_temp.as_system();
select is(row(pg_temp.end_at('staff1', '2026-11-12'), pg_temp.src('staff1', '2026-11-12'))::text, row(pg_temp.ist('2026-11-12 21:00'), 'stay'::text)::text, 'before they start, the day already ends at 9 pm');
select pg_temp.at('2026-11-12 09:55');
select pg_temp.as_member('staff1');
select is((select row(h.stay_until, h.end_at)::text from public.attendance_own_hours() h), row(pg_temp.ist('2026-11-12 21:00'), pg_temp.ist('2026-11-12 21:00'))::text, 'their own morning says so');
select public.attendance_start_day();
select pg_temp.as_system();
select is((select row(d.stay_until, d.stay_until_by, d.late_minutes)::text from public.attendance_days d where d.id = pg_temp.the_day('staff1', '2026-11-12')),
  row(pg_temp.ist('2026-11-12 21:00'), pg_temp.fx('owner'), null::integer)::text, 'the start puts it on the day, by the Owner');
select is((select p.applied_day_id from public.attendance_stay_plans p where p.id = pg_temp.live('staff1', '2026-11-12')), pg_temp.the_day('staff1', '2026-11-12'), 'and the plan says where it went');
select is(pg_temp.notes('staff1', 'stay_until_set'), 4::bigint, 'with no alert of its own');
select pg_temp.as_member('owner');
select is(pg_temp.err(format('select public.attendance_stay_plan_clear(%L)', pg_temp.live('staff1', '2026-11-12'))), 'INVALID_STATE: That day has started. Change it from today''s attendance.', 'from now on it is the day''s own');
select is(pg_temp.setp('staff1', '2026-11-12', '20:30'), 'ok', 'set for today once started: today''s Stay until');
select pg_temp.as_system();
select is(pg_temp.end_at('staff1', '2026-11-12'), pg_temp.ist('2026-11-12 20:30'), 'and the day ends then');

-- 6. A holiday or a leave added later ---------------------------------------------------------------------
select pg_temp.as_member('owner');
select is((select string_agg(pg_temp.setp('staff6', d::date, '20:00'), ',') from unnest(array['2026-11-16', '2026-11-17', '2026-11-18']) d), 'ok,ok,ok', 'three days ahead are set');
select pg_temp.as_system();
insert into public.holidays (org_id, date, name) values (pg_temp.fx('org'), '2026-11-16', 'Added later');
select pg_temp.leave('staff6', '2026-11-17', 'half_day', 'afternoon');
select pg_temp.as_member('owner');
select is((select string_agg(p.work_date || ' ' || coalesce(p.not_used, 'counts'), ', ' order by p.work_date) from public.attendance_stay_plans_ahead(pg_temp.fx('staff6')) p),
  '2026-11-16 day_off, 2026-11-17 on_leave, 2026-11-18 counts', 'the person''s page says which one won''t count, and why');
select pg_temp.as_system();
select is((select string_agg(pg_temp.src('staff6', d::date), ',' order by d) from unnest(array['2026-11-16', '2026-11-17', '2026-11-18']) d), 'work,work,stay', 'and the day''s end leaves those out');
select pg_temp.at('2026-11-17 09:50');
select pg_temp.as_member('staff6');
select public.attendance_start_day();
select pg_temp.as_system();
select is((select row(d.stay_until)::text from public.attendance_days d where d.id = pg_temp.the_day('staff6', '2026-11-17')), row(null::timestamptz)::text, 'an unused one never gets onto the day');
delete from public.holidays where date = '2026-11-16';
select is(pg_temp.src('staff6', '2026-11-16'), 'stay', 'the holiday taken away again, it counts again');

-- 7. Changed on a day that has started: the day's own, one step and one alert ------------------------------
create function pg_temp.told(k text) returns text language sql stable security definer as $$
  select string_agg(n.title || ' / ' || n.body, '; ' order by n.created_at, n.title) from public.notifications n
  where n.recipient_id = pg_temp.fx(k) and n.kind = 'stay_until_set';
$$;
create function pg_temp.forget(k text) returns void language sql security definer as $$
  delete from public.notifications where recipient_id = pg_temp.fx(k);
$$;
create function pg_temp.ahead(k text) returns text language sql stable as $$
  select string_agg(p.work_date || ' ' || to_char(p.until at time zone 'Asia/Kolkata', 'HH24:MI') || case when p.id is null then ' (the day)' else '' end
                    || coalesce(' ' || p.not_used, ''), ', ' order by p.work_date)
  from public.attendance_stay_plans_ahead(pg_temp.fx(k)) p;
$$;
create function pg_temp.moved(plan uuid, d date, t text) returns text language sql as $$
  select pg_temp.err(format('select public.attendance_stay_plan_move(%L, %L, %L)', plan, d, pg_temp.ist(d || ' ' || t)));
$$;
grant execute on function pg_temp.told(text), pg_temp.forget(text), pg_temp.ahead(text), pg_temp.moved(uuid, date, text) to authenticated;

select pg_temp.at('2026-11-17 11:00');
delete from public.attendance_days where member_id = pg_temp.fx('staff4');
delete from public.attendance_stay_plans where member_id = pg_temp.fx('staff4');
select pg_temp.day('staff4', '2026-11-17', '10:00');
select pg_temp.forget('staff4');
select pg_temp.as_member('owner');
select is(pg_temp.setp('staff4', '2026-11-20', '20:00'), 'ok', 'Friday is set, and today they have started');
select pg_temp.forget('staff4');
insert into fx select 'friday', pg_temp.live('staff4', '2026-11-20');
select is(pg_temp.moved(pg_temp.fx('friday'), '2026-11-17', '19:30'), 'ok', 'moved onto today');
select is(pg_temp.told('staff4'), 'Stay until moved from Fri 20 Nov to today / Your day ends at 7:30 pm.', 'one alert says both, and none that it was removed');
select is(pg_temp.ahead('staff4'), '2026-11-17 19:30 (the day)', 'today''s own Stay until is read with no plan of its own; Friday''s is gone');
select pg_temp.as_system();
select is((select row(d.stay_until, d.stay_until_by)::text from public.attendance_days d where d.id = pg_temp.the_day('staff4', '2026-11-17')),
  row(pg_temp.ist('2026-11-17 19:30'), pg_temp.fx('owner'))::text, 'it is on the day, by the Owner');
select is((select a.action from public.activity_log a where a.entity = 'attendance_stay_plans' and a.entity_id = pg_temp.fx('friday') order by a.id desc limit 1), 'moved', 'the log says moved, not cleared');
select pg_temp.as_member('owner');
select is(pg_temp.moved(pg_temp.fx('friday'), '2026-11-18', '20:00'), 'INVALID_STATE: That Stay until was already changed or taken back.', 'one already moved can''t be moved again');
select is(pg_temp.err(format('select public.attendance_stay_plan_clear(%L)', pg_temp.fx('friday'))), 'ok', 'nor is it taken back twice');
select is(pg_temp.setp('staff4', '2026-11-17', '19:30'), 'ok', 'today set to the same again');
select is(pg_temp.notes('staff4', 'stay_until_set'), 0::bigint, 'the Owner reads none of theirs');
select is(pg_temp.told('staff4'), 'Stay until moved from Fri 20 Nov to today / Your day ends at 7:30 pm.', 'and none of the three told them anything');

-- An unused one for today, whose day started without it: never offered again, and set there with one alert.
select pg_temp.as_system();
insert into public.attendance_stay_plans (org_id, member_id, work_date, until, set_by)
select pg_temp.fx('org'), pg_temp.fx('staff4'), '2026-11-17', pg_temp.ist('2026-11-17 21:00'), pg_temp.fx('owner');
select pg_temp.forget('staff4');
select pg_temp.as_member('owner');
select is(pg_temp.ahead('staff4'), '2026-11-17 19:30 (the day)', 'a plan the started day never took is not said');
select is(pg_temp.moved(pg_temp.live('staff4', '2026-11-17'), '2026-11-17', '20:00'), 'ok', 'set from it all the same (a page opened before)');
select is(pg_temp.told('staff4'), 'Please stay until 8 pm today / Your day ends at 8 pm.', 'one alert, and it is true');
select is(pg_temp.live('staff4', '2026-11-17'), null, 'nothing is left of the plan');
select pg_temp.as_system();
update public.attendance_days set ended_at = pg_temp.ist('2026-11-17 10:45') where id = pg_temp.the_day('staff4', '2026-11-17');
select pg_temp.as_member('owner');
select is(pg_temp.setp('staff4', '2026-11-19', '20:00'), 'ok', 'Thursday is set, and today they have gone');
select is(pg_temp.moved(pg_temp.live('staff4', '2026-11-19'), '2026-11-17', '20:30'), 'INVALID_STATE: Staff4''s day today hasn''t started or has already ended.', 'onto a day that has ended: refused');
select is(pg_temp.ahead('staff4'), '2026-11-19 20:00', 'and Thursday stands');

-- Moved onto a day that already says so: that one stays, the moved one goes, one alert.
select is(pg_temp.setp('staff4', '2026-11-20', '20:00'), 'ok', 'Friday is set to the same time');
select pg_temp.forget('staff4');
select is(pg_temp.moved(pg_temp.live('staff4', '2026-11-19'), '2026-11-20', '20:00'), 'ok', 'Thursday moved onto it');
select is(pg_temp.ahead('staff4'), '2026-11-20 20:00', 'Friday alone is left');
select is(pg_temp.told('staff4'), 'Your Stay until on Thu 19 Nov was removed / Your usual end time applies.', 'they knew of Friday: one alert, about Thursday');
-- Used by a day that has started: it is that day's own now.
select is(pg_temp.moved((select p.id from public.attendance_stay_plans p where p.member_id = pg_temp.fx('staff1') and p.applied_day_id is not null), '2026-11-18', '20:00'),
  'INVALID_STATE: That day has started. Change it from today''s attendance.', 'one that is used can''t be moved');

-- 8. A shoot that ends later, the working hours changed or switched off ------------------------------------
select pg_temp.as_system();
insert into fx select 'shoot', gen_random_uuid();
insert into public.tasks (id, org_id, title, task_type_id, due_at, state, created_by, primary_owner_id,
                          event_date, event_start_at, event_end_at)
values (pg_temp.fx('shoot'), pg_temp.fx('org'), 'Shoot 252', pg_temp.fx('type'), pg_temp.ist('2026-11-24 22:00'), 'todo',
        pg_temp.fx('owner'), pg_temp.fx('staff4'), '2026-11-24', pg_temp.ist('2026-11-24 16:00'), pg_temp.ist('2026-11-24 22:00'));
insert into public.task_assignees (task_id, member_id, is_primary) values (pg_temp.fx('shoot'), pg_temp.fx('staff4'), true);
select pg_temp.forget('staff4');
select pg_temp.as_member('owner');
select is(pg_temp.setp('staff4', '2026-11-24', '20:00'), 'ok', 'a day with a shoot until 10 pm');
select is(pg_temp.told('staff4'), 'Please stay until 8 pm on Tue 24 Nov / Your day ends at 10 pm.', 'the alert says when the day really ends');

select pg_temp.as_system();
update public.org_settings set work_end_time = '20:00' where org_id = pg_temp.fx('org');
select is(row(pg_temp.end_at('staff4', '2026-11-20'), pg_temp.src('staff4', '2026-11-20'))::text, row(pg_temp.ist('2026-11-20 20:00'), 'work'::text)::text, 'work now ends at 8 pm: the plan asks nothing any more');
select is((select h.stay_until from app.attendance_hours(pg_temp.fx('staff4'), '2026-11-20') h), null, 'and nobody reads it as a Stay until');
select pg_temp.as_member('owner');
select is(pg_temp.ahead('staff4'), null, 'nor does the person''s page');
select pg_temp.at('2026-11-20 09:50');
select pg_temp.as_member('staff4');
select public.attendance_start_day();
select pg_temp.as_system();
select is((select row(d.stay_until)::text from public.attendance_days d where d.id = pg_temp.the_day('staff4', '2026-11-20')), row(null::timestamptz)::text, 'and the start leaves it off the day');
update public.org_settings set work_end_time = '18:00' where org_id = pg_temp.fx('org');

select pg_temp.at('2026-11-18 09:50');
update public.org_settings set working_hours_on = false where org_id = pg_temp.fx('org');
select pg_temp.as_member('owner');
select is(pg_temp.setp('staff4', '2026-11-25', '20:00'), 'INVALID_STATE: Working hours are switched off.', 'with the working hours off none can be set');
select pg_temp.as_member('staff6');
select public.attendance_start_day();
select pg_temp.as_system();
select is((select row(d.stay_until)::text from public.attendance_days d where d.id = pg_temp.the_day('staff6', '2026-11-18')), row(null::timestamptz)::text, 'and one set before is not put on the day');
select is((select p.applied_day_id from public.attendance_stay_plans p where p.id = pg_temp.live('staff6', '2026-11-18')), null, 'nor marked as used');

select * from finish();
rollback;
