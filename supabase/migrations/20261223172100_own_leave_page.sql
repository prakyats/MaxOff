-- The calm Leave requests (owner 23 Dec 2026): a member's own leave by its dates, 20 a page. What is coming
-- first, the nearest first; then what is past, the latest first. The order is the database's, so a page never
-- holds the wrong twenty. What they took back is on no page of its own: all of it comes last with **every**
-- page, for the list's last line ("7 withdrawn", always the whole number, one tap to see them).
--
-- public.own_leave_page(p_limit, p_offset): the caller's own requests, with what a row can't see by itself:
--   original_*       the leave a change or a cancellation is about
--   has_open_change  a change or a cancellation of this leave still waits (it may stand on another page)
--   total            how many are paged, for the pager: every one but the withdrawn
-- "Coming" is leave whose last day is today or later (IST), so leave being taken now is there, as is one not
-- approved while its date is ahead. The two halves of a split day were asked for at the same moment, so they
-- stay side by side. One call where the list and its open changes were two.
--
-- Security invoker + member_id = auth.uid(): own rows under leave_requests' own policy, for every role. The
-- Owner's list of one person's leave keeps its own read (newest first). A new function; no table or data
-- touched. Expand-only, append-only.

create function public.own_leave_page(p_limit integer, p_offset integer)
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
  with mine as (
    select r.*,
      -- The place of each among its own: the pages' order, and the withdrawn ones' after it.
      row_number() over (
        partition by r.state = 'withdrawn'
        order by
          case when r.state <> 'withdrawn' and r.end_date >= t.today then r.start_date end nulls last,
          r.start_date desc,
          r.created_at desc,
          r.id desc
      ) as place,
      count(*) filter (where r.state <> 'withdrawn') over () as listed
    from public.leave_requests r
    cross join (select app.today_ist() as today) t
    where r.member_id = auth.uid()
  ),
  asked as (
    select least(greatest(coalesce(p_limit, 20), 1), 100) as size, greatest(coalesce(p_offset, 0), 0) as skip
  )
  select r.id, r.type, r.start_date, r.end_date, r.reason, r.state, r.source, r.supersedes_id,
         r.requests_cancellation, r.decision_reason, r.created_at, r.credit_days, r.half, r.pair_id,
         o.type, o.start_date, o.end_date,
         exists (select 1 from public.leave_requests c
                 where c.supersedes_id = r.id and c.state = 'submitted'),
         r.listed::integer
  from mine r
  cross join asked a
  left join public.leave_requests o on o.id = r.supersedes_id
  where r.state = 'withdrawn' or (r.place > a.skip and r.place <= a.skip + a.size)
  order by r.state = 'withdrawn', r.place;
$$;

comment on function public.own_leave_page(integer, integer) is
  'The calm Leave requests (23 Dec 2026): the caller''s own leave by its dates (coming, nearest first; past, '
  'latest first), at most 100 a page, each with the leave it changes, whether a change of it waits, and how '
  'many are paged; every page ends with all the withdrawn ones. Own rows only (security invoker + '
  'member_id = auth.uid()).';

revoke all on function public.own_leave_page(integer, integer) from public, anon;
grant execute on function public.own_leave_page(integer, integer) to authenticated, service_role;
