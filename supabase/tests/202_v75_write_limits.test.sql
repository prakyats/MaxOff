-- v7.5 (migration v75_write_limits; DATA-MODEL §0 "Limits on write"): what may be written, for every writer.
-- Texts: the spaces at both ends go, never those inside; no limit is lowered; a reason or a note that had
-- none takes 5,000 characters, a name in a list 200; a file's name is never touched. Business dates: from
-- 2000-01-01 to 2100-01-01, "Check the year.", a custom field's date left alone. Chat: 60 of one person's
-- messages in 5 minutes on a task, 1,000 in an IST day. Only what changes is looked at, so an older row stays
-- editable. And every text and date column in the database is either under the rule or named here with why.
-- Neutral names only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(44);

create temporary table fx (key text primary key, id uuid);
insert into fx values
  ('owner', '10000000-0000-4000-8000-000000000001'),
  ('admin', '10000000-0000-4000-8000-000000000002'),
  ('staff', '10000000-0000-4000-8000-000000000003'),
  ('staff2', '20000000-0000-4000-8000-000000000001');
insert into fx select 'org', id from public.organizations order by created_at limit 1;
insert into fx select 'type', id from public.task_types
  where org_id = (select id from fx where key = 'org') and kind = 'normal' order by position limit 1;
grant select, insert on fx to authenticated;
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
-- 'ok', or the refusal's code and words.
create function pg_temp.said(sql text) returns text language plpgsql as $$
declare v_detail text;
begin
  execute sql;
  return 'ok';
exception when others then
  get stacked diagnostics v_detail = pg_exception_detail;
  return sqlerrm || ': ' || v_detail;
end;
$$;
create function pg_temp.mk_task(k text, who text) returns void language plpgsql as $$
declare v_id uuid;
begin
  insert into public.tasks (org_id, title, task_type_id, priority, due_at, created_by, primary_owner_id)
  values (pg_temp.fx('org'), 'Limits ' || k, pg_temp.fx('type'), 'medium', now() + interval '3 days', pg_temp.fx('admin'), pg_temp.fx(who))
  returning id into v_id;
  insert into public.task_assignees (task_id, member_id, is_primary) values (v_id, pg_temp.fx(who), true);
  if who <> 'staff' then
    insert into public.task_assignees (task_id, member_id) values (v_id, pg_temp.fx('staff'));
  end if;
  insert into fx values (k, v_id);
end;
$$;
create function pg_temp.new_task(title text, due timestamptz, evt date default null) returns text language sql as $$
  select pg_temp.said(format('select public.task_create(title => %L, description => null, task_type_id => %L, client_id => null,
    priority => ''medium'', due_at => %L, assignee_ids => array[%L]::uuid[], primary_owner_id => %L)',
    title, pg_temp.fx('type'), due, pg_temp.fx('staff'), pg_temp.fx('staff')));
$$;
grant execute on all functions in schema pg_temp to authenticated;
select pg_temp.mk_task('t1', 'staff');
select pg_temp.mk_task('t2', 'staff2');

-- 1. Texts: the ends -------------------------------------------------------------------------------------------
select pg_temp.as_member('staff');
insert into public.task_comments (task_id, body) values (pg_temp.fx('t1'), E' \n\t  Two  spaces\n\ninside \u00a0 \n');
select is((select body from public.task_comments where task_id = pg_temp.fx('t1')), E'Two  spaces\n\ninside',
  'a message: the ends go, the spaces and lines inside stay');
select is(pg_temp.said(format('insert into public.task_comments (task_id, body) values (%L, %L)', pg_temp.fx('t1'), repeat('a', 5000) || repeat(' ', 100000))),
  'ok', 'a full 5,000 characters is still taken');
select is((select max(length(body)) from public.task_comments where task_id = pg_temp.fx('t1')), 5000, 'with nothing of the 100,000 spaces after it kept');
select isnt(pg_temp.said(format('insert into public.task_comments (task_id, body) values (%L, %L)', pg_temp.fx('t1'), repeat('a', 5001))), 'ok',
  '5,001 is refused, as before');
select isnt(pg_temp.said(format('insert into public.task_comments (task_id, body) values (%L, %L)', pg_temp.fx('t1'), repeat(' ', 9))), 'ok',
  'nothing but spaces is refused, as before');
select pg_temp.as_member('admin');
select is(pg_temp.new_task(E'  Reel  cut \n', now() + interval '2 days'), 'ok', 'an Admin makes a task');
select is((select count(*) from public.tasks where title = 'Reel  cut'), 1::bigint, 'its title is kept without the ends');
select pg_temp.as_member('owner');
insert into public.holidays (date, name) values ('2031-03-03', E'\t Founders''  day  ');
select is((select name from public.holidays where date = '2031-03-03'), 'Founders''  day', 'the Owner''s holiday the same');
select pg_temp.as_system();
insert into public.clients (id, org_id, name, state) values ('00000000-0000-4000-8000-000000020201', pg_temp.fx('org'), '  Limits client 202 ', 'draft');
insert into public.projects (id, org_id, client_id, name, recurrence, created_by)
values ('00000000-0000-4000-8000-000000020203', pg_temp.fx('org'), '00000000-0000-4000-8000-000000020201', ' Limits project ', 'monthly', pg_temp.fx('owner'));
insert into public.project_item_blueprints (org_id, project_id, title, position, stages)
values (pg_temp.fx('org'), '00000000-0000-4000-8000-000000020203', ' Reel ', 'n', array['  Shoot ', 'Edit', repeat('s', 200) || repeat(' ', 9000)]);
select is((select stages[1] || '|' || stages[2] || '|' || length(stages[3]) || '|' || title from public.project_item_blueprints
           where project_id = '00000000-0000-4000-8000-000000020203'), 'Shoot|Edit|200|Reel', 'a list of names, entry by entry');

-- 2. Texts: the most that had no most ------------------------------------------------------------------------------
select is(pg_temp.said(format('update public.project_item_blueprints set stages = array[%L] where project_id = ''00000000-0000-4000-8000-000000020203''', repeat('s', 201))),
  'VALIDATION: Keep it under 200 characters.', 'a name in a list: 200');
select is(pg_temp.said(format($$insert into public.leave_requests (member_id, type, start_date, end_date, state, source, reason)
  values (%L, 'leave', '2031-02-03', '2031-02-03', 'submitted', 'form', %L)$$, pg_temp.fx('staff'), repeat('r', 5001))),
  'VALIDATION: Keep it under 5000 characters.', 'a reason with no limit of its own: 5,000');
select is(pg_temp.said(format($$insert into public.leave_requests (member_id, type, start_date, end_date, state, source, reason)
  values (%L, 'leave', '2031-02-03', '2031-02-03', 'submitted', 'form', %L)$$, pg_temp.fx('staff'), repeat('r', 5000))), 'ok', 'which is taken whole');
select is(pg_temp.said(format($$insert into public.extra_work_notes (member_id, work_date, kind, note, state)
  values (%L, '2031-02-04', 'overtime', %L, 'submitted')$$, pg_temp.fx('staff'), repeat('n', 5001))) ~ '^VALIDATION: Keep it under 5000', true,
  'an extra work note the same');

-- 3. A file's name is never touched ------------------------------------------------------------------------------------
insert into public.files (org_id, storage_key, name, mime, size_bytes, uploaded_by, status)
values (pg_temp.fx('org'), 'limits/202/ spaced .jpg', '  spaced name .jpg ', 'image/jpeg', 10, pg_temp.fx('staff'), 'ready');
select is((select name from public.files where storage_key = 'limits/202/ spaced .jpg'), '  spaced name .jpg ', 'a file keeps its name as it is');

-- 4. Business dates ----------------------------------------------------------------------------------------------------
select pg_temp.as_member('owner');
select is(pg_temp.said($$insert into public.holidays (date, name) values ('2000-01-01', 'First')$$), 'ok', 'the first day of 2000 is taken');
select is(pg_temp.said($$insert into public.holidays (date, name) values ('2100-01-01', 'Last')$$), 'ok', 'and the first day of 2100');
select is(pg_temp.said($$insert into public.holidays (date, name) values ('1999-12-31', 'x')$$), 'VALIDATION: Check the year.', 'the day before is not');
select is(pg_temp.said($$insert into public.holidays (date, name) values ('2100-01-02', 'x')$$), 'VALIDATION: Check the year.', 'nor the day after');
select is((select string_agg(pg_temp.said(format('insert into public.holidays (date, name) values (%L, ''x'')', d)), ' ')
           from unnest(array['0026-12-22', '20266-12-22', 'infinity', '-infinity', '0044-03-15 BC']) d),
  'VALIDATION: Check the year. VALIDATION: Check the year. VALIDATION: Check the year. VALIDATION: Check the year. VALIDATION: Check the year.',
  'a year of two or five digits, no end, no beginning, before the common era: "Check the year."');
select is(pg_temp.said($$update public.holidays set date = '3031-03-03' where date = '2031-03-03'$$), 'VALIDATION: Check the year.', 'a change is held to it too');
select pg_temp.as_member('admin');
select is(pg_temp.new_task('Far', '2100-01-01 18:29:59+00'), 'ok', 'a deadline on 1 Jan 2100, just before midnight in India');
select is(pg_temp.new_task('Farther', '2100-01-01 18:30:00+00'), 'VALIDATION: Check the year.', 'and one a second later is the day after');
select pg_temp.as_member('staff');
select isnt(pg_temp.said($$select public.leave_submit('leave', '20266-12-22', '20266-12-22', null, null)$$), 'ok', 'Crew asking for leave in the year 20266: refused');
select pg_temp.as_system();
select is(pg_temp.said(format($$insert into public.leave_requests (member_id, type, start_date, end_date, state, source)
  values (%L, 'leave', '2101-02-03', '2101-02-03', 'submitted', 'form')$$, pg_temp.fx('staff'))), 'VALIDATION: Check the year.', 'whoever writes it');

-- 5. A custom field's date is not one of them ------------------------------------------------------------------------------
select pg_temp.as_member('owner');
insert into public.field_definitions (entity, key, label, type, position) values ('client', 'founded_202', 'Founded', 'date', 'n');
select is(pg_temp.said($$update public.clients set custom_fields = '{"founded_202": "1950-01-01"}' where id = '00000000-0000-4000-8000-000000020201'$$),
  'ok', 'a client founded in 1950');

-- 6. Rows from before stay editable -------------------------------------------------------------------------------------------
select pg_temp.as_system();
set local session_replication_role = replica;
insert into public.holidays (id, org_id, date, name) values ('00000000-0000-4000-8000-000000020202', pg_temp.fx('org'), '1950-08-15', '  Old one ');
set local session_replication_role = origin;
select pg_temp.as_member('owner');
select is(pg_temp.said($$update public.holidays set name = 'Old one, renamed' where id = '00000000-0000-4000-8000-000000020202'$$), 'ok',
  'a row with a date from before the rule: its name can still be changed');
-- A form or a function writes the whole row back, the date as it was too.
select is(pg_temp.said($$update public.holidays set name = 'Old one', date = '1950-08-15' where id = '00000000-0000-4000-8000-000000020202'$$), 'ok',
  'and with the same date written back beside it');
select is(pg_temp.said($$update public.holidays set date = '1951-08-15' where id = '00000000-0000-4000-8000-000000020202'$$),
  'VALIDATION: Check the year.', 'its date only to one inside');
select is(pg_temp.said($$update public.holidays set date = '2032-08-15' where id = '00000000-0000-4000-8000-000000020202'$$), 'ok', 'and that is taken');
select pg_temp.as_system();
set local session_replication_role = replica;
insert into public.leave_requests (id, member_id, type, start_date, end_date, state, source, reason)
values ('00000000-0000-4000-8000-000000020204', pg_temp.fx('staff'), 'leave', '2031-05-05', '2031-05-05', 'submitted', 'form', repeat('r', 6000));
set local session_replication_role = origin;
select is(pg_temp.said(format($$update public.leave_requests set reason = %L, decision_reason = 'Fine' where id = '00000000-0000-4000-8000-000000020204'$$, repeat('r', 6000))), 'ok',
  'a reason longer than the rule, written back as it was: taken');

-- 7. Chat ------------------------------------------------------------------------------------------------------------------------
select pg_temp.as_system();
delete from public.task_comments where task_id in (pg_temp.fx('t1'), pg_temp.fx('t2'));
insert into public.task_comments (task_id, author_id, body) select pg_temp.fx('t1'), pg_temp.fx('staff'), 'm' || i from generate_series(1, 59) i;
select pg_temp.as_member('staff');
select is(pg_temp.said(format('insert into public.task_comments (task_id, body) values (%L, ''sixtieth'')', pg_temp.fx('t1'))), 'ok', 'sixty messages in five minutes');
select is(pg_temp.said(format('insert into public.task_comments (task_id, body) values (%L, ''sixty-first'')', pg_temp.fx('t1'))),
  'RATE_LIMITED: That is a lot of messages in a few minutes. Wait a little, then send it again.', 'the sixty-first waits');
select is((select count(*) from public.task_comments where task_id = pg_temp.fx('t1')), 60::bigint, 'and leaves nothing behind');
select is(pg_temp.said(format('insert into public.task_comments (task_id, body) values (%L, ''elsewhere'')', pg_temp.fx('t2'))), 'ok', 'another task has its own sixty');
select pg_temp.as_member('staff2');
select is(pg_temp.said(format('insert into public.task_comments (task_id, body) values (%L, ''mine'')', pg_temp.fx('t2'))), 'ok', 'and so has another person');
select is(pg_temp.said(format('insert into public.task_comments (task_id, body) select %L, ''m'' || i from generate_series(1, 200) i', pg_temp.fx('t2'))) ~ '^RATE_LIMITED', true,
  'many in one request are counted one by one');
select pg_temp.as_system();
update public.task_comments set created_at = now() - interval '6 minutes' where task_id = pg_temp.fx('t1');
select pg_temp.as_member('staff');
select is(pg_temp.said(format('insert into public.task_comments (task_id, body) values (%L, ''later'')', pg_temp.fx('t1'))), 'ok', 'five minutes later it goes on');
select pg_temp.as_system();
-- The day: from midnight in India, whichever task, whoever it was written for.
delete from public.task_comments where author_id = pg_temp.fx('staff');
insert into public.task_comments (task_id, author_id, body, created_at)
select pg_temp.fx('t2'), pg_temp.fx('staff'), 'd' || i, least(app.ist_day_start(app.today_ist()) + make_interval(secs => i), now() - interval '5 minutes 1 second') from generate_series(1, 999) i;
update public.task_comments set created_at = app.ist_day_start(app.today_ist()) where author_id = pg_temp.fx('staff') and created_at < app.ist_day_start(app.today_ist());
insert into public.task_comments (task_id, author_id, body, created_at)
select pg_temp.fx('t2'), pg_temp.fx('staff'), 'y' || i, app.ist_day_start(app.today_ist()) - make_interval(secs => i) from generate_series(1, 50) i;
select pg_temp.as_member('staff');
select is(pg_temp.said(format('insert into public.task_comments (task_id, body) values (%L, ''thousandth'')', pg_temp.fx('t1'))), 'ok',
  'a thousand in a day, yesterday''s not counted');
select is(pg_temp.said(format('insert into public.task_comments (task_id, body) values (%L, ''one more'')', pg_temp.fx('t1'))),
  'RATE_LIMITED: You have sent 1,000 messages today. You can send more tomorrow.', 'one more waits for tomorrow');
select pg_temp.as_system();
select is(pg_temp.said(format('insert into public.task_comments (task_id, author_id, body) values (%L, %L, ''server'')', pg_temp.fx('t1'), pg_temp.fx('staff'))), 'ok',
  'the server''s own writing is not counted against anyone');

-- 8. Nothing forgotten --------------------------------------------------------------------------------------------------------------
-- The arguments of a table's trigger, and whether a column is one of them.
create function pg_temp.covers(rel oid, trg text, col text) returns boolean language sql stable as $$
  select exists (select 1 from pg_trigger t where t.tgrelid = rel and t.tgname = trg and not t.tgisinternal
                 and col = any (string_to_array(encode(t.tgargs, 'escape'), '\000')));
$$;
select set_eq($$
  select c.relname || '.' || a.attname from pg_class c join pg_attribute a on a.attrelid = c.oid
  where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped
    and format_type(a.atttypid, a.atttypmod) = 'date' and not pg_temp.covers(c.oid, 'write_dates', a.attname) $$,
  array['client_work_alerts.armed_for', 'eod_reports.report_date', 'upload_links.paused_day', 'month_snapshots.month',
        'access_refusals.day', 'app_speed_times.day', 'app_speed_laptop_times.day'],
  'every date column is under the rule, but the seven the server alone works out');
select set_eq($$
  select c.relname || '.' || a.attname from pg_class c join pg_attribute a on a.attrelid = c.oid
  where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped
    and format_type(a.atttypid, a.atttypmod) in ('text', 'text[]') and not pg_temp.covers(c.oid, 'write_texts', a.attname)
    -- Bounded by its own check as it is written: a length, a pattern, or one of a few words.
    and (exists (select 1 from pg_constraint k where k.conrelid = c.oid and k.contype = 'c'
                 and pg_get_constraintdef(k.oid) ~ ('length\(btrim\("?' || a.attname || '"?\)\)'))
         or not exists (select 1 from pg_constraint k where k.conrelid = c.oid and k.contype = 'c'
                 and pg_get_constraintdef(k.oid) ~ ('(length\("?' || a.attname || '"?\)|\m' || a.attname || '\M"? (~|= ANY))'))) $$,
  array[
    -- a file's own name, never touched
    'files.name',
    -- trimmed and held by their own tables' guards (120 a stage, 200 an item)
    'task_templates.name', 'task_templates.stages', 'project_templates.name', 'project_templates.stages', 'project_templates.items',
    'stage_presets.name', 'stage_presets.stages', 'deliverable_templates.name', 'deliverable_templates.archived_reason',
    -- a sort key, the Owner's settings only
    'field_definitions.position',
    -- the Owner's note on a corrected month: its function trims it and holds it to 500; no trigger ever sees that table
    'month_snapshots.correction_note',
    -- written by the server alone: ids, sealed keys, codes, and what it was told by Google or the browser, cut to size there
    'activity_log.action', 'activity_log.entity', 'organizations.timezone', 'session_events.ip_hash', 'session_events.user_agent',
    'notification_kinds.kind', 'notification_kinds.description', 'notifications.kind', 'notifications.entity', 'notification_deliveries.last_error',
    'drive_account.google_email', 'drive_account.google_sub', 'drive_account.refresh_token_encrypted', 'drive_account.access_token_encrypted',
    'drive_account.scopes', 'drive_account.root_folder_id', 'drive_folder_claims.account_sub', 'drive_folder_claims.drive_folder_id',
    'drive_folders.account_sub', 'drive_folders.drive_folder_id', 'drive_folders.name',
    'handin_files.account_sub', 'handin_files.drive_parent_id', 'handin_files.drive_file_id', 'handin_files.session_uri_encrypted',
    'handin_files.cancel_session_encrypted', 'handin_files.damaged_copies', 'handin_folders.account_sub', 'handin_folders.drive_folder_id',
    'handin_earlier_folders.account_sub', 'handin_earlier_folders.drive_folder_id',
    'upload_files.account_sub', 'upload_files.session_uri_encrypted', 'upload_folders.account_sub', 'upload_folders.drive_folder_id',
    -- and of pasted Drive links (v5.5): Google's ids, a sealed key, the copier's own codes
    'drive_links.account_sub', 'drive_links.drive_id', 'drive_links.parent_drive_id', 'drive_links.state_before',
    'drive_link_items.source_id', 'drive_link_items.source_key_sealed', 'drive_link_items.drive_id', 'drive_link_items.kept_id',
    'drive_link_items.aside_id', 'drive_link_alerts.kind', 'drive_link_alerts.answers'],
  'every text column is bounded as it is written, under the rule, or named here with why it is neither');

-- 9. Who may call the three: nobody but the triggers ------------------------------------------------------------------------------------
select is((select count(*) from pg_proc p where p.pronamespace = 'app'::regnamespace and p.proname in ('write_texts', 'write_dates', 'write_comment_pace')
             and not has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute')
             and p.proconfig = array['search_path=""'] and p.prorettype = 'trigger'::regtype), 3::bigint, 'the three are trigger functions no one calls');
select ok(not exists (select 1 from pg_trigger t where t.tgrelid = 'public.month_snapshots'::regclass and not t.tgisinternal),
  'month_snapshots keeps no trigger: its amounts are seen by none');

select * from finish();
rollback;
