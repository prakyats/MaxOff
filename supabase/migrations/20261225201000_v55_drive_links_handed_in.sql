-- v5.5 pasted Google Drive links as part of a hand-in (owner, 22 Dec 2026; DATA-MODEL §8c, WORKFLOWS §3 and §5D).
-- Expand-only: three nullable columns, a check widened, new functions; the others are re-created with their
-- signatures and keep the rights they have (they are not repeated here).
--
-- * A pasted link is handed in with what was copied of it, counted, and ticked to redo as one line.
-- * Mark done waits for a copy only while the copier is alive and the link isn't stuck, so it can never be locked.
-- * With a pasted link in the version, late is judged by the last thing somebody put in (task_submissions.judged_at),
--   and a task whose link was pasted in time isn't overdue while Google copies it (tasks.copying_since).

-- 1. Columns ------------------------------------------------------------------------------------------------------------------
alter table public.task_submissions add column judged_at timestamptz null;
comment on column public.task_submissions.judged_at is
  'v5.5: when a version with a pasted Drive link in it was all there (the last paste, file or stage), so waiting for Google '
  'makes nobody late. Null: judged by "at", as every version without one.';
alter table public.tasks add column copying_since timestamptz null;
comment on column public.tasks.copying_since is
  'v5.5: a link pasted before the deadline is being copied (since when it was pasted): the task isn''t overdue meanwhile. Kept by '
  'the trigger on drive_links; not part of the history.';
alter table public.handin_redo add column drive_link_id uuid null references public.drive_links (id);
alter table public.handin_redo drop constraint handin_redo_one_file;
alter table public.handin_redo
  add constraint handin_redo_one_file check (num_nonnulls(file_id, upload_file_id, drive_link_id) = 1),
  add constraint handin_redo_pasted_once unique (review_id, drive_link_id);
create index handin_redo_drive_link_idx on public.handin_redo (drive_link_id) where drive_link_id is not null;
comment on column public.handin_redo.drive_link_id is
  'v5.5: the ticked pasted link (file_id and upload_file_id are then null): its one top item moves whole.';

-- 2. What a pasted link means for Mark done, late and overdue --------------------------------------------------------------------
create function app.drive_copying_on(p_org uuid, p_now timestamptz default now())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app.drive_can_copy(p_org)
    and exists (select 1 from public.drive_account a where a.org_id = p_org and a.copier_ran_at > p_now - interval '15 minutes');
$$;
revoke all on function app.drive_copying_on(uuid, timestamptz) from public, anon, authenticated;
grant execute on function app.drive_copying_on(uuid, timestamptz) to service_role;
comment on function app.drive_copying_on(uuid, timestamptz) is
  'Internal (v5.5): MaxOff can copy into the studio''s Drive and its copier ran in the last 15 minutes. While it is not, a pasted '
  'link holds nothing up: not Mark done, and no deadline.';

create function app.drive_links_wait_for(p_task_id uuid, p_version integer)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_back text;
  v_count integer;
  v_ready integer;
  v_name text;
begin
  -- Only while somebody could still finish it: the copier ran in the last 15 minutes and the link isn't stuck. A dead job,
  -- a disconnected Drive or a hanging copy frees Mark done by itself; so does a Put back Drive didn't answer the first time.
  select min(app.drive_link_words(l)) filter (where l.state = 'left_out'),
         count(*) filter (where l.state <> 'left_out'), count(*) filter (where l.state = 'ready'),
         coalesce(min(app.drive_link_words(l)) filter (where l.state = 'ready'), min(app.drive_link_words(l)) filter (where l.state <> 'left_out'))
  into v_back, v_count, v_ready, v_name
  from public.drive_links l
  where l.task_id = p_task_id and l.version = p_version and l.submission_id is null and l.stuck_at is null
    and (l.state in ('checking', 'counting', 'ready', 'copying', 'verifying')
         or (l.state = 'left_out' and l.cleanup = 'untrash' and l.failing_since is null))
    and app.drive_copying_on(l.org_id);
  return case
    when v_back is not null then format('%s is still being put back. Try again in a moment.', v_back)
    -- One nobody has started waits for a tap, so it is said before those that only take time.
    when v_ready > 1 then format('%s Drive links haven''t been copied yet. Copy them, or leave them out.', v_ready)
    when v_ready = 1 then format('%s hasn''t been copied yet. Copy it, or leave it out.', v_name)
    when v_count > 1 then format('%s Drive links are still being copied. Wait for them, or leave them out.', v_count)
    when v_count = 1 then format('%s is still copying. Wait for it, or leave it out.', v_name) end;
end;
$$;
revoke all on function app.drive_links_wait_for(uuid, integer) from public, anon, authenticated;
grant execute on function app.drive_links_wait_for(uuid, integer) to service_role;
comment on function app.drive_links_wait_for(uuid, integer) is
  'Internal (v5.5, WORKFLOWS §5D): what Mark done waits for among a version''s pasted links, as it says it; null: nothing. The read '
  'says the same before the tap.';

create function app.drive_links_judged_at(p_task_id uuid, p_version integer)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  -- Null without a pasted link something was copied of: judged at the tap, as always.
  select least(now(), greatest(
           max(l.pasted_at),
           -- Files put into the pasted folder after the paste count from when they came there: an empty folder pasted
           -- early makes no late work look on time.
           (select max(i.arrived_at) from public.drive_link_items i join public.drive_links x on x.id = i.link_id
            where x.task_id = p_task_id and x.version = p_version and x.state <> 'left_out' and x.submission_id is null
              and i.kind <> 'folder' and i.state = 'checked' and i.arrived_at > x.pasted_at),
           (select max(h.done_at) from public.handin_files h
            where h.task_id = p_task_id and h.version = p_version and h.state = 'done'),
           (select max(f.done_at) from public.upload_files f
            where f.task_id = p_task_id and f.version = p_version and f.state = 'done'),
           (select max(s.done_at) from public.task_stages s where s.task_id = p_task_id)))
  from public.drive_links l
  where l.task_id = p_task_id and l.version = p_version and l.submission_id is null and l.state <> 'left_out' and l.files_copied > 0
  having count(*) > 0;
$$;
revoke all on function app.drive_links_judged_at(uuid, integer) from public, anon, authenticated;
grant execute on function app.drive_links_judged_at(uuid, integer) to service_role;
comment on function app.drive_links_judged_at(uuid, integer) is
  'Internal (v5.5, owner 22 Dec 2026): when the open version was all there, for one that holds a pasted link: the last paste, '
  'file or stage. Never Google''s time.';

create function app.drive_copying_since(p_task_id uuid, p_now timestamptz default now())
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select min(l.pasted_at) from public.drive_links l join public.tasks t on t.id = l.task_id
  where l.task_id = p_task_id and l.submission_id is null and l.stuck_at is null and l.version = app.handin_open_version(p_task_id)
    and l.pasted_at <= t.due_at and l.state in ('checking', 'counting', 'copying', 'verifying') and app.drive_copying_on(l.org_id, p_now);
$$;
revoke all on function app.drive_copying_since(uuid, timestamptz) from public, anon, authenticated;
grant execute on function app.drive_copying_since(uuid, timestamptz) to service_role;
comment on function app.drive_copying_since(uuid, timestamptz) is
  'Internal (v5.5): tasks.copying_since as it is now: the first paste before the deadline that is still being copied. Kept by the '
  'links'' and the deadline''s triggers, and by the clock in app.drive_links_watch.';

create function app.drive_links_copying()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task_id uuid := case tg_table_name when 'tasks' then (to_jsonb(new) ->> 'id')::uuid else (to_jsonb(new) ->> 'task_id')::uuid end;
  v_since timestamptz := app.drive_copying_since(v_task_id);
begin
  update public.tasks t set copying_since = v_since where t.id = v_task_id and t.copying_since is distinct from v_since;
  return null;
end;
$$;
revoke all on function app.drive_links_copying() from public, anon, authenticated;
grant execute on function app.drive_links_copying() to service_role;
create trigger drive_links_copying after insert or update of state, stuck_at, version, submission_id on public.drive_links
  for each row execute function app.drive_links_copying();
-- The deadline moves while a link is copied.
create trigger drive_links_deadline after update of due_at on public.tasks
  for each row when (old.due_at is distinct from new.due_at) execute function app.drive_links_copying();

-- Nothing moves and nobody knows why.
create function app.drive_links_watch(p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_task_id uuid;
  l public.drive_links;
  v_title text;
  v_count integer := 0;
begin
  -- By the clock, too: a copier that has stopped, or a Drive that waits to be connected, holds no deadline.
  for v_task_id in
    select c.id from public.tasks c
    where (c.copying_since is not null
           or exists (select 1 from public.drive_links d where d.task_id = c.id and d.submission_id is null and d.stuck_at is null
                      and d.state in ('checking', 'counting', 'copying', 'verifying')))
      and c.copying_since is distinct from app.drive_copying_since(c.id, p_now)
  loop
    -- A task somebody is changing is looked at the next time: the watch waits for nobody.
    perform 1 from public.tasks t where t.id = v_task_id for no key update skip locked;
    continue when not found;
    update public.tasks t set copying_since = app.drive_copying_since(t.id, p_now)
    where t.id = v_task_id and t.copying_since is distinct from app.drive_copying_since(t.id, p_now);
  end loop;
  for v_id, v_task_id in
    select x.id, x.task_id from public.drive_links x join public.drive_account a on a.org_id = x.org_id
    where x.state in ('checking', 'counting', 'copying', 'verifying') and x.stuck_at is null and app.drive_can_copy(x.org_id)
      -- Only just connected again: the copier is picking them up.
      and a.connected_at <= p_now - interval '30 minutes'
      -- What it waits for is known until half an hour after it should have gone on.
      and (coalesce(x.problem, '') not in ('busy', 'daily_limit', 'arriving') or x.next_at <= p_now - interval '30 minutes')
      -- Stopped here before, and nothing has come in since: looked at again (every hour) it is no half hour's hope again.
      and (exists (select 1 from public.drive_link_alerts s where s.link_id = x.id and s.kind = 'drive_link_stuck'
                   and s.answers = x.files_copied || ' of ' || x.files_total)
           or (x.moved_at <= p_now - interval '30 minutes'
               -- Google takes its time over a very big file: known, until it is looked for.
               and not exists (select 1 from public.drive_link_items i where i.link_id = x.id and i.state = 'copying' and i.next_try_at > p_now)))
  loop
    -- The task before the link, as everyone else does. After Mark done nobody is asked for anything: the mark alone.
    select case when t.state in ('todo', 'in_progress', 'changes_requested') then t.title end into v_title
    from public.tasks t where t.id = v_task_id for no key update skip locked;
    continue when not found;
    update public.drive_links set stuck_at = p_now
    where id = v_id and stuck_at is null and state in ('checking', 'counting', 'copying', 'verifying')
    returning * into l;
    continue when l.id is null;
    v_count := v_count + 1;
    -- A copier that has stopped is ours to put right, and told to us (job_runs), never to people.
    if v_title is not null and app.drive_copying_on(l.org_id, p_now)
       and app.drive_link_told(l, 'drive_link_stuck', l.files_copied || ' of ' || l.files_total) then
      perform app.drive_link_notice(l, array[app.drive_link_person(l)] || app.upload_recipients(l.task_id),
        'drive_link_stuck', 'Copying has stopped: ' || v_title,
        'Files from the pasted Drive link have not moved for 30 minutes. Tap Try again on the link. The task can be marked done without them.');
    end if;
  end loop;
  return v_count;
end;
$$;
revoke all on function app.drive_links_watch(timestamptz) from public, anon, authenticated;
grant execute on function app.drive_links_watch(timestamptz) to service_role;
comment on function app.drive_links_watch(timestamptz) is
  'v5.5, every 5 minutes (pg_cron): a link being looked at or copied that has not moved for 30 minutes without a known reason is '
  'stuck. It no longer holds Mark done, and whoever pasted it and the task''s Admins are told once a stop (the Owner by the upload '
  'link''s rule: he made the task, or nobody approves it), never about a copier that has stopped itself. It also keeps '
  'tasks.copying_since by the clock.';
do $$
begin
  perform cron.schedule('drive_links_watch', '*/5 * * * *', 'select app.drive_links_watch(now())');
end;
$$;

-- 3. Mark done, with pasted links in the version ------------------------------------------------------------------------------
create or replace function public.task_submit_done(task_id uuid, note text default null, late_reason text default null, on_behalf_of uuid default null)
returns task_state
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
  v_judged timestamptz;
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
  v_waits := coalesce(app.handin_waits_for(v_task.id, v_version, v_actor), app.drive_links_wait_for(v_task.id, v_version));
  if v_waits is not null then
    perform app.fail('INVALID_STATE', v_waits);
  end if;

  -- v5.5: waiting for Google makes nobody late. With a pasted link in it, the version is judged by the last thing
  -- somebody put into it.
  v_judged := app.drive_links_judged_at(v_task.id, v_version);
  v_late := coalesce(v_judged, now()) > v_task.due_at;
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
  insert into public.task_submissions (task_id, version, note, submitted_by, on_behalf_of, judged_at)
  values (v_task.id, v_version, v_note, v_actor, task_submit_done.on_behalf_of, v_judged)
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
  -- A Put back Drive hasn't done by now ends with it, as for a file: the link stays left out.
  update public.drive_links l set cleanup = null, next_at = null
  where l.task_id = v_task.id and l.version = v_version and l.state = 'left_out' and l.cleanup = 'untrash';
  -- A pasted link is handed in with what was copied of it, all or in part.
  with linked as (
    update public.drive_links l set submission_id = v_submission, files_handed_in = l.files_copied, bytes_handed_in = l.bytes_copied
    where l.task_id = v_task.id and l.version = v_version and l.submission_id is null and l.state <> 'left_out' and l.files_copied > 0
    returning l.files_copied, l.bytes_copied)
  select v_files + coalesce(sum(files_copied), 0), v_bytes + coalesce(sum(bytes_copied), 0) into v_files, v_bytes from linked;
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

create or replace function public.handin_counts(p_submission_ids uuid[])
returns table (submission_id uuid, files integer, bytes bigint)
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
  select s.id, (added.files + sent.files + pasted.files)::integer, (added.bytes + pasted.bytes)::bigint
  from public.task_submissions s
  cross join lateral (
    select count(*) as files, coalesce(sum(h.size_bytes), 0) as bytes from public.handin_files h
    where h.submission_id = s.id and h.state in ('done', 'missing_in_drive')) added
  -- v5.5: the version's files that came by the upload link count too; the Crew may ask this, so their size stays
  -- out of it.
  cross join lateral (
    select count(*) as files from public.upload_files f
    where f.submission_id = s.id and f.state in ('done', 'missing_in_drive')) sent
  -- And the files of its pasted Drive links: what was copied when the version was handed in.
  cross join lateral (
    select coalesce(sum(l.files_handed_in), 0) as files, coalesce(sum(l.bytes_handed_in), 0) as bytes
    from public.drive_links l where l.submission_id = s.id) pasted
  where s.id = any (p_submission_ids) and added.files + sent.files + pasted.files > 0 and app.task_visible(s.task_id);
end;
$$;

-- 4. Redo: a pasted link is one line, and its one top item moves whole --------------------------------------------------------
create or replace function public.task_review_files(p_task_id uuid, p_reason text, p_file_ids uuid[] default '{}'::uuid[])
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
  v_pasted text[];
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
    select array_agg(l.drive_name order by l.drive_name) into v_pasted
    from public.drive_links l join public.task_submissions s on s.id = l.submission_id
    where l.id = any (v_ids) and l.task_id = p_task_id and l.drive_id is not null and l.missing_seen_at is null and s.version = v_latest;
    v_names := coalesce(v_names, '{}') || coalesce(v_pasted, '{}');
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
  insert into public.handin_redo (org_id, task_id, review_id, file_id, upload_file_id, drive_link_id, ticked_by)
  select v_me.org_id, p_task_id, v_review.id, h.id, f.id, l.id, v_me.id
  from unnest(v_ids) x
  left join public.handin_files h on h.id = x
  left join public.upload_files f on f.id = x and h.id is null
  left join public.drive_links l on l.id = x and h.id is null and f.id is null;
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
                 (select f.version from public.upload_files f where f.id = r.upload_file_id),
                 (select l.version from public.drive_links l where l.id = r.drive_link_id)) < new.version;
  return null;
end;
$$;

create or replace function public.handin_redo_claim(p_task_id uuid)
returns table (redo_id uuid, file_id uuid, task_id uuid, account_sub text, drive_file_id text, drive_parent_id text, drive_name text, name text, version integer)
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
                      where f.id = r.upload_file_id and f.drive_file_id is not null)
           or exists (select 1 from public.drive_links l where l.id = r.drive_link_id and l.drive_id is not null))
    returning r.id, r.file_id, r.upload_file_id, r.drive_link_id, r.created_at)
  select x.redo_id, x.file_id, x.task_id, x.account_sub, x.drive_file_id, x.drive_parent_id, x.drive_name, x.name, x.version
  from (select c.id as redo_id, h.id as file_id, h.task_id, h.account_sub, h.drive_file_id, h.drive_parent_id,
               coalesce(h.drive_name, h.name) as drive_name, h.name, h.version, c.created_at
        from claimed c join public.handin_files h on h.id = c.file_id
        union all
        -- v5.5: by the upload link. It goes there under its sender's name, as "Sam - clip.mp4".
        select c.id, f.id, f.task_id, f.account_sub, f.drive_file_id, f.drive_parent_id,
               u.folder_name || ' - ' || f.name, f.name, f.version, c.created_at
        from claimed c join public.upload_files f on f.id = c.upload_file_id
        join public.upload_uploaders u on u.id = f.uploader_id
        union all
        select c.id, l.id, l.task_id, l.account_sub, l.drive_id, l.parent_drive_id, l.drive_name, l.drive_name, l.version, c.created_at
        from claimed c join public.drive_links l on l.id = c.drive_link_id) x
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
  if v.drive_link_id is not null then
    insert into public.activity_log (org_id, actor_id, entity, entity_id, action, meta)
    select v.org_id, v.ticked_by, 'tasks', v.task_id, 'handin_file_moved_earlier',
           jsonb_build_object('link_id', l.id, 'name', l.drive_name, 'version', l.version, 'redone_in', v.redone_in)
    from public.drive_links l where l.id = v.drive_link_id;
    return;
  end if;
  select h.* into v_file from public.handin_files h where h.id = v.file_id;
  insert into public.activity_log (org_id, actor_id, entity, entity_id, action, meta)
  values (v.org_id, v.ticked_by, 'tasks', v.task_id, 'handin_file_moved_earlier',
          jsonb_build_object('file_id', v_file.id, 'name', coalesce(v_file.drive_name, v_file.name),
                             'version', v_file.version, 'redone_in', v.redone_in));
end;
$$;

-- 5. The read ------------------------------------------------------------------------------------------------------------------
create function app.drive_links_read(p_task_id uuid, p_version integer, p_viewer uuid, p_reviewer boolean, p_part boolean,
                                     p_marks_done boolean, p_open boolean)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', l.id, 'name', l.name, 'drive_name', l.drive_name, 'kind', l.kind, 'state', l.state, 'problem', l.problem,
    'state_before', l.state_before, 'pasted_by', l.pasted_by, 'on_behalf_of', l.on_behalf_of, 'pasted_at', l.pasted_at,
    'mine', l.pasted_by = p_viewer, 'started', l.started_at is not null, 'done_at', l.done_at, 'stuck', l.stuck_at is not null,
    -- When it carries on by itself: Google's limit, an original still changing, a closed link looked at again.
    'resumes_at', case when l.problem in ('busy', 'daily_limit', 'arriving', 'copy_off') or l.state = 'private' then l.next_at end,
    -- While it is being counted the first time: how many were found so far.
    'files', case when l.state = 'counting' and l.rounds_done = 0
                  then (select count(*) from public.drive_link_items i where i.link_id = l.id and i.kind <> 'folder' and i.state <> 'owned')
                  else l.files_total end,
    'folders', l.folders_total, 'bytes', l.bytes_total,
    'files_copied', l.files_copied, 'bytes_copied', l.bytes_copied,
    'files_refused', l.files_refused, 'files_owned', l.files_owned, 'not_open', l.not_open,
    -- Folders among the refused: not files, and not in "files".
    'folders_refused', case when l.files_refused > 0 then (select count(*) from public.drive_link_items i
                                                           where i.link_id = l.id and i.state = 'refused' and i.kind = 'folder') else 0 end,
    -- Who may ask which weren't copied, and why, as drive_link_not_copied decides it: also after Mark done.
    'can_list_not_copied', p_reviewer or l.pasted_by = p_viewer or p_marks_done,
    -- After the hand-in: counted apart, "Arrived after Mark done".
    'files_late', case when l.submission_id is not null then greatest(l.files_copied - coalesce(l.files_handed_in, 0), 0)
                       when not p_open then l.files_copied else 0 end,
    'bytes_late', case when l.submission_id is not null then greatest(l.bytes_copied - coalesce(l.bytes_handed_in, 0), 0)
                       when not p_open then l.bytes_copied else 0 end,
    -- The studio's room and the day's allowance: asked once, for however many links.
    'fits', case when l.state = 'ready'
                 then coalesce(c.to_copy <= (select app.drive_room(t.org_id) from public.tasks t where t.id = p_task_id), true) end,
    'today', case when l.state = 'ready'
                  then c.to_copy <= (select app.drive_copy_left(t.org_id) from public.tasks t where t.id = p_task_id) end,
    'left_out_at', l.left_out_at, 'left_out_by', l.left_out_by, 'trashed_at', l.trashed_at, 'cleanup', l.cleanup,
    'cleanup_failed', l.cleanup_failed_at is not null,
    -- Not in Drive any more, or moved out of the task's folder by hand: MaxOff leaves it where it is.
    'gone', coalesce(l.cleanup_error = 'gone', false), 'moved', coalesce(l.cleanup_error = 'moved', false),
    'missing', l.missing_seen_at is not null,
    -- Part of what its version handed in, and there: only then can it be ticked to redo (as for a file).
    'handed_in', l.submission_id is not null and l.drive_id is not null and l.missing_seen_at is null,
    'redo', exists (select 1 from public.handin_redo r where r.drive_link_id = l.id),
    'redone_in', (select max(r.redone_in) from public.handin_redo r where r.drive_link_id = l.id),
    'moved_earlier', exists (select 1 from public.handin_redo r where r.drive_link_id = l.id and r.moved_at is not null),
    -- Also ahead of time: while a stranger can't open it or its owner has copying off, it starts once it is allowed.
    'can_start', c.may and l.started_at is null and (l.state in ('checking', 'counting', 'ready', 'private')
                                                     or (l.state = 'failed' and l.problem = 'copy_off' and l.next_at is not null)),
    'can_leave_out', c.may and l.state <> 'left_out',
    'can_put_back', c.may and l.state = 'left_out' and l.cleanup is null and (l.drive_id is null or l.trashed_at is not null)
      and not exists (select 1 from public.drive_links o where o.task_id = l.task_id and o.version = l.version and o.source_id = l.source_id
                      and o.id <> l.id and (o.state <> 'left_out' or o.cleanup = 'untrash'))
      and (select count(*) from public.drive_links o where o.task_id = l.task_id and o.version = l.version and o.state <> 'left_out') < 10,
    -- The Owner and the task's Admins always may, too (owner, 22 Dec 2026). A left-out copy's place in Drive's trash is still
    -- owed after Mark done; nothing else is anybody's to do then.
    'can_retry', case when l.state = 'left_out' then l.cleanup is not null and l.cleanup_failed_at is not null and l.cleanup_error is distinct from 'moved'
                             and (p_reviewer or p_part and (l.pasted_by = p_viewer or p_marks_done))
                             and (l.cleanup = 'trash' or p_open and l.submission_id is null)
                      else (c.may or p_reviewer and p_open and l.submission_id is null)
                           and (l.state in ('private', 'failed', 'partly', 'stopped') or l.stuck_at is not null) end,
    -- The pasted address goes to whoever pasted it, the Owner and the task's Admins; the copy's id to the last two.
    'source_id', case when p_reviewer or l.pasted_by = p_viewer then l.source_id end,
    'source_key', case when p_reviewer or l.pasted_by = p_viewer then l.source_key_sealed end,
    'drive_id', case when p_reviewer and l.state <> 'left_out' then l.drive_id end)
    order by l.pasted_at, l.id), '[]'::jsonb)
  from public.drive_links l
  cross join lateral (select p_open and p_part and l.submission_id is null and (l.pasted_by = p_viewer or p_marks_done) as may,
                             -- What there is to copy, without what can't be: as app.drive_link_next asks for room.
                             case when l.state = 'ready' then (select coalesce(sum(i.size_bytes), 0) from public.drive_link_items i
                                                               where i.link_id = l.id and i.kind <> 'folder' and i.state = 'waiting') end as to_copy) c
  where l.task_id = p_task_id and l.version = p_version;
$$;
revoke all on function app.drive_links_read(uuid, integer, uuid, boolean, boolean, boolean, boolean) from public, anon, authenticated;
grant execute on function app.drive_links_read(uuid, integer, uuid, boolean, boolean, boolean, boolean) to service_role;
comment on function app.drive_links_read(uuid, integer, uuid, boolean, boolean, boolean, boolean) is
  'Internal (v5.5): one version''s pasted links for handin_versions: how far each copy is and what the viewer may do with it, as '
  'app.drive_link_for_change decides it. The address (its id and sealed key) only for whoever pasted it and the task''s Admins.';

create function public.drive_link_not_copied(p_link_id uuid)
returns table (name text, path text, kind text, reason text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me public.members;
  l public.drive_links;
begin
  select m.* into v_me from app.current_member() m;
  if v_me.id is null then
    perform app.fail('UNAUTHENTICATED', 'Your account is not active.');
  end if;
  select d.* into l from public.drive_links d where d.id = p_link_id and d.org_id = v_me.org_id;
  if l.id is null or not app.task_visible(l.task_id) then
    perform app.fail('NOT_FOUND', 'This link does not exist.');
  end if;
  if l.pasted_by <> v_me.id and not app.upload_manager(l.task_id)
     and not exists (select 1 from public.tasks t where t.id = l.task_id
                     and (t.primary_owner_id = v_me.id or app.coordinator_of(t.primary_owner_id) = v_me.id)) then
    perform app.fail('FORBIDDEN', 'Only whoever pasted this link, the primary owner and the task''s Admins see that.');
  end if;
  return query
  select i.name, i.path, i.kind, i.reason from public.drive_link_items i
  where i.link_id = l.id and i.state = 'refused' order by i.path, i.name limit 200;
end;
$$;
revoke all on function public.drive_link_not_copied(uuid) from public, anon;
grant execute on function public.drive_link_not_copied(uuid) to authenticated, service_role;
comment on function public.drive_link_not_copied(uuid) is
  'v5.5: the files and folders of a pasted link that weren''t copied, each with why (the first 200). For whoever pasted it, whoever '
  'marks the task done, and the task''s Admins. What a stranger can''t see is counted on the link and never named.';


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
  v_no_drive text;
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
  v_no_drive := app.upload_way(p_task_id, 'drive');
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
  -- People outside whose files are on their way by the upload link right now. A link made with an older key
  -- opens for nobody any more, so nothing of its is coming.
  select count(distinct f.uploader_id) into v_sending from public.upload_files f
  join public.upload_links l on l.id = f.link_id and l.token_hash is not null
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
        'reason', case when v_no_link in ('task_closed', 'drive_off') then v_no_link end),
      'drive', jsonb_build_object('shown', v_no_drive is null,
        'reason', case when v_no_drive in ('task_closed', 'drive_off', 'too_many') then v_no_drive end)),
    -- What Mark done waits for of the pasted links, in the words it refuses with; null: nothing.
    'copying', case when v_with_people then app.drive_links_wait_for(p_task_id, v_open) end,
    -- With a pasted link in the open version: when it was all there, which Mark done judges on time or late by.
    'judged_at', case when v_with_people then app.drive_links_judged_at(p_task_id, v_open) end,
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
              'at_limit', h.google_limit_at is not null and app.handin_on_its_way(h),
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
            from public.handin_files h where h.task_id = p_task_id and h.version = vn.version), '[]'::jsonb),
          'drive_links', app.drive_links_read(p_task_id, vn.version, v_me.id, v_reviewer, v_part, v_marks_done, v_with_people and vn.version = v_open))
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
              where v_reviewer and f2.task_id = p_task_id and f2.version is not null
              union
              select l2.version from public.drive_links l2 where l2.task_id = p_task_id) vn
        left join public.task_submissions s on s.task_id = p_task_id and s.version = vn.version
        cross join lateral (
          select count(*) as files from public.upload_files f3
          where f3.task_id = p_task_id and f3.version = vn.version and f3.state = 'done') c
      ) x), '[]'::jsonb));
end;
$$;

-- 6. Late and overdue: one rule, and every place that reads it ----------------------------------------------------------------
create or replace function app.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  id_column text := coalesce(tg_argv[0], 'id');
  override jsonb := nullif(current_setting('app.audit_override', true), '')::jsonb;
  old_row jsonb;
  new_row jsonb;
  row_data jsonb;
  diff_old jsonb := '{}'::jsonb;
  diff_new jsonb := '{}'::jsonb;
  key text;
  entity_uuid uuid;
  org uuid;
begin
  if override is not null then
    perform set_config('app.audit_override', '', true);
  end if;

  if tg_op = 'INSERT' then
    new_row := to_jsonb(new);
    row_data := new_row;
    diff_new := new_row - 'updated_at';
  elsif tg_op = 'UPDATE' then
    old_row := to_jsonb(old);
    new_row := to_jsonb(new);
    row_data := new_row;
    for key in select jsonb_object_keys(new_row) loop
      -- copying_since (v5.5) follows the copier, minute by minute: it is no change anybody made to the task.
      if key not in ('updated_at', 'copying_since') and old_row -> key is distinct from new_row -> key then
        diff_old := diff_old || jsonb_build_object(key, old_row -> key);
        diff_new := diff_new || jsonb_build_object(key, new_row -> key);
      end if;
    end loop;
    if diff_new = '{}'::jsonb then
      return null; -- nothing changed, nothing to record
    end if;
  else
    old_row := to_jsonb(old);
    row_data := old_row;
    diff_old := old_row - 'updated_at';
  end if;

  entity_uuid := (row_data ->> id_column)::uuid;
  org := coalesce(
    (row_data ->> 'org_id')::uuid,
    case when tg_table_name = 'organizations' then entity_uuid end,
    app.current_org_id()
  );

  insert into public.activity_log (org_id, actor_id, on_behalf_of_id, entity, entity_id, action, diff, meta)
  values (
    org,
    auth.uid(),
    -- The override's on_behalf_of (a transition function), else the row's own on_behalf_of column
    -- (the API paths: a comment or a stage tick for a freelancer; 4A review S2, ADR-0013 §3): on an
    -- insert, and on an update that is a tick (on_behalf_of or done_at changed). Never on another
    -- update or a delete: renaming a stage once ticked for a freelancer is the manager's own act.
    coalesce(
      nullif(override ->> 'on_behalf_of', ''),
      case when tg_op = 'INSERT'
                or (tg_op = 'UPDATE' and (diff_new ? 'on_behalf_of' or diff_new ? 'done_at'))
           then nullif(row_data ->> 'on_behalf_of', '') end)::uuid,
    tg_table_name,
    entity_uuid,
    coalesce(override ->> 'action', lower(tg_op)),
    jsonb_build_object('old', diff_old, 'new', diff_new),
    coalesce(override -> 'meta', '{}'::jsonb)
  );
  return null;
end;
$$;

create or replace function app.tasks_overdue(p_org uuid, p_now timestamptz)
returns SETOF tasks
language sql
stable
set search_path = ''
as $$
  select t.* from public.tasks t
  where t.org_id = p_org and t.archived_at is null
    and app.task_is_overdue(t.state, t.due_at, coalesce(t.held_at, t.copying_since), p_now);
$$;

-- A month's snapshot: "overdue" as every list says it; nothing corrects a closed month's afterwards.
CREATE OR REPLACE FUNCTION app.month_snapshot_reports(p_org uuid, p_month date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
 SET "TimeZone" TO 'UTC'
AS $function$
declare
  v_month date := app.month_start(p_month);
  v_last date := (v_month + interval '1 month')::date - 1;
  -- Work due from here on is the month after's.
  v_end timestamptz := app.ist_day_start(v_last + 1);
  -- The month before, whole: what an ended month's Client work compares with.
  v_prev date := (v_month - interval '1 month')::date;
  v_today date := app.today_ist();
begin
  if p_org is null or v_month is null then
    perform app.fail('VALIDATION', 'Pick a month.');
  end if;
  -- As app.month_snapshot_build: only for an Owner of p_org. The reads below answer for the caller's organization.
  if not (select app.has_permission('finance.view'))
     or (select c.org_id from app.current_member() c) is distinct from p_org then
    perform app.fail('FORBIDDEN', 'Only the Owner closes a month.');
  end if;

  return jsonb_build_object(
    'team', (
      select coalesce(jsonb_agg(
          to_jsonb(s) || jsonb_build_object('hours', to_jsonb(h) - 'id', 'days', to_jsonb(d.statuses))
          -- The page's own order (month_summary_v2's), so a closed month reads as it did.
          order by s.full_name, s.id), '[]'::jsonb)
      from public.month_summary_v2(v_month) s
      left join public.month_summary_hours(v_month) h on h.id = s.id
      left join public.report_people_days_v2(v_month, v_last) d on d.member_id = s.id),
    'people', (
      -- Open and overdue at this moment, of the month or from before it, in report_people_v2's own terms.
      with left_open as (
        select t.primary_owner_id as member_id, count(*)::integer as open_now,
          count(*) filter (where app.task_is_overdue(t.state, t.due_at, coalesce(t.held_at, t.copying_since), now()))::integer as overdue_now
        from public.tasks t
        where t.org_id = p_org and t.archived_at is null and t.due_at < v_end
          and t.state in ('todo', 'in_progress', 'submitted', 'admin_approved', 'changes_requested')
        group by t.primary_owner_id),
      rows as materialized (
        select r.member_id,
          to_jsonb(r) || jsonb_build_object('open_now', coalesce(o.open_now, 0),
                                            'overdue_now', coalesce(o.overdue_now, 0)) as row
        from public.report_people_v2(v_month, v_last) r
        join public.members m on m.id = r.member_id
        left join left_open o on o.member_id = r.member_id
        -- Work of the month, or on the team by then: not someone who joined after it, or is here for later work alone.
        where r.due > 0 or r.owned_completed > 0 or r.revision_loops > 0 or r.helped > 0 or r.noted_in_hours is not null
           or o.member_id is not null or (r.status = 'active' and app.to_ist_date(m.joined_at) <= v_last))
      select jsonb_build_object(
        'rows', (select coalesce(jsonb_agg(r.row order by r.member_id), '[]'::jsonb) from rows r),
        -- The page lists a late task under its owner's row, so never the Owner's own.
        'late', (
          select coalesce(jsonb_agg(to_jsonb(l) order by l.task_id), '[]'::jsonb)
          from public.report_task_delays_v2(v_month, v_last) l
          where l.primary_owner_id in (select r.member_id from rows r) and (not l.open or l.due_at < v_end)))),
    'client_work', (
      -- The deliverables of the month, of the one before it and still open from earlier, in report_client_board_v2's own
      -- terms: a client with one, or with a project completed in the month, is on By Admin.
      with items as materialized (
        select i.id, p.client_id, i.created_at, i.carried_from_item_id, y.period_start, d.period_date,
          app.deliverable_status(i.state, i.planned_date, d.period_date, p.state, p.held_at, v_today) as status,
          i.state = 'open' and p.state in ('open', 'in_progress') and p.held_at is null as in_work
        from public.project_items i
        join public.projects p on p.id = i.project_id and p.org_id = p_org
        left join public.project_cycles y on y.id = i.cycle_id
        cross join lateral (
          select app.deliverable_period_date(i.planned_date, y.period_end, p.delivery_date) as period_date) d
        where i.org_id = p_org
          -- By its planned date first (the period date of a dated one), as the board does; then by the period date.
          and (i.planned_date is null or i.planned_date between v_prev and v_last
               or (i.state = 'open' and i.planned_date <= v_last))
          and d.period_date <= v_last and (i.state = 'open' or d.period_date >= v_prev)),
      own as (
        select i.client_id,
          count(*) filter (where i.status = 'overdue' and i.period_date < v_month)::integer as overdue_earlier,
          max(v_today - i.period_date) filter (where i.status = 'overdue')::integer as oldest_overdue_days
        from items i
        group by i.client_id),
      -- Stuck at this moment, of those, by report_client_board_v3's own rule: more than 3 days at the next step. Counted
      -- here, because the live lists stop at their 200 longest waits and later work can fill them.
      next_step as (
        select distinct on (s.item_id) s.item_id, s.previous_tick
        from (
          select l.item_id, l.done_at, row_number() over w as rank,
            max(l.done_at) over (w rows between unbounded preceding and 1 preceding) as previous_tick
          from public.project_item_stage_list l
          join items i on i.id = l.item_id and i.in_work
          where l.org_id = p_org and l.archived_at is null
          window w as (
            partition by l.item_id
            order by (l.group_label is not null), coalesce(l.group_position, '') collate "C",
              coalesce(l.group_label, '') collate "C", l.position collate "C", l.id)) s
        where s.done_at is null
        order by s.item_id, s.rank),
      waiting as (
        select i.client_id, count(*)::integer as stuck
        from next_step n
        join items i on i.id = n.item_id
        where extract(epoch from now() - coalesce(n.previous_tick,
        greatest(app.ist_day_start(i.period_start), case when i.carried_from_item_id is null then i.created_at end),
        i.created_at)) / 86400 > 3
        group by i.client_id)
      select jsonb_build_object(
        'clients', (
          select coalesce(jsonb_agg(
              (to_jsonb(c) - array['project_id', 'project_name', 'recurrence', 'delivery_date', 'overdue_outside',
                                   'due_next_3_days', 'stuck_oldest_days', 'stuck_oldest_stage'])
                || jsonb_build_object('on_board', o.client_id is not null or c.projects_completed > 0,
                                      'overdue_earlier', coalesce(o.overdue_earlier, 0),
                                      'oldest_overdue_days', o.oldest_overdue_days, 'stuck', coalesce(w.stuck, 0))
              order by c.client_id), '[]'::jsonb)
          from public.report_client_board_v3(v_month, v_last, v_prev, v_month - 1) c
          join public.clients k on k.id = c.client_id
          left join own o on o.client_id = c.client_id
          left join waiting w on w.client_id = c.client_id
          where c.project_id is null
            -- Work of the month, or a client of the time with nothing planned: not one who came after it, or is here for
            -- later work alone.
            and (o.client_id is not null or c.projects_completed > 0 or c.sent_back > 0
                 or (c.active and app.to_ist_date(k.activated_at) <= v_last))),
        'admins', (
          select coalesce(jsonb_agg(jsonb_build_object(
              'admin_id', a.admin_id, 'sent_back', a.sent_back, 'approve_median_hours', a.approve_median_hours,
              'overdue_earlier', a.overdue_earlier)
              order by a.admin_id nulls last), '[]'::jsonb)
          from public.report_admin_facts_v2(v_month, v_last) a))));
end;
$function$;

create or replace function app.eod_report_payload(p_org uuid, p_date date, p_now timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_from timestamptz := app.ist_day_start(p_date);
  v_to timestamptz := app.ist_day_start(p_date + 1);
  v_holiday text;
  v_weekly_off boolean;
  v_attendance jsonb;
  v_decisions jsonb;
  v_tasks jsonb;
  v_approvals jsonb;
  v_tomorrow jsonb;
  v_client_work jsonb;
  v_empty constant jsonb := '{"count": 0, "more": 0, "items": []}'::jsonb;
  v_owner uuid := app.org_owner_id(p_org);
  v_strip jsonb;
  -- v3.1: "overdue now" is read at the day's end, or now while the day is live.
  v_ref date := least(p_date + 1, app.to_ist_date(p_now));
begin
  select h.name into v_holiday from public.holidays h where h.org_id = p_org and h.date = p_date;
  select extract(dow from p_date)::int = any (s.weekly_off_days) into v_weekly_off
  from public.org_settings s where s.org_id = p_org;

  -- Attendance: every active employee (never the Owner, never a freelancer: they have no day) with
  -- a day on the date: their times, what the day stands at, and the flags. v3.1: a day still waiting
  -- for the Owner is waiting (app.attendance_bucket), never present or absent: its status is null.
  -- "In" is app.attendance_is_in (started and not decided away).
  with days as (
    select m.id, m.full_name,
           case when d.state in ('approved', 'corrected') then d.final_status end as status,
           app.attendance_is_in(d.state, d.final_status, d.started_at) as is_in,
           d.state = 'awaiting_choice' as not_started,
           d.state = 'pending_review' as waiting,
           d.proposed_by_system and d.state = 'pending_review' as proposed,
           d.started_at, d.ended_at, d.end_not_recorded, d.overtime_flag, d.overtime_reason,
           -- v1.9 W0 (6b.1): Late with its reason, and how the day ended early (if it did).
           -- v7.2: a Late the Owner cleared is no Late.
           case when d.late_cleared_at is null then d.late_minutes end as late_minutes,
           case when d.late_cleared_at is null then d.late_reason end as late_reason,
           (select e.state from public.early_leave_requests e
            where e.day_id = d.id and e.state in ('approved', 'left_unanswered', 'corrected')
            order by e.requested_at desc limit 1) as left_early
    from public.members m
    join public.attendance_days d on d.member_id = m.id and d.work_date = p_date
    where m.org_id = p_org and m.status = 'active' and m.role <> 'owner' and m.engagement = 'permanent'
  )
  select jsonb_build_object(
    'counts', jsonb_build_object(
      'in', count(*) filter (where is_in),
      'not_started', count(*) filter (where not_started),
      'present', count(*) filter (where status = 'present'),
      'on_leave', count(*) filter (where status in ('leave', 'half_day', 'comp_leave')),
      'absent', count(*) filter (where status = 'absent'),
      'proposed_absent', count(*) filter (where waiting and proposed),
      'waiting', count(*) filter (where waiting),
      'end_not_recorded', count(*) filter (where end_not_recorded),
      'overtime', count(*) filter (where overtime_flag),
      'late', count(*) filter (where late_minutes is not null),
      'left_early', count(*) filter (where left_early is not null)),
    'people', coalesce(jsonb_agg(jsonb_build_object(
      'member_id', id, 'name', full_name, 'status', status, 'waiting', waiting, 'proposed', proposed,
      'started_at', started_at, 'ended_at', ended_at, 'end_not_recorded', end_not_recorded,
      'overtime', overtime_flag, 'overtime_reason', overtime_reason,
      'late_minutes', late_minutes, 'late_reason', late_reason, 'left_early', left_early)
      order by full_name, id), '[]'::jsonb))
  into v_attendance
  from days;

  -- The decisions made that day: the Owner's attendance decisions (events with an actor: the
  -- automatic ones have none), leave decided, comp leave granted, revoked or reviewed, and expense
  -- claims decided or paid as a count (never an amount).
  select jsonb_build_object(
    'attendance', (
      select count(*) from public.attendance_events e
      join public.attendance_days d on d.id = e.attendance_day_id
      join public.members m on m.id = d.member_id
      where m.org_id = p_org and e.action in ('approved', 'corrected') and e.actor_id is not null
        and e.at >= v_from and e.at < v_to),
    'leave', jsonb_build_object(
      'approved', (
        select count(*) from public.leave_requests r join public.members m on m.id = r.member_id
        where m.org_id = p_org and r.state = 'approved' and r.decided_at >= v_from and r.decided_at < v_to),
      'rejected', (
        select count(*) from public.leave_requests r join public.members m on m.id = r.member_id
        where m.org_id = p_org and r.state = 'rejected' and r.decided_at >= v_from and r.decided_at < v_to)),
    'comp_leave', jsonb_build_object(
      'granted', (
        select count(*) from public.comp_leave_credits c join public.members m on m.id = c.member_id
        where m.org_id = p_org and c.granted_at >= v_from and c.granted_at < v_to),
      'revoked', (
        select count(*) from public.comp_leave_credits c join public.members m on m.id = c.member_id
        where m.org_id = p_org and c.revoked_at >= v_from and c.revoked_at < v_to),
      'reviewed', (
        select count(*) from public.extra_work_notes n join public.members m on m.id = n.member_id
        where m.org_id = p_org and n.decided_at >= v_from and n.decided_at < v_to)),
    'expense_claims', (
      select count(*) from public.expense_claims c join public.members m on m.id = c.member_id
      where m.org_id = p_org
        and ((c.decided_at >= v_from and c.decided_at < v_to) or (c.paid_at >= v_from and c.paid_at < v_to))))
  into v_decisions;

  -- Tasks: completed (Owner-approved) that day; handed in and waiting now; overdue now with the
  -- primary owner's late reason; cancelled that day with the reason; created that day. Freelancers
  -- are counted separately (the primary owner's engagement). Lists of up to 50, then a count.
  with t as (
    select t.id, t.title, t.state, t.due_at, t.late_reason, t.cancelled_reason, t.completed_at,
           t.cancelled_at, t.created_at, t.submitted_at, coalesce(t.held_at, t.copying_since) as held_at,
           m.full_name as owner_name, m.engagement = 'freelance' as freelance
    from public.tasks t
    join public.members m on m.id = t.primary_owner_id
    where t.org_id = p_org and t.archived_at is null
  ),
  -- v3.1: a task sits in one list only, the first that holds it: completed, cancelled, handed in
  -- (waiting for a decision), overdue (app.task_is_overdue: never a handed-in or held task), created.
  candidates as (
    select 1 as rank, 'completed' as grp, t.* from t where t.completed_at >= v_from and t.completed_at < v_to
    union all
    select 2, 'cancelled', t.* from t where t.cancelled_at >= v_from and t.cancelled_at < v_to
    union all
    select 3, 'handed_in', t.* from t where t.state in ('submitted', 'admin_approved')
    union all
    select 4, 'overdue', t.* from t where app.task_is_overdue(t.state, t.due_at, t.held_at, p_now)
    union all
    select 5, 'created', t.* from t where t.created_at >= v_from and t.created_at < v_to
  ),
  groups as (
    select distinct on (c.id) c.grp, c.id, c.title, c.state, c.due_at, c.late_reason, c.cancelled_reason,
           c.completed_at, c.cancelled_at, c.created_at, c.submitted_at, c.held_at, c.owner_name, c.freelance
    from candidates c order by c.id, c.rank
  ),
  numbered as (
    select g.*, row_number() over (partition by g.grp order by g.due_at, g.title, g.id) as n from groups g
  ),
  per_group as (
    select grp,
           count(*) as total,
           count(*) filter (where freelance) as freelance_total,
           coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
             'id', id, 'title', title, 'owner', owner_name, 'freelance', freelance,
             'due_at', case when grp = 'overdue' then due_at end,
             'late_reason', case when grp = 'overdue' then late_reason end,
             'since', case when grp = 'handed_in' then submitted_at end,
             'reason', case when grp = 'cancelled' then cancelled_reason end))
             order by n) filter (where n <= 50), '[]'::jsonb) as items
    from numbered
    group by grp
  ),
  shaped as (
    select grp, jsonb_build_object(
      'count', total, 'freelance', freelance_total, 'more', greatest(total - 50, 0), 'items', items) as value
    from per_group
  )
  select jsonb_build_object(
    'completed', coalesce((select value from shaped where grp = 'completed'), '{"count": 0, "freelance": 0, "more": 0, "items": []}'::jsonb),
    'handed_in', coalesce((select value from shaped where grp = 'handed_in'), '{"count": 0, "freelance": 0, "more": 0, "items": []}'::jsonb),
    'overdue', coalesce((select value from shaped where grp = 'overdue'), '{"count": 0, "freelance": 0, "more": 0, "items": []}'::jsonb),
    'cancelled', coalesce((select value from shaped where grp = 'cancelled'), '{"count": 0, "freelance": 0, "more": 0, "items": []}'::jsonb),
    'created', coalesce((select value from shaped where grp = 'created'), '{"count": 0, "freelance": 0, "more": 0, "items": []}'::jsonb))
  into v_tasks;

  -- Approvals: a count per approver at each step that day (an approval, or changes requested).
  select coalesce(jsonb_agg(jsonb_build_object(
    'reviewer_id', a.reviewer_id, 'name', a.name, 'step', a.step,
    'approved', a.approved, 'changes_requested', a.changes_requested)
    order by a.step desc, a.name, a.reviewer_id), '[]'::jsonb)
  into v_approvals
  from (
    select r.reviewer_id, coalesce(m.full_name, 'Someone') as name, r.step,
           count(*) filter (where r.decision = 'approved') as approved,
           count(*) filter (where r.decision = 'rejected') as changes_requested
    from public.task_reviews r
    join public.tasks t on t.id = r.task_id
    left join public.members m on m.id = r.reviewer_id
    where t.org_id = p_org and r.at >= v_from and r.at < v_to
    group by r.reviewer_id, m.full_name, r.step
  ) a;

  -- Tomorrow's events: the event tasks on the next IST date, with their people.
  select jsonb_build_object(
    'date', p_date + 1,
    'events', coalesce(jsonb_agg(jsonb_build_object(
      'id', e.id, 'title', e.title, 'start_at', e.event_start_at, 'end_at', e.event_end_at,
      'location', e.location, 'people', e.people)
      order by e.event_start_at nulls first, e.title, e.id), '[]'::jsonb))
  into v_tomorrow
  from (
    select t.id, t.title, t.event_start_at, t.event_end_at, t.location,
           coalesce((select jsonb_agg(m.full_name order by m.full_name)
                     from public.task_assignees a join public.members m on m.id = a.member_id
                     where a.task_id = t.id and a.removed_at is null), '[]'::jsonb) as people
    from public.tasks t
    where t.org_id = p_org and t.archived_at is null and t.state <> 'cancelled' and t.event_date = p_date + 1
  ) e;


  -- Client work (7.4, kickoff 7 decision 25): what happened to client items that IST day, per client
  -- Admin (the one who ran the client at that moment; null: a client with no Admin, the Owner's own).
  -- Done = the history's `done` entries ("Not done" and a rejection clear done_at); approved = the
  -- reviews' approvals (before amendment D3); sent back = the Owner's rejections, reopened = an Admin's
  -- (D3: the client's Admin reopening a done item); closed = cancelled that day (a cancel, a carry "close", a project cancel);
  -- carried = carried forward that day; projects completed = the history's `completed` entries. An
  -- item counts once per group however often it moved. Lists of up to 50, then a count. No amount.
  with ev as (
    select distinct on (e.grp, e.id) e.*
    from (
      select 'done'::text as grp, i.id, i.title, p.name as project, c.name as client, p.client_id,
             a.at, null::text as reason
      from public.activity_log a
      join public.project_items i on i.id = a.entity_id
      join public.projects p on p.id = i.project_id
      join public.clients c on c.id = p.client_id
      where a.org_id = p_org and a.entity = 'project_items' and a.action = 'done'
        and a.at >= v_from and a.at < v_to
      union all
      -- Review fix (amendment D3): a rejection is the Owner's send-back or an Admin's own reopen.
      -- v3.1: no "Approved" group (since D3 it is the same as Done); only the rejections.
      select case when r.reviewer_id = v_owner then 'sent_back' else 'reopened' end, i.id, i.title,
             p.name, c.name, p.client_id, r.at, case when r.decision = 'rejected' then r.reason end
      from public.item_reviews r
      join public.project_items i on i.id = r.item_id
      join public.projects p on p.id = i.project_id
      join public.clients c on c.id = p.client_id
      where r.org_id = p_org and r.at >= v_from and r.at < v_to and r.decision = 'rejected'
      union all
      -- v3.1: the deliverables overdue at the end of the day (app.deliverable_status), under the client's
      -- Admin now (the By Admin view's attribution); "at" is the planned date's start.
      -- v3.0.2 (owner 1 Dec 2026): undated-aware. An undated deliverable not done when its period ended is
      -- overdue too; "at" is its period date's start (app.deliverable_period_date), a dated one's planned date.
      select 'overdue', i.id, i.title, p.name, c.name, p.client_id,
             app.ist_day_start(app.deliverable_period_date(i.planned_date, cy.period_end, p.delivery_date)), null
      from public.project_items i
      join public.projects p on p.id = i.project_id
      join public.clients c on c.id = p.client_id
      left join public.project_cycles cy on cy.id = i.cycle_id
      where i.org_id = p_org and i.state = 'open'
        and app.deliverable_status(i.state, i.planned_date,
              app.deliverable_period_date(i.planned_date, cy.period_end, p.delivery_date),
              p.state, p.held_at, v_ref) = 'overdue'
      union all
      select 'closed', i.id, i.title, p.name, c.name, p.client_id, i.cancelled_at, i.cancelled_reason
      from public.project_items i
      join public.projects p on p.id = i.project_id
      join public.clients c on c.id = p.client_id
      where i.org_id = p_org and i.cancelled_at >= v_from and i.cancelled_at < v_to
      union all
      select 'carried', i.id, i.title, p.name, c.name, p.client_id, i.carry_decided_at, null
      from public.project_items i
      join public.projects p on p.id = i.project_id
      join public.clients c on c.id = p.client_id
      where i.org_id = p_org and i.carry_decision = 'carry_forward'
        and i.carry_decided_at >= v_from and i.carry_decided_at < v_to
      union all
      select 'projects_completed', p.id, p.name, p.name, c.name, p.client_id, a.at, null
      from public.activity_log a
      join public.projects p on p.id = a.entity_id
      join public.clients c on c.id = p.client_id
      where a.org_id = p_org and a.entity = 'projects' and a.action = 'completed'
        and a.at >= v_from and a.at < v_to
    ) e
    order by e.grp, e.id, e.at desc
  ),
  attributed as (
    -- v3.0.1: a client the Owner ran then (or runs now, for overdue-now) is his own: "Yours" (admin_id null).
    select ev.*, nullif(case when ev.grp = 'overdue'
      then (select cl.admin_id from public.clients cl where cl.id = ev.client_id)
      else (
      select s.admin_id from public.client_admin_assignments s
      where s.client_id = ev.client_id and s.from_at <= ev.at and (s.to_at is null or s.to_at > ev.at)
      order by s.from_at desc limit 1) end, v_owner) as admin_id
    from ev
  ),
  numbered as (
    select x.*, row_number() over (partition by x.admin_id, x.grp order by x.at, x.title, x.id) as n
    from attributed x
  ),
  per_group as (
    select admin_id, grp, jsonb_build_object(
      'count', count(*), 'more', greatest(count(*) - 50, 0),
      'items', coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', id, 'title', title, 'project', case when grp <> 'projects_completed' then project end,
        'client', client, 'reason', reason,
        -- v3.15 E3: an overdue deliverable's date (its period date, IST), for "n days late".
        'date', case when grp = 'overdue' then (at at time zone 'Asia/Kolkata')::date end))
        order by n) filter (where n <= 50), '[]'::jsonb)) as value
    from numbered
    group by admin_id, grp
  ),
  per_admin as (
    select k.admin_id, m.full_name as name,
           coalesce((select jsonb_object_agg(g.grp, g.value) from per_group g
                     where g.admin_id is not distinct from k.admin_id), '{}'::jsonb) as groups,
           b.status, b.overdue as pace_overdue, b.on_track, b.on_hold, b.due_next_3_days
    from (select distinct g.admin_id from per_group g
          union select b.admin_id from app.deliverables_by_admin(p_org, v_ref) b) k
    left join public.members m on m.id = k.admin_id
    left join app.deliverables_by_admin(p_org, v_ref) b on b.admin_id is not distinct from k.admin_id
  )
  select jsonb_build_object(
    'admins', coalesce((
      select jsonb_agg(jsonb_build_object(
        'admin_id', a.admin_id, 'name', a.name,
        -- v3.1: the By Admin status (behind: any overdue; at_risk: due in 3 days; on_track).
        'status', coalesce(a.status, 'on_track'),
        'pace', jsonb_build_object('overdue', coalesce(a.pace_overdue, 0), 'on_track', coalesce(a.on_track, 0),
                                   'on_hold', coalesce(a.on_hold, 0), 'due_next_3_days', coalesce(a.due_next_3_days, 0)),
        'done', coalesce(a.groups -> 'done', v_empty),
        'overdue', coalesce(a.groups -> 'overdue', v_empty),
        'sent_back', coalesce(a.groups -> 'sent_back', v_empty),
        'reopened', coalesce(a.groups -> 'reopened', v_empty),
        'closed', coalesce(a.groups -> 'closed', v_empty),
        'carried', coalesce(a.groups -> 'carried', v_empty),
        'projects_completed', coalesce(a.groups -> 'projects_completed', v_empty))
        order by case a.status when 'behind' then 0 when 'at_risk' then 1 else 2 end, a.name nulls last, a.admin_id)
      from per_admin a), '[]'::jsonb),
    'counts', (
      select jsonb_build_object(
        'done', count(*) filter (where grp = 'done'),
        'overdue', count(*) filter (where grp = 'overdue'),
        'sent_back', count(*) filter (where grp = 'sent_back'),
        'reopened', count(*) filter (where grp = 'reopened'),
        'closed', count(*) filter (where grp = 'closed'),
        'carried', count(*) filter (where grp = 'carried'),
        'projects_completed', count(*) filter (where grp = 'projects_completed'))
      from attributed))
  into v_client_work;

  -- v3.1 the top strip: deliverables done · overdue now · tasks completed · wait for you.
  v_strip := jsonb_build_object(
    'deliverables_done', coalesce((v_client_work #>> '{counts,done}')::integer, 0),
    'overdue_now', coalesce((v_client_work #>> '{counts,overdue}')::integer, 0),
    'tasks_completed', coalesce((v_tasks #>> '{completed,count}')::integer, 0),
    'wait_for_you', coalesce((app.decisions_waiting(p_org) ->> 'total')::integer, 0));

  return jsonb_build_object(
    'version', 2,
    'strip', v_strip,
    'date', p_date,
    'day_off', jsonb_build_object('holiday', v_holiday, 'weekly_off', coalesce(v_weekly_off, false)),
    'attendance', v_attendance,
    'decisions', v_decisions,
    'tasks', v_tasks,
    'approvals', v_approvals,
    'tomorrow', v_tomorrow,
    'client_work', v_client_work);
end;
$$;

create or replace function public.report_people_v2(p_from date, p_to date)
returns table (member_id uuid, full_name text, engagement text, status text, due integer, due_done integer, owned_completed integer, on_time integer, completed_late integer, helped integer, revision_loops integer, hand_in_hours numeric, noted_in_hours numeric, open_now integer, overdue_now integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  -- The guard first: reports.all, a bounded period.
  v_window tstzrange := app.report_window(p_from, p_to);
  v_org uuid := app.current_org_id();
begin
  return query
  with people as materialized (
    select m.id, m.full_name::text as full_name, m.engagement::text as engagement,
      m.status::text as status
    from public.members m
    where m.org_id = v_org and m.role <> 'owner'
  ),
  due_work as (
    select t.primary_owner_id as member_id, count(*)::integer as due,
      count(*) filter (where t.state = 'completed')::integer as due_done
    from public.tasks t
    where t.org_id = v_org and t.state <> 'cancelled' and t.archived_at is null
      and t.held_at is null
      and t.due_at >= lower(v_window) and t.due_at < upper(v_window)
    group by t.primary_owner_id
  ),
  -- Completed in the period, with the primary owner's assignment and first hand-in.
  done as materialized (
    select t.id, t.primary_owner_id, t.due_at,
      (select coalesce(s.judged_at, s.at) from public.task_submissions s where s.task_id = t.id
        order by s.version limit 1) as first_hand_in,
      -- How long it took is by the clock; whether it was on time is judged_at's to say (v5.5).
      (select s.at from public.task_submissions s where s.task_id = t.id order by s.version limit 1) as handed_in_at,
      (select a.assigned_at from public.task_assignees a where a.task_id = t.id
        and a.member_id = t.primary_owner_id and a.removed_at is null
        order by a.assigned_at limit 1) as owner_assigned_at,
      (select count(*) from public.task_reviews r
        where r.task_id = t.id and r.decision = 'rejected')::integer as sent_back
    from public.tasks t
    where t.org_id = v_org and t.state = 'completed'
      and t.completed_at >= lower(v_window) and t.completed_at < upper(v_window)
  ),
  owned as (
    select d.primary_owner_id as member_id,
      count(*) filter (where d.owner_assigned_at is not null)::integer as owned_completed,
      count(*) filter (where d.owner_assigned_at is not null
        and d.first_hand_in <= d.due_at)::integer as on_time,
      sum(d.sent_back)::integer as loops,
      percentile_cont(0.5) within group (
        order by extract(epoch from d.handed_in_at - d.owner_assigned_at) / 3600
      ) filter (where d.owner_assigned_at is not null) as hand_in_hours
    from done d
    group by d.primary_owner_id
  ),
  helped as (
    select a.member_id, count(distinct d.id)::integer as helped
    from done d
    join public.task_assignees a on a.task_id = d.id
    where a.removed_at is null and a.member_id <> d.primary_owner_id
    group by a.member_id
  ),
  noted_rows as materialized (
    select a.member_id, a.assigned_at, a.acknowledged_at
    from public.task_assignees a
    join public.tasks t on t.id = a.task_id
    where t.org_id = v_org and a.removed_at is null
      and a.acknowledged_at >= lower(v_window) and a.acknowledged_at < upper(v_window)
  ),
  -- The working days the notes span, each with its 10:00 and 18:00 IST instants. A note assigned
  -- more than a year before the period is measured from that year only (no real note waits so long).
  work_days as materialized (
    select app.ist_day_start(g.d::date) + interval '10 hours' as opens,
      app.ist_day_start(g.d::date) + interval '18 hours' as closes
    from generate_series(
      greatest(coalesce((select min(app.to_ist_date(n.assigned_at)) from noted_rows n), p_from),
        p_from - 366),
      p_to, interval '1 day') g(d)
    where app.is_working_day(g.d::date) is not false
  ),
  noted as (
    select x.member_id, percentile_cont(0.5) within group (order by x.hours) as lag_hours
    from (
      select n.member_id,
        coalesce((
          select sum(extract(epoch from least(n.acknowledged_at, w.closes)
            - greatest(n.assigned_at, w.opens)))
          from work_days w
          where w.closes > n.assigned_at and w.opens < n.acknowledged_at
        ), 0) / 3600 as hours
      from noted_rows n
    ) x
    group by x.member_id
  ),
  open_work as (
    select t.primary_owner_id as member_id, count(*)::integer as open_now,
      count(*) filter (
        where app.task_is_overdue(t.state, t.due_at, coalesce(t.held_at, t.copying_since), now()))::integer as overdue_now
    from public.tasks t
    where t.org_id = v_org and t.archived_at is null
      and t.state in ('todo', 'in_progress', 'submitted', 'admin_approved', 'changes_requested')
    group by t.primary_owner_id
  )
  select p.id, p.full_name, p.engagement, p.status,
    coalesce(u.due, 0),
    coalesce(u.due_done, 0),
    coalesce(o.owned_completed, 0),
    coalesce(o.on_time, 0),
    coalesce(o.owned_completed - o.on_time, 0),
    coalesce(h.helped, 0),
    coalesce(o.loops, 0),
    round(o.hand_in_hours::numeric, 1),
    round(n.lag_hours::numeric, 1),
    coalesce(w.open_now, 0),
    coalesce(w.overdue_now, 0)
  from people p
  left join due_work u on u.member_id = p.id
  left join owned o on o.member_id = p.id
  left join helped h on h.member_id = p.id
  left join noted n on n.member_id = p.id
  left join open_work w on w.member_id = p.id
  where p.status = 'active' or u.member_id is not null or o.member_id is not null
    or h.member_id is not null or n.member_id is not null or w.member_id is not null
  order by lower(p.full_name), p.id;
end;
$$;

create or replace function public.report_task_delays_v2(p_from date, p_to date)
returns table (task_id uuid, title text, primary_owner_id uuid, type_name text, client_name text, due_at timestamptz, handed_in_at timestamptz, open boolean, late_reason text)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  -- The guard first: reports.all, a bounded period.
  v_window tstzrange := app.report_window(p_from, p_to);
  v_org uuid := app.current_org_id();
begin
  return query
  with picked as materialized (
    -- Completed in the period, late: the rows' completed_late.
    select t.id, false as is_open
    from public.tasks t
    where t.org_id = v_org and t.state = 'completed'
      and t.completed_at >= lower(v_window) and t.completed_at < upper(v_window)
      and exists (select 1 from public.task_assignees a where a.task_id = t.id
        and a.member_id = t.primary_owner_id and a.removed_at is null)
      and not coalesce((select coalesce(s.judged_at, s.at) from public.task_submissions s where s.task_id = t.id
        order by s.version limit 1) <= t.due_at, false)
    union all
    -- Overdue now, whatever the deadline: the rows' overdue_now.
    select t.id, true
    from public.tasks t
    where t.org_id = v_org and t.archived_at is null
      and t.state in ('todo', 'in_progress', 'changes_requested')
      and app.task_is_overdue(t.state, t.due_at, coalesce(t.held_at, t.copying_since), now())
  )
  select t.id, t.title::text, t.primary_owner_id, ty.name::text, c.name::text, t.due_at,
    (select coalesce(s.judged_at, s.at) from public.task_submissions s where s.task_id = t.id order by s.version limit 1),
    p.is_open, t.late_reason::text
  from picked p
  join public.tasks t on t.id = p.id and t.org_id = v_org
  left join public.task_types ty on ty.id = t.task_type_id and ty.org_id = v_org
  left join public.clients c on c.id = t.client_id and c.org_id = v_org
  order by p.is_open desc, t.due_at, t.id
  limit 500;
end;
$$;

create or replace function public.report_tasks_month(p_month date)
returns table (due integer, due_done integer, completed_late integer, on_time integer, owned_completed integer, prev_on_time integer, prev_owned_completed integer, revision_loops integer, open_top jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_from date := date_trunc('month', p_month)::date;
  v_to date := (date_trunc('month', p_month) + interval '1 month - 1 day')::date;
  v_prev_from date := (date_trunc('month', p_month) - interval '1 month')::date;
  -- The guard first: reports.all, both periods bounded.
  v_window tstzrange := app.report_window(v_from, v_to);
  v_prev tstzrange := app.report_window(v_prev_from, v_from - 1);
  v_org uuid := app.current_org_id();
  v_today date := app.today_ist();
  v_point integer;
  v_prev_cut date := v_from - 1;
begin
  -- The same point last month: today's working-day number in this month, then that working day of
  -- the month before (or its last day, when it has fewer). A month that has ended: the whole month.
  if v_today between v_from and v_to then
    select count(*) into v_point
    from generate_series(v_from, v_today, interval '1 day') g(d)
    where app.is_working_day(g.d::date) is not false;
    select coalesce(min(x.d), v_from - 1) into v_prev_cut
    from (
      select g.d::date as d
      from generate_series(v_prev_from, v_from - 1, interval '1 day') g(d)
      where app.is_working_day(g.d::date) is not false
      order by g.d
      offset greatest(v_point - 1, 0) limit 1
    ) x;
  end if;
  return query
  with employees as materialized (
    select m.id, m.full_name, m.status
    from public.members m
    where m.org_id = v_org and m.engagement = 'permanent' and m.role <> 'owner'
  ),
  due_tasks as (
    select t.state
    from public.tasks t
    join employees e on e.id = t.primary_owner_id
    where t.org_id = v_org and t.state <> 'cancelled' and t.archived_at is null
      and t.held_at is null
      -- The month's IST bounds as instants: the index decides, not a date per row (A/B 3 Dec:
      -- app.to_ist_date on every task under its policy cost ~470 ms on the measure seeds).
      and t.due_at >= app.ist_day_start(v_from) and t.due_at < app.ist_day_start(v_to + 1)
  ),
  -- Completed this month or the month before, with the primary owner's first hand-in.
  done as materialized (
    select t.id, t.due_at, t.completed_at <@ v_window as this_month,
      (select coalesce(s.judged_at, s.at) from public.task_submissions s where s.task_id = t.id
        order by s.version limit 1) as first_hand_in,
      exists (select 1 from public.task_assignees a where a.task_id = t.id
        and a.member_id = t.primary_owner_id and a.removed_at is null) as owner_assigned,
      (select count(*) from public.task_reviews r
        where r.task_id = t.id and r.decision = 'rejected')::integer as sent_back
    from public.tasks t
    join employees e on e.id = t.primary_owner_id
    where t.org_id = v_org and t.state = 'completed'
      and t.completed_at >= lower(v_prev) and t.completed_at < upper(v_window)
      -- Last month only up to the same point.
      and (t.completed_at >= lower(v_window) or t.completed_at < app.ist_day_start(v_prev_cut + 1))
  ),
  -- v3.11: open tasks by their PRIMARY OWNER (once per task), as report_people_v2's open_now, so
  -- "Most open" equals that person's row on Tasks by person (advisor, 7 Dec 2026).
  open_work as (
    select t.primary_owner_id as member_id, count(*)::integer as open_now
    from public.tasks t
    where t.org_id = v_org and t.archived_at is null
      and t.state in ('todo', 'in_progress', 'submitted', 'admin_approved', 'changes_requested')
    group by t.primary_owner_id
  ),
  top as (
    select e.id, e.full_name, w.open_now
    from open_work w
    join employees e on e.id = w.member_id and e.status = 'active'
    where w.open_now > 0
    order by w.open_now desc, lower(e.full_name), e.id
    limit 2
  )
  select
    (select count(*) from due_tasks)::integer,
    (select count(*) filter (where d.state = 'completed') from due_tasks d)::integer,
    (select count(*) from done d
      where d.this_month and d.owner_assigned
        and not coalesce(d.first_hand_in <= d.due_at, false))::integer,
    (select count(*) from done d
      where d.this_month and d.owner_assigned and d.first_hand_in <= d.due_at)::integer,
    (select count(*) from done d where d.this_month and d.owner_assigned)::integer,
    (select count(*) from done d
      where not d.this_month and d.owner_assigned and d.first_hand_in <= d.due_at)::integer,
    (select count(*) from done d where not d.this_month and d.owner_assigned)::integer,
    (select coalesce(sum(d.sent_back), 0) from done d where d.this_month)::integer,
    coalesce((select jsonb_agg(jsonb_build_object(
        'member_id', x.id, 'full_name', x.full_name, 'open', x.open_now)
        order by x.open_now desc, lower(x.full_name), x.id) from top x), '[]'::jsonb);
end;
$$;

create or replace function app.reminders_tick(p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record;
  v_task public.tasks;
  v_today date := app.to_ist_date(p_now);
  v_send uuid[];
  v_member uuid;
  v_lead uuid;
  v_owner uuid;
  v_kind text;
  v_title text;
  v_body text;
  v_link text;
  v_n integer := 0;
  v_names text;
  v_ids uuid[];
begin
  -- One run at a time (two would send twice).
  perform pg_advisory_xact_lock(hashtext('app.reminders_tick'));

  -- 0. The end-day reminder first, in its own savepoint: it was a job of its own until 5.3. Every
  --    row below runs in a savepoint of its own too (phase 5 review), so one task that fails is
  --    logged and skipped, never costing the end-day reminder or anyone else's reminders.
  begin
    perform app.end_day_reminder(p_now);
  exception when others then
    raise warning 'reminders_tick: the end-day reminder failed: %', sqlerrm;
  end;

  -- a. Deadline rows that are due.
  for v_row in
    select r.* from public.task_reminders r
    where r.member_id is null and r.sent_at is null and r.cancelled_at is null and r.fire_at <= p_now
    order by r.fire_at, r.id
    for update skip locked
  loop
    begin
      select * into v_task from public.tasks t where t.id = v_row.task_id;
      -- A reminder whose moment passed over an hour ago (the job was down) is skipped, never sent
      -- late; an escalation is sent late while its condition still holds (owner 2026-10-06): the
      -- task still with its people and still overdue on the same deadline. A task no longer with
      -- its people, or a moved deadline: skipped, both.
      -- 6b.2: never an escalation about the Owner (the Owner became the primary owner after it was
      -- armed): dropped.
      if (v_row.fire_at < p_now - interval '1 hour' and v_row.kind <> 'overdue_escalation')
         or v_task.state not in ('todo', 'in_progress', 'changes_requested')
         -- v1.9 W7: nothing about a held task (its rows were cancelled by the hold).
         or v_task.held_at is not null
         or v_task.due_at is distinct from v_row.deadline
         or (v_row.kind = 'overdue_escalation' and v_task.primary_owner_id = app.org_owner_id(v_task.org_id)) then
        update public.task_reminders set cancelled_at = p_now where id = v_row.id;
        continue;
      end if;
      -- v5.5: nobody hears "overdue" while Google copies what was pasted in time; asked again in an hour.
      if v_row.kind in ('overdue', 'overdue_escalation') and v_task.copying_since is not null then
        update public.task_reminders set fire_at = p_now + interval '1 hour' where id = v_row.id;
        continue;
      end if;
      v_lead := coalesce(v_task.approving_admin_id, v_task.created_by);
      v_owner := app.org_owner_id(v_task.org_id);
      v_link := '/tasks/' || v_task.id;

      if v_row.kind in ('before_due', 'due') then
        v_send := '{}';
        for v_member in select unnest(app.task_people(v_task.id, false)) loop
          if app.reminder_paused(v_member, v_task.org_id, v_today) then
            -- Held to the person's next working day (kickoff 5 decision 13, owner 2026-10-02).
            insert into public.task_reminders (org_id, task_id, member_id, kind, offset_minutes, last_before_due, deadline, held, fire_at)
            values (v_task.org_id, v_task.id, v_member, v_row.kind, v_row.offset_minutes, v_row.last_before_due,
                    v_row.deadline, true, app.reminder_resume_at(v_member, v_task.org_id, v_today));
          else
            v_send := v_send || v_member;
          end if;
        end loop;
        v_kind := case when v_row.kind = 'due' then 'reminder_due_now'
                       when v_row.last_before_due then 'reminder_before_due_last' else 'reminder_before_due' end;
        v_title := case when v_row.kind = 'due' then 'Due now: ' else 'Due ' || app.reminder_in(v_row.offset_minutes) || ': ' end || v_task.title;
        perform app.notify(v_send, v_kind, v_title, 'Due ' || app.notify_when(v_task.due_at) || '.',
          v_link, 'tasks', v_task.id, jsonb_build_object('task_id', v_task.id), null);
      elsif v_row.kind = 'overdue' then
        perform app.notify(app.task_people(v_task.id, false) || v_lead, 'reminder_overdue', 'Overdue: ' || v_task.title,
          'It was due ' || app.notify_when(v_task.due_at) || '.', v_link, 'tasks', v_task.id,
          jsonb_build_object('task_id', v_task.id), null);
      elsif v_row.kind = 'event' then
        perform app.notify(app.task_people(v_task.id, false) || v_task.approving_admin_id, 'reminder_event',
          'Tomorrow: ' || v_task.title,
          coalesce('Starts ' || app.notify_when(v_task.event_start_at), app.notify_date(v_task.event_date))
            || coalesce(' · ' || v_task.location, '') || '.',
          v_link, 'tasks', v_task.id, jsonb_build_object('task_id', v_task.id), null);
      elsif v_row.kind = 'overdue_escalation' then
        v_title := 'A day overdue: ' || v_task.title;
        v_body := 'It was due ' || app.notify_when(v_task.due_at) || ' and nothing has been handed in.';
        perform app.notify(array[v_lead], 'escalation_overdue', v_title, v_body, v_link, 'tasks', v_task.id,
          jsonb_build_object('task_id', v_task.id), null, 1);
        if v_owner is distinct from v_lead then
          perform app.notify(array[v_owner], 'escalation_overdue', v_title, v_body, v_link, 'tasks', v_task.id,
            jsonb_build_object('task_id', v_task.id), null, 2);
        end if;
      end if;
      update public.task_reminders set sent_at = p_now where id = v_row.id;
    exception when others then
      raise warning 'reminders_tick: section a (a deadline row) skipped: %', sqlerrm;
    end;
  end loop;

  -- b. Held rows coming back: one message a person, when their deadlines are still ahead.
  for v_member in
    select distinct r.member_id from public.task_reminders r
    where r.held and r.sent_at is null and r.cancelled_at is null and r.fire_at <= p_now
  loop
    begin
      update public.task_reminders r set cancelled_at = p_now
      from public.tasks t
      where t.id = r.task_id and r.member_id = v_member and r.held and r.sent_at is null and r.cancelled_at is null
        and r.fire_at <= p_now
        and (t.state not in ('todo', 'in_progress', 'changes_requested') or t.held_at is not null
             or t.due_at <> r.deadline or t.due_at <= p_now
             or not exists (select 1 from public.task_assignees a
                            where a.task_id = t.id and a.member_id = v_member and a.removed_at is null));
      select array_agg(r.id), count(distinct r.task_id)::integer,
        case when bool_or(r.last_before_due) then 'reminder_before_due_last'
             when bool_or(r.kind = 'due') then 'reminder_due_now' else 'reminder_before_due' end
        into v_ids, v_n, v_kind
      from public.task_reminders r
      where r.member_id = v_member and r.held and r.sent_at is null and r.cancelled_at is null and r.fire_at <= p_now;
      if coalesce(array_length(v_ids, 1), 0) = 0 then
        continue;
      end if;
      if v_n = 1 then
        select t.* into v_task from public.tasks t
        join public.task_reminders r on r.task_id = t.id where r.id = v_ids[1];
        perform app.notify(array[v_member], v_kind, 'While you were away: ' || v_task.title || ' is due soon',
          'Due ' || app.notify_when(v_task.due_at) || '.', '/tasks/' || v_task.id, 'tasks', v_task.id,
          jsonb_build_object('task_id', v_task.id), null);
      else
        select string_agg(t.title || ' (due ' || app.notify_when(t.due_at) || ')', E'\n' order by t.due_at)
          into v_body
        from public.tasks t where t.id in (select r.task_id from public.task_reminders r where r.id = any (v_ids));
        perform app.notify(array[v_member], v_kind, format('While you were away: %s tasks are due soon', v_n),
          v_body, '/tasks', null, null, jsonb_build_object('task_ids',
            (select jsonb_agg(distinct r.task_id) from public.task_reminders r where r.id = any (v_ids))), null);
      end if;
      update public.task_reminders set sent_at = p_now where id = any (v_ids);
    exception when others then
      raise warning 'reminders_tick: section b (a held person) skipped: %', sqlerrm;
    end;
  end loop;

  -- c. Acknowledgement repeats: every ack_repeat_hours after assignment, to whoever has not noted.
  for v_row in
    select a.task_id, a.member_id, greatest(a.assigned_at, arm.armed_at, t.resumed_at) as since, t.org_id, t.title, s.ack_repeat_hours
    from public.task_assignees a
    join public.tasks t on t.id = a.task_id
    join public.task_reminder_arms arm on arm.task_id = t.id
    join public.org_settings s on s.org_id = t.org_id
    join public.members m on m.id = a.member_id and m.status = 'active'
    where a.removed_at is null and a.acknowledged_at is null
      and t.state not in ('completed', 'cancelled') and t.held_at is null
      and p_now >= greatest(a.assigned_at, arm.armed_at, t.resumed_at) + make_interval(hours => s.ack_repeat_hours)
      and not exists (select 1 from public.task_reminders r
        where r.task_id = a.task_id and r.member_id = a.member_id and r.kind = 'ack'
          and r.created_at >= a.assigned_at and r.fire_at > p_now - make_interval(hours => s.ack_repeat_hours))
  loop
    begin
      -- Paused today, or the first morning after a pause before the quiet hours end: skipped.
      if app.reminder_paused(v_row.member_id, v_row.org_id, v_today)
         or (app.reminder_paused(v_row.member_id, v_row.org_id, v_today - 1)
             and p_now < app.reminder_resume_at(v_row.member_id, v_row.org_id, v_today - 1)) then
        continue;
      end if;
      perform app.notify(array[v_row.member_id], 'reminder_not_noted', 'Please note this task: ' || v_row.title,
        'Open it and tap Task Noted so everyone knows you have seen it.', '/tasks/' || v_row.task_id,
        'tasks', v_row.task_id, jsonb_build_object('task_id', v_row.task_id), null);
      insert into public.task_reminders (org_id, task_id, member_id, kind, fire_at, sent_at)
      values (v_row.org_id, v_row.task_id, v_row.member_id, 'ack', p_now, p_now);
    exception when others then
      raise warning 'reminders_tick: section c (an acknowledgement repeat) skipped: %', sqlerrm;
    end;
  end loop;

  -- d. Not-noted escalations: one a task and level, naming everyone past the threshold. Never paused.
  for v_row in
    select t.id as task_id, t.org_id, t.title, lvl.level,
      case when lvl.level = 1 then coalesce(t.approving_admin_id, t.created_by) else app.org_owner_id(t.org_id) end as recipient,
      coalesce(t.approving_admin_id, t.created_by) as lead,
      array_agg(a.member_id order by m.full_name, a.member_id) as members,
      min(greatest(a.assigned_at, arm.armed_at, t.resumed_at)) as since
    from public.task_assignees a
    join public.tasks t on t.id = a.task_id
    join public.task_reminder_arms arm on arm.task_id = t.id
    join public.org_settings s on s.org_id = t.org_id
    -- 6b.2: never about the Owner (nobody is above the Owner); the Owner's repeats (c) stay.
    join public.members m on m.id = a.member_id and m.status = 'active' and m.role <> 'owner'
    cross join (values (1), (2)) as lvl(level)
    where a.removed_at is null and a.acknowledged_at is null
      and t.state not in ('completed', 'cancelled') and t.held_at is null
      and p_now >= greatest(a.assigned_at, arm.armed_at, t.resumed_at) + make_interval(hours =>
            case when lvl.level = 1 then s.ack_escalate_hours else s.ack_escalate_owner_hours end)
      and not exists (select 1 from public.task_reminders r
        where r.task_id = a.task_id and r.member_id = a.member_id and r.kind = 'ack_escalation'
          and r.escalation_level = lvl.level and r.created_at >= a.assigned_at)
    group by t.id, t.org_id, t.title, lvl.level, t.approving_admin_id, t.created_by
    order by lvl.level
  loop
    begin
      -- In a fixed order (owner, 2026-10-02: wording never changes between runs): by name, then id.
      select string_agg(app.member_name(x.id), ', ' order by x.ord) into v_names
      from unnest(v_row.members) with ordinality as x(id, ord);
      -- Level 2 is skipped when level 1 already went to the Owner (the Owner is told once).
      if not (v_row.level = 2 and v_row.lead = v_row.recipient)
         and v_row.recipient is not null and not (v_row.recipient = any (v_row.members)) then
        perform app.notify(array[v_row.recipient], 'escalation_not_noted', 'Not noted yet: ' || v_row.title,
          v_names || case when cardinality(v_row.members) = 1 then ' has' else ' have' end
            || ' not tapped Task Noted since ' || app.notify_when(v_row.since) || '.',
          '/tasks/' || v_row.task_id, 'tasks', v_row.task_id, jsonb_build_object('task_id', v_row.task_id), null, v_row.level);
      end if;
      insert into public.task_reminders (org_id, task_id, member_id, kind, escalation_level, fire_at, sent_at)
      select v_row.org_id, v_row.task_id, x, 'ack_escalation', v_row.level, p_now, p_now from unnest(v_row.members) x;
    exception when others then
      raise warning 'reminders_tick: section d (a not-noted escalation) skipped: %', sqlerrm;
    end;
  end loop;

  return (select count(*)::integer from public.task_reminders r where r.sent_at = p_now);
end;
$$;

-- 7. A left-out upload is never taken for a file that is something else's ---------------------------------------------------------
create index drive_link_items_aside_idx on public.drive_link_items (aside_id) where aside_id is not null;
create index drive_link_items_kept_idx on public.drive_link_items (kept_id) where kept_id is not null;

create function public.drive_ids_elsewhere(p_file_id uuid, p_ids text[])
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(x.id), '{}') from unnest(coalesce(p_ids, '{}')) x(id)
  where exists (select 1 from public.handin_files h where h.drive_file_id = x.id and h.id is distinct from p_file_id)
     or exists (select 1 from public.upload_files f where f.drive_file_id = x.id)
     or exists (select 1 from public.drive_link_items i where i.drive_id = x.id)
     or exists (select 1 from public.drive_link_items i where i.aside_id = x.id)
     or exists (select 1 from public.drive_link_items i where i.kept_id = x.id)
     or exists (select 1 from public.drive_links l where l.drive_id = x.id);
$$;
revoke all on function public.drive_ids_elsewhere(uuid, text[]) from public, anon, authenticated;
grant execute on function public.drive_ids_elsewhere(uuid, text[]) to service_role;
comment on function public.drive_ids_elsewhere(uuid, text[]) is
  'v5.5, service_role only: which of these Drive ids MaxOff has recorded for something other than this hand-in file (another '
  'file added on a task, one that came by the upload link, a copy of a pasted link). Leave out never puts one of them away.';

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
  -- Only a left-out file, and never the copy of it that arrived damaged; one already trashed (or owed a trash or a put
  -- back) is left as it is.
  if v.state <> 'left_out' or v.trashed_at is not null or v.cleanup in ('trash', 'untrash')
     or p_drive_file_id = any (v.damaged_copies) then
    return false;
  end if;
  -- v5.5: the Worker asks before it chooses; asked again here, where it is recorded.
  if cardinality(public.drive_ids_elsewhere(v.id, array[p_drive_file_id])) > 0 then
    perform app.fail('VALIDATION', 'That file in Drive belongs to something else.');
  end if;
  update public.handin_files
  set drive_file_id = coalesce(v.drive_file_id, p_drive_file_id), cleanup = 'trash',
      cancel_session_encrypted = null, cleanup_failed_at = null, cleanup_error = null,
      updated_at = now()
  where id = v.id;
  return true;
end;
$$;

-- 8. "Removed in Drive", for the copy of a pasted link: its one top item, as for a file added on the task --------------------------
create function public.drive_links_check_claim(p_link_ids uuid[])
returns table (link_id uuid, drive_id text)
language sql
security definer
set search_path = ''
as $$
  update public.drive_links l
  set drive_checked_at = now()
  where l.id = any (p_link_ids) and l.drive_id is not null and l.submission_id is not null and l.state <> 'left_out'
    -- In the account that is connected: another one's files are safe, and nobody can ask about them.
    and exists (select 1 from public.drive_account a where a.org_id = l.org_id and a.google_sub = l.account_sub)
    and (l.drive_checked_at is null or l.drive_checked_at < now() - interval '10 minutes')
  returning l.id, l.drive_id;
$$;
revoke all on function public.drive_links_check_claim(uuid[]) from public, anon, authenticated;
grant execute on function public.drive_links_check_claim(uuid[]) to service_role;
comment on function public.drive_links_check_claim(uuid[]) is
  'v5.5, service_role only: which of these handed-in pasted links are asked about in Drive now, at most every 10 minutes each.';

create function public.drive_links_check_daily(p_now timestamptz, p_limit integer default 500)
returns table (link_id uuid, org_id uuid, drive_id text)
language sql
security definer
set search_path = ''
as $$
  update public.drive_links l
  set drive_checked_at = p_now
  where l.id in (
    select c.id from public.drive_links c
    where c.drive_id is not null and c.submission_id is not null and c.state <> 'left_out'
      and exists (select 1 from public.drive_account a where a.org_id = c.org_id and a.google_sub = c.account_sub)
      and (coalesce(c.done_at, c.moved_at) >= p_now - interval '30 days' or c.missing_seen_at >= p_now - interval '30 days')
      and (c.drive_checked_at is null or c.drive_checked_at < p_now - interval '10 minutes')
    order by c.drive_checked_at nulls first, coalesce(c.done_at, c.moved_at)
    limit greatest(least(coalesce(p_limit, 500), 2000), 1))
  returning l.id, l.org_id, l.drive_id;
$$;
revoke all on function public.drive_links_check_daily(timestamptz, integer) from public, anon, authenticated;
grant execute on function public.drive_links_check_daily(timestamptz, integer) to service_role;
comment on function public.drive_links_check_daily(timestamptz, integer) is
  'v5.5, service_role only: the pasted links the daily Drive check asks about (handed in, copied or found gone in the last 30 days).';

-- The same for files added on a task (v5.0): only what is in the connected account is asked about, as for files sent by the
-- upload link. Before, connecting another account made every file of the last 30 days read "Removed in Drive".
create or replace function public.handin_drive_check_claim(p_file_ids uuid[])
returns table (file_id uuid, drive_file_id text, account_sub text)
language sql
security definer
set search_path = ''
as $$
  update public.handin_files h
  set drive_checked_at = now()
  where h.id = any (p_file_ids) and h.state in ('done', 'missing_in_drive')
    and exists (select 1 from public.drive_account a where a.org_id = h.org_id and a.google_sub = h.account_sub)
    and (h.drive_checked_at is null or h.drive_checked_at < now() - interval '10 minutes')
  returning h.id, h.drive_file_id, h.account_sub;
$$;

create or replace function public.handin_drive_check_daily(p_now timestamptz, p_limit integer default 500)
returns table (file_id uuid, org_id uuid, drive_file_id text)
language sql
security definer
set search_path = ''
as $$
  update public.handin_files h
  set drive_checked_at = p_now
  where h.id in (
    select c.id from public.handin_files c
    where c.state in ('done', 'missing_in_drive') and c.submission_id is not null
      and exists (select 1 from public.drive_account a where a.org_id = c.org_id and a.google_sub = c.account_sub)
      and (c.done_at >= p_now - interval '30 days' or c.missing_seen_at >= p_now - interval '30 days')
      and (c.drive_checked_at is null or c.drive_checked_at < p_now - interval '10 minutes')
    order by c.drive_checked_at nulls first, c.done_at
    limit greatest(least(coalesce(p_limit, 500), 2000), 1))
  returning h.id, h.org_id, h.drive_file_id;
$$;

-- A file that waits for Google's daily limit in an account that is no longer the connected one can't go on there: added
-- again it is a new file. It holds Mark done no more, and reads Stuck. One whose bytes still move does hold it: somebody
-- is sending it, and it is sent again to the new account as soon as it ends.
create or replace function app.handin_on_its_way(p_file public.handin_files)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_file.state = 'uploading'
    and (app.upload_moving(p_file.last_moved_at, p_file.session_opened_at, p_file.updated_at)
         or (p_file.google_limit_at is not null
             and exists (select 1 from public.drive_account a
                         where a.org_id = p_file.org_id and a.google_sub = p_file.account_sub)));
$$;

-- On a very slow line one piece of a file may take more than 15 minutes, and only then Google confirms it. Meanwhile the
-- page says every few minutes how much has left the device. A piece that is sent once more says less than before: that
-- moves the clock, not the count.
create or replace function public.handin_progress(p_file_id uuid, p_bytes bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.handin_files := app.handin_own_file(p_file_id);
begin
  if v_row.state <> 'uploading' or p_bytes is null then
    return;
  end if;
  if p_bytes <= v_row.bytes_reported then
    -- Zero says nothing: finishing a file only asks with it whose the file is.
    if p_bytes > 0 and v_row.last_moved_at < now() - interval '1 minute' then
      update public.handin_files set last_moved_at = now(), updated_at = now() where id = v_row.id;
    end if;
    return;
  end if;
  -- At most one write per file every 5 seconds (v4.5 C6); the last report always moves the clock.
  if v_row.last_moved_at is not null and v_row.last_moved_at > now() - interval '5 seconds'
     and p_bytes < v_row.size_bytes then
    return;
  end if;
  update public.handin_files
  set bytes_reported = least(p_bytes, size_bytes), last_moved_at = now(), updated_at = now()
  where id = v_row.id;
end;
$$;

create function public.drive_link_seen(p_link_id uuid, p_seen text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.drive_links;
begin
  if p_seen is null or p_seen not in ('present', 'not_found', 'trashed') then
    perform app.fail('VALIDATION', 'Unknown answer.');
  end if;
  select d.* into l from public.drive_links d where d.id = p_link_id for update;
  if l.id is null then
    perform app.fail('NOT_FOUND', 'This link does not exist.');
  end if;
  if p_seen = 'present' and l.missing_seen_at is not null then
    update public.drive_links set missing_seen_at = null where id = l.id;
    perform app.drive_link_history(l, null, 'drive_link_back_in_drive');
  elsif p_seen <> 'present' and l.missing_seen_at is null then
    update public.drive_links set missing_seen_at = now() where id = l.id;
    perform app.drive_link_history(l, null, 'drive_link_missing_in_drive', jsonb_build_object('seen', p_seen));
  end if;
  return p_seen <> 'present';
end;
$$;
revoke all on function public.drive_link_seen(uuid, text) from public, anon, authenticated;
grant execute on function public.drive_link_seen(uuid, text) to service_role;
comment on function public.drive_link_seen(uuid, text) is
  'v5.5, service_role only: what Drive answered about a pasted link''s copy (present, not_found, trashed). Shown as "Removed in '
  'Drive"; it comes back when the copy does. One history row a change, and nobody is notified. Returns whether it is gone.';
