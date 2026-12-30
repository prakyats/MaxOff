-- v5.1.0 "Use by" (the owner, 30 Dec 2026): when the Owner grants comp leave they choose its last day, this month's or
-- next month's. DATA-MODEL §comp_leave_credits, WORKFLOWS §6. No table changes: `expires_on` was there.
--
-- Three functions are dropped and created in this one migration, so that PostgREST never sees two of one name. The released
-- app calls `comp_leave_grant` with its four names and `extra_work_note_decide` with its five, and reads two columns of
-- `comp_leave_balance`; all three go on working.

-- 0. The last day of a grant, checked in one place ------------------------------------------------------------
-- The date that was on the screen, never "next month": a window left open over midnight on a month's last day grants what
-- it showed, or says that the month has turned.
create function app.comp_last_day(p_use_by date)
returns date
language plpgsql
stable
set search_path = ''
as $$
declare
  v_today date := app.today_ist();
  v_this date := app.ist_month_end(v_today);
  v_next date := app.ist_month_end(v_this + 1);
begin
  if p_use_by is null then
    return v_this;
  end if;
  if p_use_by < v_today then
    perform app.fail('VALIDATION', format('The month has turned: %s is over. Reload and choose again.', app.notify_date(p_use_by)));
  end if;
  if p_use_by not in (v_this, v_next) then
    perform app.fail('VALIDATION', format('Comp leave can be used by %s or %s. Reload and choose again.',
      app.notify_date(v_this), app.notify_date(v_next)));
  end if;
  return p_use_by;
end;
$$;
revoke all on function app.comp_last_day(date) from public, anon;
grant execute on function app.comp_last_day(date) to authenticated, service_role;
comment on function app.comp_last_day(date) is
  'Internal (v5.1.0). The last day of a comp leave credit being granted: the one asked for when it is the last day of this IST '
  'month or of the next one (VALIDATION otherwise), this month''s without one. For comp_leave_grant and extra_work_note_decide.';

-- 1. The grant, with the last day ------------------------------------------------------------------
-- The body of 20260930050132_notifications_core with `use_by`: a date, or none for this month's end as before.
drop function public.comp_leave_grant(uuid, numeric, text, uuid);
CREATE FUNCTION public.comp_leave_grant(member_id uuid, days numeric, note text DEFAULT NULL::text, request_key uuid DEFAULT NULL::uuid, use_by date DEFAULT NULL::date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_caller uuid;
  v_org uuid;
  v_note text := app.clean_reason(note);
  v_today date := app.today_ist();
  v_end date;
  v_id uuid;
  v_prior public.comp_leave_credits;
begin
  select r.caller_id, r.org_id into v_caller, v_org from app.attendance_require_decider() r;
  if days is null or days not in (0.5, 1.0) then
    perform app.fail('VALIDATION', 'Grant half a day or one day.');
  end if;
  if not exists (
    select 1 from public.members m
    where m.id = comp_leave_grant.member_id and m.org_id = v_org and m.status = 'active'
      and m.engagement = 'permanent'
      and exists (select 1 from public.role_permissions rp where rp.role = m.role and rp.permission = 'attendance.self')) then
    perform app.fail('NOT_FOUND', 'Comp leave is granted to an active Admin or Crew employee.');
  end if;
  perform pg_advisory_xact_lock(hashtext('leave:' || comp_leave_grant.member_id::text));

  -- A double tap (or a retried request) with the same key is the same grant.
  if request_key is not null then
    select c.* into v_prior from public.comp_leave_credits c
    where c.member_id = comp_leave_grant.member_id and c.request_key = comp_leave_grant.request_key;
    if v_prior.id is not null then
      if v_prior.days <> days then
        perform app.fail('CONFLICT', 'This grant was already made with a different amount. Reload and check.');
      end if;
      -- Without a date it is the last day of the month it was granted in.
      if v_prior.expires_on <> coalesce(use_by, app.ist_month_end(v_prior.granted_on)) then
        perform app.fail('CONFLICT', 'This grant was already made with a different last day. Reload and check.');
      end if;
      return v_prior.id;
    end if;
  end if;

  v_end := app.comp_last_day(use_by);
  perform set_config('app.audit_override', jsonb_build_object(
    'action', 'granted', 'meta', jsonb_build_object('days', days, 'standalone', true))::text, true);
  insert into public.comp_leave_credits (member_id, days, granted_by, granted_on, expires_on, note, request_key)
  values (comp_leave_grant.member_id, days, v_caller, v_today, v_end, v_note, request_key)
  returning id into v_id;
  -- WORKFLOWS §9 "comp leave granted standalone": the member (5.1); once per grant (the same key
  -- returned above).
  perform app.notify(array[comp_leave_grant.member_id], 'comp_leave_granted',
    format('Comp leave granted: %s · use by %s',
      case when days = 0.5 then '½ day' else '1 day' end, app.notify_date(v_end)),
    v_note, '/leave', 'comp_leave_credits', v_id, jsonb_build_object('credit_id', v_id));
  return v_id;
end;
$function$;

revoke all on function public.comp_leave_grant(uuid, numeric, text, uuid, date) from public, anon;
grant execute on function public.comp_leave_grant(uuid, numeric, text, uuid, date) to authenticated, service_role;
comment on function public.comp_leave_grant(uuid, numeric, text, uuid, date) is
  'attendance.decide. A standalone comp leave grant (PRODUCT §4.3a, decision 14): half a day or one day to an active permanent '
  'member who marks attendance (never a freelancer, 4A), with an optional note the member sees. v5.1.0: use_by is its last day, '
  'the last day of this IST month (also when none is given) or of the next one, nothing else (VALIDATION). Idempotent on '
  'request_key (3b review): the same key returns the first credit (CONFLICT when the amount or the last day differs). Audit '
  'action: granted. 5.1: notifies the member (comp_leave_granted) through app.notify(), once per grant.';

-- 2. The same for an extra work note's grant ---------------------------------------------------------------------
-- The body of 20260930050132_notifications_core with `use_by` (the owner, 30 Dec 2026: "Yes, build both").
drop function public.extra_work_note_decide(uuid, text, numeric, boolean, text);
CREATE FUNCTION public.extra_work_note_decide(note_id uuid, decision text, days numeric DEFAULT NULL::numeric, mark_day_worked boolean DEFAULT false, note text DEFAULT NULL::text, use_by date DEFAULT NULL::date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_caller uuid;
  v_org uuid;
  v_owner_note text := app.clean_reason(note);
  v_note public.extra_work_notes;
  v_member uuid;
  v_credit uuid;
  v_end date;
  v_day public.attendance_days;
  v_today date := app.today_ist();
begin
  select r.caller_id, r.org_id into v_caller, v_org from app.attendance_require_decider() r;

  if decision is null or decision not in ('grant', 'no_comp_leave') then
    perform app.fail('VALIDATION', 'The decision is grant or no_comp_leave.');
  end if;
  if decision = 'grant' and (days is null or days not in (0.5, 1.0)) then
    perform app.fail('VALIDATION', 'Grant half a day or one day.');
  end if;
  if decision = 'no_comp_leave' and use_by is not null then
    perform app.fail('VALIDATION', 'A last day is only for comp leave that is granted.');
  end if;

  -- Whose note (no lock), then that person's leave: lock (the day may be written), then the row.
  select n.member_id into v_member
  from public.extra_work_notes n
  join public.members m on m.id = n.member_id and m.org_id = v_org
  where n.id = extra_work_note_decide.note_id;
  if v_member is null then
    perform app.fail('NOT_FOUND', 'This note does not exist.');
  end if;
  perform pg_advisory_xact_lock(hashtext('leave:' || v_member::text));

  select n.* into v_note from public.extra_work_notes n where n.id = extra_work_note_decide.note_id for update;
  if v_note.state <> 'submitted' then
    perform app.fail('INVALID_STATE', 'This note has already been reviewed.');
  end if;
  if coalesce(mark_day_worked, false) and v_note.kind <> 'day_off' then
    perform app.fail('VALIDATION', 'Only a day off can be marked as worked.');
  end if;

  if decision = 'grant' then
    v_end := app.comp_last_day(use_by);
    perform set_config('app.audit_override', jsonb_build_object(
      'action', 'granted', 'meta', jsonb_build_object('note_id', v_note.id, 'days', days))::text, true);
    insert into public.comp_leave_credits (member_id, days, granted_by, granted_on, expires_on, note, note_id)
    values (v_member, days, v_caller, v_today, v_end, v_owner_note, v_note.id)
    returning id into v_credit;
  end if;

  if coalesce(mark_day_worked, false) then
    select d.* into v_day
    from public.attendance_days d
    where d.member_id = v_member and d.work_date = v_note.work_date
    for update;
    if v_day.id is null then
      perform set_config('app.audit_override', jsonb_build_object(
        'action', 'corrected', 'meta', jsonb_build_object('via', 'extra_work_note', 'note_id', v_note.id,
                                                          'status', 'present', 'reason', 'worked on a day off'))::text, true);
      insert into public.attendance_days (
        member_id, work_date, is_day_off, state, final_status, decided_by, decided_at, decision_reason)
      values (v_member, v_note.work_date, true, 'corrected', 'present', v_caller, now(), 'worked on a day off')
      returning * into v_day;
      perform app.attendance_event(v_day.id, 'corrected', null, 'present', 'worked on a day off', v_caller);
    elsif not (v_day.state in ('approved', 'corrected') and v_day.final_status = 'present') then
      -- Whatever the day had (a 2.x sign-in with no choice, or a choice still waiting), the Owner
      -- says the day was worked; the leave request behind it, if any, is not touched.
      perform set_config('app.audit_override', jsonb_build_object(
        'action', 'corrected', 'meta', jsonb_build_object('via', 'extra_work_note', 'note_id', v_note.id,
                                                          'status', 'present', 'reason', 'worked on a day off',
                                                          'from_status', v_day.final_status))::text, true);
      update public.attendance_days
      set state = 'corrected', final_status = 'present', decided_by = v_caller, decided_at = now(),
          decision_reason = 'worked on a day off', proposed_by_system = false
      where id = v_day.id;
      perform app.attendance_event(v_day.id, 'corrected', v_day.final_status, 'present', 'worked on a day off', v_caller);
    end if;
  end if;

  perform set_config('app.audit_override', jsonb_build_object(
    'action', 'reviewed',
    'meta', jsonb_build_object('decision', decision, 'days', days, 'credit_id', v_credit,
                               'day_marked_worked', coalesce(mark_day_worked, false)))::text, true);
  update public.extra_work_notes
  set state = 'reviewed',
      decision = case when extra_work_note_decide.decision = 'grant' then 'granted' else 'no_comp_leave' end,
      day_marked_worked = coalesce(mark_day_worked, false), decided_by = v_caller, decided_at = now()
  where id = v_note.id;

  -- WORKFLOWS §9 "Extra work note decided": the member (5.1). Comp-leave days may appear in the
  -- person's own row (decision 24).
  perform app.notify(array[v_member], 'extra_work_decided',
    case when decision = 'grant'
         then format('Comp leave granted: %s · use by %s',
                     case when days = 0.5 then '½ day' else '1 day' end,
                     app.notify_date(v_end))
         else 'Your extra work note was reviewed' end,
    format('%s, %s%s', app.notify_date(v_note.work_date),
      case when v_note.kind = 'overtime' then 'overtime' else 'a day off worked' end,
      case when v_owner_note is null then '' else ' · ' || v_owner_note end),
    '/leave/extra-work', 'extra_work_notes', v_note.id,
    jsonb_build_object('note_id', v_note.id, 'decision', decision, 'credit_id', v_credit));

  return v_credit;
end;
$function$;

revoke all on function public.extra_work_note_decide(uuid, text, numeric, boolean, text, date) from public, anon;
grant execute on function public.extra_work_note_decide(uuid, text, numeric, boolean, text, date) to authenticated, service_role;
comment on function public.extra_work_note_decide(uuid, text, numeric, boolean, text, date) is
  'attendance.decide, a submitted note only. grant (days 0.5 | 1.0) creates a comp leave credit linked to the note, with the '
  'Owner''s optional note; v5.1.0: use_by is its last day, the last day of this IST month (also when none is given) or of the '
  'next one (VALIDATION otherwise, and with no_comp_leave). no_comp_leave reviews it with nothing ("Reviewed by the Owner"). '
  'mark_day_worked, for a day-off note only, records the attendance day as Present on a day off (created, or corrected when it '
  'did not already count as worked; reason "worked on a day off"; any leave request stays). Takes the member''s leave: lock '
  'first. Audit: reviewed (+ granted, corrected). Returns the credit id or null. 5.1: notifies the member (extra_work_decided; '
  'the comp-leave days may appear in their own row, decision 24) through app.notify().';

-- 3. The balance says each last day ----------------------------------------------------------------
-- `use_by` stays the latest one; `parts` has the free days of each last day, the first to end first. `own_comp_leave()`
-- hands the whole row on, so it carries them too.
drop function public.comp_leave_balance(uuid);
CREATE FUNCTION public.comp_leave_balance(member_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(available_days numeric, use_by date, parts jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  v_caller uuid;
  v_target uuid;
  v_today date := app.today_ist();
begin
  select m.id into v_caller from app.current_member() m;
  if v_caller is null then
    perform app.fail('UNAUTHENTICATED', 'Your account is not active.');
  end if;
  v_target := coalesce(comp_leave_balance.member_id, v_caller);
  if v_target <> v_caller and not app.has_permission('attendance.view_all') then
    perform app.fail('FORBIDDEN', 'Only the Owner sees another member''s comp leave.');
  end if;

  return query
  select coalesce(sum(e.days), 0)::numeric, max(e.expires_on),
         coalesce(jsonb_agg(jsonb_build_object('days', e.days, 'use_by', e.expires_on) order by e.expires_on), '[]'::jsonb)
  from (
    select c.expires_on, sum(c.days - c.used_days - c.reserved_days) as days
    from public.comp_leave_credits c
    where c.member_id = v_target and c.revoked_at is null and c.expires_on >= v_today
      and c.days - c.used_days - c.reserved_days > 0
    group by c.expires_on
  ) e;
end;
$function$;

revoke all on function public.comp_leave_balance(uuid) from public, anon;
grant execute on function public.comp_leave_balance(uuid) to authenticated, service_role;
comment on function public.comp_leave_balance(uuid) is
  'The free comp leave days of the caller (or, with attendance.view_all, of anyone) over unrevoked credits whose last day has '
  'not passed, and the latest such last day (use_by). v5.1.0: parts has the free days of each last day, '
  '[{"days", "use_by"}], the first to end first. Read only.';

-- 4. The credit that ends first is used first ------------------------------------------------------
-- Then the oldest, as before: with one shared last day nothing changes. Both places that draw a credit.
CREATE OR REPLACE FUNCTION app.comp_credit_draw(p_member uuid, p_request_id uuid, p_on date, p_days numeric)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_left numeric := p_days;
  v_credit public.comp_leave_credits;
  v_take numeric;
begin
  -- The credit that ends first, then the oldest (v5.1.0); the date counts, not the decision: only credits still valid on
  -- p_on can cover it.
  for v_credit in
    select c.* from public.comp_leave_credits c
    where c.member_id = p_member and c.revoked_at is null and c.expires_on >= p_on
      and c.days - c.used_days - c.reserved_days > 0
    order by c.expires_on, c.granted_at, c.id
    for update
  loop
    exit when v_left <= 0;
    v_take := least(v_credit.days - v_credit.used_days - v_credit.reserved_days, v_left);
    perform set_config('app.audit_override', jsonb_build_object(
      'action', 'reserved', 'meta', jsonb_build_object('leave_request_id', p_request_id, 'days', v_take))::text, true);
    update public.comp_leave_credits set reserved_days = reserved_days + v_take where id = v_credit.id;
    perform set_config('app.audit_override', jsonb_build_object('action', 'reserved')::text, true);
    insert into public.comp_leave_credit_uses (credit_id, leave_request_id, days, state)
    values (v_credit.id, p_request_id, v_take, 'reserved');
    v_left := v_left - v_take;
  end loop;
  return v_left;
end;
$function$;

CREATE OR REPLACE FUNCTION public.leave_submit_comp(start_date date, half_day boolean DEFAULT false, reason text DEFAULT NULL::text, half text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_caller uuid;
  v_org uuid;
  v_reason text := app.clean_reason(reason);
  v_type public.leave_type := case when coalesce(half_day, false) then 'half_day' else 'comp_leave' end;
  v_needed numeric := case when coalesce(half_day, false) then 0.5 else 1.0 end;
  v_left numeric;
  v_credit public.comp_leave_credits;
  v_take numeric;
  v_id uuid;
  v_req public.leave_requests;
  v_clash public.leave_requests;
begin
  select r.caller_id, r.org_id into v_caller, v_org from app.attendance_require_self() r;
  perform app.leave_validate(v_type, start_date, start_date, app.today_ist());
  perform app.leave_half_check(v_type, half);
  -- 3b review: a weekly day off or a holiday is already off; a credit spent on it would be lost.
  if app.is_working_day(start_date) is false then
    perform app.fail('VALIDATION', 'That date is a day off. Comp leave is for a working day.');
  end if;
  perform pg_advisory_xact_lock(hashtext('leave:' || v_caller::text));
  -- v2.0.1: a comp half sits beside the other half of that date (comp or ordinary leave).
  v_clash := app.leave_conflict(v_caller, start_date, start_date, v_type, half, null, false);
  if v_clash.id is not null then
    perform app.fail('CONFLICT', coalesce(app.leave_conflict_message(v_clash, v_type, half),
      'You already have a request for this date. Request a change to it instead.'));
  end if;

  -- The date counts, not the decision: only credits still valid on that date can cover it.
  select coalesce(sum(c.days - c.used_days - c.reserved_days), 0) into v_left
  from public.comp_leave_credits c
  where c.member_id = v_caller and c.revoked_at is null and c.expires_on >= start_date;
  if v_left < v_needed then
    perform app.fail('VALIDATION', 'You don''t have enough comp leave for that date.');
  end if;

  perform set_config('app.audit_override', jsonb_build_object(
    'action', 'submitted', 'meta', jsonb_build_object('source', 'form', 'comp', true, 'credit_days', v_needed))::text, true);
  insert into public.leave_requests (member_id, type, start_date, end_date, reason, state, source, credit_days, half)
  values (v_caller, v_type, start_date, start_date, v_reason, 'submitted', 'form', v_needed, half)
  returning * into v_req;
  v_id := v_req.id;

  -- The credit that ends first, then the oldest (v5.1.0).
  v_left := v_needed;
  for v_credit in
    select c.* from public.comp_leave_credits c
    where c.member_id = v_caller and c.revoked_at is null and c.expires_on >= start_date
      and c.days - c.used_days - c.reserved_days > 0
    order by c.expires_on, c.granted_at, c.id
    for update
  loop
    exit when v_left <= 0;
    v_take := least(v_credit.days - v_credit.used_days - v_credit.reserved_days, v_left);
    perform set_config('app.audit_override', jsonb_build_object(
      'action', 'reserved', 'meta', jsonb_build_object('leave_request_id', v_id, 'days', v_take))::text, true);
    update public.comp_leave_credits set reserved_days = reserved_days + v_take where id = v_credit.id;
    perform set_config('app.audit_override', jsonb_build_object('action', 'reserved')::text, true);
    insert into public.comp_leave_credit_uses (credit_id, leave_request_id, days, state)
    values (v_credit.id, v_id, v_take, 'reserved');
    v_left := v_left - v_take;
  end loop;
  -- The sum above is read before the credits are locked: a credit revoked in between is skipped
  -- by the loop, and the request must not stand on nothing.
  if v_left > 0 then
    perform app.fail('VALIDATION', 'You don''t have enough comp leave for that date.');
  end if;

  -- WORKFLOWS §9 "Leave requested": the Owner (5.1). The comp label is the person's own kind of
  -- leave, never an amount (decision 24).
  perform app.notify_leave_owner(v_req, v_org, 'request');
  return v_id;
end;
$function$;
comment on function app.comp_credit_draw(uuid, uuid, date, numeric) is
  'Internal (3c review). Reserves p_days of the member''s free comp leave credits valid on p_on (unrevoked, expires_on >= p_on) '
  'for the request, the one that ends first and then the oldest (v5.1.0): reserved_days on each credit, one '
  'comp_leave_credit_uses row (reserved) per credit drawn, audit reserved. Returns the days left undrawn: the caller refuses '
  'the request when it is above zero. The caller holds the member''s leave: lock; credit rows are locked here, after the day '
  'and request rows.';
comment on function public.leave_submit_comp(date, boolean, text, text) is
  'attendance.self. Comp leave for a working day from the member''s credits, the one that ends first and then the oldest '
  '(reserved; v5.1.0). v1.9 W0: half (morning | afternoon) with half_day.';
comment on table public.comp_leave_credits is
  'A comp leave credit the Owner granted (PRODUCT §4.3a, 3b.2): ½ or 1 day, from an extra-work note (note_id) or standalone. '
  'expires_on is its last day: the end of the IST month it was granted in or, where the Owner chose it, of the next month (v5.1.0). '
  'Status is derived: revoked_at -> revoked; used_days = days -> used; expires_on < today -> expired; reserved_days > 0 with '
  'nothing free -> reserved; else available (days - used - reserved free). Every write is a transition function.';
