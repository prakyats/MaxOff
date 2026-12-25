-- v4.25 "Stuck" counts from the day a deliverable was made (owner, 24 Dec 2026; migration
-- v425_stuck_from_its_own_day). With nothing ticked a deliverable waits since its cycle's start or since it was
-- made, whichever is later (work carried on from an earlier cycle: since its cycle's start, its row being new);
-- with an earlier stage ticked, since that tick, as before. The same in all seven
-- reads: Where work is stuck, its count, the Reports landing, Waiting by age, Client work and a client's month
-- (the Owner's and the Admin's), and the figures a closed month keeps. What a stage took
-- (report_stage_durations) stays as it was. Fixtures beside whatever else the database holds, placed relative
-- to now(). Neutral names only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

create temporary table fx (key text primary key, id uuid not null);
insert into fx select k, ('00000000-0000-4000-8000-0000002550' || lpad(n::text, 2, '0'))::uuid
from unnest(array['client', 'month', 'once', 'cycle', 'start', 'before', 'added1', 'added5', 'ticked', 'nocycle1', 'nocycle6', 'cycle1', 'carried']) with ordinality u(k, n);
insert into fx values ('owner', '10000000-0000-4000-8000-000000000001'), ('admin', '10000000-0000-4000-8000-000000000002');
insert into fx select 'org', id from public.organizations limit 1;
create temporary table was (key text primary key, n numeric not null);
grant select on fx to authenticated;
grant select, insert on was to authenticated;

create function pg_temp.fx(k text) returns uuid language sql stable as $$ select id from fx where key = k; $$;
create function pg_temp.was(k text) returns numeric language sql stable as $$ select n from was where key = k; $$;
create function pg_temp.as_member(k text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', pg_temp.fx(k)::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.fx(k), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end;
$$;
create function pg_temp.ago(days numeric) returns timestamptz language sql stable as $$
  select now() - make_interval(secs => days * 86400);
$$;
-- The month before this one, whose figures a close would keep.
create function pg_temp.last_month() returns date language sql stable as $$
  select (app.month_start(app.today_ist()) - interval '1 month')::date;
$$;

-- What the counts say without this file's work.
select pg_temp.as_member('owner');
insert into was select 'count', total from public.report_work_stuck_count();
insert into was select 'landing', total from public.report_landing_work();
insert into was select 'red', red from public.report_landing_work();
create temporary table ages_was as
  select sum(open) o, sum(b_1_2) y, sum(b_3_5) a, sum(b_ge5) r from public.report_work_waiting();
reset role;

alter table public.projects disable trigger user;
alter table public.project_cycles disable trigger user;
alter table public.project_items disable trigger user;
alter table public.project_item_stage_list disable trigger user;

insert into public.clients (id, org_id, name, state, admin_id, activated_at) values
  (pg_temp.fx('client'), pg_temp.fx('org'), 'Client 255', 'active', pg_temp.fx('admin'), now());
insert into public.projects (id, org_id, client_id, name, recurrence, delivery_date, state, created_by) values
  (pg_temp.fx('month'), pg_temp.fx('org'), pg_temp.fx('client'), 'Monthly 255', 'monthly', null, 'in_progress', pg_temp.fx('owner')),
  (pg_temp.fx('once'), pg_temp.fx('org'), pg_temp.fx('client'), 'One-time 255', 'one_time', app.today_ist() + 30, 'open', pg_temp.fx('owner'));
-- A cycle that began 10 days ago.
insert into public.project_cycles (id, org_id, project_id, period_start, period_end, label, state, generated_by) values
  (pg_temp.fx('cycle'), pg_temp.fx('org'), pg_temp.fx('month'), app.today_ist() - 10, app.today_ist() + 20, 'Now', 'open', 'manual'),
  -- A one-time project's own has no start.
  (pg_temp.fx('cycle1'), pg_temp.fx('org'), pg_temp.fx('once'), null, null, null, 'open', 'create');

-- start: made as the cycle began. before: made ahead of it. added1, added5: added 1 and 5 days ago. ticked: its
-- first stage ticked 4 days ago. carried: carried on into this cycle yesterday. nocycle1, nocycle6: of a one-time project, made 1 and 6 days ago.
insert into public.project_items (id, org_id, project_id, cycle_id, origin_cycle_id, title, position, planned_date, state, created_at)
select pg_temp.fx(k), pg_temp.fx('org'), pg_temp.fx(p), pg_temp.fx(c), pg_temp.fx(c), k, k,
  app.month_start(app.today_ist()) - 1, 'open', made
from (values
  ('start', 'month', 'cycle', app.ist_day_start(app.today_ist() - 10)),
  ('before', 'month', 'cycle', pg_temp.ago(20)),
  ('added1', 'month', 'cycle', pg_temp.ago(1)),
  ('added5', 'month', 'cycle', pg_temp.ago(5)),
  ('ticked', 'month', 'cycle', pg_temp.ago(9)),
  ('carried', 'month', 'cycle', pg_temp.ago(1)),
  ('nocycle1', 'once', 'cycle1', pg_temp.ago(1)),
  ('nocycle6', 'once', 'cycle1', pg_temp.ago(6))) as v(k, p, c, made);
-- It comes from an older deliverable, closed when it was carried.
update public.project_items set carried_from_item_id = pg_temp.fx('before') where id = pg_temp.fx('carried');
insert into public.project_item_stage_list (org_id, project_id, item_id, name, position, done_at, done_by)
select i.org_id, i.project_id, i.id, s.name, s.position,
  case when i.id = pg_temp.fx('ticked') and s.position = 'a' then pg_temp.ago(4) end,
  case when i.id = pg_temp.fx('ticked') and s.position = 'a' then pg_temp.fx('admin') end
from public.project_items i, (values ('Script', 'a'), ('Shoot', 'b')) s(name, position)
where i.project_id in (pg_temp.fx('month'), pg_temp.fx('once'));

alter table public.projects enable trigger user;
alter table public.project_cycles enable trigger user;
alter table public.project_items enable trigger user;
alter table public.project_item_stage_list enable trigger user;

-- 1. Where work is stuck -------------------------------------------------------------------------------------------
select pg_temp.as_member('owner');
create temporary table stuck as
  select f.key, s.stage_name, s.waiting_days from public.report_work_stuck(app.today_ist() - 30, app.today_ist()) s
  join fx f on f.id = s.item_id where s.kind = 'stuck';
select is((select array_agg(key order by key) from stuck), array['added5', 'before', 'carried', 'nocycle6', 'start', 'ticked'],
  'stuck: what has really waited more than 3 days; not what was added yesterday');
select ok((select waiting_days between 10 and 11 from stuck where key = 'start'), 'made as the cycle began: since then, as before');
select ok((select waiting_days between 10 and 11 from stuck where key = 'before'), 'made before the cycle: since the cycle began, as before');
select is((select waiting_days from stuck where key = 'added5'), 5.0, 'added later: from its own day');
select ok((select waiting_days between 10 and 11 from stuck where key = 'carried'), 'carried on yesterday: since the cycle began, as before');
select is((select waiting_days from stuck where key = 'ticked'), 4.0, 'one stage ticked: since that tick, as before');
select is((select stage_name from stuck where key = 'ticked'), 'Shoot', 'and at the stage after it');
select is((select waiting_days from stuck where key = 'nocycle6'), 6.0, 'a one-time project: since it was made, as before');

-- 2. The counts ----------------------------------------------------------------------------------------------------
select is((select total - pg_temp.was('count') from public.report_work_stuck_count()), 6::numeric, 'its count');
select is((select total - pg_temp.was('landing') from public.report_landing_work()), 6::numeric, 'the Reports landing');
select is((select red - pg_temp.was('red') from public.report_landing_work()), 5::numeric, 'red from 5 days: all but the ticked one');

-- 3. Waiting by age ------------------------------------------------------------------------------------------------
select is((select array[sum(w.open) - coalesce(max(b.o), 0), sum(w.b_1_2) - coalesce(max(b.y), 0), sum(w.b_3_5) - coalesce(max(b.a), 0),
             sum(w.b_ge5) - coalesce(max(b.r), 0)] from public.report_work_waiting() w, ages_was b),
  array[8, 2, 1, 5]::bigint[], 'all eight wait: the two made yesterday under two days, the ticked one amber, five red');

-- 4. Client work, and the client's month ---------------------------------------------------------------------------
select is((select jsonb_build_object('stuck', c.stuck, 'stage', c.stuck_oldest_stage)
           from public.report_client_board_v3(app.month_start(app.today_ist()), app.today_ist(), pg_temp.last_month(), app.month_start(app.today_ist()) - 1, pg_temp.fx('client')) c
           where c.project_id is null),
  '{"stuck": 6, "stage": "Script"}'::jsonb, 'the client: 6 stuck, the oldest at Script');
select ok((select c.stuck_oldest_days between 10 and 11
           from public.report_client_board_v3(app.month_start(app.today_ist()), app.today_ist(), pg_temp.last_month(), app.month_start(app.today_ist()) - 1, pg_temp.fx('client')) c
           where c.project_id is null), 'and the oldest since the cycle began');
select pg_temp.as_member('admin');
select is((select c.stuck
           from public.report_my_client_board(app.month_start(app.today_ist()), app.today_ist(), pg_temp.last_month(), app.month_start(app.today_ist()) - 1, pg_temp.fx('client')) c
           where c.project_id is null)::integer, 6, 'its Admin reads the same');
reset role;

-- 5. What a close would keep ---------------------------------------------------------------------------------------
-- Inside a close: the Owner asks, the function runs as the database's owner.
select pg_temp.as_member('owner');
reset role;
select is((select (c ->> 'stuck')::integer
           from jsonb_path_query(app.month_snapshot_reports(pg_temp.fx('org'), pg_temp.last_month()), 'strict $.**.clients[*]') c
           where c ->> 'client_id' = pg_temp.fx('client')::text limit 1), 6, 'a closed month keeps the same count');

-- 6. Only added work: nobody is told it waits ----------------------------------------------------------------------
delete from public.project_item_stage_list where item_id not in (pg_temp.fx('added1'), pg_temp.fx('nocycle1'))
  and project_id in (pg_temp.fx('month'), pg_temp.fx('once'));
select pg_temp.as_member('owner');
select is((select total - pg_temp.was('landing') from public.report_landing_work()), 0::numeric, 'work made yesterday alone: nothing stuck');
select is((select c.stuck
           from public.report_client_board_v3(app.month_start(app.today_ist()), app.today_ist(), pg_temp.last_month(), app.month_start(app.today_ist()) - 1, pg_temp.fx('client')) c
           where c.project_id is null)::integer, 0, 'and none on the client');
reset role;

-- 7. Unchanged: who may call them ----------------------------------------------------------------------------------
select ok((select bool_and(not has_function_privilege('anon', p.oid, 'execute') and p.proconfig @> array['search_path=""'])
           from pg_proc p where p.proname in ('report_work_stuck', 'report_work_stuck_count', 'report_landing_work', 'report_work_waiting',
             'report_client_board_v3', 'report_my_client_board', 'month_snapshot_reports')),
  'anon still calls none of them, and each keeps its empty search_path');

select * from finish();
rollback;
