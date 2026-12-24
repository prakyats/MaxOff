-- The calm Alerts (23 Dec 2026, migration calm_alerts_waiting): notifications_inbox_page() says which lines
-- still wait for the reader (the hourglass) and, once a page, the team's names (first names in the list).
-- Every request is made and decided by its own transition function, as each person: true while the reader has
-- to decide it, false once it is decided, false for whoever it does not wait for. A comment written after a
-- hand-in does not hide that the task waits; the nightly absences follow the days of their own run. The names:
-- the Owner and Admins, first row of each page, active people only; never the Crew. What an entry is about, and
-- whether an older one of its kind, person and day is still to come. Neutral names only.
begin;
\ir lib/lock-job-tables.psql
create extension if not exists pgtap with schema extensions;
select plan(51);

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner',  '10000000-0000-4000-8000-000000000001'),
  ('admin',  '10000000-0000-4000-8000-000000000002'),
  ('staff',  '10000000-0000-4000-8000-000000000003'),
  ('admin2', '00000000-0000-4000-8000-000000022701'),
  ('gone',   '00000000-0000-4000-8000-000000022702'),
  ('quiet',  '00000000-0000-4000-8000-000000022703');
insert into fx select 'org', id from public.organizations limit 1;
grant all on fx to authenticated, anon;

create function pg_temp.fx(k text) returns uuid language sql stable as $$ select id from fx where key = k; $$;
create function pg_temp.keep(k text, v uuid) returns void language sql as $$
  insert into fx values (k, v) on conflict (key) do update set id = excluded.id; $$;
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
-- Whether any of the caller's lines about a record carries the hourglass (null when they have none).
create function pg_temp.waits(k text) returns boolean language sql as $$
  select bool_or(i.waiting)
  from public.notifications_inbox_page(false, null, null, 50) i
  join public.notifications n on n.id = i.id
  where n.entity_id = pg_temp.fx(k);
$$;

-- Every day a working day, so nothing here depends on the weekday; the seeded people start clean.
delete from public.holidays;
update public.org_settings set weekly_off_days = '{}', working_hours_on = false;
delete from public.notifications where recipient_id in (pg_temp.fx('owner'), pg_temp.fx('admin'), pg_temp.fx('staff'));
insert into auth.users (id, email)
select id, key || '-227@example.com' from fx where key in ('admin2', 'gone', 'quiet');
insert into public.members (id, org_id, full_name, email, role, status, joined_at, deactivated_at)
select pg_temp.fx(k), pg_temp.fx('org'), n, k || '-227@example.com', r::public.member_role, s::public.member_status,
       now() - interval '40 days', case when s = 'deactivated' then now() end
from (values ('admin2', 'Second Admin', 'admin', 'active'), ('gone', 'Left Person', 'staff', 'deactivated'),
             ('quiet', 'Quiet Person', 'staff', 'active')) as v(k, n, r, s);

-- 1. What the Owner decides ------------------------------------------------------------------------------
select pg_temp.as_member('staff');
select pg_temp.keep('leave', public.leave_submit('leave', app.today_ist() + 40, app.today_ist() + 41, 'A wedding'));
select pg_temp.keep('note', public.extra_work_note_submit('overtime', app.today_ist() - 1, 'Copied the memory cards', 90));
select pg_temp.keep('claim', public.expense_claim_submit(app.today_ist(), 120,
  (select l.id from public.list_items l where l.list_key = 'expense_category' and l.archived_at is null
   order by l.position limit 1), 'Auto'));
select pg_temp.keep('idea', public.task_request_create('A quieter intro'));

select pg_temp.as_member('owner');
select is(pg_temp.waits('leave'), true, 'a leave request waits for the Owner');
select is(pg_temp.waits('note'), true, 'an overtime note waits');
select is(pg_temp.waits('claim'), true, 'an expense claim waits');
select is(pg_temp.waits('idea'), true, 'a suggested task waits');
select is((select i.body from public.notifications_inbox_page(false, null, null, 50) i
           join public.notifications n on n.id = i.id where n.entity_id = pg_temp.fx('claim')) ~ '120', false,
  'the claim''s line still says no amount');

select public.leave_decide(pg_temp.fx('leave'), 'approve');
select public.extra_work_note_decide(pg_temp.fx('note'), 'no_comp_leave');
select public.expense_claim_decide(pg_temp.fx('claim'), 'reject', 'Already paid');
select public.task_request_decline(pg_temp.fx('idea'), 'Not now');
select is(pg_temp.waits('leave'), false, 'approved: the hourglass is gone');
select is(pg_temp.waits('note'), false, 'reviewed: gone');
select is(pg_temp.waits('claim'), false, 'rejected: gone');
select is(pg_temp.waits('idea'), false, 'declined: gone');

-- The person who asked reads the answers, and nothing there waits for them.
select pg_temp.as_member('staff');
select cmp_ok((select count(*) from public.notifications_inbox_page(false, null, null, 50)), '>=', 4::bigint, 'the Crew member has the four answers');
select is((select bool_or(waiting) from public.notifications_inbox_page(false, null, null, 50)), false, 'none of the Crew''s alerts waits for them');

-- Asking to leave early.
select pg_temp.as_system();
insert into fx select 'day', gen_random_uuid();
insert into public.attendance_days (id, member_id, work_date, started_at, state, submitted_choice, submitted_at)
values (pg_temp.fx('day'), pg_temp.fx('admin2'), app.today_ist() - 2, now() - interval '2 days', 'pending_review', 'present', now() - interval '2 days');
insert into fx select 'early', gen_random_uuid();
insert into public.early_leave_requests (id, org_id, member_id, day_id, reason, end_at)
values (pg_temp.fx('early'), pg_temp.fx('org'), pg_temp.fx('admin2'), pg_temp.fx('day'), 'A dentist', now());
select app.notify(array[pg_temp.fx('owner')], 'early_leave_requested', 'Second Admin asks to leave early', 'A dentist', '/approvals#early-leave',
                  'early_leave_requests', pg_temp.fx('early'), '{}'::jsonb, pg_temp.fx('admin2'));
select pg_temp.as_member('owner');
select is(pg_temp.waits('early'), true, 'someone asking to leave early waits for the Owner');
select pg_temp.as_system();
update public.early_leave_requests set state = 'lapsed' where id = pg_temp.fx('early');
select pg_temp.as_member('owner');
select is(pg_temp.waits('early'), false, 'once their day is over it does not');

-- 2. A task: first the Admin who checks it, then the Owner ------------------------------------------------
select pg_temp.as_member('admin');
select pg_temp.keep('task', public.task_create('Menu photos', null,
  (select tt.id from public.task_types tt where tt.archived_at is null order by tt.position limit 1),
  null, 'medium', now() + interval '2 days', array[pg_temp.fx('staff')], pg_temp.fx('staff'), pg_temp.fx('admin')));
select pg_temp.as_member('staff');
select public.task_acknowledge(pg_temp.fx('task'));
select public.task_submit_done(pg_temp.fx('task'));
select pg_temp.as_member('admin');
select is(pg_temp.waits('task'), true, 'handed in: it waits for the Admin who checks it');
-- A comment after the hand-in: the same line, its newest alert is the comment. (Everything here shares one
-- now(), so the hand-in's alert is set a moment after the others', to be the one just before the comment.)
select pg_temp.as_system();
update public.notifications set created_at = now() + interval '1 millisecond'
where recipient_id = pg_temp.fx('admin') and kind = 'task_submitted' and entity_id = pg_temp.fx('task');
insert into public.notifications (org_id, recipient_id, actor_id, kind, title, body, link, entity, entity_id, created_at)
values (pg_temp.fx('org'), pg_temp.fx('admin'), pg_temp.fx('staff'), 'task_comment', 'Comment on Menu photos', 'Second light added',
        '/tasks/' || pg_temp.fx('task'), 'tasks', pg_temp.fx('task'), now() + interval '2 milliseconds');
-- The other Admin was told too (they checked it before): it is not theirs to decide.
select app.notify(array[pg_temp.fx('owner')], 'task_comment', 'Comment on Menu photos', 'Asked', '/tasks/x', 'tasks', pg_temp.fx('task'), '{}'::jsonb, null);
insert into public.notifications (org_id, recipient_id, kind, title, link, entity, entity_id)
values (pg_temp.fx('org'), pg_temp.fx('admin2'), 'task_submitted', 'Done: Menu photos', '/tasks/x', 'tasks', pg_temp.fx('task'));
select pg_temp.as_member('admin');
select results_eq(
  $$ select i.kind, i.run_size, i.waiting from public.notifications_inbox_page(false, null, null, 50) i
     join public.notifications n on n.id = i.id where n.entity_id = pg_temp.fx('task') $$,
  $$ values ('task_comment'::text, 2, true) $$,
  'a comment after the hand-in: one line, and it still says the task waits');
select pg_temp.as_member('admin2');
select is(pg_temp.waits('task'), false, 'an Admin who does not check it has no hourglass, though they were told');
select pg_temp.as_member('owner');
select is(pg_temp.waits('task'), false, 'nor has the Owner yet; a comment alone is not a request');

select pg_temp.as_member('admin');
select public.task_review(pg_temp.fx('task'), 'approved');
select is(pg_temp.waits('task'), false, 'checked: it no longer waits for the Admin');
select pg_temp.as_member('owner');
select is(pg_temp.waits('task'), true, 'and waits for the Owner');
select pg_temp.as_system();
insert into public.notifications (org_id, recipient_id, kind, title, link, entity, entity_id, created_at)
values (pg_temp.fx('org'), pg_temp.fx('owner'), 'approval_reminder', 'Menu photos is waiting for your approval', '/tasks/' || pg_temp.fx('task'),
        'tasks', pg_temp.fx('task'), now() - interval '2 days');
insert into public.notifications (id, org_id, recipient_id, kind, title, link)
values ('00000000-0000-4000-8000-0000002270a1', pg_temp.fx('org'), pg_temp.fx('owner'), 'approval_reminder', '3 tasks waiting for your approval', '/approvals#tasks');
select pg_temp.as_member('owner');
select is((select array_agg(i.waiting) from public.notifications_inbox_page(false, null, null, 50) i
           where i.title = 'Menu photos is waiting for your approval'), array[true], 'a reminder about one task carries it while the task waits');
select is((select i.waiting from public.notifications_inbox_page(false, null, null, 50) i where i.id = '00000000-0000-4000-8000-0000002270a1'), false,
  'a reminder about several says so in words, without it');
select public.task_review(pg_temp.fx('task'), 'approved');
select is((select bool_or(i.waiting) from public.notifications_inbox_page(false, null, null, 50) i
           join public.notifications n on n.id = i.id where n.entity_id = pg_temp.fx('task')), false, 'approved: gone from every line about it');

-- 3. The nightly absences: each run's own days ------------------------------------------------------------
select pg_temp.as_system();
delete from public.attendance_days where member_id = pg_temp.fx('quiet');
select is((select count(*) from app.absent_check(app.today_ist() - 1) c where c.member_id = pg_temp.fx('quiet') and c.outcome = 'proposed_absent'), 1::bigint,
  'the job proposes an absence');
insert into fx select 'absent', n.id from public.notifications n
where n.kind = 'absent_proposed' and n.recipient_id = pg_temp.fx('owner') and n.created_at = now();
select is((select v.at from public.attendance_events v join public.attendance_days a on a.id = v.attendance_day_id
           where a.member_id = pg_temp.fx('quiet') and v.action = 'proposed_absent'),
          (select n.created_at from public.notifications n where n.id = pg_temp.fx('absent')), 'its events and its alert carry the same moment');
create function pg_temp.absent() returns boolean language sql as $$
  select i.waiting from public.notifications_inbox_page(false, null, null, 50) i where i.id = pg_temp.fx('absent');
$$;
-- Only the quiet person's day is left open, whoever else the seeded team holds.
update public.attendance_days a set state = 'approved', decided_at = now(), decided_by = pg_temp.fx('owner')
where a.state = 'pending_review' and a.proposed_by_system and a.member_id <> pg_temp.fx('quiet');
select pg_temp.as_member('owner');
select is(pg_temp.absent(), true, 'a proposed absence waits for the Owner');
select pg_temp.as_system();
-- Another night's run: its open day does not hold this alert.
insert into fx select 'other', gen_random_uuid();
insert into public.attendance_days (id, member_id, work_date, state, proposed_by_system, final_status)
values (pg_temp.fx('other'), pg_temp.fx('quiet'), app.today_ist() - 9, 'pending_review', true, 'absent');
insert into public.attendance_events (attendance_day_id, action, to_status, at)
values (pg_temp.fx('other'), 'proposed_absent', 'absent', now() - interval '8 days');
select pg_temp.as_member('owner');
select lives_ok(format($$ select public.attendance_decide(%L, 'approve') $$,
  (select a.id from public.attendance_days a where a.member_id = pg_temp.fx('quiet') and a.work_date = app.today_ist() - 1)), 'the Owner decides the day');
select is(pg_temp.absent(), false, 'decided: gone, though another night''s day is still open');
select pg_temp.as_member('admin');
select is((select bool_or(waiting) from public.notifications_inbox_page(false, null, null, 50)), false, 'an Admin has nothing of the Owner''s to decide');

-- 4. The names: once a page, the Owner and Admins, active people only -------------------------------------
create function pg_temp.names(p_after uuid default null) returns text[] language sql as $$
  select i.roster from public.notifications_inbox_page(false,
    (select n.created_at from public.notifications n where n.id = p_after), p_after, 3) i limit 1;
$$;
create function pg_temp.later_names() returns bigint language sql as $$
  select count(*) from (select row_number() over () as n, i.roster from public.notifications_inbox_page(false, null, null, 50) i) x
  where x.n > 1 and x.roster is not null;
$$;
select pg_temp.as_system();
insert into fx select 'none', gen_random_uuid();
create temporary table team as select array_agg(m.full_name order by m.full_name) as names from public.members m where m.status = 'active';
grant select on team to authenticated;
select pg_temp.as_member('owner');
select is(pg_temp.names(), (select names from team), 'the Owner''s first row carries the active team''s names');
select is(pg_temp.later_names(), 0::bigint, 'and no other row');
select ok(not ('Left Person' = any (pg_temp.names())) and 'Quiet Person' = any (pg_temp.names()), 'someone who left is not on it');
select is(pg_temp.names((select i.id from public.notifications_inbox_page(false, null, null, 1) i)), (select names from team),
  'Show older''s first row carries them again');
select pg_temp.as_member('admin');
select is(pg_temp.names(), (select names from team), 'an Admin''s first row too');
select pg_temp.as_member('staff');
select is(pg_temp.names(), null, 'the Crew''s never does');
select is(pg_temp.later_names(), 0::bigint, 'on any row');

-- 5. What an entry is about, and whether more of the same are to come -------------------------------------
select pg_temp.as_system();
delete from public.notifications where recipient_id = pg_temp.fx('quiet');
-- One alert: whose doing, its kind, about which record, how many minutes before noon yesterday (IST).
create function pg_temp.told(p_actor text, p_kind text, p_record text, ago integer, p_read boolean default false)
returns void language sql as $$
  insert into public.notifications (org_id, recipient_id, actor_id, kind, title, link, entity, entity_id, created_at, read_at)
  values (pg_temp.fx('org'), pg_temp.fx('quiet'), pg_temp.fx(p_actor), p_kind, p_kind || ' ' || ago, '/tasks/x', 'tasks', pg_temp.fx(p_record),
          (app.today_ist() - 1 + time '12:00') at time zone 'Asia/Kolkata' - make_interval(mins => ago), case when p_read then now() end);
$$;
insert into fx values ('one', gen_random_uuid()), ('two', gen_random_uuid()), ('three', gen_random_uuid());
select pg_temp.told('admin', 'task_submitted', 'one', 1);
select pg_temp.told('staff', 'task_submitted', 'two', 2);
select pg_temp.told('admin', 'task_submitted', 'one', 3);
select pg_temp.told('admin', 'task_changed',   'two', 4);
select pg_temp.told('admin', 'task_submitted', 'one', 5, true);
select pg_temp.told(null,    'reminder_before_due', 'three', 6);
select pg_temp.told(null,    'reminder_before_due', 'one', 7);
select pg_temp.told('admin', 'task_submitted', 'two', 1440 + 5);
create function pg_temp.more(p_unread boolean, p_after uuid default null) returns text[] language sql as $$
  select array_agg(split_part(i.title, ' ', 2) || case when i.more then '+' else '' end order by i.created_at desc)
  from public.notifications_inbox_page(p_unread, (select n.created_at from public.notifications n where n.id = p_after), p_after, 50) i;
$$;
select pg_temp.as_member('quiet');
select results_eq(
  $$ select i.record = pg_temp.fx('one') from public.notifications_inbox_page(false, null, null, 3) i $$,
  $$ values (true), (false), (true) $$, 'each entry says what it is about: the same task twice is one task');
select is(pg_temp.more(false), array['1+', '2', '3+', '4', '5', '6', '7', '1445'],
  'more: an older one of the same kind, by the same person, on the same day; another kind, person or day is not, nor a job''s');
select is((select array_agg(i.more order by i.created_at desc) from public.notifications_inbox_page(false, null, null, 1) i), array[true],
  'said on a page that does not hold it');
select is(pg_temp.more(true), array['1+', '2', '3', '4', '6', '7', '1445'], 'under Unread only the unread ones are to come');
select is((pg_temp.more(false, (select i.id from public.notifications_inbox_page(false, null, null, 1) i)))[1:2], array['2', '3+'], 'Show older counts on from its own rows');
-- Two people's alerts about one record stand as one entry: its number is nobody's own.
select pg_temp.as_system();
select pg_temp.told('admin', 'task_comment', 'three', 20);
select pg_temp.told('staff', 'task_comment', 'three', 21);
select pg_temp.told('admin', 'task_comment', 'two', 22);
select pg_temp.told('admin', 'task_comment', 'two', 23);
select pg_temp.as_member('quiet');
select results_eq(
  $$ select i.title, i.run_size, i.one_actor from public.notifications_inbox_page(false, null, null, 50) i where i.kind = 'task_comment' $$,
  $$ values ('task_comment 20', 2, false), ('task_comment 22', 2, true) $$, 'one_actor: two of one person''s are; one each of two people''s are not');
-- The page is cut before anything is counted: one at a time says what all at once does, whole runs and all.
create function pg_temp.one_by_one(p_unread boolean) returns jsonb language plpgsql as $$
declare v_at timestamptz; v_id uuid; v_row record; v_all jsonb := '[]';
begin
  loop
    select i.* into v_row from public.notifications_inbox_page(p_unread, v_at, v_id, 1) i;
    exit when not found;
    v_all := v_all || (to_jsonb(v_row) - 'roster');
    v_at := v_row.created_at; v_id := v_row.id;
  end loop;
  return v_all;
end $$;
select is(pg_temp.one_by_one(false), (select jsonb_agg(to_jsonb(i) - 'roster' order by i.created_at desc, i.id desc) from public.notifications_inbox_page(false, null, null, 50) i),
  'a page of one after another says the same as one page');
select is(pg_temp.one_by_one(true), (select jsonb_agg(to_jsonb(i) - 'roster' order by i.created_at desc, i.id desc) from public.notifications_inbox_page(true, null, null, 50) i),
  'under Unread too');
select pg_temp.as_member('owner');
select is((select i.record from public.notifications_inbox_page(false, null, null, 50) i where i.id = pg_temp.fx('absent')), null,
  'an alert about no one record has none');
select is((select i.more from public.notifications_inbox_page(false, null, null, 50) i where i.id = pg_temp.fx('absent')), false,
  'and nobody caused it: nothing of theirs is to come');
select is((select count(*) from public.notifications_inbox_page(false, null, null, 50) i where i.more is null), 0::bigint, 'more is always yes or no');

-- 6. The same function as before: who may call it, how it runs --------------------------------------------
select pg_temp.as_system();
select is((select p.prosecdef from pg_proc p where p.oid = 'public.notifications_inbox_page(boolean, timestamptz, uuid, integer)'::regprocedure), false,
  'it runs as the caller, under their row policies');
select ok(has_function_privilege('authenticated', 'public.notifications_inbox_page(boolean, timestamptz, uuid, integer)', 'execute')
          and has_function_privilege('service_role', 'public.notifications_inbox_page(boolean, timestamptz, uuid, integer)', 'execute'),
  'signed-in people and the server may call it');
select ok(not has_function_privilege('anon', 'public.notifications_inbox_page(boolean, timestamptz, uuid, integer)', 'execute'), 'nobody signed out');
select is((select array_agg(a.name order by a.ord) from pg_proc p,
             unnest(p.proargnames, p.proargmodes) with ordinality as a(name, mode, ord)
           where p.oid = 'public.notifications_inbox_page(boolean, timestamptz, uuid, integer)'::regprocedure and a.mode = 't'),
  array['id', 'kind', 'title', 'body', 'link', 'created_at', 'run_size', 'run_kinds', 'run_unread', 'actor_id', 'actor_name',
        'actor_avatar_file_id', 'waiting', 'record', 'more', 'one_actor', 'roster'], 'the released app''s columns in their places, the five new ones last');
update public.members set status = 'deactivated', deactivated_at = now() where id = pg_temp.fx('admin2');
select pg_temp.as_member('admin2');
select is((select count(*) from public.notifications_inbox_page(false, null, null, 50)), 0::bigint, 'an account switched off reads nothing');

select * from finish();
rollback;
