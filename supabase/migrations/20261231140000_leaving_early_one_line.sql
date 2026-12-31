-- v5.1.3 "Leaving early on one line" (owner, 31 Dec 2026: "what's the point in still keeping it in approvals when
-- the day is already done for stay and approve?"; WORKFLOWS §1 "Once the day is over").
--
-- An ask to leave early waits for an answer only until that person's day ends. From then on it is a fact of
-- that day, on one line in Attendance that says "Leaving early", and one decision there settles both. It is
-- only ever settled from a place that shows it: attendance_decide() is as it was and never touches an ask.
--
--   app.early_leave_over(request)          whether its day is over: an earlier IST date, or today at or past the
--                                          person's end time as it is now (a shoot, Stay until), or they left
--                                          without an answer
--   public.early_leave_over(row)           the same as a computed column, for the lists
--   public.early_leave_settle(...)         the line's Approve and Correct…: the ask, and its day if that waits
--   early_leave_decide()                   Stay is refused once the day is over; the message says what is so then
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

create or replace function public.early_leave_decide(
  request_id uuid, decision text, status public.day_status default null, reason text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid;
  v_org uuid;
  v_member uuid;
  v_req public.early_leave_requests;
  v_day public.attendance_days;
  v_role public.member_role;
  v_reason text := app.clean_reason(reason);
  v_hours record;
  v_title text;
  v_body text;
  v_state text;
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

  if decision = 'approve' and v_req.state = 'waiting' then
    -- Approve ends the day at the time they asked: the real tap, whenever the Owner answers.
    if v_day.ended_at is null then
      perform set_config('app.audit_override', jsonb_build_object(
        'action', 'ended', 'meta', jsonb_build_object('early_leave_request_id', v_req.id))::text, true);
      update public.attendance_days set ended_at = v_req.requested_at, end_not_recorded = false where id = v_day.id;
      perform app.attendance_event(v_day.id, 'ended', null, null, 'Left early, approved', v_caller);
    end if;
    v_state := 'approved';
    -- v5.1.3: nobody can leave any more once the day is over. An end recorded since is the one it says.
    v_title := case when app.early_leave_over(v_req.id) then 'Your early leave was approved'
                    else 'You can leave: early leave approved' end;
    v_body := format('Your day ended at %s.', app.ist_time(coalesce(v_day.ended_at, v_req.requested_at)));
  elsif decision = 'approve' and v_req.state = 'left_unanswered' then
    v_state := 'approved';
    v_title := 'Your early leave was approved';
    v_body := format('You left at %s.', app.ist_time(v_req.left_at));
  elsif decision = 'stay' and v_req.state = 'waiting' then
    -- v5.1.3: nobody can stay on a day that is over (a page left open).
    if app.early_leave_over(v_req.id) then
      perform app.fail('INVALID_STATE', 'Their day is already over. Approve it or correct the day.');
    end if;
    select h.* into v_hours from app.attendance_hours(v_member, v_day.work_date) h;
    v_state := 'stay';
    v_title := format('Please stay until %s', app.ist_time(v_hours.end_at));
    v_body := coalesce(v_reason, 'You''ll be reminded at your end time.');
  elsif decision = 'correct' and v_req.state = 'left_unanswered' then
    if status is null or v_reason is null then
      perform app.fail('VALIDATION', 'Choose what the day should be and give a reason.');
    end if;
    -- A correction beside the original (invariant 7): the day's start and end stay as tapped.
    perform public.attendance_decide(v_day.id, 'correct', status, v_reason);
    v_state := 'corrected';
  else
    perform app.fail('INVALID_STATE', case v_req.state
      when 'waiting' then 'Approve or ask them to stay.'
      when 'left_unanswered' then 'Approve it or correct the day.'
      else 'This request has already been answered.' end);
  end if;

  perform set_config('app.audit_override', jsonb_build_object('action', v_state)::text, true);
  update public.early_leave_requests
  set state = v_state, decided_by = v_caller, decided_at = app.now(), decision_reason = v_reason
  where id = v_req.id;

  -- WORKFLOWS §9: the person, never email (a correction is attendance_decide's own row).
  if v_title is not null then
    perform app.notify(array[v_member], 'early_leave_decided', v_title, v_body,
      case when v_role = 'admin' then '/today' else '/my-day' end,
      'early_leave_requests', v_req.id, jsonb_build_object('request_id', v_req.id, 'decision', v_state), v_caller);
  end if;
  return v_state;
end;
$$;

create function public.early_leave_settle(
  request_id uuid, decision text, status public.day_status default null, reason text default null,
  half text default null, comp_half text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid;
  v_org uuid;
  v_member uuid;
  v_req public.early_leave_requests;
  v_day public.attendance_days;
  v_reason text := app.clean_reason(reason);
  v_told uuid[];
begin
  select r.caller_id, r.org_id into v_caller, v_org from app.attendance_require_decider() r;
  if decision is null or decision not in ('approve', 'correct') then
    perform app.fail('VALIDATION', 'The decision is approve or correct.');
  end if;
  select e.member_id into v_member from public.early_leave_requests e
  where e.id = early_leave_settle.request_id and e.org_id = v_org;
  if v_member is null then
    perform app.fail('NOT_FOUND', 'That request doesn''t exist.');
  end if;
  -- The leave: lock first, like every writer of a member's days (DATA-MODEL §3).
  perform pg_advisory_xact_lock(hashtext('leave:' || v_member::text));
  select e.* into v_req from public.early_leave_requests e where e.id = early_leave_settle.request_id for update;
  select d.* into v_day from public.attendance_days d where d.id = v_req.day_id for update;
  if v_req.state not in ('waiting', 'left_unanswered') then
    perform app.fail('INVALID_STATE', 'This request has already been answered.');
  end if;
  if not app.early_leave_over(v_req.id) then
    perform app.fail('INVALID_STATE', 'Their day isn''t over yet. Approve it or ask them to stay.');
  end if;

  if decision = 'approve' then
    if v_day.state = 'pending_review' then
      v_told := array(select n.id from public.notifications n
                      where n.entity = 'attendance_days' and n.entity_id = v_day.id);
      perform public.attendance_decide(v_day.id, 'approve');
      -- They hear it once, and the ask's own message says more. The day's, written a moment ago in this very
      -- transaction, was never anybody's to read: it goes, with its push that was never sent.
      delete from public.notifications n
      where n.entity = 'attendance_days' and n.entity_id = v_day.id and n.kind = 'attendance_decided'
        and n.id <> all (v_told);
    end if;
    -- The ask alone, as ever: the day's end when none is recorded, its event, the audit and the message.
    return public.early_leave_decide(v_req.id, 'approve');
  end if;

  if status is null or v_reason is null then
    perform app.fail('VALIDATION', 'Choose what the day should be and give a reason.');
  end if;
  -- A correction beside the original (invariant 7), with its own message: start and end stay as tapped.
  perform public.attendance_decide(v_day.id, 'correct', status, v_reason, half, comp_half);
  perform set_config('app.audit_override', jsonb_build_object('action', 'corrected')::text, true);
  update public.early_leave_requests
  set state = 'corrected', decided_by = v_caller, decided_at = app.now(), decision_reason = v_reason
  where id = v_req.id;
  return 'corrected';
end;
$$;
comment on function public.early_leave_settle(uuid, text, public.day_status, text, text, text) is
  'v5.1.3, attendance.decide: an ask to leave early nobody answered, once its day is over, from the line that shows it. '
  'approve: the day too if it waits, ended when they asked if no end is recorded; correct: the day beside its original. '
  'One transaction, one audit row each, one message. Refused while the day lasts, and once answered.';
revoke all on function public.early_leave_settle(uuid, text, public.day_status, text, text, text) from public, anon;
grant execute on function public.early_leave_settle(uuid, text, public.day_status, text, text, text) to authenticated, service_role;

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
