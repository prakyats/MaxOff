-- The end-of-day alert's words (23 Dec 2026, migration eod_report_words): one task is "1 task completed". A live
-- fault: it said "1 tasks completed". The same for one deliverable and one that waits for the Owner; none and
-- several read as before, and so does a report saved before v3.1. Only the server writes it.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

create function pg_temp.words(done integer, overdue integer, tasks integer, waits integer) returns text language sql as $$
  select app.eod_report_text(jsonb_build_object(
    'strip', jsonb_build_object('deliverables_done', done, 'overdue_now', overdue, 'tasks_completed', tasks, 'wait_for_you', waits),
    'attendance', jsonb_build_object('counts', jsonb_build_object('in', 4, 'on_leave', 1))));
$$;

select is(pg_temp.words(1, 1, 1, 1), E'1 deliverable done · 1 overdue now · 1 task completed · 1 waits for you\nIn 4 · 1 on leave', 'one of each');
select is(pg_temp.words(0, 0, 0, 0), E'0 deliverables done · 0 overdue now · 0 tasks completed · 0 wait for you\nIn 4 · 1 on leave', 'none');
select is(pg_temp.words(2, 3, 4, 5), E'2 deliverables done · 3 overdue now · 4 tasks completed · 5 wait for you\nIn 4 · 1 on leave', 'several');
select is(pg_temp.words(11, 1, 21, 101), E'11 deliverables done · 1 overdue now · 21 tasks completed · 101 wait for you\nIn 4 · 1 on leave',
  'only one itself is one: 11, 21 and 101 are not');
select is(app.eod_report_text('{"attendance":{"counts":{"present":3}},"tasks":{"completed":{"count":1}}}'::jsonb), '3 present · Tasks: 1 completed',
  'a report saved before v3.1 reads as it did');
select is(app.eod_report_text('{}'::jsonb), 'A quiet day.', 'and an empty one');
select ok(not has_function_privilege('authenticated', 'app.eod_report_text(jsonb)', 'execute')
          and not has_function_privilege('anon', 'app.eod_report_text(jsonb)', 'execute'), 'no member calls it');
select ok(has_function_privilege('service_role', 'app.eod_report_text(jsonb)', 'execute'), 'the server does');

select * from finish();
rollback;
