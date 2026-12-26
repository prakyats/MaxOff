-- v5.5 pasted Google Drive links (migration v55_drive_links; DATA-MODEL §8c, WORKFLOWS §5D, PERMISSIONS §1): who may
-- paste, start, leave out, put back and try again, for every role and state; the copier's side step by step, against
-- the answers a Worker would report: a folder with folders in it, one file, a private link, copying turned off,
-- shortcuts, files the studio owns, a wrong copy, an original that changed, Google's daily limit, a full Drive, a run
-- that died, the lease, the second listing, a task marked done or cancelled meanwhile, a copy that stops; and what
-- people and Google do between the steps (8).
-- Neutral names, example.com addresses and made-up ids only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(442);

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
values (pg_temp.fx('org'), 'studio@example.com', 'sub-a', 'sealed', 'connected', pg_temp.fx('owner'), now() - interval '1 day',
        array['https://www.googleapis.com/auth/drive'], 'personal', 2000000000000, 1000000000000, now());
update public.drive_account set copier_ran_at = now() - interval '5 minutes' where org_id = pg_temp.fx('org');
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
             'drive_link_cleaned', 'drive_link_waits', 'drive_link_folder_gone']) f join pg_proc p on p.proname = f and p.pronamespace = 'public'::regnamespace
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
select is((select row(state, started_by)::text from pg_temp.l('day')), row('checking', pg_temp.fx('crew'))::text, 'the source is looked at again first: it is all there now, says the person');
select is(pg_temp.does('crew2', 'start', 'day'), 'yes', 'a second tap changes nothing');
select is((select started_by from pg_temp.l('day')), pg_temp.fx('crew'), 'and keeps the first');
select is(pg_temp.next('day') ->> 'do', 'look', 'as a stranger sees it now');
select is(pg_temp.reports('day', 'looked', $$'{"kind": "folder", "name": "Day 1", "owned": false}'$$), 'counting', 'still open: counted again');
select is(pg_temp.next('day') ->> 'do', 'list', 'folder by folder');
select is(pg_temp.lists('day', 'day', array['cam a:folder', 'a.mp4:file:1000', 'b.mp4:file:2000', 'notes:doc', 'old:shortcut', 'mine.mp4:file:50', 'huge.mov:file:800000000000'],
  '{"mine.mp4": {"owned": true, "can_copy": false}}') || pg_temp.lists('day', 'cam a', array['c.mp4:file:4000', 'locked.mp4:file:300'], '{"locked.mp4": {"can_copy": false}}', 2),
  '00', 'the same files: nothing is written');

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
select is(pg_temp.reports('day', 'missed', format('%L, ''lost''', (pg_temp.i('day', 'a.mp4')).id)), 'waiting', 'Google knows its id and shows no file');
select isnt((select drive_id from pg_temp.i('day', 'a.mp4')), null, 'it may still be making it: asked for again under the same id');
update public.drive_link_items set failing_since = now() - interval '1 hour' where id = (pg_temp.i('day', 'a.mp4')).id;
select pg_temp.reports('day', 'missed', format('%L, ''lost''', (pg_temp.i('day', 'a.mp4')).id));
select is((select drive_id from pg_temp.i('day', 'a.mp4')), null, 'after an hour somebody deleted it for good: a new id, for Google gives none twice');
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
  row('partly', 6, 1, ((now() at time zone 'Asia/Kolkata' - interval '9 hours')::date + 1 + interval '9 hours') at time zone 'Asia/Kolkata')::text, 'and once more the next morning at 9');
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
savepoint seventh_day;
update public.tasks set state = 'submitted' where id = pg_temp.fx('trouble');
select is(pg_temp.reports('shut', 'looked', $$'{"problem": "private"}'$$) || ' ' || pg_temp.told('adm_c', 'drive_link_needs_you'), 'failed 0',
  'seven days, and the task was marked done meanwhile: it stops, and nobody is told');
rollback to savepoint seventh_day;
select is(pg_temp.reports('shut', 'looked', $$'{"problem": "private"}'$$), 'failed', 'after seven days it stops looking');
select is(pg_temp.told('adm_c', 'drive_link_needs_you') * 10 + pg_temp.told('crew2', 'drive_link_needs_you'), 11::bigint,
  'the task''s Admin is told so once, and whoever pasted it isn''t asked again');
select is(pg_temp.words('adm_c', 'drive_link_needs_you'),
  'Drive link: Links 212 trouble / The link stayed private for 7 days, so MaxOff stopped looking. Once it is open, tap Try again on the link.', 'in these words');
select is(pg_temp.does('crew2', 'retry', 'shut'), 'yes', 'Try again looks once more');
select is(pg_temp.reports('shut', 'looked', $$'{"kind": "folder", "name": "Now open"}'$$), 'counting', 'open now: counted');
select is(pg_temp.lists('shut', 'shut', array[]::text[]), '0', 'and empty');
select pg_temp.next('shut');
select is((select row(state, problem)::text from pg_temp.l('shut')), row('failed', 'empty')::text, 'no files behind it is never "copied"');
select pg_temp.lets_go('shut');
-- 5a. A folder that looks empty is looked at again by itself (migration v55_empty_folder): Google opens a folder a
-- moment before the files in it.
select is((select row(next_at, empty_since)::text from pg_temp.l('shut')), row(now() + interval '1 minute', now())::text, 'an empty folder is looked at again a minute later');
select is(pg_temp.told('crew2', 'drive_link_needs_you'), 1::bigint, 'and nobody is told that it is empty yet');
select is(pg_temp.holds('shut'), false, 'not before its minute');
savepoint empty_folder;
select pg_temp.does('crew2', 'left_out', 'shut');
select pg_temp.does('crew2', 'put_back', 'shut');
select is((select row(state, problem, next_at, empty_since)::text from pg_temp.l('shut')), row('failed', 'empty', now(), null::timestamptz)::text, 'left out and put back: looked at again, too');
rollback to savepoint empty_folder;
update public.drive_links set next_at = now() where id = pg_temp.fx('shut');
select is(pg_temp.holds('shut'), true, 'a minute later its turn has come');
select is(pg_temp.next('shut') ->> 'do', 'look', 'it is looked at from the start');
select is((select row(state, moved_at)::text from pg_temp.l('shut')), row('checking', now())::text, 'and counts as moving: never taken for one that stands still');
select pg_temp.reports('shut', 'looked', $$'{"kind": "folder", "name": "Now open"}'$$);
savepoint still_empty;
-- The task is handed in, completed or cancelled in the middle of that look: it ends as it began, and nobody is told.
update public.drive_links set empty_since = now() - interval '11 minutes' where id = pg_temp.fx('shut');
savepoint moves_on;
update public.tasks set state = 'submitted' where id = pg_temp.fx('trouble');
select pg_temp.lists('shut', 'shut', array[]::text[]);
select pg_temp.next('shut');
select is((select row(state, problem, next_at)::text from pg_temp.l('shut')) || pg_temp.told('crew2', 'drive_link_needs_you'), row('failed', 'empty', now() + interval '1 day')::text || 1, 'handed in meanwhile');
rollback to savepoint moves_on;
update public.tasks set state = 'completed', completed_at = now() where id = pg_temp.fx('trouble');
select pg_temp.lists('shut', 'shut', array[]::text[]);
select pg_temp.next('shut');
select is((select row(state, problem, next_at)::text from pg_temp.l('shut')) || pg_temp.told('crew2', 'drive_link_needs_you'), row('failed', 'empty', now() + interval '1 day')::text || 1, 'completed meanwhile');
rollback to savepoint moves_on;
update public.tasks set state = 'cancelled', cancelled_at = now(), cancelled_reason = 'x' where id = pg_temp.fx('trouble');
select pg_temp.lists('shut', 'shut', array[]::text[]);
select is(pg_temp.next('shut') ->> 'do', 'nothing', 'cancelled meanwhile: nothing more to do');
select is((select row(state, next_at)::text from pg_temp.l('shut')), row('stopped', null::timestamptz)::text, 'and it is stopped, as every link of the task');
rollback to savepoint still_empty;
select pg_temp.lists('shut', 'shut', array[]::text[]);
select pg_temp.next('shut');
select is((select row(state, problem, next_at)::text from pg_temp.l('shut')), row('failed', 'empty', now() + interval '1 minute')::text, 'still empty: again in a minute');
select pg_temp.lets_go('shut');
update public.drive_links set empty_since = now() - interval '11 minutes', next_at = now() where id = pg_temp.fx('shut');
select pg_temp.holds('shut');
select pg_temp.next('shut');
select pg_temp.reports('shut', 'looked', $$'{"kind": "folder", "name": "Now open"}'$$);
select pg_temp.lists('shut', 'shut', array[]::text[]);
select pg_temp.next('shut');
select is((select row(next_at, empty_since)::text from pg_temp.l('shut')), row(now() + interval '1 day', now() - interval '11 minutes')::text, 'after ten minutes it is looked at daily');
select is(pg_temp.told('crew2', 'drive_link_needs_you'), 2::bigint, 'and whoever pasted it is told');
select is((select count(*) from public.notifications where kind = 'drive_link_needs_you' and recipient_id = pg_temp.fx('crew2')
           and body = 'There are no files behind the link. MaxOff looks again every day.'), 1::bigint, 'in these words');
select pg_temp.lets_go('shut');
update public.drive_links set empty_since = now() - interval '7 days', next_at = now() where id = pg_temp.fx('shut');
update public.drive_link_alerts set sent_at = now() - interval '6 days', answers = 'empty:2026-01-01' where link_id = pg_temp.fx('shut') and answers like 'empty:%';
select pg_temp.holds('shut');
select pg_temp.next('shut');
select pg_temp.reports('shut', 'looked', $$'{"kind": "folder", "name": "Now open"}'$$);
select pg_temp.lists('shut', 'shut', array[]::text[]);
select pg_temp.next('shut');
select is((select row(state, problem, next_at)::text from pg_temp.l('shut')), row('failed', 'empty', null::timestamptz)::text, 'after seven days nobody looks any more: Try again does');
select is(pg_temp.told('crew2', 'drive_link_needs_you'), 2::bigint, 'and nothing more is said');
select pg_temp.lets_go('shut');
-- A person's own tap starts the ten minutes anew, however old the empty folder is.
select is(pg_temp.does('crew2', 'retry', 'shut'), 'yes', 'Try again on it');
select is((select row(state, empty_since, next_at)::text from pg_temp.l('shut')), row('checking', null::timestamptz, now())::text, 'looks at once');
select pg_temp.holds('shut');
select pg_temp.reports('shut', 'looked', $$'{"kind": "folder", "name": "Now open"}'$$);
savepoint tried_again;
select pg_temp.lists('shut', 'shut', array[]::text[]);
select pg_temp.next('shut');
select is((select row(state, problem, next_at, empty_since)::text from pg_temp.l('shut')), row('failed', 'empty', now() + interval '1 minute', now())::text, 'empty still: every minute again');
rollback to savepoint tried_again;
select pg_temp.lists('shut', 'shut', array['refilled.mov:file:10']);
select pg_temp.next('shut');
select is((select row(state, files_total)::text from pg_temp.l('shut')), row('ready', 1)::text, 'refilled meanwhile: counted, and ready');
rollback to savepoint still_empty;
select pg_temp.lists('shut', 'shut', array['late.mov:file:10']);
select pg_temp.next('shut');
select is((select row(state, problem, files_total, empty_since)::text from pg_temp.l('shut')), row('ready', null::text, 1, null::timestamptz)::text, 'its file is seen now: counted, and ready');
rollback to savepoint still_empty;
select pg_temp.lists('shut', 'shut', array[]::text[], '{}'::jsonb, 2);
select pg_temp.next('shut');
select is((select row(state, problem, next_at, empty_since is null)::text from pg_temp.l('shut')), row('private', null::text, now() + interval '1 minute', false)::text,
  'only the studio''s account sees what is in it: again in a minute, too');
select is(pg_temp.told('crew2', 'drive_link_needs_you'), 1::bigint, 'and nobody is asked to open it yet');
update public.drive_links set empty_since = now() - interval '11 minutes' where id = pg_temp.fx('shut');
update public.drive_links set next_at = now() where id = pg_temp.fx('shut');
delete from public.drive_link_alerts where link_id = pg_temp.fx('shut');
select is(pg_temp.next('shut') ->> 'do', 'look', 'its turn');
select pg_temp.reports('shut', 'looked', $$'{"kind": "folder", "name": "Now open"}'$$);
select pg_temp.lists('shut', 'shut', array[]::text[], '{}'::jsonb, 2);
select pg_temp.next('shut');
select is((select row(state, next_at)::text from pg_temp.l('shut')), row('private', now() + interval '1 day')::text, 'after ten minutes it is private: daily');
select is(pg_temp.told('crew2', 'drive_link_needs_you'), 2::bigint, 'and whoever pasted it is asked');
update public.drive_links set next_at = now() where id = pg_temp.fx('shut');
select pg_temp.reports('shut', 'looked', $$'{"problem": "private"}'$$);
select is((select row(next_at, empty_since)::text from pg_temp.l('shut')), row(now() + interval '1 day', null::timestamptz)::text, 'the folder itself closed: tomorrow, as ever');
rollback to savepoint empty_folder;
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
select is((select state from pg_temp.l('g2b')), 'counting', 'nobody is offered the copy while Google is asked for its room');
savepoint said_meanwhile;
select is(pg_temp.does('crew', 'start', 'g2b'), 'yes', 'said all the same, before the page knew');
select is(pg_temp.next('g2b') ->> 'do', 'look', 'it is looked at again first, as always');
update public.drive_account set quota_used_bytes = 1000000000000, quota_checked_at = now() where org_id = pg_temp.fx('org');
select pg_temp.reports('g2b', 'looked', format('%L', jsonb_build_object('kind', 'file', 'name', 'g2b.mov', 'size', 200000000000, 'md5', md5('g2b'), 'can_copy', true)));
select is(pg_temp.next('g2b') ->> 'do', 'place', 'then it goes on by itself');
rollback to savepoint said_meanwhile;
savepoint busy_meanwhile;
select public.drive_link_waits(pg_temp.fx('g2b'), (select lease_token from pg_temp.l('g2b')), true);
update public.drive_account set quota_used_bytes = 1000000000000, quota_checked_at = now() where org_id = pg_temp.fx('org');
update public.drive_links set next_at = now() where id = pg_temp.fx('g2b');
select pg_temp.holds('g2b');
select pg_temp.next('g2b');
select is((select row(state, problem)::text from pg_temp.l('g2b')), row('ready', null::text)::text, 'Google was too busy to say, and then it was not: ready, and no longer "busy"');
rollback to savepoint busy_meanwhile;
update public.drive_account set quota_checked_at = now() where org_id = pg_temp.fx('org');
select pg_temp.next('g2b');
select is((select row(state, problem)::text from pg_temp.l('g2b')), row('failed', 'no_room')::text,
  'it doesn''t fit: refused as soon as its size is known, before anybody says "copy it"');
select is(pg_temp.told('owner', 'drive_link_no_room'), 1::bigint, 'and the Owner is told then');
update public.drive_account set quota_used_bytes = 1000000000000 where org_id = pg_temp.fx('org');
select is(pg_temp.does('owner', 'retry', 'g2b'), 'yes', 'the Owner, not on the task, made room and tries again');
select is(pg_temp.next('g2b') ->> 'do', 'look', 'it is looked at again');
select pg_temp.reports('g2b', 'looked', format('%L', jsonb_build_object('kind', 'file', 'name', 'g2b.mov', 'size', 200000000000, 'md5', md5('g2b'), 'can_copy', true)));
select pg_temp.next('g2b');
select is((select row(state, problem)::text from pg_temp.l('g2b')), row('ready', null::text)::text, 'and now it fits');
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
select is(pg_temp.words('adm_c', 'drive_link_late'), 'Arrived after Mark done: ' || (select title from public.tasks where id = pg_temp.fx('later'))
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

-- 8. Between the steps: what people and Google do meanwhile -----------------------------------------------------------------------------------
select pg_temp.make('busy', 'crew', array['crew', 'crew2', 'free'], 'client');
select pg_temp.make('busy2', 'crew', array['crew']);
-- A folder that is being copied: looked at, counted, its folders made (one in it: `cam`), and these of its files in.
create function pg_temp.day(k text, task text, items text[], done text[] default '{}', cam text[] default null) returns void
language plpgsql as $$
declare
  x text;
  v jsonb;
begin
  perform pg_temp.pastes(k, 'crew', task);
  perform pg_temp.does('crew', 'start', k);
  perform pg_temp.holds(k);
  perform pg_temp.reports(k, 'looked', format('%L', jsonb_build_object('kind', 'folder', 'name', initcap(k))));
  perform pg_temp.lists(k, k, items || case when cam is null then '{}'::text[] else array['cam:folder'] end);
  if cam is not null then
    perform pg_temp.lists(k, 'cam', cam);
  end if;
  perform pg_temp.next(k);
  perform pg_temp.reports(k, 'placed', '''task-folder'', ''sub-a''');
  loop
    v := pg_temp.next(k, 10);
    exit when v ->> 'do' <> 'make';
    perform pg_temp.reports(k, 'made', format('%L::uuid[]', (select array_agg((i ->> 'item')::uuid) from jsonb_array_elements(v -> 'items') i)));
  end loop;
  foreach x in array done loop
    perform pg_temp.copies(k, x);
  end loop;
  if cardinality(done) > 0 then
    perform pg_temp.next(k);
  end if;
end;
$$;
create function pg_temp.state(k text) returns text language sql stable security definer as $$
  select concat_ws(' ', d.state, d.problem, d.files_copied || '/' || d.files_total) from public.drive_links d where d.id = pg_temp.fx(k);
$$;
create function pg_temp.told_of(who text, p_kind text, task text) returns bigint language sql stable security definer as $$
  select count(*) from public.notifications n where n.recipient_id = pg_temp.fx(who) and n.kind = p_kind and n.entity_id = pg_temp.fx(task);
$$;
-- One file of this size, ready to be copied on a task that is open.
create function pg_temp.file(k text, size bigint) returns void language plpgsql as $$
begin
  perform pg_temp.pastes(k, 'crew', 'busy2');
  perform pg_temp.does('crew', 'start', k);
  perform pg_temp.holds(k);
  perform pg_temp.reports(k, 'looked', format('%L', jsonb_build_object('kind', 'file', 'name', k || '.mov', 'size', size, 'md5', md5(k), 'can_copy', true)));
  perform pg_temp.reports(k, 'placed', '''task-folder'', ''sub-a''');
end;
$$;
grant execute on function pg_temp.day(text, text, text[], text[], text[]), pg_temp.state(text), pg_temp.told_of(text, text, text), pg_temp.file(text, bigint) to service_role;

-- What came since the paste; what was closed since the paste
savepoint since;
select pg_temp.pastes('grow', 'crew', 'busy');
select pg_temp.holds('grow');
select pg_temp.reports('grow', 'looked', $$'{"kind": "folder", "name": "Shoot"}'$$);
select pg_temp.lists('grow', 'grow', array['one.mp4:file:10']);
select pg_temp.next('grow');
select is(pg_temp.state('grow'), 'ready 0/1', 'one file is there when the link is pasted');
select pg_temp.does('crew', 'start', 'grow');
savepoint closed_since;
select pg_temp.next('grow');
select pg_temp.reports('grow', 'looked', $$'{"problem": "private"}'$$);
select is(pg_temp.state('grow') || ' ' || pg_temp.told_of('crew', 'drive_link_needs_you', 'busy'), 'private 0/1 1', 'closed since: nothing is copied, and whoever pasted it is told');
rollback to savepoint closed_since;
select pg_temp.next('grow');
select pg_temp.reports('grow', 'looked', $$'{"kind": "folder", "name": "Shoot"}'$$);
select pg_temp.lists('grow', 'grow', array['one.mp4:file:10', 'two.mp4:file:20', 'three.mp4:file:30']);
select is(pg_temp.next('grow') ->> 'do', 'place', '"the upload is finished"');
select is(pg_temp.state('grow'), 'copying 0/3', 'all three are copied');
rollback to savepoint since;

-- Once through, a link stays through
savepoint finished;
select pg_temp.day('fine', 'busy', array['a.mp4:file:10', 'b.mp4:file:20'], array['a.mp4', 'b.mp4']);
select is(pg_temp.state('fine'), 'done 2/2', 'two of two are in');
update public.drive_links set next_at = now(), relist_at = now() where id = pg_temp.fx('fine');
savepoint later_look;
select pg_temp.next('fine');
select pg_temp.reports('fine', 'looked', $$'{"problem": "private"}'$$);
select is((select row(pg_temp.state('fine'), next_at, relist_at, pg_temp.told_of('crew', 'drive_link_needs_you', 'busy'))::text from pg_temp.l('fine')),
  row('done 2/2', null::timestamptz, null::timestamptz, 0)::text, 'its owner closed it after the copy: it stays done, is not looked at again, and nobody is told');
rollback to savepoint later_look;
savepoint later_look;
select pg_temp.next('fine');
select pg_temp.lists('fine', 'fine', array['a.mp4:file:10', 'b.mp4:file:20', 'c.mp4:file:30']);
select pg_temp.next('fine');
select pg_temp.reports('fine', 'missed', format('%L, ''source_busy''', (pg_temp.i('fine', 'c.mp4')).id));
update public.drive_links set moved_at = now() - interval '25 hours', failing_since = now() - interval '24 hours' where id = pg_temp.fx('fine');
select pg_temp.reports('fine', 'waits', 'false');
select is(pg_temp.state('fine') || ' ' || (pg_temp.i('fine', 'c.mp4')).reason, 'partly 2/3 gave_up', 'a file that came later and never answered for a day: named, and what is in stays in');
rollback to savepoint later_look;
update public.drive_account set google_sub = 'sub-b' where org_id = pg_temp.fx('org');
select pg_temp.next('fine');
select is(pg_temp.state('fine'), 'done 2/2', 'another Google account is connected: it stays done');
rollback to savepoint finished;

-- A folder closed or removed at its source after its files were copied; one whose name is all that is long
savepoint inside;
select pg_temp.day('deep', 'busy', array['a.mp4:file:10'], array['a.mp4', 'in.mp4'], array['in.mp4:file:20']);
select is(pg_temp.state('deep'), 'done 2/2', 'a folder with one in it, all in');
update public.drive_links set next_at = now(), relist_at = now() where id = pg_temp.fx('deep');
select pg_temp.next('deep');
select pg_temp.lists('deep', 'deep', array['a.mp4:file:10']);
select is(pg_temp.reports('deep', 'missed', format('%L, ''cannot_list''', (pg_temp.i('deep', 'cam')).id)), 'checked', 'the one in it was removed at its source since');
select pg_temp.next('deep');
select is(pg_temp.state('deep'), 'done 2/2', 'two of two are in, and nothing reads as not copied');
rollback to savepoint inside;
savepoint inside;
select pg_temp.pastes('shut_in', 'crew', 'busy');
select pg_temp.holds('shut_in');
select pg_temp.reports('shut_in', 'looked', $$'{"kind": "folder", "name": "X"}'$$);
select pg_temp.lists('shut_in', 'shut_in', array['cam:folder', 'a.mp4:file:10']);
select is(pg_temp.reports('shut_in', 'missed', format('%L, ''cannot_list''', (pg_temp.i('shut_in', 'cam')).id)), 'refused', 'one that could never be listed isn''t copied');
rollback to savepoint inside;
select is(app.drive_name(repeat('n', 290) || '.mp4', 200), repeat('n', 196) || '.mp4', 'a long name is shortened before its ending');
select is(app.drive_name(E' a\nb\t.mov ', 200), 'ab.mov', 'without what no name can hold');

-- The task is cancelled in the middle, and opened again
savepoint cancelled;
select pg_temp.day('mid', 'busy2', array['a.mp4:file:10', 'b.mp4:file:20', 'c.mp4:file:30'], array['a.mp4']);
select pg_temp.pastes('fresh', 'crew', 'busy2');
select pg_temp.holds('fresh');
select pg_temp.pastes('back', 'crew', 'busy2');
select pg_temp.does('crew', 'start', 'back');
select pg_temp.does('crew', 'left_out', 'back');
update public.drive_links set drive_id = 'made-back', cleanup = 'untrash', trashed_at = now(), cleanup_by = pg_temp.fx('crew'), next_at = now() where id = pg_temp.fx('back');
select pg_temp.holds('back');
update public.tasks set state = 'cancelled', cancelled_at = now(), cancelled_reason = 'Client left' where id = pg_temp.fx('busy2');
select is(pg_temp.copies('mid', 'b.mp4'), 'checked', 'a copy Google was making lands');
select is(pg_temp.state('mid') || ' ' || pg_temp.told_of('adm_c', 'drive_link_late', 'busy2'), 'stopped 2/3 0', 'it is counted, nothing goes on, and nobody hears of a hand-in that never was');
select is(pg_temp.reports('fresh', 'looked', $$'{"kind": "folder", "name": "New"}'$$), 'stopped', 'a look that answers after the cancel wakes nothing');
select pg_temp.reports('mid', 'missed', format('%L, ''source_busy''', (pg_temp.i('mid', 'c.mp4')).id));
select pg_temp.reports('mid', 'rests', format('array[%L]::uuid[], ''daily_limit''', (pg_temp.i('mid', 'c.mp4')).id));
select pg_temp.lists('mid', 'mid', array['a.mp4:file:10', 'd.mp4:file:40']);
select is(pg_temp.state('mid') || ' ' || (pg_temp.next('mid') ->> 'do') || ' ' || pg_temp.told_of('crew', 'drive_link_paused', 'busy2'), 'stopped 2/3 nothing 0', 'nor does anything else that is still said of it');
select pg_temp.reports('back', 'cleaned', 'true');
select is((select row(state, next_at)::text from pg_temp.l('back')), row('stopped', null::timestamptz)::text, 'a Put back still owed: it is back, and stopped like the rest');
update public.tasks set state = 'in_progress', cancelled_at = null, cancelled_reason = null where id = pg_temp.fx('busy2');
select is((select string_agg(state || ' ' || (next_at <= now()), ', ' order by pasted_at, id) from public.drive_links where task_id = pg_temp.fx('busy2')), 'checking true, checking true, checking true',
  'the task goes on: so do its links, by themselves');
update public.drive_links set state = 'stopped', next_at = null where id = pg_temp.fx('mid');
select is(pg_temp.does('crew', 'retry', 'mid'), 'yes', 'and Try again works on a stopped one');
rollback to savepoint cancelled;

-- Who may tap Try again: the Owner and the task's Admins always, too (owner, 22 Dec 2026)
savepoint again;
select pg_temp.pastes('stop', 'crew2', 'busy');
update public.drive_links set state = 'failed', problem = 'gave_up', next_at = null where id = pg_temp.fx('stop');
create function pg_temp.may_retry(who text) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.act_as(who);
  v := pg_temp.undone(format('select public.drive_link_retry(%L)', pg_temp.fx('stop')));
  perform pg_temp.act_as('system');
  return v;
end;
$$;
select is(pg_temp.may_retry(w.who), w.want, w.label)
from (values ('owner', 'yes', 'the Owner, not on the task'), ('adm_c', 'yes', 'the task''s Admin, not on it'), ('adm_l', 'FORBIDDEN', 'the client''s Admin, with no part in it'),
             ('adm_x', 'NOT_FOUND', 'an Admin outside'), ('crew2', 'yes', 'the Crew who pasted it'), ('crew', 'yes', 'whoever marks the task done'),
             ('crew_k', 'FORBIDDEN', 'a coordinator who isn''t on it, for themselves'), ('crew_out', 'NOT_FOUND', 'Crew outside')) w(who, want, label);
select pg_temp.pastes('stop2', 'crew', 'busy');
update public.drive_links set state = 'failed', problem = 'gave_up', next_at = null where id = pg_temp.fx('stop2');
select is(pg_temp.does('crew2', 'retry', 'stop2'), 'FORBIDDEN', 'other Crew on the task');
select is(pg_temp.does('owner', 'start', 'stop2') || ' ' || pg_temp.does('adm_c', 'left_out', 'stop2'), 'FORBIDDEN FORBIDDEN', 'and nothing else of it is the Owner''s or the Admin''s');
-- Left out, and Drive refused its trash
select pg_temp.does('crew', 'left_out', 'stop2');
update public.drive_links set drive_id = 'made-stop2', cleanup = 'trash', cleanup_failed_at = now() where id = pg_temp.fx('stop2');
update public.tasks set state = 'submitted', submitted_at = now(), submitted_by = pg_temp.fx('crew') where id = pg_temp.fx('busy');
select is(pg_temp.may_retry('owner') || ' ' || pg_temp.may_retry('adm_c') || ' ' || pg_temp.may_retry('crew2'), 'INVALID_STATE INVALID_STATE INVALID_STATE', 'after Mark done nobody');
select is(pg_temp.does('crew', 'retry', 'stop2'), 'yes', 'but a left-out copy still goes to the trash');
rollback to savepoint again;

-- After Mark done nobody is asked for anything
savepoint after_done;
select pg_temp.day('late1', 'busy', array['a.mp4:file:10', 'b.mp4:file:20']);
select pg_temp.day('late2', 'busy', array['c.mp4:file:10']);
delete from public.notifications where kind like 'drive\_link%';
update public.tasks set state = 'submitted', submitted_at = now(), submitted_by = pg_temp.fx('crew') where id = pg_temp.fx('busy');
select pg_temp.reports('late1', 'fails', '''folder_removed''');
select is(pg_temp.state('late1'), 'failed folder_removed 0/2', 'its folder was removed');
update public.drive_links set moved_at = now() - interval '31 minutes' where id = pg_temp.fx('late2');
update public.drive_link_items set next_try_at = now() where link_id = pg_temp.fx('late2') and state = 'copying';
select is(app.drive_links_watch(now()), 1, 'and another stopped');
select is((select count(*) from public.notifications where kind like 'drive\_link%'), 0::bigint, 'nobody is told to tap anything');
rollback to savepoint after_done;

-- What Google is making counts in the day's limit and in the room
savepoint day_limit;
select pg_temp.day('big3', 'busy', array['x1.mov:file:240000000000', 'x2.mov:file:240000000000', 'x3.mov:file:240000000000']);
select is((select string_agg(name || ' ' || state, ', ' order by name) from public.drive_link_items where link_id = pg_temp.fx('big3') and kind = 'file'),
  'x1.mov copying, x2.mov copying, x3.mov waiting', 'three of 240 GB: two at once make 480 of the day''s 500');
select is(pg_temp.next('big3') ->> 'do', 'nothing', 'the third waits for tomorrow,');
select is((pg_temp.l('big3')).problem, 'daily_limit', 'though none has come in yet');
select pg_temp.file('beside', 600000000000);
select is(pg_temp.next('beside') ->> 'do', 'nothing', 'and a file of 600 GB doesn''t go beside them');
rollback to savepoint day_limit;
create function pg_temp.goes(uploaded bigint, size bigint) returns text language plpgsql as $$
declare
  v text;
begin
  insert into public.handin_files (org_id, task_id, version, added_by, name, size_bytes, account_sub, state, drive_file_id, done_at, check_kind)
  values (pg_temp.fx('org'), pg_temp.fx('busy2'), 1, pg_temp.fx('crew'), 'x', uploaded, 'sub-a', 'done', 'today', now(), 'size_only');
  perform pg_temp.file('huge', size);
  v := pg_temp.next('huge') ->> 'do';
  raise exception 'undo';
exception when raise_exception then
  return v;
end;
$$;
select is((select string_agg(pg_temp.goes(w.gb * 1000000000, w.size * 1000000000), ' ' order by w.n) from (values (1, 20::bigint, 485::bigint), (2, 20, 745), (3, 60, 745), (4, 20, 700)) w(n, gb, size)),
  'copy copy nothing copy', 'with uploads on every day a very big file still goes, alone: 485, 745 and 700 GB beside 20; not 745 beside 60');
savepoint two_links;
update public.drive_account set quota_used_bytes = 1450000000000 where org_id = pg_temp.fx('org');
select pg_temp.file('r1', 300000000000);
select is(pg_temp.next('r1') ->> 'do', 'copy', '350 GB of room: one of 300 goes');
select pg_temp.file('r2', 100000000000);
select pg_temp.next('r2');
select is(pg_temp.state('r2'), 'failed no_room 0/1', 'and what it takes isn''t given out twice');
rollback to savepoint two_links;

-- Google busy, and what it says of links that aren't being copied
savepoint rests;
select pg_temp.day('r3', 'busy', array['a.mp4:file:10', 'b.mp4:file:20', 'c.mp4:file:30']);
update public.drive_link_items set failing_since = now() - interval '23 hours' where link_id = pg_temp.fx('r3') and name = 'c.mp4';
update public.drive_link_items set state = 'waiting' where link_id = pg_temp.fx('r3') and name = 'c.mp4';
update public.drive_account set copy_refused_since = now() - interval '3 days', copy_paused_until = now() - interval '2 days', copy_pause_reason = 'busy' where org_id = pg_temp.fx('org');
select is(pg_temp.reports('r3', 'rests', format('array[%L]::uuid[], ''busy''', (pg_temp.i('r3', 'a.mp4')).id)), (now() + interval '1 minute')::text, 'refusals of three days ago don''t make this one the day''s limit');
select is((pg_temp.i('r3', 'c.mp4')).failing_since, null, 'and waiting on Google never counts as failing');
select pg_temp.does('crew', 'left_out', 'r3');
select pg_temp.reports('r3', 'rests', format('array[%L]::uuid[], ''daily_limit''', (pg_temp.i('r3', 'b.mp4')).id));
select is(pg_temp.told_of('crew', 'drive_link_paused', 'busy'), 0::bigint, '"carries on tomorrow" isn''t said of a link that was left out');
select pg_temp.file('r4', 100);
update public.drive_links set state = 'failed', problem = 'no_room' where id = pg_temp.fx('r4');
select pg_temp.reports('r4', 'rests', format('array[%L]::uuid[], ''busy''', (pg_temp.i('r4', 'r4')).id));
select is(pg_temp.state('r4'), 'failed no_room 0/1', 'a link that failed keeps its reason');
rollback to savepoint rests;
savepoint paused_long;
select pg_temp.day('r5', 'busy', array['a.mp4:file:10', 'b.mp4:file:20'], array['a.mp4']);
update public.drive_link_items set state = 'waiting', next_try_at = null where link_id = pg_temp.fx('r5') and name = 'b.mp4';
update public.drive_links set moved_at = now() - interval '61 minutes' where id = pg_temp.fx('r5');
select is(pg_temp.next('r5') ->> 'do', 'look', 'nothing moved for an hour: only what anyone can still open is copied, so a stranger''s look comes first');
select pg_temp.reports('r5', 'looked', $$'{"problem": "private"}'$$);
select is(pg_temp.state('r5'), 'private 1/2', 'closed meanwhile: the rest isn''t taken with the studio''s own account');
rollback to savepoint paused_long;

-- A file replaced at its source, one dated in the future, and one folder of the copy removed
savepoint replaced;
select pg_temp.pastes('swap', 'crew', 'busy');
select pg_temp.holds('swap');
select pg_temp.reports('swap', 'looked', $$'{"kind": "folder", "name": "Swap"}'$$);
select pg_temp.lists('swap', 'swap', array['a.mp4:file:10', 'b.mp4:file:20', 'c.mp4:file:30']);
select pg_temp.lists('swap', 'swap', array['a.mp4:file:11', 'b.mp4:file:20', 'c.mp4:file:31'],
  format('{"a.mp4": {"md5": "%s", "changed_at": "%s"}, "c.mp4": {"md5": "%s", "changed_at": "%s"}}', repeat('d', 32), now() - interval '2 hours', repeat('e', 32), now() + interval '40 days')::jsonb);
select is((select string_agg(name || ' ' || (now() - arrived_at), ', ' order by name) from public.drive_link_items where link_id = pg_temp.fx('swap') and kind = 'file'),
  'a.mp4 02:00:00, b.mp4 1 day, c.mp4 00:00:00', 'a new content counts from when it was put there, never from the future');
rollback to savepoint replaced;
savepoint folder_gone;
select pg_temp.day('part', 'busy', array['a.mp4:file:10'], array['a.mp4', 'in1.mp4'], array['in1.mp4:file:20', 'in2.mp4:file:30']);
select pg_temp.reports('part', 'folder_gone', format('%L', (pg_temp.i('part', 'cam')).drive_id));
select is((select string_agg(name || ' ' || state || coalesce(' ' || reason, ''), ', ' order by name) from public.drive_link_items where link_id = pg_temp.fx('part')),
  'a.mp4 checked, cam refused gone, in1.mp4 refused gone, in2.mp4 refused gone, Part checked', 'somebody removed one folder of the copy in Drive: it, and what went with it');
select pg_temp.next('part');
select is(pg_temp.state('part'), 'partly 1/3', 'the rest stays, and nothing is copied twice');
select pg_temp.does('crew', 'retry', 'part');
select is((select string_agg(name || ' ' || state || ' ' || (drive_id is null), ', ' order by name) from public.drive_link_items where link_id = pg_temp.fx('part')),
  'a.mp4 checked false, cam waiting true, in1.mp4 waiting true, in2.mp4 waiting true, Part checked false', 'Try again makes that folder again, with all that was in it');
rollback to savepoint folder_gone;
savepoint all_gone;
select pg_temp.day('top', 'busy', array['a.mp4:file:10', 'b.mp4:file:20'], array['a.mp4']);
select pg_temp.reports('top', 'fails', '''folder_removed''');
select is(pg_temp.copies('top', 'b.mp4'), 'again', 'a copy asked for before its folder was removed went with it');
select is(pg_temp.state('top'), 'failed folder_removed 0/2', 'and isn''t counted');
rollback to savepoint all_gone;

-- Another Google account in the middle
savepoint other_account;
select pg_temp.day('acc', 'busy', array['a.mp4:file:10', 'b.mp4:file:20'], array['a.mp4']);
update public.drive_account set google_sub = 'sub-b' where org_id = pg_temp.fx('org');
select pg_temp.next('acc');
select is(pg_temp.state('acc'), 'failed account_changed 1/2', 'the studio''s account changed in the middle');
select pg_temp.does('crew', 'retry', 'acc');
select is((select row(state, files_copied, drive_id, parent_drive_id, account_sub, (select count(*) from public.drive_link_items i where i.link_id = l.id and i.drive_id is not null))::text from pg_temp.l('acc') l),
  row('checking', 0, null::text, null::text, null::text, 0)::text, 'Try again starts from the beginning in the new one');
rollback to savepoint other_account;

-- Leave out and Put back, in the middle of things
savepoint doc;
select pg_temp.pastes('paper', 'crew', 'busy');
select pg_temp.does('crew', 'start', 'paper');
select pg_temp.holds('paper');
select pg_temp.reports('paper', 'looked', $$'{"kind": "doc", "name": "Script", "can_copy": true}'$$);
select pg_temp.reports('paper', 'placed', $$'task-folder', 'sub-a'$$);
select pg_temp.next('paper');
select pg_temp.does('crew', 'left_out', 'paper');
select is((select cleanup from pg_temp.l('paper')), null, 'a document has no id before its copy is there');
savepoint unanswered;
select is(pg_temp.next('paper') ->> 'do', 'nothing', 'one Google never answered for');
select is((pg_temp.l('paper')).next_at, now() + interval '10 minutes', 'is waited for');
update public.drive_link_items set next_try_at = now() where link_id = pg_temp.fx('paper');
select is((select row(v ->> 'do', v -> 'items' -> 0 ->> 'parent_id')::text from pg_temp.next('paper') v), row('find', 'task-folder')::text, 'then looked for');
select pg_temp.reports('paper', 'missed', format('%L, ''again''', (pg_temp.i('paper', 'paper')).id));
select is(pg_temp.next('paper') ->> 'do', 'nothing', 'and not there: nothing is owed');
rollback to savepoint unanswered;
update public.drive_link_items set next_try_at = now() where link_id = pg_temp.fx('paper');
update public.drive_links set moved_at = now() - interval '2 days', failing_since = now() - interval '24 hours' where id = pg_temp.fx('paper');
select is(pg_temp.reports('paper', 'waits', 'false'), null, 'a day of real failures while it is looked for');
select is((select row(state, next_at, lease_token)::text from pg_temp.l('paper')), row('left_out', null::timestamptz, null::uuid)::text, 'ends the asking');
select pg_temp.does('crew', 'put_back', 'paper');
select is((select next_at from pg_temp.l('paper')), now(), 'Put back asks again');
rollback to savepoint unanswered;
select pg_temp.copies('paper', 'paper');
select is(pg_temp.next('paper') ->> 'do', 'trash', 'it lands after Leave out: to the trash as well');
rollback to savepoint doc;
savepoint swept;
select pg_temp.day('swept', 'busy', array['a.mp4:file:10'], array['a.mp4']);
select pg_temp.does('crew', 'left_out', 'swept');
select pg_temp.reports('swept', 'cleaned', 'true, false');
select is(pg_temp.does('crew2', 'put_back', 'swept') || ' ' || pg_temp.does('crew', 'put_back', 'swept'), 'FORBIDDEN yes', 'its copy was gone from Drive already: Put back');
select is((select row(state, files_copied, next_at, relists)::text from pg_temp.l('swept')), row('checking', 0, now(), 0)::text, 'starts over');
rollback to savepoint swept;
savepoint put_back;
select pg_temp.day('pb', 'busy', array['a.mp4:file:10', 'b.mp4:file:20'], array['a.mp4']);
select pg_temp.does('crew', 'left_out', 'pb');
select pg_temp.reports('pb', 'cleaned', 'true');
select pg_temp.does('crew', 'put_back', 'pb');
select pg_temp.act_as('crew');
select is(pg_temp.words(format('select public.drive_link_paste(%L, %L)', pg_temp.fx('busy'), pg_temp.src('pb'))), 'You pasted this link here already.', 'while a link is being put back it can''t be pasted again');
select pg_temp.act_as('system');
select pg_temp.reports('pb', 'cleaned', 'true');
select is(pg_temp.state('pb') || ' ' || ((pg_temp.l('pb')).next_at = now()), 'checking 1/2 true', 'back: looked at again before the rest is copied');
rollback to savepoint put_back;
savepoint ten;
select pg_temp.pastes('eleventh', 'crew', 'busy');
select pg_temp.does('crew', 'left_out', 'eleventh');
select pg_temp.pastes('n' || n, 'crew', 'busy') from generate_series(1, 10) n;
select is(pg_temp.does('crew', 'put_back', 'eleventh'), 'VALIDATION', 'ten links a version: an eleventh doesn''t come back');
rollback to savepoint ten;
savepoint off_then_back;
select pg_temp.looked_as('nocopy', '{"kind": "file", "name": "x", "size": 1, "can_copy": false}');
select pg_temp.does('crew', 'left_out', 'nocopy');
select pg_temp.does('crew', 'put_back', 'nocopy');
select is((select row(state, problem, next_at)::text from pg_temp.l('nocopy')), row('failed', 'copy_off', now())::text, 'copying was off: put back, it is looked at again as before');
rollback to savepoint off_then_back;

-- Whose tap the history names
savepoint names;
select pg_temp.pastes('fens', 'crew_k', 'busy', 'free');
select pg_temp.does('crew', 'start', 'fens');
select pg_temp.does('crew_k', 'left_out', 'fens', 'free');
select pg_temp.does('crew', 'put_back', 'fens');
select is((select string_agg(replace(l.action, 'drive_link_', '') || ' ' || m.full_name || coalesce(' for ' || f.full_name, ''), ', ' order by l.id)
           from public.activity_log l join public.members m on m.id = l.actor_id left join public.members f on f.id = l.on_behalf_of_id
           where l.entity_id = pg_temp.fx('busy') and l.meta ->> 'link_id' = pg_temp.fx('fens')::text),
  'pasted Kay Crewcoord for Fen Free, started Jo Primary, left_out Kay Crewcoord for Fen Free, put_back Jo Primary', 'each its own, and "for Fen" only where it was');
rollback to savepoint names;

-- Nothing in it can be copied: why, in the words that help
savepoint nothing_in_it;
create function pg_temp.holds_only(k text, items text[], more jsonb default '{}'::jsonb, closed integer default 0) returns text language plpgsql as $$
begin
  perform pg_temp.pastes(k, 'crew', 'busy2');
  perform pg_temp.holds(k);
  perform pg_temp.reports(k, 'looked', format('%L', '{"kind": "folder", "name": "F"}'));
  perform pg_temp.lists(k, k, items, more, closed);
  perform pg_temp.next(k);
  return (select x.state || coalesce(' ' || x.problem, '') from pg_temp.l(k) x);
end;
$$;
select is(pg_temp.holds_only('o1', array['a:shortcut', 'b:shortcut']), 'failed empty', 'shortcuts alone: there are no files');
select is(pg_temp.holds_only('o2', array['a.mov:file:800000000000']), 'failed too_big', 'one file bigger than Google copies');
select is(pg_temp.holds_only('o3', array[]::text[], '{}', 3), 'private', 'files in it that aren''t open: ask its owner to open them');
select is(pg_temp.holds_only('o4', array['a.mp4:file:1', 'b:shortcut'], '{"a.mp4": {"can_copy": false}}', 1), 'failed copy_off', 'copying turned off');
rollback to savepoint nothing_in_it;

-- Stuck: only when nobody knows why, and never once it moves again
savepoint stuck;
select pg_temp.day('slow', 'busy', array['a.mov:file:260000000000', 'b.mp4:file:10']);
update public.drive_links set moved_at = now() - interval '31 minutes' where id = pg_temp.fx('slow');
select is(app.drive_links_watch(now()), 0, 'Google takes its time over 260 GB: known, not stuck');
update public.drive_link_items set next_try_at = now() where link_id = pg_temp.fx('slow') and state = 'copying';
select is(app.drive_links_watch(now()), 1, 'its time is over: stuck');
select pg_temp.copies('slow', 'b.mp4');
select is((pg_temp.l('slow')).stuck_at, null, 'a file comes in: not any more');
update public.drive_links set stuck_at = now() where id = pg_temp.fx('slow');
select pg_temp.lists('slow', 'slow', array['b.mp4:file:10']);
select is((pg_temp.l('slow')).stuck_at, null, 'nor once it is listed again');
update public.drive_links set problem = 'busy', moved_at = now() - interval '5 hours', failing_since = now() - interval '4 hours' where id = pg_temp.fx('slow');
select pg_temp.reports('slow', 'waits', 'false');
select is(app.drive_links_watch(now()), 1, 'busy once, then five silent hours: said');
rollback to savepoint stuck;

-- Sent back with nothing copied: the link belongs to the new version, under its name; never twice
savepoint moves;
select pg_temp.pastes('mv', 'crew', 'busy');
select pg_temp.does('crew', 'start', 'mv');
select pg_temp.holds('mv');
select pg_temp.reports('mv', 'looked', $$'{"kind": "folder", "name": "Mv"}'$$);
select pg_temp.lists('mv', 'mv', array['a.mp4:file:10']);
select pg_temp.next('mv');
select pg_temp.reports('mv', 'placed', $$'task-folder', 'sub-a'$$);
select pg_temp.next('mv');
select pg_temp.reports('mv', 'made', format('array[%L]::uuid[]', (pg_temp.i('mv', 'mv')).id));
insert into public.task_submissions (task_id, version, submitted_by) values (pg_temp.fx('busy'), 1, pg_temp.fx('crew'));
update public.tasks set state = 'submitted', submitted_at = now(), submitted_by = pg_temp.fx('crew') where id = pg_temp.fx('busy');
update public.tasks set state = 'changes_requested' where id = pg_temp.fx('busy');
select is((select row(version, drive_name)::text from pg_temp.l('mv')), row(2, null::text)::text, 'it moves, and its folder gets the new version''s name');
select is(pg_temp.next('mv') ->> 'do', 'place', 'made again under it');
-- The same link again on v1, with nothing copied: v3 takes only the last one.
insert into public.drive_links (org_id, task_id, version, pasted_by, source_id, state, problem, next_at)
values (pg_temp.fx('org'), pg_temp.fx('busy'), 1, pg_temp.fx('crew'), pg_temp.src('mv'), 'failed', 'gave_up', null);
insert into public.task_submissions (task_id, version, submitted_by) values (pg_temp.fx('busy'), 2, pg_temp.fx('crew'));
update public.tasks set state = 'submitted' where id = pg_temp.fx('busy');
select is(pg_temp.code(format('update public.tasks set state = ''changes_requested'' where id = %L', pg_temp.fx('busy'))), 'yes', 'and Request changes goes through');
select is((select array_agg(version order by version) from public.drive_links where task_id = pg_temp.fx('busy') and source_id = pg_temp.src('mv')), array[1, 3], 'with one of them');
rollback to savepoint moves;

-- One file sent back before it was copied: the link and its file keep the one id Google was asked with
savepoint one_file;
select pg_temp.pastes('of', 'crew', 'busy');
select pg_temp.does('crew', 'start', 'of');
select pg_temp.holds('of');
select pg_temp.reports('of', 'looked', $$'{"kind": "file", "name": "Of.mov", "size": 10, "md5": "00000000000000000000000000000001"}'$$);
select pg_temp.next('of');
select pg_temp.reports('of', 'placed', $$'task-folder', 'sub-a'$$);
select pg_temp.next('of');
select pg_temp.reports('of', 'missed', format('%L, ''source_busy''', (pg_temp.i('of', 'of')).id));
insert into public.task_submissions (task_id, version, submitted_by) values (pg_temp.fx('busy'), 1, pg_temp.fx('crew'));
update public.tasks set state = 'submitted', submitted_at = now(), submitted_by = pg_temp.fx('crew') where id = pg_temp.fx('busy');
update public.tasks set state = 'changes_requested' where id = pg_temp.fx('busy');
select is((select row(l.version, l.drive_name, l.drive_id is not null and l.drive_id = i.drive_id)::text from pg_temp.l('of') l, pg_temp.i('of', 'of') i),
  row(2, null::text, true)::text, 'it moves to the new version with the id it was asked for with');
rollback to savepoint one_file;

-- Google busy while a link that is in is listed again: nothing about it changes for people
savepoint busy_again;
select pg_temp.day('ba', 'busy', array['a.mp4:file:10'], array['a.mp4']);
select is((select row(state, problem)::text from pg_temp.l('ba')), row('done', null::text)::text, 'all of it is in');
update public.drive_links set relist_at = now() - interval '1 minute' where id = pg_temp.fx('ba');
select is(pg_temp.next('ba') ->> 'do', 'list', 'three hours later it is listed again');
select pg_temp.reports('ba', 'waits', 'true');
select is((select row(state, problem)::text from pg_temp.l('ba')), row('done', null::text)::text, 'Google busy: it still reads as in');

-- Cancelled in the middle of that listing, and opened again: what was added to its folder comes in then, not before
update public.drive_links set next_at = now() where id = pg_temp.fx('ba');
select is(pg_temp.holds('ba'), true, 'a run lists it');
update public.tasks set state = 'cancelled', cancelled_at = now(), cancelled_reason = 'Client left' where id = pg_temp.fx('busy');
select is((select row(state, next_at, relist_at)::text from pg_temp.l('ba')), row('done', null::timestamptz, null::timestamptz)::text, 'cancelled: it isn''t looked at any more');
select pg_temp.lists('ba', 'ba', array['a.mp4:file:10', 'new.mp4:file:20']);
select is(pg_temp.next('ba') ->> 'do', 'nothing', 'and what that listing still finds isn''t copied');
select pg_temp.lets_go('ba');
update public.tasks set state = 'in_progress', cancelled_at = null, cancelled_reason = null where id = pg_temp.fx('busy');
select is(pg_temp.holds('ba'), true, 'opened again: it is due');
select is(pg_temp.next('ba') ->> 'do', 'list', 'listed again,');
select pg_temp.lists('ba', 'ba', array['a.mp4:file:10', 'new.mp4:file:20']);
select is(pg_temp.names(pg_temp.next('ba')), array['new.mp4'], 'and the new file is copied');
rollback to savepoint busy_again;

-- The one file left was opened too often today, says Google: known, so never "stuck"
savepoint one_busy;
select pg_temp.day('ob', 'busy', array['a.mp4:file:10', 'b.mp4:file:20']);
select pg_temp.reports('ob', 'missed', format('%L, ''source_busy''', (pg_temp.i('ob', 'a.mp4')).id));
select pg_temp.copies('ob', 'b.mp4');
select is(pg_temp.next('ob') ->> 'do', 'nothing', 'nothing to do for an hour');
select is(pg_temp.state('ob'), 'copying busy 1/2', 'and it says why');
update public.drive_links set moved_at = now() - interval '31 minutes' where id = pg_temp.fx('ob');
select is(app.drive_links_watch(now()), 0, 'so nobody is told that it stopped');
rollback to savepoint one_busy;
-- One Google doesn't answer for is another matter
savepoint one_silent;
select pg_temp.day('os', 'busy', array['a.mp4:file:10', 'b.mp4:file:20']);
select pg_temp.reports('os', 'missed', format('%L, ''again''', (pg_temp.i('os', 'a.mp4')).id));
select pg_temp.copies('os', 'b.mp4');
select pg_temp.next('os');
select is(pg_temp.state('os'), 'copying 1/2', 'no answer isn''t a reason');
update public.drive_links set moved_at = now() - interval '31 minutes' where id = pg_temp.fx('os');
select is(app.drive_links_watch(now()), 1, 'and after half an hour somebody hears of it');
rollback to savepoint one_silent;

-- Replaced at its source after it was copied: the copy that is in is the file's until the newer one is
savepoint newer;
select pg_temp.day('nw', 'busy', array['a.mp4:file:10', 'b.mp4:file:20'], array['a.mp4', 'b.mp4']);
update public.drive_links set relist_at = now() - interval '1 minute' where id = pg_temp.fx('nw');
select pg_temp.next('nw');
create temporary table was as select drive_id from public.drive_link_items where link_id = pg_temp.fx('nw') and name = 'a.mp4';
grant select on was to authenticated, service_role;
select pg_temp.lists('nw', 'nw', array['a.mp4:file:11', 'b.mp4:file:20'], '{"a.mp4": {"md5": "000000000000000000000000000000aa"}}');
select is(pg_temp.names(pg_temp.next('nw')), array['a.mp4'], 'the newer one is copied,');
select is(pg_temp.state('nw'), 'copying 2/2', 'and both files are still in');
savepoint newer_in;
select pg_temp.copies('nw', 'a.mp4');
select is(pg_temp.state('nw'), 'copying 2/2', 'it is in: still two files');
select is((select row(v ->> 'do', v -> 'items' -> 0 ->> 'drive_id' = (select drive_id from was))::text from pg_temp.next('nw') v), row('aside', true)::text, 'and now the older copy gets a name that says so');
rollback to savepoint newer_in;
select pg_temp.reports('nw', 'missed', format('%L, ''no_access''', (pg_temp.i('nw', 'a.mp4')).id));
select is((select row(state, drive_id = (select drive_id from was), kept_id)::text from pg_temp.i('nw', 'a.mp4')), row('checked', true, null::text)::text, 'the newer one can''t be copied: the copy that is in stays its copy');
select pg_temp.next('nw');
select is(pg_temp.state('nw'), 'done 2/2', 'and nothing went missing');
rollback to savepoint newer;

-- Handed in with some of it, cancelled, opened again: the rest still comes in
savepoint late_rest;
select pg_temp.day('lr', 'busy', array['a.mp4:file:10', 'b.mp4:file:20'], array['a.mp4']);
insert into public.task_submissions (task_id, version, submitted_by) values (pg_temp.fx('busy'), 1, pg_temp.fx('crew'));
update public.drive_links l set submission_id = s.id, files_handed_in = 1 from public.task_submissions s where s.task_id = pg_temp.fx('busy') and l.id = pg_temp.fx('lr');
update public.tasks set state = 'submitted', submitted_at = now(), submitted_by = pg_temp.fx('crew') where id = pg_temp.fx('busy');
update public.tasks set state = 'cancelled', cancelled_at = now(), cancelled_reason = 'Client left' where id = pg_temp.fx('busy');
select is((pg_temp.l('lr')).state, 'stopped', 'cancelled: the rest of it stops');
update public.tasks set state = 'changes_requested', cancelled_at = null, cancelled_reason = null where id = pg_temp.fx('busy');
select is((select row(state, version, next_at <= now())::text from pg_temp.l('lr')), row('checking', 1, true)::text, 'opened again: it carries on, in its own version');
rollback to savepoint late_rest;

-- The task's folder that Google wouldn't share the first time
savepoint shared;
select pg_temp.day('sh', 'busy', array['a.mp4:file:10', 'b.mp4:file:20'], array['a.mp4']);
insert into public.drive_folders (org_id, account_sub, kind, name, drive_folder_id, task_id) values (pg_temp.fx('org'), 'sub-a', 'task', 'Busy', 'task-folder', pg_temp.fx('busy'));
select isnt(pg_temp.next('sh') ->> 'do', 'place', 'asked a moment ago: not again');
update public.drive_links set placed_at = now() - interval '61 minutes' where id = pg_temp.fx('sh');
select is(pg_temp.next('sh') ->> 'do', 'place', 'an hour later its folder is asked for once more');
select pg_temp.reports('sh', 'placed', $$'task-folder', 'sub-a'$$);
select isnt(pg_temp.next('sh') ->> 'do', 'place', 'and then not for an hour');
rollback to savepoint shared;

-- A tree of nothing but folders ends too
savepoint folders;
select pg_temp.pastes('tree', 'crew', 'busy');
select pg_temp.holds('tree');
select pg_temp.reports('tree', 'looked', $$'{"kind": "folder", "name": "Tree"}'$$);
do $$
begin
  for p in 1..21 loop
    perform pg_temp.reports('tree', 'listed', format('%L, %L::jsonb, false', (pg_temp.i('tree', 'tree')).id,
      (select jsonb_agg(jsonb_build_object('id', format('folder-%s-%s', p, n), 'name', n::text, 'kind', 'folder')) from generate_series(1, 1000) n)));
  end loop;
end;
$$;
select is((select row(state, problem)::text from pg_temp.l('tree')), row('failed', 'too_many')::text, 'more than 20,000 folders');
rollback to savepoint folders;

-- An Admin of the task who also coordinates a helping freelancer: the page sends whom they act for with every tap
savepoint also_acts;
update public.member_coordinators set coordinator_id = pg_temp.fx('adm_c') where member_id = pg_temp.fx('free');
select pg_temp.pastes('mine', 'crew', 't');
update public.drive_links set state = 'failed', problem = 'gave_up', next_at = null where id = pg_temp.fx('mine');
select is(pg_temp.does('adm_c', 'retry', 'mine', 'free'), 'yes', 'the task''s Admin tries again, whomever they also act for');
select is(pg_temp.does('adm_c', 'left_out', 'mine', 'free'), 'FORBIDDEN', 'and still can''t leave out somebody else''s');
update public.member_coordinators set coordinator_id = pg_temp.fx('crew_k') where member_id = pg_temp.fx('free');
update public.drive_links set state = 'failed', problem = 'gave_up', next_at = null where id = pg_temp.fx('mine');
select is(pg_temp.does('crew_k', 'retry', 'mine', 'free'), 'FORBIDDEN', 'a coordinator who isn''t the task''s Admin: only what is their freelancer''s');
rollback to savepoint also_acts;

-- "Copy it" said between the count and Google's answer about the room (it was full a moment ago): counted again, for what came since
savepoint said_between;
select pg_temp.pastes('room', 'crew', 't');
select pg_temp.holds('room');
select pg_temp.next('room', 0);
select pg_temp.reports('room', 'looked', $$'{"kind": "folder", "name": "Day 9", "owned": false}'$$);
select pg_temp.next('room', 0);
select is(pg_temp.lists('room', 'room', array['a.mp4:file:1000', 'b.mp4:file:2000']), '2', 'listed');
update public.drive_account set quota_used_bytes = 1900000000000, quota_checked_at = now() - interval '1 minute' where org_id = pg_temp.fx('org');
select is(pg_temp.next('room', 0) ->> 'do', 'space', 'counted; by the last number it doesn''t fit, so Google is asked');
select is(pg_temp.does('crew', 'start', 'room'), 'yes', 'started in that moment');
select is(pg_temp.next('room', 0) ->> 'do', 'look', 'it is looked at again first');
select pg_temp.reports('room', 'looked', $$'{"kind": "folder", "name": "Day 9", "owned": false}'$$);
select is(pg_temp.next('room', 0) ->> 'do', 'list', 'and every folder listed again');
select is(pg_temp.lists('room', 'room', array['a.mp4:file:1000', 'b.mp4:file:2000', 'c.mp4:file:500']), '1', 'one more has come meanwhile');
update public.drive_account set quota_used_bytes = 1000000000000, quota_checked_at = now() + interval '1 second' where org_id = pg_temp.fx('org');
select is(pg_temp.next('room', 0), '{"do": "nothing"}'::jsonb, 'there is room by now, and the look a tap started copies nothing');
select is((select row(state, started_at is not null, next_at <= now())::text from pg_temp.l('room')), row('copying', true, true)::text,
  'but it is on its way, for the every-minute job');
select is(pg_temp.next('room') ->> 'do', 'place', 'which goes on with it');
rollback to savepoint said_between;

-- "Ready" only once it is known to fit
savepoint fits;
select pg_temp.pastes('one_file', 'crew', 't');
select pg_temp.holds('one_file');
select pg_temp.next('one_file', 0);
select is(pg_temp.reports('one_file', 'looked', $$'{"kind": "file", "name": "big.mov", "owned": false, "can_copy": true, "size": 700000000000, "md5": "9dd4e461268c8034f5c8564e155c67a6"}'$$), 'counting',
  'one file: counted, and nobody is offered to copy it yet');
update public.drive_account set quota_used_bytes = 1790000000000, quota_checked_at = now() - interval '1 minute' where org_id = pg_temp.fx('org');
select is(pg_temp.next('one_file', 0) ->> 'do', 'space', 'Google is asked how full the Drive is');
select is((select state::text from pg_temp.l('one_file')), 'counting', 'still not ready');
update public.drive_account set quota_checked_at = now() + interval '1 second' where org_id = pg_temp.fx('org');
select pg_temp.next('one_file', 0);
select is((select row(state, problem)::text from pg_temp.l('one_file')), row('failed', 'no_room')::text, 'it doesn''t fit, and never was ready');
rollback to savepoint fits;

-- ✕ on a link nobody had started when the person looked
savepoint since;
select pg_temp.pastes('seen', 'crew', 't');
select is(pg_temp.does('crew', 'start', 'seen'), 'yes', 'somebody starts it on another device');
select pg_temp.act_as('crew');
select is(pg_temp.code(format('select public.drive_link_left_out(%L, null, true)', pg_temp.fx('seen'))), 'CONFLICT', '✕ on a page that still says "not copied yet": asked first');
select pg_temp.act_as('system');
select is((select state::text from pg_temp.l('seen')), 'checking', 'and it goes on');
select is(pg_temp.does('crew', 'left_out', 'seen'), 'yes', 'once the person has said so, it goes');
select pg_temp.pastes('seen2', 'crew', 't');
select pg_temp.act_as('crew');
select is(pg_temp.code(format('select public.drive_link_left_out(%L, null, true)', pg_temp.fx('seen2'))), 'yes', 'one nobody started goes at once');
select pg_temp.act_as('system');
rollback to savepoint since;

-- Nothing in it but folders only some people can open: closed, not "copying turned off"
savepoint limited;
select pg_temp.pastes('lim', 'crew', 't');
select pg_temp.holds('lim');
select pg_temp.next('lim', 0);
select pg_temp.reports('lim', 'looked', $$'{"kind": "folder", "name": "Day 8", "owned": false}'$$);
select pg_temp.next('lim', 0);
select pg_temp.lists('lim', 'lim', array['closed:folder'], '{"closed": {"can_list": false}}');
select pg_temp.next('lim', 0);
select is((select row(state, problem)::text from pg_temp.l('lim')), row('private', null::text)::text, 'it needs "Anyone with the link"');
rollback to savepoint limited;

-- What a whole listing no longer finds isn't behind the link any more -----------------------------------------------------------------
savepoint taken_away;
select pg_temp.pastes('cut', 'crew', 't');
select pg_temp.holds('cut');
select pg_temp.reports('cut', 'looked', $$'{"kind": "folder", "name": "Cut"}'$$);
select pg_temp.lists('cut', 'cut', array['keep.mp4:file:10', 'wrong.mov:file:749000000000', 'old:folder']);
select pg_temp.lists('cut', 'old', array['inside.mp4:file:20', 'locked.mp4:file:5'], '{"locked.mp4": {"can_copy": false}}');
update public.drive_account set quota_used_bytes = 1500000000000, quota_checked_at = now() + interval '1 second' where org_id = pg_temp.fx('org');
select pg_temp.next('cut');
select is((select row(state, problem, files_total)::text from pg_temp.l('cut')), row('failed', 'no_room', 4)::text, 'a file sent by mistake doesn''t fit');
select is(pg_temp.does('crew', 'retry', 'cut'), 'yes', 'its sender takes it out, and a folder too');
select pg_temp.holds('cut');
select pg_temp.next('cut');
select pg_temp.reports('cut', 'looked', $$'{"kind": "folder", "name": "Cut"}'$$);
select pg_temp.lists('cut', 'cut', array['keep.mp4:file:10']);
select is(pg_temp.next('cut') ->> 'item', (pg_temp.i('cut', 'old')).id::text, 'the folder that is gone is asked about once more,');
select is(pg_temp.reports('cut', 'missed', format('%L, ''cannot_list''', (pg_temp.i('cut', 'old')).id)), 'waiting', 'and can''t be opened');
select pg_temp.next('cut');
select is((select row(state, files_total, folders_total, bytes_total, files_refused)::text from pg_temp.l('cut')), row('ready', 1, 1, 10, 0)::text,
  'now it is what is there: one file, and it fits');
select is((select array_agg(name order by name) from public.drive_link_items where link_id = pg_temp.fx('cut')), array['Cut', 'keep.mp4'], 'the rest is forgotten');
rollback to savepoint taken_away;

savepoint sent_again;
select pg_temp.pastes('twice', 'crew', 't');
select pg_temp.does('crew', 'start', 'twice');
select pg_temp.holds('twice');
select pg_temp.reports('twice', 'looked', $$'{"kind": "folder", "name": "Twice"}'$$);
select pg_temp.lists('twice', 'twice', array['a.mp4:file:10', 'b.mp4:file:20']);
select pg_temp.next('twice');
select pg_temp.reports('twice', 'placed', $$'task-folder', 'sub-a'$$);
select pg_temp.next('twice');
select pg_temp.reports('twice', 'made', format('array[%L]::uuid[]', (pg_temp.i('twice', 'twice')).id));
select pg_temp.next('twice');
select pg_temp.copies('twice', 'a.mp4');
select is(pg_temp.reports('twice', 'missed', format('%L, ''gone''', (pg_temp.i('twice', 'b.mp4')).id)), 'refused', 'a clip was deleted while it was copied');
select pg_temp.next('twice');
select is((select row(state, files_copied, files_total)::text from pg_temp.l('twice')), row('partly', 1, 2)::text, 'in part, and it is named');
select pg_temp.does('crew', 'retry', 'twice');
select pg_temp.holds('twice');
select pg_temp.reports('twice', 'looked', $$'{"kind": "folder", "name": "Twice"}'$$);
select pg_temp.lists('twice', 'twice', array['a.mp4:file:10', 'b again.mp4:file:20']);
select pg_temp.next('twice');
select pg_temp.next('twice');
select pg_temp.copies('twice', 'b again.mp4');
select pg_temp.next('twice');
select is((select row(state, files_copied, files_total, files_refused)::text from pg_temp.l('twice')), row('done', 2, 2, 0)::text, 'sent again, it is all in, and the deleted one is named no more');
rollback to savepoint sent_again;

savepoint too_many_no_more;
select pg_temp.pastes('huge', 'crew', 't');
select pg_temp.holds('huge');
select pg_temp.reports('huge', 'looked', $$'{"kind": "folder", "name": "Huge"}'$$);
select pg_temp.lists('huge', 'huge', array['first.mp4:file:1']);
insert into public.drive_link_items (org_id, link_id, parent_id, kind, source_id, name, size_bytes, seen_round)
select pg_temp.fx('org'), pg_temp.fx('huge'), (pg_temp.i('huge', 'huge')).id, 'file', 'huge-' || n, 'f' || n, 1, 1 from generate_series(1, 20000) n;
savepoint one_too_many;
select pg_temp.next('huge');
select is((select row(state, problem)::text from pg_temp.l('huge')), row('failed', 'too_many')::text, '20,001 files: too many');
select pg_temp.does('crew', 'retry', 'huge');
select pg_temp.holds('huge');
select pg_temp.reports('huge', 'looked', $$'{"kind": "folder", "name": "Huge"}'$$);
select pg_temp.lists('huge', 'huge', array['first.mp4:file:1', 'second.mp4:file:1']);
select pg_temp.next('huge');
select is((select row(state, files_total)::text from pg_temp.l('huge')), row('ready', 2)::text, 'its sender sorted it out: two files, and Try again gets out of it');
rollback to savepoint one_too_many;
delete from public.drive_link_items where link_id = pg_temp.fx('huge') and source_id = 'huge-1';
select pg_temp.next('huge');
select is((select row(state, files_total)::text from pg_temp.l('huge')), row('ready', 20000)::text, 'exactly 20,000 are allowed: the pasted folder doesn''t count');
rollback to savepoint too_many_no_more;

-- A folder that is open, with nothing in it that can be copied: said once, looked at for seven days ---------------------------------------
create function pg_temp.days_pass(k text, days integer) returns void language sql as $$
  update public.drive_links set waiting_since = waiting_since - days * interval '1 day', next_at = now() where id = pg_temp.fx(k);
  update public.drive_link_alerts
  set answers = split_part(answers, ':', 1) || ':' || (split_part(answers, ':', 2)::date - days), sent_at = sent_at - days * interval '1 day'
  where link_id = pg_temp.fx(k) and kind = 'drive_link_needs_you';
$$;
-- What somebody's notices about one task say, the newest wording rules aside: the words alone, in order.
create function pg_temp.said(who text, task text) returns text[] language sql stable security definer as $$
  select coalesce(array_agg(n.body order by n.body), '{}') from public.notifications n
  where n.recipient_id = pg_temp.fx(who) and n.kind = 'drive_link_needs_you' and n.entity_id = pg_temp.fx(task);
$$;
-- A task of its own with one file being copied.
create function pg_temp.copying(k text, size bigint) returns void language plpgsql as $$
begin
  perform pg_temp.make('for ' || k, 'crew', array['crew']);
  perform pg_temp.pastes(k, 'crew', 'for ' || k);
  perform pg_temp.does('crew', 'start', k);
  perform pg_temp.holds(k);
  perform pg_temp.reports(k, 'looked', format('%L', jsonb_build_object('kind', 'file', 'name', k || '.mov', 'size', size, 'md5', md5(k), 'can_copy', true)));
  perform pg_temp.reports(k, 'placed', '''task-folder'', ''sub-a''');
  perform pg_temp.next(k);
end;
$$;
savepoint nothing_to_copy;
select pg_temp.pastes('shut', 'crew', 't');
select pg_temp.holds('shut');
select pg_temp.reports('shut', 'looked', $$'{"kind": "folder", "name": "Shut"}'$$);
select pg_temp.lists('shut', 'shut', array['a.mp4:file:10', 'b.mp4:file:10'], '{"a.mp4": {"can_copy": false}, "b.mp4": {"can_copy": false}}');
create temporary table before_told as select pg_temp.told('crew', 'drive_link_needs_you') as n;
select pg_temp.next('shut');
select is((select row(state, problem, next_at)::text from pg_temp.l('shut')), row('failed', 'copy_off', now() + interval '1 day')::text, 'copying is off for every file: looked at again tomorrow');
select is(pg_temp.told('crew', 'drive_link_needs_you') - (select n from before_told), 1::bigint, 'and asked about');
select pg_temp.days_pass('shut', 6);
select pg_temp.holds('shut');
select pg_temp.next('shut');
select pg_temp.reports('shut', 'looked', $$'{"kind": "folder", "name": "Shut"}'$$);
select pg_temp.lists('shut', 'shut', array['a.mp4:file:10', 'b.mp4:file:10'], '{"a.mp4": {"can_copy": false}, "b.mp4": {"can_copy": false}}');
select pg_temp.next('shut');
select is((select row(state, problem, waiting_since)::text from pg_temp.l('shut')), row('failed', 'copy_off', now() - interval '6 days')::text, 'the sixth day: still off, and the days go on counting');
select is(pg_temp.told('crew', 'drive_link_needs_you') - (select n from before_told), 1::bigint, 'nobody is asked a second time');
savepoint sixth_day;
select pg_temp.days_pass('shut', 1);
select pg_temp.holds('shut');
select pg_temp.next('shut');
select pg_temp.reports('shut', 'looked', $$'{"kind": "folder", "name": "Shut"}'$$);
select pg_temp.next('shut');
select pg_temp.lists('shut', 'shut', array['a.mp4:file:10', 'b.mp4:file:10'], '{"a.mp4": {"can_copy": false}, "b.mp4": {"can_copy": false}}');
select pg_temp.next('shut');
select is((select row(state, problem, next_at)::text from pg_temp.l('shut')), row('failed', 'copy_off', null::timestamptz)::text, 'after seven days only Try again looks');
select is(pg_temp.said('adm_c', 't'),
  array['Its owner kept copying off for 7 days, so MaxOff stopped looking. Once it is allowed, tap Try again on the link.'],
  'and the task''s Admin is told that MaxOff stopped');
rollback to savepoint sixth_day;
-- Try again while its owner still has copying off
select is(pg_temp.does('crew', 'retry', 'shut'), 'yes', 'Try again');
select pg_temp.holds('shut');
select pg_temp.reports('shut', 'looked', $$'{"kind": "folder", "name": "Shut"}'$$);
select pg_temp.lists('shut', 'shut', array['a.mp4:file:10', 'b.mp4:file:10'], '{"a.mp4": {"can_copy": false}, "b.mp4": {"can_copy": false}}');
select pg_temp.next('shut');
select is((select row(state, problem, files_refused, next_at)::text from pg_temp.l('shut')), row('failed', 'copy_off', 2, now() + interval '1 day')::text,
  'it says the same again, and never "copy it"');
select is(app.drive_links_wait_for(pg_temp.fx('t'), 1), null, 'nor does Mark done wait for it');
-- And once its owner allows it
select pg_temp.days_pass('shut', 1);
select pg_temp.holds('shut');
select pg_temp.reports('shut', 'looked', $$'{"kind": "folder", "name": "Shut"}'$$);
select pg_temp.lists('shut', 'shut', array['a.mp4:file:10', 'b.mp4:file:10']);
select pg_temp.next('shut');
select is((select row(state, files_refused, waiting_since)::text from pg_temp.l('shut')), row('ready', 0, null::timestamptz)::text, 'allowed by now: ready');
rollback to savepoint nothing_to_copy;

savepoint another_reason;
select pg_temp.pastes('open_now', 'crew', 't');
create temporary table before_told as select pg_temp.told('crew', 'drive_link_needs_you') as n;
select pg_temp.holds('open_now');
select pg_temp.reports('open_now', 'looked', $$'{"problem": "private"}'$$);
select pg_temp.days_pass('open_now', 1);
select pg_temp.holds('open_now');
select pg_temp.reports('open_now', 'looked', $$'{"kind": "file", "name": "x.mov", "size": 10, "can_copy": false}'$$);
select is(pg_temp.told('crew', 'drive_link_needs_you') - (select n from before_told), 2::bigint, 'it was opened, with copying off: another reason, so it is said');
select is((select count(*) from public.notifications n where n.recipient_id = pg_temp.fx('crew') and n.kind = 'drive_link_needs_you'
           and n.entity_id = pg_temp.fx('t') and n.body like 'Its owner turned copying off%' and n.created_at = now()) > 0, true, 'in its own words');
rollback to savepoint another_reason;

-- "On their way" ends -----------------------------------------------------------------------------------------------------------------------
savepoint left_behind;
select is(app.drive_on_its_way(pg_temp.fx('org')), 0::bigint, 'nothing is on its way');
select pg_temp.copying('big1', 400000000000);
select pg_temp.does('crew', 'left_out', 'big1');
select is(app.drive_on_its_way(pg_temp.fx('org')), 400000000000::bigint, 'left out while Google makes it: its answer may still come, so it counts');
update public.drive_link_items set next_try_at = now() - interval '2 hours' where link_id = pg_temp.fx('big1');
select is(app.drive_on_its_way(pg_temp.fx('org')), 0::bigint, 'two hours after it should have: no more, or nothing would be copied for anybody in the end');
rollback to savepoint left_behind;

-- A stop is said once --------------------------------------------------------------------------------------------------------------------------
savepoint one_stop;
select pg_temp.make('slow', 'crew2', array['crew2']);
update public.tasks set approving_admin_id = pg_temp.fx('adm_c') where id = pg_temp.fx('slow');
select pg_temp.pastes('slow1', 'crew2', 'slow');
create temporary table before_told as select pg_temp.told('crew2', 'drive_link_stuck') as n;
update public.drive_links set moved_at = now() - interval '31 minutes' where id = pg_temp.fx('slow1');
select app.drive_links_watch(now());
-- MaxOff looks again by itself every hour, and nothing comes of it
update public.drive_links set moved_at = now(), stuck_at = null where id = pg_temp.fx('slow1');
select is(app.drive_links_watch(now()), 1, 'looked at again and still nothing in: stopped, without another half hour''s wait');
select is(pg_temp.told('crew2', 'drive_link_stuck') - (select n from before_told), 1::bigint, 'and said once');
select pg_temp.does('crew2', 'retry', 'slow1');
select is(app.drive_links_watch(now()), 0, 'somebody tries again: it gets its half hour');
update public.drive_links set moved_at = now() - interval '31 minutes' where id = pg_temp.fx('slow1');
select app.drive_links_watch(now());
select is(pg_temp.told('crew2', 'drive_link_stuck') - (select n from before_told), 2::bigint, 'and should it stop again, that is said');
rollback to savepoint one_stop;

savepoint ours_to_mend;
select pg_temp.make('dead', 'crew2', array['crew2']);
select pg_temp.pastes('dead1', 'crew2', 'dead');
create temporary table before_told as select pg_temp.told('crew2', 'drive_link_stuck') as n;
update public.drive_links set moved_at = now() - interval '31 minutes', problem = 'busy', next_at = now() - interval '31 minutes' where id = pg_temp.fx('dead1');
update public.drive_account set copier_ran_at = now() - interval '40 minutes' where org_id = pg_temp.fx('org');
select is(app.drive_links_watch(now()), 1, 'the copier has stopped, while it waited for Google: that is no reason any more');
select is(pg_temp.told('crew2', 'drive_link_stuck') - (select n from before_told), 0::bigint, 'ours to put right, so nobody is told');
rollback to savepoint ours_to_mend;

savepoint connected_just_now;
select pg_temp.make('morning', 'crew2', array['crew2']);
select pg_temp.pastes('morning1', 'crew2', 'morning');
update public.drive_links set moved_at = now() - interval '12 hours' where id = pg_temp.fx('morning1');
update public.drive_account set connected_at = now() - interval '3 minutes' where org_id = pg_temp.fx('org');
select is(app.drive_links_watch(now()), 0, 'Drive was connected again a moment ago: the copier is only picking it up');
rollback to savepoint connected_just_now;

-- "Carries on tomorrow": while the task is with its people --------------------------------------------------------------------------------------
savepoint tomorrow;
select pg_temp.make('handed_on', 'crew2', array['crew2']);
select pg_temp.pastes('handed_on1', 'crew2', 'handed_on');
update public.tasks set state = 'submitted', submitted_at = now(), submitted_by = pg_temp.fx('crew2') where id = pg_temp.fx('handed_on');
create temporary table before_told as select pg_temp.told('crew2', 'drive_link_paused') as n;
select app.drive_link_limited(pg_temp.fx('handed_on1'));
select is(pg_temp.told('crew2', 'drive_link_paused') - (select n from before_told), 0::bigint, 'after Mark done nobody is told that it takes until tomorrow');
rollback to savepoint tomorrow;

-- Put back ------------------------------------------------------------------------------------------------------------------------------------------
savepoint back_again;
select pg_temp.pastes('folder1', 'crew', 't');
select pg_temp.does('crew', 'start', 'folder1');
select pg_temp.holds('folder1');
select pg_temp.reports('folder1', 'looked', $$'{"kind": "folder", "name": "Folder 1"}'$$);
select pg_temp.lists('folder1', 'folder1', array['a.mp4:file:10']);
select pg_temp.next('folder1');
select pg_temp.reports('folder1', 'placed', $$'task-folder', 'sub-a'$$);
select pg_temp.next('folder1');
select pg_temp.reports('folder1', 'made', format('array[%L]::uuid[]', (pg_temp.i('folder1', 'folder1')).id));
select pg_temp.next('folder1');
select pg_temp.copies('folder1', 'a.mp4');
select pg_temp.next('folder1');
select is((select state from pg_temp.l('folder1')), 'done', 'a folder is in');
-- Three hours later it is listed again; it is left out in the middle of that, and put back
update public.drive_links set relist_at = now(), next_at = now() where id = pg_temp.fx('folder1');
select pg_temp.next('folder1');
update public.drive_links set failing_since = now() - interval '2 days', failures = 3 where id = pg_temp.fx('folder1');
select pg_temp.does('crew', 'left_out', 'folder1');
select is(pg_temp.next('folder1') ->> 'do', 'trash', 'left out: to the trash');
select pg_temp.reports('folder1', 'cleaned', 'true');
select is(pg_temp.does('crew', 'put_back', 'folder1'), 'yes', 'put back');
select is((select row(failing_since, failures)::text from pg_temp.l('folder1')), row(null::timestamptz, 0)::text, 'what failed days ago says nothing about it');
update public.drive_account set copier_ran_at = now() where org_id = pg_temp.fx('org');
select is(app.drive_links_wait_for(pg_temp.fx('t'), 1), 'Folder 1 is still being put back. Try again in a moment.', 'so Mark done waits for it');
savepoint its_twin;
select pg_temp.act_as('system');
insert into public.drive_links (org_id, task_id, version, pasted_by, source_id, kind, name, state, state_before, left_out_at, left_out_by, drive_id, trashed_at)
select org_id, task_id, version, pasted_by, source_id, kind, name, 'left_out', 'done', now(), pasted_by, 'twin', now() from pg_temp.l('folder1') returning id;
insert into fx select 'folder2', id from public.drive_links where drive_id = 'twin' on conflict (key) do update set id = excluded.id;
select is(pg_temp.does('crew', 'put_back', 'folder2'), 'INVALID_STATE', 'the same link, left out before, can''t come back beside it');
rollback to savepoint its_twin;
select is(pg_temp.next('folder1') ->> 'do', 'untrash', 'out of the trash');
select pg_temp.reports('folder1', 'cleaned', 'true');
select is((select row(state, next_at, rounds_done < round)::text from pg_temp.l('folder1')), row('done', now(), true)::text, 'and the listing it was cut off in is made again');
rollback to savepoint back_again;

-- A copy that answers after its file was given up ------------------------------------------------------------------------------------------------------
savepoint too_late;
select pg_temp.copying('late1', 10);
select pg_temp.reports('late1', 'missed', format('%L, ''gone''', (pg_temp.i('late1', 'late1')).id));
select is(pg_temp.reports('late1', 'copied', format('%L, %L::jsonb, null', (pg_temp.i('late1', 'late1')).id,
  jsonb_build_object('id', (pg_temp.i('late1', 'late1')).drive_id, 'size', 10, 'md5', md5('late1')))), 'refused', 'it stays given up, and nothing breaks');
rollback to savepoint too_late;

-- The task is opened again -------------------------------------------------------------------------------------------------------------------------------
savepoint reopened;
select pg_temp.make('back', 'crew', array['crew']);
select pg_temp.pastes('same1', 'crew', 'back');
update public.drive_links set state = 'failed', problem = 'folder_removed', next_at = null where id = pg_temp.fx('same1');
insert into public.task_submissions (task_id, version, submitted_by) values (pg_temp.fx('back'), 1, pg_temp.fx('crew'));
update public.tasks set state = 'submitted', submitted_at = now(), submitted_by = pg_temp.fx('crew') where id = pg_temp.fx('back');
insert into public.drive_links (org_id, task_id, version, pasted_by, source_id) select org_id, task_id, 2, pasted_by, source_id from pg_temp.l('same1');
select lives_ok(format('update public.tasks set state = ''changes_requested'' where id = %L', pg_temp.fx('back')), 'the same link is on the open version already: the task comes back all the same');
select is((select version from pg_temp.l('same1')), 1, 'and the old one stays where it was');
rollback to savepoint reopened;

savepoint late_and_cancelled;
select pg_temp.make('stopped', 'crew', array['crew']);
select pg_temp.pastes('some_late', 'crew', 'stopped');
insert into public.task_submissions (task_id, version, submitted_by) values (pg_temp.fx('stopped'), 1, pg_temp.fx('crew'));
update public.tasks set state = 'submitted', submitted_at = now(), submitted_by = pg_temp.fx('crew') where id = pg_temp.fx('stopped');
update public.drive_links set state = 'copying', files_copied = 2, files_total = 5 where id = pg_temp.fx('some_late');
update public.tasks set state = 'cancelled', cancelled_at = now(), cancelled_reason = 'Paused by the client' where id = pg_temp.fx('stopped');
select is((select state from pg_temp.l('some_late')), 'stopped', 'cancelled while late files were coming in');
update public.tasks set state = 'todo', cancelled_at = null, cancelled_reason = null where id = pg_temp.fx('stopped');
select is((select row(state, version, next_at)::text from pg_temp.l('some_late')), row('checking', 1, now())::text, 'opened again: the rest carries on');
rollback to savepoint late_and_cancelled;

-- Names as long as Google allows, folders in folders -------------------------------------------------------------------------------------------------------
savepoint long_names;
select pg_temp.pastes('deep', 'crew', 't');
select pg_temp.holds('deep');
select pg_temp.reports('deep', 'looked', $$'{"kind": "folder", "name": "Deep"}'$$);
do $$
declare
  v_in text := 'deep';
begin
  for n in 1..7 loop
    perform pg_temp.reports('deep', 'listed', format('%L, %L::jsonb, true', (select i.id from public.drive_link_items i
      where i.link_id = pg_temp.fx('deep') and i.source_id = case when n = 1 then pg_temp.src('deep') else 'deep-' || (n - 1) end),
      jsonb_build_array(jsonb_build_object('id', 'deep-' || n, 'kind', 'folder',
        'name', (select string_agg(chr(2949 + abs(hashtext(n || '-' || k)) % 40), '' order by k) from generate_series(1, 500) k)))));
  end loop;
end;
$$;
select is((select count(*) from public.drive_link_items where link_id = pg_temp.fx('deep') and length(name) = 500), 7::bigint, 'seven folders deep, each with a name of 500 letters');
rollback to savepoint long_names;

-- Not all of it could be copied: told only when more is missing than was said before the copy ------------------------------------------------
create function pg_temp.copied_with(k text, item text) returns void language plpgsql as $$
begin
  perform pg_temp.holds(k);
  perform pg_temp.reports(k, 'looked', format('%L', '{"kind": "folder", "name": "Some"}'));
  perform pg_temp.lists(k, k, array['a.mp4:file:10', 'b.mp4:file:20', 'shut.mp4:file:30'], '{"shut.mp4": {"can_copy": false}}');
  perform pg_temp.next(k);
  perform pg_temp.reports(k, 'placed', '''task-folder'', ''sub-a''');
  perform pg_temp.next(k);
  perform pg_temp.reports(k, 'made', format('array[%L]::uuid[]', (pg_temp.i(k, k)).id));
  perform pg_temp.next(k);
  perform pg_temp.copies(k, 'a.mp4');
  if item = 'b.mp4' then perform pg_temp.copies(k, 'b.mp4');
  else perform pg_temp.reports(k, 'missed', format('%L, ''gone''', (pg_temp.i(k, 'b.mp4')).id)); end if;
  perform pg_temp.next(k);
  perform pg_temp.lets_go(k);
end;
$$;
select pg_temp.make('part', 'crew', array['crew', 'crew2']);
savepoint not_all;
select pg_temp.pastes('some', 'crew2', 'part');
select pg_temp.holds('some');
select pg_temp.reports('some', 'looked', $$'{"kind": "folder", "name": "Some"}'$$);
select pg_temp.lists('some', 'some', array['a.mp4:file:10', 'b.mp4:file:20', 'shut.mp4:file:30'], '{"shut.mp4": {"can_copy": false}}');
select pg_temp.next('some');
select pg_temp.lets_go('some');
select is((select state || ' ' || files_refused from pg_temp.l('some')), 'ready 1', 'counted: one can''t be copied, and it says so before anybody says "copy it"');
select pg_temp.does('crew2', 'start', 'some');
savepoint counted;
select pg_temp.copied_with('some', 'b.mp4');
select is((select state || ' ' || files_refused from pg_temp.l('some')) || ' ' || pg_temp.said('crew2', 'part')::text, 'partly 1 {}', 'the one that was said is the one that is missing: no message');
rollback to savepoint counted;
select pg_temp.copied_with('some', 'nothing more');
select is((select state || ' ' || files_refused from pg_temp.l('some')), 'partly 2', 'a clip was deleted at its source while it was being copied');
select is(pg_temp.said('crew2', 'part'), array['1 more file couldn''t be copied. Tap the link to see which, then Try again.'], 'whoever pasted it is told of that one');
select is(pg_temp.said('crew', 'part') || pg_temp.said('adm_c', 'part'), '{}'::text[], 'and only they');
select pg_temp.does('crew2', 'retry', 'some');
select pg_temp.copied_with('some', 'nothing more');
select is(array_length(pg_temp.said('crew2', 'part'), 1), 1, 'tried again with the same end: not said twice');
rollback to savepoint counted;
update public.tasks set state = 'submitted' where id = pg_temp.fx('part');
select pg_temp.copied_with('some', 'nothing more');
select is((select state || ' ' || files_refused from pg_temp.l('some')) || ' ' || pg_temp.said('crew2', 'part')::text, 'partly 2 {}', 'after Mark done nobody is asked for anything');
rollback to savepoint not_all;
-- "Copy it" said at once: nothing had been said before the copy.
select pg_temp.pastes('some', 'crew2', 'part');
select pg_temp.does('crew2', 'start', 'some');
select pg_temp.copied_with('some', 'nothing more');
select is(pg_temp.said('crew2', 'part'), array['2 files couldn''t be copied. Tap the link to see which, then Try again.'], 'started before it was counted: all that is missing is said');
rollback to savepoint not_all;

-- The sender tidies up between two listings: what was moved stays, also when the folder it came from is removed ---------------------------------
savepoint tidied;
create function pg_temp.lists_all(k text, pages jsonb) returns void language plpgsql as $$
declare
  v jsonb;
  v_name text;
begin
  -- Each folder as it is asked for; one that isn't among the pages can't be opened any more.
  for turn in 1..9 loop
    v := pg_temp.next(k);
    exit when v ->> 'do' <> 'list';
    select x.name into v_name from public.drive_link_items x where x.id = (v ->> 'item')::uuid;
    if pages ? v_name then
      perform pg_temp.lists(k, case when v_name = 'Tidy' then k else v_name end,
        (select coalesce(array_agg(p), '{}') from jsonb_array_elements_text(pages -> v_name) p));
    else
      perform pg_temp.reports(k, 'missed', format('%L, ''cannot_list''', v ->> 'item'));
    end if;
  end loop;
end;
$$;
create function pg_temp.tidy(k text, pages jsonb) returns text language plpgsql as $$
begin
  perform pg_temp.pastes(k, 'crew2', 'part');
  perform pg_temp.holds(k);
  perform pg_temp.reports(k, 'looked', format('%L', '{"kind": "folder", "name": "Tidy"}'));
  perform pg_temp.lists_all(k, '{"Tidy": ["cam:folder", "y.mp4:file:30"], "cam": ["x1.mp4:file:10", "x2.mp4:file:20", "sub:folder"], "sub": ["z.mp4:file:40"]}');
  perform pg_temp.does('crew2', 'start', k);
  perform pg_temp.next(k);
  perform pg_temp.reports(k, 'looked', format('%L', '{"kind": "folder", "name": "Tidy"}'));
  perform pg_temp.lists_all(k, pages);
  return (select string_agg(x.name || ' in ' || p.name || ' (' || x.path || ')', ', ' order by x.name) from public.drive_link_items x
          join public.drive_link_items p on p.id = x.parent_id where x.link_id = pg_temp.fx(k) and x.kind <> 'folder');
end;
$$;
select is(pg_temp.tidy('t1', '{"Tidy": ["x1.mp4:file:10", "x2.mp4:file:20", "sub:folder", "y.mp4:file:30"], "sub": ["z.mp4:file:40"]}'),
  'x1.mp4 in Tidy (), x2.mp4 in Tidy (), y.mp4 in Tidy (), z.mp4 in sub (sub)', 'two files and a folder moved up, and the folder they were in removed: all four are still to come');
select is((select row(files_total, folders_total, bytes_total)::text from pg_temp.l('t1')), row(4, 2, 100)::text, 'and counted');
select pg_temp.lets_go('t1');
select is(pg_temp.tidy('t2', '{"Tidy": ["sub:folder", "y.mp4:file:30"], "sub": ["z.mp4:file:40", "cam:folder"], "cam": ["x1.mp4:file:10", "x2.mp4:file:20"]}'),
  'x1.mp4 in cam (sub/cam), x2.mp4 in cam (sub/cam), y.mp4 in Tidy (), z.mp4 in sub (sub)', 'two folders that changed places: each file once, where it is now');
select pg_temp.lets_go('t2');
select is(pg_temp.tidy('t3', '{"Tidy": ["y.mp4:file:30", "sub:folder"], "sub": ["z.mp4:file:40"]}'),
  'y.mp4 in Tidy (), z.mp4 in sub (sub)', 'what was deleted with its folder is forgotten, as before');
rollback to savepoint tidied;

-- Nothing about a link in what people read ---------------------------------------------------------------------------------------------------
select is((select count(*) from public.activity_log where (meta::text || diff::text) ~ '(src-|made-|task-folder|sub-a)')
          + (select count(*) from public.notifications where (title || coalesce(body, '') || payload::text) ~ '(src-|made-|task-folder|\.mov|\.mp4)'),
  0::bigint, 'no address, id or file name in any history row or notice');

select * from finish();
rollback;
