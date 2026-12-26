-- "When somebody leaves": the leaving list in the Owner's Deactivate window (owner 26 Dec 2026:
-- "Yes, build it so"; WORKFLOWS §1a, PERMISSIONS §2, DATA-MODEL).
--
--   1. member_leaving(member_id): what is open for a person, read once as the window opens. Counts
--      only: no amount leaves the database (CLAUDE.md invariant 2).
--   2. member_leave(...): moves the clients, the freelancers and the open tasks and deactivates, in
--      one transaction. Anything refused, or a list that changed meanwhile, moves nothing.
--   3. app.leaving_busy(): who can't well take a shoot, the one rule behind what the window says and what
--      member_leave records (bookings and approved leave as for every other assignment: domain/warnings.ts, member_availability;
--      leave only asked for is not said here).
--   4. report_people_v2: the median "First handed in" leaves out a hand-in older than the task's
--      assignment to its owner (a task moved after it was handed in), so no time is negative. Re-created
--      from 20261225201000 with that one condition added.
--   5. task_reopen and task_submit_done: a checking Admin who has left checks nothing; the work goes
--      to the Owner, as member_deactivate already does for open tasks. Both are re-created from
--      their last definition (20260930050132; 20261225201000) with that one block added.
--
-- Expand-only: four new functions, one new notification kind, three functions replaced with the same
-- signature and grants. member_deactivate stays as it is, for the build before this one.

insert into public.notification_kinds (kind, actionable, always_email, description) values
  ('tasks_handed_over', false, false, 'Tasks of somebody who left were handed to you, or several you are on have a new lead (one row, however many)');

-- 1. Who may check a task ---------------------------------------------------------------------------
create function app.is_active_admin(p_member_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.members m
                 where m.id = p_member_id and m.role = 'admin' and m.status = 'active');
$$;
revoke all on function app.is_active_admin(uuid) from public, anon, authenticated;
grant execute on function app.is_active_admin(uuid) to service_role;
comment on function app.is_active_admin(uuid) is
  'Internal (leaving list): true while this person is an active Admin, so may be a task''s checker.';

-- For each shoot or meeting a person would leave behind that isn't over: who is booked at that time (an
-- event without an end lasts an hour, one without a time the whole day) or off that day, a half day
-- said as one. One row for each booking.
create function app.leaving_busy(p_org uuid, p_member_id uuid)
returns table (task_id uuid, busy_id uuid, event_date date, leave text, start_at timestamptz, end_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  with events as (
    select t.id, a.member_id, t.event_date as day, t.event_start_at as starts,
           coalesce(t.event_end_at, t.event_start_at + interval '1 hour') as ends
    from public.tasks t
    join public.task_assignees a on a.task_id = t.id and a.removed_at is null
    where t.org_id = p_org and t.event_date is not null and t.state not in ('completed', 'cancelled')
  ),
  theirs as (
    select e.* from events e
    where e.member_id = p_member_id and coalesce(e.ends, app.ist_day_start(e.day + 1)) > app.now()
  )
  select e.id, o.member_id, e.day, null::text, o.starts, o.ends
  from theirs e
  join events o on o.day = e.day and o.id <> e.id and o.member_id <> p_member_id
    and (o.starts is null or e.starts is null or (o.starts < e.ends and e.starts < o.ends))
  union all
  select e.id, m.id, e.day, (app.leave_covering(m.id, e.day)).type::text, null, null
  from theirs e
  join public.members m on m.org_id = p_org and m.status = 'active' and m.id <> p_member_id
  where (app.leave_covering(m.id, e.day)).id is not null;
$$;
revoke all on function app.leaving_busy(uuid, uuid) from public, anon, authenticated;
grant execute on function app.leaving_busy(uuid, uuid) to service_role;
comment on function app.leaving_busy(uuid, uuid) is
  'Internal (leaving list): for each coming shoot or meeting this person is on, who is booked at its time '
  '(leave null) or off that day (leave, half_day, comp_leave). Read by member_leaving, recorded by member_leave.';

-- 2. What is open for a person ----------------------------------------------------------------------
create function public.member_leaving(member_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_who public.members;
  v_today date := app.today_ist();
  v_day public.attendance_days;
  v_state text;
begin
  select r.org_id into v_org from app.require_team_manager() r;
  select m.* into v_who from public.members m where m.id = member_leaving.member_id and m.org_id = v_org;
  if v_who.id is null then
    perform app.fail('NOT_FOUND', 'This person is not on the team.');
  end if;

  -- Today, in the words of what deactivating now does to it: started and not ended (the night job
  -- marks it without an end time), or no record at all (`app.absent_check` reads active people only,
  -- so neither a leave day nor an absence is written). The same people and days as that job's.
  select d.* into v_day from public.attendance_days d where d.member_id = v_who.id and d.work_date = v_today;
  if v_day.started_at is null then
    -- After midnight they may still end yesterday's day, until the cutoff: that one is open then.
    select d.* into v_day from public.attendance_days d
    where d.member_id = v_who.id and d.work_date = v_today - 1 and d.started_at is not null and d.ended_at is null
      and app.end_day_late_allowed(app.now(), app.end_day_cutoff(v_org));
    if v_day.id is null then
      select d.* into v_day from public.attendance_days d where d.member_id = v_who.id and d.work_date = v_today;
    end if;
  end if;
  if v_day.started_at is not null then
    v_state := case when v_day.ended_at is null then 'started' end;
  elsif v_who.status = 'active' and v_who.engagement = 'permanent'
        and (v_day.id is null or (v_day.state = 'awaiting_choice' and not v_day.is_day_off))
        and coalesce(app.is_working_day(v_today), false)
        and app.to_ist_date(v_who.joined_at) < v_today
        and exists (select 1 from public.role_permissions rp
                    where rp.role = v_who.role and rp.permission = 'attendance.self') then
    v_state := case when (app.leave_covering(v_who.id, v_today)).type in ('leave', 'comp_leave') then 'leave' else 'not_started' end;
  end if;

  return jsonb_build_object(
    'tasks', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', t.id, 'title', t.title, 'due_at', t.due_at, 'event_date', t.event_date,
        'event_start_at', t.event_start_at, 'event_end_at', t.event_end_at,
        'client_id', t.client_id, 'client', c.name,
        'handed_in', t.state in ('submitted', 'admin_approved'), 'held', t.held_at is not null,
        -- Whoever takes the person's place leads the task, unless somebody still here already does.
        'leads', t.primary_owner_id = v_who.id or p.status = 'deactivated',
        -- Who else is on it and still here: whoever leads it first, then in the order they joined.
        'others', (select coalesce(jsonb_agg(o.member_id order by o.is_primary desc, o.assigned_at, m.full_name), '[]'::jsonb)
                   from public.task_assignees o join public.members m on m.id = o.member_id and m.status = 'active'
                   where o.task_id = t.id and o.removed_at is null and o.member_id <> v_who.id)
        ) order by t.due_at, t.id), '[]'::jsonb)
      from public.tasks t
      join public.task_assignees a on a.task_id = t.id and a.member_id = v_who.id and a.removed_at is null
      join public.members p on p.id = t.primary_owner_id
      left join public.clients c on c.id = t.client_id
      where t.org_id = v_org and t.state not in ('completed', 'cancelled')),
    'people', (
      select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.full_name, 'owner', m.role = 'owner')
        order by m.role = 'owner' desc, m.full_name, m.id), '[]'::jsonb)
      from public.members m where m.org_id = v_org and m.status = 'active' and m.id <> v_who.id),
    'busy', (
      select coalesce(jsonb_agg(jsonb_build_object('task_id', b.task_id, 'member_id', b.busy_id, 'leave', b.leave,
               'start_at', b.start_at, 'end_at', b.end_at) order by b.task_id, b.busy_id, b.leave nulls first, b.start_at nulls first), '[]'::jsonb)
      from app.leaving_busy(v_org, v_who.id) b),
    -- Their own tasks are not among the ones they check for others.
    'checks', (select count(*) from public.tasks t
               where t.org_id = v_org and t.approving_admin_id = v_who.id and t.state not in ('completed', 'cancelled')
                 and not app.is_task_assignee(t.id, v_who.id)),
    'days', (select count(*) from public.attendance_days d where d.member_id = v_who.id and d.state = 'pending_review'),
    'days_from', (select min(d.work_date) from public.attendance_days d where d.member_id = v_who.id and d.state = 'pending_review'),
    -- A split day is two rows and one request (pair_id), as Approvals counts it.
    'leave_requests', (select count(distinct coalesce(l.pair_id, l.id)) from public.leave_requests l
                       where l.member_id = v_who.id and l.state = 'submitted' and l.source <> 'attendance'),
    -- Asks to leave early, as Approvals has them: waiting now, and left early without an answer.
    'leaving_early', (select count(*) from public.early_leave_requests e where e.member_id = v_who.id and e.state = 'waiting'),
    'left_early', (select count(*) from public.early_leave_requests e where e.member_id = v_who.id and e.state = 'left_unanswered'),
    'notes', (select count(*) from public.extra_work_notes n where n.member_id = v_who.id and n.state = 'submitted'),
    'claims', (select count(*) from public.expense_claims e where e.member_id = v_who.id and e.state = 'submitted'),
    'claims_to_pay', (select count(*) from public.expense_claims e where e.member_id = v_who.id and e.state = 'approved'),
    'comp_leave', (
      select coalesce(jsonb_agg(jsonb_build_object('days', g.days, 'use_by', g.expires_on) order by g.expires_on), '[]'::jsonb)
      from (select k.expires_on, sum(k.days - k.used_days - k.reserved_days) as days
            from public.comp_leave_credits k
            where k.member_id = v_who.id and k.revoked_at is null and k.expires_on >= v_today
            group by k.expires_on) g
      where g.days > 0),
    'leave_ahead', (
      select coalesce(jsonb_agg(jsonb_build_object('from', greatest(g.starts, v_today + 1), 'to', g.ends) order by g.starts, g.ends), '[]'::jsonb)
      from (select distinct min(l.start_date) as starts, max(l.end_date) as ends from public.leave_requests l
            where l.member_id = v_who.id and l.state = 'approved' and not l.requests_cancellation and l.end_date > v_today
            group by coalesce(l.pair_id, l.id)) g),
    'today', v_state,
    'started_at', case when v_state = 'started' then v_day.started_at end);
end;
$$;
revoke all on function public.member_leaving(uuid) from public, anon;
grant execute on function public.member_leaving(uuid) to authenticated, service_role;
comment on function public.member_leaving(uuid) is
  'team.manage (the Owner). What is open for a person, read once as the Deactivate window opens: their '
  'open tasks (handed in and on hold too), who may take them and who is busy or on leave at a shoot''s time, '
  'how many tasks they check, how many days, leave requests, extra work notes and claims wait, unused comp '
  'leave, approved leave ahead, and today''s day. Counts only, never an amount.';

-- 3. Leaving, in one step ---------------------------------------------------------------------------
create function public.member_leave(
  member_id uuid, reason text default null, client_moves jsonb default '[]'::jsonb,
  freelancer_moves jsonb default '[]'::jsonb, task_moves jsonb default '[]'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid;
  v_org uuid;
  v_who public.members;
  v_move record;
  v_task public.tasks;
  v_row public.task_assignees;
  v_leads boolean;
  v_group record;
  -- What the window says about the takers' day, as it stands before anything moves.
  v_busy jsonb;
  -- Per moved task, who it was handed to (nobody when somebody still here led it already).
  v_given jsonb := '[]'::jsonb;
  -- Per moved task whose lead changed, who stays on it.
  v_stay jsonb := '[]'::jsonb;
begin
  select r.caller_id, r.org_id into v_caller, v_org from app.require_team_manager() r;

  -- The person's row first, as member_deactivate takes it: a second window waits here, then reads
  -- "already deactivated".
  select m.* into v_who from public.members m where m.id = member_leave.member_id and m.org_id = v_org for update;
  if v_who.id is null then
    perform app.fail('NOT_FOUND', 'This person is not on the team.');
  end if;
  if v_who.id = v_caller then
    perform app.fail('FORBIDDEN', 'You cannot deactivate yourself.');
  end if;
  if v_who.status = 'deactivated' then
    perform app.fail('INVALID_STATE', 'This person is already deactivated.');
  end if;
  if jsonb_typeof(client_moves) is distinct from 'array' or jsonb_typeof(freelancer_moves) is distinct from 'array'
     or jsonb_typeof(task_moves) is distinct from 'array' then
    perform app.fail('VALIDATION', 'Choose who takes everything over.');
  end if;

  -- The lists the Owner chose from must be the lists of this moment, each entry once.
  begin
    if (select coalesce(array_agg((e ->> 'client_id')::uuid order by (e ->> 'client_id')::uuid), '{}')
          from jsonb_array_elements(client_moves) e)
       is distinct from (select coalesce(array_agg(c.id order by c.id), '{}') from public.clients c
                         where c.org_id = v_org and c.admin_id = v_who.id)
       or (select coalesce(array_agg((e ->> 'member_id')::uuid order by (e ->> 'member_id')::uuid), '{}')
             from jsonb_array_elements(freelancer_moves) e)
       is distinct from (select coalesce(array_agg(mc.member_id order by mc.member_id), '{}')
                         from public.member_coordinators mc
                         join public.members f on f.id = mc.member_id and f.status = 'active'
                         where mc.coordinator_id = v_who.id and mc.to_at is null)
       or (select coalesce(array_agg((e ->> 'task_id')::uuid order by (e ->> 'task_id')::uuid), '{}')
             from jsonb_array_elements(task_moves) e)
       is distinct from (select coalesce(array_agg(t.id order by t.id), '{}') from public.tasks t
                         join public.task_assignees a on a.task_id = t.id and a.member_id = v_who.id and a.removed_at is null
                         where t.org_id = v_org and t.state not in ('completed', 'cancelled')) then
      perform app.fail('CONFLICT', format(
        'What %s has open changed while this window was open. Nothing was moved. Look again, then tap once more.',
        v_who.full_name));
    end if;
  exception when invalid_text_representation then
    perform app.fail('VALIDATION', 'Choose who takes everything over.');
  end;

  -- Clients, then freelancers, as before: their own functions check, record and tell.
  if jsonb_array_length(client_moves) > 0 then
    perform public.client_hand_over(v_who.id, client_moves);
  end if;
  for v_move in
    select (e ->> 'member_id')::uuid as freelancer, (e ->> 'coordinator_id')::uuid as coordinator
    from jsonb_array_elements(freelancer_moves) e order by 1
  loop
    perform public.member_set_coordinator(v_move.freelancer, v_move.coordinator, 'Their coordinator was deactivated');
  end loop;

  select coalesce(jsonb_agg(to_jsonb(b) order by b.start_at nulls first), '[]'::jsonb) into v_busy
  from app.leaving_busy(v_org, v_who.id) b;
  for v_move in
    select (e ->> 'task_id')::uuid as task, (e ->> 'member_id')::uuid as taker
    from jsonb_array_elements(task_moves) e order by 1
  loop
    if v_move.taker is null or v_move.taker = v_who.id then
      perform app.fail('VALIDATION', 'Choose who takes each task.');
    end if;
    perform app.task_assignee_check(v_org, v_move.taker);
    v_task := app.task_lock(v_move.task, v_org);
    -- Asked again under the task's own lock: given to somebody else, finished or cancelled meanwhile.
    if v_task.state in ('completed', 'cancelled') or not app.is_task_assignee(v_task.id, v_who.id) then
      perform app.fail('CONFLICT', format(
        'What %s has open changed while this window was open. Nothing was moved. Look again, then tap once more.',
        v_who.full_name));
    end if;
    -- The taker leads it when the person did, or when whoever leads it has left before.
    v_leads := v_task.primary_owner_id = v_who.id
      or exists (select 1 from public.members p where p.id = v_task.primary_owner_id and p.status = 'deactivated');

    -- The person's row stays, with removed_at (WORKFLOWS §3.2).
    perform set_config('app.audit_override', jsonb_build_object(
      'action', 'unassigned', 'meta', jsonb_build_object('member_id', v_who.id, 'reason', 'left'))::text, true);
    update public.task_assignees set removed_at = now(), is_primary = false
    where task_assignees.task_id = v_task.id and task_assignees.member_id = v_who.id and removed_at is null;
    if v_leads and v_task.primary_owner_id <> v_who.id then
      perform set_config('app.audit_override', jsonb_build_object(
        'action', 'primary_changed',
        'meta', jsonb_build_object('from', v_task.primary_owner_id, 'to', v_move.taker))::text, true);
      update public.task_assignees set is_primary = false
      where task_assignees.task_id = v_task.id and task_assignees.member_id = v_task.primary_owner_id and is_primary;
    end if;

    -- What is handed to somebody starts with its own Task Noted, also when they were on it before.
    select a.* into v_row from public.task_assignees a
    where a.task_id = v_task.id and a.member_id = v_move.taker;
    if v_row.task_id is null then
      perform set_config('app.audit_override', jsonb_build_object(
        'action', 'assigned',
        'meta', jsonb_build_object('member_id', v_move.taker, 'is_primary', v_leads, 'again', false))::text, true);
      insert into public.task_assignees (task_id, member_id, is_primary, assigned_by)
      values (v_task.id, v_move.taker, v_leads, v_caller);
    elsif v_row.removed_at is not null then
      perform set_config('app.audit_override', jsonb_build_object(
        'action', 'assigned',
        'meta', jsonb_build_object('member_id', v_move.taker, 'is_primary', v_leads, 'again', true))::text, true);
      update public.task_assignees
      set removed_at = null, assigned_at = now(), assigned_by = v_caller,
          acknowledged_at = null, acknowledged_by = null, is_primary = v_leads
      where task_assignees.task_id = v_task.id and task_assignees.member_id = v_move.taker;
    elsif v_leads then
      perform set_config('app.audit_override', jsonb_build_object(
        'action', 'primary_changed',
        'meta', jsonb_build_object('from', v_task.primary_owner_id, 'to', v_move.taker))::text, true);
      update public.task_assignees
      set is_primary = true, assigned_at = now(), assigned_by = v_caller, acknowledged_at = null, acknowledged_by = null
      where task_assignees.task_id = v_task.id and task_assignees.member_id = v_move.taker;
    end if;
    if v_leads then
      perform set_config('app.audit_override', jsonb_build_object(
        'action', 'updated', 'meta', jsonb_build_object('fields', jsonb_build_array('assignee_ids', 'primary_owner_id')))::text, true);
      update public.tasks set primary_owner_id = v_move.taker where id = v_task.id;
    end if;
    perform set_config('app.audit_override', '', true);

    -- Somebody new on it in spite of a clash or leave is on record, as from Edit task (WORKFLOWS §3.1): one
    -- line for each kind, with what the window showed.
    if v_row.task_id is null or v_row.removed_at is not null then
      perform app.task_record_warnings(v_task.id, v_caller, array[v_move.taker], (
        select jsonb_agg(w.line) from (
          select distinct on (b ->> 'leave' is null) jsonb_build_object(
            'kind', case when b ->> 'leave' is null then 'overlap' else 'on_leave' end, 'member_id', v_move.taker,
            'details', jsonb_strip_nulls(jsonb_build_object('date', b ->> 'event_date', 'leave', b ->> 'leave',
              'start_at', b ->> 'start_at', 'end_at', b ->> 'end_at'))) as line
          from jsonb_array_elements(v_busy) b
          where b ->> 'task_id' = v_task.id::text and b ->> 'busy_id' = v_move.taker::text
          order by b ->> 'leave' is null, b ->> 'start_at' nulls first) w));
    end if;
    -- Whoever stays on it hears that its lead changed; the taker has their own alert.
    if v_leads then
      select v_stay || coalesce(jsonb_agg(jsonb_build_object('task_id', v_task.id, 'member_id', a.member_id, 'lead', v_move.taker)), '[]'::jsonb)
      into v_stay
      from public.task_assignees a
      where a.task_id = v_task.id and a.removed_at is null and a.member_id <> v_move.taker;
    end if;
    -- Handed in and waiting for the very Admin who now has it: straight to the Owner (4A, A-M2).
    perform app.task_skip_admin_step(v_task.id);

    if v_leads or v_row.task_id is null or v_row.removed_at is not null then
      v_given := v_given || jsonb_build_object('task_id', v_task.id, 'member_id', v_move.taker);
    end if;
  end loop;

  -- One alert per person, however many tasks; none to the Owner, who did it (app.notify).
  for v_group in
    select (g ->> 'member_id')::uuid as taker, count(*) as n,
           string_agg(t.title, ', ' order by t.due_at, t.id) as names,
           (array_agg(t.id))[1] as only_id, min(t.due_at) as only_due, jsonb_agg(t.id order by t.due_at, t.id) as ids
    from jsonb_array_elements(v_given) g join public.tasks t on t.id = (g ->> 'task_id')::uuid
    group by 1 order by 1
  loop
    perform app.notify(array[v_group.taker], 'tasks_handed_over',
      case when v_group.n = 1 then 'Handed to you: ' || v_group.names
           else format('%s tasks were handed to you', v_group.n) end,
      format('%s · by %s.',
        case when v_group.n = 1 then 'Due ' || app.notify_when(v_group.only_due)
             when length(v_group.names) > 1500 then left(v_group.names, 1500) || '…' else v_group.names end,
        app.member_name(v_caller)),
      case when v_group.n = 1 then '/tasks/' || v_group.only_id else '/tasks' end,
      case when v_group.n = 1 then 'tasks' end, case when v_group.n = 1 then v_group.only_id end,
      jsonb_build_object('task_ids', v_group.ids));
  end loop;

  -- One alert for each of those who stay, too: one task reads as from Edit task, several are one row.
  for v_group in
    select (g ->> 'member_id')::uuid as stays, count(*) as n, count(distinct g ->> 'lead') as leads,
           min(g ->> 'lead')::uuid as lead, string_agg(t.title, ', ' order by t.due_at, t.id) as names,
           (array_agg(t.id))[1] as only_id, jsonb_agg(t.id order by t.due_at, t.id) as ids
    from jsonb_array_elements(v_stay) g join public.tasks t on t.id = (g ->> 'task_id')::uuid
    group by 1 order by 1
  loop
    if v_group.n = 1 then
      perform app.notify(array[v_group.stays], 'task_changed', 'Task changed: ' || v_group.names, 'Changed: primary owner',
        '/tasks/' || v_group.only_id, 'tasks', v_group.only_id,
        jsonb_build_object('task_id', v_group.only_id, 'fields', jsonb_build_array('assignee_ids', 'primary_owner_id')));
    else
      perform app.notify(array[v_group.stays], 'tasks_handed_over',
        case when v_group.leads = 1 then format('%s now leads %s tasks you''re on', app.member_name(v_group.lead), v_group.n)
             else format('%s tasks you''re on have a new lead', v_group.n) end,
        format('%s · by %s.', case when length(v_group.names) > 1500 then left(v_group.names, 1500) || '…' else v_group.names end,
          app.member_name(v_caller)),
        '/tasks', null, null, jsonb_build_object('task_ids', v_group.ids));
    end if;
  end loop;

  -- Last, today's own transition: its checks, the checks that come to the Owner, sessions, devices.
  perform public.member_deactivate(v_who.id, member_leave.reason);
  return jsonb_build_object('clients', jsonb_array_length(client_moves),
    'freelancers', jsonb_array_length(freelancer_moves), 'tasks', jsonb_array_length(task_moves));
end;
$$;
revoke all on function public.member_leave(uuid, text, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.member_leave(uuid, text, jsonb, jsonb, jsonb) to authenticated, service_role;
comment on function public.member_leave(uuid, text, jsonb, jsonb, jsonb) is
  'team.manage (the Owner), never themselves. Moves a person''s clients ([{client_id, admin_id}]), freelancers '
  '([{member_id, coordinator_id}]) and open tasks ([{task_id, member_id}]) and deactivates them, all or '
  'nothing. The three lists must name exactly what the person has at this moment, else CONFLICT. The taker '
  'takes the person''s place on a task and leads it when they did (or when its leader has left); their Task '
  'Noted starts fresh, everybody else''s stays; state, hold and deadline stay. One tasks_handed_over alert '
  'per person, and one for whoever stays on tasks whose lead changed (task_changed for a single one). Clients and freelancers through client_hand_over and member_set_coordinator, then '
  'member_deactivate. Returns how many of each moved.';

-- 4. A checker who has left ---------------------------------------------------------------------------
create or replace function public.task_reopen(task_id uuid, reason text)
returns public.task_state
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid;
  v_org uuid;
  v_task public.tasks;
  v_reason text := app.clean_reason(task_reopen.reason);
  v_state public.task_state;
begin
  select m.id, m.org_id into v_caller, v_org from app.current_member() m;
  if v_caller is null then
    perform app.fail('UNAUTHENTICATED', 'Your account is not active.');
  end if;
  if v_reason is null then
    perform app.fail('REASON_REQUIRED', 'Say why the task is reopened.');
  end if;
  v_task := app.task_lock(task_reopen.task_id, v_org);
  -- The key and the scope (PERMISSIONS §1/§3): tasks.create, and the creator / approver / Owner.
  if not app.has_permission('tasks.create') or not app.task_manager(v_task.id) then
    perform app.fail('FORBIDDEN', 'Only the task''s creator, its approving Admin or the Owner reopens it.');
  end if;
  if v_task.state = 'completed' then
    v_state := 'in_progress';
  elsif v_task.state = 'cancelled' then
    v_state := 'todo';
  else
    perform app.fail('INVALID_STATE', 'Only a completed or cancelled task can be reopened.');
  end if;

  -- Leaving list: a checker who has left (or is no Admin any more) checks nothing: it goes to the Owner.
  if v_task.approving_admin_id is not null and not app.is_active_admin(v_task.approving_admin_id) then
    perform set_config('app.audit_override', jsonb_build_object(
      'action', 'approver_changed',
      'meta', jsonb_build_object('from', v_task.approving_admin_id, 'to', null,
                                 'reason', (select case when m.status = 'active' then 'approver_role_changed' else 'approver_deactivated' end
                                            from public.members m where m.id = v_task.approving_admin_id),
                                 'from_state', v_task.state, 'to_state', v_task.state))::text, true);
    update public.tasks set approving_admin_id = null, admin_step = 'none' where id = v_task.id;
  end if;

  -- The same route again (WORKFLOWS §3.1): the Admin step is re-evaluated at the next Done;
  -- acknowledgements stay. The stamps are cleared; the audit diff keeps them.
  perform set_config('app.audit_override', jsonb_build_object(
    'action', 'reopened',
    'meta', jsonb_build_object('reason', v_reason, 'from_state', v_task.state))::text, true);
  update public.tasks
  set state = v_state,
      admin_step = (case when approving_admin_id is null then 'none' else 'required' end)::public.admin_step,
      submitted_at = null, submitted_by = null, submitted_on_behalf_of = null,
      admin_approved_at = null, completed_at = null, cancelled_at = null, cancelled_reason = null
  where id = v_task.id;
  -- WORKFLOWS §9 "Task reopened": the assignees (+ creator) (5.1).
  perform app.notify(app.task_people(v_task.id, true), 'task_reopened',
    'Reopened: ' || v_task.title, v_reason,
    '/tasks/' || v_task.id, 'tasks', v_task.id, jsonb_build_object('task_id', v_task.id));
  return v_state;
end;
$$;

create or replace function public.task_submit_done(task_id uuid, note text default null, late_reason text default null, on_behalf_of uuid default null)
returns task_state
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
  v_subject uuid;
  v_org uuid;
  v_task public.tasks;
  v_row public.task_assignees;
  v_note text := nullif(btrim(coalesce(task_submit_done.note, '')), '');
  v_late boolean;
  v_late_reason text := app.clean_reason(task_submit_done.late_reason);
  v_version integer;
  v_submission uuid;
  v_state public.task_state;
  v_step public.admin_step;
  v_meta jsonb;
  v_waits text;
  v_judged timestamptz;
  v_files integer;
  v_bytes bigint;
  v_tag text;
begin
  select a.actor_id, a.subject_id, a.org_id into v_actor, v_subject, v_org
  from app.task_actor(task_submit_done.task_id, task_submit_done.on_behalf_of) a;
  v_task := app.task_lock(task_submit_done.task_id, v_org);
  if v_subject <> v_task.primary_owner_id then
    perform app.fail('FORBIDDEN', 'Only the primary owner marks a task Done.');
  end if;
  if v_task.state in ('submitted', 'admin_approved') then
    perform app.fail('INVALID_STATE', 'Already submitted: the task is waiting for its review.');
  end if;
  if v_task.state = 'completed' then
    perform app.fail('INVALID_STATE', 'This task is complete.');
  end if;
  if v_task.state = 'cancelled' then
    perform app.fail('INVALID_STATE', 'This task was cancelled.');
  end if;
  if v_note is not null and length(v_note) > 5000 then
    perform app.fail('VALIDATION', 'Keep the note under 5000 characters.');
  end if;

  -- v5.0 (plan §3): the version waits for files still on their way, or waiting for Google's daily limit; failed ones
  -- never block it, nor (v5.5) one nothing has moved for 15 minutes. It says whose they are.
  select coalesce(max(s.version), 0) + 1 into v_version from public.task_submissions s where s.task_id = v_task.id;
  v_waits := coalesce(app.handin_waits_for(v_task.id, v_version, v_actor), app.drive_links_wait_for(v_task.id, v_version));
  if v_waits is not null then
    perform app.fail('INVALID_STATE', v_waits);
  end if;

  -- v5.5: waiting for Google makes nobody late. With a pasted link in it, the version is judged by the last thing
  -- somebody put into it.
  v_judged := app.drive_links_judged_at(v_task.id, v_version);
  v_late := coalesce(v_judged, now()) > v_task.due_at;
  if v_late and v_late_reason is null then
    perform app.fail('REASON_REQUIRED', 'The deadline has passed: say why the task is late.');
  end if;

  -- Done does not wait for acknowledgements: the primary owner's is recorded now if missing.
  select ta.* into v_row from public.task_assignees ta
  where ta.task_id = v_task.id and ta.member_id = v_subject for update;
  if v_row.acknowledged_at is null then
    perform set_config('app.audit_override', jsonb_build_object(
      'action', 'acknowledged',
      'on_behalf_of', task_submit_done.on_behalf_of,
      'meta', jsonb_build_object('member_id', v_subject, 'implied', true))::text, true);
    update public.task_assignees set acknowledged_at = now(), acknowledged_by = v_actor
    where task_assignees.task_id = v_task.id and member_id = v_subject;
  end if;

  -- The hand-in: one version per Done or resubmit (WORKFLOWS §3.3).
  perform set_config('app.audit_override', jsonb_build_object(
    'action', 'submission_added',
    'on_behalf_of', task_submit_done.on_behalf_of,
    'meta', jsonb_build_object('version', v_version))::text, true);
  insert into public.task_submissions (task_id, version, note, submitted_by, on_behalf_of, judged_at)
  values (v_task.id, v_version, v_note, v_actor, task_submit_done.on_behalf_of, v_judged)
  returning id into v_submission;

  -- v5.0: the version's files in Drive are handed in with it (left-out and failed ones are not); v5.5: also
  -- those that came by the upload link. The Crew read this history, and of those they are told the number
  -- only: the size kept is that of the files added on the task.
  with tied as (
    update public.handin_files h set submission_id = v_submission, updated_at = now()
    where h.task_id = v_task.id and h.version = v_version and h.state = 'done'
    returning h.size_bytes),
  tied_by_link as (
    update public.upload_files f set submission_id = v_submission
    where f.task_id = v_task.id and f.version = v_version and f.state = 'done'
    returning f.id)
  select (select count(*) from tied) + (select count(*) from tied_by_link),
         (select coalesce(sum(t.size_bytes), 0) from tied t)
  into v_files, v_bytes;
  -- A Put back Drive hasn't done by now ends with it, as for a file: the link stays left out.
  update public.drive_links l set cleanup = null, next_at = null
  where l.task_id = v_task.id and l.version = v_version and l.state = 'left_out' and l.cleanup = 'untrash';
  -- A pasted link is handed in with what was copied of it, all or in part.
  with linked as (
    update public.drive_links l set submission_id = v_submission, files_handed_in = l.files_copied, bytes_handed_in = l.bytes_copied
    where l.task_id = v_task.id and l.version = v_version and l.submission_id is null and l.state <> 'left_out' and l.files_copied > 0
    returning l.files_copied, l.bytes_copied)
  select v_files + coalesce(sum(files_copied), 0), v_bytes + coalesce(sum(bytes_copied), 0) into v_files, v_bytes from linked;
  v_tag := case when v_files = 0 then ''
                else format(' · v%s · %s', v_version, case when v_files = 1 then '1 file' else v_files || ' files' end) end;

  -- 6b.2 (owner 2026-10-07): a task whose primary owner is the Owner completes on Done.
  if v_task.primary_owner_id = app.org_owner_id(v_org) then
    v_step := case when v_task.approving_admin_id is null then 'none' else 'skipped' end;
    perform set_config('app.audit_override', jsonb_build_object(
      'action', 'completed',
      'meta', jsonb_build_object('step', 'owner_done', 'version', v_version, 'late', v_late,
                                 'submission_id', v_submission, 'files', v_files, 'bytes', v_bytes))::text, true);
    update public.tasks
    set state = 'completed', admin_step = v_step, submitted_at = now(), submitted_by = v_actor,
        submitted_on_behalf_of = null,
        late_reason = case when v_late then v_late_reason else tasks.late_reason end,
        admin_approved_at = null, completed_at = now()
    where id = v_task.id;
    perform app.notify(app.task_people(v_task.id, true), 'task_completed',
      'Completed: ' || v_task.title,
      format('%s marked it done%s%s', app.member_name(v_subject), case when v_late then ' (late)' else '' end, v_tag),
      '/tasks/' || v_task.id, 'tasks', v_task.id,
      jsonb_build_object('task_id', v_task.id, 'version', v_version, 'files', v_files), v_actor);
    -- v4.5 (WORKFLOWS §3.1, §5B.1): Done stops the task's upload link in the same transaction.
    perform app.upload_stop_link(v_task.id, 'task_done', v_actor);
    return 'completed'::public.task_state;
  end if;

  -- Leaving list: a task reopened before `task_reopen` asked may still carry a checker who has left.
  if v_task.approving_admin_id is not null and not app.is_active_admin(v_task.approving_admin_id) then
    perform set_config('app.audit_override', jsonb_build_object(
      'action', 'approver_changed',
      'meta', jsonb_build_object('from', v_task.approving_admin_id, 'to', null,
                                 'reason', (select case when m.status = 'active' then 'approver_role_changed' else 'approver_deactivated' end
                                            from public.members m where m.id = v_task.approving_admin_id),
                                 'from_state', v_task.state, 'to_state', v_task.state))::text, true);
    update public.tasks set approving_admin_id = null, admin_step = 'none' where id = v_task.id;
    v_task.approving_admin_id := null;
  end if;

  if v_task.approving_admin_id is null then
    v_state := 'admin_approved'; v_step := 'none';
    v_meta := jsonb_build_object('version', v_version, 'late', v_late, 'admin_step', 'none');
  elsif app.task_approver_on_task(v_task.id, v_task.approving_admin_id) then
    v_state := 'admin_approved'; v_step := 'skipped';
    v_meta := jsonb_build_object('version', v_version, 'late', v_late, 'admin_step', 'skipped',
      'reason', case when app.is_task_assignee(v_task.id, v_task.approving_admin_id)
                     then 'approver_is_assignee' else 'approver_is_coordinator' end);
  else
    v_state := 'submitted'; v_step := 'required';
    v_meta := jsonb_build_object('version', v_version, 'late', v_late, 'admin_step', 'required');
  end if;
  v_meta := v_meta || jsonb_build_object('files', v_files, 'bytes', v_bytes);

  perform set_config('app.audit_override', jsonb_build_object(
    'action', 'submitted', 'on_behalf_of', task_submit_done.on_behalf_of, 'meta', v_meta)::text, true);
  update public.tasks
  set state = v_state, admin_step = v_step, submitted_at = now(), submitted_by = v_actor,
      submitted_on_behalf_of = task_submit_done.on_behalf_of,
      late_reason = case when v_late then v_late_reason else tasks.late_reason end,
      admin_approved_at = null
  where id = v_task.id;

  perform app.notify(
    array[case when v_state = 'submitted' then v_task.approving_admin_id else app.org_owner_id(v_org) end],
    'task_submitted', 'Done: ' || v_task.title,
    format('%s marked it Done%s%s', app.member_name(v_subject), case when v_late then ' (late)' else '' end, v_tag),
    '/tasks/' || v_task.id, 'tasks', v_task.id,
    jsonb_build_object('task_id', v_task.id, 'version', v_version, 'files', v_files), v_actor);
  -- v4.5 (WORKFLOWS §3.1, §5B.1): Done stops the task's upload link in the same transaction.
  perform app.upload_stop_link(v_task.id, 'task_done', v_actor);
  return v_state;
end;
$$;

-- 5. The report's "First handed in" -------------------------------------------------------------------
create or replace function public.report_people_v2(p_from date, p_to date)
returns table (member_id uuid, full_name text, engagement text, status text, due integer, due_done integer, owned_completed integer, on_time integer, completed_late integer, helped integer, revision_loops integer, hand_in_hours numeric, noted_in_hours numeric, open_now integer, overdue_now integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  -- The guard first: reports.all, a bounded period.
  v_window tstzrange := app.report_window(p_from, p_to);
  v_org uuid := app.current_org_id();
begin
  return query
  with people as materialized (
    select m.id, m.full_name::text as full_name, m.engagement::text as engagement,
      m.status::text as status
    from public.members m
    where m.org_id = v_org and m.role <> 'owner'
  ),
  due_work as (
    select t.primary_owner_id as member_id, count(*)::integer as due,
      count(*) filter (where t.state = 'completed')::integer as due_done
    from public.tasks t
    where t.org_id = v_org and t.state <> 'cancelled' and t.archived_at is null
      and t.held_at is null
      and t.due_at >= lower(v_window) and t.due_at < upper(v_window)
    group by t.primary_owner_id
  ),
  -- Completed in the period, with the primary owner's assignment and first hand-in.
  done as materialized (
    select t.id, t.primary_owner_id, t.due_at,
      (select coalesce(s.judged_at, s.at) from public.task_submissions s where s.task_id = t.id
        order by s.version limit 1) as first_hand_in,
      -- How long it took is by the clock; whether it was on time is judged_at's to say (v5.5).
      (select s.at from public.task_submissions s where s.task_id = t.id order by s.version limit 1) as handed_in_at,
      (select a.assigned_at from public.task_assignees a where a.task_id = t.id
        and a.member_id = t.primary_owner_id and a.removed_at is null
        order by a.assigned_at limit 1) as owner_assigned_at,
      (select count(*) from public.task_reviews r
        where r.task_id = t.id and r.decision = 'rejected')::integer as sent_back
    from public.tasks t
    where t.org_id = v_org and t.state = 'completed'
      and t.completed_at >= lower(v_window) and t.completed_at < upper(v_window)
  ),
  owned as (
    select d.primary_owner_id as member_id,
      count(*) filter (where d.owner_assigned_at is not null)::integer as owned_completed,
      count(*) filter (where d.owner_assigned_at is not null
        and d.first_hand_in <= d.due_at)::integer as on_time,
      sum(d.sent_back)::integer as loops,
      percentile_cont(0.5) within group (
        order by extract(epoch from d.handed_in_at - d.owner_assigned_at) / 3600
      ) filter (where d.owner_assigned_at is not null
        -- Handed in before this person had it (somebody left): not a time of theirs.
        and d.handed_in_at >= d.owner_assigned_at) as hand_in_hours
    from done d
    group by d.primary_owner_id
  ),
  helped as (
    select a.member_id, count(distinct d.id)::integer as helped
    from done d
    join public.task_assignees a on a.task_id = d.id
    where a.removed_at is null and a.member_id <> d.primary_owner_id
    group by a.member_id
  ),
  noted_rows as materialized (
    select a.member_id, a.assigned_at, a.acknowledged_at
    from public.task_assignees a
    join public.tasks t on t.id = a.task_id
    where t.org_id = v_org and a.removed_at is null
      and a.acknowledged_at >= lower(v_window) and a.acknowledged_at < upper(v_window)
  ),
  -- The working days the notes span, each with its 10:00 and 18:00 IST instants. A note assigned
  -- more than a year before the period is measured from that year only (no real note waits so long).
  work_days as materialized (
    select app.ist_day_start(g.d::date) + interval '10 hours' as opens,
      app.ist_day_start(g.d::date) + interval '18 hours' as closes
    from generate_series(
      greatest(coalesce((select min(app.to_ist_date(n.assigned_at)) from noted_rows n), p_from),
        p_from - 366),
      p_to, interval '1 day') g(d)
    where app.is_working_day(g.d::date) is not false
  ),
  noted as (
    select x.member_id, percentile_cont(0.5) within group (order by x.hours) as lag_hours
    from (
      select n.member_id,
        coalesce((
          select sum(extract(epoch from least(n.acknowledged_at, w.closes)
            - greatest(n.assigned_at, w.opens)))
          from work_days w
          where w.closes > n.assigned_at and w.opens < n.acknowledged_at
        ), 0) / 3600 as hours
      from noted_rows n
    ) x
    group by x.member_id
  ),
  open_work as (
    select t.primary_owner_id as member_id, count(*)::integer as open_now,
      count(*) filter (
        where app.task_is_overdue(t.state, t.due_at, coalesce(t.held_at, t.copying_since), now()))::integer as overdue_now
    from public.tasks t
    where t.org_id = v_org and t.archived_at is null
      and t.state in ('todo', 'in_progress', 'submitted', 'admin_approved', 'changes_requested')
    group by t.primary_owner_id
  )
  select p.id, p.full_name, p.engagement, p.status,
    coalesce(u.due, 0),
    coalesce(u.due_done, 0),
    coalesce(o.owned_completed, 0),
    coalesce(o.on_time, 0),
    coalesce(o.owned_completed - o.on_time, 0),
    coalesce(h.helped, 0),
    coalesce(o.loops, 0),
    round(o.hand_in_hours::numeric, 1),
    round(n.lag_hours::numeric, 1),
    coalesce(w.open_now, 0),
    coalesce(w.overdue_now, 0)
  from people p
  left join due_work u on u.member_id = p.id
  left join owned o on o.member_id = p.id
  left join helped h on h.member_id = p.id
  left join noted n on n.member_id = p.id
  left join open_work w on w.member_id = p.id
  where p.status = 'active' or u.member_id is not null or o.member_id is not null
    or h.member_id is not null or n.member_id is not null or w.member_id is not null
  order by lower(p.full_name), p.id;
end;
$$;
