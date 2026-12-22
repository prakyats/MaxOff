-- Hand-in: a Put back always ends (22 Dec 2026; DATA-MODEL §8b.1, WORKFLOWS §5C).
-- A left-out file can be gone from Drive's trash: its 30 days are over, or somebody emptied it. Its Put
-- back then stayed owed for ever, and Mark done kept refusing "A file is still being put back", with no
-- way out. Now:
--  * a Put back that Drive did not do changes nothing: the step ends, the reason is stamped, the file is
--    left out as before the tap, and Put back can be tapped again;
--  * a file Drive no longer has (error 'gone') is not in the trash any more: nothing is left to put back,
--    or to trash; history handin_file_gone;
--  * Mark done waits only for a Put back that is really on its way: at most 2 minutes after the tap, never
--    one that failed. One that was cut off ends with Mark done.
-- Expand-only: two functions re-created with their signatures and grants; no table changes.

create or replace function public.handin_cleanup_done(p_file_id uuid, p_ok boolean, p_error text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.handin_files;
begin
  select h.* into v from public.handin_files h where h.id = p_file_id for update;
  if v.id is null or v.cleanup is null then
    return;
  end if;
  if not p_ok and p_error = 'gone' and v.cleanup in ('trash', 'untrash') then
    update public.handin_files
    set cleanup = null, trashed_at = null, cleanup_failed_at = now(), cleanup_error = 'gone', updated_at = now()
    where id = v.id;
    -- Found by the Worker, not done by anyone: no actor.
    insert into public.activity_log (org_id, actor_id, entity, entity_id, action, meta)
    values (v.org_id, null, 'tasks', v.task_id, 'handin_file_gone',
            jsonb_build_object('file_id', v.id, 'name', v.name, 'version', v.version));
    return;
  end if;
  if not p_ok then
    update public.handin_files
    set cleanup = case when v.cleanup = 'untrash' then null else v.cleanup end,
        cleanup_failed_at = now(), cleanup_error = left(coalesce(p_error, 'Drive did not answer.'), 200),
        updated_at = now()
    where id = v.id;
    return;
  end if;
  if v.cleanup = 'untrash' then
    update public.handin_files
    set state = 'done', left_out_at = null, left_out_by = null, trashed_at = null, cleanup = null,
        cleanup_failed_at = null, cleanup_error = null, updated_at = now()
    where id = v.id;
    insert into public.activity_log (org_id, actor_id, entity, entity_id, action, meta)
    values (v.org_id, v.left_out_by, 'tasks', v.task_id, 'handin_file_put_back',
            jsonb_build_object('file_id', v.id, 'name', v.name, 'version', v.version));
  else
    update public.handin_files
    set cleanup = null, cleanup_failed_at = null, cleanup_error = null, cancel_session_encrypted = null,
        trashed_at = case when v.cleanup = 'trash' then now() else trashed_at end, updated_at = now()
    where id = v.id;
    if v.cleanup = 'trash' then
      insert into public.activity_log (org_id, actor_id, entity, entity_id, action, meta)
      values (v.org_id, v.left_out_by, 'tasks', v.task_id, 'handin_file_trashed',
              jsonb_build_object('file_id', v.id, 'name', v.name, 'version', v.version));
    end if;
  end if;
end;
$$;
revoke all on function public.handin_cleanup_done(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.handin_cleanup_done(uuid, boolean, text) to service_role;
comment on function public.handin_cleanup_done(uuid, boolean, text) is
  'v5.0, owner 18 Dec; 22 Dec: a Put back always ends (service role): the outcome of a file''s Drive step. '
  'Done: the step is cleared (a trash stamps trashed_at, history handin_file_trashed; an untrash makes the '
  'file done again, history handin_file_put_back). Not done: a trash or a cancel is stamped and kept for Try '
  'again; a Put back ends, the file left out as before the tap. Error gone: Drive no longer has the file, so '
  'nothing is owed and trashed_at is cleared (history handin_file_gone).';

create or replace function app.handin_on_submission()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and tg_when = 'BEFORE' then
    if exists (select 1 from public.handin_files h
               where h.task_id = new.task_id and h.version = new.version and h.cleanup = 'untrash'
                 and h.cleanup_failed_at is null and h.updated_at > now() - interval '2 minutes') then
      perform app.fail('INVALID_STATE', 'A file is still being put back. Try again in a moment.');
    end if;
    -- One that failed or was cut off ends here: the file stays left out of what is handed in.
    update public.handin_files h
    set cleanup = null, cleanup_failed_at = coalesce(h.cleanup_failed_at, now()),
        cleanup_error = coalesce(h.cleanup_error, 'Drive did not answer.'), updated_at = now()
    where h.task_id = new.task_id and h.version = new.version and h.cleanup = 'untrash';
    return new;
  end if;
  update public.handin_redo r set redone_in = new.version
  where r.task_id = new.task_id and r.redone_in is null
    and (select h.version from public.handin_files h where h.id = r.file_id) < new.version;
  return null;
end;
$$;
-- Its rights are not repeated here: create or replace keeps them as they are.
