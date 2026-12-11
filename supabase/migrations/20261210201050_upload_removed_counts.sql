-- v4.5.1 (owner's staging check of v4.5.0, 10 Dec 2026), two upload functions re-created:
--   F1 upload_drive_seen: a file found gone (binned or deleted in Drive) frees the 10-minute check
--      wait of the task's other received files checked more than two minutes ago, so the next
--      check asks Drive about them at once (the sheet showed rows 1-100 "Done" with 101-118
--      "Removed in Drive" for one binned folder).
--   F2 upload_card: a file removed in Drive is not received: the card's files and bytes, and each
--      person's bytes done and total, leave it out (it read "236 of 236 files · 725 MB" while
--      Drive held 118 files, 363 MB). files_removed is unchanged and shown on its own line.
-- Bodies are the 20261210092359 ones with only those changes; grants unchanged.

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
           -- v4.5.1 F2: a file removed in Drive is not received: its bytes count in neither figure.
           coalesce(sum(f.size_bytes) filter (where f.state = 'done'), 0) as bytes_done,
           coalesce(sum(f.size_bytes) filter (where f.state <> 'missing_in_drive'), 0) as bytes_total,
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
         coalesce(sum(p.files_done) filter (where p.link_id = v_link.id), 0),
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
    -- v4.5.1 F1: a file gone usually means its folder went (binned or deleted): the task's other
    -- received files checked more than two minutes ago are asked again at once, not after their
    -- 10-minute wait, so a sheet never shows "Done" beside "Removed in Drive" for one folder.
    -- Files checked in the last two minutes (this sheet's own pass) keep their answer.
    update public.upload_files
    set drive_checked_at = null
    where task_id = v_file.task_id and id <> v_file.id and state = 'done'
      and drive_checked_at < p_at - interval '2 minutes';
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
