-- v7.5: Settings' line for Sign-in says what is set now, as its other lines do ("Two-step sign-in is off").
--
-- public.settings_overview() from 20261223171000_settings_overview, the same but for one key more, for the Owner
-- alone: two_step, whether two-step sign-in is on. Same signature, attributes and grants; the released app reads the
-- keys it knows. No table or data touched. Expand-only, append-only. pgTAP 207 and 236.

create or replace function public.settings_overview()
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
           'emails_held_today', (select coalesce(sum(e.held), 0) from public.emails_held_back() e where not e.yesterday),
           -- v7.5: the switch is the Owner's own row, which they read as themselves (ADR-0019).
           'two_step', exists (select 1 from public.members m where m.id = auth.uid() and m.second_step_since is not null));
  end if;

  return v_out;
end;
$$;
