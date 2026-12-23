-- v7.5: the upload limits that pause, and what a hand-in's unfinished file holds (WORKFLOWS §5B.6, §5C;
-- DATA-MODEL §8a, §8b; the advisor's numbers of 22 Dec 2026, set so a real shoot never meets them).
--
-- 1. upload_file_start_v2: at most 120 files on their way per upload link (moved or started in the last
--    15 minutes): twelve phones sending ten at once. The next one waits its turn, never refused. One
--    person's 12 stays. And once a person's network details are erased, their next files carry none.
-- 2. handin_file_start: one person's 6 and the space guard count only files really on their way, by the
--    same 15 minutes, as the upload link already does.
-- 3. app.upload_housekeeping: a hand-in's file that has not finished in 8 days is failed (gave_up), as an
--    upload link's. Nothing in Drive is touched, and there is no shorter clean-up.
-- 4. upload_files_received: "Files received" names the senders only to someone who sees the Uploads card.
-- 5. upload_uploader_erase_network waits for a file that is just starting on the link, and erases it with
--    the rest. It takes its rows in the order the others do: the link, the files, the person.
--
-- Five functions re-created with the same signature; everything else in them is unchanged. Grants stay as
-- they are (create or replace keeps them); the comments say the new rules. Expand-only: no table or column
-- changes, and the running Worker calls them as before. pgTAP 201.

create or replace function public.upload_file_start_v2(p_token_hash bytea, p_device_key_hash bytea, p_name text, p_relative_path text, p_size_bytes bigint, p_mime_hint text, p_ip inet, p_user_agent text, p_space_step bigint, p_space_reserve bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  -- v7.5: network details erased (by the Owner, or after 90 days) stay erased: nothing this person
  -- sends later writes them again. Read here, after the wait for the link.
  if exists (select 1 from public.upload_uploaders u where u.id = v_up.id and u.network_erased_at is not null) then
    p_ip := null;
    v_ua := null;
  end if;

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
  -- Review 2, R1: the same file asked for again while its first start is still opening Google's
  -- session (a lost answer and its retry, a reload, two tabs): wait a moment and ask again, so two
  -- Workers never open two sessions for one file.
  if v_file.id is not null and v_file.state = 'uploading' and v_file.session_uri_encrypted is null
     and v_file.updated_at > now() - interval '60 seconds' then
    return jsonb_build_object('result', 'wait', 'seconds', 3, 'reason', 'busy');
  end if;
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
    -- finished stops counting after 10 minutes, and a session with no bytes for 15 minutes (its
    -- page went away; review 1, S8) stops counting too, so a reload is never "busy" for days.
    if (select count(*) from public.upload_files f
        where f.uploader_id = v_up.id and f.state = 'uploading' and f.id is distinct from v_file.id
          and ((f.session_uri_encrypted is not null
                and coalesce(f.last_moved_at, f.session_opened_at) > now() - interval '15 minutes')
               or (f.session_uri_encrypted is null and f.updated_at > now() - interval '10 minutes'))) >= 12 then
      return jsonb_build_object('result', 'wait', 'seconds', 30, 'reason', 'busy');
    end if;
    -- v7.5: at most 120 files on their way per link, whoever sends them. Only those that moved, or
    -- started, in the last 15 minutes count; the next one waits its turn, as for one person's 12.
    if (select count(*) from public.upload_files f
        where f.link_id = v_link.id and f.state = 'uploading' and f.id is distinct from v_file.id
          and greatest(f.last_moved_at, f.session_opened_at,
                       case when f.session_uri_encrypted is null then f.updated_at end)
              > now() - interval '15 minutes') >= 120 then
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
$function$;

create or replace function public.handin_file_start(p_task_id uuid, p_name text, p_relative_path text, p_size_bytes bigint, p_mime_hint text DEFAULT NULL::text, p_on_behalf_of uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor uuid;
  v_subject uuid;
  v_org uuid;
  v_task public.tasks;
  v_drive public.drive_account;
  v_name text := app.handin_clean_name(p_name);
  v_path text := app.handin_clean_path(p_relative_path);
  v_mime text := nullif(left(btrim(coalesce(p_mime_hint, '')), 100), '');
  v_version integer;
  v_row public.handin_files;
  v_free bigint;
  v_owner uuid;
begin
  select a.actor_id, a.subject_id, a.org_id into v_actor, v_subject, v_org
  from app.task_actor(p_task_id, p_on_behalf_of) a;
  v_task := app.task_lock(p_task_id, v_org);
  if v_task.state not in ('todo', 'in_progress', 'changes_requested') or v_task.archived_at is not null then
    perform app.fail('INVALID_STATE', 'Files can be added only while the task is open.');
  end if;
  -- v5.0 "Has hand-in" (owner 25 Nov 2026): only a task whose type takes a hand-in takes files.
  if not app.task_type_has_handin(p_task_id) then
    perform app.fail('INVALID_STATE', 'This type of task takes no hand-in files.');
  end if;
  select d.* into v_drive from public.drive_account d where d.org_id = v_org;
  if v_drive.org_id is null or v_drive.state <> 'connected' then
    perform app.fail('INVALID_STATE', 'Handing in files is off until the Owner reconnects Google Drive.');
  end if;
  if v_name is null then
    perform app.fail('VALIDATION', 'This file has no usable name.');
  end if;
  if p_size_bytes is null or p_size_bytes < 0 then
    perform app.fail('VALIDATION', 'This file''s size is unknown.');
  end if;
  v_version := app.handin_open_version(v_task.id);

  -- Already added (any adder): the same folder, name and size in this version.
  select h.* into v_row from public.handin_files h
  where h.task_id = v_task.id and h.version = v_version and h.state = 'done'
    and h.relative_path = v_path and h.name = v_name and h.size_bytes = p_size_bytes
  limit 1;
  if v_row.id is not null then
    return jsonb_build_object('outcome', 'already_added', 'file_id', v_row.id, 'version', v_version);
  end if;

  -- The same person's earlier try of this file, still on its way or failed: carry on with it.
  select h.* into v_row from public.handin_files h
  where h.task_id = v_task.id and h.version = v_version and h.added_by = v_actor
    and h.on_behalf_of is not distinct from p_on_behalf_of and h.state in ('uploading', 'failed')
    and h.relative_path = v_path and h.name = v_name and h.size_bytes = p_size_bytes
    and h.account_sub = v_drive.google_sub
  order by h.created_at desc limit 1
  for update;
  if v_row.id is not null then
    update public.handin_files
    set state = 'uploading', failed_reason = null, updated_at = now()
    where id = v_row.id;
    return jsonb_build_object('outcome', 'resume', 'file_id', v_row.id, 'version', v_version,
      'has_session', v_row.session_uri_encrypted is not null, 'name', v_name, 'relative_path', v_path,
      'size', p_size_bytes);
  end if;

  -- v7.5: only files really on their way count (bytes, a session or the start itself in the last 15
  -- minutes), here and in the space guard below: one a closed page left behind holds nothing up.
  if (select count(*) from public.handin_files h
      where h.task_id = v_task.id and h.added_by = v_actor and h.state = 'uploading'
        and greatest(h.last_moved_at, h.session_opened_at, h.updated_at) > now() - interval '15 minutes') >= 6 then
    return jsonb_build_object('outcome', 'wait', 'seconds', 5, 'version', v_version);
  end if;
  if (select count(*) from public.handin_files h
      where h.task_id = v_task.id and h.version = v_version and h.state <> 'left_out') >= 2000 then
    perform app.fail('VALIDATION', 'A hand-in holds at most 2,000 files.');
  end if;

  -- The space guard (v4.5 Q11): 10 GB kept free, and what is still on its way counts.
  if v_drive.quota_total_bytes is not null and v_drive.quota_used_bytes is not null then
    v_free := v_drive.quota_total_bytes - v_drive.quota_used_bytes - 10::bigint * 1024 * 1024 * 1024
      - coalesce((select sum(greatest(h.size_bytes - h.bytes_at_google, 0)) from public.handin_files h
                  where h.org_id = v_org and h.state = 'uploading'
                    and greatest(h.last_moved_at, h.session_opened_at, h.updated_at)
                        > now() - interval '15 minutes'), 0);
    if p_size_bytes > v_free then
      v_owner := app.org_owner_id(v_org);
      if not exists (select 1 from public.notifications n
                     where n.recipient_id = v_owner and n.kind = 'handin_space_held'
                       and n.created_at >= (app.today_ist()::timestamp at time zone 'Asia/Kolkata')) then
        perform app.notify(array[v_owner], 'handin_space_held', 'Studio Drive too full for a hand-in',
          format('%s couldn''t add a file to %s. Free up space in the studio''s Google Drive.',
                 app.member_name(v_subject), v_task.title),
          '/tasks/' || v_task.id, 'tasks', v_task.id, jsonb_build_object('task_id', v_task.id), v_actor);
      end if;
      return jsonb_build_object('outcome', 'space_full', 'version', v_version);
    end if;
  end if;

  insert into public.handin_files (org_id, task_id, version, added_by, on_behalf_of, name, relative_path,
                                   size_bytes, mime_hint, state, account_sub)
  values (v_org, v_task.id, v_version, v_actor, p_on_behalf_of, v_name, v_path, p_size_bytes, v_mime,
          'uploading', v_drive.google_sub)
  returning * into v_row;
  return jsonb_build_object('outcome', 'start', 'file_id', v_row.id, 'version', v_version, 'has_session', false,
    'name', v_name, 'relative_path', v_path, 'size', p_size_bytes);
end;
$function$;

create or replace function app.upload_housekeeping(p_now timestamp with time zone DEFAULT now())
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
  n_handins integer;
  n_handin_sessions integer;
  v_uploaders integer := 0;
  v_keys integer := 0;
  v_files integer := 0;
  v_gave_up integer := 0;
  v_sessions integer := 0;
  v_handins integer := 0;
  v_handin_sessions integer := 0;
  v_hits integer;
begin
  -- One organisation at a time, so each gets its own summary row (counts only).
  for v_org in select l.org_id from public.upload_links l union select h.org_id from public.handin_files h loop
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
    -- v7.5: a hand-in's file, by the same 8 days: failed, gave_up, as when its page gives up. Its
    -- session is cleared; nothing in Drive is touched. A later try of the same file reuses the row.
    update public.handin_files h
    set state = 'failed', failed_reason = 'gave_up', session_uri_encrypted = null, updated_at = p_now
    where h.org_id = v_org and h.state = 'uploading'
      and ((h.session_uri_encrypted is not null and h.session_opened_at < p_now - interval '8 days')
           or (h.session_uri_encrypted is null and h.updated_at < p_now - interval '8 days'));
    get diagnostics n_handins = row_count;
    update public.handin_files h set session_uri_encrypted = null
    where h.org_id = v_org and h.session_uri_encrypted is not null and h.session_opened_at < p_now - interval '8 days';
    get diagnostics n_handin_sessions = row_count;
    if n_uploaders + n_keys + n_files + n_gave_up + n_sessions + n_handins + n_handin_sessions > 0 then
      insert into public.activity_log (org_id, actor_id, entity, entity_id, action, diff, meta)
      values (v_org, null, 'upload_housekeeping', v_org, 'ran', '{}'::jsonb,
        jsonb_build_object('uploaders', n_uploaders, 'device_keys', n_keys, 'files', n_files,
                           'gave_up', n_gave_up, 'sessions', n_sessions,
                           'handin_gave_up', n_handins, 'handin_sessions', n_handin_sessions));
    end if;
    v_uploaders := v_uploaders + n_uploaders;
    v_keys := v_keys + n_keys;
    v_files := v_files + n_files;
    v_gave_up := v_gave_up + n_gave_up;
    v_sessions := v_sessions + n_sessions;
    v_handins := v_handins + n_handins;
    v_handin_sessions := v_handin_sessions + n_handin_sessions;
  end loop;
  -- Bookkeeping, not history (as cron_history_trim).
  delete from public.upload_rate_hits h where h.window_start < p_now - interval '1 day';
  get diagnostics v_hits = row_count;
  return jsonb_build_object('uploaders', v_uploaders, 'device_keys', v_keys, 'files', v_files,
    'gave_up', v_gave_up, 'sessions', v_sessions, 'handin_gave_up', v_handins,
    'handin_sessions', v_handin_sessions, 'rate_hits', v_hits);
end;
$function$;

create or replace function public.upload_files_received(p_link_id uuid, p_mark_done boolean, p_late_reason text)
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
  v_told uuid;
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
  -- v7.5: who sent them is said only to someone who sees the Uploads card (PERMISSIONS §2: the Owner and
  -- the task's Admins); anyone else reads how many and how much.
  v_told := case when v_primary.engagement = 'freelance' then app.coordinator_of(v_primary.id) else v_primary.id end;
  if v_told is distinct from app.org_owner_id(v_link.org_id) and not coalesce(v_told = any (app.upload_recipients(v_task.id)), false) then
    v_names := null;
  end if;
  perform app.notify(array[v_task.primary_owner_id], 'upload_files_received',
    format('Files received for %s: mark it done', v_task.title),
    format('%s %s · %s%s', v_files, case when v_files = 1 then 'file' else 'files' end,
           app.upload_size_text(v_bytes), coalesce(' from ' || v_names, '')),
    '/tasks/' || v_task.id, 'tasks', v_task.id, jsonb_build_object('task_id', v_task.id), v_caller);
  return 'primary_told';
end;
$function$;

-- 5. Erase, one at a time with a start --------------------------------------------------------------------
create or replace function public.upload_uploader_erase_network(p_uploader_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_caller public.members;
  v_up public.upload_uploaders;
begin
  select m.* into v_caller from app.current_member() m;
  if v_caller.id is null then
    perform app.fail('UNAUTHENTICATED', 'Your account is not active.');
  end if;
  -- v7.5: the link first, as a start, a name and a declaration take it. A file just starting there is waited
  -- for and erased below with the rest; one asked for later finds the details erased.
  perform 1 from public.upload_links l
  where l.id = (select u.link_id from public.upload_uploaders u where u.id = p_uploader_id and u.org_id = v_caller.org_id)
  for update;
  select u.* into v_up from public.upload_uploaders u
  where u.id = p_uploader_id and u.org_id = v_caller.org_id;
  if v_up.id is null or not app.task_visible(v_up.task_id) then
    perform app.fail('NOT_FOUND', 'This uploader does not exist.');
  end if;
  if not app.has_permission('uploads.network') then
    perform app.fail('FORBIDDEN', 'Only the Owner erases an uploader''s network details.');
  end if;
  if v_up.network_erased_at is not null and v_up.ip is null and v_up.user_agent is null
     and v_up.device_label is null
     and (v_up.device_key_hash is null
          or exists (select 1 from public.upload_links l where l.id = v_up.link_id and l.stopped_at is null))
     and not exists (select 1 from public.upload_files f where f.uploader_id = v_up.id
                     and (f.ip is not null or f.user_agent is not null)) then
    return false;
  end if;
  -- The files, then the person: the order a file's progress and its end take them in.
  update public.upload_files set ip = null, user_agent = null
  where uploader_id = v_up.id and (ip is not null or user_agent is not null);
  -- Review 1, S3: while the uploader's link still works, the device key stays, so the person's own
  -- page still knows them; it goes with the rest once the link has stopped (erase again then, or
  -- the 90-day housekeeping).
  update public.upload_uploaders u
  set ip = null, user_agent = null, device_label = null, network_erased_at = now(),
      device_key_hash = case
        when exists (select 1 from public.upload_links l where l.id = u.link_id and l.stopped_at is null)
          then u.device_key_hash
        else null end
  where u.id = v_up.id;
  insert into public.activity_log (org_id, actor_id, entity, entity_id, action, diff, meta)
  values (v_up.org_id, v_caller.id, 'upload_uploaders', v_up.id, 'network_erased', '{}'::jsonb,
    jsonb_build_object('task_id', v_up.task_id, 'uploader_id', v_up.id));
  return true;
end;
$function$;

-- What each says of itself ----------------------------------------------------------------------------------
comment on function public.upload_file_start_v2(bytea, bytea, text, text, bigint, text, inet, text, bigint, bigint) is
  'v4.5, service_role only: upload_file_start (see its comment) with the space guard''s step and reserve as '
  'parameters (S7): null is the decided 10 GB / 10 GB; a step is at least 1 GB, a reserve at least 0. '
  'Production''s Worker passes the decided values; staging may pass a test override (a free 15 GB test Drive '
  'can never take a file under 10 GB / 10 GB). Per link: 3,000 new files an hour and 10,000 an IST day (owner, '
  '10 Dec 2026), and v7.5 at most 120 on their way (moved or started in the last 15 minutes): the next waits, '
  'busy. No network detail is written for an uploader whose own were erased (v7.5).';
comment on function public.handin_file_start(uuid, text, text, bigint, text, uuid) is
  'v5.0: the caller (app.task_actor: an assignee, or a freelancer assignee''s coordinator) adds one file to the '
  'task''s open version while the task is open and Drive is connected. Outcomes: already_added (the same path, '
  'name and size is in Drive for this version, whoever added it), resume (the caller''s own earlier try), wait '
  '(6 of theirs on their way, v7.5: moved or started in the last 15 minutes), space_full (the Owner told once a '
  'IST day), start. The Worker then makes the folders and opens the Google session (service role).';
comment on function app.upload_housekeeping(timestamptz) is
  'v4.5 (WORKFLOWS §8 upload_housekeeping, Q12, plan I3), pg_cron daily at 03:20 IST: nulls ip, user_agent and '
  'device_label of uploaders and files made 90 or more IST days before p_now, and the device_key_hash of '
  'uploaders whose last activity is that old too, setting network_erased_at; marks a file still uploading on a '
  'session older than 8 days (or with no session for 8 days) failed, gave_up, with its history row and no '
  'notice (S5b, G1), and v7.5 a hand-in''s, without a row; clears session addresses older than 8 days; removes '
  'upload_rate_hits rows older than a day. Per organisation that changed, one summary history row (entity '
  'upload_housekeeping, action ran, counts only; the Owner reads it). Idempotent. Returns the counts.';
comment on function public.upload_files_received(uuid, boolean, text) is
  'v4.5 (WORKFLOWS §5B.5), uploads.manage and the task''s Admin: "All files received". Stops the link '
  '(stop_reason files_received, files_received_at/by) and writes the history row ''files_received'' (meta: '
  'files, bytes, uploaders, path). With p_mark_done and a caller who may mark Done (the task''s primary owner, '
  'or the current coordinator of a freelancer primary owner, as task_submit_done allows), it runs '
  'task_submit_done(task, null, p_late_reason, on_behalf_of) unchanged (REASON_REQUIRED past due_at) and '
  'returns ''marked_done''; otherwise the primary owner (a freelancer''s coordinator) gets '
  'upload_files_received, which names the senders only to someone who sees the Uploads card (v7.5), and it '
  'returns ''primary_told''. INVALID_STATE for a stopped link.';
comment on function public.upload_uploader_erase_network(uuid) is
  'v4.5 (plan I4), uploads.network (the Owner): nulls the uploader''s and their files'' ip and user_agent and the '
  'uploader''s device_label, and their device_key_hash once the link has stopped, and sets network_erased_at; '
  'nothing they send later writes the details again (v7.5, upload_file_start_v2). It waits for a file that is '
  'just starting on the link. History ''network_erased'' (who; no values). False and nothing written when nothing '
  'is left to erase. NOT_FOUND outside what the caller sees, FORBIDDEN without the key.';
