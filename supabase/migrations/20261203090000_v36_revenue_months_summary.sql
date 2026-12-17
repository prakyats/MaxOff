-- v3.6 "Reports at a glance" part 2 (owner-approved sample 1–2 Dec 2026; advisor 3 Dec): the Revenue
-- page's month rows. Six IST months ending at the asked month (default this one), each month's
-- totals exactly as the Revenue page adds up one month's lines (`totalsOf` in modules/revenue):
-- the month's retainer cycles (app.revenue_cycles) and its one-time project lines
-- (revenue_project_lines_v); Remaining of a project line is its Potential less its Achieved, never
-- below zero; On hold is app.revenue_parts' (a held line's Potential − Achieved − Closed, never
-- below zero). One read, in
-- one statement. Owner only (finance.view, as revenue_month_read); security invoker; a month with
-- nothing is a row of zeros so the six rows always come back.

create function public.revenue_months_summary(last_month date default null)
returns table (
  month date,
  potential numeric,
  achieved numeric,
  remaining numeric,
  on_hold numeric,
  closed_not_achieved numeric
)
language plpgsql
stable
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_last date := app.month_start(coalesce(revenue_months_summary.last_month, app.today_ist()));
  v_first date := (v_last - interval '5 months')::date;
  v_cycles uuid[];
begin
  if not (select app.has_permission('finance.view')) then
    perform app.fail('FORBIDDEN', 'Only the Owner sees revenue.');
  end if;
  select coalesce(array_agg(c.id), '{}'::uuid[]) into v_cycles
  from public.project_cycles c
  join public.projects p on p.id = c.project_id and p.recurrence <> 'one_time'
  where c.period_start >= v_first and c.period_start < (v_last + interval '1 month')::date;
  return query
  with months as (
    select generate_series(v_first, v_last, interval '1 month')::date as month
  ),
  lines as (
    -- On hold through the one definition (app.revenue_parts, migration v36_revenue_parts).
    select c.month, c.potential, c.achieved, c.remaining,
      (app.revenue_parts(c.potential, c.achieved, c.held, c.closed_not_achieved)).on_hold as on_hold,
      c.closed_not_achieved
    from app.revenue_cycles(v_cycles) c
    union all
    select l.month, l.potential, l.achieved, greatest(l.potential - l.achieved, 0),
      (app.revenue_parts(l.potential, l.achieved, l.held, l.closed_not_achieved)).on_hold,
      l.closed_not_achieved
    from public.revenue_project_lines_v l
    where l.month between v_first and v_last
  )
  select m.month,
    coalesce(sum(x.potential), 0)::numeric(12, 2),
    coalesce(sum(x.achieved), 0)::numeric(12, 2),
    coalesce(sum(x.remaining), 0)::numeric(12, 2),
    coalesce(sum(x.on_hold), 0)::numeric(12, 2),
    coalesce(sum(x.closed_not_achieved), 0)::numeric(12, 2)
  from months m
  left join lines x on x.month = m.month
  group by m.month
  order by m.month;
end;
$$;

comment on function public.revenue_months_summary(date) is
  'v3.6 (Owner only, finance.view): six IST months ending at the given month (default this one), '
  'each with potential, achieved, remaining, on_hold and closed_not_achieved added up as the '
  'Revenue page adds up one month''s lines. Security invoker; one statement.';

revoke all on function public.revenue_months_summary(date) from public, anon, service_role;
grant execute on function public.revenue_months_summary(date) to authenticated;
