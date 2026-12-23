-- The one rule of who may see a task reads the same few pages for every role. app.task_visible() keeps its
-- text but for one thing: it asks who the caller is once, `(select auth.uid())`, and not in each condition.
-- The database makes one plan for it on each connection and keeps it. With the caller's id written into the
-- conditions, the plan was made from the first caller's own numbers; now it is made for anybody.
-- The same answers to everybody: pgTAP 240 (every kind of member and task against the text before), 141.
-- Expand-only: the same signature, attributes and grants.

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
           or (t.created_by = (select auth.uid()) and (select app.has_permission('tasks.create')))
           or (t.approving_admin_id = (select auth.uid()) and (select app.has_permission('tasks.approve_admin')))
           or exists (select 1 from public.task_assignees a
                      where a.task_id = t.id and a.removed_at is null and a.member_id = (select auth.uid()))
           or exists (select 1 from public.task_assignees a
                      join public.members f on f.id = a.member_id
                      where a.task_id = t.id and a.removed_at is null
                        and f.engagement = 'freelance' and f.status = 'active'
                        and app.coordinator_of(f.id) = (select auth.uid()))
           or (t.client_id is not null
               and (select app.has_permission('clients.edit_assigned'))
               and t.client_id in (select app.admin_client_ids())
               -- The Owner's own (nobody but the Owner is on it now) stays the Owner's.
               and not coalesce((select bool_and(om.role = 'owner') from public.task_assignees o
                                 join public.members om on om.id = o.member_id
                                 where o.task_id = t.id and o.removed_at is null), false)))));
end;
$fn$;
