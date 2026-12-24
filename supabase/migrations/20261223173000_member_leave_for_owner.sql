-- The calm People pages (owner 23 Dec 2026): one person's leave as the Owner reads it on their page.
--
-- 1. public.member_leave_page(p_member, p_limit, p_offset): that person's leave by its dates, 20 a page, in the
--    order and with the columns of own_leave_page() (the member's own list): what is coming first, the nearest
--    first; then what is past, the latest first. What they took back stands folded under every page, so each
--    page brings all of it (at most 100), after its own rows; `total` counts the others, and so makes the pages.
--    Without the requests that wait for the Owner: those stand above the list, in Approvals' own group
--    (person_waiting() below), so nothing is said twice. A choice made at the start of the day (source
--    'attendance') is decided with its day, so it is no request there and stays in this list.
-- 2. public.person_waiting(p_member): what waits for the Owner about one person, in one read, the same as
--    Approvals has for them: `days`, their days still to decide, of any month, oldest first; `leave`, the
--    requests of Approvals' Leave group, oldest first, each with the leave it changes and how that one stands.
--
-- Security invoker, both: leave_requests' and attendance_days' own policies decide. Whoever holds
-- attendance.view_all (the Owner) reads anyone's; everybody else only their own rows, so an Admin asking about
-- somebody else gets nothing. New functions; no table, no data and no existing function touched. Expand-only,
-- append-only.

create function public.member_leave_page(p_member uuid, p_limit integer, p_offset integer)
returns table (
  id uuid,
  type public.leave_type,
  start_date date,
  end_date date,
  reason text,
  state public.leave_state,
  source text,
  supersedes_id uuid,
  requests_cancellation boolean,
  decision_reason text,
  created_at timestamptz,
  credit_days numeric,
  half text,
  pair_id uuid,
  original_type public.leave_type,
  original_start date,
  original_end date,
  has_open_change boolean,
  total integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  with requests as (
    select r.*, r.state = 'withdrawn' as taken_back,
           (count(*) filter (where r.state <> 'withdrawn') over ())::integer as total,
           row_number() over (
             partition by r.state = 'withdrawn'
             order by
               case when r.state <> 'withdrawn' and r.end_date >= t.today then r.start_date end nulls last,
               r.start_date desc,
               r.created_at desc,
               r.id desc
           ) as place
    from public.leave_requests r
    cross join (select app.today_ist() as today) t
    where r.member_id = p_member
      and not (r.state = 'submitted' and r.source <> 'attendance')
  ),
  page as (
    select least(greatest(coalesce(p_limit, 20), 1), 100) as size, greatest(coalesce(p_offset, 0), 0) as skip
  )
  select r.id, r.type, r.start_date, r.end_date, r.reason, r.state, r.source, r.supersedes_id,
         r.requests_cancellation, r.decision_reason, r.created_at, r.credit_days, r.half, r.pair_id,
         o.type, o.start_date, o.end_date,
         exists (select 1 from public.leave_requests c
                 where c.supersedes_id = r.id and c.state = 'submitted'),
         r.total
  from requests r
  cross join page
  left join public.leave_requests o on o.id = r.supersedes_id
  where case when r.taken_back then r.place <= 100
             else r.place > page.skip and r.place <= page.skip + page.size end
  order by r.taken_back, r.place;
$$;

comment on function public.member_leave_page(uuid, integer, integer) is
  'One person''s leave as the Owner reads it (23 Dec 2026): by its dates like own_leave_page(), a page at a '
  'time (total: those the pages hold), then every withdrawn one on each page, at most 100. Without the requests '
  'that wait for the Owner (person_waiting() has those). Security invoker: anyone''s for attendance.view_all, '
  'otherwise only the caller''s own; at most 100 a page.';

revoke all on function public.member_leave_page(uuid, integer, integer) from public, anon;
grant execute on function public.member_leave_page(uuid, integer, integer) to authenticated, service_role;

create function public.person_waiting(p_member uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'days', coalesce((
      select jsonb_agg(d.work_date order by d.work_date)
      from public.attendance_days d
      where d.member_id = p_member
        and d.state = 'pending_review'
    ), '[]'::jsonb),
    'leave', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', r.id, 'type', r.type, 'start_date', r.start_date, 'end_date', r.end_date,
               'reason', r.reason, 'source', r.source, 'requests_cancellation', r.requests_cancellation,
               'created_at', r.created_at, 'credit_days', r.credit_days, 'half', r.half, 'pair_id', r.pair_id,
               'original', case when o.id is not null then jsonb_build_object(
                 'type', o.type, 'start_date', o.start_date, 'end_date', o.end_date, 'state', o.state) end)
             order by r.created_at, r.id)
      from public.leave_requests r
      left join public.leave_requests o on o.id = r.supersedes_id
      where r.member_id = p_member
        and r.state = 'submitted'
        and r.source <> 'attendance'
    ), '[]'::jsonb));
$$;

comment on function public.person_waiting(uuid) is
  'What waits for the Owner about one person (23 Dec 2026), in one read: days (theirs still to decide, of any '
  'month) and leave (their requests in Approvals'' Leave group, each with the leave it changes). Security '
  'invoker: anyone''s for attendance.view_all, otherwise only the caller''s own rows.';

revoke all on function public.person_waiting(uuid) from public, anon;
grant execute on function public.person_waiting(uuid) to authenticated, service_role;
