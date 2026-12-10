-- v3.0, the Owner's client deliverable summary (owner 30 Nov 2026: "the owner should be able to
-- see the client deliverable summary section in the client's page"). One client's deliverables
-- for an IST period, for the Overview of that client's page. Owner only: the same guard as the
-- other report functions (`app.report_window`: reports.all, at most 366 days).
--
--   report_client_deliverables(p_client_id, p_from, p_to) one row:
--     planned            deliverables planned in the period (not cancelled or carried)
--     done               of those, done or approved
--     done_on_time       of those, approved on or before the planned date
--     pending            of those, not done (overdue ones included: owner 29 Nov)
--     pending_overdue    of the pending, past the planned date with the project working and not
--                        held (the bar's overdue mark)
--     overdue_now        every open deliverable of the client past its planned date, project
--                        working and not held (as report_client_work)
--     on_hold            open deliverables of the client's held projects
--     projects_completed the client's projects completed in the period
--
-- The same definitions as report_client_work (20261125121000), for one client, so the summary and
-- the report's card for that client agree. Security invoker (each table's policy decides), stable,
-- empty search_path. Counts only, never money (invariant 2). A new function only (expand-only).

create function public.report_client_deliverables(p_client_id uuid, p_from date, p_to date)
returns table (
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
  if p_client_id is null then
    perform app.fail('VALIDATION', 'Choose a client.');
  end if;
  return query
  with items as (
    select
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
    where p.client_id = p_client_id
      and ((i.planned_date between p_from and p_to)
        or (i.state = 'open' and (p.held_at is not null or i.planned_date < v_today)))
  )
  select
    count(*) filter (where x.is_planned)::integer,
    count(*) filter (where x.is_planned and x.is_done)::integer,
    count(*) filter (where x.is_planned and x.is_on_time)::integer,
    count(*) filter (where x.is_planned and not x.is_done)::integer,
    count(*) filter (where x.is_planned and not x.is_done and x.is_overdue)::integer,
    count(*) filter (where x.is_overdue)::integer,
    count(*) filter (where x.is_held)::integer,
    (select count(*)::integer from public.projects c
      where c.client_id = p_client_id and c.state = 'completed' and c.completed_at <@ v_window)
  from items x;
end;
$$;

comment on function public.report_client_deliverables(uuid, date, date) is
  'v3.0 (owner 30 Nov 2026): one client''s deliverables for an IST period, for the Owner''s summary '
  'on the client''s page: planned (not cancelled or carried), done, done on time, pending (planned '
  'and not done, overdue included), pending_overdue, overdue now, on hold now, projects completed. '
  'The same definitions as report_client_work. Counts only. reports.all only; security invoker.';

revoke all on function public.report_client_deliverables(uuid, date, date) from public, anon, service_role;
grant execute on function public.report_client_deliverables(uuid, date, date) to authenticated;
