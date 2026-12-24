-- v5.5, uploads in one place: a version that was sent back still says to whoever is on the task how many of its files
-- came by the upload link ("1 file received by link"). They read that number while the version was the one in view, and
-- lost it with the next version. The number alone: no name, no link, no size (the owner, 22 Dec 2026: "only the number").
-- The same function as in 20261223170000, with that one key more; nothing is stored or changed.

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
  v_with_people boolean;
  v_part boolean;
  v_marks_done boolean;
  v_sending integer;
  v_received integer;
  -- The version in view: the open one, or the last one handed in.
  v_view integer;
  -- Why the viewer can't add files this way now; null when they can (app.upload_way).
  v_no_files text;
  v_no_link text;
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
  v_no_files := app.upload_way(p_task_id, 'files');
  v_no_link := app.upload_way(p_task_id, 'link');
  v_open := app.handin_open_version(p_task_id);
  select a.state, a.google_sub into v_drive, v_sub from public.drive_account a where a.org_id = v_task.org_id;
  if v_reviewer then
    select f.drive_folder_id into v_task_folder from public.drive_folders f
    where f.org_id = v_task.org_id and f.kind = 'task' and f.task_id = p_task_id and f.account_sub = v_sub
    limit 1;
  end if;
  v_with_people := v_task.state in ('todo', 'in_progress', 'changes_requested') and v_task.archived_at is null;
  -- v5.5: what the viewer may do with a file, as app.handin_file_for_change decides it: their own while they
  -- have a part in the task, any as the primary owner (or a freelancer primary's coordinator).
  v_marks_done := v_me.engagement = 'permanent' and app.has_permission('tasks.work')
    and (v_task.primary_owner_id = v_me.id
         or exists (select 1 from public.members f where f.id = v_task.primary_owner_id and f.engagement = 'freelance'
                    and f.status = 'active' and app.coordinator_of(f.id) = v_me.id));
  v_part := v_marks_done or v_no_files is distinct from 'not_yours';
  -- People outside whose files are on their way by the upload link right now.
  select count(distinct f.uploader_id) into v_sending from public.upload_files f
  where f.task_id = p_task_id and f.state = 'uploading'
    and app.upload_moving(f.last_moved_at, f.session_opened_at, f.created_at);
  v_view := case when v_with_people then v_open else greatest(v_open - 1, 1) end;
  select count(*) into v_received from public.upload_files f
  where f.task_id = p_task_id and f.state = 'done' and f.version = v_view;

  return jsonb_build_object(
    'open_version', v_open,
    'task_open', v_with_people,
    'can_add', coalesce(v_no_files, '') not in ('not_yours', 'no_files'),
    'drive', coalesce(v_drive, 'never'),
    'reviewer', v_reviewer,
    -- v5.5: the ways the viewer may add files now, by the rule the writes ask (app.upload_way); why not, only
    -- when the way is theirs at all.
    'choices', jsonb_build_object(
      'files', jsonb_build_object('shown', v_no_files is null,
        'reason', case when v_no_files in ('task_closed', 'drive_off', 'too_many') then v_no_files end),
      'link', jsonb_build_object('shown', v_no_link is null,
        'reason', case when v_no_link in ('task_closed', 'drive_off') then v_no_link end)),
    -- All that whoever is on the task, but not one of its Admins, is told of the upload link: a number, and whether more
    -- are coming. Somebody who may only look reads nothing of it.
    'received', case when v_part and not v_reviewer and (v_received > 0 or v_sending > 0)
                     then jsonb_build_object('files', v_received, 'more', v_sending > 0) end,
    'link_sending', case when v_reviewer then v_sending end,
    -- Whose uploads Mark done waits for (app.handin_waits_for says it in words).
    'waiting', coalesce((
      select jsonb_agg(jsonb_build_object('member_id', x.added_by, 'name', app.member_name(x.added_by),
                                          'files', x.files, 'mine', x.added_by = v_me.id)
                       order by x.added_by = v_me.id desc, app.member_name(x.added_by))
      from (select h.added_by, count(*) as files from public.handin_files h
            where h.task_id = p_task_id and h.version = v_open and app.handin_on_its_way(h)
            group by h.added_by) x), '[]'::jsonb),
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
              -- Refused by Drive, or cut off: it takes seconds.
              'cleanup_failed', h.cleanup_failed_at is not null
                or (h.cleanup is not null and h.updated_at < now() - interval '2 minutes'),
              -- The re-walk guard (19 Dec): a left-out upload MaxOff could not match to exactly one
              -- file in Drive: nothing trashed, "check Drive".
              'check_drive', h.cleanup_error = 'check_drive',
              'check_kind', h.check_kind,
              'after_handin', s.id is not null and h.submission_id is null and h.state = 'done'
                and not app.upload_was_gone(h.missing_seen_at, h.done_at, s.id),
              'handed_in', h.submission_id is not null,
              'redo', exists (select 1 from public.handin_redo r where r.file_id = h.id),
              'redone_in', (select max(r.redone_in) from public.handin_redo r where r.file_id = h.id),
              'moved_earlier', exists (select 1 from public.handin_redo r where r.file_id = h.id and r.moved_at is not null),
              -- One on its way may still name the damaged copy it replaces.
              'drive_file_id', case when v_reviewer and h.state not in ('failed', 'uploading') then h.drive_file_id end,
              'stuck', h.state = 'uploading' and not app.handin_on_its_way(h),
              -- Google takes no new file today: it waits for that, not for its page.
              'at_limit', h.state = 'uploading' and h.google_limit_at is not null,
              'can_leave_out', v_part and (h.added_by = v_me.id or v_marks_done) and v_with_people
                and h.version = v_open and h.state in ('uploading', 'failed', 'done'),
              'can_put_back', v_part and (h.added_by = v_me.id or v_marks_done) and v_with_people
                and h.version = v_open and h.state = 'left_out' and h.trashed_at is not null and h.cleanup is null
                -- What arrived damaged isn't brought back: the file is added again.
                and (h.md5_page = h.md5_drive) is not false,
              -- A trash or a cancel Drive refused, or that was cut off, can be tried again after Mark done too; a Put
              -- back while open.
              'can_retry', v_part and (h.added_by = v_me.id or v_marks_done) and h.state = 'left_out'
                and case h.cleanup when 'untrash' then v_with_people and h.version = v_open
                                   else h.cleanup is not null and h.cleanup_error is distinct from 'check_drive'
                                        and (h.cleanup_failed_at is not null or h.updated_at < now() - interval '2 minutes') end)
              order by h.relative_path, h.name, h.created_at)
            from public.handin_files h where h.task_id = p_task_id and h.version = vn.version), '[]'::jsonb))
          -- v5.5: what came by the upload link, for the task's Admins only: nobody else's answer has this key.
          || case when v_reviewer then jsonb_build_object('link', app.handin_link_files(p_task_id, vn.version, s.id))
                  -- Whoever is on the task reads how many for a version that isn't in view any more, as they did while it was.
                  when v_part and vn.version <> v_view and c.files > 0 then jsonb_build_object('received', c.files)
                  else '{}'::jsonb end as v
        from (select s2.version from public.task_submissions s2 where s2.task_id = p_task_id
              union
              select h2.version from public.handin_files h2 where h2.task_id = p_task_id
              union
              select f2.version from public.upload_files f2
              where v_reviewer and f2.task_id = p_task_id and f2.version is not null) vn
        left join public.task_submissions s on s.task_id = p_task_id and s.version = vn.version
        cross join lateral (
          select count(*) as files from public.upload_files f3
          where f3.task_id = p_task_id and f3.version = vn.version and f3.state = 'done') c
      ) x), '[]'::jsonb));
end;
$$;

comment on function public.handin_versions(uuid) is
  'v5.0, v5.5: a task''s uploads by version, newest first, for anyone who sees the task (NOT_FOUND otherwise). '
  'drive_file_id, the task folder''s id, link_sending and each version''s link (what came by the upload link) only for '
  'app.upload_manager (the Owner and the task''s Admins). Everyone else on the task gets received: a number and whether '
  'more are coming, and the number on each version not in view; who may only look, nothing. choices says which ways the viewer may add '
  'files now (app.upload_way). Never a session address.';
