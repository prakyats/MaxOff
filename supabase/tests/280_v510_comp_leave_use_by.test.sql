-- v5.1.0 "Use by" (migration 20261230150000_comp_leave_use_by): the Owner grants comp leave with a chosen last day, this
-- month's or the next one's. Roles, both dates, every other date, none given (the released app's call with its four
-- names), the same request key, the turn of the month and of the year, the balance's parts, the credit that ends first
-- used first (the form, the split day, the Owner's correction and edit), the dates on offer, Revoke, the leaving list;
-- and the same last day for an extra work note's grant.
-- The day is this file's own (`test.today`), so it holds on any day.
begin;
\ir lib/lock-job-tables.psql
create extension if not exists pgtap with schema extensions;
select plan(83);

-- Fixtures as 29: keep the organization, replace the people. Rolled back at the end.
delete from public.attendance_events;
delete from public.attendance_days;
delete from public.expense_claims;
delete from public.comp_leave_credit_uses;
delete from public.comp_leave_credits;
delete from public.extra_work_notes;
delete from public.leave_requests;
delete from public.session_events;
delete from public.activity_log;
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
-- 4A: task rows and coordinator rows reference members (a Playwright run leaves some behind).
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
delete from public.field_definitions;
delete from public.client_contacts;
delete from public.client_admin_assignments;
delete from public.client_brand;
delete from public.client_private;
delete from public.clients;
update public.organizations set logo_file_id = null;
delete from public.files;
-- v3.5 U4: a Playwright run can leave a closed month behind (closed_by -> members).
delete from public.month_snapshots;
delete from public.members;
delete from auth.identities;
delete from auth.users;
delete from public.activity_log;


create or replace function app.today_ist() returns date language sql stable set search_path = '' as $$
  select current_setting('test.today')::date;
$$;
create function pg_temp.on_day(d date) returns void language sql as $$ select set_config('test.today', d::text, true) $$;
grant execute on function pg_temp.on_day(date) to authenticated;
select pg_temp.on_day('2026-12-30');
delete from public.holidays;
update public.org_settings set weekly_off_days = array[0::smallint];

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner', '00000000-0000-4000-8000-000000028001'),
  ('admin', '00000000-0000-4000-8000-000000028002'),
  ('staff', '00000000-0000-4000-8000-000000028003'),
  ('other', '00000000-0000-4000-8000-000000028004'),
  ('split', '00000000-0000-4000-8000-000000028005'),
  ('edit',  '00000000-0000-4000-8000-000000028006'),
  ('any',   '00000000-0000-4000-8000-000000028007');
insert into fx select 'org', id from public.organizations limit 1;
grant select on fx to authenticated, anon, service_role;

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
create function pg_temp.as_system() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end;
$$;
create function pg_temp.err(q text) returns text language plpgsql as $$
declare v_code text; v_detail text;
begin
  execute q;
  return 'no error';
exception when others then
  get stacked diagnostics v_code = message_text, v_detail = pg_exception_detail;
  return v_code || ': ' || v_detail;
end;
$$;
grant execute on function pg_temp.err(text) to authenticated;
-- A grant with the names the app sends.
create function pg_temp.grant_it(k text, d numeric, by_date date, rk uuid default null) returns text language sql as $$
  select format('select public.comp_leave_grant(member_id => %L, days => %s, note => null, request_key => %L, use_by => %L)',
                pg_temp.fx(k), d, rk, by_date);
$$;
grant execute on function pg_temp.grant_it(text, numeric, date, uuid) to authenticated;
-- The member's credits, "days/used/reserved by end", the first to end first.
create function pg_temp.credits(k text) returns text language sql stable security definer as $$
  select string_agg(format('%s used %s asked %s by %s', c.days, c.used_days, c.reserved_days, c.expires_on), ' | '
                    order by c.expires_on, c.granted_at, c.id)
  from public.comp_leave_credits c where c.member_id = pg_temp.fx(k);
$$;

insert into auth.users (id, email) select id, key || '@example.com' from fx where key <> 'org';
insert into public.members (id, org_id, full_name, email, role, status, joined_at)
select pg_temp.fx(k), pg_temp.fx('org'), k, k || '@example.com', r::public.member_role, 'active', '2026-06-01 06:00+00'
from (values ('owner', 'owner'), ('admin', 'admin'), ('staff', 'staff'), ('other', 'staff'), ('split', 'staff'),
             ('edit', 'staff'), ('any', 'staff')) as v(k, r);
delete from public.activity_log;

-- One function of each name, for people signed in only ---------------------------------------------------------
select is((select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'comp_leave_grant'), 1::bigint,
  'one comp_leave_grant: nothing for PostgREST to confuse');
select is((select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'comp_leave_balance'), 1::bigint,
  'one comp_leave_balance');
select ok(not has_function_privilege('anon', 'public.comp_leave_grant(uuid, numeric, text, uuid, date)', 'execute')
      and not has_function_privilege('anon', 'public.comp_leave_balance(uuid)', 'execute')
      and has_function_privilege('authenticated', 'public.comp_leave_grant(uuid, numeric, text, uuid, date)', 'execute')
      and has_function_privilege('authenticated', 'public.comp_leave_balance(uuid)', 'execute'), 'signed in only');

-- Who may ----------------------------------------------------------------------------------------------------------
select pg_temp.as_member('staff');
select is(pg_temp.err(pg_temp.grant_it('staff', 1, '2027-01-31')) like 'FORBIDDEN%', true, 'Crew cannot grant with a last day');
select pg_temp.as_member('admin');
select is(pg_temp.err(pg_temp.grant_it('staff', 1, '2027-01-31')) like 'FORBIDDEN%', true, 'nor an Admin');

-- The two dates, and nothing else -------------------------------------------------------------------------------
select pg_temp.as_member('owner');
select lives_ok(pg_temp.grant_it('staff', 1, '2027-01-31'), 'the Owner grants a day until the end of next month');
select lives_ok(pg_temp.grant_it('staff', 0.5, '2026-12-31'), 'and half a day until the end of this one');
select lives_ok(format('select public.comp_leave_grant(member_id => %L, days => 0.5, note => null, request_key => %L)',
  pg_temp.fx('staff'), gen_random_uuid()), 'the released app''s call, with its four names');
select is(pg_temp.credits('staff'), '0.5 used 0.0 asked 0.0 by 2026-12-31 | 0.5 used 0.0 asked 0.0 by 2026-12-31 | 1.0 used 0.0 asked 0.0 by 2027-01-31',
  'each ends on its day; without a date it is this month''s last day');
select results_eq(
  $$ select n.title from public.notifications n where n.recipient_id = pg_temp.fx('staff') order by n.title $$,
  $$ values ('Comp leave granted: 1 day · use by 31 Jan'), ('Comp leave granted: ½ day · use by 31 Dec'), ('Comp leave granted: ½ day · use by 31 Dec') $$,
  'the person is told the chosen day') from pg_temp.as_system();
select pg_temp.as_member('owner');
select is(pg_temp.err(pg_temp.grant_it('staff', 1, d)), 'VALIDATION: Comp leave can be used by 31 Dec or 31 Jan. Reload and choose again.',
  format('%s is not one of the two', d))
from unnest(array['2026-12-30', '2027-01-01', '2027-01-30', '2027-02-01', '2027-02-28', '2027-12-31']::date[]) d;
select is(pg_temp.err(pg_temp.grant_it('staff', 1, '2026-11-30')), 'VALIDATION: The month has turned: 30 Nov is over. Reload and choose again.',
  'nor a day that is over');

-- The same request key -----------------------------------------------------------------------------------------------
select lives_ok(pg_temp.grant_it('other', 1, '2027-01-31', '00000000-0000-4000-8000-0000000280a1'), 'a grant with its key');
select lives_ok(pg_temp.grant_it('other', 1, '2027-01-31', '00000000-0000-4000-8000-0000000280a1'), 'sent again: the same grant');
select is(pg_temp.err(pg_temp.grant_it('other', 1, '2026-12-31', '00000000-0000-4000-8000-0000000280a1')),
  'CONFLICT: This grant was already made with a different last day. Reload and check.', 'the same key with another date is refused');
select is(pg_temp.err(pg_temp.grant_it('other', 1, null, '00000000-0000-4000-8000-0000000280a1')),
  'CONFLICT: This grant was already made with a different last day. Reload and check.', 'and with none, which means this month''s');
select is(pg_temp.err(pg_temp.grant_it('other', 0.5, '2027-01-31', '00000000-0000-4000-8000-0000000280a1')),
  'CONFLICT: This grant was already made with a different amount. Reload and check.', 'as with another amount');
select lives_ok(pg_temp.grant_it('other', 0.5, null, '00000000-0000-4000-8000-0000000280a2'), 'a grant with a key and no date');
select is(pg_temp.credits('other'), '0.5 used 0.0 asked 0.0 by 2026-12-31 | 1.0 used 0.0 asked 0.0 by 2027-01-31', 'one credit each');

-- A window left open over midnight on 31 December -----------------------------------------------------------------
select pg_temp.on_day('2026-12-31');
select lives_ok(pg_temp.grant_it('any', 0.5, '2026-12-31', '00000000-0000-4000-8000-0000000280a3'), 'on the 31st this month''s end is today');
select pg_temp.on_day('2027-01-01');
select is(pg_temp.err(pg_temp.grant_it('any', 1, '2026-12-31')), 'VALIDATION: The month has turned: 31 Dec is over. Reload and choose again.',
  '31 Dec sent after midnight is refused, never moved');
select lives_ok(pg_temp.grant_it('any', 1, '2027-01-31'), '31 Jan sent after midnight grants 31 Jan, as it showed');
select lives_ok(pg_temp.grant_it('any', 0.5, '2026-12-31', '00000000-0000-4000-8000-0000000280a3'), 'a retry of the 31st''s own grant is the same grant');
select lives_ok(format('select public.comp_leave_grant(member_id => %L, days => 0.5, request_key => %L)', pg_temp.fx('other'),
  '00000000-0000-4000-8000-0000000280a2'), 'and so is the released app''s retry, without a date');
select is(pg_temp.credits('any'), '0.5 used 0.0 asked 0.0 by 2026-12-31 | 1.0 used 0.0 asked 0.0 by 2027-01-31', 'nothing was granted twice');

-- Months of every length ------------------------------------------------------------------------------------------------
create function pg_temp.ends_on(d date) returns text language plpgsql as $$
declare v date; v_ok text := '';
begin
  perform pg_temp.on_day(d);
  for v in select g::date from generate_series(d - 40, d + 100, interval '1 day') g loop
    begin
      perform public.comp_leave_grant(pg_temp.fx('any'), 0.5, null, null, v);
      v_ok := v_ok || v || ' ';
    exception when sqlstate 'P0001' then null;
    end;
  end loop;
  return trim(v_ok);
end;
$$;
grant execute on function pg_temp.ends_on(date) to authenticated;
select is(pg_temp.ends_on(d), a || ' ' || b, format('on %s only %s and %s', d, a, b))
from (values ('2026-12-31'::date, '2026-12-31', '2027-01-31'), ('2027-01-01', '2027-01-31', '2027-02-28'), ('2027-01-31', '2027-01-31', '2027-02-28'),
             ('2028-01-30', '2028-01-31', '2028-02-29'), ('2028-02-29', '2028-02-29', '2028-03-31'), ('2027-04-30', '2027-04-30', '2027-05-31')) as v(d, a, b);
select pg_temp.on_day('2026-12-30');

-- The balance --------------------------------------------------------------------------------------------------------------
select pg_temp.as_member('staff');
select results_eq($$ select available_days, use_by, parts from public.comp_leave_balance() $$,
  $$ values (2.0::numeric, '2027-01-31'::date, '[{"days": 1.0, "use_by": "2026-12-31"}, {"days": 1.0, "use_by": "2027-01-31"}]'::jsonb) $$,
  'the sum, the latest last day, and the days of each, the first to end first');
select is(public.own_comp_leave() #> '{balance,parts}', '[{"days": 1.0, "use_by": "2026-12-31"}, {"days": 1.0, "use_by": "2027-01-31"}]'::jsonb,
  'the leave form''s one read has them too');
select is((public.own_comp_leave() -> 'dates') @> '[{"work_date": "2026-12-31", "available_days": 2.0}, {"work_date": "2027-01-01", "available_days": 1.0}]'::jsonb,
  true, 'the dates on offer go on into January, each with what is still valid then');
select is(public.own_comp_leave() #>> '{dates,-1,work_date}', '2027-01-30', 'to the last working day (31 January 2027 is a Sunday)');
select is(pg_temp.err(format('select * from public.comp_leave_balance(%L)', pg_temp.fx('other'))) like 'FORBIDDEN%', true, 'nobody reads another''s');
select pg_temp.as_member('admin');
select results_eq($$ select available_days, use_by, parts from public.comp_leave_balance() $$, $$ values (0::numeric, null::date, '[]'::jsonb) $$,
  'an Admin with none: nothing, no parts');
select is(pg_temp.err(format('select * from public.comp_leave_balance(%L)', pg_temp.fx('staff'))) like 'FORBIDDEN%', true, 'nor does an Admin');
select pg_temp.as_member('owner');
select is((select jsonb_array_length(parts) from public.comp_leave_balance(pg_temp.fx('other'))), 2, 'the Owner does');

-- The credit that ends first is used first, though the other was granted before it ------------------------
select pg_temp.as_system();
update public.comp_leave_credits set granted_at = now() - interval '3 days' where member_id = pg_temp.fx('staff') and expires_on = '2027-01-31';
select pg_temp.as_member('staff');
select lives_ok($$ select public.leave_submit_comp('2026-12-31', false, null) $$, 'a day asked for on 31 December');
select is(pg_temp.credits('staff'), '0.5 used 0.0 asked 0.5 by 2026-12-31 | 0.5 used 0.0 asked 0.5 by 2026-12-31 | 1.0 used 0.0 asked 0.0 by 2027-01-31',
  'takes the two that end that day; January''s is untouched');
select lives_ok($$ select public.leave_submit_comp('2027-01-01', false, null) $$, 'and 1 January is asked for with the other');
select is(pg_temp.credits('staff'), '0.5 used 0.0 asked 0.5 by 2026-12-31 | 0.5 used 0.0 asked 0.5 by 2026-12-31 | 1.0 used 0.0 asked 1.0 by 2027-01-31', 'from January''s');
select pg_temp.as_member('owner');
select lives_ok(format('select * from public.leave_decide(%L, ''approve'')', (select id from public.leave_requests where member_id = pg_temp.fx('staff') and start_date = '2027-01-01')),
  'the Owner approves 1 January');
select is(pg_temp.credits('staff') like '%1.0 used 1.0 asked 0.0 by 2027-01-31', true, 'and it is used');
select pg_temp.as_member('staff');
select is(pg_temp.err($$ select public.leave_submit_comp('2027-01-04', true, null, 'morning') $$), 'VALIDATION: You don''t have enough comp leave for that date.',
  'a December credit covers no day in January');

-- With one last day, the oldest first, as before.
select pg_temp.as_system();
insert into public.comp_leave_credits (id, member_id, days, granted_by, granted_at, granted_on, expires_on) values
  ('00000000-0000-4000-8000-0000000280b1', pg_temp.fx('split'), 1, pg_temp.fx('owner'), now() - interval '1 day', '2026-12-29', '2027-01-31'),
  ('00000000-0000-4000-8000-0000000280b2', pg_temp.fx('split'), 1, pg_temp.fx('owner'), now() - interval '9 days', '2026-12-21', '2027-01-31'),
  ('00000000-0000-4000-8000-0000000280b3', pg_temp.fx('split'), 0.5, pg_temp.fx('owner'), now(), '2026-12-30', '2026-12-31');
-- The split day draws through app.comp_credit_draw.
select pg_temp.as_member('split');
select lives_ok($$ select public.leave_submit_split('2026-12-31', 'morning', null) $$, 'a split day on 31 December');
select lives_ok($$ select public.leave_submit_split('2027-01-02', 'morning', null) $$, 'and one in January');
select pg_temp.as_system();
select results_eq($$ select id::text, reserved_days from public.comp_leave_credits where member_id = pg_temp.fx('split') order by id $$,
  $$ values ('00000000-0000-4000-8000-0000000280b1', 0.0::numeric(2,1)), ('00000000-0000-4000-8000-0000000280b2', 0.5), ('00000000-0000-4000-8000-0000000280b3', 0.5) $$,
  'December''s first; of the two for January the older one');

-- The Owner's correction and the Owner's edit draw the same way.
insert into public.comp_leave_credits (member_id, days, granted_by, granted_at, granted_on, expires_on) values
  (pg_temp.fx('edit'), 1, pg_temp.fx('owner'), now() - interval '9 days', '2026-12-21', '2027-01-31'),
  (pg_temp.fx('edit'), 1, pg_temp.fx('owner'), now(), '2026-12-30', '2026-12-31');
insert into public.attendance_days (id, member_id, work_date, state) values ('00000000-0000-4000-8000-0000000280c1', pg_temp.fx('edit'), '2026-12-30', 'awaiting_choice');
select pg_temp.as_member('owner');
select lives_ok($$ select public.attendance_decide('00000000-0000-4000-8000-0000000280c1', 'correct', 'comp_leave', 'Took the day') $$, 'a day corrected to comp leave');
select is(pg_temp.credits('edit'), '1.0 used 1.0 asked 0.0 by 2026-12-31 | 1.0 used 0.0 asked 0.0 by 2027-01-31', 'uses the one that ends first');
select lives_ok(format('select * from public.leave_owner_edit(%L, ''comp_leave'', ''2027-01-05'', ''2027-01-05'', ''Moved to January'')',
  (select id from public.leave_requests where member_id = pg_temp.fx('edit') and state = 'approved')), 'moved to January by the Owner');
select is(pg_temp.credits('edit'), '1.0 used 0.0 asked 0.0 by 2026-12-31 | 1.0 used 1.0 asked 0.0 by 2027-01-31', 'December''s comes back, January''s is used');

-- The leaving list, and Revoke ----------------------------------------------------------------------------------------
select is(public.member_leaving(pg_temp.fx('other')) -> 'comp_leave', '[{"days": 0.5, "use_by": "2026-12-31"}, {"days": 1.0, "use_by": "2027-01-31"}]'::jsonb,
  'somebody who leaves: each last day by itself');
select pg_temp.on_day('2027-01-02');
select is(public.member_leaving(pg_temp.fx('other')) -> 'comp_leave', '[{"days": 1.0, "use_by": "2027-01-31"}]'::jsonb, 'in January only January''s');
select results_eq(format('select available_days, use_by, parts from public.comp_leave_balance(%L)', pg_temp.fx('other')),
  $$ values (1.0::numeric, '2027-01-31'::date, '[{"days": 1.0, "use_by": "2027-01-31"}]'::jsonb) $$, 'and so says the balance');
select lives_ok(format('select public.comp_leave_revoke(%L, ''A mistake'')', (select id from public.comp_leave_credits where member_id = pg_temp.fx('other') and expires_on = '2027-01-31')),
  'December''s grant is taken back in January');
select is((select available_days from public.comp_leave_balance(pg_temp.fx('other'))), 0::numeric, 'nothing is left');

-- An extra work note's grant takes the same last day --------------------------------------------------------------
select pg_temp.as_system();
select pg_temp.on_day('2026-12-30');
delete from public.comp_leave_credit_uses;
delete from public.comp_leave_credits;
delete from public.notifications;
select is((select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'extra_work_note_decide'), 1::bigint, 'one extra_work_note_decide');
select ok(not has_function_privilege('anon', 'public.extra_work_note_decide(uuid, text, numeric, boolean, text, date)', 'execute')
      and has_function_privilege('authenticated', 'public.extra_work_note_decide(uuid, text, numeric, boolean, text, date)', 'execute')
      and not has_function_privilege('authenticated', 'app.comp_last_day(date)', 'execute'), 'for people signed in; the shared check is internal');
insert into public.extra_work_notes (id, member_id, work_date, kind, note, state)
select ('00000000-0000-4000-8000-0000000280d' || n)::uuid, pg_temp.fx('other'), date '2026-12-20' + n, 'overtime', 'Late colour pass', 'submitted'
from generate_series(1, 5) n;
create function pg_temp.decide(n int, how text, by_date date) returns text language sql as $$
  select format('select public.extra_work_note_decide(note_id => %L, decision => %L, days => %L, mark_day_worked => false, use_by => %L)',
    '00000000-0000-4000-8000-0000000280d' || n, how, case when how = 'grant' then 1.0 end, by_date);
$$;
grant execute on function pg_temp.decide(int, text, date) to authenticated;
create function pg_temp.note_is(n int) returns text language sql stable security definer as $$
  select w.state::text || coalesce(' until ' || c.expires_on, '') from public.extra_work_notes w left join public.comp_leave_credits c on c.note_id = w.id
  where w.id = ('00000000-0000-4000-8000-0000000280d' || n)::uuid;
$$;
grant execute on function pg_temp.note_is(int) to authenticated;
select pg_temp.as_member('staff');
select is(pg_temp.err(pg_temp.decide(1, 'grant', '2027-01-31')) like 'FORBIDDEN%', true, 'Crew cannot decide with a last day');
select pg_temp.as_member('admin');
select is(pg_temp.err(pg_temp.decide(1, 'grant', '2027-01-31')) like 'FORBIDDEN%', true, 'nor an Admin');
select pg_temp.as_member('owner');
select lives_ok(pg_temp.decide(1, 'grant', '2027-01-31'), 'the Owner grants a note''s day until the end of next month');
select is(pg_temp.note_is(1), 'reviewed until 2027-01-31', 'it ends there');
select lives_ok(pg_temp.decide(2, 'grant', '2026-12-31'), 'and another until the end of this one');
select is(pg_temp.note_is(2), 'reviewed until 2026-12-31', 'it ends there');
select lives_ok($$ select public.extra_work_note_decide(note_id => '00000000-0000-4000-8000-0000000280d3', decision => 'grant', days => 0.5, mark_day_worked => false, note => 'Thanks') $$,
  'the released app''s call, with its five names');
select is(pg_temp.note_is(3), 'reviewed until 2026-12-31', 'without a date it is this month''s last day');
select is(pg_temp.err(pg_temp.decide(4, 'grant', '2027-02-28')), 'VALIDATION: Comp leave can be used by 31 Dec or 31 Jan. Reload and choose again.', 'any other date is refused');
select is(pg_temp.err(pg_temp.decide(4, 'no_comp_leave', '2027-01-31')), 'VALIDATION: A last day is only for comp leave that is granted.', 'and a last day without a grant');
select is(pg_temp.err(pg_temp.decide(1, 'grant', '2026-12-31')), 'INVALID_STATE: This note has already been reviewed.', 'a decided note stays as it was decided');
select is(pg_temp.note_is(1), 'reviewed until 2027-01-31', 'its day too');
select pg_temp.on_day('2027-01-01');
select is(pg_temp.err(pg_temp.decide(4, 'grant', '2026-12-31')), 'VALIDATION: The month has turned: 31 Dec is over. Reload and choose again.', 'sent after midnight: refused, never moved');
select is(pg_temp.note_is(4), 'submitted', 'and the note still waits');
select lives_ok(pg_temp.decide(4, 'grant', '2027-01-31'), '31 Jan sent after midnight grants 31 Jan');
select lives_ok(pg_temp.decide(5, 'no_comp_leave', null), 'no comp leave, as ever');
select is(pg_temp.note_is(5), 'reviewed', 'no credit');
select pg_temp.as_system();
select results_eq($$ select title from public.notifications where recipient_id = pg_temp.fx('other') and kind = 'extra_work_decided' order by title $$,
  $$ values ('Comp leave granted: 1 day · use by 31 Dec'), ('Comp leave granted: 1 day · use by 31 Jan'), ('Comp leave granted: 1 day · use by 31 Jan'),
            ('Comp leave granted: ½ day · use by 31 Dec'), ('Your extra work note was reviewed') $$, 'the person is told each chosen day');

select * from finish();
rollback;
