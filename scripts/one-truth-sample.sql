-- scripts/one-truth-sample.sql: v3.1 sample data on the LOCAL database only (never staging or production),
-- for the "One truth" samples: the morning message, the end-of-day report and Today. Run after
-- `pnpm db:reset`:
--   docker exec -i supabase_db_maxoff psql -U postgres -d postgres -v ON_ERROR_STOP=1 < scripts/one-truth-sample.sql
-- Adds two Admins (Ravi, Asha), five Crew, three clients with deliverables (done today, overdue, on track,
-- due soon), tasks (completed, handed in past its deadline, overdue, created) and attendance (yesterday and
-- today: decided, waiting with a start, a proposed absence). Sign in as the seed Owner.
begin;
create temporary table fx (key text primary key, id uuid) on commit drop;
insert into fx values
  ('ravi', '50000000-0000-4000-8000-000000000001'), ('asha', '50000000-0000-4000-8000-000000000002'),
  ('kiran', '50000000-0000-4000-8000-000000000003'), ('lata', '50000000-0000-4000-8000-000000000004'),
  ('mohan', '50000000-0000-4000-8000-000000000005'), ('nisha', '50000000-0000-4000-8000-000000000006'),
  ('omar', '50000000-0000-4000-8000-000000000007'),
  ('owner', '10000000-0000-4000-8000-000000000001'),
  ('c_sharma', '51000000-0000-4000-8000-000000000001'), ('c_bakery', '51000000-0000-4000-8000-000000000002'),
  ('c_own', '51000000-0000-4000-8000-000000000003');
insert into fx select 'org', id from public.organizations limit 1;
grant all on fx to authenticated;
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
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
  perform set_config('role', 'postgres', true);
end;
$$;

insert into auth.users (id, email) select id, key || '@sample.local' from fx
where key in ('ravi', 'asha', 'kiran', 'lata', 'mohan', 'nisha', 'omar');
insert into public.members (id, org_id, full_name, email, role, status, joined_at) values
  (pg_temp.fx('ravi'),  pg_temp.fx('org'), 'Ravi',  'ravi@sample.local',  'admin', 'active', now() - interval '90 days'),
  (pg_temp.fx('asha'),  pg_temp.fx('org'), 'Asha',  'asha@sample.local',  'admin', 'active', now() - interval '90 days'),
  (pg_temp.fx('kiran'), pg_temp.fx('org'), 'Kiran', 'kiran@sample.local', 'staff', 'active', now() - interval '90 days'),
  (pg_temp.fx('lata'),  pg_temp.fx('org'), 'Lata',  'lata@sample.local',  'staff', 'active', now() - interval '90 days'),
  (pg_temp.fx('mohan'), pg_temp.fx('org'), 'Mohan', 'mohan@sample.local', 'staff', 'active', now() - interval '90 days'),
  (pg_temp.fx('nisha'), pg_temp.fx('org'), 'Nisha', 'nisha@sample.local', 'staff', 'active', now() - interval '90 days'),
  (pg_temp.fx('omar'),  pg_temp.fx('org'), 'Omar',  'omar@sample.local',  'staff', 'active', now() - interval '90 days');

insert into public.clients (id, org_id, name, state, admin_id, activated_at) values
  (pg_temp.fx('c_sharma'), pg_temp.fx('org'), 'Sharma Weddings', 'active', pg_temp.fx('ravi'), now()),
  (pg_temp.fx('c_bakery'), pg_temp.fx('org'), 'Blue Bakery',     'active', pg_temp.fx('asha'), now()),
  (pg_temp.fx('c_own'),    pg_temp.fx('org'), 'Studio Reel',     'draft',  null,               null);
update public.client_admin_assignments set from_at = now() - interval '30 days'
where client_id in (pg_temp.fx('c_sharma'), pg_temp.fx('c_bakery'));

select pg_temp.as_member('ravi');
select public.project_create(pg_temp.fx('c_sharma'), 'Wedding film', 'one_time', null, app.today_ist() + 10,
  '{}'::text[], array['Teaser cut', 'Highlights', 'Full film', 'Album design', 'Reels x3', 'Thank-you card', 'Drone edit', 'Same-day edit', 'Invite video']);
select pg_temp.as_member('asha');
select public.project_create(pg_temp.fx('c_bakery'), 'Menu reels', 'one_time', null, app.today_ist() + 10,
  '{}'::text[], array['Croissant reel', 'Cake reel', 'Story set', 'Menu photos']);
select pg_temp.as_member('owner');
select public.project_create(pg_temp.fx('c_own'), 'Showreel 2026', 'one_time', null, app.today_ist() + 10,
  '{}'::text[], array['Intro', 'Colour pass']);
select pg_temp.as_system();
create function pg_temp.item(t text) returns uuid language sql stable as $$ select id from public.project_items where title = t limit 1; $$;

-- Ravi: 4 done today, 3 overdue, 2 on track (one due in 2 days): Behind.
select pg_temp.as_member('ravi');
select public.item_mark_done(pg_temp.item(x)) from unnest(array['Teaser cut', 'Highlights', 'Album design', 'Thank-you card']) x;
select public.item_update(pg_temp.item(x), jsonb_build_object('planned_date', app.today_ist() - 3)) from unnest(array['Full film', 'Reels x3']) x;
select public.item_update(pg_temp.item('Drone edit'), jsonb_build_object('planned_date', app.today_ist() - 1));
select public.item_update(pg_temp.item('Same-day edit'), jsonb_build_object('planned_date', app.today_ist() + 2));
-- Asha: 2 done today, one due tomorrow: At risk.
select pg_temp.as_member('asha');
select public.item_mark_done(pg_temp.item(x)) from unnest(array['Croissant reel', 'Cake reel']) x;
select public.item_update(pg_temp.item('Story set'), jsonb_build_object('planned_date', app.today_ist() + 1));
-- The Owner's own client: one overdue.
select pg_temp.as_member('owner');
select public.item_update(pg_temp.item('Intro'), jsonb_build_object('planned_date', app.today_ist() - 2));
select pg_temp.as_system();

-- Tasks: completed today, handed in past its deadline (waiting for you, never overdue), overdue, on track.
create function pg_temp.task(t text, who text, due timestamptz) returns uuid language plpgsql as $$
declare v_id uuid;
begin
  perform pg_temp.as_member('owner');
  v_id := public.task_create(t, null, (select id from public.task_types where org_id = pg_temp.fx('org') and name = 'Normal'),
    null, 'medium', now() + interval '3 days', array[pg_temp.fx(who)], pg_temp.fx(who), null);
  perform pg_temp.as_system();
  update public.tasks set due_at = due where id = v_id;
  return v_id;
end;
$$;
select pg_temp.task('Colour grade the teaser', 'kiran', now() - interval '5 hours');
select pg_temp.task('Export album proofs', 'lata', now() - interval '1 day');
select pg_temp.task('Back up the card dumps', 'mohan', now() - interval '2 days');
select pg_temp.task('Label the drives', 'nisha', now() - interval '3 hours');
select pg_temp.task('Book the studio', 'omar', now() + interval '2 days');
update public.tasks set state = 'completed', completed_at = now() - interval '1 hour' where title = 'Colour grade the teaser';
update public.tasks set state = 'admin_approved', submitted_at = now() - interval '20 hours', admin_approved_at = now() - interval '2 hours'
where title = 'Export album proofs';

-- Attendance: yesterday decided (3 present, 1 absent, 1 on leave); today 3 started and waiting, 1 not started, 1 proposed absent.
insert into public.attendance_days (member_id, work_date, state, submitted_choice, submitted_at, final_status,
                                    proposed_by_system, decided_at, started_at)
select pg_temp.fx(k), app.today_ist() - 1, 'approved', c::public.attendance_choice, now() - interval '1 day',
       s::public.day_status, c is null, now() - interval '12 hours',
       case when s = 'present' then app.ist_day_start(app.today_ist() - 1) + interval '9 hours 40 minutes' end
from (values ('kiran', 'present', 'present'), ('lata', 'present', 'present'), ('mohan', 'present', 'present'),
             ('nisha', null, 'absent'), ('omar', 'leave', 'leave')) v(k, c, s);
insert into public.attendance_days (member_id, work_date, state, submitted_choice, submitted_at, proposed_by_system, started_at)
select pg_temp.fx(k), app.today_ist(), 'pending_review', 'present', now() - interval '3 hours', false,
       app.ist_day_start(app.today_ist()) + st::interval
from (values ('kiran', '9 hours 30 minutes'), ('lata', '9 hours 45 minutes'), ('mohan', '9 hours 55 minutes')) v(k, st);
insert into public.attendance_days (member_id, work_date, state) values (pg_temp.fx('nisha'), app.today_ist(), 'awaiting_choice');
commit;

select app.morning_message_text(app.morning_message_payload(id, now())) from public.organizations;

-- The advisor's escalated marker: Ravi was told about two of his overdue deliverables two days ago (E1's
-- notice), so the morning message reads "Ravi: 3 overdue · 2 escalated (told 2 days ago)".
insert into public.client_work_alerts (org_id, kind, entity_id, armed_for, sent_at, recipient_id, answers_at)
select i.org_id, 'item_overdue', i.id, i.planned_date, app.ist_day_start(app.today_ist() - 2) + interval '8 hours',
       '50000000-0000-4000-8000-000000000001', app.ist_day_start(app.today_ist() - 2)
from public.project_items i where i.title in ('Full film', 'Reels x3');

select app.morning_message_text(app.morning_message_payload(id, now())) from public.organizations;
