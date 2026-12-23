-- The Owner's 08:00 morning message is a push only (migration morning_message_push_only; owner, 23 Dec 2026: "Only
-- the notification"; WORKFLOWS §9 "The morning message"):
--   1. the kind's flags: never emailed, not even as the fallback, and never in Alerts; the weekly summary as before;
--   2. a new message: one push and no email all day, whether the Owner has a phone to push to or not, while the weekly
--      summary and every always-emailed kind still go;
--   3. a message from before the release, by running the migration's own text on rows as they were: one mailed stays as
--      it was, one waiting for another try or not yet taken is closed, one never queued never is, its push still goes,
--      and no other waiting email is touched;
--   4. a day at the email limit holds back the weekly summary and the reminders, never the morning message, so the
--      next morning's "emails held back" has no line for it.
-- Every time is given, so it passes at any hour of any day.
begin;
\ir lib/lock-job-tables.psql
create extension if not exists pgtap with schema extensions;
select plan(19);

delete from public.notification_deliveries;
delete from public.notifications;
delete from public.push_subscriptions;

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner', '10000000-0000-4000-8000-000000000001'),
  ('staff', '10000000-0000-4000-8000-000000000003');
insert into fx select 'org', id from public.organizations limit 1;
create function pg_temp.fx(k text) returns uuid language sql stable as $$ select id from fx where key = k; $$;
update public.org_settings set email_daily_cap_org = 90, email_daily_cap_per_member = 20 where org_id = pg_temp.fx('org');

-- 08:00 IST today, and so many minutes after it.
create function pg_temp.at8(minutes integer default 0) returns timestamptz language sql stable as $$
  select app.ist_day_start(app.today_ist()) + interval '8 hours' + make_interval(mins => minutes);
$$;
create function pg_temp.note(kind text, title text, at timestamptz, who text default 'owner', level integer default 0)
returns uuid language sql as $$
  insert into public.notifications (org_id, recipient_id, kind, title, escalation_level, created_at)
  values (pg_temp.fx('org'), pg_temp.fx(who), kind, title, level, at) returning id;
$$;
create function pg_temp.mailing(n uuid, state text, attempts integer, next_at timestamptz) returns void language sql as $$
  insert into public.notification_deliveries (notification_id, channel, state, attempts, next_attempt_at, sent_at, created_at)
  values (n, 'email', state, attempts, next_at, case when state = 'sent' then next_at end, next_at);
$$;
-- Every delivery of one kind (or of one title): "push queued", "email failed push_only".
create function pg_temp.of(what text) returns text language sql stable as $$
  select string_agg(concat_ws(' ', d.channel, d.state, d.last_error), ', ' order by d.channel)
  from public.notification_deliveries d join public.notifications n on n.id = d.notification_id
  where what in (n.kind, n.title);
$$;
-- The dispatcher's runs from 08:01 to 07:59 the next morning, one an hour: the kinds they were handed.
create function pg_temp.a_day_of_runs() returns text[] language plpgsql as $$
declare
  v_kinds text[] := '{}';
begin
  for i in 0..23 loop
    v_kinds := v_kinds || coalesce((select array_agg(c.kind) from public.email_claim(pg_temp.at8(1 + 60 * i), 100) c), '{}');
  end loop;
  return (select coalesce(array_agg(distinct k order by k), '{}') from unnest(v_kinds) k);
end;
$$;

-- 1. The flags ----------------------------------------------------------------------------------------------------
select is((select (actionable, always_email, in_app)::text from public.notification_kinds where kind = 'owner_digest'),
  '(f,f,f)', 'the morning message is never emailed, has no email fallback and is not in Alerts');
select is((select (actionable, always_email, in_app)::text from public.notification_kinds where kind = 'owner_digest_weekly'),
  '(f,t,f)', 'the weekly summary is always emailed, as before');

-- 2. A new message --------------------------------------------------------------------------------------------------
-- The Owner has no phone to push to: the push fails, and no email takes its place.
select is(public.digest_daily(pg_temp.at8()), 1, 'the 08:00 message is written');
select is(pg_temp.of('owner_digest'), 'push queued', 'with its push, and nothing else');
select public.push_record(array_agg(d.id), 'failed', 'no_subscription', pg_temp.at8(1))
from public.notification_deliveries d;
select is(pg_temp.a_day_of_runs(), '{}'::text[], 'no phone to push to: a day of email runs is handed nothing');
select is(pg_temp.of('owner_digest'), 'push failed no_subscription', 'and no email was queued in its place');

-- With a phone, beside one message of each kind that is always emailed.
delete from public.notification_deliveries;
delete from public.notifications;
insert into public.push_subscriptions (member_id, endpoint, p256dh, auth)
values (pg_temp.fx('owner'), 'https://push.example/221', 'k', 'a');
select public.digest_daily(pg_temp.at8());
select pg_temp.note(k.kind, 'One of ' || k.kind, pg_temp.at8()) from public.notification_kinds k where k.always_email;
select is(pg_temp.a_day_of_runs(),
  array['escalation_cycle_undecided', 'escalation_delivery_missed', 'escalation_item_overdue', 'escalation_not_noted',
        'escalation_overdue', 'member_unreachable', 'owner_digest_weekly', 'reminder_before_due_last',
        'reminder_delivery_missed', 'reminder_event', 'reminder_item_overdue', 'reminder_overdue'],
  'the weekly summary and every other always-emailed kind still go by email, the morning message does not');
select is(pg_temp.of('owner_digest'), 'push queued', 'which has its push alone');

-- 3. Written before the release -----------------------------------------------------------------------------------------
delete from public.notification_deliveries;
delete from public.notifications;
update public.notification_kinds set always_email = true where kind = 'owner_digest';
select pg_temp.mailing(pg_temp.note('owner_digest', 'Mailed', pg_temp.at8(-3)), 'sent', 1, pg_temp.at8(-2));
select pg_temp.mailing(pg_temp.note('owner_digest', 'Waits for another try', pg_temp.at8(-3)), 'queued', 1, pg_temp.at8(3));
select pg_temp.mailing(pg_temp.note('owner_digest', 'Not yet taken', pg_temp.at8(-3)), 'queued', 0, pg_temp.at8(-2));
insert into public.notification_deliveries (notification_id, channel)
values (pg_temp.note('owner_digest', 'Never queued', pg_temp.at8(-3)), 'push');
select pg_temp.mailing(pg_temp.note('owner_digest_weekly', 'Weekly waits', pg_temp.at8(-3)), 'queued', 1, pg_temp.at8(3));
select pg_temp.mailing(pg_temp.note('reminder_overdue', 'Reminder waits', pg_temp.at8(-3), 'staff'), 'queued', 1, pg_temp.at8(3));

select is((select count(*) from supabase_migrations.schema_migrations where name = 'morning_message_push_only'), 1::bigint,
  'the migration''s own text is at hand');
do $$
declare
  v_step text;
begin
  for v_step in select unnest(statements) from supabase_migrations.schema_migrations where name = 'morning_message_push_only' loop
    execute v_step;
  end loop;
end;
$$;
select is((select always_email from public.notification_kinds where kind = 'owner_digest'), false, 'the release turns the email off');
select is(pg_temp.of('Mailed'), 'email sent', 'a message mailed before it keeps its record');
select is(pg_temp.of('Waits for another try'), 'email failed push_only', 'one waiting for another try is closed, with why');
select is(pg_temp.of('Not yet taken'), 'email failed push_only', 'so is one queued and not yet taken');
select is(pg_temp.of('Weekly waits') || ' / ' || pg_temp.of('Reminder waits'), 'email queued / email queued',
  'no other waiting email is touched');
select is(pg_temp.a_day_of_runs(), array['owner_digest_weekly', 'reminder_overdue'],
  'a day of email runs then sends those two, and no morning message late');
select is(pg_temp.of('Never queued'), 'push queued', 'one with no email yet never gets one; its push still goes');

-- 4. A day at the limit ---------------------------------------------------------------------------------------------------
-- 80 of the 90 a day are gone by 08:00: ordinary emails stop there (the last 10 are for escalations).
delete from public.notification_deliveries;
delete from public.notifications;
select pg_temp.mailing(pg_temp.note('reminder_event', 'Earlier ' || g, pg_temp.at8(-30), 'staff'), 'sent', 1, pg_temp.at8(-29))
from generate_series(1, 80) g;
select public.digest_daily(pg_temp.at8());
select pg_temp.note('owner_digest_weekly', 'Your week', pg_temp.at8());
select pg_temp.note('reminder_overdue', 'Late', pg_temp.at8(), 'staff');
select is(pg_temp.a_day_of_runs(), '{}'::text[], 'at the day''s limit no ordinary email goes');
select is(pg_temp.of('owner_digest') || ' / ' || pg_temp.of('owner_digest_weekly') || ' / ' || pg_temp.of('Late'),
  'push queued / email skipped_cap org_cap / email skipped_cap org_cap',
  'the weekly summary and the reminder are held back; the morning message has no email to hold back');
select is(
  (select array_agg(h ->> 'kind' order by h ->> 'kind')
   from jsonb_array_elements(app.morning_message_payload(pg_temp.fx('org'), pg_temp.at8(24 * 60)) -> 'held_back') h),
  array['owner_digest_weekly', 'reminder_overdue'],
  'so the next morning''s emails held back name those two, never a morning message');

select * from finish();
rollback;
