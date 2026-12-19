-- v5.0 hand-in, the owner's re-walk (19 Dec 2026; DATA-MODEL §8b.1): a file left out while it still
-- read "Uploading" can already be finished at Google (the last chunk answered, the browser's finish
-- call on its way). Its Drive file then exists, so the Leave out owes a TRASH, never "nothing kept".
-- The Worker calls this when it learns the file's id: from the session's own answer, from the folder,
-- or from a finish call that lands after the Leave out. Expand-only: one new service-role function.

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
