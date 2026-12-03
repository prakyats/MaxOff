-- v3.7 "Reports landing, final" (owner-approved 3 Dec 2026; advisor answers 3 Dec): the Work card's
-- footer counts in one read. report_work_stuck_count's two counts (the same body: deliverables
-- waiting more than 3 days at their next stage, total and red at 5 days or more), plus
-- unplanned_clients: the Active clients (state 'active', not archived: the Clients list's Active)
-- with no live deliverable (not cancelled, not carried) counted in this IST month by
-- app.deliverable_period_date, the date every report places a deliverable in. The page swaps
-- report_work_stuck_count for this one (same read count); the old function stays (expand-only).
-- It also returns the month's working days (all, before today, up to and including today) for the
-- Work card's "n working days left, including today" and clock, and the Team card's "of 144 days"
-- (advisor 3 Dec, (l): no new read).
-- reports.all only (app.report_window first). SECURITY DEFINER (advisor 3 Dec, on the
-- report_admin_facts_v2 terms): app.is_working_day is not the caller's to execute since phase-v75's
-- v75_definer_grants, so RLS is bypassed and every read is filtered by the caller's organization
-- explicitly; search_path empty; authenticated only; counts only.

create function public.report_landing_work()
returns table (
  total integer,
  red integer,
  unplanned_clients integer,
  working_days integer,
  working_days_gone integer,
  working_days_so_far integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := app.today_ist();
  v_from date := date_trunc('month', v_today)::date;
  v_to date := (date_trunc('month', v_today) + interval '1 month - 1 day')::date;
  -- The guard first (reports.all, the period bounded): RLS is bypassed below, so every read is
  -- filtered by the caller's organization explicitly.
  v_window tstzrange := app.report_window(v_from, v_to);
  v_org uuid := app.current_org_id();
  v_now timestamptz := now();
begin
  return query
  with month_days as materialized (
    select g.d::date as d
    from generate_series(v_from, v_to, interval '1 day') g(d)
    where app.is_working_day(g.d::date) is not false
  ),
  open_items as (
    select i.id, i.created_at, cy.period_start
    from public.project_items i
    join public.projects p on p.id = i.project_id
    left join public.project_cycles cy on cy.id = i.cycle_id
    where i.org_id = v_org and p.org_id = v_org
      and i.state = 'open'
      and p.state in ('open', 'in_progress')
      and p.held_at is null
  ),
  ordered as (
    select s.item_id, s.done_at,
      row_number() over w as rank,
      max(s.done_at) over (w rows between unbounded preceding and 1 preceding) as previous_tick
    from public.project_item_stage_list s
    join open_items o on o.id = s.item_id
    where s.org_id = v_org and s.archived_at is null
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
    where i.org_id = v_org and p.org_id = v_org
      and i.state not in ('cancelled', 'carried')
      and app.deliverable_period_date(i.planned_date, c.period_end, p.delivery_date)
        between v_from and v_to
  )
  select
    (select count(*) from stuck)::integer,
    (select count(*) filter (where round(s.days::numeric, 1) >= 5) from stuck s)::integer,
    (select count(*) from public.clients k
      where k.org_id = v_org and k.state = 'active' and k.archived_at is null
        and not exists (select 1 from planned_clients pc where pc.client_id = k.id))::integer,
    (select count(*) from month_days)::integer,
    (select count(*) from month_days m where m.d < v_today)::integer,
    (select count(*) from month_days m where m.d <= v_today)::integer;
end;
$$;

comment on function public.report_landing_work() is
  'v3.7 the Reports landing''s Work card: total and red as report_work_stuck_count (deliverables '
  'waiting more than 3 days at their next stage; red at 5 days or more), and unplanned_clients: '
  'Active clients with no live deliverable counted in this IST month (app.deliverable_period_date), '
  'and the month''s working days: all, before today, and up to and including today (app.is_working_day). '
  'reports.all only (app.report_window, first); security definer (app.is_working_day is not the '
  'caller''s to execute since v75_definer_grants), every read filtered by the caller''s organization.';

revoke all on function public.report_landing_work() from public, anon, service_role;
grant execute on function public.report_landing_work() to authenticated;
