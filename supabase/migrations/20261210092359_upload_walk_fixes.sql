-- v4.5 walk fixes (owner walk, 10 Dec 2026; advisor F2, F3). Expand-only.
--
--   F2: the Uploads card counted only the files the server had heard of, so a 757-file folder read
--       "40 of 44 files" and looked almost done. The upload page now declares how many files the
--       device has chosen (`upload_declare`, on every Upload, Send more and Retry tap), kept on the
--       uploader row; the card shows that total, and an uploader with files still declared is
--       neither "Looks finished" nor counted as finished.
--   F3: a declare clears the uploader's "I'm done": they are sending again.
--   R3: the page skips hidden and system files in a folder (owner, 10 Dec 2026) and says how many;
--       the declare carries that count (no names), and the card shows it.
--   N2: a file with no bytes for 15 minutes (its sender went away) counts as "not finished" on the
--       card, not "in progress" for ever; the uploader's resume can still finish it.
--   C5: 3,000 new files an hour and 10,000 an IST day per link (owner, 10 Dec 2026; was 600 / 5,000).
--   F4: the "not on this task" notice is no longer sent at all (owner, 10 Dec 2026: most uploaders are
--       outside freelancers, whose names are never on the task). register no longer sends it; the
--       uploader row keeps on_task, and its 'started' history row is unchanged.
--
-- upload_uploaders stays as it was made: RLS on, no policy, every API privilege revoked; the new
-- columns are read only through upload_card (security definer) and written only by upload_declare
-- (service_role).

alter table public.upload_uploaders
  add column declared_files integer check (declared_files between 0 and 100000),
  add column declared_at timestamptz,
  add column hidden_skipped integer check (hidden_skipped between 0 and 100000);

comment on column public.upload_uploaders.declared_files is
  'v4.5 walk (F2): the files this device is sending in all, at its last declare: the ones the server '
  'knew then plus the page''s not yet started; null before any declare. A claim, shown as a count, never trusted for access.';
comment on column public.upload_uploaders.declared_at is
  'v4.5 walk (F2): when declared_files was last set.';
comment on column public.upload_uploaders.hidden_skipped is
  'v4.5 walk (R3): how many hidden or system files the page left out of this device''s folders at its '
  'last declare (a count only, never their names); null before any declare.';

create function public.upload_declare(p_token_hash bytea, p_device_key_hash bytea, p_pending integer,
  p_hidden_skipped integer default 0)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link public.upload_links;
  v_up public.upload_uploaders;
begin
  if p_pending is null or p_pending not between 0 and 100000
     or coalesce(p_hidden_skipped, 0) not between 0 and 100000 then
    perform app.fail('VALIDATION', 'A file count between 0 and 100,000.');
  end if;
  v_link := app.upload_public_link(p_token_hash, true);
  if v_link.id is null or p_device_key_hash is null then
    perform app.fail('NOT_FOUND', 'This upload link doesn''t work any more.');
  end if;
  -- The link first, then the uploader (register's and said_done's order), and alive again under
  -- the lock.
  perform 1 from public.upload_links l where l.id = v_link.id for update;
  if (app.upload_public_link(p_token_hash, true)).id is null then
    perform app.fail('NOT_FOUND', 'This upload link doesn''t work any more.');
  end if;
  select u.* into v_up from public.upload_uploaders u
  where u.link_id = v_link.id and u.device_key_hash = p_device_key_hash for update;
  if v_up.id is null then
    perform app.fail('NOT_FOUND', 'This upload link doesn''t work any more.');
  end if;
  update public.upload_uploaders
  -- The files the server knows (any state) plus the ones the page has not started yet.
  set declared_files = least(100000, (select count(*) from public.upload_files f where f.uploader_id = v_up.id)
                                     + p_pending),
      declared_at = now(), hidden_skipped = coalesce(p_hidden_skipped, 0),
      said_done_at = null, last_activity_at = now()
  where id = v_up.id;
end;
$$;
comment on function public.upload_declare(bytea, bytea, integer, integer) is
  'v4.5 walk (F2, F3), service_role only: the upload page says how many of this device''s files '
  'have not reached the server yet (0 to 100,000; VALIDATION otherwise) on an alive link (NOT_FOUND otherwise, also for a '
  'device with no uploader yet): declared_files = the files the server knows plus those, hidden_skipped = '
  'the page''s count of hidden or system files it left out, declared_at set, said_done_at cleared (sending '
  'again), last_activity_at = now. No history row and nobody told. Locks the link, then the uploader.';
revoke all on function public.upload_declare(bytea, bytea, integer, integer) from public, anon, authenticated;
grant execute on function public.upload_declare(bytea, bytea, integer, integer) to service_role;

-- The card, as in upload_links (20261125122607), with declared_files per uploader; an uploader whose
-- declared files are not all known yet is not "Looks finished" (so neither is the card).
create or replace function public.upload_card(p_task_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_caller public.members;
  v_link public.upload_links;
  v_drive public.drive_account;
  v_uploaders jsonb;
  v_files bigint;
  v_bytes bigint;
  v_people bigint;
  v_count bigint;
  v_all_finished boolean;
  v_uploading bigint;
  v_state text;
begin
  v_caller := app.upload_guard(p_task_id);
  select l.* into v_link from public.upload_links l
  where l.task_id = p_task_id
  order by (l.stopped_at is null) desc, l.created_at desc
  limit 1;
  select a.* into v_drive from public.drive_account a where a.org_id = v_caller.org_id;

  with per as (
    select u.id, u.link_id, u.name, u.on_task, u.said_done_at, u.last_activity_at, u.created_at,
           u.declared_files, u.hidden_skipped,
           count(f.id) filter (where f.state = 'done') as files_done,
           -- Uploading = a session, or a start in the last 10 minutes (the rule of plan C4), so a start
           -- the Worker never finished does not keep the card "uploading" for ever.
           -- N2 (walk): a file whose bytes stopped 15 minutes ago (its sender went away) is "not
           -- finished", not "in progress" for ever.
           count(f.id) filter (where f.state = 'uploading'
                                 and (f.session_uri_encrypted is not null
                                      or f.updated_at > now() - interval '10 minutes')
                                 and not (f.session_uri_encrypted is not null
                                          and coalesce(f.last_moved_at, f.session_opened_at)
                                              <= now() - interval '15 minutes')) as files_uploading,
           count(f.id) filter (where f.state = 'uploading' and f.session_uri_encrypted is not null
                                 and coalesce(f.last_moved_at, f.session_opened_at)
                                     <= now() - interval '15 minutes') as files_not_finished,
           count(f.id) filter (where f.state = 'held') as files_held,
           count(f.id) filter (where f.state = 'failed') as files_failed,
           count(f.id) filter (where f.state = 'missing_in_drive') as files_removed,
           coalesce(sum(f.size_bytes) filter (where f.state in ('done', 'missing_in_drive')), 0) as bytes_done,
           coalesce(sum(f.size_bytes), 0) as bytes_total,
           min(coalesce(f.last_moved_at, f.session_opened_at)) filter (
             where f.state = 'uploading' and f.session_uri_encrypted is not null
               and coalesce(f.last_moved_at, f.session_opened_at) <= now() - interval '15 minutes') as stuck_since,
           (count(f.id) > 0
             and bool_and(f.state in ('done', 'missing_in_drive'))
             -- F2: every file the device declared has reached the server.
             and count(f.id) >= coalesce(u.declared_files, 0)
             and greatest(max(greatest(coalesce(f.last_moved_at, f.created_at), coalesce(f.done_at, f.created_at))),
                          u.last_activity_at) <= now() - interval '10 minutes') as looks_finished
    from public.upload_uploaders u
    left join public.upload_files f on f.uploader_id = u.id
    where u.task_id = p_task_id
    group by u.id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id, 'link_id', p.link_id, 'current_link', p.link_id = v_link.id,
           'name', p.name, 'on_task', p.on_task,
           'files_done', p.files_done, 'files_uploading', p.files_uploading, 'files_held', p.files_held,
           'files_failed', p.files_failed, 'files_removed', p.files_removed,
           'declared_files', p.declared_files, 'hidden_skipped', p.hidden_skipped,
           'files_not_finished', p.files_not_finished,
           'bytes_done', p.bytes_done, 'bytes_total', p.bytes_total,
           'last_activity_at', p.last_activity_at, 'said_done_at', p.said_done_at,
           'stuck_since', p.stuck_since, 'looks_finished', coalesce(p.looks_finished, false))
           order by p.last_activity_at desc, p.created_at desc), '[]'::jsonb),
         coalesce(sum(p.files_done + p.files_removed) filter (where p.link_id = v_link.id), 0),
         coalesce(sum(p.bytes_done) filter (where p.link_id = v_link.id), 0),
         count(*) filter (where p.link_id = v_link.id and p.files_done + p.files_removed > 0),
         count(*) filter (where p.link_id = v_link.id),
         coalesce(bool_and(coalesce(p.looks_finished, false)) filter (where p.link_id = v_link.id), false),
         count(*) filter (where p.link_id = v_link.id and p.files_uploading > 0)
    into v_uploaders, v_files, v_bytes, v_people, v_count, v_all_finished, v_uploading
  from per p;

  v_state := case when v_link.id is null then 'none'
                  when v_link.stopped_at is not null then 'stopped'
                  when v_count > 0 and v_all_finished then 'looks_finished'
                  else 'active' end;

  return jsonb_build_object(
    'task_id', p_task_id,
    'state', v_state,
    'drive_state', coalesce(v_drive.state, 'disconnected'),
    'task_folder_id', (select f.drive_folder_id from public.drive_folders f
                       where f.org_id = v_caller.org_id and f.kind = 'task' and f.task_id = p_task_id
                         and f.account_sub = v_drive.google_sub),
    'link', case when v_link.id is null then null else jsonb_build_object(
      'id', v_link.id,
      -- The hash is stored (upload_link_seal): an active link that is not sealed works for nobody, so
      -- the card offers Make a new link.
      'sealed', v_link.token_hash is not null,
      'created_at', v_link.created_at,
      'created_by_name', app.member_name(v_link.created_by),
      'age_days', app.today_ist() - app.to_ist_date(v_link.created_at),
      'renewed_from_id', v_link.renewed_from_id,
      'stopped_at', v_link.stopped_at,
      'stopped_by_name', case when v_link.stopped_by is null then null else app.member_name(v_link.stopped_by) end,
      'stop_reason', v_link.stop_reason,
      'files_received_at', v_link.files_received_at,
      'files_received_by_name', case when v_link.files_received_by is null then null
                                     else app.member_name(v_link.files_received_by) end,
      'paused_until', case when v_link.paused_until > now() then v_link.paused_until end) end,
    'files', v_files,
    'bytes', v_bytes,
    'people', v_people,
    'uploading', v_uploading,
    'uploaders', v_uploaders);
end;
$$;
comment on function public.upload_card(uuid) is
  'v4.5 (WORKFLOWS §5B.3), uploads.manage and the task''s Admin (app.upload_manager): the Uploads card. '
  'state none / active / looks_finished / stopped; the shown link (the active one, else the newest: '
  'sealed, age_days, who made, stopped or closed it and why, a pause still running); drive_state; the task '
  'folder''s Drive id; files, bytes, people and uploading (a session, or a start in the '
  'last 10 minutes) on the shown link; one row per uploader of '
  'the task (current_link marks the shown link''s) with counts per state (uploading, or not_finished '
  'after 15 min with no bytes), declared_files (the page''s own count, walk fix F2), hidden_skipped, bytes, last activity, said_done_at, stuck_since (15 min with no new bytes) '
  'and looks_finished (all received, every declared file known, 10 min quiet). Never a token, hash, '
  'salt, IP, user agent or session address. NOT_FOUND when the caller cannot see the task, FORBIDDEN '
  'when not its Admin, UNAUTHENTICATED with no active member.';
revoke all on function public.upload_card(uuid) from public, anon, authenticated, service_role;
grant execute on function public.upload_card(uuid) to authenticated;

-- F4 (walk): register as in upload_links_public (20261125122610), without the "not on this task"
-- notice (owner, 10 Dec 2026: not sent at all; the kind stays, unused).
create or replace function public.upload_register(
  p_token_hash bytea, p_device_key_hash bytea, p_name text, p_ip inet, p_user_agent text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link public.upload_links;
  v_task public.tasks;
  v_name text := app.upload_clean(p_name);
  v_key text;
  v_up public.upload_uploaders;
  v_match uuid;
  v_folder text;
  v_n integer := 1;
  v_today date := app.today_ist();
  v_alert uuid;
begin
  v_link := app.upload_public_link(p_token_hash, true);
  if v_link.id is null then
    perform app.fail('NOT_FOUND', 'This upload link doesn''t work any more.');
  end if;
  if p_device_key_hash is null or octet_length(p_device_key_hash) <> 32 then
    perform app.fail('VALIDATION', 'A device key is 32 bytes (its sha256).');
  end if;
  if length(v_name) not between 1 and 60 then
    perform app.fail('VALIDATION', 'Type your name (1 to 60 characters).');
  end if;
  v_key := app.upload_fold(v_name);
  if coalesce(v_key, '') = '' then
    -- Only combining marks (or the like): nothing left to match or name a folder by.
    perform app.fail('VALIDATION', 'Type your name (1 to 60 characters).');
  end if;
  -- One link at a time: the cap and the folder names are counted under this lock. Alive again under
  -- the lock (S1): a stop, Done or Cancel that committed while this call waited answers NOT_FOUND.
  perform 1 from public.upload_links l where l.id = v_link.id for update;
  v_link := app.upload_public_link(p_token_hash, true);
  if v_link.id is null then
    perform app.fail('NOT_FOUND', 'This upload link doesn''t work any more.');
  end if;
  select t.* into v_task from public.tasks t where t.id = v_link.task_id;

  -- The same device again: its own row (the browser makes a new device key for "Use another name").
  select u.* into v_up from public.upload_uploaders u
  where u.link_id = v_link.id and u.device_key_hash = p_device_key_hash;
  if v_up.id is not null then
    if v_up.name_key <> v_key then
      perform app.fail('CONFLICT', 'This device already sends under another name.');
    end if;
    update public.upload_uploaders set last_activity_at = now() where id = v_up.id;
    return jsonb_build_object('uploader_id', v_up.id);
  end if;

  -- Plan C3: 20 new names per link in an IST day; the 21st is refused and the task's Admins are told
  -- once. A refusal is an answer, not an error, so the notice commits.
  if (select count(*) from public.upload_uploaders u
      where u.link_id = v_link.id and app.to_ist_date(u.created_at) = v_today) >= 20 then
    insert into public.upload_alerts (org_id, link_id, kind, answers)
    values (v_link.org_id, v_link.id, 'names_capped', v_today::text)
    on conflict do nothing returning id into v_alert;
    if v_alert is not null then
      perform app.notify(app.upload_recipients(v_task.id), 'upload_names_capped',
        format('Too many new names on the %s link', v_task.title),
        'New names are refused until tomorrow. Stop the link if it has spread.',
        '/tasks/' || v_task.id, 'tasks', v_task.id, jsonb_build_object('task_id', v_task.id), null);
    end if;
    return jsonb_build_object('refused', 'rate_limited');
  end if;

  -- A name is a claim (plan B1): it only decides the "not on this task" flag and the folder. The rule
  -- (advisor 19 Nov): a case- and accent-insensitive match of the full or first name of an active
  -- assignee, freelancers included.
  select a.member_id into v_match
  from public.task_assignees a
  join public.members m on m.id = a.member_id and m.status = 'active'
  where a.task_id = v_task.id and a.removed_at is null
    and (app.upload_fold(m.full_name) = v_key or app.upload_fold(split_part(btrim(m.full_name), ' ', 1)) = v_key)
  order by a.is_primary desc, a.assigned_at
  limit 1;

  -- The uploader's Drive folder: the name, or "Sam (2)" when another uploader on this task has it.
  -- A name shaped like a hand-in version folder ("v2", any case; v5.0) is never used as it is, so
  -- an uploader's folder never sits beside a version's: "v2" becomes "v2 (2)".
  v_folder := v_name;
  -- Walk (10 Dec 2026): a name typed with nothing sent holds no folder name ("test" with no files no
  -- longer turns "Test" into "Test (2)"); the exact name is still unique on the task (the key).
  while v_folder ~* '^v[0-9]+$' or exists (select 1 from public.upload_uploaders u
                where u.task_id = v_task.id
                  and (u.folder_name = v_folder
                       or (lower(u.folder_name) = lower(v_folder)
                           and exists (select 1 from public.upload_files f where f.uploader_id = u.id)))) loop
    v_n := v_n + 1;
    v_folder := v_name || ' (' || v_n || ')';
  end loop;

  insert into public.upload_uploaders (org_id, link_id, task_id, name, name_key, on_task, matched_member_id,
    folder_name, device_key_hash, ip, user_agent, device_label, last_activity_at)
  values (v_link.org_id, v_link.id, v_task.id, v_name, v_key, v_match is not null, v_match, v_folder,
    p_device_key_hash, p_ip, left(nullif(btrim(coalesce(p_user_agent, '')), ''), 300),
    app.upload_device_label(p_user_agent), now())
  returning * into v_up;

  insert into public.activity_log (org_id, actor_id, entity, entity_id, action, diff, meta)
  values (v_link.org_id, null, 'upload_uploaders', v_up.id, 'started', '{}'::jsonb,
    jsonb_build_object('task_id', v_task.id, 'uploader_id', v_up.id, 'name', v_up.name, 'on_task', v_up.on_task));

  -- Plan C10's "not on this task" notice is no longer sent (owner, 10 Dec 2026): most uploaders are
  -- outside freelancers, never on the task. on_task stays on the row, for the sheet only.
  -- Only the id: whether the name matched someone on the task is the studio's, never the uploader's.
  return jsonb_build_object('uploader_id', v_up.id);
end;
$$;
comment on function public.upload_register(bytea, bytea, text, inet, text) is
  'v4.5 (plan B1-B3, C3, C10), service_role only: the uploader gives a name on an alive link (NOT_FOUND '
  'otherwise). The name is cleaned (1-60, VALIDATION) and matched to the task''s active assignees (full '
  'or first name, case and accents ignored: on_task, matched_member_id; a name with nothing left once '
  'folded is VALIDATION); the folder is the name or '
  '"Name (2)". The same device again returns its row (CONFLICT under another name). The 21st new name on '
  'the link in an IST day answers {refused: rate_limited} and tells the task''s Admins once '
  '(upload_names_capped). No "not on this task" notice (owner, 10 Dec 2026). History ''started'' (name, '
  'on_task; no IP). Returns '
  '{uploader_id}. The link is checked alive again under its lock.';
revoke all on function public.upload_register(bytea, bytea, text, inet, text) from public, anon, authenticated;
grant execute on function public.upload_register(bytea, bytea, text, inet, text) to service_role;

-- C5 (walk): upload_file_start_v2 as in upload_review_fixes (20261125203748), with 3,000 an hour and
-- 10,000 a day per link (owner, 10 Dec 2026). Nothing else changes.
create or replace function public.upload_file_start_v2(
  p_token_hash bytea, p_device_key_hash bytea, p_name text, p_relative_path text, p_size_bytes bigint,
  p_mime_hint text, p_ip inet, p_user_agent text, p_space_step bigint, p_space_reserve bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link public.upload_links;
  v_task public.tasks;
  v_up public.upload_uploaders;
  v_file public.upload_files;
  v_drive public.drive_account;
  v_name text := app.upload_clean(replace(replace(coalesce(p_name, ''), '/', ''), '\', ''));
  v_path text;
  v_mime text := nullif(left(app.upload_clean(p_mime_hint), 100), '');
  v_ua text := left(nullif(btrim(coalesce(p_user_agent, '')), ''), 300);
  v_to_come bigint;
  v_alert uuid;
  v_folders jsonb := '[]'::jsonb;
  v_parts text[];
  v_prefix text := '';
  i integer;
  -- The space guard's step and reserve (S7): the decided 10 GB / 10 GB unless the caller passes a
  -- test override (staging only; the Worker's env). A step is at least 1 GB, a reserve at least 0.
  v_step numeric := greatest(coalesce(p_space_step, 10000000000), 1000000000);
  v_reserve numeric := greatest(coalesce(p_space_reserve, 10000000000), 0);
begin
  v_link := app.upload_public_link(p_token_hash, true);
  if v_link.id is null then
    perform app.fail('NOT_FOUND', 'This upload link doesn''t work any more.');
  end if;
  select u.* into v_up from public.upload_uploaders u
  where u.link_id = v_link.id and u.device_key_hash = p_device_key_hash and p_device_key_hash is not null;
  if v_up.id is null then
    perform app.fail('NOT_FOUND', 'Give your name first.');
  end if;
  if length(v_name) not between 1 and 255 then
    perform app.fail('VALIDATION', 'A file name needs 1 to 255 characters.');
  end if;
  v_path := app.upload_clean_path(p_relative_path);
  if p_size_bytes is null or p_size_bytes < 0 or p_size_bytes > 5000000000000 then
    perform app.fail('VALIDATION', 'A file''s size is 0 bytes to 5 TB.');
  end if;
  -- The per-link limits are counted under the link's lock, and the link is alive again under it (S1):
  -- a stop, Done or Cancel that committed while this call waited answers NOT_FOUND.
  perform 1 from public.upload_links l where l.id = v_link.id for update;
  v_link := app.upload_public_link(p_token_hash, true);
  if v_link.id is null then
    perform app.fail('NOT_FOUND', 'This upload link doesn''t work any more.');
  end if;
  select t.* into v_task from public.tasks t where t.id = v_link.task_id;

  -- "Already sent" (plan B4): this uploader's own received file with the same folder, name and size.
  if exists (select 1 from public.upload_files f
             where f.uploader_id = v_up.id and f.state = 'done' and f.relative_path = v_path
               and f.name = v_name and f.size_bytes = p_size_bytes) then
    return jsonb_build_object('result', 'already_sent');
  end if;
  -- The same file asked for again: a held, uploading or failed row of this uploader.
  select f.* into v_file from public.upload_files f
  where f.uploader_id = v_up.id and f.state in ('held', 'uploading', 'failed') and f.relative_path = v_path
    and f.name = v_name and f.size_bytes = p_size_bytes
  order by f.created_at desc limit 1
  for update;
  -- That row may have been received while this start waited for its lock (its done report
  -- committed first; the walk's journey test): already sent, never a second copy in Drive. Checked
  -- again now, as this statement sees what committed meanwhile.
  if v_file.id is null and exists (
       select 1 from public.upload_files f
       where f.uploader_id = v_up.id and f.state = 'done' and f.relative_path = v_path
         and f.name = v_name and f.size_bytes = p_size_bytes) then
    return jsonb_build_object('result', 'already_sent');
  end if;

  select a.* into v_drive from public.drive_account a where a.org_id = v_link.org_id;
  if v_drive.state is distinct from 'connected' then
    return jsonb_build_object('result', 'wait', 'seconds', 300, 'reason', 'drive_unavailable');
  end if;
  if v_link.paused_until > now() then
    return jsonb_build_object('result', 'wait', 'reason', 'daily_limit',
      'seconds', greatest(ceil(extract(epoch from v_link.paused_until - now()))::integer, 1));
  end if;

  if v_file.id is not null and v_file.session_uri_encrypted is not null
     and (v_file.state = 'uploading' or v_file.state = 'failed') then
    -- A retry on the same session while it lasts: back to uploading, nothing else counted again.
    if v_file.state = 'failed' then
      update public.upload_files set state = 'uploading', failed_reason = null where id = v_file.id
      returning * into v_file;
    end if;
  else
    -- Plan C4: at most 12 files uploading per uploader (owner, 10 Dec 2026, "speed can't be
    -- compromised": the page opens up to 10 small files at once; was 6). A start the Worker never
    -- finished stops counting after 10 minutes.
    if (select count(*) from public.upload_files f
        where f.uploader_id = v_up.id and f.state = 'uploading' and f.id is distinct from v_file.id
          and (f.session_uri_encrypted is not null or f.updated_at > now() - interval '10 minutes')) >= 12 then
      return jsonb_build_object('result', 'wait', 'seconds', 30, 'reason', 'busy');
    end if;
    -- Plan C5: 3,000 new files an hour and 10,000 an IST day per link (owner, 10 Dec 2026; was 600 / 5,000).
    if v_file.id is null and (
         (select count(*) from public.upload_files f
          where f.link_id = v_link.id and f.created_at > now() - interval '1 hour') >= 3000
      or (select count(*) from public.upload_files f
          where f.link_id = v_link.id and app.to_ist_date(f.created_at) = app.today_ist()) >= 10000) then
      return jsonb_build_object('result', 'wait', 'seconds', 60, 'reason', 'too_many');
    end if;
    -- The space guard (Q11, plan C8): free space (rounded down to 10 GB) less a 10 GB reserve and the
    -- bytes still to come on open sessions. With no quota reading yet, nothing is held.
    if v_drive.quota_total_bytes is not null and v_drive.quota_used_bytes is not null then
      -- Only files that are really on their way: moved (or started) in the last 15 minutes, on a live
      -- link. A stalled file, or one on a stopped link, never holds anyone else's start (one declared
      -- giant that stalls cannot freeze the organisation's uploads).
      select coalesce(sum(greatest(f.size_bytes - f.bytes_at_google, 0)), 0) into v_to_come
      from public.upload_files f
      join public.upload_links l on l.id = f.link_id and l.stopped_at is null
      join public.tasks t on t.id = l.task_id and t.state in ('todo', 'in_progress', 'changes_requested')
                         and t.archived_at is null
      where f.org_id = v_link.org_id and f.state = 'uploading' and f.id is distinct from v_file.id
        and coalesce(f.last_moved_at, f.session_opened_at, f.updated_at) > now() - interval '15 minutes';
      -- C8 (security review pass 2, advisor 25 Nov 2026): the quota is a reading (refreshed by the
      -- Worker when older than 5 minutes), so what Google took since it was read counts too, or
      -- parallel starts within those minutes could overshoot: files received since the reading,
      -- and what files opened since already hold (their rest is in v_to_come above).
      select v_to_come + coalesce(sum(case when f.state in ('done', 'missing_in_drive') then f.size_bytes
                                           else f.bytes_at_google end), 0)
        into v_to_come
      from public.upload_files f
      where f.org_id = v_link.org_id and f.id is distinct from v_file.id
        and ((f.state in ('done', 'missing_in_drive')
              and f.done_at > coalesce(v_drive.quota_checked_at, '-infinity'::timestamptz))
          or (f.state = 'uploading'
              and f.session_opened_at > coalesce(v_drive.quota_checked_at, '-infinity'::timestamptz)));
      -- S7: the free space counts in whole 10 GB steps, so a held answer tells the uploader at most,
      -- coarsely, whether there is room (an accepted leftover risk, plan §8).
      if p_size_bytes > floor((v_drive.quota_total_bytes - v_drive.quota_used_bytes)::numeric / v_step) * v_step
                        - v_reserve - v_to_come then
        if v_file.id is null then
          insert into public.upload_files (org_id, uploader_id, link_id, task_id, name, relative_path, size_bytes,
            mime_hint, state, account_sub, ip, user_agent)
          values (v_link.org_id, v_up.id, v_link.id, v_task.id, v_name, v_path, p_size_bytes, v_mime, 'held',
            v_drive.google_sub, p_ip, v_ua)
          returning * into v_file;
        else
          update public.upload_files
          set state = 'held', failed_reason = null, session_uri_encrypted = null, session_opened_at = null,
              account_sub = v_drive.google_sub
          where id = v_file.id returning * into v_file;
        end if;
        insert into public.upload_alerts (org_id, link_id, file_id, kind, answers)
        values (v_link.org_id, v_link.id, v_file.id, 'space_held', app.today_ist()::text)
        on conflict do nothing returning id into v_alert;
        -- upload_alerts' key leaves file_id out: once per link per IST day.
        if v_alert is not null then
          perform app.notify(array[app.org_owner_id(v_link.org_id)], 'upload_space_held',
            'Studio Drive too full for an upload',
            format('A %s file for %s is waiting for space', app.upload_size_text(p_size_bytes), v_task.title),
            '/tasks/' || v_task.id, 'tasks', v_task.id, jsonb_build_object('task_id', v_task.id), null);
        end if;
        update public.upload_uploaders set last_activity_at = now() where id = v_up.id;
        return jsonb_build_object('result', 'held', 'file_id', v_file.id);
      end if;
    end if;
    if v_file.id is null then
      insert into public.upload_files (org_id, uploader_id, link_id, task_id, name, relative_path, size_bytes,
        mime_hint, state, account_sub, ip, user_agent)
      values (v_link.org_id, v_up.id, v_link.id, v_task.id, v_name, v_path, p_size_bytes, v_mime, 'uploading',
        v_drive.google_sub, p_ip, v_ua)
      returning * into v_file;
    else
      update public.upload_files
      set state = 'uploading', failed_reason = null, account_sub = v_drive.google_sub, mime_hint = v_mime,
          ip = p_ip, user_agent = v_ua
      where id = v_file.id returning * into v_file;
    end if;
  end if;
  update public.upload_uploaders set last_activity_at = now() where id = v_up.id;

  -- The folder steps under the task folder: the uploader's own folder, then each level of the path,
  -- with the Drive id already cached for this account (null: the Worker makes it, upload_folder_put).
  v_parts := case when v_path = '' then '{}'::text[] else string_to_array(v_path, '/') end;
  v_folders := jsonb_build_array(jsonb_build_object('relative_path', '', 'name', v_up.folder_name,
    'drive_folder_id', (select d.drive_folder_id from public.upload_folders d
                        where d.uploader_id = v_up.id and d.account_sub = v_drive.google_sub and d.relative_path = '')));
  for i in 1 .. coalesce(cardinality(v_parts), 0) loop
    v_prefix := case when i = 1 then v_parts[1] else v_prefix || '/' || v_parts[i] end;
    v_folders := v_folders || jsonb_build_object('relative_path', v_prefix, 'name', v_parts[i],
      'drive_folder_id', (select d.drive_folder_id from public.upload_folders d
                          where d.uploader_id = v_up.id and d.account_sub = v_drive.google_sub
                            and d.relative_path = v_prefix));
  end loop;

  -- Worker only: never sent to the browser. task_id, client_id, task_title, the folder ids,
  -- folder names, account_sub and uploader_id are for the Worker to open the session; the browser
  -- gets only the session address (plan E1-E2).
  return jsonb_build_object(
    'result', 'start',
    'file_id', v_file.id,
    'name', v_file.name,
    'size_bytes', v_file.size_bytes,
    'mime_hint', v_file.mime_hint,
    'session_uri_encrypted', v_file.session_uri_encrypted,
    'account_sub', v_drive.google_sub,
    'task_id', v_task.id,
    'task_title', v_task.title,
    'client_id', v_task.client_id,
    'task_folder_id', (select d.drive_folder_id from public.drive_folders d
                       where d.org_id = v_link.org_id and d.account_sub = v_drive.google_sub
                         and d.kind = 'task' and d.task_id = v_task.id),
    'uploader_id', v_up.id,
    'folders', v_folders);
end;
$$;
comment on function public.upload_file_start_v2(bytea, bytea, text, text, bigint, text, inet, text, bigint, bigint) is
  'v4.5, service_role only: upload_file_start (see its comment) with the space guard''s step and reserve '
  'as parameters (S7): null is the decided 10 GB / 10 GB; a step is at least 1 GB, a reserve at least 0. '
  'Production''s Worker passes the decided values; staging may pass a test override (a free 15 GB test '
  'Drive can never take a file under 10 GB / 10 GB). Per link: 3,000 new files an hour and 10,000 an IST '
  'day (owner, 10 Dec 2026).';
revoke all on function public.upload_file_start_v2(bytea, bytea, text, text, bigint, text, inet, text, bigint, bigint)
  from public, anon, authenticated;
grant execute on function public.upload_file_start_v2(bytea, bytea, text, text, bigint, text, inet, text, bigint, bigint)
  to service_role;

-- Duplicate Drive folders (walk, 10 Dec 2026): parallel starts each found no folder, each made one
-- in Google, and the cache kept only the first, so files went into copies. Now one maker per folder:
-- a claim keyed by (account, key) is taken BEFORE Google is asked; the others wait for its id. The
-- key names the folder's place, never a person: "task:<kind>:<client>:<month>:<task>" for the
-- MaxOff/Clients/…/task levels (v4.0's drive_folders), "sub:<parent drive id>:<path>" for an
-- uploader's folders (v4.5's upload_folders). Rows are kept (made, with the folder's id).
create table public.drive_folder_claims (
  org_id uuid not null references public.organizations (id),
  account_sub text not null,
  claim_key text not null check (length(claim_key) between 1 and 1200),
  state text not null check (state in ('making', 'made')),
  drive_folder_id text,
  claimed_at timestamptz not null default now(),
  made_at timestamptz,
  primary key (account_sub, claim_key),
  check ((state = 'made') = (drive_folder_id is not null))
);
comment on table public.drive_folder_claims is
  'v4.5 walk (10 Dec 2026): one maker per Drive folder. A run claims (account, key) before creating the '
  'folder in Google; another run on the same key waits and reuses its id. A claim left making for 60 s '
  '(a Worker that died) may be taken over. Service role only (drive_folder_claim, drive_folder_claim_done).';
create index drive_folder_claims_org_idx on public.drive_folder_claims (org_id);
alter table public.drive_folder_claims enable row level security;
revoke all on public.drive_folder_claims from public, anon, authenticated;

create function public.drive_folder_claim(p_org uuid, p_account_sub text, p_key text, p_now timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claim public.drive_folder_claims;
begin
  if p_org is null or p_account_sub is null or p_key is null or length(p_key) not between 1 and 1200
     or p_now is null then
    perform app.fail('VALIDATION', 'A folder claim needs its organisation, account, key and time.');
  end if;
  insert into public.drive_folder_claims (org_id, account_sub, claim_key, state, claimed_at)
  values (p_org, p_account_sub, p_key, 'making', p_now)
  on conflict (account_sub, claim_key) do nothing
  returning * into v_claim;
  if v_claim.claim_key is not null then
    return jsonb_build_object('state', 'yours');
  end if;
  select c.* into v_claim from public.drive_folder_claims c
  where c.account_sub = p_account_sub and c.claim_key = p_key for update;
  if v_claim.org_id <> p_org then
    perform app.fail('FORBIDDEN', 'This folder belongs to another organisation.');
  end if;
  if v_claim.state = 'made' then
    return jsonb_build_object('state', 'made', 'drive_folder_id', v_claim.drive_folder_id);
  end if;
  -- A maker silent for 60 s is taken to have died: this run makes the folder instead.
  if v_claim.claimed_at <= p_now - interval '60 seconds' then
    update public.drive_folder_claims set claimed_at = p_now
    where account_sub = p_account_sub and claim_key = p_key;
    return jsonb_build_object('state', 'yours');
  end if;
  return jsonb_build_object('state', 'wait');
end;
$$;
comment on function public.drive_folder_claim(uuid, text, text, timestamptz) is
  'v4.5 walk, service_role only: {state: yours} (create the folder, then drive_folder_claim_done), '
  '{state: made, drive_folder_id} (reuse it) or {state: wait} (another run is making it; ask again). '
  'A making claim older than 60 s is taken over. FORBIDDEN for another organisation''s key.';
revoke all on function public.drive_folder_claim(uuid, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.drive_folder_claim(uuid, text, text, timestamptz) to service_role;

create function public.drive_folder_claim_done(p_org uuid, p_account_sub text, p_key text,
  p_drive_folder_id text, p_now timestamptz)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claim public.drive_folder_claims;
begin
  if p_drive_folder_id is null or length(p_drive_folder_id) not between 1 and 200 then
    perform app.fail('VALIDATION', 'A made folder needs its Drive id.');
  end if;
  select c.* into v_claim from public.drive_folder_claims c
  where c.account_sub = p_account_sub and c.claim_key = p_key for update;
  if v_claim.claim_key is null or v_claim.org_id <> p_org then
    perform app.fail('NOT_FOUND', 'No such folder claim.');
  end if;
  -- The first folder made wins: a slow maker that was taken over keeps the winner's id.
  if v_claim.state = 'made' then
    return v_claim.drive_folder_id;
  end if;
  update public.drive_folder_claims
  set state = 'made', drive_folder_id = p_drive_folder_id, made_at = p_now
  where account_sub = p_account_sub and claim_key = p_key;
  return p_drive_folder_id;
end;
$$;
comment on function public.drive_folder_claim_done(uuid, text, text, text, timestamptz) is
  'v4.5 walk, service_role only: records the folder a claim made; returns the id kept (the first one '
  'made, if another run already finished the claim). NOT_FOUND for no claim or another organisation''s.';
revoke all on function public.drive_folder_claim_done(uuid, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.drive_folder_claim_done(uuid, text, text, text, timestamptz) to service_role;


-- Owner, 10 Dec 2026 ("speed can't be compromised"): every public call per network, 6,000 a minute
-- (was 1,200), a flood guard two or three heavy uploaders on one network never meet; the page
-- itself waits only after this answers. Unchanged apart from that number; the grants
-- carry over with create or replace.
create or replace function public.upload_rate_hit(p_bucket text, p_key_hash bytea, p_at timestamptz)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_blocked timestamptz;
  v_window timestamptz := date_trunc('minute', p_at);
  v_hits integer;
begin
  if p_bucket is null or p_bucket not in ('bad_link', 'open', 'call') or p_key_hash is null
     or octet_length(p_key_hash) <> 32 or p_at is null then
    perform app.fail('VALIDATION', 'A rate hit needs its bucket, a 32-byte key hash and its time.');
  end if;
  select max(h.blocked_until) into v_blocked from public.upload_rate_hits h
  where h.bucket = p_bucket and h.key_hash = p_key_hash and h.blocked_until > p_at;
  if v_blocked is not null then
    return v_blocked;
  end if;
  insert into public.upload_rate_hits as h (bucket, key_hash, window_start, hits)
  values (p_bucket, p_key_hash, v_window, 1)
  on conflict (bucket, key_hash, window_start) do update set hits = h.hits + 1
  returning h.hits into v_hits;
  if v_hits > (case p_bucket when 'bad_link' then 10 when 'call' then 6000 else 60 end) then
    v_blocked := case p_bucket when 'bad_link' then p_at + interval '15 minutes' else v_window + interval '1 minute' end;
    update public.upload_rate_hits h set blocked_until = v_blocked
    where h.bucket = p_bucket and h.key_hash = p_key_hash and h.window_start = v_window;
    return v_blocked;
  end if;
  return null;
end;
$$;


-- 99. Staging convergence (walk, 10 Dec 2026) -----------------------------------------------------------
-- Staging received 20261125122607_upload_links and 20261125122610_upload_links_public in an early form
-- (before the 25 Nov review fixes: staging-migrations runs 45621941580 and 45633370962 found
-- app.upload_manager already there), and both were later marked applied, so staging still runs some
-- of the old bodies. One sign of it: upload_drive_check_claim gained p_uploader_id at the second review
-- and the sheet's Drive check answered 500 on staging only. This section re-creates every function
-- those two migrations define, with its current body and grants (each body is exactly what a fresh
-- database holds after every migration up to this one), plus the two table rules they changed, so
-- staging and production run the same thing. On a database built from the files it changes nothing.
-- The old two-argument upload_drive_check_claim(uuid[], timestamptz), if a database has it, is left
-- as it is (service_role only; nothing calls it).
alter table public.upload_uploaders drop constraint if exists upload_uploaders_name_key_check;
alter table public.upload_uploaders add constraint upload_uploaders_name_key_check
  check (length(name_key) between 1 and 240);

alter policy activity_log_select_uploads on public.activity_log
  using (org_id = (select m.org_id from app.current_member() m)
         and case when entity in ('upload_links', 'upload_uploaders', 'upload_files')
                  then app.has_permission('uploads.manage') and app.upload_manager((meta ->> 'task_id')::uuid)
                  else false end);

CREATE OR REPLACE FUNCTION public.task_cancel(task_id uuid, reason text)
 RETURNS task_state
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_caller uuid;
  v_org uuid;
  v_task public.tasks;
  v_reason text := app.clean_reason(task_cancel.reason);
begin
  select m.id, m.org_id into v_caller, v_org from app.current_member() m;
  if v_caller is null then
    perform app.fail('UNAUTHENTICATED', 'Your account is not active.');
  end if;
  if v_reason is null then
    perform app.fail('REASON_REQUIRED', 'Say why the task is cancelled.');
  end if;
  v_task := app.task_lock(task_cancel.task_id, v_org);
  -- The key and the scope (PERMISSIONS §1/§3): tasks.create, and the creator / approver / Owner.
  if not app.has_permission('tasks.create') or not app.task_manager(v_task.id) then
    perform app.fail('FORBIDDEN', 'Only the task''s creator, its approving Admin or the Owner cancels it.');
  end if;
  if v_task.state = 'cancelled' then
    perform app.fail('INVALID_STATE', 'This task is already cancelled.');
  end if;
  if v_task.state = 'completed' then
    perform app.fail('INVALID_STATE', 'A completed task is reopened, not cancelled.');
  end if;

  perform set_config('app.audit_override', jsonb_build_object(
    'action', 'cancelled',
    'meta', jsonb_build_object('reason', v_reason, 'from_state', v_task.state))::text, true);
  update public.tasks
  set state = 'cancelled', cancelled_at = now(), cancelled_reason = v_reason
  where id = v_task.id;
  -- WORKFLOWS §9 "Task cancelled": the assignees (+ creator) (5.1).
  perform app.notify(app.task_people(v_task.id, true), 'task_cancelled',
    'Cancelled: ' || v_task.title, v_reason,
    '/tasks/' || v_task.id, 'tasks', v_task.id, jsonb_build_object('task_id', v_task.id));
  -- v4.5 (WORKFLOWS §3.1, §5B.1): Cancel stops the task's upload link in the same transaction.
  perform app.upload_stop_link(v_task.id, 'task_cancelled', v_caller);
  return 'cancelled';
end;
$function$
;
revoke all on function task_cancel(uuid,text) from public, anon, authenticated;
grant execute on function task_cancel(uuid,text) to authenticated;
grant execute on function task_cancel(uuid,text) to service_role;
CREATE OR REPLACE FUNCTION public.task_submit_done(task_id uuid, note text DEFAULT NULL::text, late_reason text DEFAULT NULL::text, on_behalf_of uuid DEFAULT NULL::uuid)
 RETURNS task_state
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor uuid;
  v_subject uuid;
  v_org uuid;
  v_task public.tasks;
  v_row public.task_assignees;
  v_note text := nullif(btrim(coalesce(task_submit_done.note, '')), '');
  v_late boolean;
  v_late_reason text := app.clean_reason(task_submit_done.late_reason);
  v_version integer;
  v_submission uuid;
  v_state public.task_state;
  v_step public.admin_step;
  v_meta jsonb;
begin
  select a.actor_id, a.subject_id, a.org_id into v_actor, v_subject, v_org
  from app.task_actor(task_submit_done.task_id, task_submit_done.on_behalf_of) a;
  v_task := app.task_lock(task_submit_done.task_id, v_org);
  if v_subject <> v_task.primary_owner_id then
    perform app.fail('FORBIDDEN', 'Only the primary owner marks a task Done.');
  end if;
  if v_task.state in ('submitted', 'admin_approved') then
    perform app.fail('INVALID_STATE', 'Already submitted: the task is waiting for its review.');
  end if;
  if v_task.state = 'completed' then
    perform app.fail('INVALID_STATE', 'This task is complete.');
  end if;
  if v_task.state = 'cancelled' then
    perform app.fail('INVALID_STATE', 'This task was cancelled.');
  end if;
  if v_note is not null and length(v_note) > 5000 then
    perform app.fail('VALIDATION', 'Keep the note under 5000 characters.');
  end if;
  v_late := now() > v_task.due_at;
  if v_late and v_late_reason is null then
    perform app.fail('REASON_REQUIRED', 'The deadline has passed: say why the task is late.');
  end if;

  -- Done does not wait for acknowledgements: the primary owner's is recorded now if missing.
  select ta.* into v_row from public.task_assignees ta
  where ta.task_id = v_task.id and ta.member_id = v_subject for update;
  if v_row.acknowledged_at is null then
    perform set_config('app.audit_override', jsonb_build_object(
      'action', 'acknowledged',
      'on_behalf_of', task_submit_done.on_behalf_of,
      'meta', jsonb_build_object('member_id', v_subject, 'implied', true))::text, true);
    update public.task_assignees set acknowledged_at = now(), acknowledged_by = v_actor
    where task_assignees.task_id = v_task.id and member_id = v_subject;
  end if;

  -- The hand-in: one version per Done or resubmit (WORKFLOWS §3.3).
  select coalesce(max(s.version), 0) + 1 into v_version from public.task_submissions s where s.task_id = v_task.id;
  perform set_config('app.audit_override', jsonb_build_object(
    'action', 'submission_added',
    'on_behalf_of', task_submit_done.on_behalf_of,
    'meta', jsonb_build_object('version', v_version))::text, true);
  insert into public.task_submissions (task_id, version, note, submitted_by, on_behalf_of)
  values (v_task.id, v_version, v_note, v_actor, task_submit_done.on_behalf_of)
  returning id into v_submission;

  -- 6b.2 (owner 2026-10-07): a task whose primary owner is the Owner completes on Done. Final
  -- completion is always the Owner's, and here the Owner did the work: no Admin check, no review
  -- row (nobody reviewed it). The audit entry is "completed", meta.step owner_done.
  if v_task.primary_owner_id = app.org_owner_id(v_org) then
    v_step := case when v_task.approving_admin_id is null then 'none' else 'skipped' end;
    perform set_config('app.audit_override', jsonb_build_object(
      'action', 'completed',
      'meta', jsonb_build_object('step', 'owner_done', 'version', v_version, 'late', v_late,
                                 'submission_id', v_submission))::text, true);
    update public.tasks
    set state = 'completed', admin_step = v_step, submitted_at = now(), submitted_by = v_actor,
        submitted_on_behalf_of = null,
        late_reason = case when v_late then v_late_reason else tasks.late_reason end,
        admin_approved_at = null, completed_at = now()
    where id = v_task.id;
    -- WORKFLOWS §9 "Task completed": the assignees and the creator; never the actor (the Owner).
    perform app.notify(app.task_people(v_task.id, true), 'task_completed',
      'Completed: ' || v_task.title,
      format('%s marked it done%s', app.member_name(v_subject), case when v_late then ' (late)' else '' end),
      '/tasks/' || v_task.id, 'tasks', v_task.id,
      jsonb_build_object('task_id', v_task.id, 'version', v_version), v_actor);
    -- v4.5 (WORKFLOWS §3.1, §5B.1): Done stops the task's upload link in the same transaction.
    perform app.upload_stop_link(v_task.id, 'task_done', v_actor);
    return 'completed'::public.task_state;
  end if;

  -- The route (PRODUCT §4.6): the Admin step is required, none (no approver) or skipped (the
  -- approver is on the task: an assignee, or the coordinator of a freelancer on it, decision 34;
  -- the reason lives only in the activity log).
  if v_task.approving_admin_id is null then
    v_state := 'admin_approved'; v_step := 'none';
    v_meta := jsonb_build_object('version', v_version, 'late', v_late, 'admin_step', 'none');
  elsif app.task_approver_on_task(v_task.id, v_task.approving_admin_id) then
    v_state := 'admin_approved'; v_step := 'skipped';
    v_meta := jsonb_build_object('version', v_version, 'late', v_late, 'admin_step', 'skipped',
      'reason', case when app.is_task_assignee(v_task.id, v_task.approving_admin_id)
                     then 'approver_is_assignee' else 'approver_is_coordinator' end);
  else
    v_state := 'submitted'; v_step := 'required';
    v_meta := jsonb_build_object('version', v_version, 'late', v_late, 'admin_step', 'required');
  end if;

  perform set_config('app.audit_override', jsonb_build_object(
    'action', 'submitted', 'on_behalf_of', task_submit_done.on_behalf_of, 'meta', v_meta)::text, true);
  update public.tasks
  set state = v_state, admin_step = v_step, submitted_at = now(), submitted_by = v_actor,
      submitted_on_behalf_of = task_submit_done.on_behalf_of,
      late_reason = case when v_late then v_late_reason else tasks.late_reason end,
      admin_approved_at = null
  where id = v_task.id;

  -- WORKFLOWS §9 "Task submitted (Done)": the approving Admin, or the Owner when there is no
  -- Admin step (5.1).
  perform app.notify(
    array[case when v_state = 'submitted' then v_task.approving_admin_id else app.org_owner_id(v_org) end],
    'task_submitted', 'Done: ' || v_task.title,
    format('%s marked it Done%s', app.member_name(v_subject), case when v_late then ' (late)' else '' end),
    '/tasks/' || v_task.id, 'tasks', v_task.id,
    jsonb_build_object('task_id', v_task.id, 'version', v_version), v_actor);
  -- v4.5 (WORKFLOWS §3.1, §5B.1): Done stops the task's upload link in the same transaction.
  perform app.upload_stop_link(v_task.id, 'task_done', v_actor);
  return v_state;
end;
$function$
;
revoke all on function task_submit_done(uuid,text,text,uuid) from public, anon, authenticated;
grant execute on function task_submit_done(uuid,text,text,uuid) to authenticated;
grant execute on function task_submit_done(uuid,text,text,uuid) to service_role;
CREATE OR REPLACE FUNCTION public.upload_card(p_task_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_caller public.members;
  v_link public.upload_links;
  v_drive public.drive_account;
  v_uploaders jsonb;
  v_files bigint;
  v_bytes bigint;
  v_people bigint;
  v_count bigint;
  v_all_finished boolean;
  v_uploading bigint;
  v_state text;
begin
  v_caller := app.upload_guard(p_task_id);
  select l.* into v_link from public.upload_links l
  where l.task_id = p_task_id
  order by (l.stopped_at is null) desc, l.created_at desc
  limit 1;
  select a.* into v_drive from public.drive_account a where a.org_id = v_caller.org_id;

  with per as (
    select u.id, u.link_id, u.name, u.on_task, u.said_done_at, u.last_activity_at, u.created_at,
           u.declared_files, u.hidden_skipped,
           count(f.id) filter (where f.state = 'done') as files_done,
           -- Uploading = a session, or a start in the last 10 minutes (the rule of plan C4), so a start
           -- the Worker never finished does not keep the card "uploading" for ever.
           -- N2 (walk): a file whose bytes stopped 15 minutes ago (its sender went away) is "not
           -- finished", not "in progress" for ever.
           count(f.id) filter (where f.state = 'uploading'
                                 and (f.session_uri_encrypted is not null
                                      or f.updated_at > now() - interval '10 minutes')
                                 and not (f.session_uri_encrypted is not null
                                          and coalesce(f.last_moved_at, f.session_opened_at)
                                              <= now() - interval '15 minutes')) as files_uploading,
           count(f.id) filter (where f.state = 'uploading' and f.session_uri_encrypted is not null
                                 and coalesce(f.last_moved_at, f.session_opened_at)
                                     <= now() - interval '15 minutes') as files_not_finished,
           count(f.id) filter (where f.state = 'held') as files_held,
           count(f.id) filter (where f.state = 'failed') as files_failed,
           count(f.id) filter (where f.state = 'missing_in_drive') as files_removed,
           coalesce(sum(f.size_bytes) filter (where f.state in ('done', 'missing_in_drive')), 0) as bytes_done,
           coalesce(sum(f.size_bytes), 0) as bytes_total,
           min(coalesce(f.last_moved_at, f.session_opened_at)) filter (
             where f.state = 'uploading' and f.session_uri_encrypted is not null
               and coalesce(f.last_moved_at, f.session_opened_at) <= now() - interval '15 minutes') as stuck_since,
           (count(f.id) > 0
             and bool_and(f.state in ('done', 'missing_in_drive'))
             -- F2: every file the device declared has reached the server.
             and count(f.id) >= coalesce(u.declared_files, 0)
             and greatest(max(greatest(coalesce(f.last_moved_at, f.created_at), coalesce(f.done_at, f.created_at))),
                          u.last_activity_at) <= now() - interval '10 minutes') as looks_finished
    from public.upload_uploaders u
    left join public.upload_files f on f.uploader_id = u.id
    where u.task_id = p_task_id
    group by u.id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id, 'link_id', p.link_id, 'current_link', p.link_id = v_link.id,
           'name', p.name, 'on_task', p.on_task,
           'files_done', p.files_done, 'files_uploading', p.files_uploading, 'files_held', p.files_held,
           'files_failed', p.files_failed, 'files_removed', p.files_removed,
           'declared_files', p.declared_files, 'hidden_skipped', p.hidden_skipped,
           'files_not_finished', p.files_not_finished,
           'bytes_done', p.bytes_done, 'bytes_total', p.bytes_total,
           'last_activity_at', p.last_activity_at, 'said_done_at', p.said_done_at,
           'stuck_since', p.stuck_since, 'looks_finished', coalesce(p.looks_finished, false))
           order by p.last_activity_at desc, p.created_at desc), '[]'::jsonb),
         coalesce(sum(p.files_done + p.files_removed) filter (where p.link_id = v_link.id), 0),
         coalesce(sum(p.bytes_done) filter (where p.link_id = v_link.id), 0),
         count(*) filter (where p.link_id = v_link.id and p.files_done + p.files_removed > 0),
         count(*) filter (where p.link_id = v_link.id),
         coalesce(bool_and(coalesce(p.looks_finished, false)) filter (where p.link_id = v_link.id), false),
         count(*) filter (where p.link_id = v_link.id and p.files_uploading > 0)
    into v_uploaders, v_files, v_bytes, v_people, v_count, v_all_finished, v_uploading
  from per p;

  v_state := case when v_link.id is null then 'none'
                  when v_link.stopped_at is not null then 'stopped'
                  when v_count > 0 and v_all_finished then 'looks_finished'
                  else 'active' end;

  return jsonb_build_object(
    'task_id', p_task_id,
    'state', v_state,
    'drive_state', coalesce(v_drive.state, 'disconnected'),
    'task_folder_id', (select f.drive_folder_id from public.drive_folders f
                       where f.org_id = v_caller.org_id and f.kind = 'task' and f.task_id = p_task_id
                         and f.account_sub = v_drive.google_sub),
    'link', case when v_link.id is null then null else jsonb_build_object(
      'id', v_link.id,
      -- The hash is stored (upload_link_seal): an active link that is not sealed works for nobody, so
      -- the card offers Make a new link.
      'sealed', v_link.token_hash is not null,
      'created_at', v_link.created_at,
      'created_by_name', app.member_name(v_link.created_by),
      'age_days', app.today_ist() - app.to_ist_date(v_link.created_at),
      'renewed_from_id', v_link.renewed_from_id,
      'stopped_at', v_link.stopped_at,
      'stopped_by_name', case when v_link.stopped_by is null then null else app.member_name(v_link.stopped_by) end,
      'stop_reason', v_link.stop_reason,
      'files_received_at', v_link.files_received_at,
      'files_received_by_name', case when v_link.files_received_by is null then null
                                     else app.member_name(v_link.files_received_by) end,
      'paused_until', case when v_link.paused_until > now() then v_link.paused_until end) end,
    'files', v_files,
    'bytes', v_bytes,
    'people', v_people,
    'uploading', v_uploading,
    'uploaders', v_uploaders);
end;
$function$
;
revoke all on function upload_card(uuid) from public, anon, authenticated;
grant execute on function upload_card(uuid) to authenticated;
CREATE OR REPLACE FUNCTION public.upload_daily_limit_hit(p_link_id uuid, p_at timestamp with time zone)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_link public.upload_links;
  v_task public.tasks;
  v_day date := app.to_ist_date(p_at);
  v_step smallint;
  v_until timestamptz;
  v_alert uuid;
begin
  select l.* into v_link from public.upload_links l where l.id = p_link_id for update;
  if v_link.id is null or p_at is null then
    perform app.fail('NOT_FOUND', 'This upload link does not exist.');
  end if;
  v_step := case when v_link.paused_day is distinct from v_day then 0 else v_link.pause_step end;
  -- The next IST day starts it again.
  v_until := least(p_at + case when v_step = 0 then interval '15 minutes' else interval '1 hour' end,
                   ((v_day + 1)::timestamp at time zone 'Asia/Kolkata'));
  update public.upload_links
  set paused_until = v_until, pause_step = least(v_step + 1, 2), paused_day = v_day
  where id = v_link.id;
  insert into public.activity_log (org_id, actor_id, entity, entity_id, action, diff, meta)
  values (v_link.org_id, null, 'upload_links', v_link.id, 'paused', '{}'::jsonb,
    jsonb_build_object('task_id', v_link.task_id, 'paused_until', v_until, 'pause_step', least(v_step + 1, 2)));
  insert into public.upload_alerts (org_id, link_id, kind, answers, sent_at)
  values (v_link.org_id, v_link.id, 'daily_limit', v_day::text, p_at)
  on conflict do nothing returning id into v_alert;
  if v_alert is not null then
    select t.* into v_task from public.tasks t where t.id = v_link.task_id;
    perform app.notify(array[app.org_owner_id(v_link.org_id)] || app.upload_recipients(v_task.id),
      'upload_daily_limit', 'Google''s daily upload limit reached',
      format('Uploads to %s carry on by themselves when Google allows it.', v_task.title),
      '/tasks/' || v_task.id, 'tasks', v_task.id, jsonb_build_object('task_id', v_task.id), null);
  end if;
  return v_until;
end;
$function$
;
revoke all on function upload_daily_limit_hit(uuid,timestamp with time zone) from public, anon, authenticated;
grant execute on function upload_daily_limit_hit(uuid,timestamp with time zone) to service_role;
CREATE OR REPLACE FUNCTION public.upload_drive_check_claim(p_uploader_id uuid, p_file_ids uuid[], p_now timestamp with time zone)
 RETURNS TABLE(file_id uuid, drive_file_id text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  return query
  update public.upload_files f set drive_checked_at = p_now
  from public.drive_account a
  where f.uploader_id = p_uploader_id and f.id = any (p_file_ids) and f.state = 'done'
    and a.org_id = f.org_id and a.state = 'connected' and f.account_sub = a.google_sub
    and (f.drive_checked_at is null or f.drive_checked_at <= p_now - interval '10 minutes')
  returning f.id, f.drive_file_id;
end;
$function$
;
revoke all on function upload_drive_check_claim(uuid,uuid[],timestamp with time zone) from public, anon, authenticated;
grant execute on function upload_drive_check_claim(uuid,uuid[],timestamp with time zone) to service_role;
CREATE OR REPLACE FUNCTION public.upload_drive_check_daily(p_now timestamp with time zone, p_limit integer DEFAULT 200)
 RETURNS TABLE(file_id uuid, drive_file_id text, state text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  return query
  with due as (
    select f.id
    from public.upload_files f
    join public.upload_links l on l.id = f.link_id
    join public.drive_account a on a.org_id = f.org_id and a.state = 'connected' and f.account_sub = a.google_sub
    where ((f.state = 'done' and (l.stopped_at is null or l.stopped_at >= p_now - interval '30 days'))
           or (f.state = 'missing_in_drive' and f.missing_seen_at >= p_now - interval '30 days'))
      and (f.drive_checked_at is null or f.drive_checked_at <= p_now - interval '10 minutes')
    order by f.drive_checked_at nulls first, f.id
    limit greatest(coalesce(p_limit, 200), 1)
    for update of f skip locked
  )
  update public.upload_files f set drive_checked_at = p_now
  from due where f.id = due.id
  returning f.id, f.drive_file_id, f.state;
end;
$function$
;
revoke all on function upload_drive_check_daily(timestamp with time zone,integer) from public, anon, authenticated;
grant execute on function upload_drive_check_daily(timestamp with time zone,integer) to service_role;
CREATE OR REPLACE FUNCTION public.upload_drive_seen(p_file_id uuid, p_outcome text, p_at timestamp with time zone)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_file public.upload_files;
begin
  if p_outcome is null or p_outcome not in ('not_found', 'trashed', 'present') or p_at is null then
    perform app.fail('VALIDATION', 'Drive''s answer is not_found, trashed or present, with its time.');
  end if;
  select f.* into v_file from public.upload_files f where f.id = p_file_id for update;
  if v_file.id is null then
    perform app.fail('NOT_FOUND', 'This file does not exist.');
  end if;
  if v_file.state = 'done' and p_outcome in ('not_found', 'trashed') then
    update public.upload_files
    set state = 'missing_in_drive', missing_seen_at = p_at, drive_checked_at = p_at
    where id = v_file.id;
    insert into public.activity_log (org_id, actor_id, entity, entity_id, action, diff, meta)
    values (v_file.org_id, null, 'upload_files', v_file.id, 'missing_in_drive',
      jsonb_build_object('state', jsonb_build_object('from', 'done', 'to', 'missing_in_drive')),
      jsonb_build_object('task_id', v_file.task_id, 'uploader_id', v_file.uploader_id, 'name', v_file.name,
                         'drive_file_id', v_file.drive_file_id, 'seen', p_outcome));
    return 'missing_in_drive';
  end if;
  if v_file.state = 'missing_in_drive' and p_outcome = 'present' then
    -- Restored from the Drive bin (advisor 19 Nov): received again; missing_seen_at stays for the record.
    update public.upload_files set state = 'done', drive_checked_at = p_at where id = v_file.id;
    insert into public.activity_log (org_id, actor_id, entity, entity_id, action, diff, meta)
    values (v_file.org_id, null, 'upload_files', v_file.id, 'back_in_drive',
      jsonb_build_object('state', jsonb_build_object('from', 'missing_in_drive', 'to', 'done')),
      jsonb_build_object('task_id', v_file.task_id, 'uploader_id', v_file.uploader_id, 'name', v_file.name,
                         'drive_file_id', v_file.drive_file_id));
    return 'done';
  end if;
  return v_file.state;
end;
$function$
;
revoke all on function upload_drive_seen(uuid,text,timestamp with time zone) from public, anon, authenticated;
grant execute on function upload_drive_seen(uuid,text,timestamp with time zone) to service_role;
CREATE OR REPLACE FUNCTION public.upload_file_done(p_file_id uuid, p_drive_file_id text, p_size bigint, p_md5_drive text, p_parent_id text, p_md5_page text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_file public.upload_files;
  v_link public.upload_links;
  v_md5_drive text := lower(nullif(btrim(coalesce(p_md5_drive, '')), ''));
  v_md5_page text := lower(nullif(btrim(coalesce(p_md5_page, '')), ''));
  v_reason text;
  v_kind text;
  v_after boolean;
begin
  select f.* into v_file from public.upload_files f where f.id = p_file_id for update;
  if v_file.id is null then
    perform app.fail('NOT_FOUND', 'This file does not exist.');
  end if;
  if nullif(btrim(coalesce(p_drive_file_id, '')), '') is null or p_size is null or p_size < 0 then
    perform app.fail('VALIDATION', 'Google''s answer needs the file id and its size.');
  end if;
  if (v_md5_drive is not null and v_md5_drive !~ '^[0-9a-f]{32}$')
     or (v_md5_page is not null and v_md5_page !~ '^[0-9a-f]{32}$') then
    perform app.fail('VALIDATION', 'An MD5 is 32 hex characters.');
  end if;
  -- Idempotent on a retry: the same answer again changes nothing.
  if v_file.state in ('done', 'missing_in_drive') then
    if v_file.drive_file_id = btrim(p_drive_file_id) then
      return v_file.state;
    end if;
    perform app.fail('INVALID_STATE', 'This file was already received.');
  end if;
  select l.* into v_link from public.upload_links l where l.id = v_file.link_id;
  -- An uploading file may finish after a stop (Q8); a failed one only while it still has its session
  -- and the link is not stopped; a held one never started.
  if not (v_file.state = 'uploading'
          or (v_file.state = 'failed' and v_file.session_uri_encrypted is not null and v_link.stopped_at is null))
     or v_file.drive_parent_id is null then
    -- No parent means no session was ever recorded: there is no folder to check the answer against.
    perform app.fail('INVALID_STATE', 'This file is not on its way to Google.');
  end if;
  if exists (select 1 from public.upload_files f where f.drive_file_id = btrim(p_drive_file_id) and f.id <> v_file.id) then
    perform app.fail('VALIDATION', 'That Drive file belongs to another upload.');
  end if;

  -- Plan F1-F2: Google's own answer decides.
  v_reason := case when p_size <> v_file.size_bytes then 'size_mismatch'
                   when p_parent_id is distinct from v_file.drive_parent_id then 'wrong_folder'
                   when v_md5_page is not null and v_md5_drive is not null and v_md5_page <> v_md5_drive then 'damaged'
              end;
  if v_reason is not null then
    update public.upload_files
    set state = 'failed', failed_reason = v_reason, session_uri_encrypted = null, md5_drive = v_md5_drive,
        md5_page = v_md5_page
    where id = v_file.id;
    insert into public.activity_log (org_id, actor_id, entity, entity_id, action, diff, meta)
    values (v_file.org_id, null, 'upload_files', v_file.id, 'failed', '{}'::jsonb,
      jsonb_build_object('task_id', v_file.task_id, 'uploader_id', v_file.uploader_id, 'name', v_file.name,
                         'relative_path', v_file.relative_path, 'size_bytes', v_file.size_bytes, 'reason', v_reason));
    return 'failed';
  end if;

  v_kind := case when v_md5_page is not null and v_md5_drive is not null then 'md5' else 'size_only' end;
  v_after := v_link.stopped_at is not null and v_link.stopped_at <= now();
  update public.upload_files
  set state = 'done', failed_reason = null, drive_file_id = btrim(p_drive_file_id), md5_drive = v_md5_drive,
      md5_page = v_md5_page, check_kind = v_kind, done_at = now(), session_uri_encrypted = null,
      bytes_at_google = p_size, bytes_reported = p_size, last_moved_at = now(), after_stop = v_after
  where id = v_file.id;
  update public.upload_uploaders
  set first_file_at = coalesce(first_file_at, now()), last_activity_at = now()
  where id = v_file.uploader_id;
  insert into public.activity_log (org_id, actor_id, entity, entity_id, action, diff, meta)
  values (v_file.org_id, null, 'upload_files', v_file.id, 'received', '{}'::jsonb,
    jsonb_build_object('task_id', v_file.task_id, 'uploader_id', v_file.uploader_id, 'name', v_file.name,
                       'relative_path', v_file.relative_path, 'size_bytes', v_file.size_bytes,
                       'check_kind', v_kind, 'drive_file_id', btrim(p_drive_file_id), 'after_stop', v_after));
  return 'done';
end;
$function$
;
revoke all on function upload_file_done(uuid,text,bigint,text,text,text) from public, anon, authenticated;
grant execute on function upload_file_done(uuid,text,bigint,text,text,text) to service_role;
CREATE OR REPLACE FUNCTION public.upload_file_failed(p_token_hash bytea, p_device_key_hash bytea, p_file_id uuid, p_reason text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_file public.upload_files;
begin
  if p_reason is null or p_reason not in ('gave_up', 'unreadable') then
    perform app.fail('VALIDATION', 'A browser reports a file as gave_up or unreadable.');
  end if;
  v_file := app.upload_own_file(p_token_hash, p_device_key_hash, p_file_id);
  if v_file.state <> 'uploading' then
    perform app.fail('INVALID_STATE', 'Only a file that is uploading can fail.');
  end if;
  update public.upload_files set state = 'failed', failed_reason = p_reason where id = v_file.id;
  update public.upload_uploaders set last_activity_at = now() where id = v_file.uploader_id;
  return 'failed';
end;
$function$
;
revoke all on function upload_file_failed(bytea,bytea,uuid,text) from public, anon, authenticated;
grant execute on function upload_file_failed(bytea,bytea,uuid,text) to service_role;
CREATE OR REPLACE FUNCTION public.upload_file_start(p_token_hash bytea, p_device_key_hash bytea, p_name text, p_relative_path text, p_size_bytes bigint, p_mime_hint text, p_ip inet, p_user_agent text)
 RETURNS jsonb
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  -- The decided space guard (S7): a 10 GB step and a 10 GB reserve.
  select public.upload_file_start_v2(p_token_hash, p_device_key_hash, p_name, p_relative_path, p_size_bytes,
    p_mime_hint, p_ip, p_user_agent, 10000000000, 10000000000);
$function$
;
revoke all on function upload_file_start(bytea,bytea,text,text,bigint,text,inet,text) from public, anon, authenticated;
grant execute on function upload_file_start(bytea,bytea,text,text,bigint,text,inet,text) to service_role;
CREATE OR REPLACE FUNCTION public.upload_files_received(p_link_id uuid, p_mark_done boolean, p_late_reason text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_link public.upload_links;
  v_task public.tasks;
  v_caller uuid := auth.uid();
  v_org uuid;
  v_task_id uuid;
  v_primary public.members;
  v_on_behalf uuid;
  v_path text;
  v_files bigint;
  v_bytes bigint;
  v_people bigint;
  v_names text;
begin
  -- The task first, then the link: the order of task_submit_done, task_cancel and upload_link_renew
  -- (task_lock, then the link row), so two of them never wait on each other.
  select m.org_id into v_org from app.current_member() m;
  if v_org is null then
    perform app.fail('UNAUTHENTICATED', 'Your account is not active.');
  end if;
  select l.task_id into v_task_id from public.upload_links l where l.id = p_link_id and l.org_id = v_org;
  if v_task_id is not null then
    perform app.task_lock(v_task_id, v_org);
  end if;
  v_link := app.upload_link_guard(p_link_id);
  if v_link.stopped_at is not null then
    perform app.fail('INVALID_STATE', 'This link is already stopped.');
  end if;
  select t.* into v_task from public.tasks t where t.id = v_link.task_id;
  select m.* into v_primary from public.members m where m.id = v_task.primary_owner_id;

  if coalesce(p_mark_done, false) and v_primary.id = v_caller then
    v_path := 'marked_done';
  elsif coalesce(p_mark_done, false) and v_primary.engagement = 'freelance' and v_primary.status = 'active'
        and app.coordinator_of(v_primary.id) = v_caller then
    v_path := 'marked_done';
    v_on_behalf := v_primary.id;
  else
    v_path := 'primary_told';
  end if;

  update public.upload_links l
  set stopped_at = now(), stopped_by = v_caller, stop_reason = 'files_received',
      files_received_at = now(), files_received_by = v_caller
  where l.id = v_link.id;

  select count(*) filter (where f.state in ('done', 'missing_in_drive')),
         coalesce(sum(f.size_bytes) filter (where f.state in ('done', 'missing_in_drive')), 0),
         count(distinct f.uploader_id) filter (where f.state in ('done', 'missing_in_drive'))
    into v_files, v_bytes, v_people
  from public.upload_files f where f.link_id = v_link.id;
  select string_agg(x.name, ', ' order by x.first) into v_names
  from (select u.name, min(f.done_at) as first from public.upload_uploaders u
        join public.upload_files f on f.uploader_id = u.id and f.state in ('done', 'missing_in_drive')
        where u.link_id = v_link.id group by u.id, u.name) x;

  insert into public.activity_log (org_id, actor_id, entity, entity_id, action, diff, meta)
  values (v_link.org_id, v_caller, 'upload_links', v_link.id, 'files_received',
    jsonb_build_object('stop_reason', jsonb_build_object('from', null, 'to', 'files_received')),
    jsonb_build_object('task_id', v_task.id, 'files', v_files, 'bytes', v_bytes, 'uploaders', v_people,
                       'path', v_path));

  if v_path = 'marked_done' then
    -- The existing Done, unchanged: the primary owner's own, or on behalf of the freelancer. Its
    -- refusals (the late reason past due_at, a state that cannot be Done) undo the stop too.
    perform public.task_submit_done(v_task.id, null, p_late_reason, v_on_behalf);
    return 'marked_done';
  end if;

  -- WORKFLOWS §9: the primary owner only (a freelancer's goes to their coordinator); never the actor.
  perform app.notify(array[v_task.primary_owner_id], 'upload_files_received',
    format('Files received for %s: mark it done', v_task.title),
    format('%s %s · %s%s', v_files, case when v_files = 1 then 'file' else 'files' end,
           app.upload_size_text(v_bytes), coalesce(' from ' || v_names, '')),
    '/tasks/' || v_task.id, 'tasks', v_task.id, jsonb_build_object('task_id', v_task.id), v_caller);
  return 'primary_told';
end;
$function$
;
revoke all on function upload_files_received(uuid,boolean,text) from public, anon, authenticated;
grant execute on function upload_files_received(uuid,boolean,text) to authenticated;
CREATE OR REPLACE FUNCTION public.upload_folder_put(p_uploader_id uuid, p_account_sub text, p_relative_path text, p_drive_folder_id text)
 RETURNS upload_folders
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_up public.upload_uploaders;
  v_path text := app.upload_clean_path(p_relative_path);
  v_row public.upload_folders;
begin
  select u.* into v_up from public.upload_uploaders u where u.id = p_uploader_id;
  if v_up.id is null then
    perform app.fail('NOT_FOUND', 'This uploader does not exist.');
  end if;
  if length(btrim(coalesce(p_account_sub, ''))) not between 1 and 255
     or length(btrim(coalesce(p_drive_folder_id, ''))) not between 1 and 255 then
    perform app.fail('VALIDATION', 'A folder needs its Google account and its Drive id.');
  end if;
  select d.* into v_row from public.upload_folders d
  where d.uploader_id = v_up.id and d.account_sub = btrim(p_account_sub) and d.relative_path = v_path;
  if v_row.id is not null then
    return v_row;
  end if;
  if (select count(*) from public.upload_folders d where d.uploader_id = v_up.id) >= 2000 then
    perform app.fail('RATE_LIMITED', 'An uploader can have at most 2,000 folders.');
  end if;
  insert into public.upload_folders (org_id, uploader_id, account_sub, relative_path, drive_folder_id)
  values (v_up.org_id, v_up.id, btrim(p_account_sub), v_path, btrim(p_drive_folder_id))
  on conflict (uploader_id, account_sub, relative_path) do nothing
  returning * into v_row;
  if v_row.id is null then
    select d.* into v_row from public.upload_folders d
    where d.uploader_id = v_up.id and d.account_sub = btrim(p_account_sub) and d.relative_path = v_path;
  end if;
  return v_row;
end;
$function$
;
revoke all on function upload_folder_put(uuid,text,text,text) from public, anon, authenticated;
grant execute on function upload_folder_put(uuid,text,text,text) to service_role;
CREATE OR REPLACE FUNCTION public.upload_link_create(p_task_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_caller public.members;
  v_task public.tasks;
  v_id uuid;
begin
  v_caller := app.upload_guard(p_task_id);
  v_task := app.task_lock(p_task_id, v_caller.org_id);
  perform app.upload_can_make_link(v_task);
  if exists (select 1 from public.upload_links l where l.task_id = v_task.id and l.stopped_at is null) then
    perform app.fail('INVALID_STATE', 'This task already has an upload link.');
  end if;
  insert into public.upload_links (org_id, task_id, token_salt, key_version, created_by)
  values (v_task.org_id, v_task.id, extensions.gen_random_bytes(16), 1, v_caller.id)
  returning id into v_id;
  insert into public.activity_log (org_id, actor_id, entity, entity_id, action, diff, meta)
  values (v_task.org_id, v_caller.id, 'upload_links', v_id, 'created', '{}'::jsonb,
    jsonb_build_object('task_id', v_task.id));
  return v_id;
end;
$function$
;
revoke all on function upload_link_create(uuid) from public, anon, authenticated;
grant execute on function upload_link_create(uuid) to authenticated;
CREATE OR REPLACE FUNCTION public.upload_link_renew(p_task_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_caller public.members;
  v_task public.tasks;
  v_old uuid;
  v_id uuid;
begin
  v_caller := app.upload_guard(p_task_id);
  v_task := app.task_lock(p_task_id, v_caller.org_id);
  perform app.upload_can_make_link(v_task);
  v_old := app.upload_stop_link(v_task.id, 'renewed', v_caller.id);
  if v_old is null then
    -- From the closed card: the newest stopped link is the one this replaces.
    select l.id into v_old from public.upload_links l where l.task_id = v_task.id order by l.created_at desc limit 1;
  end if;
  insert into public.upload_links (org_id, task_id, token_salt, key_version, created_by, renewed_from_id)
  values (v_task.org_id, v_task.id, extensions.gen_random_bytes(16), 1, v_caller.id, v_old)
  returning id into v_id;
  insert into public.activity_log (org_id, actor_id, entity, entity_id, action, diff, meta)
  values (v_task.org_id, v_caller.id, 'upload_links', v_id, 'renewed', '{}'::jsonb,
    jsonb_build_object('task_id', v_task.id, 'from', v_old, 'to', v_id));
  return v_id;
end;
$function$
;
revoke all on function upload_link_renew(uuid) from public, anon, authenticated;
grant execute on function upload_link_renew(uuid) to authenticated;
CREATE OR REPLACE FUNCTION public.upload_link_seal(p_link_id uuid, p_token_hash bytea)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if p_token_hash is null or octet_length(p_token_hash) <> 32 then
    perform app.fail('VALIDATION', 'A token hash is 32 bytes (sha256).');
  end if;
  update public.upload_links l set token_hash = p_token_hash
  where l.id = p_link_id and l.token_hash is null and l.stopped_at is null;
  if found then
    return true;
  end if;
  -- A repeat with the same hash (a retried request) is a harmless no-op.
  return exists (select 1 from public.upload_links l
                 where l.id = p_link_id and l.token_hash = p_token_hash and l.stopped_at is null);
end;
$function$
;
revoke all on function upload_link_seal(uuid,bytea) from public, anon, authenticated;
grant execute on function upload_link_seal(uuid,bytea) to service_role;
CREATE OR REPLACE FUNCTION public.upload_link_secret(p_link_id uuid, p_copy boolean)
 RETURNS TABLE(link_id uuid, token_salt bytea, key_version smallint)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_variable
declare
  v_link public.upload_links;
begin
  v_link := app.upload_link_guard(p_link_id);
  if v_link.stopped_at is not null then
    perform app.fail('INVALID_STATE', 'This link was stopped and no longer works.');
  end if;
  if coalesce(p_copy, false) then
    insert into public.activity_log (org_id, actor_id, entity, entity_id, action, diff, meta)
    values (v_link.org_id, auth.uid(), 'upload_links', v_link.id, 'copied', '{}'::jsonb,
      jsonb_build_object('task_id', v_link.task_id));
  end if;
  link_id := v_link.id;
  token_salt := v_link.token_salt;
  key_version := v_link.key_version;
  return next;
end;
$function$
;
revoke all on function upload_link_secret(uuid,boolean) from public, anon, authenticated;
grant execute on function upload_link_secret(uuid,boolean) to authenticated;
CREATE OR REPLACE FUNCTION public.upload_link_stop(p_link_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_link public.upload_links;
begin
  v_link := app.upload_link_guard(p_link_id);
  if v_link.stopped_at is not null then
    perform app.fail('INVALID_STATE', 'This link is already stopped.');
  end if;
  perform app.upload_stop_link(v_link.task_id, 'stopped', auth.uid());
end;
$function$
;
revoke all on function upload_link_stop(uuid) from public, anon, authenticated;
grant execute on function upload_link_stop(uuid) to authenticated;
CREATE OR REPLACE FUNCTION public.upload_progress(p_token_hash bytea, p_device_key_hash bytea, p_file_id uuid, p_bytes bigint)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_file public.upload_files;
begin
  v_file := app.upload_own_file(p_token_hash, p_device_key_hash, p_file_id);
  if v_file.state <> 'uploading' then
    return false;
  end if;
  if p_bytes is null or p_bytes < 0 or p_bytes > v_file.size_bytes then
    perform app.fail('VALIDATION', 'Progress is between 0 and the file''s size.');
  end if;
  -- Plan C6: at most one report per file per 5 seconds; the extra ones are dropped.
  if v_file.updated_at > now() - interval '5 seconds' then
    return false;
  end if;
  update public.upload_files
  set bytes_reported = p_bytes,
      last_moved_at = case when p_bytes > bytes_reported then now() else last_moved_at end
  where id = v_file.id;
  update public.upload_uploaders set last_activity_at = now() where id = v_file.uploader_id;
  return true;
end;
$function$
;
revoke all on function upload_progress(bytea,bytea,uuid,bigint) from public, anon, authenticated;
grant execute on function upload_progress(bytea,bytea,uuid,bigint) to service_role;
CREATE OR REPLACE FUNCTION public.upload_rate_hit(p_bucket text, p_key_hash bytea, p_at timestamp with time zone)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_blocked timestamptz;
  v_window timestamptz := date_trunc('minute', p_at);
  v_hits integer;
begin
  if p_bucket is null or p_bucket not in ('bad_link', 'open', 'call') or p_key_hash is null
     or octet_length(p_key_hash) <> 32 or p_at is null then
    perform app.fail('VALIDATION', 'A rate hit needs its bucket, a 32-byte key hash and its time.');
  end if;
  select max(h.blocked_until) into v_blocked from public.upload_rate_hits h
  where h.bucket = p_bucket and h.key_hash = p_key_hash and h.blocked_until > p_at;
  if v_blocked is not null then
    return v_blocked;
  end if;
  insert into public.upload_rate_hits as h (bucket, key_hash, window_start, hits)
  values (p_bucket, p_key_hash, v_window, 1)
  on conflict (bucket, key_hash, window_start) do update set hits = h.hits + 1
  returning h.hits into v_hits;
  if v_hits > (case p_bucket when 'bad_link' then 10 when 'call' then 6000 else 60 end) then
    v_blocked := case p_bucket when 'bad_link' then p_at + interval '15 minutes' else v_window + interval '1 minute' end;
    update public.upload_rate_hits h set blocked_until = v_blocked
    where h.bucket = p_bucket and h.key_hash = p_key_hash and h.window_start = v_window;
    return v_blocked;
  end if;
  return null;
end;
$function$
;
revoke all on function upload_rate_hit(text,bytea,timestamp with time zone) from public, anon, authenticated;
grant execute on function upload_rate_hit(text,bytea,timestamp with time zone) to service_role;
CREATE OR REPLACE FUNCTION public.upload_record_offset(p_file_id uuid, p_bytes bigint, p_at timestamp with time zone)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_file public.upload_files;
begin
  select f.* into v_file from public.upload_files f where f.id = p_file_id for update;
  if v_file.id is null then
    perform app.fail('NOT_FOUND', 'This file does not exist.');
  end if;
  if v_file.state <> 'uploading' then
    return false;
  end if;
  if p_bytes is null or p_bytes < 0 or p_bytes > v_file.size_bytes or p_at is null then
    perform app.fail('VALIDATION', 'An offset is between 0 and the file''s size, with its time.');
  end if;
  update public.upload_files
  set bytes_at_google = greatest(bytes_at_google, p_bytes),
      last_moved_at = case when p_bytes > bytes_at_google then p_at else last_moved_at end
  where id = v_file.id;
  return p_bytes > v_file.bytes_at_google;
end;
$function$
;
revoke all on function upload_record_offset(uuid,bigint,timestamp with time zone) from public, anon, authenticated;
grant execute on function upload_record_offset(uuid,bigint,timestamp with time zone) to service_role;
CREATE OR REPLACE FUNCTION public.upload_register(p_token_hash bytea, p_device_key_hash bytea, p_name text, p_ip inet, p_user_agent text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_link public.upload_links;
  v_task public.tasks;
  v_name text := app.upload_clean(p_name);
  v_key text;
  v_up public.upload_uploaders;
  v_match uuid;
  v_folder text;
  v_n integer := 1;
  v_today date := app.today_ist();
  v_alert uuid;
begin
  v_link := app.upload_public_link(p_token_hash, true);
  if v_link.id is null then
    perform app.fail('NOT_FOUND', 'This upload link doesn''t work any more.');
  end if;
  if p_device_key_hash is null or octet_length(p_device_key_hash) <> 32 then
    perform app.fail('VALIDATION', 'A device key is 32 bytes (its sha256).');
  end if;
  if length(v_name) not between 1 and 60 then
    perform app.fail('VALIDATION', 'Type your name (1 to 60 characters).');
  end if;
  v_key := app.upload_fold(v_name);
  if coalesce(v_key, '') = '' then
    -- Only combining marks (or the like): nothing left to match or name a folder by.
    perform app.fail('VALIDATION', 'Type your name (1 to 60 characters).');
  end if;
  -- One link at a time: the cap and the folder names are counted under this lock. Alive again under
  -- the lock (S1): a stop, Done or Cancel that committed while this call waited answers NOT_FOUND.
  perform 1 from public.upload_links l where l.id = v_link.id for update;
  v_link := app.upload_public_link(p_token_hash, true);
  if v_link.id is null then
    perform app.fail('NOT_FOUND', 'This upload link doesn''t work any more.');
  end if;
  select t.* into v_task from public.tasks t where t.id = v_link.task_id;

  -- The same device again: its own row (the browser makes a new device key for "Use another name").
  select u.* into v_up from public.upload_uploaders u
  where u.link_id = v_link.id and u.device_key_hash = p_device_key_hash;
  if v_up.id is not null then
    if v_up.name_key <> v_key then
      perform app.fail('CONFLICT', 'This device already sends under another name.');
    end if;
    update public.upload_uploaders set last_activity_at = now() where id = v_up.id;
    return jsonb_build_object('uploader_id', v_up.id);
  end if;

  -- Plan C3: 20 new names per link in an IST day; the 21st is refused and the task's Admins are told
  -- once. A refusal is an answer, not an error, so the notice commits.
  if (select count(*) from public.upload_uploaders u
      where u.link_id = v_link.id and app.to_ist_date(u.created_at) = v_today) >= 20 then
    insert into public.upload_alerts (org_id, link_id, kind, answers)
    values (v_link.org_id, v_link.id, 'names_capped', v_today::text)
    on conflict do nothing returning id into v_alert;
    if v_alert is not null then
      perform app.notify(app.upload_recipients(v_task.id), 'upload_names_capped',
        format('Too many new names on the %s link', v_task.title),
        'New names are refused until tomorrow. Stop the link if it has spread.',
        '/tasks/' || v_task.id, 'tasks', v_task.id, jsonb_build_object('task_id', v_task.id), null);
    end if;
    return jsonb_build_object('refused', 'rate_limited');
  end if;

  -- A name is a claim (plan B1): it only decides the "not on this task" flag and the folder. The rule
  -- (advisor 19 Nov): a case- and accent-insensitive match of the full or first name of an active
  -- assignee, freelancers included.
  select a.member_id into v_match
  from public.task_assignees a
  join public.members m on m.id = a.member_id and m.status = 'active'
  where a.task_id = v_task.id and a.removed_at is null
    and (app.upload_fold(m.full_name) = v_key or app.upload_fold(split_part(btrim(m.full_name), ' ', 1)) = v_key)
  order by a.is_primary desc, a.assigned_at
  limit 1;

  -- The uploader's Drive folder: the name, or "Sam (2)" when another uploader on this task has it.
  -- A name shaped like a hand-in version folder ("v2", any case; v5.0) is never used as it is, so
  -- an uploader's folder never sits beside a version's: "v2" becomes "v2 (2)".
  v_folder := v_name;
  -- Walk (10 Dec 2026): a name typed with nothing sent holds no folder name ("test" with no files no
  -- longer turns "Test" into "Test (2)"); the exact name is still unique on the task (the key).
  while v_folder ~* '^v[0-9]+$' or exists (select 1 from public.upload_uploaders u
                where u.task_id = v_task.id
                  and (u.folder_name = v_folder
                       or (lower(u.folder_name) = lower(v_folder)
                           and exists (select 1 from public.upload_files f where f.uploader_id = u.id)))) loop
    v_n := v_n + 1;
    v_folder := v_name || ' (' || v_n || ')';
  end loop;

  insert into public.upload_uploaders (org_id, link_id, task_id, name, name_key, on_task, matched_member_id,
    folder_name, device_key_hash, ip, user_agent, device_label, last_activity_at)
  values (v_link.org_id, v_link.id, v_task.id, v_name, v_key, v_match is not null, v_match, v_folder,
    p_device_key_hash, p_ip, left(nullif(btrim(coalesce(p_user_agent, '')), ''), 300),
    app.upload_device_label(p_user_agent), now())
  returning * into v_up;

  insert into public.activity_log (org_id, actor_id, entity, entity_id, action, diff, meta)
  values (v_link.org_id, null, 'upload_uploaders', v_up.id, 'started', '{}'::jsonb,
    jsonb_build_object('task_id', v_task.id, 'uploader_id', v_up.id, 'name', v_up.name, 'on_task', v_up.on_task));

  -- Plan C10's "not on this task" notice is no longer sent (owner, 10 Dec 2026): most uploaders are
  -- outside freelancers, never on the task. on_task stays on the row, for the sheet only.
  -- Only the id: whether the name matched someone on the task is the studio's, never the uploader's.
  return jsonb_build_object('uploader_id', v_up.id);
end;
$function$
;
revoke all on function upload_register(bytea,bytea,text,inet,text) from public, anon, authenticated;
grant execute on function upload_register(bytea,bytea,text,inet,text) to service_role;
CREATE OR REPLACE FUNCTION public.upload_resolve(p_token_hash bytea, p_device_key_hash bytea)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_link public.upload_links;
  v_drive text;
  v_up public.upload_uploaders;
  v_can text;
  v_wait integer := 0;
begin
  v_link := app.upload_public_link(p_token_hash, true);
  if v_link.id is null then
    return null;
  end if;
  select a.state into v_drive from public.drive_account a where a.org_id = v_link.org_id;
  if v_drive is distinct from 'connected' then
    v_can := 'drive_unavailable';
    v_wait := 300;
  elsif v_link.paused_until > now() then
    v_can := 'paused';
    v_wait := ceil(extract(epoch from v_link.paused_until - now()))::integer;
  else
    v_can := 'yes';
  end if;
  if p_device_key_hash is not null then
    select u.* into v_up from public.upload_uploaders u
    where u.link_id = v_link.id and u.device_key_hash = p_device_key_hash;
  end if;
  return jsonb_build_object(
    'studio_name', (select o.name from public.organizations o where o.id = v_link.org_id),
    'task_title', (select t.title from public.tasks t where t.id = v_link.task_id),
    'can_start', v_can,
    'wait_seconds', v_wait,
    'uploader', case when v_up.id is null then null else jsonb_build_object(
      'name', v_up.name,
      'files', (select coalesce(jsonb_agg(jsonb_build_object(
                  'name', f.name, 'relative_path', f.relative_path, 'size_bytes', f.size_bytes,
                  -- "Removed in Drive" is for the studio only: the uploader sees their file as sent.
                  'state', case when f.state = 'missing_in_drive' then 'done' else f.state end)
                  order by f.created_at, f.id), '[]'::jsonb)
                from public.upload_files f where f.uploader_id = v_up.id)) end);
end;
$function$
;
revoke all on function upload_resolve(bytea,bytea) from public, anon, authenticated;
grant execute on function upload_resolve(bytea,bytea) to service_role;
CREATE OR REPLACE FUNCTION public.upload_said_done(p_token_hash bytea, p_device_key_hash bytea)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_link public.upload_links;
  v_task public.tasks;
  v_up public.upload_uploaders;
  v_files bigint;
  v_bytes bigint;
begin
  v_link := app.upload_public_link(p_token_hash, true);
  if v_link.id is null or p_device_key_hash is null then
    perform app.fail('NOT_FOUND', 'This upload link doesn''t work any more.');
  end if;
  -- The link first, then the uploader (register's order), and alive again under the lock (S1).
  perform 1 from public.upload_links l where l.id = v_link.id for update;
  if (app.upload_public_link(p_token_hash, true)).id is null then
    perform app.fail('NOT_FOUND', 'This upload link doesn''t work any more.');
  end if;
  select u.* into v_up from public.upload_uploaders u
  where u.link_id = v_link.id and u.device_key_hash = p_device_key_hash for update;
  if v_up.id is null then
    perform app.fail('NOT_FOUND', 'This upload link doesn''t work any more.');
  end if;
  -- Bounded (advisor review): a new "I'm done" counts only when a file was received since the
  -- uploader's last one, and at most once per uploader per 10 minutes. Otherwise nothing is written
  -- and nobody is told (the page still shows its thanks).
  if (v_up.said_done_at is not null and v_up.said_done_at > now() - interval '10 minutes')
     or not exists (select 1 from public.upload_files f
                    where f.uploader_id = v_up.id and f.state in ('done', 'missing_in_drive')
                      and f.done_at > coalesce(v_up.said_done_at, '-infinity'::timestamptz)) then
    return;
  end if;
  select t.* into v_task from public.tasks t where t.id = v_link.task_id;
  update public.upload_uploaders set said_done_at = now(), last_activity_at = now() where id = v_up.id;
  select count(*), coalesce(sum(f.size_bytes), 0) into v_files, v_bytes
  from public.upload_files f where f.uploader_id = v_up.id and f.state in ('done', 'missing_in_drive');
  insert into public.activity_log (org_id, actor_id, entity, entity_id, action, diff, meta)
  values (v_link.org_id, null, 'upload_uploaders', v_up.id, 'said_done', '{}'::jsonb,
    jsonb_build_object('task_id', v_task.id, 'uploader_id', v_up.id, 'files', v_files, 'bytes', v_bytes));
  perform app.notify(app.upload_recipients(v_task.id), 'upload_said_done',
    format('%s finished: %s %s, %s', v_up.name, v_files, case when v_files = 1 then 'file' else 'files' end,
           app.upload_size_text(v_bytes)),
    format('%s · open the folder', v_task.title),
    '/tasks/' || v_task.id, 'tasks', v_task.id, jsonb_build_object('task_id', v_task.id), null);
end;
$function$
;
revoke all on function upload_said_done(bytea,bytea) from public, anon, authenticated;
grant execute on function upload_said_done(bytea,bytea) to service_role;
CREATE OR REPLACE FUNCTION public.upload_session_set(p_file_id uuid, p_account_sub text, p_drive_parent_id text, p_session_uri_encrypted text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_file public.upload_files;
begin
  if length(btrim(coalesce(p_account_sub, ''))) not between 1 and 255
     or length(btrim(coalesce(p_drive_parent_id, ''))) not between 1 and 255
     or nullif(btrim(coalesce(p_session_uri_encrypted, '')), '') is null then
    perform app.fail('VALIDATION', 'A session needs its account, its folder and its sealed address.');
  end if;
  select f.* into v_file from public.upload_files f where f.id = p_file_id for update;
  if v_file.id is null then
    perform app.fail('NOT_FOUND', 'This file does not exist.');
  end if;
  if v_file.state <> 'uploading' then
    perform app.fail('INVALID_STATE', 'Only a file that is starting gets a session.');
  end if;
  update public.upload_files
  set account_sub = btrim(p_account_sub), drive_parent_id = btrim(p_drive_parent_id),
      session_uri_encrypted = p_session_uri_encrypted, session_opened_at = now(), last_moved_at = now(),
      bytes_at_google = case when session_uri_encrypted is distinct from p_session_uri_encrypted then 0
                             else bytes_at_google end,
      bytes_reported = case when session_uri_encrypted is distinct from p_session_uri_encrypted then 0
                            else bytes_reported end
  where id = v_file.id;
  -- WORKFLOWS §5B.6: the first file Google accepts ends a daily-limit pause.
  update public.upload_links
  set paused_until = null, pause_step = 0, paused_day = null
  where id = v_file.link_id and (paused_until is not null or pause_step <> 0);
  return 'uploading';
end;
$function$
;
revoke all on function upload_session_set(uuid,text,text,text) from public, anon, authenticated;
grant execute on function upload_session_set(uuid,text,text,text) to service_role;
CREATE OR REPLACE FUNCTION public.upload_signals(p_now timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r record;
  v_alert uuid;
  v_stuck integer := 0;
  v_finished integer := 0;
begin
  -- Stuck: an uploading file with no new bytes at Google for 15 minutes, on an active link, while the
  -- Drive is connected. Once per stall per uploader: the stall is the earliest stalled file's last move.
  for r in
    select u.id as uploader_id, u.name, u.link_id, u.org_id, t.id as task_id, t.title,
           min(coalesce(f.last_moved_at, f.session_opened_at)) as since,
           (select count(*) from public.upload_files x where x.uploader_id = u.id and x.state in ('done', 'missing_in_drive')) as done_n,
           (select count(*) from public.upload_files x where x.uploader_id = u.id) as total_n
    from public.upload_uploaders u
    join public.upload_links l on l.id = u.link_id and l.stopped_at is null
    join public.tasks t on t.id = u.task_id
    join public.drive_account a on a.org_id = u.org_id and a.state = 'connected'
    join public.upload_files f on f.uploader_id = u.id and f.state = 'uploading' and f.session_uri_encrypted is not null
    where coalesce(f.last_moved_at, f.session_opened_at) <= p_now - interval '15 minutes'
    group by u.id, t.id
  loop
    v_alert := null;
    insert into public.upload_alerts (org_id, link_id, uploader_id, kind, answers, sent_at)
    values (r.org_id, r.link_id, r.uploader_id, 'stuck',
      to_char(r.since at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'), p_now)
    on conflict do nothing returning id into v_alert;
    continue when v_alert is null;
    v_stuck := v_stuck + 1;
    insert into public.activity_log (org_id, actor_id, entity, entity_id, action, diff, meta)
    values (r.org_id, null, 'upload_uploaders', r.uploader_id, 'stuck_signalled', '{}'::jsonb,
      jsonb_build_object('task_id', r.task_id, 'uploader_id', r.uploader_id, 'since', r.since));
    perform app.notify(app.upload_recipients(r.task_id), 'upload_stuck',
      format('Upload stuck: %s, %s', r.name, r.title),
      format('No progress for 15 min · %s of %s files', r.done_n, r.total_n),
      '/tasks/' || r.task_id, 'tasks', r.task_id, jsonb_build_object('task_id', r.task_id), null);
  end loop;

  -- Looks finished: every file the uploader started is received (removed in Drive counts), nothing
  -- uploading, held or failed, nothing moved for 10 minutes, on an active link. Once per quiet period.
  -- Not sent when the uploader said "I'm done" after their last file (they already told).
  for r in
    select u.id as uploader_id, u.name, u.link_id, u.org_id, t.id as task_id, t.title,
           greatest(max(greatest(coalesce(f.last_moved_at, f.created_at), coalesce(f.done_at, f.created_at))),
                    u.last_activity_at) as since,
           max(f.done_at) as last_done,
           count(*) as n, coalesce(sum(f.size_bytes), 0)::bigint as bytes
    from public.upload_uploaders u
    join public.upload_links l on l.id = u.link_id and l.stopped_at is null
    join public.tasks t on t.id = u.task_id
    join public.upload_files f on f.uploader_id = u.id
    -- Bounded: only uploaders active in the last day (an older quiet period was signalled already).
    where u.last_activity_at > p_now - interval '1 day'
    group by u.id, t.id
    having bool_and(f.state in ('done', 'missing_in_drive'))
       and greatest(max(greatest(coalesce(f.last_moved_at, f.created_at), coalesce(f.done_at, f.created_at))),
                    u.last_activity_at) <= p_now - interval '10 minutes'
       and not (u.said_done_at is not null and u.said_done_at >= max(f.done_at))
  loop
    v_alert := null;
    insert into public.upload_alerts (org_id, link_id, uploader_id, kind, answers, sent_at)
    values (r.org_id, r.link_id, r.uploader_id, 'looks_finished',
      to_char(r.since at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'), p_now)
    on conflict do nothing returning id into v_alert;
    continue when v_alert is null;
    v_finished := v_finished + 1;
    insert into public.activity_log (org_id, actor_id, entity, entity_id, action, diff, meta)
    values (r.org_id, null, 'upload_uploaders', r.uploader_id, 'looks_finished_signalled', '{}'::jsonb,
      jsonb_build_object('task_id', r.task_id, 'uploader_id', r.uploader_id, 'files', r.n, 'bytes', r.bytes));
    perform app.notify(app.upload_recipients(r.task_id), 'upload_looks_finished',
      format('Uploads look finished: %s, %s %s, %s', r.name, r.n, case when r.n = 1 then 'file' else 'files' end,
             app.upload_size_text(r.bytes)),
      format('%s · last file %s min ago', r.title,
             greatest(floor(extract(epoch from p_now - r.last_done) / 60), 0)::integer),
      '/tasks/' || r.task_id, 'tasks', r.task_id, jsonb_build_object('task_id', r.task_id), null);
  end loop;
  return jsonb_build_object('stuck', v_stuck, 'looks_finished', v_finished);
end;
$function$
;
revoke all on function upload_signals(timestamp with time zone) from public, anon, authenticated;
grant execute on function upload_signals(timestamp with time zone) to service_role;
CREATE OR REPLACE FUNCTION public.upload_uploader_erase_network(p_uploader_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_caller public.members;
  v_up public.upload_uploaders;
begin
  select m.* into v_caller from app.current_member() m;
  if v_caller.id is null then
    perform app.fail('UNAUTHENTICATED', 'Your account is not active.');
  end if;
  select u.* into v_up from public.upload_uploaders u
  where u.id = p_uploader_id and u.org_id = v_caller.org_id for update;
  if v_up.id is null or not app.task_visible(v_up.task_id) then
    perform app.fail('NOT_FOUND', 'This uploader does not exist.');
  end if;
  if not app.has_permission('uploads.network') then
    perform app.fail('FORBIDDEN', 'Only the Owner erases an uploader''s network details.');
  end if;
  if v_up.network_erased_at is not null and v_up.ip is null and v_up.user_agent is null
     and v_up.device_label is null and v_up.device_key_hash is null
     and not exists (select 1 from public.upload_files f where f.uploader_id = v_up.id
                     and (f.ip is not null or f.user_agent is not null)) then
    return false;
  end if;
  update public.upload_uploaders
  set ip = null, user_agent = null, device_label = null, device_key_hash = null, network_erased_at = now()
  where id = v_up.id;
  update public.upload_files set ip = null, user_agent = null
  where uploader_id = v_up.id and (ip is not null or user_agent is not null);
  insert into public.activity_log (org_id, actor_id, entity, entity_id, action, diff, meta)
  values (v_up.org_id, v_caller.id, 'upload_uploaders', v_up.id, 'network_erased', '{}'::jsonb,
    jsonb_build_object('task_id', v_up.task_id, 'uploader_id', v_up.id));
  return true;
end;
$function$
;
revoke all on function upload_uploader_erase_network(uuid) from public, anon, authenticated;
grant execute on function upload_uploader_erase_network(uuid) to authenticated;
CREATE OR REPLACE FUNCTION public.upload_uploader_files(p_uploader_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_caller public.members;
  v_up public.upload_uploaders;
  v_network boolean;
  v_sub text;
  v_uploader jsonb;
  v_files jsonb;
begin
  select m.* into v_caller from app.current_member() m;
  if v_caller.id is null then
    perform app.fail('UNAUTHENTICATED', 'Your account is not active.');
  end if;
  select u.* into v_up from public.upload_uploaders u where u.id = p_uploader_id and u.org_id = v_caller.org_id;
  if v_up.id is null then
    perform app.fail('NOT_FOUND', 'This uploader does not exist.');
  end if;
  perform app.upload_guard(v_up.task_id);
  v_network := app.has_permission('uploads.network');
  select a.google_sub into v_sub from public.drive_account a where a.org_id = v_caller.org_id;

  v_uploader := jsonb_build_object(
    'id', v_up.id, 'link_id', v_up.link_id, 'name', v_up.name, 'on_task', v_up.on_task,
    'folder_name', v_up.folder_name, 'device_label', v_up.device_label, 'first_file_at', v_up.first_file_at,
    'last_activity_at', v_up.last_activity_at, 'said_done_at', v_up.said_done_at,
    'network_erased_at', v_up.network_erased_at);
  if v_network then
    v_uploader := v_uploader || jsonb_build_object('ip', host(v_up.ip), 'user_agent', v_up.user_agent);
  end if;

  select coalesce(jsonb_agg(
           jsonb_build_object(
             'id', f.id, 'name', f.name, 'relative_path', f.relative_path, 'size_bytes', f.size_bytes,
             'state', f.state, 'failed_reason', f.failed_reason,
             'bytes_at_google', f.bytes_at_google, 'bytes_reported', f.bytes_reported,
             'done_at', f.done_at, 'check_kind', f.check_kind, 'after_stop', f.after_stop,
             'drive_file_id', f.drive_file_id, 'missing_seen_at', f.missing_seen_at,
             'in_current_account', f.account_sub is not distinct from v_sub, 'created_at', f.created_at)
           || case when v_network then jsonb_build_object('ip', host(f.ip), 'user_agent', f.user_agent)
                   else '{}'::jsonb end
           order by f.relative_path, f.name, f.created_at), '[]'::jsonb)
    into v_files
  from public.upload_files f where f.uploader_id = v_up.id;

  return jsonb_build_object('uploader', v_uploader, 'files', v_files);
end;
$function$
;
revoke all on function upload_uploader_files(uuid) from public, anon, authenticated;
grant execute on function upload_uploader_files(uuid) to authenticated;
CREATE OR REPLACE FUNCTION public.upload_watch_due(p_now timestamp with time zone)
 RETURNS TABLE(file_id uuid, org_id uuid, account_sub text, session_uri_encrypted text, size_bytes bigint, bytes_at_google bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select f.id, f.org_id, f.account_sub, f.session_uri_encrypted, f.size_bytes, f.bytes_at_google
  from public.upload_files f
  join public.drive_account a on a.org_id = f.org_id and a.state = 'connected'
  where f.state = 'uploading' and f.session_uri_encrypted is not null
    and f.updated_at <= p_now - interval '2 minutes'
  order by f.updated_at, f.id
  limit 500;
$function$
;
revoke all on function upload_watch_due(timestamp with time zone) from public, anon, authenticated;
grant execute on function upload_watch_due(timestamp with time zone) to service_role;
CREATE OR REPLACE FUNCTION app.upload_can_make_link(p_task tasks)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_drive text;
begin
  if p_task.state not in ('todo', 'in_progress', 'changes_requested') or p_task.archived_at is not null then
    perform app.fail('INVALID_STATE',
      'An upload link is made while the task is To do, In progress or Changes requested.');
  end if;
  select a.state into v_drive from public.drive_account a where a.org_id = p_task.org_id;
  if v_drive is null or v_drive = 'disconnected' then
    perform app.fail('INVALID_STATE', 'Connect the studio''s Google Drive first.');
  end if;
end;
$function$
;
revoke all on function app.upload_can_make_link(tasks) from public, anon, authenticated;
grant execute on function app.upload_can_make_link(tasks) to service_role;
CREATE OR REPLACE FUNCTION app.upload_clean(p_text text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select btrim(regexp_replace(regexp_replace(normalize(coalesce(p_text, ''), NFC),
    '[\u0001-\u001f\u007f-\u009f\u00ad\u034f\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u2064\u2066-\u2069\ufe00-\ufe0f\ufeff]', '', 'g'),
    '\s+', ' ', 'g'));
$function$
;
revoke all on function app.upload_clean(text) from public, anon, authenticated;
grant execute on function app.upload_clean(text) to service_role;
CREATE OR REPLACE FUNCTION app.upload_clean_path(p_path text)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare
  v_parts text[] := '{}';
  v_part text;
begin
  if coalesce(p_path, '') = '' then
    return '';
  end if;
  foreach v_part in array string_to_array(p_path, '/') loop
    v_part := app.upload_clean(replace(v_part, '\', ''));
    continue when v_part = '';
    if v_part in ('.', '..') then
      perform app.fail('VALIDATION', 'A folder cannot be called "." or "..".');
    end if;
    if length(v_part) > 120 then
      perform app.fail('VALIDATION', 'A folder name can have at most 120 characters.');
    end if;
    v_parts := v_parts || v_part;
  end loop;
  if cardinality(v_parts) > 12 then
    perform app.fail('VALIDATION', 'Folders can be at most 12 deep.');
  end if;
  return array_to_string(v_parts, '/');
end;
$function$
;
revoke all on function app.upload_clean_path(text) from public, anon, authenticated;
grant execute on function app.upload_clean_path(text) to service_role;
CREATE OR REPLACE FUNCTION app.upload_device_label(p_user_agent text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case when nullif(btrim(coalesce(p_user_agent, '')), '') is null then null else
    (case when p_user_agent ~* '(ipad|tablet)' or (p_user_agent ~* 'android' and p_user_agent !~* 'mobile') then 'tablet'
          when p_user_agent ~* '(iphone|ipod|mobile)' then 'phone'
          else 'computer' end)
    || coalesce(' · ' || (case when p_user_agent ~* '(iphone|ipod)' then 'iOS'
                               when p_user_agent ~* 'ipad' then 'iPadOS'
                               when p_user_agent ~* 'android' then 'Android'
                               when p_user_agent ~* 'windows' then 'Windows'
                               when p_user_agent ~* 'cros' then 'ChromeOS'
                               when p_user_agent ~* '(macintosh|mac os x)' then 'macOS'
                               when p_user_agent ~* 'linux' then 'Linux' end), '') end;
$function$
;
revoke all on function app.upload_device_label(text) from public, anon, authenticated;
grant execute on function app.upload_device_label(text) to service_role;
CREATE OR REPLACE FUNCTION app.upload_fold(p_text text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select regexp_replace(lower(regexp_replace(normalize(app.upload_clean(p_text), NFD), '[\u0300-\u036f\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f]', '', 'g')),
    '\s+', ' ', 'g');
$function$
;
revoke all on function app.upload_fold(text) from public, anon, authenticated;
grant execute on function app.upload_fold(text) to service_role;
CREATE OR REPLACE FUNCTION app.upload_guard(p_task_id uuid)
 RETURNS members
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_caller public.members;
begin
  select m.* into v_caller from app.current_member() m;
  if v_caller.id is null then
    perform app.fail('UNAUTHENTICATED', 'Your account is not active.');
  end if;
  if p_task_id is null or not app.task_visible(p_task_id) then
    perform app.fail('NOT_FOUND', 'This task does not exist.');
  end if;
  if not app.has_permission('uploads.manage') or not app.upload_manager(p_task_id) then
    perform app.fail('FORBIDDEN', 'Only the Owner and the task''s Admin manage its upload link.');
  end if;
  return v_caller;
end;
$function$
;
revoke all on function app.upload_guard(uuid) from public, anon, authenticated;
grant execute on function app.upload_guard(uuid) to service_role;
CREATE OR REPLACE FUNCTION app.upload_housekeeping(p_now timestamp with time zone DEFAULT now())
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  -- A row made on an IST day 90 or more days before today: made before the start of (today - 89) IST.
  -- Compared as instants, so the indexes on created_at are used.
  v_before timestamptz := ((app.to_ist_date(p_now) - 90) + 1)::timestamp at time zone 'Asia/Kolkata';
  v_org uuid;
  n_uploaders integer;
  n_keys integer;
  n_files integer;
  n_gave_up integer;
  n_sessions integer;
  v_uploaders integer := 0;
  v_keys integer := 0;
  v_files integer := 0;
  v_gave_up integer := 0;
  v_sessions integer := 0;
  v_hits integer;
begin
  -- One organisation at a time, so each gets its own summary row (counts only).
  for v_org in select distinct l.org_id from public.upload_links l loop
    -- Q12, plan I3: network details of rows made 90 or more IST days ago. Names, files and every
    -- history row stay (no IP is ever in activity_log).
    update public.upload_uploaders u
    set ip = null, user_agent = null, device_label = null, network_erased_at = coalesce(u.network_erased_at, p_now)
    where u.org_id = v_org and u.created_at < v_before
      and (u.ip is not null or u.user_agent is not null or u.device_label is not null or u.network_erased_at is null);
    get diagnostics n_uploaders = row_count;
    update public.upload_uploaders u
    set device_key_hash = null, network_erased_at = coalesce(u.network_erased_at, p_now)
    where u.org_id = v_org and u.device_key_hash is not null and u.last_activity_at < v_before
      and u.created_at < v_before;
    get diagnostics n_keys = row_count;
    update public.upload_files f set ip = null, user_agent = null
    where f.org_id = v_org and f.created_at < v_before and (f.ip is not null or f.user_agent is not null);
    get diagnostics n_files = row_count;
    -- S5b (advisor 25 Nov): Google's sessions last about a week. A file still uploading on a session
    -- older than 8 days, or that never got a session in 8 days, will not finish: failed, gave_up, as
    -- when the browser gives up (nobody told). A later start reuses the row.
    -- G1 (review pass 2): each file failed for good here gets its own history row, like any other
    -- failure (reason gave_up; no name, no IP, nobody told).
    with gone as (
      update public.upload_files f set state = 'failed', failed_reason = 'gave_up'
      where f.org_id = v_org and f.state = 'uploading'
        and ((f.session_uri_encrypted is not null and f.session_opened_at < p_now - interval '8 days')
             or (f.session_uri_encrypted is null and f.updated_at < p_now - interval '8 days'))
      returning f.id, f.org_id, f.uploader_id, f.task_id
    )
    insert into public.activity_log (org_id, actor_id, entity, entity_id, action, diff, meta)
    select g.org_id, null, 'upload_files', g.id, 'failed', '{}'::jsonb,
      jsonb_build_object('reason', 'gave_up', 'by', 'housekeeping', 'uploader_id', g.uploader_id, 'task_id', g.task_id)
    from gone g;
    get diagnostics n_gave_up = row_count;
    -- An address older than 8 days is of no use.
    update public.upload_files f set session_uri_encrypted = null
    where f.org_id = v_org and f.session_uri_encrypted is not null and f.session_opened_at < p_now - interval '8 days';
    get diagnostics n_sessions = row_count;
    if n_uploaders + n_keys + n_files + n_gave_up + n_sessions > 0 then
      insert into public.activity_log (org_id, actor_id, entity, entity_id, action, diff, meta)
      values (v_org, null, 'upload_housekeeping', v_org, 'ran', '{}'::jsonb,
        jsonb_build_object('uploaders', n_uploaders, 'device_keys', n_keys, 'files', n_files,
                           'gave_up', n_gave_up, 'sessions', n_sessions));
    end if;
    v_uploaders := v_uploaders + n_uploaders;
    v_keys := v_keys + n_keys;
    v_files := v_files + n_files;
    v_gave_up := v_gave_up + n_gave_up;
    v_sessions := v_sessions + n_sessions;
  end loop;
  -- Bookkeeping, not history (as cron_history_trim).
  delete from public.upload_rate_hits h where h.window_start < p_now - interval '1 day';
  get diagnostics v_hits = row_count;
  return jsonb_build_object('uploaders', v_uploaders, 'device_keys', v_keys, 'files', v_files,
    'gave_up', v_gave_up, 'sessions', v_sessions, 'rate_hits', v_hits);
end;
$function$
;
revoke all on function app.upload_housekeeping(timestamp with time zone) from public, anon, authenticated;
grant execute on function app.upload_housekeeping(timestamp with time zone) to service_role;
CREATE OR REPLACE FUNCTION app.upload_link_guard(p_link_id uuid)
 RETURNS upload_links
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_caller public.members;
  v_link public.upload_links;
begin
  select m.* into v_caller from app.current_member() m;
  if v_caller.id is null then
    perform app.fail('UNAUTHENTICATED', 'Your account is not active.');
  end if;
  select l.* into v_link from public.upload_links l
  where l.id = p_link_id and l.org_id = v_caller.org_id for update;
  if v_link.id is null then
    perform app.fail('NOT_FOUND', 'This upload link does not exist.');
  end if;
  perform app.upload_guard(v_link.task_id);
  return v_link;
end;
$function$
;
revoke all on function app.upload_link_guard(uuid) from public, anon, authenticated;
grant execute on function app.upload_link_guard(uuid) to service_role;
CREATE OR REPLACE FUNCTION app.upload_manager(p_task_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  return (select exists (
    select 1 from public.tasks t
    where t.id = p_task_id
      and t.org_id = (select m.org_id from app.current_member() m)
      and ((select app.is_owner())
           or (t.created_by = auth.uid() and (select app.has_permission('tasks.create')))
           or (t.approving_admin_id = auth.uid() and (select app.has_permission('tasks.approve_admin')))
           or ((select m.role from app.current_member() m) = 'admin'
               and exists (select 1 from public.members f
                           where f.id = t.primary_owner_id and f.engagement = 'freelance' and f.status = 'active'
                             and app.coordinator_of(f.id) = auth.uid())))));
end;
$function$
;
revoke all on function app.upload_manager(uuid) from public, anon, authenticated;
grant execute on function app.upload_manager(uuid) to authenticated;
grant execute on function app.upload_manager(uuid) to service_role;
CREATE OR REPLACE FUNCTION app.upload_own_file(p_token_hash bytea, p_device_key_hash bytea, p_file_id uuid)
 RETURNS upload_files
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_link public.upload_links;
  v_file public.upload_files;
begin
  v_link := app.upload_public_link(p_token_hash, false);
  if v_link.id is not null and p_device_key_hash is not null then
    select f.* into v_file from public.upload_files f
    join public.upload_uploaders u on u.id = f.uploader_id
    where f.id = p_file_id and f.link_id = v_link.id and u.link_id = v_link.id
      and u.device_key_hash = p_device_key_hash
    for update of f;
  end if;
  if v_file.id is null then
    perform app.fail('NOT_FOUND', 'This file does not exist.');
  end if;
  return v_file;
end;
$function$
;
revoke all on function app.upload_own_file(bytea,bytea,uuid) from public, anon, authenticated;
grant execute on function app.upload_own_file(bytea,bytea,uuid) to service_role;
CREATE OR REPLACE FUNCTION app.upload_public_link(p_token_hash bytea, p_alive boolean)
 RETURNS upload_links
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_link public.upload_links;
begin
  if p_token_hash is null or octet_length(p_token_hash) <> 32 then
    return null;
  end if;
  select l.* into v_link from public.upload_links l where l.token_hash = p_token_hash;
  if v_link.id is null then
    return null;
  end if;
  if p_alive and (v_link.stopped_at is not null or not exists (
      select 1 from public.tasks t
      where t.id = v_link.task_id and t.state in ('todo', 'in_progress', 'changes_requested')
        and t.archived_at is null)) then
    return null;
  end if;
  return v_link;
end;
$function$
;
revoke all on function app.upload_public_link(bytea,boolean) from public, anon, authenticated;
grant execute on function app.upload_public_link(bytea,boolean) to service_role;
CREATE OR REPLACE FUNCTION app.upload_recipients(p_task_id uuid)
 RETURNS uuid[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select array(
    select x.id from (
      select t.created_by as id, 1 as ord
      from public.tasks t join public.members m on m.id = t.created_by and m.status = 'active'
      where t.id = p_task_id
        and exists (select 1 from public.role_permissions rp where rp.role = m.role and rp.permission = 'tasks.create')
      union all
      select t.approving_admin_id, 2
      from public.tasks t join public.members m on m.id = t.approving_admin_id and m.status = 'active'
      where t.id = p_task_id
        and exists (select 1 from public.role_permissions rp
                    where rp.role = m.role and rp.permission = 'tasks.approve_admin')
      union all
      select c.id, 3
      from public.tasks t
      join public.members f on f.id = t.primary_owner_id and f.engagement = 'freelance' and f.status = 'active'
      join public.members c on c.id = app.coordinator_of(f.id) and c.status = 'active' and c.role = 'admin'
      where t.id = p_task_id
      union all
      select app.org_owner_id(t.org_id), 4
      from public.tasks t where t.id = p_task_id and t.approving_admin_id is null
    ) x
    where x.id is not null
    group by x.id
    order by min(x.ord));
$function$
;
revoke all on function app.upload_recipients(uuid) from public, anon, authenticated;
grant execute on function app.upload_recipients(uuid) to service_role;
CREATE OR REPLACE FUNCTION app.upload_size_text(p_bytes bigint)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case when coalesce(p_bytes, 0) >= 1000000000
              then to_char(p_bytes::numeric / 1000000000, 'FM999G999G990D0') || ' GB'
              else to_char(coalesce(p_bytes, 0)::numeric / 1000000, 'FM999G990D0') || ' MB' end;
$function$
;
revoke all on function app.upload_size_text(bigint) from public, anon, authenticated;
grant execute on function app.upload_size_text(bigint) to service_role;
CREATE OR REPLACE FUNCTION app.upload_stop_link(p_task_id uuid, p_reason text, p_actor uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_link public.upload_links;
begin
  update public.upload_links l
  set stopped_at = now(), stopped_by = p_actor, stop_reason = p_reason
  where l.task_id = p_task_id and l.stopped_at is null
  returning l.* into v_link;
  if v_link.id is null then
    return null;
  end if;
  insert into public.activity_log (org_id, actor_id, entity, entity_id, action, diff, meta)
  values (v_link.org_id, p_actor, 'upload_links', v_link.id, 'stopped',
    jsonb_build_object('stop_reason', jsonb_build_object('from', null, 'to', p_reason)),
    jsonb_build_object('task_id', v_link.task_id, 'stop_reason', p_reason));
  return v_link.id;
end;
$function$
;
revoke all on function app.upload_stop_link(uuid,text,uuid) from public, anon, authenticated;
grant execute on function app.upload_stop_link(uuid,text,uuid) to service_role;
