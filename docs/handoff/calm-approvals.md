# calm-approvals: handoff

Branch `calm-approvals`, on top of `calm-today`. **The calm Approvals** (owner-approved 22 Dec 2026, version A of the real-screen sample, for the Owner only): its own release after the calm Today. PRODUCT §4.7 "The Owner's calm Approvals" is the rule; this file is the build. **An Admin's Approvals is unchanged, panel included** ("admins are supposed to approve only the tasks").

## What changed
- **The group** (`core/ui/composites/approval-group.tsx`): `layout` says where it stands. `list` is the Owner's Approvals (`ApprovalListHeading`, one-line rows, the oldest three then "Show all n", a quiet "Approve all…"), `rows` the Owner's Today, `group` an Admin's. The Owner's rows are one component on both screens (`CompactRow` on `CompactLine`); where the decision needs the panel, Approvals ends the row in › and Today keeps its Review button. A group shown in full stays so while the screen is open; "Approve all…" unfolds the group before its question, and approves only the rows that stood there when it asked. **Back folds it again**, as "See all" on Today: its place is never written to the address (unsafe beside a live refresh, `docs/IDEAS.md`, 23 Dec 2026, "Back can stay on…"). The address is only read: Today's "3 days proposed absent" opens Attendance in full (`/approvals?all=attendance`).
- **The rows' words** live in the domains: Approvals' are `pendingShort`, `pendingLeaveShort` and `claimShort`, Today's `pendingDetail`, `pendingLeaveDetail` and `claimDetail`; both use `noteDetail` and `approvalFact`; leaving early has `earlyLeaveFact` / `earlyLeaveReason`.
- **The page** (`app/…/approvals/page.tsx`): the Owner's groups in `ApprovalColumns` (`columns.tsx`), an Admin's one group. `items.ts` makes a task's row for each (`ownerTaskItem`, `adminTaskItem`).
- **Leaving early** (`early-leave-group.tsx`) keeps its reason in full and both decisions on the row: it is decided within the hour and has no panel. On Today its line opens Approvals, as before.
- **A task's files by name** (`modules/handin/components/review-files.tsx`): read from `/api/handin/versions` when the row is about to be opened, never with the list. The tasks module and the hand-in module meet in `app/…/approvals/owner-tasks.tsx` (`OwnerTasks`), used by Approvals and Today.
- **A leave's panel** has Approve (the row's own path, with its Undo).
- **Today** (`today/owner-today.tsx`) **reads as the Owner walked it on 23 December** (advisor, the same morning: what he settled stays): "Absent (proposed)", "5 days proposed absent", "No receipt", the Review button. Only what a tap opens is new: the panels, and every day of a person's fold in view on Approvals.

## The Crew's This week (its own commits; owner-approved as drawn, 23 Dec 2026)
- **One kind of line** (`WhenAndName` in `modules/dashboards/components/day-blocks.tsx`): the Crew's full row is gone; theirs is Today's line with an optional second one (`detail`), and `whole` cuts nothing. `WeekVariant` says whose week it is (`crew`, `agenda`): the "Calendar ›" beside the heading, the empty week's line and "See the week" depend on it, the line does not.
- **The words are the data's** (`weekBlocks`): "4 – 5 pm" from `endAt`, "Due 6 pm", "Holiday", "On leave"; `agendaWords` is gone. Only the Crew's pages hand over `endAt` and `detail` (`tasks/own-week.ts`), so the Owner's and an Admin's Today keep the start alone. My Day and Tasks hand over the same.
- **Their own leave keeps its sentence** ("All day · You're on leave · until Thu 24"; `weekBlocks`' `crew`). It was not in the picture, so the settled words stay (advisor, 23 Dec).
- The loading picture (`ThisWeekSkeleton`) has the same line. No read added.

## What he had decided before, and what turns each back
Checked on 23 December against PRODUCT, DESIGN, WORKFLOWS, the kickoff blocks and the ADRs (the whole table went to the advisor). These four were on the picture he approved on 22 December, and each undoes something he had asked for by name. The advisor reminds him; until he answers nothing changes, and each goes back alone:

| Now | He had decided, and why | To turn it back |
|---|---|---|
| A long group shows its oldest three, then "Show all 14" | Everything in one scroll, so he never asks "am I seeing everything?" (PRODUCT §4.7, "The Approvals screen") | `LIST_ROWS` in `approval-group.tsx` to `Infinity`; `more` off in `approvals/loading.tsx` |
| No Review button: the line opens the panel | Two actions a row, Approve and Review; what needs thought is behind Review (the same list) | one more `Button` before Approve in `CompactRow`, and `review` for `list` too; look at 375 px |
| A quiet "Approve all…", nothing solid on the page | A green "Approve all 7": "attendance today, all fine", one tap (the same list; ADR-0015, amendment of 21 October, point 3) | `variant="approve"` and the count in `ApprovalListHeading`'s button and in `RoutineApproveAll` |
| "Absent · Fri 18", "₹385 · Food" | "Absent (proposed)", "No receipt" on the row, never cut (his preview review, 9 October): an absence is only proposed until he approves it | `pendingDetail` for `pendingShort` in `pending-days-group.tsx`, `claimDetail` for `claimShort` in `pending-claims-group.tsx` (Today's own words) |

ADR-0015 says "each group's Approve all is the green trigger". It gets its dated line for the Owner's Approvals once he has answered, not before.

## Reads
Approvals: none added (the files' count was already read; the files themselves only when a task's row is about to be opened). The Owner's Today: one small read more, `handin_counts`, only when tasks wait for the Owner, beside the unread counts. No migration, no pgTAP change, no permission change: the files' route already answers only who may see them.

## Tests
- `e2e/approvals-calm.spec.ts` (working-hours projects: 1280, 375, 430): every kind's line and its panel with Back to the same place; a long group folded, unfolded, approved from its panel; a leave approved in its panel with Undo; the files by name, on both screens, and a lost read; the columns; leaving early, at 200 % text too. The people, tasks and taps are shared with `today-calm.spec.ts` (`e2e/calm-day.ts`).
- Edited for the new rows: `owner-review`, `expenses`, `extra-work`, `split-leave`, `owner-bulk`, `tap-feedback`, `today-routine`, `working-hours`, `dashboards`, `task-page`, `freshness`, `loading-screens`. New helpers: `openApprovals`, `unfoldApprovals`, `approvalRowOf`, `openReview`.
- Unit: `approval-group`, `items`, `review-files`, `review` (attendance, leave), `hours`, `claims`, `split`.
- The builder's walk: `e2e/walks/calm-approvals.walk.ts` (read-only; the Owner and an Admin).

## Reviewed (22 and 23 December)
The review of the calm Approvals found three faults and twelve smaller points; all are fixed on this branch: a task sent back and handed in again lists its new files, not the earlier version's; a refusal stands under the row's fact, never in its place; "Approve all…" can't approve a request that arrived after its question; a late start says how late and why in the panel; a side of the page that stands alone keeps the left column; the guide promises an Undo only where there is one. Two links the review of the screens had found (Everyone today opening attendance first, a person's month opening all their tasks) were built here and taken out again on 23 December: they go with the People pages, where the Owner sees them drawn. What was left as ideas is in `docs/IDEAS.md` ("from the calm Approvals").

## Not touched, on purpose
An Admin's Approvals, the task page, "Approve says whose for a screen reader" (IDEAS, 22 Dec 2026, item 4).

## Next
See PROGRESS for the one-line state.
