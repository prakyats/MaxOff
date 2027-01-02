-- v5.1.3 "Leaving early on one line" (owner, 31 Dec 2026; migration leaving_early_one_line; WORKFLOWS §1 "Once the
-- day is over"). An ask to leave early is over on a later IST date, at or past the person's end time as it is now
-- (Stay until included, never the end kept with the ask), or once they left without an answer. From then on its
-- line is settled by early_leave_settle(): the ask, and its day if that still waits. attendance_decide() never
-- touches an ask, whenever its send arrives. Stay is refused; an end that is there is never touched; the person
-- hears the day and the ask once each; each line is counted once. Every path, each role refused. Fixed dates in March 2025, at the times
-- app.now()'s test clock says. Neutral names only.
begin;
\ir lib/lock-job-tables.psql
create extension if not exists pgtap with schema extensions;
select plan(74);

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner', '10000000-0000-4000-8000-000000000001'),
  ('admin', '10000000-0000-4000-8000-000000000002'),
  ('staff', '10000000-0000-4000-8000-000000000003');
insert into fx select 'org', id from public.organizations limit 1;
grant select on fx to authenticated, anon;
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
create function pg_temp.ist(t text) returns timestamptz language sql immutable as $$
  select t::timestamp at time zone 'Asia/Kolkata';
$$;
create function pg_temp.at(t text) returns void language sql as $$
  select set_config('app.test_now', pg_temp.ist(t)::text, true);
$$;
-- A started day of March 2025, and an ask at 4:00 pm on it ('d3' and 'a3' for the 3rd).
create function pg_temp.made(n integer, ended text default null, left_at text default null, state text default 'waiting',
                             k text default 'staff')
returns void language plpgsql as $$
declare
  v_date text := '2025-03-' || lpad(n::text, 2, '0');
  v_day uuid;
  v_ask uuid;
begin
  insert into public.attendance_days (member_id, work_date, state, submitted_choice, submitted_at, started_at, ended_at, end_not_recorded)
  values (pg_temp.fx(k), v_date::date, 'pending_review', 'present', pg_temp.ist(v_date || ' 10:00'), pg_temp.ist(v_date || ' 10:00'),
          pg_temp.ist(ended), ended is null)
  returning id into v_day;
  insert into public.early_leave_requests (org_id, member_id, day_id, requested_at, reason, end_at, state, left_at)
  values (pg_temp.fx('org'), pg_temp.fx(k), v_day, pg_temp.ist(v_date || ' 16:00'), 'Doctor', pg_temp.ist(v_date || ' 18:00'),
          state, pg_temp.ist(left_at))
  returning id into v_ask;
  insert into fx values ('d' || n, v_day), ('a' || n, v_ask);
end;
$$;
create function pg_temp.day(n integer) returns text language sql stable as $$
  select row(d.state, d.final_status, to_char(d.ended_at at time zone 'Asia/Kolkata', 'DD HH24:MI'), d.end_not_recorded)::text
  from public.attendance_days d where d.id = pg_temp.fx('d' || n);
$$;
create function pg_temp.ask(n integer) returns text language sql stable as $$
  select e.state || case when e.decided_by = pg_temp.fx('owner') then ' by the Owner' else '' end
  from public.early_leave_requests e where e.id = pg_temp.fx('a' || n);
$$;
-- What the person was told about the day and its ask, in the order it was written.
create function pg_temp.told(n integer) returns text language sql stable as $$
  select coalesce(string_agg(x.kind || ': ' || x.title || coalesce(' / ' || x.body, ''), ' | ' order by x.created_at, x.kind), 'nothing')
  from public.notifications x
  where x.recipient_id = pg_temp.fx('staff') and x.entity_id in (pg_temp.fx('d' || n), pg_temp.fx('a' || n));
$$;
-- The ask's own history, and how often the day's end was written down.
create function pg_temp.kept(n integer) returns text language sql stable as $$
  select (select coalesce(string_agg(l.action, ',' order by l.id), '') from public.activity_log l
          where l.entity = 'early_leave_requests' and l.entity_id = pg_temp.fx('a' || n) and l.action <> 'insert')
         || ' / ' ||
         (select count(*) from public.attendance_events v where v.attendance_day_id = pg_temp.fx('d' || n) and v.action = 'ended')
         || ' end';
$$;
-- "days waiting, asks counted beside them", for the API's caller.
create function pg_temp.badge() returns text language sql stable as $$
  select pending_days || ' + ' || pending_early_leaves from public.session_bundle();
$$;
grant execute on function pg_temp.badge() to authenticated;

-- Only this file's days and asks count here.
delete from public.approval_reminder_sends;
delete from public.early_leave_requests;
update public.attendance_days set state = 'approved', final_status = coalesce(final_status, 'present'),
  decided_by = pg_temp.fx('owner'), decided_at = now() where state = 'pending_review';
update public.org_settings set working_hours_on = true, work_start_time = '10:00', work_end_time = '18:00' where org_id = pg_temp.fx('org');

-- 1. Who may call what --------------------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'app.early_leave_over(uuid)', 'execute'), 'anon may not ask whether a day is over');
select ok(not has_function_privilege('anon', 'public.early_leave_over(public.early_leave_requests)', 'execute'), 'nor through the API');
select ok(not has_function_privilege('anon', 'public.early_leave_settle(uuid, text, public.day_status, text, text, text)', 'execute'),
  'nor settle one');
select is((select prosecdef from pg_proc where oid = 'public.early_leave_over(public.early_leave_requests)'::regprocedure), false,
  'the column reads as the caller');

-- 2. When an ask is over ------------------------------------------------------------------------------
select pg_temp.made(3);
select pg_temp.at('2025-03-03 17:59');
select is(app.early_leave_over(pg_temp.fx('a3')), false, 'a minute before their end time it still waits');
select pg_temp.at('2025-03-03 18:00');
select is(app.early_leave_over(pg_temp.fx('a3')), true, 'at their end time it is over');
update public.attendance_days set stay_until = pg_temp.ist('2025-03-03 20:00') where id = pg_temp.fx('d3');
select is(app.early_leave_over(pg_temp.fx('a3')), false, 'a Stay until set since moves the end: it waits again, whatever end the ask kept');
select pg_temp.at('2025-03-03 20:00');
select is(app.early_leave_over(pg_temp.fx('a3')), true, 'until that time');
update public.attendance_days set stay_until = null where id = pg_temp.fx('d3');
-- A shoot later that day moves it too.
insert into public.task_types (org_id, name, kind, shows_on_calendar, has_location, position)
values (pg_temp.fx('org'), 'Type 281', 'event', true, false, 'z281');
insert into fx select 'type', id from public.task_types where org_id = pg_temp.fx('org') and name = 'Type 281';
insert into public.tasks (org_id, title, task_type_id, priority, due_at, state, event_date, event_start_at, event_end_at, created_by, primary_owner_id)
select pg_temp.fx('org'), 'Shoot 281', pg_temp.fx('type'), 'medium', pg_temp.ist('2025-03-03 21:00'), 'todo', '2025-03-03',
       pg_temp.ist('2025-03-03 19:00'), pg_temp.ist('2025-03-03 21:00'), pg_temp.fx('owner'), pg_temp.fx('staff');
insert into public.task_assignees (task_id, member_id, is_primary)
select t.id, pg_temp.fx('staff'), true from public.tasks t where t.title = 'Shoot 281';
select is(app.early_leave_over(pg_temp.fx('a3')), false, 'a shoot until 9:00 pm moves it as well');
select pg_temp.at('2025-03-04 00:00');
select is(app.early_leave_over(pg_temp.fx('a3')), true, 'and on the next IST day it is over in any case');
select pg_temp.at('2025-03-05 15:00');
select pg_temp.made(5, '2025-03-05 16:40', '2025-03-05 16:40', 'left_unanswered');
select is(app.early_leave_over(pg_temp.fx('a5')), true, 'left without an answer is over at once');
select is(app.early_leave_over('00000000-0000-4000-8000-0000000281ff'), false, 'no such ask: false');

-- 3. The column, per role -----------------------------------------------------------------------------
select pg_temp.as_member('owner');
select is((select e.early_leave_over from public.early_leave_requests e where e.id = pg_temp.fx('a3')), true, 'the Owner reads it on the row');
select pg_temp.as_member('staff');
select is((select e.early_leave_over from public.early_leave_requests e where e.id = pg_temp.fx('a3')), true, 'the person on their own');
select pg_temp.as_member('admin');
select is((select count(*) from public.early_leave_requests e where e.id = pg_temp.fx('a3')), 0::bigint, 'an Admin does not see the row');
select is(public.early_leave_over(jsonb_populate_record(null::public.early_leave_requests, jsonb_build_object('id', pg_temp.fx('a3')))),
  false, 'and a row made up with its id says nothing');
select pg_temp.as_system();

-- 4. Counted once -------------------------------------------------------------------------------------
select pg_temp.as_member('owner');
select is(pg_temp.badge(), '0 + 2', 'two waiting days with an ask that is over are two, counted with the asks');
select pg_temp.as_system();
select is((select row(w ->> 'attendance', w ->> 'early_leave')::text from app.decisions_waiting(pg_temp.fx('org')) w), '(2,0)',
  'the same in the one count of what waits');
select pg_temp.at('2025-03-03 17:00');
select pg_temp.as_member('owner');
select is(pg_temp.badge(), '1 + 2', 'one that still waits counts beside its day: two decisions');
select pg_temp.as_member('admin');
select is((select row(pending_days, pending_early_leaves)::text from public.session_bundle()), '(,0)', 'an Admin: nothing');
select pg_temp.as_system();
select is((select row(w ->> 'attendance', w ->> 'early_leave')::text from app.decisions_waiting(pg_temp.fx('org')) w), '(2,1)',
  'the same in the one count');

-- 5. Each role refused --------------------------------------------------------------------------------
select pg_temp.at('2025-03-06 11:00');
select pg_temp.as_member('admin');
select throws_ok(format($$ select public.early_leave_settle(%L, 'approve') $$, pg_temp.fx('a3')), 'P0001', 'FORBIDDEN',
  'an Admin cannot settle the line');
select throws_ok(format($$ select public.early_leave_decide(%L, 'approve') $$, pg_temp.fx('a3')), 'P0001', 'FORBIDDEN',
  'nor the ask alone');
select pg_temp.as_member('staff');
select throws_ok(format($$ select public.early_leave_settle(%L, 'correct', 'present', 'I was there') $$, pg_temp.fx('a3')), 'P0001', 'FORBIDDEN',
  'the person cannot settle their own');
select throws_ok(format($$ select public.early_leave_decide(%L, 'approve') $$, pg_temp.fx('a3')), 'P0001', 'FORBIDDEN',
  'nor the ask alone');
select pg_temp.as_system();
select is(pg_temp.ask(3), 'waiting', 'nothing moved');
select pg_temp.as_member('owner');
select throws_ok(format($$ select public.early_leave_settle(%L, 'stay') $$, pg_temp.fx('a3')), 'P0001', 'VALIDATION', 'approve or correct, nothing else');
select throws_ok(format($$ select public.early_leave_settle(%L, 'correct', 'half_day') $$, pg_temp.fx('a3')), 'P0001', 'VALIDATION', 'a correction needs a reason');
select throws_ok($$ select public.early_leave_settle('00000000-0000-4000-8000-0000000281ff', 'approve') $$, 'P0001', 'NOT_FOUND', 'an unknown one is not found');
select pg_temp.as_system();

-- 6. Approve the line: never ended ---------------------------------------------------------------------
select pg_temp.as_member('owner');
select is(public.early_leave_settle(pg_temp.fx('a3'), 'approve'), 'approved', 'the Owner approves the line');
select pg_temp.as_system();
select is(pg_temp.day(3), '(approved,present,"03 16:00",f)', 'the day is approved, and ended when they asked');
select is(pg_temp.ask(3), 'approved by the Owner', 'and the ask is approved with it');
select ok(pg_temp.told(3) like 'attendance_decided: % approved as Present | early_leave_decided: Your early leave was approved / Your day ended at 4 pm.',
  'they hear both, once each: the day, and when it ended');
select is(pg_temp.kept(3), 'approved / 1 end', 'each written down once');
select pg_temp.as_member('owner');
select throws_ok(format($$ select public.early_leave_decide(%L, 'approve') $$, pg_temp.fx('a3')), 'P0001', 'INVALID_STATE',
  'an old page cannot answer it again');
select throws_ok(format($$ select public.early_leave_settle(%L, 'approve') $$, pg_temp.fx('a3')), 'P0001', 'INVALID_STATE',
  'nor can the line be settled twice');
select pg_temp.as_system();
select is((select count(*) from public.notification_deliveries d join public.notifications n on n.id = d.notification_id
           where n.recipient_id = pg_temp.fx('staff') and n.entity_id in (pg_temp.fx('d3'), pg_temp.fx('a3'))), 2::bigint, 'a push each');

-- 7. Approve the line: left without an answer, and ended after midnight ----------------------------------
select pg_temp.as_member('owner');
select is(public.early_leave_settle(pg_temp.fx('a5'), 'approve'), 'approved', 'a day they left without an answer');
select pg_temp.as_system();
select is(pg_temp.day(5), '(approved,present,"05 16:40",f)', 'keeps the end they tapped');
select is(pg_temp.ask(5), 'approved by the Owner', 'its ask is approved');
select ok(pg_temp.told(5) like '% | early_leave_decided: Your early leave was approved / You left at 4:40 pm.', 'with when they left');
select is(pg_temp.kept(5), 'approved / 0 end', 'and no end is written down again');
select pg_temp.made(6, '2025-03-07 01:10');
select pg_temp.at('2025-03-07 11:00');
select pg_temp.as_member('owner');
select public.early_leave_settle(pg_temp.fx('a6'), 'approve');
select pg_temp.as_system();
select is(pg_temp.day(6) || ' ' || pg_temp.ask(6), '(approved,present,"07 01:10",f) approved by the Owner', 'asked, worked on past midnight and ended: that end stays');
select ok(pg_temp.told(6) like '% | early_leave_decided: Your early leave was approved / Your day ended at 1:10 am.', 'and the message says it');

-- 8. Correct the line ----------------------------------------------------------------------------------
select pg_temp.made(7);
select pg_temp.at('2025-03-08 11:00');
select pg_temp.as_member('owner');
select is(public.early_leave_settle(pg_temp.fx('a7'), 'correct', 'half_day', 'Left at four', 'afternoon'), 'corrected',
  'the Owner corrects it, with the half that was off');
select pg_temp.as_system();
select is(pg_temp.day(7), '(corrected,half_day,,t)', 'start and end stay as tapped: no end is made up');
select is(pg_temp.ask(7), 'corrected by the Owner', 'the ask is settled as corrected');
select is(pg_temp.kept(7), 'corrected / 0 end', 'once');
select ok(pg_temp.told(7) like 'attendance_decided: % corrected to Half day (afternoon off) / Left at four', 'they hear the correction, and nothing else');
-- The released app's Correct… on "Left early, not answered" (early_leave_decide), and the line's on one never answered.
select pg_temp.made(10, '2025-03-10 16:40', '2025-03-10 16:40', 'left_unanswered');
select pg_temp.made(11);
select pg_temp.at('2025-03-12 11:00');
select pg_temp.as_member('owner');
select is(public.early_leave_decide(pg_temp.fx('a10'), 'correct', 'half_day', 'Half'), 'corrected', 'the ask corrected from an old page');
select is(public.early_leave_settle(pg_temp.fx('a11'), 'correct', 'absent', 'Left at noon'), 'corrected', 'also one never answered');
select pg_temp.as_system();
select is(pg_temp.kept(10) || ', ' || pg_temp.kept(11), 'corrected / 0 end, corrected / 0 end', 'written down once each');
select ok(pg_temp.told(10) like 'attendance_decided: %' and pg_temp.told(10) not like '%|%', 'one message');

-- 9. An ask that still waits is not the day's ---------------------------------------------------------
select pg_temp.made(13);
select pg_temp.at('2025-03-13 17:00');
select pg_temp.as_member('owner');
select public.attendance_decide(pg_temp.fx('d13'), 'approve');
select pg_temp.as_system();
select is(pg_temp.day(13) || ' ' || pg_temp.ask(13), '(approved,present,,t) waiting', 'the day approved at five leaves the ask waiting and the day open');
select ok(pg_temp.told(13) like 'attendance_decided: %' and pg_temp.told(13) not like '%|%', 'they hear the day, as today');
select pg_temp.as_member('owner');
select is(pg_temp.badge(), '0 + 1', 'it counts by itself');
select throws_ok(format($$ select public.early_leave_decide(%L, 'correct', 'half_day', 'x') $$, pg_temp.fx('a13')), 'P0001', 'INVALID_STATE',
  'Correct is not offered while it waits');
select throws_ok(format($$ select public.early_leave_settle(%L, 'approve') $$, pg_temp.fx('a13')), 'P0001', 'INVALID_STATE',
  'and there is no line to settle yet');

-- 10. The day approved before, the ask never answered: still there, and answered alone ------------------
select pg_temp.at('2025-03-13 18:00');
select is(pg_temp.badge(), '0 + 1', 'their day over: it still waits, once');
select pg_temp.as_system();
select is((select w ->> 'total' from app.decisions_waiting(pg_temp.fx('org')) w),
  (select (sum(value::integer))::text from app.decisions_waiting(pg_temp.fx('org')) w, jsonb_each_text(w - 'total')), 'the total still adds up');
select pg_temp.as_member('owner');
select throws_ok(format($$ select public.early_leave_decide(%L, 'stay') $$, pg_temp.fx('a13')), 'P0001', 'INVALID_STATE',
  'Stay is refused once the day is over');
select throws_ok(format($$ select public.attendance_decide(%L, 'approve') $$, pg_temp.fx('d13')), 'P0001', 'INVALID_STATE',
  'the day itself is decided');
select is(public.early_leave_settle(pg_temp.fx('a13'), 'approve'), 'approved', 'Approve answers the ask alone');
select is(pg_temp.badge(), '0 + 0', 'and nothing waits');
select pg_temp.as_system();
select is(pg_temp.day(13), '(approved,present,"13 16:00",f)', 'the day ends when they asked, its decision as it was');
select ok(pg_temp.told(13) like '% | early_leave_decided: Your early leave was approved / Your day ended at 4 pm.',
  'no "You can leave" once the day is over');
select pg_temp.made(14);
select pg_temp.at('2025-03-14 17:00');
select pg_temp.as_member('owner');
select public.attendance_decide(pg_temp.fx('d14'), 'approve');
select pg_temp.at('2025-03-15 11:00');
select public.early_leave_settle(pg_temp.fx('a14'), 'correct', 'half_day', 'Left at four');
select pg_temp.as_system();
select is(pg_temp.ask(14), 'corrected by the Owner', 'or the day is corrected from it, and the ask with it');

-- 11. The day decided once it is over, from a place that doesn't show the ask: the ask stays ---------------
select pg_temp.made(18);
select pg_temp.made(19);
select pg_temp.at('2025-03-20 11:00');
select pg_temp.as_member('owner');
select public.attendance_decide(pg_temp.fx('d18'), 'approve');
select public.attendance_decide(pg_temp.fx('d19'), 'correct', 'half_day', 'Half the day');
select pg_temp.as_system();
select is(pg_temp.day(18) || ' ' || pg_temp.ask(18), '(approved,present,,t) waiting', 'approved: no end is made up, and the ask still waits');
select is(pg_temp.day(19) || ' ' || pg_temp.ask(19), '(corrected,half_day,,t) waiting', 'corrected: the same');
select ok(pg_temp.told(18) like 'attendance_decided: %' and pg_temp.told(18) not like '%|%', 'they hear the day alone');
select pg_temp.as_member('owner');
select is(pg_temp.badge(), '0 + 2', 'each has its line');
select public.early_leave_settle(pg_temp.fx('a19'), 'approve');
select pg_temp.as_system();
select is(pg_temp.day(19) || ' ' || pg_temp.ask(19), '(corrected,half_day,"19 16:00",f) approved by the Owner', 'approved on a corrected day: the correction stands, the end is when they asked');

-- 12. An old page's Approve on the ask of a day that still waits -----------------------------------------
select pg_temp.made(17);
select pg_temp.at('2025-03-18 11:00');
select pg_temp.as_member('owner');
select is(public.early_leave_decide(pg_temp.fx('a17'), 'approve'), 'approved', 'the released app approves the ask first');
select pg_temp.as_system();
select is(pg_temp.day(17), '(pending_review,,"17 16:00",f)', 'its day still waits, ended when they asked');

select * from finish();
rollback;
