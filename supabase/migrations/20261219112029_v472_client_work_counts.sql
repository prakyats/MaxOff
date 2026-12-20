-- v4.7.2 (the Owner's audit of 19 Dec 2026; DATA-MODEL §5 "client_work_counts"). Expand-only: a new
-- function; client_work_summary is left as it is (no longer read).
--
-- The Clients list's work column and Due. total, done and closed stay the current cycles' (the
-- "9/12 done" of this cycle), as client_work_summary gives them. open_items, late and next_planned
-- count every open item of the client's working projects in ANY cycle: a deliverable left open in
-- last month's cycle was missing from the list ("Nothing due") while the client's Overview counted it
-- ("+5 overdue from outside this period"), and the list's open count fell short of the project's
-- unfinished count. late still leaves out a held project's items (they read On hold).
create function public.client_work_counts(on_date date default app.today_ist())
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
    select p.id, p.client_id, p.held_at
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
  open_work as (
    select w.client_id,
           count(*)::integer as open_items,
           (count(*) filter (where i.planned_date < on_date and w.held_at is null))::integer as late,
           min(i.planned_date) filter (where i.planned_date >= on_date) as next_planned
    from public.project_cycles c
    join working w on w.id = c.project_id
    join public.project_items i on i.cycle_id = c.id
    where i.state = 'open'
    group by w.client_id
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
