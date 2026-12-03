-- v3.7 "Reports landing, final" (owner-approved 3 Dec 2026; advisor answers 3 Dec): the Work card's
-- footer counts in one read. report_work_stuck_count's two counts (the same body: deliverables
-- waiting more than 3 days at their next stage, total and red at 5 days or more), plus
-- unplanned_clients: the Active clients (state 'active', not archived: the Clients list's Active)
-- with no live deliverable (not cancelled, not carried) counted in this IST month by
-- app.deliverable_period_date, the date every report places a deliverable in. The page swaps
-- report_work_stuck_count for this one (same read count); the old function stays (expand-only).
-- reports.all only (app.report_window first), security invoker, read only.

create function public.report_landing_work()
returns table (total integer, red integer, unplanned_clients integer)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_today date := app.today_ist();
  v_from date := date_trunc('month', v_today)::date;
  v_to date := (date_trunc('month', v_today) + interval '1 month - 1 day')::date;
  v_window tstzrange := app.report_window(v_from, v_to);
  v_now timestamptz := now();
begin
  return query
  with open_items as (
    select i.id, i.created_at, cy.period_start
    from public.project_items i
    join public.projects p on p.id = i.project_id
    left join public.project_cycles cy on cy.id = i.cycle_id
    where i.state = 'open'
      and p.state in ('open', 'in_progress')
      and p.held_at is null
  ),
  ordered as (
    select s.item_id, s.done_at,
      row_number() over w as rank,
      max(s.done_at) over (w rows between unbounded preceding and 1 preceding) as previous_tick
    from public.project_item_stage_list s
    join open_items o on o.id = s.item_id
    where s.archived_at is null
    window w as (
      partition by s.item_id
      order by (s.group_label is not null),
        coalesce(s.group_position, '') collate "C",
        coalesce(s.group_label, '') collate "C",
        s.position collate "C",
        s.id
    )
  ),
  next_stage as (
    select distinct on (o.item_id) o.item_id, o.previous_tick
    from ordered o
    where o.done_at is null
    order by o.item_id, o.rank
  ),
  waiting as (
    select o.id as item_id,
      extract(epoch from v_now - coalesce(
        n.previous_tick, app.ist_day_start(o.period_start), o.created_at
      )) / 86400 as days
    from next_stage n
    join open_items o on o.id = n.item_id
  ),
  stuck as (
    select w.days
    from waiting w
    where w.days > 3
    order by w.days desc, w.item_id
    limit 200
  ),
  planned_clients as (
    select distinct p.client_id
    from public.project_items i
    join public.projects p on p.id = i.project_id
    left join public.project_cycles c on c.id = i.cycle_id
    where i.state not in ('cancelled', 'carried')
      and app.deliverable_period_date(i.planned_date, c.period_end, p.delivery_date)
        between v_from and v_to
  )
  select
    (select count(*) from stuck)::integer,
    (select count(*) filter (where round(s.days::numeric, 1) >= 5) from stuck s)::integer,
    (select count(*) from public.clients k
      where k.state = 'active' and k.archived_at is null
        and not exists (select 1 from planned_clients pc where pc.client_id = k.id))::integer;
end;
$$;

comment on function public.report_landing_work() is
  'v3.7 the Reports landing''s Work card: total and red as report_work_stuck_count (deliverables '
  'waiting more than 3 days at their next stage; red at 5 days or more), and unplanned_clients: '
  'Active clients with no live deliverable counted in this IST month (app.deliverable_period_date). '
  'reports.all only (app.report_window, first); security invoker.';

revoke all on function public.report_landing_work() from public, anon, service_role;
grant execute on function public.report_landing_work() to authenticated;
