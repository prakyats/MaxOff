-- v5.5 "One Uploads place" (migration uploads_one_place; DATA-MODEL §8b.2, WORKFLOWS §5C.1, PERMISSIONS §1; the
-- owner's table of 22 Dec 2026): who may add files which way, for every role and state, read and write side by
-- side; an Admin of the task who is not on it; files that came by the upload link as part of the version (count,
-- notice, history, Mark done, redo); what the Crew are told of that link (a number, never a name); uploads that
-- stopped moving; what Mark done says it waits for.
-- Neutral names and example.com addresses only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(283);

create temporary table fx (key text primary key, id uuid);
insert into fx values
  ('owner',    '10000000-0000-4000-8000-000000000001'),
  ('gone',     '10000000-0000-4000-8000-000000000004'),
  ('adm_c',    '00000000-0000-4000-8000-000000206001'),
  ('adm_a',    '00000000-0000-4000-8000-000000206002'),
  ('adm_k',    '00000000-0000-4000-8000-000000206003'),
  ('adm_on',   '00000000-0000-4000-8000-000000206004'),
  ('adm_l',    '00000000-0000-4000-8000-000000206005'),
  ('adm_x',    '00000000-0000-4000-8000-000000206006'),
  ('crew',     '00000000-0000-4000-8000-000000206007'),
  ('crew2',    '00000000-0000-4000-8000-000000206008'),
  ('crew_k',   '00000000-0000-4000-8000-000000206009'),
  ('crew_out', '00000000-0000-4000-8000-000000206010'),
  ('free',     '00000000-0000-4000-8000-000000206011'),
  ('free2',    '00000000-0000-4000-8000-000000206012'),
  ('client',   '00000000-0000-4000-8000-000000206020'),
  ('type_off', '00000000-0000-4000-8000-000000206030');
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
    perform set_config('request.jwt.claims',
      json_build_object('sub', pg_temp.fx(who), 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
  end if;
end;
$$;
-- 'yes', or the error's code. `words`: its sentence, as people read it.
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
-- The same as `code`, with nothing kept.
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
-- The two ways as the screen reads them: "files yes, link no", with the reason when there is one.
create function pg_temp.ways(who text, task text) returns text language sql as $$
  select string_agg(w.way || case when (c.v -> w.way ->> 'shown')::boolean then ' yes' else ' no' end
                    || coalesce(' (' || (c.v -> w.way ->> 'reason') || ')', ''), ', ' order by w.ord)
  from (select pg_temp.read(who, task) -> 'choices' as v) c, (values ('files', 1), ('link', 2)) w(way, ord);
$$;
-- And as the database answers them when they are really asked (nothing kept).
create function pg_temp.writes(who text, task text, behalf text default null) returns text language plpgsql as $$
declare
  v_files text;
  v_link text;
  v_has boolean := exists (select 1 from public.upload_links l where l.task_id = pg_temp.fx(task) and l.stopped_at is null);
begin
  perform pg_temp.act_as(who);
  v_files := pg_temp.undone(format('select public.handin_file_start(%L, ''try.mp4'', '''', 5, ''video/mp4'', %L)',
                                   pg_temp.fx(task), pg_temp.fx(behalf)));
  v_link := pg_temp.undone(format('select public.%I(%L)',
                                  case when v_has then 'upload_link_renew' else 'upload_link_create' end, pg_temp.fx(task)));
  perform pg_temp.act_as('system');
  return format('files %s, link %s', v_files, v_link);
end;
$$;
create function pg_temp.start(k text, who text, task text, size bigint, path text default '', behalf text default null)
returns text language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.act_as(who);
  v := public.handin_file_start(pg_temp.fx(task), k || '.mp4', path, size, 'video/mp4', pg_temp.fx(behalf));
  perform pg_temp.act_as('system');
  if v ->> 'file_id' is not null then
    insert into fx values (k, (v ->> 'file_id')::uuid) on conflict (key) do update set id = excluded.id;
  end if;
  return v ->> 'outcome';
end;
$$;
create function pg_temp.f(k text) returns public.handin_files language sql stable security definer as $$
  select h.* from public.handin_files h where h.id = pg_temp.fx(k);
$$;
create function pg_temp.finish(k text) returns text language plpgsql as $$
declare
  v public.handin_files := pg_temp.f(k);
  v_said text;
begin
  perform pg_temp.act_as('service_role');
  perform public.handin_file_drive(v.id);
  perform public.handin_folder_put(v.task_id, v.version, 'sub-a', '', 'folder-' || v.task_id);
  perform public.handin_session_set(v.id, 'sub-a', 'folder-' || v.task_id, 'sealed-' || k);
  v_said := public.handin_file_done(v.id, 'drive-' || k, v.size_bytes, null, 'folder-' || v.task_id);
  perform pg_temp.act_as('system');
  return v_said;
end;
$$;
create function pg_temp.added(k text, who text, task text, size bigint, path text default '', behalf text default null)
returns text language plpgsql as $$
begin
  perform pg_temp.start(k, who, task, size, path, behalf);
  return pg_temp.finish(k);
end;
$$;
-- The upload link's side: a link, someone outside, their file on its way, and its arrival.
create function pg_temp.h(t text) returns bytea language sql immutable as $$ select sha256(convert_to(t, 'UTF8')); $$;
create function pg_temp.link(k text, who text, task text) returns void language plpgsql as $$
declare
  v uuid;
begin
  perform pg_temp.act_as(who);
  v := public.upload_link_renew(pg_temp.fx(task));
  perform pg_temp.act_as('service_role');
  perform public.upload_link_seal(v, pg_temp.h(k));
  perform pg_temp.act_as('system');
  insert into fx values (k, v);
end;
$$;
create function pg_temp.sends(k text, tok text, person text, path text, size bigint) returns void language plpgsql as $$
declare
  v uuid;
begin
  perform pg_temp.act_as('service_role');
  perform public.upload_register(pg_temp.h(tok), pg_temp.h(tok || person), person, null, null);
  v := (public.upload_file_start(pg_temp.h(tok), pg_temp.h(tok || person), k || '.mp4', path, size, 'video/mp4', null, null)
        ->> 'file_id')::uuid;
  perform public.upload_session_set(v, 'sub-a', 'parent-' || person, 'sealed-' || k);
  perform pg_temp.act_as('system');
  insert into fx values (k, v);
end;
$$;
create function pg_temp.u(k text) returns public.upload_files language sql stable security definer as $$
  select f.* from public.upload_files f where f.id = pg_temp.fx(k);
$$;
create function pg_temp.arrives(k text) returns text language plpgsql as $$
declare
  v public.upload_files := pg_temp.u(k);
  v_said text;
begin
  perform pg_temp.act_as('service_role');
  v_said := public.upload_file_done(v.id, 'drive-' || k, v.size_bytes, null, v.drive_parent_id, null);
  perform pg_temp.act_as('system');
  return v_said;
end;
$$;
-- One version of the read; one file of it (whichever side it came by).
create function pg_temp.version(who text, task text, n integer) returns jsonb language sql as $$
  select v from jsonb_array_elements(pg_temp.read(who, task) -> 'versions') v where (v ->> 'version')::integer = n;
$$;
create function pg_temp.row(who text, task text, k text) returns jsonb language sql as $$
  select x from (select pg_temp.read(who, task) as r) q, jsonb_array_elements(q.r -> 'versions') v,
       jsonb_array_elements((v -> 'files') || coalesce(v -> 'link' -> 'rows', '[]'::jsonb)) x
  where x ->> 'id' = pg_temp.fx(k)::text;
$$;
-- What a row offers against what the database answers: every file, Leave out, Put back and Try again. Null: no
-- difference; otherwise the first ones.
create function pg_temp.differences(who text, task text, behalf text default null) returns text language plpgsql as $$
declare
  r jsonb := pg_temp.read(who, task);
  x jsonb;
  w record;
  v_said text;
  v text[] := '{}';
begin
  for x in select e from jsonb_array_elements(r -> 'versions') ver, jsonb_array_elements(ver -> 'files') e loop
    for w in select * from (values ('can_leave_out', 'handin_file_left_out'), ('can_put_back', 'handin_file_put_back'),
                                   ('can_retry', 'handin_cleanup_retry')) c(flag, fn) loop
      perform pg_temp.act_as(who);
      v_said := pg_temp.undone(format('select public.%I(%L, %L)', w.fn, x ->> 'id', pg_temp.fx(behalf)));
      perform pg_temp.act_as('system');
      if (v_said = 'yes') is distinct from (x ->> w.flag)::boolean then
        v := v || format('%s %s: row %s, database %s', x ->> 'name', w.flag, x ->> w.flag, v_said);
      end if;
    end loop;
  end loop;
  return nullif(array_to_string(v[1:4], '; '), '');
end;
$$;
grant execute on all functions in schema pg_temp to authenticated, service_role, anon;

-- People: the creator, the approver, a coordinating Admin, an Admin on it, the client's Admin, one outside; two
-- Crew on it, one who coordinates a freelancer on it, one outside; two freelancers. ------------------------------
insert into auth.users (id, email) select id, key || '-206@example.com' from fx where key like 'adm\_%' or key like 'crew%';
insert into public.members (id, org_id, full_name, email, role, status, engagement, joined_at)
select pg_temp.fx(k), pg_temp.fx('org'), n, k || '-206@example.com', r::public.member_role, 'active', 'permanent',
       now() - interval '60 days'
from (values ('adm_c', 'Cora Maker', 'admin'), ('adm_a', 'Abe Approver', 'admin'), ('adm_k', 'Kit Coordinator', 'admin'),
             ('adm_on', 'Ona Onit', 'admin'), ('adm_l', 'Lea Client', 'admin'), ('adm_x', 'Xan Outside', 'admin'),
             ('crew', 'Jo Primary', 'staff'), ('crew2', 'Bea Second', 'staff'), ('crew_k', 'Kay Crewcoord', 'staff'),
             ('crew_out', 'Pat Away', 'staff')) v(k, n, r);
insert into public.members (id, org_id, full_name, email, role, status, engagement, joined_at)
values (pg_temp.fx('free'), pg_temp.fx('org'), 'Fen Free', null, 'staff', 'active', 'freelance', now() - interval '60 days'),
       (pg_temp.fx('free2'), pg_temp.fx('org'), 'Fay Free', null, 'staff', 'active', 'freelance', now() - interval '60 days');
insert into public.member_coordinators (member_id, coordinator_id) values
  (pg_temp.fx('free'), pg_temp.fx('adm_k')), (pg_temp.fx('free2'), pg_temp.fx('crew_k'));
insert into public.clients (id, org_id, name, state, admin_id, activated_at) values
  (pg_temp.fx('client'), pg_temp.fx('org'), 'Uploads client 206', 'active', pg_temp.fx('adm_l'), now());
insert into public.task_types (id, org_id, name, kind, shows_on_calendar, has_location, position, has_handin)
values (pg_temp.fx('type_off'), pg_temp.fx('org'), 'No files 206', 'normal', false, false, 'z206', false);
delete from public.drive_account where org_id = pg_temp.fx('org');
insert into public.drive_account (org_id, google_email, google_sub, refresh_token_encrypted, state, connected_by,
                                  connected_at, quota_total_bytes, quota_used_bytes)
values (pg_temp.fx('org'), 'studio@example.com', 'sub-a', 'sealed', 'connected', pg_temp.fx('owner'), now(),
        2199023255552, 1099511627776);

-- A task written directly (its uploads are under test, not task_create).
create function pg_temp.make(k text, by text, primary_k text, assignees text[], approver text default null,
                             client text default null, type_k text default 'type') returns void language plpgsql as $$
declare
  v uuid;
begin
  insert into public.tasks (org_id, title, task_type_id, priority, due_at, state, created_by, primary_owner_id,
                            approving_admin_id, admin_step, client_id)
  values (pg_temp.fx('org'), 'Uploads 206 ' || k, pg_temp.fx(type_k), 'medium', now() + interval '3 days', 'todo',
          pg_temp.fx(by), pg_temp.fx(primary_k), pg_temp.fx(approver),
          case when approver is null then 'none' else 'required' end::public.admin_step, pg_temp.fx(client))
  returning id into v;
  insert into public.task_assignees (task_id, member_id, is_primary)
  select v, pg_temp.fx(a), a = primary_k from unnest(assignees) a;
  insert into fx values (k, v);
end;
$$;
-- The client label is what lets its Admin see the task; it gives them no part in it.
select pg_temp.make('t', 'adm_c', 'crew', array['crew', 'crew2', 'adm_on', 'free', 'free2'], 'adm_a', 'client');
select pg_temp.make('owner_on', 'adm_c', 'crew', array['crew', 'owner']);
select pg_temp.make('off', 'adm_c', 'crew', array['crew', 'owner'], null, null, 'type_off');
select pg_temp.make('free_primary', 'owner', 'free', array['free']);
select pg_temp.make('states', 'adm_c', 'crew', array['crew', 'free2'], 'adm_a');
select pg_temp.make('six', 'adm_c', 'crew', array['crew', 'crew2']);
select pg_temp.make('torn_task', 'adm_c', 'crew', array['crew']);

-- ===========================================================================================================
-- 1. The owner's table, person by person: the read and the writes answer the same
-- ===========================================================================================================
select is(pg_temp.ways(w.who, 't') || ' | ' || pg_temp.writes(w.who, 't', w.behalf), w.want, w.label)
from (values
  ('owner',  null,    'files no, link yes | files FORBIDDEN, link yes', 'the Owner, not on the task: only the link'),
  ('adm_c',  null,    'files yes, link yes | files yes, link yes', 'the Admin who made it, not on it: both'),
  ('adm_a',  null,    'files yes, link yes | files yes, link yes', 'its approving Admin, not on it: both'),
  ('adm_k',  null,    'files yes, link yes | files yes, link yes', 'the Admin who coordinates a freelancer on it, as themselves: both'),
  ('adm_k',  'free',  'files yes, link yes | files yes, link yes', 'and for that freelancer'),
  ('adm_on', null,    'files yes, link yes | files yes, link yes', 'an Admin on it who neither made nor approves it: both'),
  ('adm_l',  null,    'files no, link no | files FORBIDDEN, link FORBIDDEN', 'the client''s Admin, who sees it through its label: nothing'),
  ('crew',   null,    'files yes, link no | files yes, link FORBIDDEN', 'its Crew primary owner: files, never the link'),
  ('crew2',  null,    'files yes, link no | files yes, link FORBIDDEN', 'Crew on it: files, never the link'),
  ('crew_k', 'free2', 'files yes, link no | files yes, link FORBIDDEN', 'Crew who coordinate a freelancer on it, for them: files, never the link')
) w(who, behalf, want, label);
select is(pg_temp.ways('owner', 'owner_on') || ' | ' || pg_temp.writes('owner', 'owner_on'),
  'files yes, link yes | files yes, link yes', 'the Owner on the task: both');
select is(pg_temp.ways('adm_k', 'free_primary') || ' | ' || pg_temp.writes('adm_k', 'free_primary', 'free'),
  'files yes, link yes | files yes, link yes', 'the Admin who coordinates its freelancer primary owner: both');
select is(pg_temp.ways('owner', 'free_primary') || ' | ' || pg_temp.writes('owner', 'free_primary'),
  'files no, link yes | files FORBIDDEN, link yes', 'the Owner who made a freelancer''s task but is not on it: only the link');
select pg_temp.act_as('adm_x');
select is(pg_temp.code(format('select public.handin_versions(%L)', pg_temp.fx('t'))), 'NOT_FOUND', 'an Admin outside the task: no read');
select pg_temp.act_as('system');
select is(pg_temp.writes('adm_x', 't'), 'files FORBIDDEN, link NOT_FOUND', 'and no way in');
select is(pg_temp.writes('crew_out', 't'), 'files FORBIDDEN, link NOT_FOUND', 'Crew outside the task: no way in');
select is(pg_temp.writes('gone', 't'), 'files UNAUTHENTICATED, link UNAUTHENTICATED', 'a deactivated member: no way in');
select is(pg_temp.writes('free', 't'), 'files UNAUTHENTICATED, link UNAUTHENTICATED', 'a freelancer''s id has no login: no way in');
select is(pg_temp.writes('anon', 't'), 'files permission denied for function handin_file_start, link permission denied for function upload_link_create',
  'anon: no EXECUTE');
select is(pg_temp.writes('crew_k', 't'), 'files FORBIDDEN, link FORBIDDEN', 'a Crew coordinator is not on it themselves');
select is(pg_temp.writes('adm_a', 't', 'free'), 'files FORBIDDEN, link yes', 'an Admin of the task acts for nobody else''s freelancer');
select is(pg_temp.writes('crew2', 't', 'free2'), 'files FORBIDDEN, link FORBIDDEN', 'nor do Crew');
-- The words people read never say "hand-in".
select pg_temp.act_as('owner');
select is(pg_temp.words(format('select public.handin_file_start(%L, ''x.mp4'', '''', 1)', pg_temp.fx('t'))),
  'Only an assignee of this task can do that.', 'the Owner''s refusal, in words');
select pg_temp.act_as('adm_l');
select is(pg_temp.words(format('select public.upload_link_create(%L)', pg_temp.fx('t'))),
  'Only the Owner and the task''s Admin manage its upload link.', 'the client''s Admin''s refusal, in words');
select pg_temp.act_as('system');
-- Someone taken off the task has no way in any more.
savepoint off_it;
update public.task_assignees set removed_at = now() where task_id = pg_temp.fx('t') and member_id = pg_temp.fx('crew2');
select is(pg_temp.writes('crew2', 't'), 'files FORBIDDEN, link NOT_FOUND', 'Crew taken off the task: no way in');
update public.task_assignees set removed_at = now() where task_id = pg_temp.fx('t') and member_id = pg_temp.fx('adm_on');
select is(pg_temp.writes('adm_on', 't'), 'files FORBIDDEN, link NOT_FOUND', 'an Admin taken off it neither');
update public.member_coordinators set to_at = now() where member_id = pg_temp.fx('free');
insert into public.member_coordinators (member_id, coordinator_id) values (pg_temp.fx('free'), pg_temp.fx('adm_x'));
select is(pg_temp.writes('adm_x', 't') || ' | ' || pg_temp.writes('adm_k', 't'),
  'files yes, link yes | files FORBIDDEN, link NOT_FOUND', 'a freelancer''s new coordinator has it, the old one no longer');
rollback to savepoint off_it;

-- ===========================================================================================================
-- 2. When: To do, In progress and Changes requested, on hold too; from Mark done on, nobody
-- ===========================================================================================================
create function pg_temp.when_state(state text, who text, behalf text default null) returns text language sql as $$
  select pg_temp.ways(who, 'states') || ' | ' || pg_temp.writes(who, 'states', behalf);
$$;
grant execute on function pg_temp.when_state(text, text, text) to authenticated, service_role, anon;
create function pg_temp.to_state(s text) returns void language plpgsql as $$
begin
  perform pg_temp.act_as('system');
  update public.tasks
  set state = s::public.task_state, held_at = null, held_by = null, hold_reason = null,
      completed_at = case when s = 'completed' then now() end,
      cancelled_at = case when s = 'cancelled' then now() end,
      cancelled_reason = case when s = 'cancelled' then 'No longer needed' end
  where id = pg_temp.fx('states');
end;
$$;
grant execute on function pg_temp.to_state(text) to authenticated, service_role, anon;
savepoint states;
select pg_temp.to_state('in_progress');
select is(pg_temp.when_state('in_progress', 'crew') || ' || ' || pg_temp.when_state('in_progress', 'adm_c'),
  'files yes, link no | files yes, link FORBIDDEN || files yes, link yes | files yes, link yes', 'In progress: open');
select pg_temp.act_as('adm_c');
select lives_ok(format('select public.task_hold(%L, ''Waiting for the client'')', pg_temp.fx('states')), 'the task is put on hold');
select is(pg_temp.when_state('held', 'crew') || ' || ' || pg_temp.when_state('held', 'adm_c') || ' || '
          || pg_temp.when_state('held', 'owner'),
  'files yes, link no | files yes, link FORBIDDEN || files yes, link yes | files yes, link yes || '
  || 'files no, link yes | files FORBIDDEN, link yes', 'on hold: open too');
select pg_temp.to_state('changes_requested');
select is(pg_temp.when_state('changes_requested', 'crew') || ' || ' || pg_temp.when_state('changes_requested', 'adm_a'),
  'files yes, link no | files yes, link FORBIDDEN || files yes, link yes | files yes, link yes', 'Changes requested: open');
rollback to savepoint states;
create function pg_temp.closed(s text) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.to_state(s);
  v := pg_temp.when_state(s, 'crew') || ' || ' || pg_temp.when_state(s, 'adm_c') || ' || ' || pg_temp.when_state(s, 'owner')
       || ' || ' || pg_temp.when_state(s, 'crew_k', 'free2');
  perform pg_temp.to_state('todo');
  return v;
end;
$$;
grant execute on function pg_temp.closed(text) to authenticated, service_role, anon;
select is(pg_temp.closed(s.state),
  'files no (task_closed), link no | files INVALID_STATE, link FORBIDDEN || '
  || 'files no (task_closed), link no (task_closed) | files INVALID_STATE, link INVALID_STATE || '
  || 'files no, link no (task_closed) | files FORBIDDEN, link INVALID_STATE || '
  || 'files no (task_closed), link no | files INVALID_STATE, link FORBIDDEN',
  s.state || ': nobody adds; whose way it was is told why, the rest nothing')
from (values ('submitted'), ('admin_approved'), ('completed'), ('cancelled')) s(state);
savepoint archived;
update public.tasks set archived_at = now() where id = pg_temp.fx('states');
select is(pg_temp.ways('crew', 'states') || ' || ' || pg_temp.ways('adm_c', 'states'),
  'files no (task_closed), link no || files no (task_closed), link no (task_closed)', 'archived: nobody');
rollback to savepoint archived;
select pg_temp.to_state('submitted');
select pg_temp.act_as('crew');
select is(pg_temp.words(format('select public.handin_file_start(%L, ''x.mp4'', '''', 1)', pg_temp.fx('states'))),
  'Files can be added only while the task is open.', 'the refusal, in words');
select pg_temp.to_state('todo');

-- ===========================================================================================================
-- 3. A type that takes no files; Drive not connected; a full version
-- ===========================================================================================================
select is(pg_temp.ways(w.who, 'off') || ' | ' || pg_temp.writes(w.who, 'off'), w.want, w.label)
from (values
  ('crew',  'files no, link no | files INVALID_STATE, link FORBIDDEN', '"Has hand-in" off: nothing for Crew'),
  ('adm_c', 'files no, link no | files INVALID_STATE, link INVALID_STATE', 'nor the task''s Admin'),
  ('owner', 'files no, link no | files INVALID_STATE, link INVALID_STATE', 'nor the Owner on it')) w(who, want, label);
select pg_temp.act_as('crew');
select is(pg_temp.words(format('select public.handin_file_start(%L, ''x.mp4'', '''', 1)', pg_temp.fx('off'))),
  'This kind of task takes no files.', 'in words');
select pg_temp.act_as('system');
-- A link made before the switch went off still works, so its Admins still see and may replace it.
update public.task_types set has_handin = true where id = pg_temp.fx('type_off');
select pg_temp.link('off_link', 'adm_c', 'off');
update public.task_types set has_handin = false where id = pg_temp.fx('type_off');
select is(pg_temp.ways('adm_c', 'off') || ' | ' || pg_temp.writes('adm_c', 'off'),
  'files no, link yes | files INVALID_STATE, link yes', 'with a link that works: its Admin keeps it');
select is(pg_temp.ways('crew', 'off'), 'files no, link no', 'Crew: still nothing');
select pg_temp.sends('off_clip', 'off_link', 'Ada', '', 40);
select is(pg_temp.arrives('off_clip'), 'done', 'and what comes by it is taken');
select is(pg_temp.read('crew', 'off') -> 'received', '{"files": 1, "more": false}'::jsonb, 'the Crew are told the number');

savepoint drive;
update public.drive_account set state = 'needs_reconnect' where org_id = pg_temp.fx('org');
select is(pg_temp.ways('crew', 't') || ' || ' || pg_temp.ways('adm_c', 't') || ' | ' || pg_temp.writes('adm_c', 't'),
  'files no (drive_off), link no || files no (drive_off), link yes | files INVALID_STATE, link yes',
  'Drive waits to be reconnected: no files; a link can be made, its page says so and waits (§5B.2)');
select pg_temp.act_as('crew');
select is(pg_temp.words(format('select public.handin_file_start(%L, ''x.mp4'', '''', 1)', pg_temp.fx('t'))),
  'Files can''t be added until the Owner reconnects Google Drive.', 'in words');
select pg_temp.act_as('system');
delete from public.drive_account where org_id = pg_temp.fx('org');
select is(pg_temp.ways('crew', 't') || ' || ' || pg_temp.ways('adm_c', 't') || ' | ' || pg_temp.writes('adm_c', 't'),
  'files no (drive_off), link no || files no (drive_off), link no (drive_off) | files INVALID_STATE, link INVALID_STATE',
  'Drive never connected: neither');
rollback to savepoint drive;

savepoint full_version;
insert into public.handin_files (org_id, task_id, version, added_by, name, size_bytes, state, failed_reason, account_sub)
select pg_temp.fx('org'), pg_temp.fx('t'), 1, pg_temp.fx('crew2'), 'n' || i || '.jpg', 1, 'failed', 'gave_up', 'sub-a'
from generate_series(1, 2000) i;
select is(pg_temp.ways('crew', 't') || ' | ' || pg_temp.writes('crew', 't'), 'files no (too_many), link no | files VALIDATION, link FORBIDDEN',
  'a version holds 2,000 files');
rollback to savepoint full_version;

-- ===========================================================================================================
-- 4. One of the task's Admins who is not on it: their own files, and nothing of the work itself
-- ===========================================================================================================
select is(pg_temp.start('brief', 'adm_c', 't', 100), 'start', 'the Admin who made the task adds a file');
select pg_temp.act_as('adm_c');
select lives_ok(format('select public.handin_progress(%L, 60)', pg_temp.fx('brief')), 'says how far it is');
select pg_temp.act_as('system');
select is((pg_temp.f('brief')).bytes_reported, 60::bigint, 'which is kept');
select is(pg_temp.finish('brief'), 'done', 'and it arrives');
select is((select row(added_by, on_behalf_of, version, state)::text from pg_temp.f('brief')),
  row(pg_temp.fx('adm_c'), null::uuid, 1, 'done')::text, 'under their own name, in the open version');
select is((select row(actor_id, on_behalf_of_id)::text from public.activity_log where entity = 'tasks' and entity_id = pg_temp.fx('t')
           and action = 'handin_file_added'), row(pg_temp.fx('adm_c'), null::uuid)::text, 'and so in the history');
select is(pg_temp.added('take1', 'crew', 't', 200), 'done', 'the primary owner adds one');
select is(pg_temp.added('take2', 'crew2', 't', 300, 'Day 1'), 'done', 'a second assignee adds one');
select is(pg_temp.added('free_cut', 'crew_k', 't', 400, '', 'free2'), 'done', 'a freelancer''s coordinator adds one for them');
select is(pg_temp.differences(w.who, 't', w.behalf), null, 'Leave out, Put back, Try again: ' || w.label || ' is offered what the database allows')
from (values ('owner', null, 'the Owner'), ('adm_c', null, 'the Admin who made it'), ('adm_a', null, 'the approver'),
             ('adm_on', null, 'an Admin on it'), ('adm_l', null, 'the client''s Admin'), ('crew', null, 'the primary owner'),
             ('crew2', null, 'a second assignee'), ('crew_k', 'free2', 'a Crew coordinator')) w(who, behalf, label);
select is((select jsonb_agg(x ->> 'name' order by x ->> 'name') from jsonb_array_elements(pg_temp.version('adm_c', 't', 1) -> 'files') x
           where (x ->> 'can_leave_out')::boolean), '["brief.mp4"]'::jsonb, 'the Admin may leave out their own file only');
select is((select jsonb_agg(x ->> 'name' order by x ->> 'name') from jsonb_array_elements(pg_temp.version('crew', 't', 1) -> 'files') x
           where (x ->> 'can_leave_out')::boolean), '["brief.mp4", "free_cut.mp4", "take1.mp4", "take2.mp4"]'::jsonb,
  'the primary owner anyone''s');
select pg_temp.act_as('adm_c');
select is(pg_temp.code(format('select public.handin_file_left_out(%L)', pg_temp.fx('take1'))), 'FORBIDDEN', 'not the primary owner''s file');
select lives_ok(format('select public.handin_file_left_out(%L)', pg_temp.fx('brief')), 'they leave out their own');
select pg_temp.act_as('service_role');
select public.handin_cleanup_done(pg_temp.fx('brief'), true);
select pg_temp.act_as('system');
select is((pg_temp.row('adm_c', 't', 'brief') ->> 'can_put_back')::boolean, true, 'they may put it back');
select is(pg_temp.differences('adm_c', 't') is null and pg_temp.differences('crew', 't') is null
          and pg_temp.differences('crew2', 't') is null, true, 'a left-out file: offered as allowed, for each of them');
select pg_temp.act_as('adm_c');
select lives_ok(format('select public.handin_file_put_back(%L)', pg_temp.fx('brief')), 'and do');
select pg_temp.act_as('service_role');
select public.handin_cleanup_done(pg_temp.fx('brief'), true);
select pg_temp.act_as('system');
select is((pg_temp.f('brief')).state, 'done', 'it is in the version again');
-- app.task_actor is as strict as before: the work itself is the assignees'.
select pg_temp.act_as('adm_c');
select is(array[pg_temp.code(format('select public.task_acknowledge(%L)', pg_temp.fx('t'))),
                pg_temp.code(format('select public.task_start(%L)', pg_temp.fx('t'))),
                pg_temp.code(format('select public.task_submit_done(%L)', pg_temp.fx('t')))],
  array['FORBIDDEN', 'FORBIDDEN', 'FORBIDDEN'], 'they still can''t Note, Start or mark the task done');
select pg_temp.act_as('adm_on');
select is(pg_temp.code(format('select public.task_submit_done(%L)', pg_temp.fx('t'))), 'FORBIDDEN',
  'nor does an Admin on it who isn''t its primary owner');
select pg_temp.act_as('system');

-- ===========================================================================================================
-- 5. A file that came by the upload link belongs to the version that is open when it arrives
-- ===========================================================================================================
select pg_temp.link('link1', 'adm_on', 't');
select is((select created_by from public.upload_links where id = pg_temp.fx('link1')), pg_temp.fx('adm_on'), 'an Admin on the task makes its link');
select is(pg_temp.read('crew', 't') -> 'received', 'null'::jsonb, 'nothing came yet: the Crew read nothing of it');
select pg_temp.sends('clip', 'link1', 'Sam', 'Day 1', 5000);
select is(pg_temp.read('crew', 't') -> 'received', '{"files": 0, "more": true}'::jsonb, 'on its way: more are coming');
select is(pg_temp.read('adm_c', 't') -> 'link_sending', '1'::jsonb, 'its Admin: one person is sending');
select is(pg_temp.read('crew', 't') -> 'link_sending', 'null'::jsonb, 'which the Crew are not told');
select is(pg_temp.read('adm_c', 't') -> 'received', 'null'::jsonb, 'an Admin of the task has the files themselves, not the number');
select is((pg_temp.u('clip')).version, null, 'no version until it is there');
select is(pg_temp.arrives('clip'), 'done', 'it arrives');
select is((select row(version, submission_id)::text from pg_temp.u('clip')), row(1, null::uuid)::text, 'into the open version');
select is(pg_temp.arrives('clip'), 'done', 'the same answer again changes nothing');
select pg_temp.sends('clip2', 'link1', 'Sam', '', 700);
select pg_temp.sends('sound', 'link1', 'Ana', '', 60);
select is(pg_temp.arrives('sound'), 'done', 'another person''s arrives');
select is(pg_temp.read('crew', 't') -> 'received', '{"files": 2, "more": true}'::jsonb, 'the Crew: two, and more are coming');
select is(pg_temp.read('crew_k', 't') -> 'received', '{"files": 2, "more": true}'::jsonb, 'a freelancer''s coordinator the same');
select is(pg_temp.read('adm_l', 't') -> 'received', 'null'::jsonb, 'the client''s Admin may only look: nothing of the link');
-- A link made with an older key opens for nobody any more: nothing of its is coming (what came stays counted).
create temp table older_key as select id, token_hash from public.upload_links where id = pg_temp.fx('link1');
update public.upload_links set token_hash = null where id = pg_temp.fx('link1');
select is(pg_temp.read('crew', 't') -> 'received', '{"files": 2, "more": false}'::jsonb, 'an older key: the Crew are not told that more are coming');
select is(pg_temp.read('adm_c', 't') -> 'link_sending', '0'::jsonb, 'and nobody is sending');
update public.upload_links l set token_hash = o.token_hash from older_key o where l.id = o.id;

-- What each side reads -------------------------------------------------------------------------------------
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.read('crew', 't')) k),
  array['can_add', 'choices', 'copying', 'drive', 'judged_at', 'link_sending', 'open_version', 'received', 'reviewer', 'task_folder_id',
        'task_open', 'versions', 'waiting'], 'the read''s own keys (copying, judged_at: v5.5''s pasted links)');
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.version('crew', 't', 1)) k),
  array['drive_links', 'files', 'folder_id', 'handed_in', 'on_behalf_of', 'submission_id', 'submitted_at', 'submitted_by',
        'version'], 'a version as the Crew read it: nothing about the link');
select ok(pg_temp.read(w.who, 't')::text !~ '(Sam|Ana|clip|sound|5000|5060|drive-|folder-|parent-)',
  w.label || ': no sender, no file of theirs, no size, no Drive id')
from (values ('crew', 'the primary owner'), ('crew2', 'Crew on it'), ('crew_k', 'a Crew coordinator'), ('adm_l', 'the client''s Admin')) w(who, label);
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.version('adm_c', 't', 1)) k),
  array['drive_links', 'files', 'folder_id', 'handed_in', 'link', 'on_behalf_of', 'submission_id', 'submitted_at', 'submitted_by',
        'version'], 'an Admin of the task reads the link''s share');
select is((pg_temp.version('adm_c', 't', 1) -> 'link') - 'rows' - 'senders', '{"files": 2, "bytes": 5060}'::jsonb, 'its count and size');
select is((select jsonb_agg(s - 'id' order by s ->> 'name') from jsonb_array_elements(pg_temp.version('adm_c', 't', 1) -> 'link' -> 'senders') s),
  '[{"name": "Ana", "files": 1, "bytes": 60}, {"name": "Sam", "files": 1, "bytes": 5000}]'::jsonb, 'who sent what');
select is(pg_temp.row('adm_c', 't', 'clip') - 'id' - 'done_at' - 'sender_id',
  '{"name": "clip.mp4", "sender": "Sam", "relative_path": "Sam/Day 1", "size": 5000, "state": "done", "failed_reason": null,
    "bytes": 5000, "added_by": null, "on_behalf_of": null, "mine": false, "left_out_at": null, "left_out_by": null,
    "check_kind": "size_only", "after_handin": false, "handed_in": false, "drive_file_id": "drive-clip", "redo": false, "redone_in": null,
    "moved_earlier": false}'::jsonb, 'a file of it: whose, where, and its Drive id');
select is(pg_temp.row('adm_c', 't', 'clip') ->> 'sender_id', (pg_temp.u('clip')).uploader_id::text, 'and which sender, to open their sheet');
select is(pg_temp.version('owner', 't', 1) -> 'link' ->> 'files', '2', 'the Owner the same');

-- ===========================================================================================================
-- 6. Mark done: whose uploads it waits for, and the ones nothing moves any more
-- ===========================================================================================================
create function pg_temp.done_says(who text, task text, behalf text default null) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.act_as(who);
  v := pg_temp.words(format('select public.task_submit_done(%L, null, null, %L)', pg_temp.fx(task), pg_temp.fx(behalf)));
  perform pg_temp.act_as('system');
  return v;
end;
$$;
grant execute on function pg_temp.done_says(text, text, text) to authenticated, service_role, anon;
savepoint waits;
select is(pg_temp.start('w1', 'crew', 't', 10), 'start', 'one of the primary owner''s own is on its way');
select is(pg_temp.done_says('crew', 't'), 'You''re still uploading 1 file. Wait for it, or leave it out.', 'Mark done says so');
select is(pg_temp.start('w2', 'crew2', 't', 10), 'start', 'and one of a colleague''s');
select is(pg_temp.done_says('crew', 't'), 'You and Bea Second are still uploading 2 files. Wait for them, or leave them out.', 'both are named');
select is(pg_temp.read('crew', 't') -> 'waiting',
  jsonb_build_array(jsonb_build_object('member_id', pg_temp.fx('crew'), 'name', 'Jo Primary', 'files', 1, 'mine', true),
                    jsonb_build_object('member_id', pg_temp.fx('crew2'), 'name', 'Bea Second', 'files', 1, 'mine', false)),
  'the read says it before the tap, the viewer''s own first');
select is(pg_temp.start('w3', 'adm_c', 't', 10), 'start', 'an Admin''s');
select is(pg_temp.done_says('crew', 't'), '3 people are still uploading 3 files. Wait for them, or leave them out.', 'three people');
select is(pg_temp.start('w4', 'crew_k', 't', 10, '', 'free2'), 'start', 'a freelancer''s, by their coordinator');
select is(pg_temp.done_says('crew', 't'), '4 people are still uploading 4 files. Wait for them, or leave them out.', 'four');
select pg_temp.act_as('crew');
select public.handin_file_left_out(pg_temp.fx('w1'));
select pg_temp.act_as('system');
update public.handin_files set state = 'failed', failed_reason = 'gave_up' where id in (pg_temp.fx('w3'), pg_temp.fx('w4'));
select is(pg_temp.done_says('crew', 't'), 'Bea Second is still uploading 1 file. Wait for it, or leave it out.', 'only a colleague''s: named alone');
-- Nothing has moved it for 15 minutes.
update public.handin_files set updated_at = now() - interval '20 minutes', last_moved_at = now() - interval '14 minutes 59 seconds'
where id = pg_temp.fx('w2');
select is(pg_temp.done_says('crew', 't'), 'Bea Second is still uploading 1 file. Wait for it, or leave it out.', 'just under 15 minutes: it still waits');
select is((pg_temp.row('crew', 't', 'w2') ->> 'stuck')::boolean, false, 'and the row is not stuck');
update public.handin_files set last_moved_at = now() - interval '15 minutes 1 second' where id = pg_temp.fx('w2');
select is((pg_temp.row('crew', 't', 'w2') ->> 'stuck')::boolean, true, 'after 15 minutes the row says it stopped');
select is(pg_temp.read('crew', 't') -> 'waiting', '[]'::jsonb, 'nobody is waited for');
select is(pg_temp.differences('crew2', 't') is null and pg_temp.differences('crew', 't') is null, true, 'it can be left out as before');
update public.handin_files set session_opened_at = now() - interval '5 minutes' where id = pg_temp.fx('w2');
select is((pg_temp.row('crew', 't', 'w2') ->> 'stuck')::boolean, false, 'a session opened since counts as moving');
update public.handin_files set session_opened_at = now() - interval '16 minutes' where id = pg_temp.fx('w2');
select is(pg_temp.start('w2', 'crew2', 't', 10), 'resume', 'its adder comes back and chooses it again');
select is(pg_temp.done_says('crew', 't'), 'Bea Second is still uploading 1 file. Wait for it, or leave it out.', 'so it is on its way again');
-- Google takes no new file today: that isn't a page somebody closed. It holds Mark done as it did before v5.5, however
-- long it waits, until Google takes it or somebody leaves it out.
select pg_temp.act_as('service_role');
select public.handin_file_at_limit(pg_temp.fx('w2'));
select pg_temp.act_as('system');
update public.handin_files set updated_at = now() - interval '9 hours', last_moved_at = now() - interval '9 hours', session_opened_at = null
where id = pg_temp.fx('w2');
select is(pg_temp.done_says('crew', 't'), 'Bea Second is still uploading 1 file. Wait for it, or leave it out.',
  'Google''s daily limit: Mark done waits, nine hours later too');
select is(pg_temp.read('crew', 't') -> 'waiting',
  jsonb_build_array(jsonb_build_object('member_id', pg_temp.fx('crew2'), 'name', 'Bea Second', 'files', 1, 'mine', false)),
  'the read says it before the tap');
select is((select row(v ->> 'stuck', v ->> 'at_limit', v ->> 'can_leave_out')::text from pg_temp.row('crew', 't', 'w2') v),
  row('false', 'true', 'true')::text, 'it isn''t stuck, the row says what it waits for, and it can be left out');
savepoint at_limit;
select pg_temp.act_as('crew');
select public.handin_file_left_out(pg_temp.fx('w2'));
select pg_temp.act_as('system');
select is(pg_temp.read('crew', 't') -> 'waiting', '[]'::jsonb, 'left out: it holds nothing up');
rollback to savepoint at_limit;
select is(pg_temp.start('w2', 'crew2', 't', 10), 'resume', 'its page asks again');
update public.handin_files set updated_at = now() - interval '9 hours', last_moved_at = now() - interval '9 hours' where id = pg_temp.fx('w2');
select is((select row(v ->> 'stuck', v ->> 'at_limit')::text from pg_temp.row('crew', 't', 'w2') v), row('false', 'true')::text,
  'and is closed before Google answers: asking doesn''t end the wait');
select is(pg_temp.done_says('crew', 't'), 'Bea Second is still uploading 1 file. Wait for it, or leave it out.', 'so Mark done waits for it');
select pg_temp.act_as('crew2');
select public.handin_file_failed(pg_temp.fx('w2'), 'gave_up');
select pg_temp.act_as('system');
select is(pg_temp.start('w2', 'crew2', 't', 10), 'resume', 'one that failed for something else, and is sent again');
select is((select row(v ->> 'stuck', v ->> 'at_limit')::text from pg_temp.row('crew', 't', 'w2') v), row('false', 'false')::text,
  'no longer waits for the limit of before');
rollback to savepoint at_limit;
select pg_temp.act_as('service_role');
select public.handin_session_set(pg_temp.fx('w2'), 'sub-a', 'folder-t', 'sealed-w2');
select pg_temp.act_as('system');
update public.handin_files set session_opened_at = now() - interval '16 minutes', updated_at = now() - interval '16 minutes', last_moved_at = now() - interval '16 minutes'
where id = pg_temp.fx('w2');
select is((select row(v ->> 'stuck', v ->> 'at_limit')::text from pg_temp.row('crew', 't', 'w2') v), row('true', 'false')::text,
  'Google took it, then its page was closed: stuck, like any other');
select pg_temp.act_as('crew2');
select alike(pg_temp.code(format('select public.handin_file_at_limit(%L)', pg_temp.fx('w2'))), 'permission denied%', 'nobody but the Worker says that Google refused it');
select pg_temp.act_as('system');
rollback to savepoint waits;

-- What a closed page left behind takes no place and no room -------------------------------------------------
select pg_temp.start('s' || i, 'crew', 'six', 10) from generate_series(1, 6) i;
select is(pg_temp.start('s7', 'crew', 'six', 10), 'wait', 'six at once');
select is(pg_temp.start('s8', 'crew2', 'six', 10), 'start', 'for each person');
update public.handin_files set updated_at = now() - interval '20 minutes' where id = pg_temp.fx('s1');
select is(pg_temp.start('s7', 'crew', 'six', 10), 'start', 'one that stopped moving takes no place');
update public.handin_files set updated_at = now() - interval '20 minutes', google_limit_at = now() - interval '20 minutes' where id = pg_temp.fx('s2');
select is(pg_temp.start('s9', 'crew', 'six', 10), 'start', 'nor does one waiting for Google''s daily limit, as before');
update public.drive_account set quota_total_bytes = 20::bigint * 1024 * 1024 * 1024, quota_used_bytes = 0 where org_id = pg_temp.fx('org');
update public.handin_files set size_bytes = 8::bigint * 1024 * 1024 * 1024 where id = pg_temp.fx('s8');
select is(pg_temp.start('big', 'crew2', 'six', 3::bigint * 1024 * 1024 * 1024), 'space_full', 'what is on its way counts in the space');
update public.handin_files set updated_at = now() - interval '20 minutes' where id = pg_temp.fx('s8');
select is(pg_temp.start('big', 'crew2', 'six', 3::bigint * 1024 * 1024 * 1024), 'start', 'what stopped moving does not');
update public.drive_account set quota_total_bytes = 2199023255552, quota_used_bytes = 1099511627776 where org_id = pg_temp.fx('org');

-- ===========================================================================================================
-- 7. Mark done hands both kinds in; what comes after belongs to it and is not counted
-- ===========================================================================================================
select pg_temp.start('late', 'crew2', 't', 10);
update public.handin_files set updated_at = now() - interval '20 minutes' where id = pg_temp.fx('late');
select pg_temp.act_as('crew');
select is(public.task_submit_done(pg_temp.fx('t'), 'First cut'), 'submitted'::public.task_state, 'the task is marked done');
select pg_temp.act_as('system');
insert into fx select 'v1', id from public.task_submissions where task_id = pg_temp.fx('t') and version = 1;
select is((select array_agg(h.name order by h.name) from public.handin_files h where h.submission_id = pg_temp.fx('v1')),
  array['brief.mp4', 'free_cut.mp4', 'take1.mp4', 'take2.mp4'], 'the files added on the task');
select is((select array_agg(f.name order by f.name) from public.upload_files f where f.submission_id = pg_temp.fx('v1')),
  array['clip.mp4', 'sound.mp4'], 'and those that came by the link');
select is((select meta - 'admin_step' - 'late' from public.activity_log where entity = 'tasks' and entity_id = pg_temp.fx('t')
           and action = 'submitted'), '{"version": 1, "files": 6, "bytes": 1000}'::jsonb,
  'the history counts all six; its size is that of the four added on the task, because the Crew read it');
select ok((select body like '% · v1 · 6 files' from public.notifications where recipient_id = pg_temp.fx('adm_a')
           and kind = 'task_submitted' and entity_id = pg_temp.fx('t')), 'and so does the approver''s notice');
select pg_temp.act_as('adm_a');
select is((select row(files, bytes)::text from public.handin_counts(array[pg_temp.fx('v1')])), row(6, 1000::bigint)::text, 'and Approvals');
select pg_temp.act_as('crew');
select is((select files from public.handin_counts(array[pg_temp.fx('v1')])), 6, 'the same number for the Crew');
select pg_temp.act_as('adm_x');
select is((select count(*) from public.handin_counts(array[pg_temp.fx('v1')])), 0::bigint, 'nobody outside the task');
select pg_temp.act_as('system');
-- Sam's second file was on its way when the task was marked done.
select is(pg_temp.arrives('clip2'), 'done', 'it still arrives');
select is((select row(version, submission_id)::text from pg_temp.u('clip2')), row(1, null::uuid)::text,
  'into the version just handed in, but not part of it');
select is((pg_temp.row('adm_c', 't', 'clip2') ->> 'after_handin')::boolean, true, 'its row says it came after');
select is(pg_temp.version('adm_c', 't', 1) -> 'link' ->> 'files', '2', 'the version''s own count stays');
select is(pg_temp.read('crew', 't') -> 'received', '{"files": 3, "more": false}'::jsonb, 'the Crew''s number is what came by the link');
select pg_temp.act_as('adm_a');
select is((select files from public.handin_counts(array[pg_temp.fx('v1')])), 6, 'and Approvals'' stays');
select pg_temp.act_as('system');
select is(pg_temp.differences(w.who, 't', w.behalf), null, 'handed in: ' || w.label || ' is offered what the database allows')
from (values ('adm_c', null, 'the Admin who made it'), ('crew', null, 'the primary owner'), ('crew2', null, 'a second assignee'),
             ('crew_k', 'free2', 'a Crew coordinator')) w(who, behalf, label);

-- ===========================================================================================================
-- 8. Request changes: either kind can be ticked; the Crew read a count, never a name
-- ===========================================================================================================
select pg_temp.act_as('adm_a');
select is(pg_temp.words(format('select public.task_review_files(%L, ''x'', array[%L]::uuid[])', pg_temp.fx('t'), pg_temp.fx(w.file))),
  'Only files of the version handed in, in Drive, can be ticked.', w.label)
from (values ('clip2', 'one that came after can''t be ticked'), ('late', 'nor one that never arrived'),
             ('off_clip', 'nor another task''s'), ('six', 'nor an id that is no file')) w(file, label);
select pg_temp.act_as('system');
savepoint one_link;
select pg_temp.act_as('adm_a');
select public.task_review_files(pg_temp.fx('t'), 'Too dark', array[pg_temp.fx('clip')]);
select pg_temp.act_as('system');
select is((select reason from public.task_reviews where task_id = pg_temp.fx('t')), E'Too dark\nRedo: 1 file received by link', 'only a link''s file');
rollback to savepoint one_link;
savepoint two_link;
select pg_temp.act_as('adm_a');
select public.task_review_files(pg_temp.fx('t'), 'Too dark', array[pg_temp.fx('clip'), pg_temp.fx('sound'), pg_temp.fx('clip')]);
select pg_temp.act_as('system');
select is((select reason from public.task_reviews where task_id = pg_temp.fx('t')), E'Too dark\nRedo: 2 files received by link', 'two (one tapped twice counts once)');
rollback to savepoint two_link;
select pg_temp.act_as('adm_a');
select is(public.task_review_files(pg_temp.fx('t'), 'The end is cut off', array[pg_temp.fx('take1'), pg_temp.fx('clip')]),
  'changes_requested'::public.task_state, 'the approver ticks one of each and asks for changes');
select pg_temp.act_as('system');
select is((select reason from public.task_reviews where task_id = pg_temp.fx('t')),
  E'The end is cut off\nRedo: v1 - take1.mp4 and 1 file received by link', 'the line names the one and counts the other');
select is((select array_agg(row(file_id = pg_temp.fx('take1'), upload_file_id = pg_temp.fx('clip'), redone_in, moved_at)::text order by file_id nulls last)
           from public.handin_redo where task_id = pg_temp.fx('t')),
  array[row(true, null::boolean, null::integer, null::timestamptz)::text, row(null::boolean, true, null::integer, null::timestamptz)::text],
  'both are kept as ticked');
select pg_temp.act_as('crew');
select is((select count(*) from public.task_reviews where reason ~ '(clip|Sam)')
          + (select count(*) from public.activity_log where (meta::text || diff::text) ~ '(clip|Sam|sound|Ana)')
          + (select count(*) from public.notifications where (title || coalesce(body, '')) ~ '(clip|Sam|sound|Ana)'),
  0::bigint, 'nothing the Crew can read names it or its sender');
select pg_temp.act_as('system');
select is((pg_temp.row('adm_a', 't', 'clip') ->> 'redo')::boolean, true, 'the Admins'' row says it is to be redone');
select is(pg_temp.code(format('insert into public.handin_redo (org_id, task_id, review_id, ticked_by) select org_id, task_id, review_id, ticked_by
  from public.handin_redo where task_id = %L limit 1', pg_temp.fx('t'))) like '%handin_redo_one_file%', true, 'a tick names exactly one file');

-- ===========================================================================================================
-- 9. The next version: what arrives now is part of it, and the redone files go to "Earlier versions"
-- ===========================================================================================================
select is(pg_temp.read('crew', 't') -> 'received', 'null'::jsonb, 'the open version starts with nothing from the link');
-- What was sent back keeps its number (the owner's walk, 24 Dec 2026).
select is(pg_temp.version(w.who, 't', 1) -> 'received', '3'::jsonb, 'version 1 still says how many came by the link: ' || w.label)
from (values ('crew', 'the primary owner'), ('crew2', 'a second assignee'), ('crew_k', 'a freelancer''s coordinator')) w(who, label);
select is(pg_temp.version(w.who, 't', 1) ? 'received', false, 'not the number: ' || w.label)
from (values ('adm_l', 'the client''s Admin may only look'), ('adm_c', 'an Admin of the task has the files themselves'),
             ('owner', 'and so has the Owner')) w(who, label);
select is(pg_temp.version('crew', 't', 1) ? 'link', false, 'and the Crew read nothing else of it');
select pg_temp.link('link2', 'adm_a', 't');
select pg_temp.sends('clip_new', 'link2', 'Sam', '', 5100);
select is(pg_temp.arrives('clip_new'), 'done', 'Sam sends it again');
select is((pg_temp.u('clip_new')).version, 2, 'into v2');
select is((select array_agg((v ->> 'version')::integer) from jsonb_array_elements(pg_temp.read('adm_c', 't') -> 'versions') v), array[2, 1],
  'the task''s Admins see v2 with only that in it');
select is((select array_agg((v ->> 'version')::integer) from jsonb_array_elements(pg_temp.read('crew', 't') -> 'versions') v), array[1],
  'the Crew don''t, until something is added on the task: they read the number');
select is(pg_temp.added('take1b', 'crew', 't', 210), 'done', 'the primary owner redoes theirs');
select pg_temp.act_as('service_role');
select is((select count(*) from public.handin_redo_claim(pg_temp.fx('t'))), 0::bigint, 'nothing is moved before the next version is handed in');
select pg_temp.act_as('crew');
select is(public.task_submit_done(pg_temp.fx('t')), 'submitted'::public.task_state, 'v2 is handed in');
select pg_temp.act_as('system');
select is((select array_agg(redone_in) from public.handin_redo where task_id = pg_temp.fx('t')), array[2, 2], 'both ticks are done in v2');
select pg_temp.act_as('service_role');
create temporary table claimed as select * from public.handin_redo_claim(pg_temp.fx('t'));
select is((select array_agg(row(c.file_id, c.drive_file_id, c.drive_name, c.version, c.account_sub)::text order by c.drive_file_id) from claimed c),
  array[row(pg_temp.fx('clip'), 'drive-clip', 'Sam - clip.mp4', 1, 'sub-a')::text,
        row(pg_temp.fx('take1'), 'drive-take1', 'v1 - take1.mp4', 1, 'sub-a')::text],
  'both are to be moved; the link''s goes there under its sender''s name');
select is((select count(*) from public.handin_redo_claim(pg_temp.fx('t'))), 0::bigint, 'and only once at a time');
select public.handin_redo_moved((select redo_id from claimed where drive_file_id = 'drive-clip'), false, 'Drive did not answer.');
select is((select count(*) from public.handin_redo_claim(pg_temp.fx('t'))), 1::bigint, 'one Drive refused is taken again');
select public.handin_redo_moved(redo_id, true) from claimed;
select is((select count(*) from public.handin_redo_due() d where d.task_id = pg_temp.fx('t')), 0::bigint, 'nothing is left to move');
select pg_temp.act_as('system');
select is((select row(entity, entity_id, actor_id, meta ->> 'name', meta ->> 'version', meta ->> 'redone_in')::text
           from public.activity_log where action = 'moved_earlier'),
  row('upload_files', pg_temp.fx('clip'), pg_temp.fx('adm_a'), 'clip.mp4', '1', '2')::text, 'the link''s: in the file''s own history');
select is((select count(*) from public.activity_log where entity = 'tasks' and entity_id = pg_temp.fx('t') and action = 'handin_file_moved_earlier'),
  1::bigint, 'the task''s history has the other one only');
select pg_temp.act_as('crew');
select is((select count(*) from public.activity_log where action = 'moved_earlier'), 0::bigint, 'which the Crew can''t read');
select pg_temp.act_as('adm_on');
select is((select count(*) from public.activity_log where action = 'moved_earlier'), 1::bigint, 'and the task''s Admins can');
select pg_temp.act_as('system');
select is((select row(x ->> 'moved_earlier', x ->> 'redone_in')::text from pg_temp.row('adm_c', 't', 'clip') x), row('true', '2')::text,
  'its row says it was moved, redone in v2');
select is((select row(files, bytes)::text from (select set_config('request.jwt.claims', json_build_object('sub', pg_temp.fx('adm_a'), 'role', 'authenticated')::text, true)) s,
           public.handin_counts(array(select id from public.task_submissions where task_id = pg_temp.fx('t') and version = 2))), row(2, 210::bigint)::text,
  'v2 holds the new two');

-- ===========================================================================================================
-- 10. Who is told of the senders
-- ===========================================================================================================
select pg_temp.act_as('system');
select is(app.upload_recipients(pg_temp.fx('t')), array[pg_temp.fx('adm_c'), pg_temp.fx('adm_a'), pg_temp.fx('adm_k'), pg_temp.fx('adm_on')],
  'the task''s Admins: its maker, its approver, a freelancer''s coordinator, the one on it; never the Crew or the client''s Admin');
select is(app.upload_recipients(pg_temp.fx('owner_on')), array[pg_temp.fx('adm_c'), pg_temp.fx('owner')], 'the Owner where nobody approves it');

-- ===========================================================================================================
-- 11. A file that was damaged on the way: added again it is sent again, and the damaged copy stays until the good one
--     is in; left out it goes with the rest
-- ===========================================================================================================
create function pg_temp.damaged(k text) returns text language plpgsql as $$
declare
  v public.handin_files := pg_temp.f(k);
  v_said text;
begin
  perform pg_temp.act_as('service_role');
  perform public.handin_file_drive(v.id);
  perform public.handin_folder_put(v.task_id, v.version, 'sub-a', '', 'folder-' || v.task_id);
  perform public.handin_session_set(v.id, 'sub-a', 'folder-' || v.task_id, 'sealed-' || k);
  v_said := public.handin_file_done(v.id, 'drive-' || k, v.size_bytes, repeat('a', 32), 'folder-' || v.task_id, repeat('b', 32));
  perform pg_temp.act_as('system');
  return v_said;
end;
$$;
grant execute on function pg_temp.damaged(text) to service_role;
select is(pg_temp.start('torn', 'crew', 'torn_task', 30), 'start', 'a file is sent');
select is(pg_temp.damaged('torn'), 'failed', 'and arrives damaged');
select is((select row(state, failed_reason, session_uri_encrypted, drive_file_id)::text from pg_temp.f('torn')),
  row('failed', 'damaged', null::text, 'drive-torn')::text, 'its session is over; what arrived is remembered');
select is((select v -> 'drive_file_id' from pg_temp.row('adm_c', 'torn_task', 'torn') v), 'null'::jsonb, 'nobody is offered to open it');
savepoint left_out_damaged;
select pg_temp.act_as('service_role');
select is(public.handin_file_done(pg_temp.fx('torn'), 'drive-torn', 30, repeat('a', 32), 'folder-' || pg_temp.fx('torn_task'), null), 'failed',
  'named once more with nothing to compare: still the damaged one');
select pg_temp.act_as('system');
select is((select row(state, failed_reason, md5_drive <> md5_page)::text from pg_temp.f('torn')), row('failed', 'damaged', true)::text, 'and it stays known as that');
select pg_temp.act_as('crew');
select public.handin_file_left_out(pg_temp.fx('torn'));
select pg_temp.act_as('system');
select is((select row(state, cleanup)::text from pg_temp.f('torn')), row('left_out', 'trash')::text, 'left out: it goes to Drive''s trash');
select pg_temp.act_as('service_role');
select public.handin_cleanup_done(pg_temp.fx('torn'), true);
select pg_temp.act_as('system');
select is((select row(cleanup, trashed_at is not null)::text from pg_temp.f('torn')), row(null::text, true)::text, 'and is there');
select is((pg_temp.row('crew', 'torn_task', 'torn') ->> 'can_put_back')::boolean, false, 'Put back isn''t offered for it');
select is(pg_temp.differences('crew', 'torn_task'), null, 'and what is offered is what the database allows');
rollback to savepoint left_out_damaged;
select pg_temp.act_as('crew');
select is((select v - 'file_id' - 'name' - 'relative_path' - 'size' from public.handin_file_start(pg_temp.fx('torn_task'), 'torn.mp4', '', 30, 'video/mp4', null) v),
  '{"outcome": "resume", "version": 1, "has_session": false}'::jsonb, 'added again: a new upload, not the damaged one coming back');
select pg_temp.act_as('system');
select is((select row(state, drive_file_id)::text from pg_temp.f('torn')), row('uploading', 'drive-torn')::text,
  'the damaged copy stays named on it until the new one has its session');
select is((select v -> 'drive_file_id' from pg_temp.row('adm_c', 'torn_task', 'torn') v), 'null'::jsonb, 'and nobody is offered to open it');
savepoint before_its_session;
select pg_temp.act_as('crew');
select public.handin_file_left_out(pg_temp.fx('torn'));
select pg_temp.act_as('system');
select is((select row(state, cleanup, drive_file_id)::text from pg_temp.f('torn')), row('left_out', 'trash', 'drive-torn')::text,
  'left out just then: that copy goes to the trash');
rollback to savepoint before_its_session;
select pg_temp.act_as('service_role');
select public.handin_session_set(pg_temp.fx('torn'), 'sub-a', 'folder-' || pg_temp.fx('torn_task'), 'sealed-again');
select pg_temp.act_as('system');
select is((select row(state, drive_file_id, md5_drive, md5_page, bytes_reported)::text from pg_temp.f('torn')),
  row('uploading', null::text, null::text, null::text, 0)::text, 'its new session has nothing of the first');
select is((pg_temp.f('torn')).damaged_copies, array['drive-torn'], 'which is remembered: it is still in Drive');
create function pg_temp.put_away(k text, drive_id text, trashed boolean) returns text[] language plpgsql as $$
begin
  perform pg_temp.act_as('service_role');
  perform public.handin_damaged_put_away(pg_temp.fx(k), drive_id, trashed);
  perform pg_temp.act_as('system');
  return (pg_temp.f(k)).damaged_copies;
end;
$$;
grant execute on function pg_temp.put_away(text, text, boolean) to authenticated, service_role, anon;
create function pg_temp.trashed_damaged(k text) returns bigint language sql stable security definer as $$
  select count(*) from public.activity_log l where l.entity = 'tasks' and l.action = 'handin_damaged_trashed'
    and l.actor_id is null and l.meta ->> 'file_id' = pg_temp.fx(k)::text;
$$;
savepoint on_its_way_again;
select pg_temp.act_as('crew');
select public.handin_file_left_out(pg_temp.fx('torn'));
select pg_temp.act_as('system');
select is((select row(state, cleanup, damaged_copies)::text from pg_temp.f('torn')), row('left_out', 'cancel', array['drive-torn'])::text,
  'left out now: the new upload is stopped, and the damaged copy is there to put away');
select is(pg_temp.put_away('torn', 'drive-torn', true), '{}'::text[], 'which it is');
rollback to savepoint on_its_way_again;
-- Google forgets a session after a while, and the nightly tidy-up drops it.
update public.handin_files set session_uri_encrypted = null where id = pg_temp.fx('torn');
select pg_temp.act_as('crew');
select public.handin_file_left_out(pg_temp.fx('torn'));
select pg_temp.act_as('service_role');
select is((pg_temp.f('torn')).cleanup, 'cancel', 'left out with no session any more: the damaged copy is still to put away');
select public.handin_cleanup_done(pg_temp.fx('torn'), true);
select pg_temp.act_as('system');
select is((pg_temp.row('crew', 'torn_task', 'torn') ->> 'can_put_back')::boolean, false, 'and Put back isn''t offered: nothing whole of it is there');
rollback to savepoint on_its_way_again;
-- The page couldn't check the bytes, or its call for the damaged copy comes twice: same name, folder and size.
select pg_temp.act_as('service_role');
select is(public.handin_file_done(pg_temp.fx('torn'), 'drive-torn', 30, repeat('a', 32), 'folder-' || pg_temp.fx('torn_task'), null), 'failed',
  'the damaged copy is never taken for the good one');
select is(public.handin_file_done(pg_temp.fx('torn'), 'drive-torn', 30, repeat('a', 32), 'folder-' || pg_temp.fx('torn_task'), repeat('b', 32)), 'failed',
  'nor when its own call comes once more');
select pg_temp.act_as('system');
select is((select row(state, failed_reason, session_uri_encrypted, drive_file_id, damaged_copies)::text from pg_temp.f('torn')),
  row('uploading', null::text, 'sealed-again', null::text, array['drive-torn'])::text, 'and the upload in its place goes on');
-- A server of before this version looks into the folder without putting that copy away first.
select pg_temp.act_as('crew');
select public.handin_file_left_out(pg_temp.fx('torn'));
select pg_temp.act_as('service_role');
select is(public.handin_left_out_finished(pg_temp.fx('torn'), 'drive-torn'), false, 'left out, and found in the folder: it isn''t the file either');
select is((select row(drive_file_id, cleanup)::text from pg_temp.f('torn')), row(null::text, 'cancel')::text, 'nothing would bring it back as the file');
select is(public.handin_left_out_finished(pg_temp.fx('torn'), 'drive-torn-whole'), true, 'the one sent after it is');
select pg_temp.act_as('system');
rollback to savepoint on_its_way_again;
-- It arrives damaged a second time, and is sent a third.
select pg_temp.act_as('service_role');
select is(public.handin_file_done(pg_temp.fx('torn'), 'drive-torn-2', 30, repeat('a', 32), 'folder-' || pg_temp.fx('torn_task'), repeat('b', 32)), 'failed', 'damaged again');
select pg_temp.act_as('system');
select is(pg_temp.start('torn', 'crew', 'torn_task', 30), 'resume', 'sent a third time');
select pg_temp.act_as('service_role');
select public.handin_session_set(pg_temp.fx('torn'), 'sub-a', 'folder-' || pg_temp.fx('torn_task'), 'sealed-third');
select pg_temp.act_as('system');
select is((pg_temp.f('torn')).damaged_copies, array['drive-torn', 'drive-torn-2'], 'both damaged copies are remembered');
rollback to savepoint on_its_way_again;
select pg_temp.act_as('service_role');
select is(public.handin_file_done(pg_temp.fx('torn'), 'drive-torn-whole', 30, repeat('b', 32), 'folder-' || pg_temp.fx('torn_task'), repeat('b', 32)), 'done',
  'and this time it is whole');
select pg_temp.act_as('system');
select is((pg_temp.f('torn')).damaged_copies, array['drive-torn'], 'only now is the damaged copy to go to Drive''s trash');
select is(pg_temp.put_away('torn', 'some-other-file', true), array['drive-torn'], 'no other file is ever taken for it');
savepoint before_the_trash;
select is(pg_temp.put_away('torn', 'drive-torn', false), '{}'::text[], 'moved or renamed by somebody since: it stays as it is, off the list');
select is(pg_temp.trashed_damaged('torn'), 0::bigint, 'and nothing is said to be in the trash');
rollback to savepoint before_the_trash;
select is(pg_temp.put_away('torn', 'drive-torn', true), '{}'::text[], 'in the trash: off the list');
select pg_temp.put_away('torn', 'drive-torn', true);
select is(pg_temp.trashed_damaged('torn'), 1::bigint, 'written in the history once, as nobody''s doing');
select is((select row(state, drive_file_id)::text from pg_temp.f('torn')), row('done', 'drive-torn-whole')::text, 'the good one is untouched');
select pg_temp.act_as('crew');
select alike(pg_temp.code(format('select public.handin_damaged_put_away(%L, ''drive-torn'', true)', pg_temp.fx('torn'))), 'permission denied%', 'nobody but the Worker says so');
select pg_temp.act_as('system');

-- ===========================================================================================================
-- 12. Sent again from the start; the space in Drive; a step in Drive cut off; removed and back; who is told what
-- ===========================================================================================================
select pg_temp.make('more', 'adm_c', 'crew', array['crew', 'crew2']);
create function pg_temp.told_owner() returns bigint language sql stable security definer as $$
  select count(*) from public.notifications where kind = 'handin_space_held' and recipient_id = pg_temp.fx('owner');
$$;

-- Google lost the session of a big file after most of it had gone: it is sent again from nothing.
select pg_temp.start('long', 'crew2', 'more', 10000000000);
select pg_temp.act_as('service_role');
select public.handin_file_drive(pg_temp.fx('long'));
select public.handin_session_set(pg_temp.fx('long'), 'sub-a', 'folder-more', 'sealed-1');
select pg_temp.act_as('system');
update public.handin_files set bytes_reported = 8000000000, last_moved_at = now() - interval '20 minutes',
  session_opened_at = now() - interval '2 hours', updated_at = now() - interval '20 minutes' where id = pg_temp.fx('long');
select is(pg_temp.start('long', 'crew2', 'more', 10000000000), 'resume', 'its page asks for a new session');
select pg_temp.act_as('service_role');
select public.handin_session_set(pg_temp.fx('long'), 'sub-a', 'folder-more', 'sealed-2');
select pg_temp.act_as('system');
select is((pg_temp.row('crew', 'more', 'long') ->> 'bytes')::bigint, 0::bigint, 'nothing of it has gone yet');
-- A quarter of an hour later it is at half: less than the first time, and moving all the same.
update public.handin_files set last_moved_at = now() - interval '16 minutes', session_opened_at = now() - interval '16 minutes',
  updated_at = now() - interval '16 minutes' where id = pg_temp.fx('long');
select pg_temp.act_as('crew2');
select public.handin_progress(pg_temp.fx('long'), 5000000000);
select pg_temp.act_as('system');
select is((select row(v ->> 'stuck', v ->> 'bytes')::text from pg_temp.row('crew', 'more', 'long') v), row('false', '5000000000')::text,
  'it isn''t stuck, and shows what has gone');
select is(pg_temp.done_says('crew', 'more'), 'Bea Second is still uploading 1 file. Wait for it, or leave it out.', 'so Mark done waits for it');
update public.handin_files set state = 'failed', failed_reason = 'gave_up' where id = pg_temp.fx('long');

-- Nobody is refused on an old count of the space.
savepoint space;
delete from public.notifications where kind = 'handin_space_held';
update public.drive_account set quota_used_bytes = quota_total_bytes, quota_checked_at = now() - interval '5 minutes 1 second'
where org_id = pg_temp.fx('org');
select pg_temp.act_as('crew');
select is((select row(v ->> 'outcome', v ->> 'count_is_old', v -> 'file_id')::text
           from public.handin_file_start(pg_temp.fx('more'), 'roomy.mp4', '', 500, 'video/mp4', null) v), row('space_full', 'true', null::jsonb)::text,
  'too big by a count from before: Google is asked first (a server of before v5.5 reads the plain no)');
select pg_temp.act_as('system');
select is((select count(*) from public.handin_files where task_id = pg_temp.fx('more') and name = 'roomy.mp4'), 0::bigint, 'nothing is kept of it');
select is(pg_temp.told_owner(), 0::bigint, 'and nobody is told');
update public.drive_account set quota_checked_at = now() where org_id = pg_temp.fx('org');
select pg_temp.act_as('crew');
select is((select row(v ->> 'outcome', v -> 'count_is_old')::text
           from public.handin_file_start(pg_temp.fx('more'), 'roomy.mp4', '', 500, 'video/mp4', null) v), row('space_full', null::jsonb)::text,
  'by a fresh one it is refused');
select pg_temp.act_as('system');
select is(pg_temp.told_owner(), 1::bigint, 'and the Owner is told');
rollback to savepoint space;
savepoint full_drive;
delete from public.notifications where kind = 'handin_space_held';
select is(pg_temp.start('roomy', 'crew', 'more', 500), 'start', 'by our count there is room');
select pg_temp.act_as('service_role');
select public.handin_file_no_room(pg_temp.fx('roomy'));
select public.handin_file_no_room(pg_temp.fx('roomy'));
select pg_temp.act_as('system');
select is((select row(state, failed_reason)::text from pg_temp.f('roomy')), row('failed', 'gave_up')::text, 'Google says there is none: it holds nothing up');
select is(pg_temp.told_owner(), 1::bigint, 'the Owner is told, once');
select is((select count(*) from pg_locks where locktype = 'advisory' and pid = pg_backend_pid() and granted
             and ((classid::bigint << 32) | objid::bigint) = hashtext('handin_space_held:' || pg_temp.fx('org')::text)::bigint), 1::bigint,
  'and once for six files refused at the same moment: they are looked at one after the other');
select is((select body from public.notifications where kind = 'handin_space_held'),
  'Jo Primary couldn''t add a file to Uploads 206 more. Free up space in the studio''s Google Drive.', 'in the same words');
select is(pg_temp.start('roomy', 'crew', 'more', 500), 'resume', 'and added again it is sent again');
select pg_temp.act_as('crew');
select alike(pg_temp.code(format('select public.handin_file_no_room(%L)', pg_temp.fx('roomy'))), 'permission denied%', 'nobody but the Worker says so');
select pg_temp.act_as('system');
rollback to savepoint full_drive;

-- A Leave out whose step in Drive was cut off.
select is(pg_temp.added('cut', 'crew', 'more', 700), 'done', 'a file in Drive');
select pg_temp.act_as('crew');
select public.handin_file_left_out(pg_temp.fx('cut'));
select pg_temp.act_as('system');
select is((select row(v ->> 'can_retry', v ->> 'cleanup_failed')::text from pg_temp.row('crew', 'more', 'cut') v), row('false', 'false')::text,
  'left out: Drive takes a moment');
update public.handin_files set updated_at = now() - interval '2 minutes 1 second' where id = pg_temp.fx('cut');
select is((select row(v ->> 'can_retry', v ->> 'cleanup_failed')::text from pg_temp.row('crew', 'more', 'cut') v), row('true', 'true')::text,
  'still owed two minutes later: Try again is offered');
select is(pg_temp.differences('crew', 'more'), null, 'as the database allows');

-- Removed in Drive before the hand-in, and back after it.
savepoint back_again;
select pg_temp.added('binned', 'crew', 'more', 800);
select pg_temp.added('kept', 'crew', 'more', 801);
select pg_temp.link('more_link', 'adm_c', 'more');
select pg_temp.sends('sent_binned', 'more_link', 'Sam', '', 900);
select pg_temp.arrives('sent_binned');
select pg_temp.act_as('service_role');
select public.handin_drive_seen(pg_temp.fx('binned'), 'trashed');
select public.upload_drive_seen(pg_temp.fx('sent_binned'), 'trashed', now());
select pg_temp.act_as('system');
update public.handin_files set done_at = now() - interval '2 hours', missing_seen_at = now() - interval '1 hour' where id = pg_temp.fx('binned');
update public.upload_files set done_at = now() - interval '2 hours', missing_seen_at = now() - interval '1 hour' where id = pg_temp.fx('sent_binned');
select pg_temp.act_as('crew');
select public.task_start(pg_temp.fx('more'));
select is(public.task_submit_done(pg_temp.fx('more')), 'admin_approved'::public.task_state, 'handed in without them');
select pg_temp.act_as('service_role');
select public.handin_drive_seen(pg_temp.fx('binned'), 'present');
select public.upload_drive_seen(pg_temp.fx('sent_binned'), 'present', now());
select pg_temp.act_as('system');
select is((select string_agg(format('%s %s %s', k, v ->> 'handed_in', v ->> 'after_handin'), ', ' order by k)
           from unnest(array['binned', 'kept', 'sent_binned']) k, pg_temp.row('adm_c', 'more', k) v),
  'binned false false, kept true false, sent_binned false false', 'they weren''t handed in, and didn''t come after it either');
select pg_temp.act_as('owner');
select is(pg_temp.code(format('select public.task_review_files(%L, ''Again'', array[%L]::uuid[])', pg_temp.fx('more'), pg_temp.fx('binned'))),
  'VALIDATION', 'only what was handed in can be ticked to redo, which is what the read says');
select pg_temp.act_as('system');
rollback to savepoint back_again;

-- "Files received": the number for the Crew, and who sent them for the task's Admins.
select pg_temp.make('told_crew', 'adm_c', 'crew', array['crew']);
select pg_temp.make('told_admin', 'adm_c', 'adm_on', array['adm_on']);
select pg_temp.link('crew_link', 'adm_c', 'told_crew');
select pg_temp.link('admin_link', 'adm_c', 'told_admin');
select pg_temp.sends('one', 'crew_link', 'Sam', '', 5000000);
select pg_temp.sends('two', 'crew_link', 'Ana', '', 6000000);
select pg_temp.sends('three', 'admin_link', 'Sam', '', 5000000);
select pg_temp.arrives(k) from unnest(array['one', 'two', 'three']) k;
select pg_temp.act_as('adm_c');
select public.upload_files_received(pg_temp.fx('crew_link'), false, null);
select public.upload_files_received(pg_temp.fx('admin_link'), false, null);
select pg_temp.act_as('system');
select is((select body from public.notifications where recipient_id = pg_temp.fx('crew') and kind = 'upload_files_received' and entity_id = pg_temp.fx('told_crew')),
  '2 files received by link', 'the Crew primary owner reads how many, and nothing else');
select matches((select body from public.notifications where recipient_id = pg_temp.fx('adm_on') and kind = 'upload_files_received' and entity_id = pg_temp.fx('told_admin')),
  '^1 file · [0-9.]+ [A-Z]+ from Sam$', 'an Admin who marks it done reads who sent them');

-- A file that comes by the link locks its link and points at the task; Mark done locks the task and stops the link.
-- An update's lock on the task lets the first one through, so neither is refused.
select matches(pg_get_functiondef('app.task_lock(uuid, uuid)'::regprocedure), 'for no key update;', 'they never wait for each other');

-- ===========================================================================================================
-- 13. A task cancelled while changes are being made; the files that were received before versions were kept
-- ===========================================================================================================
-- What still lands after the cancel belongs to the version a reopen opens, and is handed in with it.
select pg_temp.make('turned', 'adm_c', 'crew', array['crew']);
select pg_temp.link('turned_1', 'adm_c', 'turned');
select pg_temp.sends('turned_a', 'turned_1', 'Sam', '', 100);
select pg_temp.arrives('turned_a');
select is(pg_temp.done_says('crew', 'turned'), null, 'a first version is handed in');
select pg_temp.act_as('owner');
select public.task_review_files(pg_temp.fx('turned'), 'Brighter, please');
select pg_temp.act_as('system');
select pg_temp.link('turned_2', 'adm_c', 'turned');
select pg_temp.sends('turned_b', 'turned_2', 'Sam', '', 200);
select pg_temp.act_as('adm_c');
select is(public.task_cancel(pg_temp.fx('turned'), 'The client stopped it'), 'cancelled'::public.task_state, 'sent back, then cancelled');
select pg_temp.act_as('system');
select is(pg_temp.arrives('turned_b'), 'done', 'a file that was on its way still arrives');
select is((select row(version, submission_id)::text from pg_temp.u('turned_b')), row(2, null::uuid)::text, 'not into the version handed in before');
select pg_temp.act_as('adm_c');
select public.task_reopen(pg_temp.fx('turned'), 'It goes on after all');
select pg_temp.act_as('system');
select is(pg_temp.done_says('crew', 'turned'), null, 'reopened and marked done');
select is((pg_temp.u('turned_b')).submission_id, (select id from public.task_submissions where task_id = pg_temp.fx('turned') and version = 2),
  'it is handed in with the second version');
select pg_temp.act_as('crew');
select is((select files from public.handin_counts(array(select id from public.task_submissions where task_id = pg_temp.fx('turned') and version = 2))), 1,
  'and counted there');
select pg_temp.act_as('system');

-- The one-time placing (app.upload_files_place), on files as they stood before the migration.
create function pg_temp.before_v55(k text, state text, handed_in time[], came time, gone time default null, back time default null)
returns void language plpgsql as $$
declare
  v uuid;
  v_day timestamp := '2026-12-01';
begin
  perform pg_temp.make('old_' || k, 'adm_c', 'crew', array['crew']);
  perform pg_temp.link('old_link_' || k, 'adm_c', 'old_' || k);
  perform pg_temp.sends('old_file_' || k, 'old_link_' || k, 'Sam', '', 100);
  if came is not null then
    perform pg_temp.arrives('old_file_' || k);
  end if;
  v := pg_temp.fx('old_file_' || k);
  insert into public.task_submissions (task_id, version, submitted_by, at)
  select pg_temp.fx('old_' || k), n, pg_temp.fx('crew'), (v_day + t) at time zone 'Asia/Kolkata'
  from unnest(handed_in) with ordinality x(t, n);
  update public.upload_files f
  set version = null, submission_id = null, done_at = (v_day + came) at time zone 'Asia/Kolkata',
      missing_seen_at = (v_day + gone) at time zone 'Asia/Kolkata',
      state = case when gone is not null and back is null then 'missing_in_drive' else f.state end
  where f.id = v;
  if back is not null then
    insert into public.activity_log (org_id, actor_id, entity, entity_id, action, at)
    values (pg_temp.fx('org'), null, 'upload_files', v, 'back_in_drive', (v_day + back) at time zone 'Asia/Kolkata');
  end if;
  update public.tasks t
  set state = before_v55.state::public.task_state,
      completed_at = case when before_v55.state = 'completed' then now() end,
      cancelled_at = case when before_v55.state = 'cancelled' then now() end,
      cancelled_reason = case when before_v55.state = 'cancelled' then 'No longer needed' end
  where t.id = pg_temp.fx('old_' || k);
end;
$$;
select pg_temp.before_v55('first', 'submitted', '{12:00}', '11:00');
select pg_temp.before_v55('second', 'submitted', '{12:00, 16:00}', '14:00');
select pg_temp.before_v55('open', 'in_progress', '{}', '11:00');
select pg_temp.before_v55('late', 'submitted', '{12:00}', '13:00');
select pg_temp.before_v55('checked', 'admin_approved', '{12:00}', '13:00');
select pg_temp.before_v55('finished', 'completed', '{12:00}', '13:00');
select pg_temp.before_v55('rework', 'changes_requested', '{12:00}', '13:00');
select pg_temp.before_v55('stopped', 'cancelled', '{12:00}', '13:00');
select pg_temp.before_v55('never', 'cancelled', '{}', '11:00');
select pg_temp.before_v55('gone', 'submitted', '{12:00}', '10:00', '11:00');
select pg_temp.before_v55('back', 'submitted', '{12:00}', '10:00', '10:30', '11:00');
select pg_temp.before_v55('removed', 'submitted', '{12:00}', '10:00', '14:00');
select pg_temp.before_v55('sending', 'in_progress', '{}', null);
select is(app.upload_files_place(), 12, 'every file that was in is placed, the one on its way is not');
select is((select row(f.version, f.submission_id is not null)::text from pg_temp.u('old_file_' || w.k) f), row(w.version, w.part)::text, w.label)
from (values ('first', 1, true, 'in before the hand-in: part of it'),
             ('second', 2, true, 'between two hand-ins: part of the second'),
             ('open', 1, false, 'nothing handed in yet: in the open version'),
             ('late', 1, false, 'after the hand-in, with the reviewers: listed there, not part of it'),
             ('checked', 1, false, 'or with the Owner'),
             ('finished', 1, false, 'or finished'),
             ('rework', 2, false, 'sent back since: in the version now open'),
             ('stopped', 2, false, 'cancelled since: in the version a reopen opens'),
             ('never', 1, false, 'cancelled before anything was handed in: the first'),
             ('gone', 1, false, 'gone from Drive at the hand-in: not part of it'),
             ('back', 1, true, 'gone and back before it: part of it'),
             ('removed', 1, true, 'removed after it: still part of it'),
             ('sending', null, false, 'still on its way: placed when it arrives')) w(k, version, part, label);
select is(app.upload_files_place(), 0, 'run again, it finds nothing');

select * from finish();
rollback;
