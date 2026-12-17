-- v3.3 "Where work is stuck" (owner 1–2 Dec 2026; docs/handoff/phase-v33-stuck.md; DATA-MODEL §9x):
-- Reports → Stage durations becomes "Where work is stuck". The page reads one function,
-- report_work_stuck(p_from, p_to), whose rows are of two kinds:
--
--   'stuck'  open deliverables now (item open, project open or in progress and not held) whose next
--            unticked stage (stage order, archived stages left out) has waited more than 3 days
--            since the latest earlier tick on the deliverable, else since its cycle's start (IST),
--            else since its creation; oldest first, at most 200. With the client, the project, the
--            cycle (for the deliverable's link), the stage, the client's Admin now and the days.
--            Not tied to the period: it is "now".
--   'stage'  the period's stage durations, exactly report_stage_durations(p_from, p_to)'s rows
--            (overall with project_id null, then per project); the page picks the slowest steps,
--            the folded lines and one row per project from them.
--
-- Existing ticks only (project_item_stage_list.done_at): no table, column or index is added. Security
-- invoker (every row policy still decides), stable, empty search_path; reports.all only through
-- app.report_window (an Admin, Crew and a freelancer get FORBIDDEN, the period guard as its siblings).
-- No money table and no activity_log is read. A new function only (expand-only).

create function public.report_work_stuck(p_from date, p_to date)
returns table (
  kind text,
  project_id uuid,
  project_name text,
  client_id uuid,
  client_name text,
  stage_key text,
  stage_name text,
  ticks integer,
  median_days numeric,
  longest_days numeric,
  item_id uuid,
  cycle_id uuid,
  item_title text,
  admin_id uuid,
  admin_name text,
  waiting_days numeric
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_window tstzrange := app.report_window(p_from, p_to);
  v_now timestamptz := now();
begin
  return query
  with open_items as (
    select i.id, i.project_id, i.cycle_id, i.title, i.created_at, p.name as project_name,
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
        n.previous_tick, app.ist_day_start(o.period_start), o.created_at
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
$$;

comment on function public.report_work_stuck(date, date) is
  'v3.3 Where work is stuck: kind ''stuck'' rows are open deliverables now (project working and not '
  'held) whose next unticked stage has waited more than 3 days since the latest earlier tick, else '
  'the cycle''s start (IST), else the creation; oldest first, at most 200, with client, project, '
  'cycle, stage, the client''s Admin and waiting_days. kind ''stage'' rows are '
  'report_stage_durations(p_from, p_to). reports.all only; security invoker.';

revoke all on function public.report_work_stuck(date, date) from public, anon;
grant execute on function public.report_work_stuck(date, date) to authenticated, service_role;
