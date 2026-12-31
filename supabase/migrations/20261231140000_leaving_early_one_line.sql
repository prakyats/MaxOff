-- v5.1.3 "Leaving early on one line" (owner, 31 Dec 2026: "what's the point in still keeping it in approvals when
-- the day is already done for stay and approve?"; WORKFLOWS §1 "Once the day is over").
--
-- An ask to leave early waits for an answer only until that person's day ends. From then on it is a fact of
-- that day, on the day's one line in Attendance, and one decision settles both.
--
--   app.early_leave_over(request)          whether its day is over: an earlier IST date, or today at or past the
--                                          person's end time as it is now (a shoot, Stay until), or they left
--                                          without an answer
--   public.early_leave_over(row)           the same as a computed column, for the lists
--   app.early_leave_settle(...)            the one writer of approved and corrected, with the day's end, its
--                                          event and the message
--   attendance_decide()                    settles the day's ask with the day, once that day is over
--   early_leave_decide()                   Stay is refused once the day is over; Correct goes through the day
--   session_bundle(), decisions_waiting()  a waiting day with such an ask is one
--
-- Expand-only: no table, column or row is touched, and every function keeps its name, arguments and result, so
-- the released app runs on it. The bodies are those of the live functions with the changes marked v5.1.3.

create function app.early_leave_over(p_request uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select e.state = 'left_unanswered'
           or (e.state = 'waiting'
               and (d.work_date < app.to_ist_date(app.now())
                    or app.now() >= (select h.end_at from app.attendance_hours(d.member_id, d.work_date) h)))
    from public.early_leave_requests e
    join public.attendance_days d on d.id = e.day_id
    where e.id = p_request), false);
$$;
comment on function app.early_leave_over(uuid) is
  'v5.1.3: whether an unanswered ask to leave early is a fact of a day that is over (an earlier IST date, at or past '
  'the end time as it is now, or left without an answer). False once it is answered, or for no such request.';
revoke all on function app.early_leave_over(uuid) from public, anon;
-- The lists and session_bundle() run as the caller. The app schema is not on the API.
grant execute on function app.early_leave_over(uuid) to authenticated, service_role;

create function public.early_leave_over(request public.early_leave_requests)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  -- Read through the caller's own row policies: a row made up in a call says nothing about anybody.
  select exists (select 1 from public.early_leave_requests e where e.id = request.id)
         and app.early_leave_over(request.id);
$$;
comment on function public.early_leave_over(public.early_leave_requests) is
  'v5.1.3: early_leave_requests.early_leave_over, a computed column: app.early_leave_over() for a row the caller may read.';
revoke all on function public.early_leave_over(public.early_leave_requests) from public, anon;
grant execute on function public.early_leave_over(public.early_leave_requests) to authenticated, service_role;

-- Internal: the caller holds the member's leave: lock and the day's row, and has checked who decides.
create function app.early_leave_settle(p_request uuid, p_state text, p_caller uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req public.early_leave_requests;
  v_day public.attendance_days;
  v_role public.member_role;
  v_over boolean;
begin
  select e.* into v_req from public.early_leave_requests e where e.id = p_request for update;
  select d.* into v_day from public.attendance_days d where d.id = v_req.day_id for update;
  v_over := app.early_leave_over(v_req.id);

  -- Approved: a day with no end recorded ends at the time they asked. An end that is there is never touched.
  if p_state = 'approved' and v_req.state = 'waiting' and v_day.ended_at is null then
    perform set_config('app.audit_override', jsonb_build_object(
      'action', 'ended', 'meta', jsonb_build_object('early_leave_request_id', v_req.id))::text, true);
    update public.attendance_days set ended_at = v_req.requested_at, end_not_recorded = false where id = v_day.id;
    perform app.attendance_event(v_day.id, 'ended', null, null, 'Left early, approved', p_caller);
    v_day.ended_at := v_req.requested_at;
  end if;

  perform set_config('app.audit_override', jsonb_build_object('action', p_state)::text, true);
  update public.early_leave_requests
  set state = p_state, decided_by = p_caller, decided_at = app.now(), decision_reason = p_reason
  where id = v_req.id;

  -- WORKFLOWS §9: the person, never email (a correction is attendance_decide's own message).
  if p_state = 'approved' then
    select m.role into v_role from public.members m where m.id = v_req.member_id;
    perform app.notify(array[v_req.member_id], 'early_leave_decided',
      case when v_over then 'Your early leave was approved' else 'You can leave: early leave approved' end,
      case when v_req.state = 'left_unanswered' then format('You left at %s.', app.ist_time(v_req.left_at))
           else format('Your day ended at %s.', app.ist_time(v_day.ended_at)) end,
      case when v_role = 'admin' then '/today' else '/my-day' end,
      'early_leave_requests', v_req.id, jsonb_build_object('request_id', v_req.id, 'decision', p_state), p_caller);
  end if;
end;
$$;
comment on function app.early_leave_settle(uuid, text, uuid, text) is
  'v5.1.3, internal: an ask to leave early approved or corrected: the day''s end when none is recorded, its event, the '
  'audit and the person''s message. The caller holds the member''s leave: lock and has checked attendance.decide.';
revoke all on function app.early_leave_settle(uuid, text, uuid, text) from public, anon, authenticated;
grant execute on function app.early_leave_settle(uuid, text, uuid, text) to service_role;

CREATE OR REPLACE FUNCTION public.early_leave_decide(request_id uuid, decision text, status day_status DEFAULT NULL::day_status, reason text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_caller uuid;
  v_org uuid;
  v_member uuid;
  v_req public.early_leave_requests;
  v_day public.attendance_days;
  v_role public.member_role;
  v_reason text := app.clean_reason(reason);
  v_hours record;
begin
  select r.caller_id, r.org_id into v_caller, v_org from app.attendance_require_decider() r;
  if decision is null or decision not in ('approve', 'stay', 'correct') then
    perform app.fail('VALIDATION', 'Choose Approve, Stay or Correct.');
  end if;
  select e.member_id into v_member from public.early_leave_requests e
  where e.id = early_leave_decide.request_id and e.org_id = v_org;
  if v_member is null then
    perform app.fail('NOT_FOUND', 'That request doesn''t exist.');
  end if;
  -- The leave: lock first, like every writer of a member's days (DATA-MODEL §3).
  perform pg_advisory_xact_lock(hashtext('leave:' || v_member::text));
  select e.* into v_req from public.early_leave_requests e where e.id = early_leave_decide.request_id for update;
  select d.* into v_day from public.attendance_days d where d.id = v_req.day_id for update;
  select m.role into v_role from public.members m where m.id = v_member;

  if decision = 'approve' and v_req.state in ('waiting', 'left_unanswered') then
    -- Approve ends the day at the time they asked: the real tap, whenever the Owner answers.
    perform app.early_leave_settle(v_req.id, 'approved', v_caller, v_reason);
    return 'approved';
  elsif decision = 'stay' and v_req.state = 'waiting' then
    -- v5.1.3: nobody can stay on a day that is over (a page left open).
    if app.early_leave_over(v_req.id) then
      perform app.fail('INVALID_STATE', 'Their day is already over. Approve it or correct the day.');
    end if;
    select h.* into v_hours from app.attendance_hours(v_member, v_day.work_date) h;
  elsif decision = 'correct' and v_req.state in ('waiting', 'left_unanswered') and app.early_leave_over(v_req.id) then
    if status is null or v_reason is null then
      perform app.fail('VALIDATION', 'Choose what the day should be and give a reason.');
    end if;
    -- A correction beside the original (invariant 7): the day's start and end stay as tapped. It
    -- settles the ask as well.
    perform public.attendance_decide(v_day.id, 'correct', status, v_reason);
    return 'corrected';
  else
    perform app.fail('INVALID_STATE', case v_req.state
      when 'waiting' then 'Approve or ask them to stay.'
      when 'left_unanswered' then 'Approve it or correct the day.'
      else 'This request has already been answered.' end);
  end if;

  perform set_config('app.audit_override', jsonb_build_object('action', 'stay')::text, true);
  update public.early_leave_requests
  set state = 'stay', decided_by = v_caller, decided_at = app.now(), decision_reason = v_reason
  where id = v_req.id;

  -- WORKFLOWS §9: the person, never email.
  perform app.notify(array[v_member], 'early_leave_decided',
    format('Please stay until %s', app.ist_time(v_hours.end_at)),
    coalesce(v_reason, 'You''ll be reminded at your end time.'),
    case when v_role = 'admin' then '/today' else '/my-day' end,
    'early_leave_requests', v_req.id, jsonb_build_object('request_id', v_req.id, 'decision', 'stay'), v_caller);
  return 'stay';
end;
$function$;

CREATE OR REPLACE FUNCTION public.attendance_decide(day_id uuid, decision text, status day_status DEFAULT NULL::day_status, reason text DEFAULT NULL::text, half text DEFAULT NULL::text, comp_half text DEFAULT NULL::text)
 RETURNS attendance_state
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_caller uuid;
  v_org uuid;
  v_reason text := app.clean_reason(reason);
  v_member uuid;
  v_day public.attendance_days;
  v_req public.leave_requests;
  v_to public.day_status;
  v_link uuid;
  v_worked boolean := false;
  v_state public.attendance_state;
  v_second uuid;
  v_split boolean := false;
  v_matches boolean;
  v_pair uuid;
  v_other uuid;
  v_old public.leave_requests;
  v_ask uuid;
begin
  select r.caller_id, r.org_id into v_caller, v_org from app.attendance_require_decider() r;

  if decision is null or decision not in ('approve', 'correct') then
    perform app.fail('VALIDATION', 'The decision is approve or correct.');
  end if;

  -- 2.4: whose day it is (no lock), then that person's leave: lock, then the rows.
  select d.member_id into v_member
  from public.attendance_days d
  join public.members m on m.id = d.member_id and m.org_id = v_org
  where d.id = day_id;
  if v_member is null then
    perform app.fail('NOT_FOUND', 'This attendance day does not exist.');
  end if;
  perform pg_advisory_xact_lock(hashtext('leave:' || v_member::text));

  select d.* into v_day from public.attendance_days d where d.id = day_id for update;

  if v_day.leave_request_id is not null then
    select r.* into v_req from public.leave_requests r where r.id = v_day.leave_request_id for update;
  end if;

  -- v5.1.3: an ask to leave early whose day is over is part of that day, and one decision settles both.
  -- Read before the day changes (a correction can move its end time); one that still waits stays as it is.
  select e.id into v_ask from public.early_leave_requests e
  where e.day_id = v_day.id and e.state in ('waiting', 'left_unanswered') and app.early_leave_over(e.id)
  order by e.requested_at limit 1;

  if decision = 'approve' then
    if v_day.state <> 'pending_review' then
      perform app.fail('INVALID_STATE', 'Only a day awaiting review can be approved.');
    end if;
    v_to := coalesce(v_day.submitted_choice::text::public.day_status, v_day.final_status);
    if v_to is null then
      perform app.fail('INVALID_STATE', 'This day has nothing to approve.');
    end if;
    v_link := v_day.leave_request_id;
    v_worked := coalesce(
      v_day.submitted_choice = 'present' and v_req.id is not null and v_req.state = 'approved'
      and v_day.work_date between v_req.start_date and v_req.end_date, false);
    if v_req.id is not null and v_req.state = 'submitted' then
      -- The gate's leave request is decided with the day (WORKFLOWS §2).
      perform set_config('app.audit_override', jsonb_build_object(
        'action', 'approved', 'meta', jsonb_build_object('via', 'attendance', 'reason', v_reason))::text, true);
      update public.leave_requests
      set state = 'approved', decided_by = v_caller, decided_at = now(), decision_reason = v_reason
      where id = v_req.id;
    end if;
    v_state := 'approved';
    perform set_config('app.audit_override', jsonb_build_object(
      'action', 'approved',
      'meta', jsonb_build_object('status', v_to, 'reason', v_reason, 'worked_on_leave', v_worked))::text, true);
    update public.attendance_days
    set state = 'approved', final_status = v_to, decided_by = v_caller, decided_at = now(),
        decision_reason = v_reason, worked_on_leave = v_worked, leave_request_id = v_link
    where id = v_day.id;
    perform app.attendance_event(v_day.id, 'approved', v_day.final_status, v_to, v_reason, v_caller);
  else
    if status is null then
      perform app.fail('VALIDATION', 'Choose the status the day should have.');
    end if;
    if v_reason is null then
      perform app.fail('REASON_REQUIRED', 'A correction needs a reason.');
    end if;
    v_to := status;
    v_link := v_day.leave_request_id;
    v_second := v_day.second_leave_request_id;
    -- v2.0.1: which half is off (a half day), and which half is comp: with Half day it must be the
    -- same half (a ½ comp day); with Leave it makes a split day (½ comp + ½ leave).
    if half is not null and half not in ('morning', 'afternoon') then
      perform app.fail('VALIDATION', 'Choose Morning or Afternoon.');
    end if;
    if comp_half is not null and comp_half not in ('morning', 'afternoon') then
      perform app.fail('VALIDATION', 'Choose which half is comp leave: Morning or Afternoon.');
    end if;
    if half is not null and v_to <> 'half_day' then
      perform app.fail('VALIDATION', 'Morning or Afternoon is only for a half day.');
    end if;
    if comp_half is not null and v_to not in ('half_day', 'leave') then
      perform app.fail('VALIDATION', 'A comp half is for a half day or a split day.');
    end if;
    if comp_half is not null and v_to = 'half_day' and comp_half is distinct from half then
      perform app.fail('VALIDATION', 'A ½ comp day is comp leave in the half that is off.');
    end if;
    v_split := comp_half is not null and v_to = 'leave';

    if v_req.id is not null and v_req.state = 'submitted' then
      -- v2.0.1: a split day is never the gate's request approved as it stands.
      if v_req.type::text = v_to::text and not v_split then
        perform set_config('app.audit_override', jsonb_build_object(
          'action', 'approved', 'meta', jsonb_build_object('via', 'attendance', 'reason', v_reason))::text, true);
        update public.leave_requests
        set state = 'approved', decided_by = v_caller, decided_at = now(), decision_reason = v_reason
        where id = v_req.id;
        v_req.state := 'approved';
      else
        perform set_config('app.audit_override', jsonb_build_object(
          'action', 'rejected', 'meta', jsonb_build_object('via', 'attendance', 'reason', v_reason))::text, true);
        update public.leave_requests
        set state = 'rejected', decided_by = v_caller, decided_at = now(), decision_reason = v_reason
        where id = v_req.id;
        v_req.state := 'rejected';
        v_link := null;
      end if;
    end if;

    -- The linked approved request already says what the Owner chose (for a half day: the same
    -- half, and comp or not), so nothing new is made.
    v_matches := v_req.id is not null and v_req.state = 'approved' and v_req.type::text = v_to::text
                 and v_day.work_date between v_req.start_date and v_req.end_date
                 and not v_split
                 -- A split day never "matches": its halves are replaced by what the Owner chose.
                 and v_day.second_leave_request_id is null
                 and (v_to <> 'half_day'
                      or ((half is null or v_req.half is not distinct from half)
                          and (comp_half is null) = (v_req.credit_days is null)));
    if v_split
       or (v_to in ('half_day', 'leave', 'comp_leave') and not v_matches
           and (v_to = 'half_day' or v_day.second_leave_request_id is not null)) then
      -- v2.0.1: the Owner's halves replace the day's own: an approved request linked to this day
      -- and covering only this date is superseded and its comp credit goes back, so correcting a
      -- day twice never books the date or the credit twice. Leave over several days stays.
      for v_old in
        select r.* from public.leave_requests r
        where r.id in (v_day.leave_request_id, v_day.second_leave_request_id)
          and r.state = 'approved' and r.start_date = v_day.work_date and r.end_date = v_day.work_date
        for update
      loop
        perform set_config('app.audit_override', jsonb_build_object(
          'action', 'superseded', 'meta', jsonb_build_object('by_owner', true, 'via', 'correction',
                                                             'reason', v_reason))::text, true);
        update public.leave_requests set state = 'superseded' where id = v_old.id;
        perform app.comp_credit_settle(v_old.id, 'released');
      end loop;
    end if;
    if v_split then
      -- v2.0.1: a split day, ½ comp + ½ leave: two approved half days, born together (pair_id),
      -- the comp half drawing ½ credit valid on that date and using it at once.
      if v_day.is_day_off then
        perform app.fail('VALIDATION', 'That date is a day off. Comp leave is for a working day.');
      end if;
      v_pair := gen_random_uuid();
      perform set_config('app.audit_override', jsonb_build_object(
        'action', 'approved',
        'meta', jsonb_build_object('via', 'correction', 'reason', v_reason, 'comp', true, 'credit_days', 0.5,
                                   'pair_id', v_pair))::text, true);
      insert into public.leave_requests (
        member_id, type, start_date, end_date, reason, state, source, decided_by, decided_at, decision_reason,
        credit_days, half, pair_id)
      values (
        v_day.member_id, 'half_day', v_day.work_date, v_day.work_date, v_reason,
        'approved', 'owner', v_caller, now(), v_reason, 0.5, comp_half, v_pair)
      returning id into v_link;
      if app.comp_credit_draw(v_day.member_id, v_link, v_day.work_date, 0.5) > 0 then
        perform app.fail('VALIDATION', 'Comp leave needs an earned credit valid on that date. Grant one first from their Leave tab.');
      end if;
      perform app.comp_credit_settle(v_link, 'used');
      perform set_config('app.audit_override', jsonb_build_object(
        'action', 'approved', 'meta', jsonb_build_object('via', 'correction', 'reason', v_reason, 'pair_id', v_pair))::text, true);
      insert into public.leave_requests (
        member_id, type, start_date, end_date, reason, state, source, decided_by, decided_at, decision_reason,
        half, pair_id)
      values (
        v_day.member_id, 'half_day', v_day.work_date, v_day.work_date, v_reason,
        'approved', 'owner', v_caller, now(), v_reason,
        case comp_half when 'morning' then 'afternoon' else 'morning' end, v_pair)
      returning id into v_other;
      -- The morning's request is the day's first link, the afternoon's the second.
      if comp_half = 'morning' then
        v_second := v_other;
      else
        v_second := v_link;
        v_link := v_other;
      end if;
    elsif v_to = 'half_day' and not v_matches then
      -- v2.0.1: the half (and a ½ comp) is part of the Owner's choice.
      if comp_half is not null and v_day.is_day_off then
        perform app.fail('VALIDATION', 'That date is a day off. Comp leave is for a working day.');
      end if;
      perform set_config('app.audit_override', jsonb_build_object(
        'action', 'approved',
        'meta', jsonb_build_object('via', 'correction', 'reason', v_reason)
                || case when comp_half is not null then jsonb_build_object('comp', true, 'credit_days', 0.5)
                        else '{}'::jsonb end)::text, true);
      insert into public.leave_requests (
        member_id, type, start_date, end_date, reason, state, source, decided_by, decided_at, decision_reason,
        credit_days, half)
      values (
        v_day.member_id, 'half_day', v_day.work_date, v_day.work_date, v_reason,
        'approved', 'owner', v_caller, now(), v_reason,
        case when comp_half is not null then 0.5 end, half)
      returning id into v_link;
      if comp_half is not null then
        if app.comp_credit_draw(v_day.member_id, v_link, v_day.work_date, 0.5) > 0 then
          perform app.fail('VALIDATION', 'Comp leave needs an earned credit valid on that date. Grant one first from their Leave tab.');
        end if;
        perform app.comp_credit_settle(v_link, 'used');
      end if;
      v_second := null;
    elsif v_to in ('leave', 'half_day', 'comp_leave') and not v_matches then
      -- A leave status with no approved request of that type behind it gets one, born approved,
      -- so the calendar and availability stay right (WORKFLOWS §1).
      if v_to = 'comp_leave' then
        -- 3c review: the Owner's comp leave uses one of the member's credits, like everyone's
        -- (kickoff 3b decision 16): a full day, drawn oldest first over the credits valid on that
        -- date and used at once; none, or a day off, refuses the whole correction.
        if v_day.is_day_off then
          perform app.fail('VALIDATION', 'That date is a day off. Comp leave is for a working day.');
        end if;
        perform set_config('app.audit_override', jsonb_build_object(
          'action', 'approved',
          'meta', jsonb_build_object('via', 'correction', 'reason', v_reason, 'comp', true, 'credit_days', 1.0))::text, true);
        insert into public.leave_requests (
          member_id, type, start_date, end_date, reason, state, source, decided_by, decided_at, decision_reason, credit_days)
        values (
          v_day.member_id, 'comp_leave', v_day.work_date, v_day.work_date, v_reason,
          'approved', 'owner', v_caller, now(), v_reason, 1.0)
        returning id into v_link;
        if app.comp_credit_draw(v_day.member_id, v_link, v_day.work_date, 1.0) > 0 then
          perform app.fail('VALIDATION', 'Comp leave needs an earned credit valid on that date. Grant one first from their Leave tab.');
        end if;
        perform app.comp_credit_settle(v_link, 'used');
      else
        perform set_config('app.audit_override', jsonb_build_object(
          'action', 'approved', 'meta', jsonb_build_object('via', 'correction', 'reason', v_reason))::text, true);
        insert into public.leave_requests (
          member_id, type, start_date, end_date, reason, state, source, decided_by, decided_at, decision_reason)
        values (
          v_day.member_id, v_to::text::public.leave_type, v_day.work_date, v_day.work_date, v_reason,
          'approved', 'owner', v_caller, now(), v_reason)
        returning id into v_link;
      end if;
      v_second := null;
    end if;
    if v_link is distinct from v_day.leave_request_id and not v_split then
      v_second := null;
    end if;

    v_state := 'corrected';
    perform set_config('app.audit_override', jsonb_build_object(
      'action', 'corrected',
      'meta', jsonb_build_object('status', v_to, 'reason', v_reason, 'from_status', v_day.final_status))::text, true);
    update public.attendance_days
    set state = 'corrected', final_status = v_to, decided_by = v_caller, decided_at = now(),
        decision_reason = v_reason, proposed_by_system = false,
        -- Present on a date covered by the linked approved leave counts as a day worked, exactly
        -- like an approved "I'm working today" (owner decision 2026-09-26); the leave stays.
        worked_on_leave = (v_to = 'present' and v_req.id is not null and v_req.state = 'approved'
                           and v_day.work_date between v_req.start_date and v_req.end_date),
        leave_request_id = v_link, second_leave_request_id = v_second
    where id = v_day.id;
    perform app.attendance_event(v_day.id, 'corrected', v_day.final_status, v_to, v_reason, v_caller);
  end if;

  if v_ask is not null then
    perform app.early_leave_settle(v_ask, v_state::text, v_caller, v_reason);
    -- They hear it once: the day approved with its early leave is that one message.
    if v_state = 'approved' then
      return v_state;
    end if;
  end if;

  -- WORKFLOWS §9 "Attendance decided / corrected": the member (5.1).
  perform app.notify(array[v_day.member_id], 'attendance_decided',
    format('%s: %s %s', app.notify_date(v_day.work_date),
      case v_state when 'approved' then 'approved as' else 'corrected to' end,
      case when v_split then 'Full day: ½ comp + ½ leave'
           when v_to = 'present' then 'Present' when v_to = 'leave' then 'Leave'
           when v_to = 'half_day' then 'Half day' || coalesce(' (' || half || ' off)', '')
           when v_to = 'comp_leave' then 'Comp leave' else 'Absent' end),
    v_reason, '/leave/attendance', 'attendance_days', v_day.id,
    jsonb_build_object('day_id', v_day.id, 'work_date', v_day.work_date, 'status', v_to));
  return v_state;
end;
$function$;

CREATE OR REPLACE FUNCTION public.session_bundle()
 RETURNS TABLE(not_noted integer, changes_requested integer, badge integer, to_decide integer, unread integer, pending_days integer, pending_requests integer, pending_notes integer, pending_claims integer, pending_early_leaves integer)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select tc.not_noted,
         tc.changes_requested,
         tc.badge,
         tc.to_decide,
         (select count(*) from public.notifications n where n.read_at is null)::integer,
         case when (select app.has_permission('attendance.decide')) then
           (select count(*) from public.attendance_days d where d.state = 'pending_review')::integer
         end,
         case when (select app.has_permission('attendance.decide')) then
           -- v2.0.1: a waiting split day (two halves sharing a pair_id) is one request.
           (select count(distinct coalesce(r.pair_id, r.id)) from public.leave_requests r
            where r.state = 'submitted' and r.source <> 'attendance')::integer
         end,
         case when (select app.has_permission('attendance.decide')) then
           (select count(*) from public.extra_work_notes x where x.state = 'submitted')::integer
         end,
         case when (select app.has_permission('attendance.decide'))
                and (select app.has_permission('expenses.decide')) then
           (select count(*) from public.expense_claims c where c.state = 'submitted')::integer
         end,
         case when (select app.has_permission('attendance.decide')) then
           -- v5.1.3: one whose day is over and still waits is that day's own line: counted once, there.
           (select count(*) from public.early_leave_requests e
            join public.attendance_days a on a.id = e.day_id
            where e.state in ('waiting', 'left_unanswered')
              and not (a.state = 'pending_review' and app.early_leave_over(e.id)))::integer
         else 0
         end
  from (values (1)) as one (x)
  left join lateral public.task_counts() tc on true;
$function$;

CREATE OR REPLACE FUNCTION app.decisions_waiting(p_org uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  v_owner uuid := app.org_owner_id(p_org);
  v_out jsonb;
begin
  select jsonb_build_object(
    'attendance', (
      select count(*) from public.attendance_days d join public.members m on m.id = d.member_id
      where m.org_id = p_org and d.state = 'pending_review'),
    'early_leave', (
      select count(*) from public.early_leave_requests e
      join public.attendance_days d on d.id = e.day_id join public.members m on m.id = d.member_id
      where m.org_id = p_org and e.state in ('waiting', 'left_unanswered')
        and not (d.state = 'pending_review' and app.early_leave_over(e.id))),
    'extra_work', (
      select count(*) from public.extra_work_notes n join public.members m on m.id = n.member_id
      where m.org_id = p_org and n.state = 'submitted'),
    'leave', (
      select count(*) from public.leave_requests r join public.members m on m.id = r.member_id
      where m.org_id = p_org and r.state = 'submitted' and r.source <> 'attendance'),
    'expense_claims', (
      select count(*) from public.expense_claims c join public.members m on m.id = c.member_id
      where m.org_id = p_org and c.state = 'submitted'),
    'tasks', (
      select count(*) from public.tasks t
      where t.org_id = p_org and v_owner is not null and t.archived_at is null
        and ((exists (select 1 from public.role_permissions rp
                      where rp.role = 'owner' and rp.permission = 'tasks.approve_final')
              and t.state = 'admin_approved')
          or (exists (select 1 from public.role_permissions rp
                      where rp.role = 'owner' and rp.permission = 'tasks.approve_admin')
              and t.state = 'submitted' and t.approving_admin_id = v_owner
              and not exists (select 1 from public.task_assignees a
                              where a.task_id = t.id and a.member_id = v_owner and a.removed_at is null)))))
  into v_out;
  return v_out || jsonb_build_object('total',
    (select sum(value::integer) from jsonb_each_text(v_out)));
end;
$function$;
