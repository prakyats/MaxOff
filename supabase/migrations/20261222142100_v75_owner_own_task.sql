-- v7.5: a task that only the Owner is on is the Owner's own (PERMISSIONS §2 "Staff tasks", WORKFLOWS §3
-- "Tasks for the Owner"). An Admin reads the Owner's busy time for it (member_availability: type, times, who booked
-- it), as the calendar and People already show it; running the client it is labelled with does not open
-- the task itself. Its creator, its approving Admin and anyone on it see it as always, and the client's
-- Admin does as soon as somebody else is on it.
--
-- One condition on the client branch of the rule, in the three places that hold it: app.task_visible
-- (the RLS gate of every task table), app.task_visible_to (the same rule for a named member) and
-- app.directory_visible_ids (the same rule for the caller's whole set). Everything else in them is
-- unchanged, attributes and grants too (create or replace keeps the grants). app.task_visible_to
-- moves to PL/pgSQL, as every changed helper does (ARCHITECTURE §5). pgTAP 200 holds the rule for each
-- role, the first two equal to each other for every member and task, and the names the third shows; 141
-- holds the caller's two equal to their reference copies.
--
-- Expand-only: no table, column, policy or grant changes; the running Worker calls them as before.

create or replace function app.task_visible(p_task_id uuid)
returns boolean
language plpgsql
stable security definer
set search_path = ''
as $fn$
#variable_conflict use_column
begin
  return (select exists (
    select 1 from public.tasks t
    where t.id = p_task_id
      and t.org_id = (select m.org_id from app.current_member() m)
      and ((select app.is_owner())
           or (t.created_by = auth.uid() and (select app.has_permission('tasks.create')))
           or (t.approving_admin_id = auth.uid() and (select app.has_permission('tasks.approve_admin')))
           or exists (select 1 from public.task_assignees a
                      where a.task_id = t.id and a.removed_at is null and a.member_id = auth.uid())
           or exists (select 1 from public.task_assignees a
                      join public.members f on f.id = a.member_id
                      where a.task_id = t.id and a.removed_at is null
                        and f.engagement = 'freelance' and f.status = 'active'
                        and app.coordinator_of(f.id) = auth.uid())
           or (t.client_id is not null
               and (select app.has_permission('clients.edit_assigned'))
               and t.client_id in (select app.admin_client_ids())
               -- The Owner's own (nobody but the Owner is on it now) stays the Owner's.
               and not coalesce((select bool_and(om.role = 'owner') from public.task_assignees o
                                 join public.members om on om.id = o.member_id
                                 where o.task_id = t.id and o.removed_at is null), false)))));
end;
$fn$;

comment on function app.task_visible(uuid) is
  'May the caller see this task (PERMISSIONS §2)? The Owner: every task of the organization. An '
  'Admin: tasks they created (tasks.create), approve (tasks.approve_admin), are assigned to, or '
  'labelled with one of their clients, except the Owner''s own (nobody but the Owner is on it now: '
  'v7.5). Staff: tasks they are assigned to. A coordinator: their current ACTIVE freelancers'' tasks '
  'as well (ADR-0013 §6). A removed assignee, a former coordinator, the coordinator of a deactivated '
  'freelancer and a creator or approver demoted to Staff see nothing of it (phase 4 review S-M1, S-S2).';

create or replace function app.task_visible_to(p_task_id uuid, p_member_id uuid)
returns boolean
language plpgsql
stable security definer
set search_path = ''
as $fn$
#variable_conflict use_column
begin
  return (select exists (
    select 1
    from public.tasks t
    join public.members m on m.id = p_member_id and m.org_id = t.org_id and m.status = 'active'
    where t.id = p_task_id
      and (m.role = 'owner'
           or (t.created_by = m.id
               and exists (select 1 from public.role_permissions rp
                           where rp.role = m.role and rp.permission = 'tasks.create'))
           or (t.approving_admin_id = m.id
               and exists (select 1 from public.role_permissions rp
                           where rp.role = m.role and rp.permission = 'tasks.approve_admin'))
           or exists (select 1 from public.task_assignees a
                      where a.task_id = t.id and a.removed_at is null and a.member_id = m.id)
           or exists (select 1 from public.task_assignees a
                      join public.members f on f.id = a.member_id
                      where a.task_id = t.id and a.removed_at is null
                        and f.engagement = 'freelance' and f.status = 'active'
                        and app.coordinator_of(f.id) = m.id)
           or (t.client_id is not null
               and exists (select 1 from public.role_permissions rp
                           where rp.role = m.role and rp.permission = 'clients.edit_assigned')
               and exists (select 1 from public.clients c
                           where c.id = t.client_id and c.admin_id = m.id)
               -- The Owner's own (nobody but the Owner is on it now) stays the Owner's.
               and not coalesce((select bool_and(om.role = 'owner') from public.task_assignees o
                                 join public.members om on om.id = o.member_id
                                 where o.task_id = t.id and o.removed_at is null), false)))));
end;
$fn$;

comment on function app.task_visible_to(uuid, uuid) is
  '5.1 review (M1), service_role only: may this member see this task? The same rules as '
  'app.task_visible (PERMISSIONS §2, ADR-0013 §6) judged for a named active member instead of the '
  'caller: the Owner every task; the creator while their role holds tasks.create, the approving Admin '
  'while it holds tasks.approve_admin (S-M1), an active assignee, the current coordinator of an ACTIVE '
  'freelancer assignee (S-S2), and an Admin whose client the task is labelled with, except the Owner''s '
  'own (nobody but the Owner is on it now: v7.5). A removed assignee, a former coordinator, a demoted '
  'Admin and a deactivated person see nothing. Used to keep a comment''s recipients to the people who '
  'can still open it. pgTAP 200 holds it equal to app.task_visible.';

create or replace function app.directory_visible_ids()
returns setof uuid
language plpgsql
stable security definer
set search_path = ''
as $fn$
#variable_conflict use_column
begin
  return query with me as (
    select m.id, m.org_id from app.current_member() m
  ),
  -- The freelancers the caller coordinates now (ADR-0013).
  coordinated as (
    select mc.member_id
    from public.member_coordinators mc
    join me on mc.coordinator_id = me.id
    where mc.to_at is null
  ),
  -- Of those, the active ones: a coordinator stands for an active freelancer only (S-S2).
  coordinated_active as (
    select c.member_id
    from coordinated c
    join public.members f on f.id = c.member_id
    where f.engagement = 'freelance' and f.status = 'active'
  ),
  -- The caller's visible tasks: app.task_visible()'s rule, once for the whole set.
  visible as (
    select t.id, t.created_by, t.approving_admin_id, t.primary_owner_id, t.submitted_by,
           t.submitted_on_behalf_of
    from public.tasks t
    join me on t.org_id = me.org_id
    where (select app.is_owner())
       or (t.created_by = me.id and (select app.has_permission('tasks.create')))
       or (t.approving_admin_id = me.id and (select app.has_permission('tasks.approve_admin')))
       or exists (select 1 from public.task_assignees a
                  where a.task_id = t.id and a.removed_at is null
                    and (a.member_id = me.id
                         or a.member_id in (select ca.member_id from coordinated_active ca)))
       or (t.client_id is not null
           and (select app.has_permission('clients.edit_assigned'))
           and t.client_id in (select app.admin_client_ids())
           -- The Owner's own (nobody but the Owner is on it now) stays the Owner's.
           and not coalesce((select bool_and(om.role = 'owner') from public.task_assignees o
                             join public.members om on om.id = o.member_id
                             where o.task_id = t.id and o.removed_at is null), false))
  ),
  named (id) as (
    select me.id from me
    union all
    select c.member_id from coordinated c
    -- The task's own people: creator, current approver, primary owner, who marked it done.
    union all
    select x.id from visible v
    cross join lateral (values (v.created_by), (v.approving_admin_id), (v.primary_owner_id),
                               (v.submitted_by), (v.submitted_on_behalf_of)) x(id)
    -- Current and removed assignees, and who noted it for a freelancer.
    union all
    select x.id from public.task_assignees a
    join visible v on v.id = a.task_id
    cross join lateral (values (a.member_id), (a.acknowledged_by)) x(id)
    union all
    select r.reviewer_id from public.task_reviews r join visible v on v.id = r.task_id
    union all
    select x.id from public.task_comments c
    join visible v on v.id = c.task_id
    cross join lateral (values (c.author_id), (c.on_behalf_of)) x(id)
    union all
    select x.id from public.task_stages s
    join visible v on v.id = s.task_id
    cross join lateral (values (s.done_by), (s.on_behalf_of)) x(id)
    union all
    select x.id from public.task_submissions s
    join visible v on v.id = s.task_id
    cross join lateral (values (s.submitted_by), (s.on_behalf_of)) x(id)
    -- Whoever acted on it (every audit entry about the task, warnings aside: they are
    -- availability.view's), and the approvers and primary owners an entry names (past approvers).
    union all
    select x.id from public.activity_log l
    join visible v on v.id = l.entity_id
    cross join lateral (values
      (l.actor_id),
      (l.on_behalf_of_id),
      (case when l.action in ('approver_changed', 'primary_changed')
                 and l.meta ->> 'from' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            then (l.meta ->> 'from')::uuid end),
      (case when l.action in ('approver_changed', 'primary_changed')
                 and l.meta ->> 'to' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            then (l.meta ->> 'to')::uuid end)) x(id)
    where l.entity in ('tasks', 'task_assignees', 'task_stages', 'task_comments', 'task_reviews',
                       'task_submissions')
    -- The current coordinator of a freelancer on the task.
    union all
    select mc.coordinator_id from public.member_coordinators mc
    join public.task_assignees a on a.member_id = mc.member_id and a.removed_at is null
    join visible v on v.id = a.task_id
    where mc.to_at is null
  )
  select distinct n.id from named n where n.id is not null;
end;
$fn$;

comment on function app.directory_visible_ids() is
  'The members whose directory row a caller without team.view reads (PERMISSIONS §2; Kickoff 4 '
  'decision 21): themselves, the freelancers they coordinate now, and everyone who was on or acted '
  'on a task they can see (app.task_visible''s rule, computed once: a creator with tasks.create, an '
  'approver with tasks.approve_admin, an active freelancer''s coordinator, a client''s Admin except on '
  'the Owner''s own; phase 4 review S-M1, S-S2, v7.5): creator, current and past approvers, current and '
  'removed assignees, reviewers, commenters, tickers, submitters, every actor of the task''s audit '
  'entries (warnings aside) and the current coordinator of a freelancer assignee.';
