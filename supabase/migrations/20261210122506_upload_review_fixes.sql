-- v4.5, the independent reviews of 10 Dec 2026 (after 20261210092359_upload_walk_fixes reached
-- staging, which stays as it was): every change since that push, in a migration of its own.
-- Review 1: M1 (bad links counted only for tokens that match no link), S3 (Erase keeps the device
-- key while the link works), S8 (C4 ignores sessions quiet for 15 minutes), S10 (no "looks
-- finished" before the declared batch). Review 2: R1 (no double start: a start waits while the
-- first is opening its session; the session is stored first writer wins). The owner's per-task
-- folder sharing (drive_folders.shared_at). Functions re-created here keep their grants.

-- upload_file_start_v2, as in 20261210092359 with R1 and S8.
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

-- Review 1, M1 (10 Dec 2026): whether a token belongs to any link, stopped or replaced included. The
-- Worker counts a bad-link attempt (plan C1) only for a token that matches no link, so an uploader
-- whose link was just stopped or replaced is never blocked from the studio's new link; every bad
-- link still gets the one answer (plan A6).
create or replace function public.upload_token_known(p_token_hash bytea)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_token_hash is not null
     and exists (select 1 from public.upload_links l where l.token_hash = p_token_hash);
$$;
comment on function public.upload_token_known(bytea) is
  'v4.5 review 1 (M1), service_role only: true when the token hash is any link''s, stopped or replaced '
  'included; the Worker counts a bad-link attempt only when it is not.';
revoke all on function public.upload_token_known(bytea) from public, anon, authenticated;
grant execute on function public.upload_token_known(bytea) to service_role;

-- Review 2, R1: a file's session, first writer wins. The Worker stores the session it opened; if
-- another start stored one first, that one is kept and returned (the Worker hands it to the page
-- instead of its own, which is never used, so Drive gets one copy). `p_replace` is for a session
-- Google lost (review 1, S12): the new one replaces it. Returns the sealed session now stored.
-- `upload_session_set` stays as it was (expand-only).
create or replace function public.upload_session_put(
  p_file_id uuid,
  p_account_sub text,
  p_drive_parent_id text,
  p_session_uri_encrypted text,
  p_replace boolean default false
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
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
  if v_file.session_uri_encrypted is not null and not coalesce(p_replace, false) then
    return v_file.session_uri_encrypted;
  end if;
  update public.upload_files
  set account_sub = btrim(p_account_sub), drive_parent_id = btrim(p_drive_parent_id),
      session_uri_encrypted = p_session_uri_encrypted, session_opened_at = now(), last_moved_at = now(),
      bytes_at_google = 0, bytes_reported = 0
  where id = v_file.id;
  -- WORKFLOWS §5B.6: the first file Google accepts ends a daily-limit pause.
  update public.upload_links
  set paused_until = null, pause_step = 0, paused_day = null
  where id = v_file.link_id and (paused_until is not null or pause_step <> 0);
  return p_session_uri_encrypted;
end;
$$;
comment on function public.upload_session_put(uuid, text, text, text, boolean) is
  'v4.5 review 2 (R1), service_role only: stores a file''s Google session, first writer wins (returns '
  'the one kept); p_replace replaces a session Google lost.';
revoke all on function public.upload_session_put(uuid, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.upload_session_put(uuid, text, text, text, boolean) to service_role;

-- Owner, 10 Dec 2026: a task's Drive folder is shared "anyone with the link can view" (never the
-- MaxOff top folder, Clients or a month), so the task's Admins open the received files from the
-- task without the studio's Google account; the link is shown only on the task's Uploads card.
-- `shared_at` records it, so Google is asked once per folder.
alter table public.drive_folders add column shared_at timestamptz null;
comment on column public.drive_folders.shared_at is
  'v4.5 (owner, 10 Dec 2026): when this task folder was shared as anyone-with-the-link can view; null '
  'for every other folder and before it is shared.';

create or replace function public.drive_folder_mark_shared(p_org uuid, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.drive_folders f set shared_at = coalesce(f.shared_at, now())
  where f.id = p_id and f.org_id = p_org and f.kind = 'task';
  if not found then
    perform app.fail('NOT_FOUND', 'No such task folder in this organisation.');
  end if;
end;
$$;
comment on function public.drive_folder_mark_shared(uuid, uuid) is
  'v4.5 (owner, 10 Dec 2026), service_role only: records that a task folder is shared with its link '
  '(the first time is kept); NOT_FOUND for another organisation''s folder or one that is not a task''s.';
revoke all on function public.drive_folder_mark_shared(uuid, uuid) from public, anon, authenticated;
grant execute on function public.drive_folder_mark_shared(uuid, uuid) to service_role;

-- upload_signals, as in 20261210092359 (section 99) with S10.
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
           -- Review 1, S10: the whole batch the page declared, not only the files started.
           greatest((select count(*) from public.upload_files x where x.uploader_id = u.id),
                    coalesce(u.declared_files, 0)) as total_n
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
       -- Review 1, S10: never while files the page declared have still to reach the server.
       and count(*) >= coalesce(u.declared_files, 0)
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

-- upload_uploader_erase_network, as in 20261210092359 (section 99) with S3.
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
     and v_up.device_label is null
     and (v_up.device_key_hash is null
          or exists (select 1 from public.upload_links l where l.id = v_up.link_id and l.stopped_at is null))
     and not exists (select 1 from public.upload_files f where f.uploader_id = v_up.id
                     and (f.ip is not null or f.user_agent is not null)) then
    return false;
  end if;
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
  update public.upload_files set ip = null, user_agent = null
  where uploader_id = v_up.id and (ip is not null or user_agent is not null);
  insert into public.activity_log (org_id, actor_id, entity, entity_id, action, diff, meta)
  values (v_up.org_id, v_caller.id, 'upload_uploaders', v_up.id, 'network_erased', '{}'::jsonb,
    jsonb_build_object('task_id', v_up.task_id, 'uploader_id', v_up.id));
  return true;
end;
$function$
;


-- Review 2, R8: the folder claims use the database's clock, never the request's (a slow request
-- could take a live claim over, or hold one too long); `p_now` stays in the signature, unused.
create or replace function public.drive_folder_claim(p_org uuid, p_account_sub text, p_key text, p_now timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claim public.drive_folder_claims;
begin
  if p_org is null or p_account_sub is null or p_key is null or length(p_key) not between 1 and 1200
     then
    perform app.fail('VALIDATION', 'A folder claim needs its organisation, account and key.');
  end if;
  insert into public.drive_folder_claims (org_id, account_sub, claim_key, state, claimed_at)
  values (p_org, p_account_sub, p_key, 'making', now())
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
  if v_claim.claimed_at <= now() - interval '60 seconds' then
    update public.drive_folder_claims set claimed_at = now()
    where account_sub = p_account_sub and claim_key = p_key;
    return jsonb_build_object('state', 'yours');
  end if;
  return jsonb_build_object('state', 'wait');
end;
$$;

create or replace function public.drive_folder_claim_done(p_org uuid, p_account_sub text, p_key text,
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
  set state = 'made', drive_folder_id = p_drive_folder_id, made_at = now()
  where account_sub = p_account_sub and claim_key = p_key;
  return p_drive_folder_id;
end;
$$;

-- Review 2, R8: a run whose folder could not be made lets its claim go at once, so the next run
-- makes the folder instead of waiting 60 s. Never touches a made claim.
create or replace function public.drive_folder_claim_release(p_org uuid, p_account_sub text, p_key text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.drive_folder_claims c set claimed_at = now() - interval '1 hour'
  where c.org_id = p_org and c.account_sub = p_account_sub and c.claim_key = p_key and c.state = 'making';
$$;
comment on function public.drive_folder_claim_release(uuid, text, text) is
  'v4.5 review 2 (R8), service_role only: lets a making claim go after its folder could not be made, '
  'so the next run takes it over at once. A made claim is left as it is.';
revoke all on function public.drive_folder_claim_release(uuid, text, text) from public, anon, authenticated;
grant execute on function public.drive_folder_claim_release(uuid, text, text) to service_role;

-- Review 2, R6: fewer round trips per call. One call answers both of a network's checks (the
-- bad-link block, read only, and this call's own hit; and the open, for `resolve`) instead of two
-- or three; the limits themselves are upload_rate_hit's, unchanged.
create or replace function public.upload_rate_gate(p_key_hash bytea, p_at timestamptz, p_open boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bad timestamptz;
begin
  if p_key_hash is null or octet_length(p_key_hash) <> 32 or p_at is null then
    perform app.fail('VALIDATION', 'A rate gate needs a 32-byte key hash and its time.');
  end if;
  select max(h.blocked_until) into v_bad from public.upload_rate_hits h
  where h.bucket = 'bad_link' and h.key_hash = p_key_hash and h.blocked_until > p_at;
  return jsonb_build_object(
    'bad_link', v_bad,
    'call', public.upload_rate_hit('call', p_key_hash, p_at),
    'open', case when coalesce(p_open, false) then public.upload_rate_hit('open', p_key_hash, p_at) end);
end;
$$;
comment on function public.upload_rate_gate(bytea, timestamptz, boolean) is
  'v4.5 review 2 (R6), service_role only: a network''s bad-link block (read only), this call''s hit '
  '(and an open''s, with p_open), in one call: {bad_link, call, open}, each the time blocked until or null.';
revoke all on function public.upload_rate_gate(bytea, timestamptz, boolean) from public, anon, authenticated;
grant execute on function public.upload_rate_gate(bytea, timestamptz, boolean) to service_role;

-- Review 2, R6: the quota reading is claimed, not only found stale: the start that claims it stamps
-- the time at once, so parallel starts never all ask Google, and a reading Google could not give
-- (or an account with no limit) is not asked for again on every start. upload_quota_stale stays.
create or replace function public.upload_quota_claim(p_token_hash bytea, p_max_age interval)
returns uuid
language sql
volatile
security definer
set search_path = ''
as $$
  update public.drive_account a set quota_checked_at = now()
  from public.upload_links l
  where l.token_hash = p_token_hash and l.stopped_at is null and a.org_id = l.org_id
    and a.state = 'connected'
    and (a.quota_checked_at is null
         or a.quota_checked_at < now() - greatest(coalesce(p_max_age, interval '5 minutes'), interval '1 minute'))
  returning a.org_id;
$$;
comment on function public.upload_quota_claim(bytea, interval) is
  'v4.5 review 2 (R6), service_role only: claims the quota reading of an alive link''s connected Drive '
  'when older than p_max_age (at least 1 minute): stamps it now and returns the organisation, else null.';
revoke all on function public.upload_quota_claim(bytea, interval) from public, anon, authenticated;
grant execute on function public.upload_quota_claim(bytea, interval) to service_role;

-- Review 2, R7: the watch asks Google about a quiet session less often as it stays quiet: every
-- 2 minutes in its first hour of silence, then every 30 minutes (a session left for days was asked
-- ~5,700 times); and at most 100 a run (each is a Google call from one Worker request).
create or replace function public.upload_watch_due(p_now timestamptz)
returns table(file_id uuid, org_id uuid, account_sub text, session_uri_encrypted text, size_bytes bigint,
              bytes_at_google bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select f.id, f.org_id, f.account_sub, f.session_uri_encrypted, f.size_bytes, f.bytes_at_google
  from public.upload_files f
  join public.drive_account a on a.org_id = f.org_id and a.state = 'connected'
  where f.state = 'uploading' and f.session_uri_encrypted is not null
    and f.updated_at <= p_now - case
          when coalesce(f.last_moved_at, f.session_opened_at) < p_now - interval '1 hour'
            then interval '30 minutes'
          else interval '2 minutes' end
  order by f.updated_at, f.id
  limit 100;
$$;

-- Review 3, R3 (advisor 10 Dec 2026: a binned folder is emptied by Google after 30 days, so files
-- opened into it would be lost): a cached folder found binned or deleted is made again and its row
-- pointed at the new one. A task folder made again is shared again (its shared_at cleared).
create or replace function public.drive_folder_replace(p_org uuid, p_id uuid, p_drive_folder_id text)
returns public.drive_folders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.drive_folders;
begin
  if length(btrim(coalesce(p_drive_folder_id, ''))) not between 1 and 255 then
    perform app.fail('VALIDATION', 'A Drive folder id needs 1 to 255 characters.');
  end if;
  update public.drive_folders f
  set drive_folder_id = btrim(p_drive_folder_id), shared_at = null
  where f.id = p_id and f.org_id = p_org
  returning * into v_row;
  if v_row.id is null then
    perform app.fail('NOT_FOUND', 'That folder is not cached here.');
  end if;
  return v_row;
end;
$$;
comment on function public.drive_folder_replace(uuid, uuid, text) is
  'v4.0 review, re-created v4.5 review 3 (R3), service_role only: points a cached folder''s key at a '
  'new Drive folder after the cached one was found gone (binned or deleted in Drive), and clears '
  'shared_at so a task folder made again is shared again. The key, the row and its children stay.';
revoke all on function public.drive_folder_replace(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.drive_folder_replace(uuid, uuid, text) to service_role;

create function public.upload_folder_replace(
  p_uploader_id uuid, p_account_sub text, p_relative_path text, p_drive_folder_id text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_path text := app.upload_clean_path(p_relative_path);
  v_id text;
begin
  if length(btrim(coalesce(p_drive_folder_id, ''))) not between 1 and 255 then
    perform app.fail('VALIDATION', 'A Drive folder id needs 1 to 255 characters.');
  end if;
  update public.upload_folders d set drive_folder_id = btrim(p_drive_folder_id)
  where d.uploader_id = p_uploader_id and d.account_sub = btrim(coalesce(p_account_sub, ''))
    and d.relative_path = v_path
  returning d.drive_folder_id into v_id;
  if v_id is null then
    perform app.fail('NOT_FOUND', 'That folder is not cached for this uploader.');
  end if;
  return v_id;
end;
$$;
comment on function public.upload_folder_replace(uuid, text, text, text) is
  'v4.5 review 3 (R3), service_role only: points an uploader''s cached folder (uploader, account, '
  'path) at a new Drive folder after the cached one was found binned or deleted; NOT_FOUND when '
  'nothing is cached there. Returns the new Drive id.';
revoke all on function public.upload_folder_replace(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.upload_folder_replace(uuid, text, text, text) to service_role;
