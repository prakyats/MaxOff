-- v3.0.1 The Owner as a client's assignee (owner decision 2026-11-30, GitHub #89 comment 7275905224;
-- WORKFLOWS §4 and §9, PERMISSIONS §3, DATA-MODEL §4; pgTAP 90).
--
-- "Today only Admins are in the list of people a client can be assigned to. Add the Owner to the same
-- list, so some clients are handled by the Owner." The rules the owner confirmed:
--   * clients.admin_id may name the active Owner: an Owner-run client counts as assigned, so it can be
--     activated or reactivated, gets cycles and carries task labels (app.client_check_admin, the one
--     check the insert guard, client_activate, client_reactivate and client_assign_admin share);
--   * only clients.manage assigns (unchanged: every assigning function starts with
--     app.require_client_manager), so an Admin never names or hands a client to the Owner, and an
--     Admin's client_create still assigns that Admin;
--   * its alerts follow the "client with no Admin" rule (Q9): the Owner gets the 08:00 reminders, the
--     cycle-ready notice and the unfinished-items prompt as its Admin would, never an escalation about
--     himself (app.client_work_alerts: E1 and E2 escalations skip him, E3 sends him the
--     reminder_delivery_missed form). app.notify never tells the actor, so assigning himself tells
--     him nothing;
--   * Admins never see an Owner-run client (RLS is admin_id = caller, unchanged). No money change.
--
-- EXPAND-ONLY (ARCHITECTURE §18): two functions re-created with the same signatures and grants, one
-- comment. No table, column, policy or data change; the previous release keeps working against it
-- (it simply never offers the Owner). Append-only: never edit once applied.

-- 1. Who may run a client ----------------------------------------------------------------------------
create or replace function app.client_check_admin(p_admin_id uuid, p_org_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_admin public.members;
begin
  select m.* into v_admin from public.members m where m.id = p_admin_id and m.org_id = p_org_id;
  if v_admin.id is null then
    perform app.fail('NOT_FOUND', 'This person is not on the team.');
  end if;
  -- v3.0.1: an active Admin, or the Owner himself (owner 2026-11-30).
  if v_admin.role not in ('admin', 'owner') or v_admin.status <> 'active' then
    perform app.fail('VALIDATION', 'A client is run by an active Admin or the Owner.');
  end if;
end;
$$;

revoke all on function app.client_check_admin(uuid, uuid) from public, anon;
grant execute on function app.client_check_admin(uuid, uuid) to authenticated, service_role;

comment on function app.client_check_admin(uuid, uuid) is
  'NOT_FOUND unless the member exists in the org; VALIDATION unless they are an active Admin or the '
  'Owner (v3.0.1, owner 2026-11-30: the Owner may run a client himself). Shared by the clients insert '
  'guard, client_activate, client_reactivate and client_assign_admin; who may call those is '
  'clients.manage (the Owner), checked first.';

-- 2. The 08:00 alerts: a client the Owner runs is his own (Q9) ---------------------------------------
-- Re-created from its newest body (migration on_hold) with three edits, each marked "v3.0.1".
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
        v_sent := app.notify(array[v_group.recipient], 'reminder_item_overdue',
          case when v_group.n = 1 then format('Overdue: %s', v_group.title)
               else format('%s client items overdue', v_group.n) end,
          case when v_group.n = 1
               then format('%s · %s. Planned for %s.', v_group.project, v_group.client, app.notify_date(v_group.planned))
               else app.client_work_alert_lines(v_group.lines) || '.' end,
          case when v_group.projects = 1 then v_group.link else app.client_items_overdue_link() end,
          case when v_group.projects = 1 then 'projects' end,
          case when v_group.projects = 1 then v_group.project_id end,
          jsonb_build_object('items', v_group.n), null);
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
        v_sent := app.notify(array[v_owner], 'escalation_item_overdue',
          case when v_group.n = 1 then format('%s has a client item overdue', v_group.admin_name)
               else format('%s has %s client items overdue', v_group.admin_name, v_group.n) end,
          app.client_work_alert_lines(v_group.lines)
            || format('. Still not done %s h after %s was told.', v_org.hours, v_group.admin_name),
          app.client_items_overdue_link(), null, null,
          jsonb_build_object('items', v_group.n, 'admin_id', v_group.admin_id), null, 1);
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
  end loop;
  return v_count;
end;
$$;

revoke all on function app.client_work_alerts(timestamptz) from public, anon, authenticated;
grant execute on function app.client_work_alerts(timestamptz) to service_role;

comment on function app.client_work_alerts(timestamptz) is
  'Kickoff 7 amendment C E1-E3 with the Q8-Q11 answers and the timing answers Q12-Q13 (WORKFLOWS §5.4 '
  'item 21, §8, §9), as described by migration client_work_morning_window, with held projects left out '
  '(migration on_hold). v3.0.1 (owner 2026-11-30): a client the Owner runs himself (admin_id = the '
  'Owner) follows the no-Admin rule (Q9): the cycle_generated notice, the E1 reminder_item_overdue and '
  'E2''s items_to_decide reach him as its Admin, never an escalation_item_overdue or '
  'escalation_cycle_undecided about himself, and E3 sends him reminder_delivery_missed (no Admin named) '
  'instead of escalation_delivery_missed.';

-- 3. The unfinished-items prompt's recipient: unchanged code, the Owner for a client he runs --------
comment on function app.cycle_close_prompt_recipient(public.clients) is
  'Internal (7.2, issue #56 Q2 answered 2026-10-08): who gets the unfinished-items prompt for a '
  'client''s cycles: the client''s current admin_id (null: nobody). That is an Admin, or since v3.0.1 '
  '(owner 2026-11-30) the Owner for a client he runs himself; the Owner gets none for a client an '
  'Admin runs.';
