-- v3.6 fix (the owner's walk, 3 Dec 2026: Month "couldn't load" on the preview, 2954799801@E394):
-- report_people_days becomes SECURITY DEFINER. It was security invoker and calls app.is_working_day
-- as the caller; phase-v75's migration v75_definer_grants (already on shared staging, on its way to
-- main) revokes EXECUTE on app.is_working_day from authenticated, since only definer functions use
-- it. So the Owner's call failed with "permission denied for function is_working_day".
--
-- On the terms of report_admin_facts_v2 (v3.4) and report_tasks_month (v3.7; advisor 3 Dec):
--   * the guard runs first: app.report_window (reports.all, else FORBIDDEN; the period bounded);
--   * RLS is bypassed, so every table read is filtered by the caller's organization explicitly:
--     members by app.current_org_id(), attendance_days only for those members;
--   * search_path is empty and everything is schema-qualified;
--   * execute is revoked from public, anon and service_role, granted to authenticated only;
--   * it returns member ids, dates and one word a day: no money, no title, no note.
-- The same signature, columns and words as 20261203100000; only the security changes.
--
-- EXPAND-ONLY: create or replace with the same signature. Append-only: never edit once applied.

create or replace function public.report_people_days(p_from date, p_to date)
returns table (member_id uuid, work_date date, status text)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_window tstzrange := app.report_window(p_from, p_to);
  v_org uuid := app.current_org_id();
  v_today date := app.today_ist();
begin
  return query
  with people as (
    select m.id
    from public.members m
    where m.org_id = v_org
      and m.status <> 'invited'
      and m.joined_at is not null
      and app.to_ist_date(m.joined_at) <= p_to
      and (m.deactivated_at is null or app.to_ist_date(m.deactivated_at) >= p_from)
      and m.engagement = 'permanent'
      and exists (select 1 from public.role_permissions rp
                  where rp.role = m.role and rp.permission = 'attendance.self')
  ),
  -- Materialized: app.is_working_day runs once per day, not once per person and day (inlined,
  -- it ran 4,092 times for 132 people in a month, ~600 ms).
  dates as materialized (
    select g.d::date as d, app.is_working_day(g.d::date) is false as is_off
    from generate_series(p_from, p_to, interval '1 day') g(d)
  )
  select p.id, x.d,
    case
      when a.id is not null and a.state in ('approved', 'corrected') then
        case a.final_status
          when 'present' then case when coalesce(a.late_minutes, 0) > 0 then 'late' else 'in' end
          when 'half_day' then 'half'
          when 'leave' then 'leave'
          when 'comp_leave' then 'leave'
          when 'absent' then 'absent'
          else 'none' end
      -- A waiting day whose choice is a half day (corrected locked design, 3 Dec 2026): half a cell.
      when a.id is not null and a.state in ('pending_review', 'awaiting_choice') and x.d <= v_today
           and a.final_status = 'half_day' then 'waiting_half'
      when a.id is not null and a.state in ('pending_review', 'awaiting_choice') and x.d <= v_today then 'waiting'
      when x.is_off then 'off'
      when x.d >= v_today then 'ahead'
      else 'none'
    end
  from people p
  cross join dates x
  left join public.attendance_days a on a.member_id = p.id and a.work_date = x.d
  order by p.id, x.d;
end;
$$;

comment on function public.report_people_days(date, date) is
  'v3.6 the Month report''s day strips: per person (month_summary''s people) and IST day of the '
  'period, one word: in, late, half, leave, absent, waiting, waiting_half, off, none or ahead. reports.all only '
  '(app.report_window, first); SECURITY DEFINER since 20261203100200 (it calls app.is_working_day, whose '
  'execute authenticated loses in v75_definer_grants); every read filtered by the caller''s organization.';

revoke all on function public.report_people_days(date, date) from public, anon, service_role;
grant execute on function public.report_people_days(date, date) to authenticated;
