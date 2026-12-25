-- v5.5 pasted Google Drive links as part of a hand-in (migration v55_drive_links_handed_in; DATA-MODEL §8c, WORKFLOWS
-- §3 and §5D): what Mark done waits for and when it no longer does; what is handed in and counted; redo; late judged by
-- what people put in and never by Google's time; not overdue while a link pasted in time is copied (lists, reports, the
-- evening report, reminders); what each person reads of a link; the row's buttons against what the database allows.
-- Neutral names, example.com addresses and made-up ids only. People and helpers as in 212.
begin;
create extension if not exists pgtap with schema extensions;
select plan(159);

create temporary table fx (key text primary key, id uuid);
insert into fx values
  ('owner',    '10000000-0000-4000-8000-000000000001'),
  ('gone',     '10000000-0000-4000-8000-000000000004'),
  ('adm_c',    '00000000-0000-4000-8000-000000213001'),
  ('adm_l',    '00000000-0000-4000-8000-000000213002'),
  ('adm_x',    '00000000-0000-4000-8000-000000213003'),
  ('crew',     '00000000-0000-4000-8000-000000213004'),
  ('crew2',    '00000000-0000-4000-8000-000000213005'),
  ('crew_k',   '00000000-0000-4000-8000-000000213006'),
  ('crew_out', '00000000-0000-4000-8000-000000213007'),
  ('free',     '00000000-0000-4000-8000-000000213008'),
  ('client',   '00000000-0000-4000-8000-000000213020'),
  ('type_off', '00000000-0000-4000-8000-000000213030');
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
create function pg_temp.names(v jsonb) returns text[] language sql immutable as $$
  select array_agg(x ->> 'name' order by x ->> 'name') from jsonb_array_elements(v -> 'items') x;
$$;
grant execute on all functions in schema pg_temp to authenticated, service_role, anon;

insert into auth.users (id, email) select id, key || '-213@example.com' from fx where key like 'adm\_%' or key like 'crew%';
insert into public.members (id, org_id, full_name, email, role, status, engagement, joined_at)
select pg_temp.fx(k), pg_temp.fx('org'), n, k || '-213@example.com', r::public.member_role, 'active', 'permanent', now() - interval '60 days'
from (values ('adm_c', 'Cora Maker', 'admin'), ('adm_l', 'Lea Client', 'admin'), ('adm_x', 'Xan Outside', 'admin'),
             ('crew', 'Jo Primary', 'staff'), ('crew2', 'Bea Second', 'staff'), ('crew_k', 'Kay Crewcoord', 'staff'),
             ('crew_out', 'Pat Away', 'staff')) v(k, n, r);
insert into public.members (id, org_id, full_name, email, role, status, engagement, joined_at)
values (pg_temp.fx('free'), pg_temp.fx('org'), 'Fen Free', null, 'staff', 'active', 'freelance', now() - interval '60 days');
insert into public.member_coordinators (member_id, coordinator_id) values (pg_temp.fx('free'), pg_temp.fx('crew_k'));
insert into public.clients (id, org_id, name, state, admin_id, activated_at)
values (pg_temp.fx('client'), pg_temp.fx('org'), 'Links client 213', 'active', pg_temp.fx('adm_l'), now());
insert into public.task_types (id, org_id, name, kind, shows_on_calendar, has_location, position, has_handin)
values (pg_temp.fx('type_off'), pg_temp.fx('org'), 'No files 213', 'normal', false, false, 'z213', false);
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
  values (pg_temp.fx('org'), 'Links 213 ' || k, pg_temp.fx(type_k), 'medium', now() + interval '3 days', 'todo', pg_temp.fx(by),
          pg_temp.fx(primary_k), 'none', pg_temp.fx(client)) returning id into v;
  insert into public.task_assignees (task_id, member_id, is_primary) select v, pg_temp.fx(a), a = primary_k from unnest(assignees) a;
  insert into fx values (k, v);
end;
$$;

create function pg_temp.read(who text, task text) returns jsonb language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.act_as(who);
  v := public.handin_versions(pg_temp.fx(task));
  perform pg_temp.act_as('system');
  return v;
end;
$$;
create function pg_temp.row(who text, task text, k text) returns jsonb language sql as $$
  select x from jsonb_array_elements(pg_temp.read(who, task) -> 'versions') v, jsonb_array_elements(v -> 'drive_links') x
  where x ->> 'id' = pg_temp.fx(k)::text;
$$;
create function pg_temp.done_says(task text, who text default 'crew', late text default null) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.act_as(who);
  v := pg_temp.words(format('select public.task_submit_done(%L, null, %L)', pg_temp.fx(task), late));
  perform pg_temp.act_as('system');
  return v;
end;
$$;
-- A folder link of `files` files, pasted, counted, started, with `copied` of them in Drive.
create function pg_temp.folder(k text, who text, task text, files integer, copied integer, go boolean default true) returns void language plpgsql as $$
declare
  n integer;
begin
  perform pg_temp.pastes(k, who, task);
  if go then
    perform pg_temp.does(who, 'start', k);
  end if;
  perform pg_temp.holds(k);
  perform pg_temp.reports(k, 'looked', format('%L', jsonb_build_object('kind', 'folder', 'name', initcap(k))));
  perform pg_temp.lists(k, k, (select array_agg(k || x || '.mp4:file:100') from generate_series(1, files) x));
  perform pg_temp.next(k);
  if go then
    perform pg_temp.reports(k, 'placed', $q$'task-folder', 'sub-a'$q$);
    perform pg_temp.next(k);
    perform pg_temp.reports(k, 'made', format('array[%L]::uuid[]', (pg_temp.i(k, k)).id));
    if copied > 0 then
      for n in 1..copied loop
        perform pg_temp.next(k, 1);
        perform pg_temp.copies(k, k || n || '.mp4');
      end loop;
    end if;
  end if;
  if copied = files then
    perform pg_temp.next(k);
  end if;
  perform pg_temp.lets_go(k);
end;
$$;
-- What a row offers against what the database answers. Null: no difference.
create function pg_temp.differences(who text, task text, behalf text default null) returns text language plpgsql as $$
declare
  x jsonb;
  w record;
  v_said text;
  v text[] := '{}';
begin
  for x in select e from jsonb_array_elements(pg_temp.read(who, task) -> 'versions') ver, jsonb_array_elements(ver -> 'drive_links') e loop
    for w in select * from (values ('can_leave_out', 'left_out'), ('can_put_back', 'put_back'), ('can_retry', 'retry')) c(flag, fn) loop
      perform pg_temp.act_as(who);
      v_said := pg_temp.undone(format('select public.drive_link_%s(%L, %L)', w.fn, x ->> 'id', pg_temp.fx(behalf)));
      perform pg_temp.act_as('system');
      if (v_said = 'yes') is distinct from (x ->> w.flag)::boolean then
        v := v || format('%s %s: row %s, database %s', x ->> 'name', w.flag, x ->> w.flag, v_said);
      end if;
    end loop;
    perform pg_temp.act_as(who);
    v_said := pg_temp.undone(format('select count(*) from public.drive_link_not_copied(%L)', x ->> 'id'));
    perform pg_temp.act_as('system');
    if (v_said = 'yes') is distinct from (x ->> 'can_list_not_copied')::boolean then
      v := v || format('%s can_list_not_copied: row %s, database %s', x ->> 'name', x ->> 'can_list_not_copied', v_said);
    end if;
  end loop;
  return nullif(array_to_string(v[1:4], '; '), '');
end;
$$;
grant execute on all functions in schema pg_temp to authenticated, service_role, anon;
update public.drive_account set copier_ran_at = now() where org_id = pg_temp.fx('org');
select pg_temp.make('t', 'crew', array['crew', 'crew2', 'free'], 'client');
select pg_temp.make('waits', 'crew', array['crew', 'crew2']);
select pg_temp.make('half', 'crew', array['crew', 'crew2']);
select pg_temp.make('ontime', 'crew', array['crew']);
select pg_temp.make('late', 'crew', array['crew']);
select pg_temp.make('plain', 'crew', array['crew']);
select pg_temp.make('soon', 'crew', array['crew', 'crew2']);

-- 1. What Mark done waits for ----------------------------------------------------------------------------------------------
select pg_temp.pastes('reel', 'crew2', 'waits');
select is(pg_temp.done_says('waits'), 'The Drive link is still copying. Wait for it, or leave it out.', 'a link just pasted: Mark done waits');
select is(pg_temp.read('crew', 'waits') ->> 'copying', 'The Drive link is still copying. Wait for it, or leave it out.', 'the read says the same before the tap');
select pg_temp.does('crew2', 'left_out', 'reel');
select is(pg_temp.read('crew', 'waits') -> 'copying', 'null'::jsonb, 'left out: nothing holds it');
select pg_temp.folder('teaser', 'crew2', 'waits', 2, 0, false);
select is(pg_temp.done_says('waits'), 'Teaser hasn''t been copied yet. Copy it, or leave it out.', 'counted and not started');
select pg_temp.does('crew2', 'start', 'teaser');
select is(pg_temp.done_says('waits'), 'Teaser is still copying. Wait for it, or leave it out.', 'being copied, by its name');
select pg_temp.pastes('more', 'crew', 'waits');
select is(pg_temp.done_says('waits'), '2 Drive links are still being copied. Wait for them, or leave them out.', 'two of them');
select pg_temp.does('crew', 'left_out', 'more');
savepoint words;
select pg_temp.folder('two_a', 'crew', 'waits', 1, 0, false);
select is(pg_temp.done_says('waits'), 'Two_a hasn''t been copied yet. Copy it, or leave it out.', 'one that waits for a tap is said before one that only takes time');
select pg_temp.folder('two_b', 'crew', 'waits', 1, 0, false);
select is(pg_temp.done_says('waits'), '2 Drive links haven''t been copied yet. Copy them, or leave them out.', 'two nobody has started');
rollback to savepoint words;
-- The timer's looks at a folder nobody has seen a file in (migration v55_empty_folder) hold nobody; a person's own tap does
savepoint nobody_seen;
select pg_temp.pastes('void', 'crew', 'ontime');
select pg_temp.holds('void');
select pg_temp.reports('void', 'looked', $$'{"kind": "folder", "name": "Void"}'$$);
select is(pg_temp.done_says('ontime'), 'Void is still copying. Wait for it, or leave it out.', 'the first look at a folder is waited for');
select pg_temp.lists('void', 'void', array[]::text[]);
select pg_temp.next('void');
select pg_temp.lets_go('void');
update public.drive_links set next_at = now(), started_at = now(), started_by = pg_temp.fx('crew') where id = pg_temp.fx('void');
select pg_temp.holds('void');
savepoint marked;
select is((select state from pg_temp.l('void')) || coalesce(pg_temp.done_says('ontime'), ''), 'checking', 'empty: the timer looks again, and Mark done doesn''t wait for that');
rollback to savepoint marked;
select pg_temp.reports('void', 'looked', $$'{"kind": "folder", "name": "Void"}'$$);
select is((select state from pg_temp.l('void')) || coalesce(pg_temp.read('crew', 'ontime') ->> 'copying', ''), 'counting', 'nor while it lists the folder');
select is((select copying_since from public.tasks where id = pg_temp.fx('ontime')), null, 'and no deadline is held');
savepoint by_the_timer;
select pg_temp.lists('void', 'void', array['v1.mp4:file:100']);
select pg_temp.next('void');
select is(pg_temp.done_says('ontime'), 'Void is still copying. Wait for it, or leave it out.', 'there is a file: it is copied, and waited for');
select is((select copying_since from public.tasks where id = pg_temp.fx('ontime')), now(), 'and the deadline with it');
rollback to savepoint by_the_timer;
select pg_temp.lists('void', 'void', array[]::text[]);
select pg_temp.next('void');
select pg_temp.does('crew', 'retry', 'void');
select is(pg_temp.done_says('ontime'), 'Void is still copying. Wait for it, or leave it out.', 'Try again is a person''s: that look is waited for');
rollback to savepoint nobody_seen;
-- A Put back is waited for, as one of a file is; one Drive doesn't do ends with Mark done
savepoint put_back;
select pg_temp.folder('pb', 'crew', 'waits', 1, 1);
select pg_temp.does('crew', 'left_out', 'teaser');
select pg_temp.does('crew', 'left_out', 'pb');
select pg_temp.holds('pb');
select pg_temp.reports('pb', 'cleaned', 'true');
select pg_temp.does('crew', 'put_back', 'pb');
select is(pg_temp.done_says('waits'), 'Pb is still being put back. Try again in a moment.', 'Mark done waits a moment for a Put back');
select pg_temp.reports('pb', 'waits', 'false');
select is(pg_temp.done_says('waits'), null, 'one Drive didn''t answer holds nobody');
select is((select row(state, cleanup, submission_id, next_at, trashed_at is not null)::text from pg_temp.l('pb')), row('left_out', null::text, null::uuid, null::timestamptz, true)::text,
  'and ends with it: left out, in Drive''s trash');
rollback to savepoint put_back;
-- Never for ever
savepoint frees;
update public.drive_account set copier_ran_at = now() - interval '14 minutes' where org_id = pg_temp.fx('org');
select isnt(pg_temp.read('crew', 'waits') ->> 'copying', null, 'the copier ran 14 minutes ago: it still waits');
update public.drive_account set copier_ran_at = now() - interval '16 minutes' where org_id = pg_temp.fx('org');
select is(pg_temp.done_says('waits'), null, 'a copier that has stopped holds nobody');
rollback to savepoint frees;
savepoint frees2;
update public.drive_links set stuck_at = now() where id = pg_temp.fx('teaser');
select is(pg_temp.done_says('waits'), null, 'nor does a stuck copy');
rollback to savepoint frees2;
savepoint frees3;
update public.drive_account set state = 'needs_reconnect' where org_id = pg_temp.fx('org');
select is(pg_temp.done_says('waits'), null, 'nor a Drive only the Owner can reconnect');
rollback to savepoint frees3;
savepoint frees4;
update public.drive_links set problem = 'daily_limit', next_at = now() + interval '1 hour' where id = pg_temp.fx('teaser');
select isnt(pg_temp.done_says('waits'), null, 'waiting for Google''s daily limit still holds it');
update public.drive_links set state = 'private', problem = null where id = pg_temp.fx('teaser');
select is(pg_temp.done_says('waits'), null, 'a closed link does not');
rollback to savepoint frees4;

-- 2. What is handed in, and how it counts -------------------------------------------------------------------------------------
select pg_temp.folder('day', 'crew2', 't', 3, 3);
select pg_temp.folder('raw', 'crew', 't', 4, 1);
update public.drive_links set state = 'private', next_at = now() + interval '1 day' where id = pg_temp.fx('raw');
select pg_temp.pastes('none', 'crew', 't');
update public.drive_links set state = 'failed', problem = 'empty', next_at = null where id = pg_temp.fx('none');
insert into public.handin_files (org_id, task_id, version, added_by, name, size_bytes, account_sub, state, drive_file_id, done_at, check_kind, drive_name)
values (pg_temp.fx('org'), pg_temp.fx('t'), 1, pg_temp.fx('crew'), 'cut.mp4', 50, 'sub-a', 'done', 'd-cut', now(), 'size_only', 'v1 - cut.mp4');
select is(pg_temp.done_says('t'), null, 'one all in, one stopped halfway, one that failed: marked done');
insert into fx select 'v1', id from public.task_submissions where task_id = pg_temp.fx('t');
select is((select array_agg(d.name || ' ' || d.files_handed_in order by d.name) from public.drive_links d where d.submission_id = pg_temp.fx('v1')), array['Day 3', 'Raw 1'],
  'handed in with what was copied of each; the failed one isn''t part of it');
select is((select meta - 'late' - 'admin_step' from public.activity_log where action = 'submitted' and entity_id = pg_temp.fx('t')), '{"version": 1, "files": 5, "bytes": 450}'::jsonb, 'five files in the history');
select ok((select body like '% · v1 · 5 files' from public.notifications where kind = 'task_submitted' and entity_id = pg_temp.fx('t')), 'and in the notice');
select pg_temp.act_as('adm_c');
select is((select row(files, bytes)::text from public.handin_counts(array[pg_temp.fx('v1')])), row(5, 450::bigint)::text, 'and for Approvals');
select pg_temp.act_as('system');
-- The rest of it comes later.
update public.drive_links set state = 'copying', next_at = now() where id = pg_temp.fx('raw');
select pg_temp.holds('raw');
select pg_temp.next('raw', 1);
select is(pg_temp.copies('raw', 'raw2.mp4'), 'checked', 'the closed link opens and goes on');
select is((select row(x ->> 'files_late', x ->> 'bytes_late')::text from pg_temp.row('adm_c', 't', 'raw') x), row('1', '100')::text, 'that file reads "Arrived after Mark done", its size apart too');
select pg_temp.act_as('adm_c');
select is((select row(files, bytes)::text from public.handin_counts(array[pg_temp.fx('v1')])), row(5, 450::bigint)::text, 'and the version''s count and size stay');
select pg_temp.act_as('system');

-- 3. Request changes: a pasted link is one line, and moves whole ----------------------------------------------------------------
select pg_temp.act_as('owner');
select is(pg_temp.words(format('select public.task_review_files(%L, ''x'', array[%L]::uuid[])', pg_temp.fx('t'), pg_temp.fx('none'))),
  'Only files of the version handed in, in Drive, can be ticked.', 'one that isn''t part of the version can''t be ticked');
select pg_temp.act_as('system');
select is((select string_agg(k || ' ' || (pg_temp.row('owner', 't', k) ->> 'handed_in'), ', ' order by k) from unnest(array['day', 'none', 'raw']) k), 'day true, none false, raw true',
  'the read says which can');
savepoint removed;
update public.drive_links set missing_seen_at = now() where id = pg_temp.fx('day');
select pg_temp.act_as('owner');
select is(pg_temp.code(format('select public.task_review_files(%L, ''x'', array[%L]::uuid[])', pg_temp.fx('t'), pg_temp.fx('day'))), 'VALIDATION', 'nor one that was removed in Drive, as a file can''t');
select pg_temp.act_as('system');
select is(pg_temp.row('owner', 't', 'day') ->> 'handed_in', 'false', 'and the read says so');
rollback to savepoint removed;
-- What it was when it was handed in stays on record, whatever becomes of its folder; it is looked for daily, though it isn't through
savepoint swept;
select is((select count(*) from public.drive_links_check_daily(now() + interval '1 hour') d where d.link_id = pg_temp.fx('raw')), 1::bigint, 'one handed in halfway is checked daily too');
select pg_temp.reports('raw', 'fails', '''folder_removed''');
select is((select row(state, files_copied, files_handed_in, missing_seen_at)::text from pg_temp.l('raw')), row('partly', 2, 1, now())::text, 'its folder was removed in Drive: the numbers stay, and it reads "Removed in Drive"');
rollback to savepoint swept;
insert into fx select 'cut', id from public.handin_files where drive_file_id = 'd-cut';
select pg_temp.act_as('owner');
select is(public.task_review_files(pg_temp.fx('t'), 'Wrong day', array[pg_temp.fx('day'), pg_temp.fx('cut')]), 'changes_requested'::public.task_state,
  'the Owner ticks the pasted folder and a file');
select pg_temp.act_as('system');
select is((select reason from public.task_reviews where task_id = pg_temp.fx('t')), E'Wrong day\nRedo: v1 - cut.mp4, v1 - Day', 'both by name');
select is((pg_temp.row('crew', 't', 'day') ->> 'redo')::boolean, true, 'the row says it is to be redone');
select is((select array_agg(version order by name) from public.drive_links where task_id = pg_temp.fx('t')), array[1, 1, 2],
  'back with its people: a link nothing was copied from moves to the version that opens');
select is(pg_temp.done_says('t'), null, 'v2 is handed in');
select pg_temp.act_as('service_role');
create temporary table claimed as select * from public.handin_redo_claim(pg_temp.fx('t'));
select is((select array_agg(row(drive_file_id, drive_parent_id, drive_name)::text order by drive_name) from claimed),
  array[row('d-cut', null::text, 'v1 - cut.mp4')::text, row((pg_temp.l('day')).drive_id, 'task-folder', 'v1 - Day')::text], 'its one top item moves whole');
select public.handin_redo_moved(redo_id, true) from claimed;
select pg_temp.act_as('system');
select is((select row(x ->> 'moved_earlier', x ->> 'redone_in')::text from pg_temp.row('adm_c', 't', 'day') x), row('true', '2')::text, 'and the row says so');

-- 4. Late or on time: what people put in, never Google's time ----------------------------------------------------------------------
-- Pasted at 5:00, a photo at 5:05, due at 6:00, Google done at 9:00.
select pg_temp.folder('early', 'crew', 'ontime', 1, 1);
update public.tasks set due_at = now() - interval '3 hours' where id = pg_temp.fx('ontime');
update public.drive_links set pasted_at = now() - interval '4 hours' where id = pg_temp.fx('early');
update public.drive_link_items set arrived_at = now() - interval '1 day' where link_id = pg_temp.fx('early');
insert into public.handin_files (org_id, task_id, version, added_by, name, size_bytes, account_sub, state, drive_file_id, done_at, check_kind)
values (pg_temp.fx('org'), pg_temp.fx('ontime'), 1, pg_temp.fx('crew'), 'photo.jpg', 5, 'sub-a', 'done', 'd-photo', now() - interval '235 minutes', 'size_only');
savepoint a_stage;
insert into public.task_stages (task_id, name, done_at, done_by) values (pg_temp.fx('ontime'), 'Edit', now() - interval '1 hour', pg_temp.fx('crew'));
select is(pg_temp.done_says('ontime'), 'The deadline has passed: say why the task is late.', 'a stage ticked after the deadline: late, as it was');
rollback to savepoint a_stage;
savepoint a_late_file;
update public.drive_link_items set arrived_at = now() - interval '2 hours' where link_id = pg_temp.fx('early') and kind = 'file';
select is(pg_temp.done_says('ontime'), 'The deadline has passed: say why the task is late.', 'a file put into the pasted folder after the deadline: late');
rollback to savepoint a_late_file;
select is(pg_temp.done_says('ontime'), null, 'all put in before the deadline: on time, though Google took until now');
select is((select row(judged_at, at)::text from public.task_submissions where task_id = pg_temp.fx('ontime')), row(now() - interval '235 minutes', now())::text,
  'judged when the last of it was put in; "at" stays the tap');
select is((select meta ->> 'late' from public.activity_log where action = 'submitted' and entity_id = pg_temp.fx('ontime')), 'false', 'and so says the history');
update public.tasks set due_at = now() - interval '1 hour' where id = pg_temp.fx('plain');
select is(pg_temp.done_says('plain'), 'The deadline has passed: say why the task is late.', 'without a pasted link: judged at the tap, as always');
select is(pg_temp.done_says('plain', 'crew', 'The client called late'), null, 'with a reason');
select is((select judged_at from public.task_submissions where task_id = pg_temp.fx('plain')), null, 'and nothing is kept beside it');
-- Pasted in time and the copy fails in the end: overdue at once, by its deadline. Mark done asks why it is late when
-- nothing of the link was copied; what was copied still counts from the paste.
savepoint fails_in_the_end;
select pg_temp.make('none_in', 'crew', array['crew']);
select pg_temp.make('some_in', 'crew', array['crew']);
select pg_temp.folder('lost', 'crew', 'none_in', 2, 0);
select pg_temp.folder('half_lost', 'crew', 'some_in', 2, 1);
update public.drive_links set pasted_at = now() - interval '2 hours' where id in (pg_temp.fx('lost'), pg_temp.fx('half_lost'));
update public.tasks set due_at = now() - interval '1 hour' where id in (pg_temp.fx('none_in'), pg_temp.fx('some_in'));
select is((select count(*) from public.tasks where id in (pg_temp.fx('none_in'), pg_temp.fx('some_in')) and copying_since is not null), 2::bigint, 'past the deadline and still copied: not overdue');
update public.drive_links set state = 'failed', problem = 'gave_up', next_at = null where id = pg_temp.fx('lost');
update public.drive_links set state = 'partly', files_refused = 1, next_at = null where id = pg_temp.fx('half_lost');
select is((select count(*) from public.tasks where id in (pg_temp.fx('none_in'), pg_temp.fx('some_in')) and copying_since is null), 2::bigint, 'the copies end: overdue by the deadline, at once');
select is(pg_temp.done_says('none_in'), 'The deadline has passed: say why the task is late.', 'nothing of it came in: late');
select is(pg_temp.done_says('some_in'), null, 'what came in counts from the paste: in time');
rollback to savepoint fails_in_the_end;
select pg_temp.folder('after', 'crew', 'late', 1, 1);
update public.tasks set due_at = now() - interval '1 hour' where id = pg_temp.fx('late');
select is(pg_temp.done_says('late'), 'The deadline has passed: say why the task is late.', 'pasted after the deadline: late');
select is(pg_temp.done_says('late', 'crew', 'Forgot'), null, 'with its reason');
update public.tasks set state = 'completed', completed_at = now() where id in (pg_temp.fx('ontime'), pg_temp.fx('plain'), pg_temp.fx('late'));
select pg_temp.act_as('owner');
select is((select row(p.owned_completed, p.on_time)::text from public.report_people_v2(app.today_ist() - 1, app.today_ist() + 1) p where p.member_id = pg_temp.fx('crew')), row(3, 1)::text,
  'Reports, by person: three completed, one of them on time');
select ok(exists (select 1 from public.report_task_delays_v2(app.today_ist() - 1, app.today_ist() + 1) r where r.task_id = pg_temp.fx('late'))
          and exists (select 1 from public.report_task_delays_v2(app.today_ist() - 1, app.today_ist() + 1) r where r.task_id = pg_temp.fx('plain'))
          and not exists (select 1 from public.report_task_delays_v2(app.today_ist() - 1, app.today_ist() + 1) r where r.task_id = pg_temp.fx('ontime')),
  'Reports list the two late ones and not the one Google kept waiting');
select is((select r.handed_in_at from public.report_task_delays_v2(app.today_ist() - 1, app.today_ist() + 1) r where r.task_id = pg_temp.fx('late')),
  (select s.judged_at from public.task_submissions s where s.task_id = pg_temp.fx('late')), 'late by when it was all there, not by when Google was done');
select pg_temp.act_as('system');
-- Given to its primary owner after the footage was pasted
savepoint given_later;
update public.task_assignees set assigned_at = now() - interval '1 hour' where task_id = pg_temp.fx('ontime');
update public.tasks set completed_at = now() - interval '40 days' where id in (pg_temp.fx('plain'), pg_temp.fx('late'));
select pg_temp.act_as('owner');
select is((select round(p.hand_in_hours::numeric, 2) from public.report_people_v2(app.today_ist() - 1, app.today_ist() + 1) p where p.member_id = pg_temp.fx('crew')), 1.00,
  'how long it took is by the clock, from the assignment to the tap: never less than nothing');
select pg_temp.act_as('system');
rollback to savepoint given_later;

-- 5. Not overdue while a link pasted in time is copied --------------------------------------------------------------------------------
select pg_temp.folder('soon1', 'crew2', 'soon', 2, 1);
select is((select copying_since from public.tasks where id = pg_temp.fx('soon')), now(), 'since it was pasted');
update public.tasks set due_at = now() - interval '1 second' where id = pg_temp.fx('soon');
update public.drive_links set pasted_at = now() - interval '1 hour', stuck_at = null, version = version where id = pg_temp.fx('soon1');
select is((select copying_since from public.tasks where id = pg_temp.fx('soon')), now() - interval '1 hour', 'the deadline passes, the copy goes on');
select ok(not exists (select 1 from app.tasks_overdue(pg_temp.fx('org'), now()) o where o.id = pg_temp.fx('soon')), 'not overdue: the lists, the digest and the morning message');
select ok(not (app.eod_report_payload(pg_temp.fx('org'), app.today_ist(), now()) -> 'tasks' -> 'overdue' ->> 'items' like '%Links 213 soon%'), 'nor in the evening report');
select pg_temp.act_as('owner');
select ok(not exists (select 1 from public.report_task_delays_v2(app.today_ist() - 1, app.today_ist() + 1) r where r.task_id = pg_temp.fx('soon')), 'nor in Reports');
select pg_temp.act_as('system');
select is((select count(*) from public.activity_log where entity = 'tasks' and entity_id = pg_temp.fx('soon') and action <> 'insert' and diff::text like '%copying_since%'), 0::bigint,
  'and the history isn''t told of it');
savepoint by_the_clock;
update public.drive_account set copier_ran_at = now() - interval '16 minutes' where org_id = pg_temp.fx('org');
select app.drive_links_watch(now());
select ok(exists (select 1 from app.tasks_overdue(pg_temp.fx('org'), now()) o where o.id = pg_temp.fx('soon')), 'the copier has stopped: a task no longer waits for it, and is overdue like any other');
update public.drive_account set copier_ran_at = now() where org_id = pg_temp.fx('org');
select app.drive_links_watch(now());
select is((select copying_since from public.tasks where id = pg_temp.fx('soon')), now() - interval '1 hour', 'it runs again: so does the copy');
update public.drive_account set state = 'needs_reconnect' where org_id = pg_temp.fx('org');
select app.drive_links_watch(now());
select is((select copying_since from public.tasks where id = pg_temp.fx('soon')), null, 'nor for a Drive that waits to be connected');
rollback to savepoint by_the_clock;
savepoint another_deadline;
update public.tasks set due_at = now() - interval '2 hours' where id = pg_temp.fx('soon');
select is((select copying_since from public.tasks where id = pg_temp.fx('soon')), null, 'the deadline is moved to before the paste: overdue');
update public.tasks set due_at = now() - interval '30 minutes' where id = pg_temp.fx('soon');
select is((select copying_since from public.tasks where id = pg_temp.fx('soon')), now() - interval '1 hour', 'and to after it: not while it is copied');
rollback to savepoint another_deadline;
delete from public.task_reminders where task_id = pg_temp.fx('soon');
insert into public.task_reminders (org_id, task_id, kind, deadline, fire_at)
select org_id, id, 'overdue', due_at, now() - interval '1 minute' from public.tasks where id = pg_temp.fx('soon');
select app.reminders_tick(now());
select is((select row(sent_at, cancelled_at, fire_at)::text from public.task_reminders where task_id = pg_temp.fx('soon')), row(null::timestamptz, null::timestamptz, now() + interval '1 hour')::text,
  'nobody is told "Overdue"; it is asked again in an hour');
savepoint ends;
update public.drive_links set stuck_at = now() where id = pg_temp.fx('soon1');
select ok(exists (select 1 from app.tasks_overdue(pg_temp.fx('org'), now()) o where o.id = pg_temp.fx('soon')), 'a copy that is stuck hides nothing: overdue');
rollback to savepoint ends;
update public.drive_links set state = 'done' where id = pg_temp.fx('soon1');
select ok(exists (select 1 from app.tasks_overdue(pg_temp.fx('org'), now()) o where o.id = pg_temp.fx('soon')), 'all in and not marked done: overdue');
savepoint pasted_late;
update public.drive_links set state = 'copying', pasted_at = now() where id = pg_temp.fx('soon1');
select is((select copying_since from public.tasks where id = pg_temp.fx('soon')), null, 'pasted after the deadline: overdue all along');
rollback to savepoint pasted_late;

-- 6. What each person reads of a link, and may do with it ---------------------------------------------------------------------------------
select pg_temp.folder('half1', 'crew2', 'half', 3, 1);
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.row('crew', 'half', 'half1')) k),
  array['bytes', 'bytes_copied', 'bytes_late', 'can_leave_out', 'can_list_not_copied', 'can_put_back', 'can_retry', 'can_start', 'cleanup', 'cleanup_failed', 'done_at', 'drive_id', 'drive_name',
        'files', 'files_copied', 'files_late', 'files_owned', 'files_refused', 'fits', 'folders', 'folders_refused', 'gone', 'handed_in', 'id', 'kind', 'left_out_at', 'left_out_by', 'mine', 'missing',
        'moved', 'moved_earlier', 'name', 'not_open', 'on_behalf_of', 'pasted_at', 'pasted_by', 'problem', 'redo', 'redone_in', 'resumes_at', 'source_id', 'source_key', 'started',
        'state', 'state_before', 'stuck', 'today', 'trashed_at'], 'a pasted link''s row');
select is((select row(x ->> 'name', x ->> 'state', x ->> 'files', x ->> 'files_copied', x ->> 'mine')::text from pg_temp.row('crew', 'half', 'half1') x),
  row('Half1', 'copying', '3', '1', 'false')::text, 'everyone on the task sees how far it is');
select is(pg_temp.row('crew2', 'half', 'half1') ->> 'source_id', pg_temp.src('half1'), 'whoever pasted it gets the address back');
select is(pg_temp.row('adm_c', 'half', 'half1') ->> 'source_id', pg_temp.src('half1'), 'and the task''s Admin');
select ok(pg_temp.read('crew', 'half')::text !~ '(src-|made-|task-folder|sealed)', 'nobody else: no address, no Drive id');
select is(pg_temp.row('crew2', 'half', 'half1') -> 'drive_id', 'null'::jsonb, 'whoever pasted it gets no Drive id of the copy');
select is(pg_temp.row('adm_c', 'half', 'half1') ->> 'drive_id', (pg_temp.l('half1')).drive_id, 'the task''s Admin does (Open in Drive)');
select is(pg_temp.read('crew', 'half') -> 'choices' -> 'drive', '{"shown": true, "reason": null}'::jsonb, 'Crew may paste');
select is(pg_temp.read('owner', 'half') -> 'choices' -> 'drive', '{"shown": false, "reason": null}'::jsonb, 'the Owner, not on it, isn''t offered it');
select is(pg_temp.read('adm_l', 't') -> 'choices' -> 'drive', '{"shown": false, "reason": null}'::jsonb, 'nor the client''s Admin');
savepoint not_ready;
update public.drive_account set scopes = '{}' where org_id = pg_temp.fx('org');
select is(pg_temp.read('crew', 'half') -> 'choices' -> 'drive', '{"shown": false, "reason": null}'::jsonb, 'before the Owner gave the permission: no such way, and nothing said');
rollback to savepoint not_ready;
select is(pg_temp.differences(w.who, w.task), null, w.label || ': offered what the database allows')
from (values ('crew', 'half', 'the primary owner'), ('crew2', 'half', 'whoever pasted it'), ('adm_c', 'half', 'the task''s Admin'), ('owner', 'half', 'the Owner'),
             ('crew', 't', 'after the hand-in'), ('crew2', 't', 'a colleague, after the hand-in'), ('adm_l', 't', 'the client''s Admin')) w(who, task, label);
select pg_temp.does('crew2', 'left_out', 'half1');
select is(pg_temp.differences('crew2', 'half') is null and pg_temp.differences('crew', 'half') is null, true, 'left out, its step in Drive owed');
select pg_temp.holds('half1');
select pg_temp.reports('half1', 'cleaned', 'true');
select pg_temp.lets_go('half1');
select is(pg_temp.differences('crew2', 'half') is null and (pg_temp.row('crew2', 'half', 'half1') ->> 'can_put_back')::boolean, true, 'in the trash: it can be put back');
select is(pg_temp.row('crew2', 'half', 'half1') ->> 'state_before', 'copying', 'and says how far it had come');
-- The ones that weren't copied, by name
select pg_temp.pastes('mixed', 'crew2', 'half');
select pg_temp.holds('mixed');
select pg_temp.reports('mixed', 'looked', $q$'{"kind": "folder", "name": "Mixed"}'$q$);
select pg_temp.lists('mixed', 'mixed', array['ok.mp4:file:10', 'locked.mp4:file:20', 'link:shortcut'], '{"locked.mp4": {"can_copy": false}}', 4);
select is((select row(x ->> 'state', x ->> 'files')::text from pg_temp.row('crew2', 'half', 'mixed') x), row('counting', '3')::text, 'while it is counted: how many so far');
select pg_temp.next('mixed');
select is((select row(x ->> 'state', x ->> 'files', x ->> 'files_refused', x ->> 'not_open', x ->> 'fits', x ->> 'today', x ->> 'can_start')::text from pg_temp.row('crew2', 'half', 'mixed') x),
  row('ready', '3', '2', '4', 'true', 'true', 'true')::text, 'before the start: how many, what can''t be copied, whether it fits');
savepoint no_room;
-- 10 bytes to copy; the 20 of the locked one ask for no room.
update public.drive_account set quota_used_bytes = 1799999999995 where org_id = pg_temp.fx('org');
select is(pg_temp.row('crew2', 'half', 'mixed') ->> 'fits', 'false', 'too full: said before anything starts');
select pg_temp.next('mixed');
select is((select row(x ->> 'state', x ->> 'problem')::text from pg_temp.row('crew2', 'half', 'mixed') x), row('failed', 'no_room')::text, 'and refused');
select is((select string_agg(who || ':' || (pg_temp.row(who, 'half', 'mixed') ->> 'can_retry'), ' ' order by who) from unnest(array['adm_c', 'crew', 'crew2', 'owner']) who),
  'adm_c:true crew:true crew2:true owner:true', 'Try again: whoever pasted it, the primary owner, the Owner and the task''s Admin');
select is(pg_temp.differences(w.who, 'half'), null, w.who || ': offered what the database allows') from (values ('owner'), ('adm_c'), ('crew'), ('crew2')) w(who);
savepoint refused_trash;
select pg_temp.does('crew2', 'left_out', 'mixed');
update public.drive_links set drive_id = 'made-mixed', cleanup = 'trash', cleanup_failed_at = now() where id = pg_temp.fx('mixed');
select is(pg_temp.differences(w.who, 'half'), null, w.who || ': a trash Drive refused') from (values ('owner'), ('adm_c'), ('crew'), ('crew2')) w(who);
update public.tasks set state = 'submitted', submitted_at = now(), submitted_by = pg_temp.fx('crew') where id = pg_temp.fx('half');
select is(pg_temp.differences(w.who, 'half'), null, w.who || ': after Mark done too') from (values ('owner'), ('adm_c'), ('crew'), ('crew2')) w(who);
select is((select string_agg(who || ':' || (pg_temp.row(who, 'half', 'mixed') ->> 'can_retry'), ' ' order by who) from unnest(array['adm_c', 'crew', 'crew2', 'owner']) who),
  'adm_c:true crew:true crew2:true owner:true', 'it is still owed then');
rollback to savepoint refused_trash;
rollback to savepoint no_room;
-- Folders that aren't open to everybody are refused as folders: "Copy 1 file", never fewer than none
savepoint closed_folders;
select pg_temp.pastes('subs', 'crew2', 'half');
select pg_temp.holds('subs');
select pg_temp.reports('subs', 'looked', $q$'{"kind": "folder", "name": "Subs"}'$q$);
select pg_temp.lists('subs', 'subs', array['ok.mp4:file:10', 'x:folder', 'y:folder'], '{"x": {"can_list": false}, "y": {"can_list": false}}');
select pg_temp.next('subs');
select is((select row(x ->> 'state', x ->> 'files', x ->> 'files_refused', x ->> 'folders_refused')::text from pg_temp.row('crew2', 'half', 'subs') x),
  row('ready', '1', '2', '2')::text, 'one file to copy, two folders that can''t be');
rollback to savepoint closed_folders;
savepoint copying_off;
select pg_temp.pastes('noncopy', 'crew2', 'half');
select pg_temp.holds('noncopy');
select pg_temp.reports('noncopy', 'looked', $q$'{"kind": "file", "name": "Locked.mov", "size": 10, "md5": "0", "can_copy": false}'$q$);
select is((select row(x ->> 'state', x ->> 'problem', x ->> 'can_start')::text from pg_temp.row('crew2', 'half', 'noncopy') x), row('failed', 'copy_off', 'true')::text,
  'its owner has copying off: "copy it" can be said ahead');
select is(pg_temp.does('crew2', 'start', 'noncopy'), 'yes', 'said');
select is((select row(x ->> 'started', x ->> 'can_start')::text from pg_temp.row('crew2', 'half', 'noncopy') x), row('true', 'false')::text, 'and kept');
rollback to savepoint copying_off;
select pg_temp.act_as('crew2');
select is((select array_agg(name || ': ' || reason) from public.drive_link_not_copied(pg_temp.fx('mixed'))), array['link: shortcut', 'locked.mp4: copy_off'], 'whoever pasted it reads which, and why');
select pg_temp.act_as('system');
create function pg_temp.asks(who text) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.act_as(who);
  v := pg_temp.code(format('select count(*) from public.drive_link_not_copied(%L)', pg_temp.fx('mixed')));
  perform pg_temp.act_as('system');
  return v;
end;
$$;
grant execute on function pg_temp.asks(text) to authenticated, service_role, anon;
select is(array[pg_temp.asks('crew'), pg_temp.asks('adm_c'), pg_temp.asks('owner'), pg_temp.asks('adm_x'), pg_temp.asks('crew_out'), pg_temp.asks('gone')],
  array['yes', 'yes', 'yes', 'NOT_FOUND', 'NOT_FOUND', 'UNAUTHENTICATED'], 'so do the primary owner, the task''s Admin and the Owner; nobody outside');
select is(pg_temp.asks('anon'), 'permission denied for function drive_link_not_copied', 'anon: no EXECUTE');


create function pg_temp.may_run(who text) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.act_as(who);
  v := pg_temp.code('select public.drive_ids_elsewhere(null, ''{}'')');
  perform pg_temp.act_as('system');
  return v;
end;
$$;
grant execute on function pg_temp.may_run(text) to authenticated, service_role, anon;
-- 7. Leave out of an upload never takes a file that is something else's -------------------------------------------------------------------
select pg_temp.act_as('system');
insert into public.handin_files (org_id, task_id, version, added_by, name, size_bytes, account_sub, state, drive_file_id, drive_name, left_out_at, left_out_by, done_at, check_kind)
values (pg_temp.fx('org'), pg_temp.fx('half'), 1, pg_temp.fx('crew'), 'other.mp4', 5, 'sub-a', 'done', 'drive-other', 'v1 - other.mp4', null, null, now(), 'size_only'),
       (pg_temp.fx('org'), pg_temp.fx('half'), 1, pg_temp.fx('crew'), 'cut.mp4', 5, 'sub-a', 'left_out', null, 'v1 - cut.mp4', now(), pg_temp.fx('crew'), null, null);
insert into fx select 'cut_off', id from public.handin_files where name = 'cut.mp4' and task_id = pg_temp.fx('half');
insert into fx select 'other', id from public.handin_files where name = 'other.mp4' and task_id = pg_temp.fx('half');
select is((select array_agg(x order by x) from unnest(public.drive_ids_elsewhere(pg_temp.fx('cut_off'),
    array['drive-other', (pg_temp.l('half1')).drive_id, 'drive-nobodys'])) x), (select array_agg(x order by x) from unnest(array['drive-other', (pg_temp.l('half1')).drive_id]) x),
  'another file added on the task and a pasted link''s copy are something else''s; an id nobody recorded is not');
select is(public.drive_ids_elsewhere(pg_temp.fx('other'), array['drive-other']), '{}'::text[], 'a file''s own id is its own');
select pg_temp.act_as('service_role');
select is(pg_temp.code(format('select public.handin_left_out_finished(%L, %L)', pg_temp.fx('cut_off'), (select drive_id from public.drive_links where id = pg_temp.fx('half1')))), 'VALIDATION',
  'so a left-out upload is never recorded as one of them, whatever the Worker says');
select is(pg_temp.code(format('select public.handin_left_out_finished(%L, ''drive-cut'')', pg_temp.fx('cut_off'))), 'yes', 'and still as its own');
select is(array[pg_temp.may_run('crew'), pg_temp.may_run('anon')], array['permission denied for function drive_ids_elsewhere', 'permission denied for function drive_ids_elsewhere'],
  'only the Worker asks');
select pg_temp.act_as('system');

-- 8. "Removed in Drive": the copy of a handed-in link, asked about at most every ten minutes, and again when it comes back -------------------
create function pg_temp.checks(k text) returns bigint language plpgsql as $$
declare
  v bigint;
begin
  perform pg_temp.act_as('service_role');
  select count(*) into v from public.drive_links_check_claim(array[pg_temp.fx(k)]);
  perform pg_temp.act_as('system');
  return v;
end;
$$;
grant execute on function pg_temp.checks(text) to service_role;
select is((select submission_id from pg_temp.l('mixed')), null, 'a link that isn''t handed in');
select is(pg_temp.checks('mixed'), 0::bigint, 'is not asked about');
create temporary table handed as select l.id, l.task_id from public.drive_links l where l.submission_id is not null and l.drive_id is not null and l.state <> 'left_out' order by l.pasted_at, l.id limit 1;
insert into fx select 'handed', id from handed on conflict (key) do update set id = excluded.id;
insert into fx select 'handed_task', task_id from handed on conflict (key) do update set id = excluded.id;
update public.drive_links set drive_checked_at = null, done_at = now() where id = pg_temp.fx('handed');
select is(array[pg_temp.checks('handed'), pg_temp.checks('handed')], array[1, 0]::bigint[], 'one that is: once in ten minutes');
select pg_temp.act_as('service_role');
select is(public.drive_link_seen(pg_temp.fx('handed'), 'trashed'), true, 'in Drive''s bin');
select is(public.drive_link_seen(pg_temp.fx('handed'), 'not_found'), true, 'then gone altogether');
select pg_temp.act_as('system');
select is((select missing_seen_at from pg_temp.l('handed')), now(), 'the link says so');
select is((select count(*) from public.activity_log where action = 'drive_link_missing_in_drive' and entity_id = pg_temp.fx('handed_task')), 1::bigint, 'with one line in the history');
select pg_temp.act_as('service_role');
select is(public.drive_link_seen(pg_temp.fx('handed'), 'present'), false, 'somebody brought it back');
select is(public.drive_link_seen(pg_temp.fx('handed'), 'present'), false, 'and it is still there');
select pg_temp.act_as('system');
select is((select row(l.missing_seen_at, (select count(*) from public.activity_log a where a.action = 'drive_link_back_in_drive' and a.entity_id = l.task_id))::text from pg_temp.l('handed') l),
  row(null::timestamptz, 1)::text, 'so does the link, once');
select pg_temp.act_as('service_role');
select is((select count(*) from public.drive_links_check_daily(now() + interval '1 day') d where d.link_id = pg_temp.fx('handed')), 1::bigint, 'the daily check asks about it too');
select is((select count(*) from public.drive_links_check_daily(now() + interval '40 days') d where d.link_id = pg_temp.fx('handed')), 0::bigint, 'for thirty days');
savepoint another_account;
select pg_temp.act_as('system');
update public.drive_account set google_sub = 'sub-b' where org_id = pg_temp.fx('org');
update public.drive_links set drive_checked_at = null where id = pg_temp.fx('handed');
select is(pg_temp.checks('handed'), 0::bigint, 'another Google account is connected: its files are safe in the old one, and nobody can ask about them');
select pg_temp.act_as('service_role');
select is((select count(*) from public.drive_links_check_daily(now() + interval '1 day') d where d.link_id = pg_temp.fx('handed')), 0::bigint, 'nor does the daily check');
select pg_temp.act_as('system');
insert into public.handin_files (org_id, task_id, version, submission_id, added_by, name, size_bytes, account_sub, state, drive_file_id, done_at, check_kind)
select l.org_id, l.task_id, l.version, l.submission_id, pg_temp.fx('crew'), v.name, 5, v.sub, 'done', v.id, now(), 'size_only'
from pg_temp.l('handed') l, (values ('old.mp4', 'sub-a', 'in-the-old'), ('new.mp4', 'sub-b', 'in-the-new')) v(name, sub, id);
select pg_temp.act_as('service_role');
select is((select array_agg(c.drive_file_id) from public.handin_drive_check_claim(array(select h.id from public.handin_files h where h.drive_file_id like 'in-the-%')) c),
  array['in-the-new'], 'the same for files added on the task: only those in the connected account');
select is((select array_agg(d.drive_file_id) from public.handin_drive_check_daily(now() + interval '1 hour') d where d.drive_file_id like 'in-the-%'), array['in-the-new'], 'daily too');
select is((select count(*) from public.activity_log a join public.handin_files h on a.meta ->> 'file_id' = h.id::text
           where h.drive_file_id = 'in-the-old' and a.action = 'handin_file_missing_in_drive'), 0::bigint, 'and nothing is written about the others');
-- One that read "Removed in Drive" after a change of account before this rule: back in the old account, it is asked about and comes back.
select pg_temp.act_as('system');
update public.handin_files set state = 'missing_in_drive', missing_seen_at = now(), drive_checked_at = null where drive_file_id = 'in-the-old';
update public.drive_account set google_sub = 'sub-a' where org_id = pg_temp.fx('org');
select pg_temp.act_as('service_role');
select is((select array_agg(d.drive_file_id) from public.handin_drive_check_daily(now() + interval '2 hours') d where d.drive_file_id like 'in-the-%'), array['in-the-old'],
  'back in the old account: its files are the ones asked about');
select is((select public.handin_drive_seen(h.id, 'present') from public.handin_files h where h.drive_file_id = 'in-the-old'), 'done', 'and one marked as removed meanwhile is right again');
rollback to savepoint another_account;
select pg_temp.act_as('system');

-- A file that waits for Google's daily limit in the old account can't go on in the new one: it holds nothing up. One whose
-- bytes still move does, until it ends there and is sent again.
savepoint limit_and_another_account;
select pg_temp.make('limit_task', 'crew', array['crew']);
insert into public.handin_files (org_id, task_id, version, added_by, name, size_bytes, account_sub, state, google_limit_at, updated_at, last_moved_at)
select pg_temp.fx('org'), pg_temp.fx('limit_task'), 1, pg_temp.fx('crew'), 'waits.mp4', 1000, 'sub-a', 'uploading', now() - interval '3 hours',
  now() - interval '3 hours', now() - interval '3 hours';
select is(pg_temp.done_says('limit_task'), 'You''re still uploading 1 file. Wait for it, or leave it out.', 'Google''s daily limit holds Mark done');
select is((select row(f ->> 'stuck', f ->> 'at_limit')::text from jsonb_array_elements(pg_temp.read('crew', 'limit_task') -> 'versions' -> 0 -> 'files') f),
  row('false', 'true')::text, 'and the file says what it waits for');
update public.drive_account set google_sub = 'sub-b' where org_id = pg_temp.fx('org');
select is((select row(f ->> 'stuck', f ->> 'at_limit')::text from jsonb_array_elements(pg_temp.read('crew', 'limit_task') -> 'versions' -> 0 -> 'files') f),
  row('true', 'false')::text, 'another Google account is connected: it can''t go on, and has to be added again');
select is(pg_temp.read('crew', 'limit_task') -> 'waiting', '[]'::jsonb, 'nobody waits for it');
update public.handin_files set last_moved_at = now() - interval '14 minutes' where task_id = pg_temp.fx('limit_task');
select is(pg_temp.done_says('limit_task'), 'You''re still uploading 1 file. Wait for it, or leave it out.', 'one whose bytes still move is waited for');
rollback to savepoint limit_and_another_account;

-- A very slow line: the page says that bytes still leave, though Google has confirmed nothing new.
savepoint slow_line;
select pg_temp.make('slow_task', 'crew', array['crew']);
insert into public.handin_files (id, org_id, task_id, version, added_by, name, size_bytes, account_sub, state, bytes_reported, updated_at, last_moved_at)
select '00000000-0000-4000-8000-000000213777', pg_temp.fx('org'), pg_temp.fx('slow_task'), 1, pg_temp.fx('crew'), 'slow.mp4', 1000, 'sub-a', 'uploading', 600,
  now() - interval '14 minutes', now() - interval '14 minutes';
create function pg_temp.says(bytes bigint) returns text language plpgsql as $$
begin
  update public.handin_files set last_moved_at = now() - interval '14 minutes', bytes_reported = 600 where id = '00000000-0000-4000-8000-000000213777';
  perform pg_temp.act_as('crew');
  perform public.handin_progress('00000000-0000-4000-8000-000000213777', bytes);
  perform pg_temp.act_as('system');
  return (select row(bytes_reported, last_moved_at = now())::text from public.handin_files where id = '00000000-0000-4000-8000-000000213777');
end;
$$;
grant execute on function pg_temp.says(bigint) to authenticated;
select is(pg_temp.says(700), row(700, true)::text, 'more than before: the count and the clock');
select is(pg_temp.says(200), row(600, true)::text, 'less than before (a piece sent once more): the clock alone');
select is(pg_temp.says(0), row(600, false)::text, 'nothing at all says nothing');
rollback to savepoint slow_line;
savepoint fewer_than_handed_in;
update public.drive_links set files_handed_in = files_copied + 2, bytes_handed_in = bytes_copied + 2 where id = pg_temp.fx('handed');
select is((select row(x ->> 'files_late', x ->> 'bytes_late')::text from pg_temp.row('adm_c', 'handed_task', 'handed') x), row('0', '0')::text,
  'one folder of the copy was deleted since: never fewer than none "arrived after"');
rollback to savepoint fewer_than_handed_in;
select pg_temp.act_as('service_role');
select is(pg_temp.code(format('select public.drive_link_seen(%L, ''maybe'')', pg_temp.fx('handed'))), 'VALIDATION', 'only Drive''s three answers count');
select pg_temp.act_as('system');
select is((select count(*) from unnest(array['drive_links_check_claim', 'drive_links_check_daily', 'drive_link_seen', 'drive_ids_elsewhere']) f
           join pg_proc p on p.proname = f and p.pronamespace = 'public'::regnamespace
           where has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute')), 0::bigint, 'the Worker''s alone');

select * from finish();
rollback;
