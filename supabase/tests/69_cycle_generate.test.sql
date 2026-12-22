-- 7A (7.2) The nightly cycle job, app.cycle_generate() (WORKFLOWS §8, kickoff 7 decision 2): the
-- current IST period's cycle for every recurring open or in-progress project of an Active client
-- that lacks one (generated_by schedule, the item list copied in), nothing for a Paused, Draft or
-- Inactive client, a completed project or a one-time one; idempotent; a cycle a manual start made
-- is kept; a client resumed mid-period is caught up; one combined cycle_generated row per Admin per
-- run, with no actor; the schedule; the missed periods of the last 7 days, oldest first, never one
-- before the project, its client's last activation or its last reopen (7A review S2). Dates are
-- computed from app.today_ist() and the run's instant.
-- Amendment C timing answer Q12 (b) (advisor 2026-10-08, owner to confirm): cycles are made at 00:00 IST
-- and the run writes no notification; "cycle ready" goes from client_work_alerts' 08:00 IST run, one
-- combined notice per Admin, never twice; the 7-day catch-up at 00:00; a cycle the Owner's carry makes in
-- the night is announced at 08:00, an Admin's own carry and a manual start arm nothing; a cycle armed after
-- 08:00 waits for the next morning.
begin;
\ir lib/lock-job-tables.psql
create extension if not exists pgtap with schema extensions;
select plan(62);

-- 7A: client work rows reference clients and members, and the presets the organization (a
-- Playwright run leaves some behind).
delete from public.item_reviews;
delete from public.project_item_stage_list;
delete from public.project_item_stages;
delete from public.revenue_overrides;
delete from public.project_advances;
delete from public.item_billing;
delete from public.cycle_billing;
delete from public.project_billing;
delete from public.project_items;
delete from public.project_cycles;
delete from public.project_item_blueprints;
delete from public.project_stages;
delete from public.projects;
delete from public.project_templates;
delete from public.stage_presets;
delete from public.task_requests;
delete from public.task_warnings;
delete from public.task_reviews;
delete from public.task_submissions;
delete from public.task_comments;
delete from public.task_stages;
delete from public.task_assignees;
delete from public.tasks;
delete from public.task_templates;
delete from public.member_coordinators;
delete from public.attendance_events;
delete from public.attendance_days;
delete from public.expense_claims;
delete from public.comp_leave_credit_uses;
delete from public.comp_leave_credits;
delete from public.extra_work_notes;
delete from public.leave_requests;
delete from public.session_events;
delete from public.activity_log;
delete from public.field_definitions;
delete from public.client_contacts;
delete from public.client_admin_assignments;
delete from public.client_brand;
delete from public.client_private;
delete from public.client_close_reasons;
delete from public.clients;
update public.organizations set logo_file_id = null;
delete from public.files;
delete from public.eod_reports;
delete from public.notification_deliveries;
delete from public.notifications;
delete from public.push_subscriptions;
delete from public.member_reachability;
-- v3.5 U4: a Playwright run can leave a closed month behind (closed_by -> members).
delete from public.month_snapshots;
delete from public.members;
delete from auth.identities;
delete from auth.users;
delete from public.activity_log;

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner',      '00000000-0000-4000-8000-000000006901'),
  ('admin',      '00000000-0000-4000-8000-000000006902'),
  ('admin2',     '00000000-0000-4000-8000-000000006903'),
  ('staff',      '00000000-0000-4000-8000-000000006904'),
  ('gone_admin', '00000000-0000-4000-8000-000000006905'),
  ('client_a',   '00000000-0000-4000-8000-0000000069a1'),
  ('client_b',   '00000000-0000-4000-8000-0000000069b1'),
  ('client_p',   '00000000-0000-4000-8000-0000000069c1'),
  ('client_x',   '00000000-0000-4000-8000-0000000069d1'),
  ('client_d',   '00000000-0000-4000-8000-0000000069e1');
insert into fx select 'org', id from public.organizations limit 1;
grant select, insert on fx to authenticated, anon, service_role;

create function pg_temp.fx(k text) returns uuid language sql stable as $$
  select id from fx where key = k;
$$;

create function pg_temp.as_member(k text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', pg_temp.fx(k)::text, true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.fx(k), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end;
$$;

create function pg_temp.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end;
$$;

create function pg_temp.as_system() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end;
$$;

-- Reads as the system (RLS is 67's), whatever role the test is in.
create function pg_temp.n(k text, kind text default null) returns bigint language sql stable security definer as $$
  select count(*) from public.notifications x
  where x.recipient_id = pg_temp.fx(k) and ($2 is null or x.kind = $2);
$$;
create function pg_temp.last(k text, kind text) returns public.notifications language sql stable security definer as $$
  select x.* from public.notifications x
  where x.recipient_id = pg_temp.fx(k) and x.kind = $2 order by x.created_at desc, x.id desc limit 1;
$$;
create function pg_temp.total() returns bigint language sql stable security definer as $$
  select count(*) from public.notifications
  where kind not in ('deliverables_need_dates', 'deliverables_undated_owner')
$$;
-- v3.16 (owner 17 Dec 2026, "Dates first"): the 08:00 run also chases undated deliverables every working
-- morning (deliverables_need_dates to the Admin, deliverables_undated_owner to the Owner after 2 working
-- days; pgTAP 153 and 184 test them). This suite's counts are of everything else the run sends.
create function pg_temp.dates_kinds() returns bigint language sql stable security definer as $$
  select count(*) from public.notifications
  where kind in ('deliverables_need_dates', 'deliverables_undated_owner')
$$;
create function pg_temp.alerts_besides_dates(p_now timestamptz) returns integer language plpgsql security definer as $$
declare
  v_before bigint := pg_temp.dates_kinds();
  v_sent integer := app.client_work_alerts(p_now);
begin
  return v_sent - (pg_temp.dates_kinds() - v_before)::integer;
end;
$$;
-- The item of that title in the project's current (or one-time) cycle: the earliest cycle not ended.
create function pg_temp.item(p text, t text) returns public.project_items language sql stable security definer as $$
  select i.* from public.project_items i join public.project_cycles c on c.id = i.cycle_id
  where i.project_id = pg_temp.fx($1) and i.title = $2
    and (c.period_end is null or c.period_end >= app.today_ist())
  order by c.period_start nulls first, i.id limit 1;
$$;
create function pg_temp.project(p text) returns public.projects language sql stable security definer as $$
  select x.* from public.projects x where x.id = pg_temp.fx($1);
$$;
create function pg_temp.stage(p text, s text) returns uuid language sql stable security definer as $$
  select x.id from public.project_stages x where x.project_id = pg_temp.fx($1) and x.name = $2;
$$;
create function pg_temp.cycle_of(p text, d date) returns public.project_cycles language sql stable security definer as $$
  select c.* from public.project_cycles c where c.project_id = pg_temp.fx($1) and c.period_start is not distinct from $2;
$$;
-- The result of one id in a bulk call's answer.
create function pg_temp.res(r jsonb, id uuid) returns jsonb language sql immutable as $$
  select x from jsonb_array_elements(r) x where x ->> 'id' = id::text;
$$;
-- 'ok', or the code a P0001 failure carries.
create function pg_temp.code(sql text) returns text language plpgsql as $$
begin
  execute sql;
  return 'ok';
exception when sqlstate 'P0001' then
  return sqlerrm;
end;
$$;
-- That IST time on today + d.
create function pg_temp.at(d integer, t time) returns timestamptz language sql stable as $$
  select ((app.today_ist() + d)::timestamp + t) at time zone 'Asia/Kolkata';
$$;
create function pg_temp.clear() returns void language plpgsql security definer as $$
begin
  delete from public.notification_deliveries;
  delete from public.notifications;
end;
$$;

insert into auth.users (id, email)
select id, key || '@example.com' from fx where key not in ('org') and key not like 'client_%';
insert into public.members (id, org_id, full_name, email, role, status, joined_at) values
  (pg_temp.fx('owner'),  pg_temp.fx('org'), 'Prishit Owner', 'owner@example.com',  'owner', 'active', now()),
  (pg_temp.fx('admin'),  pg_temp.fx('org'), 'Ravi Admin',    'admin@example.com',  'admin', 'active', now()),
  (pg_temp.fx('admin2'), pg_temp.fx('org'), 'Other Admin',   'admin2@example.com', 'admin', 'active', now());
-- Every client starts Paused, so the projects are created without a cycle; the test activates them.
insert into public.clients (id, org_id, name, state, admin_id, activated_at) values
  (pg_temp.fx('client_a'), pg_temp.fx('org'), 'Sharma Weddings', 'paused', pg_temp.fx('admin'),  now()),
  (pg_temp.fx('client_b'), pg_temp.fx('org'), 'Blue Bakery',     'paused', pg_temp.fx('admin2'), now()),
  (pg_temp.fx('client_p'), pg_temp.fx('org'), 'Paused Studio',   'paused', pg_temp.fx('admin'),  now()),
  (pg_temp.fx('client_x'), pg_temp.fx('org'), 'Closing Co',      'paused', pg_temp.fx('admin'),  now()),
  (pg_temp.fx('client_d'), pg_temp.fx('org'), 'Draft Diner',     'draft',  null,                 null);
delete from public.activity_log;

select pg_temp.as_member('owner');
insert into fx values
  ('pm1', public.project_create(pg_temp.fx('client_a'), 'Monthly reels', 'monthly', null, null, array['Edit'], array['Reel 1', 'Reel 2'])),
  ('pm2', public.project_create(pg_temp.fx('client_a'), 'Monthly blog', 'monthly', null, null, '{}', array['Post'])),
  ('pw',  public.project_create(pg_temp.fx('client_a'), 'Weekly stories', 'weekly', null, null, '{}', array['Story'])),
  ('pc',  public.project_create(pg_temp.fx('client_a'), 'Finished retainer', 'monthly', null, null, '{}', array['Old'])),
  ('po',  public.project_create(pg_temp.fx('client_a'), 'Launch film', 'one_time', null, app.today_ist() + 10, '{}', array['Film'])),
  ('pb',  public.project_create(pg_temp.fx('client_b'), 'Bakery menu', 'monthly', null, null, '{}', array['Menu'])),
  ('pp',  public.project_create(pg_temp.fx('client_p'), 'Paused retainer', 'monthly', null, null, '{}', array['Story'])),
  ('px',  public.project_create(pg_temp.fx('client_x'), 'Closed retainer', 'monthly', null, null, '{}', array['Video'])),
  ('pd',  public.project_create(pg_temp.fx('client_d'), 'Draft retainer', 'weekly', null, null, '{}', array['Item']));
select public.project_complete(pg_temp.fx('pc'));
select public.client_activate(pg_temp.fx('client_a'));
select public.client_activate(pg_temp.fx('client_b'));
select public.client_close(pg_temp.fx('client_x'), null);
-- Every day a working day, so the v3.16 dates notices do not depend on the weekday the suite runs on.
update public.org_settings set weekly_off_days = '{}';
delete from public.holidays;
select pg_temp.as_system();
select pg_temp.clear();

-- The schedule ----------------------------------------------------------------------------------------
select is((select schedule || ' ' || command from cron.job where jobname = 'cycle_generate'),
  '30 18 * * * select app.cycle_generate()',
  'Q12 (b): cycle_generate runs at 00:00 IST (18:30 UTC) every night; only its notices wait for 08:00');
select ok(not has_function_privilege('authenticated', 'app.cycle_generate(timestamptz)', 'execute')
          and has_function_privilege('service_role', 'app.cycle_generate(timestamptz)', 'execute'),
  'the job is service_role only');
select is((select count(*)::integer from public.project_cycles where project_id in
            (pg_temp.fx('pm1'), pg_temp.fx('pm2'), pg_temp.fx('pw'), pg_temp.fx('pb'))), 0,
  'the recurring projects of the resumed clients have no cycle yet');

-- The first run: the current periods, at 00:00 IST ---------------------------------------------------
select is(app.cycle_generate(pg_temp.at(0, '00:00')), 4,
  'the 00:00 IST run creates the four missing current cycles (catch-up and resumed clients)');
select is(pg_temp.total(), 0::bigint, 'Q12 (b): and writes no notification (nothing around midnight)');
select is((select count(*)::integer from public.project_cycles where generated_by = 'schedule' and ready_armed_at = now()), 4,
  'each new cycle arms its "cycle ready" notice (ready_armed_at, by trigger)');
select is((select count(*)::integer from public.project_cycles where generated_by = 'create' and ready_armed_at is not null), 0,
  'a project''s first cycle arms nothing (its creator made it)');
-- Made at 00:00 IST (the trigger stamps now(); this run is today's midnight).
update public.project_cycles set ready_armed_at = pg_temp.at(0, '00:00') where generated_by = 'schedule';
select is(app.client_work_alerts(pg_temp.at(0, '07:59')), 0, 'nothing before 08:00 IST');
-- v3.16: the same run also tells each Admin, every working morning, how many of their deliverables have
-- no date (deliverables_need_dates; today is a working day here).
select is(pg_temp.alerts_besides_dates(pg_temp.at(0, '08:00')), 2, 'at 08:00 IST: one combined notice per Admin');
select is((select string_agg(m.role::text, ',' order by m.role) from public.notifications x
           join public.members m on m.id = x.recipient_id where x.kind = 'deliverables_need_dates'),
  'admin,admin', 'v3.16: one dates notice per Admin, to the Admins only');
select is((select string_agg(p.name || '=' || c.generated_by || '/' || c.period_start::text || '/' || (c.created_by is null)::text, ', ' order by p.name)
           from public.project_cycles c join public.projects p on p.id = c.project_id
           where p.id in (pg_temp.fx('pm1'), pg_temp.fx('pm2'), pg_temp.fx('pw'), pg_temp.fx('pb'))),
  'Bakery menu=schedule/' || app.period_start('monthly', app.today_ist()) || '/true, '
  || 'Monthly blog=schedule/' || app.period_start('monthly', app.today_ist()) || '/true, '
  || 'Monthly reels=schedule/' || app.period_start('monthly', app.today_ist()) || '/true, '
  || 'Weekly stories=schedule/' || app.period_start('weekly', app.today_ist()) || '/true',
  'each the current IST period''s, generated by the schedule, no author');
select is((select array_agg(i.title order by i.position collate "C") from public.project_items i where i.project_id = pg_temp.fx('pm1')),
  array['Reel 1', 'Reel 2'], 'the item list copied in');
select is((select count(*)::integer from public.project_cycles where project_id in (pg_temp.fx('pp'), pg_temp.fx('px'), pg_temp.fx('pd'))), 0,
  'nothing for a Paused, an Inactive or a Draft client (decision 1)');
select is((select count(*)::integer from public.project_cycles where project_id = pg_temp.fx('pc')), 0, 'nor for a completed project');
select is((select count(*)::integer from public.project_cycles where project_id = pg_temp.fx('po')), 1,
  'a one-time project keeps its single cycle');
select is((select count(*)::integer from public.project_cycles where period_end < app.today_ist()), 0,
  'never a period that ended before the project existed, though the last 7 days are covered (7A review S2)');
select is(pg_temp.n('admin', 'cycle_generated'), 1::bigint, 'one combined row for the Admin of three projects');
select is((pg_temp.last('admin', 'cycle_generated')).title, 'New cycles are ready for 3 projects',
  'naming the count (a month and a week: two labels)');
select is((pg_temp.last('admin', 'cycle_generated')).body,
  'Monthly blog (Sharma Weddings), Monthly reels (Sharma Weddings), Weekly stories (Sharma Weddings). Rename this period''s items where needed.',
  'listing the projects');
select is((pg_temp.last('admin', 'cycle_generated')).link, '/today', 'opening Today');
select ok((pg_temp.last('admin', 'cycle_generated')).actor_id is null, 'no actor (the job)');
select is((pg_temp.last('admin2', 'cycle_generated')).title,
  app.cycle_label('monthly', app.period_start('monthly', app.today_ist())) || ' is ready: Bakery menu (Blue Bakery)',
  'one project: its label and name');
select is((pg_temp.last('admin2', 'cycle_generated')).link,
  '/clients/' || pg_temp.fx('client_b') || '/projects/' || pg_temp.fx('pb'), 'opening it');
select is(pg_temp.n('owner') + pg_temp.n('admin2', 'cycle_generated') + pg_temp.n('admin', 'cycle_generated'), 2::bigint, 'the Owner is not told');
select is((select string_agg(kind || '/' || (answers_at = pg_temp.at(0, '00:00'))::text, ',') from public.client_work_alerts
           where entity_id in (select id from public.project_cycles where project_id = pg_temp.fx('pb')) and kind <> 'no_date_notice'),
  'cycle_generated/true', 'the send is recorded, answering the cycle''s arming');
select is(app.client_work_alerts(pg_temp.at(0, '08:05')), 0, 'the next run sends nothing twice');
select is(pg_temp.alerts_besides_dates(pg_temp.at(1, '08:00')), 0, 'nor the next morning (its dates notices aside)');

-- Idempotent --------------------------------------------------------------------------------------------
select is(app.cycle_generate(now()), 0, 'a second run creates nothing');
select is(pg_temp.total(), 2::bigint, 'and tells nobody again (the 08:00 notices only; the dates notices are left out of the count)');
select is(app.cycle_generate(now() - interval '1 minute'), 0, 'an early re-run neither');

-- A manual start is kept; the next period comes on its night ---------------------------------------
select pg_temp.as_member('admin');
select public.cycle_start_next(pg_temp.fx('pw'));
select pg_temp.as_system();
select is((select generated_by || '/' || (ready_armed_at is null)::text from public.project_cycles
           where project_id = pg_temp.fx('pw') and period_start > app.today_ist()), 'manual/true',
  'a manual start arms nothing (an Admin''s own start tells nobody; the Owner''s tells the Admin at once, Q14)');
select pg_temp.clear();
create temporary table nxt as
select app.period_next('weekly', app.period_start('weekly', app.today_ist())) as monday,
       app.period_next('monthly', app.period_start('monthly', app.today_ist())) as first;
select is(app.cycle_generate(((select monday from nxt)::timestamp + time '00:00') at time zone 'Asia/Kolkata'),
  case when (select monday from nxt) >= (select first from nxt) then 3 else 0 end,
  'next Monday''s run finds the week a manual start made, and makes the month only once it has begun');
select is((select count(*)::integer || ':' || min(generated_by) from public.project_cycles
           where project_id = pg_temp.fx('pw') and period_start = (select monday from nxt)), '1:manual',
  'the manual cycle is kept, never doubled');
select is(app.cycle_generate(((select first from nxt)::timestamp + time '00:00') at time zone 'Asia/Kolkata'),
  case when (select monday from nxt) >= (select first from nxt) then 0 else 3 end
  + (select count(*)::integer
     from generate_series(app.period_start('weekly', greatest(app.today_ist(), (select first from nxt) - 6))::timestamp,
                          app.period_start('weekly', (select first from nxt))::timestamp, interval '7 days') w
     where w::date > (select monday from nxt)),
  'the 1st''s run makes the three new months (and each week of its last 7 days after the one started by hand)');
-- The monthly projects only: a month that starts on a Monday starts a week's cycle that day too.
select is((select count(*)::integer from public.project_cycles c join public.projects p on p.id = c.project_id
           where p.recurrence = 'monthly' and c.period_start = (select first from nxt)), 3,
  'every Active monthly project has next month''s cycle');
select is((select state::text from public.project_cycles where project_id = pg_temp.fx('pm2')
           and period_start = app.period_start('monthly', app.today_ist())), 'open',
  'the month before stays open while its items are open');

-- A client resumed mid-period is caught up ----------------------------------------------------------
select pg_temp.clear();
select pg_temp.as_member('owner');
select public.client_activate(pg_temp.fx('client_p'));
select pg_temp.as_system();
-- A project that fails is skipped in its own savepoint and made the next night.
create function public.test_fail_cycle() returns trigger language plpgsql as $f$
begin
  if new.project_id = (select id from fx where key = 'pp') then
    raise exception 'test failure';
  end if;
  return new;
end;
$f$;
create trigger test_fail_cycle before insert on public.project_cycles
  for each row execute function public.test_fail_cycle();
select lives_ok($$ select app.cycle_generate(now()) $$, 'a project whose cycle fails does not stop the run');
select is((select count(*)::integer from public.project_cycles where project_id = pg_temp.fx('pp')), 0,
  'it is skipped (logged as a warning)');
-- Off, not dropped: a drop needs a stronger lock than this file holds, and a scheduled job reading the
-- table while it waits to write there would deadlock with it (lib/lock-job-tables.psql).
alter table public.project_cycles disable trigger test_fail_cycle;
select is(app.cycle_generate(now()), 1, 'the night after a client is resumed, its current period''s cycle is made');
select is((select count(*)::integer from public.project_cycles where project_id = pg_temp.fx('pp')
           and period_start = app.period_start('monthly', app.today_ist())), 1, 'for the current period only');
-- Made at 00:00 IST.
update public.project_cycles set ready_armed_at = pg_temp.at(0, '00:00') where project_id = pg_temp.fx('pp');
select app.client_work_alerts(pg_temp.at(0, '08:00'));
select is((pg_temp.last('admin', 'cycle_generated')).title,
  app.cycle_label('monthly', app.period_start('monthly', app.today_ist())) || ' is ready: Paused retainer (Paused Studio)',
  'and its Admin is told at 08:00 IST');
select is(pg_temp.n('admin', 'cycle_generated'), 1::bigint,
  'about that cycle only: the running cycles already told and next periods'' cycles made ahead are not in it');

-- Missed periods: the last 7 days (7A review S2) -------------------------------------------------------
-- Never a period before the client last became Active (a paused period is skipped on purpose) or
-- before the project was last reopened, however old the project.
select pg_temp.clear();
insert into public.clients (id, org_id, name, state, admin_id, activated_at) values
  ('00000000-0000-4000-8000-0000000069f1', pg_temp.fx('org'), 'Old Active Co', 'active', pg_temp.fx('admin'), now() - interval '60 days'),
  ('00000000-0000-4000-8000-0000000069f2', pg_temp.fx('org'), 'Old Paused Co', 'paused', pg_temp.fx('admin'), now() - interval '60 days');
select pg_temp.as_member('owner');
insert into fx values
  ('pq', public.project_create('00000000-0000-4000-8000-0000000069f2', 'Resumed weekly', 'weekly', null, null, '{}', array['Story'])),
  ('pr', public.project_create('00000000-0000-4000-8000-0000000069f1', 'Reopened weekly', 'weekly'));
select pg_temp.as_system();
update public.projects set created_at = now() - interval '30 days' where id in (pg_temp.fx('pq'), pg_temp.fx('pr'));
select pg_temp.as_member('owner');
select public.client_activate('00000000-0000-4000-8000-0000000069f2');
select public.project_complete(pg_temp.fx('pr'));
select public.project_reopen(pg_temp.fx('pr'), 'Back on');
select pg_temp.as_system();
select app.cycle_generate(now());
select is((select array_agg(period_start) from public.project_cycles where project_id = pg_temp.fx('pq')),
  array[app.period_start('weekly', app.today_ist())],
  'a client resumed today: the current week only, never the paused one before it');
select is((select array_agg(period_start) from public.project_cycles where project_id = pg_temp.fx('pr')),
  array[app.period_start('weekly', app.today_ist())],
  'a project reopened today: likewise (cycles resume from the current period, decision 14)');

-- An outage over two Mondays: the run on the Tuesday after makes both weeks, oldest first.
select pg_temp.clear();
select pg_temp.as_member('owner');
insert into fx values ('pg', public.project_create(pg_temp.fx('client_b'), 'Bakery stories', 'weekly', null, null, '{}', array['Story']));
select pg_temp.as_system();
create temporary table outage as
select app.period_next('weekly', app.period_start('weekly', app.today_ist())) as monday1,
       app.period_next('weekly', app.period_start('weekly', app.today_ist())) + 7 as monday2,
       (((app.period_next('weekly', app.period_start('weekly', app.today_ist())) + 8)::timestamp + time '00:00')
         at time zone 'Asia/Kolkata') as run_at;
select app.cycle_generate((select run_at from outage));
select is(pg_temp.n('admin2'), 0::bigint, 'the 00:00 catch-up run tells nobody');
select is((select string_agg(c.period_start::text || '=' || c.generated_by || '/' || n.items, ', ' order by c.period_start)
           from public.project_cycles c
           cross join lateral (select count(*) as items from public.project_items i where i.cycle_id = c.id) n
           where c.project_id = pg_temp.fx('pg') and c.period_start > app.period_start('weekly', app.today_ist())),
  (select monday1 from outage)::text || '=schedule/1, ' || (select monday2 from outage)::text || '=schedule/1',
  'both missed weeks are made by the schedule, the item list copied into each');
select is((select array_agg((diff -> 'new' ->> 'period_start')::date order by id) from public.activity_log
           where entity = 'project_cycles' and entity_id = pg_temp.fx('pg') and action = 'generated'
             and meta ->> 'generated_by' = 'schedule'),
  array[(select monday1 from outage), (select monday2 from outage)], 'oldest first');
select app.client_work_alerts((select run_at from outage) + interval '8 hours');
select is((select string_agg(c.period_start::text || '=' || coalesce(a.kind, 'none'), ', ' order by c.period_start)
           from public.project_cycles c
           left join public.client_work_alerts a on a.entity_id = c.id and a.kind = 'cycle_generated'
           where c.project_id = pg_temp.fx('pg') and c.period_start > app.period_start('weekly', app.today_ist())),
  (select monday1 from outage)::text || '=none, ' || (select monday2 from outage)::text || '=cycle_generated',
  'at 08:00 IST the Admin is told of the running week only; the ended one is a cycle to decide');
select ok((select bool_or(title || ' ' || coalesce(body, '') like '%Bakery stories (Blue Bakery)%') from public.notifications
           where recipient_id = pg_temp.fx('admin2') and kind = 'cycle_generated'),
  'naming the project');
select app.cycle_close_prompt((select run_at from outage) + interval '8 hours 5 minutes');
select ok((pg_temp.last('admin2', 'items_to_decide')).body
            like '%Bakery stories (Blue Bakery) · ' || app.cycle_label('weekly', (select monday1 from outage)) || ': 1%',
  'which the 08:05 prompt lists, like any ended cycle');
select is(app.cycle_generate((select run_at from outage)), 0, 'a second run creates nothing');

-- Q12 (b). A cycle a carry makes in the night -----------------------------------------------------------
-- A client resumed today whose current cycles the 00:00 run has not made yet (the cycle job did not run
-- since); last month's cycles ended with their items open.
select pg_temp.clear();
insert into fx values
  ('admin3',   '00000000-0000-4000-8000-000000006906'),
  ('client_c', '00000000-0000-4000-8000-0000000069c2');
insert into auth.users (id, email) values (pg_temp.fx('admin3'), 'admin3@example.com');
insert into public.members (id, org_id, full_name, email, role, status, joined_at) values
  (pg_temp.fx('admin3'), pg_temp.fx('org'), 'Third Admin', 'admin3@example.com', 'admin', 'active', now());
insert into public.clients (id, org_id, name, state, admin_id, activated_at) values
  (pg_temp.fx('client_c'), pg_temp.fx('org'), 'Carry Cafe', 'paused', pg_temp.fx('admin3'), now());
select pg_temp.as_member('owner');
insert into fx values
  ('pk',  public.project_create(pg_temp.fx('client_c'), 'Cafe reels', 'monthly', null, null, '{}', array['Reel'])),
  ('pk2', public.project_create(pg_temp.fx('client_c'), 'Cafe posts', 'monthly', null, null, '{}', array['Post'])),
  ('pk3', public.project_create(pg_temp.fx('client_c'), 'Cafe menu', 'monthly', null, null, '{}', array['Menu']));
select public.client_activate(pg_temp.fx('client_c'));
select pg_temp.as_system();
create temporary table cm as
select (app.period_start('monthly', app.today_ist()) - interval '1 month')::date as last_month,
       app.period_start('monthly', app.today_ist()) as this_month;
grant select on cm to authenticated;
select app.cycle_create(pg_temp.project('pk'), (select last_month from cm), 'schedule', null);
select app.cycle_create(pg_temp.project('pk2'), (select last_month from cm), 'schedule', null);
select app.cycle_create(pg_temp.project('pk3'), (select last_month from cm), 'schedule', null);
select pg_temp.clear();
select pg_temp.as_member('owner');
select public.cycle_carry_decide(array(select id from public.project_items
  where cycle_id = (pg_temp.cycle_of('pk', (select last_month from cm))).id), 'carry_forward');
select public.cycle_carry_decide(array(select id from public.project_items
  where cycle_id = (pg_temp.cycle_of('pk3', (select last_month from cm))).id), 'carry_forward');
select pg_temp.as_member('admin3');
select public.cycle_carry_decide(array(select id from public.project_items
  where cycle_id = (pg_temp.cycle_of('pk2', (select last_month from cm))).id), 'carry_forward');
select pg_temp.as_system();
select is((select generated_by || '/' || (ready_armed_at = now())::text
           from public.project_cycles where id = (pg_temp.cycle_of('pk', (select this_month from cm))).id),
  'carry/true', 'the Owner''s carry makes the current cycle and arms its "cycle ready" notice');
select is((select generated_by || '/' || (ready_armed_at is null)::text
           from public.project_cycles where id = (pg_temp.cycle_of('pk2', (select this_month from cm))).id),
  'carry/true', 'an Admin''s own carry arms nothing (the actor)');
select is(pg_temp.n('admin3', 'carry_decided'), 2::bigint, 'Q14: the Owner''s carry decisions tell the Admin at once');
select is(pg_temp.n('admin3', 'cycle_generated'), 0::bigint, 'but "cycle ready" waits for the morning');
-- The Owner's carries as made at 02:00 IST (Cafe reels) and at 08:10 IST (Cafe menu).
update public.project_cycles set ready_armed_at = pg_temp.at(0, '02:00')
where id = (pg_temp.cycle_of('pk', (select this_month from cm))).id;
update public.project_cycles set ready_armed_at = pg_temp.at(0, '08:10')
where id = (pg_temp.cycle_of('pk3', (select this_month from cm))).id;
select app.client_work_alerts(pg_temp.at(0, '07:59'));
select is(pg_temp.n('admin3', 'cycle_generated'), 0::bigint, 'nothing before 08:00 IST');
select app.client_work_alerts(pg_temp.at(0, '08:00'));
select is(pg_temp.n('admin3', 'cycle_generated'), 1::bigint, 'at 08:00 IST the Admin is told, once');
select is((pg_temp.last('admin3', 'cycle_generated')).title,
  app.cycle_label('monthly', (select this_month from cm)) || ' is ready: Cafe reels (Carry Cafe)',
  'about the cycle the 02:00 carry made, never the one the Admin made');
select is((pg_temp.last('admin3', 'cycle_generated')).link,
  '/clients/' || pg_temp.fx('client_c') || '/projects/' || pg_temp.fx('pk'), 'opening its project');
select app.client_work_alerts(pg_temp.at(0, '08:15'));
select is(pg_temp.n('admin3', 'cycle_generated'), 1::bigint,
  'a cycle armed at 08:10 is not told at 08:15: one notice per Admin per morning');
select app.client_work_alerts(pg_temp.at(1, '08:00'));
select is(pg_temp.n('admin3', 'cycle_generated'),
  case when app.period_end('monthly', (select this_month from cm)) > app.today_ist() then 2 else 1 end::bigint,
  'it goes the next morning while its period is running (Cafe reels never again)');
select is((select count(*)::integer from public.client_work_alerts
           where kind = 'cycle_generated' and entity_id = (pg_temp.cycle_of('pk', (select this_month from cm))).id), 1,
  'each cycle once');

select * from finish();
rollback;
