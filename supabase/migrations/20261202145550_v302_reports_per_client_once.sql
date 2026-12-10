-- v3.0.2 speed (same-machine A/B on the measure seed, 2 Dec 2026): report_client_board_v2 and
-- report_client_work_v2 took 2.2 s and 0.57 s (v1: 17 ms and 9 ms). Under the row policy the planner
-- estimates one client and joins the per-client aggregate inside a nested loop, so the aggregate (each
-- row through app.deliverable_status) ran once per client, 40 times. The bodies are unchanged except
-- that per_client is a materialized CTE in both (the aggregate runs once) and the board's items too
-- (its counts read each status a dozen times) and the period window is applied to
-- the planned date before the joins (only undated deliverables need their cycle). Same signatures.
--
-- The two v3.0.2 helpers become PL/pgSQL (ARCHITECTURE §205): a `language sql` helper with
-- `set search_path` is never inlined and plans its body again on every call; these run once per
-- deliverable in every report. Same signatures, same results (pgTAP 144 §6f, 151 §8), immutable,
-- invoker, the empty search_path and the grants kept.

create or replace function app.deliverable_period_date(p_planned date, p_period_end date, p_delivery date)
returns date
language plpgsql
immutable
set search_path = ''
as $$
begin
  return coalesce(p_planned, p_period_end, p_delivery);
end;
$$;

create or replace function app.deliverable_status(
  p_state public.item_state, p_planned date, p_period date, p_project_state public.project_state,
  p_project_held timestamptz, p_today date)
returns text
language plpgsql
immutable
set search_path = ''
as $$
begin
  return case
    when p_state in ('done', 'approved') then 'done'
    when p_state <> 'open' then null
    when p_project_held is not null then 'on_hold'
    when p_project_state not in ('open', 'in_progress') then 'on_track'
    when p_planned is not null and p_planned < p_today then 'overdue'
    when p_planned is null and p_period < p_today then 'overdue'
    when p_planned is null then 'no_date'
    else 'on_track' end;
end;
$$;

create or replace function public.report_client_board_v2(
  p_from date, p_to date, p_prev_from date, p_prev_to date, p_client_id uuid default null
)
returns table (
  client_id uuid,
  client_name text,
  admin_id uuid,
  planned integer,
  done integer,
  overdue integer,
  no_date integer,
  held integer,
  on_track integer,
  done_on_time integer,
  overdue_outside integer,
  oldest_overdue_days integer,
  due_so_far integer,
  due_next_3_days integer,
  projects_completed integer,
  prev_planned integer,
  prev_done integer,
  prev_done_on_time integer,
  prev_open integer
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_window tstzrange := app.report_window(p_from, p_to);
  v_prev tstzrange := app.report_window(p_prev_from, p_prev_to);
  v_today date := app.today_ist();
begin
  return query
  with dated as (
    select p.client_id, i.state, i.planned_date, i.approved_at, p.held_at,
      p.state as project_state,
      app.deliverable_period_date(i.planned_date, c.period_end, p.delivery_date) as period_date
    from public.project_items i
    join public.projects p on p.id = i.project_id
    left join public.project_cycles c on c.id = i.cycle_id
    where (p_client_id is null or p.client_id = p_client_id)
      -- A dated deliverable's period date is its planned date, so the window is applied to it
      -- first (the planned_date index); only undated ones need their cycle or delivery date.
      -- Equivalent to the filter in items below.
      and (i.planned_date is null
        or i.planned_date between p_from and p_to
        or i.planned_date between p_prev_from and p_prev_to
        or (i.state = 'open' and i.planned_date <= v_today + 3))
  ),
  items as materialized (
    select d.client_id, d.period_date,
      d.state not in ('cancelled', 'carried') as is_live,
      app.deliverable_status(d.state, d.planned_date, d.period_date, d.project_state, d.held_at, v_today)
        as status,
      -- On time: approved on or before the date it counts in.
      (d.state = 'approved'
        and (d.approved_at at time zone 'Asia/Kolkata')::date <= d.period_date) as is_on_time
    from dated d
    where (d.period_date between p_from and p_to)
      or (d.period_date between p_prev_from and p_prev_to)
      or (d.state = 'open' and (d.period_date is null or d.period_date <= v_today + 3))
  ),
  marked as (
    select x.*,
      (x.is_live and x.period_date between p_from and p_to) as in_period,
      (x.is_live and x.period_date between p_prev_from and p_prev_to) as in_prev
    from items x
  ),
  per_client as materialized (
    select m.client_id,
      count(*) filter (where m.in_period)::integer as planned,
      count(*) filter (where m.in_period and m.status = 'done')::integer as done,
      count(*) filter (where m.in_period and m.status = 'overdue')::integer as overdue,
      count(*) filter (where m.in_period and m.status = 'no_date')::integer as no_date,
      count(*) filter (where m.in_period and m.status = 'on_hold')::integer as held,
      count(*) filter (where m.in_period and m.status = 'on_track')::integer as on_track,
      count(*) filter (where m.in_period and m.is_on_time)::integer as done_on_time,
      count(*) filter (where m.status = 'overdue' and not m.in_period)::integer as overdue_outside,
      max(v_today - m.period_date) filter (where m.status = 'overdue')::integer as oldest_overdue_days,
      count(*) filter (where m.in_period and m.period_date <= v_today)::integer as due_so_far,
      count(*) filter (where m.status in ('on_track', 'no_date')
        and m.period_date between v_today and v_today + 3)::integer as due_next_3_days,
      count(*) filter (where m.in_prev)::integer as prev_planned,
      count(*) filter (where m.in_prev and m.status = 'done')::integer as prev_done,
      count(*) filter (where m.in_prev and m.is_on_time)::integer as prev_done_on_time,
      count(*) filter (where m.in_prev and m.status is distinct from 'done')::integer as prev_open
    from marked m
    group by m.client_id
  ),
  completed as (
    select p.client_id, count(*)::integer as projects_completed
    from public.projects p
    where (p_client_id is null or p.client_id = p_client_id)
      and p.state = 'completed' and p.completed_at <@ v_window
    group by p.client_id
  )
  select c.id, c.name, c.admin_id,
    coalesce(w.planned, 0), coalesce(w.done, 0), coalesce(w.overdue, 0), coalesce(w.no_date, 0),
    coalesce(w.held, 0), coalesce(w.on_track, 0), coalesce(w.done_on_time, 0),
    coalesce(w.overdue_outside, 0), w.oldest_overdue_days, coalesce(w.due_so_far, 0),
    coalesce(w.due_next_3_days, 0), coalesce(k.projects_completed, 0), coalesce(w.prev_planned, 0),
    coalesce(w.prev_done, 0), coalesce(w.prev_done_on_time, 0), coalesce(w.prev_open, 0)
  from public.clients c
  left join per_client w on w.client_id = c.id
  left join completed k on k.client_id = c.id
  where (p_client_id is null or c.id = p_client_id)
    and (p_client_id is not null or w.client_id is not null or k.client_id is not null)
  order by lower(c.name), c.id;
end;
$$;

create or replace function public.report_client_work_v2(p_from date, p_to date)
returns table (
  client_id uuid,
  client_name text,
  planned integer,
  done integer,
  done_on_time integer,
  done_in_period integer,
  overdue_now integer,
  no_date integer,
  on_hold integer,
  projects_completed integer
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_window tstzrange := app.report_window(p_from, p_to);
  v_today date := app.today_ist();
begin
  return query
  with dated as (
    select p.client_id, i.state, i.approved_at, i.done_at,
      app.deliverable_period_date(i.planned_date, c.period_end, p.delivery_date) as period_date,
      app.deliverable_status(i.state, i.planned_date,
        app.deliverable_period_date(i.planned_date, c.period_end, p.delivery_date),
        p.state, p.held_at, v_today) as status
    from public.project_items i
    join public.projects p on p.id = i.project_id
    left join public.project_cycles c on c.id = i.cycle_id
    -- A dated deliverable's period date is its planned date: the window first, on the planned
    -- date; only undated, open or recently finished ones go on. Equivalent to the filter in items.
    where i.planned_date is null
      or i.planned_date between p_from and p_to
      or i.state = 'open'
      or coalesce(i.approved_at, i.done_at) <@ v_window
  ),
  items as (
    select d.client_id,
      (d.period_date between p_from and p_to and d.state not in ('cancelled', 'carried')) as is_planned,
      d.status = 'done' as is_done,
      (d.state = 'approved'
        and (d.approved_at at time zone 'Asia/Kolkata')::date <= d.period_date) as is_on_time,
      (d.status = 'done' and coalesce(d.approved_at, d.done_at) <@ v_window) as done_now,
      d.status = 'overdue' as is_overdue,
      d.status = 'no_date' as is_no_date,
      d.status = 'on_hold' as is_held
    from dated d
    where (d.period_date between p_from and p_to)
       or coalesce(d.approved_at, d.done_at) <@ v_window
       or d.status in ('overdue', 'no_date', 'on_hold')
  ),
  per_client as materialized (
    select x.client_id,
      count(*) filter (where x.is_planned)::integer as planned,
      count(*) filter (where x.is_planned and x.is_done)::integer as done,
      count(*) filter (where x.is_planned and x.is_on_time)::integer as done_on_time,
      count(*) filter (where x.done_now)::integer as done_in_period,
      count(*) filter (where x.is_overdue)::integer as overdue_now,
      count(*) filter (where x.is_no_date)::integer as no_date,
      count(*) filter (where x.is_held)::integer as on_hold
    from items x
    group by x.client_id
  ),
  completed as (
    select p.client_id, count(*)::integer as projects_completed
    from public.projects p
    where p.state = 'completed' and p.completed_at <@ v_window
    group by p.client_id
  )
  select c.id, c.name,
    coalesce(w.planned, 0), coalesce(w.done, 0), coalesce(w.done_on_time, 0),
    coalesce(w.done_in_period, 0), coalesce(w.overdue_now, 0), coalesce(w.no_date, 0),
    coalesce(w.on_hold, 0), coalesce(k.projects_completed, 0)
  from public.clients c
  left join per_client w on w.client_id = c.id
  left join completed k on k.client_id = c.id
  where w.client_id is not null or k.client_id is not null
  order by lower(c.name), c.id;
end;
$$;
