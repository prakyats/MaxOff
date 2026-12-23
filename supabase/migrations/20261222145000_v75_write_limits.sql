-- v7.5: what may be written, checked where it is written (DATA-MODEL §0 "Limits on write"; the advisor's
-- numbers of 22 Dec 2026). The forms check the same things first and say so beside the field.
--
-- 1. Texts (app.write_texts): spaces at the two ends are taken off, as the forms do, and never inside a
--    text. No limit is lowered: a column with its own check keeps it. A reason or a note without one takes
--    5,000 characters (the forms stop at 1,000), a name in a list 200 (the forms at 120 or 200). A file's
--    name is never touched.
-- 2. Business dates (app.write_dates): from 2000-01-01 to 2100-01-01. "Check the year." No other rule: how
--    far ahead or back a date may be is each form's own. A custom field's date is not one of these (a
--    client's founding day can be older), and no report walks over one.
-- 3. Chat (app.write_comment_pace): one person sends at most 60 messages in 5 minutes on a task, and 1,000
--    in an IST day. The next waits, with its text still in the box.
--
-- Checked on write, by triggers that look only at what changed, never by a CHECK on the row: a row written
-- before this stays editable. month_snapshots keeps none (no trigger ever sees its amounts): only the
-- Owner's functions write it. Expand-only: three functions, their triggers, one index. pgTAP 202.

create function app.write_texts()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  -- What the forms' own trim() takes off, so both agree.
  c_ends constant text := E' \t\n\r\f\x0B'
    || U&'\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF';
  v_new jsonb := to_jsonb(new);
  v_old jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) end;
  v_set jsonb := '{}'::jsonb;
  v_value jsonb;
  v_clean jsonb;
  v_column text;
  v_most integer;
  v_longest integer;
  i integer;
begin
  -- The arguments go in pairs: a column, and the most characters it takes (0: its own check says).
  for i in 0 .. tg_nargs / 2 - 1 loop
    v_column := tg_argv[i * 2];
    v_most := tg_argv[i * 2 + 1]::integer;
    v_value := v_new -> v_column;
    continue when v_value is null or jsonb_typeof(v_value) = 'null' or v_value is not distinct from (v_old -> v_column);
    if jsonb_typeof(v_value) = 'array' then
      select coalesce(jsonb_agg(to_jsonb(btrim(e.one, c_ends)) order by e.at), '[]'::jsonb),
             max(length(btrim(e.one, c_ends)))
        into v_clean, v_longest
      from jsonb_array_elements_text(v_value) with ordinality e(one, at);
    else
      v_clean := to_jsonb(btrim(v_value #>> '{}', c_ends));
      v_longest := length(v_clean #>> '{}');
    end if;
    if v_most > 0 and v_longest > v_most then
      perform app.fail('VALIDATION', format('Keep it under %s characters.', v_most));
    end if;
    if v_clean is distinct from v_value then
      v_set := v_set || jsonb_build_object(v_column, v_clean);
    end if;
  end loop;
  if v_set <> '{}'::jsonb then
    new := jsonb_populate_record(new, v_set);
  end if;
  return new;
end;
$$;
revoke all on function app.write_texts() from public, anon, authenticated;
grant execute on function app.write_texts() to service_role;
comment on function app.write_texts() is
  'v7.5, trigger function: takes the spaces off both ends of the columns named in its arguments when they '
  'change, and refuses one longer than its number (0: the column''s own check decides). Pairs of column and '
  'number; a text[] column is checked entry by entry. Never on a file''s name.';

create function app.write_dates()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_new jsonb := to_jsonb(new);
  v_old jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) end;
  v_column text;
  v_text text;
  v_day date;
begin
  foreach v_column in array tg_argv loop
    v_text := v_new ->> v_column;
    continue when v_text is null or v_text is not distinct from (v_old ->> v_column);
    -- A moment counts by its IST day.
    v_day := case when position('T' in v_text) > 0 then app.to_ist_date(v_text::timestamptz) else v_text::date end;
    if v_day < date '2000-01-01' or v_day > date '2100-01-01' then
      perform app.fail('VALIDATION', 'Check the year.');
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function app.write_dates() from public, anon, authenticated;
grant execute on function app.write_dates() to service_role;
comment on function app.write_dates() is
  'v7.5, trigger function: MaxOff''s own business dates are from 2000-01-01 to 2100-01-01 ("Check the '
  'year."), checked when the column named in its arguments changes. Never a custom field''s date.';

create function app.write_comment_pace()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- A member's own message only: the server's (a seed, a job) has no caller.
  if auth.uid() is null then
    return new;
  end if;
  -- One person's messages are counted one at a time, so many at once cannot all read the same number.
  perform pg_advisory_xact_lock(hashtextextended('task_comments:' || new.author_id::text, 0));
  if (select count(*) from public.task_comments c
      where c.task_id = new.task_id and c.author_id = new.author_id and c.created_at > now() - interval '5 minutes') >= 60 then
    perform app.fail('RATE_LIMITED', 'That is a lot of messages in a few minutes. Wait a little, then send it again.');
  end if;
  if (select count(*) from public.task_comments c
      where c.author_id = new.author_id and c.created_at >= app.ist_day_start(app.today_ist())) >= 1000 then
    perform app.fail('RATE_LIMITED', 'You have sent 1,000 messages today. You can send more tomorrow.');
  end if;
  return new;
end;
$$;
revoke all on function app.write_comment_pace() from public, anon, authenticated;
grant execute on function app.write_comment_pace() to service_role;
comment on function app.write_comment_pace() is
  'v7.5, trigger function: at most 60 messages of one person in 5 minutes on a task, and 1,000 in an IST '
  'day (RATE_LIMITED). Counted for the person who writes, also when writing for a freelancer.';

-- The day's count, by its writer.
create index task_comments_author_created_idx on public.task_comments (author_id, created_at);

create trigger write_comment_pace before insert on public.task_comments
  for each row execute function app.write_comment_pace();

-- Texts ------------------------------------------------------------------------------------------------------
-- (task_templates, project_templates, stage_presets and deliverable_templates do this in their own guards.)
create trigger write_texts before insert or update of decision_reason, overtime_reason on public.attendance_days
  for each row execute function app.write_texts('decision_reason', '5000', 'overtime_reason', '5000');
create trigger write_texts before insert or update of reason on public.attendance_events
  for each row execute function app.write_texts('reason', '5000');
create trigger write_texts before insert or update of name, phone on public.client_contacts
  for each row execute function app.write_texts('name', '0', 'phone', '0');
create trigger write_texts before insert or update of name, legal_name, phone on public.clients
  for each row execute function app.write_texts('name', '0', 'legal_name', '0', 'phone', '0');
create trigger write_texts before insert or update of note, revoke_reason on public.comp_leave_credits
  for each row execute function app.write_texts('note', '5000', 'revoke_reason', '5000');
create trigger write_texts before insert or update of note on public.cycle_billing
  for each row execute function app.write_texts('note', '0');
create trigger write_texts before insert or update of reason on public.early_leave_requests
  for each row execute function app.write_texts('reason', '0');
create trigger write_texts before insert or update of note, decision_reason on public.expense_claims
  for each row execute function app.write_texts('note', '0', 'decision_reason', '5000');
create trigger write_texts before insert or update of note on public.extra_work_notes
  for each row execute function app.write_texts('note', '5000');
create trigger write_texts before insert or update of label, section on public.field_definitions
  for each row execute function app.write_texts('label', '0', 'section', '0');
create trigger write_texts before insert or update of name on public.holidays
  for each row execute function app.write_texts('name', '0');
create trigger write_texts before insert or update of reason, decision_reason on public.leave_requests
  for each row execute function app.write_texts('reason', '5000', 'decision_reason', '5000');
create trigger write_texts before insert or update of name on public.list_items
  for each row execute function app.write_texts('name', '0');
create trigger write_texts before insert or update of full_name, phone on public.members
  for each row execute function app.write_texts('full_name', '0', 'phone', '0');
create trigger write_texts before insert or update of name on public.organizations
  for each row execute function app.write_texts('name', '0');
create trigger write_texts before insert or update of note, return_note on public.project_advances
  for each row execute function app.write_texts('note', '0', 'return_note', '0');
create trigger write_texts before insert or update of title, stages on public.project_item_blueprints
  for each row execute function app.write_texts('title', '0', 'stages', '200');
create trigger write_texts before insert or update of name, group_label on public.project_item_stage_list
  for each row execute function app.write_texts('name', '0', 'group_label', '0');
create trigger write_texts before insert or update of title on public.project_items
  for each row execute function app.write_texts('title', '0');
create trigger write_texts before insert or update of name, group_label on public.project_stages
  for each row execute function app.write_texts('name', '0', 'group_label', '0');
create trigger write_texts before insert or update of name, hold_reason on public.projects
  for each row execute function app.write_texts('name', '0', 'hold_reason', '0');
create trigger write_texts before insert or update of note, superseded_note on public.revenue_overrides
  for each row execute function app.write_texts('note', '0', 'superseded_note', '0');
create trigger write_texts before insert on public.task_comments
  for each row execute function app.write_texts('body', '0');
create trigger write_texts before insert or update of title on public.task_requests
  for each row execute function app.write_texts('title', '0');
create trigger write_texts before insert or update of name on public.task_stages
  for each row execute function app.write_texts('name', '0');
create trigger write_texts before insert or update of name on public.task_types
  for each row execute function app.write_texts('name', '0');
create trigger write_texts before insert or update of title, hold_reason on public.tasks
  for each row execute function app.write_texts('title', '0', 'hold_reason', '0');

-- Business dates ----------------------------------------------------------------------------------------------
create trigger write_dates before insert or update of work_date, started_at, ended_at, stay_until on public.attendance_days
  for each row execute function app.write_dates('work_date', 'started_at', 'ended_at', 'stay_until');
create trigger write_dates before insert or update of end_at, left_at on public.early_leave_requests
  for each row execute function app.write_dates('end_at', 'left_at');
create trigger write_dates before insert or update of work_date on public.extra_work_notes
  for each row execute function app.write_dates('work_date');
create trigger write_dates before insert or update of start_date, end_date on public.leave_requests
  for each row execute function app.write_dates('start_date', 'end_date');
create trigger write_dates before insert or update of granted_on, expires_on on public.comp_leave_credits
  for each row execute function app.write_dates('granted_on', 'expires_on');
create trigger write_dates before insert or update of date on public.holidays
  for each row execute function app.write_dates('date');
create trigger write_dates before insert or update of expense_date, paid_on on public.expense_claims
  for each row execute function app.write_dates('expense_date', 'paid_on');
create trigger write_dates before insert or update of due_at, event_date, event_start_at, event_end_at on public.tasks
  for each row execute function app.write_dates('due_at', 'event_date', 'event_start_at', 'event_end_at');
create trigger write_dates before insert or update of delivery_date on public.projects
  for each row execute function app.write_dates('delivery_date');
create trigger write_dates before insert or update of period_start, period_end on public.project_cycles
  for each row execute function app.write_dates('period_start', 'period_end');
create trigger write_dates before insert or update of planned_date on public.project_items
  for each row execute function app.write_dates('planned_date');
create trigger write_dates before insert or update of billed_on on public.cycle_billing
  for each row execute function app.write_dates('billed_on');
create trigger write_dates before insert or update of priced_from on public.project_billing
  for each row execute function app.write_dates('priced_from');
create trigger write_dates before insert or update of received_on, returned_on on public.project_advances
  for each row execute function app.write_dates('received_on', 'returned_on');
