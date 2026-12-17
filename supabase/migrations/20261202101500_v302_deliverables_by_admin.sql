-- v3.0.2, undated deliverables count (owner 1 Dec 2026): the per-Admin rollup the end-of-day report and
-- the morning message read (app.deliverables_by_admin, from 20261130151500). It classified an undated
-- deliverable as on track (the five-argument app.deliverable_status), so an Admin whose deliverables have
-- no date never read as behind. Now each deliverable's status comes from the six-argument, undated-aware
-- app.deliverable_status with its period date (app.deliverable_period_date):
--   * an undated one not done when its period ended is overdue (decision 4): the Admin is Behind;
--   * an undated one whose period is running ("No date", decision 3) still counts in on_track (the
--     glossary's "Pending": not overdue, not held), and makes the Admin At risk, as the By Admin card does.
-- Same signature and columns (the payloads read them unchanged). The end-of-day report's own overdue
-- group (app.eod_report_payload, v3.1's body otherwise unchanged) reads the same status, so its strip and
-- the rollup agree. E1 and the morning message's escalated
-- count are untouched (dated deliverables only; advisor option a, 2 Dec 2026).

create or replace function app.deliverables_by_admin(p_org uuid, p_today date)
returns table (admin_id uuid, name text, overdue integer, on_track integer, on_hold integer,
               due_next_3_days integer, done_today integer, status text)
language sql
stable
security invoker
set search_path = ''
as $$
  with x as (
    -- v3.0.1: a client the Owner runs is his own: "Yours" (admin_id null) with those with no Admin.
    select nullif(c.admin_id, app.org_owner_id(p_org)) as admin_id,
      app.deliverable_status(i.state, i.planned_date,
        app.deliverable_period_date(i.planned_date, cy.period_end, p.delivery_date),
        p.state, p.held_at, p_today) as s,
      i.state = 'open' and p.held_at is null and p.state in ('open', 'in_progress')
        and i.planned_date between p_today and p_today + 3 as soon,
      i.state in ('done', 'approved')
        and app.to_ist_date(coalesce(i.approved_at, i.done_at)) = p_today as done_today
    from public.project_items i
    join public.projects p on p.id = i.project_id
    join public.clients c on c.id = p.client_id
    left join public.project_cycles cy on cy.id = i.cycle_id
    where i.org_id = p_org
      and (i.state = 'open'
           or (i.state in ('done', 'approved') and coalesce(i.approved_at, i.done_at) >= app.ist_day_start(p_today)))
  ),
  g as (
    select x.admin_id,
      count(*) filter (where s = 'overdue')::integer as overdue,
      count(*) filter (where s in ('on_track', 'no_date'))::integer as on_track,
      count(*) filter (where s = 'no_date')::integer as no_date,
      count(*) filter (where s = 'on_hold')::integer as on_hold,
      count(*) filter (where soon)::integer as due_next_3_days,
      count(*) filter (where x.done_today)::integer as done_today
    from x group by x.admin_id
  )
  select g.admin_id, m.full_name, g.overdue, g.on_track, g.on_hold, g.due_next_3_days, g.done_today,
    case when g.overdue > 0 then 'behind'
         when g.due_next_3_days > 0 or g.no_date > 0 then 'at_risk'
         else 'on_track' end
  from g left join public.members m on m.id = g.admin_id
  order by case when g.overdue > 0 then 0 when g.due_next_3_days > 0 or g.no_date > 0 then 1 else 2 end,
           m.full_name nulls last, g.admin_id;
$$;

-- The end-of-day report: v3.1's body (20261130151500), its overdue group undated-aware.
create or replace function app.eod_report_payload(p_org uuid, p_date date, p_now timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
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
           d.late_minutes, d.late_reason,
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
        'client', client, 'reason', reason)) order by n) filter (where n <= 50), '[]'::jsonb)) as value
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
$$;
