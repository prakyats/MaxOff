-- v3.6 speed (the CI speed A/B on #202, 3 Dec 2026: Month's last byte 370 → 1060 ms): the day
-- strips in ONE row per person instead of one row per person and day. report_people_days returns a
-- row a day, so a month of a large team (the measure seed: ~132 people, ~4,100 rows) passes
-- PostgREST's 1000-row cap and the data layer read it page after page, each page one more round
-- trip on the page's last byte. report_people_days_v2 returns (member_id, statuses): the same words
-- in date order from p_from, so a team up to 1000 people is one call.
--
-- The same body, people, words and security as report_people_days (20261203100200): SECURITY
-- DEFINER, the guard first (app.report_window: reports.all, the period bounded), every read
-- filtered by the caller's organization, empty search_path, authenticated only, words only.
--
-- EXPAND-ONLY: a new function; report_people_days stays as it is (the app stops calling it).
-- Append-only: never edit once applied.

create function public.report_people_days_v2(p_from date, p_to date)
returns table (member_id uuid, statuses text[])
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
  select d.id, array_agg(d.status order by d.d)
  from (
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
    end as status
  from people p
  cross join dates x
  left join public.attendance_days a on a.member_id = p.id and a.work_date = x.d
  ) d(id, d, status)
  group by d.id
  order by d.id;
end;
$$;

comment on function public.report_people_days_v2(date, date) is
  'v3.6 the Month report''s day strips, one row per person: statuses = report_people_days'' words '
  '(in, late, half, leave, absent, waiting, waiting_half, off, none, ahead) for each IST day from p_from '
  'to p_to in order. reports.all only (app.report_window, first); security definer, every read filtered '
  'by the caller''s organization. One call for a team up to 1000 people.';

revoke all on function public.report_people_days_v2(date, date) from public, anon, service_role;
grant execute on function public.report_people_days_v2(date, date) to authenticated;
