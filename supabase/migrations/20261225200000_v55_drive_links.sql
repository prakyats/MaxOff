-- v5.5 pasted Google Drive links and the copier (owner, 22 Dec 2026; DATA-MODEL §8c, WORKFLOWS §5D,
-- PERMISSIONS §1, ADR-0010 and ADR-0020). Expand-only: three new tables, nullable columns on drive_account,
-- new functions; app.upload_way is re-created with the third way in it and keeps the rights it has.
--
-- A person pastes a link to a file or a folder. MaxOff looks at it as a stranger would, counts what is behind
-- it, copies it on Google's side into the task's folder of the studio Drive, checks every copy and lists the
-- source again later. The database decides what comes next (drive_link_next); the Worker only asks Google and
-- reports. Every report names the lease it works under, so a run that lost it can change nothing.
--
-- Nothing here is readable by the API: a pasted link is a key to somebody's footage.

-- 1. The studio's Drive -----------------------------------------------------------------------------------------
alter table public.drive_account
  add column copy_paused_until timestamptz,
  add column copy_pause_reason text,
  add column copy_refused_since timestamptz,
  add column copier_ran_at timestamptz;
alter table public.drive_account
  add constraint drive_account_copy_pause_reason_check check (copy_pause_reason in ('busy', 'daily_limit')),
  add constraint drive_account_copy_pause_pair check ((copy_paused_until is null) = (copy_pause_reason is null));
comment on column public.drive_account.copy_paused_until is
  'v5.5: Google takes no copies until then (copy_pause_reason: it is busy, or its daily limit). Uploads have their own.';
comment on column public.drive_account.copy_refused_since is
  'v5.5: the first of the refusals running now; null once a copy goes through. An hour of them counts as the daily limit.';
comment on column public.drive_account.copier_ran_at is
  'v5.5: when the copier last ran. Mark done waits for a copy only while this is less than 15 minutes ago.';

-- 2. The links, what is behind them, and what was said about them -------------------------------------------------
create table public.drive_links (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id),
  task_id uuid not null references public.tasks (id),
  version integer not null check (version >= 1),
  submission_id uuid null references public.task_submissions (id),
  pasted_by uuid not null references public.members (id),
  on_behalf_of uuid null references public.members (id),
  pasted_at timestamptz not null default now(),
  source_id text not null check (source_id ~ '^[A-Za-z0-9_-]{10,200}$'),
  source_key_sealed text null check (length(source_key_sealed) between 1 and 2000),
  kind text null check (kind in ('folder', 'file', 'doc')),
  name text null check (length(name) between 1 and 500),
  state text not null default 'checking' check (state in
    ('checking', 'counting', 'ready', 'copying', 'verifying', 'done', 'partly', 'private', 'failed', 'stopped', 'left_out')),
  problem text null check (problem in
    ('shortcut', 'copy_off', 'studio_owned', 'empty', 'too_many', 'too_big', 'no_room', 'still_private',
     'account_changed', 'folder_removed', 'gave_up', 'busy', 'daily_limit', 'arriving')),
  started_at timestamptz null,
  started_by uuid null references public.members (id),
  account_sub text null,
  parent_drive_id text null,
  drive_id text null unique,
  drive_name text null check (length(drive_name) between 1 and 300),
  round integer not null default 1,
  rounds_done integer not null default 0,
  relists integer not null default 0,
  relist_at timestamptz null,
  files_total integer not null default 0,
  folders_total integer not null default 0,
  bytes_total bigint not null default 0,
  files_copied integer not null default 0,
  bytes_copied bigint not null default 0,
  files_refused integer not null default 0,
  files_owned integer not null default 0,
  not_open integer not null default 0,
  said_missing integer not null default 0,
  files_handed_in integer null,
  bytes_handed_in bigint null,
  next_at timestamptz null default now(),
  lease_token uuid null,
  lease_until timestamptz null,
  moved_at timestamptz not null default now(),
  failures integer not null default 0,
  failing_since timestamptz null,
  waiting_since timestamptz null,
  stuck_at timestamptz null,
  done_at timestamptz null,
  state_before text null,
  left_out_at timestamptz null,
  left_out_by uuid null references public.members (id),
  cleanup text null check (cleanup in ('trash', 'untrash')),
  cleanup_by uuid null references public.members (id),
  cleanup_for uuid null references public.members (id),
  cleanup_failed_at timestamptz null,
  cleanup_error text null check (length(cleanup_error) <= 200),
  trashed_at timestamptz null,
  placed_at timestamptz null,
  drive_checked_at timestamptz null,
  missing_seen_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint drive_links_started_pair check ((started_at is null) = (started_by is null)),
  constraint drive_links_left_out check ((state = 'left_out') = (left_out_at is not null and left_out_by is not null and state_before is not null)),
  constraint drive_links_failed_says_why check (state <> 'failed' or problem is not null),
  constraint drive_links_lease_pair check ((lease_token is null) = (lease_until is null))
);
create unique index drive_links_once_a_version on public.drive_links (task_id, version, source_id) where state <> 'left_out';
create index drive_links_task_idx on public.drive_links (task_id, version);
create index drive_links_due_idx on public.drive_links (next_at) where next_at is not null;
create index drive_links_submission_idx on public.drive_links (submission_id) where submission_id is not null;
create trigger set_updated_at before update on public.drive_links for each row execute function app.set_updated_at();
alter table public.drive_links enable row level security;
revoke all on table public.drive_links from public, anon, authenticated;
grant all on table public.drive_links to service_role;
comment on table public.drive_links is
  'v5.5: one pasted Google Drive link of a task: what it is, how far its copy is, and what Drive holds of it. '
  'said_missing: how many that can''t be copied somebody has read of, at the tap that started the copy or in the last notice. '
  'No API access: members read it through handin_versions, and every change is a function.';

create table public.drive_link_items (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id),
  link_id uuid not null references public.drive_links (id),
  parent_id uuid null references public.drive_link_items (id),
  kind text not null check (kind in ('folder', 'file', 'doc', 'shortcut')),
  source_id text not null,
  source_key_sealed text null,
  name text not null check (length(name) between 1 and 500),
  path text not null default '' check (length(path) <= 4000),
  size_bytes bigint null check (size_bytes >= 0),
  md5 text null check (md5 ~ '^[0-9a-f]{32}$'),
  changed_at timestamptz null,
  arrived_at timestamptz null,
  state text not null default 'waiting' check (state in ('waiting', 'copying', 'copied', 'checked', 'refused', 'owned')),
  reason text null check (reason in
    ('copy_off', 'too_big', 'shortcut', 'cannot_list', 'no_access', 'gone', 'refused', 'folder_limit', 'changing', 'gave_up')),
  drive_id text null unique,
  kept_id text null,
  aside_id text null,
  listed_round integer not null default 0,
  seen_round integer not null default 0,
  not_open integer not null default 0,
  tries integer not null default 0,
  again integer not null default 0,
  next_try_at timestamptz null,
  failing_since timestamptz null,
  copied_at timestamptz null,
  created_at timestamptz not null default now(),
  constraint drive_link_items_reason check ((state = 'refused') = (reason is not null)),
  constraint drive_link_items_there check (state not in ('copied', 'checked') or drive_id is not null),
  unique (link_id, source_id)
);
-- In the order they are copied. Names and paths can be longer than an index takes, so by how they begin.
create index drive_link_items_work_idx on public.drive_link_items (link_id, state, left(path, 120), left(name, 60), id);
create index drive_link_items_parent_idx on public.drive_link_items (parent_id);
create index drive_link_items_copied_idx on public.drive_link_items (org_id, copied_at) where copied_at is not null;
create index drive_link_items_on_its_way_idx on public.drive_link_items (org_id, next_try_at) include (size_bytes)
  where state = 'copying' and copied_at is null;
alter table public.drive_link_items enable row level security;
revoke all on table public.drive_link_items from public, anon, authenticated;
grant all on table public.drive_link_items to service_role;
comment on table public.drive_link_items is
  'v5.5: every file and folder behind a pasted link, the pasted one included (parent_id null). drive_id is chosen and '
  'stored before Google is asked for the copy, so asking again never makes a second one. kept_id: the copy that is in, '
  'while a newer one is made of a file that was replaced at its source. seen_round: the listing it was last found in; one that a '
  'whole listing no longer finds, and nothing was copied of, goes. No API access.';

-- The newer one can't be made: the copy that is in stays the file's copy.
create function app.drive_item_keeps()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.state := 'checked';
  new.reason := null;
  new.drive_id := new.kept_id;
  new.kept_id := null;
  new.next_try_at := null;
  return new;
end;
$$;
revoke all on function app.drive_item_keeps() from public, anon, authenticated;
grant execute on function app.drive_item_keeps() to service_role;
create trigger drive_item_keeps before update on public.drive_link_items
  for each row when (new.state = 'refused' and new.kept_id is not null) execute function app.drive_item_keeps();

create table public.drive_link_alerts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id),
  link_id uuid not null references public.drive_links (id),
  kind text not null,
  answers text not null,
  sent_at timestamptz not null default now(),
  unique (link_id, kind, answers)
);
alter table public.drive_link_alerts enable row level security;
revoke all on table public.drive_link_alerts from public, anon, authenticated;
grant all on table public.drive_link_alerts to service_role;
comment on table public.drive_link_alerts is 'v5.5: each notice about a pasted link goes once (answers: the day, the round or the number of files it is about).';

insert into public.notification_kinds (kind, actionable, always_email, description) values
  ('drive_link_needs_you', true, false, 'A pasted Drive link can''t be copied until somebody does something'),
  ('drive_link_paused', true, false, 'Google takes no more copies today; MaxOff carries on by itself'),
  ('drive_link_no_room', true, false, 'A pasted Drive link doesn''t fit in the studio''s Drive (the Owner)'),
  ('drive_link_stuck', true, false, 'A copy has not moved for 30 minutes and nobody knows why'),
  ('drive_link_late', false, false, 'Files arrived by a pasted link after the hand-in')
on conflict (kind) do nothing;

-- 3. The third way in the one rule ----------------------------------------------------------------------------------
create function app.drive_can_copy(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.drive_account a
                 where a.org_id = p_org and a.state = 'connected'
                   and 'https://www.googleapis.com/auth/drive' = any (a.scopes));
$$;
revoke all on function app.drive_can_copy(uuid) from public, anon, authenticated;
grant execute on function app.drive_can_copy(uuid) to service_role;
comment on function app.drive_can_copy(uuid) is
  'Internal (v5.5, ADR-0020): the studio''s Drive is connected with permission for the whole Drive, which copying needs.';

create or replace function app.upload_way(p_task_id uuid, p_way text)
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
    ('owner on it', 'files', true),  ('owner on it', 'link', true),  ('owner on it', 'drive', true),
    ('owner',       'files', false), ('owner',       'link', true),  ('owner',       'drive', false),
    ('admin',       'files', true),  ('admin',       'link', true),  ('admin',       'drive', true),
    ('crew',        'files', true),  ('crew',        'link', false), ('crew',        'drive', true)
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
  -- Copying needs permission for the whole Drive (ADR-0020): until the Owner has given it, there is no such way.
  if p_way = 'drive' and not app.drive_can_copy(v_task.org_id) then
    return 'not_ready';
  end if;
  if p_way = 'files' and (select count(*) from public.handin_files h
                          where h.task_id = v_task.id and h.version = app.handin_open_version(v_task.id)
                            and h.state <> 'left_out') >= 2000 then
    return 'too_many';
  end if;
  if p_way = 'drive' and (select count(*) from public.drive_links l
                          where l.task_id = v_task.id and l.version = app.handin_open_version(v_task.id)
                            and l.state <> 'left_out') >= 10 then
    return 'too_many';
  end if;
  return null;
end;
$$;
comment on function app.upload_way(uuid, text) is
  'Internal (v5.5, PERMISSIONS §1): may the caller add files to this task this way (''files'' | ''link'' | ''drive'') now? '
  'Null: yes. Otherwise why not: not_yours, no_files (the type takes none), task_closed, drive_off, not_ready (copying '
  'needs the Owner''s wider permission), too_many. The read (handin_versions) and every write ask it, so a screen never '
  'offers what is refused.';

-- 4. What people do with a link -------------------------------------------------------------------------------------
create function app.drive_link_words(p_link public.drive_links)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_link.name, 'The Drive link');
$$;
revoke all on function app.drive_link_words(public.drive_links) from public, anon, authenticated;
grant execute on function app.drive_link_words(public.drive_links) to service_role;
comment on function app.drive_link_words(public.drive_links) is
  'Internal (v5.5): how a pasted link is called in words. Its own name, once a stranger could read it; never its address.';

create function app.drive_link_history(p_link public.drive_links, p_actor uuid, p_action text, p_meta jsonb default '{}'::jsonb,
                                       p_behalf uuid default null)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.activity_log (org_id, actor_id, on_behalf_of_id, entity, entity_id, action, meta)
  values (p_link.org_id, p_actor, p_behalf, 'tasks', p_link.task_id, p_action,
          jsonb_build_object('link_id', p_link.id, 'name', p_link.name, 'version', p_link.version) || p_meta);
$$;
revoke all on function app.drive_link_history(public.drive_links, uuid, text, jsonb, uuid) from public, anon, authenticated;
grant execute on function app.drive_link_history(public.drive_links, uuid, text, jsonb, uuid) to service_role;
comment on function app.drive_link_history(public.drive_links, uuid, text, jsonb, uuid) is
  'Internal (v5.5): one line in the task''s history about a pasted link: its name and counts, never its address or a Drive id.';

-- Who may start, leave out or put back: whoever pasted it, or whoever marks the task done. Try again: the Owner and the
-- task's Admins always, too (owner, 22 Dec 2026).
create function app.drive_link_for_change(p_link_id uuid, p_on_behalf_of uuid, p_retry boolean default false,
                                          out link public.drive_links, out actor uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.members;
  v_task_id uuid;
  v_task public.tasks;
  v_subject uuid;
  v_org uuid;
  v_runs_it boolean;
begin
  select m.* into v_me from app.current_member() m;
  if v_me.id is null then
    perform app.fail('UNAUTHENTICATED', 'Your account is not active.');
  end if;
  select l.task_id into v_task_id from public.drive_links l where l.id = p_link_id and l.org_id = v_me.org_id;
  if v_task_id is null or not app.task_visible(v_task_id) then
    perform app.fail('NOT_FOUND', 'This link does not exist.');
  end if;
  -- Whomever they also act for: an Admin of the task may be a helping freelancer's coordinator too.
  v_runs_it := p_retry and app.upload_manager(v_task_id);
  if v_runs_it then
    actor := v_me.id;
    v_subject := v_me.id;
    v_org := v_me.org_id;
  else
    select a.actor_id, a.subject_id, a.org_id into actor, v_subject, v_org from app.handin_actor(v_task_id, p_on_behalf_of) a;
  end if;
  v_task := app.task_lock(v_task_id, v_org);
  select l.* into link from public.drive_links l where l.id = p_link_id for update;
  if not v_runs_it and link.pasted_by <> actor and v_subject <> v_task.primary_owner_id then
    perform app.fail('FORBIDDEN', 'Only the person who pasted this link, or the primary owner, can change it.');
  end if;
  -- Its place in Drive's trash is still owed after Mark done, as for a file.
  if (v_task.state not in ('todo', 'in_progress', 'changes_requested') or v_task.archived_at is not null
      or link.version <> app.handin_open_version(v_task.id) or link.submission_id is not null)
     and not (p_retry and link.state = 'left_out' and link.cleanup is not distinct from 'trash') then
    perform app.fail('INVALID_STATE', 'This version was already handed in.');
  end if;
end;
$$;
revoke all on function app.drive_link_for_change(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function app.drive_link_for_change(uuid, uuid, boolean) to service_role;
comment on function app.drive_link_for_change(uuid, uuid, boolean) is
  'Internal (v5.5): the same people as Leave out of a file (app.handin_file_for_change): whoever pasted the link, the '
  'primary owner, or a freelancer''s coordinator for them, until the version is handed in. Try again (p_retry) is also the '
  'Owner''s and the task''s Admins''. Locks the task, then the link.';

create function public.drive_link_paste(
  p_task_id uuid, p_source_id text, p_source_key_sealed text default null, p_on_behalf_of uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
  v_subject uuid;
  v_org uuid;
  v_task public.tasks;
  v_why text;
  v_version integer;
  v_there public.drive_links;
  v_link public.drive_links;
begin
  select a.actor_id, a.subject_id, a.org_id into v_actor, v_subject, v_org
  from app.handin_actor(p_task_id, p_on_behalf_of) a;
  v_task := app.task_lock(p_task_id, v_org);
  v_why := app.upload_way(v_task.id, 'drive');
  if v_why = 'not_yours' then
    perform app.fail('FORBIDDEN', 'You can''t add files to this task.');
  elsif v_why = 'no_files' then
    perform app.fail('INVALID_STATE', 'This kind of task takes no files.');
  elsif v_why = 'task_closed' then
    perform app.fail('INVALID_STATE', 'Files can be added only while the task is open.');
  elsif v_why in ('drive_off', 'not_ready') then
    perform app.fail('INVALID_STATE', 'Drive links can''t be copied until the Owner reconnects Google Drive.');
  elsif v_why = 'too_many' then
    perform app.fail('VALIDATION', 'A version holds at most 10 Drive links. Leave one out first.');
  end if;
  if coalesce(p_source_id, '') !~ '^[A-Za-z0-9_-]{10,200}$' then
    perform app.fail('VALIDATION', 'This is not a link to a Google Drive file or folder.');
  end if;
  v_version := app.handin_open_version(v_task.id);
  select l.* into v_there from public.drive_links l
  where l.task_id = v_task.id and l.version = v_version and l.source_id = p_source_id
    and (l.state <> 'left_out' or l.cleanup = 'untrash')
  limit 1;
  if v_there.id is not null then
    perform app.fail('INVALID_STATE', format('%s pasted this link here already.',
      case when v_there.pasted_by = v_actor then 'You' else app.member_name(v_there.pasted_by) end));
  end if;
  if (select count(*) from public.drive_links l
      where l.org_id = v_org and l.pasted_by = v_actor and l.pasted_at > now() - interval '1 hour') >= 30 then
    perform app.fail('VALIDATION', 'That is a lot of links at once. Try again in an hour.');
  end if;
  insert into public.drive_links (org_id, task_id, version, pasted_by, on_behalf_of, source_id, source_key_sealed)
  values (v_org, v_task.id, v_version, v_actor, p_on_behalf_of, p_source_id, nullif(btrim(coalesce(p_source_key_sealed, '')), ''))
  returning * into v_link;
  perform app.drive_link_history(v_link, v_actor, 'drive_link_pasted', '{}', p_on_behalf_of);
  return v_link.id;
end;
$$;
revoke all on function public.drive_link_paste(uuid, text, text, uuid) from public, anon;
grant execute on function public.drive_link_paste(uuid, text, text, uuid) to authenticated, service_role;
comment on function public.drive_link_paste(uuid, text, text, uuid) is
  'v5.5: a Google Drive link pasted on a task (app.upload_way ''drive''), into the open version. The Worker reads the id '
  'and the key out of the address and seals the key; the address itself is never stored. Once a version.';

create function public.drive_link_start(p_link_id uuid, p_on_behalf_of uuid default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v public.drive_links;
begin
  select * into r from app.drive_link_for_change(p_link_id, p_on_behalf_of);
  v := r.link;
  if v.state = 'left_out' then
    perform app.fail('INVALID_STATE', 'This link was left out.');
  end if;
  if v.started_at is null then
    -- Finished now, says the person: it is looked at and counted again, so what came since the paste is copied too.
    update public.drive_links
    set started_at = now(), started_by = r.actor, moved_at = now(), next_at = now(), stuck_at = null,
        state = case when state in ('counting', 'ready') then 'checking' else state end,
        -- Counted: whoever says it has read how many can't be copied.
        said_missing = case when state = 'ready' then files_refused + not_open else 0 end,
        -- Said while it was being counted: the folders listed already are listed again, too.
        round = case when rounds_done < round then round + 1 else round end
    where id = v.id returning * into v;
    perform app.drive_link_history(v, r.actor, 'drive_link_started',
      jsonb_build_object('files', v.files_total, 'bytes', v.bytes_total), p_on_behalf_of);
  end if;
  return v.state;
end;
$$;
revoke all on function public.drive_link_start(uuid, uuid) from public, anon;
grant execute on function public.drive_link_start(uuid, uuid) to authenticated, service_role;
comment on function public.drive_link_start(uuid, uuid) is
  'v5.5: "The upload is finished, copy it." The source is looked at and counted again first. Kept in every state before '
  'the copy, so a link that is still closed or being counted starts by itself once it can. Returns the state.';

create function public.drive_link_retry(p_link_id uuid, p_on_behalf_of uuid default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v public.drive_links;
begin
  select * into r from app.drive_link_for_change(p_link_id, p_on_behalf_of, true);
  v := r.link;
  if v.state = 'left_out' and v.cleanup is not null and v.cleanup_failed_at is not null then
    update public.drive_links set cleanup_failed_at = null, cleanup_error = null, next_at = now() where id = v.id;
    return 'left_out';
  end if;
  if v.state = 'left_out' or not (v.state in ('private', 'failed', 'partly', 'stopped') or v.stuck_at is not null) then
    perform app.fail('INVALID_STATE', 'There is nothing to try again.');
  end if;
  if v.problem = 'account_changed' then
    perform app.drive_link_anew(v.id); -- Nothing of it is in the account that is connected now.
  end if;
  -- What was refused for a passing reason is asked for again; what is copied stays. A folder of the copy that somebody
  -- removed is made again with everything in it.
  update public.drive_link_items
  set state = 'waiting', tries = 0, again = 0, failing_since = null, next_try_at = null,
      drive_id = case when reason = 'gone' then null else drive_id end, copied_at = case when reason = 'gone' then null else copied_at end,
      reason = null
  where link_id = v.id and state = 'refused'
    and reason in ('no_access', 'refused', 'changing', 'gave_up', 'copy_off', 'cannot_list', 'folder_limit', 'gone');
  update public.drive_links
  set state = 'checking', problem = null, stuck_at = null, waiting_since = null, moved_at = now(), next_at = now(), relist_at = null,
      failing_since = null, failures = 0, round = round + 1
  where id = v.id returning * into v;
  delete from public.drive_link_alerts where link_id = v.id and kind = 'drive_link_stuck'; -- Should it stop again, that is said again.
  return v.state;
end;
$$;
revoke all on function public.drive_link_retry(uuid, uuid) from public, anon;
grant execute on function public.drive_link_retry(uuid, uuid) to authenticated, service_role;
comment on function public.drive_link_retry(uuid, uuid) is
  'v5.5: Try again on a link that is private, failed, copied in part, stuck or stopped with its task, or on a left-out one '
  'whose step in Drive failed. It is looked at again from its source; nothing already copied is copied twice.';

create function public.drive_link_left_out(p_link_id uuid, p_on_behalf_of uuid default null, p_unstarted boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v public.drive_links;
begin
  select * into r from app.drive_link_for_change(p_link_id, p_on_behalf_of);
  v := r.link;
  if v.state = 'left_out' then
    perform app.fail('INVALID_STATE', 'This link is already left out.');
  end if;
  -- The person saw a link nobody had asked to copy, so nothing was asked of them. Somebody has since: it is asked first.
  if p_unstarted and v.started_at is not null then
    perform app.fail('CONFLICT', 'Somebody has started copying this link.');
  end if;
  update public.drive_links
  set state = 'left_out', state_before = v.state, left_out_at = now(), left_out_by = r.actor, stuck_at = null,
      failing_since = null, failures = 0,
      cleanup = case when v.drive_id is not null then 'trash' end, cleanup_by = r.actor, cleanup_for = p_on_behalf_of,
      cleanup_failed_at = null, cleanup_error = null,
      -- A copy Google is still making is waited for: the step starts once no run holds the link.
      next_at = now()
  where id = v.id;
  perform app.drive_link_history(v, r.actor, 'drive_link_left_out',
    jsonb_build_object('was', v.state, 'files', v.files_copied), p_on_behalf_of);
end;
$$;
revoke all on function public.drive_link_left_out(uuid, uuid, boolean) from public, anon;
grant execute on function public.drive_link_left_out(uuid, uuid, boolean) to authenticated, service_role;
comment on function public.drive_link_left_out(uuid, uuid, boolean) is
  'v5.5: Leave out of a pasted link before Mark done: the copy stops, and its one top item goes to Drive''s trash (the '
  'Worker does it and reports with drive_link_cleaned). The source is never touched. p_unstarted: the person saw a link nobody '
  'had asked to copy; CONFLICT once somebody has.';

create function public.drive_link_put_back(p_link_id uuid, p_on_behalf_of uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v public.drive_links;
begin
  select * into r from app.drive_link_for_change(p_link_id, p_on_behalf_of);
  v := r.link;
  if v.state <> 'left_out' or v.cleanup is not null or (v.drive_id is not null and v.trashed_at is null) then
    perform app.fail('INVALID_STATE', 'This link can''t be put back.');
  end if;
  if exists (select 1 from public.drive_links l where l.task_id = v.task_id and l.version = v.version
             and l.source_id = v.source_id and l.id <> v.id and (l.state <> 'left_out' or l.cleanup = 'untrash')) then
    perform app.fail('INVALID_STATE', 'The same link was pasted again since.');
  end if;
  if (select count(*) from public.drive_links l where l.task_id = v.task_id and l.version = v.version and l.state <> 'left_out') >= 10 then
    perform app.fail('VALIDATION', 'A version holds at most 10 Drive links. Leave one out first.');
  end if;
  update public.drive_links set cleanup_by = r.actor, cleanup_for = p_on_behalf_of where id = v.id returning * into v;
  if v.drive_id is null then
    perform app.drive_link_back(v.id);
  else
    update public.drive_links
    set cleanup = 'untrash', cleanup_failed_at = null, cleanup_error = null, failing_since = null, failures = 0, next_at = now()
    where id = v.id;
  end if;
end;
$$;
revoke all on function public.drive_link_put_back(uuid, uuid) from public, anon;
grant execute on function public.drive_link_put_back(uuid, uuid) to authenticated, service_role;
comment on function public.drive_link_put_back(uuid, uuid) is
  'v5.5: brings a left-out link back until Mark done, and carries on with its copy if it wasn''t finished.';

-- A left-out link as it was before; one that wasn't finished is looked at again and carries on, unless its task was
-- cancelled meanwhile.
create function app.drive_link_back(p_link_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.drive_links;
begin
  update public.drive_links l
  set state = case when l.state_before in ('done', 'partly') then l.state_before when t.state = 'cancelled' then 'stopped'
                   when l.state_before in ('counting', 'copying', 'verifying') then 'checking' else l.state_before end,
      state_before = null, left_out_at = null, left_out_by = null, cleanup = null, trashed_at = null,
      cleanup_failed_at = null, cleanup_error = null, moved_at = now(),
      -- Left out in the middle of a listing: that one is made again, from its first folder.
      round = case when l.rounds_done < l.round then l.round + 1 else l.round end,
      next_at = case when t.state = 'cancelled' then null
                     when l.state_before in ('checking', 'counting', 'copying', 'verifying', 'private') then now()
                     when l.state_before in ('done', 'partly') then case when l.rounds_done < l.round then now() else l.relist_at end
                     when l.state_before = 'failed' and l.problem = 'copy_off' and l.waiting_since is not null then now() end
  from public.tasks t
  where l.id = p_link_id and l.state = 'left_out' and t.id = l.task_id
  returning l.* into v;
  if v.id is not null then
    perform app.drive_link_history(v, v.cleanup_by, 'drive_link_put_back', '{}', v.cleanup_for);
  end if;
end;
$$;
revoke all on function app.drive_link_back(uuid) from public, anon, authenticated;
grant execute on function app.drive_link_back(uuid) to service_role;
comment on function app.drive_link_back(uuid) is 'Internal (v5.5): Put back, once Drive has done its part (or had none).';

-- 5. The copier's side: one run holds a link at a time ----------------------------------------------------------------
create function app.drive_link_held(p_link_id uuid, p_lease uuid)
returns public.drive_links
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.drive_links;
  v_task_id uuid;
begin
  -- The task first, as everyone who hands in or adds a file takes it.
  select l.task_id into v_task_id from public.drive_links l where l.id = p_link_id;
  perform 1 from public.tasks t where t.id = v_task_id for no key update;
  select l.* into v from public.drive_links l where l.id = p_link_id for update;
  if v.id is null then
    perform app.fail('NOT_FOUND', 'This link does not exist.');
  end if;
  if v.lease_token is distinct from p_lease or v.lease_until is null or v.lease_until <= now() then
    perform app.fail('CONFLICT', 'Another run holds this link.');
  end if;
  update public.drive_links set lease_until = now() + interval '5 minutes' where id = v.id returning * into v;
  return v;
end;
$$;
revoke all on function app.drive_link_held(uuid, uuid) from public, anon, authenticated;
grant execute on function app.drive_link_held(uuid, uuid) to service_role;
comment on function app.drive_link_held(uuid, uuid) is
  'Internal (v5.5): the link, locked, for the run that names its lease; anyone else gets CONFLICT and can write nothing. '
  'Each call gives the run five more minutes.';

create function app.drive_link_told(p_link public.drive_links, p_kind text, p_answers text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.drive_link_alerts (org_id, link_id, kind, answers) values (p_link.org_id, p_link.id, p_kind, p_answers)
  on conflict do nothing returning id into v_id;
  return v_id is not null;
end;
$$;
revoke all on function app.drive_link_told(public.drive_links, text, text) from public, anon, authenticated;
grant execute on function app.drive_link_told(public.drive_links, text, text) to service_role;
comment on function app.drive_link_told(public.drive_links, text, text) is
  'Internal (v5.5): true the first time a notice answers this about a link; it is then sent, and never again.';

-- Trouble goes to whoever pasted the link, while they still see the task; otherwise to whoever marks it done.
create function app.drive_link_person(p_link public.drive_links)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when m.status = 'active' and (app.is_task_assignee(t.id, m.id) or m.id = any (app.upload_recipients(t.id))
      or m.role = 'owner'
      or exists (select 1 from public.task_assignees a join public.members f on f.id = a.member_id
                 where a.task_id = t.id and a.removed_at is null and f.engagement = 'freelance' and f.status = 'active'
                   and app.coordinator_of(f.id) = m.id)) then m.id
    else t.primary_owner_id end
  from public.tasks t left join public.members m on m.id = p_link.pasted_by
  where t.id = p_link.task_id;
$$;
revoke all on function app.drive_link_person(public.drive_links) from public, anon, authenticated;
grant execute on function app.drive_link_person(public.drive_links) to service_role;

create function app.drive_link_notice(p_link public.drive_links, p_to uuid[], p_kind text, p_title text, p_body text)
returns void
language sql
security definer
set search_path = ''
as $$
  select app.notify(p_to, p_kind, p_title, p_body, '/tasks/' || t.id, 'tasks', t.id, jsonb_build_object('task_id', t.id), null)
  from public.tasks t where t.id = p_link.task_id;
$$;
revoke all on function app.drive_link_notice(public.drive_links, uuid[], text, text, text) from public, anon, authenticated;
grant execute on function app.drive_link_notice(public.drive_links, uuid[], text, text, text) to service_role;
comment on function app.drive_link_notice(public.drive_links, uuid[], text, text, text) is
  'Internal (v5.5): a notice about a pasted link. It opens the task; it never carries the link, an id or a file''s name.';

-- Nothing of it is in the studio's Drive any more (its folder was removed, or another account is connected): from the start.
create function app.drive_link_anew(p_link_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.drive_link_items
  set state = 'waiting', drive_id = null, kept_id = null, aside_id = null, copied_at = null, next_try_at = null, tries = 0, again = 0,
      failing_since = null
  where link_id = p_link_id and state in ('waiting', 'copying', 'copied', 'checked');
  update public.drive_links
  set files_copied = 0, bytes_copied = 0, drive_id = null, drive_name = null, parent_drive_id = null, account_sub = null, placed_at = null,
      done_at = null, relists = 0, relist_at = null
  where id = p_link_id;
$$;
revoke all on function app.drive_link_anew(uuid) from public, anon, authenticated;
grant execute on function app.drive_link_anew(uuid) to service_role;
comment on function app.drive_link_anew(uuid) is
  'Internal (v5.5): forgets the copy of a link, never touching Drive, so it is copied again from the start.';

-- What is in stays in, whatever a later look finds: the rest is named as not copied, and nobody is asked to do anything.
create function app.drive_link_settles(p_link_id uuid, p_copies_too boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.drive_link_items set state = 'refused', reason = 'gave_up', next_try_at = null
  where link_id = p_link_id and (state = 'waiting' or p_copies_too and state in ('copying', 'copied'));
  update public.drive_links
  set rounds_done = round, relists = 2, relist_at = null, problem = null, stuck_at = null, waiting_since = null, moved_at = now(),
      state = 'copying', next_at = now()
  where id = p_link_id;
  -- A copy Google is still making is waited for.
  if not exists (select 1 from public.drive_link_items i where i.link_id = p_link_id and i.state in ('copying', 'copied')) then
    perform app.drive_link_finished(p_link_id);
  end if;
end;
$$;
revoke all on function app.drive_link_settles(uuid, boolean) from public, anon, authenticated;
grant execute on function app.drive_link_settles(uuid, boolean) to service_role;
comment on function app.drive_link_settles(uuid, boolean) is
  'Internal (v5.5): ends a link that was through once, or handed in, with what it has: a source closed or removed after the copy '
  'never takes back what the studio has.';

-- A link that ends without its copy, or waits for somebody. copy_off and a closed link are looked at again daily for
-- 7 days; the rest wait for Try again. After Mark done nobody is asked for anything (owner, 22 Dec 2026).
create function app.drive_link_fails(p_link_id uuid, p_problem text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.drive_links;
  v_task public.tasks;
  v_words text;
begin
  select l.* into v from public.drive_links l where l.id = p_link_id;
  select t.* into v_task from public.tasks t where t.id = v.task_id;
  if v.files_copied > 0 and (v.submission_id is not null or (v.done_at is not null and p_problem not in ('no_room', 'folder_removed'))) then
    perform app.drive_link_settles(v.id, p_problem in ('account_changed', 'folder_removed', 'gave_up'));
    return;
  end if;
  if p_problem in ('private', 'copy_off') and coalesce(v.waiting_since, now()) <= now() - interval '7 days' then
    update public.drive_links
    set state = 'failed', problem = case p_problem when 'private' then 'still_private' else 'copy_off' end, next_at = null, moved_at = now(),
        stuck_at = null
    where id = v.id;
    -- MaxOff stops looking, and the task's Admins are told so (owner, 22 Dec 2026).
    if v_task.state in ('todo', 'in_progress', 'changes_requested')
       and app.drive_link_told(v, 'drive_link_needs_you', 'stopped ' || p_problem || ':' || app.today_ist()::text) then
      perform app.drive_link_notice(v, app.upload_recipients(v.task_id), 'drive_link_needs_you', 'Drive link: ' || v_task.title,
        case p_problem
          when 'private' then 'The link stayed private for 7 days, so MaxOff stopped looking. Once it is open, tap Try again on the link.'
          else 'Its owner kept copying off for 7 days, so MaxOff stopped looking. Once it is allowed, tap Try again on the link.' end);
    end if;
    return;
  end if;
  update public.drive_links
  set state = case when p_problem = 'private' then 'private' else 'failed' end,
      problem = case when p_problem <> 'private' then p_problem end,
      waiting_since = case when p_problem in ('private', 'copy_off') then coalesce(waiting_since, now()) end,
      next_at = case when p_problem in ('private', 'copy_off') then now() + interval '1 day' end,
      relist_at = null, stuck_at = null, moved_at = now()
  where id = v.id;
  perform app.drive_link_late(v.id); -- What came in before it stopped.
  if v_task.state not in ('todo', 'in_progress', 'changes_requested') then
    return;
  end if;
  if p_problem = 'no_room' then
    if not exists (select 1 from public.notifications n
                   where n.kind = 'drive_link_no_room' and n.recipient_id = app.org_owner_id(v.org_id)
                     and n.created_at >= (app.today_ist()::timestamp at time zone 'Asia/Kolkata')) then
      perform app.drive_link_notice(v, array[app.org_owner_id(v.org_id)], 'drive_link_no_room',
        'Studio Drive is too full: ' || v_task.title,
        'The files from the pasted Drive link don''t fit. Free up space in the studio''s Google Drive, then tap Try again on the link.');
    end if;
    return;
  end if;
  if p_problem in ('private', 'copy_off')
     and exists (select 1 from public.drive_link_alerts a where a.link_id = v.id and a.kind = 'drive_link_needs_you'
                 and a.sent_at >= v.waiting_since and split_part(a.answers, ':', 1) = p_problem) then
    return; -- Said already, and the daily look says nothing more. Another reason is.
  end if;
  v_words := case p_problem
    when 'private' then 'The Drive link isn''t open. Ask its owner to share it as "Anyone with the link". MaxOff looks again every day.'
    when 'copy_off' then 'Its owner turned copying off in Google Drive. Ask them to allow it. MaxOff looks again every day.'
    when 'shortcut' then 'That was a shortcut. Paste the link of the folder or file itself.'
    when 'studio_owned' then 'Everything behind the link is in the studio''s Drive already.'
    when 'empty' then 'There are no files behind the link.'
    when 'too_many' then 'There are more than 20,000 files behind the link. Paste its folders one by one.'
    when 'too_big' then 'The file is over 750 GB, the most Google copies at once.'
    when 'account_changed' then 'The studio''s Google account changed while it was being copied. Tap Try again.'
    when 'folder_removed' then 'The folder it was being copied into is gone from the studio''s Drive. Tap Try again.'
    else 'It couldn''t be copied. Tap Try again.' end;
  if app.drive_link_told(v, 'drive_link_needs_you', p_problem || ':' || app.today_ist()::text) then
    perform app.drive_link_notice(v, array[app.drive_link_person(v)], 'drive_link_needs_you',
      'Drive link: ' || v_task.title, v_words);
  end if;
end;
$$;
revoke all on function app.drive_link_fails(uuid, text) from public, anon, authenticated;
grant execute on function app.drive_link_fails(uuid, text) to service_role;
comment on function app.drive_link_fails(uuid, text) is
  'Internal (v5.5): the link stops, with the reason, and whoever can do something about it is told once, while the task is with '
  'its people. One that was through once, or handed in, keeps what it has (app.drive_link_settles).';

-- Files that came in after the hand-in: the task's Admins hear of it once the link is through, with how many, and again
-- only when more came later.
create function app.drive_link_late(p_link_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.drive_links;
  v_task public.tasks;
  v_late integer;
begin
  select x.* into l from public.drive_links x where x.id = p_link_id;
  select t.* into v_task from public.tasks t where t.id = l.task_id;
  if v_task.state not in ('submitted', 'admin_approved', 'completed') then
    return;
  end if;
  v_late := l.files_copied - case when l.submission_id is null then 0 else coalesce(l.files_handed_in, 0) end;
  if v_late > 0 and app.drive_link_told(l, 'drive_link_late', v_late::text) then
    perform app.drive_link_notice(l, app.upload_recipients(l.task_id), 'drive_link_late', 'Arrived after Mark done: ' || v_task.title,
      case v_late when 1 then '1 file' else to_char(v_late, 'FM999,999') || ' files' end || ' came in after the task was marked done.');
  end if;
end;
$$;
revoke all on function app.drive_link_late(uuid) from public, anon, authenticated;
grant execute on function app.drive_link_late(uuid) to service_role;
comment on function app.drive_link_late(uuid) is
  'Internal (v5.5): tells the task''s Admins how many files of a link came in after the task was marked done.';

-- How much more Google may copy today, and how much fits in the Drive.
create function app.drive_on_its_way(p_org uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  -- Two hours past the time it is looked for at: nobody looks for the copies of a link that was left out, stopped or ended.
  select coalesce(sum(i.size_bytes), 0)::bigint from public.drive_link_items i
  where i.org_id = p_org and i.state = 'copying' and i.copied_at is null and i.next_try_at > now() - interval '2 hours';
$$;
revoke all on function app.drive_on_its_way(uuid) from public, anon, authenticated;
grant execute on function app.drive_on_its_way(uuid) to service_role;
comment on function app.drive_on_its_way(uuid) is
  'Internal (v5.5): the bytes of the copies Google was asked for and hasn''t answered yet.';

create function app.drive_copy_left(p_org uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  -- 500 GB of copies in 24 hours, those Google is making now included, minus what people uploaded in that time: Google's own
  -- limit (750 GB) counts both.
  select 500000000000 - coalesce((select sum(i.size_bytes) from public.drive_link_items i
                                  where i.org_id = p_org and i.copied_at > now() - interval '24 hours'), 0)::bigint
                      - app.drive_on_its_way(p_org)
                      - coalesce((select sum(h.size_bytes) from public.handin_files h
                                  where h.org_id = p_org and h.done_at > now() - interval '24 hours'), 0)::bigint
                      - coalesce((select sum(f.size_bytes) from public.upload_files f
                                  where f.org_id = p_org and f.done_at > now() - interval '24 hours'), 0)::bigint;
$$;
revoke all on function app.drive_copy_left(uuid) from public, anon, authenticated;
grant execute on function app.drive_copy_left(uuid) to service_role;

create function app.drive_room(p_org uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  -- A tenth stays free. Counted: what came since Google last said how full it is, and copies and uploads on their way.
  select (a.quota_total_bytes * 9 / 10) - a.quota_used_bytes - app.drive_on_its_way(p_org)
    - coalesce((select sum(i.size_bytes) from public.drive_link_items i
                where i.org_id = p_org and i.copied_at > a.quota_checked_at), 0)::bigint
    - coalesce((select sum(case when h.state = 'uploading' then h.size_bytes - h.bytes_at_google else h.size_bytes end)
                from public.handin_files h
                where h.org_id = p_org and (h.done_at > a.quota_checked_at
                  or (h.state = 'uploading' and app.upload_moving(h.last_moved_at, h.session_opened_at, h.updated_at)))), 0)::bigint
    - coalesce((select sum(case when f.state = 'uploading' then f.size_bytes - f.bytes_at_google else f.size_bytes end)
                from public.upload_files f
                where f.org_id = p_org and (f.done_at > a.quota_checked_at
                  or (f.state = 'uploading' and app.upload_moving(f.last_moved_at, f.session_opened_at, f.created_at)))), 0)::bigint
  from public.drive_account a
  where a.org_id = p_org and a.quota_total_bytes is not null and a.quota_used_bytes is not null and a.quota_checked_at is not null;
$$;
revoke all on function app.drive_room(uuid) from public, anon, authenticated;
grant execute on function app.drive_room(uuid) to service_role;
comment on function app.drive_room(uuid) is
  'Internal (v5.5): bytes that may still be copied into the studio''s Drive with a tenth of it left free; null when Google '
  'gives no limit.';

-- Nothing behind a link can be copied: why, what somebody can do about it first.
create function app.drive_link_why(p_link_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when l.files_owned > 0 and l.files_refused = 0 and l.not_open = 0 then 'studio_owned'
    when 'copy_off' = any (r.reasons) then 'copy_off'
    when l.not_open > 0 or 'cannot_list' = any (r.reasons) then 'private'
    when 'too_big' = any (r.reasons) then 'too_big'
    when r.reasons && array['no_access', 'gone', 'refused', 'folder_limit', 'changing', 'gave_up'] then 'gave_up'
    else 'empty' end
  from public.drive_links l
  cross join lateral (select coalesce(array_agg(distinct i.reason) filter (where i.reason is not null), '{}') as reasons
                      from public.drive_link_items i where i.link_id = l.id) r
  where l.id = p_link_id;
$$;
revoke all on function app.drive_link_why(uuid) from public, anon, authenticated;
grant execute on function app.drive_link_why(uuid) to service_role;
comment on function app.drive_link_why(uuid) is
  'Internal (v5.5): the reason (drive_links.problem) of a link nothing could be copied of: its owner''s to put right first.';

-- What a whole listing no longer finds isn't behind the link any more: it is neither waited for nor named as not copied. What
-- was copied of it, or asked for, stays on record.
create function app.drive_link_forgets(p_link_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_round integer := (select l.round from public.drive_links l where l.id = p_link_id);
  v_gone uuid[];
begin
  with recursive gone as (
    select i.id from public.drive_link_items i join public.drive_link_items p on p.id = i.parent_id
    where i.link_id = p_link_id and p.listed_round = v_round and i.seen_round < v_round and (i.kind = 'folder' or i.state in ('waiting', 'refused'))
    union
    select c.id from public.drive_link_items c join gone g on c.parent_id = g.id)
  select array_agg(g.id) into v_gone from gone g;
  -- From the bottom up: a folder something was copied from stays.
  loop
    delete from public.drive_link_items i
    where i.id = any (v_gone) and i.state in ('waiting', 'refused') and i.kept_id is null and i.aside_id is null
      -- Asked for under an id of its own: only once Google has said that there is no such file.
      and (i.drive_id is null or i.reason in ('gone', 'no_access', 'copy_off', 'too_big', 'refused'))
      and not exists (select 1 from public.drive_link_items c where c.parent_id = i.id);
    exit when not found;
  end loop;
end;
$$;
revoke all on function app.drive_link_forgets(uuid) from public, anon, authenticated;
grant execute on function app.drive_link_forgets(uuid) to service_role;
comment on function app.drive_link_forgets(uuid) is
  'Internal (v5.5): after a whole listing, the items it no longer found and nothing was copied of are gone from the count.';

-- The end of one listing of the source: the totals, and what comes next.
create function app.drive_link_counted(p_link_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.drive_links;
  v_waiting integer;
begin
  perform app.drive_link_forgets(p_link_id);
  update public.drive_links l
  set files_total = c.files, folders_total = c.folders, bytes_total = c.bytes, files_refused = c.refused,
      files_owned = c.owned, not_open = c.closed, files_copied = c.copied, bytes_copied = c.copied_bytes,
      rounds_done = l.round, moved_at = now(), stuck_at = null
  from (select count(*) filter (where i.kind <> 'folder' and i.state <> 'owned') as files,
               count(*) filter (where i.kind = 'folder') as folders,
               coalesce(sum(i.size_bytes) filter (where i.kind <> 'folder' and i.state <> 'owned'), 0) as bytes,
               count(*) filter (where i.state = 'refused') as refused,
               count(*) filter (where i.state = 'owned') as owned,
               coalesce(sum(i.not_open), 0) as closed,
               count(*) filter (where i.kind <> 'folder' and (i.state = 'checked' or i.kept_id is not null)) as copied,
               coalesce(sum(i.size_bytes) filter (where i.kind <> 'folder' and (i.state = 'checked' or i.kept_id is not null)), 0) as copied_bytes
        from public.drive_link_items i where i.link_id = p_link_id) c
  where l.id = p_link_id
  returning l.* into v;
  select count(*) into v_waiting from public.drive_link_items i
  where i.link_id = v.id and i.kind <> 'folder' and i.state in ('waiting', 'copying', 'copied');
  if v.files_total + v.folders_total > 20001 then -- The pasted folder itself doesn't count.
    perform app.drive_link_fails(v.id, 'too_many');
  elsif v_waiting = 0 and v.files_copied = 0 then
    perform app.drive_link_fails(v.id, app.drive_link_why(v.id));
  elsif v_waiting > 0 then
    update public.drive_links
    set state = case when started_at is null then 'counting' else 'copying' end, problem = null, waiting_since = null
    where id = v.id; -- Ready once drive_link_next knows that it fits.
  elsif v.state = 'counting' then
    -- Looked at again, and nothing new: it goes on to its end.
    update public.drive_links set state = 'copying', problem = null, waiting_since = null where id = v.id;
  end if;
end;
$$;
revoke all on function app.drive_link_counted(uuid) from public, anon, authenticated;
grant execute on function app.drive_link_counted(uuid) to service_role;

-- Everything behind the link is settled: copied and checked, or known not to be copyable.
create function app.drive_link_finished(p_link_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.drive_links;
  v_title text;
  v_more integer;
begin
  update public.drive_links l
  set files_refused = c.refused, files_copied = c.copied, bytes_copied = c.copied_bytes,
      state = case when c.refused = 0 and l.not_open = 0 then 'done' else 'partly' end,
      problem = null, stuck_at = null, done_at = coalesce(l.done_at, now()), moved_at = now(),
      -- The source is listed again 3 hours later and the next morning at 9: a big file may still have been on its way.
      relist_at = case when l.kind <> 'folder' or l.relists >= 2 then null
                       when l.relists = 0 then now() + interval '3 hours'
                       else ((app.today_ist() + case when now() at time zone 'Asia/Kolkata' < app.today_ist() + interval '9 hours' then 0 else 1 end)::timestamp
                             + interval '9 hours') at time zone 'Asia/Kolkata' end
  from (select count(*) filter (where i.state = 'refused') as refused,
               count(*) filter (where i.kind <> 'folder' and (i.state = 'checked' or i.kept_id is not null)) as copied,
               coalesce(sum(i.size_bytes) filter (where i.kind <> 'folder' and (i.state = 'checked' or i.kept_id is not null)), 0) as copied_bytes
        from public.drive_link_items i where i.link_id = p_link_id) c
  where l.id = p_link_id
  returning l.* into v;
  update public.drive_links set next_at = relist_at where id = v.id;
  if v.files_copied = 0 then
    update public.drive_links set done_at = null where id = v.id;
    perform app.drive_link_fails(v.id, app.drive_link_why(v.id));
    return;
  end if;
  if app.drive_link_told(v, 'finished', v.files_copied || ' of ' || v.files_total || ', ' || (v.files_refused + v.not_open)) then
    perform app.drive_link_history(v, null, 'drive_link_copied',
      jsonb_build_object('files', v.files_copied, 'of', v.files_total, 'bytes', v.bytes_copied, 'not_copied', v.files_refused + v.not_open));
  end if;
  perform app.drive_link_late(v.id);
  -- More is missing than was said before the copy, or told since: whoever pasted it is told, once (owner, 22 Dec 2026).
  v_more := v.files_refused + v.not_open - v.said_missing;
  select t.title into v_title from public.tasks t
  where t.id = v.task_id and v.submission_id is null and t.state in ('todo', 'in_progress', 'changes_requested');
  if v_more > 0 and v_title is not null then
    update public.drive_links set said_missing = files_refused + not_open where id = v.id;
    perform app.drive_link_notice(v, array[app.drive_link_person(v)], 'drive_link_needs_you', 'Drive link: ' || v_title,
      format('%s %sfile%s couldn''t be copied. Tap the link to see which, then Try again.',
             v_more, case when v.said_missing > 0 then 'more ' else '' end, case when v_more = 1 then '' else 's' end));
  end if;
end;
$$;
revoke all on function app.drive_link_finished(uuid) from public, anon, authenticated;
grant execute on function app.drive_link_finished(uuid) to service_role;

create function app.drive_link_idle(p_link_id uuid, p_next timestamptz)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  update public.drive_links set next_at = p_next where id = p_link_id returning '{"do": "nothing"}'::jsonb;
$$;
revoke all on function app.drive_link_idle(uuid, timestamptz) from public, anon, authenticated;
grant execute on function app.drive_link_idle(uuid, timestamptz) to service_role;

-- 6. The Worker's calls -------------------------------------------------------------------------------------------------
create function public.drive_links_claim(p_link_id uuid default null, p_limit integer default 5)
returns table (link_id uuid, lease uuid, org_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_link_id is null then
    -- The every-minute job is alive, also when nothing is due: Mark done waits for a copy only while it is.
    update public.drive_account a set copier_ran_at = now() where app.drive_can_copy(a.org_id);
  end if;
  return query
  with due as (
    select l.id from public.drive_links l
    where (p_link_id is null or l.id = p_link_id) and l.next_at <= now()
      and (l.lease_until is null or l.lease_until <= now()) and app.drive_can_copy(l.org_id)
    order by l.next_at, l.id
    limit least(greatest(coalesce(p_limit, 5), 1), 20)
    for update of l skip locked)
  update public.drive_links l set lease_token = gen_random_uuid(), lease_until = now() + interval '5 minutes'
  from due where l.id = due.id
  returning l.id, l.lease_token, l.org_id;
end;
$$;
revoke all on function public.drive_links_claim(uuid, integer) from public, anon, authenticated;
grant execute on function public.drive_links_claim(uuid, integer) to service_role;
comment on function public.drive_links_claim(uuid, integer) is
  'v5.5, service_role only: the links due now (or this one), each held for five minutes by the run that gets its lease. '
  'Called without a link by the every-minute job, which also stamps drive_account.copier_ran_at.';

create function public.drive_link_release(p_link_id uuid, p_lease uuid, p_again boolean default false)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.drive_links
  set lease_token = null, lease_until = null, next_at = case when p_again then now() else next_at end
  where id = p_link_id and lease_token = p_lease;
$$;
revoke all on function public.drive_link_release(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.drive_link_release(uuid, uuid, boolean) to service_role;
comment on function public.drive_link_release(uuid, uuid, boolean) is
  'v5.5, service_role only: the run lets go of the link. p_again: its time was up with work left, so the link is due again, behind '
  'the others that are: a big folder never keeps a small one waiting.';

create function public.drive_link_waits(p_link_id uuid, p_lease uuid, p_busy boolean default false)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.drive_links := app.drive_link_held(p_link_id, p_lease);
  v_fresh boolean := l.failing_since is null or l.moved_at > l.failing_since;
  v_failures integer := case when v_fresh then 0 else l.failures end;
  v_since timestamptz := case when v_fresh then now() else l.failing_since end;
  v_until timestamptz;
begin
  if not p_busy and v_since <= now() - interval '24 hours' then
    if l.state = 'left_out' and l.cleanup is null then
      -- A document's copy that can't even be looked for: nothing is owed, so nobody asks any more. A Put back asks again.
      update public.drive_links set next_at = null where id = l.id;
    elsif l.state = 'left_out' then
      perform public.drive_link_cleaned(p_link_id, p_lease, false, true, 'Drive did not answer.');
    else
      perform app.drive_link_fails(l.id, 'gave_up');
    end if;
  else
    v_until := now() + case v_failures when 0 then interval '1 minute' when 1 then interval '5 minutes' when 2 then interval '15 minutes'
                                       else interval '1 hour' end;
    update public.drive_links
    -- Not "busy" any more once it is a real failure: then it is stuck, and said.
    set next_at = case when state <> 'stopped' then v_until end, failures = v_failures + 1,
        problem = case when state not in ('checking', 'counting', 'copying', 'verifying') then problem when p_busy then 'busy'
                       else nullif(problem, 'busy') end,
        -- Waiting on a busy Google never counts towards giving up: the 24 hours start after it.
        failing_since = case when p_busy then now() else v_since end
    where id = l.id;
  end if;
  update public.drive_links set lease_token = null, lease_until = null where id = l.id;
  return v_until;
end;
$$;
revoke all on function public.drive_link_waits(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.drive_link_waits(uuid, uuid, boolean) to service_role;
comment on function public.drive_link_waits(uuid, uuid, boolean) is
  'v5.5, service_role only: a step that is about no single file (looking, listing, making folders, the trash) got no answer, or Google '
  'was busy (p_busy). The run lets go and it is tried again after 1, 5 and 15 minutes, then hourly, from the start once anything moves; '
  '24 hours of real failures end it. Returns when it is tried again; null: it gave up.';

create function public.drive_link_next(p_link_id uuid, p_lease uuid, p_ids text[] default '{}', p_slots integer default 3)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.drive_links;
  a public.drive_account;
  v_ids text[] := coalesce(p_ids, '{}');
  v_used integer := 0;
  v_items jsonb := '[]'::jsonb;
  v_left bigint;
  v_need bigint;
  v_short boolean := false;
  v_over boolean := false;
  v_when timestamptz;
  r record;
begin
  -- Each turn either answers what to do or settles something and looks again; three settle at most.
  for v_turn in 1..8 loop
    l := app.drive_link_held(p_link_id, p_lease);
    select d.* into a from public.drive_account d where d.org_id = l.org_id;

    -- Left out: its one top item goes to the trash, or comes back.
    if l.state = 'left_out' then
      if l.cleanup is null and l.trashed_at is null and l.drive_id is null then
        -- A document has no id before Google has made its copy: one asked for just before is looked for, and put away.
        select i.*, l.parent_drive_id as into_id into r from public.drive_link_items i
        where i.link_id = l.id and i.parent_id is null and i.kind <> 'folder' and i.state = 'copying';
        if r.id is not null and r.next_try_at > now() then
          return app.drive_link_idle(l.id, r.next_try_at);
        elsif r.id is not null then
          return jsonb_build_object('do', 'find', 'items', jsonb_build_array(jsonb_build_object('item', r.id, 'kind', r.kind, 'drive_id', r.drive_id,
            'asked', true, 'parent_id', r.into_id, 'source_id', r.source_id, 'source_key', r.source_key_sealed)));
        end if;
      end if;
      if l.cleanup is null or l.cleanup_failed_at is not null then
        return app.drive_link_idle(l.id, null);
      end if;
      -- Google may still be making a copy it never answered for: waited for, or it would turn up after everything else is gone.
      select max(i.next_try_at) into v_when from public.drive_link_items i
      where i.link_id = l.id and i.state = 'copying' and i.next_try_at > now();
      if l.cleanup = 'trash' and v_when is not null then
        return app.drive_link_idle(l.id, v_when);
      end if;
      return jsonb_build_object('do', l.cleanup, 'drive_id', l.drive_id, 'name', l.drive_name, 'parent_id', l.parent_drive_id,
        'folder', l.kind = 'folder', 'size', case when l.kind = 'file' then l.bytes_total end, 'account_sub', l.account_sub);
    end if;
    if l.state = 'checking' or ((l.state = 'private' or l.state = 'failed' and l.problem = 'copy_off') and l.next_at <= now()) then
      return jsonb_build_object('do', 'look', 'source_id', l.source_id, 'source_key', l.source_key_sealed);
    end if;
    if l.state = 'private' or l.state = 'failed' and l.problem = 'copy_off' then
      return '{"do": "nothing"}'::jsonb; -- Looked at: again tomorrow.
    end if;
    -- A cancelled task's link that was in stays as it is, also in the middle of being listed again.
    if l.state in ('failed', 'stopped')
       or l.state in ('done', 'partly') and exists (select 1 from public.tasks t where t.id = l.task_id and t.state = 'cancelled') then
      return app.drive_link_idle(l.id, null);
    end if;
    if l.account_sub is not null and l.account_sub <> a.google_sub then
      perform app.drive_link_fails(l.id, 'account_changed');
      return '{"do": "nothing"}'::jsonb;
    end if;

    -- The source, folder by folder. A round is over when every folder has been listed in it.
    if l.state in ('done', 'partly') and l.relist_at <= now() then
      update public.drive_links set round = round + 1, relists = relists + 1, relist_at = null where id = l.id;
      continue;
    end if;
    if l.rounds_done < l.round then
      select i.id, i.source_id, i.source_key_sealed into r from public.drive_link_items i
      where i.link_id = l.id and i.kind = 'folder' and i.state <> 'refused' and i.listed_round < l.round
      order by left(i.path, 120), left(i.name, 60), i.id limit 1;
      if r.id is not null then
        return jsonb_build_object('do', 'list', 'item', r.id, 'source_id', r.source_id, 'source_key', r.source_key_sealed,
          'root', jsonb_build_object('id', l.source_id, 'key', l.source_key_sealed));
      end if;
      perform app.drive_link_counted(l.id);
      continue;
    end if;
    if l.state in ('ready', 'counting') then
      -- It doesn't fit: refused, and the Owner told, as soon as that is known, not when somebody says "copy it".
      select sum(coalesce(i.size_bytes, 0)) into v_need from public.drive_link_items i
      where i.link_id = l.id and i.kind <> 'folder' and i.state = 'waiting';
      if v_need > app.drive_room(l.org_id) then
        if a.quota_checked_at < l.moved_at then
          return '{"do": "space"}'::jsonb; -- Never on an old number: somebody may have made room since.
        end if;
        perform app.drive_link_fails(l.id, 'no_room');
        return '{"do": "nothing"}'::jsonb;
      end if;
      -- Ready only now: until it is known to fit, nobody is asked for anything. Then "copy it" is somebody's to say.
      update public.drive_links set state = 'ready', problem = null where id = l.id and state = 'counting';
      return app.drive_link_idle(l.id, null);
    end if;
    if p_slots = 0 then
      return '{"do": "nothing"}'::jsonb; -- This run only looks and lists: the every-minute job copies.
    end if;

    -- Where the copy goes: the task's folder, under the version's name. Google may have refused to share that folder the
    -- first time: asked again, at most hourly.
    if l.parent_drive_id is null
       or (l.placed_at < now() - interval '1 hour'
           and exists (select 1 from public.drive_folders d
                       where d.org_id = l.org_id and d.kind = 'task' and d.task_id = l.task_id and d.drive_folder_id = l.parent_drive_id and d.shared_at is null)) then
      return jsonb_build_object('do', 'place');
    end if;

    -- Folders, from the top down. Each one's id is stored before Google is asked to make it.
    for r in
      select i.id, i.name, i.drive_id, i.parent_id, p.drive_id as parent_drive_id
      from public.drive_link_items i left join public.drive_link_items p on p.id = i.parent_id
      where i.link_id = l.id and i.kind = 'folder' and i.state = 'waiting' and (i.parent_id is null or p.state = 'checked')
      order by left(i.path, 120), left(i.name, 60), i.id limit 10
    loop
      if r.drive_id is null then
        if v_used >= cardinality(v_ids) then
          v_short := true;
          exit;
        end if;
        v_used := v_used + 1;
        r.drive_id := v_ids[v_used];
        update public.drive_link_items set drive_id = r.drive_id where id = r.id;
        if r.parent_id is null then
          update public.drive_links set drive_id = r.drive_id where id = l.id;
        end if;
      end if;
      v_items := v_items || jsonb_build_object('item', r.id, 'drive_id', r.drive_id,
        'name', case when r.parent_id is null then l.drive_name else r.name end,
        'parent_id', case when r.parent_id is null then l.parent_drive_id else r.parent_drive_id end);
    end loop;
    if jsonb_array_length(v_items) > 0 then
      return jsonb_build_object('do', 'make', 'items', v_items, 'used', v_used);
    end if;
    if v_short then
      return '{"do": "ids"}'::jsonb;
    end if;

    -- Copies asked for by a run that never heard the answer, and those Google hasn't given a checksum yet.
    select coalesce(jsonb_agg(jsonb_build_object('item', x.id, 'kind', x.kind, 'drive_id', x.drive_id, 'asked', x.state = 'copying',
             'parent_id', x.parent_drive_id, 'source_id', x.source_id, 'source_key', x.source_key_sealed) order by x.path, x.name), '[]'::jsonb)
    into v_items
    from (select i.*, coalesce(p.drive_id, l.parent_drive_id) as parent_drive_id
          from public.drive_link_items i left join public.drive_link_items p on p.id = i.parent_id
          where i.link_id = l.id and i.state in ('copying', 'copied') and i.next_try_at <= now()
          order by i.next_try_at limit 10) x;
    if jsonb_array_length(v_items) > 0 then
      return jsonb_build_object('do', 'find', 'items', v_items);
    end if;
    -- An older copy whose original was replaced gets a name that says so.
    select coalesce(jsonb_agg(jsonb_build_object('item', x.id, 'drive_id', x.aside_id, 'name', x.name)), '[]'::jsonb) into v_items
    from (select i.id, i.aside_id, case when i.parent_id is null then l.drive_name else i.name end as name from public.drive_link_items i
          where i.link_id = l.id and i.aside_id is not null limit 10) x;
    if jsonb_array_length(v_items) > 0 then
      return jsonb_build_object('do', 'aside', 'items', v_items);
    end if;

    -- The copies themselves.
    select sum(coalesce(i.size_bytes, 0)), min(i.next_try_at) into v_need, v_when from public.drive_link_items i
    where i.link_id = l.id and i.kind <> 'folder' and i.state = 'waiting';
    if v_need is not null then
      if a.copy_paused_until > now() then
        update public.drive_links set problem = a.copy_pause_reason where id = l.id;
        return app.drive_link_idle(l.id, a.copy_paused_until);
      end if;
      -- Nothing has moved for an hour (Google's limit, Drive not connected): its owner may have closed it meanwhile, and only
      -- what anyone with the link can open is copied.
      if l.moved_at < now() - interval '1 hour' then
        update public.drive_links set state = 'checking', moved_at = now(), stuck_at = null where id = l.id;
        continue;
      end if;
      if v_need > app.drive_room(l.org_id) then
        if a.quota_checked_at < l.moved_at then
          return '{"do": "space"}'::jsonb;
        end if;
        perform app.drive_link_fails(l.id, 'no_room');
        return '{"do": "nothing"}'::jsonb;
      end if;
      v_left := app.drive_copy_left(l.org_id);
      for r in
        select i.id, i.kind, i.source_id, i.source_key_sealed, i.name, i.size_bytes, i.md5, i.drive_id, i.parent_id,
               coalesce(p.drive_id, l.parent_drive_id) as parent_drive_id
        from public.drive_link_items i left join public.drive_link_items p on p.id = i.parent_id
        where i.link_id = l.id and i.kind <> 'folder' and i.state = 'waiting' and (i.next_try_at is null or i.next_try_at <= now())
          and (i.parent_id is null or p.state = 'checked')
        -- After a refusal one file asks whether Google takes copies again, not all of them.
        order by left(i.path, 120), left(i.name, 60), i.id limit case when a.copy_refused_since is not null then 1 else least(greatest(coalesce(p_slots, 3), 1), 10) end
      loop
        -- A very big file may go alone, over MaxOff's own allowance: once the last day's traffic leaves room for it under Google's
        -- 750 GB, or is little (Google lets what has begun finish), so uploads on every day never hold it up for good.
        if coalesce(r.size_bytes, 0) > v_left
           and not (r.size_bytes > 250000000000 and jsonb_array_length(v_items) = 0
                    and 500000000000 - v_left <= greatest(750000000000 - r.size_bytes, 50000000000)) then
          v_over := true;
          exit;
        end if;
        if r.drive_id is null and r.kind = 'file' then
          if v_used >= cardinality(v_ids) then
            v_short := true;
            exit;
          end if;
          v_used := v_used + 1;
          r.drive_id := v_ids[v_used];
        end if;
        v_left := v_left - coalesce(r.size_bytes, 0);
        update public.drive_link_items
        set state = 'copying', tries = tries + 1, drive_id = r.drive_id,
            -- When it is looked for, should no answer come: ten minutes, and one more for each 10 GB.
            next_try_at = now() + interval '10 minutes' + (coalesce(r.size_bytes, 0) / 10000000000) * interval '1 minute'
        where id = r.id;
        if r.parent_id is null then
          update public.drive_links set drive_id = r.drive_id where id = l.id;
        end if;
        v_items := v_items || jsonb_build_object('item', r.id, 'kind', r.kind, 'drive_id', r.drive_id, 'source_id', r.source_id,
          'source_key', r.source_key_sealed, 'size', r.size_bytes, 'parent_id', r.parent_drive_id,
          'name', case when r.parent_id is null then l.drive_name else r.name end);
      end loop;
      if jsonb_array_length(v_items) > 0 then
        update public.drive_links set state = 'copying', problem = null where id = l.id and (state <> 'copying' or problem is not null);
        return jsonb_build_object('do', 'copy', 'items', v_items, 'used', v_used,
          'root', jsonb_build_object('id', l.source_id, 'key', l.source_key_sealed));
      end if;
      if v_short then
        return '{"do": "ids"}'::jsonb;
      end if;
      if v_over then
        perform app.drive_link_limited(l.id);
        return app.drive_link_idle(l.id, now() + interval '1 hour');
      end if;
    end if;

    -- Asked for and not answered yet, or resting before another try.
    select min(i.next_try_at) into v_when from public.drive_link_items i
    where i.link_id = l.id and i.state in ('waiting', 'copying', 'copied');
    if v_when is not null then
      update public.drive_links set state = 'verifying' where id = l.id and state = 'copying'
        and not exists (select 1 from public.drive_link_items i where i.link_id = l.id and i.state in ('waiting', 'copying'));
      -- All that is left are files Google lets nobody open for now: known, so it never reads as stuck.
      update public.drive_links set problem = 'busy' where id = l.id and state = 'copying' and problem is null
        and not exists (select 1 from public.drive_link_items i where i.link_id = l.id
                        and (i.state in ('copying', 'copied') or i.state = 'waiting' and (i.failing_since is not null or i.next_try_at is null or i.next_try_at <= now())));
      return app.drive_link_idle(l.id, greatest(v_when, now() + interval '5 seconds'));
    end if;
    if l.state in ('copying', 'verifying') or l.done_at is null then
      perform app.drive_link_finished(l.id);
      return '{"do": "nothing"}'::jsonb;
    end if;
    -- Listed again and nothing new.
    perform app.drive_link_finished(l.id);
    return '{"do": "nothing"}'::jsonb;
  end loop;
  return app.drive_link_idle(p_link_id, now() + interval '1 minute');
end;
$$;
revoke all on function public.drive_link_next(uuid, uuid, text[], integer) from public, anon, authenticated;
grant execute on function public.drive_link_next(uuid, uuid, text[], integer) to service_role;
comment on function public.drive_link_next(uuid, uuid, text[], integer) is
  'v5.5, service_role only: what the run holding this link does now: look (at the pasted item as a stranger), list (one '
  'folder of the source), place (the task''s folder), make (folders), copy, find (copies asked for earlier), aside (rename '
  'an older copy), trash, untrash, ids (it needs more ids from Google), space (Google''s own count of the studio''s Drive, before '
  'a link is refused for want of room) or nothing. p_ids: ids Google handed out for new '
  'files; the ones given to an item are stored on it before Google is asked, "used" says how many. p_slots: how many copies '
  'may start now; 0: this run only looks and lists.';

-- 7. What the run reports -------------------------------------------------------------------------------------------------
-- A name as it is kept: without what no name can hold, and shortened before its ending, never through it.
create function app.drive_name(p_name text, p_most integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when length(x.name) <= p_most then nullif(x.name, '') else left(x.name, p_most - length(x.ending)) || x.ending end
  from (select n.name, coalesce(substring(n.name from '(\.[^./ ]{1,12})$'), '') as ending
        from (select btrim(regexp_replace(coalesce(p_name, ''), '[[:cntrl:]]', '', 'g')) as name) n) x;
$$;
revoke all on function app.drive_name(text, integer) from public, anon, authenticated;
grant execute on function app.drive_name(text, integer) to service_role;
comment on function app.drive_name(text, integer) is
  'Internal (v5.5): a file''s name at most so long, its ending kept ("a very long na.mp4"). Null: no usable name.';

-- When a file came: a new content at its place came when it was changed there (which nobody can date in the future).
create function app.drive_arrived(p_item public.drive_link_items, p_md5 text, p_changed_at timestamptz)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select case when p_md5 is distinct from p_item.md5 and p_item.md5 is not null then greatest(p_item.arrived_at, least(p_changed_at, now()))
              else p_item.arrived_at end;
$$;
revoke all on function app.drive_arrived(public.drive_link_items, text, timestamptz) from public, anon, authenticated;
grant execute on function app.drive_arrived(public.drive_link_items, text, timestamptz) to service_role;
comment on function app.drive_arrived(public.drive_link_items, text, timestamptz) is
  'Internal (v5.5): the time a file behind a link counts from, for on time or late: a file replaced since counts from its change.';

create function public.drive_link_looked(p_link_id uuid, p_lease uuid, p_found jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.drive_links := app.drive_link_held(p_link_id, p_lease);
  v_kind text := p_found ->> 'kind';
  v_size bigint := (p_found ->> 'size')::bigint;
  v_problem text;
begin
  if l.state in ('left_out', 'stopped') then
    return l.state;
  end if;
  v_problem := case
    when p_found ->> 'problem' in ('private', 'shortcut') then p_found ->> 'problem'
    when v_kind is null or v_kind not in ('folder', 'file', 'doc') then 'private'
    when v_kind = 'folder' then null
    when (p_found ->> 'owned')::boolean then 'studio_owned'
    when (p_found ->> 'can_copy')::boolean is false then 'copy_off'
    when v_size > 750000000000 then 'too_big' end;
  if v_problem is not null then
    update public.drive_links
    set kind = coalesce(case when v_kind in ('folder', 'file', 'doc') then v_kind end, kind),
        name = coalesce(app.drive_name(p_found ->> 'name', 500), name)
    where id = l.id and v_problem <> 'private';
    perform app.drive_link_fails(l.id, v_problem);
    return (select x.state from public.drive_links x where x.id = l.id);
  end if;
  insert into public.drive_link_items (org_id, link_id, kind, source_id, source_key_sealed, name, size_bytes, md5, changed_at, arrived_at)
  values (l.org_id, l.id, v_kind, l.source_id, l.source_key_sealed, coalesce(app.drive_name(p_found ->> 'name', 500), 'Untitled'),
          v_size, p_found ->> 'md5', (p_found ->> 'changed_at')::timestamptz, (p_found ->> 'arrived_at')::timestamptz)
  on conflict (link_id, source_id) do update
  set name = excluded.name, size_bytes = excluded.size_bytes, md5 = excluded.md5, changed_at = excluded.changed_at,
      arrived_at = app.drive_arrived(drive_link_items, excluded.md5, excluded.changed_at)
  where drive_link_items.state = 'waiting';
  update public.drive_links
  set kind = v_kind, name = coalesce(app.drive_name(p_found ->> 'name', 500), 'Untitled'), problem = null,
      -- A folder that is open may still hold nothing that can be copied: only its count ends the seven days it is looked at.
      waiting_since = case when v_kind = 'folder' then waiting_since end, moved_at = now(), next_at = now(), stuck_at = null,
      -- Open again after it was closed halfway: listed again before it goes on.
      round = case when v_kind = 'folder' and rounds_done >= round then round + 1 else round end,
      rounds_done = case when v_kind = 'folder' then rounds_done else round end,
      files_total = case when v_kind = 'folder' then files_total else 1 end,
      bytes_total = case when v_kind = 'folder' then bytes_total else coalesce(v_size, 0) end,
      state = case when v_kind = 'folder' or started_at is null then 'counting' else 'copying' end
  where id = l.id returning * into l;
  return l.state;
end;
$$;
revoke all on function public.drive_link_looked(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.drive_link_looked(uuid, uuid, jsonb) to service_role;
comment on function public.drive_link_looked(uuid, uuid, jsonb) is
  'v5.5, service_role only: the pasted item as a stranger sees it (problem ''private'' when they don''t, whoever pasted it), '
  'with what the studio''s account knows of it. Returns the link''s state.';

create function public.drive_link_listed(p_link_id uuid, p_lease uuid, p_folder uuid, p_items jsonb, p_done boolean, p_not_open integer default 0)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.drive_links := app.drive_link_held(p_link_id, p_lease);
  f public.drive_link_items;
  v_path text;
  v_changed integer;
begin
  select i.* into f from public.drive_link_items i where i.id = p_folder and i.link_id = l.id and i.kind = 'folder';
  if f.id is null then
    perform app.fail('NOT_FOUND', 'This folder does not exist.');
  end if;
  if jsonb_typeof(coalesce(p_items, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_items, '[]'::jsonb)) > 1000 then
    perform app.fail('VALIDATION', 'A page holds at most 1,000 items.');
  end if;
  v_path := case when f.parent_id is null then '' when f.path = '' then f.name else f.path || '/' || f.name end;
  -- Only what is new or changed is written: a listing of thousands of files that are the same writes nothing.
  insert into public.drive_link_items (org_id, link_id, parent_id, kind, source_id, source_key_sealed, name, path, size_bytes, md5,
                                       changed_at, arrived_at, seen_round, state, reason)
  select l.org_id, l.id, f.id, x.kind, x.id, x.key, coalesce(app.drive_name(x.name, 500), 'Untitled'), left(v_path, 4000),
         x.size, x.md5, x.changed_at, x.arrived_at, l.round,
         case when x.why is not null then 'refused' when x.owned and x.kind <> 'folder' then 'owned' else 'waiting' end, x.why
  from (select y.*, case when y.kind = 'shortcut' then 'shortcut'
                         when y.kind = 'folder' and y.can_list is false then 'cannot_list'
                         when y.kind <> 'folder' and not coalesce(y.owned, false) and y.can_copy is false then 'copy_off'
                         when y.size > 750000000000 then 'too_big' end as why
        from jsonb_to_recordset(coalesce(p_items, '[]'::jsonb)) as y(id text, key text, name text, kind text, size bigint, md5 text,
               changed_at timestamptz, arrived_at timestamptz, owned boolean, can_copy boolean, can_list boolean)
        where y.id is not null and y.kind in ('folder', 'file', 'doc', 'shortcut')) x
  on conflict (link_id, source_id) do update
  set name = excluded.name, size_bytes = excluded.size_bytes, md5 = excluded.md5, changed_at = excluded.changed_at,
      arrived_at = app.drive_arrived(drive_link_items, excluded.md5, excluded.changed_at),
      seen_round = excluded.seen_round,
      state = case when drive_link_items.state = 'checked' then 'waiting' else excluded.state end,
      reason = case when drive_link_items.state <> 'checked' then excluded.reason end,
      -- A file replaced at its source since it was copied is copied again. The copy that is in stays the file's until then.
      kept_id = case when drive_link_items.state = 'checked' then drive_link_items.drive_id else drive_link_items.kept_id end,
      drive_id = case when drive_link_items.state = 'checked' then null else drive_link_items.drive_id end,
      again = case when drive_link_items.state = 'checked' then drive_link_items.again + 1 else drive_link_items.again end,
      next_try_at = case when drive_link_items.state = 'checked' then null else drive_link_items.next_try_at end
  where (drive_link_items.state = 'waiting'
         and (drive_link_items.name, drive_link_items.size_bytes, drive_link_items.md5, drive_link_items.changed_at, drive_link_items.state)
             is distinct from (excluded.name, excluded.size_bytes, excluded.md5, excluded.changed_at, excluded.state))
     or (drive_link_items.state = 'refused' and excluded.state = 'waiting' and drive_link_items.reason in ('copy_off', 'cannot_list'))
     or (drive_link_items.state = 'checked' and drive_link_items.kind = 'file' and drive_link_items.again < 2 and l.submission_id is null
         and excluded.md5 is not null and excluded.md5 is distinct from drive_link_items.md5);
  get diagnostics v_changed = row_count;
  -- Found in another folder than before: it was moved there, and no longer goes with the folder it came from.
  -- A folder that was listed at its old place is listed once more, so what is in it has its new one too.
  update public.drive_link_items i
  set seen_round = l.round, parent_id = f.id, path = left(v_path, 4000),
      listed_round = case when i.kind = 'folder' and (i.parent_id <> f.id or i.path <> left(v_path, 4000))
                          then least(i.listed_round, l.round - 1) else i.listed_round end
  where i.link_id = l.id and i.parent_id is not null and i.id <> f.id
    and (i.seen_round < l.round or i.parent_id <> f.id or i.path <> left(v_path, 4000))
    and (i.kind = 'folder' or i.state in ('waiting', 'refused'))
    and i.source_id in (select x ->> 'id' from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) x);
  if p_done then
    update public.drive_link_items set listed_round = l.round, not_open = greatest(coalesce(p_not_open, 0), 0) where id = f.id;
  end if;
  update public.drive_links set moved_at = now(), next_at = now(), problem = nullif(problem, 'busy'), stuck_at = null
  where id = l.id and state not in ('left_out', 'stopped');
  -- Folders count too: a tree of nothing but folders would never end.
  if v_changed > 0 and l.state not in ('left_out', 'stopped')
     and (select count(*) from public.drive_link_items i
          where i.link_id = l.id and (i.seen_round = l.round or i.state not in ('waiting', 'refused'))) > 20001 then
    perform app.drive_link_fails(l.id, 'too_many');
  end if;
  return v_changed;
end;
$$;
revoke all on function public.drive_link_listed(uuid, uuid, uuid, jsonb, boolean, integer) from public, anon, authenticated;
grant execute on function public.drive_link_listed(uuid, uuid, uuid, jsonb, boolean, integer) to service_role;
comment on function public.drive_link_listed(uuid, uuid, uuid, jsonb, boolean, integer) is
  'v5.5, service_role only: one page of a source folder, compared here so only what is new or changed is written. '
  'p_not_open: how many items in it a stranger can''t see; they are counted, never named. Returns the rows written.';

-- One naming rule for a version's top: files added on the task and pasted items, " (2)" for the second.
create function app.drive_top_name(p_task_id uuid, p_base text, p_link_id uuid default null, p_file_id uuid default null)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ext text := coalesce(substring(p_base from '(\.[^./ ]{1,12})$'), '');
  v_stem text := left(p_base, length(p_base) - length(v_ext));
  v_name text := p_base;
  v_n integer := 1;
begin
  while exists (select 1 from public.handin_files h where h.task_id = p_task_id and h.id is distinct from p_file_id
                  and ((h.relative_path = '' and h.drive_name = v_name)
                       or v_name = format('v%s - %s', h.version, split_part(h.relative_path, '/', 1))))
     or exists (select 1 from public.drive_links d where d.task_id = p_task_id and d.id is distinct from p_link_id and d.drive_name = v_name) loop
    v_n := v_n + 1;
    v_name := format('%s (%s)%s', v_stem, v_n, v_ext);
  end loop;
  return v_name;
end;
$$;
revoke all on function app.drive_top_name(uuid, text, uuid, uuid) from public, anon, authenticated;
grant execute on function app.drive_top_name(uuid, text, uuid, uuid) to service_role;
comment on function app.drive_top_name(uuid, text, uuid, uuid) is
  'Internal (v5.5): a free name at the top of a task''s folder ("v2 - clip.mp4", then "v2 - clip (2).mp4"), for a file added on '
  'the task or a pasted link. Asked under the task''s lock, so two at the same moment can''t take one name.';

-- The Worker's facts about a file added on the task: its name in Drive now minds pasted links too, under the task's lock.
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
  select h.* into v from public.handin_files h where h.id = p_file_id;
  if v.id is null then
    perform app.fail('NOT_FOUND', 'This file does not exist.');
  end if;
  if v.drive_name is null then
    perform 1 from public.tasks t where t.id = v.task_id for no key update;
    select h.* into v from public.handin_files h where h.id = p_file_id for update;
  end if;
  if v.drive_name is null then
    if v.relative_path = '' then
      v_name := app.drive_top_name(v.task_id, format('v%s - %s', v.version, v.name), null, v.id);
    else
      -- Inside a picked folder the top folder takes the prefix; the file keeps its name, " (2)" on a clash.
      v_base := v.name;
      v_ext := coalesce(substring(v_base from '(\.[^./ ]{1,12})$'), '');
      v_stem := left(v_base, length(v_base) - length(v_ext));
      v_name := v_base;
      while exists (select 1 from public.handin_files h
                    where h.task_id = v.task_id and h.version = v.version and h.relative_path = v.relative_path
                      and h.id <> v.id and h.drive_name = v_name) loop
        v_n := v_n + 1;
        v_name := format('%s (%s)%s', v_stem, v_n, v_ext);
      end loop;
    end if;
    update public.handin_files h set drive_name = left(v_name, 300) where h.id = v.id;
    v.drive_name := left(v_name, 300);
  end if;
  return query select v.task_id, v.version, v.state, v.account_sub, v.drive_file_id, v.drive_parent_id,
    v.drive_name, v.cleanup, v.cancel_session_encrypted, v.trashed_at;
end;
$$;

create function public.drive_link_placed(p_link_id uuid, p_lease uuid, p_parent_id text, p_account_sub text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.drive_links := app.drive_link_held(p_link_id, p_lease);
begin
  if nullif(btrim(coalesce(p_parent_id, '')), '') is null or nullif(btrim(coalesce(p_account_sub, '')), '') is null then
    perform app.fail('VALIDATION', 'The task''s folder and its account are needed.');
  end if;
  if l.parent_drive_id is null then
    update public.drive_links
    set parent_drive_id = p_parent_id, account_sub = p_account_sub, moved_at = now(), stuck_at = null,
        drive_name = app.drive_top_name(l.task_id, format('v%s - %s', l.version, coalesce(app.drive_name(l.name, 200), 'Drive link')), l.id)
    where id = l.id returning * into l;
  end if;
  update public.drive_links set placed_at = now() where id = l.id;
  return l.drive_name;
end;
$$;
revoke all on function public.drive_link_placed(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.drive_link_placed(uuid, uuid, text, text) to service_role;
comment on function public.drive_link_placed(uuid, uuid, text, text) is
  'v5.5, service_role only: where the copy goes (the task''s folder on the connected account) and the name of its one top item.';

create function public.drive_link_made(p_link_id uuid, p_lease uuid, p_items uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.drive_links := app.drive_link_held(p_link_id, p_lease);
begin
  update public.drive_link_items set state = 'checked', copied_at = coalesce(copied_at, now())
  where link_id = l.id and kind = 'folder' and id = any (p_items) and state = 'waiting' and drive_id is not null;
  update public.drive_links set moved_at = now(), problem = nullif(problem, 'busy'), stuck_at = null where id = l.id;
end;
$$;
revoke all on function public.drive_link_made(uuid, uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.drive_link_made(uuid, uuid, uuid[]) to service_role;

create function public.drive_link_copied(p_link_id uuid, p_lease uuid, p_item uuid, p_copy jsonb, p_source jsonb default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.drive_links := app.drive_link_held(p_link_id, p_lease);
  i public.drive_link_items;
  v_id text := nullif(p_copy ->> 'id', '');
  v_size bigint := (p_copy ->> 'size')::bigint;
  v_md5 text := nullif(p_copy ->> 'md5', '');
  v_ok boolean;
  v_task public.tasks;
  v_late boolean;
begin
  select x.* into i from public.drive_link_items x where x.id = p_item and x.link_id = l.id for update;
  if i.id is null or i.kind = 'folder' then
    perform app.fail('NOT_FOUND', 'This file does not exist.');
  end if;
  if i.state in ('checked', 'refused', 'owned') then
    return i.state; -- Given up meanwhile (its folder was removed, another account was connected): it stays so.
  end if;
  if i.state = 'waiting' and i.drive_id is null then
    return 'again'; -- Asked for before the link started over (its folder was removed): that copy went with it.
  end if;
  if v_id is null or (i.drive_id is not null and i.drive_id <> v_id) then
    perform app.fail('VALIDATION', 'A copy is recorded under the id it was asked for with.');
  end if;
  v_ok := i.kind = 'doc' or (v_size is not distinct from i.size_bytes and v_md5 is not null and v_md5 is not distinct from coalesce(i.md5, v_md5));
  if not v_ok and i.kind = 'file' and v_md5 is null and v_size is not distinct from i.size_bytes then
    -- Google hasn't worked its checksum out yet: asked again, and after an hour the size has to do.
    if i.copied_at is null or i.copied_at > now() - interval '1 hour' then
      update public.drive_link_items
      set state = 'copied', drive_id = v_id, copied_at = coalesce(copied_at, now()), next_try_at = now() + interval '2 minutes', failing_since = null
      where id = i.id;
      update public.drive_links set moved_at = now(), stuck_at = null where id = l.id;
      return 'copied';
    end if;
    v_ok := true;
  end if;
  if not v_ok then
    if p_source is null then
      return 'differs'; -- The original may have changed: it is read again before the copy is called wrong.
    end if;
    if v_size is not distinct from (p_source ->> 'size')::bigint and v_md5 is not distinct from (p_source ->> 'md5') then
      v_ok := true;
    end if;
    update public.drive_link_items
    set size_bytes = (p_source ->> 'size')::bigint, md5 = p_source ->> 'md5', changed_at = (p_source ->> 'changed_at')::timestamptz,
        arrived_at = app.drive_arrived(drive_link_items, p_source ->> 'md5', (p_source ->> 'changed_at')::timestamptz)
    where id = i.id returning * into i;
    if not v_ok then
      update public.drive_link_items
      set state = case when again >= 2 then 'refused' else 'waiting' end, reason = case when again >= 2 then 'changing' end,
          again = again + 1, aside_id = v_id, drive_id = null, copied_at = now(),
          -- Until the original has been still for 10 minutes (its own date may be anything).
          next_try_at = case when again >= 2 then null
                             else least(greatest(now(), i.changed_at + interval '10 minutes'), now() + interval '10 minutes') end
      where id = i.id;
      update public.drive_links set problem = 'arriving', moved_at = now(), stuck_at = null where id = l.id and state not in ('left_out', 'stopped');
      return 'again';
    end if;
  end if;

  update public.drive_link_items
  set state = 'checked', drive_id = v_id, copied_at = coalesce(copied_at, now()), next_try_at = null, failing_since = null,
      -- The older copy of a replaced file keeps a name that says so.
      aside_id = coalesce(kept_id, aside_id), kept_id = null
  where id = i.id;
  -- Its version: the one open when its first file arrives, or the last one handed in when that is closed.
  select t.* into v_task from public.tasks t where t.id = l.task_id;
  v_late := v_task.state in ('submitted', 'admin_approved', 'completed');
  update public.drive_links
  set files_copied = files_copied + case when i.kept_id is null then 1 else 0 end,
      bytes_copied = bytes_copied + case when i.kept_id is null then coalesce(i.size_bytes, 0) else 0 end, moved_at = now(), stuck_at = null,
      problem = case when problem in ('busy', 'daily_limit') then null else problem end,
      drive_id = case when i.parent_id is null then v_id else drive_id end,
      version = case when files_copied = 0 and submission_id is null and state <> 'left_out' and v_task.state <> 'cancelled'
                     then greatest(app.handin_open_version(l.task_id) - case when v_late then 1 else 0 end, 1) else version end
  where id = l.id returning * into l;
  -- Left out while Google was making it, and it had no id before (a document): put away now.
  if l.state = 'left_out' and i.parent_id is null and l.cleanup is null and l.trashed_at is null then
    update public.drive_links set cleanup = 'trash', cleanup_failed_at = null, cleanup_error = null, next_at = now() where id = l.id;
  end if;
  update public.drive_account set copy_refused_since = null, copy_paused_until = null, copy_pause_reason = null
  where org_id = l.org_id and (copy_refused_since is not null or copy_paused_until is not null);
  return 'checked';
end;
$$;
revoke all on function public.drive_link_copied(uuid, uuid, uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.drive_link_copied(uuid, uuid, uuid, jsonb, jsonb) to service_role;
comment on function public.drive_link_copied(uuid, uuid, uuid, jsonb, jsonb) is
  'v5.5, service_role only: a copy Google made ({id, size, md5}), checked against the original. ''checked'': right. ''copied'': no '
  'checksum yet, asked again. ''differs'': read the original again and call this once more with it (p_source); then ''again'': the '
  'original changed, so it is copied again once it is still, twice at most. Recorded also when the link was left out meanwhile.';

create function public.drive_link_missed(p_link_id uuid, p_lease uuid, p_item uuid, p_reason text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.drive_links := app.drive_link_held(p_link_id, p_lease);
  i public.drive_link_items;
begin
  select x.* into i from public.drive_link_items x where x.id = p_item and x.link_id = l.id for update;
  if i.id is null then
    perform app.fail('NOT_FOUND', 'This file does not exist.');
  end if;
  if i.state in ('refused', 'owned') or (i.state = 'checked' and i.kind <> 'folder') then
    return i.state;
  end if;
  if i.kind = 'folder' and p_reason = 'cannot_list' and i.listed_round > 0 then
    -- Listed before, and closed or removed at its source since: nothing new comes out of it, and what is in stays in. What was
    -- found in it is still asked for, and named if it can't be had.
    update public.drive_link_items set listed_round = l.round where id = i.id;
    update public.drive_link_items set seen_round = l.round where parent_id = i.id and seen_round < l.round;
    update public.drive_links set moved_at = now(), stuck_at = null where id = l.id and state not in ('left_out', 'stopped');
    return i.state;
  end if;
  if p_reason in ('copy_off', 'too_big', 'cannot_list', 'no_access', 'gone', 'refused', 'folder_limit') then
    update public.drive_link_items set state = 'refused', reason = p_reason, next_try_at = null where id = i.id returning * into i;
    if i.kind = 'folder' then
      -- What was still to come out of it can't be copied either. What was copied from it stays, unless it is the copy's own
      -- folder that somebody removed ('gone'): then its files went with it.
      with recursive inside as (
        select x.id from public.drive_link_items x where x.parent_id = i.id
        union
        select x.id from public.drive_link_items x join inside on x.parent_id = inside.id)
      update public.drive_link_items x
      set state = 'refused', reason = p_reason, next_try_at = null, kept_id = case when p_reason <> 'gone' then x.kept_id end
      from inside where x.id = inside.id and (x.state in ('waiting', 'copying', 'copied') or (p_reason = 'gone' and x.state = 'checked'));
    end if;
  elsif p_reason = 'source_busy' then
    -- Opened or copied too often today, says Google: its own limit on that file, not a failure.
    update public.drive_link_items set state = 'waiting', next_try_at = now() + interval '1 hour' where id = i.id returning * into i;
    update public.drive_links set problem = 'busy' where id = l.id and state in ('counting', 'copying', 'verifying');
  elsif i.failing_since <= now() - interval '24 hours' then
    update public.drive_link_items set state = 'refused', reason = 'gave_up', next_try_at = null where id = i.id returning * into i;
  else
    -- Not there after all, or no answer: asked for again under the same id, sooner at first, then hourly. ('lost': Google
    -- knows the id and shows no file. For an hour it may still be making it; then somebody deleted the copy for good, and
    -- Google never gives the same id twice.)
    update public.drive_link_items
    set state = 'waiting', failing_since = coalesce(failing_since, now()),
        drive_id = case when p_reason = 'lost' and failing_since <= now() - interval '1 hour' then null else drive_id end,
        next_try_at = now() + case when tries <= 1 then interval '1 minute' when tries = 2 then interval '5 minutes'
                                   when tries = 3 then interval '15 minutes' else interval '1 hour' end
    where id = i.id returning * into i;
  end if;
  update public.drive_links set moved_at = now(), stuck_at = null where id = l.id and i.state = 'refused';
  return i.state;
end;
$$;
revoke all on function public.drive_link_missed(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.drive_link_missed(uuid, uuid, uuid, text) to service_role;
comment on function public.drive_link_missed(uuid, uuid, uuid, text) is
  'v5.5, service_role only: a file or folder Google didn''t copy or make. A lasting reason ends it (named to whoever pasted the '
  'link); anything else is asked for again, and given up after 24 hours of real failures. Waiting on Google never counts.';

create function public.drive_link_folder_gone(p_link_id uuid, p_lease uuid, p_drive_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.drive_links := app.drive_link_held(p_link_id, p_lease);
  v_item uuid;
begin
  select i.id into v_item from public.drive_link_items i
  where i.link_id = l.id and i.kind = 'folder' and i.parent_id is not null and i.drive_id = p_drive_id;
  if v_item is not null then
    perform public.drive_link_missed(p_link_id, p_lease, v_item, 'gone');
  end if;
end;
$$;
revoke all on function public.drive_link_folder_gone(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.drive_link_folder_gone(uuid, uuid, text) to service_role;
comment on function public.drive_link_folder_gone(uuid, uuid, text) is
  'v5.5, service_role only: somebody removed one folder of the copy in the studio''s Drive, and its top is still there: that folder and '
  'what was to go into it aren''t copied, and the rest goes on. Try again makes it again.';

create function app.drive_link_limited(p_link_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.drive_links;
  v_title text;
begin
  update public.drive_links set problem = 'daily_limit' where id = p_link_id and state in ('checking', 'counting', 'copying', 'verifying')
  returning * into l;
  select t.title into v_title from public.tasks t where t.id = l.task_id and t.state in ('todo', 'in_progress', 'changes_requested');
  if v_title is not null and app.drive_link_told(l, 'drive_link_paused', app.today_ist()::text) then
    perform app.drive_link_notice(l, array[app.drive_link_person(l)] || app.upload_recipients(l.task_id), 'drive_link_paused',
      'Copying carries on tomorrow: ' || v_title,
      'Google allows only so much copying in a day. The rest of the files carry on by themselves. You don''t need to do anything.');
  end if;
end;
$$;
revoke all on function app.drive_link_limited(uuid) from public, anon, authenticated;
grant execute on function app.drive_link_limited(uuid) to service_role;

create function public.drive_link_rests(p_link_id uuid, p_lease uuid, p_items uuid[], p_why text)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.drive_links := app.drive_link_held(p_link_id, p_lease);
  v_since interval;
  v_until timestamptz;
  v_why text;
begin
  if p_why is null or p_why not in ('busy', 'daily_limit') then
    perform app.fail('VALIDATION', 'Google is busy, or its daily limit is reached.');
  end if;
  update public.drive_link_items set state = 'waiting', tries = greatest(tries - 1, 0), next_try_at = null
  where link_id = l.id and id = any (p_items) and state = 'copying';
  -- Waiting on Google never counts as failing, for no file of the studio's.
  update public.drive_link_items set failing_since = null where org_id = l.org_id and state = 'waiting' and failing_since is not null;
  -- How long Google has refused without a break. A refusal long after the last pause ended is a new one.
  select now() - case when a.copy_paused_until < now() - interval '30 minutes' then now() else coalesce(a.copy_refused_since, now()) end
  into v_since from public.drive_account a where a.org_id = l.org_id;
  -- Google doesn't say which limit it is: refusals that go on for an hour are the day's, whatever MaxOff has counted.
  v_why := case when p_why = 'daily_limit' or v_since >= interval '1 hour' then 'daily_limit' else 'busy' end;
  v_until := now() + case when v_why = 'daily_limit' then interval '1 hour' when v_since < interval '1 minute' then interval '1 minute'
                          when v_since < interval '6 minutes' then interval '5 minutes' else interval '15 minutes' end;
  update public.drive_account
  set copy_refused_since = now() - v_since, copy_paused_until = v_until, copy_pause_reason = v_why
  where org_id = l.org_id;
  if v_why = 'daily_limit' then
    perform app.drive_link_limited(l.id);
  else
    update public.drive_links set problem = 'busy' where id = l.id and state in ('checking', 'counting', 'copying', 'verifying');
  end if;
  return v_until;
end;
$$;
revoke all on function public.drive_link_rests(uuid, uuid, uuid[], text) from public, anon, authenticated;
grant execute on function public.drive_link_rests(uuid, uuid, uuid[], text) to service_role;
comment on function public.drive_link_rests(uuid, uuid, uuid[], text) is
  'v5.5, service_role only: Google takes no more copies for now, for the whole studio: 1, 5, 15 minutes, then hourly. The files '
  'asked for go back to waiting. Returns when it is tried again.';

create function public.drive_link_fails(p_link_id uuid, p_lease uuid, p_problem text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.drive_links := app.drive_link_held(p_link_id, p_lease);
begin
  if p_problem is null or p_problem not in ('no_room', 'folder_removed', 'too_many') then
    perform app.fail('VALIDATION', 'Only a full Drive, a removed folder or too many files end a link from here.');
  end if;
  if l.state not in ('left_out', 'stopped') then
    if p_problem = 'folder_removed' and l.submission_id is not null then
      -- Handed in: what it was stays on record, and it reads "Removed in Drive".
      perform public.drive_link_seen(l.id, 'not_found');
    elsif p_problem = 'folder_removed' then
      -- Somebody removed the copy's folder: what was in it is copied again on Try again.
      perform app.drive_link_anew(l.id);
    end if;
    perform app.drive_link_fails(l.id, p_problem);
  end if;
end;
$$;
revoke all on function public.drive_link_fails(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.drive_link_fails(uuid, uuid, text) to service_role;

create function public.drive_link_asided(p_link_id uuid, p_lease uuid, p_items uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.drive_links := app.drive_link_held(p_link_id, p_lease);
begin
  update public.drive_link_items set aside_id = null where link_id = l.id and id = any (p_items);
end;
$$;
revoke all on function public.drive_link_asided(uuid, uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.drive_link_asided(uuid, uuid, uuid[]) to service_role;

create function public.drive_link_cleaned(p_link_id uuid, p_lease uuid, p_ok boolean, p_there boolean default true, p_error text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.drive_links := app.drive_link_held(p_link_id, p_lease);
begin
  if l.cleanup is null then
    return;
  end if;
  if not p_ok then
    -- A refused Put back changes nothing and can be tapped again; a refused trash is still owed.
    update public.drive_links
    set cleanup = case when l.cleanup = 'untrash' then null else 'trash' end, cleanup_failed_at = now(),
        cleanup_error = left(coalesce(p_error, 'Drive did not answer.'), 200)
    where id = l.id;
  elsif l.cleanup = 'trash' and p_there then
    update public.drive_links set cleanup = null, trashed_at = now(), cleanup_failed_at = null, cleanup_error = null where id = l.id;
    perform app.drive_link_history(l, l.cleanup_by, 'drive_link_trashed', '{}', l.cleanup_for);
  elsif l.cleanup = 'trash' then
    -- Nothing had been made yet, or somebody removed it in Drive: it can be put back at once, and starts over.
    perform app.drive_link_anew(l.id);
    update public.drive_links
    set cleanup = null, cleanup_failed_at = null, cleanup_error = null, missing_seen_at = null,
        state_before = case when state_before in ('counting', 'copying', 'verifying', 'done', 'partly') then 'checking' else state_before end
    where id = l.id;
  elsif p_there then
    perform app.drive_link_back(l.id);
  else
    -- Gone from the trash (its 30 days are over, or somebody emptied it): it stays left out and says so.
    update public.drive_links set cleanup = null, trashed_at = null, cleanup_failed_at = now(), cleanup_error = 'gone' where id = l.id;
  end if;
end;
$$;
revoke all on function public.drive_link_cleaned(uuid, uuid, boolean, boolean, text) from public, anon, authenticated;
grant execute on function public.drive_link_cleaned(uuid, uuid, boolean, boolean, text) to service_role;
comment on function public.drive_link_cleaned(uuid, uuid, boolean, boolean, text) is
  'v5.5, service_role only: how a left-out link''s step in Drive ended (its one top item to the trash, or back). p_there false: '
  'Drive has no such item.';

-- 8. The task moves on ------------------------------------------------------------------------------------------------------
create function app.drive_links_on_task()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_open integer;
begin
  if new.state = 'cancelled' and old.state <> 'cancelled' then
    -- Copying stops and what was copied stays (owner, 22 Dec 2026).
    update public.drive_links set state = 'stopped', problem = null, next_at = null, stuck_at = null, relist_at = null
    where task_id = new.id and state in ('checking', 'counting', 'ready', 'copying', 'verifying', 'private', 'failed');
    -- A second listing it was cut off in is made again, should the task be opened again.
    update public.drive_links set next_at = null, relist_at = null, round = rounds_done, relists = relists - case when round > rounds_done then 1 else 0 end
    where task_id = new.id and state in ('done', 'partly');
  elsif new.state in ('todo', 'in_progress', 'changes_requested') and old.state not in ('todo', 'in_progress', 'changes_requested') then
    -- Back with its people: a link of the last version nothing was copied from yet belongs to the one that opens now.
    v_open := app.handin_open_version(new.id);
    update public.drive_links l
    set version = v_open,
        -- Nothing made yet that Google may still finish: its folder gets the new version's name.
        drive_name = case when x.idle then null else l.drive_name end, parent_drive_id = case when x.idle then null else l.parent_drive_id end,
        drive_id = case when x.idle and l.kind = 'folder' then null else l.drive_id end
    from (select d.id, not exists (select 1 from public.drive_link_items i where i.link_id = d.id and i.kind <> 'folder'
                                   and i.state in ('copying', 'copied')) as idle
          from public.drive_links d
          where d.task_id = new.id and d.submission_id is null and d.files_copied = 0 and d.state <> 'left_out' and d.version = v_open - 1
            -- The same link was pasted on the open version since: that one is copied.
            and not exists (select 1 from public.drive_links o
                            where o.task_id = d.task_id and o.version = v_open and o.source_id = d.source_id and o.state <> 'left_out')) x
    where l.id = x.id;
    update public.drive_link_items i set state = 'waiting', drive_id = null, copied_at = null
    from public.drive_links l
    where l.id = i.link_id and l.task_id = new.id and l.version = v_open and l.drive_name is null and i.kind = 'folder' and i.state in ('checked', 'waiting');
    -- One that stopped with its task carries on with it, handed in or not; one that was in is still listed again, for what
    -- came later.
    update public.drive_links
    set state = 'checking', moved_at = now(), next_at = now(), round = case when rounds_done < round then round + 1 else round end
    where task_id = new.id and state = 'stopped'
      and (version = v_open or submission_id is not null or files_copied > 0);
    update public.drive_links set relist_at = now(), next_at = now()
    where old.state = 'cancelled' and task_id = new.id and state in ('done', 'partly') and kind = 'folder' and relists < 2 and relist_at is null;
  end if;
  return null;
end;
$$;
revoke all on function app.drive_links_on_task() from public, anon, authenticated;
grant execute on function app.drive_links_on_task() to service_role;
create trigger drive_links_on_task after update of state on public.tasks
  for each row when (old.state is distinct from new.state) execute function app.drive_links_on_task();

