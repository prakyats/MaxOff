-- v5.5 pasted Google Drive links (migration v55_drive_links; DATA-MODEL §8c, WORKFLOWS §5D, PERMISSIONS §1): who may
-- paste, start, leave out, put back and try again, for every role and state; the copier's side step by step, against
-- the answers a Worker would report: a folder with folders in it, one file, a private link, copying turned off,
-- shortcuts, files the studio owns, a wrong copy, an original that changed, Google's daily limit, a full Drive, a run
-- that died, the lease, the second listing, a task marked done or cancelled meanwhile, and a copy that stops.
-- Neutral names, example.com addresses and made-up ids only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(208);

create temporary table fx (key text primary key, id uuid);
insert into fx values
  ('owner',    '10000000-0000-4000-8000-000000000001'),
  ('gone',     '10000000-0000-4000-8000-000000000004'),
  ('adm_c',    '00000000-0000-4000-8000-000000212001'),
  ('adm_l',    '00000000-0000-4000-8000-000000212002'),
  ('adm_x',    '00000000-0000-4000-8000-000000212003'),
  ('crew',     '00000000-0000-4000-8000-000000212004'),
  ('crew2',    '00000000-0000-4000-8000-000000212005'),
  ('crew_k',   '00000000-0000-4000-8000-000000212006'),
  ('crew_out', '00000000-0000-4000-8000-000000212007'),
  ('free',     '00000000-0000-4000-8000-000000212008'),
  ('client',   '00000000-0000-4000-8000-000000212020'),
  ('type_off', '00000000-0000-4000-8000-000000212030');
insert into fx select 'org', id from public.organizations order by created_at limit 1;
insert into fx select 'type', id from public.task_types
where org_id = (select id from fx where key = 'org') and kind = 'normal' order by position limit 1;
grant select, insert, update, delete on fx to authenticated, service_role, anon;
create function pg_temp.fx(k text) returns uuid language sql stable as $$ select id from fx where key = k; $$;
create function pg_temp.act_as(who text) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
  if who in ('service_role', 'anon') then
    perform set_config('request.jwt.claims', json_build_object('role', who)::text, true);
    perform set_config('role', who, true);
  elsif who <> 'system' then
    perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.fx(who), 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
  end if;
end;
$$;
create function pg_temp.code(sql text) returns text language plpgsql as $$
begin
  execute sql;
  return 'yes';
exception when others then
  return sqlerrm;
end;
$$;
create function pg_temp.words(sql text) returns text language plpgsql as $$
declare
  v text;
begin
  execute sql;
  return null;
exception when others then
  get stacked diagnostics v = pg_exception_detail;
  return v;
end;
$$;
create function pg_temp.undone(sql text) returns text language plpgsql as $$
declare
  v text;
begin
  v := pg_temp.code(sql);
  raise exception 'undo';
exception when raise_exception then
  return v;
end;
$$;
-- Someone pastes a link (its id made up from its key), nothing kept.
create function pg_temp.src(k text) returns text language sql immutable as $$ select 'src-' || rpad(k, 24, '_'); $$;
create function pg_temp.may_paste(who text, task text, behalf text default null) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.act_as(who);
  v := pg_temp.undone(format('select public.drive_link_paste(%L, %L, null, %L)', pg_temp.fx(task), pg_temp.src('try'), pg_temp.fx(behalf)));
  perform pg_temp.act_as('system');
  return v;
end;
$$;
create function pg_temp.pastes(k text, who text, task text, behalf text default null) returns void language plpgsql as $$
declare
  v uuid;
begin
  perform pg_temp.act_as(who);
  v := public.drive_link_paste(pg_temp.fx(task), pg_temp.src(k), null, pg_temp.fx(behalf));
  perform pg_temp.act_as('system');
  insert into fx values (k, v) on conflict (key) do update set id = excluded.id;
end;
$$;
create function pg_temp.does(who text, what text, k text, behalf text default null) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.act_as(who);
  v := pg_temp.code(format('select public.drive_link_%s(%L, %L)', what, pg_temp.fx(k), pg_temp.fx(behalf)));
  perform pg_temp.act_as('system');
  return v;
end;
$$;
create function pg_temp.l(k text) returns public.drive_links language sql stable security definer as $$
  select d.* from public.drive_links d where d.id = pg_temp.fx(k);
$$;
create function pg_temp.i(link text, item text) returns public.drive_link_items language sql stable security definer as $$
  select x.* from public.drive_link_items x where x.link_id = pg_temp.fx(link) and x.source_id = pg_temp.src(item);
$$;
-- The Worker's hands: hold a link, ask what is next, report.
create temporary table lease (key text primary key, id uuid);
grant select, insert, update, delete on lease to service_role;
create function pg_temp.holds(k text) returns boolean language plpgsql as $$
declare
  v uuid;
begin
  perform pg_temp.act_as('service_role');
  select c.lease into v from public.drive_links_claim(pg_temp.fx(k)) c;
  if v is not null then
    insert into lease values (k, v) on conflict (key) do update set id = excluded.id;
  end if;
  perform pg_temp.act_as('system');
  return v is not null;
end;
$$;
create function pg_temp.lets_go(k text) returns void language plpgsql as $$
begin
  perform pg_temp.act_as('service_role');
  perform public.drive_link_release(pg_temp.fx(k), (select id from lease where key = k));
  perform pg_temp.act_as('system');
end;
$$;
create sequence pg_temp.ids;
grant usage on sequence pg_temp.ids to service_role;
create function pg_temp.next(k text, slots integer default 3) returns jsonb language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.act_as('service_role');
  v := public.drive_link_next(pg_temp.fx(k), (select id from lease where key = k),
         (select array_agg('made-' || lpad(nextval('pg_temp.ids')::text, 6, '0')) from generate_series(1, 20)), slots);
  perform pg_temp.act_as('system');
  return v;
end;
$$;
create function pg_temp.reports(k text, fn text, args text) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.act_as('service_role');
  begin
    execute format('select public.drive_link_%s(%L, %L, %s)::text', fn, pg_temp.fx(k), (select id from lease where key = k), args) into v;
  exception when others then
    v := sqlerrm;
  end;
  perform pg_temp.act_as('system');
  return v;
end;
$$;
-- A source folder's page: name:kind:size pairs, the md5 made from the name.
create function pg_temp.page(items text[], more jsonb default '{}'::jsonb) returns jsonb language sql stable as $$
  select jsonb_agg(jsonb_build_object('id', pg_temp.src(split_part(x, ':', 1)), 'name', split_part(x, ':', 1), 'kind', split_part(x, ':', 2),
           'size', nullif(split_part(x, ':', 3), '')::bigint, 'md5', case when split_part(x, ':', 2) = 'file' then md5(split_part(x, ':', 1)) end,
           'owned', false, 'can_copy', true, 'can_list', true, 'changed_at', now() - interval '1 day', 'arrived_at', now() - interval '1 day')
         || coalesce(more -> split_part(x, ':', 1), '{}'::jsonb))
  from unnest(items) x;
$$;
create function pg_temp.lists(k text, folder text, items text[], more jsonb default '{}'::jsonb, closed integer default 0) returns text language sql as $$
  select pg_temp.reports(k, 'listed', format('%L, %L::jsonb, true, %s', (pg_temp.i(k, folder)).id, coalesce(pg_temp.page(items, more), '[]'::jsonb), closed));
$$;
-- Google makes the copy asked for, whole.
create function pg_temp.copies(k text, item text, size bigint default null, md5 text default null, source text default 'null') returns text
language plpgsql as $$
declare
  x public.drive_link_items := pg_temp.i(k, item);
begin
  return pg_temp.reports(k, 'copied', format('%L, %L::jsonb, %s', x.id,
    jsonb_build_object('id', coalesce(x.drive_id, 'doc-' || item), 'size', coalesce(size, x.size_bytes), 'md5', coalesce(md5, x.md5)), source));
end;
$$;
create function pg_temp.told(who text, p_kind text) returns bigint language sql stable security definer as $$
  select count(*) from public.notifications n where n.recipient_id = pg_temp.fx(who) and n.kind = p_kind;
$$;
-- What their last notice of a kind says.
create function pg_temp.words(who text, p_kind text) returns text language sql stable security definer as $$
  select n.title || ' / ' || n.body from public.notifications n where n.recipient_id = pg_temp.fx(who) and n.kind = p_kind
  order by n.created_at desc, n.body desc limit 1;
$$;
create function pg_temp.names(v jsonb) returns text[] language sql immutable as $$
  select array_agg(x ->> 'name' order by x ->> 'name') from jsonb_array_elements(v -> 'items') x;
$$;
grant execute on all functions in schema pg_temp to authenticated, service_role, anon;

insert into auth.users (id, email) select id, key || '-212@example.com' from fx where key like 'adm\_%' or key like 'crew%';
insert into public.members (id, org_id, full_name, email, role, status, engagement, joined_at)
select pg_temp.fx(k), pg_temp.fx('org'), n, k || '-212@example.com', r::public.member_role, 'active', 'permanent', now() - interval '60 days'
from (values ('adm_c', 'Cora Maker', 'admin'), ('adm_l', 'Lea Client', 'admin'), ('adm_x', 'Xan Outside', 'admin'),
             ('crew', 'Jo Primary', 'staff'), ('crew2', 'Bea Second', 'staff'), ('crew_k', 'Kay Crewcoord', 'staff'),
             ('crew_out', 'Pat Away', 'staff')) v(k, n, r);
insert into public.members (id, org_id, full_name, email, role, status, engagement, joined_at)
values (pg_temp.fx('free'), pg_temp.fx('org'), 'Fen Free', null, 'staff', 'active', 'freelance', now() - interval '60 days');
insert into public.member_coordinators (member_id, coordinator_id) values (pg_temp.fx('free'), pg_temp.fx('crew_k'));
insert into public.clients (id, org_id, name, state, admin_id, activated_at)
values (pg_temp.fx('client'), pg_temp.fx('org'), 'Links client 212', 'active', pg_temp.fx('adm_l'), now());
insert into public.task_types (id, org_id, name, kind, shows_on_calendar, has_location, position, has_handin)
values (pg_temp.fx('type_off'), pg_temp.fx('org'), 'No files 212', 'normal', false, false, 'z212', false);
delete from public.drive_account where org_id = pg_temp.fx('org');
insert into public.drive_account (org_id, google_email, google_sub, refresh_token_encrypted, state, connected_by, connected_at,
                                  scopes, oauth_app, quota_total_bytes, quota_used_bytes, quota_checked_at)
values (pg_temp.fx('org'), 'studio@example.com', 'sub-a', 'sealed', 'connected', pg_temp.fx('owner'), now(),
        array['https://www.googleapis.com/auth/drive'], 'personal', 2000000000000, 1000000000000, now());
create function pg_temp.make(k text, primary_k text, assignees text[], client text default null, type_k text default 'type', by text default 'adm_c')
returns void language plpgsql as $$
declare
  v uuid;
begin
  insert into public.tasks (org_id, title, task_type_id, priority, due_at, state, created_by, primary_owner_id, admin_step, client_id)
  values (pg_temp.fx('org'), 'Links 212 ' || k, pg_temp.fx(type_k), 'medium', now() + interval '3 days', 'todo', pg_temp.fx(by),
          pg_temp.fx(primary_k), 'none', pg_temp.fx(client)) returning id into v;
  insert into public.task_assignees (task_id, member_id, is_primary) select v, pg_temp.fx(a), a = primary_k from unnest(assignees) a;
  insert into fx values (k, v);
end;
$$;
select pg_temp.make('t', 'crew', array['crew', 'crew2', 'free'], 'client');
select pg_temp.make('owner_on', 'crew', array['crew', 'owner']);
select pg_temp.make('off', 'crew', array['crew'], null, 'type_off');
select pg_temp.make('one', 'crew', array['crew']);
select pg_temp.make('trouble', 'crew', array['crew', 'crew2']);
select pg_temp.make('later', 'crew', array['crew']);
select pg_temp.make('cancel', 'crew', array['crew']);

-- 0. Nobody reads the tables -----------------------------------------------------------------------------------------------
select is((select count(*) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relrowsecurity
           and c.relname in ('drive_links', 'drive_link_items', 'drive_link_alerts')), 3::bigint, 'RLS on all three tables');
select is((select count(*) from pg_policy p join pg_class c on c.oid = p.polrelid where c.relname like 'drive\_link%'), 0::bigint, 'and no policy');
select is((select count(*) from unnest(array['anon', 'authenticated']) r, unnest(array['public.drive_links', 'public.drive_link_items', 'public.drive_link_alerts']) t
           where has_table_privilege(r, t, 'select, insert, update, delete, truncate, references, trigger')), 0::bigint, 'the API holds no privilege on any');
select is((select count(*) from unnest(array['drive_links_claim', 'drive_link_release', 'drive_link_next', 'drive_link_looked', 'drive_link_listed',
             'drive_link_placed', 'drive_link_made', 'drive_link_copied', 'drive_link_missed', 'drive_link_rests', 'drive_link_fails', 'drive_link_asided',
             'drive_link_cleaned', 'drive_link_waits']) f join pg_proc p on p.proname = f and p.pronamespace = 'public'::regnamespace
           where has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute')), 0::bigint,
  'the copier''s functions are the Worker''s alone');

-- 1. Who may paste -----------------------------------------------------------------------------------------------------------
select is(pg_temp.may_paste(w.who, w.task, w.behalf), w.want, w.label)
from (values
  ('crew', 't', null, 'yes', 'the primary owner pastes'),
  ('crew2', 't', null, 'yes', 'Crew on the task paste'),
  ('crew_k', 't', 'free', 'yes', 'a freelancer''s Crew coordinator pastes for them'),
  ('adm_c', 't', null, 'yes', 'the task''s Admin pastes, though not on it'),
  ('owner', 'owner_on', null, 'yes', 'the Owner pastes on a task he is on'),
  ('owner', 't', null, 'FORBIDDEN', 'and not on the others'),
  ('adm_l', 't', null, 'FORBIDDEN', 'the client''s Admin: no'),
  ('adm_x', 't', null, 'FORBIDDEN', 'an Admin outside the task: no'),
  ('crew_out', 't', null, 'FORBIDDEN', 'Crew outside the task: no'),
  ('crew_k', 't', null, 'FORBIDDEN', 'a coordinator who isn''t on it, for themselves: no'),
  ('gone', 't', null, 'UNAUTHENTICATED', 'a deactivated member: no'),
  ('anon', 't', null, 'permission denied for function drive_link_paste', 'anon: no EXECUTE'),
  ('crew', 'off', null, 'INVALID_STATE', 'a type that takes no files: nobody')) w(who, task, behalf, want, label);
savepoint closed;
update public.tasks set state = 'submitted' where id = pg_temp.fx('t');
select is(pg_temp.may_paste('crew', 't') || ' ' || pg_temp.may_paste('adm_c', 't'), 'INVALID_STATE INVALID_STATE', 'from Mark done on, nobody');
rollback to savepoint closed;
savepoint narrow;
update public.drive_account set scopes = array['https://www.googleapis.com/auth/drive.file'] where org_id = pg_temp.fx('org');
select is(pg_temp.may_paste('crew', 't'), 'INVALID_STATE', 'connected without the permission to copy: not yet');
update public.drive_account set state = 'needs_reconnect' where org_id = pg_temp.fx('org');
select is(pg_temp.may_paste('crew', 't'), 'INVALID_STATE', 'nor while Drive waits to be reconnected');
rollback to savepoint narrow;
select pg_temp.act_as('crew');
select is(pg_temp.code(format('select public.drive_link_paste(%L, ''not an id'')', pg_temp.fx('t'))), 'VALIDATION', 'something that is no Drive id: VALIDATION');
select pg_temp.act_as('system');

-- 2. A folder, from the paste to the copy --------------------------------------------------------------------------------------
select pg_temp.pastes('day', 'crew2', 't');
select is((select row(state, version, pasted_by, started_at)::text from pg_temp.l('day')), row('checking', 1, pg_temp.fx('crew2'), null::timestamptz)::text,
  'pasted: being looked at, in the open version');
select pg_temp.act_as('crew');
select is(pg_temp.words(format('select public.drive_link_paste(%L, %L)', pg_temp.fx('t'), pg_temp.src('day'))), 'Bea Second pasted this link here already.',
  'the same link again in this version is refused, naming who pasted it');
select pg_temp.act_as('crew2');
select is(pg_temp.words(format('select public.drive_link_paste(%L, %L)', pg_temp.fx('t'), pg_temp.src('day'))), 'You pasted this link here already.', 'or You');
select pg_temp.act_as('system');
select ok((select not (meta::text ~ 'src-') and meta ->> 'version' = '1' from public.activity_log where action = 'drive_link_pasted' and entity_id = pg_temp.fx('t')),
  'the history has the paste, never the link''s id');
select ok(pg_temp.holds('day'), 'the copier takes the link');
select ok(not pg_temp.holds('day'), 'one run at a time');
select is(pg_temp.next('day') ->> 'do', 'look', 'first it is looked at');
select is(pg_temp.reports('day', 'looked', $$'{"kind": "folder", "name": "Day 1", "owned": false}'$$), 'counting', 'a folder is counted');
select is((select jsonb_build_object('do', v -> 'do', 'source', v -> 'source_id') from pg_temp.next('day') v),
  jsonb_build_object('do', 'list', 'source', pg_temp.src('day')), 'the pasted folder is listed first');
select is(pg_temp.lists('day', 'day', array['cam a:folder', 'a.mp4:file:1000', 'b.mp4:file:2000', 'notes:doc', 'old:shortcut', 'mine.mp4:file:50', 'huge.mov:file:800000000000'],
  '{"mine.mp4": {"owned": true, "can_copy": false}}'), '7', 'seven new rows');
select is(pg_temp.lists('day', 'cam a', array['c.mp4:file:4000', 'locked.mp4:file:300'], '{"locked.mp4": {"can_copy": false}}', 2), '2', 'and two in the folder inside, with two a stranger can''t see');
select is(pg_temp.next('day'), '{"do": "nothing"}'::jsonb, 'then it waits for "the upload is finished"');
select is((select row(state, files_total, folders_total, bytes_total, files_refused, files_owned, not_open)::text from pg_temp.l('day')),
  row('ready', 7, 2, 800000007300, 3, 1, 2)::text, 'ready: what will be copied, what can''t be, and what is the studio''s already');
select is((select array_agg(name || ' ' || reason order by name) from public.drive_link_items where link_id = pg_temp.fx('day') and state = 'refused'),
  array['huge.mov too_big', 'locked.mp4 copy_off', 'old shortcut'], 'the ones that can''t be copied are named, each with its reason');
select is((select path from pg_temp.i('day', 'c.mp4')), 'cam a', 'a file keeps the folder it was in');

-- Start: whose tap it is
select is(pg_temp.does('crew_out', 'start', 'day'), 'NOT_FOUND', 'Crew outside the task can''t start it');
select is(pg_temp.does('adm_c', 'start', 'day'), 'FORBIDDEN', 'nor the Admin who didn''t paste it');
select is(pg_temp.does('crew', 'start', 'day'), 'yes', 'the primary owner may, though somebody else pasted it');
select is((select row(state, started_by)::text from pg_temp.l('day')), row('copying', pg_temp.fx('crew'))::text, 'it is being copied');
select is(pg_temp.does('crew2', 'start', 'day'), 'yes', 'a second tap changes nothing');
select is((select started_by from pg_temp.l('day')), pg_temp.fx('crew'), 'and keeps the first');

-- Where, then the folders, then the files
select is(pg_temp.next('day'), '{"do": "place"}'::jsonb, 'where does it go');
insert into public.handin_files (org_id, task_id, version, added_by, name, size_bytes, account_sub, drive_name)
values (pg_temp.fx('org'), pg_temp.fx('t'), 1, pg_temp.fx('crew'), 'Day 1', 1, 'sub-a', 'v1 - Day 1');
select is(pg_temp.reports('day', 'placed', $$'task-folder', 'sub-a'$$), 'v1 - Day 1 (2)', 'one naming rule: a file with that name is there already');
create temporary table step (key text primary key, v jsonb);
insert into step values ('make', pg_temp.next('day'));
select is((select row(v ->> 'do', v ->> 'used', pg_temp.names(v), v -> 'items' -> 0 ->> 'parent_id')::text from step where key = 'make'),
  row('make', '1', array['v1 - Day 1 (2)'], 'task-folder')::text, 'its own folder first, in the task''s folder');
select is((select drive_id from pg_temp.l('day')), (select v -> 'items' -> 0 ->> 'drive_id' from step where key = 'make'), 'under an id stored before Google is asked');
select is((pg_temp.next('day') -> 'items' -> 0 ->> 'drive_id'), (select drive_id from pg_temp.l('day')), 'asked again before it is made: the same id');
select is(pg_temp.reports('day', 'made', format('array[%L]::uuid[]', (pg_temp.i('day', 'day')).id)), '', 'made');
select is(pg_temp.names(pg_temp.next('day')), array['cam a'], 'then the folder inside it');
select is(pg_temp.reports('day', 'made', format('array[%L]::uuid[]', (pg_temp.i('day', 'cam a')).id)), '', 'made');
savepoint other_ways;
select is(pg_temp.next('day', 0), '{"do": "nothing"}'::jsonb, 'a run that only looks and lists copies nothing');
select is((select next_at from pg_temp.l('day')), now(), 'and leaves it due for the one that does');
update public.drive_account set copy_refused_since = now() where org_id = pg_temp.fx('org');
select is(pg_temp.names(pg_temp.next('day', 3)), array['a.mp4'], 'after a refusal one file asks for them all');
select is(pg_temp.reports('day', 'missed', format('%L, ''source_busy''', (pg_temp.i('day', 'a.mp4')).id)), 'waiting', 'an original opened too often today, says Google');
select is((select row(x.next_try_at, x.failing_since, l.problem)::text from pg_temp.i('day', 'a.mp4') x, pg_temp.l('day') l),
  row(now() + interval '1 hour', null::timestamptz, 'busy')::text, 'waits an hour, and that never counts as failing');
select is(pg_temp.reports('day', 'missed', format('%L, ''lost''', (pg_temp.i('day', 'a.mp4')).id)), 'waiting', 'a copy somebody deleted for good');
select is((select drive_id from pg_temp.i('day', 'a.mp4')), null, 'is asked for under a new id: Google gives none twice');
select is(pg_temp.reports('day', 'missed', format('%L, ''no_access''', (pg_temp.i('day', 'cam a')).id)), 'refused', 'a folder that was closed since');
select is((select array_agg(name || ' ' || reason order by name) from public.drive_link_items where link_id = pg_temp.fx('day') and path = 'cam a'),
  array['c.mp4 no_access', 'locked.mp4 copy_off'], 'takes what was still to come out of it with it');
select is(pg_temp.does('crew2', 'retry', 'day') || ' ' || (pg_temp.l('day')).state, 'INVALID_STATE copying', 'while the rest goes on');
select pg_temp.reports('day', 'fails', '''too_many''');
select is((select row(state, problem)::text from pg_temp.l('day')), row('failed', 'too_many')::text, 'more files than MaxOff copies: it ends, and says so');
rollback to savepoint other_ways;
insert into step values ('copy', pg_temp.next('day', 3));
select is((select row(v ->> 'do', pg_temp.names(v))::text from step where key = 'copy'), row('copy', array['a.mp4', 'b.mp4', 'notes'])::text, 'three at a time, the top first');
select is((select x ->> 'drive_id' from step, jsonb_array_elements(v -> 'items') x where key = 'copy' and x ->> 'name' = 'notes'), null, 'a Google document takes no chosen id');
select is(pg_temp.copies('day', 'a.mp4'), 'checked', 'a copy of the same size and checksum is right');
select is(pg_temp.copies('day', 'a.mp4'), 'checked', 'told twice: counted once');
select is(pg_temp.copies('day', 'notes'), 'checked', 'a document is right by being there');
select is((select row(files_copied, bytes_copied)::text from pg_temp.l('day')), row(2, 1000)::text, 'counted as they come in');
select is(pg_temp.reports('day', 'copied', format('%L, ''{"id": "somebody-elses", "size": 2000, "md5": "x"}''', (pg_temp.i('day', 'b.mp4')).id)), 'VALIDATION',
  'a copy under another id is not taken');

-- A checksum Google hasn't given yet, then a wrong copy and an original that changed
select is(pg_temp.reports('day', 'copied', format('%L, %L::jsonb', (pg_temp.i('day', 'b.mp4')).id,
  jsonb_build_object('id', (pg_temp.i('day', 'b.mp4')).drive_id, 'size', 2000))), 'copied', 'no checksum yet: asked again later, not wrong');
select is(pg_temp.names(pg_temp.next('day')), array['c.mp4'], 'the rest goes on meanwhile');
select is(pg_temp.copies('day', 'c.mp4', 3999), 'differs', 'a copy that differs: the original is read again first');
select is(pg_temp.reports('day', 'copied', format('%L, %L::jsonb, %L::jsonb', (pg_temp.i('day', 'c.mp4')).id,
  jsonb_build_object('id', (pg_temp.i('day', 'c.mp4')).drive_id, 'size', 3999, 'md5', repeat('a', 32)),
  jsonb_build_object('size', 5000, 'md5', repeat('b', 32), 'changed_at', now()))), 'again', 'it changed since: copied again');
select is((select row(state, again, drive_id, aside_id is not null, size_bytes, next_try_at)::text from pg_temp.i('day', 'c.mp4')),
  row('waiting', 1, null::text, true, 5000, now() + interval '10 minutes')::text, 'once it has been still for 10 minutes, under a new id');
select is((select problem from pg_temp.l('day')), 'arriving', 'and the link says files are still arriving');
select is((select row(v ->> 'do', v -> 'items' -> 0 ->> 'name')::text from pg_temp.next('day') v), row('aside', 'c.mp4')::text, 'the older copy gets a name that says so');
select is(pg_temp.reports('day', 'asided', format('array[%L]::uuid[]', (pg_temp.i('day', 'c.mp4')).id)), '', 'done');
select is(pg_temp.next('day'), '{"do": "nothing"}'::jsonb, 'nothing to do until then');
update public.drive_link_items set next_try_at = now() where link_id = pg_temp.fx('day') and state in ('waiting', 'copied');
select is((select row(v ->> 'do', v -> 'items' -> 0 ->> 'asked')::text from pg_temp.next('day') v), row('find', 'false')::text, 'the checksum is asked for again');
select is(pg_temp.copies('day', 'b.mp4'), 'checked', 'and it is right');
select is(pg_temp.names(pg_temp.next('day')), array['c.mp4'], 'the changed file is copied again');
select is(pg_temp.reports('day', 'copied', format('%L, %L::jsonb, %L::jsonb', (pg_temp.i('day', 'c.mp4')).id,
  jsonb_build_object('id', (pg_temp.i('day', 'c.mp4')).drive_id, 'size', 6000, 'md5', repeat('c', 32)),
  jsonb_build_object('size', 6000, 'md5', repeat('c', 32), 'changed_at', now()))), 'checked', 'the copy matches the original as it is now: right');
select is(pg_temp.next('day'), '{"do": "nothing"}'::jsonb, 'nothing is left');
select is((select row(state, files_copied, files_total, files_refused, relist_at, next_at)::text from pg_temp.l('day')),
  row('partly', 4, 7, 3, now() + interval '3 hours', now() + interval '3 hours')::text, 'four of seven, in part; the source is listed again in three hours');
select is((select meta - 'link_id' - 'name' - 'version' from public.activity_log where action = 'drive_link_copied' and entity_id = pg_temp.fx('t')),
  '{"files": 4, "of": 7, "bytes": 9000, "not_copied": 5}'::jsonb, 'one line in the history, with the numbers');
select is((select count(*) from public.notifications where kind like 'drive\_link%'), 0::bigint, 'and nobody is told: the row says it (owner, 22 Dec)');
select pg_temp.lets_go('day');

-- The second listing: a big file was still on its way
update public.drive_links set next_at = now(), relist_at = now() where id = pg_temp.fx('day');
select ok(pg_temp.holds('day'), 'three hours later');
select is(pg_temp.next('day') ->> 'do', 'list', 'the source is listed again');
select is(pg_temp.lists('day', 'day', array['cam a:folder', 'a.mp4:file:1000', 'b.mp4:file:2000', 'notes:doc', 'old:shortcut', 'mine.mp4:file:50', 'huge.mov:file:800000000000', 'late.mov:file:90000'],
  '{"mine.mp4": {"owned": true}}'), '1', 'only what is new is written');
select is(pg_temp.lists('day', 'cam a', array['c.mp4:file:6000', 'locked.mp4:file:300'], format('{"locked.mp4": {"can_copy": true}, "c.mp4": {"md5": "%s"}}', repeat('c', 32))::jsonb), '1',
  'and one whose owner allowed copying since');
select is((select row(v ->> 'do', pg_temp.names(v))::text from pg_temp.next('day') v), row('copy', array['late.mov', 'locked.mp4'])::text, 'both are copied');
select is((select state from pg_temp.l('day')), 'copying', 'the link says so');
select pg_temp.copies('day', 'late.mov'), pg_temp.copies('day', 'locked.mp4');
select pg_temp.next('day');
select is((select row(state, files_copied, relists, relist_at)::text from pg_temp.l('day')),
  row('partly', 6, 1, ((app.today_ist() + 1)::timestamp + interval '9 hours') at time zone 'Asia/Kolkata')::text, 'and once more the next morning at 9');
select pg_temp.lets_go('day');

-- 3. One file ------------------------------------------------------------------------------------------------------------------------
select pg_temp.pastes('solo', 'crew', 'one');
select is(pg_temp.does('crew', 'start', 'solo'), 'yes', 'started before it was even looked at');
select is((select state from pg_temp.l('solo')), 'checking', 'which is kept');
select pg_temp.holds('solo');
select is(pg_temp.reports('solo', 'looked', format('%L', jsonb_build_object('kind', 'file', 'name', 'final.mov', 'size', 700, 'md5', md5('final'), 'can_copy', true))), 'copying',
  'so it starts by itself once it is known');
select is(pg_temp.next('solo') ->> 'do', 'place', 'its place');
select is(pg_temp.reports('solo', 'placed', $$'task-folder', 'sub-a'$$), 'v1 - final.mov', 'a file goes straight into the task''s folder');
select is((select row(v ->> 'do', pg_temp.names(v), v -> 'items' -> 0 ->> 'parent_id')::text from pg_temp.next('solo') v), row('copy', array['v1 - final.mov'], 'task-folder')::text, 'under the version''s name');
select is(pg_temp.copies('solo', 'solo'), 'checked', 'copied');
select pg_temp.next('solo');
select is((select row(state, files_copied, relist_at, drive_id = (pg_temp.i('solo', 'solo')).drive_id)::text from pg_temp.l('solo')), row('done', 1, null::timestamptz, true)::text,
  'done; a single file isn''t listed again');
select pg_temp.lets_go('solo');

-- 4. Leave out and put back ----------------------------------------------------------------------------------------------------------
select is(pg_temp.does('crew_out', 'left_out', 'solo') || ' ' || pg_temp.does('adm_c', 'left_out', 'solo'), 'NOT_FOUND FORBIDDEN', 'not for anyone else to leave out');
select is(pg_temp.does('crew', 'left_out', 'solo'), 'yes', 'whoever pasted it leaves it out');
select is((select row(state, state_before, cleanup)::text from pg_temp.l('solo')), row('left_out', 'done', 'trash')::text, 'its copy is owed to Drive''s trash');
select is(pg_temp.does('crew', 'left_out', 'solo'), 'INVALID_STATE', 'once');
select is(pg_temp.does('crew', 'put_back', 'solo'), 'INVALID_STATE', 'it can''t come back before it is there');
select pg_temp.holds('solo');
select is((select row(v ->> 'do', v ->> 'name', v ->> 'parent_id', v ->> 'size', v ->> 'folder')::text from pg_temp.next('solo') v),
  row('trash', 'v1 - final.mov', 'task-folder', '700', 'false')::text, 'the one top item, with what the Worker checks it by first');
select is(pg_temp.reports('solo', 'cleaned', 'false, true, ''Drive said 500'''), '', 'Drive refuses');
select is((select row(cleanup, cleanup_failed_at is not null, v ->> 'do')::text from pg_temp.l('solo'), pg_temp.next('solo') v), row('trash', true, 'nothing')::text, 'still owed, and waits for Try again');
select is(pg_temp.does('crew', 'retry', 'solo'), 'yes', 'Try again');
select is(pg_temp.next('solo') ->> 'do', 'trash', 'asks for it again');
select pg_temp.reports('solo', 'cleaned', 'true');
select pg_temp.lets_go('solo');
select is(pg_temp.does('crew', 'put_back', 'solo'), 'yes', 'Put back');
select pg_temp.holds('solo');
select is(pg_temp.next('solo') ->> 'do', 'untrash', 'brings it out of the trash');
select pg_temp.reports('solo', 'cleaned', 'true');
select is((select row(state, left_out_at, trashed_at)::text from pg_temp.l('solo')), row('done', null::timestamptz, null::timestamptz)::text, 'and it is as it was');
select pg_temp.lets_go('solo');
savepoint gone_from_trash;
select pg_temp.does('crew', 'left_out', 'solo');
select pg_temp.holds('solo');
select pg_temp.reports('solo', 'cleaned', 'true');
select pg_temp.does('crew', 'put_back', 'solo');
select pg_temp.reports('solo', 'cleaned', 'true, false');
select is((select row(state, cleanup, trashed_at, cleanup_error)::text from pg_temp.l('solo')), row('left_out', null::text, null::timestamptz, 'gone')::text, 'gone from the trash: it stays left out and says so');
select is(pg_temp.does('crew', 'put_back', 'solo'), 'INVALID_STATE', 'and nothing is left to put back');
select pg_temp.pastes('solo', 'crew', 'one');
select is((select state from pg_temp.l('solo')), 'checking', 'the same link may be pasted again after it was left out');
rollback to savepoint gone_from_trash;

-- 5. What can go wrong ------------------------------------------------------------------------------------------------------------------
select pg_temp.pastes('shut', 'crew2', 'trouble');
select pg_temp.holds('shut');
select is(pg_temp.reports('shut', 'looked', $$'{"problem": "private", "name": "Secret name"}'$$), 'private', 'a link that isn''t open');
select is((select row(name, next_at)::text from pg_temp.l('shut')), row(null::text, now() + interval '1 day')::text, 'nothing of it is kept, and it is looked at again tomorrow');
select is((select row(v ->> 'do', (pg_temp.l('shut')).next_at)::text from pg_temp.next('shut') v), row('nothing', now() + interval '1 day')::text, 'not before');
select is(pg_temp.told('crew2', 'drive_link_needs_you') + pg_temp.told('crew', 'drive_link_needs_you') * 10, 1::bigint, 'whoever pasted it is told, and only they');
update public.drive_links set next_at = now() where id = pg_temp.fx('shut');
select is(pg_temp.next('shut') ->> 'do', 'look', 'the next day');
select pg_temp.reports('shut', 'looked', $$'{"problem": "private"}'$$);
select is(pg_temp.told('crew2', 'drive_link_needs_you'), 1::bigint, 'still closed: nothing more is said');
update public.drive_links set waiting_since = now() - interval '7 days' where id = pg_temp.fx('shut');
select is(pg_temp.reports('shut', 'looked', $$'{"problem": "private"}'$$), 'failed', 'after seven days it stops looking');
select is(pg_temp.does('crew2', 'retry', 'shut'), 'yes', 'Try again looks once more');
select is(pg_temp.reports('shut', 'looked', $$'{"kind": "folder", "name": "Now open"}'$$), 'counting', 'open now: counted');
select is(pg_temp.lists('shut', 'shut', array[]::text[]), '0', 'and empty');
select pg_temp.next('shut');
select is((select row(state, problem)::text from pg_temp.l('shut')), row('failed', 'empty')::text, 'no files behind it is never "copied"');
select pg_temp.lets_go('shut');
savepoint off_the_task;
update public.task_assignees set removed_at = now() where task_id = pg_temp.fx('trouble') and member_id = pg_temp.fx('crew2');
select is(app.drive_link_person(pg_temp.l('shut')), pg_temp.fx('crew'), 'somebody taken off the task isn''t told of it any more: the primary owner is');
rollback to savepoint off_the_task;
create function pg_temp.looked_as(k text, item text) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.pastes(k, 'crew', 'trouble');
  perform pg_temp.holds(k);
  perform pg_temp.reports(k, 'looked', format('%L', item));
  perform pg_temp.lets_go(k);
  select x.state || ' ' || coalesce(x.problem, '') into v from pg_temp.l(k) x;
  return v;
end;
$$;
grant execute on function pg_temp.looked_as(text, text) to service_role;
select is(pg_temp.looked_as(w.k, w.item), w.want, w.label)
from (values ('w1', '{"problem": "shortcut"}', 'failed shortcut', 'a shortcut: paste the folder itself'),
             ('w2', '{"kind": "file", "name": "x", "size": 1, "owned": true, "can_copy": true}', 'failed studio_owned', 'a file the studio has already'),
             ('w3', '{"kind": "file", "name": "x", "size": 1, "can_copy": false}', 'failed copy_off', 'its owner turned copying off'),
             ('w4', '{"kind": "file", "name": "x", "size": 750000000001, "can_copy": true}', 'failed too_big', 'more than Google copies at once')) w(k, item, want, label);
select is((select next_at from pg_temp.l('w3')), now() + interval '1 day', 'copying off is looked at again daily, as a closed link is');

-- Google's limits, a full Drive, and a file bigger than a day's allowance
create function pg_temp.started(k text, size bigint) returns void language plpgsql as $$
begin
  perform pg_temp.pastes(k, 'crew', 'later');
  perform pg_temp.does('crew', 'start', k);
  perform pg_temp.holds(k);
  perform pg_temp.reports(k, 'looked', format('%L', jsonb_build_object('kind', 'file', 'name', k || '.mov', 'size', size, 'md5', md5(k), 'can_copy', true)));
  perform pg_temp.reports(k, 'placed', '''task-folder'', ''sub-a''');
end;
$$;
grant execute on function pg_temp.started(text, bigint) to service_role;
savepoint limits;
select pg_temp.started('g1', 100);
select is(pg_temp.next('g1') ->> 'do', 'copy', 'a copy is asked for');
select is(pg_temp.reports('g1', 'rests', format('array[%L]::uuid[], ''busy''', (pg_temp.i('g1', 'g1')).id)), (now() + interval '1 minute')::text, 'Google is busy: a minute');
select is((select row(state, problem)::text from pg_temp.l('g1')) || (pg_temp.i('g1', 'g1')).state, row('copying', 'busy')::text || 'waiting', 'the link waits, the file with it');
select is(pg_temp.next('g1') ->> 'do', 'nothing', 'nothing is asked meanwhile');
update public.drive_account set copy_refused_since = now() - interval '61 minutes', copy_paused_until = now() - interval '1 second' where org_id = pg_temp.fx('org');
select is(pg_temp.next('g1') ->> 'do', 'copy', 'then it is asked again');
select is(pg_temp.reports('g1', 'rests', format('array[%L]::uuid[], ''busy''', (pg_temp.i('g1', 'g1')).id)), (now() + interval '1 hour')::text, 'an hour of refusals is the day''s limit: hourly from now on');
select is((select problem from pg_temp.l('g1')), 'daily_limit', 'and the link says so');
select is(pg_temp.told('crew', 'drive_link_paused') + pg_temp.told('adm_c', 'drive_link_paused'), 2::bigint, 'whoever pasted it and the task''s Admin are told');
select is(pg_temp.words('crew', 'drive_link_paused'), 'Copying carries on tomorrow: ' || (select title from public.tasks where id = pg_temp.fx('later'))
  || ' / Google allows only so much copying in a day. The rest of the files carry on by themselves. You don''t need to do anything.', 'in these words');
select pg_temp.reports('g1', 'rests', format('array[%L]::uuid[], ''daily_limit''', (pg_temp.i('g1', 'g1')).id));
select is(pg_temp.told('crew', 'drive_link_paused'), 1::bigint, 'once a day');
update public.drive_account set copy_paused_until = now() - interval '1 second' where org_id = pg_temp.fx('org');
select pg_temp.next('g1');
select is(pg_temp.copies('g1', 'g1'), 'checked', 'one that goes through');
select is((select row(copy_refused_since, copy_paused_until)::text from public.drive_account where org_id = pg_temp.fx('org')), row(null::timestamptz, null::timestamptz)::text, 'ends it for everyone');
rollback to savepoint limits;
savepoint room;
update public.drive_account set quota_used_bytes = 1700000000000 where org_id = pg_temp.fx('org');
select pg_temp.started('g2', 200000000000);
update public.drive_account set quota_checked_at = now() - interval '1 second' where org_id = pg_temp.fx('org');
select is(pg_temp.next('g2') ->> 'do', 'space', 'the space was read before the link last moved: Google is asked again before anybody is refused');
select isnt((select problem from pg_temp.l('g2')), 'no_room', 'and nobody is told yet');
update public.drive_account set quota_checked_at = now() where org_id = pg_temp.fx('org');
select pg_temp.next('g2');
select is((select row(state, problem)::text from pg_temp.l('g2')), row('failed', 'no_room')::text, 'it doesn''t fit with a tenth of the Drive left free: refused, nothing waits');
select is((select array_agg(distinct kind || ' ' || (recipient_id = pg_temp.fx('owner'))) from public.notifications where entity_id = pg_temp.fx('later')),
  array['drive_link_no_room true'], 'only the Owner is told, who can make room');
select is(pg_temp.words('owner', 'drive_link_no_room'), 'Studio Drive is too full: ' || (select title from public.tasks where id = pg_temp.fx('later'))
  || ' / The files from the pasted Drive link don''t fit. Free up space in the studio''s Google Drive, then tap Try again on the link.', 'in these words');
rollback to savepoint room;
savepoint room_before_start;
update public.drive_account set quota_used_bytes = 1700000000000 where org_id = pg_temp.fx('org');
select pg_temp.pastes('g2b', 'crew', 'later');
select pg_temp.holds('g2b');
select pg_temp.reports('g2b', 'looked', format('%L', jsonb_build_object('kind', 'file', 'name', 'g2b.mov', 'size', 200000000000, 'md5', md5('g2b'), 'can_copy', true)));
update public.drive_account set quota_checked_at = now() - interval '1 second' where org_id = pg_temp.fx('org');
select is(pg_temp.next('g2b') ->> 'do', 'space', 'before anybody said "copy it", too');
update public.drive_account set quota_checked_at = now() where org_id = pg_temp.fx('org');
select pg_temp.next('g2b');
select is((select row(state, problem)::text from pg_temp.l('g2b')), row('failed', 'no_room')::text,
  'it doesn''t fit: refused as soon as its size is known, before anybody says "copy it"');
select is(pg_temp.told('owner', 'drive_link_no_room'), 1::bigint, 'and the Owner is told then');
select is(pg_temp.does('adm_c', 'retry', 'g2b') || ' ' || pg_temp.does('crew_out', 'retry', 'g2b') || ' ' || pg_temp.does('owner', 'left_out', 'g2b')
  || ' ' || pg_temp.does('owner', 'start', 'g2b'), 'FORBIDDEN NOT_FOUND FORBIDDEN FORBIDDEN', 'nobody else tries again, and the Owner does nothing else with it');
update public.drive_account set quota_used_bytes = 1000000000000 where org_id = pg_temp.fx('org');
select is(pg_temp.does('owner', 'retry', 'g2b'), 'yes', 'the Owner, not on the task, made room: Try again is theirs');
select is((select state from pg_temp.l('g2b')), 'counting', 'it is counted again');
select pg_temp.next('g2b');
select is((select row(state, problem)::text from pg_temp.l('g2b')), row('ready', null::text)::text, 'and now it fits');
select is(pg_temp.does('owner', 'retry', 'g2b'), 'FORBIDDEN', 'and is theirs no longer');
update public.drive_links set state = 'failed', problem = 'no_room' where id = pg_temp.fx('g2b');
update public.tasks set state = 'admin_approved', submitted_at = now(), submitted_by = pg_temp.fx('crew') where id = pg_temp.fx('later');
select is(pg_temp.does('owner', 'retry', 'g2b'), 'INVALID_STATE', 'nor once the task is marked done');
rollback to savepoint room_before_start;
savepoint big;
insert into public.handin_files (org_id, task_id, version, added_by, name, size_bytes, account_sub, state, drive_file_id, done_at, check_kind)
values (pg_temp.fx('org'), pg_temp.fx('later'), 1, pg_temp.fx('crew'), 'x', 200000000000, 'sub-a', 'done', 'dx', now(), 'size_only');
select pg_temp.started('g3', 600000000000);
select is(pg_temp.next('g3') ->> 'do', 'nothing', 'a 600 GB file waits when 200 GB came in today: Google takes 750 GB a day');
select is((select problem from pg_temp.l('g3')), 'daily_limit', 'as for the daily limit');
update public.handin_files set done_at = now() - interval '25 hours' where drive_file_id = 'dx';
select is(pg_temp.next('g3') ->> 'do', 'copy', 'and goes alone once that is a day ago');
rollback to savepoint big;

-- A run that died, and one that lost its lease
savepoint died;
select pg_temp.started('g4', 100);
select pg_temp.next('g4');
update public.drive_link_items set next_try_at = now() where link_id = pg_temp.fx('g4');
select is((select row(v ->> 'do', v -> 'items' -> 0 ->> 'asked')::text from pg_temp.next('g4') v), row('find', 'true')::text, 'asked for and never answered: looked for first, never asked twice');
select is(pg_temp.reports('g4', 'missed', format('%L, ''again''', (pg_temp.i('g4', 'g4')).id)), 'waiting', 'not there: asked for again');
select is((select drive_id is not null from pg_temp.i('g4', 'g4')), true, 'under the id it already has');
update public.drive_link_items set failing_since = now() - interval '24 hours' where link_id = pg_temp.fx('g4');
select is(pg_temp.reports('g4', 'missed', format('%L, ''again''', (pg_temp.i('g4', 'g4')).id)), 'refused', 'after 24 hours of failures it is given up');
update public.drive_links set lease_until = now() - interval '1 second' where id = pg_temp.fx('g4');
select is(pg_temp.reports('g4', 'missed', format('%L, ''again''', (pg_temp.i('g4', 'g4')).id)), 'CONFLICT', 'a run whose five minutes are over can write nothing');
rollback to savepoint died;

-- A step that is about no single file: looking, listing, making folders, the trash
savepoint steps;
select pg_temp.pastes('s1', 'crew', 'later');
create function pg_temp.waits(k text, busy boolean default false) returns interval language plpgsql as $$
declare
  v text;
begin
  update public.drive_links set next_at = now() where id = pg_temp.fx(k);
  perform pg_temp.holds(k);
  v := pg_temp.reports(k, 'waits', busy::text);
  return v::timestamptz - now();
end;
$$;
grant execute on function pg_temp.waits(text, boolean) to service_role;
select is(array[pg_temp.waits('s1'), pg_temp.waits('s1'), pg_temp.waits('s1'), pg_temp.waits('s1')],
  array['1 minute', '5 minutes', '15 minutes', '1 hour']::interval[], 'no answer: again after 1, 5 and 15 minutes, then hourly');
select is((select row(lease_token, state, problem)::text from pg_temp.l('s1')), row(null::uuid, 'checking', null::text)::text, 'the run let go of it');
update public.drive_links set moved_at = now() - interval '10 minutes', failing_since = now() - interval '20 minutes' where id = pg_temp.fx('s1');
select is(pg_temp.waits('s1'), interval '1 minute', 'it moved since: from the start');
select is(pg_temp.waits('s1', true), interval '5 minutes', 'Google is busy: as long');
select is((select problem from pg_temp.l('s1')), 'busy', 'and the link says so');
update public.drive_links set moved_at = now() - interval '2 days', failing_since = now() - interval '24 hours' where id = pg_temp.fx('s1');
select is(app.drive_links_watch(now()), 0, 'waiting for Google is never called stuck');
select is(pg_temp.waits('s1', true), interval '15 minutes', 'nor given up');
select is((select failing_since from pg_temp.l('s1')), now(), 'the 24 hours start after it');
update public.drive_links set moved_at = now() - interval '2 days', failing_since = now() - interval '24 hours', problem = null where id = pg_temp.fx('s1');
select is(pg_temp.waits('s1'), null, '24 hours of real failures');
select is((select row(state, problem, lease_token)::text from pg_temp.l('s1')), row('failed', 'gave_up', null::uuid)::text, 'end it, with Try again');
rollback to savepoint steps;
savepoint many;
select pg_temp.pastes('s2', 'crew', 'later');
select pg_temp.holds('s2');
select pg_temp.reports('s2', 'looked', $$'{"kind": "folder", "name": "Everything"}'$$);
do $$
declare
  v_folder uuid := (pg_temp.i('s2', 's2')).id;
begin
  for p in 1..21 loop
    perform pg_temp.reports('s2', 'listed', format('%L, %L::jsonb, false', v_folder,
      (select jsonb_agg(jsonb_build_object('id', format('many-%s-%s', p, n), 'name', n || '.jpg', 'kind', 'file', 'size', 1, 'md5', md5(n::text))) from generate_series(1, 1000) n)));
    exit when (pg_temp.l('s2')).state = 'failed';
  end loop;
end;
$$;
select is((select row(l.state, l.problem, count(*))::text from pg_temp.l('s2') l, public.drive_link_items i where i.link_id = l.id group by l.state, l.problem),
  row('failed', 'too_many', 21001)::text, 'more than 20,000 files: it stops there, before it has listed them all');
rollback to savepoint many;
savepoint in_turns;
select pg_temp.pastes('s3', 'crew', 'later');
select pg_temp.holds('s3');
update public.drive_links set next_at = now() - interval '1 hour' where id = pg_temp.fx('s3');
select pg_temp.reports('s3', 'release', 'true');
select is((select row(lease_token, next_at)::text from pg_temp.l('s3')), row(null::uuid, now())::text, 'a run whose time was up: due again, behind the others');
rollback to savepoint in_turns;

-- 6. The task moves on --------------------------------------------------------------------------------------------------------------------
select pg_temp.started('g5', 100);
select pg_temp.next('g5');
savepoint left_out_midway;
select pg_temp.does('crew', 'left_out', 'g5');
select is(pg_temp.copies('g5', 'g5'), 'checked', 'a copy that lands after Leave out is still recorded');
select is((select state from pg_temp.l('g5')), 'left_out', 'and the link stays left out');
select is(pg_temp.next('g5') ->> 'do', 'trash', 'so it goes to the trash with the rest');
rollback to savepoint left_out_midway;
savepoint left_out_unanswered;
select pg_temp.does('crew', 'left_out', 'g5');
select is(pg_temp.next('g5'), '{"do": "nothing"}'::jsonb, 'a copy Google never answered for is waited for first,');
select is((select next_at from pg_temp.l('g5')), now() + interval '10 minutes', 'or it would turn up after the rest is gone');
rollback to savepoint left_out_unanswered;
insert into public.task_submissions (task_id, version, submitted_by) values (pg_temp.fx('later'), 1, pg_temp.fx('crew'));
update public.tasks set state = 'admin_approved', submitted_at = now(), submitted_by = pg_temp.fx('crew') where id = pg_temp.fx('later');
savepoint sent_back;
update public.tasks set state = 'changes_requested' where id = pg_temp.fx('later');
select is((select version from pg_temp.l('g5')), 2, 'sent back before anything was copied: it belongs to the version that opens');
rollback to savepoint sent_back;
select is(pg_temp.does('crew', 'left_out', 'g5'), 'INVALID_STATE', 'handed in: nobody leaves a link out');
select is(pg_temp.copies('g5', 'g5'), 'checked', 'its file arrives after the hand-in');
select is((select version from pg_temp.l('g5')), 1, 'into the version handed in');
select is(pg_temp.told('adm_c', 'drive_link_late'), 0::bigint, 'nobody is told while more may come');
select is(pg_temp.next('g5'), '{"do": "nothing"}'::jsonb, 'the link is through');
select is(pg_temp.words('adm_c', 'drive_link_late'), 'Arrived after hand-in: ' || (select title from public.tasks where id = pg_temp.fx('later'))
  || ' / 1 file came in after the task was marked done.', 'the task''s Admin is told, with how many');
select is(pg_temp.told('crew', 'drive_link_late'), 0::bigint, 'and not the Crew');
select app.drive_link_late(pg_temp.fx('g5'));
select is(pg_temp.told('adm_c', 'drive_link_late'), 1::bigint, 'nothing new: nothing more is said');
update public.drive_links set files_copied = 3 where id = pg_temp.fx('g5');
select app.drive_link_late(pg_temp.fx('g5'));
select is((select array_agg(n.body order by n.body) from public.notifications n where n.recipient_id = pg_temp.fx('adm_c') and n.kind = 'drive_link_late'),
  array['1 file came in after the task was marked done.', '3 files came in after the task was marked done.'], 'more came later: said again');
select pg_temp.pastes('g6', 'crew', 'cancel');
select pg_temp.does('crew', 'start', 'g6');
update public.tasks set state = 'cancelled', cancelled_at = now(), cancelled_reason = 'No longer needed' where id = pg_temp.fx('cancel');
select is((select row(state, next_at)::text from pg_temp.l('g6')), row('stopped', null::timestamptz)::text, 'a cancelled task stops its copies');

-- 7. A copy that stops, and the job that runs every minute ---------------------------------------------------------------------------------
select pg_temp.make('still', 'crew2', array['crew2']);
select pg_temp.pastes('g7', 'crew2', 'still');
update public.drive_links set moved_at = now() - interval '29 minutes' where id = pg_temp.fx('g7');
select is(app.drive_links_watch(now()), 0, 'quiet for 29 minutes: nothing yet');
update public.drive_links set moved_at = now() - interval '31 minutes' where id = pg_temp.fx('g7');
select is(app.drive_links_watch(now()), 1, 'after 30 it is stuck');
select is(app.drive_links_watch(now()), 0, 'once');
select is(pg_temp.told('crew2', 'drive_link_stuck') + pg_temp.told('adm_c', 'drive_link_stuck'), 2::bigint, 'whoever pasted it and the task''s Admin are told');
select is(pg_temp.told('owner', 'drive_link_stuck'), 1::bigint, 'and the Owner, because nobody approves this one');
select is(pg_temp.words('adm_c', 'drive_link_stuck'), 'Copying has stopped: ' || (select title from public.tasks where id = pg_temp.fx('still'))
  || ' / Files from the pasted Drive link have not moved for 30 minutes. Tap Try again on the link. The task can be marked done without them.', 'in these words');
select pg_temp.make('still_checked', 'crew2', array['crew2']);
update public.tasks set approving_admin_id = pg_temp.fx('adm_c') where id = pg_temp.fx('still_checked');
select pg_temp.pastes('g8', 'crew2', 'still_checked');
update public.drive_links set moved_at = now() - interval '31 minutes' where id = pg_temp.fx('g8');
select app.drive_links_watch(now());
select is(row(pg_temp.told('crew2', 'drive_link_stuck'), pg_temp.told('adm_c', 'drive_link_stuck'), pg_temp.told('owner', 'drive_link_stuck'))::text,
  row(2, 2, 1)::text, 'where an Admin approves, the Owner isn''t told');
select is(pg_temp.does('crew2', 'retry', 'g7'), 'yes', 'Try again');
select is((select stuck_at from pg_temp.l('g7')), null, 'starts it over');
select pg_temp.act_as('service_role');
select is((select count(*) from public.drive_links_claim() c where c.link_id = pg_temp.fx('g7')), 1::bigint, 'the every-minute job takes what is due');
select pg_temp.act_as('system');
select is((select copier_ran_at from public.drive_account where org_id = pg_temp.fx('org')), now(), 'and says it is alive');
select is((select count(*) from cron.job where jobname = 'drive_links_watch' and schedule = '*/5 * * * *'), 1::bigint, 'the watch runs inside the database, every 5 minutes');

-- Nothing about a link in what people read ---------------------------------------------------------------------------------------------------
select is((select count(*) from public.activity_log where (meta::text || diff::text) ~ '(src-|made-|task-folder|sub-a)')
          + (select count(*) from public.notifications where (title || coalesce(body, '') || payload::text) ~ '(src-|made-|task-folder|\.mov|\.mp4)'),
  0::bigint, 'no address, id or file name in any history row or notice');

select * from finish();
rollback;
