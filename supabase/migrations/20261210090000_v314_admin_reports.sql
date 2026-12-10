-- v3.14 "The Admin's Reports" (Reports redesign, locked 3 Dec 2026, page 13; owner decision 2 of
-- 3 Dec: an Admin sees "n stuck over 3 days" for their own clients, the same rule as the Owner's).
-- The Admin's "Your clients" card is the card the Owner sees for that Admin on By Admin, so it is
-- counted by the same rules, on the Admin's own clients only:
--
--   app.report_scoped_window   the guard: reports.scoped or reports.all, else FORBIDDEN; a period
--                              of IST dates of at most 366 days, else VALIDATION (as
--                              app.report_window, which stays reports.all only).
--   report_my_client_board     report_client_board_v3's columns and rules, for the clients the
--                              caller runs (clients.admin_id = the caller) only; with p_client_id
--                              one of them and its project rows (the client page's card).
--   report_my_admin_facts      report_admin_facts_v2's card row for the caller: sent back, the
--                              done-to-approved median now and in the period before, overdue from
--                              earlier, due this week, the oldest overdue and the next due one,
--                              the period's working days (all, and before today) and the same
--                              point in the period before, in working days.
--
-- SECURITY DEFINER with the guard first (report_admin_facts_v2's terms): RLS is bypassed, so every
-- read is filtered by the caller's organization AND the caller's clients explicitly; search_path
-- empty; authenticated only (revoked from public, anon and service_role). Counts, names and dates:
-- never money (invariant 2), never attendance or leave, never another Admin's client. Crew have
-- neither key and get FORBIDDEN. The Owner may call both and gets the clients the Owner runs.
-- New functions only (expand-only).

create function app.report_scoped_window(p_from date, p_to date)
returns tstzrange
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if not (app.has_permission('reports.scoped') or app.has_permission('reports.all')) then
    perform app.fail('FORBIDDEN', 'Only the Owner and Admins can open this report.');
  end if;
  if p_from is null or p_to is null or p_from > p_to then
    perform app.fail('VALIDATION', 'Choose a period.');
  end if;
  if p_to - p_from + 1 > 366 then
    perform app.fail('VALIDATION', 'A period is at most 366 days.');
  end if;
  return tstzrange(app.ist_day_start(p_from), app.ist_day_start(p_to + 1), '[)');
end;
$$;

comment on function app.report_scoped_window(date, date) is
  'v3.14: the guard of the Admin''s scoped report reads: reports.scoped or reports.all, else '
  'FORBIDDEN; a period of IST dates of at most 366 days, else VALIDATION; returns [start, end).';

revoke all on function app.report_scoped_window(date, date) from public, anon;
grant execute on function app.report_scoped_window(date, date) to authenticated, service_role;

-- 1. The caller's clients, counted as report_client_board_v3 counts them ---------------------------

create function public.report_my_client_board(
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
  sent_back integer,
  held_since date
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  -- The guard first: RLS is bypassed below, so every read is filtered by the caller's
  -- organization and the caller's own clients explicitly.
  v_window tstzrange := app.report_scoped_window(p_from, p_to);
  v_prev tstzrange := app.report_scoped_window(p_prev_from, p_prev_to);
  v_org uuid := app.current_org_id();
  v_me uuid := (select m.id from app.current_member() m);
  v_today date := app.today_ist();
  v_now timestamptz := now();
begin
  return query
  with mine as materialized (
    select c.id
    from public.clients c
    where c.org_id = v_org and c.admin_id = v_me
      and (p_client_id is null or c.id = p_client_id)
  ),
  dated as (
    select p.client_id, i.project_id, i.state, i.planned_date, i.approved_at, p.held_at,
      p.state as project_state,
      app.deliverable_period_date(i.planned_date, c.period_end, p.delivery_date) as period_date
    from public.project_items i
    join public.projects p on p.id = i.project_id
    join mine on mine.id = p.client_id
    left join public.project_cycles c on c.id = i.cycle_id
    where i.org_id = v_org and p.org_id = v_org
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
    join mine on mine.id = p.client_id
    where p.org_id = v_org
      and p.state = 'completed' and p.completed_at <@ v_window
    group by p.client_id
  ),
  -- The earliest hold among the client's held, unfinished projects (the row's "since 8 Dec").
  held_from as (
    select p.client_id, min((p.held_at at time zone 'Asia/Kolkata')::date) as since
    from public.projects p
    join mine on mine.id = p.client_id
    where p.org_id = v_org and p.held_at is not null and p.state in ('open', 'in_progress')
    group by p.client_id
  ),
  -- Stuck now: report_client_board_v3's rule (open deliverables of open, unheld projects; the wait
  -- at the next unticked stage since the tick before it, else the cycle's start, else the item's
  -- creation; more than 3 days; the 200 longest).
  open_items as (
    select i.id, i.created_at, p.client_id, cy.period_start
    from public.project_items i
    join public.projects p on p.id = i.project_id
    join mine on mine.id = p.client_id
    left join public.project_cycles cy on cy.id = i.cycle_id
    where i.org_id = v_org and p.org_id = v_org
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
    join mine on mine.id = p.client_id
    where r.org_id = v_org and i.org_id = v_org and p.org_id = v_org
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
      coalesce(b.n, 0) as sent_back, h.since as held_since
    from public.clients c
    join mine on mine.id = c.id
    left join public.members a on a.id = c.admin_id and a.org_id = v_org
    left join per_client w on w.client_id = c.id
    left join completed k on k.client_id = c.id
    left join per_client_stuck t on t.client_id = c.id
    left join sent b on b.client_id = c.id
    left join held_from h on h.client_id = c.id
    where c.org_id = v_org
      and (p_client_id is not null or w.client_id is not null or k.client_id is not null
        or t.client_id is not null or b.client_id is not null
        or (c.state = 'active' and c.archived_at is null))
  )
  select r.id, r.name, r.admin_id, r.admin_name, r.active, null::uuid, null::text, null::text, null::date,
    r.planned, r.done, r.overdue, r.no_date, r.held, r.on_track, r.done_on_time, r.overdue_outside,
    r.oldest_overdue_days, r.due_so_far, r.due_next_3_days, r.projects_completed, r.prev_planned,
    r.prev_done, r.prev_done_on_time, r.prev_open, r.stuck, r.oldest_days, r.oldest_stage, r.sent_back,
    r.held_since
  from client_rows r
  union all
  select r.id, r.name, r.admin_id, r.admin_name, r.active, p.id, p.name, p.recurrence::text, p.delivery_date,
    x.planned, x.done, x.overdue, x.no_date, x.held, x.on_track, x.done_on_time, 0,
    null::integer, 0, 0, 0, 0, 0, 0, 0, 0, null::numeric, null::text, 0, null::date
  from per_project x
  join client_rows r on r.id = x.client_id
  join public.projects p on p.id = x.project_id and p.org_id = v_org
  order by 2, 1, 6 nulls first, 7;
end;
$$;

comment on function public.report_my_client_board(date, date, date, date, uuid) is
  'v3.14 The Admin''s Reports and the Admin''s client page: report_client_board_v3''s columns and '
  'rules (plus held_since, the earliest hold of a held unfinished project) for the clients the '
  'caller runs only (clients.admin_id = the caller). reports.scoped or reports.all '
  '(app.report_scoped_window, first); security definer, every read filtered by the caller''s '
  'organization and clients. Never money.';

revoke all on function public.report_my_client_board(date, date, date, date, uuid)
  from public, anon, service_role;
grant execute on function public.report_my_client_board(date, date, date, date, uuid) to authenticated;

-- 2. The caller's card facts, counted as report_admin_facts_v2 counts them -------------------------

create function public.report_my_admin_facts(
  p_from date, p_to date, p_prev_from date, p_prev_to date
)
returns table (
  sent_back integer,
  approve_median_hours numeric,
  prev_approve_median_hours numeric,
  overdue_earlier integer,
  due_this_week integer,
  oldest_overdue_item_id uuid,
  oldest_overdue_project_id uuid,
  oldest_overdue_cycle_id uuid,
  oldest_overdue_client_id uuid,
  oldest_overdue_title text,
  oldest_overdue_client_name text,
  oldest_overdue_days integer,
  next_due_item_id uuid,
  next_due_project_id uuid,
  next_due_cycle_id uuid,
  next_due_client_id uuid,
  next_due_title text,
  next_due_client_name text,
  next_due_date date,
  working_days integer,
  working_days_gone integer,
  same_point_to date
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_window tstzrange := app.report_scoped_window(p_from, p_to);
  v_prev tstzrange := app.report_scoped_window(p_prev_from, p_prev_to);
  v_org uuid := app.current_org_id();
  v_me uuid := (select m.id from app.current_member() m);
  v_today date := app.today_ist();
  -- Sunday of this IST week (weeks run Monday to Sunday, as the reports' Week).
  v_week_end date := v_today + (7 - extract(isodow from v_today)::integer);
begin
  return query
  with mine as materialized (
    select c.id, c.name
    from public.clients c
    where c.org_id = v_org and c.admin_id = v_me
  ),
  -- The period's working days, and those before today (the card's "n working days left,
  -- including today" and its clock). app.is_working_day is not the caller's to execute; this
  -- function is definer, as report_landing_work.
  period_days as (
    select count(*)::integer as total,
      count(*) filter (where g.d::date < v_today)::integer as gone
    from generate_series(p_from, p_to, interval '1 day') g(d)
    where app.is_working_day(g.d::date) is not false
  ),
  -- The same point in the period before, in working days (owner, 10 Dec 2026: "working days
  -- everywhere"): while this period runs and today is its working day N, the period before's
  -- working day N; otherwise its last day.
  so_far as (
    select count(*)::integer as n
    from generate_series(p_from, least(v_today, p_to), interval '1 day') g(d)
    where app.is_working_day(g.d::date) is not false
  ),
  prev_days as (
    select g.d::date as d, row_number() over (order by g.d) as n
    from generate_series(p_prev_from, p_prev_to, interval '1 day') g(d)
    where app.is_working_day(g.d::date) is not false
  ),
  same_point as (
    select case
      when v_today < p_from or v_today >= p_to then p_prev_to
      when (select n from so_far) = 0 then p_prev_from
      else coalesce((select pd.d from prev_days pd where pd.n = (select n from so_far)), p_prev_to)
    end as to_date
  ),
  sent as (
    select count(*)::integer as n
    from public.item_reviews r
    join public.project_items i on i.id = r.item_id
    join public.projects p on p.id = i.project_id
    join mine on mine.id = p.client_id
    where r.org_id = v_org and i.org_id = v_org and p.org_id = v_org
      and r.decision = 'rejected' and r.at <@ v_window
  ),
  approved as (
    select
      round((percentile_cont(0.5) within group (
        order by extract(epoch from (i.approved_at - i.done_at)) / 3600.0)
        filter (where i.approved_at <@ v_window))::numeric, 1) as hours,
      round((percentile_cont(0.5) within group (
        order by extract(epoch from (i.approved_at - i.done_at)) / 3600.0)
        filter (where i.approved_at <@ v_prev))::numeric, 1) as prev_hours
    from public.project_items i
    join public.projects p on p.id = i.project_id
    join mine on mine.id = p.client_id
    where i.org_id = v_org and p.org_id = v_org and i.state = 'approved'
      and (i.approved_at <@ v_window or i.approved_at <@ v_prev)
      and i.done_at is not null and i.approved_at >= i.done_at
  ),
  open_items as (
    select i.id, i.project_id, i.cycle_id, p.client_id, i.title, mine.name as client_name,
      i.planned_date,
      app.deliverable_period_date(i.planned_date, cy.period_end, p.delivery_date) as period_date,
      app.deliverable_status(i.state, i.planned_date,
        app.deliverable_period_date(i.planned_date, cy.period_end, p.delivery_date),
        p.state, p.held_at, v_today) as status
    from public.project_items i
    join public.projects p on p.id = i.project_id
    join mine on mine.id = p.client_id
    left join public.project_cycles cy on cy.id = i.cycle_id
    where i.org_id = v_org and p.org_id = v_org and i.state = 'open'
  ),
  counts as (
    select
      count(*) filter (where o.status = 'overdue' and o.period_date < p_from)::integer as overdue_earlier,
      count(*) filter (where o.status = 'on_track'
        and o.planned_date between v_today and v_week_end)::integer as due_this_week
    from open_items o
  ),
  oldest as (
    select o.id, o.project_id, o.cycle_id, o.client_id, o.title, o.client_name,
      (v_today - o.period_date)::integer as days
    from open_items o
    where o.status = 'overdue'
    order by o.period_date, lower(o.client_name), lower(o.title), o.id
    limit 1
  ),
  next_due as (
    select o.id, o.project_id, o.cycle_id, o.client_id, o.title, o.client_name, o.planned_date
    from open_items o
    where o.status = 'on_track' and o.planned_date >= v_today
    order by o.planned_date, lower(o.client_name), lower(o.title), o.id
    limit 1
  )
  select s.n, a.hours, a.prev_hours, c.overdue_earlier, c.due_this_week,
    o.id, o.project_id, o.cycle_id, o.client_id, o.title, o.client_name, o.days,
    n.id, n.project_id, n.cycle_id, n.client_id, n.title, n.client_name, n.planned_date,
    d.total, d.gone, sp.to_date
  from sent s
  cross join approved a
  cross join counts c
  cross join period_days d
  cross join same_point sp
  left join oldest o on true
  left join next_due n on true;
end;
$$;

comment on function public.report_my_admin_facts(date, date, date, date) is
  'v3.14 The Admin''s Reports, the "Your clients" card: report_admin_facts_v2''s card row for the '
  'clients the caller runs (clients.admin_id = the caller): sent_back, the done-to-approved median '
  'in the period and the period before, overdue_earlier, due_this_week, the oldest overdue and the '
  'next due deliverable, the period''s working days (all, and those before today) and the same point '
  'in the period before (its working day N while this period runs on working day N). Always one row. reports.scoped or reports.all (app.report_scoped_window, '
  'first); security definer; own org and own clients only. Never money.';

revoke all on function public.report_my_admin_facts(date, date, date, date)
  from public, anon, service_role;
grant execute on function public.report_my_admin_facts(date, date, date, date) to authenticated;
