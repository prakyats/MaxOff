-- The pgTAP files that delete members first lock every table the scheduled jobs write
-- (`lib/lock-job-tables.psql`, 25 Nov 2026: pgTAP 34 deadlocked with a pg_cron job around IST midnight).
-- This file keeps that list true: every table that a scheduled job's function, or any app./public.
-- function it calls (four levels down), inserts into, updates or deletes from is on it, with
-- activity_log (the audit trigger) and members (every row's foreign key). A new job, or a job that
-- starts writing a new table, fails here until the table joins the list.
-- It also holds the jobs themselves (v4.10.2): 6.5 took digest_daily away, v3.1 needed it back, and nothing
-- said for three weeks that it was gone. A job added, renamed, re-timed or lost fails here until this list
-- says the same; tests/scheduled-jobs.test.ts then asks the same of the restore runbook.
begin;
\ir lib/lock-job-tables.psql
create extension if not exists pgtap with schema extensions;
select plan(5);

create temporary table locked as
  select lower(btrim(t)) as t from unnest(string_to_array(current_setting('tests.job_tables'), ',')) t;

create temporary table written as
with recursive fns(oid, depth) as (
  select p.oid, 0
  from cron.job j
  join pg_proc p on true
  join pg_namespace n on n.oid = p.pronamespace and n.nspname in ('app', 'public')
  where j.command ~* (n.nspname || '\.' || p.proname || '\(')
  union
  select p.oid, f.depth + 1
  from fns f
  join pg_proc caller on caller.oid = f.oid
  join pg_proc p on true
  join pg_namespace n on n.oid = p.pronamespace and n.nspname in ('app', 'public')
  where f.depth < 4 and caller.prosrc ~* (n.nspname || '\.' || p.proname || '\(')
)
select distinct 'public.' || lower(m[1]) as t
from fns f
join pg_proc p on p.oid = f.oid,
lateral regexp_matches(p.prosrc, '(?:insert\s+into|update|delete\s+from)\s+public\.([a-z_]+)', 'gi') m;

select results_eq(
  $$ select jobname::text, schedule::text, command::text from cron.job order by jobname collate "C" $$,
  $$ values ('absent_check', '29 18 * * *', 'select app.absent_check()'),
            ('access_refusals_daily', '41 2 * * *', 'select public.access_refusals_daily(now())'),
            ('approval_reminders', '*/5 * * * *', 'select app.approval_reminders(now())'),
            ('attendance_hours_tick', '*/5 * * * *', 'select app.attendance_hours_tick(now())'),
            ('client_work_alerts', '30-55/5 2 * * *', 'select app.client_work_alerts()'),
            ('cron_history_trim', '15 22 * * *', 'select app.cron_history_trim(now())'),
            ('cycle_close_prompt', '35 2 * * *', 'select app.cycle_close_prompt()'),
            ('cycle_generate', '30 18 * * *', 'select app.cycle_generate()'),
            ('digest_daily', '30 2 * * *', 'select public.digest_daily(now())'),
            ('digest_weekly', '*/5 2-18 * * *', 'select public.digest_weekly(now())'),
            ('end_not_recorded', '30 18 * * *', 'select app.end_not_recorded()'),
            ('eod_report', '*/5 * * * *', 'select app.eod_report()'),
            ('expense_pay_day', '30 2 * * *', 'select app.expense_pay_day_reminder(now())'),
            ('notifications_remove_read', '0 22 * * *', 'select public.notifications_remove_read(now(), false)'),
            ('reachability_check', '17 * * * *', 'select public.reachability_check(now())'),
            ('reminders_tick', '*/5 * * * *', 'select app.reminders_tick()'),
            ('upload_housekeeping', '50 21 * * *', 'select app.upload_housekeeping(now())') $$,
  'the scheduled jobs are exactly these');
select is((select count(*) from cron.job where not active), 0::bigint, 'and every one is switched on');
select ok((select count(*) from cron.job) > 0, 'the scheduled jobs are in the catalog');
select ok((select count(*) from written) > 0, 'their functions write tables');
select is(
  (select coalesce(string_agg(t, ', ' order by t), '') from written where t not in (select t from locked)),
  '',
  'every table a scheduled job writes is locked by lib/lock-job-tables.psql');

select * from finish();
rollback;
