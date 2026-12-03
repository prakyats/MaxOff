-- v3.4, the Reports brief's stuck line (advisor, 3 Dec 2026; same-machine A/B on the measure seed):
-- the brief read report_work_stuck only for how many deliverables are stuck, and paid for its
-- 'stage' half (report_stage_durations, 22–35 ms and ~110 rows even for one day) on every load of
-- /reports (+73 ms last byte). report_work_stuck_count() is the 'stuck' half alone, counted: total
-- (the same rows report_work_stuck returns as kind 'stuck', so at most 200, oldest first) and red
-- (those waiting 5 days or more on the rounded days the report shows, its red tone). Beside the
-- old function (expand-only); the brief calls this one, Where work is stuck keeps its own.
-- reports.all only (app.report_window first), security invoker like its sibling.

create function public.report_work_stuck_count()
returns table (total integer, red integer)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_today date := app.today_ist();
  v_window tstzrange := app.report_window(v_today, v_today);
  v_now timestamptz := now();
begin
  return query
  with open_items as (
    select i.id, i.created_at, cy.period_start
    from public.project_items i
    join public.projects p on p.id = i.project_id
    left join public.project_cycles cy on cy.id = i.cycle_id
    where i.state = 'open'
      and p.state in ('open', 'in_progress')
      and p.held_at is null
  ),
  ordered as (
    select s.item_id, s.done_at,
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
    select distinct on (o.item_id) o.item_id, o.previous_tick
    from ordered o
    where o.done_at is null
    order by o.item_id, o.rank
  ),
  waiting as (
    select o.id as item_id,
      extract(epoch from v_now - coalesce(
        n.previous_tick, app.ist_day_start(o.period_start), o.created_at
      )) / 86400 as days
    from next_stage n
    join open_items o on o.id = n.item_id
  ),
  stuck as (
    select w.days
    from waiting w
    where w.days > 3
    order by w.days desc, w.item_id
    limit 200
  )
  select count(*)::integer, (count(*) filter (where round(s.days::numeric, 1) >= 5))::integer
  from stuck s;
end;
$$;

comment on function public.report_work_stuck_count() is
  'v3.4 the Reports brief: report_work_stuck''s ''stuck'' rows counted, without the stage half: '
  'total (at most 200, as report_work_stuck) and red (waiting 5 days or more, rounded as the report '
  'shows). reports.all only (app.report_window, first); security invoker.';

revoke all on function public.report_work_stuck_count() from public, anon, service_role;
grant execute on function public.report_work_stuck_count() to authenticated;
