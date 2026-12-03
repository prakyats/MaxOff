-- v3.4, the By Admin card's next action (owner 2 Dec 2026). The owner found "1 a day to finish" and
-- "Behind" beside "0 Overdue" unclear on the live card: the card's month line now ends with the next
-- thing to do (the oldest overdue deliverable, else what is due this week and the next one), and its
-- Overdue count shows the ones from earlier periods. report_admin_facts_v2 is report_admin_facts plus
-- those facts, in the same one read, beside the old function (expand-only).
--
-- Every status is v3.0.2's undated-aware one (app.deliverable_status with
-- app.deliverable_period_date, IST through app.today_ist()): a held project's deliverables never
-- count; an undated one is overdue once its period has ended.
--   overdue_earlier   open overdue deliverables whose period date is before p_from
--   oldest_overdue_*  the open overdue deliverable with the earliest period date (any period)
--   next_due_*        the open on-track deliverable with the earliest planned date from today
--   due_this_week     open on-track deliverables planned from today to Sunday of this IST week
-- Security definer (as report_admin_facts: app.client_items_overdue_due), app.report_window first so
-- only reports.all (the Owner) reads it, own organisation only. Counts, names and dates; never money.

create function public.report_admin_facts_v2(p_from date, p_to date)
returns table (
  admin_id uuid,
  sent_back integer,
  approve_median_hours numeric,
  escalated integer,
  told_at timestamptz,
  overdue_earlier integer,
  due_this_week integer,
  oldest_overdue_item_id uuid,
  oldest_overdue_project_id uuid,
  oldest_overdue_cycle_id uuid,
  oldest_overdue_client_id uuid,
  oldest_overdue_title text,
  oldest_overdue_client_name text,
  oldest_overdue_days integer,
  next_due_item_id uuid,
  next_due_project_id uuid,
  next_due_cycle_id uuid,
  next_due_client_id uuid,
  next_due_title text,
  next_due_client_name text,
  next_due_date date
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_window tstzrange := app.report_window(p_from, p_to);
  v_org uuid := app.current_org_id();
  v_owner uuid;
  v_today date := app.today_ist();
  -- Sunday of this IST week (weeks run Monday to Sunday, as the reports' Week).
  v_week_end date := v_today + (7 - extract(isodow from v_today)::integer);
begin
  v_owner := app.org_owner_id(v_org);
  return query
  with base as (
    select f.admin_id as card, f.sent_back, f.approve_median_hours, f.escalated, f.told_at
    from public.report_admin_facts(p_from, p_to) f
  ),
  cl as (
    select c.id, c.name,
      case when c.admin_id is null or c.admin_id = v_owner then null else c.admin_id end as card
    from public.clients c
    where c.org_id = v_org
  ),
  open_items as (
    select cl.card, i.id, i.project_id, i.cycle_id, p.client_id, i.title, cl.name as client_name,
      i.planned_date,
      app.deliverable_period_date(i.planned_date, cy.period_end, p.delivery_date) as period_date,
      app.deliverable_status(i.state, i.planned_date,
        app.deliverable_period_date(i.planned_date, cy.period_end, p.delivery_date),
        p.state, p.held_at, v_today) as status
    from public.project_items i
    join public.projects p on p.id = i.project_id
    join cl on cl.id = p.client_id
    left join public.project_cycles cy on cy.id = i.cycle_id
    where i.org_id = v_org and i.state = 'open'
  ),
  counts as (
    select o.card,
      count(*) filter (where o.status = 'overdue' and o.period_date < p_from)::integer as overdue_earlier,
      count(*) filter (where o.status = 'on_track'
        and o.planned_date between v_today and v_week_end)::integer as due_this_week
    from open_items o
    group by o.card
  ),
  oldest as (
    select distinct on (o.card) o.card, o.id, o.project_id, o.cycle_id, o.client_id, o.title,
      o.client_name, (v_today - o.period_date)::integer as days
    from open_items o
    where o.status = 'overdue'
    order by o.card, o.period_date, lower(o.client_name), lower(o.title), o.id
  ),
  next_due as (
    select distinct on (o.card) o.card, o.id, o.project_id, o.cycle_id, o.client_id, o.title,
      o.client_name, o.planned_date
    from open_items o
    where o.status = 'on_track' and o.planned_date >= v_today
    order by o.card, o.planned_date, lower(o.client_name), lower(o.title), o.id
  ),
  cards as (
    select b.card from base b
    union select c.card from counts c
      where c.overdue_earlier > 0 or c.due_this_week > 0
    union select o.card from oldest o
    union select n.card from next_due n
  )
  select k.card, coalesce(b.sent_back, 0), b.approve_median_hours, coalesce(b.escalated, 0), b.told_at,
    coalesce(c.overdue_earlier, 0), coalesce(c.due_this_week, 0),
    o.id, o.project_id, o.cycle_id, o.client_id, o.title, o.client_name, o.days,
    n.id, n.project_id, n.cycle_id, n.client_id, n.title, n.client_name, n.planned_date
  from cards k
  left join base b on b.card is not distinct from k.card
  left join counts c on c.card is not distinct from k.card
  left join oldest o on o.card is not distinct from k.card
  left join next_due n on n.card is not distinct from k.card
  order by k.card nulls last;
end;
$$;

comment on function public.report_admin_facts_v2(date, date) is
  'v3.4 (owner 2 Dec 2026, the By Admin card''s next action): report_admin_facts plus, per card '
  '(null: Yours), undated-aware and IST: overdue_earlier (open overdue, period date before p_from), the '
  'oldest overdue deliverable (item, project, cycle, client, title, client name, days), the next due '
  'one (planned from today) and due_this_week (on track, today to Sunday). Held projects never count. '
  'reports.all only (app.report_window, first); security definer; own org only. Never money.';

revoke all on function public.report_admin_facts_v2(date, date) from public, anon, service_role;
grant execute on function public.report_admin_facts_v2(date, date) to authenticated;
