-- v3.1 "One truth" (advisor 30 Nov 2026, on the owner-approved spec §B): the morning message keeps the
-- accountability fact the Owner's E1 escalation carried. Each "who is behind" row gains `escalated` (overdue
-- deliverables still not done after their Admin was told and the escalate threshold passed), `told_at` and
-- `told_days`: "Ravi: 3 overdue · 1 escalated (told 2 days ago)", the rows with an escalation first, the oldest
-- told first. The functions are re-created with the same signatures (from 20261130140000_v31_one_truth.sql).
-- Expand-only; append-only: never edit once applied.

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
    where o.admin_id is not null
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

comment on function app.morning_message_payload(uuid, timestamptz) is
  'v3.1 (spec §B): the Owner''s 08:00 IST morning message, built only from the shared definitions: '
  'decisions (app.decisions_waiting), behind (per client Admin with deliverables overdue: overdue, escalated, '
  'told_at, told_days; name null = the Owner''s own clients, never escalated), tasks_overdue, yesterday_line, '
  'held_back, unreachable. version 2. security invoker.';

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
  select string_agg(case when x ->> 'admin_id' is null then 'No Admin (yours)' else coalesce(x ->> 'name', 'An Admin') end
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
