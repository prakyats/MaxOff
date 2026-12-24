-- v7.5: two-step sign-in, **off by default** behind one switch of the Owner's (owner 22 Dec 2026). While it is
-- on it is a must for the Owner and each Admin's own choice; Crew are not offered it (owner 26 Nov and 23 Dec
-- 2026; ADR-0019; WORKFLOWS §1c). The code is Supabase Auth's (an authenticator app, auth.mfa_factors). Who is
-- asked for it is one rule, app.sign_in_owed(), which the next migration puts into the helpers every table's
-- policy stands on, so a screen and the database can never disagree:
--   members.second_step_since is null: this person is not asked, which is everybody while it is off. Set, on the
--   Owner's row and on the row of every Admin who chose it: since when they are. A sign-in of theirs made from
--   then on owes the code until it is entered; one that was open already carries on, and is asked at its next.
-- It is kept on the rows of those it covers because every check already reads the caller's own row, so asking
-- costs no read more, on or off.
--
-- 1. members.second_step_since, and members.signed_out_at: a person signed out everywhere, at once (a reset).
--    No API grant to change either, and nobody is added with one. An Admin made Crew leaves theirs behind.
-- 2. app.signed_in_at(method), app.sign_in_owed(since).
-- 3. public.sign_in_status(): what a sign-in is, for the sign-in page and a session that reads nothing.
-- 4. public.two_step_set_up(members), two_step_offered(members): two fields of a member's row, for the Owner and
--    for an Admin's own.
-- 5. public.second_step_switch(on): the Owner turns it on or off, with a code entered just now.
-- 6. public.second_step_choose(on): an Admin, for themselves, while it is on; a code entered just now too.
-- 7. public.second_step_reset(member): the Owner, for somebody who lost their phone.
-- 8. app.second_step_recover(): the Owner's own lost phone, from the Supabase dashboard
--    (docs/runbooks/two-step-sign-in.md).
--
-- Expand-only: two new columns (null), new functions and one trigger that keeps them empty for whoever is new.
-- The running Worker reads and calls none of them. pgTAP 207, 208 and 210.

-- 1. The switch --------------------------------------------------------------------------------------
alter table public.members
  add column second_step_since timestamptz,
  add column signed_out_at timestamptz;
comment on column public.members.second_step_since is
  'v7.5: two-step sign-in (ADR-0019): since when this person''s sign-ins need the code. Null: they do not, which is '
  'the default, and always for Crew. On the Owner''s row it is also the switch: an Admin''s is set only while it is, '
  'by their own choice (second_step_choose) or when the switch is turned back on and they still have a code set up. '
  'Written only by second_step_switch(), second_step_choose(), second_step_reset(), app.second_step_recover() and '
  'app.members_second_step().';
comment on column public.members.signed_out_at is
  'v7.5: every session of theirs that signed in before this is over (app.current_member() answers nobody for it). '
  'Null for everybody until a reset. Written only by second_step_reset() and app.second_step_recover(), to the '
  'second, as a token says when it signed in.';

create function app.second_step_app_gone(p_member public.members)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_had boolean;
begin
  with gone as (delete from auth.mfa_factors f where f.user_id = p_member.id returning f.status)
  select coalesce(bool_or(g.status = 'verified'), false) into v_had from gone g;
  if v_had then
    insert into public.activity_log (org_id, actor_id, entity, entity_id, action, diff)
    values (p_member.org_id, auth.uid(), 'members', p_member.id, 'second_step_off', jsonb_build_object(
      'old', jsonb_build_object('second_step_since', p_member.second_step_since),
      'new', jsonb_build_object('second_step_since', null)));
  end if;
end;
$$;
comment on function app.second_step_app_gone(public.members) is
  'v7.5: whoever is no longer asked for a code at sign-in is not asked for one anywhere: Auth wants it of whoever '
  'has an authenticator app before a new password, so the app goes. No session does. With a line in their history '
  '(second_step_off) when there was one.';
revoke all on function app.second_step_app_gone(public.members) from public, anon, authenticated;
grant execute on function app.second_step_app_gone(public.members) to service_role;

create function app.members_second_step()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.signed_out_at := null;
    new.second_step_since := null;
    return new;
  end if;
  if new.role = old.role then
    return new;
  end if;
  new.second_step_since := null;
  if old.role = 'admin' then
    -- Crew are never asked for a code.
    perform app.second_step_app_gone(old);
  end if;
  return new;
end;
$$;
comment on function app.members_second_step() is
  'v7.5: BEFORE INSERT OR UPDATE OF role on members. Nobody is added with two-step sign-in on or as signed out, and '
  'a new Admin starts without it: it is their own choice. An Admin made Crew loses it, their authenticator app too, '
  'with a line in their history (second_step_off); their sessions stay.';
revoke all on function app.members_second_step() from public, anon, authenticated;
grant execute on function app.members_second_step() to service_role;
create trigger members_second_step before insert or update of role on public.members
  for each row execute function app.members_second_step();

-- 2. The rule ----------------------------------------------------------------------------------------
create function app.signed_in_at(p_method text default null)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $$
declare
  -- The token's `amr` claim: how and when its session signed in, in whole seconds. A refreshed token keeps it.
  v_amr jsonb := auth.jwt() -> 'amr';
begin
  if jsonb_typeof(v_amr) is distinct from 'array' then
    return null;
  end if;
  return (select to_timestamp(max((m ->> 'timestamp')::double precision))
          from jsonb_array_elements(v_amr) m
          where p_method is null or m ->> 'method' = p_method);
end;
$$;
comment on function app.signed_in_at(text) is
  'v7.5: when the caller''s session signed in (its token''s amr claim), or with a method (totp: the '
  'authenticator code) when it last did that. Null when the token does not say.';
revoke all on function app.signed_in_at(text) from public, anon, authenticated;
grant execute on function app.signed_in_at(text) to service_role;

create function app.sign_in_owed(p_since timestamptz)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_since is null or auth.jwt() ->> 'aal' = 'aal2' then
    return false;
  end if;
  -- A token that does not say when it signed in is asked: the code is always a way in.
  return coalesce(app.signed_in_at() >= p_since, true);
end;
$$;
comment on function app.sign_in_owed(timestamptz) is
  'v7.5: the one rule of two-step sign-in, for the caller''s session, given their own members.second_step_since: '
  'the switch is on for them, they signed in since, and the session has not passed the code (aal2). False while the '
  'switch is off.';
revoke all on function app.sign_in_owed(timestamptz) from public, anon, authenticated;
grant execute on function app.sign_in_owed(timestamptz) to service_role;

-- 3. What a sign-in is -------------------------------------------------------------------------------------
create function public.sign_in_status()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'status', case
      when m.status <> 'active' then m.status::text
      -- A reset ends every session; Auth, at each code, a person's others that never had one.
      when m.signed_out_at is not null and coalesce(app.signed_in_at() < m.signed_out_at, true) then 'ended'
      when auth.jwt() ->> 'session_id' is not null
           and not exists (select 1 from auth.sessions x where x.id = (auth.jwt() ->> 'session_id')::uuid) then 'ended'
      when app.sign_in_owed(m.second_step_since) then 'owed'
      else 'active' end,
    'role', m.role,
    'code', exists (select 1 from auth.mfa_factors f
                    where f.user_id = m.id and f.factor_type = 'totp' and f.status = 'verified'))
  from public.members m
  where m.id = auth.uid();
$$;
comment on function public.sign_in_status() is
  'v7.5: the caller''s own sign-in. status: their member status, or for an active member ''ended'' (this '
  'session is over) or ''owed'' (the Owner, or an Admin who has it on, still owes the code, app.sign_in_owed: it '
  'reads nothing else). role. code: whether an authenticator app is set up. Null without a member row. Asked at '
  'sign-in, by /second-step, by a set-password link, and for a session whose own row does not come back.';
revoke all on function public.sign_in_status() from public, anon;
grant execute on function public.sign_in_status() to authenticated, service_role;

-- 4. Two fields of a member's row -----------------------------------------------------------------------------
create function public.two_step_set_up(public.members)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case when app.is_owner() then
    exists (select 1 from auth.mfa_factors f
            where f.user_id = $1.id and f.factor_type = 'totp' and f.status = 'verified') end;
$$;
comment on function public.two_step_set_up(public.members) is
  'v7.5: whether this person has an authenticator app set up, as a field of a members row: the Owner''s only '
  '(null for anybody else), for "Reset two-step sign-in" on their page.';
revoke all on function public.two_step_set_up(public.members) from public, anon;
grant execute on function public.two_step_set_up(public.members) to authenticated, service_role;

create function public.two_step_offered(public.members)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from app.current_member() me
    join public.members o on o.org_id = me.org_id and o.role = 'owner' and o.second_step_since is not null
    where me.id = $1.id and me.role = 'admin');
$$;
comment on function public.two_step_offered(public.members) is
  'v7.5: whether an Admin may turn two-step sign-in on for themselves (the Owner has it on), as a field of their own '
  'members row. False on anybody else''s, and for anybody else.';
revoke all on function public.two_step_offered(public.members) from public, anon;
grant execute on function public.two_step_offered(public.members) to authenticated, service_role;

-- 5. The Owner's switch ---------------------------------------------------------------------------------
create function public.second_step_switch(p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.members;
  -- To the second, as a token says when it signed in.
  v_since timestamptz := case when p_on then date_trunc('second', now()) end;
begin
  select * into v_me from app.current_member();
  if v_me.id is null then
    perform app.fail('UNAUTHENTICATED', 'Your account is not active.');
  end if;
  if v_me.role <> 'owner' or not app.has_permission('settings.manage') then
    perform app.fail('FORBIDDEN', 'Only the Owner turns two-step sign-in on or off.');
  end if;
  if p_on is null then
    perform app.fail('VALIDATION', 'Turn it on, or off.');
  end if;
  -- A code entered in this session just now: on, so the Owner can pass what they are asked from then on; off, so
  -- a screen left open never undoes it.
  if coalesce(auth.jwt() ->> 'aal', '') <> 'aal2'
     or coalesce(app.signed_in_at('totp') < now() - interval '10 minutes', true) then
    perform app.fail('FORBIDDEN', 'Enter the code from your authenticator app first.');
  end if;
  -- The Owner's row first, as second_step_choose() takes it: an Admin who is choosing right now is done before the
  -- next statement looks.
  select * into v_me from public.members m where m.id = v_me.id for no key update;
  -- The same value again changes nothing: turned on twice, the first time stands.
  if (v_me.second_step_since is not null) = p_on then
    return;
  end if;
  perform set_config('app.audit_override', jsonb_build_object(
    'action', case when p_on then 'second_step_on' else 'second_step_off' end)::text, true);
  update public.members m set second_step_since = v_since where m.id = v_me.id;
  -- Off, for every Admin too; back on, for those who chose it before: whoever has a code set up still.
  update public.members m set second_step_since = v_since
  where m.org_id = v_me.org_id and m.role = 'admin'
    and (not p_on or exists (select 1 from auth.mfa_factors f
                             where f.user_id = m.id and f.factor_type = 'totp' and f.status = 'verified'));
end;
$$;
comment on function public.second_step_switch(boolean) is
  'v7.5: two-step sign-in on or off (members.second_step_since): a must for the Owner while it is on, and each '
  'Admin''s own choice. The Owner only, from a session that entered a code in the last 10 minutes (FORBIDDEN '
  'otherwise). Off, nobody is asked, and everybody keeps the authenticator they set up; back on, whoever has one is '
  'asked again. The same value again changes nothing. History members / second_step_on, second_step_off, on the '
  'Owner''s row.';
revoke all on function public.second_step_switch(boolean) from public, anon;
grant execute on function public.second_step_switch(boolean) to authenticated, service_role;

-- 6. An Admin's own choice --------------------------------------------------------------------------------------
create function public.second_step_choose(p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.members;
  v_offered timestamptz;
begin
  select * into v_me from app.current_member();
  if v_me.id is null then
    perform app.fail('UNAUTHENTICATED', 'Your account is not active.');
  end if;
  if v_me.role <> 'admin' then
    perform app.fail('FORBIDDEN', 'Each Admin chooses this for themselves. The Owner''s switch is in Settings.');
  end if;
  if p_on is null then
    perform app.fail('VALIDATION', 'Turn it on, or off.');
  end if;
  if coalesce(auth.jwt() ->> 'aal', '') <> 'aal2'
     or coalesce(app.signed_in_at('totp') < now() - interval '10 minutes', true) then
    perform app.fail('FORBIDDEN', 'Enter the code from your authenticator app first.');
  end if;
  -- The Owner's row, then their own: neither the switch nor their role changes until this is done.
  select o.second_step_since into v_offered
  from public.members o where o.org_id = v_me.org_id and o.role = 'owner' for share;
  select * into v_me from public.members m where m.id = v_me.id for no key update;
  if v_me.role <> 'admin' then
    perform app.fail('FORBIDDEN', 'Each Admin chooses this for themselves. The Owner''s switch is in Settings.');
  end if;
  if p_on and v_offered is null then
    perform app.fail('INVALID_STATE', 'Two-step sign-in is off. The Owner turns it on in Settings.');
  end if;
  if p_on and not exists (select 1 from auth.mfa_factors f
                          where f.user_id = v_me.id and f.factor_type = 'totp' and f.status = 'verified') then
    perform app.fail('INVALID_STATE', 'Set up your authenticator app first.');
  end if;
  if v_me.second_step_since is null and not p_on then
    -- The Owner turned it off for everybody while this Admin's screen still said On, and they kept their app: it
    -- goes, so theirs stays off when the Owner turns it on again.
    perform app.second_step_app_gone(v_me);
    return;
  end if;
  -- Turned on twice, the first time stands.
  if v_me.second_step_since is not null and p_on then
    return;
  end if;
  if not p_on then
    -- With the app, or a new password would still take its code. No session ends.
    delete from auth.mfa_factors where user_id = v_me.id;
  end if;
  perform set_config('app.audit_override', jsonb_build_object(
    'action', case when p_on then 'second_step_on' else 'second_step_off' end)::text, true);
  update public.members m set second_step_since = case when p_on then date_trunc('second', now()) end
  where m.id = v_me.id;
end;
$$;
comment on function public.second_step_choose(boolean) is
  'v7.5: an Admin turns two-step sign-in on or off for themselves, from a session that entered a code in the last 10 '
  'minutes (FORBIDDEN otherwise). On only while the Owner has it on and with an authenticator app set up '
  '(INVALID_STATE); off removes that app, also one they kept while the Owner has it off. No session ends either way. '
  'The same value again changes nothing. History members / second_step_on, second_step_off, on their own row.';
revoke all on function public.second_step_choose(boolean) from public, anon;
grant execute on function public.second_step_choose(boolean) to authenticated, service_role;

-- 7. Somebody's lost phone --------------------------------------------------------------------------------
create function public.second_step_reset(p_member_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_target public.members;
begin
  select r.org_id into v_org from app.require_team_manager() r;
  -- The Owner's row first, as second_step_switch() takes it: turned on at the same moment, one of the two is done
  -- before the other looks at who has an app.
  perform 1 from public.members o where o.org_id = v_org and o.role = 'owner' for share;
  select m.* into v_target from public.members m where m.id = p_member_id and m.org_id = v_org for no key update;
  if v_target.id is null then
    perform app.fail('NOT_FOUND', 'This person is not on the team.');
  end if;
  -- The Owner's own is never reset from here: a screen left open would undo the code (docs/runbooks).
  if v_target.role = 'owner' then
    perform app.fail('FORBIDDEN', 'Your own two-step sign-in is not reset here.');
  end if;
  if not exists (select 1 from auth.mfa_factors f
                 where f.user_id = v_target.id and f.factor_type = 'totp' and f.status = 'verified') then
    perform app.fail('INVALID_STATE', 'They have no authenticator app set up, so there is nothing to reset.');
  end if;
  delete from auth.mfa_factors where user_id = v_target.id;
  -- The lost phone may still be signed in, so every session ends, as when a person is deactivated.
  delete from auth.refresh_tokens where user_id = v_target.id::text;
  delete from auth.sessions where user_id = v_target.id;
  -- Its alerts end with its session (ADR-0009); a device they still have starts them again at the next sign-in.
  update public.push_subscriptions s set disabled_at = now(), disabled_reason = 'signed_out'
  where s.member_id = v_target.id and s.disabled_at is null;
  perform set_config('app.audit_override', jsonb_build_object('action', 'second_step_reset')::text, true);
  -- Their choice goes with the app: the password alone signs them in, until they turn it on again.
  update public.members set second_step_since = null, signed_out_at = date_trunc('second', now()) where id = v_target.id;
end;
$$;
comment on function public.second_step_reset(uuid) is
  'v7.5: the Owner removes somebody''s authenticator app (a lost phone) and signs them out everywhere, their devices'' '
  'alerts too. Their password alone signs them in until they turn two-step sign-in on again. Never the Owner''s own (FORBIDDEN). '
  'INVALID_STATE when none is set up. History members / second_step_reset.';
revoke all on function public.second_step_reset(uuid) from public, anon;
grant execute on function public.second_step_reset(uuid) to authenticated, service_role;

-- 8. The Owner's own lost phone ----------------------------------------------------------------------------
create function app.second_step_recover()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner record;
begin
  for v_owner in
    select m.id, m.org_id from public.members m where m.role = 'owner' and m.status = 'active' for no key update
  loop
    delete from auth.mfa_factors where user_id = v_owner.id;
    delete from auth.refresh_tokens where user_id = v_owner.id::text;
    delete from auth.sessions where user_id = v_owner.id;
    update public.push_subscriptions s set disabled_at = now(), disabled_reason = 'signed_out'
    where s.member_id = v_owner.id and s.disabled_at is null;
    perform set_config('app.audit_override', jsonb_build_object('action', 'second_step_recovered')::text, true);
    update public.members set second_step_since = null, signed_out_at = date_trunc('second', now())
    where id = v_owner.id;
    update public.members m set second_step_since = null
    where m.org_id = v_owner.org_id and m.role = 'admin' and m.second_step_since is not null;
  end loop;
  return 'Two-step sign-in is off, and you are signed out everywhere. Choose a new password with "Forgot your password?", '
    'then turn it on again in Settings.';
end;
$$;
comment on function app.second_step_recover() is
  'v7.5: the Owner''s phone and the key kept with it are both gone (docs/runbooks/two-step-sign-in.md): run from '
  'the Supabase dashboard''s SQL editor, it turns two-step sign-in off, removes the Owner''s authenticator app and '
  'signs the Owner out everywhere, alerts on their devices too. Never the API role. History members / second_step_recovered.';
revoke all on function app.second_step_recover() from public, anon, authenticated;
grant execute on function app.second_step_recover() to service_role;
