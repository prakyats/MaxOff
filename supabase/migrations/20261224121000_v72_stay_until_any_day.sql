-- v7.2 "Stay until" for any day (the Owner, 12 Nov and 23 Dec 2026; WORKFLOWS §1 and §9, DATA-MODEL §3,
-- PERMISSIONS). Until now the Owner could ask somebody to stay only on the day itself, once they had started.
-- Now from the person's page, for one date at a time: today or up to 60 days ahead, before they start. The
-- person is told at once (push and in the app, never email). When they start that day it becomes the day's own
-- Stay until, and everything that reads a day's end works as it does today (attendance_stay_until() stays the
-- way to change it from then on).
--
-- Refused on a weekly off, a holiday and a day of approved leave (a full day, or the afternoon off). One of
-- those added later leaves the plan unused, with nothing to run: app.stay_plan_not_used() is asked every time.
--
-- Expand-only: one table, eight functions (three of them the app's), and two functions re-created as they were but for the lines marked
-- v7.2. Written to run on a database that holds November's never-released draft of this (staging: 20261125160000
-- on the branch phase-v70): its table has the same columns, and its two triggers go, or a plan would be put on
-- the day twice. Nothing of the draft was ever in production.

create table if not exists public.attendance_stay_plans (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id),
  member_id uuid not null references public.members (id),
  work_date date not null,
  until timestamptz not null,
  set_by uuid not null references public.members (id),
  set_at timestamptz not null default now(),
  cleared_at timestamptz null,
  cleared_by uuid null references public.members (id),
  applied_day_id uuid null references public.attendance_days (id),
  check ((cleared_at is null) = (cleared_by is null))
);

comment on table public.attendance_stay_plans is
  'v7.2: the Owner''s "Stay until" for a person''s date, set before that day starts. One live row per person and '
  'date (cleared_at null); a change or "Back to 6 pm" clears it and keeps it. Put on attendance_days.stay_until '
  'by attendance_start_day() (applied_day_id). The person and the Owner read it; only '
  'attendance_stay_plan_set() / attendance_stay_plan_clear() / attendance_start_day() write it. Audited.';

create unique index if not exists attendance_stay_plans_live_idx
  on public.attendance_stay_plans (member_id, work_date) where cleared_at is null;
create index if not exists attendance_stay_plans_org_date_idx on public.attendance_stay_plans (org_id, work_date);

alter table public.attendance_stay_plans enable row level security;
drop policy if exists attendance_stay_plans_select on public.attendance_stay_plans;
create policy attendance_stay_plans_select on public.attendance_stay_plans for select to authenticated
  using (org_id = (select c.org_id from app.current_member() c)
         and (member_id = (select c.id from app.current_member() c)
              or (select app.has_permission('attendance.decide'))));
revoke all on public.attendance_stay_plans from anon, authenticated;
grant select on public.attendance_stay_plans to authenticated;

drop trigger if exists audit_row_change on public.attendance_stay_plans;
create trigger audit_row_change after insert or update or delete on public.attendance_stay_plans
  for each row execute function app.audit_row_change();
drop trigger if exists write_dates on public.attendance_stay_plans;
create trigger write_dates before insert or update of work_date, until on public.attendance_stay_plans
  for each row execute function app.write_dates('work_date', 'until');

-- The draft's two triggers, on staging alone.
drop trigger if exists apply_stay_plan on public.attendance_days;
drop trigger if exists record_stay_plan_applied on public.attendance_days;

/** The rule alone, for a caller that holds the facts already (app.attendance_hours_on, asked every minute). */
create or replace function app.stay_plan_rule(p_day_off boolean, p_leave public.leave_requests)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_day_off then 'day_off'
    when p_leave.id is not null and (p_leave.type <> 'half_day' or p_leave.half = 'afternoon') then 'on_leave'
  end;
$$;

comment on function app.stay_plan_rule(boolean, public.leave_requests) is
  'v7.2: why a Stay until set ahead doesn''t count: day_off, on_leave (full, comp or the afternoon off) or null. '
  'The one place that says so.';
revoke all on function app.stay_plan_rule(boolean, public.leave_requests) from public, anon, authenticated;
grant execute on function app.stay_plan_rule(boolean, public.leave_requests) to service_role;

/**
 * Why a Stay until set ahead doesn't count on that date: 'day_off' (a weekly off, a holiday, a day marked off),
 * 'on_leave' (approved leave of the full day, comp leave too, or of the afternoon), or null: it counts.
 * It gathers the facts and asks app.stay_plan_rule(). Asked when one is set and by the person's page.
 */
create or replace function app.stay_plan_not_used(p_member uuid, p_date date)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return app.stay_plan_rule(
    exists (
      select 1 from public.members m join public.org_settings s on s.org_id = m.org_id
      where m.id = p_member and extract(dow from p_date)::smallint = any (s.weekly_off_days))
    or exists (
      select 1 from public.members m join public.holidays h on h.org_id = m.org_id
      where m.id = p_member and h.date = p_date)
    or exists (
      select 1 from public.attendance_days d
      where d.member_id = p_member and d.work_date = p_date and d.is_day_off),
    app.leave_covering(p_member, p_date));
end;
$$;

comment on function app.stay_plan_not_used(uuid, date) is
  'v7.2: day_off | on_leave (full, comp or the afternoon off) | null, for a person''s date: whether a Stay until '
  'set ahead counts. Asked each time, so a holiday or a leave added later needs no job.';
revoke all on function app.stay_plan_not_used(uuid, date) from public, anon, authenticated;
grant execute on function app.stay_plan_not_used(uuid, date) to service_role;

-- The day's hours: before the start, a live plan that counts is the day's Stay until.
CREATE OR REPLACE FUNCTION app.attendance_hours_on(p_member uuid, p_date date, p_set org_settings, p_working boolean)
 RETURNS TABLE(rules_on boolean, late_applies boolean, early_applies boolean, half text, start_at timestamp with time zone, late_after timestamp with time zone, end_at timestamp with time zone, end_source text, stay_until timestamp with time zone, shoot_end timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_day public.attendance_days;
  v_leave public.leave_requests;
  v_on boolean;
  v_rules boolean;
  v_shoot timestamptz;
  v_stay timestamptz;
  v_plan timestamptz;
  v_midnight timestamptz := app.ist_day_start(p_date);
  v_end timestamptz;
  v_source text := 'work';
begin
  select d.* into v_day from public.attendance_days d where d.member_id = p_member and d.work_date = p_date;
  v_leave := app.leave_covering(p_member, p_date);
  v_on := coalesce(p_set.working_hours_on, false);
  -- No rules on a weekly off, a holiday, a day marked off, or a day of approved full or comp leave
  -- (null from is_working_day() means "unknown", which is not a day off).
  v_rules := v_on and p_working is not false and not coalesce(v_day.is_day_off, false)
             and (v_leave.id is null or v_leave.type = 'half_day');

  -- v7.2: before the start, the Owner's Stay until set ahead for that date is read in the same statement.
  select max(t.event_end_at),
         case when v_day.started_at is null then (
           select p.until from public.attendance_stay_plans p
           where p.member_id = p_member and p.work_date = p_date and p.cleared_at is null) end
  into v_shoot, v_plan
  from public.tasks t
  join public.task_assignees a on a.task_id = t.id and a.member_id = p_member and a.removed_at is null
  where t.event_date = p_date and t.event_end_at is not null and t.state <> 'cancelled' and t.archived_at is null;

  v_end := v_midnight + (p_set.work_end_time - time '00:00');
  v_stay := v_day.stay_until;
  -- One the working end time has overtaken since (Settings) asks nothing any more, as one could not be set then.
  if v_plan > v_end and v_on
     and app.stay_plan_rule(p_working is false or coalesce(v_day.is_day_off, false), v_leave) is null then
    v_stay := v_plan;
  end if;

  -- A shoot only moves the end later, never earlier (owner 2026-10-07 (a)); then the Owner's Stay until.
  if v_shoot > v_end then
    v_end := v_shoot;
    v_source := 'shoot';
  end if;
  if v_stay > v_end then
    v_end := v_stay;
    v_source := 'stay';
  end if;

  return query select
    v_on,
    -- A morning half day (off in the morning) is never Late; an afternoon one never an early leave;
    -- a half day with no half recorded has neither rule (owner 2026-10-07 (c)).
    coalesce(v_rules and (v_leave.id is null or v_leave.half = 'afternoon'), false),
    coalesce(v_rules and (v_leave.id is null or v_leave.half = 'morning'), false),
    case when v_leave.type = 'half_day' then v_leave.half end,
    v_midnight + (p_set.work_start_time - time '00:00'),
    v_midnight + (p_set.work_start_time - time '00:00') + make_interval(mins => p_set.late_grace_minutes),
    v_end, v_source, v_stay, v_shoot;
end;
$function$;

-- The start puts it on the day.
CREATE OR REPLACE FUNCTION public.attendance_start_day()
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_caller uuid;
  v_org uuid;
  v_joined timestamptz;
  v_today date := app.to_ist_date(app.now());
  v_day public.attendance_days;
  v_standing text;
  v_hours record;
  v_late integer;
  v_plan public.attendance_stay_plans;
begin
  select r.caller_id, r.org_id into v_caller, v_org from app.attendance_require_self() r;
  select m.joined_at into v_joined from public.members m where m.id = v_caller;
  if app.to_ist_date(v_joined) >= v_today then
    perform app.fail('INVALID_STATE', 'Your attendance starts tomorrow.');
  end if;

  -- The leave: lock before any row lock, like every writer of a member's days (DATA-MODEL §3).
  perform pg_advisory_xact_lock(hashtext('leave:' || v_caller::text));

  select d.* into v_day
  from public.attendance_days d
  where d.member_id = v_caller and d.work_date = v_today
  for update;

  if v_day.id is null then
    if app.is_working_day(v_today) is false then
      perform app.fail('INVALID_STATE', 'Today is a day off. Worked anyway? Add an "I worked today" note.');
    end if;
    v_day := app.attendance_open_day(v_caller, v_today);
  elsif v_day.is_day_off then
    perform app.fail('INVALID_STATE', 'Today is a day off. Worked anyway? Add an "I worked today" note.');
  end if;

  if v_day.started_at is not null then
    perform app.fail('INVALID_STATE', 'Your day has already started.');
  end if;

  v_standing := coalesce(v_day.submitted_choice::text, v_day.final_status::text);

  -- v1.9 W0 (6b.1): a start after the grace is Late, in minutes after the start time. Never blocked,
  -- nobody told (OPEN 1); no rule on a day off, a full or comp leave day or a morning half day.
  select h.* into v_hours from app.attendance_hours(v_caller, v_today) h;
  if v_hours.late_applies and app.now() > v_hours.late_after then
    v_late := floor(extract(epoch from (app.now() - v_hours.start_at)) / 60)::integer;
  end if;

  if v_day.state = 'awaiting_choice' then
    -- The ordinary morning: the tap is the start, and the day waits for the Owner as Present.
    perform set_config('app.audit_override', jsonb_build_object(
      'action', 'started', 'meta', jsonb_build_object('choice', 'present'))::text, true);
    update public.attendance_days
    set state = 'pending_review', submitted_choice = 'present', submitted_at = app.now(), started_at = app.now(),
        late_minutes = v_late,
        final_status = null, proposed_by_system = false, decided_by = null, decided_at = null,
        decision_reason = null, worked_on_leave = false
    where id = v_day.id;
    perform app.attendance_event(v_day.id, 'started', null, 'present', null, v_caller);
  elsif v_day.state = 'approved' and v_day.proposed_by_system and v_day.submitted_choice is null
        and v_day.final_status in ('leave', 'comp_leave') then
    -- "I'm working today" on a day of approved full leave (WORKFLOWS §1): the leave stays as it is.
    perform set_config('app.audit_override', jsonb_build_object(
      'action', 'started',
      'meta', jsonb_build_object('choice', 'present', 'on_leave', true, 'leave_request_id', v_day.leave_request_id))::text, true);
    update public.attendance_days
    set state = 'pending_review', submitted_choice = 'present', submitted_at = app.now(), started_at = app.now(),
        late_minutes = v_late,
        final_status = null, proposed_by_system = false, decided_by = null, decided_at = null,
        decision_reason = null, worked_on_leave = false
    where id = v_day.id;
    perform app.attendance_event(v_day.id, 'started', v_day.final_status, 'present', null, v_caller);
  elsif v_standing in ('present', 'half_day') then
    -- A half-day leave day (Start and End stay available, PRODUCT §4.2), or a day already Present
    -- (one the Owner decided): the start time is recorded and the day's standing is not touched.
    perform set_config('app.audit_override', jsonb_build_object('action', 'started')::text, true);
    update public.attendance_days set started_at = app.now(), late_minutes = v_late where id = v_day.id;
    perform app.attendance_event(v_day.id, 'started', null, null, null, v_caller);
  elsif v_standing in ('leave', 'comp_leave') then
    perform app.fail('INVALID_STATE', 'You''re on leave today. Ask the Owner to correct it if you are working.');
  else
    perform app.fail('INVALID_STATE', 'Today''s attendance has already been decided. Ask the Owner to correct it.');
  end if;

  -- v7.2: a Stay until the Owner set ahead for today becomes the day's own (the hours above say whether it
  -- counts: not on leave, not on a day off), so from here the day is one whose Stay until was set today.
  if v_hours.stay_until is not null then
    select p.* into v_plan from public.attendance_stay_plans p
    where p.member_id = v_caller and p.work_date = v_today and p.cleared_at is null
    for update;
    if v_plan.id is not null then
      perform set_config('app.audit_override', jsonb_build_object(
        'action', 'stay_until_set', 'meta', jsonb_build_object('plan_id', v_plan.id))::text, true);
      update public.attendance_days set stay_until = v_plan.until, stay_until_by = v_plan.set_by where id = v_day.id;
      perform set_config('app.audit_override', jsonb_build_object('action', 'used')::text, true);
      update public.attendance_stay_plans set applied_day_id = v_day.id where id = v_plan.id;
    end if;
  end if;

  return v_day.id;
end;
$function$;

/**
 * Setting one (p_from null) and moving one to another day (p_from: the one it was) are the same rules, one
 * change and one alert. The caller is the Owner: the two public functions below have checked it.
 */
create or replace function app.stay_plan_put(
  p_caller uuid, p_org uuid, p_member uuid, p_date date, p_until timestamptz, p_from uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := app.to_ist_date(app.now());
  v_member public.members;
  v_set public.org_settings;
  v_day public.attendance_days;
  v_live public.attendance_stay_plans;
  v_from public.attendance_stay_plans;
  v_not_used text;
  v_started boolean := false;
  v_id uuid;
  v_ends timestamptz;
begin
  select m.* into v_member from public.members m
  where m.id = p_member and m.org_id = p_org;
  if v_member.id is null then
    perform app.fail('NOT_FOUND', 'That person isn''t in your team.');
  end if;
  if v_member.engagement <> 'permanent' then
    perform app.fail('VALIDATION', 'Freelancers have no attendance in MaxOff.');
  end if;
  if v_member.status <> 'active' or not exists (
      select 1 from public.role_permissions rp where rp.role = v_member.role and rp.permission = 'attendance.self') then
    perform app.fail('VALIDATION', 'Stay until is for an active member who records attendance.');
  end if;
  select s.* into v_set from public.org_settings s where s.org_id = p_org;
  if not v_set.working_hours_on then
    perform app.fail('INVALID_STATE', 'Working hours are switched off.');
  end if;
  if p_date is null or p_date < v_today or p_date > v_today + 60 then
    perform app.fail('VALIDATION', 'Choose a day from today to 60 days ahead.');
  end if;
  if p_until is null or not isfinite(p_until) or app.to_ist_date(p_until) <> p_date or p_until <= app.now()
      or p_until <= app.ist_day_start(p_date) + (v_set.work_end_time - time '00:00') then
    perform app.fail('VALIDATION', format('Choose a time on that day, after %s.', app.wall_time(v_set.work_end_time)));
  end if;

  perform pg_advisory_xact_lock(hashtext('leave:' || v_member.id::text));
  -- Today, once they have started: today's own Stay until, exactly as from Everyone today.
  if p_date = v_today then
    select d.* into v_day from public.attendance_days d
    where d.member_id = v_member.id and d.work_date = v_today
    for update;
    v_started := v_day.started_at is not null;
  end if;

  if v_started and p_from is null then
    if v_day.stay_until is distinct from p_until or v_day.ended_at is not null then
      perform public.attendance_stay_until(v_member.id, p_until);
    end if;
    return null;
  elsif v_started then
    -- One moved onto it: the day itself gets the time; the plan goes below, and one alert says both.
    if v_day.ended_at is not null then
      perform app.fail('INVALID_STATE', format('%s''s day today hasn''t started or has already ended.', v_member.full_name));
    end if;
    perform set_config('app.audit_override', jsonb_build_object('action', 'stay_until_set')::text, true);
    update public.attendance_days set stay_until = p_until, stay_until_by = p_caller where id = v_day.id;
  else
    v_not_used := app.stay_plan_not_used(v_member.id, p_date);
    if v_not_used = 'day_off' then
      perform app.fail('INVALID_STATE', 'That''s a day off. There''s no end time to move.');
    elsif v_not_used = 'on_leave' then
      perform app.fail('INVALID_STATE', format('%s is on leave that day.', v_member.full_name));
    end if;

    select p.* into v_live from public.attendance_stay_plans p
    where p.member_id = v_member.id and p.work_date = p_date and p.cleared_at is null
    for update;
    if v_live.until = p_until then
      -- The same again (a second tap): nothing changes, and they are not told twice. One moved onto it goes.
      if p_from <> v_live.id then
        perform public.attendance_stay_plan_clear(p_from);
      end if;
      return v_live.id;
    end if;
    if v_live.id is not null then
      perform set_config('app.audit_override', jsonb_build_object('action', 'changed')::text, true);
      update public.attendance_stay_plans set cleared_at = now(), cleared_by = p_caller where id = v_live.id;
    end if;
  end if;

  -- Moved: the day it was for goes in the same step, and one alert says both.
  if p_from is not null and p_from is distinct from v_live.id then
    perform set_config('app.audit_override', jsonb_build_object('action', 'moved')::text, true);
    update public.attendance_stay_plans p set cleared_at = now(), cleared_by = p_caller
    where p.id = p_from and p.cleared_at is null
    returning p.* into v_from;
  end if;
  if not v_started then
    perform set_config('app.audit_override', jsonb_build_object('action', 'set')::text, true);
    insert into public.attendance_stay_plans (org_id, member_id, work_date, until, set_by)
    values (p_org, v_member.id, p_date, p_until, p_caller)
    returning id into v_id;
  end if;

  -- WORKFLOWS §9: the person, at once; never email. When the day ends is asked of the day itself: a shoot
  -- may end it later still.
  select h.end_at into v_ends from app.attendance_hours(v_member.id, p_date) h;
  perform app.notify(array[v_member.id], 'stay_until_set',
    case when v_from.id is null or v_from.work_date = p_date
         then format('Please stay until %s %s', app.ist_time(p_until),
                case when p_date = v_today then 'today' else 'on ' || to_char(p_date, 'FMDy FMDD Mon') end)
         -- "from Fri 25 to Mon 28 Dec"; the month twice only where it changes.
         else format('Stay until moved from %s to %s',
                case when v_from.work_date = v_today then 'today'
                     else to_char(v_from.work_date, case when date_trunc('month', v_from.work_date) = date_trunc('month', p_date)
                                                              and p_date <> v_today
                                                         then 'FMDy FMDD' else 'FMDy FMDD Mon' end) end,
                case when p_date = v_today then 'today' else to_char(p_date, 'FMDy FMDD Mon') end) end,
    format('Your day ends at %s.', app.ist_time(v_ends)),
    case when v_member.role = 'admin' then '/today' else '/my-day' end,
    case when v_started then 'attendance_days' else 'attendance_stay_plans' end, coalesce(v_id, v_day.id),
    jsonb_strip_nulls(jsonb_build_object('plan_id', v_id, 'day_id', case when v_started then v_day.id end,
                                         'work_date', p_date, 'until', p_until)), p_caller);
  return v_id;
end;
$$;

comment on function app.stay_plan_put(uuid, uuid, uuid, date, timestamptz, uuid) is
  'v7.2: what attendance_stay_plan_set() and attendance_stay_plan_move() share: every refusal, the one live row a '
  'date, today once started (the day''s own stay_until), and the one alert. p_from: the row being moved, cleared in '
  'the same step. It trusts its caller, so the API can''t reach it.';
revoke all on function app.stay_plan_put(uuid, uuid, uuid, date, timestamptz, uuid) from public, anon, authenticated;
grant execute on function app.stay_plan_put(uuid, uuid, uuid, date, timestamptz, uuid) to service_role;

/** The Owner sets, or for a date that has one changes, a person's Stay until: today or up to 60 days ahead. */
create or replace function public.attendance_stay_plan_set(member_id uuid, work_date date, until timestamptz)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid;
  v_org uuid;
begin
  select r.caller_id, r.org_id into v_caller, v_org from app.attendance_require_decider() r;
  return app.stay_plan_put(v_caller, v_org, member_id, work_date, until, null);
end;
$$;

comment on function public.attendance_stay_plan_set(uuid, date, timestamptz) is
  'v7.2 (attendance.decide): Stay until for a person''s date, today to 60 days ahead, later than the working end '
  'time that day. Today once started: attendance_stay_until() (returns null). Refused on a day off and on leave '
  '(app.stay_plan_not_used). A live one for that date is cleared, kept, and replaced; the same time again '
  'changes nothing. The person is told (stay_until_set). Audited set / changed. Returns the plan.';
revoke all on function public.attendance_stay_plan_set(uuid, date, timestamptz) from public, anon;
grant execute on function public.attendance_stay_plan_set(uuid, date, timestamptz) to authenticated, service_role;

/** The Owner changes one still ahead: its time, or onto another day. One change, one alert. */
create or replace function public.attendance_stay_plan_move(plan_id uuid, work_date date, until timestamptz)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid;
  v_org uuid;
  v_who uuid;
  v_plan public.attendance_stay_plans;
begin
  select r.caller_id, r.org_id into v_caller, v_org from app.attendance_require_decider() r;
  select p.member_id into v_who from public.attendance_stay_plans p where p.id = plan_id and p.org_id = v_org;
  if v_who is null then
    perform app.fail('NOT_FOUND', 'That Stay until doesn''t exist.');
  end if;
  perform pg_advisory_xact_lock(hashtext('leave:' || v_who::text));
  select p.* into v_plan from public.attendance_stay_plans p where p.id = plan_id for update;
  if v_plan.cleared_at is not null then
    perform app.fail('INVALID_STATE', 'That Stay until was already changed or taken back.');
  end if;
  if v_plan.applied_day_id is not null or v_plan.work_date < app.to_ist_date(app.now()) then
    perform app.fail('INVALID_STATE', 'That day has started. Change it from today''s attendance.');
  end if;
  return app.stay_plan_put(v_caller, v_org, v_who, work_date, until, v_plan.id);
end;
$$;

comment on function public.attendance_stay_plan_move(uuid, date, timestamptz) is
  'v7.2 (attendance.decide): changes a Stay until still ahead, its time or its day, under the rules of '
  'attendance_stay_plan_set(). Moved to another day, the old one is cleared in the same step and one alert says '
  'both ("Stay until moved from Fri 25 to Mon 28 Dec"). Refused, nothing changes. Audited moved / changed / set.';
revoke all on function public.attendance_stay_plan_move(uuid, date, timestamptz) from public, anon;
grant execute on function public.attendance_stay_plan_move(uuid, date, timestamptz) to authenticated, service_role;

/** "Back to 6 pm": a Stay until still ahead is taken back (kept, never deleted), and the person is told. */
create or replace function public.attendance_stay_plan_clear(plan_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid;
  v_org uuid;
  v_today date := app.to_ist_date(app.now());
  v_who uuid;
  v_plan public.attendance_stay_plans;
  v_member public.members;
begin
  select r.caller_id, r.org_id into v_caller, v_org from app.attendance_require_decider() r;
  select p.member_id into v_who from public.attendance_stay_plans p where p.id = plan_id and p.org_id = v_org;
  if v_who is null then
    perform app.fail('NOT_FOUND', 'That Stay until doesn''t exist.');
  end if;
  perform pg_advisory_xact_lock(hashtext('leave:' || v_who::text));
  select p.* into v_plan from public.attendance_stay_plans p where p.id = plan_id for update;
  if v_plan.cleared_at is not null then
    return; -- Already taken back (a second tap).
  end if;
  if v_plan.applied_day_id is not null or v_plan.work_date < v_today then
    perform app.fail('INVALID_STATE', 'That day has started. Change it from today''s attendance.');
  end if;
  perform set_config('app.audit_override', jsonb_build_object('action', 'cleared')::text, true);
  update public.attendance_stay_plans set cleared_at = now(), cleared_by = v_caller where id = v_plan.id;

  select m.* into v_member from public.members m where m.id = v_plan.member_id;
  perform app.notify(array[v_member.id], 'stay_until_set',
    case when v_plan.work_date = v_today then 'Your Stay until was removed'
         else format('Your Stay until on %s was removed', to_char(v_plan.work_date, 'FMDy FMDD Mon')) end,
    'Your usual end time applies.',
    case when v_member.role = 'admin' then '/today' else '/my-day' end,
    'attendance_stay_plans', v_plan.id,
    jsonb_build_object('plan_id', v_plan.id, 'work_date', v_plan.work_date, 'until', null), v_caller);
end;
$$;

comment on function public.attendance_stay_plan_clear(uuid) is
  'v7.2 (attendance.decide): takes back a Stay until set ahead and not used yet. Kept with who and when; taken '
  'back already: nothing. The person is told (stay_until_set). Audited cleared.';
revoke all on function public.attendance_stay_plan_clear(uuid) from public, anon;
grant execute on function public.attendance_stay_plan_clear(uuid) to authenticated, service_role;

/**
 * The person's page: what is set from today on and still counts or could, the soonest first, and why one won't.
 * Today once they have started is the day's own Stay until, with no id: only the sheet asks for it.
 */
create or replace function public.attendance_stay_plans_ahead(member_id uuid)
returns table (id uuid, work_date date, until timestamptz, not_used text)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_org uuid;
  v_today date := app.to_ist_date(app.now());
  v_day public.attendance_days;
  v_end time;
begin
  select r.org_id into v_org from app.attendance_require_decider() r;
  select d.* into v_day from public.attendance_days d
  join public.members m on m.id = d.member_id and m.org_id = v_org
  where d.member_id = attendance_stay_plans_ahead.member_id and d.work_date = v_today;
  select s.work_end_time into v_end from public.org_settings s where s.org_id = v_org;
  return query
  select null::uuid, v_today, v_day.stay_until, null::text
  where v_day.started_at is not null and v_day.ended_at is null
    and v_day.stay_until > app.ist_day_start(v_today) + (v_end - time '00:00')
  union all
  select p.id, p.work_date, p.until, app.stay_plan_not_used(p.member_id, p.work_date)
  from public.attendance_stay_plans p
  where p.org_id = v_org and p.member_id = attendance_stay_plans_ahead.member_id
    and p.cleared_at is null and p.applied_day_id is null and p.work_date >= v_today
    -- A day that started without it never takes it, and one the end time has overtaken asks nothing.
    and (p.work_date > v_today or v_day.started_at is null)
    and p.until > app.ist_day_start(p.work_date) + (v_end - time '00:00')
  order by 2;
end;
$$;

comment on function public.attendance_stay_plans_ahead(uuid) is
  'v7.2 (attendance.decide): a person''s live Stay until from today on, not used yet, soonest first; not_used is '
  'app.stay_plan_not_used()''s reason (day_off | on_leave | null). Left out: one for today once the day has started, '
  'and one the working end time has overtaken. A day running today with a Stay until comes with id null.';
revoke all on function public.attendance_stay_plans_ahead(uuid) from public, anon;
grant execute on function public.attendance_stay_plans_ahead(uuid) to authenticated, service_role;
