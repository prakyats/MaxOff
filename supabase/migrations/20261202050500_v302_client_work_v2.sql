-- v3.0.2, undated deliverables count (owner 1 Dec 2026): Reports → Client work → By client.
-- report_client_work placed a deliverable by its planned date alone, so an undated one was never
-- planned in a period and never overdue. report_client_work_v2 places each by its period date
-- (app.deliverable_period_date) and reads its status from the undated-aware
-- app.deliverable_status: an undated one past its period end is overdue now (decision 4); an open
-- undated one in a working project, its period not ended, is "no date" (decision 3), a new column.
-- Expand-only: v1 stays as it was.

create function public.report_client_work_v2(p_from date, p_to date)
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
  per_client as (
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

comment on function public.report_client_work_v2(date, date) is
  'v3.0.2 (owner 1 Dec 2026): report_client_work with every deliverable placed by '
  'app.deliverable_period_date: planned in the period (not cancelled or carried), done, done on time '
  '(approved on or before its period date), done in the period, overdue now (an undated one past its '
  'period end included), no date now (open, working, undated, period not ended), on hold now, '
  'projects completed. Counts only. reports.all only (app.report_window); security invoker.';

revoke all on function public.report_client_work_v2(date, date) from public, anon, service_role;
grant execute on function public.report_client_work_v2(date, date) to authenticated;
