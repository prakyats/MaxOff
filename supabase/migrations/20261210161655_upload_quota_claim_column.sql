-- v4.5 owner re-check walk, H1 (10 Dec 2026): the space guard's quota claim no longer moves the
-- reading's own time. Review 2's R6 claim stamped `quota_checked_at` before Google was asked, so a
-- refresh that then failed left the old usage with a new time: files received between the old
-- reading and the claim stopped counting as "taken since", and the guard under-counted (it failed
-- open). The claim now stamps its own column; only a real reading (`drive_record_quota`) sets
-- `quota_checked_at`. Expand only: one new nullable column, one function re-created.

alter table public.drive_account add column quota_claimed_at timestamptz null;
comment on column public.drive_account.quota_claimed_at is
  'v4.5 H1: when a start last claimed the quota refresh (at most one per 5 minutes). Not the reading''s '
  'time: quota_checked_at is set only when Google''s answer is recorded (drive_record_quota).';

-- The same signature and grants: claims a refresh when the reading is older than p_max_age and no
-- other start claimed one within it; stamps only the claim.
create or replace function public.upload_quota_claim(p_token_hash bytea, p_max_age interval)
returns uuid
language sql
volatile
security definer
set search_path = ''
as $$
  update public.drive_account a set quota_claimed_at = now()
  from public.upload_links l
  where l.token_hash = p_token_hash and l.stopped_at is null and a.org_id = l.org_id
    and a.state = 'connected'
    and (a.quota_checked_at is null
         or a.quota_checked_at < now() - greatest(coalesce(p_max_age, interval '5 minutes'), interval '1 minute'))
    and (a.quota_claimed_at is null
         or a.quota_claimed_at < now() - greatest(coalesce(p_max_age, interval '5 minutes'), interval '1 minute'))
  returning a.org_id;
$$;
comment on function public.upload_quota_claim(bytea, interval) is
  'v4.5 review 2 (R6), re-created for H1, service_role only: claims the quota refresh of an alive '
  'link''s connected Drive when the reading is older than p_max_age (at least 1 minute) and no claim '
  'was made within it: stamps quota_claimed_at (never the reading''s time) and returns the '
  'organisation, else null.';
revoke all on function public.upload_quota_claim(bytea, interval) from public, anon, authenticated;
grant execute on function public.upload_quota_claim(bytea, interval) to service_role;

-- Owner re-check walk (10 Dec 2026, data loss): "Already sent" was decided from MaxOff's records
-- alone, so a folder binned in Drive was skipped as received. The Worker now asks Drive about the
-- received copy before it answers "already sent"; this names that copy. Same match as
-- upload_file_start_v2's (this uploader, by link and device key; a received file with the same
-- cleaned folder, name and size). Null when nothing matches.
create function public.upload_already_sent_file(
  p_token_hash bytea, p_device_key_hash bytea, p_name text, p_relative_path text, p_size_bytes bigint)
returns table(file_id uuid, drive_file_id text, org_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_link public.upload_links;
  v_up public.upload_uploaders;
  v_name text := app.upload_clean(replace(replace(coalesce(p_name, ''), '/', ''), '\', ''));
begin
  v_link := app.upload_public_link(p_token_hash, true);
  if v_link.id is null then
    return;
  end if;
  select u.* into v_up from public.upload_uploaders u
  where u.link_id = v_link.id and u.device_key_hash = p_device_key_hash and p_device_key_hash is not null;
  if v_up.id is null then
    return;
  end if;
  return query
    select f.id, f.drive_file_id, f.org_id from public.upload_files f
    where f.uploader_id = v_up.id and f.state = 'done'
      and f.relative_path = app.upload_clean_path(p_relative_path)
      and f.name = v_name and f.size_bytes = p_size_bytes
    order by f.done_at desc nulls last
    limit 1;
end;
$$;
comment on function public.upload_already_sent_file(bytea, bytea, text, text, bigint) is
  'v4.5 owner re-check walk, service_role only: the received file "already sent" matched (the same '
  'match as upload_file_start_v2), so the Worker can ask Drive that it is still there and not binned '
  'before skipping the upload. No rows when nothing matches.';
revoke all on function public.upload_already_sent_file(bytea, bytea, text, text, bigint) from public, anon, authenticated;
grant execute on function public.upload_already_sent_file(bytea, bytea, text, text, bigint) to service_role;
