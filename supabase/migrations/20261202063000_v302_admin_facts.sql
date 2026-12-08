-- v3.0.2, the By Admin card's facts row (owner approved the card on 1 Dec 2026): per Admin card,
-- for an IST period: Sent back (deliverables rejected in the period), Approves in (the median hours
-- from done to approved, for deliverables approved in the period) and the escalations open now with
-- when the oldest was told. "Yours" (clients the Owner runs, and clients with no Admin) is one card,
-- admin_id null, as in boardByAdmin. Counts and durations only, never money.
--
-- The escalation rule is the morning message's (20261130151500 app.morning_message_payload): an
-- overdue deliverable whose E1 notice to its Admin counts and whose escalate hours have passed since
-- (an hour's grace); never about a client the Owner runs himself. It reads
-- app.client_items_overdue_due, which only the service role may call, so this function is security
-- definer; app.report_window (reports.all) is its first statement, so only the Owner reads it, and
-- only his own organisation's rows.

create function public.report_admin_facts(p_from date, p_to date)
returns table (
  admin_id uuid,
  sent_back integer,
  approve_median_hours numeric,
  escalated integer,
  told_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_window tstzrange := app.report_window(p_from, p_to);
  v_org uuid := app.current_org_id();
  v_owner uuid;
  v_today date := app.today_ist();
  v_now timestamptz := now();
begin
  v_owner := app.org_owner_id(v_org);
  return query
  with cl as (
    select c.id,
      case when c.admin_id is null or c.admin_id = v_owner then null else c.admin_id end as card
    from public.clients c
    where c.org_id = v_org
  ),
  sent as (
    select cl.card, count(*)::integer as n
    from public.item_reviews r
    join public.project_items i on i.id = r.item_id
    join public.projects p on p.id = i.project_id
    join cl on cl.id = p.client_id
    where r.org_id = v_org and r.decision = 'rejected' and r.at <@ v_window
    group by cl.card
  ),
  approved as (
    select cl.card,
      round((percentile_cont(0.5) within group (
        order by extract(epoch from (i.approved_at - i.done_at)) / 3600.0))::numeric, 1) as hours
    from public.project_items i
    join public.projects p on p.id = i.project_id
    join cl on cl.id = p.client_id
    where i.org_id = v_org and i.state = 'approved' and i.approved_at <@ v_window
      and i.done_at is not null and i.approved_at >= i.done_at
    group by cl.card
  ),
  od as (
    select o.id, o.admin_id, o.planned_date, o.basis,
      (select max(a.sent_at) from public.client_work_alerts a
       where a.kind = 'item_overdue' and a.entity_id = o.id and a.armed_for = o.planned_date
         and a.sent_at >= o.basis and coalesce(a.recipient_id, o.admin_id) = o.admin_id) as told
    from app.client_items_overdue_due(v_org, v_today) o
    where o.admin_id is not null and o.admin_id is distinct from v_owner
  ),
  esc as (
    select od.admin_id as card, count(*)::integer as n, min(od.told) as told_at
    from od cross join public.org_settings st
    where st.org_id = v_org and od.told is not null
      and v_now >= od.told + make_interval(hours => st.item_overdue_escalate_hours) - interval '1 hour'
    group by od.admin_id
  ),
  cards as (select distinct cl.card from cl)
  select k.card, coalesce(s.n, 0), a.hours, coalesce(e.n, 0), e.told_at
  from cards k
  left join sent s on s.card is not distinct from k.card
  left join approved a on a.card is not distinct from k.card
  left join esc e on e.card is not distinct from k.card
  where s.n is not null or a.hours is not null or e.n is not null
  order by k.card nulls last;
end;
$$;

comment on function public.report_admin_facts(date, date) is
  'v3.0.2 (owner 1 Dec 2026, the By Admin card''s facts row): per Admin card (null: Yours, the clients '
  'the Owner runs and those with no Admin) for an IST period: sent_back (deliverables rejected in it), '
  'approve_median_hours (done to approved, approved in it), escalated (open escalations now, the '
  'morning message''s rule) and told_at (when the oldest was told). reports.all only '
  '(app.report_window, first); security definer for app.client_items_overdue_due; own org only.';

revoke all on function public.report_admin_facts(date, date) from public, anon, service_role;
grant execute on function public.report_admin_facts(date, date) to authenticated;
