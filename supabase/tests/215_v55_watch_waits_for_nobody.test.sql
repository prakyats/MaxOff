-- v5.5 pasted Google Drive links, the five-minute watch and its locks (migration v55_drive_links_handed_in; WORKFLOWS §5D):
-- app.drive_links_watch keeps tasks.copying_since by the clock, for many tasks in one transaction. It must never wait for a
-- task somebody is changing (that one may wait for a task the watch already holds: a deadlock): it leaves it for its next run.
-- Built like 14: the tasks are committed through c0 and removed at both ends; A holds the first task, B runs the watch.
begin;
create extension if not exists pgtap with schema extensions;
create extension if not exists dblink with schema extensions;
select plan(4);

create function pg_temp.conninfo() returns text language sql stable as $$
  select format('hostaddr=%s port=%s dbname=%s user=postgres password=postgres',
                host(inet_server_addr()), inet_server_port(), current_database());
$$;
create function pg_temp.id(k text) returns uuid language sql immutable as $$
  select case k when 'held' then '00000000-0000-4000-8000-000000215001'::uuid when 'free' then '00000000-0000-4000-8000-000000215002'::uuid end;
$$;
create function pg_temp.cleanup() returns void language sql as $$
  select extensions.dblink_exec('c0', format($q$
    delete from public.task_reminders where task_id in (%1$L, %2$L);
    delete from public.tasks where id in (%1$L, %2$L);
    delete from public.activity_log where entity = 'tasks' and entity_id in (%1$L, %2$L);
  $q$, pg_temp.id('held'), pg_temp.id('free')));
$$;
-- B runs the watch, gives up on a lock after 3 seconds, and says which of the two it has put right; nothing is kept.
create function pg_temp.watch() returns text language plpgsql as $$
declare
  v text;
begin
  perform extensions.dblink_exec('b', 'begin');
  perform extensions.dblink_exec('b', 'set local lock_timeout = ''3s''');
  begin
    perform * from extensions.dblink('b', 'select app.drive_links_watch(now())') as t(n integer);
    select 'ran, put right: ' || coalesce(t.k, 'none') into v from extensions.dblink('b', format($q$
      select string_agg(case id when %1$L then 'held' else 'free' end, ', ' order by id) from public.tasks
      where id in (%1$L, %2$L) and copying_since is null $q$, pg_temp.id('held'), pg_temp.id('free'))) as t(k text);
  exception when others then
    v := sqlerrm;
  end;
  perform extensions.dblink_exec('b', 'rollback');
  return v;
end;
$$;

select extensions.dblink_connect('c0', pg_temp.conninfo());
select extensions.dblink_connect('a', pg_temp.conninfo());
select extensions.dblink_connect('b', pg_temp.conninfo());
select pg_temp.cleanup();
-- Both say that a link of theirs is still being copied, and neither has one.
select extensions.dblink_exec('c0', format($q$
  insert into public.tasks (id, org_id, title, task_type_id, priority, due_at, state, created_by, primary_owner_id, admin_step, copying_since)
  select x.id, m.org_id, 'Watch 215', (select t.id from public.task_types t where t.org_id = m.org_id and t.kind = 'normal' order by t.position limit 1),
         'medium', now() + interval '3 days', 'todo', m.id, m.id, 'none', now() - interval '1 hour'
  from public.members m, (values (%1$L::uuid), (%2$L::uuid)) x(id) where m.id = '10000000-0000-4000-8000-000000000001'
$q$, pg_temp.id('held'), pg_temp.id('free')));

select extensions.dblink_exec('a', 'begin');
select is((select k from extensions.dblink('a', format('select title from public.tasks where id = %L for no key update', pg_temp.id('held'))) as t(k text)),
  'Watch 215', 'somebody is changing the first task');
create temporary table while_held as select pg_temp.watch() as says;
select is((select says from while_held), 'ran, put right: free', 'the watch waits for nobody: it puts the other task right, and leaves this one');
select is(extensions.dblink_exec('a', 'rollback'), 'ROLLBACK', 'the first task is let go');
select is(pg_temp.watch(), 'ran, put right: held, free', 'the next run puts it right too');

select pg_temp.cleanup();
select extensions.dblink_disconnect('a');
select extensions.dblink_disconnect('b');
select extensions.dblink_disconnect('c0');

select * from finish();
rollback;
