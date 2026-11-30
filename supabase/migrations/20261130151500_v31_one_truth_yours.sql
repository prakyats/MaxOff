-- v3.1 "One truth" on top of v3.0.1 "The Owner as a client's assignee" (advisor 30 Nov 2026; both releases ship
-- back to back). Migrations run in timestamp order, so without this one v3.0.1's app.client_work_alerts
-- (20261130134139, before v3.1's 20261130140000) would be overwritten by v3.1's, and v3.1's
-- app.eod_report_payload (v2) would be overwritten by v3.0.1's (20261130140244). This migration, after both,
-- re-creates each with BOTH behaviours, and makes the shared definitions agree on "Yours" (the Owner's own
-- clients: run by him or with no Admin, one group, admin_id null):
--   app.client_work_alerts       v3.0.1's body + v3.1's two edits (the Owner's E1 reminder and E1 escalation
--                                recorded, not sent: the morning message carries them);
--   app.eod_report_payload       v3.1's v2 + v3.0.1's attribution (a client the Owner ran is "Yours"), the
--                                overdue-now group included;
--   app.deliverables_by_admin    an Owner-run client counts under "Yours" (admin_id null);
--   app.morning_message_payload  its escalated count skips Owner-run clients (never escalated about himself);
--   app.morning_message_text     "Yours" for the Owner's own clients (was "No Admin (yours)").
-- Same signatures and grants. Expand-only; append-only: never edit once applied.

-- (a) from 20261130134139_owner_client_assignee.sql, with v3.1's edits (from 20261130140000_v31_one_truth.sql)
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
  end loop;
  return v_count;
end;
$$;

-- (b) from 20261130140000_v31_one_truth.sql (v2), with v3.0.1's "Yours" attribution (20261130140244)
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
    -- v3.0.1: a client the Owner ran then (or runs now, for overdue-now) is his own: "Yours" (admin_id null).
    select ev.*, nullif(case when ev.grp = 'overdue'
      then (select cl.admin_id from public.clients cl where cl.id = ev.client_id)
      else (
      select s.admin_id from public.client_admin_assignments s
      where s.client_id = ev.client_id and s.from_at <= ev.at and (s.to_at is null or s.to_at > ev.at)
      order by s.from_at desc limit 1) end, v_owner) as admin_id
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
revoke all on function app.eod_report_payload(uuid, date, timestamptz) from public, anon, authenticated;
grant execute on function app.eod_report_payload(uuid, date, timestamptz) to service_role;

-- (c) from 20261130140000_v31_one_truth.sql
create or replace function app.deliverables_by_admin(p_org uuid, p_today date)
returns table (admin_id uuid, name text, overdue integer, on_track integer, on_hold integer,
               due_next_3_days integer, done_today integer, status text)
language sql
stable
security invoker
set search_path = ''
as $$
  with x as (
    -- v3.0.1: a client the Owner runs is his own: "Yours" (admin_id null) with those with no Admin.
    select nullif(c.admin_id, app.org_owner_id(p_org)) as admin_id,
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

-- (d) from 20261130140505_v31_morning_escalated.sql
create or replace function app.morning_message_payload(p_org uuid, p_now timestamptz)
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
  -- Escalated (advisor 30 Nov, the accountability fact the Owner's E1 escalation carried): an overdue
  -- deliverable whose notice to its Admin counts (E1's own rule: item_overdue for this planned date, sent at
  -- or after its basis, to this Admin) and whose escalate_hours have passed since (an hour's grace, as E1).
  -- Read from the notices, never from the escalation row, so the 08:00 message and the 08:00 alerts run
  -- agree whichever goes first. told_at = when the oldest escalated one was told. Rows with an escalation
  -- first, the oldest told first; then by overdue. Never for the Owner's own clients (no escalation, Q9).
  with od as (
    select o.id, o.admin_id, o.planned_date, o.basis,
      (select max(a.sent_at) from public.client_work_alerts a
       where a.kind = 'item_overdue' and a.entity_id = o.id and a.armed_for = o.planned_date
         and a.sent_at >= o.basis and coalesce(a.recipient_id, o.admin_id) = o.admin_id) as told
    from app.client_items_overdue_due(p_org, v_today) o
    -- v3.0.1: never an escalation about a client the Owner runs himself (nor one with no Admin).
    where o.admin_id is not null and o.admin_id is distinct from app.org_owner_id(p_org)
  ),
  esc as (
    select od.admin_id, count(*)::integer as escalated, min(od.told) as told_at
    from od cross join public.org_settings st
    where st.org_id = p_org and od.told is not null
      and p_now >= od.told + make_interval(hours => st.item_overdue_escalate_hours) - interval '1 hour'
    group by od.admin_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'admin_id', b.admin_id, 'name', b.name, 'overdue', b.overdue,
      'escalated', coalesce(e.escalated, 0), 'told_at', e.told_at,
      'told_days', case when e.told_at is not null then v_today - app.to_ist_date(e.told_at) end)
    order by e.told_at nulls last, b.overdue desc, b.name nulls last, b.admin_id), '[]'::jsonb)
  into v_behind
  from app.deliverables_by_admin(p_org, v_today) b
  left join esc e on e.admin_id = b.admin_id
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

-- (e) from 20261130140505_v31_morning_escalated.sql: "Yours"
create or replace function app.morning_message_text(p jsonb)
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
  select string_agg(case when x ->> 'admin_id' is null then 'Yours' else coalesce(x ->> 'name', 'An Admin') end
                    || ': ' || (x ->> 'overdue') || ' overdue'
                    || case when coalesce((x ->> 'escalated')::integer, 0) > 0
                            then ' · ' || (x ->> 'escalated') || ' escalated (told '
                                 || case (x ->> 'told_days')::integer when 0 then 'today' when 1 then 'yesterday'
                                         else (x ->> 'told_days') || ' days ago' end || ')'
                            else '' end, ' · ')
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
