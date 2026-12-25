-- v7.5 (WORKFLOWS §9, ADR-0013 §4): a freelancer taken off a task. Their coordinator is told, worded for
-- the freelancer, though they can no longer open the task: the alert names no task and links nowhere
-- (kickoff 5 decision 25). A freelancer without a coordinator: nobody. Neutral names only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

create temporary table fx (key text primary key, id uuid);
insert into fx values
  ('owner', '10000000-0000-4000-8000-000000000001'),
  ('coord', '10000000-0000-4000-8000-000000000002'),
  ('staff', '10000000-0000-4000-8000-000000000003'),
  ('free',  '70000000-0000-4000-8000-000000020901'),
  ('alone', '70000000-0000-4000-8000-000000020902');
insert into fx select 'org', id from public.organizations order by created_at limit 1;
insert into fx select 'type', id from public.task_types
  where org_id = (select id from fx where key = 'org') and kind = 'normal' and archived_at is null order by name limit 1;
grant select on fx to authenticated;
create function pg_temp.fx(k text) returns uuid language sql stable as $$ select id from fx where key = k; $$;
grant execute on function pg_temp.fx(text) to authenticated;
create function pg_temp.as_owner() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', pg_temp.fx('owner')::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.fx('owner'), 'role', 'authenticated')::text, true);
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

-- Two freelancers: one with a coordinator, one without.
insert into public.members (id, org_id, full_name, email, role, status, engagement, joined_at) values
  (pg_temp.fx('free'),  pg_temp.fx('org'), 'Freelancer 209',  null, 'staff', 'active', 'freelance', now()),
  (pg_temp.fx('alone'), pg_temp.fx('org'), 'Freelancer 209b', null, 'staff', 'active', 'freelance', now());
insert into public.member_coordinators (member_id, coordinator_id) values (pg_temp.fx('free'), pg_temp.fx('coord'));

-- A task the Owner made, for a Crew member and both of them.
insert into fx values ('task', gen_random_uuid());
insert into public.tasks (id, org_id, title, task_type_id, priority, due_at, state, created_by, primary_owner_id)
values (pg_temp.fx('task'), pg_temp.fx('org'), 'Task 209', pg_temp.fx('type'), 'medium', now() + interval '3 days', 'todo',
        pg_temp.fx('owner'), pg_temp.fx('staff'));
insert into public.task_assignees (task_id, member_id, is_primary)
select pg_temp.fx('task'), pg_temp.fx(m), m = 'staff' from unnest(array['staff', 'free', 'alone']) m;
delete from public.notifications where recipient_id in (select id from fx);

select ok(app.task_visible_to(pg_temp.fx('task'), pg_temp.fx('coord')), 'while the freelancer is on the task, their coordinator can open it');

select pg_temp.as_owner();
select lives_ok($$ select public.task_update_assignment(pg_temp.fx('task'), jsonb_build_object('assignee_ids', jsonb_build_array(pg_temp.fx('staff')))) $$,
  'the Owner takes both freelancers off it');
select pg_temp.as_system();

create temporary view told as
  select n.* from public.notifications n where n.kind = 'task_unassigned' and n.recipient_id in (select id from fx);
select ok(not app.task_visible_to(pg_temp.fx('task'), pg_temp.fx('coord')), 'then the coordinator cannot open it any more');
select is((select count(*)::integer from told where recipient_id = pg_temp.fx('coord')), 1, 'and they are still told, once');
select is((select title from told where recipient_id = pg_temp.fx('coord')), 'You were taken off a task · for Freelancer 209',
  'worded for the freelancer');
select is((select payload ->> 'for_member_id' from told where recipient_id = pg_temp.fx('coord')), pg_temp.fx('free')::text, 'and says whose it is');
select ok((select link is null and entity is null and entity_id is null from told where recipient_id = pg_temp.fx('coord')), 'it links nowhere and names no record');
select ok((select position('Task 209' in title || coalesce(body, '')) = 0 from told where recipient_id = pg_temp.fx('coord')), 'the task''s name is not in it');
select is((select count(*)::integer from public.notification_deliveries d join told n on n.id = d.notification_id
           where n.recipient_id = pg_temp.fx('coord') and d.channel = 'push'), 1, 'its push is queued');
select is((select count(*)::integer from told where recipient_id in (pg_temp.fx('free'), pg_temp.fx('alone'))), 0, 'a freelancer has no alerts of their own');
select is((select count(*)::integer from told), 1, 'one without a coordinator: nobody is told');

select * from finish();
rollback;
