-- v7.5 (migration v75_owner_own_task; PERMISSIONS §2 "Staff tasks", WORKFLOWS §3 "Tasks for the Owner"): a task that only
-- the Owner is on is the Owner's own. The Admin who runs its client reads the Owner's busy time for it
-- (member_availability: type, times, who booked it), never the task. Its creator, its approving Admin
-- and anyone on it see it as always, and the client's Admin does as soon as somebody else is on it.
-- For each role, allowed and denied, on the task and on everything that hangs from it, and the three
-- places that hold the rule agree: app.task_visible (the caller), app.task_visible_to (a named member)
-- and app.directory_visible_ids (the caller's whole set). Neutral names only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(33);

create temporary table fx (key text primary key, id uuid);
insert into fx values
  ('owner',   '10000000-0000-4000-8000-000000000001'),
  ('admin',   '10000000-0000-4000-8000-000000000002'),
  ('admin2',  '20000000-0000-4000-8000-000000000002'),
  ('staff',   '10000000-0000-4000-8000-000000000003'),
  ('staff2',  '20000000-0000-4000-8000-000000000001'),
  ('client',  '00000000-0000-4000-8000-000000020001'),
  ('client2', '00000000-0000-4000-8000-000000020002');
insert into fx select 'org', id from public.organizations order by created_at limit 1;
insert into fx select 'shoot', id from public.task_types
  where org_id = (select id from fx where key = 'org') and name = 'Shoot / Site Visit';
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
create function pg_temp.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
  perform set_config('role', 'anon', true);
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
create function pg_temp.day() returns date language sql stable as $$ select app.today_ist() + 20; $$;
create function pg_temp.at(h integer) returns timestamptz language sql stable as $$
  select app.ist_day_start(pg_temp.day()) + make_interval(hours => h);
$$;
-- A task on the client, written as the system: who made it, who is on it (the first is the primary
-- owner), its approving Admin, its state.
create function pg_temp.book(k text, by text, who text[], approver text default null,
                             st public.task_state default 'todo', on_client text default 'client') returns void
language plpgsql as $$
declare
  v_id uuid;
begin
  insert into public.tasks (org_id, title, task_type_id, priority, due_at, state, created_by, primary_owner_id,
                            approving_admin_id, client_id, event_date, event_start_at, event_end_at, location,
                            completed_at)
  values (pg_temp.fx('org'), 'Secret title ' || k, pg_temp.fx('shoot'), 'medium', pg_temp.at(18), st,
          pg_temp.fx(by), pg_temp.fx(who[1]), pg_temp.fx(approver), pg_temp.fx(on_client),
          pg_temp.day(), pg_temp.at(14), pg_temp.at(16), 'Secret place ' || k,
          case when st = 'completed' then now() end)
  returning id into v_id;
  insert into public.task_assignees (task_id, member_id, is_primary)
  select v_id, pg_temp.fx(m), m = who[1] from unnest(who) m;
  insert into fx values ('t_' || k, v_id);
end;
$$;
-- The fixture tasks the caller can open, by name, in order.
create function pg_temp.seen() returns text language sql stable as $$
  select coalesce(string_agg(substr(f.key, 3), ',' order by f.key), '')
  from public.tasks t join fx f on f.id = t.id and f.key like 't\_%';
$$;
grant execute on function pg_temp.fx(text), pg_temp.raised(text), pg_temp.day(), pg_temp.at(integer),
  pg_temp.seen() to authenticated, anon;

insert into public.clients (id, org_id, name, state, admin_id, activated_at) values
  (pg_temp.fx('client'),  pg_temp.fx('org'), 'Secret client 200',   'active', pg_temp.fx('admin'),  now()),
  (pg_temp.fx('client2'), pg_temp.fx('org'), 'Secret client 200 b', 'active', pg_temp.fx('admin2'), now());

-- The Owner alone: booked by himself, by another Admin, done, and one the client's Admin booked or approves.
select pg_temp.book('own',        'owner',  array['owner']);
select pg_temp.book('own_booked', 'admin2', array['owner']);
select pg_temp.book('own_done',   'owner',  array['owner'], null, 'completed');
select pg_temp.book('own_made',   'admin',  array['owner']);
select pg_temp.book('own_check',  'owner',  array['owner'], 'admin');
-- Somebody else on it too, or instead.
select pg_temp.book('shared',     'owner',  array['owner', 'staff']);
select pg_temp.book('with_admin', 'owner',  array['owner', 'admin']);
select pg_temp.book('crew',       'owner',  array['staff']);
select pg_temp.book('elsewhere',  'owner',  array['staff'], null, 'todo', 'client2');
-- What hangs from the Owner's own task: a chat message, a step, a hand-in, its history. staff2 wrote the
-- step's tick and is named nowhere else.
insert into public.task_comments (task_id, author_id, body) values
  (pg_temp.fx('t_own'), pg_temp.fx('owner'), 'Secret message'),
  (pg_temp.fx('t_shared'), pg_temp.fx('owner'), 'Shared message');
insert into public.task_stages (task_id, name, done_at, done_by) values
  (pg_temp.fx('t_own'), 'Secret step', now(), pg_temp.fx('staff2'));
insert into public.task_submissions (task_id, version, submitted_by) values (pg_temp.fx('t_own'), 1, pg_temp.fx('owner'));

-- 1. The Owner sees every one ---------------------------------------------------------------------------
select pg_temp.as_member('owner');
select is(pg_temp.seen(), 'crew,elsewhere,own,own_booked,own_check,own_done,own_made,shared,with_admin',
  'the Owner opens every task, their own included');
select is((select count(*) from public.task_comments where task_id = pg_temp.fx('t_own')), 1::bigint, '... and its chat');
select ok((select count(*) from public.activity_log where entity_id = pg_temp.fx('t_own')) > 0, '... and its history');

-- 2. The client's Admin ---------------------------------------------------------------------------------
select pg_temp.as_member('admin');
select is(pg_temp.seen(), 'crew,own_check,own_made,shared,with_admin',
  'the client''s Admin opens what others are on, what they booked, what they check and what they are on');
select ok(not app.task_visible(pg_temp.fx('t_own')), 'not the Owner''s own task');
select ok(not app.task_visible(pg_temp.fx('t_own_booked')), 'nor one another Admin booked for the Owner alone');
select ok(not app.task_visible(pg_temp.fx('t_own_done')), 'nor a finished one');
select is((select count(*) from public.task_assignees where task_id = pg_temp.fx('t_own')), 0::bigint, 'its people: no row');
select is((select count(*) from public.task_comments where task_id = pg_temp.fx('t_own')), 0::bigint, 'its chat: no row');
select is((select count(*) from public.task_stages where task_id = pg_temp.fx('t_own')), 0::bigint, 'its steps: no row');
select is((select count(*) from public.task_submissions where task_id = pg_temp.fx('t_own')), 0::bigint, 'its hand-ins: no row');
select is((select count(*) from public.activity_log where entity_id = pg_temp.fx('t_own')), 0::bigint, 'its history: no row');
select matches(pg_temp.raised(format($$insert into public.task_comments (task_id, body) values (%L, 'x')$$,
    pg_temp.fx('t_own'))), 'row-level security', 'no message can be written on it');
select is(pg_temp.raised(format($$insert into public.task_comments (task_id, body) values (%L, 'x')$$,
    pg_temp.fx('t_shared'))), null, '... and one on a shared task still can');
select is(split_part(pg_temp.raised(format('select public.task_mark_read(%L, now())', pg_temp.fx('t_own'))), ':', 1),
  split_part(pg_temp.raised(format('select public.task_mark_read(%L, now())', gen_random_uuid())), ':', 1),
  'marking it read answers as for a task that does not exist');
select ok(pg_temp.fx('staff2') not in (select app.directory_visible_ids()),
  'a person named only on it is not named through it');

-- 3. What the client's Admin reads instead: busy, with the type, the times and who booked it --------------
select is((select count(*) from public.member_availability(pg_temp.day(), pg_temp.day(), array[pg_temp.fx('owner')]) a
           cross join jsonb_array_elements(a.event_blocks) b
           where (b ->> 'start_at')::timestamptz = pg_temp.at(14) and (b ->> 'end_at')::timestamptz = pg_temp.at(16)
             and b ->> 'type_name' = 'Shoot / Site Visit' and b ->> 'booked_by' = pg_temp.fx('owner')::text), 4::bigint,
  'the Owner''s bookings are answered as busy times (own, own_check, shared, with_admin)');
select ok((select a.event_blocks::text from public.member_availability(pg_temp.day(), pg_temp.day(), array[pg_temp.fx('owner')]) a)
          !~ 'Secret', '... with no title, client or place');

-- 4. Another Admin, Crew, signed out -----------------------------------------------------------------------
select pg_temp.as_member('admin2');
select is(pg_temp.seen(), 'elsewhere,own_booked',
  'another Admin opens their own client''s task and the one they booked for the Owner, nothing else');
select pg_temp.as_member('staff');
select is(pg_temp.seen(), 'crew,elsewhere,shared', 'Crew open the tasks they are on, never the Owner''s own');
select pg_temp.as_member('staff2');
select is(pg_temp.seen(), '', 'Crew on none of them open none');
select pg_temp.as_anon();
select ok(pg_temp.raised('select count(*) from public.tasks') is not null or pg_temp.seen() = '', 'signed out: nothing');

-- 5. It follows who is on it now ----------------------------------------------------------------------------
select pg_temp.as_system();
insert into public.task_assignees (task_id, member_id, is_primary) values (pg_temp.fx('t_own'), pg_temp.fx('staff'), false);
select pg_temp.as_member('admin');
select ok(app.task_visible(pg_temp.fx('t_own')), 'somebody joins it: the client''s Admin opens it');
select ok(pg_temp.fx('staff2') in (select app.directory_visible_ids()), '... and the people on it are named');
insert into public.task_comments (task_id, body) values (pg_temp.fx('t_own'), 'When it was shared');
select pg_temp.as_system();
update public.task_assignees set removed_at = now() where task_id = pg_temp.fx('t_own') and member_id = pg_temp.fx('staff');
delete from public.notifications where entity_id = pg_temp.fx('t_own') or entity_id = pg_temp.fx('t_shared');
select pg_temp.as_member('admin');
select ok(not app.task_visible(pg_temp.fx('t_own')), 'they leave it: the Owner''s own again');

-- A chat message reaches the people who can open the task: the Admin wrote on both, and hears of one.
select pg_temp.as_member('owner');
insert into public.task_comments (task_id, body) values
  (pg_temp.fx('t_own'), 'Secret reply'),
  (pg_temp.fx('t_shared'), 'Shared reply');
select pg_temp.as_system();
select is((select count(*) from public.notifications where recipient_id = pg_temp.fx('admin') and entity_id = pg_temp.fx('t_own')),
  0::bigint, 'a new message on the Owner''s own task alerts no Admin who once wrote on it');
select ok((select count(*) from public.notifications where recipient_id = pg_temp.fx('admin') and entity_id = pg_temp.fx('t_shared')) > 0,
  '... and one on a shared task does');

-- 6. The rule for a named member is the caller's rule ----------------------------------------------------------
-- For every active permanent member and every task in the database, not only these.
create temporary table differ (member_id uuid, task_id uuid);
create temporary table shown (n bigint, hidden bigint);
do $$
declare
  c uuid;
begin
  for c in select m.id from public.members m where m.status = 'active' and m.engagement = 'permanent' loop
    perform set_config('request.jwt.claim.sub', c::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
    insert into differ select c, t.id from public.tasks t
      where app.task_visible(t.id) is distinct from app.task_visible_to(t.id, c);
    insert into shown select count(*) filter (where app.task_visible(t.id)), count(*) filter (where not app.task_visible(t.id))
      from public.tasks t;
  end loop;
end;
$$;
select pg_temp.as_system();
select is((select count(*) from differ), 0::bigint, 'app.task_visible_to agrees with app.task_visible for every member and task');
select ok((select sum(n) > 0 and sum(hidden) > 0 from shown), '... over tasks some people open and some do not');

-- 7. The functions keep who may call them ------------------------------------------------------------------------
select ok(has_function_privilege('authenticated', 'app.task_visible(uuid)', 'execute')
          and has_function_privilege('authenticated', 'app.directory_visible_ids()', 'execute'), 'members call the two caller rules');
select ok(not has_function_privilege('anon', 'app.task_visible(uuid)', 'execute')
          and not has_function_privilege('anon', 'app.directory_visible_ids()', 'execute')
          and not has_function_privilege('anon', 'app.task_visible_to(uuid, uuid)', 'execute'), 'signed out: none');
select ok(not has_function_privilege('authenticated', 'app.task_visible_to(uuid, uuid)', 'execute')
          and has_function_privilege('service_role', 'app.task_visible_to(uuid, uuid)', 'execute'),
  'the named member''s rule stays the server''s');
select is((select count(*) from pg_proc p where p.oid in ('app.task_visible(uuid)'::regprocedure,
             'app.directory_visible_ids()'::regprocedure, 'app.task_visible_to(uuid, uuid)'::regprocedure)
             and p.prosecdef and p.provolatile = 's' and p.proconfig = array['search_path=""']
             and p.prolang = (select oid from pg_language where lanname = 'plpgsql')), 3::bigint,
  'each is a stable definer with an empty search_path, in PL/pgSQL (ARCHITECTURE §5)');

select * from finish();
rollback;
