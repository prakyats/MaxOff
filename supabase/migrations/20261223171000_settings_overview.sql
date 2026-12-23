-- The calm Settings (owner-approved pictures, 23 Dec 2026; DATA-MODEL §6 "The calm Settings' reads"): the line
-- under each name says what is set now, and the emails the daily limit held back are said in Settings →
-- Notifications, no longer on the Owner's Today ("Move it to Settings").
--
-- Two reads. No table, column, policy or row changes (expand-only); emails_held_today() (20261007033248) stays for
-- the app version that still asks it while this one is released.
--
-- 1. public.emails_held_back(): emails_held_today() for two days in one answer, today and yesterday (IST).
-- 2. public.settings_overview(): the Settings page's ten lines in one round trip.

-- 1. Emails held back, today and yesterday ----------------------------------------------------------------
create function public.emails_held_back()
returns table (yesterday boolean, cap text, held integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me public.members;
  v_today timestamptz := app.ist_day_start(app.today_ist());
begin
  select m.* into v_me from app.current_member() m;
  if v_me.id is null then
    perform app.fail('UNAUTHENTICATED', 'Sign in again.');
  end if;
  if not app.has_permission('notifications.reachability') then
    perform app.fail('FORBIDDEN', 'Only the Owner and Admins have this page.');
  end if;
  -- An Admin's page asks before it knows whose it is: they get nothing, and it is no refusal.
  if not app.has_permission('settings.manage') then
    return;
  end if;

  return query
    select d.created_at < v_today, d.last_error, count(*)::integer
    from public.notification_deliveries d
    join public.notifications n on n.id = d.notification_id
    where n.org_id = v_me.org_id and d.channel = 'email' and d.state = 'skipped_cap'
      and d.last_error in ('org_cap', 'member_cap')
      and d.created_at >= app.ist_day_start(app.today_ist() - 1)
      and d.created_at < app.ist_day_start(app.today_ist() + 1)
    group by 1, 2
    order by 1, 2;
end;
$$;
comment on function public.emails_held_back() is
  'settings.manage (the Owner): today''s and yesterday''s (IST) emails the daily limit held back, by the limit that '
  'held them: org_cap (email_daily_cap_org, the email plan''s daily limit) or member_cap (email_daily_cap_per_member). '
  'Counts only. No row for an Admin, whose Notifications page asks too; Crew FORBIDDEN.';
revoke all on function public.emails_held_back() from public, anon;
grant execute on function public.emails_held_back() to authenticated, service_role;

-- 2. What each line of the Settings page says -----------------------------------------------------------------
create function public.settings_overview()
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_settings boolean := app.has_permission('settings.manage');
  v_lists boolean := app.has_permission('lists.manage');
  v_templates boolean := app.has_permission('templates.manage');
  v_expenses boolean := app.has_permission('expenses.decide');
  v_reach boolean := app.has_permission('notifications.reachability');
  v_drive boolean := app.has_permission('drive.manage');
  v_out jsonb := '{}'::jsonb;
begin
  if not exists (select 1 from app.current_member()) then
    perform app.fail('UNAUTHENTICATED', 'Sign in again.');
  end if;
  if not (v_settings or v_lists or v_templates or v_expenses or v_reach or v_drive) then
    perform app.fail('FORBIDDEN', 'Only the Owner and Admins have Settings.');
  end if;

  if v_reach then
    v_out := v_out || jsonb_build_object('unreachable',
      (select count(*) from public.reachability_overview() r where r.state <> 'ok'));
  end if;

  if v_lists then
    v_out := v_out || jsonb_build_object(
      'job_titles', (select count(*) from public.list_items i where i.list_key = 'job_title' and i.archived_at is null),
      'fields', (select coalesce(jsonb_object_agg(f.entity, f.fields), '{}'::jsonb)
                 from (select d.entity, count(*) as fields from public.field_definitions d
                       where d.archived_at is null group by d.entity) f),
      'stage_presets', (select count(*) from public.stage_presets p where p.archived_at is null and p.deleted_at is null));
  end if;

  if v_templates then
    v_out := v_out || jsonb_build_object('templates',
      (select count(*) from public.task_templates t where t.archived_at is null and t.deleted_at is null)
      + (select count(*) from public.project_templates t where t.archived_at is null and t.deleted_at is null)
      + (select count(*) from public.deliverable_templates t where t.archived_at is null and t.deleted_at is null));
  end if;

  if v_expenses then
    v_out := v_out || coalesce((select jsonb_build_object('receipt_above', s.expense_receipt_above, 'pay_day', s.expense_pay_day)
                                from public.org_settings s), '{}'::jsonb);
  end if;

  if v_drive then
    v_out := v_out || jsonb_build_object('drive', public.drive_status());
  end if;

  if v_settings then
    v_out := v_out
      || coalesce((select jsonb_build_object(
            'weekly_off_days', to_jsonb(s.weekly_off_days),
            'working_hours_on', s.working_hours_on,
            'work_start_time', s.work_start_time,
            'work_end_time', s.work_end_time,
            'late_grace_minutes', s.late_grace_minutes) from public.org_settings s), '{}'::jsonb)
      || jsonb_build_object(
           'company', (select o.name from public.organizations o),
           'next_holiday', (select jsonb_build_object('date', h.date, 'name', h.name) from public.holidays h
                            where h.date >= app.today_ist() order by h.date limit 1),
           'task_types', (select count(*) from public.task_types t where t.archived_at is null),
           'emails_held_today', (select coalesce(sum(e.held), 0) from public.emails_held_back() e where not e.yesterday));
  end if;

  return v_out;
end;
$$;
comment on function public.settings_overview() is
  'What each line of the Settings page says is set now, in one round trip. Security invoker: each table''s policy '
  'decides every row it counts. A key is there only for a caller who may open that section (settings.manage, '
  'lists.manage, templates.manage, expenses.decide, notifications.reachability, drive.manage); a caller with none is '
  'FORBIDDEN. Counts and settings only: no person, no client, no token.';
revoke all on function public.settings_overview() from public, anon, service_role;
grant execute on function public.settings_overview() to authenticated;
