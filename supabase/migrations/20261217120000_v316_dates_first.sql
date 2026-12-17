-- v3.16 "Dates first" (owner 17 Dec 2026, Option B; changes the owner's 1 Dec "dates optional" rule).
-- Client deliverables get a planned date: Add deliverable asks for one (the screen; "Not sure yet" is not
-- stored), and the deliverables still without one are chased every working morning:
--   * notification kind deliverables_need_dates: the client's Admin, at 08:00 IST each working day while
--     any deliverable of a client they run has no date, ONE per Admin per day (all their clients), in-app
--     and push, never email; opens Today's Set dates. Replaces v3.0.2's once-a-cycle deliverables_no_date
--     (the kind and the no_date_notice rows stay, expand-only; nothing writes them any more).
--   * notification kind deliverables_undated_owner: the Owner, at 08:00 IST each working day, ONE per Admin
--     whose oldest undated deliverable has gone 2 working days without a date, naming it; in-app and push,
--     never email; opens Reports.
--   * client_work_alerts kinds no_date_daily / no_date_owner: one row per send (entity_id the Admin,
--     armed_for the IST day), so a second run the same morning sends nothing.
--   * "Undated" is the reports' one truth: app.deliverable_status(...) = 'no_date' (open, its project
--     working and not held, no planned date, its period not ended), of an Active client whose Admin is not
--     the Owner. "Undated since": the item's overdue_armed_at (its insert or its last planned-date change).
--   * my_undated_deliverables(): the caller's own clients' undated deliverables (Admin Today, Set dates).
--   * app.client_work_alerts: 20261202093000's body with its last section (the v3.0.2 nudge) replaced.

insert into public.notification_kinds (kind, actionable, always_email, in_app, description) values
  ('deliverables_need_dates', false, false, true,
   'Deliverables of the Admin''s clients have no planned date (the Admin, 08:00 IST each working day)'),
  ('deliverables_undated_owner', false, false, true,
   'An Admin''s deliverables have gone 2 working days without a planned date (the Owner, once a day per Admin)');

alter table public.client_work_alerts drop constraint client_work_alerts_kind_check;
alter table public.client_work_alerts add constraint client_work_alerts_kind_check
  check (kind in ('item_overdue', 'item_overdue_escalation', 'cycle_undecided_escalation', 'delivery_escalation',
                  'cycle_undecided_notice', 'cycle_generated', 'no_date_notice', 'no_date_daily', 'no_date_owner'));

-- A working day of the given organisation (no weekly off day, no holiday), for jobs that have no caller
-- (app.is_working_day reads the caller's organisation).
create function app.org_is_working_day(p_org uuid, p_day date)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return not (
    exists (select 1 from public.org_settings s
            where s.org_id = p_org and extract(dow from p_day)::smallint = any (s.weekly_off_days))
    or exists (select 1 from public.holidays h where h.org_id = p_org and h.date = p_day));
end;
$$;

-- The working days after p_from up to and including p_to (0 when p_to is not after p_from). Counted over
-- at most 400 days, far past any undated deliverable worth naming.
create function app.org_working_days_after(p_org uuid, p_from date, p_to date)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_from is null or p_to is null or p_to <= p_from then
    return 0;
  end if;
  return (select count(*)::integer
          from generate_series(greatest(p_from + 1, p_to - 400), p_to, interval '1 day') as g(d)
          where app.org_is_working_day(p_org, g.d::date));
end;
$$;

-- The undated deliverables of an organisation's Admin-run Active clients (the one truth above), with the
-- day each has been undated since.
create function app.undated_deliverables(p_org uuid, p_today date)
returns table (
  item_id uuid, title text, project_id uuid, project_name text, client_id uuid, client_name text,
  admin_id uuid, cycle_label text, since date)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  return query
  select i.id, i.title, p.id, p.name, cl.id, cl.name, cl.admin_id, c.label,
    (coalesce(i.overdue_armed_at, i.created_at) at time zone 'Asia/Kolkata')::date
  from public.project_items i
  join public.projects p on p.id = i.project_id
  join public.clients cl on cl.id = p.client_id
  left join public.project_cycles c on c.id = i.cycle_id
  where i.org_id = p_org and p.org_id = p_org and cl.org_id = p_org
    and i.state = 'open' and i.planned_date is null
    and cl.state = 'active' and cl.admin_id is not null
    and cl.admin_id is distinct from app.org_owner_id(p_org)
    and app.deliverable_status(i.state, i.planned_date,
          app.deliverable_period_date(i.planned_date, c.period_end, p.delivery_date),
          p.state, p.held_at, p_today) = 'no_date';
end;
$$;

revoke all on function app.org_is_working_day(uuid, date), app.org_working_days_after(uuid, date, date),
  app.undated_deliverables(uuid, date) from public, anon, authenticated;
grant execute on function app.org_is_working_day(uuid, date), app.org_working_days_after(uuid, date, date),
  app.undated_deliverables(uuid, date) to service_role;

-- Admin Today's "Date N deliverables" and its Set dates: the caller's own clients' undated deliverables,
-- oldest first. projects.manage (an Admin; the Owner gets the clients he runs through an Admin of his own,
-- never his own: those are never chased). Counts and names only, never money.
create function public.my_undated_deliverables()
returns table (
  item_id uuid, title text, project_id uuid, project_name text, client_id uuid, client_name text,
  cycle_label text, since date)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me public.members := app.client_work_caller('projects.manage', 'You cannot edit deliverables.');
begin
  return query
  select u.item_id, u.title, u.project_id, u.project_name, u.client_id, u.client_name, u.cycle_label, u.since
  from app.undated_deliverables(v_me.org_id, app.today_ist()) u
  where u.admin_id = v_me.id
  order by u.client_name, u.client_id, u.since, u.project_name, u.title, u.item_id;
end;
$$;

revoke all on function public.my_undated_deliverables() from public, anon, service_role;
grant execute on function public.my_undated_deliverables() to authenticated;
comment on function public.my_undated_deliverables() is
  'v3.16 (owner 17 Dec 2026): the caller''s own clients'' deliverables with no planned date (open, project '
  'working and not held, period not ended; Active client), oldest first per client. projects.manage, else '
  'FORBIDDEN. Security definer filtered to the caller''s organisation and clients.admin_id = the caller.';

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
        -- v3.1 (one truth, told once): the Owner's own reminder (Q9, and v3.0.1's Owner-run clients) is
        -- carried by the 08:00 morning message ("who is behind"), never sent apart; recorded as told.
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
        -- v3.0.1: a client the Owner runs is his own (Q9): the notice reached him, never an escalation.
        and o.admin_id <> v_owner
        and p_now >= app.client_work_morning(n.told + make_interval(hours => v_org.hours) - interval '1 hour')
        and not exists (select 1 from public.client_work_alerts a
                        where a.kind = 'item_overdue_escalation' and a.entity_id = o.id
                          and a.armed_for = o.planned_date and a.sent_at >= n.told)
      group by o.admin_id, m.full_name
      order by o.admin_id
    loop
      begin
        -- v3.1 (one truth, told once): the Owner's E1 escalation is carried by the 08:00 morning message
        -- ("Ravi: 5 overdue · 2 escalated"), never also sent apart. Still recorded, so it is not tried again.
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
        -- v3.0.1: never an escalation to the Owner about a client he runs himself.
        and d.admin_id <> v_owner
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
    -- v3.0.1: a client the Owner runs reads as one with no Admin (Q9): his reminder, never an escalation.
    for v_group in
      select nullif(cl.admin_id, v_owner) as admin_id, m.full_name as admin_name,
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
      left join public.members m on m.id = nullif(cl.admin_id, v_owner)
      where v_owner is not null
        and p.org_id = v_org.org_id and p.recurrence = 'one_time' and p.state in ('open', 'in_progress')
        and p.held_at is null
        and p.delivery_date is not null
        and p_now >= greatest(((p.delivery_date + 1)::timestamp + time '08:00') at time zone 'Asia/Kolkata',
                              app.client_work_morning(p.delivery_armed_at))
        and not exists (select 1 from public.client_work_alerts a
                        where a.kind = 'delivery_escalation' and a.entity_id = p.id and a.armed_for = p.delivery_date)
      group by nullif(cl.admin_id, v_owner), m.full_name
      order by nullif(cl.admin_id, v_owner) nulls first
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

    -- v3.16 (owner 17 Dec 2026, "Dates first"; replaces v3.0.2's once-a-cycle nudge): on a working day,
    -- every Admin with an undated deliverable of a client they run gets ONE deliverables_need_dates,
    -- every morning while any are left, naming how many and, by client, where. Once per Admin per day
    -- (a no_date_daily row for the Admin and the day). Never for a client the Owner runs or one with no
    -- Admin, never to Crew. Then the Owner: ONE deliverables_undated_owner per Admin whose oldest undated
    -- deliverable has gone 2 working days without a date (since its insert or its last date change),
    -- naming it; once per Admin per day (no_date_owner).
    if app.org_is_working_day(v_org.org_id, v_today) then
      for v_group in
        select u.admin_id,
               count(*)::integer as n,
               (select string_agg(x.client_name || ' ' || x.k, ' · ' order by x.k desc, x.client_name)
                from (select u2.client_name, count(*) as k
                      from app.undated_deliverables(v_org.org_id, v_today) u2
                      where u2.admin_id = u.admin_id
                      group by u2.client_id, u2.client_name) x) as by_client
        from app.undated_deliverables(v_org.org_id, v_today) u
        join public.members m on m.id = u.admin_id
        where m.org_id = v_org.org_id
          and not exists (select 1 from public.client_work_alerts a
                          where a.kind = 'no_date_daily' and a.entity_id = u.admin_id and a.armed_for = v_today)
        group by u.admin_id
        order by u.admin_id
      loop
        begin
          v_sent := app.notify(array[v_group.admin_id], 'deliverables_need_dates',
            format('%s %s %s a date', v_group.n,
                   case when v_group.n = 1 then 'deliverable' else 'deliverables' end,
                   case when v_group.n = 1 then 'needs' else 'need' end),
            v_group.by_client || '. Set them on Today.',
            '/today?dates=1', null, null,
            jsonb_build_object('items', v_group.n), null);
          if v_sent > 0 then
            insert into public.client_work_alerts (org_id, kind, entity_id, armed_for, sent_at, recipient_id, answers_at)
            values (v_org.org_id, 'no_date_daily', v_group.admin_id, v_today, p_now, v_group.admin_id,
                    app.ist_day_start(v_today));
            v_count := v_count + v_sent;
          end if;
        exception when others then
          raise warning 'client_work_alerts: dates notice for Admin % skipped: %', v_group.admin_id, sqlerrm;
        end;
      end loop;

      if v_owner is not null then
        for v_group in
          select o.admin_id, o.admin_name, o.n, o.title, o.client_name, o.since
          from (
            select u.admin_id, m.full_name as admin_name,
                   count(*) over (partition by u.admin_id)::integer as n,
                   u.title, u.client_name, u.since,
                   row_number() over (partition by u.admin_id order by u.since, u.client_name, u.title, u.item_id) as r
            from app.undated_deliverables(v_org.org_id, v_today) u
            join public.members m on m.id = u.admin_id
            where m.org_id = v_org.org_id
              and app.org_working_days_after(v_org.org_id, u.since, v_today) >= 2
          ) o
          where o.r = 1
            and not exists (select 1 from public.client_work_alerts a
                            where a.kind = 'no_date_owner' and a.entity_id = o.admin_id and a.armed_for = v_today)
          order by o.admin_name, o.admin_id
        loop
          begin
            v_sent := app.notify(array[v_owner], 'deliverables_undated_owner',
              format('%s: %s %s with no date for 2 working days', v_group.admin_name, v_group.n,
                     case when v_group.n = 1 then 'deliverable' else 'deliverables' end),
              format('Oldest: %s (%s), since %s.', v_group.title, v_group.client_name,
                     to_char(v_group.since, 'FMDD Mon')),
              '/reports', null, null,
              jsonb_build_object('items', v_group.n, 'admin_id', v_group.admin_id), null);
            if v_sent > 0 then
              insert into public.client_work_alerts (org_id, kind, entity_id, armed_for, sent_at, recipient_id, answers_at)
              values (v_org.org_id, 'no_date_owner', v_group.admin_id, v_today, p_now, v_owner,
                      app.ist_day_start(v_today));
              v_count := v_count + v_sent;
            end if;
          exception when others then
            raise warning 'client_work_alerts: undated escalation for Admin % skipped: %', v_group.admin_id, sqlerrm;
          end;
        end loop;
      end if;
    end if;
  end loop;
  return v_count;
end;
$$;
