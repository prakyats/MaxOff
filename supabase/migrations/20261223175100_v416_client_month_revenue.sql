-- v4.16 The calm Clients (owner 23 Dec 2026: "one money line on a client, hidden until Show"; ADR-0007). The
-- Owner's one client's month:
--   * revenue_client_month_read(client_id): this IST month's lines of one client, in the shape of
--     revenue_month_read (its cycles and one-time projects), so the app adds them up with the Revenue page's
--     own code and the line always says what the page says for that client. Only that client's cycles are
--     valued (app.revenue_cycles over their ids). Asked for when the Owner taps Show, never with the page.
--   * Refused to anyone without finance.view (the Owner alone holds it), the client's Admin included; security
--     invoker, so the money tables' own rules stand behind it. A client that does not exist is NOT_FOUND.
-- Expand-only: one new function; nothing else changes.

create function public.revenue_client_month_read(client_id uuid)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_month date := app.month_start(app.today_ist());
  v_cycles uuid[];
begin
  if not (select app.has_permission('finance.view')) then
    perform app.fail('FORBIDDEN', 'Only the Owner sees revenue.');
  end if;
  if not exists (select 1 from public.clients cl where cl.id = revenue_client_month_read.client_id) then
    perform app.fail('NOT_FOUND', 'This client was not found.');
  end if;
  -- The client's retainer cycles of the month, found first so only they are valued. Never null: a null
  -- list would mean every cycle.
  select coalesce(array_agg(c.id), '{}'::uuid[]) into v_cycles
  from public.project_cycles c
  join public.projects p on p.id = c.project_id and p.recurrence <> 'one_time'
  where p.client_id = revenue_client_month_read.client_id
    and c.period_start >= v_month and c.period_start < (v_month + interval '1 month')::date;
  return jsonb_build_object(
    'month', v_month,
    'this_month', v_month,
    'cycles', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'client_id', c.client_id, 'client_name', cl.name, 'project_id', c.project_id, 'project_name', p.name,
        'cycle_id', c.cycle_id, 'label', c.label, 'category', c.billing_category, 'amount', c.amount,
        'potential', c.potential, 'achieved', c.achieved, 'achieved_calculated', c.achieved_calculated,
        'closed_not_achieved', c.closed_not_achieved, 'remaining', c.remaining,
        'added_value', c.added_value, 'added_count', c.added_count, 'not_priced_count', c.not_priced_count,
        'plan_count', c.plan_count, 'done_count', c.done_count, 'held', c.held,
        'billing_status', c.billing_status, 'billed_on', c.billed_on, 'adjusted', c.override_id is not null)
        order by cl.name, p.name, c.period_start), '[]'::jsonb)
      from app.revenue_cycles(v_cycles) c
      join public.projects p on p.id = c.project_id
      join public.clients cl on cl.id = c.client_id
      ),
    'projects', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'client_id', l.client_id, 'client_name', cl.name, 'project_id', l.project_id, 'project_name', l.name,
        'category', l.billing_category, 'state', l.state, 'delivery_date', l.delivery_date,
        'amount', l.amount, 'potential', l.potential, 'achieved', l.achieved,
        'achieved_calculated', l.achieved_calculated, 'closed_not_achieved', l.closed_not_achieved,
        'was_due', l.was_due, 'ready_to_complete', l.ready_to_complete, 'held', l.held,
        'advances_kept', l.advances_kept, 'cycle_id', l.cycle_id,
        'billing_status', l.billing_status, 'billed_on', l.billed_on, 'adjusted', l.override_id is not null)
        order by cl.name, l.name), '[]'::jsonb)
      from public.revenue_project_lines_v l
      join public.clients cl on cl.id = l.client_id
      where l.client_id = revenue_client_month_read.client_id and l.month = v_month));
end;
$$;

revoke all on function public.revenue_client_month_read(uuid) from public, anon;
grant execute on function public.revenue_client_month_read(uuid) to authenticated, service_role;
comment on function public.revenue_client_month_read(uuid) is
  'v4.16 (owner 23 Dec 2026): one client''s lines of this IST month, in revenue_month_read''s shape, for the '
  'Owner''s hidden money line on that client, read when he taps Show. finance.view, else FORBIDDEN; an '
  'unknown client is NOT_FOUND. Security invoker.';
