-- v6.5 "Team view" (plan units 10, 11, 13; approved samples S1, S2, S3 on design-v65-team, 19–20 Dec
-- 2026). The reads behind People for Admins: each person's **Next booked** and, for someone on leave
-- today, the day they are **back** ("On leave · back Wed 23"), in one call.
--
-- Re-fitted from the paused phase-v65 (its 25 Nov migrations never reached main, but staging ran them):
--   * the same signatures as that branch's objects, with create or replace, so staging's are replaced in
--     place and production gets them fresh; add-only, nothing dropped, one function per name for PostgREST;
--   * Next booked is whatever is next, however far ahead (owner, 20 Dec 2026): `days` defaults to null,
--     no look-ahead limit (a number looks only that many days ahead; the app passes none);
--   * freelancers are never part of availability (owner, 20 Dec 2026): neither function answers for
--     a freelancer;
--   * app.member_back_on is internal from the start (service_role only, as app.leave_covering; the
--     paused branch's review must-fix).
--
-- Expand-only: three functions (new on production); no table, column, policy or permission key. The same bookings
-- and rules as member_availability() (v60_availability_bookings, v60_done_event_frees_day): every
-- booking of every active person, the caller's own and the Owner's too; a date-only event is all day;
-- a completed or cancelled event is no booking; never a title, a client, a location or a task id
-- (ADR-0004); an Admin reads the fact of leave, never its type or reason. pgTAP:
-- 191_v65_next_booking, 192_v65_people_glance.

-- The first day after `after_date` that `p_member_id` works: a working day for the organisation
-- (app.is_working_day: not a weekly off, not a holiday) on which no approved full-day leave or comp
-- leave covers them (a half day counts as back). Null when none in the next 366 days.
create or replace function app.member_back_on(p_member_id uuid, after_date date)
returns date
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_day date := after_date;
  v_leave public.leave_requests;
begin
  for i in 1..366 loop
    v_day := v_day + 1;
    if app.is_working_day(v_day) is not false then
      v_leave := app.leave_covering(p_member_id, v_day);
      if v_leave.id is null or v_leave.type = 'half_day' then
        return v_day;
      end if;
    end if;
  end loop;
  return null;
end;
$$;
revoke all on function app.member_back_on(uuid, date) from public, anon, authenticated;
grant execute on function app.member_back_on(uuid, date) to service_role;
comment on function app.member_back_on(uuid, date) is
  'v6.5: the first working day after after_date (app.is_working_day: weekly offs and holidays) on '
  'which no approved full-day leave or comp leave covers the member; a half day counts as back. Null '
  'beyond 366 days. Internal (service_role only, like app.leave_covering): read by '
  'member_people_glance() only.';

create or replace function public.member_next_booking(after_date date, days integer default null)
returns table (
  member_id uuid, on_date date, start_at timestamptz, end_at timestamptz, all_day boolean,
  type_id uuid, type_name text, booked_by uuid, booked_by_name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_caller uuid;
  v_org uuid;
begin
  select m.id, m.org_id into v_caller, v_org from app.current_member() m;
  if v_caller is null then
    perform app.fail('UNAUTHENTICATED', 'Your account is not active.');
  end if;
  if not app.has_permission('availability.view') then
    perform app.fail('FORBIDDEN', 'Only the Owner and Admins see other people''s availability.');
  end if;
  if after_date is null then
    perform app.fail('VALIDATION', 'Pick a date.');
  end if;

  return query
  select distinct on (a.member_id)
         a.member_id, t.event_date,
         t.event_start_at,
         case when t.event_start_at is null then null
              else coalesce(t.event_end_at, t.event_start_at + interval '1 hour') end,
         t.event_start_at is null,
         t.task_type_id, tt.name, t.created_by, cm.full_name
  from public.tasks t
  join public.task_assignees a on a.task_id = t.id and a.removed_at is null
  join public.members m on m.id = a.member_id and m.org_id = v_org and m.status = 'active'
    and m.engagement <> 'freelance'
  left join public.task_types tt on tt.id = t.task_type_id
  left join public.members cm on cm.id = t.created_by
  where t.org_id = v_org
    and t.state not in ('completed', 'cancelled')
    and t.event_date is not null
    and t.event_date > member_next_booking.after_date
    -- days: how far ahead to look; null (the default) is no horizon, whatever is next (owner 20 Dec 2026).
    and (member_next_booking.days is null or t.event_date <= member_next_booking.after_date + member_next_booking.days)
  -- The first booking: the earliest day, an all-day one before a timed one that day, then by start.
  order by a.member_id, t.event_date, t.event_start_at nulls first, tt.name, t.created_at;
end;
$$;

revoke all on function public.member_next_booking(date, integer) from public, anon;
grant execute on function public.member_next_booking(date, integer) to authenticated, service_role;

comment on function public.member_next_booking(date, integer) is
  'v6.5 (People for Admins: Next booked). availability.view (the Owner and Admins; FORBIDDEN '
  'otherwise). Read only. Per active employee of the caller''s organisation who has one (never a '
  'freelancer, owner 20 Dec 2026), their first booking after after_date, however far ahead: the '
  'event date, start and end (no end = one hour; a date-only event all_day with no start or end), the '
  'task type and who booked it (the task''s creator). The same bookings and rules as '
  'member_availability() (the caller''s own and the Owner''s included; completed and cancelled '
  'events are no booking); never a title, a client, a location or a task id.';

create or replace function public.member_people_glance(after_date date, days integer default null)
returns table (
  member_id uuid, on_date date, start_at timestamptz, end_at timestamptz, all_day boolean,
  type_id uuid, type_name text, booked_by uuid, booked_by_name text, back_on date)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_caller uuid;
  v_org uuid;
begin
  select m.id, m.org_id into v_caller, v_org from app.current_member() m;
  if v_caller is null then
    perform app.fail('UNAUTHENTICATED', 'Your account is not active.');
  end if;
  if not app.has_permission('availability.view') then
    perform app.fail('FORBIDDEN', 'Only the Owner and Admins see other people''s availability.');
  end if;
  if after_date is null then
    perform app.fail('VALIDATION', 'Pick a date.');
  end if;

  return query
  with next_booking as (
    select * from public.member_next_booking(member_people_glance.after_date, member_people_glance.days)
  ),
  away as (
    -- On approved full-day leave or comp leave on after_date (the Owner is never on leave here,
    -- 6b.2; a freelancer never part of availability): the day they are back.
    select m.id as member_id, app.member_back_on(m.id, member_people_glance.after_date) as back_on
    from public.members m
    where m.org_id = v_org and m.status = 'active' and m.role <> 'owner'
      and m.engagement <> 'freelance'
      and (app.leave_covering(m.id, member_people_glance.after_date)).type in ('leave', 'comp_leave')
  )
  select coalesce(n.member_id, a.member_id), n.on_date, n.start_at, n.end_at, n.all_day,
         n.type_id, n.type_name, n.booked_by, n.booked_by_name, a.back_on
  from next_booking n
  full join away a on a.member_id = n.member_id;
end;
$$;

revoke all on function public.member_people_glance(date, integer) from public, anon;
grant execute on function public.member_people_glance(date, integer) to authenticated, service_role;

comment on function public.member_people_glance(date, integer) is
  'v6.5 (People for Admins). availability.view (the Owner and Admins; FORBIDDEN otherwise). Read '
  'only. One row per active employee (never a freelancer) with a next booking or on full-day leave '
  'on after_date: member_next_booking()''s columns (null when none) and back_on, the first working day '
  'after after_date with no approved full-day leave (app.member_back_on; null when not on leave). The '
  'fact of leave only, never its type or reason; never a title, a client, a location or a task id.';
