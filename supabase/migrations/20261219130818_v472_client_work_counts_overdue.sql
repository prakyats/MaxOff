-- v4.7.2, the Owner's check of 19 Dec 2026 (DATA-MODEL §5 "client_work_counts"). Expand-only: the
-- function is replaced in place, same signature and columns; 20261219112029 stays as applied.
--
-- One definition of overdue everywhere (owner decision: a forgotten, uncarried leftover counts as
-- overdue): the Clients list's late, and so its Due, now use the rule the client's Overview and the
-- reports use (overdue_outside in client_board): an item's date is
-- app.deliverable_period_date(planned, the cycle's period end, the project's delivery date), and it
-- is late when app.deliverable_status(...) = 'overdue'. Before, late counted only items with a past
-- planned date, so a client whose open work was undated in an ended cycle read "Nothing due" while
-- its page said "+6 overdue from outside this period". next_planned takes the same date, so an
-- undated item whose cycle ends from on_date on is "due" on that day. A held project's items read
-- On hold, never late, as before (app.deliverable_status).
create or replace function public.client_work_counts(on_date date default app.today_ist())
returns table (
  client_id uuid,
  total integer,
  done integer,
  closed integer,
  open_items integer,
  late integer,
  next_planned date
)
language sql
stable
security invoker
set search_path = ''
as $$
  with working as (
    select p.id, p.client_id, p.held_at, p.state, p.delivery_date
    from public.projects p
    where p.state in ('open', 'in_progress')
  ),
  current_cycles as (
    select w.client_id,
           (count(*) filter (where i.state not in ('cancelled', 'carried')))::integer as total,
           (count(*) filter (where i.state in ('done', 'approved')))::integer as done,
           (count(*) filter (where i.state = 'cancelled'))::integer as closed
    from public.project_cycles c
    join working w on w.id = c.project_id
    join public.project_items i on i.cycle_id = c.id
    where c.period_start is null or (c.period_start <= on_date and c.period_end >= on_date)
    group by w.client_id
  ),
  open_items as (
    select w.client_id,
           app.deliverable_period_date(i.planned_date, c.period_end, w.delivery_date) as period_date,
           app.deliverable_status(
             i.state, i.planned_date,
             app.deliverable_period_date(i.planned_date, c.period_end, w.delivery_date),
             w.state, w.held_at, on_date) as status
    from public.project_cycles c
    join working w on w.id = c.project_id
    join public.project_items i on i.cycle_id = c.id
    where i.state = 'open'
  ),
  open_work as (
    select o.client_id,
           count(*)::integer as open_items,
           (count(*) filter (where o.status = 'overdue'))::integer as late,
           min(o.period_date) filter (where o.status in ('on_track', 'no_date')
             and o.period_date >= on_date) as next_planned
    from open_items o
    group by o.client_id
  )
  select coalesce(cc.client_id, ow.client_id),
         coalesce(cc.total, 0),
         coalesce(cc.done, 0),
         coalesce(cc.closed, 0),
         coalesce(ow.open_items, 0),
         coalesce(ow.late, 0),
         ow.next_planned
  from current_cycles cc
  full join open_work ow on ow.client_id = cc.client_id;
$$;

revoke all on function public.client_work_counts(date) from public, anon, service_role;
grant execute on function public.client_work_counts(date) to authenticated;
