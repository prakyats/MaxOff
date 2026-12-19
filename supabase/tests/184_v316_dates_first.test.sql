-- v3.16 "Dates first" (owner 17 Dec 2026, Option B; migration v316_dates_first). The read behind Admin
-- Today's "Date N deliverables" card and its Set dates (my_undated_deliverables: an Admin gets only the
-- undated deliverables of the clients they run, never another Admin's, never a held project's, a dated or
-- a finished one; the Owner gets none, his own clients are never chased; Crew and a freelancer get
-- FORBIDDEN; anon and service_role have no execute). The Owner's 08:00 notice (one per Admin whose oldest
-- undated deliverable has gone 2 working days without a date, naming it; once a day; never Crew; never for
-- the Owner's own clients) and the working-day count it uses (weekly days off and holidays skipped).
-- (The Admin's daily notice: pgTAP 153.) Fixtures beside whatever else the database holds; both Admins
-- are the file's own. Neutral names only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner',  '10000000-0000-4000-8000-000000000001'),
  ('staff',  '10000000-0000-4000-8000-000000000003'),
  ('admin',  '00000000-0000-4000-8000-000000184001'),
  ('admin2', '00000000-0000-4000-8000-000000184002'),
  ('free',   '00000000-0000-4000-8000-000000184003'),
  ('mine',   '00000000-0000-4000-8000-000000184010'),
  ('theirs', '00000000-0000-4000-8000-000000184011'),
  ('owners', '00000000-0000-4000-8000-000000184012'),
  ('pm',     '00000000-0000-4000-8000-000000184020'),
  ('pt',     '00000000-0000-4000-8000-000000184021'),
  ('po',     '00000000-0000-4000-8000-000000184022'),
  ('ph',     '00000000-0000-4000-8000-000000184023'),
  ('cm',     '00000000-0000-4000-8000-000000184030'),
  ('ct',     '00000000-0000-4000-8000-000000184031'),
  ('co',     '00000000-0000-4000-8000-000000184032'),
  ('ch',     '00000000-0000-4000-8000-000000184033'),
  ('old',    '00000000-0000-4000-8000-000000184040'),
  ('new',    '00000000-0000-4000-8000-000000184041'),
  ('dated',  '00000000-0000-4000-8000-000000184042'),
  ('done',   '00000000-0000-4000-8000-000000184043'),
  ('held',   '00000000-0000-4000-8000-000000184044'),
  ('their',  '00000000-0000-4000-8000-000000184045'),
  ('edge',   '00000000-0000-4000-8000-000000184046'),
  ('own',    '00000000-0000-4000-8000-000000184047');
insert into fx select 'org', id from public.organizations limit 1;
grant select on fx to authenticated;

create function pg_temp.fx(k text) returns uuid language sql stable as $$ select id from fx where key = k; $$;
create function pg_temp.as_member(k text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', pg_temp.fx(k)::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.fx(k), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end;
$$;
create function pg_temp.as_system() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end;
$$;
-- This morning, 08:05 IST: inside the job's send window.
create function pg_temp.morning() returns timestamptz language sql stable as $$
  select (app.today_ist()::timestamp + time '08:05') at time zone 'Asia/Kolkata';
$$;

-- Every day a working day, so the notices do not depend on the weekday the suite runs on.
update public.org_settings set weekly_off_days = '{}' where org_id = pg_temp.fx('org');
delete from public.holidays where org_id = pg_temp.fx('org');

alter table public.projects disable trigger user;
alter table public.project_cycles disable trigger user;
alter table public.project_items disable trigger user;

insert into public.members (id, org_id, full_name, email, role, engagement, status, joined_at) values
  (pg_temp.fx('admin'), pg_temp.fx('org'), 'First Admin 184', 'first-admin-184@example.com', 'admin', 'permanent', 'active', now()),
  (pg_temp.fx('admin2'), pg_temp.fx('org'), 'Second Admin 184', 'second-admin-184@example.com', 'admin', 'permanent', 'active', now()),
  (pg_temp.fx('free'), pg_temp.fx('org'), 'Freelancer 184', null, 'staff', 'freelance', 'active', now());
insert into public.clients (id, org_id, name, state, admin_id, activated_at) values
  (pg_temp.fx('mine'),   pg_temp.fx('org'), 'Dates client 184 mine',   'active', pg_temp.fx('admin'),  now()),
  (pg_temp.fx('theirs'), pg_temp.fx('org'), 'Dates client 184 theirs', 'active', pg_temp.fx('admin2'), now()),
  (pg_temp.fx('owners'), pg_temp.fx('org'), 'Dates client 184 owners', 'active', pg_temp.fx('owner'),  now());
insert into public.projects (id, org_id, client_id, name, recurrence, delivery_date, state, created_by, held_at, held_by, hold_reason) values
  (pg_temp.fx('pm'), pg_temp.fx('org'), pg_temp.fx('mine'),   'Project 184 mine',   'monthly', null, 'in_progress', pg_temp.fx('owner'), null, null, null),
  (pg_temp.fx('ph'), pg_temp.fx('org'), pg_temp.fx('mine'),   'Project 184 held',   'monthly', null, 'in_progress', pg_temp.fx('owner'), now(), pg_temp.fx('owner'), 'Client away'),
  (pg_temp.fx('pt'), pg_temp.fx('org'), pg_temp.fx('theirs'), 'Project 184 theirs', 'monthly', null, 'in_progress', pg_temp.fx('owner'), null, null, null),
  (pg_temp.fx('po'), pg_temp.fx('org'), pg_temp.fx('owners'), 'Project 184 owners', 'monthly', null, 'in_progress', pg_temp.fx('owner'), null, null, null);
insert into public.project_cycles (id, org_id, project_id, period_start, period_end, label, state, generated_by)
select pg_temp.fx(c), pg_temp.fx('org'), pg_temp.fx(p), app.today_ist() - 10, app.today_ist() + 20, 'Now', 'open', 'manual'
from (values ('cm', 'pm'), ('ch', 'ph'), ('ct', 'pt'), ('co', 'po')) as x(c, p);
-- Mine: one undated for 5 days, one undated since now, one dated, one finished undated, one undated in a
-- held project. Theirs: one undated for 5 days, one for 1 day. The Owner's client: one undated for 5 days.
insert into public.project_items (id, org_id, project_id, cycle_id, origin_cycle_id, title, position, state, planned_date, created_at, overdue_armed_at, done_at, done_by, approved_at, approved_by) values
  (pg_temp.fx('old'),   pg_temp.fx('org'), pg_temp.fx('pm'), pg_temp.fx('cm'), pg_temp.fx('cm'), 'Reel 184 old',   'a', 'open', null, now() - interval '5 days', now() - interval '5 days', null, null, null, null),
  (pg_temp.fx('new'),   pg_temp.fx('org'), pg_temp.fx('pm'), pg_temp.fx('cm'), pg_temp.fx('cm'), 'Reel 184 new',   'b', 'open', null, now(), now(), null, null, null, null),
  (pg_temp.fx('dated'), pg_temp.fx('org'), pg_temp.fx('pm'), pg_temp.fx('cm'), pg_temp.fx('cm'), 'Reel 184 dated', 'c', 'open', app.today_ist() + 3, now() - interval '5 days', now() - interval '5 days', null, null, null, null),
  (pg_temp.fx('done'),  pg_temp.fx('org'), pg_temp.fx('pm'), pg_temp.fx('cm'), pg_temp.fx('cm'), 'Reel 184 done',  'd', 'approved', null, now() - interval '5 days', now() - interval '5 days', now() - interval '1 hour', pg_temp.fx('admin'), now(), pg_temp.fx('admin')),
  (pg_temp.fx('held'),  pg_temp.fx('org'), pg_temp.fx('ph'), pg_temp.fx('ch'), pg_temp.fx('ch'), 'Reel 184 held',  'a', 'open', null, now() - interval '5 days', now() - interval '5 days', null, null, null, null),
  (pg_temp.fx('their'), pg_temp.fx('org'), pg_temp.fx('pt'), pg_temp.fx('ct'), pg_temp.fx('ct'), 'Reel 184 theirs', 'a', 'open', null, now() - interval '5 days', now() - interval '5 days', null, null, null, null),
  (pg_temp.fx('edge'),  pg_temp.fx('org'), pg_temp.fx('pt'), pg_temp.fx('ct'), pg_temp.fx('ct'), 'Reel 184 edge',  'b', 'open', null, now() - interval '1 day', now() - interval '1 day', null, null, null, null),
  (pg_temp.fx('own'),   pg_temp.fx('org'), pg_temp.fx('po'), pg_temp.fx('co'), pg_temp.fx('co'), 'Reel 184 owners', 'a', 'open', null, now() - interval '5 days', now() - interval '5 days', null, null, null, null);

-- The read ------------------------------------------------------------------------------------------------
select pg_temp.as_member('admin');
select results_eq(
  $$ select item_id, project_name, client_name, cycle_label from public.my_undated_deliverables() $$,
  $$ values (pg_temp.fx('old'), 'Project 184 mine'::text, 'Dates client 184 mine'::text, 'Now'::text),
            (pg_temp.fx('new'), 'Project 184 mine', 'Dates client 184 mine', 'Now') $$,
  'an Admin: their own clients'' undated deliverables, oldest first (never dated, finished or held ones)');
select is((select since from public.my_undated_deliverables() where item_id = pg_temp.fx('old')),
  ((now() - interval '5 days') at time zone 'Asia/Kolkata')::date, 'with the day each has been undated since');
select pg_temp.as_member('admin2');
select results_eq($$ select item_id from public.my_undated_deliverables() $$,
  $$ values (pg_temp.fx('their')), (pg_temp.fx('edge')) $$,
  'the second Admin: only theirs, never the first Admin''s');
select pg_temp.as_member('owner');
select is((select count(*)::integer from public.my_undated_deliverables()), 0,
  'the Owner: none (a client he runs is never chased)');
select pg_temp.as_member('staff');
select throws_ok($$ select * from public.my_undated_deliverables() $$, 'P0001', null, 'Crew: refused');
select pg_temp.as_member('free');
select throws_ok($$ select * from public.my_undated_deliverables() $$, 'P0001', null, 'a freelancer: refused');
select pg_temp.as_system();
select ok(not has_function_privilege('anon', 'public.my_undated_deliverables()', 'execute')
  and not has_function_privilege('service_role', 'public.my_undated_deliverables()', 'execute')
  and has_function_privilege('authenticated', 'public.my_undated_deliverables()', 'execute'),
  'the read: authenticated only (anon and service_role have no execute)');
select ok((select p.prosecdef from pg_proc p where p.oid = 'public.my_undated_deliverables()'::regprocedure),
  'the read is security definer (filtered to the caller''s organisation and clients inside)');
select ok(not has_function_privilege('authenticated', 'app.undated_deliverables(uuid, date)', 'execute')
  and not has_function_privilege('authenticated', 'app.org_working_days_after(uuid, date, date)', 'execute'),
  'the helpers are internal (no execute for the API role)');

-- Working days ------------------------------------------------------------------------------------------
update public.org_settings set weekly_off_days = '{0}' where org_id = pg_temp.fx('org');
insert into public.holidays (org_id, date, name) values (pg_temp.fx('org'), date '2026-12-21', 'Holiday 184');
select is(app.org_working_days_after(pg_temp.fx('org'), date '2026-12-19', date '2026-12-22'), 1,
  'after Saturday up to Tuesday: Sunday (a weekly day off) and Monday (a holiday) are skipped');
select is(app.org_working_days_after(pg_temp.fx('org'), date '2026-12-17', date '2026-12-19'), 2,
  'after Thursday up to Saturday: two');
select is(app.org_working_days_after(pg_temp.fx('org'), date '2026-12-19', date '2026-12-19'), 0,
  'the same day: none');
update public.org_settings set weekly_off_days = '{}' where org_id = pg_temp.fx('org');
delete from public.holidays where org_id = pg_temp.fx('org');

-- The Owner's notice --------------------------------------------------------------------------------------
select ok(exists (select 1 from public.notification_kinds k where k.kind = 'deliverables_undated_owner'
                  and not k.actionable and not k.always_email and k.in_app),
  'the Owner''s kind: in-app and push, never email');
select lives_ok($$ select app.client_work_alerts(pg_temp.morning()) $$, 'the 08:00 job runs');
select results_eq(
  $$ select n.title, n.body, n.link from public.notifications n
     where n.kind = 'deliverables_undated_owner' and n.recipient_id = pg_temp.fx('owner')
       and n.payload ->> 'admin_id' in (pg_temp.fx('admin')::text, pg_temp.fx('admin2')::text)
     order by n.title $$,
  $$ values ('First Admin 184: 1 deliverable with no date for 2 working days'::text,
             format('Oldest: Reel 184 old (Dates client 184 mine), since %s.',
                    to_char(((now() - interval '5 days') at time zone 'Asia/Kolkata')::date, 'FMDD Mon')),
             '/reports'::text),
            ('Second Admin 184: 1 deliverable with no date for 2 working days',
             format('Oldest: Reel 184 theirs (Dates client 184 theirs), since %s.',
                    to_char(((now() - interval '5 days') at time zone 'Asia/Kolkata')::date, 'FMDD Mon')),
             '/reports') $$,
  'the Owner: one per Admin, counting only those 2 working days undated (not one since now or since yesterday), naming the oldest, opening Reports');
select is((select count(*)::integer from public.notifications n
           where n.kind = 'deliverables_undated_owner' and n.recipient_id <> pg_temp.fx('owner')),
  0, 'only the Owner gets it (never an Admin or Crew)');
select is((select count(*)::integer from public.notifications n
           where n.kind = 'deliverables_undated_owner' and n.body like '%Dates client 184 owners%'),
  0, 'never for a client the Owner runs');
select results_eq(
  $$ select n.recipient_id, n.title from public.notifications n
     where n.kind = 'deliverables_need_dates' and n.recipient_id in (pg_temp.fx('admin'), pg_temp.fx('admin2'))
     -- Both titles are the same: the recipient breaks the tie (the order was arbitrary, run 50334227577).
     order by n.title, n.recipient_id $$,
  $$ values (pg_temp.fx('admin'), '2 deliverables need a date'::text),
            (pg_temp.fx('admin2'), '2 deliverables need a date') $$,
  'and each Admin their own daily notice (the held project''s left out)');
select lives_ok($$ select app.client_work_alerts(pg_temp.morning() + interval '10 minutes') $$, 'a second run');
select is((select count(*)::integer from public.notifications n
           where n.kind = 'deliverables_undated_owner'
             and n.payload ->> 'admin_id' in (pg_temp.fx('admin')::text, pg_temp.fx('admin2')::text)),
  2, 'no duplicate: once per Admin per day');

select * from finish();
rollback;
