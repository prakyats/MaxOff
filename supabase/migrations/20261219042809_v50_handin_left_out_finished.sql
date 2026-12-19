-- v5.0 hand-in, the owner's re-walk (19 Dec 2026; DATA-MODEL §8b.1): a file left out while it still
-- read "Uploading" can already be finished at Google (the last chunk answered, the browser's finish
-- call on its way). Its Drive file then exists, so the Leave out owes a TRASH, never "nothing kept".
-- The Worker calls this when it learns the file's id: from the session's own answer, from the folder,
-- or from a finish call that lands after the Leave out. When the folder cannot tell (a file with its
-- name but another size, or several with its name), nothing is trashed and the file reads "left out,
-- check Drive" (advisor's guard): handin_versions is re-created with that one more per-file fact.
-- Expand-only: one new service-role function, handin_versions re-created with its signature.

create or replace function public.handin_left_out_finished(p_file_id uuid, p_drive_file_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.handin_files;
begin
  if nullif(btrim(coalesce(p_drive_file_id, '')), '') is null then
    perform app.fail('VALIDATION', 'A Drive file id is needed.');
  end if;
  select h.* into v from public.handin_files h where h.id = p_file_id for update;
  if v.id is null then
    perform app.fail('NOT_FOUND', 'This file does not exist.');
  end if;
  -- Only a left-out file; one already trashed (or owed a trash or a put back) is left as it is.
  if v.state <> 'left_out' or v.trashed_at is not null or v.cleanup in ('trash', 'untrash') then
    return false;
  end if;
  update public.handin_files
  set drive_file_id = coalesce(v.drive_file_id, p_drive_file_id), cleanup = 'trash',
      cancel_session_encrypted = null, cleanup_failed_at = null, cleanup_error = null,
      updated_at = now()
  where id = v.id;
  return true;
end;
$$;
revoke all on function public.handin_left_out_finished(uuid, text) from public, anon, authenticated;
grant execute on function public.handin_left_out_finished(uuid, text) to service_role;
comment on function public.handin_left_out_finished(uuid, text) is
  'v5.0, owner''s re-walk 19 Dec (service role): a left-out file found finished at Google (its session '
  'complete, the file in its folder, or a finish call after the Leave out) records its Drive id and owes '
  'a trash instead of a cancel. The Worker then trashes it (handin_cleanup_done stamps trashed_at).';

-- The read: one more per-file fact, check_drive (re-created; the same signature and grants).
create or replace function public.handin_versions(p_task_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me public.members;
  v_task public.tasks;
  v_reviewer boolean;
  v_open integer;
  v_sub text;
  v_drive text;
  v_task_folder text;
begin
  select m.* into v_me from app.current_member() m;
  if v_me.id is null then
    perform app.fail('UNAUTHENTICATED', 'Your account is not active.');
  end if;
  if not app.task_visible(p_task_id) then
    perform app.fail('NOT_FOUND', 'This task does not exist.');
  end if;
  select t.* into v_task from public.tasks t where t.id = p_task_id;
  v_reviewer := app.upload_manager(p_task_id);
  v_open := app.handin_open_version(p_task_id);
  select a.state, a.google_sub into v_drive, v_sub from public.drive_account a where a.org_id = v_task.org_id;
  if v_reviewer then
    select f.drive_folder_id into v_task_folder from public.drive_folders f
    where f.org_id = v_task.org_id and f.kind = 'task' and f.task_id = p_task_id and f.account_sub = v_sub
    limit 1;
  end if;

  return jsonb_build_object(
    'open_version', v_open,
    'task_open', v_task.state in ('todo', 'in_progress', 'changes_requested') and v_task.archived_at is null,
    'can_add', app.handin_can_add(p_task_id),
    'drive', coalesce(v_drive, 'never'),
    'reviewer', v_reviewer,
    -- Owner 18 Dec: one task folder (no v‹n› folders); for the Owner and the task's Admins only.
    'task_folder_id', v_task_folder,
    'versions', coalesce((
      select jsonb_agg(v order by (v ->> 'version')::int desc)
      from (
        select jsonb_build_object(
          'version', vn.version,
          'handed_in', s.id is not null,
          'submission_id', s.id,
          'submitted_at', s.at,
          'submitted_by', s.submitted_by,
          'on_behalf_of', s.on_behalf_of,
          -- The task folder; a version folder made before 18 Dec (staging tests) when no task folder is cached.
          'folder_id', case when v_reviewer then coalesce(v_task_folder, (
             select f.drive_folder_id from public.handin_folders f
             where f.task_id = p_task_id and f.version = vn.version and f.relative_path = ''
               and f.account_sub = v_sub)) end,
          'files', coalesce((
            select jsonb_agg(jsonb_build_object(
              'id', h.id,
              'name', h.name,
              'drive_name', h.drive_name,
              'relative_path', h.relative_path,
              'size', h.size_bytes,
              'state', h.state,
              'failed_reason', h.failed_reason,
              'bytes', greatest(h.bytes_at_google, h.bytes_reported),
              'added_by', h.added_by,
              'on_behalf_of', h.on_behalf_of,
              'mine', h.added_by = v_me.id,
              'done_at', h.done_at,
              'left_out_at', h.left_out_at,
              'left_out_by', h.left_out_by,
              'trashed_at', h.trashed_at,
              'cleanup', h.cleanup,
              'cleanup_failed', h.cleanup_failed_at is not null,
              -- The re-walk guard (19 Dec): a left-out upload MaxOff could not match to exactly one
              -- file in Drive: nothing trashed, "check Drive".
              'check_drive', h.cleanup_error = 'check_drive',
              'check_kind', h.check_kind,
              'after_handin', s.id is not null and h.submission_id is null and h.state = 'done',
              'redo', exists (select 1 from public.handin_redo r where r.file_id = h.id),
              'redone_in', (select max(r.redone_in) from public.handin_redo r where r.file_id = h.id),
              'moved_earlier', exists (select 1 from public.handin_redo r where r.file_id = h.id and r.moved_at is not null),
              'drive_file_id', case when v_reviewer then h.drive_file_id end)
              order by h.relative_path, h.name, h.created_at)
            from public.handin_files h where h.task_id = p_task_id and h.version = vn.version), '[]'::jsonb)) v
        from (select s2.version from public.task_submissions s2 where s2.task_id = p_task_id
              union
              select h2.version from public.handin_files h2 where h2.task_id = p_task_id) vn
        left join public.task_submissions s on s.task_id = p_task_id and s.version = vn.version
      ) x), '[]'::jsonb));
end;
$$;
revoke all on function public.handin_versions(uuid) from public, anon;
grant execute on function public.handin_versions(uuid) to authenticated, service_role;
comment on function public.handin_versions(uuid) is
  'v5.0: a task''s hand-in versions and their files, newest first, for anyone who sees the task '
  '(NOT_FOUND otherwise). drive_file_id and the task folder''s id only for app.upload_manager (the Owner '
  'and the task''s Admins, Q6); never a session address. Owner 18 Dec: per file its name in Drive, the '
  'trash and Drive-step state, whether it was ticked to redo and in which version it was redone; 19 Dec: '
  'check_drive, a left-out upload MaxOff could not match to exactly one file in Drive.';
