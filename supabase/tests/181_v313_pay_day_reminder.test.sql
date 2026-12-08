-- v3.13 pay-day reminder, the job (migration v313_pay_day_reminder; WORKFLOWS §8 expense_pay_day, §9),
-- at explicit instants in 2027 (Sundays off, the seed's organization):
--   1. the due day: the pay day itself; moved past a Sunday and a holiday; carried into the next month;
--   2. the pay day with approved, unpaid claims: ONE notification to the Owner, the words (people, claims
--      from earlier months, singular and plural), the link, the payload month, never an amount;
--   3. the day before: nothing; sent twice on the day, or the day after once sent: once;
--   4. nobody but the Owner gets it (Admin, Crew); submitted and paid claims are not counted;
--   5. a pay day with nothing unpaid: nothing; claims approved after it (or a missed run): the next 08:00
--      catches up, once, within the month;
--   6. the off-day shift: nothing on the Sunday or the holiday, the reminder on the next working day;
--   7. a pay day carried into the next month is that month's (payload month);
--   8. no active Owner: nothing.
-- Run with app.is_working_day revoked from authenticated (v75_definer_grants): the job reads the
-- organisation's own days off. Neutral names.
begin;
create extension if not exists pgtap with schema extensions;
select plan(26);

create temporary table fx (key text primary key, id uuid not null);
insert into fx values
  ('owner', '10000000-0000-4000-8000-000000000001'),
  ('admin', '10000000-0000-4000-8000-000000000002'),
  ('staff', '10000000-0000-4000-8000-000000000003'),
  ('c_old', '00000000-0000-4000-8000-000000181001'),
  ('c_now', '00000000-0000-4000-8000-000000181002'),
  ('c_adm', '00000000-0000-4000-8000-000000181003'),
  ('c_sub', '00000000-0000-4000-8000-000000181004'),
  ('c_paid','00000000-0000-4000-8000-000000181005');
insert into fx select 'org', id from public.organizations limit 1;
insert into fx select 'cat', li.id from public.list_items li
  where li.list_key = 'expense_category' and li.org_id = (select id from fx where key = 'org') limit 1;

create function pg_temp.fx(k text) returns uuid language sql stable as $$ select id from fx where key = k; $$;
-- 08:00 IST on a date.
create function pg_temp.at8(d date) returns timestamptz language sql immutable as $$
  select (d::text || ' 08:00+05:30')::timestamptz;
$$;
create function pg_temp.run(d date) returns integer language sql as $$
  select app.expense_pay_day_reminder(pg_temp.at8(d));
$$;
create function pg_temp.sent(k text default null) returns bigint language sql stable as $$
  select count(*) from public.notifications n
  where n.kind = 'expense_pay_day' and (k is null or n.recipient_id = pg_temp.fx(k));
$$;

revoke execute on function app.is_working_day(date) from public, anon, authenticated;

-- A clean slate for the job's own rows and the claims it counts; Sundays off, no holidays in 2027.
delete from public.notification_deliveries
  where notification_id in (select id from public.notifications where kind = 'expense_pay_day');
delete from public.notifications where kind = 'expense_pay_day';
alter table public.expense_claims disable trigger user;
delete from public.expense_claims;
delete from public.holidays where date between '2027-01-01' and '2027-12-31';
update public.org_settings set weekly_off_days = '{0}', expense_pay_day = 1 where org_id = pg_temp.fx('org');

-- Claims: Crew's approved from February and from March, the Admin's approved from March (two people,
-- one claim from an earlier month on 1 March); a submitted and a paid one that never count.
insert into public.expense_claims
  (id, member_id, expense_date, amount, category_id, note, state, decided_by, decided_at, paid_on, paid_by, paid_at)
values
  (pg_temp.fx('c_old'),  pg_temp.fx('staff'), '2027-02-10', 4321.75, pg_temp.fx('cat'), 'Travel 181', 'approved', pg_temp.fx('owner'), now(), null, null, null),
  (pg_temp.fx('c_now'),  pg_temp.fx('staff'), '2027-03-01', 1234.56, pg_temp.fx('cat'), 'Food 181',   'approved', pg_temp.fx('owner'), now(), null, null, null),
  (pg_temp.fx('c_adm'),  pg_temp.fx('admin'), '2027-03-01',  987.65, pg_temp.fx('cat'), 'Cab 181',    'approved', pg_temp.fx('owner'), now(), null, null, null),
  (pg_temp.fx('c_sub'),  pg_temp.fx('admin'), '2027-01-05',  555.55, pg_temp.fx('cat'), 'Desk 181',   'submitted', null, null, null, null, null),
  (pg_temp.fx('c_paid'), pg_temp.fx('staff'), '2027-01-06',  666.66, pg_temp.fx('cat'), 'Lamp 181',   'paid', pg_temp.fx('owner'), now(), '2027-01-31', pg_temp.fx('owner'), now());

-- 1. The due day -----------------------------------------------------------------------------------------------
select is(app.expense_pay_day_due(pg_temp.fx('org'), '2027-03-01'), '2027-03-01'::date,
  'the pay day itself when it is a working day (Mon 1 Mar)');
update public.org_settings set expense_pay_day = 16 where org_id = pg_temp.fx('org');
insert into public.holidays (org_id, date, name) values (pg_temp.fx('org'), '2027-05-17', 'Holiday 181');
select is(app.expense_pay_day_due(pg_temp.fx('org'), '2027-05-01'), '2027-05-18'::date,
  'a Sunday pay day (16 May) moves past the Monday holiday to Tuesday 18 May');
update public.org_settings set expense_pay_day = 28 where org_id = pg_temp.fx('org');
select is(app.expense_pay_day_due(pg_temp.fx('org'), '2027-02-01'), '2027-03-01'::date,
  'a Sunday 28 Feb is carried to Monday 1 Mar');
update public.org_settings set expense_pay_day = 1 where org_id = pg_temp.fx('org');

-- 2. The pay day (the 2nd: Tue 2 Mar), with claims ---------------------------------------------------------
update public.org_settings set expense_pay_day = 2 where org_id = pg_temp.fx('org');
select is(pg_temp.run('2027-03-01'), 0, 'the day before the pay day: nothing');
select is(pg_temp.run('2027-03-02'), 1, 'on the pay day: one notification');
select is((select title from public.notifications where kind = 'expense_pay_day' and recipient_id = pg_temp.fx('owner')),
  'Pay day: 2 people to reimburse · 1 claim from earlier months', 'the words: people, then claims from earlier months');
select is((select link from public.notifications where kind = 'expense_pay_day'),
  '/reports/month#expenses-to-pay', 'it opens Month at Expenses to pay');
select is((select payload ->> 'month' from public.notifications where kind = 'expense_pay_day'),
  '2027-03', 'the payload names the month');
select ok((select (coalesce(title, '') || coalesce(body, '') || payload::text) !~ '(4321|1234|987|555|666)'
           from public.notifications where kind = 'expense_pay_day'),
  'no amount anywhere (invariant 2)');
select is((select actor_id from public.notifications where kind = 'expense_pay_day'), null::uuid, 'no actor: the job');

-- 3. Once ---------------------------------------------------------------------------------------------------
select is(pg_temp.run('2027-03-02'), 0, 'run again the same day: nothing more');
select is(pg_temp.run('2027-03-03'), 0, 'the day after, already sent: nothing');
select is(pg_temp.sent(), 1::bigint, 'one notification in all');

-- 4. Nobody but the Owner ------------------------------------------------------------------------------------
select is(pg_temp.sent('admin'), 0::bigint, 'an Admin gets nothing');
select is(pg_temp.sent('staff'), 0::bigint, 'Crew get nothing');

-- 5. Nothing unpaid: nothing -------------------------------------------------------------------------------
update public.expense_claims set state = 'paid', paid_on = '2027-03-31', paid_by = pg_temp.fx('owner'), paid_at = now()
  where state = 'approved';
update public.org_settings set expense_pay_day = 1 where org_id = pg_temp.fx('org');
select is(pg_temp.run('2027-04-01'), 0, 'a pay day with nothing approved and unpaid sends nothing');
-- A claim approved after the pay day (as after a missed run): the next 08:00 catches up, once.
update public.expense_claims set state = 'approved', paid_on = null, paid_by = null, paid_at = null
  where id = pg_temp.fx('c_now');
select is(pg_temp.run('2027-04-02'), 1, 'the day after, missed: the next run sends April''s reminder');
select is(pg_temp.run('2027-04-03'), 0, 'and only once');

-- 6. The off-day shift, one person, one earlier claim, singular words ---------------------------------------
update public.org_settings set expense_pay_day = 16 where org_id = pg_temp.fx('org');
select is(pg_temp.run('2027-05-16'), 0, 'nothing on the Sunday pay day');
select is(pg_temp.run('2027-05-17'), 0, 'nothing on the holiday');
select is(pg_temp.run('2027-05-18'), 1, 'the reminder on the next working day');
select is((select title from public.notifications where kind = 'expense_pay_day' and payload ->> 'month' = '2027-05'),
  'Pay day: 1 person to reimburse · 1 claim from earlier months', 'one person, one claim: singular');

-- 7. Carried into the next month: that month's reminder ----------------------------------------------------
update public.org_settings set expense_pay_day = 28 where org_id = pg_temp.fx('org');
select is(pg_temp.run('2027-02-28'), 0, 'nothing on Sunday 28 February');
select is(pg_temp.run('2027-03-01'), 1, 'Monday 1 March sends February''s reminder');
select is((select count(*) from public.notifications where kind = 'expense_pay_day' and payload ->> 'month' = '2027-02'),
  1::bigint, 'recorded as February''s');

-- 8. No active Owner: nothing ----------------------------------------------------------------------------------
update public.org_settings set expense_pay_day = 1 where org_id = pg_temp.fx('org');
alter table public.members disable trigger user;
update public.members set status = 'deactivated', deactivated_at = now() where id = pg_temp.fx('owner');
select is(pg_temp.run('2027-06-01'), 0, 'no active Owner: nothing is sent');

select * from finish();
rollback;
