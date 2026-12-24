-- v5.5 "One Uploads place" (owner, 22 Dec 2026; DATA-MODEL §8b.2, WORKFLOWS §5C.1, PERMISSIONS §1). Expand-only:
-- five new columns, all empty at first, one NOT NULL relaxed, new helpers, and functions re-created with their
-- signatures.
--
-- 1. Who may add files which way is one rule, app.upload_way; the read and every write ask it.
-- 2. The task's Admins (app.upload_manager) are also an Admin on the task and one who coordinates a freelancer
--    on it, and they may add files without being on the task, under their own name.
-- 3. Files that came by the upload link belong to the version that is open when they arrive.
-- 4. An upload nothing has moved for 15 minutes no longer holds Mark done, a place in the queue or room in Drive. One
--    that waits for Google's daily limit still holds Mark done, however long that takes.
-- 5. The read (handin_versions) gains what the one Uploads card shows; its shape stays.
-- 6. What leans on it: a file sent again starts from nothing, and the damaged copy it replaces goes to Drive's trash
--    only once the good one is in; the space in Drive is never judged by an old count,
--    a file of the upload link and Mark done never wait for each other, the Crew are told a number.
--
-- A re-created function keeps the rights it has, so they are not repeated here.

-- 1. Columns ------------------------------------------------------------------------------------------------
alter table public.upload_files
  add column version integer,
  add column submission_id uuid references public.task_submissions (id);
alter table public.upload_files
  add constraint upload_files_version_check check (version is null or version >= 1),
  add constraint upload_files_handed_in_shape check (submission_id is null or version is not null);
create index upload_files_task_version_idx on public.upload_files (task_id, version) where version is not null;
create index upload_files_submission_idx on public.upload_files (submission_id) where submission_id is not null;
comment on column public.upload_files.version is
  'v5.5: the version of the work this file belongs to: the one open when it arrived, or the last one handed '
  'in when it arrived after Mark done. Null until it arrives.';
comment on column public.upload_files.submission_id is
  'v5.5: the hand-in it was part of, set by Mark done (as handin_files.submission_id). Null with a version '
  'that is handed in: it arrived after.';

alter table public.handin_files
  add column google_limit_at timestamptz,
  add column damaged_copies text[] not null default '{}';
comment on column public.handin_files.google_limit_at is
  'v5.5: Google refused it for its daily limit, then; null once Google takes it. While an uploading file has it, '
  'the file waits for Google, not for its page: it isn''t stuck, and Mark done waits for it.';
comment on column public.handin_files.damaged_copies is
  'v5.5: Drive ids of copies of it that arrived damaged and are still in Drive while it is sent again. They go to '
  'Drive''s trash once the good one is in, or the file is left out; never before.';

alter table public.handin_redo
  alter column file_id drop not null,
  add column upload_file_id uuid references public.upload_files (id);
alter table public.handin_redo
  add constraint handin_redo_one_file check (num_nonnulls(file_id, upload_file_id) = 1),
  add constraint handin_redo_link_once unique (review_id, upload_file_id);
comment on column public.handin_redo.upload_file_id is
  'v5.5: the ticked file when it came by the upload link (file_id is then null).';
-- The read asks per file whether it was ticked.
create index handin_redo_file_idx on public.handin_redo (file_id) where file_id is not null;
create index handin_redo_upload_file_idx on public.handin_redo (upload_file_id) where upload_file_id is not null;

-- The files received before this migration, placed once: with the first hand-in after they arrived; otherwise
-- in the open version, or after the last hand-in while that one is with the reviewers or finished. One that was gone
-- from Drive at the hand-in was not part of it. A function, so that it can be tested; run again, it finds nothing.
create function app.upload_files_place()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_placed integer;
begin
  with placed as (
    select f.id, f.done_at, f.missing_seen_at, t.state, t.id as task_id,
           (select s.id from public.task_submissions s where s.task_id = f.task_id and s.at >= f.done_at
            order by s.version limit 1) as submission_id,
           (select coalesce(max(s.version), 0) from public.task_submissions s where s.task_id = f.task_id) as last_version
    from public.upload_files f join public.tasks t on t.id = f.task_id
    where f.state in ('done', 'missing_in_drive') and f.version is null)
  update public.upload_files f
  set version = coalesce((select s.version from public.task_submissions s where s.id = p.submission_id),
                         greatest(p.last_version
                                  + case when p.state in ('submitted', 'admin_approved', 'completed') then 0 else 1 end, 1)),
      submission_id = (select s.id from public.task_submissions s
                       where s.id = p.submission_id
                         and (p.missing_seen_at is null or p.missing_seen_at > s.at
                              or exists (select 1 from public.activity_log a
                                         where a.entity = 'upload_files' and a.entity_id = p.id and a.action = 'back_in_drive'
                                           and a.at > p.missing_seen_at and a.at <= s.at)))
  from placed p
  where p.id = f.id;
  get diagnostics v_placed = row_count;
  return v_placed;
end;
$$;
revoke all on function app.upload_files_place() from public, anon, authenticated;
grant execute on function app.upload_files_place() to service_role;
comment on function app.upload_files_place() is
  'Internal (v5.5): gives each file of the upload link that was received before versions were kept the one it belongs to. '
  'The migration ran it once.';
select app.upload_files_place();

-- 2. The task's Admins ----------------------------------------------------------------------------------------
create or replace function app.upload_manager(p_task_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  return (select exists (
    select 1 from public.tasks t
    where t.id = p_task_id
      and t.org_id = (select m.org_id from app.current_member() m)
      and ((select app.is_owner())
           or (t.created_by = auth.uid() and (select app.has_permission('tasks.create')))
           or (t.approving_admin_id = auth.uid() and (select app.has_permission('tasks.approve_admin')))
           -- v5.5: an Admin on the task, or who coordinates a freelancer on it.
           or ((select m.role from app.current_member() m) = 'admin'
               and (app.is_task_assignee(t.id, auth.uid())
                    or exists (select 1 from public.members f
                               where f.engagement = 'freelance' and f.status = 'active'
                                 and (f.id = t.primary_owner_id or app.is_task_assignee(t.id, f.id))
                                 and app.coordinator_of(f.id) = auth.uid()))))));
end;
$$;
comment on function app.upload_manager(uuid) is
  'Internal (WORKFLOWS §5B.1, §5C.1): true for the Owner and the task''s Admins: its creator (tasks.create), its '
  'approving Admin (tasks.approve_admin) and, since v5.5 (owner 22 Dec 2026), an Admin on the task or one who '
  'coordinates an active freelancer on it (was: only the primary owner''s). Read by the activity_log policy.';

-- Who is told about the senders: the same people (a job has no caller, so it can't ask upload_manager).
create or replace function app.upload_recipients(p_task_id uuid)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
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
      -- v5.5: the coordinator of any freelancer on the task (was: of the primary owner only)...
      select c.id, 3
      from public.members f
      join public.members c on c.id = app.coordinator_of(f.id) and c.status = 'active' and c.role = 'admin'
      where f.engagement = 'freelance' and f.status = 'active'
        and (f.id = (select t.primary_owner_id from public.tasks t where t.id = p_task_id)
             or app.is_task_assignee(p_task_id, f.id))
      union all
      -- ...and an Admin who is on it.
      select m.id, 4
      from public.task_assignees a join public.members m on m.id = a.member_id and m.status = 'active' and m.role = 'admin'
      where a.task_id = p_task_id and a.removed_at is null
      union all
      select app.org_owner_id(t.org_id), 5
      from public.tasks t where t.id = p_task_id and t.approving_admin_id is null
    ) x
    where x.id is not null
    group by x.id
    order by min(x.ord));
$$;

-- 3. One rule for who may add files, and which way -------------------------------------------------------------
create function app.upload_moving(p_moved_at timestamptz, p_opened_at timestamptz, p_started_at timestamptz)
returns boolean
language sql
stable
set search_path = ''
as $$
  select greatest(p_moved_at, p_opened_at, p_started_at) > now() - interval '15 minutes';
$$;
revoke all on function app.upload_moving(timestamptz, timestamptz, timestamptz) from public, anon;
grant execute on function app.upload_moving(timestamptz, timestamptz, timestamptz) to authenticated, service_role;
comment on function app.upload_moving(timestamptz, timestamptz, timestamptz) is
  'v5.5: an uploading file is still on its way: bytes, a new session or the start itself in the last 15 minutes. '
  'Otherwise it is stuck (its page was closed, or its line is gone) and holds nothing up.';

create function app.handin_on_its_way(p_file public.handin_files)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_file.state = 'uploading'
    and (p_file.google_limit_at is not null
         or app.upload_moving(p_file.last_moved_at, p_file.session_opened_at, p_file.updated_at));
$$;
revoke all on function app.handin_on_its_way(public.handin_files) from public, anon, authenticated;
grant execute on function app.handin_on_its_way(public.handin_files) to service_role;
comment on function app.handin_on_its_way(public.handin_files) is
  'Internal (v5.5, WORKFLOWS §5C.1): Mark done waits for this file: it is moving, or it waits for Google''s daily limit.';

create function app.upload_way(p_task_id uuid, p_way text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me public.members;
  v_task public.tasks;
  v_part boolean;
  v_who text;
  v_may boolean;
  v_drive text;
begin
  select m.* into v_me from app.current_member() m;
  select t.* into v_task from public.tasks t where t.id = p_task_id and t.org_id = v_me.org_id;
  if v_me.id is null or v_me.engagement <> 'permanent' or v_task.id is null then
    return 'not_yours';
  end if;

  -- Who the caller is here. Coordinating a freelancer on the task counts as being on it (Kickoff 4, 34).
  v_part := app.is_task_assignee(v_task.id, v_me.id) or exists (
    select 1 from public.task_assignees a join public.members f on f.id = a.member_id
    where a.task_id = v_task.id and a.removed_at is null and f.engagement = 'freelance'
      and f.status = 'active' and app.coordinator_of(f.id) = v_me.id);
  v_who := case
    when v_me.role = 'owner' and v_part then 'owner on it'
    when v_me.role = 'owner' then 'owner'
    when v_me.role = 'admin' and app.upload_manager(v_task.id) then 'admin'
    when v_part then 'crew'
    else 'nobody' end;

  -- The owner's table (22 Dec 2026, 18:03 IST; PERMISSIONS §1).
  select w.may into v_may
  from (values
    ('owner on it', 'files', true),  ('owner on it', 'link', true),
    ('owner',       'files', false), ('owner',       'link', true),
    ('admin',       'files', true),  ('admin',       'link', true),
    ('crew',        'files', true),  ('crew',        'link', false)
  ) w(who, way, may)
  where w.who = v_who and w.way = p_way;
  if v_may is not true
     or not app.has_permission(case p_way when 'link' then 'uploads.manage' else 'tasks.work' end) then
    return 'not_yours';
  end if;

  -- A type that takes no files: nothing for anyone, except that a link that works there already may be replaced.
  if not app.task_type_has_handin(v_task.id)
     and not (p_way = 'link' and exists (select 1 from public.upload_links l
                                         where l.task_id = v_task.id and l.stopped_at is null)) then
    return 'no_files';
  end if;
  if v_task.state not in ('todo', 'in_progress', 'changes_requested') or v_task.archived_at is not null then
    return 'task_closed';
  end if;
  -- A link may be made while Drive waits to be reconnected: its page says so and waits (§5B.2).
  select a.state into v_drive from public.drive_account a where a.org_id = v_task.org_id;
  if v_drive is distinct from 'connected' and not (p_way = 'link' and v_drive is not distinct from 'needs_reconnect') then
    return 'drive_off';
  end if;
  if p_way = 'files' and (select count(*) from public.handin_files h
                          where h.task_id = v_task.id and h.version = app.handin_open_version(v_task.id)
                            and h.state <> 'left_out') >= 2000 then
    return 'too_many';
  end if;
  return null;
end;
$$;
revoke all on function app.upload_way(uuid, text) from public, anon, authenticated;
grant execute on function app.upload_way(uuid, text) to service_role;
comment on function app.upload_way(uuid, text) is
  'Internal (v5.5, PERMISSIONS §1): may the caller add files to this task this way (''files'' | ''link'') now? Null: '
  'yes. Otherwise why not: not_yours, no_files (the type takes none), task_closed, drive_off, too_many. The read '
  '(handin_versions) and every write ask it, so a screen never offers what is refused.';

-- An Admin of the task who is not on it adds files as themselves; everyone else as app.task_actor says, which
-- stays as strict as it was (Noted, Start and Mark done use it too).
create function app.handin_actor(p_task_id uuid, p_on_behalf_of uuid,
                                 out actor_id uuid, out subject_id uuid, out org_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.members;
begin
  select m.* into v_me from app.current_member() m;
  if p_on_behalf_of is null and v_me.role = 'admin' and v_me.engagement = 'permanent'
     and app.has_permission('tasks.work') and not app.is_task_assignee(p_task_id, v_me.id)
     and app.upload_manager(p_task_id) then
    actor_id := v_me.id;
    subject_id := v_me.id;
    org_id := v_me.org_id;
    return;
  end if;
  select a.actor_id, a.subject_id, a.org_id into actor_id, subject_id, org_id
  from app.task_actor(p_task_id, p_on_behalf_of) a;
end;
$$;
revoke all on function app.handin_actor(uuid, uuid) from public, anon, authenticated;
grant execute on function app.handin_actor(uuid, uuid) to service_role;
comment on function app.handin_actor(uuid, uuid) is
  'Internal (v5.5): who adds, leaves out or puts back a file of a task: app.task_actor, or one of the task''s Admins '
  'who is not on it, as themselves.';

create or replace function app.handin_can_add(p_task_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  -- Theirs to add at all, whatever the task's state or Drive's.
  return coalesce(app.upload_way(p_task_id, 'files'), '') not in ('not_yours', 'no_files');
end;
$$;

-- Leave out, Put back and Try again: the same people as before, and the task's Admins for their own files.
create or replace function app.handin_file_for_change(p_file_id uuid, p_on_behalf_of uuid, p_open_only boolean,
                                                      out file public.handin_files, out actor uuid, out org uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.members;
  v_task_id uuid;
  v_subject uuid;
  v_task public.tasks;
begin
  select m.* into v_me from app.current_member() m;
  if v_me.id is null then
    perform app.fail('UNAUTHENTICATED', 'Your account is not active.');
  end if;
  select h.task_id into v_task_id from public.handin_files h where h.id = p_file_id and h.org_id = v_me.org_id;
  if v_task_id is null or not app.task_visible(v_task_id) then
    perform app.fail('NOT_FOUND', 'This file does not exist.');
  end if;
  select a.actor_id, a.subject_id, a.org_id into actor, v_subject, org
  from app.handin_actor(v_task_id, p_on_behalf_of) a;
  v_task := app.task_lock(v_task_id, org);
  select h.* into file from public.handin_files h where h.id = p_file_id for update;
  if file.added_by <> actor and v_subject <> v_task.primary_owner_id then
    perform app.fail('FORBIDDEN', 'Only the person who added this file, or the primary owner, can change it.');
  end if;
  if p_open_only and (v_task.state not in ('todo', 'in_progress', 'changes_requested') or v_task.archived_at is not null
     or file.version <> app.handin_open_version(v_task.id) or file.submission_id is not null) then
    perform app.fail('INVALID_STATE', 'This version was already handed in.');
  end if;
end;
$$;

-- The Owner hears it once a day (WORKFLOWS §9): by the guard below, or because Google itself said the Drive is full.
create function app.handin_space_held(p_task public.tasks, p_who uuid, p_actor uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid := app.org_owner_id(p_task.org_id);
begin
  -- Google refuses the six files of one page at the same moment: one after the other, so the next sees what was sent.
  perform pg_advisory_xact_lock(hashtext('handin_space_held:' || p_task.org_id::text));
  if not exists (select 1 from public.notifications n
                 where n.recipient_id = v_owner and n.kind = 'handin_space_held'
                   and n.created_at >= (app.today_ist()::timestamp at time zone 'Asia/Kolkata')) then
    perform app.notify(array[v_owner], 'handin_space_held', 'Studio Drive too full for a file',
      format('%s couldn''t add a file to %s. Free up space in the studio''s Google Drive.', app.member_name(p_who), p_task.title),
      '/tasks/' || p_task.id, 'tasks', p_task.id, jsonb_build_object('task_id', p_task.id), p_actor);
  end if;
end;
$$;
revoke all on function app.handin_space_held(public.tasks, uuid, uuid) from public, anon, authenticated;
grant execute on function app.handin_space_held(public.tasks, uuid, uuid) to service_role;
comment on function app.handin_space_held(public.tasks, uuid, uuid) is
  'Internal (v5.5): tells the Owner, once an IST day, that the studio''s Drive is too full for a file somebody is adding.';

-- Adding a file (handin_file_start): the one rule; the people it names; what is really on its way.
create or replace function public.handin_file_start(
  p_task_id uuid, p_name text, p_relative_path text, p_size_bytes bigint,
  p_mime_hint text default null, p_on_behalf_of uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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
  v_why text;
begin
  select a.actor_id, a.subject_id, a.org_id into v_actor, v_subject, v_org
  from app.handin_actor(p_task_id, p_on_behalf_of) a;
  v_task := app.task_lock(p_task_id, v_org);
  -- v5.5: the one rule, asked after the lock so the state it reads is the state that holds.
  v_why := app.upload_way(v_task.id, 'files');
  if v_why = 'not_yours' then
    perform app.fail('FORBIDDEN', 'You can''t add files to this task.');
  elsif v_why = 'no_files' then
    perform app.fail('INVALID_STATE', 'This kind of task takes no files.');
  elsif v_why = 'task_closed' then
    perform app.fail('INVALID_STATE', 'Files can be added only while the task is open.');
  elsif v_why = 'drive_off' then
    perform app.fail('INVALID_STATE', 'Files can''t be added until the Owner reconnects Google Drive.');
  end if;
  select d.* into v_drive from public.drive_account d where d.org_id = v_org;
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
    -- Its page is back: on its way again from now, before the first byte moves (five seconds back, so
    -- handin_progress takes the first report). A copy that arrived damaged stays named on it until the new one has its
    -- session, and one that waits for Google's daily limit goes on waiting until Google takes it (handin_session_set).
    update public.handin_files
    set state = 'uploading', failed_reason = null, updated_at = now(),
        google_limit_at = case when state = 'uploading' then google_limit_at end,
        last_moved_at = greatest(last_moved_at, now() - interval '5 seconds')
    where id = v_row.id;
    return jsonb_build_object('outcome', 'resume', 'file_id', v_row.id, 'version', v_version,
      'has_session', v_row.session_uri_encrypted is not null, 'name', v_name, 'relative_path', v_path,
      'size', p_size_bytes);
  end if;

  -- Six at once, of those really on their way: files a closed page left behind take no place.
  if (select count(*) from public.handin_files h
      where h.task_id = v_task.id and h.added_by = v_actor and h.state = 'uploading'
        and app.upload_moving(h.last_moved_at, h.session_opened_at, h.updated_at)) >= 6 then
    return jsonb_build_object('outcome', 'wait', 'seconds', 5, 'version', v_version);
  end if;
  if (select count(*) from public.handin_files h
      where h.task_id = v_task.id and h.version = v_version and h.state <> 'left_out') >= 2000 then
    perform app.fail('VALIDATION', 'A version holds at most 2,000 files.');
  end if;

  -- The space guard (v4.5 Q11): 10 GB kept free, and what is still on its way counts.
  if v_drive.quota_total_bytes is not null and v_drive.quota_used_bytes is not null then
    v_free := v_drive.quota_total_bytes - v_drive.quota_used_bytes - 10::bigint * 1024 * 1024 * 1024
      - coalesce((select sum(greatest(h.size_bytes - h.bytes_at_google, 0)) from public.handin_files h
                  where h.org_id = v_org and h.state = 'uploading'
                    and app.upload_moving(h.last_moved_at, h.session_opened_at, h.updated_at)), 0);
    if p_size_bytes > v_free then
      -- Never on an old count: somebody may have made room since. The Worker reads it from Google and asks again (one of
      -- before v5.5 takes it for the plain no).
      if v_drive.quota_checked_at < now() - interval '5 minutes' then
        return jsonb_build_object('outcome', 'space_full', 'count_is_old', true, 'version', v_version);
      end if;
      perform app.handin_space_held(v_task, v_subject, v_actor);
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
$$;

-- 4. The upload link: the one rule too --------------------------------------------------------------------------
create or replace function app.upload_can_make_link(p_task public.tasks)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_why text := app.upload_way(p_task.id, 'link');
begin
  if v_why = 'task_closed' then
    perform app.fail('INVALID_STATE',
      'An upload link is made while the task is To do, In progress or Changes requested.');
  elsif v_why = 'drive_off' then
    perform app.fail('INVALID_STATE', 'Connect the studio''s Google Drive first.');
  elsif v_why = 'no_files' then
    perform app.fail('INVALID_STATE', 'This kind of task takes no files.');
  elsif v_why is not null then
    perform app.fail('FORBIDDEN', 'Only the Owner and the task''s Admin manage its upload link.');
  end if;
end;
$$;

-- 5. A file that came by the upload link is part of the version -------------------------------------------------
-- A finished upload that was refused starts over when it is added again.
create or replace function public.handin_file_done(
  p_file_id uuid, p_drive_file_id text, p_size bigint, p_md5_drive text, p_parent_id text,
  p_md5_page text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.handin_files;
  v_fail text;
  v_md5_drive text := lower(nullif(btrim(coalesce(p_md5_drive, '')), ''));
  v_md5_page text := lower(nullif(btrim(coalesce(p_md5_page, '')), ''));
begin
  select h.* into v_row from public.handin_files h where h.id = p_file_id for update;
  if v_row.id is null then
    perform app.fail('NOT_FOUND', 'This file does not exist.');
  end if;
  if v_row.state = 'done' then
    if v_row.drive_file_id = p_drive_file_id then
      return 'done';
    end if;
    perform app.fail('INVALID_STATE', 'This file is already in Drive.');
  end if;
  if v_row.state not in ('uploading', 'failed') then
    return v_row.state;
  end if;
  -- The copy that arrived damaged before, named once more (it has the same name, folder and size): nothing changes, and
  -- what is being sent in its place goes on.
  if p_drive_file_id = any (v_row.damaged_copies)
     or (p_drive_file_id = v_row.drive_file_id and v_row.md5_page <> v_row.md5_drive) then
    return 'failed';
  end if;
  if p_size is distinct from v_row.size_bytes then
    v_fail := 'size_mismatch';
  elsif p_parent_id is distinct from v_row.drive_parent_id then
    v_fail := 'wrong_folder';
  elsif v_md5_page is not null and v_md5_drive is not null and v_md5_page <> v_md5_drive then
    v_fail := 'damaged';
  end if;
  if v_fail is not null then
    -- Its session is over (v5.5): added again, the file is sent again instead of coming back from there as it is. What
    -- arrived is remembered, so Leave out still puts it in Drive's trash, and never brings it back as a whole one.
    update public.handin_files
    set state = 'failed', failed_reason = v_fail, md5_drive = v_md5_drive, md5_page = v_md5_page,
        session_uri_encrypted = null, drive_file_id = nullif(btrim(coalesce(p_drive_file_id, '')), ''), updated_at = now()
    where id = v_row.id;
    return 'failed';
  end if;
  update public.handin_files
  set state = 'done', failed_reason = null, drive_file_id = p_drive_file_id, md5_drive = v_md5_drive,
      md5_page = v_md5_page, check_kind = case when v_md5_page is not null and v_md5_drive is not null
                                               then 'md5' else 'size_only' end,
      bytes_at_google = v_row.size_bytes, bytes_reported = v_row.size_bytes, done_at = now(),
      last_moved_at = now(), session_uri_encrypted = null, updated_at = now()
  where id = v_row.id;
  insert into public.activity_log (org_id, actor_id, on_behalf_of_id, entity, entity_id, action, meta)
  values (v_row.org_id, v_row.added_by, v_row.on_behalf_of, 'tasks', v_row.task_id, 'handin_file_added',
          jsonb_build_object('file_id', v_row.id, 'name', v_row.name, 'relative_path', v_row.relative_path,
                             'size', v_row.size_bytes, 'version', v_row.version,
                             'check_kind', case when v_md5_page is not null and v_md5_drive is not null
                                                then 'md5' else 'size_only' end));
  return 'done';
end;
$$;

create or replace function public.handin_file_left_out(p_file_id uuid, p_on_behalf_of uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v public.handin_files;
  v_actor uuid;
  v_org uuid;
  v_cleanup text;
begin
  select * into r from app.handin_file_for_change(p_file_id, p_on_behalf_of, true);
  v := r.file;
  v_actor := r.actor;
  v_org := r.org;
  if v.state in ('left_out', 'missing_in_drive') then
    perform app.fail('INVALID_STATE', 'This file is already left out.');
  end if;
  -- Owner 18 Dec: a file on its way has its Google session cancelled (nothing kept); a file in Drive goes
  -- to Drive's trash. The Worker does the step and reports it (handin_cleanup_done).
  v_cleanup := case
    when v.state = 'done' then 'trash'
    when v.session_uri_encrypted is not null then 'cancel'
    -- One that arrived and was refused (damaged on the way): what is there goes to the trash too.
    when v.drive_file_id is not null then 'trash'
    -- Being sent again, and Google forgot its session: only the damaged copies are left to put away (v5.5).
    when v.damaged_copies <> '{}' then 'cancel'
    else null end;
  update public.handin_files
  set state = 'left_out', failed_reason = null, left_out_at = now(), left_out_by = v_actor,
      cancel_session_encrypted = case when v_cleanup = 'cancel' then v.session_uri_encrypted end,
      session_uri_encrypted = null, cleanup = v_cleanup, cleanup_failed_at = null, cleanup_error = null,
      updated_at = now()
  where id = v.id;
  insert into public.activity_log (org_id, actor_id, on_behalf_of_id, entity, entity_id, action, meta)
  values (v_org, v_actor, p_on_behalf_of, 'tasks', v.task_id, 'handin_file_left_out',
          jsonb_build_object('file_id', v.id, 'name', v.name, 'relative_path', v.relative_path,
                             'version', v.version, 'was', v.state, 'drive_step', v_cleanup));
end;
$$;

create or replace function public.upload_file_done(p_file_id uuid, p_drive_file_id text, p_size bigint, p_md5_drive text, p_parent_id text, p_md5_page text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_file public.upload_files;
  v_link public.upload_links;
  v_md5_drive text := lower(nullif(btrim(coalesce(p_md5_drive, '')), ''));
  v_md5_page text := lower(nullif(btrim(coalesce(p_md5_page, '')), ''));
  v_reason text;
  v_kind text;
  v_after boolean;
  v_task public.tasks;
  v_version integer;
begin
  -- The task first, as Mark done takes it: a file arrives either before the hand-in or after it.
  select t.* into v_task from public.tasks t
  where t.id = (select f.task_id from public.upload_files f where f.id = p_file_id) for share;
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
  -- v5.5: it belongs to the version that is open now (on a cancelled task, the one a reopen opens), or to the last one
  -- handed in, while that is with the reviewers or finished (it arrived after).
  v_version := app.handin_open_version(v_file.task_id);
  if v_task.state in ('submitted', 'admin_approved', 'completed') then
    v_version := greatest(v_version - 1, 1);
  end if;
  update public.upload_files
  set state = 'done', failed_reason = null, drive_file_id = btrim(p_drive_file_id), md5_drive = v_md5_drive,
      md5_page = v_md5_page, check_kind = v_kind, done_at = now(), session_uri_encrypted = null,
      bytes_at_google = p_size, bytes_reported = p_size, last_moved_at = now(), after_stop = v_after,
      version = v_version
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
$$;

-- What Mark done says it waits for; null when it waits for nothing. "You're", "Kavya Rao is", "You and Kavya Rao
-- are", "3 people are" (the same words as markDoneBlock, modules/handin).
create function app.handin_waits_for(p_task_id uuid, p_version integer, p_viewer_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_files integer;
  v_names text[];
  v_who text;
begin
  select sum(x.files), array_agg(x.name order by x.mine desc, x.name) into v_files, v_names
  from (select case when h.added_by = p_viewer_id then 'You' else app.member_name(h.added_by) end as name,
               h.added_by = p_viewer_id as mine, count(*) as files
        from public.handin_files h
        where h.task_id = p_task_id and h.version = p_version and app.handin_on_its_way(h)
        group by h.added_by) x;
  if coalesce(v_files, 0) = 0 then
    return null;
  end if;
  v_who := case
    when v_names = array['You'] then 'You''re'
    when cardinality(v_names) = 1 then v_names[1] || ' is'
    when cardinality(v_names) = 2 then format('%s and %s are', v_names[1], v_names[2])
    else cardinality(v_names) || ' people are' end;
  return case when v_files = 1
    then v_who || ' still uploading 1 file. Wait for it, or leave it out.'
    else format('%s still uploading %s files. Wait for them, or leave them out.', v_who, v_files) end;
end;
$$;
revoke all on function app.handin_waits_for(uuid, integer, uuid) from public, anon, authenticated;
grant execute on function app.handin_waits_for(uuid, integer, uuid) to service_role;
comment on function app.handin_waits_for(uuid, integer, uuid) is
  'Internal (v5.5, WORKFLOWS §5C.1): Mark done''s refusal while files of the version are on their way, saying whose.';

create or replace function public.task_submit_done(
  task_id uuid, note text default null, late_reason text default null, on_behalf_of uuid default null)
returns public.task_state
language plpgsql
security definer
set search_path = ''
as $$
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
  v_waits text;
  v_files integer;
  v_bytes bigint;
  v_tag text;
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

  -- v5.0 (plan §3): the version waits for files still on their way, or waiting for Google's daily limit; failed ones
  -- never block it, nor (v5.5) one nothing has moved for 15 minutes. It says whose they are.
  select coalesce(max(s.version), 0) + 1 into v_version from public.task_submissions s where s.task_id = v_task.id;
  v_waits := app.handin_waits_for(v_task.id, v_version, v_actor);
  if v_waits is not null then
    perform app.fail('INVALID_STATE', v_waits);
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
  perform set_config('app.audit_override', jsonb_build_object(
    'action', 'submission_added',
    'on_behalf_of', task_submit_done.on_behalf_of,
    'meta', jsonb_build_object('version', v_version))::text, true);
  insert into public.task_submissions (task_id, version, note, submitted_by, on_behalf_of)
  values (v_task.id, v_version, v_note, v_actor, task_submit_done.on_behalf_of)
  returning id into v_submission;

  -- v5.0: the version's files in Drive are handed in with it (left-out and failed ones are not); v5.5: also
  -- those that came by the upload link. The Crew read this history, and of those they are told the number
  -- only: the size kept is that of the files added on the task.
  with tied as (
    update public.handin_files h set submission_id = v_submission, updated_at = now()
    where h.task_id = v_task.id and h.version = v_version and h.state = 'done'
    returning h.size_bytes),
  tied_by_link as (
    update public.upload_files f set submission_id = v_submission
    where f.task_id = v_task.id and f.version = v_version and f.state = 'done'
    returning f.id)
  select (select count(*) from tied) + (select count(*) from tied_by_link),
         (select coalesce(sum(t.size_bytes), 0) from tied t)
  into v_files, v_bytes;
  v_tag := case when v_files = 0 then ''
                else format(' · v%s · %s', v_version, case when v_files = 1 then '1 file' else v_files || ' files' end) end;

  -- 6b.2 (owner 2026-10-07): a task whose primary owner is the Owner completes on Done.
  if v_task.primary_owner_id = app.org_owner_id(v_org) then
    v_step := case when v_task.approving_admin_id is null then 'none' else 'skipped' end;
    perform set_config('app.audit_override', jsonb_build_object(
      'action', 'completed',
      'meta', jsonb_build_object('step', 'owner_done', 'version', v_version, 'late', v_late,
                                 'submission_id', v_submission, 'files', v_files, 'bytes', v_bytes))::text, true);
    update public.tasks
    set state = 'completed', admin_step = v_step, submitted_at = now(), submitted_by = v_actor,
        submitted_on_behalf_of = null,
        late_reason = case when v_late then v_late_reason else tasks.late_reason end,
        admin_approved_at = null, completed_at = now()
    where id = v_task.id;
    perform app.notify(app.task_people(v_task.id, true), 'task_completed',
      'Completed: ' || v_task.title,
      format('%s marked it done%s%s', app.member_name(v_subject), case when v_late then ' (late)' else '' end, v_tag),
      '/tasks/' || v_task.id, 'tasks', v_task.id,
      jsonb_build_object('task_id', v_task.id, 'version', v_version, 'files', v_files), v_actor);
    -- v4.5 (WORKFLOWS §3.1, §5B.1): Done stops the task's upload link in the same transaction.
    perform app.upload_stop_link(v_task.id, 'task_done', v_actor);
    return 'completed'::public.task_state;
  end if;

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
  v_meta := v_meta || jsonb_build_object('files', v_files, 'bytes', v_bytes);

  perform set_config('app.audit_override', jsonb_build_object(
    'action', 'submitted', 'on_behalf_of', task_submit_done.on_behalf_of, 'meta', v_meta)::text, true);
  update public.tasks
  set state = v_state, admin_step = v_step, submitted_at = now(), submitted_by = v_actor,
      submitted_on_behalf_of = task_submit_done.on_behalf_of,
      late_reason = case when v_late then v_late_reason else tasks.late_reason end,
      admin_approved_at = null
  where id = v_task.id;

  perform app.notify(
    array[case when v_state = 'submitted' then v_task.approving_admin_id else app.org_owner_id(v_org) end],
    'task_submitted', 'Done: ' || v_task.title,
    format('%s marked it Done%s%s', app.member_name(v_subject), case when v_late then ' (late)' else '' end, v_tag),
    '/tasks/' || v_task.id, 'tasks', v_task.id,
    jsonb_build_object('task_id', v_task.id, 'version', v_version, 'files', v_files), v_actor);
  -- v4.5 (WORKFLOWS §3.1, §5B.1): Done stops the task's upload link in the same transaction.
  perform app.upload_stop_link(v_task.id, 'task_done', v_actor);
  return v_state;
end;
$$;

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
    and coalesce((select h.version from public.handin_files h where h.id = r.file_id),
                 (select f.version from public.upload_files f where f.id = r.upload_file_id)) < new.version;
  return null;
end;
$$;

create or replace function public.handin_counts(p_submission_ids uuid[])
returns table(submission_id uuid, files integer, bytes bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from app.current_member()) then
    perform app.fail('UNAUTHENTICATED', 'Your account is not active.');
  end if;
  if p_submission_ids is null or cardinality(p_submission_ids) > 500 then
    perform app.fail('VALIDATION', 'Ask for at most 500 hand-ins at a time.');
  end if;
  return query
  select s.id, (added.files + sent.files)::integer, added.bytes::bigint
  from public.task_submissions s
  cross join lateral (
    select count(*) as files, coalesce(sum(h.size_bytes), 0) as bytes from public.handin_files h
    where h.submission_id = s.id and h.state in ('done', 'missing_in_drive')) added
  -- v5.5: the version's files that came by the upload link count too; the Crew may ask this, so their size stays
  -- out of it.
  cross join lateral (
    select count(*) as files from public.upload_files f
    where f.submission_id = s.id and f.state in ('done', 'missing_in_drive')) sent
  where s.id = any (p_submission_ids) and added.files + sent.files > 0 and app.task_visible(s.task_id);
end;
$$;

create or replace function public.task_review_files(p_task_id uuid, p_reason text, p_file_ids uuid[] default '{}')
returns task_state
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.members;
  v_reason text := app.clean_reason(p_reason);
  v_state public.task_state;
  v_review public.task_reviews;
  v_ids uuid[] := coalesce((select array_agg(distinct x) from unnest(coalesce(p_file_ids, '{}')) x), '{}');
  v_names text[];
  v_by_link integer;
  v_latest integer;
  v_line text;
  v_room integer;
begin
  select m.* into v_me from app.current_member() m;
  if v_me.id is null then
    perform app.fail('UNAUTHENTICATED', 'Your account is not active.');
  end if;
  if not app.task_visible(p_task_id) then
    perform app.fail('NOT_FOUND', 'This task does not exist.');
  end if;
  if v_reason is null then
    perform app.fail('VALIDATION', 'Say what needs to change.');
  end if;
  if cardinality(v_ids) > 2000 then
    perform app.fail('VALIDATION', 'Tick at most 2,000 files.');
  end if;
  -- The ticked files: done files of the latest handed-in version of this task, of either kind (v5.5).
  if cardinality(v_ids) > 0 then
    select max(s.version) into v_latest from public.task_submissions s where s.task_id = p_task_id;
    select array_agg(coalesce(h.drive_name, h.name) order by h.relative_path, coalesce(h.drive_name, h.name))
    into v_names
    from public.handin_files h join public.task_submissions s on s.id = h.submission_id
    where h.id = any (v_ids) and h.task_id = p_task_id and h.state = 'done' and s.version = v_latest;
    select count(*) into v_by_link
    from public.upload_files f join public.task_submissions s on s.id = f.submission_id
    where f.id = any (v_ids) and f.task_id = p_task_id and f.state = 'done' and s.version = v_latest;
    if coalesce(cardinality(v_names), 0) + v_by_link <> cardinality(v_ids) then
      perform app.fail('VALIDATION', 'Only files of the version handed in, in Drive, can be ticked.');
    end if;
    -- The Crew read this line: a file that came by the upload link is counted, never named (PERMISSIONS §1).
    v_line := 'Redo: ' || concat_ws(' and ',
      nullif(array_to_string(v_names[1:5], ', ')
        || case when cardinality(v_names) > 5 then format(' and %s more', cardinality(v_names) - 5) else '' end, ''),
      case when v_by_link > 0 then format('%s received by link',
        case when v_by_link = 1 then '1 file' else v_by_link || ' files' end) end);
    v_room := 1000 - length(v_reason) - 1;
    if v_room > 10 then
      v_reason := v_reason || E'\n' || case when length(v_line) > v_room then left(v_line, v_room - 1) || '…' else v_line end;
    end if;
  end if;
  -- The review itself: task_review's permission, step, state change, history and notification.
  v_state := public.task_review(p_task_id, 'rejected', v_reason);
  select r.* into v_review from public.task_reviews r
  where r.task_id = p_task_id and r.reviewer_id = v_me.id and r.decision = 'rejected'
  order by r.at desc limit 1;
  insert into public.handin_redo (org_id, task_id, review_id, file_id, upload_file_id, ticked_by)
  select v_me.org_id, p_task_id, v_review.id, h.id, f.id, v_me.id
  from unnest(v_ids) x
  left join public.handin_files h on h.id = x
  left join public.upload_files f on f.id = x and h.id is null;
  return v_state;
end;
$$;

create or replace function public.handin_redo_claim(p_task_id uuid)
returns table(redo_id uuid, file_id uuid, task_id uuid, account_sub text, drive_file_id text, drive_parent_id text, drive_name text, name text, version integer)
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Claimed in the same statement (as handin_drive_check_claim): two views of the page at once never
  -- move the same file twice; a claim left by a run that died is taken again after 2 minutes.
  return query
  with claimed as (
    update public.handin_redo r set move_claimed_at = now()
    where r.task_id = p_task_id and r.redone_in is not null and r.moved_at is null
      and (r.move_claimed_at is null or r.move_claimed_at < now() - interval '2 minutes')
      and (exists (select 1 from public.handin_files h where h.id = r.file_id and h.drive_file_id is not null)
           or exists (select 1 from public.upload_files f
                      where f.id = r.upload_file_id and f.drive_file_id is not null))
    returning r.id, r.file_id, r.upload_file_id, r.created_at)
  select x.redo_id, x.file_id, x.task_id, x.account_sub, x.drive_file_id, x.drive_parent_id, x.drive_name, x.name, x.version
  from (select c.id as redo_id, h.id as file_id, h.task_id, h.account_sub, h.drive_file_id, h.drive_parent_id,
               coalesce(h.drive_name, h.name) as drive_name, h.name, h.version, c.created_at
        from claimed c join public.handin_files h on h.id = c.file_id
        union all
        -- v5.5: by the upload link. It goes there under its sender's name, as "Sam - clip.mp4".
        select c.id, f.id, f.task_id, f.account_sub, f.drive_file_id, f.drive_parent_id,
               u.folder_name || ' - ' || f.name, f.name, f.version, c.created_at
        from claimed c join public.upload_files f on f.id = c.upload_file_id
        join public.upload_uploaders u on u.id = f.uploader_id) x
  order by x.created_at;
end;
$$;

create or replace function public.handin_redo_moved(p_redo_id uuid, p_ok boolean, p_error text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.handin_redo;
  v_file public.handin_files;
  v_sent public.upload_files;
begin
  select r.* into v from public.handin_redo r where r.id = p_redo_id for update;
  if v.id is null or v.moved_at is not null or v.redone_in is null then
    return;
  end if;
  if not p_ok then
    update public.handin_redo
    set move_failed_at = now(), move_error = left(coalesce(p_error, 'Drive did not answer.'), 200),
        move_claimed_at = null
    where id = v.id;
    return;
  end if;
  update public.handin_redo set moved_at = now(), move_failed_at = null, move_error = null where id = v.id;
  if v.upload_file_id is not null then
    -- Its name is for the task's Admins: the history is the file's own, not the task's, which the Crew read.
    select f.* into v_sent from public.upload_files f where f.id = v.upload_file_id;
    insert into public.activity_log (org_id, actor_id, entity, entity_id, action, meta)
    values (v.org_id, v.ticked_by, 'upload_files', v_sent.id, 'moved_earlier',
            jsonb_build_object('task_id', v.task_id, 'uploader_id', v_sent.uploader_id, 'name', v_sent.name,
                               'version', v_sent.version, 'redone_in', v.redone_in));
    return;
  end if;
  select h.* into v_file from public.handin_files h where h.id = v.file_id;
  insert into public.activity_log (org_id, actor_id, entity, entity_id, action, meta)
  values (v.org_id, v.ticked_by, 'tasks', v.task_id, 'handin_file_moved_earlier',
          jsonb_build_object('file_id', v_file.id, 'name', coalesce(v_file.drive_name, v_file.name),
                             'version', v_file.version, 'redone_in', v.redone_in));
end;
$$;

-- 6. The read --------------------------------------------------------------------------------------------------
-- A file somebody had removed in Drive before the hand-in wasn't part of it. Brought back since, it didn't come after.
create function app.upload_was_gone(p_missing_seen_at timestamptz, p_done_at timestamptz, p_submission_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p_missing_seen_at > p_done_at
                  and p_missing_seen_at <= (select s.at from public.task_submissions s where s.id = p_submission_id), false);
$$;
revoke all on function app.upload_was_gone(timestamptz, timestamptz, uuid) from public, anon, authenticated;
grant execute on function app.upload_was_gone(timestamptz, timestamptz, uuid) to service_role;
comment on function app.upload_was_gone(timestamptz, timestamptz, uuid) is
  'Internal (v5.5): the file had arrived and was gone from Drive again when this version was handed in.';

create function app.handin_link_files(p_task_id uuid, p_version integer, p_submission_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with came as materialized (
    select f.*, u.name as sender, u.folder_name,
           -- Handed in with the version, or in the version still open: counted. After the hand-in: listed only.
           f.submission_id is not distinct from p_submission_id
             and (f.state = 'done' or (f.state = 'missing_in_drive' and p_submission_id is not null)) as counts,
           p_submission_id is not null and f.submission_id is null and f.state = 'done'
             and not app.upload_was_gone(f.missing_seen_at, f.done_at, p_submission_id) as after_handin
    from public.upload_files f join public.upload_uploaders u on u.id = f.uploader_id
    where f.task_id = p_task_id and f.version = p_version and f.state in ('done', 'missing_in_drive'))
  select case when exists (select 1 from came) then jsonb_build_object(
    'files', (select count(*) from came where counts),
    'bytes', (select coalesce(sum(size_bytes), 0) from came where counts),
    'senders', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.uploader_id, 'name', x.sender, 'files', x.files, 'bytes', x.bytes)
                       order by x.sender, x.uploader_id)
      from (select uploader_id, sender, count(*) as files, sum(size_bytes) as bytes from came where counts
            group by uploader_id, sender) x), '[]'::jsonb),
    'rows', (
      select jsonb_agg(jsonb_build_object(
        'id', x.id, 'name', x.name, 'sender', x.sender, 'sender_id', x.uploader_id,
        'relative_path', x.folder_name || case when x.relative_path = '' then '' else '/' || x.relative_path end,
        'size', x.size_bytes, 'state', x.state, 'failed_reason', null, 'bytes', x.size_bytes,
        'added_by', null, 'on_behalf_of', null, 'mine', false,
        'done_at', x.done_at, 'left_out_at', null, 'left_out_by', null, 'check_kind', x.check_kind,
        'after_handin', x.after_handin, 'handed_in', x.submission_id is not null,
        'drive_file_id', x.drive_file_id,
        'redo', exists (select 1 from public.handin_redo r where r.upload_file_id = x.id),
        'redone_in', (select max(r.redone_in) from public.handin_redo r where r.upload_file_id = x.id),
        'moved_earlier', exists (select 1 from public.handin_redo r
                                 where r.upload_file_id = x.id and r.moved_at is not null))
        order by x.folder_name, x.relative_path, x.name, x.created_at)
      from (select * from came order by folder_name, relative_path, name, created_at limit 200) x)) end;
$$;
revoke all on function app.handin_link_files(uuid, integer, uuid) from public, anon, authenticated;
grant execute on function app.handin_link_files(uuid, integer, uuid) to service_role;
comment on function app.handin_link_files(uuid, integer, uuid) is
  'Internal (v5.5): what came by the upload link for one version: the count, the bytes, one line a sender and the '
  'first 200 files. Only for the task''s Admins: handin_versions asks it for nobody else. Null: nothing came.';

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
  -- The version in view: the open one, or the last one handed in.
  select count(*) into v_received from public.upload_files f
  where f.task_id = p_task_id and f.state = 'done'
    and f.version = case when v_with_people then v_open else greatest(v_open - 1, 1) end;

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
                  else '{}'::jsonb end as v
        from (select s2.version from public.task_submissions s2 where s2.task_id = p_task_id
              union
              select h2.version from public.handin_files h2 where h2.task_id = p_task_id
              union
              select f2.version from public.upload_files f2
              where v_reviewer and f2.task_id = p_task_id and f2.version is not null) vn
        left join public.task_submissions s on s.task_id = p_task_id and s.version = vn.version
      ) x), '[]'::jsonb));
end;
$$;

comment on function public.handin_versions(uuid) is
  'v5.0, v5.5: a task''s uploads by version, newest first, for anyone who sees the task (NOT_FOUND otherwise). '
  'drive_file_id, the task folder''s id, link_sending and each version''s link (what came by the upload link) only for '
  'app.upload_manager (the Owner and the task''s Admins). Everyone else on the task gets received: a number and whether '
  'more are coming; who may only look, nothing. choices says which ways the viewer may add files now (app.upload_way). Never a session address.';

-- 7. What leans on it ---------------------------------------------------------------------------------------------
-- Every task function locks the task before its children, but a file that comes by the upload link locks its link and
-- then needs the task only to point at it. With the lock an update takes, that no longer waits for the other way round
-- (Mark done holds the task and wants the link), so neither is refused when both happen at once.
create or replace function app.task_lock(p_task_id uuid, p_org uuid)
returns public.tasks
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.tasks;
begin
  select t.* into v_task from public.tasks t where t.id = p_task_id and t.org_id = p_org for no key update;
  if v_task.id is null then
    perform app.fail('NOT_FOUND', 'This task does not exist.');
  end if;
  return v_task;
end;
$$;
comment on function app.task_lock(uuid, uuid) is
  'Internal (4A): the task row locked for an update, NOT_FOUND outside the organization. Every task function locks the '
  'task before its children. v5.5: a row that only points at the task doesn''t wait for it.';

-- A new Google session starts from nothing: what the last one had sent says nothing about this one (its reports would
-- be taken for old news, and the file would read Stuck while it is on its way). What it left in Drive, a damaged copy,
-- is remembered: it goes to the trash when the good one is in.
create or replace function public.handin_session_set(
  p_file_id uuid, p_account_sub text, p_drive_parent_id text, p_session_uri_encrypted text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.handin_files
  set drive_parent_id = p_drive_parent_id, session_uri_encrypted = p_session_uri_encrypted,
      session_opened_at = now(), last_moved_at = now(), updated_at = now(), google_limit_at = null,
      bytes_at_google = 0, bytes_reported = 0, drive_file_id = null, md5_drive = null, md5_page = null,
      damaged_copies = case when drive_file_id is null or drive_file_id = any (damaged_copies) then damaged_copies
                            else array_append(damaged_copies, drive_file_id) end
  where id = p_file_id and state = 'uploading' and account_sub = p_account_sub;
  if not found then
    perform app.fail('INVALID_STATE', 'This file is no longer uploading.');
  end if;
end;
$$;

-- The file a Leave out found finished in Drive after all (v5.0). v5.5: never the copy that arrived damaged; that one goes
-- to the trash for itself (handin_damaged_put_away), and a Put back must not bring it back as the file.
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
  if v.state <> 'left_out' or v.trashed_at is not null or v.cleanup in ('trash', 'untrash')
     or p_drive_file_id = any (v.damaged_copies) then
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

-- What became of a copy that arrived damaged, once the good one is in or the file was left out: it is in Drive's trash,
-- or somebody had removed, renamed or moved it, and it stays as it is. Either way it is off the list.
create function public.handin_damaged_put_away(p_file_id uuid, p_drive_file_id text, p_trashed boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.handin_files;
begin
  select h.* into v from public.handin_files h where h.id = p_file_id for update;
  if v.id is null or p_drive_file_id is null or not (p_drive_file_id = any (v.damaged_copies)) then
    return;
  end if;
  update public.handin_files
  set damaged_copies = array_remove(damaged_copies, p_drive_file_id), updated_at = now()
  where id = v.id;
  if p_trashed then
    -- Done by the Worker, not by anyone: no actor.
    insert into public.activity_log (org_id, actor_id, entity, entity_id, action, meta)
    values (v.org_id, null, 'tasks', v.task_id, 'handin_damaged_trashed',
            jsonb_build_object('file_id', v.id, 'name', v.name, 'version', v.version));
  end if;
end;
$$;
revoke all on function public.handin_damaged_put_away(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.handin_damaged_put_away(uuid, text, boolean) to service_role;
comment on function public.handin_damaged_put_away(uuid, text, boolean) is
  'v5.5, service_role only: a copy that arrived damaged is in Drive''s trash (with history), or was no longer the one '
  'recorded and stays as it is.';

-- Google takes no new file for its daily limit. The page asks again after 15 minutes, then once an hour, while it is
-- open (WORKFLOWS §5C); until Google takes the file or somebody leaves it out, Mark done waits for it.
create function public.handin_file_at_limit(p_file_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.handin_files set google_limit_at = now(), updated_at = now()
  where id = p_file_id and state = 'uploading';
end;
$$;
revoke all on function public.handin_file_at_limit(uuid) from public, anon, authenticated;
grant execute on function public.handin_file_at_limit(uuid) to service_role;
comment on function public.handin_file_at_limit(uuid) is
  'v5.5, service_role only: Google refused a file for its daily limit. It stays on its way until Google takes it '
  '(handin_session_set) or somebody leaves it out.';

-- Google itself said there is no room (its count is newer than ours): the file isn't on its way, and the Owner hears it.
create function public.handin_file_no_room(p_file_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.handin_files;
  v_task public.tasks;
begin
  select h.* into v from public.handin_files h where h.id = p_file_id for update;
  if v.id is null then
    perform app.fail('NOT_FOUND', 'This file does not exist.');
  end if;
  if v.state <> 'uploading' then
    return;
  end if;
  update public.handin_files set state = 'failed', failed_reason = 'gave_up', updated_at = now() where id = v.id;
  select t.* into v_task from public.tasks t where t.id = v.task_id;
  perform app.handin_space_held(v_task, coalesce(v.on_behalf_of, v.added_by), v.added_by);
end;
$$;
revoke all on function public.handin_file_no_room(uuid) from public, anon, authenticated;
grant execute on function public.handin_file_no_room(uuid) to service_role;
comment on function public.handin_file_no_room(uuid) is
  'v5.5, service_role only: Google refused a file because the studio''s Drive is full. It is failed (added again, it is '
  'sent again), so it holds nothing up, and the Owner is told as by the space guard.';

-- "Files received": as v7.5 has it, with the Crew told the number alone.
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
  v_sees boolean;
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
  -- v7.5: who sent them is said only to someone who sees the upload link (PERMISSIONS §2: the Owner and the task's
  -- Admins). v5.5 (owner, 22 Dec 2026): anyone else is told how many, and nothing else, as on the card.
  v_told := case when v_primary.engagement = 'freelance' then app.coordinator_of(v_primary.id) else v_primary.id end;
  v_sees := v_told = app.org_owner_id(v_link.org_id) or coalesce(v_told = any (app.upload_recipients(v_task.id)), false);
  perform app.notify(array[v_task.primary_owner_id], 'upload_files_received',
    format('Files received for %s: mark it done', v_task.title),
    v_files || case when v_files = 1 then ' file' else ' files' end
      || case when v_sees then ' · ' || app.upload_size_text(v_bytes) || coalesce(' from ' || v_names, '')
              else ' received by link' end,
    '/tasks/' || v_task.id, 'tasks', v_task.id, jsonb_build_object('task_id', v_task.id), v_caller);
  return 'primary_told';
end;
$function$;

-- ---------------------------------------------------------------------------------------------------
-- A task's page's one read also carries the task's turns: every time it was handed in, finished or
-- reopened, the newest 200, whatever else its history holds. Each file added is a history entry, so
-- after 50 files the page no longer knew why a version was late, or why the task was reopened.
-- Everything else in it is as before, and a build that doesn't know `turns` leaves it alone.

create or replace function public.task_page(p_task_id uuid, p_comments integer, p_activity integer)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if p_task_id is null or p_comments is null or p_activity is null
     or p_comments not between 1 and 201 or p_activity not between 1 and 200 then
    perform app.fail('VALIDATION', 'A task, 1 to 201 comments and 1 to 200 history entries.');
  end if;
  return jsonb_build_object(
    'task', (select to_jsonb(t) from public.tasks t where t.id = p_task_id),
    'assignees', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.assigned_at, r.member_id)
      from (select a.member_id, a.is_primary, a.assigned_at, a.acknowledged_at, a.acknowledged_by, a.removed_at
            from public.task_assignees a where a.task_id = p_task_id) r), '[]'::jsonb),
    'stages', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'position', r.position,
                                          'done_at', r.done_at, 'done_by', r.done_by, 'on_behalf_of', r.on_behalf_of)
                       order by r.position, r.created_at, r.id)
      from public.task_stages r where r.task_id = p_task_id), '[]'::jsonb),
    'comments', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.created_at desc, r.id desc)
      from (select c.id, c.author_id, c.on_behalf_of, c.body, c.created_at
            from public.task_comments c where c.task_id = p_task_id
            order by c.created_at desc, c.id desc limit p_comments) r), '[]'::jsonb),
    'submissions', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.version desc)
      from (select s.id, s.version, s.note, s.submitted_by, s.on_behalf_of, s.at
            from public.task_submissions s where s.task_id = p_task_id) r), '[]'::jsonb),
    'reviews', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.at desc, r.id desc)
      from (select v.id, v.step, v.decision, v.reason, v.reviewer_id, v.at
            from public.task_reviews v where v.task_id = p_task_id) r), '[]'::jsonb),
    'activity', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.at desc, r.id desc)
      from (select l.id, l.actor_id, l.on_behalf_of_id, l.entity, l.entity_id, l.action, l.diff, l.meta, l.at
            from public.activity_log l
            where l.entity in ('tasks', 'task_assignees', 'task_stages', 'task_warnings')
              and l.entity_id = p_task_id
            order by l.at desc, l.id desc limit p_activity) r), '[]'::jsonb),
    'turns', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.at desc, r.id desc)
      from (select l.id, l.actor_id, l.on_behalf_of_id, l.entity, l.entity_id, l.action, l.diff, l.meta, l.at
            from public.activity_log l
            where l.entity = 'tasks' and l.entity_id = p_task_id
              and l.action in ('submitted', 'completed', 'reopened')
            order by l.at desc, l.id desc limit 200) r), '[]'::jsonb),
    'last_read', (select tr.last_read_at from public.task_reads tr where tr.task_id = p_task_id limit 1),
    'coordinators', coalesce((
      select jsonb_agg(jsonb_build_object('member_id', f.member_id, 'coordinator_id', f.coordinator_id)
                       order by f.member_id, f.coordinator_id)
      from public.freelancer_coordinators f), '[]'::jsonb),
    'freelancers', coalesce((
      select jsonb_agg(f.member_id order by f.member_id)
      from public.coordinated_freelancers f
      where f.to_at is null and f.member_id is not null), '[]'::jsonb),
    'labels', coalesce((
      select jsonb_agg(to_jsonb(l) order by l.name, l.id)
      from public.client_labels l), '[]'::jsonb)
  );
end;
$$;

comment on function public.task_page(uuid, integer, integer) is
  'v2.0 X3: a task''s page''s reads in one: task (getTask), assignees, stages, comments (the latest '
  'p_comments, newest first), submissions, reviews, activity (the latest p_activity of the task''s '
  'history), turns (v5.5: its hand-ins, completions and reopens apart from those, newest first), '
  'last_read (the caller''s own), coordinators, freelancers (the caller''s current) and labels '
  '(client_labels), each exactly the rows, columns, filter and order of its API read. '
  'Security invoker: every table''s policy decides. p_comments 1..201, p_activity 1..200.';
