-- v3.10 "Where work is stuck" (Reports redesign, locked 3 Dec 2026; advisor approval 7 Dec 2026):
-- Waiting by age and Open work by stage, in one read. Every open deliverable that waits at a stage
-- now, counted per stage and by how long it has waited there:
--   b_lt1   under 1 day          b_1_2   1 to under 2 days      b_2_3   2 to 3 days
--   b_3_5   over 3, under 5 days  b_ge5   5 days or more
-- The scan is report_landing_work's, unchanged: open deliverables of open, unheld projects; the
-- wait at the next unticked stage (stage order as report_stage_durations) since the tick before it,
-- else the cycle's start, else the deliverable's creation. Stuck = more than 3 days (the live rule,
-- owner 3 Dec 2026: "Keep more than 3"); 5 days or more is red, as the landing rounds it (one
-- decimal). So Σ(b_3_5 + b_ge5) is the landing's "stuck over 3 days" (below its 200 cap) and Σ b_ge5
-- its red. report_work_stuck_count is left as it is (expand-only).
-- reports.all only (app.report_window first). SECURITY DEFINER on the report_admin_facts_v2 terms:
-- RLS is bypassed, so every read is filtered by the caller's organization explicitly; search_path
-- empty; authenticated only. Counts and stage names; never money.

create function public.report_work_waiting()
returns table (
  stage_name text,
  open integer,
  b_lt1 integer,
  b_1_2 integer,
  b_2_3 integer,
  b_3_5 integer,
  b_ge5 integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := app.today_ist();
  -- The guard first (reports.all): RLS is bypassed below, so every read is filtered by the
  -- caller's organization explicitly.
  v_window tstzrange := app.report_window(v_today, v_today);
  v_org uuid := app.current_org_id();
  v_now timestamptz := now();
begin
  return query
  with open_items as (
    select i.id, i.created_at, cy.period_start
    from public.project_items i
    join public.projects p on p.id = i.project_id
    left join public.project_cycles cy on cy.id = i.cycle_id
    where i.org_id = v_org and p.org_id = v_org
      and i.state = 'open'
      and p.state in ('open', 'in_progress')
      and p.held_at is null
  ),
  ordered as (
    select s.item_id, s.name, s.done_at,
      row_number() over w as rank,
      max(s.done_at) over (w rows between unbounded preceding and 1 preceding) as previous_tick
    from public.project_item_stage_list s
    join open_items o on o.id = s.item_id
    where s.org_id = v_org and s.archived_at is null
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
    select n.name,
      extract(epoch from v_now - coalesce(
        n.previous_tick, app.ist_day_start(o.period_start), o.created_at
      )) / 86400 as days
    from next_stage n
    join open_items o on o.id = n.item_id
  )
  select min(w.name),
    count(*)::integer,
    count(*) filter (where w.days < 1)::integer,
    count(*) filter (where w.days >= 1 and w.days < 2)::integer,
    count(*) filter (where w.days >= 2 and w.days <= 3)::integer,
    count(*) filter (where w.days > 3 and round(w.days::numeric, 1) < 5)::integer,
    count(*) filter (where w.days > 3 and round(w.days::numeric, 1) >= 5)::integer
  from waiting w
  group by lower(w.name)
  order by count(*) desc, lower(w.name);
end;
$$;

comment on function public.report_work_waiting() is
  'v3.10 Where work is stuck: every open deliverable waiting at a stage now (report_landing_work''s '
  'scan), one row per stage with its count and five age buckets (<1, 1-<2, 2-3, >3-<5, >=5 days; '
  '>=5 as the landing rounds it). reports.all only (app.report_window, first); security definer, '
  'every read filtered by the caller''s organization. Counts only, never money.';

revoke all on function public.report_work_waiting() from public, anon, service_role;
grant execute on function public.report_work_waiting() to authenticated;
