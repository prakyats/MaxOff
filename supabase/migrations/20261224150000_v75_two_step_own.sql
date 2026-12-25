-- v7.5: two-step sign-in is each person's own, linked to nobody else's (owner 2026-12-24: "Everyone should be able to
-- turn it off, on or off … it should be specific to them", Crew too; ADR-0019). It replaces the Owner's switch for the
-- whole team, the Admins' choice only while it is on, and "never for Crew".
--
-- The rule does not change: app.sign_in_owed() asks the caller's own row, in app.current_member() and
-- app.has_permission(), as before. No policy, grant, column or table is touched, and no check reads more.
--
-- 1. public.second_step_choose(on): every member, for themselves, whatever anybody else has.
-- 2. public.second_step_switch(on): the Owner's old switch. It is the Owner's own choice now, for the version that
--    still calls it (a release on its way out, or gone back to).
-- 3. public.two_step_offered(members): yes, on one's own row, for the same version.
-- 4. app.members_second_step(): a new role takes nothing away.
-- 5. app.second_step_recover(): the Owner's own lost phone touches the Owner alone.
-- 6. app.second_step_all_off(): new, for the day a version without the code's screen has to come back.
--
-- Expand-only: the same signatures and grants, one function more. Nobody has it on yet where it is live. pgTAP 207, 208 and 210.

-- 1. Their own choice --------------------------------------------------------------------------------------
create or replace function public.second_step_choose(p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.members;
begin
  select * into v_me from app.current_member();
  if v_me.id is null then
    perform app.fail('UNAUTHENTICATED', 'Your account is not active.');
  end if;
  if p_on is null then
    perform app.fail('VALIDATION', 'Turn it on, or off.');
  end if;
  -- A code entered in this session just now: on, so they can pass what they are asked from then on; off, so a screen
  -- left open never undoes it.
  if coalesce(auth.jwt() ->> 'aal', '') <> 'aal2'
     or coalesce(app.signed_in_at('totp') < now() - interval '10 minutes', true) then
    perform app.fail('FORBIDDEN', 'Enter the code from your authenticator app first.');
  end if;
  -- Their row: a reset, or the same choice in another tab, is done before the next statement looks.
  select * into v_me from public.members m where m.id = v_me.id for no key update;
  if p_on and not exists (select 1 from auth.mfa_factors f
                          where f.user_id = v_me.id and f.factor_type = 'totp' and f.status = 'verified') then
    perform app.fail('INVALID_STATE', 'Set up your authenticator app first.');
  end if;
  if v_me.second_step_since is null and not p_on then
    -- An app set up and never turned on: it goes, or a new password would still take its code.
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
  -- To the second, as a token says when it signed in.
  update public.members m set second_step_since = case when p_on then date_trunc('second', now()) end
  where m.id = v_me.id;
end;
$$;
comment on function public.second_step_choose(boolean) is
  'v7.5: every member turns two-step sign-in on or off for themselves, and for nobody else (owner 24 Dec 2026), from '
  'a session that entered a code in the last 10 minutes (FORBIDDEN otherwise). On only with an authenticator app set '
  'up (INVALID_STATE); off removes that app. No session ends either way. The same value again changes nothing. '
  'History members / second_step_on, second_step_off, on their own row.';

-- 2. The Owner's old switch ------------------------------------------------------------------------------------
create or replace function public.second_step_switch(p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from app.current_member()) then
    perform app.fail('UNAUTHENTICATED', 'Your account is not active.');
  end if;
  if not app.has_permission('settings.manage') then
    perform app.fail('FORBIDDEN', 'Turn two-step sign-in on or off for yourself, in Me.');
  end if;
  perform public.second_step_choose(p_on);
end;
$$;
comment on function public.second_step_switch(boolean) is
  'v7.5: not called by the app since 24 Dec 2026, when two-step sign-in became each person''s own. For the version '
  'that still does, it is the Owner''s own second_step_choose() and touches nobody else''s.';

-- 3. For the same version -----------------------------------------------------------------------------------
create or replace function public.two_step_offered(public.members)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from app.current_member() me where me.id = $1.id);
$$;
comment on function public.two_step_offered(public.members) is
  'v7.5: not read by the app since 24 Dec 2026: every member may turn two-step sign-in on for themselves. True on '
  'one''s own members row, false on anybody else''s.';

-- 4. A new role ------------------------------------------------------------------------------------------------
create or replace function app.members_second_step()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.signed_out_at := null;
    new.second_step_since := null;
  end if;
  return new;
end;
$$;
comment on function app.members_second_step() is
  'v7.5: BEFORE INSERT OR UPDATE OF role on members. Nobody is added with two-step sign-in on or as signed out. A new '
  'role changes nothing: it is their own, whatever they do in the studio.';

-- 5. The Owner's own lost phone ----------------------------------------------------------------------------
create or replace function app.second_step_recover()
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
  end loop;
  return 'Your two-step sign-in is off, and you are signed out everywhere. Choose a new password with "Forgot your '
    'password?", then turn it on again in Me.';
end;
$$;
comment on function app.second_step_recover() is
  'v7.5: the Owner''s phone and the key kept with it are both gone (docs/runbooks/two-step-sign-in.md): run from '
  'the Supabase dashboard''s SQL editor, it turns the Owner''s own two-step sign-in off, removes their authenticator '
  'app and signs them out everywhere, alerts on their devices too. Nobody else''s is touched. Never the API role. '
  'History members / second_step_recovered.';

-- 6. Before going back to a version without the code's screen ----------------------------------------------------
create function app.second_step_all_off()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member public.members;
  v_count integer := 0;
begin
  for v_member in
    select m.* from public.members m
    where m.second_step_since is not null or exists (select 1 from auth.mfa_factors f where f.user_id = m.id)
    -- The Owner's first, as a reset takes it, so the two wait for each other and never deadlock.
    order by (m.role = 'owner') desc, m.id for no key update
  loop
    -- A set-up that was never finished goes too, and is not counted.
    if v_member.second_step_since is not null
       or exists (select 1 from auth.mfa_factors f where f.user_id = v_member.id and f.status = 'verified') then
      v_count := v_count + 1;
    end if;
    -- With the app, or a new password would still take its code. No session ends.
    if v_member.second_step_since is null then
      perform app.second_step_app_gone(v_member);
    else
      delete from auth.mfa_factors where user_id = v_member.id;
      perform set_config('app.audit_override', jsonb_build_object('action', 'second_step_off')::text, true);
      update public.members set second_step_since = null where id = v_member.id;
    end if;
  end loop;
  return format('Two-step sign-in is off for everybody (%s had it, or had set an app up). Nobody is signed out.', v_count);
end;
$$;
comment on function app.second_step_all_off() is
  'v7.5: before going back to a version without the code''s screen (docs/runbooks/incident.md): run from the '
  'Supabase dashboard''s SQL editor, it turns two-step sign-in off for everybody and removes their authenticator apps. No '
  'session ends. Safe to run again. Never the API role. History members / second_step_off, by nobody, for each who had one.';
revoke all on function app.second_step_all_off() from public, anon, authenticated;
grant execute on function app.second_step_all_off() to service_role;

-- 7. What the column and the rule mean now ------------------------------------------------------------------------------
comment on column public.members.second_step_since is
  'v7.5: two-step sign-in (ADR-0019): since when this person''s sign-ins need the code. Null: they do not, which is '
  'the default. Their own choice, for every role (owner 24 Dec 2026). Written only by second_step_choose(), '
  'second_step_reset(), app.second_step_recover(), app.second_step_all_off() and app.members_second_step().';

comment on function app.sign_in_owed(timestamptz) is
  'v7.5: the one rule of two-step sign-in, for the caller''s session, given their own members.second_step_since: '
  'theirs is on, they signed in since, and the session has not passed the code (aal2). False while theirs is off.';
comment on function public.sign_in_status() is
  'v7.5: the caller''s own sign-in. status: their member status, or for an active member ''ended'' (this '
  'session is over) or ''owed'' (they have two-step sign-in on and still owe the code, app.sign_in_owed: it '
  'reads nothing else). role. code: whether an authenticator app is set up. Null without a member row. Asked at '
  'sign-in, by /second-step, by a set-password link, and for a session whose own row does not come back.';
