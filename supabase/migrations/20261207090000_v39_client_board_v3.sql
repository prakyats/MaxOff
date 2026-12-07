-- v3.9 "Client work" (Reports redesign, locked 3 Dec 2026): Client work · By client and the client
-- page's Deliverables summary. report_client_board_v3 is report_client_board_v2 (every deliverable
-- by app.deliverable_period_date, its status by app.deliverable_status, IST through app.today_ist())
-- plus, in the same one read:
--   admin_name           who runs it (the By client row's "Admin ‹name›"; no directory read)
--   active               the client is Active (state 'active', not archived): an Active client with
--                        planned = 0 is "Nothing planned", the landing's unplanned_clients rule; every
--                        Active client has a row, so the landing's count == the page's rows
--   stuck                its open deliverables waiting MORE THAN 3 days at their next stage now:
--                        report_landing_work's rule and 200 cap, so Σ stuck == the landing's total
--   stuck_oldest_days    the longest of those waits (days, one decimal), and
--   stuck_oldest_stage   the stage it waits at
--   sent_back            its deliverables sent back (reviews rejected) in the period, as
--                        report_admin_facts counts them per card
-- and, with p_client_id, one row per project with a live deliverable in the period (project_id not
-- null; the drawing's "group-by-project argument", so the client's card stays one read). A project
-- row's parts add up to the client row's.
-- v2 stays for By Admin and the landing (expand-only).
-- reports.all only (app.report_window first). SECURITY DEFINER on the report_admin_facts_v2 terms
-- (advisor, v3.9 brief): RLS is bypassed, so every read is filtered by the caller's organization
-- explicitly; search_path empty; authenticated only; counts, names and dates, never money.

create function public.report_client_board_v3(
  p_from date, p_to date, p_prev_from date, p_prev_to date, p_client_id uuid default null
)
returns table (
  client_id uuid,
  client_name text,
  admin_id uuid,
  admin_name text,
  active boolean,
  project_id uuid,
  project_name text,
  recurrence text,
  delivery_date date,
  planned integer,
  done integer,
  overdue integer,
  no_date integer,
  held integer,
  on_track integer,
  done_on_time integer,
  overdue_outside integer,
  oldest_overdue_days integer,
  due_so_far integer,
  due_next_3_days integer,
  projects_completed integer,
  prev_planned integer,
  prev_done integer,
  prev_done_on_time integer,
  prev_open integer,
  stuck integer,
  stuck_oldest_days numeric,
  stuck_oldest_stage text,
  sent_back integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  -- The guard first (reports.all, the periods bounded): RLS is bypassed below, so every read is
  -- filtered by the caller's organization explicitly.
  v_window tstzrange := app.report_window(p_from, p_to);
  v_prev tstzrange := app.report_window(p_prev_from, p_prev_to);
  v_org uuid := app.current_org_id();
  v_today date := app.today_ist();
  v_now timestamptz := now();
begin
  return query
  with dated as (
    select p.client_id, i.project_id, i.state, i.planned_date, i.approved_at, p.held_at,
      p.state as project_state,
      app.deliverable_period_date(i.planned_date, c.period_end, p.delivery_date) as period_date
    from public.project_items i
    join public.projects p on p.id = i.project_id
    left join public.project_cycles c on c.id = i.cycle_id
    where i.org_id = v_org and p.org_id = v_org
      and (p_client_id is null or p.client_id = p_client_id)
      and (i.planned_date is null
        or i.planned_date between p_from and p_to
        or i.planned_date between p_prev_from and p_prev_to
        or (i.state = 'open' and i.planned_date <= v_today + 3))
  ),
  items as materialized (
    select d.client_id, d.project_id, d.period_date,
      d.state not in ('cancelled', 'carried') as is_live,
      app.deliverable_status(d.state, d.planned_date, d.period_date, d.project_state, d.held_at, v_today)
        as status,
      (d.state = 'approved'
        and (d.approved_at at time zone 'Asia/Kolkata')::date <= d.period_date) as is_on_time
    from dated d
    where (d.period_date between p_from and p_to)
      or (d.period_date between p_prev_from and p_prev_to)
      or (d.state = 'open' and (d.period_date is null or d.period_date <= v_today + 3))
  ),
  marked as (
    select x.*,
      (x.is_live and x.period_date between p_from and p_to) as in_period,
      (x.is_live and x.period_date between p_prev_from and p_prev_to) as in_prev
    from items x
  ),
  per_client as materialized (
    select m.client_id,
      count(*) filter (where m.in_period)::integer as planned,
      count(*) filter (where m.in_period and m.status = 'done')::integer as done,
      count(*) filter (where m.in_period and m.status = 'overdue')::integer as overdue,
      count(*) filter (where m.in_period and m.status = 'no_date')::integer as no_date,
      count(*) filter (where m.in_period and m.status = 'on_hold')::integer as held,
      count(*) filter (where m.in_period and m.status = 'on_track')::integer as on_track,
      count(*) filter (where m.in_period and m.is_on_time)::integer as done_on_time,
      count(*) filter (where m.status = 'overdue' and not m.in_period)::integer as overdue_outside,
      max(v_today - m.period_date) filter (where m.status = 'overdue')::integer as oldest_overdue_days,
      count(*) filter (where m.in_period and m.period_date <= v_today)::integer as due_so_far,
      count(*) filter (where m.status in ('on_track', 'no_date')
        and m.period_date between v_today and v_today + 3)::integer as due_next_3_days,
      count(*) filter (where m.in_prev)::integer as prev_planned,
      count(*) filter (where m.in_prev and m.status = 'done')::integer as prev_done,
      count(*) filter (where m.in_prev and m.is_on_time)::integer as prev_done_on_time,
      count(*) filter (where m.in_prev and m.status is distinct from 'done')::integer as prev_open
    from marked m
    group by m.client_id
  ),
  per_project as (
    select m.client_id, m.project_id,
      count(*)::integer as planned,
      count(*) filter (where m.status = 'done')::integer as done,
      count(*) filter (where m.status = 'overdue')::integer as overdue,
      count(*) filter (where m.status = 'no_date')::integer as no_date,
      count(*) filter (where m.status = 'on_hold')::integer as held,
      count(*) filter (where m.status = 'on_track')::integer as on_track,
      count(*) filter (where m.is_on_time)::integer as done_on_time
    from marked m
    where p_client_id is not null and m.in_period
    group by m.client_id, m.project_id
  ),
  completed as (
    select p.client_id, count(*)::integer as projects_completed
    from public.projects p
    where p.org_id = v_org
      and (p_client_id is null or p.client_id = p_client_id)
      and p.state = 'completed' and p.completed_at <@ v_window
    group by p.client_id
  ),
  -- Stuck now: report_landing_work's body (open deliverables of open, unheld projects; the wait at
  -- the next unticked stage since the tick before it, else the cycle's start, else the item's
  -- creation; more than 3 days; the 200 longest).
  open_items as (
    select i.id, i.created_at, p.client_id, cy.period_start
    from public.project_items i
    join public.projects p on p.id = i.project_id
    left join public.project_cycles cy on cy.id = i.cycle_id
    where i.org_id = v_org and p.org_id = v_org
      and (p_client_id is null or p.client_id = p_client_id)
      and i.state = 'open'
      and p.state in ('open', 'in_progress')
      and p.held_at is null
  ),
  ordered as (
    select s.item_id, s.name, s.done_at,
      row_number() over w as rank,
      max(s.done_at) over (w rows between unbounded preceding and 1 preceding) as previous_tick
    from public.project_item_stage_list s
    join open_items o on o.id = s.item_id
    where s.org_id = v_org and s.archived_at is null
    window w as (
      partition by s.item_id
      order by (s.group_label is not null),
        coalesce(s.group_position, '') collate "C",
        coalesce(s.group_label, '') collate "C",
        s.position collate "C",
        s.id
    )
  ),
  next_stage as (
    select distinct on (o.item_id) o.item_id, btrim(o.name) as name, o.previous_tick
    from ordered o
    where o.done_at is null
    order by o.item_id, o.rank
  ),
  waiting as (
    select o.id as item_id, o.client_id, n.name,
      extract(epoch from v_now - coalesce(
        n.previous_tick, app.ist_day_start(o.period_start), o.created_at
      )) / 86400 as days
    from next_stage n
    join open_items o on o.id = n.item_id
  ),
  stuck_items as (
    select w.*
    from waiting w
    where w.days > 3
    order by w.days desc, w.item_id
    limit 200
  ),
  per_client_stuck as (
    select distinct on (s.client_id) s.client_id,
      count(*) over (partition by s.client_id)::integer as stuck,
      round(s.days::numeric, 1) as oldest_days,
      s.name as oldest_stage
    from stuck_items s
    order by s.client_id, s.days desc, s.item_id
  ),
  sent as (
    select p.client_id, count(*)::integer as n
    from public.item_reviews r
    join public.project_items i on i.id = r.item_id
    join public.projects p on p.id = i.project_id
    where r.org_id = v_org and i.org_id = v_org and p.org_id = v_org
      and (p_client_id is null or p.client_id = p_client_id)
      and r.decision = 'rejected' and r.at <@ v_window
    group by p.client_id
  ),
  client_rows as (
    select c.id, c.name, c.admin_id, a.full_name as admin_name,
      (c.state = 'active' and c.archived_at is null) as active,
      coalesce(w.planned, 0) as planned, coalesce(w.done, 0) as done,
      coalesce(w.overdue, 0) as overdue, coalesce(w.no_date, 0) as no_date,
      coalesce(w.held, 0) as held, coalesce(w.on_track, 0) as on_track,
      coalesce(w.done_on_time, 0) as done_on_time, coalesce(w.overdue_outside, 0) as overdue_outside,
      w.oldest_overdue_days, coalesce(w.due_so_far, 0) as due_so_far,
      coalesce(w.due_next_3_days, 0) as due_next_3_days,
      coalesce(k.projects_completed, 0) as projects_completed,
      coalesce(w.prev_planned, 0) as prev_planned, coalesce(w.prev_done, 0) as prev_done,
      coalesce(w.prev_done_on_time, 0) as prev_done_on_time, coalesce(w.prev_open, 0) as prev_open,
      coalesce(t.stuck, 0) as stuck, t.oldest_days, t.oldest_stage,
      coalesce(b.n, 0) as sent_back
    from public.clients c
    left join public.members a on a.id = c.admin_id and a.org_id = v_org
    left join per_client w on w.client_id = c.id
    left join completed k on k.client_id = c.id
    left join per_client_stuck t on t.client_id = c.id
    left join sent b on b.client_id = c.id
    where c.org_id = v_org
      and (p_client_id is null or c.id = p_client_id)
      and (p_client_id is not null or w.client_id is not null or k.client_id is not null
        or t.client_id is not null or b.client_id is not null
        or (c.state = 'active' and c.archived_at is null))
  )
  select r.id, r.name, r.admin_id, r.admin_name, r.active, null::uuid, null::text, null::text, null::date,
    r.planned, r.done, r.overdue, r.no_date, r.held, r.on_track, r.done_on_time, r.overdue_outside,
    r.oldest_overdue_days, r.due_so_far, r.due_next_3_days, r.projects_completed, r.prev_planned,
    r.prev_done, r.prev_done_on_time, r.prev_open, r.stuck, r.oldest_days, r.oldest_stage, r.sent_back
  from client_rows r
  union all
  select r.id, r.name, r.admin_id, r.admin_name, r.active, p.id, p.name, p.recurrence::text, p.delivery_date,
    x.planned, x.done, x.overdue, x.no_date, x.held, x.on_track, x.done_on_time, 0,
    null::integer, 0, 0, 0, 0, 0, 0, 0, 0, null::numeric, null::text, 0
  from per_project x
  join client_rows r on r.id = x.client_id
  join public.projects p on p.id = x.project_id and p.org_id = v_org
  order by 2, 1, 6 nulls first, 7;
end;
$$;

comment on function public.report_client_board_v3(date, date, date, date, uuid) is
  'v3.9 Client work · By client and the client page: report_client_board_v2''s counts plus active '
  '(Active clients always have a row; planned = 0 is "Nothing planned", the landing''s rule), stuck '
  'now (report_landing_work''s rule and cap: more than 3 days at the next stage), the oldest stuck '
  'wait and its stage, sent_back (reviews rejected in the period), and with p_client_id one row per '
  'project with a live deliverable in the period. reports.all only (app.report_window, first); '
  'security definer, every read filtered by the caller''s organization. Never money.';

revoke all on function public.report_client_board_v3(date, date, date, date, uuid)
  from public, anon, service_role;
grant execute on function public.report_client_board_v3(date, date, date, date, uuid) to authenticated;
