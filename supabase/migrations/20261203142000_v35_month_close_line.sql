-- v3.5 "Month close": the Reports month close line's one read (advisor 3 Dec 2026; the locked Reports design,
-- page 1: the Money card's footer row, which stays a link when quiet, "November closed 3 Dec · v1").
--   public.month_close_line() returns jsonb
--     { due: { month, more } | null, last_closed: { month, version, first_closed_at } | null }
-- `due` is exactly public.month_close_reminder()'s answer (app.month_close_reminder: the oldest month from the
-- first priced month on still not closed, from the 6th of the month after it, IST). `last_closed` is the latest
-- month that has a snapshot: its latest version and the time of its first close. The line shows `due` when there
-- is one, else "‹Month› closed ‹day› · v‹n›" from `last_closed`, else "No month waiting to close".
-- The Reports page calls this INSTEAD of month_close_reminder (still one read); month_close_reminder stays as it
-- is (the weekly digest's twin). Months, versions and times only: never data, a note or an amount.
--
-- SECURITY DEFINER on the report_tasks_month terms: the guard first (finance.view, the same refusal as
-- month_close_reminder), the caller's organization filtered explicitly, search_path '', execute revoked from
-- public and anon.
--
-- EXPAND-ONLY: one new function. Nothing existing changes. Append-only: never edit once applied.

create function public.month_close_line()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  if not app.has_permission('finance.view') then
    perform app.fail('FORBIDDEN', 'Only the Owner sees which months are closed.');
  end if;
  select c.org_id into v_org from app.current_member() c;
  return jsonb_build_object(
    'due', app.month_close_reminder(v_org, app.to_ist_date(app.now())),
    'last_closed', (
      select jsonb_build_object('month', s.month, 'version', max(s.version), 'first_closed_at', min(s.closed_at))
      from public.month_snapshots s
      where s.org_id = v_org
        and s.month = (select max(m.month) from public.month_snapshots m where m.org_id = v_org)
      group by s.month));
end;
$$;
revoke all on function public.month_close_line() from public, anon;
grant execute on function public.month_close_line() to authenticated, service_role;
comment on function public.month_close_line() is
  'v3.5 (finance.view, security definer): the Reports month close line: due = month_close_reminder''s {month, more} or null; last_closed = the latest closed month''s {month, version, first_closed_at} or null. Months only, never an amount. One refusal for everyone else.';
