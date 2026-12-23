-- What waits for the Owner about one person (23 Dec 2026, migration member_leave_for_owner): person_waiting() has,
-- in one read, their days still to decide, of any month, and the person's requests of Approvals' Leave group,
-- oldest first. A choice made at the start of the day is its day's, never a request. The Owner reads anyone's; an
-- Admin and the Crew only their own rows. Neutral names only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner', '10000000-0000-4000-8000-000000000001'),
  ('admin', '10000000-0000-4000-8000-000000000002'),
  ('staff', '10000000-0000-4000-8000-000000000003');
grant all on fx to authenticated, anon;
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
create function pg_temp.month_first() returns date language sql stable as $$ select date_trunc('month', app.today_ist()::timestamp)::date $$;

update public.attendance_days set leave_request_id = null, second_leave_request_id = null;
delete from public.comp_leave_credit_uses;
update public.leave_requests set supersedes_id = null;
delete from public.leave_requests;
delete from public.attendance_events where attendance_day_id in (select id from public.attendance_days where member_id in (select id from fx));
delete from public.attendance_days where member_id in (select id from fx);

-- Nothing waits.
select pg_temp.as_member('owner');
select is(public.person_waiting(pg_temp.fx('staff')), '{"days": [], "leave": []}'::jsonb, 'nothing waits: two empty lists');

-- The days: today and the first of the month wait (one row on the first itself), the day before the month too; the
-- second of the month is decided. An Admin's day waits as well.
select pg_temp.as_system();
insert into public.attendance_days (member_id, work_date, state, submitted_choice, submitted_at, started_at)
select pg_temp.fx('staff'), d, 'pending_review', 'present', now(), now()
from (select distinct d from unnest(array[app.today_ist(), pg_temp.month_first(), pg_temp.month_first() - 1]) d) days;
insert into public.attendance_days (member_id, work_date, state, submitted_choice, final_status, decided_by, decided_at)
select pg_temp.fx('staff'), pg_temp.month_first() + 1, 'approved', 'present', 'present', pg_temp.fx('owner'), now()
where pg_temp.month_first() + 1 < app.today_ist();
insert into public.attendance_days (member_id, work_date, state, submitted_choice, submitted_at, started_at)
values (pg_temp.fx('admin'), app.today_ist(), 'pending_review', 'present', now(), now());

-- The requests, asked for in this order: a half day, a change of approved leave, a split day, a cancellation; and
-- a choice made at the start of the day, a decided one and one taken back.
create function pg_temp.asked(k text, who text, d_from integer, d_to integer, p_state text, ago integer,
                              p_changes text default null, p_pair uuid default null, p_half text default null,
                              p_cancels boolean default false, p_source text default 'form', p_credit numeric default null)
returns void language sql as $$
  insert into fx values (k, gen_random_uuid());
  insert into public.leave_requests (id, member_id, type, start_date, end_date, reason, state, source, supersedes_id,
                                     requests_cancellation, decided_by, decided_at, created_at, pair_id, half, credit_days)
  values (pg_temp.fx(k), pg_temp.fx(who), (case when p_half is null then 'leave' else 'half_day' end)::public.leave_type,
          app.today_ist() + d_from, app.today_ist() + d_to, 'why ' || k, p_state::public.leave_state, p_source, pg_temp.fx(p_changes),
          p_cancels, case when p_state = 'approved' then pg_temp.fx('owner') end, case when p_state = 'approved' then now() end,
          now() - make_interval(mins => ago), p_pair, p_half, p_credit);
$$;
select pg_temp.asked('trip',     'staff',  10,  12, 'approved',  90);
select pg_temp.asked('family',   'staff',  20,  20, 'approved',  89);
select pg_temp.asked('dentist',  'staff',   3,   3, 'submitted', 80, p_half => 'morning');
select pg_temp.asked('moved',    'staff',  14,  15, 'submitted', 70, 'trip');
select pg_temp.asked('split_am', 'staff',   7,   7, 'submitted', 60, null, '00000000-0000-4000-8000-000000023101', 'morning', p_credit => 0.5);
select pg_temp.asked('split_pm', 'staff',   7,   7, 'submitted', 60, null, '00000000-0000-4000-8000-000000023101', 'afternoon');
select pg_temp.asked('stays',    'staff',  20,  20, 'submitted', 50, 'family', p_cancels => true);
select pg_temp.asked('gate',     'staff',   0,   0, 'submitted', 40, p_source => 'attendance');
select pg_temp.asked('back',     'staff',   4,   4, 'withdrawn', 30);
select pg_temp.asked('admins',   'admin',   4,   4, 'submitted', 20);

create function pg_temp.leave_keys(who text) returns text[] language sql as $$
  select coalesce(array_agg(split_part(f.key, '_', 1) order by i.ord), '{}')
  from jsonb_array_elements(public.person_waiting(pg_temp.fx(who)) -> 'leave') with ordinality as i(leave, ord)
  join fx f on f.id = (i.leave ->> 'id')::uuid;
$$;

select pg_temp.as_member('owner');
select is(public.person_waiting(pg_temp.fx('staff')) -> 'days',
  (select jsonb_agg(d order by d) from (select distinct d from unnest(array[app.today_ist(), pg_temp.month_first(), pg_temp.month_first() - 1]) d) w),
  'the days still to decide, oldest first, last month''s too; not a decided one');
select is(jsonb_array_length(public.person_waiting(pg_temp.fx('staff')) -> 'days')::numeric,
  (select count(*)::numeric from public.attendance_days d where d.member_id = pg_temp.fx('staff') and d.state = 'pending_review'),
  'as many as Approvals has for them');
select is(pg_temp.leave_keys('staff'), array['dentist', 'moved', 'split', 'split', 'stays'],
  'their requests, oldest first; not the choice made at the start of the day, not a decided or a withdrawn one');
select is((select count(*) from jsonb_array_elements(public.person_waiting(pg_temp.fx('staff')) -> 'leave')),
  (select count(*) from public.leave_requests r where r.member_id = pg_temp.fx('staff') and r.state = 'submitted' and r.source <> 'attendance'),
  'as many as Approvals'' Leave group reads about them');
select is(public.person_waiting(pg_temp.fx('staff')) #> '{leave,0}' ->> 'half', 'morning', 'a half day says which half');
select is(public.person_waiting(pg_temp.fx('staff')) #> '{leave,0}' ->> 'reason', 'why dentist', 'with the reason they gave');
select is(public.person_waiting(pg_temp.fx('staff')) #> '{leave,1,original}',
  jsonb_build_object('type', 'leave', 'start_date', app.today_ist() + 10, 'end_date', app.today_ist() + 12, 'state', 'approved'),
  'a change says which leave it changes and how that one stands now');
select is(public.person_waiting(pg_temp.fx('staff')) #> '{leave,0,original}', 'null'::jsonb, 'a plain request changes nothing');
select is((select array_agg(l ->> 'pair_id') from jsonb_array_elements(public.person_waiting(pg_temp.fx('staff')) -> 'leave') l where l ? 'pair_id' and l ->> 'pair_id' is not null),
  array['00000000-0000-4000-8000-000000023101', '00000000-0000-4000-8000-000000023101'], 'the two halves of a split day carry their pair');
select is(public.person_waiting(pg_temp.fx('staff')) #> '{leave,4}' ->> 'requests_cancellation', 'true', 'a cancellation says it is one');

-- Who may ask about whom.
select is(pg_temp.leave_keys('admin'), array['admins'], 'the Owner: an Admin''s too');
select pg_temp.as_member('admin');
select is(public.person_waiting(pg_temp.fx('staff')), '{"days": [], "leave": []}'::jsonb, 'an Admin: nothing about the Crew');
select pg_temp.as_member('staff');
select is(public.person_waiting(pg_temp.fx('admin')), '{"days": [], "leave": []}'::jsonb, 'the Crew: nothing about somebody else');

select pg_temp.as_system();
select is((select p.prosecdef from pg_proc p where p.oid = 'public.person_waiting(uuid)'::regprocedure), false,
  'it runs as the caller, under the tables'' own policies');
select ok(has_function_privilege('authenticated', 'public.person_waiting(uuid)', 'execute')
          and has_function_privilege('service_role', 'public.person_waiting(uuid)', 'execute'), 'signed-in people and the server may call it');
select ok(not has_function_privilege('anon', 'public.person_waiting(uuid)', 'execute'), 'nobody signed out');

select * from finish();
rollback;
