-- The task lists' dates (migration task_list_indexes; src/modules/tasks/data/open-tasks.ts): a list says
-- "open" and "finished" by completed_at and cancelled_at beside the state, so the database reads only
-- what the list shows.
--   1. State and dates are one thing: every pair of them, on the table itself, so on every path there is
--      or will be;
--   2. and each way a task changes its state sets or clears them: made, started, handed in, checked, sent
--      back, put on hold, completed, reopened, cancelled, reopened again;
--   3. for each role the lists by dates hold exactly the tasks of the lists by state;
--   4. a list of what is open asks who may see a task for the open ones only.
-- Neutral names only.
begin;
\ir lib/lock-job-tables.psql
create extension if not exists pgtap with schema extensions;
select plan(33);

create temporary table fx (key text primary key, id uuid);
insert into fx values
  ('owner', '10000000-0000-4000-8000-000000000001'),
  ('admin', '10000000-0000-4000-8000-000000000002'),
  ('staff', '10000000-0000-4000-8000-000000000003'),
  ('gone',  '10000000-0000-4000-8000-000000000004'),
  ('client', '70000000-0000-4000-8000-000000023901');
insert into fx select 'org', org_id from public.members where id = '10000000-0000-4000-8000-000000000001';
insert into fx select 'type', id from public.task_types
  where org_id = (select id from fx where key = 'org') and kind = 'normal' and archived_at is null order by name limit 1;
grant all on fx to authenticated;
create function pg_temp.fx(k text) returns uuid language sql stable as $$ select id from fx where key = k; $$;
create function pg_temp.as_member(k text) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claim.sub', pg_temp.fx(k)::text, true);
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
insert into public.clients (id, org_id, name, state, admin_id, activated_at)
values (pg_temp.fx('client'), pg_temp.fx('org'), 'Client 239', 'active', pg_temp.fx('admin'), now());

-- 1. State and dates are one thing -----------------------------------------------------------------------
select is((select count(*) from pg_constraint c where c.conrelid = 'public.tasks'::regclass and c.convalidated
             and c.conname in ('tasks_completed_matches_state', 'tasks_cancelled_matches_state')), 2::bigint,
  'both checks stand, and every row there is was checked');
insert into fx values ('pairs', gen_random_uuid());
insert into public.tasks (id, org_id, title, task_type_id, priority, due_at, state, created_by, primary_owner_id)
values (pg_temp.fx('pairs'), pg_temp.fx('org'), 'Pairs 239', pg_temp.fx('type'), 'medium', now() + interval '3 days', 'todo', pg_temp.fx('owner'), pg_temp.fx('staff'));
create function pg_temp.takes(s public.task_state, completed boolean, cancelled boolean) returns boolean language plpgsql as $$
begin
  begin
    update public.tasks set state = s, completed_at = case when completed then now() end,
      cancelled_at = case when cancelled then now() end, cancelled_reason = case when cancelled then 'Reason 239' end
    where id = pg_temp.fx('pairs');
    raise exception 'taken' using errcode = 'ZZ001';
  exception
    when sqlstate 'ZZ001' then return true;
    when check_violation then return false;
  end;
end;
$$;
select is((select string_agg(format('%s %s %s', s, c, x), ', ' order by s, c, x)
           from unnest(enum_range(null::public.task_state)) s, unnest(array[false, true]) c, unnest(array[false, true]) x
           where pg_temp.takes(s, c, x)),
  'todo f f, in_progress f f, submitted f f, admin_approved f f, changes_requested f f, completed t f, cancelled f t',
  'of every state with every pair of dates, the table takes one each: completed with its date, cancelled with its date, the rest with none');

-- 2. Each way a task changes its state -------------------------------------------------------------------
create function pg_temp.now_is(k text) returns text language sql stable as $$
  select t.state || case when t.completed_at is null then '' else ' +completed' end || case when t.cancelled_at is null then '' else ' +cancelled' end
  from public.tasks t where t.id = pg_temp.fx(k);
$$;
select pg_temp.as_member('owner');
insert into fx values ('walked', public.task_create('Walked 239', null, pg_temp.fx('type'), null, 'medium', now() + interval '3 days',
  array[pg_temp.fx('staff')], pg_temp.fx('staff'), pg_temp.fx('admin')));
select is(pg_temp.now_is('walked'), 'todo', 'made: no date');
select pg_temp.as_member('staff');
select public.task_start(pg_temp.fx('walked'));
select is(pg_temp.now_is('walked'), 'in_progress', 'started');
select pg_temp.as_member('owner');
select public.task_hold(pg_temp.fx('walked'), 'Wait');
select is(pg_temp.now_is('walked'), 'in_progress', 'on hold');
select public.task_resume(pg_temp.fx('walked'));
select is(pg_temp.now_is('walked'), 'in_progress', 'and on again');
select pg_temp.as_member('staff');
select public.task_submit_done(pg_temp.fx('walked'), 'v1');
select is(pg_temp.now_is('walked'), 'submitted', 'handed in');
select pg_temp.as_member('admin');
select public.task_review(pg_temp.fx('walked'), 'rejected', 'Again');
select is(pg_temp.now_is('walked'), 'changes_requested', 'sent back');
select pg_temp.as_member('staff');
select public.task_submit_done(pg_temp.fx('walked'), 'v2');
select pg_temp.as_member('admin');
select public.task_review(pg_temp.fx('walked'), 'approved');
select is(pg_temp.now_is('walked'), 'admin_approved', 'checked by the Admin');
select pg_temp.as_member('owner');
select public.task_review(pg_temp.fx('walked'), 'approved');
select is(pg_temp.now_is('walked'), 'completed +completed', 'completed: its date is set');
select public.task_reopen(pg_temp.fx('walked'), 'One more');
select is(pg_temp.now_is('walked'), 'in_progress', 'reopened: the date is cleared');
select public.task_cancel(pg_temp.fx('walked'), 'Not needed');
select is(pg_temp.now_is('walked'), 'cancelled +cancelled', 'cancelled: its date is set');
select public.task_reopen(pg_temp.fx('walked'), 'Needed after all');
select is(pg_temp.now_is('walked'), 'todo', 'reopened from there: cleared too');
-- The Owner's own, which ends in one step, and a finished one that is archived.
insert into fx values ('own', public.task_create('Own 239', null, pg_temp.fx('type'), null, 'medium', now() + interval '3 days',
  array[pg_temp.fx('owner')], pg_temp.fx('owner'), null));
select public.task_submit_done(pg_temp.fx('own'), 'done');
select is(pg_temp.now_is('own'), 'completed +completed', 'the Owner''s own, done in one step');
select pg_temp.as_system();
update public.tasks set archived_at = now() where id = pg_temp.fx('own');
select is(pg_temp.now_is('own'), 'completed +completed', 'archived: neither changes');
update public.tasks set archived_at = null where id = pg_temp.fx('own');
select is(pg_temp.now_is('own'), 'completed +completed', 'nor when it comes back');

-- 3. The same tasks, for each role -----------------------------------------------------------------------
-- Every state, for each of: the Crew member's, one they were taken off, the Admin's client's, the Admin's to
-- check, one another Admin took over, the Owner's own.
create temporary table made as
  select gen_random_uuid() as id, s.s as state, k.k from unnest(enum_range(null::public.task_state)) s(s),
    unnest(array['theirs', 'taken off', 'client', 'to check', 'replaced', 'own']) k(k);
insert into public.tasks (id, org_id, title, task_type_id, priority, due_at, state, created_by, primary_owner_id, approving_admin_id,
  admin_step, client_id, completed_at, cancelled_at, cancelled_reason, archived_at)
select m.id, pg_temp.fx('org'), 'Made 239 ' || m.k, pg_temp.fx('type'), 'medium', now() + interval '2 days', m.state, pg_temp.fx('owner'),
  case when m.k = 'own' then pg_temp.fx('owner') else pg_temp.fx('staff') end,
  case when m.k = 'to check' then pg_temp.fx('admin') when m.k = 'replaced' then pg_temp.fx('owner') end, 'none',
  case when m.k in ('client', 'own') then pg_temp.fx('client') end,
  case when m.state = 'completed' then now() end, case when m.state = 'cancelled' then now() end,
  case when m.state = 'cancelled' then 'Reason 239' end, case when m.k = 'client' and m.state = 'completed' then now() end
from made m;
insert into public.task_assignees (task_id, member_id, is_primary, removed_at)
select m.id, case when m.k = 'own' then pg_temp.fx('owner') else pg_temp.fx('staff') end, m.k <> 'taken off',
  case when m.k = 'taken off' then now() end from made m;
create function pg_temp.same(k text) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.as_member(k);
  select format('open %s, finished %s', count(*) filter (where part = 'open'), count(*) filter (where part = 'finished'))
      || coalesce(' but not the same: ' || string_agg(id::text, ' ') filter (where by_state is distinct from by_date), '')
    into v
  from (
    select part, coalesce(a.id, b.id) as id, a.id as by_state, b.id as by_date from
      (select 'open' as part, t.id from public.tasks t where t.state not in ('completed', 'cancelled')
       union all select 'finished', t.id from public.tasks t where t.state in ('completed', 'cancelled')) a
    full join
      (select 'open' as part, t.id from public.tasks t where t.completed_at is null and t.cancelled_at is null
       union all select 'finished', t.id from public.tasks t where t.completed_at is not null or t.cancelled_at is not null) b
    using (part, id)) x;
  perform pg_temp.as_system();
  return v;
end;
$$;
create function pg_temp.seen(k text) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.as_member(k);
  select string_agg(kind, ', ' order by kind) into v from (select distinct replace(t.title, 'Made 239 ', '') as kind from public.tasks t where t.title like 'Made 239 %') x;
  perform pg_temp.as_system();
  return v;
end;
$$;
select unalike(pg_temp.same(k), '%not the same%', k || ': by the dates, exactly the tasks of the state')
from unnest(array['owner', 'admin', 'staff', 'gone']) k;
select is(pg_temp.seen('owner'), 'client, own, replaced, taken off, theirs, to check', 'the Owner sees all of them');
select is(pg_temp.seen('admin'), 'client, to check', 'the Admin their client''s and the ones to check; not the replaced one''s, not the Owner''s own');
select is(pg_temp.seen('staff'), 'client, replaced, theirs, to check', 'the Crew member what they are on, not what they were taken off');
select is(pg_temp.seen('gone'), null, 'an account that is switched off none');

-- 4. Asked for the open ones only ------------------------------------------------------------------------
create function pg_temp.asked(k text, sql text) returns bigint language plpgsql as $$
declare
  v_before bigint;
  n bigint;
begin
  select coalesce(sum(s.calls), 0) into v_before from pg_stat_xact_user_functions s where s.schemaname = 'app' and s.funcname = 'task_visible';
  perform pg_temp.as_member(k);
  execute sql into n;
  perform pg_temp.as_system();
  return (select coalesce(sum(s.calls), 0) from pg_stat_xact_user_functions s where s.schemaname = 'app' and s.funcname = 'task_visible') - v_before;
end;
$$;
set local track_functions = 'pl';
create temporary table tally as select count(*) filter (where completed_at is null and cancelled_at is null) as open_tasks,
  count(*) filter (where completed_at is not null or cancelled_at is not null) as finished_tasks from public.tasks;
\set open_list 'select count(*) from public.tasks t where t.state not in (''completed'', ''cancelled'') and t.completed_at is null and t.cancelled_at is null'
\set to_decide 'select count(*) from public.tasks t where (t.state = ''admin_approved'' or t.state = ''submitted'') and t.state not in (''completed'', ''cancelled'') and t.completed_at is null and t.cancelled_at is null'
\set finished_list 'select count(*) from public.tasks t where t.state in (''completed'', ''cancelled'') and (t.completed_at is not null or t.cancelled_at is not null)'
select is(pg_temp.asked(k, :'open_list'), (select open_tasks from tally), k || ': the open list asks for each open task, once')
from unnest(array['owner', 'admin', 'staff']) k;
select is(pg_temp.asked('admin', :'to_decide'), (select open_tasks from tally), 'what waits for a decision too');
select is(pg_temp.asked('staff', :'finished_list'), (select finished_tasks from tally), 'and the finished list for the finished ones');
-- Many more finished ones change nothing for the open list.
insert into public.tasks (org_id, title, task_type_id, priority, due_at, state, created_by, primary_owner_id, completed_at)
select pg_temp.fx('org'), 'Past 239', pg_temp.fx('type'), 'medium', now() - interval '9 days', 'completed', pg_temp.fx('owner'), pg_temp.fx('staff'), now()
from generate_series(1, 400);
select is(pg_temp.asked(k, :'open_list'), (select open_tasks from tally), k || ': the same with 400 finished ones more')
from unnest(array['owner', 'admin', 'staff']) k;

-- Its two indexes, each over exactly one of the two.
select is((select string_agg(i.indexname || ': ' || substring(i.indexdef from 'btree .*'), E'\n' order by i.indexname) from pg_indexes i
           where i.schemaname = 'public' and i.indexname in ('tasks_open_due_idx', 'tasks_finished_updated_idx')),
  E'tasks_finished_updated_idx: btree (updated_at DESC) WHERE ((completed_at IS NOT NULL) OR (cancelled_at IS NOT NULL))\n'
  || 'tasks_open_due_idx: btree (due_at) WHERE ((completed_at IS NULL) AND (cancelled_at IS NULL))',
  'the open ones by deadline, the finished ones by their last change');

select * from finish();
rollback;
