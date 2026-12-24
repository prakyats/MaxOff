-- One person's leave as the Owner reads it on their page (23 Dec 2026, migration member_leave_for_owner):
-- member_leave_page() is own_leave_page()'s order and columns for somebody else, without the requests that wait
-- for the Owner (those stand above the list, person_waiting(), pgTAP 231). What was taken back is folded under every
-- page, so each page brings all of it and the total counts the others. The Owner reads anyone's; an Admin and the Crew only their own rows. Neutral names only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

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

-- The seeded people's own leave goes first (days and credits may point at it).
update public.attendance_days set leave_request_id = null, second_leave_request_id = null;
delete from public.comp_leave_credit_uses;
update public.leave_requests set supersedes_id = null;
delete from public.leave_requests;

-- One request: from, to (days from today, IST), its state, and when it was asked for (minutes ago).
create function pg_temp.asked(k text, who text, d_from integer, d_to integer, p_state text, ago integer,
                              p_changes text default null, p_pair uuid default null, p_half text default null,
                              p_cancels boolean default false, p_source text default 'form')
returns void language sql as $$
  insert into fx values (k, gen_random_uuid());
  insert into public.leave_requests (id, member_id, type, start_date, end_date, state, source, supersedes_id, requests_cancellation,
                                     decided_by, decided_at, created_at, pair_id, half, credit_days)
  values (pg_temp.fx(k), pg_temp.fx(who), (case when p_half is null then 'leave' else 'half_day' end)::public.leave_type,
          app.today_ist() + d_from, app.today_ist() + d_to, p_state::public.leave_state, p_source, pg_temp.fx(p_changes), p_cancels,
          case when p_state in ('approved', 'rejected', 'cancelled') then pg_temp.fx('owner') end,
          case when p_state in ('approved', 'rejected', 'cancelled') then now() end,
          now() - make_interval(mins => ago), p_pair, p_half, case when p_half = 'morning' then 0.5 end);
$$;

-- Asked for in an order that has nothing to do with the dates.
select pg_temp.asked('soon',      'staff',   2,   2, 'submitted',  90);
select pg_temp.asked('later',     'staff',   5,   6, 'approved',   80);
select pg_temp.asked('now',       'staff',   0,   1, 'approved',   70);
select pg_temp.asked('morning',   'staff',   0,   0, 'submitted',  65, p_source => 'attendance');
select pg_temp.asked('refused',   'staff',   9,   9, 'rejected',   50);
select pg_temp.asked('moved',     'staff',  12,  13, 'submitted',  40, 'later');
select pg_temp.asked('yesterday', 'staff',  -1,  -1, 'approved',  200, p_source => 'owner');
select pg_temp.asked('cancelled', 'staff',  -4,  -4, 'cancelled',  30);
select pg_temp.asked('back_soon', 'staff',   3,   3, 'withdrawn',  10);
select pg_temp.asked('back_past', 'staff', -20, -20, 'withdrawn',   5);
select pg_temp.asked('split_am',  'staff',   7,   7, 'approved',   15, null, '00000000-0000-4000-8000-000000023001', 'morning');
select pg_temp.asked('split_pm',  'staff',   7,   7, 'approved',   15, null, '00000000-0000-4000-8000-000000023001', 'afternoon');
select pg_temp.asked('asks_am',   'staff',   8,   8, 'submitted',  14, null, '00000000-0000-4000-8000-000000023002', 'morning');
select pg_temp.asked('asks_pm',   'staff',   8,   8, 'submitted',  14, null, '00000000-0000-4000-8000-000000023002', 'afternoon');
select pg_temp.asked('admins',    'admin',   4,   4, 'approved',   12);

create function pg_temp.page(who text, p_limit integer, p_offset integer) returns text[] language sql as $$
  select coalesce(array_agg(split_part(f.key, '_', 1) order by i.ord), '{}')
  from public.member_leave_page(pg_temp.fx(who), p_limit, p_offset) with ordinality as i(id, type, start_date, end_date, reason,
    state, source, supersedes_id, requests_cancellation, decision_reason, created_at, credit_days, half, pair_id, original_type,
    original_start, original_end, has_open_change, total, ord)
  join fx f on f.id = i.id;
$$;

-- 1. The Owner's: by the dates, without what waits for them --------------------------------------------------
select pg_temp.as_member('owner');
select is(pg_temp.page('staff', 20, 0),
  array['morning', 'now', 'later', 'split', 'split', 'refused', 'yesterday', 'cancelled', 'back', 'back'],
  'coming by the nearest date, then past by the latest, then what was taken back; no request that waits for the Owner');
select is((select array_agg(l.start_date - app.today_ist()) from (select start_date from public.member_leave_page(pg_temp.fx('staff'), 20, 8)) l),
  array[3, -20], 'what was taken back: the latest date first');
select is((select array_agg(l.half order by l.half) from public.member_leave_page(pg_temp.fx('staff'), 2, 3) l where l.state <> 'withdrawn'), array['afternoon', 'morning'],
  'the two halves of a decided split day stand side by side');
select is((select l.source from public.member_leave_page(pg_temp.fx('staff'), 1, 0) l limit 1), 'attendance',
  'a choice made at the start of the day stays: it is decided with its day, never as a request');
select is((select l.source from public.member_leave_page(pg_temp.fx('staff'), 1, 6) l limit 1), 'owner', 'leave the Owner set says so');

-- 2. A page at a time ----------------------------------------------------------------------------------------
select is(pg_temp.page('staff', 4, 0), array['morning', 'now', 'later', 'split', 'back', 'back'],
  'a page of four has its four, then all that was taken back');
select is(pg_temp.page('staff', 4, 4), array['split', 'refused', 'yesterday', 'cancelled', 'back', 'back'],
  'the next four follow on: nothing twice, nothing missed; what was taken back stands under every page');
select is((select array_agg(distinct l.total) from public.member_leave_page(pg_temp.fx('staff'), 4, 4) l), array[8],
  'every row says how many the pages hold: not what waits, not what was taken back');
select is(pg_temp.page('staff', 20, 40), array['back', 'back'], 'past the last page: only what was taken back, no error');
select is((select count(*) from public.member_leave_page(pg_temp.fx('staff'), null, null)), 10::bigint, 'no numbers: the first twenty');
select is(pg_temp.page('staff', 0, -5), array['morning', 'back', 'back'], 'a page is at least one row, from the start');
select is((select count(*) from public.member_leave_page(null, 20, 0)), 0::bigint, 'nobody named: nothing');

-- 3. What a row can't see by itself --------------------------------------------------------------------------
select is((select array_agg(split_part(f.key, '_', 1)) from public.member_leave_page(pg_temp.fx('staff'), 20, 0) l join fx f on f.id = l.id
           where l.has_open_change), array['later'], 'the leave a waiting change is about says a change of it waits, and only that one');
select pg_temp.as_system();
update public.leave_requests set state = 'rejected', decided_at = now(), decided_by = pg_temp.fx('owner') where id = pg_temp.fx('moved');
select pg_temp.as_member('owner');
select results_eq(
  $$ select l.supersedes_id = pg_temp.fx('later'), l.original_type::text, l.original_start - app.today_ist(), l.original_end - app.today_ist()
     from public.member_leave_page(pg_temp.fx('staff'), 20, 0) l where l.id = pg_temp.fx('moved') $$,
  $$ values (true, 'leave'::text, 5, 6) $$, 'once decided, a change is in the list and says which leave it changed');
select is((select l.has_open_change from public.member_leave_page(pg_temp.fx('staff'), 20, 0) l where l.id = pg_temp.fx('later')), false,
  'and no change of that leave waits any more');

-- 4. The same list as the person's own, but for what waits ---------------------------------------------------
create temporary table owners_view on commit drop as
  select * from public.member_leave_page(pg_temp.fx('staff'), 100, 0) with ordinality as l(id, type, start_date, end_date, reason, state,
    source, supersedes_id, requests_cancellation, decision_reason, created_at, credit_days, half, pair_id, original_type, original_start,
    original_end, has_open_change, total, ord);
grant select on owners_view to authenticated;
select pg_temp.as_member('staff');
select results_eq(
  $$ select id, type, start_date, end_date, state, half, original_start, has_open_change from owners_view order by ord $$,
  $$ select l.id, l.type, l.start_date, l.end_date, l.state, l.half, l.original_start, l.has_open_change
     from public.own_leave_page(100, 0) with ordinality as l(id, type, start_date, end_date, reason, state, source, supersedes_id,
       requests_cancellation, decision_reason, created_at, credit_days, half, pair_id, original_type, original_start, original_end,
       has_open_change, total, ord)
     where not (l.state = 'submitted' and l.source <> 'attendance') order by l.ord $$,
  'row for row what the person reads on their own page, in the same order');

-- 5. Who may read whose --------------------------------------------------------------------------------------
select is(pg_temp.page('admin', 20, 0), '{}'::text[], 'the Crew: nothing of somebody else');
select is((select count(*) from public.member_leave_page(pg_temp.fx('staff'), 20, 0)), 11::bigint, 'and their own rows, as RLS gives them');
select pg_temp.as_member('admin');
select is(pg_temp.page('staff', 20, 0), '{}'::text[], 'an Admin: nothing of the Crew''s leave');
select is(pg_temp.page('admin', 20, 0), array['admins'], 'and their own');
select pg_temp.as_member('owner');
select is(pg_temp.page('admin', 20, 0), array['admins'], 'the Owner: an Admin''s too');

select pg_temp.as_system();
select is((select p.prosecdef from pg_proc p where p.oid = 'public.member_leave_page(uuid, integer, integer)'::regprocedure), false,
  'it runs as the caller, under leave_requests'' own policy');
select ok(has_function_privilege('authenticated', 'public.member_leave_page(uuid, integer, integer)', 'execute')
          and has_function_privilege('service_role', 'public.member_leave_page(uuid, integer, integer)', 'execute'),
  'signed-in people and the server may call it');
select ok(not has_function_privilege('anon', 'public.member_leave_page(uuid, integer, integer)', 'execute'), 'nobody signed out');

select * from finish();
rollback;
