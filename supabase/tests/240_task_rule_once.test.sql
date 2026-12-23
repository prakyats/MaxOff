-- The rule of who may see a task (migration task_rule_once) answers as it did before it asked once who the
-- caller is: every kind of member against every kind of task. pg_temp.before is its text before.
-- Each task is one of: who made it (4), who checks it (5), who is on it now and who was (13), its client (3),
-- its state (7): 5,460 kinds, of which every seventh is made, so that every value meets every other.
-- pgTAP 141 holds it for every member and task there is; 200 has the rule itself for each role.
-- Neutral names only.
begin;
\ir lib/lock-job-tables.psql
create extension if not exists pgtap with schema extensions;
select plan(17);

create function pg_temp.before(p_task_id uuid)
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

select is((select count(*) from regexp_matches((select p.prosrc from pg_proc p where p.oid = 'app.task_visible(uuid)'::regprocedure), 'auth\.uid\(\)', 'g')),
  (select count(*) from regexp_matches((select p.prosrc from pg_proc p where p.oid = 'app.task_visible(uuid)'::regprocedure), '\(select auth\.uid\(\)\)', 'g')),
  'every time it names the caller, it asks once');
select is((select replace(p.prosrc, '(select auth.uid())', 'auth.uid()') from pg_proc p where p.oid = 'app.task_visible(uuid)'::regprocedure),
  (select p.prosrc from pg_proc p where p.proname = 'before' and p.pronamespace = pg_my_temp_schema()), 'and nothing else of its text changed');

create temporary table who (k text primary key, id uuid not null);
insert into who select k, gen_random_uuid() from unnest(array['admin', 'other admin', 'demoted', 'crew', 'switched off', 'freelancer', 'moved freelancer', 'freelancer switched off']) k;
insert into who select 'owner', id from public.members where role = 'owner' and status = 'active';
create function pg_temp.w(p text) returns uuid language sql stable as $$ select id from who where k = p $$;
insert into auth.users (id, email) select w.id, replace(w.k, ' ', '-') || '-240@example.com' from who w where w.k not like '%freelancer%' and w.k <> 'owner';
insert into public.members (id, org_id, full_name, email, role, status, engagement, joined_at, deactivated_at)
select w.id, (select org_id from public.members where id = pg_temp.w('owner')), w.k, case when w.k like '%freelancer%' then null else replace(w.k, ' ', '-') || '-240@example.com' end,
  (case when w.k in ('admin', 'other admin') then 'admin' else 'staff' end)::public.member_role,
  (case when w.k like '%switched off' then 'deactivated' else 'active' end)::public.member_status,
  (case when w.k like '%freelancer%' then 'freelance' else 'permanent' end)::public.engagement, now() - interval '30 days',
  case when w.k like '%switched off' then now() end
from who w where w.k <> 'owner';
insert into public.member_coordinators (member_id, coordinator_id, from_at, to_at) values
  (pg_temp.w('freelancer'), pg_temp.w('admin'), now() - interval '9 days', null),
  (pg_temp.w('moved freelancer'), pg_temp.w('admin'), now() - interval '9 days', now() - interval '1 day'),
  (pg_temp.w('moved freelancer'), pg_temp.w('crew'), now() - interval '1 day', null),
  (pg_temp.w('freelancer switched off'), pg_temp.w('other admin'), now() - interval '9 days', null);
create temporary table cl (k text, id uuid);
insert into cl values ('none', null), ('admin', gen_random_uuid()), ('other admin', gen_random_uuid());
insert into public.clients (id, org_id, name, state, admin_id, activated_at)
select c.id, (select org_id from public.members where id = pg_temp.w('owner')), 'Client 240 ' || c.k, 'active', pg_temp.w(c.k), now() from cl c where c.id is not null;
create temporary table people (n integer primary key, on_it text[], was text[]);
insert into people values (1, '{}', '{}'), (2, '{owner}', '{}'), (3, '{owner}', '{crew}'), (4, '{crew}', '{}'), (5, '{}', '{crew}'), (6, '{freelancer}', '{}'),
  (7, '{moved freelancer}', '{}'), (8, '{freelancer switched off}', '{}'), (9, '{owner,crew}', '{}'), (10, '{admin}', '{}'), (11, '{switched off}', '{}'),
  (12, '{demoted}', '{admin}'), (13, '{}', '{freelancer}');
create temporary table kinds as
  select gen_random_uuid() as id, m.k as made_by, a.k as checked_by, p.n, c.id as client_id, s.s as state, row_number() over () as r
  from unnest(array['owner', 'admin', 'demoted', 'crew']) m(k), unnest(array[null, 'owner', 'admin', 'other admin', 'demoted']) a(k), people p, cl c,
    unnest(enum_range(null::public.task_state)) s(s);
delete from kinds where (r + r / 7 + r / 21) % 7 <> 0;
insert into public.tasks (id, org_id, title, task_type_id, priority, due_at, state, created_by, primary_owner_id, approving_admin_id, client_id,
  completed_at, cancelled_at, cancelled_reason, archived_at)
select k.id, (select org_id from public.members where id = pg_temp.w('owner')), 'Kind 240', (select id from public.task_types order by name limit 1), 'medium', now(), k.state,
  pg_temp.w(k.made_by), pg_temp.w('crew'), pg_temp.w(k.checked_by), k.client_id, case when k.state = 'completed' then now() end,
  case when k.state = 'cancelled' then now() end, case when k.state = 'cancelled' then 'Reason 240' end,
  case when k.state in ('completed', 'cancelled') and k.r % 2 = 0 then now() end
from kinds k;
insert into public.task_assignees (task_id, member_id, removed_at)
select k.id, pg_temp.w(o.k), null from kinds k join people using (n), unnest(people.on_it) o(k)
union all select k.id, pg_temp.w(o.k), now() from kinds k join people using (n), unnest(people.was) o(k);
select is((select format('%s %s %s %s %s', count(distinct made_by), count(distinct coalesce(checked_by, '-')), count(distinct n), count(distinct coalesce(client_id::text, '-')), count(distinct state)) from kinds),
  '4 5 13 3 7', 'every kind of each is among them');

-- What a member is told of every one of them, of no task and of one that is not there: now, and before.
create function pg_temp.told(member uuid) returns text language plpgsql as $$
declare
  v text;
begin
  perform set_config('request.jwt.claim.sub', coalesce(member::text, ''), true);
  perform set_config('request.jwt.claims', case when member is null then '' else json_build_object('sub', member, 'role', 'authenticated')::text end, true);
  select format('%s seen', count(*) filter (where a.now_)) || case when bool_or(a.now_ is distinct from a.before_) then ' but not as before' else '' end into v
  from (select app.task_visible(t.id) as now_, pg_temp.before(t.id) as before_ from (select id from kinds union all select null union all select gen_random_uuid()) t) a;
  return v;
end;
$$;
create temporary table told as select w.k, pg_temp.told(w.id) as v from who w union all select 'nobody', pg_temp.told(null) union all select 'an id nobody has', pg_temp.told(gen_random_uuid());
select unalike(t.v, '%not as before', t.k || ': told what they were told before') from told t order by t.k;
select is((select string_agg(t.k, ', ' order by t.k) from told t where t.v not like '0 seen%'), 'admin, crew, demoted, other admin, owner',
  'and the ones who see any are the Owner, the Admins and the Crew who are signed in');
select is((select t.v from told t where t.k = 'owner'), (select count(*) || ' seen' from kinds), 'the Owner sees every one');
select ok((select min(split_part(t.v, ' ', 1)::int) > 0 and max(split_part(t.v, ' ', 1)::int) < (select count(*) from kinds) from told t where t.k in ('admin', 'other admin', 'demoted', 'crew')),
  'the others some, and not all');

select * from finish();
rollback;
