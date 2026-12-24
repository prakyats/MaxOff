-- v4.25 "Stuck" counts from the day a deliverable was made (owner, 24 Dec 2026).
-- An open deliverable is stuck when its next unticked stage has waited more than 3 days: since the latest
-- earlier tick, else since the start of its month's (or week's) cycle, else since it was made. Work added
-- later in a cycle therefore counted days on which it did not exist: made today, "4 stuck · oldest 23 days".
-- With nothing ticked it now counts from the cycle's start or from when it was made, WHICHEVER IS LATER.
-- A deliverable carried on from an earlier cycle is a new row (carried_from_item_id), made in that earlier
-- cycle: its row's created_at is the moment of the carry, so its cycle's start counts, as before. greatest()
-- passes over what is missing; a one-time project's cycle has no start, so its work counts from the making.
--
-- Each function is its newest body with that one expression changed (and the column it needs read beside
-- created_at), everything else word for word: signature, security, search_path; `create or replace` keeps
-- owner, grants and comment. What a stage took (report_stage_durations) is another figure and stays. No
-- table, column, grant or policy. Expand-only.

CREATE OR REPLACE FUNCTION app.month_snapshot_reports(p_org uuid, p_month date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
 SET "TimeZone" TO 'UTC'
AS $function$
declare
  v_month date := app.month_start(p_month);
  v_last date := (v_month + interval '1 month')::date - 1;
  -- Work due from here on is the month after's.
  v_end timestamptz := app.ist_day_start(v_last + 1);
  -- The month before, whole: what an ended month's Client work compares with.
  v_prev date := (v_month - interval '1 month')::date;
  v_today date := app.today_ist();
begin
  if p_org is null or v_month is null then
    perform app.fail('VALIDATION', 'Pick a month.');
  end if;
  -- As app.month_snapshot_build: only for an Owner of p_org. The reads below answer for the caller's organization.
  if not (select app.has_permission('finance.view'))
     or (select c.org_id from app.current_member() c) is distinct from p_org then
    perform app.fail('FORBIDDEN', 'Only the Owner closes a month.');
  end if;

  return jsonb_build_object(
    'team', (
      select coalesce(jsonb_agg(
          to_jsonb(s) || jsonb_build_object('hours', to_jsonb(h) - 'id', 'days', to_jsonb(d.statuses))
          -- The page's own order (month_summary_v2's), so a closed month reads as it did.
          order by s.full_name, s.id), '[]'::jsonb)
      from public.month_summary_v2(v_month) s
      left join public.month_summary_hours(v_month) h on h.id = s.id
      left join public.report_people_days_v2(v_month, v_last) d on d.member_id = s.id),
    'people', (
      -- Open and overdue at this moment, of the month or from before it, in report_people_v2's own terms.
      with left_open as (
        select t.primary_owner_id as member_id, count(*)::integer as open_now,
          count(*) filter (where app.task_is_overdue(t.state, t.due_at, t.held_at, now()))::integer as overdue_now
        from public.tasks t
        where t.org_id = p_org and t.archived_at is null and t.due_at < v_end
          and t.state in ('todo', 'in_progress', 'submitted', 'admin_approved', 'changes_requested')
        group by t.primary_owner_id),
      rows as materialized (
        select r.member_id,
          to_jsonb(r) || jsonb_build_object('open_now', coalesce(o.open_now, 0),
                                            'overdue_now', coalesce(o.overdue_now, 0)) as row
        from public.report_people_v2(v_month, v_last) r
        join public.members m on m.id = r.member_id
        left join left_open o on o.member_id = r.member_id
        -- Work of the month, or on the team by then: not someone who joined after it, or is here for later work alone.
        where r.due > 0 or r.owned_completed > 0 or r.revision_loops > 0 or r.helped > 0 or r.noted_in_hours is not null
           or o.member_id is not null or (r.status = 'active' and app.to_ist_date(m.joined_at) <= v_last))
      select jsonb_build_object(
        'rows', (select coalesce(jsonb_agg(r.row order by r.member_id), '[]'::jsonb) from rows r),
        -- The page lists a late task under its owner's row, so never the Owner's own.
        'late', (
          select coalesce(jsonb_agg(to_jsonb(l) order by l.task_id), '[]'::jsonb)
          from public.report_task_delays_v2(v_month, v_last) l
          where l.primary_owner_id in (select r.member_id from rows r) and (not l.open or l.due_at < v_end)))),
    'client_work', (
      -- The deliverables of the month, of the one before it and still open from earlier, in report_client_board_v2's own
      -- terms: a client with one, or with a project completed in the month, is on By Admin.
      with items as materialized (
        select i.id, p.client_id, i.created_at, i.carried_from_item_id, y.period_start, d.period_date,
          app.deliverable_status(i.state, i.planned_date, d.period_date, p.state, p.held_at, v_today) as status,
          i.state = 'open' and p.state in ('open', 'in_progress') and p.held_at is null as in_work
        from public.project_items i
        join public.projects p on p.id = i.project_id and p.org_id = p_org
        left join public.project_cycles y on y.id = i.cycle_id
        cross join lateral (
          select app.deliverable_period_date(i.planned_date, y.period_end, p.delivery_date) as period_date) d
        where i.org_id = p_org
          -- By its planned date first (the period date of a dated one), as the board does; then by the period date.
          and (i.planned_date is null or i.planned_date between v_prev and v_last
               or (i.state = 'open' and i.planned_date <= v_last))
          and d.period_date <= v_last and (i.state = 'open' or d.period_date >= v_prev)),
      own as (
        select i.client_id,
          count(*) filter (where i.status = 'overdue' and i.period_date < v_month)::integer as overdue_earlier,
          max(v_today - i.period_date) filter (where i.status = 'overdue')::integer as oldest_overdue_days
        from items i
        group by i.client_id),
      -- Stuck at this moment, of those, by report_client_board_v3's own rule: more than 3 days at the next step. Counted
      -- here, because the live lists stop at their 200 longest waits and later work can fill them.
      next_step as (
        select distinct on (s.item_id) s.item_id, s.previous_tick
        from (
          select l.item_id, l.done_at, row_number() over w as rank,
            max(l.done_at) over (w rows between unbounded preceding and 1 preceding) as previous_tick
          from public.project_item_stage_list l
          join items i on i.id = l.item_id and i.in_work
          where l.org_id = p_org and l.archived_at is null
          window w as (
            partition by l.item_id
            order by (l.group_label is not null), coalesce(l.group_position, '') collate "C",
              coalesce(l.group_label, '') collate "C", l.position collate "C", l.id)) s
        where s.done_at is null
        order by s.item_id, s.rank),
      waiting as (
        select i.client_id, count(*)::integer as stuck
        from next_step n
        join items i on i.id = n.item_id
        where extract(epoch from now() - coalesce(n.previous_tick,
        greatest(app.ist_day_start(i.period_start), case when i.carried_from_item_id is null then i.created_at end),
        i.created_at)) / 86400 > 3
        group by i.client_id)
      select jsonb_build_object(
        'clients', (
          select coalesce(jsonb_agg(
              (to_jsonb(c) - array['project_id', 'project_name', 'recurrence', 'delivery_date', 'overdue_outside',
                                   'due_next_3_days', 'stuck_oldest_days', 'stuck_oldest_stage'])
                || jsonb_build_object('on_board', o.client_id is not null or c.projects_completed > 0,
                                      'overdue_earlier', coalesce(o.overdue_earlier, 0),
                                      'oldest_overdue_days', o.oldest_overdue_days, 'stuck', coalesce(w.stuck, 0))
              order by c.client_id), '[]'::jsonb)
          from public.report_client_board_v3(v_month, v_last, v_prev, v_month - 1) c
          join public.clients k on k.id = c.client_id
          left join own o on o.client_id = c.client_id
          left join waiting w on w.client_id = c.client_id
          where c.project_id is null
            -- Work of the month, or a client of the time with nothing planned: not one who came after it, or is here for
            -- later work alone.
            and (o.client_id is not null or c.projects_completed > 0 or c.sent_back > 0
                 or (c.active and app.to_ist_date(k.activated_at) <= v_last))),
        'admins', (
          select coalesce(jsonb_agg(jsonb_build_object(
              'admin_id', a.admin_id, 'sent_back', a.sent_back, 'approve_median_hours', a.approve_median_hours,
              'overdue_earlier', a.overdue_earlier)
              order by a.admin_id nulls last), '[]'::jsonb)
          from public.report_admin_facts_v2(v_month, v_last) a))));
end;
$function$;

CREATE OR REPLACE FUNCTION public.report_client_board_v3(p_from date, p_to date, p_prev_from date, p_prev_to date, p_client_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(client_id uuid, client_name text, admin_id uuid, admin_name text, active boolean, project_id uuid, project_name text, recurrence text, delivery_date date, planned integer, done integer, overdue integer, no_date integer, held integer, on_track integer, done_on_time integer, overdue_outside integer, oldest_overdue_days integer, due_so_far integer, due_next_3_days integer, projects_completed integer, prev_planned integer, prev_done integer, prev_done_on_time integer, prev_open integer, stuck integer, stuck_oldest_days numeric, stuck_oldest_stage text, sent_back integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    select i.id, i.created_at, i.carried_from_item_id, p.client_id, cy.period_start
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
        n.previous_tick,
        greatest(app.ist_day_start(o.period_start), case when o.carried_from_item_id is null then o.created_at end),
        o.created_at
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
$function$;

CREATE OR REPLACE FUNCTION public.report_landing_work()
 RETURNS TABLE(total integer, red integer, unplanned_clients integer, working_days integer, working_days_gone integer, working_days_so_far integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_today date := app.today_ist();
  v_from date := date_trunc('month', v_today)::date;
  v_to date := (date_trunc('month', v_today) + interval '1 month - 1 day')::date;
  -- The guard first (reports.all, the period bounded): RLS is bypassed below, so every read is
  -- filtered by the caller's organization explicitly.
  v_window tstzrange := app.report_window(v_from, v_to);
  v_org uuid := app.current_org_id();
  v_now timestamptz := now();
begin
  return query
  with month_days as materialized (
    select g.d::date as d
    from generate_series(v_from, v_to, interval '1 day') g(d)
    where app.is_working_day(g.d::date) is not false
  ),
  open_items as (
    select i.id, i.created_at, i.carried_from_item_id, cy.period_start
    from public.project_items i
    join public.projects p on p.id = i.project_id
    left join public.project_cycles cy on cy.id = i.cycle_id
    where i.org_id = v_org and p.org_id = v_org
      and i.state = 'open'
      and p.state in ('open', 'in_progress')
      and p.held_at is null
  ),
  ordered as (
    select s.item_id, s.done_at,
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
    select distinct on (o.item_id) o.item_id, o.previous_tick
    from ordered o
    where o.done_at is null
    order by o.item_id, o.rank
  ),
  waiting as (
    select o.id as item_id,
      extract(epoch from v_now - coalesce(
        n.previous_tick,
        greatest(app.ist_day_start(o.period_start), case when o.carried_from_item_id is null then o.created_at end),
        o.created_at
      )) / 86400 as days
    from next_stage n
    join open_items o on o.id = n.item_id
  ),
  stuck as (
    select w.days
    from waiting w
    where w.days > 3
    order by w.days desc, w.item_id
    limit 200
  ),
  planned_clients as (
    select distinct p.client_id
    from public.project_items i
    join public.projects p on p.id = i.project_id
    left join public.project_cycles c on c.id = i.cycle_id
    where i.org_id = v_org and p.org_id = v_org
      and i.state not in ('cancelled', 'carried')
      and app.deliverable_period_date(i.planned_date, c.period_end, p.delivery_date)
        between v_from and v_to
  )
  select
    (select count(*) from stuck)::integer,
    (select count(*) filter (where round(s.days::numeric, 1) >= 5) from stuck s)::integer,
    (select count(*) from public.clients k
      where k.org_id = v_org and k.state = 'active' and k.archived_at is null
        and not exists (select 1 from planned_clients pc where pc.client_id = k.id))::integer,
    (select count(*) from month_days)::integer,
    (select count(*) from month_days m where m.d < v_today)::integer,
    (select count(*) from month_days m where m.d <= v_today)::integer;
end;
$function$;

CREATE OR REPLACE FUNCTION public.report_my_client_board(p_from date, p_to date, p_prev_from date, p_prev_to date, p_client_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(client_id uuid, client_name text, admin_id uuid, admin_name text, active boolean, project_id uuid, project_name text, recurrence text, delivery_date date, planned integer, done integer, overdue integer, no_date integer, held integer, on_track integer, done_on_time integer, overdue_outside integer, oldest_overdue_days integer, due_so_far integer, due_next_3_days integer, projects_completed integer, prev_planned integer, prev_done integer, prev_done_on_time integer, prev_open integer, stuck integer, stuck_oldest_days numeric, stuck_oldest_stage text, sent_back integer, held_since date)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    select i.id, i.created_at, i.carried_from_item_id, p.client_id, cy.period_start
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
        n.previous_tick,
        greatest(app.ist_day_start(o.period_start), case when o.carried_from_item_id is null then o.created_at end),
        o.created_at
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
$function$;

CREATE OR REPLACE FUNCTION public.report_work_stuck(p_from date, p_to date)
 RETURNS TABLE(kind text, project_id uuid, project_name text, client_id uuid, client_name text, stage_key text, stage_name text, ticks integer, median_days numeric, longest_days numeric, item_id uuid, cycle_id uuid, item_title text, admin_id uuid, admin_name text, waiting_days numeric)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  v_window tstzrange := app.report_window(p_from, p_to);
  v_now timestamptz := now();
begin
  return query
  with open_items as (
    select i.id, i.project_id, i.cycle_id, i.title, i.created_at, i.carried_from_item_id, p.name as project_name,
      p.client_id, cy.period_start
    from public.project_items i
    join public.projects p on p.id = i.project_id
    left join public.project_cycles cy on cy.id = i.cycle_id
    where i.state = 'open'
      and p.state in ('open', 'in_progress')
      and p.held_at is null
  ),
  ordered as (
    select s.item_id, s.name, s.done_at,
      row_number() over w as rank,
      max(s.done_at) over (w rows between unbounded preceding and 1 preceding) as previous_tick
    from public.project_item_stage_list s
    join open_items o on o.id = s.item_id
    where s.archived_at is null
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
    select o.id as item_id, o.project_id, o.project_name, o.client_id, o.cycle_id, o.title, n.name,
      extract(epoch from v_now - coalesce(
        n.previous_tick,
        greatest(app.ist_day_start(o.period_start), case when o.carried_from_item_id is null then o.created_at end),
        o.created_at
      )) / 86400 as days
    from next_stage n
    join open_items o on o.id = n.item_id
  ),
  stuck as (
    select w.*
    from waiting w
    where w.days > 3
    order by w.days desc, w.item_id
    limit 200
  )
  select 'stuck'::text, s.project_id, s.project_name, s.client_id, c.name, lower(s.name), s.name,
    null::integer, null::numeric, null::numeric, s.item_id, s.cycle_id, s.title, c.admin_id,
    m.full_name, round(s.days::numeric, 1)
  from stuck s
  join public.clients c on c.id = s.client_id
  left join public.members m on m.id = c.admin_id
  union all
  select 'stage'::text, d.project_id, d.project_name, null::uuid, d.client_name, d.stage_key,
    d.stage_name, d.ticks, d.median_days, d.longest_days, null::uuid, null::uuid, null::text,
    null::uuid, null::text, null::numeric
  from public.report_stage_durations(p_from, p_to) d;
end;
$function$;

CREATE OR REPLACE FUNCTION public.report_work_stuck_count()
 RETURNS TABLE(total integer, red integer)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  v_today date := app.today_ist();
  v_window tstzrange := app.report_window(v_today, v_today);
  v_now timestamptz := now();
begin
  return query
  with open_items as (
    select i.id, i.created_at, i.carried_from_item_id, cy.period_start
    from public.project_items i
    join public.projects p on p.id = i.project_id
    left join public.project_cycles cy on cy.id = i.cycle_id
    where i.state = 'open'
      and p.state in ('open', 'in_progress')
      and p.held_at is null
  ),
  ordered as (
    select s.item_id, s.done_at,
      row_number() over w as rank,
      max(s.done_at) over (w rows between unbounded preceding and 1 preceding) as previous_tick
    from public.project_item_stage_list s
    join open_items o on o.id = s.item_id
    where s.archived_at is null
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
    select distinct on (o.item_id) o.item_id, o.previous_tick
    from ordered o
    where o.done_at is null
    order by o.item_id, o.rank
  ),
  waiting as (
    select o.id as item_id,
      extract(epoch from v_now - coalesce(
        n.previous_tick,
        greatest(app.ist_day_start(o.period_start), case when o.carried_from_item_id is null then o.created_at end),
        o.created_at
      )) / 86400 as days
    from next_stage n
    join open_items o on o.id = n.item_id
  ),
  stuck as (
    select w.days
    from waiting w
    where w.days > 3
    order by w.days desc, w.item_id
    limit 200
  )
  select count(*)::integer, (count(*) filter (where round(s.days::numeric, 1) >= 5))::integer
  from stuck s;
end;
$function$;

CREATE OR REPLACE FUNCTION public.report_work_waiting()
 RETURNS TABLE(stage_name text, open integer, b_lt1 integer, b_1_2 integer, b_2_3 integer, b_3_5 integer, b_ge5 integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_today date := app.today_ist();
  -- The guard first (reports.all): RLS is bypassed below, so every read is filtered by the
  -- caller's organization explicitly.
  v_window tstzrange := app.report_window(v_today, v_today);
  v_org uuid := app.current_org_id();
  v_now timestamptz := now();
begin
  return query
  with open_items as (
    select i.id, i.created_at, i.carried_from_item_id, cy.period_start
    from public.project_items i
    join public.projects p on p.id = i.project_id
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
    select n.name,
      extract(epoch from v_now - coalesce(
        n.previous_tick,
        greatest(app.ist_day_start(o.period_start), case when o.carried_from_item_id is null then o.created_at end),
        o.created_at
      )) / 86400 as days
    from next_stage n
    join open_items o on o.id = n.item_id
  )
  select min(w.name),
    count(*)::integer,
    count(*) filter (where w.days < 1)::integer,
    count(*) filter (where w.days >= 1 and w.days < 2)::integer,
    count(*) filter (where w.days >= 2 and w.days <= 3)::integer,
    count(*) filter (where w.days > 3 and round(w.days::numeric, 1) < 5)::integer,
    count(*) filter (where w.days > 3 and round(w.days::numeric, 1) >= 5)::integer
  from waiting w
  group by lower(w.name)
  order by count(*) desc, lower(w.name);
end;
$function$;

comment on function public.report_work_stuck(date, date) is
  'v3.3 Where work is stuck: kind ''stuck'' rows are open deliverables now (project working and not '
  'held) whose next unticked stage has waited more than 3 days since the latest earlier tick, else '
  'since the cycle''s start (IST) or the making, whichever is later (v4.25; carried work: the start); oldest first, at most 200, '
  'with client, project, cycle, stage, the client''s Admin and waiting_days. kind ''stage'' rows are '
  'report_stage_durations(p_from, p_to). reports.all only; security invoker.';
