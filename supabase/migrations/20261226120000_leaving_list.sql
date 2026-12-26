-- "When somebody leaves": the leaving list in the Owner's Deactivate window (owner 26 Dec 2026:
-- "Yes, build it so"; WORKFLOWS §1a, PERMISSIONS §2, DATA-MODEL).
--
--   1. member_leaving(member_id): what is open for a person, read once as the window opens. Counts
--      only: no amount leaves the database (CLAUDE.md invariant 2).
--   2. member_leave(...): moves the clients, the freelancers and the open tasks and deactivates, in
--      one transaction. Anything refused, or a list that changed meanwhile, moves nothing.
--   3. task_reopen and task_submit_done: a checking Admin who has left checks nothing; the work goes
--      to the Owner, as member_deactivate already does for open tasks. Both are re-created from
--      their last definition (20260930050132; 20261225201000) with that one block added.
--
-- Expand-only: three new functions, one new notification kind, two functions replaced with the same
-- signature and grants. member_deactivate stays as it is, for the build before this one.

insert into public.notification_kinds (kind, actionable, always_email, description) values
  ('tasks_handed_over', false, false, 'Tasks of somebody who left were handed to you (one row, however many)');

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
  if v_day.started_at is not null then
    v_state := case when v_day.ended_at is null then 'started' end;
  elsif v_who.status = 'active' and v_who.engagement = 'permanent'
        and (v_day.id is null or (v_day.state = 'awaiting_choice' and not v_day.is_day_off))
        and coalesce(app.is_working_day(v_today), false)
        and app.to_ist_date(v_who.joined_at) < v_today
        and exists (select 1 from public.role_permissions rp
                    where rp.role = v_who.role and rp.permission = 'attendance.self') then
    v_state := case when (app.leave_covering(v_who.id, v_today)).id is not null then 'leave' else 'not_started' end;
  end if;

  return jsonb_build_object(
    'tasks', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', t.id, 'title', t.title, 'due_at', t.due_at, 'event_date', t.event_date,
        'event_start_at', t.event_start_at, 'event_end_at', t.event_end_at,
        'client_id', t.client_id, 'client', c.name,
        'handed_in', t.state in ('submitted', 'admin_approved'), 'held', t.held_at is not null,
        -- Whoever takes the person's place leads the task, unless somebody still here already does.
        'leads', t.primary_owner_id = v_who.id or p.status <> 'active',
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
    -- For each shoot or meeting they would leave behind: who is booked or on leave at that time.
    'busy', (
      select coalesce(jsonb_agg(distinct x.line), '[]'::jsonb)
      from public.tasks t
      join public.task_assignees a on a.task_id = t.id and a.member_id = v_who.id and a.removed_at is null
      cross join lateral (
        select jsonb_build_object('task_id', t.id, 'member_id', oa.member_id, 'leave', false,
                 'start_at', o.event_start_at, 'end_at', o.event_end_at) as line
        from public.tasks o
        join public.task_assignees oa on oa.task_id = o.id and oa.removed_at is null and oa.member_id <> v_who.id
        where o.org_id = v_org and o.id <> t.id and o.event_date = t.event_date
          and o.state not in ('completed', 'cancelled')
          and (o.event_start_at is null or t.event_start_at is null
               or (o.event_start_at < coalesce(t.event_end_at, t.event_start_at + interval '1 minute')
                   and t.event_start_at < coalesce(o.event_end_at, o.event_start_at + interval '1 minute')))
        union all
        select jsonb_build_object('task_id', t.id, 'member_id', m.id, 'leave', true, 'start_at', null, 'end_at', null)
        from public.members m
        where m.org_id = v_org and m.status = 'active' and m.id <> v_who.id
          and (app.leave_covering(m.id, t.event_date)).id is not null) x
      where t.org_id = v_org and t.state not in ('completed', 'cancelled') and t.event_date is not null),
    -- Their own tasks are not among the ones they check for others.
    'checks', (select count(*) from public.tasks t
               where t.org_id = v_org and t.approving_admin_id = v_who.id and t.state not in ('completed', 'cancelled')
                 and not app.is_task_assignee(t.id, v_who.id)),
    'days', (select count(*) from public.attendance_days d where d.member_id = v_who.id and d.state = 'pending_review'),
    'leave_requests', (select count(*) from public.leave_requests l
                       where l.member_id = v_who.id and l.state = 'submitted' and l.source <> 'attendance'),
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
      select coalesce(jsonb_agg(jsonb_build_object('from', greatest(l.start_date, v_today + 1), 'to', l.end_date)
        order by l.start_date), '[]'::jsonb)
      from public.leave_requests l
      where l.member_id = v_who.id and l.state = 'approved' and not l.requests_cancellation and l.end_date > v_today),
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
  -- Per moved task, who it was handed to (nobody when somebody still here led it already).
  v_given jsonb := '[]'::jsonb;
begin
  select r.caller_id, r.org_id into v_caller, v_org from app.require_team_manager() r;

  -- The person's row first, as member_deactivate takes it: a second window waits here, then reads
  -- "already deactivated"; a task given to them at this instant waits on the same row.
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

  for v_move in
    select (e ->> 'task_id')::uuid as task, (e ->> 'member_id')::uuid as taker
    from jsonb_array_elements(task_moves) e order by 1
  loop
    if v_move.taker is null or v_move.taker = v_who.id then
      perform app.fail('VALIDATION', 'Choose who takes each task.');
    end if;
    perform app.task_assignee_check(v_org, v_move.taker);
    v_task := app.task_lock(v_move.task, v_org);
    if v_task.state in ('completed', 'cancelled') then
      perform app.fail('CONFLICT', format('"%s" was closed meanwhile. Nothing was moved.', v_task.title));
    end if;
    -- The taker leads it when the person did, or when whoever leads it has left before.
    v_leads := v_task.primary_owner_id = v_who.id
      or not exists (select 1 from public.members p where p.id = v_task.primary_owner_id and p.status = 'active');

    -- The person's row stays, with removed_at (WORKFLOWS §3.2).
    perform set_config('app.audit_override', jsonb_build_object(
      'action', 'unassigned', 'meta', jsonb_build_object('member_id', v_who.id, 'reason', 'left'))::text, true);
    update public.task_assignees set removed_at = now(), is_primary = false
    where task_assignees.task_id = v_task.id and task_assignees.member_id = v_who.id;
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
  'per person. Clients and freelancers through client_hand_over and member_set_coordinator, then '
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
