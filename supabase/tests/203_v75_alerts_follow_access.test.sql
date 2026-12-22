-- v7.5 (migration v75_alerts_follow_access; PERMISSIONS §2 "Notifications", WORKFLOWS §9): alerts follow what a
-- person may see now. (1) app.notify writes an alert about a task only for somebody who can open the task
-- (app.task_visible_to), whichever function or job sends it; an alert that names no task is as before.
-- (2) A person's own rows (alerts, push subscription, walkthrough) are read while their account is active,
-- and no longer: the caller's id alone opens nothing, in any table. Neutral names only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

create temporary table fx (key text primary key, id uuid);
insert into fx values
  ('owner',  '10000000-0000-4000-8000-000000000001'),
  ('admin',  '10000000-0000-4000-8000-000000000002'),
  ('maker',  '20000000-0000-4000-8000-000000000002'),
  ('staff',  '10000000-0000-4000-8000-000000000003'),
  ('staff2', '20000000-0000-4000-8000-000000000001'),
  ('free',   '70000000-0000-4000-8000-000000020301');
insert into fx select 'org', id from public.organizations order by created_at limit 1;
insert into fx select 'type', id from public.task_types
  where org_id = (select id from fx where key = 'org') and kind = 'normal' and archived_at is null order by name limit 1;
grant select on fx to authenticated, anon;
create function pg_temp.fx(k text) returns uuid language sql stable as $$ select id from fx where key = k; $$;
create function pg_temp.as_member(k text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(pg_temp.fx(k)::text, ''), true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.fx(k), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end;
$$;
create function pg_temp.as_system() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end;
$$;
create function pg_temp.raised(sql text) returns text language plpgsql as $$
begin
  execute sql;
  return null;
exception when others then
  return sqlerrm;
end;
$$;
grant execute on function pg_temp.fx(text), pg_temp.raised(text) to authenticated, anon;

-- A freelancer the seeded Admin coordinates.
insert into public.members (id, org_id, full_name, email, role, status, engagement, joined_at)
values (pg_temp.fx('free'), pg_temp.fx('org'), 'Freelancer 203', null, 'staff', 'active', 'freelance', now());
insert into public.member_coordinators (member_id, coordinator_id) values (pg_temp.fx('free'), pg_temp.fx('admin'));

-- Tasks `maker` (an Admin) made, for a Crew member; one of them with another Admin checking it.
create function pg_temp.make(k text, who text[], approver text default null) returns void language plpgsql as $$
declare
  v_id uuid;
begin
  insert into public.tasks (org_id, title, task_type_id, priority, due_at, state, created_by, primary_owner_id, approving_admin_id)
  values (pg_temp.fx('org'), 'Task 203 ' || k, pg_temp.fx('type'), 'medium', now() + interval '3 days', 'todo',
          pg_temp.fx('maker'), pg_temp.fx(who[1]), pg_temp.fx(approver))
  returning id into v_id;
  insert into public.task_assignees (task_id, member_id, is_primary)
  select v_id, pg_temp.fx(m), m = who[1] from unnest(who) m;
  insert into fx values ('t_' || k, v_id);
end;
$$;
select pg_temp.make('before', array['staff']);
select pg_temp.make('after', array['staff', 'free']);
select pg_temp.make('direct', array['staff', 'free'], 'admin');

-- Who was told about a task, by name, in order.
create function pg_temp.told(k text, of_kind text) returns text language sql stable as $$
  select coalesce(string_agg(f.key, ',' order by f.key), '')
  from public.notifications n join fx f on f.id = n.recipient_id
  where n.entity = 'tasks' and n.entity_id = pg_temp.fx('t_' || k) and n.kind = of_kind;
$$;

-- 1. Whoever made the task is told while they can open it.
select pg_temp.as_member('owner');
select lives_ok($$ select public.task_cancel(pg_temp.fx('t_before'), 'Not needed') $$, 'the Owner cancels a task');
select pg_temp.as_system();
select is(pg_temp.told('before', 'task_cancelled'), 'maker,staff', 'the Admin who made it and the Crew member on it are told');

-- 2. The Owner makes that Admin a Crew member: the tasks they made are no longer theirs to open.
update public.members set role = 'staff' where id = pg_temp.fx('maker');
select ok(not app.task_visible_to(pg_temp.fx('t_after'), pg_temp.fx('maker')), 'as Crew they cannot open a task they made for somebody else');
select pg_temp.as_member('owner');
select lives_ok($$ select public.task_cancel(pg_temp.fx('t_after'), 'Not needed') $$, 'the Owner cancels another they made');
select pg_temp.as_system();
select is(pg_temp.told('after', 'task_cancelled'), 'admin,staff',
  'the Crew member on it is told, and the freelancer''s coordinator; whoever made it is not');

-- 3. The one helper asks it, for whoever it is given.
select is(app.notify(array[pg_temp.fx('owner'), pg_temp.fx('maker'), pg_temp.fx('admin'), pg_temp.fx('staff'), pg_temp.fx('staff2')],
                     'task_changed', 'Task changed', 'Changed: due date', '/tasks/x', 'tasks', pg_temp.fx('t_direct'),
                     '{}'::jsonb, null), 3, 'five are named: three can open the task');
select is(pg_temp.told('direct', 'task_changed'), 'admin,owner,staff', 'the Owner, the Admin who checks it and the Crew member on it');
select is(app.notify(array[pg_temp.fx('free')], 'task_asked_about', 'Asked about', null, '/tasks/x', 'tasks',
                     pg_temp.fx('t_direct'), '{}'::jsonb, null), 1, 'a freelancer''s alert goes to their coordinator, who can open it');
select is(app.notify(array[pg_temp.fx('owner')], 'task_changed', 'Task changed', null, null, 'tasks', gen_random_uuid(), '{}'::jsonb, null), 0,
  'a task that is not there: nobody');
select is(app.notify(array[pg_temp.fx('maker')], 'task_unassigned', 'You were taken off a task', 'Asha reassigned it.', null, null, null, '{}'::jsonb, null), 1,
  'an alert that names no task still reaches somebody who cannot open one');
select is((select count(*)::integer from public.notifications n
           where n.entity = 'tasks' and n.created_at = now() and not app.task_visible_to(n.entity_id, n.recipient_id)
             and n.recipient_id <> pg_temp.fx('maker')), 0, 'nobody else here was told about a task they cannot open');

-- 4. Made an Admin again, the tasks they made are theirs again, and so are the alerts.
update public.members set role = 'admin' where id = pg_temp.fx('maker');
select is(app.notify(array[pg_temp.fx('maker')], 'task_changed', 'Task changed', null, null, 'tasks', pg_temp.fx('t_direct'), '{}'::jsonb, null), 1,
  'an Admin again: told again');

-- 5. Own rows, while the account is active.
insert into public.push_subscriptions (member_id, endpoint, p256dh, auth, platform, is_standalone) values
  (pg_temp.fx('staff'),  'https://push.example/20301', 'p', 'a', 'android', true),
  (pg_temp.fx('staff2'), 'https://push.example/20302', 'p', 'a', 'android', true);
insert into public.member_onboarding (member_id, org_id, started_at) values
  (pg_temp.fx('staff'), pg_temp.fx('org'), now()), (pg_temp.fx('staff2'), pg_temp.fx('org'), now())
  on conflict (member_id) do nothing;
insert into public.notifications (org_id, recipient_id, kind, title) values
  (pg_temp.fx('org'), pg_temp.fx('staff'),  'task_unassigned', 'Alert 203'),
  (pg_temp.fx('org'), pg_temp.fx('staff2'), 'task_unassigned', 'Alert 203');

select pg_temp.as_member('staff');
select cmp_ok((select count(*)::integer from public.notifications), '>', 0, 'Crew reads their own alerts');
select is((select count(*)::integer from public.notifications where recipient_id <> pg_temp.fx('staff')), 0, 'and nobody else''s');
select is((select count(*)::integer from public.push_subscriptions), 1, 'their own push subscription only');
select is((select count(*)::integer from public.member_onboarding), 1, 'their own walkthrough only');
select is(pg_temp.raised($$ update public.notifications set read_at = now() where title = 'Alert 203' $$), null, 'they may mark an alert read');
select is((select count(*)::integer from public.notifications where title = 'Alert 203' and read_at is not null), 1, 'and it is');
select pg_temp.as_system();
select is((select count(*)::integer from public.notifications where title = 'Alert 203' and read_at is null), 1, 'the other person''s is untouched');

-- 6. The Owner switches the account off.
update public.members set status = 'deactivated', deactivated_at = now() where id = pg_temp.fx('staff');
update public.notifications set read_at = null where title = 'Alert 203';
insert into public.push_subscriptions (member_id, endpoint, p256dh, auth, platform, is_standalone)
values (pg_temp.fx('staff'), 'https://push.example/20303', 'p', 'a', 'android', true);
select pg_temp.as_member('staff');
select is((select count(*)::integer from public.notifications), 0, 'switched off: no alerts');
select is((select count(*)::integer from public.push_subscriptions), 0, 'no push subscription');
select is((select count(*)::integer from public.member_onboarding), 0, 'no walkthrough');
update public.notifications set read_at = now();
delete from public.push_subscriptions;
select is(pg_temp.raised($$ select public.notifications_mark_all_read() $$), 'UNAUTHENTICATED', 'and the functions answer as before');
select pg_temp.as_system();
select is((select count(*)::integer from public.notifications where title = 'Alert 203' and read_at is not null), 0, 'nothing was marked read');
select is((select count(*)::integer from public.push_subscriptions where endpoint = 'https://push.example/20303'), 1, 'and nothing was removed');

-- 7. Back at work, with what they had.
update public.members set status = 'active', deactivated_at = null where id = pg_temp.fx('staff');
select pg_temp.as_member('staff');
select is((select count(*)::integer from public.notifications where title = 'Alert 203'), 1, 'switched on again: their alerts are there');
select pg_temp.as_system();

-- 8. Every table, for good: a rule asks who the caller is through app.current_member(), which answers for an active
-- member only.
select is((select string_agg(p.polrelid::regclass || '.' || p.polname, ', ' order by 1) from pg_policy p
           join pg_class c on c.oid = p.polrelid
           where c.relnamespace = 'public'::regnamespace
             and coalesce(pg_get_expr(p.polqual, p.polrelid), '') || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') ~ 'auth\.uid\(\)'),
  null, 'no rule on any table opens on the caller''s id alone');
select ok(not has_function_privilege('anon', 'app.notify(uuid[],text,text,text,text,text,uuid,jsonb,uuid,integer)', 'execute')
          and not has_function_privilege('authenticated', 'app.notify(uuid[],text,text,text,text,text,uuid,jsonb,uuid,integer)', 'execute'),
  'only the server writes alerts, as before');
select matches(obj_description('app.notify(uuid[],text,text,text,text,text,uuid,jsonb,uuid,integer)'::regprocedure, 'pg_proc'), '.',
  'its comment is kept');

select * from finish();
rollback;
