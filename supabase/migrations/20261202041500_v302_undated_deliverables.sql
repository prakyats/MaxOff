-- v3.0.2, undated deliverables count (owner decisions 1 Dec 2026, docs/handoff/fix-undated-deliverables.md).
--
-- A deliverable's planned date stays optional (decision 1). Until now every count placed a
-- deliverable by its planned date alone, so an undated one (every blueprint copy, every carried
-- copy: kickoff 7 decision 12) was in no period, never overdue and, in the Admin rollup, "on
-- track". From here on:
--   * its PERIOD DATE is coalesce(planned_date, cycle.period_end, project.delivery_date)
--     (decision 2): a week spanning two months counts in the month it ends;
--   * "No date" is its own part: open, project working and not held, no planned date (decision 3,
--     amber, never red); "On track" needs a date;
--   * an undated one not done when its period has ended is OVERDUE (decision 4, amending kickoff 7
--     decision 10 for after the period only).
-- Expand-only: new functions beside the old ones; report_client_board stays as it was.

-- The one place a deliverable's period date is worked out.
create function app.deliverable_period_date(p_planned date, p_period_end date, p_delivery date)
returns date
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_planned, p_period_end, p_delivery);
$$;
comment on function app.deliverable_period_date(date, date, date) is
  'v3.0.2 (owner 1 Dec 2026, decision 2): the date a deliverable counts in: its planned date, else its '
  'cycle''s period end (a week spanning two months counts in the month it ends), else its project''s '
  'delivery date (one-time projects). Every count of deliverables by period uses this.';
revoke all on function app.deliverable_period_date(date, date, date) from public;
grant execute on function app.deliverable_period_date(date, date, date) to authenticated, service_role;

-- The glossary status, undated-aware: the same as the five-argument form, plus "no_date".
create function app.deliverable_status(
  p_state public.item_state, p_planned date, p_period date, p_project_state public.project_state,
  p_project_held timestamptz, p_today date)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_state in ('done', 'approved') then 'done'
    when p_state <> 'open' then null
    when p_project_held is not null then 'on_hold'
    when p_project_state not in ('open', 'in_progress') then 'on_track'
    when p_planned is not null and p_planned < p_today then 'overdue'
    when p_planned is null and p_period < p_today then 'overdue'
    when p_planned is null then 'no_date'
    else 'on_track' end;
$$;
comment on function app.deliverable_status(public.item_state, date, date, public.project_state, timestamptz, date) is
  'v3.0.2 glossary (deliverables), undated-aware: done; on_hold (open, project held); overdue (open, project '
  'working: planned date before p_today, or undated and its period date before p_today: decision 4); '
  'no_date (open, project working, undated, period not ended: decision 3); on_track (any other open one, '
  'which then has a date). Cancelled and carried: null. p_period is app.deliverable_period_date.';
revoke all on function app.deliverable_status(public.item_state, date, date, public.project_state, timestamptz, date) from public;
grant execute on function app.deliverable_status(public.item_state, date, date, public.project_state, timestamptz, date)
  to authenticated, service_role;

-- The client board, every deliverable placed by its period date, with "No date" as its own part:
-- done + overdue + no_date + on_track + held = planned.
create function public.report_client_board_v2(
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
  ),
  items as (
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
  per_client as (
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

comment on function public.report_client_board_v2(date, date, date, date, uuid) is
  'v3.0.2 (owner 1 Dec 2026): report_client_board with every deliverable placed by '
  'app.deliverable_period_date and "No date" as its own part: done + overdue + no_date + held + '
  'on_track = planned; an undated one past its period end is overdue. Counts only. reports.all only '
  '(app.report_window); security invoker.';

revoke all on function public.report_client_board_v2(date, date, date, date, uuid) from public, anon, service_role;
grant execute on function public.report_client_board_v2(date, date, date, date, uuid) to authenticated;
