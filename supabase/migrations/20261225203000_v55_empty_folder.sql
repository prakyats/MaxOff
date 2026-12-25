-- v5.5 pasted Google Drive links (WORKFLOWS §5D): a folder that looks empty is looked at again by itself.
-- Google opens a folder a moment before the files in it. Whoever taps "Check again" at once could be told "No files
-- in it", and nothing looked again until somebody tapped Try again. Now it is looked at every minute for ten minutes
-- and then daily for 7 days, as a link that is private; whoever pasted it hears of it only after those ten minutes.
-- The same when the studio's account sees the files already and a stranger doesn't yet: until now "private" at once.
-- Replaces app.drive_link_why, app.drive_link_fails, app.drive_link_idle and public.drive_links_claim (same signatures and
-- rights).

alter table public.drive_links add column empty_since timestamptz null;
comment on column public.drive_links.empty_since is
  'v5.5: since when a stranger has seen no file in a folder that is open (problem empty, or private); null once one is seen.';

-- What follows from now: the next look at an empty folder is its own clock's, everything else as asked.
create or replace function app.drive_link_idle(p_link_id uuid, p_next timestamptz)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  update public.drive_links l
  set next_at = case when not x.empty then p_next
                     when l.empty_since > now() - interval '10 minutes' then now() + interval '1 minute'
                     when l.empty_since > now() - interval '7 days' then now() + interval '1 day' end,
      empty_since = case when x.empty then l.empty_since end
  from (select d.id, d.state = 'failed' and d.problem is not distinct from 'empty' as empty from public.drive_links d where d.id = p_link_id) x
  where l.id = x.id returning '{"do": "nothing"}'::jsonb;
$$;
revoke all on function app.drive_link_idle(uuid, timestamptz) from public, anon, authenticated;
grant execute on function app.drive_link_idle(uuid, timestamptz) to service_role;

create or replace function app.drive_link_why(p_link_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when l.files_owned > 0 and l.files_refused = 0 and l.not_open = 0 then 'studio_owned'
    when 'copy_off' = any (r.reasons) then 'copy_off'
    when 'cannot_list' = any (r.reasons) then 'private'
    when l.not_open > 0 then 'unseen' -- The folder is open, and only the studio's account sees what is in it.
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
  'Internal (v5.5): the reason (drive_links.problem) of a link nothing could be copied of: its owner''s to put right first. '
  '''unseen'': the folder is open and only the studio''s account sees what is in it (app.drive_link_fails makes it private).';

create or replace function app.drive_link_fails(p_link_id uuid, p_problem text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.drive_links;
  v_task public.tasks;
  v_words text;
  -- Nothing seen in an open folder: maybe Google only hasn't opened its files yet. For ten minutes it is looked at every
  -- minute and nobody is told; after that it is empty, or private.
  v_unseen boolean := p_problem in ('empty', 'unseen');
  v_early boolean;
begin
  select l.* into v from public.drive_links l where l.id = p_link_id;
  v_early := v_unseen and coalesce(v.empty_since, now()) > now() - interval '10 minutes';
  if p_problem = 'unseen' then
    p_problem := 'private';
  end if;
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
      next_at = case when v_early then now() + interval '1 minute'
                     when p_problem in ('private', 'copy_off', 'empty') then now() + interval '1 day' end,
      empty_since = case when v_unseen then coalesce(empty_since, now()) end,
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
  if v_early
     or p_problem = 'empty'
        and exists (select 1 from public.drive_link_alerts a where a.link_id = v.id and a.kind = 'drive_link_needs_you'
                    and a.sent_at >= v.empty_since and split_part(a.answers, ':', 1) = 'empty') then
    return; -- Said once, and not before those ten minutes.
  end if;
  v_words := case p_problem
    when 'private' then 'The Drive link isn''t open. Ask its owner to share it as "Anyone with the link". MaxOff looks again every day.'
    when 'copy_off' then 'Its owner turned copying off in Google Drive. Ask them to allow it. MaxOff looks again every day.'
    when 'shortcut' then 'That was a shortcut. Paste the link of the folder or file itself.'
    when 'studio_owned' then 'Everything behind the link is in the studio''s Drive already.'
    when 'empty' then 'There are no files behind the link. MaxOff looks again every day.'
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

create or replace function public.drive_links_claim(p_link_id uuid default null, p_limit integer default 5)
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
  update public.drive_links l
  set lease_token = gen_random_uuid(), lease_until = now() + interval '5 minutes',
      -- An empty folder whose turn has come is looked at from the start, as after Try again.
      state = case when l.state = 'failed' and l.problem = 'empty' then 'checking' else l.state end
  from due where l.id = due.id
  returning l.id, l.lease_token, l.org_id;
end;
$$;
revoke all on function public.drive_links_claim(uuid, integer) from public, anon, authenticated;
grant execute on function public.drive_links_claim(uuid, integer) to service_role;
