-- v5.5: the jobs on the Worker's every-minute timer say when they last ran, so a timer that stops is noticed (WORKFLOWS §8,
-- DATA-MODEL §9). A job that fails reports it itself; one that is never called said nothing until now.
-- Expand-only: one small table and two functions; nobody's read changes.
create table public.job_runs (
  job text primary key check (job ~ '^[a-z_]{1,40}$'),
  quiet_after interval not null check (quiet_after >= interval '2 minutes'),
  ran_at timestamptz null,
  reported_at timestamptz null
);
alter table public.job_runs enable row level security;
revoke all on table public.job_runs from public, anon, authenticated;
grant all on table public.job_runs to service_role;
comment on table public.job_runs is
  'v5.5: each job of the Worker''s every-minute timer (worker/index.js), how long it may be quiet, and when it was last called. '
  'reported_at: this outage was told to us; empty again once the job runs. No API access.';
insert into public.job_runs (job, quiet_after) values
  ('push_dispatch', interval '15 minutes'),
  ('upload_watch', interval '15 minutes'),
  ('drive_copy', interval '15 minutes');

create function public.job_ran(p_job text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.job_runs set ran_at = now(), reported_at = null where job = p_job;
$$;
revoke all on function public.job_ran(text) from public, anon, authenticated;
grant execute on function public.job_ran(text) to service_role;
comment on function public.job_ran(text) is
  'v5.5, service_role only: the timer called this job now. Said before the job does anything, so one that fails counts as called.';

create function public.jobs_stopped()
returns table (job text, ran_at timestamptz)
language sql
security definer
set search_path = ''
as $$
  -- Marked in the same statement, so two requests at once never tell one outage twice. One that has never run isn't known
  -- to have stopped: a release's first minute.
  update public.job_runs j set reported_at = now()
  where j.ran_at < now() - j.quiet_after and j.reported_at is null
  returning j.job, j.ran_at;
$$;
revoke all on function public.jobs_stopped() from public, anon, authenticated;
grant execute on function public.jobs_stopped() to service_role;
comment on function public.jobs_stopped() is
  'v5.5, service_role only: the jobs that ran before and weren''t called for longer than they may be quiet, each once an outage. '
  'Asked by an ordinary request, never by the timer itself.';
