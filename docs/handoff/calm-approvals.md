# calm-approvals: handoff

Branch `calm-approvals`, on top of `calm-today`. **The calm Approvals** (owner-approved 22 Dec 2026, version A of the real-screen sample, for the Owner only): its own release after the calm Today. PRODUCT §4.7 "The Owner's calm Approvals" is the rule; this file is the build. **An Admin's Approvals is unchanged, panel included** ("admins are supposed to approve only the tasks").

## What changed
- **The group** (`core/ui/composites/approval-group.tsx`): `layout` says where it stands. `list` is the Owner's Approvals (`ApprovalListHeading`, one-line rows, the oldest three then "Show all n", a quiet "Approve all…"), `rows` the Owner's Today, `group` an Admin's. The Owner's rows are one component on both screens (`CompactRow` on `CompactLine`). A group shown in full stays so while the screen is open; "Approve all…" unfolds the group before its question.
- **The rows' words** live in the domains: `pendingShort` / `pendingDetail` and `earlyLeaveFact` / `earlyLeaveReason` (attendance), `noteDetail` (attendance), `pendingLeaveShort` (leave), `claimDetail` (expenses), `approvalFact` (tasks).
- **The page** (`app/…/approvals/page.tsx`): the Owner's groups in `ApprovalColumns` (`columns.tsx`), an Admin's one group. `items.ts` makes a task's row for each (`ownerTaskItem`, `adminTaskItem`).
- **Leaving early** (`early-leave-group.tsx`) keeps its reason in full and both decisions on the row: it is decided within the hour and has no panel. On Today its line opens Approvals, as before.
- **A task's files by name** (`modules/handin/components/review-files.tsx`): read from `/api/handin/versions` when the row is about to be opened, never with the list. The tasks module and the hand-in module meet in `app/…/approvals/owner-tasks.tsx` (`OwnerTasks`), used by Approvals and Today.
- **A leave's panel** has Approve (the row's own path, with its Undo).
- **Today** (`today/owner-today.tsx`): the same rows, so "Absent" without "(proposed)", an expense without "No receipt", and › instead of a Review button.

## Reads
Approvals: none added (the files' count was already read; the files themselves only when a task's row is about to be opened). The Owner's Today: one small read more, `handin_counts`, only when tasks wait for the Owner, beside the unread counts. No migration, no pgTAP change, no permission change: the files' route already answers only who may see them.

## Tests
- `e2e/approvals-calm.spec.ts` (working-hours projects: 1280, 375, 430): every kind's line and its panel with Back to the same place; a long group folded, unfolded, approved from its panel; a leave approved in its panel with Undo; the files by name, on both screens, and a lost read; the columns; leaving early, at 200 % text too. The people, tasks and taps are shared with `today-calm.spec.ts` (`e2e/calm-day.ts`).
- Edited for the new rows: `owner-review`, `expenses`, `extra-work`, `split-leave`, `owner-bulk`, `tap-feedback`, `today-routine`, `working-hours`, `dashboards`, `task-page`, `freshness`, `loading-screens`. New helpers: `openApprovals`, `unfoldApprovals`, `approvalRowOf`, `openReview`.
- Unit: `approval-group`, `items`, `review-files`, `review` (attendance, leave), `hours`, `claims`, `split`.
- The builder's walk: `e2e/walks/calm-approvals.walk.ts` (read-only; the Owner and an Admin).

## Not touched, on purpose
An Admin's Approvals, the task page, "Approve says whose for a screen reader" (IDEAS, 22 Dec 2026, item 4).

## Next
See PROGRESS for the one-line state.
