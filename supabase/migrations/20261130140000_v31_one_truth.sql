-- v3.1 "One truth: numbers" (owner-approved 30 Nov 2026; docs/handoff/one-truth-spec.md; PRODUCT §2.1).
-- One definition per word, computed in ONE place and reused by every report, email and notification:
--   overdue task        app.task_is_overdue()          (handed in = waiting for the Owner, never overdue;
--                                                       held, never overdue)
--   deliverable status  app.deliverable_status()       done / overdue / on_track / on_hold (the v3.0 By Admin
--                                                       rule: overdue = open, past the planned date, project
--                                                       working and not held)
--   attendance bucket   app.attendance_bucket()        a waiting day is 'waiting', never present or absent;
--                       app.attendance_is_in()         started and not decided away = In
--   waiting decisions   app.decisions_waiting()        the Owner's Approvals groups, one count
--   per-Admin pace      app.deliverables_by_admin()    Behind / At risk / On track (the By Admin rule)
-- Then the morning message (08:00 IST, replacing the daily digest's content and the Owner's E1 notices) and
-- the end-of-day report's v2 payload are built only from these.
-- Expand-only: new functions; digest_daily, app.client_work_alerts and app.eod_report_payload are re-created
-- with the same signatures (bodies copied from their latest migration, the changed lines marked "v3.1").
-- Append-only: never edit once applied.

-- 1. The row predicates (pure: no table read) -------------------------------------------------------------

create function app.task_is_overdue(
  p_state public.task_state, p_due_at timestamptz, p_held_at timestamptz, p_now timestamptz)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_state in ('todo', 'in_progress', 'changes_requested')
     and p_held_at is null and p_due_at is not null and p_due_at < p_now;
$$;
comment on function app.task_is_overdue(public.task_state, timestamptz, timestamptz, timestamptz) is
  'v3.1 glossary "Overdue" (tasks): still with its people (to do, in progress, changes requested), not held, '
  'deadline passed. A task handed in (submitted, admin_approved) waits for a decision and is never overdue.';
revoke all on function app.task_is_overdue(public.task_state, timestamptz, timestamptz, timestamptz) from public;
grant execute on function app.task_is_overdue(public.task_state, timestamptz, timestamptz, timestamptz)
  to authenticated, service_role;

create function app.deliverable_status(
  p_state public.item_state, p_planned date, p_project_state public.project_state,
  p_project_held timestamptz, p_today date)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_state in ('done', 'approved') then 'done'
    when p_state <> 'open' then null
    when p_project_held is not null then 'on_hold'
    when p_project_state in ('open', 'in_progress') and p_planned < p_today then 'overdue'
    else 'on_track' end;
$$;
comment on function app.deliverable_status(public.item_state, date, public.project_state, timestamptz, date) is
  'v3.1 glossary (deliverables): done (done or approved, the same step since D3), on_hold (open, project held), '
  'overdue (open, project working and not held, planned date before p_today), on_track (any other open one: '
  '"Pending" in the glossary). Cancelled and carried: null (not counted).';
revoke all on function app.deliverable_status(public.item_state, date, public.project_state, timestamptz, date) from public;
grant execute on function app.deliverable_status(public.item_state, date, public.project_state, timestamptz, date)
  to authenticated, service_role;

create function app.attendance_bucket(p_state public.attendance_state, p_final public.day_status)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_state = 'pending_review' then 'waiting'
    when p_state = 'awaiting_choice' then 'not_started'
    else p_final::text end;
$$;
comment on function app.attendance_bucket(public.attendance_state, public.day_status) is
  'v3.1 glossary "Waiting": a day waiting for the Owner is ''waiting'', never counted present or absent by its '
  'choice or the system''s proposal; a day with no choice yet is ''not_started''; a decided day is its status.';
revoke all on function app.attendance_bucket(public.attendance_state, public.day_status) from public;
grant execute on function app.attendance_bucket(public.attendance_state, public.day_status) to authenticated, service_role;

create function app.attendance_is_in(
  p_state public.attendance_state, p_final public.day_status, p_started_at timestamptz)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_started_at is not null
     and (p_state = 'pending_review' or p_final in ('present', 'half_day'));
$$;
comment on function app.attendance_is_in(public.attendance_state, public.day_status, timestamptz) is
  'v3.1 Today "In": the day was started and is not decided away (waiting for the Owner, or decided present '
  'or half day). Started-but-undecided days count as In.';
revoke all on function app.attendance_is_in(public.attendance_state, public.day_status, timestamptz) from public;
grant execute on function app.attendance_is_in(public.attendance_state, public.day_status, timestamptz)
  to authenticated, service_role;

-- 2. The per-organisation counts (jobs, reports and the screens; security invoker) ------------------------------------

-- The Owner's decisions waiting: exactly the Approvals groups (attendance days, early leave, extra work,
-- leave, expense claims, tasks at the Owner's step). Same filters as the TS readers listPendingDays,
-- listEarlyLeaveRequests, listPendingNotes, listPendingRequests, listPendingClaims, and the tasks at the
-- Owner's step (task_counts().to_decide for the Owner).
create function app.decisions_waiting(p_org uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_owner uuid := app.org_owner_id(p_org);
  v_out jsonb;
begin
  select jsonb_build_object(
    'attendance', (
      select count(*) from public.attendance_days d join public.members m on m.id = d.member_id
      where m.org_id = p_org and d.state = 'pending_review'),
    'early_leave', (
      select count(*) from public.early_leave_requests e
      join public.attendance_days d on d.id = e.day_id join public.members m on m.id = d.member_id
      where m.org_id = p_org and e.state in ('waiting', 'left_unanswered')),
    'extra_work', (
      select count(*) from public.extra_work_notes n join public.members m on m.id = n.member_id
      where m.org_id = p_org and n.state = 'submitted'),
    'leave', (
      select count(*) from public.leave_requests r join public.members m on m.id = r.member_id
      where m.org_id = p_org and r.state = 'submitted' and r.source <> 'attendance'),
    'expense_claims', (
      select count(*) from public.expense_claims c join public.members m on m.id = c.member_id
      where m.org_id = p_org and c.state = 'submitted'),
    'tasks', (
      select count(*) from public.tasks t
      where t.org_id = p_org and v_owner is not null and t.archived_at is null
        and ((exists (select 1 from public.role_permissions rp
                      where rp.role = 'owner' and rp.permission = 'tasks.approve_final')
              and t.state = 'admin_approved')
          or (exists (select 1 from public.role_permissions rp
                      where rp.role = 'owner' and rp.permission = 'tasks.approve_admin')
              and t.state = 'submitted' and t.approving_admin_id = v_owner
              and not exists (select 1 from public.task_assignees a
                              where a.task_id = t.id and a.member_id = v_owner and a.removed_at is null)))))
  into v_out;
  return v_out || jsonb_build_object('total',
    (select sum(value::integer) from jsonb_each_text(v_out)));
end;
$$;
comment on function app.decisions_waiting(uuid) is
  'v3.1 glossary "Waiting": the Owner''s decisions waiting, one count per Approvals group and the total. '
  'The heading, the tab badge, Approvals and the morning message read this number. security invoker: a member''s call reads under RLS; the jobs call it as the definer.';
revoke all on function app.decisions_waiting(uuid) from public, anon;
grant execute on function app.decisions_waiting(uuid) to authenticated, service_role;

create function app.tasks_overdue(p_org uuid, p_now timestamptz)
returns setof public.tasks
language sql
stable
security invoker
set search_path = ''
as $$
  select t.* from public.tasks t
  where t.org_id = p_org and t.archived_at is null
    and app.task_is_overdue(t.state, t.due_at, t.held_at, p_now);
$$;
comment on function app.tasks_overdue(uuid, timestamptz) is
  'v3.1: the organisation''s overdue tasks (app.task_is_overdue, not archived). security invoker: a member''s call reads under RLS; the jobs call it as the definer.';
revoke all on function app.tasks_overdue(uuid, timestamptz) from public, anon;
grant execute on function app.tasks_overdue(uuid, timestamptz) to authenticated, service_role;

-- Per client Admin (the client's Admin now; null = a client the Owner runs himself): the deliverables now.
-- status: behind (anything overdue), at_risk (open, not held, due in the next 3 days), on_track.
create function app.deliverables_by_admin(p_org uuid, p_today date)
returns table (admin_id uuid, name text, overdue integer, on_track integer, on_hold integer,
               due_next_3_days integer, done_today integer, status text)
language sql
stable
security invoker
set search_path = ''
as $$
  with x as (
    select c.admin_id,
      app.deliverable_status(i.state, i.planned_date, p.state, p.held_at, p_today) as s,
      i.state = 'open' and p.held_at is null and p.state in ('open', 'in_progress')
        and i.planned_date between p_today and p_today + 3 as soon,
      i.state in ('done', 'approved')
        and app.to_ist_date(coalesce(i.approved_at, i.done_at)) = p_today as done_today
    from public.project_items i
    join public.projects p on p.id = i.project_id
    join public.clients c on c.id = p.client_id
    where i.org_id = p_org
      and (i.state = 'open'
           or (i.state in ('done', 'approved') and coalesce(i.approved_at, i.done_at) >= app.ist_day_start(p_today)))
  ),
  g as (
    select x.admin_id,
      count(*) filter (where s = 'overdue')::integer as overdue,
      count(*) filter (where s = 'on_track')::integer as on_track,
      count(*) filter (where s = 'on_hold')::integer as on_hold,
      count(*) filter (where soon)::integer as due_next_3_days,
      count(*) filter (where x.done_today)::integer as done_today
    from x group by x.admin_id
  )
  select g.admin_id, m.full_name, g.overdue, g.on_track, g.on_hold, g.due_next_3_days, g.done_today,
    case when g.overdue > 0 then 'behind' when g.due_next_3_days > 0 then 'at_risk' else 'on_track' end
  from g left join public.members m on m.id = g.admin_id
  order by case when g.overdue > 0 then 0 when g.due_next_3_days > 0 then 1 else 2 end,
           m.full_name nulls last, g.admin_id;
$$;
comment on function app.deliverables_by_admin(uuid, date) is
  'v3.1: per client Admin (null: the Owner''s own clients), the deliverables now by app.deliverable_status, '
  'due in the next 3 days, done on p_today, and the By Admin status (behind: any overdue; at_risk: due in '
  '3 days; on_track). Counts only, never money. security invoker: a member''s call reads under RLS; the jobs call it as the definer.';
revoke all on function app.deliverables_by_admin(uuid, date) from public, anon;
grant execute on function app.deliverables_by_admin(uuid, date) to authenticated, service_role;

-- 3. E1 for the Owner joins the morning message (told once) ----------------------------------------------
-- app.client_work_alerts: the Owner's E1 reminder (his own clients, Q9) and E1 escalation are no longer sent
-- apart: the 08:00 morning message names who is behind. Admins' E1 notices stay, now "deliverables".
-- (from 20261102171704_on_hold.sql)
create or replace function app.client_work_alerts(p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org record;
  v_today date := app.to_ist_date(p_now);
  v_group record;
  v_owner uuid;
  v_sent integer;
  v_count integer := 0;
begin
  -- S2: the "already sent?" checks below read what the run before committed once the advisory lock is
  -- held, which only read committed gives (a repeatable-read snapshot predates the lock).
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'client_work_alerts runs only at read committed, not %',
      current_setting('transaction_isolation');
  end if;
  -- Q13 (a): sends only in the morning window (08:00 to before 08:30 IST). A run outside it, such as the
  -- first run after an outage, sends nothing; the next morning's run sends what still holds.
  if not app.client_work_send_window(p_now) then
    return 0;
  end if;

  for v_org in
    select s.org_id, s.item_overdue_escalate_hours as hours, s.cycle_decide_escalate_days as days
    from public.org_settings s order by s.org_id
  loop
    -- One run at a time per organisation: a late run and the next cannot both send.
    perform pg_advisory_xact_lock(hashtext('client_work_alerts:' || v_org.org_id::text));
    v_owner := app.org_owner_id(v_org.org_id);

    -- Q12 (b), cycle ready: running cycles (the period has begun and not ended) of open or in-progress
    -- projects of Active clients whose notice was armed (made by the 00:00 schedule, by a carry not the
    -- Admin's own, or given their item list) and not yet sent since, from the first 08:00 IST after the
    -- arming: the client's Admin, one combined cycle_generated per Admin per run (actionable), no actor.
    for v_group in
      select cl.admin_id,
             count(*) as n,
             min(c.label) as first_label, max(c.label) as last_label,
             string_agg(p.name || ' (' || cl.name || ')', ', ' order by cl.name, p.name, c.id) as projects,
             min(app.project_link(p)) as link, min(p.id::text)::uuid as project_id,
             array_agg(c.id order by c.id) as ids,
             array_agg(c.period_start order by c.id) as dates,
             array_agg(c.ready_armed_at order by c.id) as answers
      from public.project_cycles c
      join public.projects p on p.id = c.project_id
      join public.clients cl on cl.id = p.client_id
      where c.org_id = v_org.org_id and c.ready_armed_at is not null
        and c.period_start <= v_today and c.period_end >= v_today
        and p.state in ('open', 'in_progress') and p.held_at is null and cl.state = 'active' and cl.admin_id is not null
        and p_now >= app.client_work_morning(c.ready_armed_at)
        and not exists (select 1 from public.client_work_alerts a
                        where a.kind = 'cycle_generated' and a.entity_id = c.id and a.sent_at >= c.ready_armed_at)
      group by cl.admin_id
      order by cl.admin_id
    loop
      begin
        v_sent := app.notify(array[v_group.admin_id], 'cycle_generated',
          case
            when v_group.n = 1 then format('%s is ready: %s', v_group.first_label, v_group.projects)
            when v_group.first_label = v_group.last_label then format('%s is ready for %s projects', v_group.first_label, v_group.n)
            else format('New cycles are ready for %s projects', v_group.n)
          end,
          case when v_group.n = 1 then 'Rename this period''s items where needed.'
               else v_group.projects || '. Rename this period''s items where needed.' end,
          case when v_group.n = 1 then v_group.link else '/today' end,
          case when v_group.n = 1 then 'projects' end,
          case when v_group.n = 1 then v_group.project_id end,
          jsonb_build_object('cycles', v_group.n), null);
        if v_sent > 0 then
          insert into public.client_work_alerts (org_id, kind, entity_id, armed_for, sent_at, recipient_id, answers_at)
          select v_org.org_id, 'cycle_generated', x.id, x.d, p_now, v_group.admin_id, x.b
          from unnest(v_group.ids, v_group.dates, v_group.answers) as x(id, d, b);
          v_count := v_count + v_sent;
        end if;
      exception when others then
        raise warning 'client_work_alerts: cycle ready for Admin % skipped: %', v_group.admin_id, sqlerrm;
      end;
    end loop;

    -- E1, the notice: overdue items whose recipient (the client's Admin; the Owner for a client with no
    -- Admin, Q9) has no notice for this planned date counting for them (sent at or after the basis), from
    -- the first 08:00 IST after due_from (Q10; the later of the basis and the item's last arming, M1: the
    -- arming decides only when, so a date moved back to one already noticed is not told again); one row
    -- per recipient, each answering its item's basis.
    for v_group in
      select o.recipient,
             count(*) as n,
             count(distinct o.project_id) as projects,
             min(o.project_id::text)::uuid as project_id,
             min(o.link) as link,
             array_agg(o.id order by o.planned_date, o.project, o.title, o.id) as ids,
             array_agg(o.planned_date order by o.planned_date, o.project, o.title, o.id) as dates,
             array_agg(o.basis order by o.planned_date, o.project, o.title, o.id) as answers,
             array_agg(format('%s (%s · %s, %s)', o.title, o.project, o.client, app.notify_date(o.planned_date))
                       order by o.planned_date, o.project, o.title, o.id) as lines,
             min(o.title) as title, min(o.project) as project, min(o.client) as client, min(o.planned_date) as planned
      from (select x.*, coalesce(x.admin_id, v_owner) as recipient
            from app.client_items_overdue_due(v_org.org_id, v_today) x) o
      where o.recipient is not null
        and p_now >= app.client_work_morning(o.due_from)
        and not exists (select 1 from public.client_work_alerts a
                        where a.kind = 'item_overdue' and a.entity_id = o.id and a.armed_for = o.planned_date
                          and a.sent_at >= o.basis and coalesce(a.recipient_id, o.recipient) = o.recipient)
      group by o.recipient
      order by o.recipient
    loop
      begin
        -- v3.1 (one truth, told once): the Owner's own reminder (Q9) is carried by the 08:00 morning
        -- message ("who is behind"), never sent apart; it is recorded as told so it is not tried again.
        if v_group.recipient = v_owner then
          v_sent := 1;
        else
        v_sent := app.notify(array[v_group.recipient], 'reminder_item_overdue',
          case when v_group.n = 1 then format('Overdue: %s', v_group.title)
               else format('%s deliverables overdue', v_group.n) end,
          case when v_group.n = 1
               then format('%s · %s. Planned for %s.', v_group.project, v_group.client, app.notify_date(v_group.planned))
               else app.client_work_alert_lines(v_group.lines) || '.' end,
          case when v_group.projects = 1 then v_group.link else app.client_items_overdue_link() end,
          case when v_group.projects = 1 then 'projects' end,
          case when v_group.projects = 1 then v_group.project_id end,
          jsonb_build_object('items', v_group.n), null);
        end if;
        if v_sent > 0 then
          insert into public.client_work_alerts (org_id, kind, entity_id, armed_for, sent_at, recipient_id, answers_at)
          select v_org.org_id, 'item_overdue', x.id, x.d, p_now, v_group.recipient, x.b
          from unnest(v_group.ids, v_group.dates, v_group.answers) as x(id, d, b);
          v_count := v_count + v_sent;
        end if;
      exception when others then
        raise warning 'client_work_alerts: overdue notice for % skipped: %', v_group.recipient, sqlerrm;
      end;
    end loop;

    -- E1, then the Owner: items of a client with an Admin, still open and overdue, whose notice to that
    -- Admin counts and has had no escalation yet, from the first 08:00 IST at least
    -- item_overdue_escalate_hours after it (an hour's grace for the run after 08:00); one escalation per
    -- Admin, naming the Admin who was told (Q11). Never for a client with no Admin (Q9); none without
    -- an active Owner (L2). A date moved back to one already noticed finds that notice and its
    -- escalation still counting: nothing again.
    for v_group in
      select o.admin_id, m.full_name as admin_name,
             count(*) as n,
             array_agg(o.id order by o.planned_date, o.project, o.title, o.id) as ids,
             array_agg(o.planned_date order by o.planned_date, o.project, o.title, o.id) as dates,
             array_agg(n.told order by o.planned_date, o.project, o.title, o.id) as answers,
             array_agg(format('%s (%s · %s, %s)', o.title, o.project, o.client, app.notify_date(o.planned_date))
                       order by o.planned_date, o.project, o.title, o.id) as lines
      from app.client_items_overdue_due(v_org.org_id, v_today) o
      join public.members m on m.id = o.admin_id
      cross join lateral (
        select max(a.sent_at) as told from public.client_work_alerts a
        where a.kind = 'item_overdue' and a.entity_id = o.id and a.armed_for = o.planned_date
          and a.sent_at >= o.basis and coalesce(a.recipient_id, o.admin_id) = o.admin_id) n
      where v_owner is not null and n.told is not null
        and p_now >= app.client_work_morning(n.told + make_interval(hours => v_org.hours) - interval '1 hour')
        and not exists (select 1 from public.client_work_alerts a
                        where a.kind = 'item_overdue_escalation' and a.entity_id = o.id
                          and a.armed_for = o.planned_date and a.sent_at >= n.told)
      group by o.admin_id, m.full_name
      order by o.admin_id
    loop
      begin
        -- v3.1 (one truth, told once): the Owner's E1 escalation is carried by the 08:00 morning message
        -- ("Ravi: 5 overdue"), never also sent apart. It is still recorded, so the item's escalation is
        -- not tried again and its history keeps when the Owner was told.
        v_sent := 1;
        if v_sent > 0 then
          insert into public.client_work_alerts (org_id, kind, entity_id, armed_for, sent_at, recipient_id, answers_at)
          select v_org.org_id, 'item_overdue_escalation', x.id, x.d, p_now, v_group.admin_id, x.b
          from unnest(v_group.ids, v_group.dates, v_group.answers) as x(id, d, b);
          v_count := v_count + v_sent;
        end if;
      exception when others then
        raise warning 'client_work_alerts: overdue escalation for Admin % skipped: %', v_group.admin_id, sqlerrm;
      end;
    end loop;

    -- E2, a fresh notice (Q8, Q11): a prompted, ended cycle whose undecided items include one back to
    -- open since the Admin was last told, or whose client's Admin changed since: the client's Admin,
    -- from the first 08:00 IST after the earliest such moment; one items_to_decide per Admin per run.
    -- L1: not for an Admin whom the 08:05 prompt reaches this morning (a newly ended cycle of theirs not
    -- yet prompted, the prompt's own condition): the prompt lists these cycles too and records the
    -- fresh notices, so the Admin gets one items_to_decide that morning.
    for v_group in
      select d.admin_id,
             count(*) as cycles,
             sum(d.undecided)::integer as items,
             count(distinct d.project_id) as projects,
             min(d.project_id::text)::uuid as project_id,
             min(d.link) as link,
             array_agg(d.cycle_id order by d.period_end, d.project, d.cycle_id) as ids,
             array_agg(d.period_end order by d.period_end, d.project, d.cycle_id) as dates,
             array_agg(d.due_at order by d.period_end, d.project, d.cycle_id) as answers,
             array_agg(format('%s (%s) · %s: %s', d.project, d.client, d.label, d.undecided)
                       order by d.period_end, d.project, d.cycle_id) as lines
      from app.cycle_undecided_due(v_org.org_id) d
      where d.due_at is not null and d.period_end < v_today
        and p_now >= app.client_work_morning(d.due_at)
        and not exists (
          select 1 from public.project_cycles c
          join public.projects p on p.id = c.project_id
          join public.clients cl on cl.id = p.client_id
          where c.org_id = v_org.org_id and c.state = 'open' and c.prompted_at is null
            and c.period_end is not null and c.period_end < v_today
            and p.state in ('open', 'in_progress') and p.held_at is null
            and app.cycle_close_prompt_recipient(cl) = d.admin_id
            and exists (select 1 from public.project_items i
                        where i.cycle_id = c.id and i.state = 'open' and i.carry_decision is null))
      group by d.admin_id
      order by d.admin_id
    loop
      begin
        v_sent := app.notify(array[v_group.admin_id], 'items_to_decide',
          format('%s unfinished %s to decide', v_group.items, case when v_group.items = 1 then 'item' else 'items' end),
          app.client_work_alert_lines(v_group.lines) || '.',
          case when v_group.projects = 1 then v_group.link else '/today' end,
          case when v_group.projects = 1 then 'projects' end,
          case when v_group.projects = 1 then v_group.project_id end,
          jsonb_build_object('items', v_group.items, 'cycles', v_group.cycles), null);
        if v_sent > 0 then
          insert into public.client_work_alerts (org_id, kind, entity_id, armed_for, sent_at, recipient_id, answers_at)
          select v_org.org_id, 'cycle_undecided_notice', x.id, x.d, p_now, v_group.admin_id, x.b
          from unnest(v_group.ids, v_group.dates, v_group.answers) as x(id, d, b);
          v_count := v_count + v_sent;
        end if;
      exception when others then
        raise warning 'client_work_alerts: cycle notice for Admin % skipped: %', v_group.admin_id, sqlerrm;
      end;
    end loop;

    -- E2, the escalation: those cycles, with no item back to open and no Admin change since the Admin
    -- was last told, at the first 08:00 IST at least cycle_decide_escalate_days after both the period's
    -- end and that notice (an hour's grace for the run after 08:00), not yet escalated since it; one
    -- escalation per Admin; none without an active Owner (L2).
    for v_group in
      select d.admin_id, m.full_name as admin_name,
             count(*) as n,
             count(distinct d.project_id) as projects,
             min(d.project_id::text)::uuid as project_id,
             min(d.link) as link,
             array_agg(d.cycle_id order by d.period_end, d.project, d.cycle_id) as ids,
             array_agg(d.period_end order by d.period_end, d.project, d.cycle_id) as dates,
             array_agg(d.told order by d.period_end, d.project, d.cycle_id) as answers,
             array_agg(format('%s (%s) · %s: %s undecided', d.project, d.client, d.label, d.undecided)
                       order by d.period_end, d.project, d.cycle_id) as lines,
             min(d.label) as label, min(d.project) as project
      from app.cycle_undecided_due(v_org.org_id) d
      join public.members m on m.id = d.admin_id
      where v_owner is not null and d.due_at is null
        and p_now >= app.client_work_morning(
                       greatest(((d.period_end + 1)::timestamp at time zone 'Asia/Kolkata'), d.told)
                       + make_interval(days => v_org.days) - interval '1 hour')
        and not exists (select 1 from public.client_work_alerts a
                        where a.kind = 'cycle_undecided_escalation' and a.entity_id = d.cycle_id
                          and a.armed_for = d.period_end and a.sent_at >= d.told)
      group by d.admin_id, m.full_name
      order by d.admin_id
    loop
      begin
        v_sent := app.notify(array[v_owner], 'escalation_cycle_undecided',
          case when v_group.n = 1 then format('%s has not decided %s · %s', v_group.admin_name, v_group.label, v_group.project)
               else format('%s has not decided %s ended cycles', v_group.admin_name, v_group.n) end,
          app.client_work_alert_lines(v_group.lines)
            || format('. Unfinished items still undecided %s %s after the period ended.',
                      v_org.days, case when v_org.days = 1 then 'day' else 'days' end),
          case when v_group.projects = 1 then v_group.link else '/clients' end,
          case when v_group.projects = 1 then 'projects' end,
          case when v_group.projects = 1 then v_group.project_id end,
          jsonb_build_object('cycles', v_group.n, 'admin_id', v_group.admin_id), null, 1);
        if v_sent > 0 then
          insert into public.client_work_alerts (org_id, kind, entity_id, armed_for, sent_at, recipient_id, answers_at)
          select v_org.org_id, 'cycle_undecided_escalation', x.id, x.d, p_now, v_group.admin_id, x.b
          from unnest(v_group.ids, v_group.dates, v_group.answers) as x(id, d, b);
          v_count := v_count + v_sent;
        end if;
      exception when others then
        raise warning 'client_work_alerts: cycle escalation for Admin % skipped: %', v_group.admin_id, sqlerrm;
      end;
    end loop;

    -- E3: one-time projects still open or in progress at the later of 08:00 IST the morning after their
    -- delivery date and the first 08:00 IST after the project was created, its date moved or it was
    -- reopened (M1); once per delivery date (a moved date re-arms). One escalation per Admin naming
    -- them; a client with no Admin: one reminder to the Owner, no Admin named (Q9). Nothing without an
    -- active Owner (L2).
    for v_group in
      select cl.admin_id, m.full_name as admin_name,
             count(*) as n,
             min(p.id::text)::uuid as project_id,
             min(app.project_link(p)) as link,
             array_agg(p.id order by p.delivery_date, p.name, p.id) as ids,
             array_agg(p.delivery_date order by p.delivery_date, p.name, p.id) as dates,
             array_agg(((p.delivery_date + 1)::timestamp + time '08:00') at time zone 'Asia/Kolkata'
                       order by p.delivery_date, p.name, p.id) as answers,
             array_agg(format('%s (%s, due %s)', p.name, cl.name, app.notify_date(p.delivery_date))
                       order by p.delivery_date, p.name, p.id) as lines,
             min(p.name) as project, min(cl.name) as client, min(p.delivery_date) as due
      from public.projects p
      join public.clients cl on cl.id = p.client_id
      left join public.members m on m.id = cl.admin_id
      where v_owner is not null
        and p.org_id = v_org.org_id and p.recurrence = 'one_time' and p.state in ('open', 'in_progress')
        and p.held_at is null
        and p.delivery_date is not null
        and p_now >= greatest(((p.delivery_date + 1)::timestamp + time '08:00') at time zone 'Asia/Kolkata',
                              app.client_work_morning(p.delivery_armed_at))
        and not exists (select 1 from public.client_work_alerts a
                        where a.kind = 'delivery_escalation' and a.entity_id = p.id and a.armed_for = p.delivery_date)
      group by cl.admin_id, m.full_name
      order by cl.admin_id nulls first
    loop
      begin
        if v_group.admin_id is null then
          v_sent := app.notify(array[v_owner], 'reminder_delivery_missed',
            case when v_group.n = 1 then format('Past delivery: %s', v_group.project)
                 else format('%s one-time projects past delivery', v_group.n) end,
            case when v_group.n = 1
                 then format('%s. Due %s, not completed.', v_group.client, app.notify_date(v_group.due))
                 else app.client_work_alert_lines(v_group.lines) || '. Not completed.' end,
            case when v_group.n = 1 then v_group.link else '/clients' end,
            case when v_group.n = 1 then 'projects' end,
            case when v_group.n = 1 then v_group.project_id end,
            jsonb_build_object('projects', v_group.n), null);
        else
          v_sent := app.notify(array[v_owner], 'escalation_delivery_missed',
            case when v_group.n = 1 then format('Past delivery: %s · %s', v_group.project, v_group.admin_name)
                 else format('%s one-time projects past delivery · %s', v_group.n, v_group.admin_name) end,
            case when v_group.n = 1
                 then format('%s. Due %s, not completed. %s runs it.', v_group.client, app.notify_date(v_group.due), v_group.admin_name)
                 else app.client_work_alert_lines(v_group.lines) || format('. Not completed. %s runs them.', v_group.admin_name) end,
            case when v_group.n = 1 then v_group.link else '/clients' end,
            case when v_group.n = 1 then 'projects' end,
            case when v_group.n = 1 then v_group.project_id end,
            jsonb_build_object('projects', v_group.n, 'admin_id', v_group.admin_id), null, 1);
        end if;
        if v_sent > 0 then
          insert into public.client_work_alerts (org_id, kind, entity_id, armed_for, sent_at, recipient_id, answers_at)
          select v_org.org_id, 'delivery_escalation', x.id, x.d, p_now, coalesce(v_group.admin_id, v_owner), x.b
          from unnest(v_group.ids, v_group.dates, v_group.answers) as x(id, d, b);
          v_count := v_count + v_sent;
        end if;
      exception when others then
        raise warning 'client_work_alerts: delivery escalation for Admin % skipped: %', v_group.admin_id, sqlerrm;
      end;
    end loop;
  end loop;
  return v_count;
end;
$$;

-- 4. The old digest payload (the weekly digest still reads it) on the shared definitions -----------------
-- app.owner_digest_payload: overdue by app.task_is_overdue; a waiting day is 'waiting', never present.
-- (from 20261102171704_on_hold.sql)
create or replace function app.owner_digest_payload(p_org uuid, p_now timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := app.to_ist_date(p_now);
  v_yesterday date := app.to_ist_date(p_now) - 1;
  v_from timestamptz := app.ist_day_start(app.to_ist_date(p_now) - 1);
  v_to timestamptz := app.ist_day_start(app.to_ist_date(p_now));
  v_owner uuid := app.org_owner_id(p_org);
  v_attendance jsonb;
  v_tasks jsonb;
  v_requests jsonb;
  v_held jsonb;
  v_unreachable jsonb;
begin
  -- Attendance yesterday: the days of the organisation's active members. A day still waiting for
  -- the Owner counts by what it stands at (the choice made, else the system's proposal: the
  -- `coalesce(submitted_choice, final_status)` that attendance_decide approves and Start day reads).
  -- v3.1: a waiting day is 'waiting' (app.attendance_bucket), never present or absent by its choice.
  with days as (
    select m.id, m.full_name, d.end_not_recorded,
           app.attendance_bucket(d.state, d.final_status) as status
    from public.attendance_days d
    join public.members m on m.id = d.member_id
    where m.org_id = p_org and m.status = 'active' and d.work_date = v_yesterday
  ),
  absent as (
    select d.full_name, row_number() over (order by d.full_name, d.id) as n
    from days d where d.status = 'absent'
  ),
  not_ended as (
    select d.full_name, row_number() over (order by d.full_name, d.id) as n
    from days d where d.end_not_recorded
  )
  select jsonb_build_object(
    'present', (select count(*) from days where status = 'present'),
    'waiting', (select count(*) from days where status = 'waiting'),
    'on_leave', (select count(*) from days where status in ('leave', 'half_day', 'comp_leave')),
    'absent', (select count(*) from absent),
    'absent_names', coalesce((select jsonb_agg(a.full_name order by a.n) from absent a where a.n <= 5), '[]'::jsonb),
    'absent_more', greatest((select count(*) from absent) - 5, 0),
    'day_not_ended', (select count(*) from not_ended),
    'day_not_ended_names', coalesce((select jsonb_agg(e.full_name order by e.n) from not_ended e where e.n <= 5), '[]'::jsonb),
    'day_not_ended_more', greatest((select count(*) from not_ended) - 5, 0))
  into v_attendance;

  -- Tasks: approved (completed) yesterday; overdue now (tasks/domain isOverdue: not completed or
  -- cancelled, past due_at); waiting for the Owner (task_counts().to_decide for the Owner).
  select jsonb_build_object(
    'approved_yesterday', (
      select count(*) from public.tasks t
      where t.org_id = p_org and t.archived_at is null and t.completed_at >= v_from and t.completed_at < v_to),
    -- v3.1: app.task_is_overdue (a task handed in waits for the Owner; it is never overdue).
    'overdue', (select count(*) from app.tasks_overdue(p_org, p_now)),
    'waiting_for_owner', (
      select count(*) from public.tasks t
      where t.org_id = p_org and v_owner is not null
        and ((exists (select 1 from public.role_permissions rp
                      where rp.role = 'owner' and rp.permission = 'tasks.approve_final')
              and t.state = 'admin_approved')
          or (exists (select 1 from public.role_permissions rp
                      where rp.role = 'owner' and rp.permission = 'tasks.approve_admin')
              and t.state = 'submitted' and t.approving_admin_id = v_owner
              and not exists (select 1 from public.task_assignees a
                              where a.task_id = t.id and a.member_id = v_owner and a.removed_at is null)))))
  into v_tasks;

  -- Requests waiting for the Owner: leave (countPendingRequests: submitted, not the attendance
  -- prompt's) and expense claims (countPendingClaims: submitted). A count only: no amount is read.
  select jsonb_build_object(
    'leave', (
      select count(*) from public.leave_requests r
      join public.members m on m.id = r.member_id
      where m.org_id = p_org and r.state = 'submitted' and r.source <> 'attendance'),
    'expense_claims', (
      select count(*) from public.expense_claims c
      join public.members m on m.id = c.member_id
      where m.org_id = p_org and c.state = 'submitted'))
  into v_requests;

  -- Emails the daily limit held back yesterday, by kind (the dispatcher's skipped_cap rows).
  select coalesce(jsonb_agg(jsonb_build_object('kind', h.kind, 'description', h.description, 'count', h.n)
                            order by h.n desc, h.kind), '[]'::jsonb)
  into v_held
  from (
    select n.kind, k.description, count(*) as n
    from public.notification_deliveries d
    join public.notifications n on n.id = d.notification_id
    join public.notification_kinds k on k.kind = n.kind
    where n.org_id = p_org and d.channel = 'email' and d.state = 'skipped_cap'
      and d.created_at >= v_from and d.created_at < v_to
    group by n.kind, k.description
  ) h;

  -- 5.4: the tracked people (not the Owner) not reachable for 48 h or more, as the hourly
  -- reachability_check last recorded them.
  with unreachable as (
    select m.full_name, row_number() over (order by m.full_name, m.id) as n
    from public.member_reachability r
    join public.members m on m.id = r.member_id
    where m.org_id = p_org and m.status = 'active' and m.engagement = 'permanent' and m.joined_at is not null
      and m.id is distinct from v_owner
      and r.state <> 'ok' and greatest(r.since, (select o.reachability_clock_from from public.org_settings o where o.org_id = p_org))
          <= p_now - interval '48 hours'
  )
  select jsonb_build_object(
    'count', (select count(*) from unreachable),
    'names', coalesce((select jsonb_agg(u.full_name order by u.n) from unreachable u where u.n <= 5), '[]'::jsonb),
    'more', greatest((select count(*) from unreachable) - 5, 0))
  into v_unreachable;

  return jsonb_build_object(
    'date', v_today,
    'yesterday', v_yesterday,
    'attendance', v_attendance,
    'tasks', v_tasks,
    'requests', v_requests,
    'held_back', v_held,
    'unreachable', v_unreachable);
end;
$$;

-- 5. The morning message (08:00 IST; spec §B) ---------------------------------------------------------------
-- One message replaces the daily digest's content and the Owner's E1 notices (section 3): the decisions that
-- wait (app.decisions_waiting: the same number as Approvals), who is behind (app.deliverables_by_admin: the By
-- Admin rule), the overdue tasks (app.tasks_overdue), one line on yesterday (app.attendance_is_in /
-- app.attendance_bucket, deliverables done, tasks completed), plus the digest's operational lines (who can't
-- be reached, emails the daily limit held back). Counts and names only, never an amount (invariant 2).
create function app.morning_message_payload(p_org uuid, p_now timestamptz)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_today date := app.to_ist_date(p_now);
  v_yesterday date := app.to_ist_date(p_now) - 1;
  v_from timestamptz := app.ist_day_start(app.to_ist_date(p_now) - 1);
  v_to timestamptz := app.ist_day_start(app.to_ist_date(p_now));
  v_digest jsonb := app.owner_digest_payload(p_org, p_now);
  v_behind jsonb;
  v_yday jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('admin_id', b.admin_id, 'name', b.name, 'overdue', b.overdue)
                            order by b.overdue desc, b.name nulls last, b.admin_id), '[]'::jsonb)
  into v_behind
  from app.deliverables_by_admin(p_org, v_today) b
  where b.overdue > 0;

  -- Yesterday's days of the employees the end-of-day report counts (active, permanent, not the Owner).
  with days as (
    select app.attendance_bucket(d.state, d.final_status) as bucket,
           app.attendance_is_in(d.state, d.final_status, d.started_at) as is_in
    from public.attendance_days d
    join public.members m on m.id = d.member_id
    where m.org_id = p_org and m.status = 'active' and m.role <> 'owner' and m.engagement = 'permanent'
      and d.work_date = v_yesterday
  )
  select jsonb_build_object(
    'in', (select count(*) from days where is_in),
    'absent', (select count(*) from days where bucket = 'absent'),
    'on_leave', (select count(*) from days where bucket in ('leave', 'comp_leave')),
    'waiting', (select count(*) from days where bucket = 'waiting'),
    'deliverables_done', (
      select count(*) from public.project_items i
      where i.org_id = p_org and i.state in ('done', 'approved')
        and coalesce(i.approved_at, i.done_at) >= v_from and coalesce(i.approved_at, i.done_at) < v_to),
    'tasks_completed', (
      select count(*) from public.tasks t
      where t.org_id = p_org and t.archived_at is null and t.completed_at >= v_from and t.completed_at < v_to))
  into v_yday;

  return jsonb_build_object(
    'version', 2,
    'date', v_today,
    'yesterday', v_yesterday,
    'decisions', app.decisions_waiting(p_org),
    'behind', v_behind,
    'tasks_overdue', (select count(*) from app.tasks_overdue(p_org, p_now)),
    'yesterday_line', v_yday,
    'held_back', v_digest -> 'held_back',
    'unreachable', v_digest -> 'unreachable');
end;
$$;
comment on function app.morning_message_payload(uuid, timestamptz) is
  'v3.1 (spec §B): the Owner''s 08:00 IST morning message, built only from the shared definitions: '
  'decisions (app.decisions_waiting), behind (per client Admin with deliverables overdue; name null = the '
  'Owner''s own clients), tasks_overdue, yesterday_line (in, absent, on_leave, waiting, deliverables_done, '
  'tasks_completed), held_back, unreachable. version 2 (the digest''s payload had none). security invoker: a member''s call reads under RLS; the jobs call it as the definer.';
revoke all on function app.morning_message_payload(uuid, timestamptz) from public, anon;
grant execute on function app.morning_message_payload(uuid, timestamptz) to authenticated, service_role;

-- "1 decision waits for you" / "3 decisions wait for you" / "Nothing waits for you": the push title.
create function app.morning_message_title(p jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select case coalesce((p #>> '{decisions,total}')::integer, 0)
    when 0 then 'Nothing waits for you'
    when 1 then '1 decision waits for you'
    else (p #>> '{decisions,total}') || ' decisions wait for you' end;
$$;
revoke all on function app.morning_message_title(jsonb) from public, anon;
grant execute on function app.morning_message_title(jsonb) to authenticated, service_role;

-- The body (in-app and push; the email is rendered from the payload in TS with the same words):
--   Ravi: 5 overdue · No Admin (yours): 1 overdue
--   Tasks: 2 overdue
--   Yesterday: 5 in, 1 absent, 12 deliverables done
create function app.morning_message_text(p jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_lines text[] := '{}';
  v_part text[];
  v_x jsonb;
  v_behind text;
begin
  select string_agg(case when x ->> 'admin_id' is null then 'No Admin (yours)' else coalesce(x ->> 'name', 'An Admin') end
                    || ': ' || (x ->> 'overdue') || ' overdue', ' · ')
    into v_behind
  from jsonb_array_elements(coalesce(p -> 'behind', '[]'::jsonb)) x;
  if v_behind is not null then
    v_lines := v_lines || v_behind;
  end if;
  if coalesce((p ->> 'tasks_overdue')::integer, 0) > 0 then
    v_lines := v_lines || ('Tasks: ' || (p ->> 'tasks_overdue') || ' overdue');
  end if;
  v_x := coalesce(p -> 'yesterday_line', '{}'::jsonb);
  v_part := array[(coalesce((v_x ->> 'in')::integer, 0)) || ' in'];
  if (v_x ->> 'absent')::integer > 0 then v_part := v_part || ((v_x ->> 'absent') || ' absent'); end if;
  if (v_x ->> 'on_leave')::integer > 0 then v_part := v_part || ((v_x ->> 'on_leave') || ' on leave'); end if;
  if (v_x ->> 'waiting')::integer > 0 then v_part := v_part || ((v_x ->> 'waiting') || ' waiting'); end if;
  v_part := v_part || (coalesce(v_x ->> 'deliverables_done', '0')
    || case when (v_x ->> 'deliverables_done')::integer = 1 then ' deliverable done' else ' deliverables done' end);
  v_lines := v_lines || ('Yesterday: ' || array_to_string(v_part, ', '));
  if coalesce((p #>> '{unreachable,count}')::integer, 0) > 0 then
    v_lines := v_lines || ('Can''t be reached: ' || (p #>> '{unreachable,count}'));
  end if;
  return array_to_string(v_lines, E'\n');
end;
$$;
comment on function app.morning_message_text(jsonb) is
  'v3.1: the morning message''s body (in-app and push): who is behind, overdue tasks, one line on yesterday, '
  'and who can''t be reached. Lines at zero are left out; the yesterday line always shows.';
revoke all on function app.morning_message_text(jsonb) from public, anon;
grant execute on function app.morning_message_text(jsonb) to authenticated, service_role;

-- public.digest_daily: writes the morning message (kind owner_digest kept: its email settings, the held-back
-- label and the dispatcher stay) with a push, so tapping it on the phone opens Today. Read at insert, so the
-- bell holds no unread copy of what the push and the email already said (told once).
-- (from 20261003015912_owner_digest.sql)
create or replace function public.digest_daily(p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org record;
  v_owner uuid;
  v_day date := app.to_ist_date(p_now);
  v_payload jsonb;
  v_id uuid;
  v_count integer := 0;
begin
  for v_org in select o.id from public.organizations o order by o.id loop
    -- One run at a time per organisation: two overlapping runs cannot both write the day's row.
    perform pg_advisory_xact_lock(hashtext('digest_daily:' || v_org.id::text));
    v_owner := app.org_owner_id(v_org.id);
    if v_owner is null then
      continue;
    end if;
    if exists (
      select 1 from public.notifications n
      where n.recipient_id = v_owner and n.kind = 'owner_digest'
        and n.created_at >= app.ist_day_start(v_day) and n.created_at < app.ist_day_start(v_day + 1)
    ) then
      continue;
    end if;
    v_payload := app.morning_message_payload(v_org.id, p_now);
    insert into public.notifications (org_id, recipient_id, kind, title, body, link, payload, created_at, read_at)
    values (v_org.id, v_owner, 'owner_digest', app.morning_message_title(v_payload),
            left(app.morning_message_text(v_payload), 2000), '/today', v_payload, p_now, p_now)
    returning id into v_id;
    -- v3.1: the push (quiet hours hold it as usual); tapping it opens Today.
    insert into public.notification_deliveries (notification_id, channel) values (v_id, 'push');
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
comment on function public.digest_daily(timestamptz) is
  'v3.1, service_role only (pg_cron digest_daily, 02:30 UTC = 08:00 IST): the Owner''s morning message, one '
  'owner_digest row per organisation''s active Owner per IST day (app.morning_message_payload, version 2), '
  'never skipped when every count is zero. Read at insert, one push delivery (opens /today); the dispatcher '
  'emails it. Returns how many rows it wrote.';
revoke all on function public.digest_daily(timestamptz) from public, anon, authenticated;
grant execute on function public.digest_daily(timestamptz) to service_role;

-- public.morning_message_preview: the sample on the preview (/diagnostics/digest), the Owner only.
create function public.morning_message_preview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me public.members;
begin
  select m.* into v_me from app.current_member() m;
  if v_me.id is null or v_me.role <> 'owner' or app.org_owner_id(v_me.org_id) is distinct from v_me.id then
    perform app.fail('FORBIDDEN', 'Only the Owner can see the morning message.');
  end if;
  return app.morning_message_payload(v_me.org_id, now());
end;
$$;
comment on function public.morning_message_preview() is
  'v3.1: the morning message''s payload for the calling Owner, now (the preview sample). Others: FORBIDDEN.';
revoke all on function public.morning_message_preview() from public, anon;
grant execute on function public.morning_message_preview() to authenticated, service_role;

-- 6. The end-of-day report, v2 (spec §C) ----------------------------------------------------------------------
-- app.eod_report_payload: version 2. A top strip (deliverables done · overdue now · tasks completed · wait
-- for you); per client Admin the By Admin status and pace, the done and the overdue-now deliverables; no
-- "Approved" group (the same as Done since D3); a task in one list only; a waiting day never present.
-- Keys a report saved before keeps are kept (the screen reads both). (from 20261102171704_on_hold.sql)
create or replace function app.eod_report_payload(p_org uuid, p_date date, p_now timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_from timestamptz := app.ist_day_start(p_date);
  v_to timestamptz := app.ist_day_start(p_date + 1);
  v_holiday text;
  v_weekly_off boolean;
  v_attendance jsonb;
  v_decisions jsonb;
  v_tasks jsonb;
  v_approvals jsonb;
  v_tomorrow jsonb;
  v_client_work jsonb;
  v_empty constant jsonb := '{"count": 0, "more": 0, "items": []}'::jsonb;
  v_owner uuid := app.org_owner_id(p_org);
  v_strip jsonb;
  -- v3.1: "overdue now" is read at the day's end, or now while the day is live.
  v_ref date := least(p_date + 1, app.to_ist_date(p_now));
begin
  select h.name into v_holiday from public.holidays h where h.org_id = p_org and h.date = p_date;
  select extract(dow from p_date)::int = any (s.weekly_off_days) into v_weekly_off
  from public.org_settings s where s.org_id = p_org;

  -- Attendance: every active employee (never the Owner, never a freelancer: they have no day) with
  -- a day on the date: their times, what the day stands at, and the flags. v3.1: a day still waiting
  -- for the Owner is waiting (app.attendance_bucket), never present or absent: its status is null.
  -- "In" is app.attendance_is_in (started and not decided away).
  with days as (
    select m.id, m.full_name,
           case when d.state in ('approved', 'corrected') then d.final_status end as status,
           app.attendance_is_in(d.state, d.final_status, d.started_at) as is_in,
           d.state = 'awaiting_choice' as not_started,
           d.state = 'pending_review' as waiting,
           d.proposed_by_system and d.state = 'pending_review' as proposed,
           d.started_at, d.ended_at, d.end_not_recorded, d.overtime_flag, d.overtime_reason,
           -- v1.9 W0 (6b.1): Late with its reason, and how the day ended early (if it did).
           d.late_minutes, d.late_reason,
           (select e.state from public.early_leave_requests e
            where e.day_id = d.id and e.state in ('approved', 'left_unanswered', 'corrected')
            order by e.requested_at desc limit 1) as left_early
    from public.members m
    join public.attendance_days d on d.member_id = m.id and d.work_date = p_date
    where m.org_id = p_org and m.status = 'active' and m.role <> 'owner' and m.engagement = 'permanent'
  )
  select jsonb_build_object(
    'counts', jsonb_build_object(
      'in', count(*) filter (where is_in),
      'not_started', count(*) filter (where not_started),
      'present', count(*) filter (where status = 'present'),
      'on_leave', count(*) filter (where status in ('leave', 'half_day', 'comp_leave')),
      'absent', count(*) filter (where status = 'absent'),
      'proposed_absent', count(*) filter (where waiting and proposed),
      'waiting', count(*) filter (where waiting),
      'end_not_recorded', count(*) filter (where end_not_recorded),
      'overtime', count(*) filter (where overtime_flag),
      'late', count(*) filter (where late_minutes is not null),
      'left_early', count(*) filter (where left_early is not null)),
    'people', coalesce(jsonb_agg(jsonb_build_object(
      'member_id', id, 'name', full_name, 'status', status, 'waiting', waiting, 'proposed', proposed,
      'started_at', started_at, 'ended_at', ended_at, 'end_not_recorded', end_not_recorded,
      'overtime', overtime_flag, 'overtime_reason', overtime_reason,
      'late_minutes', late_minutes, 'late_reason', late_reason, 'left_early', left_early)
      order by full_name, id), '[]'::jsonb))
  into v_attendance
  from days;

  -- The decisions made that day: the Owner's attendance decisions (events with an actor: the
  -- automatic ones have none), leave decided, comp leave granted, revoked or reviewed, and expense
  -- claims decided or paid as a count (never an amount).
  select jsonb_build_object(
    'attendance', (
      select count(*) from public.attendance_events e
      join public.attendance_days d on d.id = e.attendance_day_id
      join public.members m on m.id = d.member_id
      where m.org_id = p_org and e.action in ('approved', 'corrected') and e.actor_id is not null
        and e.at >= v_from and e.at < v_to),
    'leave', jsonb_build_object(
      'approved', (
        select count(*) from public.leave_requests r join public.members m on m.id = r.member_id
        where m.org_id = p_org and r.state = 'approved' and r.decided_at >= v_from and r.decided_at < v_to),
      'rejected', (
        select count(*) from public.leave_requests r join public.members m on m.id = r.member_id
        where m.org_id = p_org and r.state = 'rejected' and r.decided_at >= v_from and r.decided_at < v_to)),
    'comp_leave', jsonb_build_object(
      'granted', (
        select count(*) from public.comp_leave_credits c join public.members m on m.id = c.member_id
        where m.org_id = p_org and c.granted_at >= v_from and c.granted_at < v_to),
      'revoked', (
        select count(*) from public.comp_leave_credits c join public.members m on m.id = c.member_id
        where m.org_id = p_org and c.revoked_at >= v_from and c.revoked_at < v_to),
      'reviewed', (
        select count(*) from public.extra_work_notes n join public.members m on m.id = n.member_id
        where m.org_id = p_org and n.decided_at >= v_from and n.decided_at < v_to)),
    'expense_claims', (
      select count(*) from public.expense_claims c join public.members m on m.id = c.member_id
      where m.org_id = p_org
        and ((c.decided_at >= v_from and c.decided_at < v_to) or (c.paid_at >= v_from and c.paid_at < v_to))))
  into v_decisions;

  -- Tasks: completed (Owner-approved) that day; handed in and waiting now; overdue now with the
  -- primary owner's late reason; cancelled that day with the reason; created that day. Freelancers
  -- are counted separately (the primary owner's engagement). Lists of up to 50, then a count.
  with t as (
    select t.id, t.title, t.state, t.due_at, t.late_reason, t.cancelled_reason, t.completed_at,
           t.cancelled_at, t.created_at, t.submitted_at, t.held_at,
           m.full_name as owner_name, m.engagement = 'freelance' as freelance
    from public.tasks t
    join public.members m on m.id = t.primary_owner_id
    where t.org_id = p_org and t.archived_at is null
  ),
  -- v3.1: a task sits in one list only, the first that holds it: completed, cancelled, handed in
  -- (waiting for a decision), overdue (app.task_is_overdue: never a handed-in or held task), created.
  candidates as (
    select 1 as rank, 'completed' as grp, t.* from t where t.completed_at >= v_from and t.completed_at < v_to
    union all
    select 2, 'cancelled', t.* from t where t.cancelled_at >= v_from and t.cancelled_at < v_to
    union all
    select 3, 'handed_in', t.* from t where t.state in ('submitted', 'admin_approved')
    union all
    select 4, 'overdue', t.* from t where app.task_is_overdue(t.state, t.due_at, t.held_at, p_now)
    union all
    select 5, 'created', t.* from t where t.created_at >= v_from and t.created_at < v_to
  ),
  groups as (
    select distinct on (c.id) c.grp, c.id, c.title, c.state, c.due_at, c.late_reason, c.cancelled_reason,
           c.completed_at, c.cancelled_at, c.created_at, c.submitted_at, c.held_at, c.owner_name, c.freelance
    from candidates c order by c.id, c.rank
  ),
  numbered as (
    select g.*, row_number() over (partition by g.grp order by g.due_at, g.title, g.id) as n from groups g
  ),
  per_group as (
    select grp,
           count(*) as total,
           count(*) filter (where freelance) as freelance_total,
           coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
             'id', id, 'title', title, 'owner', owner_name, 'freelance', freelance,
             'due_at', case when grp = 'overdue' then due_at end,
             'late_reason', case when grp = 'overdue' then late_reason end,
             'since', case when grp = 'handed_in' then submitted_at end,
             'reason', case when grp = 'cancelled' then cancelled_reason end))
             order by n) filter (where n <= 50), '[]'::jsonb) as items
    from numbered
    group by grp
  ),
  shaped as (
    select grp, jsonb_build_object(
      'count', total, 'freelance', freelance_total, 'more', greatest(total - 50, 0), 'items', items) as value
    from per_group
  )
  select jsonb_build_object(
    'completed', coalesce((select value from shaped where grp = 'completed'), '{"count": 0, "freelance": 0, "more": 0, "items": []}'::jsonb),
    'handed_in', coalesce((select value from shaped where grp = 'handed_in'), '{"count": 0, "freelance": 0, "more": 0, "items": []}'::jsonb),
    'overdue', coalesce((select value from shaped where grp = 'overdue'), '{"count": 0, "freelance": 0, "more": 0, "items": []}'::jsonb),
    'cancelled', coalesce((select value from shaped where grp = 'cancelled'), '{"count": 0, "freelance": 0, "more": 0, "items": []}'::jsonb),
    'created', coalesce((select value from shaped where grp = 'created'), '{"count": 0, "freelance": 0, "more": 0, "items": []}'::jsonb))
  into v_tasks;

  -- Approvals: a count per approver at each step that day (an approval, or changes requested).
  select coalesce(jsonb_agg(jsonb_build_object(
    'reviewer_id', a.reviewer_id, 'name', a.name, 'step', a.step,
    'approved', a.approved, 'changes_requested', a.changes_requested)
    order by a.step desc, a.name, a.reviewer_id), '[]'::jsonb)
  into v_approvals
  from (
    select r.reviewer_id, coalesce(m.full_name, 'Someone') as name, r.step,
           count(*) filter (where r.decision = 'approved') as approved,
           count(*) filter (where r.decision = 'rejected') as changes_requested
    from public.task_reviews r
    join public.tasks t on t.id = r.task_id
    left join public.members m on m.id = r.reviewer_id
    where t.org_id = p_org and r.at >= v_from and r.at < v_to
    group by r.reviewer_id, m.full_name, r.step
  ) a;

  -- Tomorrow's events: the event tasks on the next IST date, with their people.
  select jsonb_build_object(
    'date', p_date + 1,
    'events', coalesce(jsonb_agg(jsonb_build_object(
      'id', e.id, 'title', e.title, 'start_at', e.event_start_at, 'end_at', e.event_end_at,
      'location', e.location, 'people', e.people)
      order by e.event_start_at nulls first, e.title, e.id), '[]'::jsonb))
  into v_tomorrow
  from (
    select t.id, t.title, t.event_start_at, t.event_end_at, t.location,
           coalesce((select jsonb_agg(m.full_name order by m.full_name)
                     from public.task_assignees a join public.members m on m.id = a.member_id
                     where a.task_id = t.id and a.removed_at is null), '[]'::jsonb) as people
    from public.tasks t
    where t.org_id = p_org and t.archived_at is null and t.state <> 'cancelled' and t.event_date = p_date + 1
  ) e;


  -- Client work (7.4, kickoff 7 decision 25): what happened to client items that IST day, per client
  -- Admin (the one who ran the client at that moment; null: a client with no Admin, the Owner's own).
  -- Done = the history's `done` entries ("Not done" and a rejection clear done_at); approved = the
  -- reviews' approvals (before amendment D3); sent back = the Owner's rejections, reopened = an Admin's
  -- (D3: the client's Admin reopening a done item); closed = cancelled that day (a cancel, a carry "close", a project cancel);
  -- carried = carried forward that day; projects completed = the history's `completed` entries. An
  -- item counts once per group however often it moved. Lists of up to 50, then a count. No amount.
  with ev as (
    select distinct on (e.grp, e.id) e.*
    from (
      select 'done'::text as grp, i.id, i.title, p.name as project, c.name as client, p.client_id,
             a.at, null::text as reason
      from public.activity_log a
      join public.project_items i on i.id = a.entity_id
      join public.projects p on p.id = i.project_id
      join public.clients c on c.id = p.client_id
      where a.org_id = p_org and a.entity = 'project_items' and a.action = 'done'
        and a.at >= v_from and a.at < v_to
      union all
      -- Review fix (amendment D3): a rejection is the Owner's send-back or an Admin's own reopen.
      -- v3.1: no "Approved" group (since D3 it is the same as Done); only the rejections.
      select case when r.reviewer_id = v_owner then 'sent_back' else 'reopened' end, i.id, i.title,
             p.name, c.name, p.client_id, r.at, case when r.decision = 'rejected' then r.reason end
      from public.item_reviews r
      join public.project_items i on i.id = r.item_id
      join public.projects p on p.id = i.project_id
      join public.clients c on c.id = p.client_id
      where r.org_id = p_org and r.at >= v_from and r.at < v_to and r.decision = 'rejected'
      union all
      -- v3.1: the deliverables overdue at the end of the day (app.deliverable_status), under the client's
      -- Admin now (the By Admin view's attribution); "at" is the planned date's start.
      select 'overdue', i.id, i.title, p.name, c.name, p.client_id, app.ist_day_start(i.planned_date), null
      from public.project_items i
      join public.projects p on p.id = i.project_id
      join public.clients c on c.id = p.client_id
      where i.org_id = p_org and i.state = 'open'
        and app.deliverable_status(i.state, i.planned_date, p.state, p.held_at, v_ref) = 'overdue'
      union all
      select 'closed', i.id, i.title, p.name, c.name, p.client_id, i.cancelled_at, i.cancelled_reason
      from public.project_items i
      join public.projects p on p.id = i.project_id
      join public.clients c on c.id = p.client_id
      where i.org_id = p_org and i.cancelled_at >= v_from and i.cancelled_at < v_to
      union all
      select 'carried', i.id, i.title, p.name, c.name, p.client_id, i.carry_decided_at, null
      from public.project_items i
      join public.projects p on p.id = i.project_id
      join public.clients c on c.id = p.client_id
      where i.org_id = p_org and i.carry_decision = 'carry_forward'
        and i.carry_decided_at >= v_from and i.carry_decided_at < v_to
      union all
      select 'projects_completed', p.id, p.name, p.name, c.name, p.client_id, a.at, null
      from public.activity_log a
      join public.projects p on p.id = a.entity_id
      join public.clients c on c.id = p.client_id
      where a.org_id = p_org and a.entity = 'projects' and a.action = 'completed'
        and a.at >= v_from and a.at < v_to
    ) e
    order by e.grp, e.id, e.at desc
  ),
  attributed as (
    select ev.*, case when ev.grp = 'overdue'
      then (select cl.admin_id from public.clients cl where cl.id = ev.client_id)
      else (
      select s.admin_id from public.client_admin_assignments s
      where s.client_id = ev.client_id and s.from_at <= ev.at and (s.to_at is null or s.to_at > ev.at)
      order by s.from_at desc limit 1) end as admin_id
    from ev
  ),
  numbered as (
    select x.*, row_number() over (partition by x.admin_id, x.grp order by x.at, x.title, x.id) as n
    from attributed x
  ),
  per_group as (
    select admin_id, grp, jsonb_build_object(
      'count', count(*), 'more', greatest(count(*) - 50, 0),
      'items', coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', id, 'title', title, 'project', case when grp <> 'projects_completed' then project end,
        'client', client, 'reason', reason)) order by n) filter (where n <= 50), '[]'::jsonb)) as value
    from numbered
    group by admin_id, grp
  ),
  per_admin as (
    select k.admin_id, m.full_name as name,
           coalesce((select jsonb_object_agg(g.grp, g.value) from per_group g
                     where g.admin_id is not distinct from k.admin_id), '{}'::jsonb) as groups,
           b.status, b.overdue as pace_overdue, b.on_track, b.on_hold, b.due_next_3_days
    from (select distinct g.admin_id from per_group g
          union select b.admin_id from app.deliverables_by_admin(p_org, v_ref) b) k
    left join public.members m on m.id = k.admin_id
    left join app.deliverables_by_admin(p_org, v_ref) b on b.admin_id is not distinct from k.admin_id
  )
  select jsonb_build_object(
    'admins', coalesce((
      select jsonb_agg(jsonb_build_object(
        'admin_id', a.admin_id, 'name', a.name,
        -- v3.1: the By Admin status (behind: any overdue; at_risk: due in 3 days; on_track).
        'status', coalesce(a.status, 'on_track'),
        'pace', jsonb_build_object('overdue', coalesce(a.pace_overdue, 0), 'on_track', coalesce(a.on_track, 0),
                                   'on_hold', coalesce(a.on_hold, 0), 'due_next_3_days', coalesce(a.due_next_3_days, 0)),
        'done', coalesce(a.groups -> 'done', v_empty),
        'overdue', coalesce(a.groups -> 'overdue', v_empty),
        'sent_back', coalesce(a.groups -> 'sent_back', v_empty),
        'reopened', coalesce(a.groups -> 'reopened', v_empty),
        'closed', coalesce(a.groups -> 'closed', v_empty),
        'carried', coalesce(a.groups -> 'carried', v_empty),
        'projects_completed', coalesce(a.groups -> 'projects_completed', v_empty))
        order by case a.status when 'behind' then 0 when 'at_risk' then 1 else 2 end, a.name nulls last, a.admin_id)
      from per_admin a), '[]'::jsonb),
    'counts', (
      select jsonb_build_object(
        'done', count(*) filter (where grp = 'done'),
        'overdue', count(*) filter (where grp = 'overdue'),
        'sent_back', count(*) filter (where grp = 'sent_back'),
        'reopened', count(*) filter (where grp = 'reopened'),
        'closed', count(*) filter (where grp = 'closed'),
        'carried', count(*) filter (where grp = 'carried'),
        'projects_completed', count(*) filter (where grp = 'projects_completed'))
      from attributed))
  into v_client_work;

  -- v3.1 the top strip: deliverables done · overdue now · tasks completed · wait for you.
  v_strip := jsonb_build_object(
    'deliverables_done', coalesce((v_client_work #>> '{counts,done}')::integer, 0),
    'overdue_now', coalesce((v_client_work #>> '{counts,overdue}')::integer, 0),
    'tasks_completed', coalesce((v_tasks #>> '{completed,count}')::integer, 0),
    'wait_for_you', coalesce((app.decisions_waiting(p_org) ->> 'total')::integer, 0));

  return jsonb_build_object(
    'version', 2,
    'strip', v_strip,
    'date', p_date,
    'day_off', jsonb_build_object('holiday', v_holiday, 'weekly_off', coalesce(v_weekly_off, false)),
    'attendance', v_attendance,
    'decisions', v_decisions,
    'tasks', v_tasks,
    'approvals', v_approvals,
    'tomorrow', v_tomorrow,
    'client_work', v_client_work);
end;
$$;

-- app.eod_report_text: the strip's words first (deliverables done · overdue now · tasks completed · wait for
-- you), then attendance as one row ("In 5 · 1 on leave · 1 absent · 2 waiting"); "deliverables", never "client
-- items"; no "approved". A report saved before v3.1 (no strip) keeps its old words.
-- (from 20261009014443_client_work_rework_fixes.sql)
create or replace function app.eod_report_text(p jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_parts text[] := '{}';
  v_att text[] := '{}';
  v_tasks text[] := '{}';
  v_items text[] := '{}';
begin
  if p ? 'strip' then
    v_parts := array[
      (p #>> '{strip,deliverables_done}') || ' deliverables done',
      (p #>> '{strip,overdue_now}') || ' overdue now',
      (p #>> '{strip,tasks_completed}') || ' tasks completed',
      (p #>> '{strip,wait_for_you}') || ' wait for you'];
    v_att := array['In ' || coalesce(p #>> '{attendance,counts,in}', '0')];
    if (p #>> '{attendance,counts,on_leave}')::int > 0 then
      v_att := v_att || ((p #>> '{attendance,counts,on_leave}') || ' on leave');
    end if;
    if (p #>> '{attendance,counts,absent}')::int > 0 then
      v_att := v_att || ((p #>> '{attendance,counts,absent}') || ' absent');
    end if;
    if (p #>> '{attendance,counts,waiting}')::int > 0 then
      v_att := v_att || ((p #>> '{attendance,counts,waiting}') || ' waiting');
    end if;
    if (p #>> '{attendance,counts,end_not_recorded}')::int > 0 then
      v_att := v_att || ((p #>> '{attendance,counts,end_not_recorded}') || ' not ended');
    end if;
    return array_to_string(v_parts, ' · ') || E'\n' || array_to_string(v_att, ' · ');
  end if;

  -- A report saved before v3.1: its words as they were, "deliverables" for "client items".
  if (p #>> '{attendance,counts,present}')::int > 0 then
    v_parts := v_parts || ((p #>> '{attendance,counts,present}') || ' present');
  end if;
  if (p #>> '{attendance,counts,on_leave}')::int > 0 then
    v_parts := v_parts || ((p #>> '{attendance,counts,on_leave}') || ' on leave');
  end if;
  if (p #>> '{attendance,counts,absent}')::int > 0 then
    v_parts := v_parts || ((p #>> '{attendance,counts,absent}') || ' absent');
  end if;
  if (p #>> '{attendance,counts,end_not_recorded}')::int > 0 then
    v_parts := v_parts || ((p #>> '{attendance,counts,end_not_recorded}') || ' end not recorded');
  end if;
  if (p #>> '{tasks,completed,count}')::int > 0 then
    v_tasks := v_tasks || ((p #>> '{tasks,completed,count}') || ' completed');
  end if;
  if (p #>> '{tasks,overdue,count}')::int > 0 then
    v_tasks := v_tasks || ((p #>> '{tasks,overdue,count}') || ' overdue');
  end if;
  if (p #>> '{tasks,handed_in,count}')::int > 0 then
    v_tasks := v_tasks || ((p #>> '{tasks,handed_in,count}') || ' waiting');
  end if;
  if cardinality(v_tasks) > 0 then
    v_parts := v_parts || ('Tasks: ' || array_to_string(v_tasks, ', '));
  end if;
  if (p #>> '{client_work,counts,done}')::int > 0 then
    v_items := v_items || ((p #>> '{client_work,counts,done}') || ' done');
  end if;
  if (p #>> '{client_work,counts,sent_back}')::int > 0 then
    v_items := v_items || ((p #>> '{client_work,counts,sent_back}') || ' sent back');
  end if;
  if (p #>> '{client_work,counts,reopened}')::int > 0 then
    v_items := v_items || ((p #>> '{client_work,counts,reopened}') || ' reopened');
  end if;
  if cardinality(v_items) > 0 then
    v_parts := v_parts || ('Deliverables: ' || array_to_string(v_items, ', '));
  end if;
  if (p #>> '{tomorrow,events}') is not null and jsonb_array_length(p #> '{tomorrow,events}') > 0 then
    v_parts := v_parts || (jsonb_array_length(p #> '{tomorrow,events}')::text
      || case when jsonb_array_length(p #> '{tomorrow,events}') = 1 then ' event tomorrow' else ' events tomorrow' end);
  end if;
  if cardinality(v_parts) = 0 then
    return 'A quiet day.';
  end if;
  return array_to_string(v_parts, ' · ');
end;
$$;

-- 7. The notification kinds' words: "deliverables", never "client items" (Settings → Notifications shows them).
update public.notification_kinds set description = replace(replace(replace(description, 'Client items', 'Deliverables'), 'client items', 'deliverables'), 'client item', 'deliverable')
where description ilike '%client item%';
update public.notification_kinds set description = 'The Owner''s morning message at 08:00 IST: the decisions that wait, who is behind, one line on yesterday.'
where kind = 'owner_digest';
