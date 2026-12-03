-- v3.6 "Reports at a glance" part 2 (owner-approved sample 1–2 Dec 2026; advisor 3 Dec): the People
-- report's day strips. One row per person and IST day of the period: what the day was, in one word,
-- for a cell of the strip. The people are month_summary's (Admins and Crew who mark attendance,
-- permanent, joined by the period's end and not gone before its start); the days are app.today_ist()
-- and app.is_working_day's, so holidays and weekly days off read 'off'.
--   'in'       decided Present (a working day), not late
--   'late'     decided Present with a late start (late_minutes > 0)
--   'half'     decided Half day
--   'leave'    decided Leave or Comp leave
--   'absent'   decided Absent
--   'waiting'  started or chosen, waiting for the Owner (pending_review / awaiting_choice)
--   'waiting_half'  the same, its choice a half day (advisor 3 Dec: "Half not decided")
--   'off'      a day off or holiday with no worked day on it
--   'none'     a past working day with nothing recorded
--   'ahead'    today or later with nothing recorded yet
-- reports.all only (app.report_window first, which also bounds the period); security invoker.

create function public.report_people_days(p_from date, p_to date)
returns table (member_id uuid, work_date date, status text)
language plpgsql
stable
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
  'v3.6 the People report''s day strips: per person (month_summary''s people) and IST day of the '
  'period, one word: in, late, half, leave, absent, waiting, waiting_half, off, none or ahead. reports.all only '
  '(app.report_window, first); security invoker.';

revoke all on function public.report_people_days(date, date) from public, anon, service_role;
grant execute on function public.report_people_days(date, date) to authenticated;
