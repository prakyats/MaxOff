-- v3.5 "Month close": the snapshot's Remaining means only work still open (owner decision 3 Dec 2026, relayed
-- by the advisor; DATA-MODEL §9a). Remaining = potential − achieved − on hold − closed not achieved, floored
-- at 0, through v3.6's ONE definition (app.revenue_parts for a line's split, app.revenue_open for a level):
--   - each retainer cycle and one-time line stores potential, achieved, on_hold, closed_not_achieved and
--     remaining (= that line's open work), from app.revenue_parts(potential, achieved, held,
--     closed_not_achieved);
--   - the totals, each by_client and each by_category store the same four parts SUMMED, and remaining =
--     app.revenue_open of those summed parts (never a sum of the lines' remaining);
--   - revenue.remaining_basis = 'open' says which Remaining a document holds (a document without it holds the
--     earlier "potential − achieved"; none exists in production).
-- app.revenue_cycles' own `remaining` (potential − achieved) is no longer copied into the snapshot.
-- Everything else in the document is unchanged: the same lines, ids, order and keys; schema stays 1 (keys
-- are added, none removed: DATA-MODEL §9a "same schema number while only keys are added").
--
-- EXPAND-ONLY: app.month_snapshot_build is replaced in place (same signature; `create or replace` keeps its
-- grants: service_role only). Saved snapshots are never rewritten. The applied v3.5 migrations are untouched.
-- Append-only: never edit once applied.

create or replace function app.month_snapshot_build(p_org uuid, p_month date)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_month date := app.month_start(p_month);
  v_cycle_ids uuid[];
  v_cycles jsonb;
  v_projects jsonb;
  v_advances jsonb;
  v_totals jsonb;
  v_expenses jsonb;
  v_summary jsonb;
begin
  if p_org is null or v_month is null then
    perform app.fail('VALIDATION', 'Pick a month.');
  end if;
  if not (select app.has_permission('finance.view'))
     or (select c.org_id from app.current_member() c) is distinct from p_org then
    perform app.fail('FORBIDDEN', 'Only the Owner closes a month.');
  end if;

  -- The month's retainer cycles, first, so only their deliverables are valued (as revenue_month_read).
  select coalesce(array_agg(c.id order by c.id), '{}'::uuid[]) into v_cycle_ids
  from public.project_cycles c
  join public.projects p on p.id = c.project_id and p.recurrence <> 'one_time'
  where c.org_id = p_org
    and c.period_start >= v_month and c.period_start < (v_month + interval '1 month')::date;

  -- Retainer cycles, each with its deliverables (value, method, approval) and its override.
  with items as (
    select v.cycle_id,
      jsonb_agg(jsonb_build_object(
        'item_id', v.item_id, 'title', v.title, 'position', v.position, 'kind', v.kind, 'method', v.method,
        'value', v.value, 'in_potential', v.in_potential, 'achieved', v.achieved,
        'closed_not_achieved', v.closed_not_achieved, 'leaf_item_id', v.leaf_item_id, 'leaf_state', v.leaf_state,
        'approved_at', v.leaf_approved_at, 'approved_by', l.approved_by)
        order by v.item_id) as list
    from app.item_values(v_cycle_ids) v
    left join public.project_items l on l.id = v.leaf_item_id
    group by v.cycle_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'cycle_id', c.cycle_id, 'label', c.label, 'period_start', c.period_start, 'period_end', c.period_end,
      'client_id', c.client_id, 'client_name', cl.name, 'project_id', c.project_id, 'project_name', p.name,
      'category', c.billing_category, 'amount', c.amount, 'potential', c.potential,
      'achieved_calculated', c.achieved_calculated, 'achieved', c.achieved,
      'override', case when o.id is null then null else jsonb_build_object(
        'id', o.id, 'calculated_value', o.calculated_value, 'adjusted_value', o.adjusted_value, 'note', o.note,
        'by_id', o.by_id, 'at', o.at) end,
      'on_hold', r.on_hold, 'closed_not_achieved', r.closed_not_achieved, 'remaining', r.open,
      'added_value', c.added_value, 'added_count', c.added_count, 'not_priced_count', c.not_priced_count,
      'plan_count', c.plan_count, 'done_count', c.done_count, 'held', c.held,
      'billing_status', c.billing_status, 'billed_on', c.billed_on, 'billing_note', c.billing_note,
      'items', coalesce(i.list, '[]'::jsonb))
      order by c.period_start, c.cycle_id), '[]'::jsonb)
  into v_cycles
  from app.revenue_cycles(v_cycle_ids) c
  cross join lateral app.revenue_parts(c.potential, c.achieved, c.held, c.closed_not_achieved) r
  join public.projects p on p.id = c.project_id
  join public.clients cl on cl.id = c.client_id
  left join public.revenue_overrides o on o.id = c.override_id
  left join items i on i.cycle_id = c.cycle_id
  where c.org_id = p_org;

  -- One-time projects sitting in the month, each split by app.revenue_parts as the cycles are.
  select coalesce(jsonb_agg(jsonb_build_object(
      'project_id', l.project_id, 'cycle_id', l.cycle_id, 'client_id', l.client_id, 'client_name', cl.name,
      'project_name', l.name, 'category', l.billing_category, 'state', l.state, 'delivery_date', l.delivery_date,
      'amount', l.amount, 'potential', l.potential, 'achieved_calculated', l.achieved_calculated,
      'achieved', l.achieved,
      'override', case when o.id is null then null else jsonb_build_object(
        'id', o.id, 'calculated_value', o.calculated_value, 'adjusted_value', o.adjusted_value, 'note', o.note,
        'by_id', o.by_id, 'at', o.at) end,
      'on_hold', r.on_hold, 'closed_not_achieved', r.closed_not_achieved, 'remaining', r.open,
      'was_due', l.was_due, 'ready_to_complete', l.ready_to_complete, 'held', l.held,
      'advances_kept', l.advances_kept, 'advances_returned', l.advances_returned,
      'billing_status', l.billing_status, 'billed_on', l.billed_on, 'billing_note', l.billing_note)
      order by l.project_id), '[]'::jsonb)
  into v_projects
  from public.revenue_project_lines_v l
  cross join lateral app.revenue_parts(l.potential, l.achieved, l.held, l.closed_not_achieved) r
  join public.clients cl on cl.id = l.client_id
  left join public.revenue_overrides o on o.id = l.override_id
  where l.org_id = p_org and l.month = v_month;

  -- Advances received and returned in the month, each event in its own month.
  select coalesce(jsonb_agg(jsonb_build_object(
      'advance_id', a.advance_id, 'event', a.event, 'on_date', a.on_date, 'amount', a.amount, 'note', a.note,
      'returned', a.returned, 'client_id', a.client_id, 'client_name', cl.name, 'project_id', a.project_id,
      'project_name', p.name)
      order by a.on_date, a.event, a.advance_id), '[]'::jsonb)
  into v_advances
  from public.revenue_advances_v a
  join public.projects p on p.id = a.project_id
  join public.clients cl on cl.id = a.client_id
  where a.org_id = p_org and a.month = v_month;

  -- The totals: the lines' parts summed (potential, achieved, on hold, closed not achieved), and at each level
  -- (the month, each client, each category) Remaining computed from those SUMMED parts by app.revenue_open,
  -- never a sum of the lines' Remaining: a line above its potential floors at 0 and would break "the four add
  -- up to Potential" (owner decision 3 Dec 2026, advisor).
  with lines as (
    select e ->> 'client_id' as client_id, e ->> 'client_name' as client_name, e ->> 'category' as category,
      (e ->> 'potential')::numeric as potential, (e ->> 'achieved')::numeric as achieved,
      (e ->> 'on_hold')::numeric as on_hold, (e ->> 'closed_not_achieved')::numeric as closed_not_achieved
    from jsonb_array_elements(v_cycles || v_projects) e
  ),
  month_parts as (
    select coalesce(sum(x.potential), 0)::numeric(12, 2) as potential,
      coalesce(sum(x.achieved), 0)::numeric(12, 2) as achieved,
      coalesce(sum(x.on_hold), 0)::numeric(12, 2) as on_hold,
      coalesce(sum(x.closed_not_achieved), 0)::numeric(12, 2) as closed_not_achieved
    from lines x
  )
  select jsonb_build_object(
    'potential', m.potential,
    'achieved', m.achieved,
    'on_hold', m.on_hold,
    'closed_not_achieved', m.closed_not_achieved,
    'remaining', app.revenue_open(m.potential, m.achieved, m.on_hold, m.closed_not_achieved)::numeric(12, 2),
    'advances_received', coalesce((select sum((e ->> 'amount')::numeric) from jsonb_array_elements(v_advances) e
                                   where e ->> 'event' = 'received'), 0)::numeric(12, 2),
    'advances_returned', coalesce((select sum((e ->> 'amount')::numeric) from jsonb_array_elements(v_advances) e
                                   where e ->> 'event' = 'returned'), 0)::numeric(12, 2),
    'by_client', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'client_id', g.client_id, 'client_name', g.client_name, 'potential', g.potential, 'achieved', g.achieved,
          'on_hold', g.on_hold, 'closed_not_achieved', g.closed_not_achieved,
          'remaining', app.revenue_open(g.potential, g.achieved, g.on_hold, g.closed_not_achieved)::numeric(12, 2))
          order by g.client_id), '[]'::jsonb)
      from (
        select x.client_id, min(x.client_name) as client_name, sum(x.potential)::numeric(12, 2) as potential,
          sum(x.achieved)::numeric(12, 2) as achieved, sum(x.on_hold)::numeric(12, 2) as on_hold,
          sum(x.closed_not_achieved)::numeric(12, 2) as closed_not_achieved
        from lines x group by x.client_id
      ) g),
    'by_category', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'category', g.category, 'potential', g.potential, 'achieved', g.achieved,
          'on_hold', g.on_hold, 'closed_not_achieved', g.closed_not_achieved,
          'remaining', app.revenue_open(g.potential, g.achieved, g.on_hold, g.closed_not_achieved)::numeric(12, 2))
          order by g.category), '[]'::jsonb)
      from (
        select x.category, sum(x.potential)::numeric(12, 2) as potential, sum(x.achieved)::numeric(12, 2) as achieved,
          sum(x.on_hold)::numeric(12, 2) as on_hold, sum(x.closed_not_achieved)::numeric(12, 2) as closed_not_achieved
        from lines x group by x.category
      ) g))
  into v_totals
  from month_parts m;

  -- Expense totals per person (claims with an expense date in the month): approved = approved, not paid yet
  -- (the month summary's expense line, modules/expenses unpaidTotal); paid = paid. A person with neither is
  -- left out. Totals and counts only; never a claim.
  select coalesce(jsonb_agg(jsonb_build_object(
      'member_id', x.member_id, 'full_name', x.full_name, 'approved', x.approved, 'approved_count', x.approved_count,
      'paid', x.paid, 'paid_count', x.paid_count)
      order by x.member_id), '[]'::jsonb)
  into v_expenses
  from (
    select m.id as member_id, m.full_name,
      coalesce(sum(e.amount) filter (where e.state = 'approved'), 0)::numeric(12, 2) as approved,
      count(*) filter (where e.state = 'approved')::integer as approved_count,
      coalesce(sum(e.amount) filter (where e.state = 'paid'), 0)::numeric(12, 2) as paid,
      count(*) filter (where e.state = 'paid')::integer as paid_count
    from public.expense_claims e
    join public.members m on m.id = e.member_id and m.org_id = p_org
    where e.state in ('approved', 'paid')
      and e.expense_date >= v_month and e.expense_date < (v_month + interval '1 month')::date
    group by m.id, m.full_name
  ) x;

  -- month_summary() per person, its own columns as they are (id = the member).
  select coalesce(jsonb_agg(to_jsonb(s) order by s.id), '[]'::jsonb)
  into v_summary
  from public.month_summary(v_month) s;

  return jsonb_build_object(
    'schema', 1,
    'month', v_month,
    'revenue', jsonb_build_object(
      'remaining_basis', 'open',
      'cycles', v_cycles, 'projects', v_projects, 'advances', v_advances, 'totals', v_totals),
    'expenses', v_expenses,
    'month_summary', v_summary);
end;
$$;
comment on function app.month_snapshot_build(uuid, date) is
  'v3.5 (DATA-MODEL §9a, schema 1, remaining_basis open): a month''s report as one JSON document from the live money reads: revenue cycles (with deliverables and overrides), one-time lines, advances and totals, each line and level split into potential, achieved, on_hold, closed_not_achieved and remaining (open work, app.revenue_parts / app.revenue_open); expense totals per person; month_summary() per person. Ordered by ids and dates only, no build time: the same data builds the same document. Internal: built only for an Owner of p_org (service_role, never authenticated).';
