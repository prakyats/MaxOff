-- The calm Leave requests (23 Dec 2026, migration own_leave_page): own_leave_page() is a member's own leave by
-- its dates: what is coming (the last day is today or later), the nearest first; then what is past, the latest
-- first. Twenty a page in that order, with how many are paged, the leave a change is about and whether a change
-- of it still waits; and every page ends with all they took back, however many. The two halves of a split day
-- stay side by side. Own rows only, for every role: the Owner may read everyone's leave, and still gets none of
-- it here. Neutral names only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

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
                              p_cancels boolean default false)
returns void language sql as $$
  insert into fx values (k, gen_random_uuid());
  insert into public.leave_requests (id, member_id, type, start_date, end_date, state, source, supersedes_id, requests_cancellation,
                                     decided_by, decided_at, created_at, pair_id, half, credit_days)
  values (pg_temp.fx(k), pg_temp.fx(who), (case when p_half is null then 'leave' else 'half_day' end)::public.leave_type,
          app.today_ist() + d_from, app.today_ist() + d_to, p_state::public.leave_state, 'form', pg_temp.fx(p_changes), p_cancels,
          case when p_state in ('approved', 'rejected', 'cancelled') then pg_temp.fx('owner') end,
          case when p_state in ('approved', 'rejected', 'cancelled') then now() end,
          now() - make_interval(mins => ago), p_pair, p_half, case when p_half = 'morning' then 0.5 end);
$$;

-- Asked for in an order that has nothing to do with the dates.
select pg_temp.asked('soon',      'staff',   2,   2, 'submitted',  90);
select pg_temp.asked('later',     'staff',   5,   6, 'approved',   80);
select pg_temp.asked('now',       'staff',   0,   1, 'approved',   70);
select pg_temp.asked('ends_today','staff',  -3,   0, 'approved',   60);
select pg_temp.asked('refused',   'staff',   9,   9, 'rejected',   50);
select pg_temp.asked('moved',     'staff',  12,  13, 'submitted',  40, 'later');
select pg_temp.asked('yesterday', 'staff',  -1,  -1, 'approved',  200);
select pg_temp.asked('cancelled', 'staff',  -4,  -4, 'cancelled',  30);
select pg_temp.asked('long_ago',  'staff', -10,  -8, 'approved',   20);
select pg_temp.asked('back_soon', 'staff',   3,   3, 'withdrawn',  10);
select pg_temp.asked('back_past', 'staff', -20, -20, 'withdrawn',   5);
select pg_temp.asked('split_am',  'staff',   7,   7, 'submitted',  15, null, '00000000-0000-4000-8000-000000022801', 'morning');
select pg_temp.asked('split_pm',  'staff',   7,   7, 'submitted',  15, null, '00000000-0000-4000-8000-000000022801', 'afternoon');
select pg_temp.asked('admins',    'admin',   4,   4, 'approved',   12);
select pg_temp.asked('stop',      'admin',   4,   4, 'submitted',   6, 'admins', null, null, true);

create function pg_temp.page(p_limit integer, p_offset integer) returns text[] language sql as $$
  select coalesce(array_agg(split_part(f.key, '_', 1) order by i.ord), '{}')
  from public.own_leave_page(p_limit, p_offset) with ordinality as i(id, type, start_date, end_date, reason, state, source,
    supersedes_id, requests_cancellation, decision_reason, created_at, credit_days, half, pair_id, original_type, original_start,
    original_end, has_open_change, total, ord)
  join fx f on f.id = i.id;
$$;

-- 1. The order --------------------------------------------------------------------------------------------
select pg_temp.as_member('staff');
select is(pg_temp.page(20, 0),
  array['ends', 'now', 'soon', 'later', 'split', 'split', 'refused', 'moved', 'yesterday', 'cancelled', 'long', 'back', 'back'],
  'coming by the nearest date, then past by the latest, and what was taken back after them');
select is((select array_agg(l.start_date - app.today_ist()) from (select start_date from public.own_leave_page(20, 11)) l), array[3, -20],
  'what was taken back: the latest date first');
select ok((select l.end_date >= app.today_ist() from public.own_leave_page(1, 0) l limit 1), 'leave being taken now is coming, not past');
select is((select count(distinct l.pair_id) from public.own_leave_page(2, 4) l), 1::bigint, 'the two halves of a split day stand side by side');
select is((select array_agg(l.half order by l.half) filter (where l.half is not null) from public.own_leave_page(2, 4) l), array['afternoon', 'morning'], 'both of them');

-- 2. A page at a time --------------------------------------------------------------------------------------
select is(pg_temp.page(4, 0), array['ends', 'now', 'soon', 'later', 'back', 'back'], 'the first page: its four, then all they took back');
select is(pg_temp.page(4, 4), array['split', 'split', 'refused', 'moved', 'back', 'back'], 'the second: the next four, and the same ones after them');
select is(pg_temp.page(4, 8), array['yesterday', 'cancelled', 'long', 'back', 'back'], 'the last: the rest, nothing twice and nothing missed');
select is((select array_agg(distinct l.total) from public.own_leave_page(4, 4) l), array[11], 'every row says how many are paged: all but those taken back');
select is(pg_temp.page(20, 40), array['back', 'back'], 'past the last page: none of the pages'', no error');
select is((select count(*) from public.own_leave_page(null, null)), 13::bigint, 'no numbers: the first twenty');
select is((select count(*) filter (where l.state <> 'withdrawn') from public.own_leave_page(0, -5) l), 1::bigint, 'a page is at least one row, from the start');
create function pg_temp.sizes(p_limit integer, p_offset integer) returns bigint[] language sql as $$
  select array[count(*) filter (where l.state <> 'withdrawn'), count(*) filter (where l.state = 'withdrawn'), max(l.total)]
  from public.own_leave_page(p_limit, p_offset) l;
$$;
select pg_temp.as_system();
insert into public.leave_requests (member_id, type, start_date, end_date, state, source)
select pg_temp.fx('staff'), 'leave', app.today_ist() - 400 - n, app.today_ist() - 400 - n, 'withdrawn', 'form' from generate_series(1, 30) n;
select pg_temp.as_member('staff');
select is(pg_temp.sizes(4, 0), array[4, 32, 11]::bigint[], 'however many were taken back, a page keeps its four, and all of them come');
select is(pg_temp.sizes(4, 8), array[3, 32, 11]::bigint[], 'with every page, the last too: the line''s number is always the whole one');
select pg_temp.as_system();
insert into public.leave_requests (member_id, type, start_date, end_date, state, source, decided_by, decided_at)
select pg_temp.fx('staff'), 'leave', app.today_ist() - 500 - n, app.today_ist() - 500 - n, 'approved', 'form', pg_temp.fx('owner'), now()
from generate_series(1, 150) n;
select pg_temp.as_member('staff');
select is(pg_temp.sizes(1000, 0), array[100, 32, 161]::bigint[], 'and a page is at most a hundred');

-- 3. What a row can't see by itself ------------------------------------------------------------------------
select results_eq(
  $$ select l.supersedes_id = pg_temp.fx('later'), l.original_type::text, l.original_start - app.today_ist(), l.original_end - app.today_ist()
     from public.own_leave_page(20, 0) l where l.id = pg_temp.fx('moved') $$,
  $$ values (true, 'leave'::text, 5, 6) $$, 'a change says which leave it changes');
select is((select array_agg(split_part(f.key, '_', 1)) from public.own_leave_page(20, 0) l join fx f on f.id = l.id where l.has_open_change), array['later'],
  'and that leave alone says a change of it waits');
select is((select l.original_start from public.own_leave_page(20, 0) l where l.id = pg_temp.fx('soon')), null, 'a plain request changes nothing');
select pg_temp.as_system();
update public.leave_requests set state = 'rejected', decided_at = now(), decided_by = pg_temp.fx('owner') where id = pg_temp.fx('moved');
select pg_temp.as_member('staff');
select is((select l.has_open_change from public.own_leave_page(20, 0) l where l.id = pg_temp.fx('later')), false, 'once the Owner answered, no change waits');

-- 4. Each person's own ---------------------------------------------------------------------------------------
select pg_temp.as_member('admin');
select is(pg_temp.page(20, 0), array['stop', 'admins'], 'an Admin: their own, a cancellation beside the leave it is about');
select is((select l.requests_cancellation from public.own_leave_page(1, 0) l), true, 'which says it is one');
select pg_temp.as_member('owner');
select cmp_ok((select count(*) from public.leave_requests), '>', 100::bigint, 'the Owner may read everyone''s leave');
select is((select count(*) from public.own_leave_page(20, 0)), 0::bigint, 'and has none of their own here');

select pg_temp.as_system();
select is((select p.prosecdef from pg_proc p where p.oid = 'public.own_leave_page(integer, integer)'::regprocedure), false,
  'it runs as the caller, under leave_requests'' own policy');
select ok(has_function_privilege('authenticated', 'public.own_leave_page(integer, integer)', 'execute')
          and has_function_privilege('service_role', 'public.own_leave_page(integer, integer)', 'execute'), 'signed-in people and the server may call it');
select ok(not has_function_privilege('anon', 'public.own_leave_page(integer, integer)', 'execute'), 'nobody signed out');
update public.members set status = 'deactivated', deactivated_at = now() where id = pg_temp.fx('staff');
select pg_temp.as_member('staff');
select is((select count(*) from public.own_leave_page(20, 0)), 0::bigint, 'an account switched off reads nothing');

select * from finish();
rollback;
