-- v5.5: the every-minute jobs say when they were last called, and one that stopped is told once an outage (migration
-- v55_job_runs; WORKFLOWS §8).
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

select is((select string_agg(job || ' ' || quiet_after, ', ' order by job) from public.job_runs),
  'drive_copy 00:15:00, push_dispatch 00:15:00, upload_watch 00:15:00', 'the three jobs of the every-minute timer, each quiet for a quarter of an hour at most');
select is((select count(*) from public.job_runs where ran_at is not null), 0::bigint, 'none has run yet');
select is((select count(*) from public.jobs_stopped()), 0::bigint, 'so none has stopped: a release''s first minute');

select public.job_ran('push_dispatch');
select public.job_ran('upload_watch');
select public.job_ran('something_else');
select is((select array_agg(job order by job) from public.job_runs where ran_at = now()), array['push_dispatch', 'upload_watch'], 'a job says it was called; an unknown one says nothing');
select is((select count(*) from public.jobs_stopped()), 0::bigint, 'called just now');

update public.job_runs set ran_at = now() - interval '15 minutes' where job = 'push_dispatch';
select is((select count(*) from public.jobs_stopped()), 0::bigint, 'a quarter of an hour is still allowed');
update public.job_runs set ran_at = now() - interval '16 minutes' where job = 'push_dispatch';
select is((select array_agg(j.job || ' ' || (now() - j.ran_at)) from public.jobs_stopped() j), array['push_dispatch 00:16:00'], 'longer: it has stopped, and since when');
select is((select count(*) from public.jobs_stopped()), 0::bigint, 'told once, whoever asks next');
update public.job_runs set ran_at = ran_at - interval '1 day' where job = 'push_dispatch';
select is((select count(*) from public.jobs_stopped()), 0::bigint, 'also a day into it');
select public.job_ran('push_dispatch');
update public.job_runs set ran_at = now() - interval '20 minutes' where job = 'push_dispatch';
select is((select array_agg(j.job) from public.jobs_stopped() j), array['push_dispatch'], 'it ran again and stopped again: that is another outage');

select ok(not has_table_privilege('authenticated', 'public.job_runs', 'select, insert, update, delete')
          and not has_table_privilege('anon', 'public.job_runs', 'select, insert, update, delete'), 'nobody signed in or out reads or writes it');
select ok(not has_function_privilege('authenticated', 'public.job_ran(text)', 'execute') and not has_function_privilege('anon', 'public.job_ran(text)', 'execute')
          and not has_function_privilege('authenticated', 'public.jobs_stopped()', 'execute') and not has_function_privilege('anon', 'public.jobs_stopped()', 'execute'),
  'nor calls its functions');
select ok(has_function_privilege('service_role', 'public.job_ran(text)', 'execute') and has_function_privilege('service_role', 'public.jobs_stopped()', 'execute'), 'the Worker does');

select * from finish();
rollback;
