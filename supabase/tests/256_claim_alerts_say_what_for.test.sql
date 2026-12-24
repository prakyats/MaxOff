-- The alert of an expense claim says what it was for (owner, 24 Dec 2026; migration
-- claim_alerts_say_what_for; WORKFLOWS §9): the kind, what for, the date, on each of the four alerts, for the
-- Owner and the claimer only, and never an amount: not in the row, nor one typed into the words. Also a claim
-- with no word in it (one left empty is refused), a very long one, and one written over several lines. Neutral names only.
begin;
\ir lib/lock-job-tables.psql
create extension if not exists pgtap with schema extensions;
select plan(36);

create temporary table fx (key text primary key, id uuid not null);
insert into fx values ('owner', '10000000-0000-4000-8000-000000000001'),
  ('admin', '10000000-0000-4000-8000-000000000002'), ('staff', '10000000-0000-4000-8000-000000000003');
insert into fx select 'org', id from public.organizations limit 1;
insert into fx select 'travel', li.id from public.list_items li
  where li.list_key = 'expense_category' and li.name = 'Travel' and li.org_id = (select id from fx where key = 'org');
grant select, insert on fx to authenticated;
delete from public.notifications;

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
create function pg_temp.today() returns text language sql stable as $$ select app.notify_date(app.today_ist()); $$;
-- The one alert there is: whose, its title and its text.
create function pg_temp.told() returns text language sql stable as $$
  select string_agg(concat_ws(' | ', f.key, n.title, n.body), ' + ')
  from public.notifications n left join fx f on f.id = n.recipient_id;
$$;
create function pg_temp.whole() returns text language sql stable as $$
  select string_agg(concat_ws(' ', n.title, n.body, n.link, n.payload - 'claim_id' - 'member_id'), ' ')
  from public.notifications n;
$$;

-- 1. The four alerts ---------------------------------------------------------------------------------------
select pg_temp.as_member('staff');
insert into fx select 'one', public.expense_claim_submit(app.today_ist(), 385.5, pg_temp.fx('travel'), 'Auto to the shoot');
select pg_temp.as_system();
select is(pg_temp.told(), 'owner | ' || app.member_name(pg_temp.fx('staff')) || ' added an expense claim | Travel · Auto to the shoot · '
  || pg_temp.today(), 'added: the Owner alone, with the kind, what for and the date');
select ok(pg_temp.whole() !~ '385|₹|amount', 'no amount in it');
delete from public.notifications;
select pg_temp.as_member('owner');
select public.expense_claim_decide(pg_temp.fx('one'), 'approve');
select pg_temp.as_system();
select is(pg_temp.told(), 'staff | Expense claim approved | Travel · Auto to the shoot · ' || pg_temp.today(),
  'approved: the claimer alone');
select ok(pg_temp.whole() !~ '385|₹|amount', 'no amount in it');
delete from public.notifications;
select pg_temp.as_member('owner');
select public.expense_claim_mark_paid(pg_temp.fx('one'));
select pg_temp.as_system();
select is(pg_temp.told(), 'staff | Expense claim paid | Travel · Auto to the shoot · ' || pg_temp.today() || ' · paid on '
  || pg_temp.today(), 'paid: the claimer alone, and the day it was paid');
select ok(pg_temp.whole() !~ '385|₹|amount', 'no amount in it');
delete from public.notifications;
select pg_temp.as_member('admin');
insert into fx select 'two', public.expense_claim_submit(app.today_ist(), 40, pg_temp.fx('travel'), 'Bus');
select pg_temp.as_system();
select ok(pg_temp.told() like 'owner | % | Travel · Bus · ' || pg_temp.today(), 'an Admin''s claim: the Owner alone');
delete from public.notifications;
select pg_temp.as_member('owner');
select public.expense_claim_decide(pg_temp.fx('two'), 'reject', 'No receipt');
select pg_temp.as_system();
select is(pg_temp.told(), 'admin | Expense claim rejected | Travel · Bus · ' || pg_temp.today() || ' · No receipt',
  'rejected: the claimer alone, and why');
delete from public.notifications;

-- 2. What the words may hold ---------------------------------------------------------------------------------
create function pg_temp.says(p_note text, p_amount numeric) returns text language plpgsql as $$
declare
  v_id uuid;
begin
  -- The history's row is in the claimer's name.
  perform set_config('request.jwt.claim.sub', pg_temp.fx('staff')::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.fx('staff'))::text, true);
  insert into public.expense_claims (member_id, expense_date, amount, category_id, note)
  values (pg_temp.fx('staff'), app.today_ist(), p_amount, pg_temp.fx('travel'), p_note) returning id into v_id;
  return app.expense_claim_words(v_id);
end;
$$;
create function pg_temp.line(p_words text) returns text language sql stable as $$
  select concat_ws(' · ', 'Travel', p_words, pg_temp.today());
$$;
select is(pg_temp.says('-', 90), pg_temp.line(null), 'no word in it: the kind and the date');
select is(pg_temp.says('450', 450), pg_temp.line(null), 'only the amount: the same');
select is(pg_temp.says(repeat('lamp ', 99) || 'end', 90), pg_temp.line(repeat('lamp ', 99) || 'end'),
  'a very long one is whole: the list and the phone cut it');
select is(pg_temp.says(E'Auto\n  to the shoot\n', 90), pg_temp.line('Auto to the shoot'), 'several lines are one');
select is(pg_temp.says(w.note, w.amount), pg_temp.line(w.said), 'an amount in the words: ' || w.note)
from (values
  ('Lunch ₹450', 450, 'Lunch'), ('Lunch ₹ 1,200.50 for two', 90, 'Lunch for two'), ('Lunch Rs. 450/- for two', 90, 'Lunch for two'),
  ('Lunch rs450', 90, 'Lunch'), ('INR 450 lunch', 90, 'lunch'), ('Lunch 450/-', 90, 'Lunch'), ('Lunch 450 INR', 90, 'Lunch'),
  ('Lunch (450)', 450, 'Lunch'), ('Lunch, 1,200', 1200, 'Lunch'), ('Lunch 1200.00', 1200, 'Lunch'),
  ('Lunch 80.50', 80.5, 'Lunch'), ('Lunch 80.5', 80.5, 'Lunch'), ('Fare: 450.', 450, 'Fare')
) w(note, amount, said);
select is(pg_temp.says(w.note, w.amount), pg_temp.line(w.note), 'not an amount, so it stays: ' || w.note)
from (values
  ('Bus 45 to the 2 pm shoot', 450), ('Room 1450', 450), ('Room 201', 450), ('Tape 4500', 450), ('2.450 kg of props', 450), ('A450 battery', 450),
  ('Cabs · 5 Dec', 450)
) w(note, amount);

-- 3. Nobody runs it by hand ------------------------------------------------------------------------------------
select ok(not has_function_privilege('authenticated', 'app.expense_claim_words(uuid)', 'execute'), 'a signed-in person can''t');
select ok(not has_function_privilege('anon', 'app.expense_claim_words(uuid)', 'execute'), 'nor anybody signed out');
select is(app.expense_claim_words('00000000-0000-4000-8000-000000000999'), null, 'no such claim: nothing');
select is((select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosrc ~ 'expense_claim_words\(v_'), 3::bigint, 'the three senders use it');

select * from finish();
rollback;
