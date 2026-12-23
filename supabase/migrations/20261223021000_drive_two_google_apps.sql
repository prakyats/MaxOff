-- v5.5, ADR-0020: a second Google app beside the first. Expand-only: two columns, one new function
-- signature, two re-created functions with unchanged signatures.
--
-- A connection to Google can be renewed only by the app that issued it, so each connection now says which
-- one that was. 'main' is the app MaxOff has had since v4.0, and every connection made so far.
--
-- * drive_account.oauth_app and drive_account.grant_ends_at (when Google itself ends the access).
-- * drive_connect_complete: a second signature names the app. The first stays for a Worker from before this
--   release: it knows the main app only, so whatever it stores is 'main', and the next Worker renews it so.
-- * Once an account is connected through another app, it isn't moved back to the main one: with the main
--   app's permission MaxOff can't see what the other app made, so those files would read as removed.
-- * drive_status() also says which app, and when the access ends if Google said so.

alter table public.drive_account
  add column oauth_app text not null default 'main',
  add column grant_ends_at timestamptz;
-- The shape of a name, not a list: another app one day needs no change here.
alter table public.drive_account
  add constraint drive_account_oauth_app_check check (oauth_app ~ '^[a-z][a-z0-9_]{0,30}$');
comment on column public.drive_account.oauth_app is
  'v5.5 (ADR-0020): which Google app issued this connection: ''main'' (v4.0) or ''personal'' (the studio''s '
  'own). The Worker always renews with that one. Kept after a disconnect.';
comment on column public.drive_account.grant_ends_at is
  'v5.5: when Google ends this access by itself, if it said so at the sign-in (refresh_token_expires_in). '
  'Null: it named no end.';

-- 1. The end of the sign-in, for both signatures ------------------------------------------------------------
create function app.drive_connect_store(
  p_email text,
  p_sub text,
  p_refresh_enc text,
  p_access_enc text,
  p_expires_at timestamptz,
  p_scopes text[],
  p_root_folder_id text,
  p_oauth_app text,
  p_grant_ends_at timestamptz,
  -- The caller knows there are several apps (the second signature).
  p_names_app boolean
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller public.members;
  v_old public.drive_account;
  v_action text;
  v_switched boolean;
begin
  select m.* into v_caller from app.current_member() m;
  if v_caller.id is null then
    perform app.fail('UNAUTHENTICATED', 'Your account is not active.');
  end if;
  if not app.has_permission('drive.manage') then
    perform app.fail('FORBIDDEN', 'Only the Owner can connect Google Drive.');
  end if;
  if nullif(btrim(coalesce(p_email, '')), '') is null or nullif(btrim(coalesce(p_sub, '')), '') is null then
    perform app.fail('VALIDATION', 'Google did not say which account was connected.');
  end if;
  if nullif(btrim(coalesce(p_refresh_enc, '')), '') is null then
    perform app.fail('VALIDATION', 'Google did not give MaxOff lasting access. Connect again.');
  end if;
  if coalesce(p_oauth_app, '') !~ '^[a-z][a-z0-9_]{0,30}$' then
    perform app.fail('VALIDATION', 'MaxOff did not say which Google app was used.');
  end if;

  select a.* into v_old from public.drive_account a where a.org_id = v_caller.org_id for update;
  v_switched := v_old.org_id is not null and v_old.google_sub <> btrim(p_sub);
  if p_names_app and p_oauth_app = 'main' and v_old.org_id is not null and not v_switched
     and v_old.oauth_app <> 'main' then
    perform app.fail('INVALID_STATE',
      'This Google account is connected through the studio''s own Google app. Connect it through that app.');
  end if;
  v_action := case when v_old.org_id is null then 'connected'
                   when v_switched then 'account_switched'
                   else 'reconnected' end;

  insert into public.drive_account as a (
    org_id, google_email, google_sub, refresh_token_encrypted, access_token_encrypted, token_expires_at,
    scopes, root_folder_id, state, last_error, connected_by, connected_at, oauth_app, grant_ends_at)
  values (
    v_caller.org_id, btrim(p_email), btrim(p_sub), p_refresh_enc, nullif(p_access_enc, ''),
    p_expires_at, coalesce(p_scopes, '{}'), nullif(btrim(coalesce(p_root_folder_id, '')), ''),
    'connected', null, v_caller.id, now(), p_oauth_app, p_grant_ends_at)
  on conflict (org_id) do update set
    google_email = excluded.google_email,
    google_sub = excluded.google_sub,
    refresh_token_encrypted = excluded.refresh_token_encrypted,
    access_token_encrypted = excluded.access_token_encrypted,
    token_expires_at = excluded.token_expires_at,
    scopes = excluded.scopes,
    root_folder_id = coalesce(excluded.root_folder_id, case when v_switched then null else a.root_folder_id end),
    state = 'connected',
    last_error = null,
    connected_by = excluded.connected_by,
    connected_at = excluded.connected_at,
    oauth_app = excluded.oauth_app,
    grant_ends_at = excluded.grant_ends_at,
    -- Another account's space and alerts are not this one's.
    quota_total_bytes = case when v_switched then null else a.quota_total_bytes end,
    quota_used_bytes = case when v_switched then null else a.quota_used_bytes end,
    quota_checked_at = case when v_switched then null else a.quota_checked_at end,
    quota_alert_level = case when v_switched then 0 else a.quota_alert_level end;

  -- History with no secret: the account's address and, when the caller names it, the app and what it may do.
  insert into public.activity_log (org_id, actor_id, entity, entity_id, action, diff, meta)
  values (v_caller.org_id, v_caller.id, 'drive_account', v_caller.org_id, v_action,
    case when v_old.org_id is null then '{}'::jsonb
         else jsonb_build_object('state', jsonb_build_object('from', v_old.state, 'to', 'connected')) end,
    jsonb_build_object('email', btrim(p_email))
      || case when p_names_app
              then jsonb_build_object('app', p_oauth_app, 'scopes', to_jsonb(coalesce(p_scopes, '{}'::text[])))
              else '{}'::jsonb end);
  return v_action;
end;
$$;
revoke all on function app.drive_connect_store(text, text, text, text, timestamptz, text[], text, text, timestamptz, boolean)
  from public, anon, authenticated;
grant execute on function app.drive_connect_store(text, text, text, text, timestamptz, text[], text, text, timestamptz, boolean)
  to service_role;
comment on function app.drive_connect_store(text, text, text, text, timestamptz, text[], text, text, timestamptz, boolean) is
  'Internal (v5.5): the end of the Owner''s Google sign-in, for both signatures of drive_connect_complete.';

-- The signature every Worker before v5.5 calls: it only has the main app.
create or replace function public.drive_connect_complete(
  p_email text,
  p_sub text,
  p_refresh_enc text,
  p_access_enc text,
  p_expires_at timestamptz,
  p_scopes text[],
  p_root_folder_id text
)
returns text
language sql
security definer
set search_path = ''
as $$
  select app.drive_connect_store(p_email, p_sub, p_refresh_enc, p_access_enc, p_expires_at, p_scopes,
    p_root_folder_id, 'main', null, false);
$$;
comment on function public.drive_connect_complete(text, text, text, text, timestamptz, text[], text) is
  'v4.0 D1: the end of the Owner''s Google sign-in (drive.manage): stores the account and its encrypted '
  'tokens as connected, clears last_error. A different Google account (sub) is an account switch: its '
  'quota and quota_alert_level start again and the old root folder is not reused. Audited by hand as '
  '''connected'', ''reconnected'' or ''account_switched'' (never a token). Returns that action. v5.5: kept '
  'for a Worker from before the second Google app; it stores the ''main'' app.';
revoke all on function public.drive_connect_complete(text, text, text, text, timestamptz, text[], text)
  from public, anon, authenticated, service_role;
grant execute on function public.drive_connect_complete(text, text, text, text, timestamptz, text[], text)
  to authenticated;

create function public.drive_connect_complete(
  p_email text,
  p_sub text,
  p_refresh_enc text,
  p_access_enc text,
  p_expires_at timestamptz,
  p_scopes text[],
  p_root_folder_id text,
  p_oauth_app text,
  p_grant_ends_at timestamptz
)
returns text
language sql
security definer
set search_path = ''
as $$
  select app.drive_connect_store(p_email, p_sub, p_refresh_enc, p_access_enc, p_expires_at, p_scopes,
    p_root_folder_id, p_oauth_app, p_grant_ends_at, true);
$$;
comment on function public.drive_connect_complete(text, text, text, text, timestamptz, text[], text, text, timestamptz) is
  'v5.5 (ADR-0020): as the first signature, and says which Google app issued the connection and when Google '
  'ends it, if it said so. INVALID_STATE when an account connected through another app would go back to ''main''.';
revoke all on function public.drive_connect_complete(text, text, text, text, timestamptz, text[], text, text, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function public.drive_connect_complete(text, text, text, text, timestamptz, text[], text, text, timestamptz)
  to authenticated;

-- 2. The Owner's view of the connection ---------------------------------------------------------------------
create or replace function public.drive_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_caller public.members;
  v_row public.drive_account;
begin
  select m.* into v_caller from app.current_member() m;
  if v_caller.id is null then
    perform app.fail('UNAUTHENTICATED', 'Your account is not active.');
  end if;
  if not app.has_permission('drive.manage') then
    perform app.fail('FORBIDDEN', 'Only the Owner can see the Google Drive connection.');
  end if;
  select a.* into v_row from public.drive_account a where a.org_id = v_caller.org_id;
  return jsonb_build_object(
    'state', coalesce(v_row.state, 'disconnected'),
    'google_email', v_row.google_email,
    'connected_at', v_row.connected_at,
    'root_folder_id', v_row.root_folder_id,
    'quota_total_bytes', v_row.quota_total_bytes,
    'quota_used_bytes', v_row.quota_used_bytes,
    'quota_checked_at', v_row.quota_checked_at,
    'last_error', v_row.last_error,
    'oauth_app', v_row.oauth_app,
    'grant_ends_at', v_row.grant_ends_at);
end;
$$;
comment on function public.drive_status() is
  'v4.0 D1: the Owner''s view of the Google Drive connection (drive.manage): state (disconnected when there '
  'is no row), the account''s address, when it was connected, the root folder, the quota and the last error. '
  'Never a token. v5.5: which Google app issued it, and when Google ends the access if it said so.';
revoke all on function public.drive_status() from public, anon, authenticated, service_role;
grant execute on function public.drive_status() to authenticated;
