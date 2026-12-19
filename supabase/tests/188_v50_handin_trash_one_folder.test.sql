-- v5.0 hand-in, owner 18 Dec 2026 (ADR-0010 amendment 2026-12-18; DATA-MODEL §8b.1, WORKFLOWS §5C,
-- PERMISSIONS): migration 20261218142854. The name in Drive ("v‹n› - ‹name›", " (2)", a picked folder);
-- Leave out cancelling a session or owing a trash, a failed trash kept with Try again, Put back and Mark
-- done waiting for it; nothing handed in can be left out or put back; Request changes with the files to
-- redo (who may, what may be ticked, the reason and the notification); the next Mark done and the
-- Worker's move into "Earlier versions" with a failure and a retry; the read (task folder for the task's
-- Admins only, the redo facts); the new tables closed to every API role. Neutral names only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(87);

create temporary table fx (key text primary key, id uuid);
insert into fx values
  ('owner',  '10000000-0000-4000-8000-000000000001'),
  ('admin',  '10000000-0000-4000-8000-000000000002'),
  ('staff',  '10000000-0000-4000-8000-000000000003'),
  ('gone',   '10000000-0000-4000-8000-000000000004'),
  ('admin2', '00000000-0000-4000-8000-000000015001'),
  ('admin3', '00000000-0000-4000-8000-000000015002'),
  ('staff2', '00000000-0000-4000-8000-000000018803'),
  ('staff3', '00000000-0000-4000-8000-000000018804'),
  ('free1',  '00000000-0000-4000-8000-000000015005');
insert into fx select 'org', id from public.organizations order by created_at limit 1;
insert into fx select 'type', id from public.task_types where org_id = (select id from fx where key = 'org') and kind = 'normal' order by position limit 1;
grant select, insert on fx to authenticated, service_role, anon;
create function pg_temp.fx(k text) returns uuid language sql stable as $$ select id from fx where key = k; $$;
create function pg_temp.as_member(k text) returns void language plpgsql as $$
begin
  reset role;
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
create function pg_temp.as_service() returns void language plpgsql as $$
begin
  perform pg_temp.as_system();
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform set_config('role', 'service_role', true);
end;
$$;
create function pg_temp.as_anon() returns void language plpgsql as $$
begin
  perform pg_temp.as_system();
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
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
-- handin_file_start as a member, its outcome as jsonb.
create function pg_temp.start(who text, task text, name text, size bigint, path text default '',
                              behalf text default null) returns jsonb language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.as_member(who);
  v := public.handin_file_start(pg_temp.fx(task), name, path, size, 'video/mp4',
                                case when behalf is null then null else pg_temp.fx(behalf) end);
  perform pg_temp.as_system();
  return v;
end;
$$;
-- The Worker finishes a file: the v‹n› folder, the session, Google's answer.
create function pg_temp.finish(file uuid, drive_id text, size bigint) returns text language plpgsql as $$
declare
  v text;
  v_task uuid;
  v_version int;
begin
  perform pg_temp.as_service();
  select task_id, version into v_task, v_version from public.handin_session_get(file);
  perform public.handin_folder_put(v_task, v_version, 'sub-a', '', 'folder-v' || v_version);
  perform public.handin_session_set(file, 'sub-a', 'folder-v' || v_version, 'sealed-session');
  v := public.handin_file_done(file, drive_id, size, null, 'folder-v' || v_version, null);
  perform pg_temp.as_system();
  return v;
end;
$$;
create function pg_temp.file_of(o jsonb) returns uuid language sql immutable as $$ select (o ->> 'file_id')::uuid; $$;
create function pg_temp.versions(who text, task text) returns jsonb language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.as_member(who);
  v := public.handin_versions(pg_temp.fx(task));
  perform pg_temp.as_system();
  return v;
end;
$$;
grant execute on all functions in schema pg_temp to authenticated, service_role, anon;

-- Fixtures: two more Crew members.
insert into auth.users (id, email) select id, key || '@example.com' from fx where key in ('staff2', 'staff3');
insert into public.members (id, org_id, full_name, email, role, status, joined_at)
select pg_temp.fx(k), pg_temp.fx('org'), initcap(k), k || '@example.com', 'staff', 'active', now() - interval '60 days'
from (values ('staff2'), ('staff3')) as v(k);

-- The Worker opens a file's session (sealed address) without finishing it.
create function pg_temp.open_session(file uuid) returns void language plpgsql as $$
declare
  v_task uuid;
  v_version int;
begin
  perform pg_temp.as_service();
  select task_id, version into v_task, v_version from public.handin_session_get(file);
  perform public.handin_folder_put(v_task, v_version, 'sub-a', '', 'task-folder');
  perform public.handin_session_set(file, 'sub-a', 'task-folder', 'sealed-' || file);
  perform pg_temp.as_system();
end;
$$;
create function pg_temp.drive(file uuid) returns record language plpgsql as $$
declare
  r record;
begin
  perform pg_temp.as_service();
  select * into r from public.handin_file_drive(file);
  perform pg_temp.as_system();
  return r;
end;
$$;
create function pg_temp.drive_name(file uuid) returns text language plpgsql as $$
declare
  v text;
begin
  perform pg_temp.as_service();
  select d.drive_name into v from public.handin_file_drive(file) d;
  perform pg_temp.as_system();
  return v;
end;
$$;
create function pg_temp.cleanup_done(file uuid, ok boolean, err text default null) returns void language plpgsql as $$
begin
  perform pg_temp.as_service();
  perform public.handin_cleanup_done(file, ok, err);
  perform pg_temp.as_system();
end;
$$;
create function pg_temp.f(file uuid) returns public.handin_files language sql stable as $$
  select h.* from public.handin_files h where h.id = file;
$$;
grant execute on all functions in schema pg_temp to authenticated, service_role, anon;

-- The main task: made by admin (its creator and approving Admin), Crew primary, a second Crew assignee.
delete from public.drive_account where org_id = pg_temp.fx('org');
insert into public.drive_account (org_id, google_email, google_sub, refresh_token_encrypted, state, connected_by,
                                  connected_at, quota_total_bytes, quota_used_bytes)
values (pg_temp.fx('org'), 'studio@example.com', 'sub-a', 'sealed', 'connected', pg_temp.fx('owner'), now(),
        2199023255552, 1099511627776);
select pg_temp.as_member('admin');
insert into fx select 'task', public.task_create(
  title => 'Hand-in task 188', description => null, task_type_id => pg_temp.fx('type'), client_id => null,
  priority => 'medium', due_at => now() + interval '3 days',
  assignee_ids => array[pg_temp.fx('staff'), pg_temp.fx('staff2')], primary_owner_id => pg_temp.fx('staff'),
  approving_admin_id => pg_temp.fx('admin'));
insert into fx select 'other', public.task_create(
  title => 'Other task 188', description => null, task_type_id => pg_temp.fx('type'), client_id => null,
  priority => 'medium', due_at => now() + interval '3 days',
  assignee_ids => array[pg_temp.fx('staff')], primary_owner_id => pg_temp.fx('staff'),
  approving_admin_id => pg_temp.fx('admin'));
select pg_temp.as_system();
insert into public.drive_folders (org_id, account_sub, kind, task_id, drive_folder_id, name)
values (pg_temp.fx('org'), 'sub-a', 'task', pg_temp.fx('task'), 'task-folder', '18 Dec - Hand-in task 188');

create temporary table out (key text primary key, v jsonb);
grant select, insert on out to authenticated, service_role;

-- ===========================================================================================================
-- 0. The new tables: RLS on, no API role reads or writes them
-- ===========================================================================================================
select ok((select relrowsecurity from pg_class where oid = 'public.handin_redo'::regclass), 'handin_redo: RLS on');
select ok((select relrowsecurity from pg_class where oid = 'public.handin_earlier_folders'::regclass), 'handin_earlier_folders: RLS on');
select is((select count(*) from pg_policy where polrelid in ('public.handin_redo'::regclass, 'public.handin_earlier_folders'::regclass)),
  0::bigint, 'no policy on either');
select pg_temp.as_member('owner');
select is(pg_temp.raised('select count(*) from public.handin_redo'), 'permission denied for table handin_redo',
  'the Owner reads no redo row directly');
select pg_temp.as_member('staff');
select is(pg_temp.raised('select count(*) from public.handin_earlier_folders'), 'permission denied for table handin_earlier_folders',
  'Crew read no folder row');
select pg_temp.as_anon();
select is(pg_temp.raised('select count(*) from public.handin_redo'), 'permission denied for table handin_redo', 'anon neither');
select pg_temp.as_member('owner');
select is(pg_temp.raised(format('select public.handin_cleanup_done(%L, true)', gen_random_uuid())),
  'permission denied for function handin_cleanup_done', 'the Worker''s functions: no member EXECUTE (cleanup_done)');
select is(pg_temp.raised(format('select * from public.handin_file_drive(%L)', gen_random_uuid())),
  'permission denied for function handin_file_drive', '(file_drive)');
select is(pg_temp.raised(format('select * from public.handin_redo_claim(%L)', pg_temp.fx('task'))),
  'permission denied for function handin_redo_claim', '(redo_claim)');
select is(pg_temp.raised(format('select public.handin_redo_moved(%L, true)', gen_random_uuid())),
  'permission denied for function handin_redo_moved', '(redo_moved)');
select is(pg_temp.raised(format('select public.handin_earlier_folder_put(%L, ''sub-a'', ''x'')', pg_temp.fx('task'))),
  'permission denied for function handin_earlier_folder_put', '(earlier_folder_put)');
select pg_temp.as_system();

-- ===========================================================================================================
-- 1. The name in Drive: "v‹n› - ‹name›", " (2)" on a clash, a picked folder keeps the name
-- ===========================================================================================================
insert into out values ('a', pg_temp.start('staff', 'task', 'photo1.jpg', 100));
insert into out values ('b', pg_temp.start('staff2', 'task', 'photo1.jpg', 200));
insert into out values ('c', pg_temp.start('staff', 'task', 'clip.mp4', 300, 'Day 1'));
insert into out values ('d', pg_temp.start('staff', 'task', 'photo3.jpg', 400));
insert into out values ('e', pg_temp.start('staff', 'task', 'big.mov', 500));
select is(pg_temp.drive_name(pg_temp.file_of((select v from out where key = 'a'))), 'v1 - photo1.jpg', 'v1 - ‹name› at the task folder''s top');
select is(pg_temp.drive_name(pg_temp.file_of((select v from out where key = 'b'))), 'v1 - photo1 (2).jpg',
  'a clash within the version gets " (2)" before the extension');
select is(pg_temp.drive_name(pg_temp.file_of((select v from out where key = 'c'))), 'clip.mp4',
  'inside a picked folder the file keeps its name (the top folder takes the prefix)');
select is(pg_temp.drive_name(pg_temp.file_of((select v from out where key = 'a'))), 'v1 - photo1.jpg', 'set once, read again the same');
select is(pg_temp.drive_name(pg_temp.file_of((select v from out where key = 'd'))), 'v1 - photo3.jpg', 'each file named when its session opens');

-- ===========================================================================================================
-- 2. Leave out while uploading: the session is cancelled
-- ===========================================================================================================
select pg_temp.open_session(pg_temp.file_of((select v from out where key = 'e')));
select pg_temp.as_member('staff2');
select is(pg_temp.raised(format('select public.handin_file_left_out(%L)', pg_temp.file_of((select v from out where key = 'e')))),
  'FORBIDDEN', 'a second assignee cannot leave out someone else''s file');
select pg_temp.as_member('staff3');
select is(pg_temp.raised(format('select public.handin_file_left_out(%L)', pg_temp.file_of((select v from out where key = 'e')))),
  'NOT_FOUND', 'Crew not on the task: NOT_FOUND');
select pg_temp.as_member('staff');
select lives_ok(format('select public.handin_file_left_out(%L)', pg_temp.file_of((select v from out where key = 'e'))),
  'the adder leaves out a file still uploading');
select pg_temp.as_system();
select is((select row(state, cleanup, session_uri_encrypted is null, cancel_session_encrypted is not null)::text
           from public.handin_files where id = pg_temp.file_of((select v from out where key = 'e'))),
  row('left_out', 'cancel', true, true)::text, 'left out, a cancel owed, the address kept only for it');
select is((select meta ->> 'drive_step' from public.activity_log where action = 'handin_file_left_out'
           and (meta ->> 'file_id')::uuid = pg_temp.file_of((select v from out where key = 'e'))), 'cancel', 'history says so');
select pg_temp.cleanup_done(pg_temp.file_of((select v from out where key = 'e')), true);
select is((select row(cleanup, cancel_session_encrypted, trashed_at)::text from public.handin_files
           where id = pg_temp.file_of((select v from out where key = 'e'))),
  row(null::text, null::text, null::timestamptz)::text, 'cancelled: nothing owed, nothing kept, not trashed');
select pg_temp.as_member('staff');
select is(pg_temp.raised(format('select public.handin_file_put_back(%L)', pg_temp.file_of((select v from out where key = 'e')))),
  'INVALID_STATE', 'no Put back for a file left out on its way (Q3)');
select pg_temp.as_system();

-- A file left out while it read "Uploading" but had already finished at Google (the owner's re-walk,
-- 19 Dec; migration 20261219042809): the Worker learns its Drive id and the Leave out owes a trash.
insert into out values ('g', pg_temp.start('staff', 'task', 'late.mov', 600));
select pg_temp.open_session(pg_temp.file_of((select v from out where key = 'g')));
select pg_temp.as_member('staff');
select lives_ok(format('select public.handin_file_left_out(%L)', pg_temp.file_of((select v from out where key = 'g'))),
  'left out while it still reads uploading');
select is(pg_temp.raised(format('select public.handin_left_out_finished(%L, ''drive-g'')', pg_temp.file_of((select v from out where key = 'g')))),
  'permission denied for function handin_left_out_finished', 'members cannot call the Worker''s handin_left_out_finished');
select pg_temp.as_service();
select is(public.handin_left_out_finished(pg_temp.file_of((select v from out where key = 'g')), 'drive-g'), true,
  'found finished at Google: a trash is owed');
select is(public.handin_left_out_finished(pg_temp.file_of((select v from out where key = 'g')), 'drive-g'), false,
  'a second report changes nothing');
select pg_temp.as_system();
select is((select row(state, cleanup, drive_file_id, cancel_session_encrypted)::text from public.handin_files
           where id = pg_temp.file_of((select v from out where key = 'g'))),
  row('left_out', 'trash', 'drive-g', null::text)::text, 'still left out, with its Drive id, owing a trash, no session kept');
select pg_temp.cleanup_done(pg_temp.file_of((select v from out where key = 'g')), true);
select ok((pg_temp.f(pg_temp.file_of((select v from out where key = 'g')))).trashed_at is not null, 'trashed, never "nothing kept"');
select pg_temp.as_service();
select is(public.handin_left_out_finished(pg_temp.file_of((select v from out where key = 'a')), 'drive-z'), false,
  'a file that is not left out is never touched');
select pg_temp.as_system();
-- The guard (19 Dec): a left-out upload that cannot be matched to exactly one file in Drive is
-- recorded as "check Drive", nothing trashed; the read says so.
insert into out values ('h', pg_temp.start('staff', 'task', 'unsure.mov', 700));
select pg_temp.open_session(pg_temp.file_of((select v from out where key = 'h')));
select pg_temp.as_member('staff');
select public.handin_file_left_out(pg_temp.file_of((select v from out where key = 'h')));
select pg_temp.as_system();
select pg_temp.cleanup_done(pg_temp.file_of((select v from out where key = 'h')), false, 'check_drive');
select is((select row(state, trashed_at, cleanup_error)::text from public.handin_files
           where id = pg_temp.file_of((select v from out where key = 'h'))),
  row('left_out', null::timestamptz, 'check_drive')::text, 'left out, nothing trashed, recorded as check Drive');
select is((pg_temp.versions('staff', 'task') -> 'versions' -> 0 -> 'files') @> '[{"name":"unsure.mov","check_drive":true}]'::jsonb,
  true, 'the read says check Drive');

-- ===========================================================================================================
-- 3. Leave out once in Drive: the trash, a failure, Try again, Put back
-- ===========================================================================================================
select is(pg_temp.finish(pg_temp.file_of((select v from out where key = 'a')), 'drive-a', 100), 'done', 'a arrives');
select is(pg_temp.finish(pg_temp.file_of((select v from out where key = 'b')), 'drive-b', 200), 'done', 'b arrives');
select is(pg_temp.finish(pg_temp.file_of((select v from out where key = 'd')), 'drive-d', 400), 'done', 'd arrives');
select is(pg_temp.finish(pg_temp.file_of((select v from out where key = 'c')), 'drive-c', 300), 'done', 'c arrives');
select pg_temp.as_member('staff');
select lives_ok(format('select public.handin_file_left_out(%L)', pg_temp.file_of((select v from out where key = 'b'))),
  'the primary owner leaves out the second assignee''s file in Drive');
select pg_temp.as_system();
select is((pg_temp.f(pg_temp.file_of((select v from out where key = 'b')))).cleanup, 'trash', 'a trash is owed');
select pg_temp.cleanup_done(pg_temp.file_of((select v from out where key = 'b')), false, 'Drive said 500');
select is((select row(cleanup, cleanup_failed_at is not null, cleanup_error, drive_file_id)::text from public.handin_files
           where id = pg_temp.file_of((select v from out where key = 'b'))),
  row('trash', true, 'Drive said 500', 'drive-b')::text, 'a failed trash keeps the file and its record, stamped');
select is((pg_temp.versions('staff', 'task') -> 'versions' -> 0 -> 'files') @> '[{"cleanup":"trash","cleanup_failed":true}]'::jsonb,
  true, 'the read shows the failure');
select pg_temp.as_member('staff3');
select is(pg_temp.raised(format('select public.handin_cleanup_retry(%L)', pg_temp.file_of((select v from out where key = 'b')))),
  'NOT_FOUND', 'Try again: Crew not on the task, NOT_FOUND');
select pg_temp.as_member('staff');
select is(public.handin_cleanup_retry(pg_temp.file_of((select v from out where key = 'b'))), 'trash',
  'Try again gives the step owed back to the Worker');
select pg_temp.as_system();
select ok((pg_temp.f(pg_temp.file_of((select v from out where key = 'b')))).cleanup_failed_at is null, 'the failure stamp cleared');
select pg_temp.cleanup_done(pg_temp.file_of((select v from out where key = 'b')), true);
select ok((pg_temp.f(pg_temp.file_of((select v from out where key = 'b')))).trashed_at is not null, 'trashed');
select is((select count(*) from public.activity_log where action = 'handin_file_trashed'
           and (meta ->> 'file_id')::uuid = pg_temp.file_of((select v from out where key = 'b'))), 1::bigint,
  'history: handin_file_trashed');
select pg_temp.as_member('staff3');
select is(pg_temp.raised(format('select public.handin_file_put_back(%L)', pg_temp.file_of((select v from out where key = 'b')))),
  'NOT_FOUND', 'Put back: Crew not on the task, NOT_FOUND');
select pg_temp.as_member('staff2');
select lives_ok(format('select public.handin_file_put_back(%L)', pg_temp.file_of((select v from out where key = 'b'))),
  'the adder puts their trashed file back');
select is(pg_temp.raised(format('select public.handin_file_put_back(%L)', pg_temp.file_of((select v from out where key = 'b')))),
  'INVALID_STATE', 'not twice while one is on its way');
-- Mark done waits for a Put back on its way.
select pg_temp.as_member('staff');
select is(pg_temp.raised(format('select public.task_submit_done(%L)', pg_temp.fx('task'))), 'INVALID_STATE',
  'Mark done waits while a file is being put back');
select pg_temp.as_system();
select pg_temp.cleanup_done(pg_temp.file_of((select v from out where key = 'b')), true);
select is((select row(state, left_out_at, trashed_at, cleanup)::text from public.handin_files
           where id = pg_temp.file_of((select v from out where key = 'b'))),
  row('done', null::timestamptz, null::timestamptz, null::text)::text, 'put back: in Drive again');
select is((select count(*) from public.activity_log where action = 'handin_file_put_back'), 1::bigint, 'history: handin_file_put_back');
-- Leave b out again and trash it: it stays out of the version.
select pg_temp.as_member('staff2');
select lives_ok(format('select public.handin_file_left_out(%L)', pg_temp.file_of((select v from out where key = 'b'))), 'left out again');
select pg_temp.cleanup_done(pg_temp.file_of((select v from out where key = 'b')), true);

-- ===========================================================================================================
-- 4. Mark done; after it, nothing handed in can be left out or put back
-- ===========================================================================================================
select pg_temp.as_member('staff');
select is(public.task_submit_done(pg_temp.fx('task'), 'v1'), 'submitted'::public.task_state, 'v1 is handed in');
select is(pg_temp.raised(format('select public.handin_file_left_out(%L)', pg_temp.file_of((select v from out where key = 'a')))),
  'INVALID_STATE', 'a handed-in file cannot be left out');
select pg_temp.as_member('staff2');
select is(pg_temp.raised(format('select public.handin_file_put_back(%L)', pg_temp.file_of((select v from out where key = 'b')))),
  'INVALID_STATE', 'nor a trashed one put back once the version is handed in');
select pg_temp.as_system();
select is((select count(*) from public.handin_files h join public.task_submissions s on s.id = h.submission_id
           where h.task_id = pg_temp.fx('task') and s.version = 1), 3::bigint, 'v1 holds a, c and d');

-- ===========================================================================================================
-- 5. Request changes with the files to redo
-- ===========================================================================================================
select pg_temp.as_member('staff');
select is(pg_temp.raised(format('select public.task_review_files(%L, ''Redo it'', array[%L]::uuid[])',
  pg_temp.fx('task'), pg_temp.file_of((select v from out where key = 'd')))), 'FORBIDDEN', 'Crew cannot request changes');
select pg_temp.as_member('staff3');
select is(pg_temp.raised(format('select public.task_review_files(%L, ''Redo it'')', pg_temp.fx('task'))), 'NOT_FOUND',
  'Crew not on the task: NOT_FOUND');
select pg_temp.as_member('admin');
select is(pg_temp.raised(format('select public.task_review_files(%L, '''', array[%L]::uuid[])',
  pg_temp.fx('task'), pg_temp.file_of((select v from out where key = 'd')))), 'VALIDATION', 'the reason is still required');
select is(pg_temp.raised(format('select public.task_review_files(%L, ''x'', array[%L]::uuid[])',
  pg_temp.fx('task'), pg_temp.file_of((select v from out where key = 'b')))), 'VALIDATION', 'a left-out file cannot be ticked');
select is(pg_temp.raised(format('select public.task_review_files(%L, ''x'', array[%L]::uuid[])',
  pg_temp.fx('task'), gen_random_uuid())), 'VALIDATION', 'nor a file of no version of this task');
select is(public.task_review_files(pg_temp.fx('task'), 'The third photo is blurred',
  array[pg_temp.file_of((select v from out where key = 'd'))]), 'changes_requested'::public.task_state,
  'the approving Admin requests changes, photo3 ticked');
select pg_temp.as_system();
select is((select reason from public.task_reviews where task_id = pg_temp.fx('task') order by at desc limit 1),
  E'The third photo is blurred\nRedo: v1 - photo3.jpg', 'the reason names the files to redo');
select ok((select body like '%Redo: v1 - photo3.jpg%' from public.notifications
           where recipient_id = pg_temp.fx('staff') and kind = 'task_changes_requested' and entity_id = pg_temp.fx('task')
           order by created_at desc limit 1), 'and so does the Crew''s notification');
select is((select count(*) from public.handin_redo where task_id = pg_temp.fx('task') and redone_in is null), 1::bigint,
  'one redo row, not yet redone');
select is((pg_temp.versions('staff', 'task') -> 'versions' -> 0 -> 'files') @> '[{"drive_name":"v1 - photo3.jpg","redo":true}]'::jsonb,
  true, 'the read marks it ticked');

-- ===========================================================================================================
-- 6. The next Mark done; the Worker moves the ticked file into "Earlier versions"
-- ===========================================================================================================
insert into out values ('v2', pg_temp.start('staff', 'task', 'photo3.jpg', 401));
select is(pg_temp.drive_name(pg_temp.file_of((select v from out where key = 'v2'))), 'v2 - photo3.jpg', 'the redo is named v2 - …');
select is(pg_temp.finish(pg_temp.file_of((select v from out where key = 'v2')), 'drive-v2', 401), 'done', 'it arrives');
select pg_temp.as_member('staff');
select is(public.task_submit_done(pg_temp.fx('task')), 'submitted'::public.task_state, 'v2 is handed in');
select pg_temp.as_system();
select is((select redone_in from public.handin_redo where task_id = pg_temp.fx('task')), 2, 'the ticked file is redone in v2');
select pg_temp.as_service();
select is((select drive_name from public.handin_redo_claim(pg_temp.fx('task'))), 'v1 - photo3.jpg', 'the Worker claims it');
select ok(exists (select 1 from public.handin_redo_due(10) d where d.task_id = pg_temp.fx('task')), 'and the daily pass finds the task');
select is(public.handin_earlier_folder_put(pg_temp.fx('task'), 'sub-a', 'earlier-1'), 'earlier-1', '"Earlier versions" cached once');
select is(public.handin_earlier_folder_put(pg_temp.fx('task'), 'sub-a', 'earlier-2'), 'earlier-1', 'a second put keeps the first');
select is(public.handin_earlier_folder_put(pg_temp.fx('task'), 'sub-a', 'earlier-3', true), 'earlier-3', 'replace points at a remade one');
select is(public.handin_earlier_folder_find(pg_temp.fx('task'), 'sub-a'), 'earlier-3', 'found');
select public.handin_redo_moved((select id from public.handin_redo where task_id = pg_temp.fx('task')), false, 'Drive said 403');
select is((select row(moved_at, move_failed_at is not null, move_error)::text from public.handin_redo where task_id = pg_temp.fx('task')),
  row(null::timestamptz, true, 'Drive said 403')::text, 'a failed move is stamped and stays due');
select is((select count(*) from public.handin_redo_claim(pg_temp.fx('task'))), 1::bigint, 'a failed move is claimed again for a retry');
select is((select count(*) from public.handin_redo_claim(pg_temp.fx('task'))), 0::bigint, 'but not by a second mover at the same time');
select public.handin_redo_moved((select id from public.handin_redo where task_id = pg_temp.fx('task')), true);
select pg_temp.as_system();
select ok((select moved_at is not null and move_failed_at is null from public.handin_redo where task_id = pg_temp.fx('task')), 'moved');
select is((select count(*) from public.activity_log where action = 'handin_file_moved_earlier'), 1::bigint,
  'history: handin_file_moved_earlier');
select pg_temp.as_service();
select is((select count(*) from public.handin_redo_claim(pg_temp.fx('task'))), 0::bigint, 'nothing left to move');
select pg_temp.as_system();
select is((pg_temp.versions('staff', 'task') -> 'versions' -> 1 -> 'files') @> '[{"drive_name":"v1 - photo3.jpg","redone_in":2,"moved_earlier":true}]'::jsonb,
  true, 'the read: v1''s photo3 was redone in v2 and moved');

-- ===========================================================================================================
-- 7. The read: the task folder for the task's Admins only
-- ===========================================================================================================
select is(pg_temp.versions('admin', 'task') ->> 'task_folder_id', 'task-folder', 'the approving Admin gets the task folder');
select is(pg_temp.versions('owner', 'task') ->> 'task_folder_id', 'task-folder', 'so does the Owner');
select is(pg_temp.versions('staff', 'task') ->> 'task_folder_id', null, 'Crew never');
select is(pg_temp.versions('admin', 'task') -> 'versions' -> 0 ->> 'folder_id', 'task-folder', 'each version''s folder is the task folder');

select * from finish();
rollback;
