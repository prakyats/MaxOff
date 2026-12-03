-- v3.7 "Reports landing, final" (owner-approved 3 Dec 2026; advisor answers 3 Dec): the Tasks card.
-- Staff tasks only (never client work), employees only: a task counts when its primary owner's
-- engagement is permanent (freelancers stay on People). One row for the IST month of p_month:
--   due             tasks due this month: due_at in the month (IST), not cancelled, not archived,
--                   not on hold (held work sits apart, as on the Work card)
--   due_done        of those, completed
--   completed_late  owned_completed − on_time: tasks completed this month, the primary owner an
--                   active assignee, whose first hand-in came after due_at (or never came)
--   on_time, owned_completed            report_people's on time, summed: tasks completed this
--                   month with the primary owner an active assignee, of those handed in first on or
--                   before due_at
--   prev_on_time, prev_owned_completed  the same for the month before AT THE SAME POINT: up to the
--                   same working day of that month as today is of this one (the locked design:
--                   "Nov, same point: 84%"); a month that has ended compares with the whole month
--                   before
--   revision_loops  send-backs on the tasks completed this month (report_people's revision loops,
--                   once per task)
--   open_top        the two active employees with the most open tasks (report_people's open now:
--                   open states, not archived, active assignee), most first, ties by name, only
--                   above zero: [{member_id, full_name, open}]
-- Counted once per TASK, for its primary owner, employees only (the measurement review, 3 Dec).
-- reports.all only (app.report_window first, both months). SECURITY DEFINER (advisor 3 Dec, on
-- the report_admin_facts_v2 terms; 190 ms as invoker against 9 ms, the row policies of the child
-- tables): RLS is bypassed, so every read is filtered by the caller's organization explicitly
-- (tasks by org; their submissions, reviews and assignees by those tasks' ids); search_path empty;
-- authenticated only; counts and full names only, never a title or money.

create function public.report_tasks_month(p_month date)
returns table (
  due integer,
  due_done integer,
  completed_late integer,
  on_time integer,
  owned_completed integer,
  prev_on_time integer,
  prev_owned_completed integer,
  revision_loops integer,
  open_top jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_from date := date_trunc('month', p_month)::date;
  v_to date := (date_trunc('month', p_month) + interval '1 month - 1 day')::date;
  v_prev_from date := (date_trunc('month', p_month) - interval '1 month')::date;
  -- The guard first: reports.all, both periods bounded.
  v_window tstzrange := app.report_window(v_from, v_to);
  v_prev tstzrange := app.report_window(v_prev_from, v_from - 1);
  v_org uuid := app.current_org_id();
  v_today date := app.today_ist();
  v_point integer;
  v_prev_cut date := v_from - 1;
begin
  -- The same point last month: today's working-day number in this month, then that working day of
  -- the month before (or its last day, when it has fewer). A month that has ended: the whole month.
  if v_today between v_from and v_to then
    select count(*) into v_point
    from generate_series(v_from, v_today, interval '1 day') g(d)
    where app.is_working_day(g.d::date) is not false;
    select coalesce(min(x.d), v_from - 1) into v_prev_cut
    from (
      select g.d::date as d
      from generate_series(v_prev_from, v_from - 1, interval '1 day') g(d)
      where app.is_working_day(g.d::date) is not false
      order by g.d
      offset greatest(v_point - 1, 0) limit 1
    ) x;
  end if;
  return query
  with employees as materialized (
    select m.id, m.full_name, m.status
    from public.members m
    where m.org_id = v_org and m.engagement = 'permanent' and m.role <> 'owner'
  ),
  due_tasks as (
    select t.state
    from public.tasks t
    join employees e on e.id = t.primary_owner_id
    where t.org_id = v_org and t.state <> 'cancelled' and t.archived_at is null
      and t.held_at is null
      -- The month's IST bounds as instants: the index decides, not a date per row (A/B 3 Dec:
      -- app.to_ist_date on every task under its policy cost ~470 ms on the measure seeds).
      and t.due_at >= app.ist_day_start(v_from) and t.due_at < app.ist_day_start(v_to + 1)
  ),
  -- Completed this month or the month before, with the primary owner's first hand-in.
  done as materialized (
    select t.id, t.due_at, t.completed_at <@ v_window as this_month,
      (select s.at from public.task_submissions s where s.task_id = t.id
        order by s.version limit 1) as first_hand_in,
      exists (select 1 from public.task_assignees a where a.task_id = t.id
        and a.member_id = t.primary_owner_id and a.removed_at is null) as owner_assigned,
      (select count(*) from public.task_reviews r
        where r.task_id = t.id and r.decision = 'rejected')::integer as sent_back
    from public.tasks t
    join employees e on e.id = t.primary_owner_id
    where t.org_id = v_org and t.state = 'completed'
      and t.completed_at >= lower(v_prev) and t.completed_at < upper(v_window)
      -- Last month only up to the same point.
      and (t.completed_at >= lower(v_window) or t.completed_at < app.ist_day_start(v_prev_cut + 1))
  ),
  open_tasks as materialized (
    select t.id
    from public.tasks t
    where t.org_id = v_org and t.archived_at is null
      and t.state in ('todo', 'in_progress', 'submitted', 'admin_approved', 'changes_requested')
  ),
  open_work as (
    select a.member_id, count(*)::integer as open_now
    from open_tasks t
    cross join unnest((
      select array_agg(x.member_id) from public.task_assignees x
      where x.task_id = t.id and x.removed_at is null
    )) as a(member_id)
    group by a.member_id
  ),
  top as (
    select e.id, e.full_name, w.open_now
    from open_work w
    join employees e on e.id = w.member_id and e.status = 'active'
    where w.open_now > 0
    order by w.open_now desc, lower(e.full_name), e.id
    limit 2
  )
  select
    (select count(*) from due_tasks)::integer,
    (select count(*) filter (where d.state = 'completed') from due_tasks d)::integer,
    (select count(*) from done d
      where d.this_month and d.owner_assigned
        and not coalesce(d.first_hand_in <= d.due_at, false))::integer,
    (select count(*) from done d
      where d.this_month and d.owner_assigned and d.first_hand_in <= d.due_at)::integer,
    (select count(*) from done d where d.this_month and d.owner_assigned)::integer,
    (select count(*) from done d
      where not d.this_month and d.owner_assigned and d.first_hand_in <= d.due_at)::integer,
    (select count(*) from done d where not d.this_month and d.owner_assigned)::integer,
    (select coalesce(sum(d.sent_back), 0) from done d where d.this_month)::integer,
    coalesce((select jsonb_agg(jsonb_build_object(
        'member_id', x.id, 'full_name', x.full_name, 'open', x.open_now)
        order by x.open_now desc, lower(x.full_name), x.id) from top x), '[]'::jsonb);
end;
$$;

comment on function public.report_tasks_month(date) is
  'v3.7 the Reports landing''s Tasks card: staff tasks whose primary owner is an employee '
  '(permanent), counted once per task, for p_month''s IST month: due (due_at in the month, not '
  'cancelled, archived or on hold), due_done, completed_late (owned completed − on time), on time / '
  'owned completed this month '
  'and last month at the same working day (report_people''s), revision loops (once per task), and the '
  'two employees with the most open tasks. reports.all only (app.report_window, first); security '
  'definer, every read filtered by the caller''s organization; counts and full names only.';

revoke all on function public.report_tasks_month(date) from public, anon, service_role;
grant execute on function public.report_tasks_month(date) to authenticated;
