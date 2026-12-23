# task-list-plan: handoff

Branch `task-list-plan`, on `calm-tasks` fe82abcd (both touch the task lists' reads). One small release nobody sees. The calm Approvals
does not change these reads.

**Why:** the lists of open tasks grew slower with every task that was ever finished. A row policy lets the database test an empty date
before it asks who may see a task, and a state only after; so a list that named the state alone asked `app.task_visible()` for every task.

## What changed
- `src/modules/tasks/data/open-tasks.ts`: `onlyOpen` and `onlyFinished`, the state and the dates that go with it. Every list goes through
  one of them: the open list (Tasks, My Day), what waits for a decision (Approvals, Today), due in a range (Calendar), the finished ones
  (All tasks), and the two counts (a person's, a client's). `tests/open-tasks.test.ts` fails for a new one that does not.
- Migration `20261223160000_task_list_indexes`: `tasks_open_due_idx`, `tasks_finished_updated_idx`. Expand-only; the running Worker does
  not need them.
- **The policy, its function, the screens and the guide are as they were.**

## Why nobody sees one task more or less
- `tasks_completed_matches_state` and `tasks_cancelled_matches_state` (validated) let a task have a date exactly when it has the state. pgTAP
  239: every state with every pair of dates on the table itself, and each way a task changes: made, started, held, handed in, sent back,
  checked, completed, reopened, cancelled, reopened, archived and back. There is no function that archives a task; the column is the test's.
- The state filter stays beside the dates.

## All tasks, for the Crew and the Admins
Its finished part is "the latest 300 they may see". Somebody with fewer than 300 finished ones is still asked about all of them. Only the
finished list; the page's open part is as quick as the others.
