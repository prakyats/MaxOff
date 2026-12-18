-- v5.0 hand-in, owner 18 Dec 2026 (after the final walk; ADR-0010 amendment 2026-12-18, WORKFLOWS §5C,
-- DATA-MODEL §8b.1, PERMISSIONS): (A) Leave out frees the space: a file still uploading has its Google
-- session cancelled, a file already in Drive goes to Drive's trash, and Put back restores it until Mark
-- done; (B) one task folder: files are named "v‹n› - ‹name›" in Drive, the reviewer ticks the files to
-- redo when requesting changes, and the next Mark done moves them into "Earlier versions".
-- Expand-only: new columns, two new tables, new functions; handin_file_left_out and handin_versions
-- re-created with their signatures and grants; two triggers on task_submissions. 20261217165439 is
-- untouched (staging has it). v5.0 never shipped: no production data moves.

-- 1. New columns on handin_files ---------------------------------------------------------------------------
alter table public.handin_files
  add column if not exists drive_name text null check (drive_name is null or length(drive_name) between 1 and 300),
  add column if not exists cleanup text null check (cleanup is null or cleanup in ('cancel', 'trash', 'untrash')),
  add column if not exists cleanup_failed_at timestamptz null,
  add column if not exists cleanup_error text null check (cleanup_error is null or length(cleanup_error) <= 200),
  add column if not exists cancel_session_encrypted text null,
  add column if not exists trashed_at timestamptz null;
comment on column public.handin_files.drive_name is
  'v5.0 (owner 18 Dec): the name in Drive, "v‹n› - ‹name›" for a file at the task folder''s top ("‹name›" '
  'inside a picked folder, whose top folder takes the prefix), " (2)" on a clash within the version. Set by '
  'the Worker when it opens the file''s session (handin_file_drive).';
comment on column public.handin_files.cleanup is
  'v5.0 (owner 18 Dec): the Drive step owed after Leave out (cancel the session, or trash the file) or Put '
  'back (untrash). Mark done waits while one is owed.';

-- 2. New tables ---------------------------------------------------------------------------------------------
create table if not exists public.handin_redo (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id),
  task_id uuid not null references public.tasks (id),
  review_id uuid not null references public.task_reviews (id),
  file_id uuid not null references public.handin_files (id),
  ticked_by uuid not null references public.members (id),
  redone_in integer null check (redone_in is null or redone_in >= 2),
  moved_at timestamptz null,
  move_failed_at timestamptz null,
  move_error text null check (move_error is null or length(move_error) <= 200),
  -- One mover at a time: a claim stamps it, and only a claim older than 2 minutes is taken again.
  move_claimed_at timestamptz null,
  created_at timestamptz not null default now(),
  constraint handin_redo_once unique (review_id, file_id),
  constraint handin_redo_moved_after check (moved_at is null or redone_in is not null)
);
create index if not exists handin_redo_task_idx on public.handin_redo (task_id);
create index if not exists handin_redo_due_idx on public.handin_redo (task_id)
  where redone_in is not null and moved_at is null;
alter table public.handin_redo enable row level security;
revoke all on table public.handin_redo from anon, authenticated;
grant select, insert, update on table public.handin_redo to service_role;
comment on table public.handin_redo is
  'v5.0 (owner 18 Dec): the files a reviewer ticked to redo when requesting changes. The next Mark done sets '
  'redone_in; the Worker then moves each file into the task folder''s "Earlier versions". RLS on, no policy, '
  'no API grant (read through handin_versions).';

create table if not exists public.handin_earlier_folders (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id),
  task_id uuid not null references public.tasks (id),
  account_sub text not null check (length(btrim(account_sub)) between 1 and 255),
  drive_folder_id text not null check (length(btrim(drive_folder_id)) between 1 and 255),
  created_at timestamptz not null default now(),
  constraint handin_earlier_folders_once unique (task_id, account_sub)
);
alter table public.handin_earlier_folders enable row level security;
revoke all on table public.handin_earlier_folders from anon, authenticated;
grant select, insert, update on table public.handin_earlier_folders to service_role;
comment on table public.handin_earlier_folders is
  'v5.0 (owner 18 Dec): the cached "Earlier versions" folder of a task folder, per Drive account. RLS on, no '
  'policy, no API grant.';

-- 3. Who may leave out, put back or retry a file (the Leave out rule, unchanged) ----------------------------
-- Returns the locked file row; fails as Leave out did (NOT_FOUND, FORBIDDEN, INVALID_STATE).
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
  from app.task_actor(v_task_id, p_on_behalf_of) a;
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
revoke all on function app.handin_file_for_change(uuid, uuid, boolean) from public, anon;
grant execute on function app.handin_file_for_change(uuid, uuid, boolean) to authenticated, service_role;

-- 4. Leave out (re-created: the same signature, people and checks; now owes a Drive step) -------------------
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
revoke all on function public.handin_file_left_out(uuid, uuid) from public, anon;
grant execute on function public.handin_file_left_out(uuid, uuid) to authenticated, service_role;
comment on function public.handin_file_left_out(uuid, uuid) is
  'v5.0 Q3, owner 18 Dec: before the version is handed in, the person who added a file (or the primary '
  'owner, or a freelancer primary''s coordinator) leaves it out. A file in Drive is owed a trash, a file on '
  'its way a session cancel (cleanup); the Worker does it and reports with handin_cleanup_done. History: '
  'tasks / handin_file_left_out.';

-- 5. Put back and Try again ---------------------------------------------------------------------------------
create or replace function public.handin_file_put_back(p_file_id uuid, p_on_behalf_of uuid default null)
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
begin
  select * into r from app.handin_file_for_change(p_file_id, p_on_behalf_of, true);
  v := r.file;
  v_actor := r.actor;
  v_org := r.org;
  if v.state <> 'left_out' or v.trashed_at is null or v.cleanup is not null then
    perform app.fail('INVALID_STATE', 'Only a file moved to Drive''s trash can be put back.');
  end if;
  update public.handin_files
  set cleanup = 'untrash', cleanup_failed_at = null, cleanup_error = null, updated_at = now()
  where id = v.id;
end;
$$;
revoke all on function public.handin_file_put_back(uuid, uuid) from public, anon;
grant execute on function public.handin_file_put_back(uuid, uuid) to authenticated, service_role;
comment on function public.handin_file_put_back(uuid, uuid) is
  'v5.0, owner 18 Dec: the people who may leave a file out put a trashed file back, on the open version '
  'only; the Worker untrashes it and reports (handin_cleanup_done), and the file is in Drive again.';

create or replace function public.handin_cleanup_retry(p_file_id uuid, p_on_behalf_of uuid default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v public.handin_files;
begin
  -- A trash or a cancel still owed after Mark done can be tried again; a put back only while open.
  select * into r from app.handin_file_for_change(p_file_id, p_on_behalf_of, false);
  v := r.file;
  if v.cleanup is null then
    perform app.fail('INVALID_STATE', 'Nothing is waiting on Drive for this file.');
  end if;
  if v.cleanup = 'untrash' then
    perform 1 from app.handin_file_for_change(p_file_id, p_on_behalf_of, true);
  end if;
  update public.handin_files set cleanup_failed_at = null, cleanup_error = null, updated_at = now()
  where id = v.id;
  return v.cleanup;
end;
$$;
revoke all on function public.handin_cleanup_retry(uuid, uuid) from public, anon;
grant execute on function public.handin_cleanup_retry(uuid, uuid) to authenticated, service_role;
comment on function public.handin_cleanup_retry(uuid, uuid) is
  'v5.0, owner 18 Dec: Try again on a Drive step that failed (the same people as Leave out); returns the '
  'step owed (cancel | trash | untrash) for the Worker to do again.';

-- 6. The Worker: a file's Drive facts, its name in Drive, the step's outcome ------------------------------
create or replace function public.handin_file_drive(p_file_id uuid)
returns table (task_id uuid, version integer, state text, account_sub text, drive_file_id text,
               drive_parent_id text, drive_name text, cleanup text, cancel_session_encrypted text,
               trashed_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.handin_files;
  v_base text;
  v_stem text;
  v_ext text;
  v_name text;
  v_n integer := 1;
begin
  select h.* into v from public.handin_files h where h.id = p_file_id for update;
  if v.id is null then
    perform app.fail('NOT_FOUND', 'This file does not exist.');
  end if;
  if v.drive_name is null then
    -- "v‹n› - ‹name›" at the task folder's top; inside a picked folder the top folder takes the prefix.
    v_base := case when v.relative_path = '' then format('v%s - %s', v.version, v.name) else v.name end;
    v_ext := coalesce(substring(v_base from '(\.[^./ ]{1,12})$'), '');
    v_stem := left(v_base, length(v_base) - length(v_ext));
    v_name := v_base;
    while exists (select 1 from public.handin_files h
                  where h.task_id = v.task_id and h.version = v.version and h.relative_path = v.relative_path
                    and h.id <> v.id and h.drive_name = v_name) loop
      v_n := v_n + 1;
      v_name := format('%s (%s)%s', v_stem, v_n, v_ext);
    end loop;
    update public.handin_files h set drive_name = left(v_name, 300) where h.id = v.id;
    v.drive_name := left(v_name, 300);
  end if;
  return query select v.task_id, v.version, v.state, v.account_sub, v.drive_file_id, v.drive_parent_id,
    v.drive_name, v.cleanup, v.cancel_session_encrypted, v.trashed_at;
end;
$$;
revoke all on function public.handin_file_drive(uuid) from public, anon, authenticated;
grant execute on function public.handin_file_drive(uuid) to service_role;
comment on function public.handin_file_drive(uuid) is
  'v5.0, owner 18 Dec (service role): a file''s Drive facts for the Worker, setting its name in Drive the '
  'first time ("v‹n› - ‹name›", " (2)" on a clash within the version and folder).';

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
  if not p_ok then
    update public.handin_files
    set cleanup_failed_at = now(), cleanup_error = left(coalesce(p_error, 'Drive did not answer.'), 200),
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
  'v5.0, owner 18 Dec (service role): the outcome of a file''s Drive step. Done: the step is cleared (a trash '
  'stamps trashed_at, history handin_file_trashed; an untrash makes the file done again, history '
  'handin_file_put_back). Failed: stamped for Try again; the file and its record are kept.';

-- 7. Request changes with the files to redo ----------------------------------------------------------------
create or replace function public.task_review_files(p_task_id uuid, p_reason text, p_file_ids uuid[] default '{}')
returns public.task_state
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
  -- The ticked files: done files of the latest handed-in version of this task.
  if cardinality(v_ids) > 0 then
    if (select count(*) from public.handin_files h
        join public.task_submissions s on s.id = h.submission_id
        where h.id = any (v_ids) and h.task_id = p_task_id and h.state = 'done'
          and s.version = (select max(s2.version) from public.task_submissions s2 where s2.task_id = p_task_id))
       <> cardinality(v_ids) then
      perform app.fail('VALIDATION', 'Only files of the version handed in, in Drive, can be ticked.');
    end if;
    select array_agg(coalesce(h.drive_name, h.name) order by h.relative_path, coalesce(h.drive_name, h.name))
    into v_names from public.handin_files h where h.id = any (v_ids);
    v_line := 'Redo: ' || array_to_string(v_names[1:5], ', ')
      || case when cardinality(v_names) > 5 then format(' and %s more', cardinality(v_names) - 5) else '' end;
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
  insert into public.handin_redo (org_id, task_id, review_id, file_id, ticked_by)
  select v_me.org_id, p_task_id, v_review.id, x, v_me.id from unnest(v_ids) x;
  return v_state;
end;
$$;
revoke all on function public.task_review_files(uuid, text, uuid[]) from public, anon;
grant execute on function public.task_review_files(uuid, text, uuid[]) to authenticated, service_role;
comment on function public.task_review_files(uuid, text, uuid[]) is
  'v5.0, owner 18 Dec: Request changes with the files to redo. task_review(task, rejected, reason) decides '
  'who may (the approving Admin at the Admin step, the Owner at the final step) and notifies; the reason '
  'gains "Redo: v1 - a.jpg, …". Only done files of the latest handed-in version; none is allowed.';

-- 8. Mark done: waits for a Put back on its way (a trash or a cancel never changes what is handed in);
--    marks the ticked files for the move --------------------------
create or replace function app.handin_on_submission()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and tg_when = 'BEFORE' then
    if exists (select 1 from public.handin_files h
               where h.task_id = new.task_id and h.version = new.version and h.cleanup = 'untrash') then
      perform app.fail('INVALID_STATE', 'A file is still being put back. Try again in a moment.');
    end if;
    return new;
  end if;
  update public.handin_redo r set redone_in = new.version
  where r.task_id = new.task_id and r.redone_in is null
    and (select h.version from public.handin_files h where h.id = r.file_id) < new.version;
  return null;
end;
$$;
revoke all on function app.handin_on_submission() from public, anon;
grant execute on function app.handin_on_submission() to authenticated, service_role;
drop trigger if exists handin_submission_waits on public.task_submissions;
create trigger handin_submission_waits before insert on public.task_submissions
  for each row execute function app.handin_on_submission();
drop trigger if exists handin_submission_redone on public.task_submissions;
create trigger handin_submission_redone after insert on public.task_submissions
  for each row execute function app.handin_on_submission();

-- 9. The Worker: the move into "Earlier versions" ----------------------------------------------------------
create or replace function public.handin_redo_claim(p_task_id uuid)
returns table (redo_id uuid, file_id uuid, task_id uuid, account_sub text, drive_file_id text,
               drive_parent_id text, drive_name text, name text, version integer)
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
      and exists (select 1 from public.handin_files h where h.id = r.file_id and h.drive_file_id is not null)
    returning r.id, r.file_id, r.created_at)
  select c.id, h.id, h.task_id, h.account_sub, h.drive_file_id, h.drive_parent_id,
         coalesce(h.drive_name, h.name), h.name, h.version
  from claimed c join public.handin_files h on h.id = c.file_id
  order by c.created_at;
end;
$$;
revoke all on function public.handin_redo_claim(uuid) from public, anon, authenticated;
grant execute on function public.handin_redo_claim(uuid) to service_role;

create or replace function public.handin_redo_due(p_limit integer default 50)
returns table (task_id uuid)
language sql
security definer
set search_path = ''
as $$
  select distinct r.task_id from public.handin_redo r
  where r.redone_in is not null and r.moved_at is null
  limit least(greatest(coalesce(p_limit, 50), 1), 500);
$$;
revoke all on function public.handin_redo_due(integer) from public, anon, authenticated;
grant execute on function public.handin_redo_due(integer) to service_role;

create or replace function public.handin_redo_moved(p_redo_id uuid, p_ok boolean, p_error text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.handin_redo;
  v_file public.handin_files;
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
  select h.* into v_file from public.handin_files h where h.id = v.file_id;
  insert into public.activity_log (org_id, actor_id, entity, entity_id, action, meta)
  values (v.org_id, v.ticked_by, 'tasks', v.task_id, 'handin_file_moved_earlier',
          jsonb_build_object('file_id', v_file.id, 'name', coalesce(v_file.drive_name, v_file.name),
                             'version', v_file.version, 'redone_in', v.redone_in));
end;
$$;
revoke all on function public.handin_redo_moved(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.handin_redo_moved(uuid, boolean, text) to service_role;

create or replace function public.handin_earlier_folder_find(p_task_id uuid, p_account_sub text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select f.drive_folder_id from public.handin_earlier_folders f
  where f.task_id = p_task_id and f.account_sub = p_account_sub;
$$;
revoke all on function public.handin_earlier_folder_find(uuid, text) from public, anon, authenticated;
grant execute on function public.handin_earlier_folder_find(uuid, text) to service_role;

create or replace function public.handin_earlier_folder_put(p_task_id uuid, p_account_sub text, p_folder_id text,
                                                           p_replace boolean default false)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := (select t.org_id from public.tasks t where t.id = p_task_id);
  v_id text;
begin
  if p_replace then
    update public.handin_earlier_folders set drive_folder_id = p_folder_id
    where task_id = p_task_id and account_sub = p_account_sub;
  end if;
  insert into public.handin_earlier_folders (org_id, task_id, account_sub, drive_folder_id)
  values (v_org, p_task_id, p_account_sub, p_folder_id)
  on conflict (task_id, account_sub) do nothing;
  select f.drive_folder_id into v_id from public.handin_earlier_folders f
  where f.task_id = p_task_id and f.account_sub = p_account_sub;
  return v_id;
end;
$$;
revoke all on function public.handin_earlier_folder_put(uuid, text, text, boolean) from public, anon, authenticated;
grant execute on function public.handin_earlier_folder_put(uuid, text, text, boolean) to service_role;

-- 10. The read (re-created: the same signature; the new per-file facts, the task folder) -----------------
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
  'trash and Drive-step state, whether it was ticked to redo and in which version it was redone.';
