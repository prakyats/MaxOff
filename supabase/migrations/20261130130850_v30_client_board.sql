-- v3.0, one source for the Owner's client figures (owner 30 Nov 2026: By Admin v2 and the client
-- summary; the advisor's display rules, the same day): per client, for an IST period and the
-- period before it, the period's planned deliverables split into four parts that ADD UP to
-- planned, so a card's numbers never overlap:
--   done        planned in the period and done or approved
--   overdue     planned in the period, not done, past its date, project working and not held
--   held        planned in the period, not done, its project on hold
--   on_track    the rest of the planned: not done, not yet due (or its project not working)
--   (done + overdue + held + on_track = planned)
-- and, kept out of that sum:
--   overdue_outside      open overdue deliverables planned outside the period (earlier ones)
--   oldest_overdue_days  the oldest open overdue deliverable's days past its date (null: none)
--   due_so_far           planned in the period on or before today
--   due_next_3_days      open, planned from today to today + 3, project working and not held
--   done_on_time         of the done, approved on or before the planned date
--   projects_completed   the client's projects completed in the period
--   prev_*               the previous period's planned, done, done on time and not done
-- p_client_id narrows it to one client (the client's page); null: every client with figures.
-- Planned excludes cancelled and carried deliverables. Security invoker (each table's policy
-- decides), stable, empty search_path, reports.all only (app.report_window, both windows). Counts
-- only, never money (invariant 2). A new function only (expand-only): it supersedes, for the app,
-- report_client_deliverables, report_client_work_by_admin and report_client_pace (20261130*),
-- which stay in place unused.

create function public.report_client_board(
  p_from date, p_to date, p_prev_from date, p_prev_to date, p_client_id uuid default null
)
returns table (
  client_id uuid,
  client_name text,
  admin_id uuid,
  planned integer,
  done integer,
  overdue integer,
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
  with items as (
    select p.client_id, i.planned_date,
      i.state not in ('cancelled', 'carried') as is_live,
      i.state in ('done', 'approved') as is_done,
      (i.state = 'approved'
        and (i.approved_at at time zone 'Asia/Kolkata')::date <= i.planned_date) as is_on_time,
      (i.state = 'open' and p.held_at is not null) as is_held,
      (i.state = 'open' and p.held_at is null and p.state in ('open', 'in_progress')) as is_working
    from public.project_items i
    join public.projects p on p.id = i.project_id
    where (p_client_id is null or p.client_id = p_client_id)
      and ((i.planned_date between p_from and p_to)
        or (i.planned_date between p_prev_from and p_prev_to)
        or (i.state = 'open' and i.planned_date <= v_today + 3))
  ),
  marked as (
    select x.*,
      (x.is_live and x.planned_date between p_from and p_to) as in_period,
      (x.is_live and x.planned_date between p_prev_from and p_prev_to) as in_prev,
      (x.is_working and x.planned_date < v_today) as is_overdue
    from items x
  ),
  per_client as (
    select m.client_id,
      count(*) filter (where m.in_period)::integer as planned,
      count(*) filter (where m.in_period and m.is_done)::integer as done,
      count(*) filter (where m.in_period and m.is_overdue)::integer as overdue,
      count(*) filter (where m.in_period and m.is_held)::integer as held,
      count(*) filter (where m.in_period and not m.is_done and not m.is_overdue and not m.is_held)::integer
        as on_track,
      count(*) filter (where m.in_period and m.is_on_time)::integer as done_on_time,
      count(*) filter (where m.is_overdue and not m.in_period)::integer as overdue_outside,
      max(v_today - m.planned_date) filter (where m.is_overdue)::integer as oldest_overdue_days,
      count(*) filter (where m.in_period and m.planned_date <= v_today)::integer as due_so_far,
      count(*) filter (where m.is_working and m.planned_date between v_today and v_today + 3)::integer
        as due_next_3_days,
      count(*) filter (where m.in_prev)::integer as prev_planned,
      count(*) filter (where m.in_prev and m.is_done)::integer as prev_done,
      count(*) filter (where m.in_prev and m.is_on_time)::integer as prev_done_on_time,
      count(*) filter (where m.in_prev and not m.is_done)::integer as prev_open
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
    coalesce(w.planned, 0), coalesce(w.done, 0), coalesce(w.overdue, 0), coalesce(w.held, 0),
    coalesce(w.on_track, 0), coalesce(w.done_on_time, 0), coalesce(w.overdue_outside, 0),
    w.oldest_overdue_days, coalesce(w.due_so_far, 0), coalesce(w.due_next_3_days, 0),
    coalesce(k.projects_completed, 0), coalesce(w.prev_planned, 0), coalesce(w.prev_done, 0),
    coalesce(w.prev_done_on_time, 0), coalesce(w.prev_open, 0)
  from public.clients c
  left join per_client w on w.client_id = c.id
  left join completed k on k.client_id = c.id
  where (p_client_id is null or c.id = p_client_id)
    and (p_client_id is not null or w.client_id is not null or k.client_id is not null)
  order by lower(c.name), c.id;
end;
$$;

comment on function public.report_client_board(date, date, date, date, uuid) is
  'v3.0 (owner 30 Nov 2026): per client (or one client), the period''s planned deliverables split '
  'into done, overdue, held and on track (they add up to planned), done on time, overdue outside '
  'the period, the oldest overdue''s days, due so far, due in the next 3 days, projects completed '
  'and the previous period''s planned, done, done on time and open. Counts only. reports.all only; '
  'security invoker.';

revoke all on function public.report_client_board(date, date, date, date, uuid) from public, anon, service_role;
grant execute on function public.report_client_board(date, date, date, date, uuid) to authenticated;
