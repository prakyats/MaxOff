-- Month close keeps everything (owner 22 Dec 2026: "a closed month stays as you closed it"; kickoff 9 decision 17:
-- "The snapshot holds everything the Owner's month reports show"; WORKFLOWS §7.1, v3.5 Q2 and Q12; DATA-MODEL §9a).
-- v3.5 saved the revenue, the expense totals and month_summary(). The team's month, the people report and the client
-- work were to follow once v3.0 "Reports" was in; until now Month, Tasks by person and Client work recounted a closed
-- month live.
--
--   app.month_snapshot_reports(org, month)   the three reports' rows as the Owner's pages read them, one document:
--       team         one object a person: month_summary_v2()'s row, its hours (month_summary_hours()) and its day
--                    words (report_people_days_v2())                                            -> Month
--       people       rows (report_people_v2()) and late (report_task_delays_v2(), the rows' own people) -> Tasks by person
--       client_work  clients (report_client_board_v3()'s client rows; on_board = By Admin lists it too) and admins (a
--                    card's own facts)                                                           -> Client work
--     What belongs to the month after is not kept, though the live page shows it beside the month: a task or a
--     deliverable due after it (open, overdue, stuck or due soon by now), a card's next action and open escalations, a
--     person or a client who came after it. A closed month is read for years: January's work must not mark December
--     "At risk", nor stand in it as "overdue at close", for ever.
--   month_close, month_correct   store the v3.5 document with these keys beside it. schema stays 1: keys are added,
--                                none changes (DATA-MODEL §9a "same schema number while only keys are added").
--   app.month_snapshot_figures   compares the three reports on what the PERIOD holds: never a name or a role, never what
--                                is only true at the moment (open, overdue, stuck, credits used since), never a row that
--                                holds nothing (someone who joined, a client who came, after the month). v3.5's
--                                month_summary, the same rows as team's, by the same rule.
--   app.month_report_changes     who moved since the close, by report: ids and names, no figure.
--   month_close_read             gains changed_reports (the above against a live rebuild) and no longer sends the
--                                three saved reports to the close screen, which does not draw them.
--   month_saved_report(month, report)   one saved report of a closed month, for its page.
--   month_close_states           gains each closed month's saved potential and achieved, for Revenue's six month rows
--                                (they showed today's figure beside "Closed 2 Dec · v1").
--
-- app.month_snapshot_build is untouched: "the same data builds the same document" (pgTAP 161) stays true of it. The
-- reports hold what was true at the close as well (open, overdue, stuck), so they are built apart, by the close and the
-- correction only.
--
-- A month closed before this migration has none of the three keys. Nothing is filled in: its pages stay live and say so,
-- and a correction saves them (v3.5 Q2). No month is closed in production yet (owner, 22 Dec 2026).
--
-- Money (invariant 2): none of the three reports holds an amount. month_saved_report can answer nothing but those three
-- keys; the totals in month_close_states are finance.view's, as that function always was. Only the Owner learns that a
-- month is closed (PERMISSIONS "Month close"): one refusal for everyone else, first, whatever the month.
--
-- EXPAND-ONLY: three new functions; five replaced in place with the same signature, so their grants stay. No table, no
-- column, no stored row changes. Append-only: never edit once applied.

-- 1. The three reports as the Owner's pages read them --------------------------------------------------------------
create function app.month_snapshot_reports(p_org uuid, p_month date)
returns jsonb
language plpgsql
stable
set search_path = ''
-- The times in the document are written alike whatever session builds it (they are compared as they are written).
set timezone = 'UTC'
as $$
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
        select i.id, p.client_id, i.created_at, y.period_start, d.period_date,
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
        where extract(epoch from now() - coalesce(n.previous_tick, app.ist_day_start(i.period_start), i.created_at)) / 86400 > 3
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
$$;
revoke all on function app.month_snapshot_reports(uuid, date) from public, anon, authenticated;
grant execute on function app.month_snapshot_reports(uuid, date) to service_role;
comment on function app.month_snapshot_reports(uuid, date) is
  'Month close keeps everything (22 Dec 2026, DATA-MODEL §9a): the team''s month, the people report and the client work of an IST month as the Owner''s Month, Tasks by person and Client work read them. Open, overdue and stuck are as at this moment, of work due by the month''s end only; nothing that belongs to the month after is in it (later work, next actions, escalations, a person or a client who came after it). No amount. Built by month_close and month_correct, and by month_close_read to say who moved. Internal: only for an Owner of p_org (service_role, never authenticated).';

-- 2. What a correction compares --------------------------------------------------------------------------------------
-- v3.5's body (20261125174525), unchanged to "The three reports".
create or replace function app.month_snapshot_figures(p_data jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v jsonb;
  r record;
begin
  if p_data is null then
    return null;
  end if;
  if jsonb_typeof(p_data) <> 'object' then
    return p_data;
  end if;
  v := p_data;

  -- The cycles, and each cycle's deliverables.
  if jsonb_typeof(v #> '{revenue,cycles}') = 'array' then
    v := jsonb_set(v, '{revenue,cycles}', (
      select coalesce(jsonb_agg(
        case
          when jsonb_typeof(c.value) <> 'object' then c.value
          when jsonb_typeof(c.value -> 'items') = 'array' then
            jsonb_set(c.value - array['client_name', 'project_name', 'label'], '{items}', (
              select coalesce(jsonb_agg(
                case when jsonb_typeof(i.value) = 'object' then i.value - 'title' else i.value end
                order by i.n), '[]'::jsonb)
              from jsonb_array_elements(c.value -> 'items') with ordinality i(value, n)))
          else c.value - array['client_name', 'project_name', 'label']
        end
        order by c.n), '[]'::jsonb)
      from jsonb_array_elements(v #> '{revenue,cycles}') with ordinality c(value, n)));
  end if;

  -- The other lists that copy a name.
  for r in
    select t.path, t.keys
    from (values
      ('{revenue,projects}'::text[], array['client_name', 'project_name']),
      ('{revenue,advances}'::text[], array['client_name', 'project_name']),
      ('{revenue,totals,by_client}'::text[], array['client_name']),
      ('{expenses}'::text[], array['full_name'])
    ) t(path, keys)
  loop
    if jsonb_typeof(v #> r.path) = 'array' then
      v := jsonb_set(v, r.path, (
        select coalesce(jsonb_agg(
          case when jsonb_typeof(e.value) = 'object' then e.value - r.keys else e.value end
          order by e.n), '[]'::jsonb)
        from jsonb_array_elements(v #> r.path) with ordinality e(value, n)));
    end if;
  end loop;

  -- The three reports, and month_summary (v3.5's copy of team's rows): what the period holds, by whose it is (a rename
  -- moves a row, never a figure). `moment` is a name, a state, or what is true only at the moment it was read; `facts`
  -- are the counts a row must have one of to say anything (someone who came back since has a row of last month, empty).
  for r in
    select t.path, t.id, t.moment, t.facts
    from (values
      ('{month_summary}'::text[], 'id',
       array['full_name', 'role', 'status', 'credits_used', 'credits_expired'],
       array['days_worked', 'additional_leave', 'comp_leave_days', 'days_off_worked', 'pending_days', 'overtime_notes',
             'credits_granted']),
      ('{team}'::text[], 'id',
       array['full_name', 'role', 'status', 'credits_used', 'credits_expired'],
       array['days_worked', 'additional_leave', 'comp_leave_days', 'days_off_worked', 'pending_days', 'overtime_notes',
             'credits_granted']),
      ('{people,rows}'::text[], 'member_id',
       array['full_name', 'engagement', 'status', 'open_now', 'overdue_now'],
       array['due', 'due_done', 'owned_completed', 'on_time', 'completed_late', 'helped', 'revision_loops',
             'hand_in_hours', 'noted_in_hours']),
      ('{client_work,clients}'::text[], 'client_id',
       array['client_name', 'admin_id', 'admin_name', 'active', 'on_board', 'overdue_earlier', 'oldest_overdue_days',
             'due_so_far', 'prev_planned', 'prev_done', 'prev_done_on_time', 'prev_open', 'stuck'],
       array['planned', 'done', 'overdue', 'no_date', 'held', 'on_track', 'done_on_time', 'projects_completed',
             'sent_back'])
    ) t(path, id, moment, facts)
  loop
    if jsonb_typeof(v #> r.path) = 'array' then
      v := jsonb_set(v, r.path, (
        select coalesce(jsonb_agg(e.value - r.moment order by e.value ->> r.id), '[]'::jsonb)
        from jsonb_array_elements(v #> r.path) e(value)
        where exists (select 1 from unnest(r.facts) f where coalesce((e.value ->> f)::numeric, 0) <> 0)));
    end if;
  end loop;
  -- The tasks handed in late in the month; the ones overdue at that moment, and the words beside them, are not its own.
  if jsonb_typeof(v #> '{people,late}') = 'array' then
    v := jsonb_set(v, '{people,late}', (
      select coalesce(jsonb_agg(e.value - array['title', 'type_name', 'client_name', 'late_reason']
                                order by e.value ->> 'task_id'), '[]'::jsonb)
      from jsonb_array_elements(v #> '{people,late}') e(value)
      where e.value ->> 'open' = 'false'));
  end if;
  -- A client's Admin may change later, and its cards regroup with it: the clients' own rows hold what moved.
  v := v #- '{client_work,admins}';

  return v;
end;
$$;
comment on function app.month_snapshot_figures(jsonb) is
  'v3.5 U3, paths since U4, the three reports since 22 Dec 2026 (WORKFLOWS §7.4): a snapshot document without the names it '
  'copies, by path only (revenue.cycles[] client_name, project_name, label; their items[] title; revenue.projects[] and '
  'revenue.advances[] client_name, project_name; revenue.totals.by_client[] client_name; expenses[] full_name), and of '
  'month_summary[], team[], people and client_work only what the period holds: no name, no state, nothing true only at the '
  'moment, no row that holds nothing. What month_correct compares, so a rename alone, or a task opened since, is not a '
  'change. Internal (service_role).';

-- 3. Who moved since the close, by report ------------------------------------------------------------------------------
create function app.month_report_changes(p_stored jsonb, p_live jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  with
  f as (select app.month_snapshot_figures(p_stored) as s, app.month_snapshot_figures(p_live) as l),
  -- Every compared row, with whose it is.
  stored as (
    select 'team' as report, e ->> 'id' as id, 'row' as part, e as row from f, jsonb_array_elements(f.s -> 'team') e
    union all select 'people', e ->> 'member_id', 'row', e from f, jsonb_array_elements(f.s #> '{people,rows}') e
    union all select 'people', e ->> 'primary_owner_id', e ->> 'task_id', e from f, jsonb_array_elements(f.s #> '{people,late}') e
    union all select 'client_work', e ->> 'client_id', 'row', e from f, jsonb_array_elements(f.s #> '{client_work,clients}') e
  ),
  live as (
    select 'team' as report, e ->> 'id' as id, 'row' as part, e as row from f, jsonb_array_elements(f.l -> 'team') e
    union all select 'people', e ->> 'member_id', 'row', e from f, jsonb_array_elements(f.l #> '{people,rows}') e
    union all select 'people', e ->> 'primary_owner_id', e ->> 'task_id', e from f, jsonb_array_elements(f.l #> '{people,late}') e
    union all select 'client_work', e ->> 'client_id', 'row', e from f, jsonb_array_elements(f.l #> '{client_work,clients}') e
  ),
  moved as (
    select distinct coalesce(s.report, l.report) as report, coalesce(s.id, l.id) as id
    from stored s
    full join live l on l.report = s.report and l.id = s.id and l.part = s.part
    -- By what the stored row holds, so a column one of the reads gains later is no change to a month closed before it.
    -- `@>` takes a list as a set: the days are compared one by one.
    where not coalesce(l.row @> s.row and (l.row -> 'days') is not distinct from (s.row -> 'days'), false)
  ),
  -- Today's names, else the stored ones.
  names as (
    select distinct on (n.report, n.id) n.report, n.id, n.name
    from (
      select 1 as rank, 'team' as report, e ->> 'id' as id, e ->> 'full_name' as name from jsonb_array_elements(p_live -> 'team') e
      union all select 1, 'people', e ->> 'member_id', e ->> 'full_name' from jsonb_array_elements(p_live #> '{people,rows}') e
      union all select 1, 'client_work', e ->> 'client_id', e ->> 'client_name' from jsonb_array_elements(p_live #> '{client_work,clients}') e
      union all select 2, 'team', e ->> 'id', e ->> 'full_name' from jsonb_array_elements(p_stored -> 'team') e
      union all select 2, 'people', e ->> 'member_id', e ->> 'full_name' from jsonb_array_elements(p_stored #> '{people,rows}') e
      union all select 2, 'client_work', e ->> 'client_id', e ->> 'client_name' from jsonb_array_elements(p_stored #> '{client_work,clients}') e
    ) n
    order by n.report, n.id, n.rank
  )
  select jsonb_object_agg(k.report, case when p_stored ? k.report then (
      select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', n.name) order by lower(n.name), m.id), '[]'::jsonb)
      from moved m
      left join names n on n.report = m.report and n.id = m.id
      where m.report = k.report) end)
  from unnest(array['team', 'people', 'client_work']) k(report);
$$;
revoke all on function app.month_report_changes(jsonb, jsonb) from public, anon, authenticated;
grant execute on function app.month_report_changes(jsonb, jsonb) to service_role;
comment on function app.month_report_changes(jsonb, jsonb) is
  'Month close keeps everything (22 Dec 2026, WORKFLOWS §7.1): who moved since the close in each of the three saved reports: { team, people, client_work }, each a list of { id, name } in name order, empty when nothing moved, null when the document does not hold that report (a month closed before it was saved). Compared as month_correct compares (app.month_snapshot_figures). Ids and names, never a figure. Internal (service_role), read only inside month_close_read.';

-- 4. The close and the correction store them ------------------------------------------------------------------------------
-- v3.5's bodies (20261125155025, 20261125172135); the one change is `|| app.month_snapshot_reports(...)`.
create or replace function public.month_close(month date)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller public.members;
  v_month date := app.month_start(month_close.month);
  v_today date := app.to_ist_date(app.now());
  v_first date;
  v_name text;
  v_id uuid;
begin
  if not app.has_permission('months.close') then
    perform app.fail('FORBIDDEN', 'Only the Owner closes a month.');
  end if;
  select m.* into v_caller from app.current_member() m;
  if v_month is null then
    perform app.fail('VALIDATION', 'Pick a month.');
  end if;
  v_name := to_char(v_month, 'FMMonth YYYY');
  if v_month >= app.month_start(v_today) then
    perform app.fail('VALIDATION', format('%s hasn''t ended yet.', v_name));
  end if;
  v_first := app.first_priced_month(v_caller.org_id);
  if v_first is null or v_month < v_first then
    perform app.fail('VALIDATION', 'Nothing to close.');
  end if;

  -- Two taps never store two v1: one lock per organization and month, then the check (the unique
  -- (org_id, month, version) is the backstop).
  perform pg_advisory_xact_lock(hashtextextended('month_close:' || v_caller.org_id::text || ':' || v_month::text, 0));
  if exists (select 1 from public.month_snapshots s where s.org_id = v_caller.org_id and s.month = v_month) then
    perform app.fail('INVALID_STATE', format('%s is already closed.', v_name));
  end if;

  insert into public.month_snapshots (org_id, month, version, data, closed_by)
  values (v_caller.org_id, v_month, 1,
          app.month_snapshot_build(v_caller.org_id, v_month) || app.month_snapshot_reports(v_caller.org_id, v_month),
          v_caller.id)
  returning id into v_id;

  -- The history entry: the month and the version only. No diff, no amount, no note (WORKFLOWS §7.4).
  insert into public.activity_log (org_id, actor_id, entity, entity_id, action, meta)
  values (v_caller.org_id, v_caller.id, 'month_snapshots', v_id, 'closed',
          jsonb_build_object('month', v_month, 'version', 1));
  return 1;
end;
$$;
comment on function public.month_close(date) is
  'v3.5 (months.close, WORKFLOWS §7.4): the Owner closes an ended IST month (any date of it) from the first priced month on: snapshot version 1 (since 22 Dec 2026 with the team''s month, the people report and the client work), one history entry (month and version, no amount), nobody notified. Returns 1.';

create or replace function public.month_correct(month date, note text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller public.members;
  v_month date := app.month_start(month_correct.month);
  v_note text := btrim(coalesce(month_correct.note, ''));
  v_name text;
  v_latest public.month_snapshots;
  v_data jsonb;
  v_id uuid;
begin
  if not app.has_permission('months.close') then
    perform app.fail('FORBIDDEN', 'Only the Owner corrects a month.');
  end if;
  select m.* into v_caller from app.current_member() m;
  if v_month is null then
    perform app.fail('VALIDATION', 'Pick a month.');
  end if;
  if length(v_note) < 10 or length(v_note) > 500 then
    perform app.fail('VALIDATION', 'Write a note of 10 to 500 characters.');
  end if;
  v_name := to_char(v_month, 'FMMonth YYYY');

  -- The same lock as month_close: a close and a correction of one month never run side by side, and two
  -- taps never store two versions N+1 (the unique (org_id, month, version) and corrects_id are the backstop).
  perform pg_advisory_xact_lock(hashtextextended('month_close:' || v_caller.org_id::text || ':' || v_month::text, 0));
  select s.* into v_latest from public.month_snapshots s
  where s.org_id = v_caller.org_id and s.month = v_month
  order by s.version desc limit 1;
  if v_latest.id is null then
    perform app.fail('INVALID_STATE', format('%s isn''t closed.', v_name));
  end if;

  -- A version saved before the three reports were kept differs by them, so correcting it saves them (v3.5 Q2).
  v_data := app.month_snapshot_build(v_caller.org_id, v_month) || app.month_snapshot_reports(v_caller.org_id, v_month);
  if app.month_snapshot_figures(v_data) = app.month_snapshot_figures(v_latest.data) then
    perform app.fail('INVALID_STATE', 'Nothing changed.');
  end if;

  insert into public.month_snapshots (org_id, month, version, data, closed_by, corrects_id, correction_note)
  values (v_caller.org_id, v_month, v_latest.version + 1, v_data, v_caller.id, v_latest.id, v_note)
  returning id into v_id;

  -- The history entry: the month and the version only. No diff, no amount, no note (WORKFLOWS §7.4).
  insert into public.activity_log (org_id, actor_id, entity, entity_id, action, meta)
  values (v_caller.org_id, v_caller.id, 'month_snapshots', v_id, 'corrected',
          jsonb_build_object('month', v_month, 'version', v_latest.version + 1));
  return v_latest.version + 1;
end;
$$;
comment on function public.month_correct(date, text) is
  'v3.5 (months.close, WORKFLOWS §7.4): the Owner corrects a closed IST month: a full rebuild from live data (since 22 Dec 2026 with the team''s month, the people report and the client work) stored as version N+1 (corrects_id = the latest version, the trimmed note 10-500 characters), every earlier version kept; refused "Nothing changed." when the rebuild''s figures equal the latest version''s (app.month_snapshot_figures). One history entry (month and version, no amount, no note), nobody notified. Returns the new version.';

-- 5. The close screen's read ---------------------------------------------------------------------------------------------------
-- v3.5's body (20261125172135) with two changes: latest.data without the three reports, and changed_reports.
create or replace function public.month_close_read(month date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_month date := app.month_start(month_close_read.month);
  v_today date := app.to_ist_date(app.now());
  v_name text;
  v_first date;
  v_latest public.month_snapshots;
  v_reason text;
  v_message text;
  v_versions jsonb;
  v_reports constant text[] := array['team', 'people', 'client_work'];
begin
  if not app.has_permission('finance.view') then
    perform app.fail('FORBIDDEN', 'Only the Owner sees a month''s close.');
  end if;
  select c.org_id into v_org from app.current_member() c;
  if v_month is null then
    perform app.fail('VALIDATION', 'Pick a month.');
  end if;
  v_name := to_char(v_month, 'FMMonth YYYY');
  v_first := app.first_priced_month(v_org);

  select s.* into v_latest from public.month_snapshots s
  where s.org_id = v_org and s.month = v_month
  order by s.version desc limit 1;

  -- Can it be closed, and why not: month_close's checks in its order, with its wordings.
  if v_month >= app.month_start(v_today) then
    v_reason := 'not_ended';
    v_message := format('%s hasn''t ended yet.', v_name);
  elsif v_latest.id is null and (v_first is null or v_month < v_first) then
    v_reason := 'nothing_to_close';
    v_message := 'Nothing to close.';
  elsif v_latest.id is not null then
    v_reason := 'closed';
    v_message := format('%s is already closed.', v_name);
  end if;

  if v_latest.id is null then
    return jsonb_build_object(
      'month', v_month, 'month_name', v_name, 'closed', false,
      'can_close', v_reason is null,
      'cannot_close', case when v_reason is null then null
                           else jsonb_build_object('reason', v_reason, 'message', v_message) end,
      'waiting', case when v_reason = 'nothing_to_close' then null else app.month_waiting(v_org, v_month, v_today) end,
      'latest', null, 'versions', '[]'::jsonb, 'changed_since_close', null, 'changed_reports', null);
  end if;

  select jsonb_agg(jsonb_build_object(
      'id', s.id, 'version', s.version, 'closed_at', s.closed_at, 'closed_by_id', s.closed_by,
      'closed_by_name', m.full_name, 'corrects_id', s.corrects_id, 'note', s.correction_note)
      order by s.version)
  into v_versions
  from public.month_snapshots s
  left join public.members m on m.id = s.closed_by
  where s.org_id = v_org and s.month = v_month;

  return jsonb_build_object(
    'month', v_month, 'month_name', v_name, 'closed', true,
    'can_close', false,
    'cannot_close', jsonb_build_object('reason', v_reason, 'message', v_message),
    'waiting', null,
    'latest', jsonb_build_object(
      'id', v_latest.id, 'version', v_latest.version, 'closed_at', v_latest.closed_at,
      'closed_by_id', v_latest.closed_by,
      'closed_by_name', (select m.full_name from public.members m where m.id = v_latest.closed_by),
      'data', v_latest.data - v_reports),
    'versions', v_versions,
    'changed_since_close', app.month_revenue_changes(v_org, v_latest.data,
                             app.month_snapshot_build(v_org, v_month), v_latest.closed_at),
    -- Null for a month closed before the reports were saved: there is nothing to compare, so nothing is rebuilt.
    'changed_reports', case when v_latest.data ?| v_reports then
                         app.month_report_changes(v_latest.data, app.month_snapshot_reports(v_org, v_month)) end);
end;
$$;
comment on function public.month_close_read(date) is
  'v3.5 (finance.view, WORKFLOWS §7.4): the close screen''s and a closed month''s one read: can it be closed and why not, the waiting list''s counts (not closed), the latest snapshot with who closed it (without the three saved reports, which their own pages read), every version''s header, "Changed since close" (the revenue lines and totals of a live rebuild against the latest version, by stable id) and, since 22 Dec 2026, changed_reports: who moved in the team''s month, the people report and the client work (ids and names; null when the version does not hold them). Security definer with its own finance.view check (the live rebuild uses the internal builders); one refusal for everyone else.';

-- 6. One saved report, for its page ------------------------------------------------------------------------------------------------
create function public.month_saved_report(month date, report text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_month date := app.month_start(month_saved_report.month);
begin
  -- The pages' own keys and the snapshot's (all the Owner's alone), one refusal first: nobody else learns that a month
  -- is closed.
  if not (app.has_permission('finance.view') and app.has_permission('reports.all')
          and app.has_permission('attendance.view_all')) then
    perform app.fail('FORBIDDEN', 'Only the Owner sees which months are closed.');
  end if;
  if v_month is null then
    perform app.fail('VALIDATION', 'Pick a month.');
  end if;
  if month_saved_report.report is null or month_saved_report.report not in ('team', 'people', 'client_work') then
    perform app.fail('VALIDATION', 'Pick a report.');
  end if;
  select c.org_id into v_org from app.current_member() c;
  return (
    select jsonb_build_object(
      'version', s.version,
      'saved_at', s.closed_at,
      -- Named one by one: no other part of the document (the amounts) can ever be asked for here.
      'report', case month_saved_report.report
                  when 'team' then s.data -> 'team'
                  when 'people' then s.data -> 'people'
                  when 'client_work' then s.data -> 'client_work' end)
    from public.month_snapshots s
    where s.org_id = v_org and s.month = v_month
    order by s.version desc
    limit 1);
end;
$$;
revoke all on function public.month_saved_report(date, text) from public, anon;
grant execute on function public.month_saved_report(date, text) to authenticated, service_role;
comment on function public.month_saved_report(date, text) is
  'Month close keeps everything (22 Dec 2026, WORKFLOWS §7.1; finance.view, reports.all and attendance.view_all, the Owner''s alone): one saved report of a closed IST month, from its latest version: { version, saved_at (that version''s day), report }. report = team (Month), people (Tasks by person) or client_work (Client work); null in it when the version was saved before the reports were kept (the page stays live and says so); null altogether when the month is not closed. Never the revenue, the expense totals or the note. One refusal for everyone else.';

-- 7. Revenue's six month rows: a closed month's saved figures ----------------------------------------------------------------------------
create or replace function public.month_close_states(last_month date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_last date := app.month_start(coalesce(month_close_states.last_month, app.today_ist()));
  v_first date := (v_last - interval '5 months')::date;
begin
  if not app.has_permission('finance.view') then
    perform app.fail('FORBIDDEN', 'Only the Owner sees which months are closed.');
  end if;
  select c.org_id into v_org from app.current_member() c;
  return jsonb_build_object(
    'first_priced_month', app.first_priced_month(v_org),
    'months', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'month', g.month, 'version', g.version, 'first_closed_at', g.first_closed_at,
          'potential', g.totals -> 'potential', 'achieved', g.totals -> 'achieved')
          order by g.month), '[]'::jsonb)
      from (
        select distinct on (s.month) s.month, s.version, s.data #> '{revenue,totals}' as totals,
          min(s.closed_at) over (partition by s.month) as first_closed_at
        from public.month_snapshots s
        where s.org_id = v_org and s.month >= v_first and s.month <= v_last
        order by s.month, s.version desc
      ) g));
end;
$$;
comment on function public.month_close_states(date) is
  'v3.5 (finance.view, security definer): the close state of the six IST months ending at the given month (default this one), as Revenue''s month rows show it: the organization''s first priced month and, for each closed month, its latest version, the time of its first close and, since 22 Dec 2026, that version''s potential and achieved, so the row says what the closed month''s page says. Never the rest of data nor a note. One refusal for everyone else.';
