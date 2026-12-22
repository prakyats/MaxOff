-- Hand-in: a Put back always ends (22 Dec 2026; DATA-MODEL §8b.1, WORKFLOWS §5C), migration
-- 20261222120703. A left-out file that Drive no longer has stays left out and never holds Mark done; a Put
-- back that Drive refused changes nothing and can be tapped again; Mark done waits only for one that is
-- really on its way (2 minutes), and drops one that was cut off. The Worker's function stays the Worker's.
-- Neutral names only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(42);

create temporary table fx (key text primary key, id uuid);
insert into fx values
  ('owner', '10000000-0000-4000-8000-000000000001'),
  ('admin', '10000000-0000-4000-8000-000000000002'),
  ('staff', '10000000-0000-4000-8000-000000000003');
insert into fx select 'org', id from public.organizations order by created_at limit 1;
insert into fx select 'type', id from public.task_types
where org_id = (select id from fx where key = 'org') and kind = 'normal' order by position limit 1;
grant select, insert on fx to authenticated, service_role, anon;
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
create function pg_temp.raised(sql text) returns text language plpgsql as $$
begin
  execute sql;
  return null;
exception when others then
  return sqlerrm;
end;
$$;
create function pg_temp.f(k text) returns public.handin_files language sql stable as $$
  select h.* from public.handin_files h where h.id = pg_temp.fx(k);
$$;
-- A file in Drive for the task's open version, as a finished upload leaves it.
create function pg_temp.in_drive(k text, task text) returns void language plpgsql as $$
declare
  v uuid;
  v_version integer;
begin
  perform pg_temp.act_as('staff');
  v := (public.handin_file_start(pg_temp.fx(task), k || '.mp4', '', 10, 'video/mp4', null) ->> 'file_id')::uuid;
  insert into fx values (k, v);
  perform pg_temp.act_as('service_role');
  select version into v_version from public.handin_session_get(v);
  perform public.handin_folder_put(pg_temp.fx(task), v_version, 'sub-a', '', 'task-folder');
  perform public.handin_session_set(v, 'sub-a', 'task-folder', 'sealed-' || k);
  perform public.handin_file_done(v, 'drive-' || k, 10, '', 'task-folder');
  perform pg_temp.act_as('system');
end;
$$;
create function pg_temp.worker(k text, ok boolean, err text default null) returns void language plpgsql as $$
begin
  perform pg_temp.act_as('service_role');
  perform public.handin_cleanup_done(pg_temp.fx(k), ok, err);
  perform pg_temp.act_as('system');
end;
$$;
-- Left out and in Drive's trash; then Put back, tapped by the person who added it.
create function pg_temp.trashed(k text) returns void language plpgsql as $$
begin
  perform pg_temp.act_as('staff');
  perform public.handin_file_left_out(pg_temp.fx(k));
  perform pg_temp.worker(k, true);
end;
$$;
create function pg_temp.put_back(k text) returns void language plpgsql as $$
begin
  perform pg_temp.act_as('staff');
  perform public.handin_file_put_back(pg_temp.fx(k));
  perform pg_temp.act_as('system');
end;
$$;
create function pg_temp.read_file(k text, task text) returns jsonb language plpgsql as $$
declare
  v jsonb;
begin
  perform pg_temp.act_as('staff');
  select x into v
  from jsonb_array_elements(public.handin_versions(pg_temp.fx(task)) -> 'versions') ver,
       jsonb_array_elements(ver -> 'files') x
  where x ->> 'id' = pg_temp.fx(k)::text;
  perform pg_temp.act_as('system');
  return v;
end;
$$;
grant execute on all functions in schema pg_temp to authenticated, service_role, anon;

delete from public.drive_account where org_id = pg_temp.fx('org');
insert into public.drive_account (org_id, google_email, google_sub, refresh_token_encrypted, state, connected_by,
                                  connected_at, quota_total_bytes, quota_used_bytes)
values (pg_temp.fx('org'), 'studio@example.com', 'sub-a', 'sealed', 'connected', pg_temp.fx('owner'), now(),
        2199023255552, 1099511627776);
select pg_temp.act_as('admin');
insert into fx
select k, public.task_create(
  title => 'Put back ' || k, description => null, task_type_id => pg_temp.fx('type'), client_id => null,
  priority => 'medium', due_at => now() + interval '3 days',
  assignee_ids => array[pg_temp.fx('staff')], primary_owner_id => pg_temp.fx('staff'),
  approving_admin_id => pg_temp.fx('admin'))
from unnest(array['t1', 't2', 't3', 't4', 't5']) k;
select pg_temp.act_as('system');

-- 1. Drive no longer has the file: it stays left out, and the task is marked done without it -------------------
select pg_temp.in_drive('kept', 't1');
select pg_temp.in_drive('gone', 't1');
select pg_temp.trashed('gone');
select ok((pg_temp.f('gone')).trashed_at is not null, 'left out, in Drive''s trash');
select pg_temp.put_back('gone');
select pg_temp.act_as('staff');
select is(pg_temp.raised(format('select public.task_submit_done(%L)', pg_temp.fx('t1'))), 'INVALID_STATE',
  'Mark done waits while a Put back is on its way');
select pg_temp.worker('gone', false, 'gone');
select is((select row(f.state, f.cleanup, f.trashed_at, f.cleanup_error)::text from pg_temp.f('gone') f),
  row('left_out', null::text, null::timestamptz, 'gone')::text, 'gone from Drive: still left out, nothing owed');
select is((select jsonb_build_object('state', v -> 'state', 'cleanup', v -> 'cleanup', 'failed', v -> 'cleanup_failed',
                                     'trashed_at', v -> 'trashed_at', 'check_drive', v -> 'check_drive')
           from pg_temp.read_file('gone', 't1') v),
  '{"state":"left_out","cleanup":null,"failed":true,"trashed_at":null,"check_drive":false}'::jsonb,
  'the read says so');
select is((select count(*) from public.activity_log
           where entity = 'tasks' and entity_id = pg_temp.fx('t1') and action = 'handin_file_gone'
             and actor_id is null and meta ->> 'file_id' = pg_temp.fx('gone')::text), 1::bigint,
  'history: handin_file_gone, found by the system');
select pg_temp.act_as('staff');
select is(pg_temp.raised(format('select public.handin_file_put_back(%L)', pg_temp.fx('gone'))), 'INVALID_STATE',
  'it cannot be put back again');
select is(pg_temp.raised(format('select public.handin_cleanup_retry(%L)', pg_temp.fx('gone'))), 'INVALID_STATE',
  'and nothing waits for Try again');
select is(public.handin_file_start(pg_temp.fx('t1'), 'gone.mp4', '', 10, 'video/mp4', null) ->> 'outcome', 'start',
  'the same file can be added again');
-- That second try is not finished here: a failed upload never holds Mark done (v5.0).
select pg_temp.act_as('system');
update public.handin_files set state = 'failed', failed_reason = 'gave_up'
where task_id = pg_temp.fx('t1') and state = 'uploading';
select pg_temp.act_as('staff');
select is(public.task_submit_done(pg_temp.fx('t1')), 'submitted'::public.task_state, 'Mark done works without it');
select pg_temp.act_as('system');
select is((select array_agg(h.name) from public.handin_files h
           join public.task_submissions s on s.id = h.submission_id where h.task_id = pg_temp.fx('t1')),
  array['kept.mp4'], 'only the file still in Drive is handed in');

-- 2. Drive refused: nothing changed, and Put back can be tapped again -----------------------------------------
select pg_temp.in_drive('later', 't2');
select pg_temp.trashed('later');
select pg_temp.put_back('later');
select pg_temp.worker('later', false, 'Drive said 500');
select is((select row(f.state, f.cleanup, f.trashed_at is not null, f.cleanup_failed_at is not null, f.cleanup_error)::text
           from pg_temp.f('later') f),
  row('left_out', null::text, true, true, 'Drive said 500')::text,
  'refused: left out and in the trash as before the tap, the reason stamped');
select pg_temp.act_as('staff');
select lives_ok(format('select public.handin_file_put_back(%L)', pg_temp.fx('later')), 'Put back again');
select pg_temp.act_as('system');
select ok((pg_temp.f('later')).cleanup_failed_at is null, 'the old failure is cleared');
select pg_temp.worker('later', true);
select is((select row(f.state, f.cleanup, f.trashed_at, f.cleanup_error)::text from pg_temp.f('later') f),
  row('done', null::text, null::timestamptz, null::text)::text, 'and this time it is in the version again');
-- "Check Drive" (another file under its id) ends the same way.
select pg_temp.trashed('later');
select pg_temp.put_back('later');
select pg_temp.worker('later', false, 'check_drive');
select is((select jsonb_build_object('cleanup', v -> 'cleanup', 'check_drive', v -> 'check_drive',
                                     'in_trash', v ->> 'trashed_at' is not null)
           from pg_temp.read_file('later', 't2') v),
  '{"cleanup":null,"check_drive":true,"in_trash":true}'::jsonb, 'check Drive: said, and nothing owed');
select pg_temp.act_as('staff');
select is(public.task_submit_done(pg_temp.fx('t2'), 'A note'), 'submitted'::public.task_state,
  'a refused Put back never holds Mark done');

-- 3. Cut off: no answer was ever recorded ----------------------------------------------------------------------
select pg_temp.act_as('system');
select pg_temp.in_drive('cut', 't3');
select pg_temp.trashed('cut');
select pg_temp.put_back('cut');
update public.handin_files set updated_at = now() - interval '119 seconds' where id = pg_temp.fx('cut');
select pg_temp.act_as('staff');
select is(pg_temp.raised(format('select public.task_submit_done(%L)', pg_temp.fx('t3'))), 'INVALID_STATE',
  'Mark done still waits just under 2 minutes after the tap');
select pg_temp.act_as('system');
update public.handin_files set updated_at = now() - interval '121 seconds' where id = pg_temp.fx('cut');
select pg_temp.act_as('staff');
select is(public.handin_cleanup_retry(pg_temp.fx('cut')), 'untrash', 'Try again picks a cut-off one up');
select is(pg_temp.raised(format('select public.task_submit_done(%L)', pg_temp.fx('t3'))), 'INVALID_STATE',
  'and it is on its way again');
select pg_temp.act_as('system');
update public.handin_files set updated_at = now() - interval '121 seconds' where id = pg_temp.fx('cut');
select pg_temp.act_as('staff');
select is(public.task_submit_done(pg_temp.fx('t3'), 'A note'), 'submitted'::public.task_state,
  'after 2 minutes Mark done works');
select pg_temp.act_as('system');
select is((select row(f.state, f.cleanup, f.submission_id, f.cleanup_failed_at is not null)::text from pg_temp.f('cut') f),
  row('left_out', null::text, null::uuid, true)::text, 'the cut-off step ended with it: left out, not handed in');
select pg_temp.worker('cut', true);
select is((pg_temp.f('cut')).state, 'left_out', 'an answer that comes later changes nothing');

-- 4. A row stuck before this change (failed, still owed) no longer holds its task ----------------------------
select pg_temp.in_drive('stuck', 't4');
select pg_temp.trashed('stuck');
select pg_temp.put_back('stuck');
update public.handin_files set cleanup_failed_at = now(), cleanup_error = 'Drive said 404' where id = pg_temp.fx('stuck');
select pg_temp.act_as('staff');
select is(public.task_submit_done(pg_temp.fx('t4'), 'A note'), 'submitted'::public.task_state,
  'Mark done works at once on a row stuck before');
select pg_temp.act_as('system');
select is((select row(f.cleanup, f.cleanup_error)::text from pg_temp.f('stuck') f),
  row(null::text, 'Drive said 404')::text, 'its step ended, the reason kept');

-- 5. Leave out: a file already gone leaves nothing to do; a refusal is still owed --------------------------------
select pg_temp.in_drive('early', 't5');
select pg_temp.act_as('staff');
select lives_ok(format('select public.handin_file_left_out(%L)', pg_temp.fx('early')), 'left out');
select pg_temp.worker('early', false, 'Drive said 500');
select is((select row(f.cleanup, f.cleanup_failed_at is not null)::text from pg_temp.f('early') f),
  row('trash', true)::text, 'a refused trash is still owed (Try again)');
select pg_temp.act_as('staff');
select is(public.handin_cleanup_retry(pg_temp.fx('early')), 'trash', 'Try again');
select pg_temp.worker('early', false, 'gone');
select is((select row(f.state, f.cleanup, f.trashed_at, f.cleanup_error)::text from pg_temp.f('early') f),
  row('left_out', null::text, null::timestamptz, 'gone')::text, 'gone from Drive: nothing left to trash');
select pg_temp.worker('early', false, 'gone');
select is((select count(*) from public.activity_log where action = 'handin_file_gone'
           and meta ->> 'file_id' = pg_temp.fx('early')::text), 1::bigint, 'said once in the history');

-- 6. The Worker's function stays the Worker's ------------------------------------------------------------------
select pg_temp.act_as('owner');
select is(pg_temp.raised(format('select public.handin_cleanup_done(%L, false, ''gone'')', pg_temp.fx('early'))),
  'permission denied for function handin_cleanup_done', 'the Owner cannot call it');
select pg_temp.act_as('admin');
select is(pg_temp.raised(format('select public.handin_cleanup_done(%L, false, ''gone'')', pg_temp.fx('early'))),
  'permission denied for function handin_cleanup_done', 'nor an Admin');
select pg_temp.act_as('staff');
select is(pg_temp.raised(format('select public.handin_cleanup_done(%L, false, ''gone'')', pg_temp.fx('early'))),
  'permission denied for function handin_cleanup_done', 'nor Crew');
select pg_temp.act_as('anon');
select is(pg_temp.raised(format('select public.handin_cleanup_done(%L, false, ''gone'')', pg_temp.fx('early'))),
  'permission denied for function handin_cleanup_done', 'nor anyone signed out');
select pg_temp.act_as('system');
select ok((select bool_and(p.prosecdef and p.proconfig @> array['search_path=""']) from pg_proc p
           join pg_namespace n on n.oid = p.pronamespace
           where (n.nspname, p.proname) in (('public', 'handin_cleanup_done'), ('app', 'handin_on_submission'))),
  'both keep security definer and an empty search path');


-- Left out just as it finished: Google had it whole, and nobody had recorded it yet -----------------------------
create function pg_temp.on_its_way(k text, task text) returns void language plpgsql as $$
declare
  v uuid;
  v_version integer;
begin
  perform pg_temp.act_as('staff');
  v := (public.handin_file_start(pg_temp.fx(task), k || '.mp4', '', 10, 'video/mp4', null) ->> 'file_id')::uuid;
  insert into fx values (k, v);
  perform pg_temp.act_as('service_role');
  select version into v_version from public.handin_session_get(v);
  perform public.handin_folder_put(pg_temp.fx(task), v_version, 'sub-a', '', 'task-folder');
  perform public.handin_session_set(v, 'sub-a', 'task-folder', 'sealed-' || k);
  perform pg_temp.act_as('system');
end;
$$;
grant execute on function pg_temp.on_its_way(text, text) to authenticated, service_role, anon;
select pg_temp.act_as('admin');
insert into fx select 't6', public.task_create(
  title => 'Put back t6', description => null, task_type_id => pg_temp.fx('type'), client_id => null,
  priority => 'medium', due_at => now() + interval '3 days',
  assignee_ids => array[pg_temp.fx('staff')], primary_owner_id => pg_temp.fx('staff'),
  approving_admin_id => pg_temp.fx('admin'));
select pg_temp.on_its_way('just', 't6');
select pg_temp.act_as('staff');
select public.handin_file_left_out(pg_temp.fx('just'));
select pg_temp.act_as('service_role');
select is(public.handin_left_out_finished(pg_temp.fx('just'), 'drive-just'), true, 'left out while uploading, and Google had it whole');
select pg_temp.worker('just', true);
select is((select row(f.state, f.done_at, f.check_kind)::text from pg_temp.f('just') f), row('left_out', null::timestamptz, null::text)::text,
  'it is in the trash, never recorded as in Drive');
select pg_temp.put_back('just');
select pg_temp.worker('just', true);
select is((select row(f.state, f.done_at, f.check_kind, f.cleanup, f.bytes_at_google)::text from pg_temp.f('just') f),
  row('done', now(), 'size_only', null::text, 10::bigint)::text, 'Put back: in the version, checked by its size');
select pg_temp.act_as('staff');
select is(public.task_submit_done(pg_temp.fx('t6')), 'submitted'::public.task_state, 'and handed in');
select pg_temp.act_as('system');
select ok((pg_temp.f('just')).submission_id is not null, 'with the others');

-- Damaged on the way, then left out: never put back as a whole one
select pg_temp.act_as('admin');
insert into fx select 't7', public.task_create(
  title => 'Put back t7', description => null, task_type_id => pg_temp.fx('type'), client_id => null,
  priority => 'medium', due_at => now() + interval '3 days',
  assignee_ids => array[pg_temp.fx('staff')], primary_owner_id => pg_temp.fx('staff'),
  approving_admin_id => pg_temp.fx('admin'));
select pg_temp.on_its_way('torn', 't7');
select pg_temp.act_as('service_role');
select is(public.handin_file_done(pg_temp.fx('torn'), 'drive-torn', 10, repeat('a', 32), 'task-folder', repeat('b', 32)), 'failed',
  'its checksum differs from the one on the phone');
select pg_temp.act_as('staff');
select public.handin_file_left_out(pg_temp.fx('torn'));
select pg_temp.act_as('service_role');
select public.handin_left_out_finished(pg_temp.fx('torn'), 'drive-torn');
select pg_temp.worker('torn', true);
select ok((pg_temp.f('torn')).trashed_at is not null, 'left out, in the trash');
select pg_temp.act_as('staff');
select is(pg_temp.raised(format('select public.handin_file_put_back(%L)', pg_temp.fx('torn'))), 'INVALID_STATE', 'it can''t come back');
select pg_temp.act_as('system');

select * from finish();
rollback;
