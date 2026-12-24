-- v7.5 Q6, taken back before it was ever live (owner 2026-12-24: "Is it even necessary? ... I don't think it's that
-- important"). The app counts no refusal any more, so the morning job that read the counts leaves the schedule.
-- Nothing is dropped: the table and its two functions stay, empty and unused (DATA-MODEL §1). Who may do what is
-- unchanged: no policy, grant or permission is touched.
do $$
begin
  if exists (select 1 from cron.job where jobname = 'access_refusals_daily') then
    perform cron.unschedule('access_refusals_daily');
  end if;
end;
$$;
