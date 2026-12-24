-- v7.2 Clear Late: every figure that counts a Late leaves a cleared one out, and nothing that was saved moves
-- (migration v72_clear_late; WORKFLOWS §1, §7). The person's own hours, the Owner's team today, the month's
-- figures, the two day strips, the end-of-day report; then a month closed before the Late was cleared: its saved
-- page word for word, and "Changed since close" with the person's name. Neutral names only.
begin;
\ir lib/lock-job-tables.psql
create extension if not exists pgtap with schema extensions;
select plan(34);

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
  ('owner',  '00000000-0000-4000-8000-000000025301'),
  ('admin1', '00000000-0000-4000-8000-000000025302'),
  ('staff1', '00000000-0000-4000-8000-000000025303'),
  ('staff2', '00000000-0000-4000-8000-000000025304'),
  ('staff3', '00000000-0000-4000-8000-000000025305'),
  ('staff4', '00000000-0000-4000-8000-000000025306'),
  ('staff5', '00000000-0000-4000-8000-000000025307'),
  ('staff6', '00000000-0000-4000-8000-000000025308'),
  ('gone',   '00000000-0000-4000-8000-000000025309');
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

insert into auth.users (id, email) select id, key || '-253@example.com' from fx where key <> 'org';
insert into public.members (id, org_id, full_name, email, role, status, joined_at, deactivated_at)
select pg_temp.fx(k), pg_temp.fx('org'), initcap(k), k || '-253@example.com', r::public.member_role, s::public.member_status,
       pg_temp.ist('2026-09-01 09:00'), case when s = 'deactivated' then now() - interval '1 day' end
from (values ('owner', 'owner', 'active'), ('admin1', 'admin', 'active'), ('staff1', 'staff', 'active'),
             ('staff2', 'staff', 'active'), ('staff3', 'staff', 'active'), ('staff4', 'staff', 'active'),
             ('staff5', 'staff', 'active'), ('staff6', 'staff', 'active'), ('gone', 'staff', 'deactivated')) as v(k, r, s);
insert into public.task_types (org_id, name, kind, shows_on_calendar, has_location, position)
values (pg_temp.fx('org'), 'Type 253', 'event', true, false, 'z253');
insert into fx select 'type', id from public.task_types where org_id = pg_temp.fx('org') and name = 'Type 253';
update public.org_settings set weekly_off_days = '{0}', work_start_time = '10:00', work_end_time = '18:00'
where org_id = pg_temp.fx('org');
select pg_temp.as_member('owner');
insert into fx select 'free', public.member_add_freelancer('Free 253', null, null, pg_temp.fx('staff2'));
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

-- 1. Today: Wed 11 Nov 2026, staff1 (no network) and staff2 (just late) -------------------------------------
select pg_temp.at('2026-11-11 10:22');
select pg_temp.as_member('staff1');
select public.attendance_start_day();
select public.attendance_late_reason('No network. First tried 9:52 am (phone time)');
select public.attendance_note_offline_try(pg_temp.ist('2026-11-11 09:52'), pg_temp.ist('2026-11-11 10:22'));
select pg_temp.as_member('staff2');
select public.attendance_start_day();
select pg_temp.as_system();
create function pg_temp.eod(d date) returns jsonb language sql stable as $$ select app.eod_report_payload(pg_temp.fx('org'), d, app.now()) -> 'attendance'; $$;
create function pg_temp.person(d date, k text) returns jsonb language sql stable as $$
  select p from jsonb_array_elements(pg_temp.eod(d) -> 'people') p where p ->> 'member_id' = pg_temp.fx(k)::text;
$$;
create function pg_temp.month(k text) returns text language sql stable as $$
  select row(r.late_days, r.late_minutes)::text from public.month_summary_hours('2026-11-01') r where r.id = pg_temp.fx(k);
$$;
grant execute on function pg_temp.month(text) to authenticated;
select is((pg_temp.eod('2026-11-11') #>> '{counts,late}')::int, 2, 'before: the end-of-day report counts two');
select pg_temp.as_member('owner');
select is((select count(*) from public.attendance_hours_today() h where h.late_minutes is not null), 2::bigint, 'and the Owner''s today');
select is(pg_temp.month('staff1'), '(1,22)', 'and the month: a day, 22 minutes');
create temporary table others as select h.* from public.attendance_hours_today() h where h.member_id <> pg_temp.fx('staff1');
select public.attendance_clear_late(pg_temp.the_day('staff1', '2026-11-11'));

select is((select row(h.late_minutes, h.late_reason, h.started_at)::text from public.attendance_hours_today() h where h.member_id = pg_temp.fx('staff1')),
  row(null::integer, null::text, pg_temp.ist('2026-11-11 10:22'))::text, 'cleared: no Late on the Owner''s today, the start as it was');
select is((select count(*) from ((select h.* from public.attendance_hours_today() h where h.member_id <> pg_temp.fx('staff1')) except select * from others) x), 0::bigint, 'nobody else''s line moved');
select is(pg_temp.month('staff1'), '(0,0)', 'the month: none, no minutes');
select is(pg_temp.month('staff2'), '(1,22)', 'the other Late still counts');
select pg_temp.as_member('staff1');
select is((select row(h.late_minutes, h.late_reason, h.late_applies)::text from public.attendance_own_hours() h), row(null::integer, null::text, true)::text, 'their own day has lost the mark');
select pg_temp.as_member('staff2');
select is((select h.late_minutes from public.attendance_own_hours() h), 22, 'the other person''s has not');
select pg_temp.as_system();
select is((pg_temp.eod('2026-11-11') #>> '{counts,late}')::int, 1, 'the end-of-day report counts one');
select is(pg_temp.person('2026-11-11', 'staff1') -> 'late_minutes', 'null'::jsonb, 'and says nothing of theirs');
select is(pg_temp.person('2026-11-11', 'staff1') ->> 'started_at', (select to_jsonb(d.started_at) #>> '{}' from public.attendance_days d where d.id = pg_temp.the_day('staff1', '2026-11-11')), 'but when they started');

-- 2. The day strips say a decided day ---------------------------------------------------------------------
select pg_temp.as_member('owner');
select public.attendance_decide(pg_temp.the_day('staff1', '2026-11-11'), 'approve'), public.attendance_decide(pg_temp.the_day('staff2', '2026-11-11'), 'approve');
select is((select to_jsonb(r.statuses) ->> 0 from public.report_people_days_v2('2026-11-11', '2026-11-11') r where r.member_id = pg_temp.fx('staff1')), 'in', 'approved, the strip says in');
select is((select to_jsonb(r.statuses) ->> 0 from public.report_people_days_v2('2026-11-11', '2026-11-11') r where r.member_id = pg_temp.fx('staff2')), 'late', 'and late for the other');
select is((select r.status from public.report_people_days('2026-11-11', '2026-11-11') r where r.member_id = pg_temp.fx('staff1')), 'in', 'the older read too');
select is((select r.status from public.report_people_days('2026-11-11', '2026-11-11') r where r.member_id = pg_temp.fx('staff2')), 'late', 'in both');
select is(pg_temp.month('staff1'), '(0,0)', 'the month stays without it after Approve');

-- 2b. Corrected afterwards, step by step: the clearing stays, and each figure says what the record says.
create function pg_temp.said(k text) returns text language sql stable as $$
  select (select r.statuses[1] from public.report_people_days_v2('2026-11-11', '2026-11-11') r where r.member_id = pg_temp.fx(k))
         || ' ' || pg_temp.month(k);
$$;
grant execute on function pg_temp.said(text) to authenticated;
select public.attendance_decide(pg_temp.the_day(k, '2026-11-11'), 'correct', 'half_day', 'Left at lunch', 'afternoon') from unnest(array['staff1', 'staff2']) k;
select is(pg_temp.said('staff1'), 'half (0,0)', 'corrected to a half day: a half, and still no Late');
select is(pg_temp.said('staff2'), 'half (1,22)', 'the Late nobody cleared still counts on its half day, as before v7.2');
select public.attendance_decide(pg_temp.the_day(k, '2026-11-11'), 'correct', 'leave', 'On leave after all') from unnest(array['staff1', 'staff2']) k;
select is(pg_temp.said('staff1'), 'leave (0,0)', 'to leave: leave, no Late');
select public.attendance_decide(pg_temp.the_day(k, '2026-11-11'), 'correct', 'present', 'They did work') from unnest(array['staff1', 'staff2']) k;
select is(pg_temp.said('staff1'), 'in (0,0)', 'to Present again: in, the Late still cleared');
select is(pg_temp.said('staff2'), 'late (1,22)', 'and the other is Late again');
select pg_temp.as_system();
select is((select row(d.late_minutes, d.late_cleared_at is not null, d.started_at)::text from public.attendance_days d where d.id = pg_temp.the_day('staff1', '2026-11-11')),
  row(22, true, pg_temp.ist('2026-11-11 10:22'))::text, 'the record under it: 22 minutes, cleared, the same start');
select is((pg_temp.eod('2026-11-11') #>> '{counts,late}')::int, 1, 'and the end-of-day report still counts the one');

-- 3. A month closed before the Late was cleared (last month, by the real clock) ----------------------------
select pg_temp.as_system();
select set_config('app.test_now', '', true);
create temporary table lm as
  select f.first, (select min(x::date) from generate_series(f.first, f.first + 6, interval '1 day') x where extract(dow from x) <> 0) as day
  from (select (date_trunc('month', app.today_ist()::timestamp) - interval '1 month')::date as first) f;
grant select on lm to authenticated;
update public.members set joined_at = (select first from lm) - 40 where org_id = pg_temp.fx('org');
delete from public.attendance_events;
delete from public.attendance_days;
insert into public.attendance_days (member_id, work_date, state, submitted_choice, submitted_at, started_at, late_minutes, late_reason,
                                    offline_tried_at, offline_clock_off_seconds, offline_in_time)
select pg_temp.fx('staff1'), day, 'pending_review', 'present', pg_temp.ist(day || ' 10:22'), pg_temp.ist(day || ' 10:22'), 22, 'No network',
       pg_temp.ist(day || ' 09:52'), 0, true from lm;
-- A month can be closed once something in it has a price: one retainer.
with c as (insert into public.clients (org_id, name, state, admin_id, activated_at) values (pg_temp.fx('org'), 'Client 253', 'active', pg_temp.fx('admin1'), now()) returning id),
     p as (insert into public.projects (org_id, client_id, name, recurrence, state, created_by) select pg_temp.fx('org'), c.id, 'Work 253', 'monthly', 'in_progress', pg_temp.fx('owner') from c returning id),
     y as (insert into public.project_cycles (org_id, project_id, period_start, period_end, label, state, generated_by)
           select pg_temp.fx('org'), p.id, lm.first, (lm.first + interval '1 month')::date - 1, 'M', 'open', 'manual' from p, lm returning id, project_id)
insert into public.cycle_billing (org_id, project_id, cycle_id, cycle_amount) select pg_temp.fx('org'), y.project_id, y.id, 1000 from y;
select pg_temp.as_member('owner');
select is(public.month_close((select first from lm)), 1, 'the Owner closes last month with that day still waiting');
create temporary table kept as select public.month_saved_report((select first from lm), 'team') as j;
select is((select p #>> '{hours,late_days}' from kept, jsonb_array_elements(j -> 'report') p where p ->> 'id' = pg_temp.fx('staff1')::text), '1', 'it was closed with one Late');
select is(public.month_close_read((select first from lm)) #> '{changed_reports,team}', '[]'::jsonb, 'nothing has changed since');
select lives_ok($$ select public.attendance_clear_late(pg_temp.the_day('staff1', (select day from lm))) $$, 'the Late is cleared afterwards');
select is(public.month_saved_report((select first from lm), 'team'), (select j from kept), 'the saved page is the same, word for word');
select is((select string_agg(m ->> 'name', ', ') from jsonb_array_elements(public.month_close_read((select first from lm)) #> '{changed_reports,team}') m), 'Staff1', 'and Changed since close names them');
select is((select row(r.late_days, r.late_minutes)::text from public.month_summary_hours((select first from lm)) r where r.id = pg_temp.fx('staff1')), '(0,0)', 'the live figures leave it out');
select lives_ok($$ select public.attendance_clear_late(pg_temp.the_day('staff1', (select day from lm)), true) $$, 'taken back');
select is(public.month_close_read((select first from lm)) #> '{changed_reports,team}', '[]'::jsonb, 'nothing has changed again');
select is((select row(s.version)::text from public.month_snapshots s), '(1)', 'no version was made or moved by it');
select pg_temp.as_system();

select * from finish();
rollback;
