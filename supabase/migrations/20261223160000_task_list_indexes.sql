-- The task lists read what they show, however many tasks are finished. The app's lists say "open" and
-- "finished" by the dates as well as by the state (src/modules/tasks/data/open-tasks.ts), and these two
-- small indexes hold exactly those: the open ones by deadline, the finished ones by their last change.
-- tasks_completed_matches_state and tasks_cancelled_matches_state keep state and dates the same
-- thing; pgTAP 239 holds that on every path.
-- Expand-only: nothing reads differently, no function, policy or column changes.
create index tasks_open_due_idx on public.tasks (due_at)
  where completed_at is null and cancelled_at is null;
create index tasks_finished_updated_idx on public.tasks (updated_at desc)
  where completed_at is not null or cancelled_at is not null;
