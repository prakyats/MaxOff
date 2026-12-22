-- v7.5 (migration v75_upload_limits; WORKFLOWS §5B.6 "Limits that pause", §5C; DATA-MODEL §8a, §8b).
-- The upload link: 120 files on their way per link, counting only those that moved or started in the last
-- 15 minutes; the next one waits, never refused; one person's 12 stays. The hand-in: one person's 6 and the
-- space guard count the same way, and a file unfinished for 8 days is failed (gave_up) with nothing in
-- Drive touched. Network details that were erased stay erased. "Files received" names the senders only to
-- someone who sees the Uploads card. Neutral names and example.com addresses only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(38);

create temporary table fx (key text primary key, id uuid);
insert into fx values
  ('owner', '10000000-0000-4000-8000-000000000001'),
  ('admin', '10000000-0000-4000-8000-000000000002'),
  ('admin2', '20000000-0000-4000-8000-000000000002'),
  ('crew',  '10000000-0000-4000-8000-000000000003'),
  ('crew2', '20000000-0000-4000-8000-000000000001');
insert into fx select 'org', id from public.organizations order by created_at limit 1;
insert into fx select 'type', id from public.task_types
  where org_id = (select id from fx where key = 'org') and kind = 'normal' order by position limit 1;
grant select, insert on fx to authenticated, service_role;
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
create function pg_temp.h(t text) returns bytea language sql immutable as $$ select sha256(convert_to(t, 'UTF8')); $$;
-- A file asked for through the link, as the Worker asks: its answer.
create function pg_temp.start(tok text, dev text, name text, size bigint default 10, ip text default '203.0.113.9') returns jsonb
language plpgsql as $$
declare v jsonb;
begin
  perform pg_temp.as_service();
  v := public.upload_file_start(pg_temp.h(tok), pg_temp.h(dev), name, '', size, 'video/mp4', ip::inet, 'Browser 1');
  perform pg_temp.as_system();
  return v;
end;
$$;
-- A member's hand-in file asked for: its outcome.
create function pg_temp.handin(who text, task text, name text, size bigint default 10) returns text language plpgsql as $$
declare v jsonb;
begin
  perform pg_temp.as_member(who);
  v := public.handin_file_start(pg_temp.fx(task), name, '', size, 'video/mp4', null);
  perform pg_temp.as_system();
  return v ->> 'outcome';
end;
$$;
create function pg_temp.mk_task(k text, primary_k text, assignees text[]) returns void language plpgsql as $$
declare v_id uuid; a text;
begin
  insert into public.tasks (org_id, title, task_type_id, priority, due_at, state, created_by, primary_owner_id)
  values (pg_temp.fx('org'), 'Limits ' || k, pg_temp.fx('type'), 'medium', now() + interval '3 days', 'todo',
          pg_temp.fx('admin'), pg_temp.fx(primary_k)) returning id into v_id;
  foreach a in array assignees loop
    insert into public.task_assignees (task_id, member_id, is_primary) values (v_id, pg_temp.fx(a), a = primary_k);
  end loop;
  insert into fx values (k, v_id);
end;
$$;
create function pg_temp.mk_link(k text, task text, tok text, by text default 'admin') returns void language plpgsql as $$
declare v_id uuid;
begin
  insert into public.upload_links (org_id, task_id, created_by, token_hash, token_salt)
  values (pg_temp.fx('org'), pg_temp.fx(task), pg_temp.fx(by), pg_temp.h(tok), substr(pg_temp.h('salt ' || tok), 1, 16)) returning id into v_id;
  insert into fx values (k, v_id);
end;
$$;
create function pg_temp.mk_uploader(k text, link text, task text, dev text) returns void language plpgsql as $$
declare v_id uuid;
begin
  insert into public.upload_uploaders (org_id, link_id, task_id, name, name_key, on_task, folder_name, device_key_hash,
                                       ip, user_agent, device_label, last_activity_at)
  values (pg_temp.fx('org'), pg_temp.fx(link), pg_temp.fx(task), initcap(k), k, false, initcap(k), pg_temp.h(dev),
          '203.0.113.9', 'Browser 1', 'Phone', now()) returning id into v_id;
  insert into fx values (k, v_id);
end;
$$;
-- `n` files of one uploader on their way, last moved `ago`.
create function pg_temp.moving(up text, link text, task text, n integer, ago interval, prefix text) returns void language sql as $$
  insert into public.upload_files (org_id, uploader_id, link_id, task_id, name, size_bytes, state, account_sub,
                                   session_uri_encrypted, session_opened_at, last_moved_at)
  select pg_temp.fx('org'), pg_temp.fx(up), pg_temp.fx(link), pg_temp.fx(task), prefix || i || '.mp4', 10, 'uploading',
         'sub-201', 'sealed', now() - ago - interval '1 minute', now() - ago
  from generate_series(1, n) i;
$$;

delete from public.drive_account where org_id = pg_temp.fx('org');
insert into public.drive_account (org_id, google_email, google_sub, refresh_token_encrypted, state, connected_by,
                                  connected_at, quota_total_bytes, quota_used_bytes, quota_checked_at)
values (pg_temp.fx('org'), 'studio@example.com', 'sub-201', 'sealed', 'connected', pg_temp.fx('owner'), now(),
        2000000000000, 1000000000000, now());
select pg_temp.mk_task('t1', 'crew', array['crew', 'crew2']);
select pg_temp.mk_task('t2', 'admin', array['admin']);
select pg_temp.mk_link('l1', 't1', 'tok-201');
select pg_temp.mk_link('l2', 't2', 'tok-201b');
select pg_temp.mk_uploader('sam', 'l1', 't1', 'dev-sam');
select pg_temp.mk_uploader('rin', 'l1', 't1', 'dev-rin');
select pg_temp.mk_uploader('jo', 'l1', 't1', 'dev-jo');
select pg_temp.mk_uploader('kai', 'l1', 't1', 'dev-kai');
select pg_temp.mk_uploader('fen', 'l1', 't1', 'dev-fen');
select pg_temp.mk_uploader('mia', 'l1', 't1', 'dev-mia');
select pg_temp.mk_uploader('lee', 'l2', 't2', 'dev-lee');
select pg_temp.mk_uploader('phone' || i, 'l1', 't1', 'dev-phone' || i) from generate_series(1, 5) i;

-- 1. A hundred and twenty at once per link ---------------------------------------------------------------------
select pg_temp.moving('phone' || i, 'l1', 't1', 12, interval '1 minute', 'p' || i || '-') from generate_series(1, 5) i;
select pg_temp.moving('sam', 'l1', 't1', 12, interval '1 minute', 'a');
select pg_temp.moving('rin', 'l1', 't1', 12, interval '14 minutes', 'b');
select pg_temp.moving('jo', 'l1', 't1', 12, interval '1 minute', 'c');
select pg_temp.moving('kai', 'l1', 't1', 12, interval '1 minute', 'd');
select pg_temp.moving('fen', 'l1', 't1', 11, interval '1 minute', 'e');
select is(pg_temp.start('tok-201', 'dev-fen', 'last.mp4') ->> 'result', 'start', 'the 120th file on the link starts');
select is(pg_temp.start('tok-201', 'dev-mia', 'next.mp4'),
  jsonb_build_object('result', 'wait', 'seconds', 30, 'reason', 'busy'), 'the 121st waits its turn, as a busy link always answered');
select is((select count(*) from public.upload_files where name = 'next.mp4'), 0::bigint, 'a file that waits leaves no row');
select is(pg_temp.start('tok-201', 'dev-fen', 'last.mp4') ->> 'result', 'wait',
  'the 120th asked for again while it opens waits a moment, as before');
select is(pg_temp.start('tok-201', 'dev-sam', 'a1.mp4') ->> 'result', 'start', 'a file already on its way carries on: it is not a new one');
-- Two minutes later: the row's own time stamp is set by a trigger, so it steps aside for this one line.
alter table public.upload_files disable trigger set_updated_at;
update public.upload_files set updated_at = now() - interval '2 minutes' where name = 'last.mp4';
alter table public.upload_files enable trigger set_updated_at;
select is(pg_temp.start('tok-201', 'dev-fen', 'last.mp4') ->> 'result', 'start',
  'and the 120th, whose start was never finished, starts again: a file is not counted against itself');
select is(pg_temp.start('tok-201b', 'dev-lee', 'other link.mp4') ->> 'result', 'start', 'another link has its own');
-- Files that stopped moving 15 minutes ago hold no place.
update public.upload_files set last_moved_at = now() - interval '16 minutes', session_opened_at = now() - interval '20 minutes'
  where uploader_id = pg_temp.fx('rin');
select is(pg_temp.start('tok-201', 'dev-mia', 'next.mp4') ->> 'result', 'start',
  'files that stopped moving 15 minutes ago hold no place: it starts');
-- One that stopped and was opened again just now counts from the new session.
select pg_temp.moving('mia', 'l1', 't1', 10, interval '1 minute', 'f');
update public.upload_files set session_opened_at = now() where uploader_id = pg_temp.fx('rin') and name = 'b1.mp4';
select is(pg_temp.start('tok-201', 'dev-rin', 'late.mp4') ->> 'result', 'wait', 'one opened again now counts: 120 again, so the next waits');
-- One person's twelve is as it was.
select pg_temp.mk_uploader('ada', 'l2', 't2', 'dev-ada');
select pg_temp.moving('ada', 'l2', 't2', 12, interval '1 minute', 'g');
select is(pg_temp.start('tok-201b', 'dev-ada', 'thirteenth.mp4'),
  jsonb_build_object('result', 'wait', 'seconds', 30, 'reason', 'busy'), 'one person''s thirteenth waits, whatever the link holds');

-- 2. Erased stays erased -----------------------------------------------------------------------------------------
select is((select host(ip) || '|' || user_agent from public.upload_files where name = 'other link.mp4'), '203.0.113.9|Browser 1',
  'a file keeps the network details it was sent with');
select pg_temp.as_member('owner');
select ok(public.upload_uploader_erase_network(pg_temp.fx('lee')), 'the Owner erases a sender''s network details');
select pg_temp.as_system();
select is((select count(*) from public.upload_files where uploader_id = pg_temp.fx('lee') and (ip is not null or user_agent is not null)),
  0::bigint, 'none is left on their files');
select is(pg_temp.start('tok-201b', 'dev-lee', 'after.mp4') ->> 'result', 'start', 'they go on sending');
select ok((select ip is null and user_agent is null from public.upload_files where name = 'after.mp4'),
  'and nothing they send later writes the details again');
update public.upload_files set state = 'failed', failed_reason = 'gave_up' where name = 'other link.mp4';
select is(pg_temp.start('tok-201b', 'dev-lee', 'other link.mp4') ->> 'result', 'start', 'an earlier file tried again');
select ok((select ip is null and user_agent is null from public.upload_files where name = 'other link.mp4'), 'nor does it');
select ok((select ip is null and user_agent is null and device_label is null and network_erased_at is not null
           from public.upload_uploaders where id = pg_temp.fx('lee')), 'the sender''s own row stays erased');
select ok((select ip is not null from public.upload_files where name = 'next.mp4'), 'nobody else''s is touched');

-- 3. The hand-in counts what is really on its way ----------------------------------------------------------------
select is((select string_agg(pg_temp.handin('crew', 't1', 'h' || i || '.mp4', 10), ',') from generate_series(1, 6) i),
  'start,start,start,start,start,start', 'six of one person''s files start');
select is(pg_temp.handin('crew', 't1', 'h7.mp4'), 'wait', 'the seventh waits');
select is(pg_temp.handin('crew2', 't1', 'mine.mp4'), 'start', 'another person''s starts');
update public.handin_files set updated_at = now() - interval '16 minutes', session_opened_at = null, last_moved_at = null
  where name in ('h1.mp4', 'h2.mp4');
update public.handin_files set updated_at = now() - interval '16 minutes', session_uri_encrypted = 'sealed',
  session_opened_at = now() - interval '40 minutes', last_moved_at = now() - interval '16 minutes' where name = 'h3.mp4';
select is(pg_temp.handin('crew', 't1', 'h7.mp4'), 'start', 'files that stopped 15 minutes ago hold no place: it starts');
select is(pg_temp.handin('crew', 't1', 'h1.mp4'), 'resume', 'and one of them chosen again carries on');
-- The space guard: 10 GB kept free, and only what is on its way counts against the rest.
update public.drive_account set quota_used_bytes = quota_total_bytes - 30::bigint * 1024 * 1024 * 1024 where org_id = pg_temp.fx('org');
insert into public.handin_files (org_id, task_id, version, added_by, name, size_bytes, state, account_sub, updated_at)
  values (pg_temp.fx('org'), pg_temp.fx('t1'), 1, pg_temp.fx('crew2'), 'huge.mov', 19::bigint * 1024 * 1024 * 1024, 'uploading', 'sub-201', now());
select is(pg_temp.handin('crew2', 't1', 'five.mov', 5::bigint * 1024 * 1024 * 1024), 'space_full',
  'a big file on its way holds its room: the next has none');
update public.handin_files set updated_at = now() - interval '16 minutes' where name = 'huge.mov';
select is(pg_temp.handin('crew2', 't1', 'five.mov', 5::bigint * 1024 * 1024 * 1024), 'start',
  'one that stopped 15 minutes ago holds none');

-- 4. Eight days, and nothing sooner --------------------------------------------------------------------------------
update public.handin_files set session_uri_encrypted = 'sealed', session_opened_at = now() - interval '7 days 23 hours',
  last_moved_at = now() - interval '7 days 23 hours', updated_at = now() - interval '7 days 23 hours', drive_parent_id = 'folder-201'
  where name = 'h2.mp4';
update public.handin_files set session_uri_encrypted = 'sealed', session_opened_at = now() - interval '8 days 1 hour',
  last_moved_at = now() - interval '3 days', updated_at = now() - interval '3 days', drive_parent_id = 'folder-201' where name = 'h3.mp4';
update public.handin_files set session_uri_encrypted = null, session_opened_at = null, last_moved_at = null,
  updated_at = now() - interval '8 days 1 hour' where name = 'h4.mp4';
create temporary table ran as select app.upload_housekeeping(now()) as v;
select is((select v ->> 'handin_gave_up' from ran), '2', 'the nightly job fails the two that will not finish');
select is((select string_agg(name || ':' || state || ':' || coalesce(failed_reason, '-'), ' ' order by name) from public.handin_files
           where name in ('h2.mp4', 'h3.mp4', 'h4.mp4')),
  'h2.mp4:uploading:- h3.mp4:failed:gave_up h4.mp4:failed:gave_up',
  'a session past 8 days and a start with none in 8 days; one of 7 days and 23 hours is left alone');
select ok((select session_uri_encrypted is null and drive_parent_id = 'folder-201' and cleanup is null and drive_file_id is null
           from public.handin_files where name = 'h3.mp4'),
  'its session is cleared, and nothing is asked of Drive');
select is((app.upload_housekeeping(now()) ->> 'handin_gave_up')::integer, 0, 'a second run finds nothing more');
select ok((select meta ?& array['handin_gave_up', 'handin_sessions'] from public.activity_log
           where entity = 'upload_housekeeping' and action = 'ran' and entity_id = pg_temp.fx('org') order by id desc limit 1),
  'the job''s own summary says how many');
select is(pg_temp.handin('crew', 't1', 'h3.mp4'), 'resume', 'a later try of the same file reuses its row');

-- 5. Who sent them, only to someone who sees the card -----------------------------------------------------------------
update public.upload_files set state = 'done', drive_file_id = 'drive-' || id, done_at = now(), check_kind = 'size_only',
  session_uri_encrypted = null where name in ('a1.mp4', 'b1.mp4') or (name = 'g1.mp4');
select pg_temp.as_member('admin');
select is(public.upload_files_received(pg_temp.fx('l1'), false, null), 'primary_told', 'the Admin closes the link: the Crew primary owner is told');
select pg_temp.as_system();
select matches((select body from public.notifications where recipient_id = pg_temp.fx('crew') and kind = 'upload_files_received'
                order by created_at desc limit 1), '^2 files · [0-9.]+ [A-Z]+$', 'how many and how much, and nobody''s name');
select pg_temp.as_member('owner');
select is(public.upload_files_received(pg_temp.fx('l2'), false, null), 'primary_told', 'the Owner closes another: its primary owner is its Admin');
select pg_temp.as_system();
select matches((select body from public.notifications where recipient_id = pg_temp.fx('admin') and kind = 'upload_files_received'
                order by created_at desc limit 1), '^1 file · .* from Ada$', 'who sees the Uploads card reads who sent it');

-- 6. The four keep who may call them ---------------------------------------------------------------------------------
select ok(not has_function_privilege('authenticated', 'public.upload_file_start_v2(bytea,bytea,text,text,bigint,text,inet,text,bigint,bigint)', 'execute')
          and not has_function_privilege('authenticated', 'app.upload_housekeeping(timestamptz)', 'execute')
          and has_function_privilege('authenticated', 'public.handin_file_start(uuid,text,text,bigint,text,uuid)', 'execute')
          and has_function_privilege('authenticated', 'public.upload_files_received(uuid,boolean,text)', 'execute'),
  'the server''s two stay the server''s, the members'' two stay theirs');
select ok(not has_function_privilege('anon', 'public.handin_file_start(uuid,text,text,bigint,text,uuid)', 'execute')
          and not has_function_privilege('anon', 'public.upload_files_received(uuid,boolean,text)', 'execute')
          and not has_function_privilege('anon', 'app.upload_housekeeping(timestamptz)', 'execute'), 'signed out: none');

select * from finish();
rollback;
