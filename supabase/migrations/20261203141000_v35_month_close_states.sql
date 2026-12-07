-- v3.5 "Month close": the close state of Revenue's six month rows (the locked Reports design, page 11, 3 Dec
-- 2026: "Last 6 months … close state from v3.5"; advisor 3 Dec 2026). One light Owner read beside v3.6's
-- revenue_months_summary, for the same six IST months:
--   public.month_close_states(last_month date default null) returns jsonb
--     { first_priced_month, months: [{ month, version, first_closed_at }] }
-- `months` holds only the closed months of the six (the latest version and the day of the first close, as
-- "Closed 4 Nov · v2" reads); a month without a row is not closed. With the first priced month the page says
-- "Not closed" only for an ended month from it on (before it: "Nothing to close.", so no word).
-- Months, versions and times only: never `data`, a note or an amount.
--
-- SECURITY DEFINER on the report_tasks_month terms (advisor): the guard first (finance.view, one wording for
-- everyone else, as month_snapshots_read and month_close_reminder), the caller's organization filtered
-- explicitly, search_path '', execute revoked from public and anon. Definer because app.first_priced_month is
-- service_role only; month_snapshots' own policy would allow the rows.
--
-- EXPAND-ONLY: one new function. Nothing existing changes. Append-only: never edit once applied.

create function public.month_close_states(last_month date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_last date := app.month_start(coalesce(month_close_states.last_month, app.today_ist()));
  v_first date := (v_last - interval '5 months')::date;
begin
  if not app.has_permission('finance.view') then
    perform app.fail('FORBIDDEN', 'Only the Owner sees which months are closed.');
  end if;
  select c.org_id into v_org from app.current_member() c;
  return jsonb_build_object(
    'first_priced_month', app.first_priced_month(v_org),
    'months', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'month', g.month, 'version', g.version, 'first_closed_at', g.first_closed_at)
          order by g.month), '[]'::jsonb)
      from (
        select s.month, max(s.version) as version, min(s.closed_at) as first_closed_at
        from public.month_snapshots s
        where s.org_id = v_org and s.month >= v_first and s.month <= v_last
        group by s.month
      ) g));
end;
$$;
revoke all on function public.month_close_states(date) from public, anon;
grant execute on function public.month_close_states(date) to authenticated, service_role;
comment on function public.month_close_states(date) is
  'v3.5 (finance.view, security definer): the close state of the six IST months ending at the given month (default this one), as Revenue''s month rows show it: the organization''s first priced month and, for each closed month, its latest version and the time of its first close. Months only: never data, a note or an amount. One refusal for everyone else.';
