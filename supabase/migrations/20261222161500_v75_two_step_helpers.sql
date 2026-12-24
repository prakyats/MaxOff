-- v7.5: the two helpers every table's policy and every function's own check stand on ask the one rule of
-- two-step sign-in too (owner 22 Dec 2026; ADR-0019): app.current_member() and app.has_permission() answer
-- nobody for a session that owes its code (app.sign_in_owed), or that a reset has ended
-- (members.signed_out_at), as they already do for an account that is not active. So the screens, the API and
-- the live updates give one answer.
--
-- Both columns are on the row the helpers read already, and null while the switch is off and nobody was reset:
-- then app.session_counts() is not called, nothing more is read, and a call takes as long as it did (measured,
-- 23 Dec 2026: these are the two most called functions of all).
-- Background jobs, the server's own calls and the upload links have no caller, so they are not asked anything.
--
-- Its own migration, so the rule can be taken out together with its switch. Expand-only: the same signatures
-- and attributes, one condition more. pgTAP 208 holds the rule in every table; 141 holds both helpers equal to
-- what they were before, for every member, while the switch is off.

create function app.session_counts(p_second_step_since timestamptz, p_signed_out_at timestamptz)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
begin
  return not app.sign_in_owed(p_second_step_since)
     -- A token that does not say when it signed in is from before the reset.
     and (p_signed_out_at is null or coalesce(app.signed_in_at() >= p_signed_out_at, false));
end;
$$;
comment on function app.session_counts(timestamptz, timestamptz) is
  'v7.5: whether the caller''s session counts as the member''s, given their own second_step_since and '
  'signed_out_at: it owes no code, and no reset has ended it. Asked by app.current_member() and '
  'app.has_permission(), only when one of the two is set.';
revoke all on function app.session_counts(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function app.session_counts(timestamptz, timestamptz) to service_role;

create or replace function app.current_member()
returns setof public.members
language plpgsql
stable security definer rows 1
set search_path = ''
as $fn$
#variable_conflict use_column
begin
  return query select m.* from public.members m
  where m.id = auth.uid() and m.status = 'active' and m.engagement = 'permanent'
    and (m.second_step_since is null and m.signed_out_at is null
         or app.session_counts(m.second_step_since, m.signed_out_at));
end;
$fn$;

create or replace function app.has_permission(key text)
returns boolean
language plpgsql
stable strict security definer
set search_path = ''
as $fn$
#variable_conflict use_column
declare
  v_second_step_since timestamptz;
  v_signed_out_at timestamptz;
begin
  select m.second_step_since, m.signed_out_at into v_second_step_since, v_signed_out_at
  from public.members m
  join public.role_permissions rp on rp.role = m.role
  where m.id = auth.uid() and m.status = 'active' and m.engagement = 'permanent'
    and rp.permission = key;
  if not found then
    return false;
  end if;
  -- Asked here and not in the row's condition: a condition that names a function costs every call its look-up.
  if v_second_step_since is null and v_signed_out_at is null then
    return true;
  end if;
  return app.session_counts(v_second_step_since, v_signed_out_at);
end;
$fn$;
