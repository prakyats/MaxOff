-- v7.5: alerts follow what a person may see now (PERMISSIONS §2 "Notifications", WORKFLOWS §9).
--
-- 1. app.notify: an alert about a task is written only for somebody who can open the task when it is
--    written (app.task_visible_to), whichever function or job sends it. An alert that names no task ("You
--    were taken off a task") is not affected.
-- 2. Own rows (alerts, push subscriptions, the walkthrough) are read by an active member through
--    app.current_member(), as in every other table, which works the caller out once a query.
--
-- app.notify is re-created with the same signature and grants, and only that condition is new (its comment
-- says it); the policies are altered in place. Expand-only: no table or column changes, and the running Worker reads as before.
-- pgTAP 203.

CREATE OR REPLACE FUNCTION app.notify(p_recipients uuid[], p_kind text, p_title text, p_body text DEFAULT NULL::text, p_link text DEFAULT NULL::text, p_entity text DEFAULT NULL::text, p_entity_id uuid DEFAULT NULL::uuid, p_payload jsonb DEFAULT '{}'::jsonb, p_actor uuid DEFAULT auth.uid(), p_escalation_level integer DEFAULT 0)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_target record;
  v_seen uuid[] := '{}';
  v_count integer := 0;
  v_id uuid;
  v_title text;
  v_payload jsonb;
  v_no_email boolean;
begin
  if p_kind is null or not exists (select 1 from public.notification_kinds k where k.kind = p_kind) then
    perform app.fail('VALIDATION', format('"%s" is not a notification kind.', coalesce(p_kind, '')));
  end if;
  if nullif(btrim(coalesce(p_title, '')), '') is null then
    perform app.fail('VALIDATION', 'A notification needs a title.');
  end if;

  -- v1.9 W3 (6b.9, kickoff 6b decision 6): an approved attendance day, leave (comp leave included) or
  -- expense claim is never emailed. The decision is the one this transaction audited on the record:
  -- 'approved' (rejected, corrected, cancelled, changed and paid keep the actionable fallback).
  v_no_email := coalesce((p_kind in ('attendance_decided', 'leave_decided', 'expense_decided')
                 and p_entity_id is not null
                 and exists (select 1 from public.activity_log a
                             where a.entity = p_entity and a.entity_id = p_entity_id
                               and a.at = now() and a.action = 'approved'))
    -- The owner's answer (2026-10-22, #89): good news is never emailed either: a standalone comp
    -- leave grant, comp leave granted from an extra work note, an expense claim marked paid. A
    -- declined extra work note (no comp leave) and a revoked grant keep the fallback.
    or p_kind = 'comp_leave_granted'
    or (p_kind = 'extra_work_decided' and coalesce(p_payload, '{}'::jsonb) ->> 'decision' = 'grant')
    or (p_kind = 'expense_decided' and coalesce(p_payload, '{}'::jsonb) ->> 'decision' = 'paid'), false);

  -- Each named recipient in turn: an active member gets the row; a freelancer's row goes to their
  -- current coordinator, worded for them (ADR-0013 §4); anyone else (deactivated, invited, unknown)
  -- is dropped. The actor is never told (kickoff 5 decision 2), and a person reached twice (two
  -- roles, or two freelancers with one coordinator) gets one row.
  for v_target in
    select
      case when m.engagement = 'freelance' then app.coordinator_of(m.id) else m.id end as recipient_id,
      m.org_id,
      case when m.engagement = 'freelance' then m.id end as for_member_id,
      case when m.engagement = 'freelance' then m.full_name end as for_member_name
    from unnest(p_recipients) with ordinality as r(id, ord)
    join public.members m on m.id = r.id and m.status = 'active'
    order by r.ord
  loop
    if v_target.recipient_id is null or v_target.recipient_id = p_actor or v_target.recipient_id = any (v_seen) then
      continue;
    end if;
    if not exists (select 1 from public.members c where c.id = v_target.recipient_id and c.status = 'active') then
      continue;
    end if;
    -- v7.5: an alert about a task goes to somebody who can open it (5.1 review M1 asked this of a comment).
    if p_entity = 'tasks' and p_entity_id is not null
       and not app.task_visible_to(p_entity_id, v_target.recipient_id) then
      continue;
    end if;
    v_seen := array_append(v_seen, v_target.recipient_id);
    v_title := left(btrim(p_title), 200);
    v_payload := coalesce(p_payload, '{}'::jsonb);
    if v_target.for_member_id is not null then
      v_title := left(btrim(p_title) || ' · for ' || v_target.for_member_name, 200);
      v_payload := v_payload || jsonb_build_object('for_member_id', v_target.for_member_id);
    end if;
    insert into public.notifications (
      org_id, recipient_id, actor_id, kind, title, body, link, entity, entity_id, payload, escalation_level,
      no_email)
    values (
      v_target.org_id, v_target.recipient_id, p_actor, p_kind, v_title, left(p_body, 2000), p_link,
      p_entity, p_entity_id, v_payload, coalesce(p_escalation_level, 0), v_no_email)
    returning id into v_id;
    insert into public.notification_deliveries (notification_id, channel) values (v_id, 'push');
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$function$;
comment on function app.notify(uuid[], text, text, text, text, text, uuid, jsonb, uuid, integer) is
  '5.1, service_role only (called by the transition functions and jobs, ADR-0006): one notifications row per'
  ' remaining recipient plus a queued push delivery each. Drops the actor, duplicates and anyone not active;'
  ' a freelancer''s row goes to their current coordinator with " · for <name>" on the title and '
  'payload.for_member_id (ADR-0013 §4; nobody when they have none, or the coordinator is the actor). Email '
  'rows are the dispatcher''s (notification_kinds). Returns the number of rows written. Never pass money in '
  'the title, body, link or payload. v1.9 W3 (6b.9): no_email is set on an attendance_decided, leave_decided'
  ' or expense_decided row about a record this transaction audited ''approved'', on comp_leave_granted, on '
  'extra_work_decided with payload decision grant and on expense_decided with payload decision paid (owner '
  '2026-10-22): good news is never emailed. v7.5: a row about a task (entity tasks) is written only for '
  'somebody who can open that task then (app.task_visible_to).';

alter policy notifications_select on public.notifications
  using (recipient_id = (select m.id from app.current_member() m)
         and not (kind in (select k.kind from public.notification_kinds k where not k.in_app)));
alter policy notifications_update on public.notifications
  using (recipient_id = (select m.id from app.current_member() m))
  with check (recipient_id = (select m.id from app.current_member() m));

alter policy push_subscriptions_select on public.push_subscriptions
  using (member_id = (select m.id from app.current_member() m));
alter policy push_subscriptions_insert on public.push_subscriptions
  with check (member_id = (select m.id from app.current_member() m));
alter policy push_subscriptions_update on public.push_subscriptions
  using (member_id = (select m.id from app.current_member() m))
  with check (member_id = (select m.id from app.current_member() m));
alter policy push_subscriptions_delete on public.push_subscriptions
  using (member_id = (select m.id from app.current_member() m));

alter policy member_onboarding_select on public.member_onboarding
  using (member_id = (select m.id from app.current_member() m));
