-- The calm Alerts (owner 23 Dec 2026): what still waits for the reader carries the hourglass, the Owner's
-- and Admins' lines use first names, and one person's alerts of one kind on one day share a line, whose
-- number is only said as far as it is known. All of it comes with the alerts' own read, never a second one.
--
-- public.notifications_inbox_page() is re-created from 20261022120432_v5_alerts_keyset_actor with five
-- columns more, the last ones; its entries, order, cursor, limit, grants and security invoker are the same:
--   - waiting: the line holds a request the reader still has to decide. A line about one record looks at
--     the kinds of all its alerts (a comment written after a hand-in does not hide that the task waits):
--       leave_requested        the request is still submitted
--       early_leave_requested  still waiting
--       extra_work_submitted   the note is still submitted
--       expense_submitted      the claim is still submitted (its state alone; never an amount)
--       task_request_created   the suggestion is still pending
--       task_submitted, task_admin_approved, approval_reminder about one task
--                              handed in to this Admin, or on to the Owner
--       absent_proposed        a day that very run proposed is still not decided (the job writes the days'
--                              events and the alert in one transaction, so both carry the same moment)
--     Each is read under the reader's own row policies: a record they may no longer read is not waiting for
--     them. Any other kind is false, so the Crew's alerts always are.
--   - record: the id of what the entry is about (null without one), so a task handed in twice is one task.
--   - more: an older entry of the same kind, by the same person, on the same IST day comes after this one,
--     on this page or a later one (under the same filter). A line over them says "11+" while they are to come.
--   - one_actor: every alert the entry stands for was caused by the same person (or all by none), so "Asha added
--     8 deliverables" is only said when all eight are Asha's.
--   - roster: the full names of the reader's active team, for nameShortener ("Ravi", or "Ravi K" when two
--     share a name). On the first row only, and only for whoever has team.view (the Owner and Admins);
--     null on every other row and for the Crew, whose alerts keep their whole text.
--
-- A function's result columns cannot grow in place, so it is dropped first (nothing depends on it; same
-- name, same arguments), as session_bundle was in 20261102144808. Expand-only for the app: the released
-- app reads the columns it knows by name, and the new ones are last. No table or data touched. Append-only.

drop function public.notifications_inbox_page(boolean, timestamptz, uuid, integer);

create function public.notifications_inbox_page(
  p_unread_only boolean,
  p_before_at timestamptz,
  p_before_id uuid,
  p_limit integer
)
returns table (
  id uuid,
  kind text,
  title text,
  body text,
  link text,
  created_at timestamptz,
  run_size integer,
  run_kinds text[],
  run_unread uuid[],
  actor_id uuid,
  actor_name text,
  actor_avatar_file_id uuid,
  waiting boolean,
  record uuid,
  more boolean,
  one_actor boolean,
  roster text[]
)
language sql
stable
security invoker
set search_path = ''
as $$
  -- How far back this page can need: the start of the day of the first entry after it. Read first, newest
  -- first along the reader's own index, and stopped there, so a long history costs a page nothing.
  with floor as materialized (
    select case when count(*) > least(greatest(coalesce(p_limit, 20), 1), 51)
             then app.ist_day_start(min(f.day)) else '-infinity'::timestamptz end as at
    from (
      select k.day
      from (
        select m.id, m.day, m.created_at,
          m.entity is not null and m.link is not null
            and lag(m.link) over w is not null
            and lag(m.entity) over w = m.entity
            and lag(m.entity_id) over w = m.entity_id
            and lag(m.day) over w = m.day as follows
        from (
          select n.id, n.link, n.entity, n.entity_id, n.created_at, app.to_ist_date(n.created_at) as day
          from public.notifications n
          where n.recipient_id = auth.uid()
            and (p_before_at is null or (n.created_at, n.id) <= (p_before_at, p_before_id))
            and (not coalesce(p_unread_only, false) or n.read_at is null
                 or (p_before_id is not null and n.id = p_before_id))
        ) m
        window w as (order by m.created_at desc, m.id desc)
      ) k
      where k.follows is not true and (p_before_id is null or k.id <> p_before_id)
      order by k.created_at desc, k.id desc
      limit least(greatest(coalesce(p_limit, 20), 1), 51) + 1
    ) f
  ),
  mine as (
    select n.id, n.kind, n.title, n.body, n.link, n.entity, n.entity_id, n.created_at, n.read_at,
           n.actor_id, app.to_ist_date(n.created_at) as day
    from public.notifications n
    where n.recipient_id = auth.uid()
      and (p_before_at is null or (n.created_at, n.id) <= (p_before_at, p_before_id))
      and (not coalesce(p_unread_only, false) or n.read_at is null
           or (p_before_id is not null and n.id = p_before_id))
      and n.created_at >= (select f.at from floor f)
  ),
  marked as (
    select m.*,
      case
        when m.entity is not null and m.link is not null
         and lag(m.link) over w is not null
         and lag(m.entity) over w = m.entity
         and lag(m.entity_id) over w = m.entity_id
         and lag(m.day) over w = m.day
        then 0 else 1
      end as starts
    from mine m
    window w as (order by m.created_at desc, m.id desc)
  ),
  runs as (
    select k.*,
      sum(k.starts) over (order by k.created_at desc, k.id desc rows unbounded preceding) as run
    from marked k
  ),
  entries as (
    select
      r.run,
      (array_agg(r.id order by r.created_at desc, r.id desc))[1] as id,
      (array_agg(r.kind order by r.created_at desc, r.id desc))[1] as kind,
      (array_agg(r.title order by r.created_at desc, r.id desc))[1] as title,
      (array_agg(r.body order by r.created_at desc, r.id desc))[1] as body,
      (array_agg(r.link order by r.created_at desc, r.id desc))[1] as link,
      (array_agg(r.actor_id order by r.created_at desc, r.id desc))[1] as actor_id,
      -- Every row of a run is about the same record.
      (array_agg(r.entity order by r.created_at desc, r.id desc))[1] as entity,
      (array_agg(r.entity_id order by r.created_at desc, r.id desc))[1] as entity_id,
      -- Every row of a run is of one day.
      min(r.day) as day,
      max(r.created_at) as created_at,
      count(*)::integer as run_size,
      count(distinct coalesce(r.actor_id::text, '')) = 1 as one_actor,
      array_agg(distinct r.kind order by r.kind) as run_kinds,
      coalesce(array_agg(r.id order by r.created_at desc, r.id desc) filter (where r.read_at is null),
               '{}'::uuid[]) as run_unread
    from runs r
    group by r.run
  ),
  page as materialized (
    select e.*,
      e.actor_id is not null
        and lead(e.run) over (partition by e.day, e.actor_id, e.kind order by e.run) is not null as more
    from entries e
    where p_before_id is null or e.id <> p_before_id
    order by e.run
    limit least(greatest(coalesce(p_limit, 20), 1), 51)
  )
  select p.id, p.kind, p.title, p.body, p.link, p.created_at, p.run_size, p.run_kinds, p.run_unread,
         p.actor_id, d.full_name, d.avatar_file_id,
         case
           when p.kind = 'absent_proposed' then exists (
             select 1
             from public.attendance_days a
             cross join lateral (
               select 1 from public.attendance_events v
               where v.attendance_day_id = a.id and v.at = p.created_at and v.action = 'proposed_absent'
               limit 1) proposed
             where a.state = 'pending_review' and a.proposed_by_system)
           when p.entity = 'leave_requests' and 'leave_requested' = any (p.run_kinds) then exists (
             select 1 from public.leave_requests q where q.id = p.entity_id and q.state = 'submitted')
           when p.entity = 'early_leave_requests' and 'early_leave_requested' = any (p.run_kinds) then exists (
             select 1 from public.early_leave_requests q where q.id = p.entity_id and q.state = 'waiting')
           when p.entity = 'extra_work_notes' and 'extra_work_submitted' = any (p.run_kinds) then exists (
             select 1 from public.extra_work_notes q where q.id = p.entity_id and q.state = 'submitted')
           when p.entity = 'expense_claims' and 'expense_submitted' = any (p.run_kinds) then exists (
             select 1 from public.expense_claims q where q.id = p.entity_id and q.state = 'submitted')
           when p.entity = 'task_requests' and 'task_request_created' = any (p.run_kinds) then exists (
             select 1 from public.task_requests q where q.id = p.entity_id and q.state = 'pending')
           when p.entity = 'tasks'
            and p.run_kinds && array['task_submitted', 'task_admin_approved', 'approval_reminder'] then exists (
             select 1 from public.tasks q
             where q.id = p.entity_id
               and ((q.state = 'admin_approved' and (select app.is_owner()))
                    or (q.state = 'submitted' and q.approving_admin_id = (select auth.uid()))))
           else false
         end,
         p.entity_id,
         p.more,
         p.one_actor,
         case
           when row_number() over (order by p.run) = 1 and (select app.has_permission('team.view'))
           then (select array_agg(t.full_name order by t.full_name)
                 from public.member_directory t where t.status = 'active')
         end
  from page p
  left join public.member_directory d on d.id = p.actor_id
  order by p.run;
$$;

comment on function public.notifications_inbox_page(boolean, timestamptz, uuid, integer) is
  'v1.8 V5b-D: the caller''s Alerts in keyset pages, newest first, entries made as '
  'notifications_inbox (same-record runs on one IST day); before (created_at, id) = the newest row '
  'of the last entry shown; actor_id with the actor''s name and photo from member_directory. The calm '
  'Alerts (23 Dec 2026): waiting = the line holds a request the caller still has to decide, read under '
  'their own row policies; record = what it is about; more = an older one of its kind, person and day is '
  'still to come; one_actor = all it stands for is one person''s doing; roster = the active team''s names, first row only, team.view only. Own rows only '
  '(security invoker + recipient_id = auth.uid()); at most 51 a call.';

revoke all on function public.notifications_inbox_page(boolean, timestamptz, uuid, integer) from public, anon;
grant execute on function public.notifications_inbox_page(boolean, timestamptz, uuid, integer) to authenticated, service_role;
