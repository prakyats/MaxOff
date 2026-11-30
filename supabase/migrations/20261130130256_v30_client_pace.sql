-- v3.0, Client work "By Admin" v2 (owner 30 Nov 2026: "at a glance the current scenario, how
-- much is pending, each Admin's progress"). Per client, the pace and trend figures the view adds
-- to report_client_work_by_admin, for an IST period and the period before it (the app passes the
-- previous calendar week or month, or the same length before a custom range):
--   due_so_far           planned in the period on or before today (not cancelled or carried)
--   due_next_3_days      open, planned from today to today + 3, project working and not held
--   oldest_overdue_days  the oldest open overdue deliverable's days past its planned date (null:
--                        none overdue)
--   prev_planned, prev_done, prev_done_on_time, prev_pending
--                        the previous period's planned, done, done on time and pending, by the
--                        same definitions as report_client_work_by_admin
-- Security invoker (each table's policy decides), stable, empty search_path, reports.all only
-- (app.report_window, both windows). Counts only, never money (invariant 2). A new function only
-- (expand-only).

create function public.report_client_pace(p_from date, p_to date, p_prev_from date, p_prev_to date)
returns table (
  client_id uuid,
  due_so_far integer,
  due_next_3_days integer,
  oldest_overdue_days integer,
  prev_planned integer,
  prev_done integer,
  prev_done_on_time integer,
  prev_pending integer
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
      (i.state = 'open' and p.held_at is null and p.state in ('open', 'in_progress')) as is_working
    from public.project_items i
    join public.projects p on p.id = i.project_id
    where (i.planned_date between p_from and p_to)
       or (i.planned_date between p_prev_from and p_prev_to)
       or (i.state = 'open' and i.planned_date <= v_today + 3)
  )
  select x.client_id,
    count(*) filter (where x.is_live and x.planned_date between p_from and least(p_to, v_today))::integer,
    count(*) filter (where x.is_working and x.planned_date between v_today and v_today + 3)::integer,
    max(v_today - x.planned_date) filter (where x.is_working and x.planned_date < v_today)::integer,
    count(*) filter (where x.is_live and x.planned_date between p_prev_from and p_prev_to)::integer,
    count(*) filter (where x.is_live and x.is_done and x.planned_date between p_prev_from and p_prev_to)::integer,
    count(*) filter (where x.is_live and x.is_on_time and x.planned_date between p_prev_from and p_prev_to)::integer,
    count(*) filter (where x.is_live and not x.is_done and x.planned_date between p_prev_from and p_prev_to)::integer
  from items x
  group by x.client_id;
end;
$$;

comment on function public.report_client_pace(date, date, date, date) is
  'v3.0 (owner 30 Nov 2026, By Admin v2): per client, due so far, due in the next 3 days, the '
  'oldest overdue''s days, and the previous period''s planned, done, done on time and pending. '
  'Counts only. reports.all only; security invoker.';

revoke all on function public.report_client_pace(date, date, date, date) from public, anon, service_role;
grant execute on function public.report_client_pace(date, date, date, date) to authenticated;
