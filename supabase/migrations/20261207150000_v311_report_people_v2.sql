-- v3.11 "Tasks by person rows" (the locked Reports design, 3 Dec 2026, page 6): one row per person,
-- each task counted ONCE, for its primary owner. report_people (v3.0) credited every assignee with a
-- completion and its revision loops; this read does not, so the employees' rows add up to the
-- landing's Tasks card (report_tasks_month) exactly: due, done of due, on time, completed late and
-- revision loops (pgTAP 177 proves the sum). report_people stays (expand-only).
--
-- One row per non-owner member of the caller's organization: every active member, and anyone else
-- (left, or paused) who has a fact in the period, so no task drops out of the sum.
--   due, due_done      tasks whose primary owner they are, due in the period (IST), not cancelled,
--                      archived or on hold; of those, completed (report_tasks_month's due)
--   owned_completed    tasks they own completed in the period with them still an active assignee
--   on_time            of those, the first hand-in on or before the deadline
--   completed_late     owned_completed − on_time (the first hand-in after the deadline, or none)
--   helped             tasks completed in the period on which they were an assignee but not the
--                      primary owner: written apart on the page, never summed
--   revision_loops     send-backs on the tasks they own completed in the period, once per task
--   hand_in_hours      median, their assignment to the first hand-in, on owned_completed
--   noted_in_hours     median WORKING hours from assignment to "Task Noted" (owner, 3 Dec: 10:00 to
--                      18:00 IST on working days), for the notes they tapped in the period
--   open_now, overdue_now  tasks they own, open now (overdue: past the deadline and not on hold)
-- reports.all only (app.report_window first). SECURITY DEFINER on the report_admin_facts_v2 terms:
-- RLS is bypassed, so every read is filtered by the caller's organization explicitly (tasks by org;
-- their submissions, reviews and assignees by those tasks' ids; members by org); search_path empty;
-- authenticated only; counts, hours and full names only, never a title or money.

create function public.report_people_v2(p_from date, p_to date)
returns table (
  member_id uuid,
  full_name text,
  engagement text,
  status text,
  due integer,
  due_done integer,
  owned_completed integer,
  on_time integer,
  completed_late integer,
  helped integer,
  revision_loops integer,
  hand_in_hours numeric,
  noted_in_hours numeric,
  open_now integer,
  overdue_now integer
)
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
      (select s.at from public.task_submissions s where s.task_id = t.id
        order by s.version limit 1) as first_hand_in,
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
        order by extract(epoch from d.first_hand_in - d.owner_assigned_at) / 3600
      ) filter (where d.owner_assigned_at is not null) as hand_in_hours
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
      count(*) filter (where t.held_at is null and t.due_at < now())::integer as overdue_now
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

comment on function public.report_people_v2(date, date) is
  'v3.11 Tasks by person: one row per non-owner member for an IST period, every task counted once, '
  'for its primary owner (the employees'' rows sum to report_tasks_month): due, due_done, '
  'owned_completed, on_time, completed_late, helped (not summed), revision_loops, hand_in_hours '
  '(median), noted_in_hours (median working hours, 10:00-18:00 IST on working days), open_now, '
  'overdue_now. reports.all only (app.report_window, first); security definer, every read filtered '
  'by the caller''s organization; counts, hours and full names only.';

revoke all on function public.report_people_v2(date, date) from public, anon, service_role;
grant execute on function public.report_people_v2(date, date) to authenticated;
