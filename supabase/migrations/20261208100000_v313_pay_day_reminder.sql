-- v3.13 pay-day reminder (owner 8 Dec 2026, via the advisor; expand-only):
--   * org_settings.expense_pay_day smallint not null default 1 (check 1..28): Settings -> Expenses,
--     "Pay day: day of the month". In the API UPDATE grant, so settings.manage (the Owner) edits it
--     through the existing org_settings_update policy, like the receipt amount; audited by the
--     existing audit_row_change trigger.
--   * notification kind expense_pay_day: in-app and push, never email; the Owner only; never an amount
--     (invariant 2): "Pay day: 2 people to reimburse · 3 claims from earlier months".
--   * app.expense_pay_day_due(org, month): the month's pay day, moved to the next working day when it
--     falls on a weekly off day or a holiday (the organisation's own rules, read explicitly: the job has
--     no member in scope for app.is_working_day).
--   * app.expense_pay_day_reminder(now): from the due day on, when approved claims wait to be paid, ONE
--     notification to the organisation's active Owner, at most once per month (the notification's own
--     payload month is the record); a missed day catches up within the month (advisor 8 Dec). Nothing
--     when nothing is unpaid; Admins and Crew never.
--   * pg_cron expense_pay_day at 08:00 IST (02:30 UTC), every day.

alter table public.org_settings
  add column expense_pay_day smallint not null default 1 check (expense_pay_day between 1 and 28);
grant update (expense_pay_day) on public.org_settings to authenticated;
comment on column public.org_settings.expense_pay_day is
  'v3.13: the day of the month the Owner reimburses approved expense claims (1-28, default 1). The '
  'expense_pay_day job reminds the Owner at 08:00 IST that day, or on the next working day.';

insert into public.notification_kinds (kind, actionable, always_email, in_app, description) values
  ('expense_pay_day', false, false, true,
   'Pay day: approved expense claims wait to be paid (the Owner, once a month; never an amount)')
on conflict (kind) do nothing;

create or replace function app.expense_pay_day_due(p_org uuid, p_month date)
returns date
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_day smallint;
  v_due date;
  v_off smallint[];
begin
  select s.expense_pay_day, s.weekly_off_days into v_day, v_off
  from public.org_settings s where s.org_id = p_org;
  if v_day is null then
    return null;
  end if;
  v_due := date_trunc('month', p_month)::date + (v_day - 1);
  -- The next working day: no weekly off day, no holiday. Fourteen days is far more than any run of
  -- days off; a calendar with none in that span leaves the pay day where it is.
  for i in 0..13 loop
    if not (extract(dow from v_due + i)::smallint = any (coalesce(v_off, '{}'))
            or exists (select 1 from public.holidays h where h.org_id = p_org and h.date = v_due + i)) then
      return v_due + i;
    end if;
  end loop;
  return v_due;
end;
$$;
revoke all on function app.expense_pay_day_due(uuid, date) from public, anon, authenticated;
grant execute on function app.expense_pay_day_due(uuid, date) to service_role;
comment on function app.expense_pay_day_due(uuid, date) is
  'v3.13, service_role only: the month''s pay day (org_settings.expense_pay_day), moved to the next '
  'working day when it falls on a weekly off day or a holiday of that organisation.';

create or replace function app.expense_pay_day_reminder(p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := app.to_ist_date(p_now);
  v_this date := date_trunc('month', app.to_ist_date(p_now))::date;
  v_org record;
  v_month date;
  v_due date;
  v_prev date;
  v_owner uuid;
  v_people integer;
  v_earlier integer;
  v_key text;
  v_title text;
  v_count integer := 0;
begin
  for v_org in select s.org_id from public.org_settings s order by s.org_id loop
    -- One run at a time per organisation, so two runs cannot both send.
    perform pg_advisory_xact_lock(hashtext('expense_pay_day:' || v_org.org_id::text));
    v_owner := app.org_owner_id(v_org.org_id);
    if v_owner is null then
      continue;
    end if;
    -- This month's reminder from its due day on, catching up within the month (advisor 8 Dec: a run
    -- that was missed, claims approved after the day, or a pay day moved to a day already passed send
    -- at the next 08:00, once). Before this month's due day, last month's reminder when moving its pay
    -- day to a working day carried it into this month.
    v_due := app.expense_pay_day_due(v_org.org_id, v_this);
    v_prev := app.expense_pay_day_due(v_org.org_id, (v_this - interval '1 month')::date);
    v_month := null;
    if v_today >= v_due then
      v_month := v_this;
    elsif v_prev >= v_this and v_today >= v_prev then
      v_month := (v_this - interval '1 month')::date;
    end if;
    if v_month is null then
      continue;
    end if;
    v_key := to_char(v_month, 'YYYY-MM');
    -- At most once a month: the notification itself is the record.
    if exists (select 1 from public.notifications n
               where n.org_id = v_org.org_id and n.kind = 'expense_pay_day'
                 and n.payload ->> 'month' = v_key) then
      continue;
    end if;
    -- Approved, not yet paid: who is owed, and how many claims date from before this IST month.
    select count(distinct c.member_id), count(*) filter (where c.expense_date < v_this)
      into v_people, v_earlier
    from public.expense_claims c
    join public.members m on m.id = c.member_id
    where m.org_id = v_org.org_id and c.state = 'approved';
    if coalesce(v_people, 0) = 0 then
      continue;
    end if;
    v_title := format('Pay day: %s %s to reimburse', v_people,
                      case when v_people = 1 then 'person' else 'people' end);
    if v_earlier > 0 then
      v_title := v_title || format(' · %s %s from earlier months', v_earlier,
                                   case when v_earlier = 1 then 'claim' else 'claims' end);
    end if;
    begin
      v_count := v_count + app.notify(array[v_owner], 'expense_pay_day', v_title, null,
        '/reports/month#expenses-to-pay', null, null,
        jsonb_build_object('month', v_key, 'people', v_people, 'earlier', v_earlier), null);
    exception when others then
      raise warning 'expense_pay_day_reminder: organisation % skipped: %', v_org.org_id, sqlerrm;
    end;
  end loop;
  return v_count;
end;
$$;
revoke all on function app.expense_pay_day_reminder(timestamptz) from public, anon, authenticated;
grant execute on function app.expense_pay_day_reminder(timestamptz) to service_role;
comment on function app.expense_pay_day_reminder(timestamptz) is
  'v3.13, the 08:00 IST job (WORKFLOWS §8 expense_pay_day): from the pay day (app.expense_pay_day_due) '
  'on, catching up within the month, when approved claims wait to be paid, one expense_pay_day '
  'notification to the Owner, at most once a month (payload month). Counts only, never an amount.';

do $$
begin
  if exists (select 1 from cron.job where jobname = 'expense_pay_day') then
    perform cron.unschedule('expense_pay_day');
  end if;
  perform cron.schedule('expense_pay_day', '30 2 * * *', 'select app.expense_pay_day_reminder(now())');
end;
$$;
