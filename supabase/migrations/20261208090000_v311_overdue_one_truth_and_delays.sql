-- v3.11, the owner's audit (8 Dec 2026): Tasks by person's subtotal said "1 overdue" while "Late and
-- overdue tasks" said nothing ran late. Two causes, both fixed here, expand-only:
-- 1. report_people_v2.overdue_now now uses the one-truth rule, app.task_is_overdue (v3.1 glossary: a
--    task handed in and waiting for a decision, or held, is never overdue). Same signature and shape,
--    so a create or replace in this new file (the first v3.11 file is final once pushed).
-- 2. report_task_delays_v2(p_from, p_to): the list behind "Late and overdue tasks", on the rows' own
--    terms, so its counts equal the rows: each task once, for its primary owner:
--      late     completed in the period with the primary owner an active assignee and the first
--               hand-in after the deadline (or none) = report_people_v2.completed_late
--      overdue  overdue NOW by app.task_is_overdue, whatever its deadline = report_people_v2.overdue_now
--    report_task_delays (v3.0, due in the period) stays and is no longer read by the app.
--    reports.all only (app.report_window first). SECURITY DEFINER on the report_admin_facts_v2
--    terms: explicit org filters, search_path empty, authenticated only; titles, names and the late
--    reason (no money). At most 500 rows, overdue first.

create or replace function public.report_people_v2(p_from date, p_to date)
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
      count(*) filter (
        where app.task_is_overdue(t.state, t.due_at, t.held_at, now()))::integer as overdue_now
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


create function public.report_task_delays_v2(p_from date, p_to date)
returns table (
  task_id uuid,
  title text,
  primary_owner_id uuid,
  type_name text,
  client_name text,
  due_at timestamptz,
  handed_in_at timestamptz,
  open boolean,
  late_reason text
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
  with picked as materialized (
    -- Completed in the period, late: the rows' completed_late.
    select t.id, false as is_open
    from public.tasks t
    where t.org_id = v_org and t.state = 'completed'
      and t.completed_at >= lower(v_window) and t.completed_at < upper(v_window)
      and exists (select 1 from public.task_assignees a where a.task_id = t.id
        and a.member_id = t.primary_owner_id and a.removed_at is null)
      and not coalesce((select s.at from public.task_submissions s where s.task_id = t.id
        order by s.version limit 1) <= t.due_at, false)
    union all
    -- Overdue now, whatever the deadline: the rows' overdue_now.
    select t.id, true
    from public.tasks t
    where t.org_id = v_org and t.archived_at is null
      and t.state in ('todo', 'in_progress', 'changes_requested')
      and app.task_is_overdue(t.state, t.due_at, t.held_at, now())
  )
  select t.id, t.title::text, t.primary_owner_id, ty.name::text, c.name::text, t.due_at,
    (select min(s.at) from public.task_submissions s where s.task_id = t.id),
    p.is_open, t.late_reason::text
  from picked p
  join public.tasks t on t.id = p.id and t.org_id = v_org
  left join public.task_types ty on ty.id = t.task_type_id and ty.org_id = v_org
  left join public.clients c on c.id = t.client_id and c.org_id = v_org
  order by p.is_open desc, t.due_at, t.id
  limit 500;
end;
$$;

comment on function public.report_task_delays_v2(date, date) is
  'v3.11 Tasks by person, "Late and overdue tasks": each task once, for its primary owner: completed '
  'in the IST period with the first hand-in after the deadline (report_people_v2.completed_late), and '
  'overdue now by app.task_is_overdue (report_people_v2.overdue_now), with type, client label and the '
  'late reason; at most 500, overdue first. reports.all only (app.report_window, first); security '
  'definer, every read filtered by the caller''s organization.';

revoke all on function public.report_task_delays_v2(date, date) from public, anon, service_role;
grant execute on function public.report_task_delays_v2(date, date) to authenticated;
