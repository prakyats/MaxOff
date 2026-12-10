-- v3.0, Reports → Client work "By Admin" (owner decision 29 Nov 2026, #89 7252669735): each
-- client's deliverables for an IST period with the client's current Admin, so the page can group
-- them by Admin ("Unassigned" for a client without one). The same definitions as
-- report_client_work and report_client_deliverables, plus per client:
--   admin_id         the client's Admin now (clients.admin_id), null when none
--   pending          planned and not done (overdue included: owner 29 Nov)
--   pending_overdue  of the pending, past the planned date with the project working and not held
-- Security invoker (each table's policy decides), stable, empty search_path, reports.all only
-- (app.report_window). Counts only, never money (invariant 2). A new function only (expand-only).

create function public.report_client_work_by_admin(p_from date, p_to date)
returns table (
  client_id uuid,
  client_name text,
  admin_id uuid,
  planned integer,
  done integer,
  done_on_time integer,
  pending integer,
  pending_overdue integer,
  overdue_now integer,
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
  with items as (
    select p.client_id,
      (i.planned_date between p_from and p_to and i.state not in ('cancelled', 'carried'))
        as is_planned,
      i.state in ('done', 'approved') as is_done,
      (i.state = 'approved'
        and (i.approved_at at time zone 'Asia/Kolkata')::date <= i.planned_date) as is_on_time,
      (i.state = 'open' and p.held_at is null and p.state in ('open', 'in_progress')
        and i.planned_date < v_today) as is_overdue,
      (i.state = 'open' and p.held_at is not null) as is_held
    from public.project_items i
    join public.projects p on p.id = i.project_id
    where (i.planned_date between p_from and p_to)
       or (i.state = 'open' and (p.held_at is not null or i.planned_date < v_today))
  ),
  per_client as (
    select x.client_id,
      count(*) filter (where x.is_planned)::integer as planned,
      count(*) filter (where x.is_planned and x.is_done)::integer as done,
      count(*) filter (where x.is_planned and x.is_on_time)::integer as done_on_time,
      count(*) filter (where x.is_planned and not x.is_done)::integer as pending,
      count(*) filter (where x.is_planned and not x.is_done and x.is_overdue)::integer
        as pending_overdue,
      count(*) filter (where x.is_overdue)::integer as overdue_now,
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
  select c.id, c.name, c.admin_id,
    coalesce(w.planned, 0), coalesce(w.done, 0), coalesce(w.done_on_time, 0),
    coalesce(w.pending, 0), coalesce(w.pending_overdue, 0), coalesce(w.overdue_now, 0),
    coalesce(w.on_hold, 0), coalesce(k.projects_completed, 0)
  from public.clients c
  left join per_client w on w.client_id = c.id
  left join completed k on k.client_id = c.id
  where w.client_id is not null or k.client_id is not null
  order by lower(c.name), c.id;
end;
$$;

comment on function public.report_client_work_by_admin(date, date) is
  'v3.0 (owner 29 Nov 2026, By Admin): report_client_work per client with the client''s current '
  'Admin (admin_id, null when none), pending (planned and not done, overdue included) and '
  'pending_overdue. Counts only. reports.all only; security invoker.';

revoke all on function public.report_client_work_by_admin(date, date) from public, anon, service_role;
grant execute on function public.report_client_work_by_admin(date, date) to authenticated;
