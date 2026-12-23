-- v7.2 "Clear Late" (the Owner, 14 Nov and 23 Dec 2026; WORKFLOWS §1, DATA-MODEL §3, PERMISSIONS).
-- Someone tapped Start day with no signal, and by the time a tap reached MaxOff they were Late. Their phone
-- says when it first tried, by its own clock: a note beside the record, never proof and never the record.
-- The Owner may then clear that Late, with one tap and an Undo.
--
-- Nothing here changes what was recorded: started_at, late_minutes and late_reason stay as they are, a saved
-- end-of-day report and a closed month are not touched, and nobody is told (a late start tells nobody either).
-- A cleared Late is left out of every figure read from now on (the six functions at the end, each as it was
-- but for that; same name, columns and grants).
--
-- Expand-only. Written to run on a database that holds November's never-released draft of this (staging:
-- 20261125160000 on the branch phase-v70), hence "if not exists".

-- The note, and the Owner's clearing ---------------------------------------------------------------------

alter table public.attendance_days
  add column if not exists offline_tried_at timestamptz null,
  add column if not exists offline_clock_off_seconds integer null,
  add column if not exists offline_in_time boolean null,
  add column if not exists late_cleared_at timestamptz null,
  add column if not exists late_cleared_by uuid null references public.members (id),
  add column if not exists late_clear_reason text null;

comment on column public.attendance_days.offline_tried_at is
  'v7.2: when their phone first tried Start day that day with no network, by the PHONE''S clock. Only a note '
  '(a phone''s clock can be set by hand): never the start, the minutes late or a figure.';
comment on column public.attendance_days.offline_clock_off_seconds is
  'v7.2: how far that phone''s clock was ahead of the server''s (behind: below zero) when the note arrived.';
comment on column public.attendance_days.offline_in_time is
  'v7.2: the first try, with the two clocks'' difference taken off, was not later than the grace: without it '
  'the signal is not why the day is Late, and Clear Late is not offered.';
comment on column public.attendance_days.late_cleared_at is
  'v7.2: the Owner cleared this day''s Late. late_minutes stays as recorded; every figure leaves it out.';

-- NOT VALID: checked on every write from now on, no scan and no refusal over a draft's row on staging.
alter table public.attendance_days
  add constraint attendance_days_late_cleared_whole check (
    (late_cleared_at is null) = (late_cleared_by is null)
    and (late_cleared_at is null) = (late_clear_reason is null)
    and (late_cleared_at is null or late_minutes is not null)) not valid,
  add constraint attendance_days_late_clear_reason_length check (
    late_clear_reason is null or length(late_clear_reason) <= 200) not valid;

-- The day's history learns two actions (every row that is there still passes; NOT VALID as before: 'logout').
alter table public.attendance_events drop constraint attendance_events_action_check;
alter table public.attendance_events add constraint attendance_events_action_check check (action in (
  'submitted', 'proposed_absent', 'derived_from_leave', 'approved', 'corrected', 'overtime_flagged', 'started',
  'ended', 'late_cleared', 'late_clear_undone')) not valid;

/**
 * The person's own note on today's Late start, sent by their phone once the start has landed. True when it is
 * on the day. Anything that doesn't count is passed over without an error: it is not the person's to mend.
 */
create or replace function public.attendance_note_offline_try(tried_at timestamptz, phone_now timestamptz)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid;
  v_now timestamptz := app.now();
  v_today date := app.to_ist_date(v_now);
  v_day public.attendance_days;
  v_off interval;
  v_tried timestamptz;
  v_hours record;
begin
  select r.caller_id into v_caller from app.attendance_require_self() r;
  if tried_at is null or phone_now is null or not isfinite(tried_at) or not isfinite(phone_now)
     or phone_now not between v_now - interval '366 days' and v_now + interval '366 days'
     or tried_at not between phone_now - interval '2 days' and phone_now then
    return false;
  end if;

  perform pg_advisory_xact_lock(hashtext('leave:' || v_caller::text));
  select d.* into v_day from public.attendance_days d
  where d.member_id = v_caller and d.work_date = v_today
  for update;
  -- Once, on a Late day the Owner has not decided yet.
  if v_day.late_minutes is null or v_day.state <> 'pending_review' or v_day.offline_tried_at is not null then
    return false;
  end if;

  -- When the try was, by the server's clock: before the start, and today.
  v_off := phone_now - v_now;
  v_tried := tried_at - v_off;
  if v_tried >= v_day.started_at or app.to_ist_date(v_tried) <> v_today then
    return false;
  end if;
  select h.* into v_hours from app.attendance_hours(v_caller, v_today) h;

  perform set_config('app.audit_override', jsonb_build_object('action', 'offline_try_noted')::text, true);
  update public.attendance_days
  set offline_tried_at = tried_at,
      offline_clock_off_seconds = round(extract(epoch from v_off))::integer,
      offline_in_time = v_tried <= v_hours.late_after
  where id = v_day.id;
  return true;
end;
$$;

comment on function public.attendance_note_offline_try(timestamptz, timestamptz) is
  'v7.2 (attendance.self, own day): today''s Late start was first tried at tried_at with no network, by the '
  'phone''s clock; phone_now is that clock as it is sent. Kept once, on a Late day still waiting for the Owner, '
  'when the try (the clocks'' difference taken off) was before the start and today; else false, no error. '
  'Never changes started_at, late_minutes or late_reason. Audited offline_try_noted. NOT PROOF: whoever is '
  'signed in can send any time for their own day; it is their phone''s word, and the Owner decides.';
revoke all on function public.attendance_note_offline_try(timestamptz, timestamptz) from public, anon;
grant execute on function public.attendance_note_offline_try(timestamptz, timestamptz) to authenticated, service_role;

/** The Owner's one tap: clear a Late their phone tried to avoid with no network; undo => true puts it back. */
create or replace function public.attendance_clear_late(day_id uuid, undo boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid;
  v_org uuid;
  v_member uuid;
  v_day public.attendance_days;
  v_reason text;
begin
  select r.caller_id, r.org_id into v_caller, v_org from app.attendance_require_decider() r;
  -- Whose day it is (no lock), then the person's lock, then the row, as attendance_decide() does.
  select d.member_id into v_member
  from public.attendance_days d
  join public.members m on m.id = d.member_id and m.org_id = v_org
  where d.id = day_id;
  if v_member is null then
    perform app.fail('NOT_FOUND', 'This attendance day does not exist.');
  end if;
  perform pg_advisory_xact_lock(hashtext('leave:' || v_member::text));
  select d.* into v_day from public.attendance_days d where d.id = day_id for update;

  -- Both ways only while the day waits: a decided day changes by a correction alone (owner 23 Dec 2026).
  if v_day.state <> 'pending_review' then
    perform app.fail('INVALID_STATE', 'This day has already been decided.');
  end if;

  if coalesce(undo, false) then
    if v_day.late_cleared_at is null then
      perform app.fail('INVALID_STATE', 'This Late isn''t cleared.');
    end if;
    perform set_config('app.audit_override', jsonb_build_object('action', 'late_clear_undone')::text, true);
    update public.attendance_days
    set late_cleared_at = null, late_cleared_by = null, late_clear_reason = null
    where id = v_day.id;
    perform app.attendance_event(v_day.id, 'late_clear_undone', null, null, null, v_caller);
    return;
  end if;

  if v_day.late_cleared_at is not null then
    perform app.fail('INVALID_STATE', 'This Late is already cleared.');
  end if;
  if v_day.late_minutes is null or v_day.offline_in_time is not true then
    perform app.fail('INVALID_STATE', 'Only a Late whose Start day was first tried in time, with no network, can be cleared.');
  end if;
  v_reason := format('No network: first tried %s, by their phone.', app.ist_time(v_day.offline_tried_at));
  perform set_config('app.audit_override', jsonb_build_object(
    'action', 'late_cleared', 'meta', jsonb_build_object('reason', v_reason))::text, true);
  update public.attendance_days
  set late_cleared_at = now(), late_cleared_by = v_caller, late_clear_reason = v_reason
  where id = v_day.id;
  perform app.attendance_event(v_day.id, 'late_cleared', null, null, v_reason, v_caller);
end;
$$;

comment on function public.attendance_clear_late(uuid, boolean) is
  'v7.2 (attendance.decide): clears a Late whose Start day was first tried in time with no network '
  '(offline_in_time), or with undo puts it back; both only while the day waits (pending_review). The day is not '
  'decided by it. started_at, late_minutes and late_reason stay; one attendance_events row and one audit row '
  'each way (late_cleared / late_clear_undone). Nobody is told.';
revoke all on function public.attendance_clear_late(uuid, boolean) from public, anon;
grant execute on function public.attendance_clear_late(uuid, boolean) to authenticated, service_role;

-- Every figure leaves a cleared Late out ------------------------------------------------------------------
-- Each function below is the one before it with only the lines marked v7.2 changed (the two day strips: the one
-- condition of 'late').

CREATE OR REPLACE FUNCTION public.attendance_own_hours()
 RETURNS TABLE(work_date date, rules_on boolean, late_applies boolean, early_applies boolean, half text, start_at timestamp with time zone, late_after timestamp with time zone, end_at timestamp with time zone, end_source text, stay_until timestamp with time zone, late_minutes integer, late_reason text, late_reason_suggestion text, early_leave_id uuid, early_leave_state text, early_leave_reason text, early_leave_requested_at timestamp with time zone, early_leave_end_from timestamp with time zone, can_end_now boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  v_caller uuid;
  v_org uuid;
  v_today date := app.to_ist_date(app.now());
  v_hours record;
  v_day public.attendance_days;
  v_req public.early_leave_requests;
  v_wait integer;
  v_shoot timestamptz;
begin
  select r.caller_id, r.org_id into v_caller, v_org from app.attendance_require_self() r;
  select h.* into v_hours from app.attendance_hours(v_caller, v_today) h;
  select d.* into v_day from public.attendance_days d where d.member_id = v_caller and d.work_date = v_today;
  select e.* into v_req from public.early_leave_requests e
  where e.day_id = v_day.id order by e.requested_at desc limit 1;
  select s.early_leave_wait_minutes into v_wait from public.org_settings s where s.org_id = v_org;
  -- The pre-filled late reason: a timed event (a shoot) later that day, the earliest still to start.
  select min(t.event_start_at) into v_shoot
  from public.tasks t
  join public.task_assignees a on a.task_id = t.id and a.member_id = v_caller and a.removed_at is null
  where t.event_date = v_today and t.event_start_at is not null and t.event_start_at > v_hours.start_at
    and t.state <> 'cancelled' and t.archived_at is null;

  return query select
    v_today, v_hours.rules_on, v_hours.late_applies, v_hours.early_applies, v_hours.half,
    v_hours.start_at, v_hours.late_after, v_hours.end_at, v_hours.end_source, v_hours.stay_until,
    -- v7.2: a Late the Owner cleared is no Late.
    case when v_day.late_cleared_at is null then v_day.late_minutes end,
    case when v_day.late_cleared_at is null then v_day.late_reason end,
    case when v_hours.late_applies and v_shoot is not null then 'Shoot at ' || app.ist_time(v_shoot) end,
    v_req.id, v_req.state, v_req.reason, v_req.requested_at,
    case when v_req.state = 'waiting' then v_req.requested_at + make_interval(mins => v_wait) end,
    coalesce(v_day.started_at is not null and v_day.ended_at is null
      and (not v_hours.early_applies or app.now() >= v_hours.end_at
           or (v_req.state = 'waiting' and app.now() >= v_req.requested_at + make_interval(mins => v_wait))), false);
end;
$function$;

CREATE OR REPLACE FUNCTION public.attendance_hours_today()
 RETURNS TABLE(member_id uuid, full_name text, rules_on boolean, started_at timestamp with time zone, ended_at timestamp with time zone, late_minutes integer, late_reason text, end_at timestamp with time zone, end_source text, stay_until timestamp with time zone, early_leave_id uuid, early_leave_state text, early_leave_reason text, early_leave_requested_at timestamp with time zone, left_early boolean, ended_after_end boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  v_caller uuid;
  v_org uuid;
  v_today date := app.to_ist_date(app.now());
  v_set public.org_settings;
  v_working boolean;
begin
  select m.id, m.org_id into v_caller, v_org from app.current_member() m;
  if v_caller is null then
    perform app.fail('UNAUTHENTICATED', 'Your account is not active.');
  end if;
  if not app.has_permission('attendance.view_all') then
    perform app.fail('FORBIDDEN', 'Everyone''s working hours are the Owner''s.');
  end if;
  -- v2.0 X3 (b): the organisation's settings and the day's working-day rule, once per call (the
  -- same for every member of the organisation), not once per member.
  select s.* into v_set from public.org_settings s where s.org_id = v_org;
  v_working := app.is_working_day(v_today);
  return query
  select m.id, m.full_name, h.rules_on, d.started_at, d.ended_at,
         -- v7.2: a Late the Owner cleared is no Late.
         case when d.late_cleared_at is null then d.late_minutes end,
         case when d.late_cleared_at is null then d.late_reason end,
         h.end_at, h.end_source, h.stay_until, e.id, e.state, e.reason, e.requested_at,
         coalesce(e.state in ('approved', 'left_unanswered', 'corrected'), false),
         coalesce(d.ended_at > h.end_at, false)
  from public.members m
  cross join lateral app.attendance_hours_on(m.id, v_today, v_set, v_working) h
  left join public.attendance_days d on d.member_id = m.id and d.work_date = v_today
  left join lateral (
    select x.* from public.early_leave_requests x where x.day_id = d.id order by x.requested_at desc limit 1) e on true
  where m.org_id = v_org and m.status = 'active' and m.engagement = 'permanent'
    and app.to_ist_date(m.joined_at) < v_today
    and exists (select 1 from public.role_permissions rp where rp.role = m.role and rp.permission = 'attendance.self')
  order by m.full_name, m.id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.month_summary_hours(month date, member_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(id uuid, late_days integer, early_leaves integer, left_unanswered integer, late_minutes integer, early_leaves_approved integer, half_days_morning integer, half_days_afternoon integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  v_caller uuid;
  v_org uuid;
  v_first date;
  v_last date;
begin
  select m.id, m.org_id into v_caller, v_org from app.current_member() m;
  if v_caller is null then
    perform app.fail('UNAUTHENTICATED', 'Your account is not active.');
  end if;
  if not app.has_permission('attendance.view_all') then
    perform app.fail('FORBIDDEN', 'The month summary is the Owner''s.');
  end if;
  if month_summary_hours.month is null then
    perform app.fail('VALIDATION', 'Pick a month.');
  end if;
  v_first := date_trunc('month', month_summary_hours.month::timestamp)::date;
  v_last := app.ist_month_end(v_first);
  return query
  with people as (
    select m.id, m.full_name
    from public.members m
    where m.org_id = v_org
      and (month_summary_hours.member_id is null or m.id = month_summary_hours.member_id)
      and m.status <> 'invited' and m.joined_at is not null
      and app.to_ist_date(m.joined_at) <= v_last
      and (m.deactivated_at is null or app.to_ist_date(m.deactivated_at) >= v_first)
      and m.engagement = 'permanent'
      and exists (select 1 from public.role_permissions rp where rp.role = m.role and rp.permission = 'attendance.self')
  ),
  days as (
    select d.member_id,
           -- v7.2: a Late the Owner cleared is no Late.
           count(*) filter (where d.late_minutes is not null and d.late_cleared_at is null) as late_days,
           coalesce(sum(d.late_minutes) filter (where d.late_cleared_at is null), 0) as late_minutes,
           -- A half day the Owner settled (approved or corrected), by the half its leave records.
           count(*) filter (where d.state in ('approved', 'corrected') and d.final_status = 'half_day'
                              and l.half = 'morning') as half_morning,
           count(*) filter (where d.state in ('approved', 'corrected') and d.final_status = 'half_day'
                              and l.half = 'afternoon') as half_afternoon
    from public.attendance_days d
    left join public.leave_requests l on l.id = d.leave_request_id
    where d.member_id in (select p.id from people p) and d.work_date between v_first and v_last
    group by d.member_id
  ),
  early as (
    select e.member_id,
           count(*) filter (where e.state in ('approved', 'left_unanswered', 'corrected')) as early_leaves,
           count(*) filter (where e.left_at is not null) as left_unanswered,
           count(*) filter (where e.state = 'approved') as approved
    from public.early_leave_requests e
    join public.attendance_days d on d.id = e.day_id
    where e.member_id in (select p.id from people p) and d.work_date between v_first and v_last
    group by e.member_id
  )
  select p.id,
         coalesce(x.late_days, 0)::integer,
         coalesce(e.early_leaves, 0)::integer,
         coalesce(e.left_unanswered, 0)::integer,
         coalesce(x.late_minutes, 0)::integer,
         coalesce(e.approved, 0)::integer,
         coalesce(x.half_morning, 0)::integer,
         coalesce(x.half_afternoon, 0)::integer
  from people p
  left join days x on x.member_id = p.id
  left join early e on e.member_id = p.id
  order by p.full_name, p.id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.report_people_days(p_from date, p_to date)
 RETURNS TABLE(member_id uuid, work_date date, status text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  v_window tstzrange := app.report_window(p_from, p_to);
  v_org uuid := app.current_org_id();
  v_today date := app.today_ist();
begin
  return query
  with people as (
    select m.id
    from public.members m
    where m.org_id = v_org
      and m.status <> 'invited'
      and m.joined_at is not null
      and app.to_ist_date(m.joined_at) <= p_to
      and (m.deactivated_at is null or app.to_ist_date(m.deactivated_at) >= p_from)
      and m.engagement = 'permanent'
      and exists (select 1 from public.role_permissions rp
                  where rp.role = m.role and rp.permission = 'attendance.self')
  ),
  -- Materialized: app.is_working_day runs once per day, not once per person and day (inlined,
  -- it ran 4,092 times for 132 people in a month, ~600 ms).
  dates as materialized (
    select g.d::date as d, app.is_working_day(g.d::date) is false as is_off
    from generate_series(p_from, p_to, interval '1 day') g(d)
  )
  select p.id, x.d,
    case
      when a.id is not null and a.state in ('approved', 'corrected') then
        case a.final_status
          when 'present' then case when a.late_minutes > 0 and a.late_cleared_at is null then 'late' else 'in' end
          when 'half_day' then 'half'
          when 'leave' then 'leave'
          when 'comp_leave' then 'leave'
          when 'absent' then 'absent'
          else 'none' end
      -- A waiting day whose choice is a half day (corrected locked design, 3 Dec 2026): half a cell.
      when a.id is not null and a.state in ('pending_review', 'awaiting_choice') and x.d <= v_today
           and a.final_status = 'half_day' then 'waiting_half'
      when a.id is not null and a.state in ('pending_review', 'awaiting_choice') and x.d <= v_today then 'waiting'
      when x.is_off then 'off'
      when x.d >= v_today then 'ahead'
      else 'none'
    end
  from people p
  cross join dates x
  left join public.attendance_days a on a.member_id = p.id and a.work_date = x.d
  order by p.id, x.d;
end;
$function$;

CREATE OR REPLACE FUNCTION public.report_people_days_v2(p_from date, p_to date)
 RETURNS TABLE(member_id uuid, statuses text[])
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  v_window tstzrange := app.report_window(p_from, p_to);
  v_org uuid := app.current_org_id();
  v_today date := app.today_ist();
begin
  return query
  with people as (
    select m.id
    from public.members m
    where m.org_id = v_org
      and m.status <> 'invited'
      and m.joined_at is not null
      and app.to_ist_date(m.joined_at) <= p_to
      and (m.deactivated_at is null or app.to_ist_date(m.deactivated_at) >= p_from)
      and m.engagement = 'permanent'
      and exists (select 1 from public.role_permissions rp
                  where rp.role = m.role and rp.permission = 'attendance.self')
  ),
  -- Materialized: app.is_working_day runs once per day, not once per person and day (inlined,
  -- it ran 4,092 times for 132 people in a month, ~600 ms).
  dates as materialized (
    select g.d::date as d, app.is_working_day(g.d::date) is false as is_off
    from generate_series(p_from, p_to, interval '1 day') g(d)
  )
  select d.id, array_agg(d.status order by d.d)
  from (
  select p.id, x.d,
    case
      when a.id is not null and a.state in ('approved', 'corrected') then
        case a.final_status
          when 'present' then case when a.late_minutes > 0 and a.late_cleared_at is null then 'late' else 'in' end
          when 'half_day' then 'half'
          when 'leave' then 'leave'
          when 'comp_leave' then 'leave'
          when 'absent' then 'absent'
          else 'none' end
      -- A waiting day whose choice is a half day (corrected locked design, 3 Dec 2026): half a cell.
      when a.id is not null and a.state in ('pending_review', 'awaiting_choice') and x.d <= v_today
           and a.final_status = 'half_day' then 'waiting_half'
      when a.id is not null and a.state in ('pending_review', 'awaiting_choice') and x.d <= v_today then 'waiting'
      when x.is_off then 'off'
      when x.d >= v_today then 'ahead'
      else 'none'
    end as status
  from people p
  cross join dates x
  left join public.attendance_days a on a.member_id = p.id and a.work_date = x.d
  ) d(id, d, status)
  group by d.id
  order by d.id;
end;
$function$;

CREATE OR REPLACE FUNCTION app.eod_report_payload(p_org uuid, p_date date, p_now timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_from timestamptz := app.ist_day_start(p_date);
  v_to timestamptz := app.ist_day_start(p_date + 1);
  v_holiday text;
  v_weekly_off boolean;
  v_attendance jsonb;
  v_decisions jsonb;
  v_tasks jsonb;
  v_approvals jsonb;
  v_tomorrow jsonb;
  v_client_work jsonb;
  v_empty constant jsonb := '{"count": 0, "more": 0, "items": []}'::jsonb;
  v_owner uuid := app.org_owner_id(p_org);
  v_strip jsonb;
  -- v3.1: "overdue now" is read at the day's end, or now while the day is live.
  v_ref date := least(p_date + 1, app.to_ist_date(p_now));
begin
  select h.name into v_holiday from public.holidays h where h.org_id = p_org and h.date = p_date;
  select extract(dow from p_date)::int = any (s.weekly_off_days) into v_weekly_off
  from public.org_settings s where s.org_id = p_org;

  -- Attendance: every active employee (never the Owner, never a freelancer: they have no day) with
  -- a day on the date: their times, what the day stands at, and the flags. v3.1: a day still waiting
  -- for the Owner is waiting (app.attendance_bucket), never present or absent: its status is null.
  -- "In" is app.attendance_is_in (started and not decided away).
  with days as (
    select m.id, m.full_name,
           case when d.state in ('approved', 'corrected') then d.final_status end as status,
           app.attendance_is_in(d.state, d.final_status, d.started_at) as is_in,
           d.state = 'awaiting_choice' as not_started,
           d.state = 'pending_review' as waiting,
           d.proposed_by_system and d.state = 'pending_review' as proposed,
           d.started_at, d.ended_at, d.end_not_recorded, d.overtime_flag, d.overtime_reason,
           -- v1.9 W0 (6b.1): Late with its reason, and how the day ended early (if it did).
           -- v7.2: a Late the Owner cleared is no Late.
           case when d.late_cleared_at is null then d.late_minutes end as late_minutes,
           case when d.late_cleared_at is null then d.late_reason end as late_reason,
           (select e.state from public.early_leave_requests e
            where e.day_id = d.id and e.state in ('approved', 'left_unanswered', 'corrected')
            order by e.requested_at desc limit 1) as left_early
    from public.members m
    join public.attendance_days d on d.member_id = m.id and d.work_date = p_date
    where m.org_id = p_org and m.status = 'active' and m.role <> 'owner' and m.engagement = 'permanent'
  )
  select jsonb_build_object(
    'counts', jsonb_build_object(
      'in', count(*) filter (where is_in),
      'not_started', count(*) filter (where not_started),
      'present', count(*) filter (where status = 'present'),
      'on_leave', count(*) filter (where status in ('leave', 'half_day', 'comp_leave')),
      'absent', count(*) filter (where status = 'absent'),
      'proposed_absent', count(*) filter (where waiting and proposed),
      'waiting', count(*) filter (where waiting),
      'end_not_recorded', count(*) filter (where end_not_recorded),
      'overtime', count(*) filter (where overtime_flag),
      'late', count(*) filter (where late_minutes is not null),
      'left_early', count(*) filter (where left_early is not null)),
    'people', coalesce(jsonb_agg(jsonb_build_object(
      'member_id', id, 'name', full_name, 'status', status, 'waiting', waiting, 'proposed', proposed,
      'started_at', started_at, 'ended_at', ended_at, 'end_not_recorded', end_not_recorded,
      'overtime', overtime_flag, 'overtime_reason', overtime_reason,
      'late_minutes', late_minutes, 'late_reason', late_reason, 'left_early', left_early)
      order by full_name, id), '[]'::jsonb))
  into v_attendance
  from days;

  -- The decisions made that day: the Owner's attendance decisions (events with an actor: the
  -- automatic ones have none), leave decided, comp leave granted, revoked or reviewed, and expense
  -- claims decided or paid as a count (never an amount).
  select jsonb_build_object(
    'attendance', (
      select count(*) from public.attendance_events e
      join public.attendance_days d on d.id = e.attendance_day_id
      join public.members m on m.id = d.member_id
      where m.org_id = p_org and e.action in ('approved', 'corrected') and e.actor_id is not null
        and e.at >= v_from and e.at < v_to),
    'leave', jsonb_build_object(
      'approved', (
        select count(*) from public.leave_requests r join public.members m on m.id = r.member_id
        where m.org_id = p_org and r.state = 'approved' and r.decided_at >= v_from and r.decided_at < v_to),
      'rejected', (
        select count(*) from public.leave_requests r join public.members m on m.id = r.member_id
        where m.org_id = p_org and r.state = 'rejected' and r.decided_at >= v_from and r.decided_at < v_to)),
    'comp_leave', jsonb_build_object(
      'granted', (
        select count(*) from public.comp_leave_credits c join public.members m on m.id = c.member_id
        where m.org_id = p_org and c.granted_at >= v_from and c.granted_at < v_to),
      'revoked', (
        select count(*) from public.comp_leave_credits c join public.members m on m.id = c.member_id
        where m.org_id = p_org and c.revoked_at >= v_from and c.revoked_at < v_to),
      'reviewed', (
        select count(*) from public.extra_work_notes n join public.members m on m.id = n.member_id
        where m.org_id = p_org and n.decided_at >= v_from and n.decided_at < v_to)),
    'expense_claims', (
      select count(*) from public.expense_claims c join public.members m on m.id = c.member_id
      where m.org_id = p_org
        and ((c.decided_at >= v_from and c.decided_at < v_to) or (c.paid_at >= v_from and c.paid_at < v_to))))
  into v_decisions;

  -- Tasks: completed (Owner-approved) that day; handed in and waiting now; overdue now with the
  -- primary owner's late reason; cancelled that day with the reason; created that day. Freelancers
  -- are counted separately (the primary owner's engagement). Lists of up to 50, then a count.
  with t as (
    select t.id, t.title, t.state, t.due_at, t.late_reason, t.cancelled_reason, t.completed_at,
           t.cancelled_at, t.created_at, t.submitted_at, t.held_at,
           m.full_name as owner_name, m.engagement = 'freelance' as freelance
    from public.tasks t
    join public.members m on m.id = t.primary_owner_id
    where t.org_id = p_org and t.archived_at is null
  ),
  -- v3.1: a task sits in one list only, the first that holds it: completed, cancelled, handed in
  -- (waiting for a decision), overdue (app.task_is_overdue: never a handed-in or held task), created.
  candidates as (
    select 1 as rank, 'completed' as grp, t.* from t where t.completed_at >= v_from and t.completed_at < v_to
    union all
    select 2, 'cancelled', t.* from t where t.cancelled_at >= v_from and t.cancelled_at < v_to
    union all
    select 3, 'handed_in', t.* from t where t.state in ('submitted', 'admin_approved')
    union all
    select 4, 'overdue', t.* from t where app.task_is_overdue(t.state, t.due_at, t.held_at, p_now)
    union all
    select 5, 'created', t.* from t where t.created_at >= v_from and t.created_at < v_to
  ),
  groups as (
    select distinct on (c.id) c.grp, c.id, c.title, c.state, c.due_at, c.late_reason, c.cancelled_reason,
           c.completed_at, c.cancelled_at, c.created_at, c.submitted_at, c.held_at, c.owner_name, c.freelance
    from candidates c order by c.id, c.rank
  ),
  numbered as (
    select g.*, row_number() over (partition by g.grp order by g.due_at, g.title, g.id) as n from groups g
  ),
  per_group as (
    select grp,
           count(*) as total,
           count(*) filter (where freelance) as freelance_total,
           coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
             'id', id, 'title', title, 'owner', owner_name, 'freelance', freelance,
             'due_at', case when grp = 'overdue' then due_at end,
             'late_reason', case when grp = 'overdue' then late_reason end,
             'since', case when grp = 'handed_in' then submitted_at end,
             'reason', case when grp = 'cancelled' then cancelled_reason end))
             order by n) filter (where n <= 50), '[]'::jsonb) as items
    from numbered
    group by grp
  ),
  shaped as (
    select grp, jsonb_build_object(
      'count', total, 'freelance', freelance_total, 'more', greatest(total - 50, 0), 'items', items) as value
    from per_group
  )
  select jsonb_build_object(
    'completed', coalesce((select value from shaped where grp = 'completed'), '{"count": 0, "freelance": 0, "more": 0, "items": []}'::jsonb),
    'handed_in', coalesce((select value from shaped where grp = 'handed_in'), '{"count": 0, "freelance": 0, "more": 0, "items": []}'::jsonb),
    'overdue', coalesce((select value from shaped where grp = 'overdue'), '{"count": 0, "freelance": 0, "more": 0, "items": []}'::jsonb),
    'cancelled', coalesce((select value from shaped where grp = 'cancelled'), '{"count": 0, "freelance": 0, "more": 0, "items": []}'::jsonb),
    'created', coalesce((select value from shaped where grp = 'created'), '{"count": 0, "freelance": 0, "more": 0, "items": []}'::jsonb))
  into v_tasks;

  -- Approvals: a count per approver at each step that day (an approval, or changes requested).
  select coalesce(jsonb_agg(jsonb_build_object(
    'reviewer_id', a.reviewer_id, 'name', a.name, 'step', a.step,
    'approved', a.approved, 'changes_requested', a.changes_requested)
    order by a.step desc, a.name, a.reviewer_id), '[]'::jsonb)
  into v_approvals
  from (
    select r.reviewer_id, coalesce(m.full_name, 'Someone') as name, r.step,
           count(*) filter (where r.decision = 'approved') as approved,
           count(*) filter (where r.decision = 'rejected') as changes_requested
    from public.task_reviews r
    join public.tasks t on t.id = r.task_id
    left join public.members m on m.id = r.reviewer_id
    where t.org_id = p_org and r.at >= v_from and r.at < v_to
    group by r.reviewer_id, m.full_name, r.step
  ) a;

  -- Tomorrow's events: the event tasks on the next IST date, with their people.
  select jsonb_build_object(
    'date', p_date + 1,
    'events', coalesce(jsonb_agg(jsonb_build_object(
      'id', e.id, 'title', e.title, 'start_at', e.event_start_at, 'end_at', e.event_end_at,
      'location', e.location, 'people', e.people)
      order by e.event_start_at nulls first, e.title, e.id), '[]'::jsonb))
  into v_tomorrow
  from (
    select t.id, t.title, t.event_start_at, t.event_end_at, t.location,
           coalesce((select jsonb_agg(m.full_name order by m.full_name)
                     from public.task_assignees a join public.members m on m.id = a.member_id
                     where a.task_id = t.id and a.removed_at is null), '[]'::jsonb) as people
    from public.tasks t
    where t.org_id = p_org and t.archived_at is null and t.state <> 'cancelled' and t.event_date = p_date + 1
  ) e;


  -- Client work (7.4, kickoff 7 decision 25): what happened to client items that IST day, per client
  -- Admin (the one who ran the client at that moment; null: a client with no Admin, the Owner's own).
  -- Done = the history's `done` entries ("Not done" and a rejection clear done_at); approved = the
  -- reviews' approvals (before amendment D3); sent back = the Owner's rejections, reopened = an Admin's
  -- (D3: the client's Admin reopening a done item); closed = cancelled that day (a cancel, a carry "close", a project cancel);
  -- carried = carried forward that day; projects completed = the history's `completed` entries. An
  -- item counts once per group however often it moved. Lists of up to 50, then a count. No amount.
  with ev as (
    select distinct on (e.grp, e.id) e.*
    from (
      select 'done'::text as grp, i.id, i.title, p.name as project, c.name as client, p.client_id,
             a.at, null::text as reason
      from public.activity_log a
      join public.project_items i on i.id = a.entity_id
      join public.projects p on p.id = i.project_id
      join public.clients c on c.id = p.client_id
      where a.org_id = p_org and a.entity = 'project_items' and a.action = 'done'
        and a.at >= v_from and a.at < v_to
      union all
      -- Review fix (amendment D3): a rejection is the Owner's send-back or an Admin's own reopen.
      -- v3.1: no "Approved" group (since D3 it is the same as Done); only the rejections.
      select case when r.reviewer_id = v_owner then 'sent_back' else 'reopened' end, i.id, i.title,
             p.name, c.name, p.client_id, r.at, case when r.decision = 'rejected' then r.reason end
      from public.item_reviews r
      join public.project_items i on i.id = r.item_id
      join public.projects p on p.id = i.project_id
      join public.clients c on c.id = p.client_id
      where r.org_id = p_org and r.at >= v_from and r.at < v_to and r.decision = 'rejected'
      union all
      -- v3.1: the deliverables overdue at the end of the day (app.deliverable_status), under the client's
      -- Admin now (the By Admin view's attribution); "at" is the planned date's start.
      -- v3.0.2 (owner 1 Dec 2026): undated-aware. An undated deliverable not done when its period ended is
      -- overdue too; "at" is its period date's start (app.deliverable_period_date), a dated one's planned date.
      select 'overdue', i.id, i.title, p.name, c.name, p.client_id,
             app.ist_day_start(app.deliverable_period_date(i.planned_date, cy.period_end, p.delivery_date)), null
      from public.project_items i
      join public.projects p on p.id = i.project_id
      join public.clients c on c.id = p.client_id
      left join public.project_cycles cy on cy.id = i.cycle_id
      where i.org_id = p_org and i.state = 'open'
        and app.deliverable_status(i.state, i.planned_date,
              app.deliverable_period_date(i.planned_date, cy.period_end, p.delivery_date),
              p.state, p.held_at, v_ref) = 'overdue'
      union all
      select 'closed', i.id, i.title, p.name, c.name, p.client_id, i.cancelled_at, i.cancelled_reason
      from public.project_items i
      join public.projects p on p.id = i.project_id
      join public.clients c on c.id = p.client_id
      where i.org_id = p_org and i.cancelled_at >= v_from and i.cancelled_at < v_to
      union all
      select 'carried', i.id, i.title, p.name, c.name, p.client_id, i.carry_decided_at, null
      from public.project_items i
      join public.projects p on p.id = i.project_id
      join public.clients c on c.id = p.client_id
      where i.org_id = p_org and i.carry_decision = 'carry_forward'
        and i.carry_decided_at >= v_from and i.carry_decided_at < v_to
      union all
      select 'projects_completed', p.id, p.name, p.name, c.name, p.client_id, a.at, null
      from public.activity_log a
      join public.projects p on p.id = a.entity_id
      join public.clients c on c.id = p.client_id
      where a.org_id = p_org and a.entity = 'projects' and a.action = 'completed'
        and a.at >= v_from and a.at < v_to
    ) e
    order by e.grp, e.id, e.at desc
  ),
  attributed as (
    -- v3.0.1: a client the Owner ran then (or runs now, for overdue-now) is his own: "Yours" (admin_id null).
    select ev.*, nullif(case when ev.grp = 'overdue'
      then (select cl.admin_id from public.clients cl where cl.id = ev.client_id)
      else (
      select s.admin_id from public.client_admin_assignments s
      where s.client_id = ev.client_id and s.from_at <= ev.at and (s.to_at is null or s.to_at > ev.at)
      order by s.from_at desc limit 1) end, v_owner) as admin_id
    from ev
  ),
  numbered as (
    select x.*, row_number() over (partition by x.admin_id, x.grp order by x.at, x.title, x.id) as n
    from attributed x
  ),
  per_group as (
    select admin_id, grp, jsonb_build_object(
      'count', count(*), 'more', greatest(count(*) - 50, 0),
      'items', coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', id, 'title', title, 'project', case when grp <> 'projects_completed' then project end,
        'client', client, 'reason', reason,
        -- v3.15 E3: an overdue deliverable's date (its period date, IST), for "n days late".
        'date', case when grp = 'overdue' then (at at time zone 'Asia/Kolkata')::date end))
        order by n) filter (where n <= 50), '[]'::jsonb)) as value
    from numbered
    group by admin_id, grp
  ),
  per_admin as (
    select k.admin_id, m.full_name as name,
           coalesce((select jsonb_object_agg(g.grp, g.value) from per_group g
                     where g.admin_id is not distinct from k.admin_id), '{}'::jsonb) as groups,
           b.status, b.overdue as pace_overdue, b.on_track, b.on_hold, b.due_next_3_days
    from (select distinct g.admin_id from per_group g
          union select b.admin_id from app.deliverables_by_admin(p_org, v_ref) b) k
    left join public.members m on m.id = k.admin_id
    left join app.deliverables_by_admin(p_org, v_ref) b on b.admin_id is not distinct from k.admin_id
  )
  select jsonb_build_object(
    'admins', coalesce((
      select jsonb_agg(jsonb_build_object(
        'admin_id', a.admin_id, 'name', a.name,
        -- v3.1: the By Admin status (behind: any overdue; at_risk: due in 3 days; on_track).
        'status', coalesce(a.status, 'on_track'),
        'pace', jsonb_build_object('overdue', coalesce(a.pace_overdue, 0), 'on_track', coalesce(a.on_track, 0),
                                   'on_hold', coalesce(a.on_hold, 0), 'due_next_3_days', coalesce(a.due_next_3_days, 0)),
        'done', coalesce(a.groups -> 'done', v_empty),
        'overdue', coalesce(a.groups -> 'overdue', v_empty),
        'sent_back', coalesce(a.groups -> 'sent_back', v_empty),
        'reopened', coalesce(a.groups -> 'reopened', v_empty),
        'closed', coalesce(a.groups -> 'closed', v_empty),
        'carried', coalesce(a.groups -> 'carried', v_empty),
        'projects_completed', coalesce(a.groups -> 'projects_completed', v_empty))
        order by case a.status when 'behind' then 0 when 'at_risk' then 1 else 2 end, a.name nulls last, a.admin_id)
      from per_admin a), '[]'::jsonb),
    'counts', (
      select jsonb_build_object(
        'done', count(*) filter (where grp = 'done'),
        'overdue', count(*) filter (where grp = 'overdue'),
        'sent_back', count(*) filter (where grp = 'sent_back'),
        'reopened', count(*) filter (where grp = 'reopened'),
        'closed', count(*) filter (where grp = 'closed'),
        'carried', count(*) filter (where grp = 'carried'),
        'projects_completed', count(*) filter (where grp = 'projects_completed'))
      from attributed))
  into v_client_work;

  -- v3.1 the top strip: deliverables done · overdue now · tasks completed · wait for you.
  v_strip := jsonb_build_object(
    'deliverables_done', coalesce((v_client_work #>> '{counts,done}')::integer, 0),
    'overdue_now', coalesce((v_client_work #>> '{counts,overdue}')::integer, 0),
    'tasks_completed', coalesce((v_tasks #>> '{completed,count}')::integer, 0),
    'wait_for_you', coalesce((app.decisions_waiting(p_org) ->> 'total')::integer, 0));

  return jsonb_build_object(
    'version', 2,
    'strip', v_strip,
    'date', p_date,
    'day_off', jsonb_build_object('holiday', v_holiday, 'weekly_off', coalesce(v_weekly_off, false)),
    'attendance', v_attendance,
    'decisions', v_decisions,
    'tasks', v_tasks,
    'approvals', v_approvals,
    'tomorrow', v_tomorrow,
    'client_work', v_client_work);
end;
$function$;
