# calm-approvals: handoff

Branch `calm-approvals`, on top of `calm-today`. **The calm Approvals** (owner-approved 22 Dec 2026, version A of the real-screen sample, for the Owner only): its own release after the calm Today. PRODUCT §4.7 "The Owner's calm Approvals" is the rule; this file is the build. **An Admin's Approvals is unchanged, panel included** ("admins are supposed to approve only the tasks").

## What changed
- **The group** (`core/ui/composites/approval-group.tsx`): `layout` says where it stands. `list` is the Owner's Approvals (`ApprovalListHeading`, one-line rows, the oldest three then "Show all n", a quiet "Approve all…"), `rows` the Owner's Today, `group` an Admin's. The Owner's rows are one component on both screens (`CompactRow` on `CompactLine`); where the decision needs the panel, Approvals ends the row in › and Today keeps its Review button. "Approve all…" unfolds the group before its question, and approves only the rows that stood there when it asked. **A group he opened stays open while MaxOff does** (`opened`, module state, as each tab's scroll: never written to the address, which is unsafe beside a live refresh, `docs/IDEAS.md`, 23 Dec 2026, "Back can stay on…"); a reload folds it. **The address is only read:** `?all=attendance` opens one group (Today's "3 days proposed absent", the month close's lines), `?all=all` them all (`APPROVALS_IN_FULL`: Today's "+n more", End of day, Month; and `landingOf` on `/open`, so every push, email and bell row that says `/approvals` or `/approvals#tasks` lands there, with no migration).
- **A reason given with a day** stands under its line (`CompactLine`'s `note`), in full.
- **The rows' words** live in the domains: Approvals' are `pendingShort`, `pendingLeaveShort` and `claimShort`, Today's `pendingDetail`, `pendingLeaveDetail` and `claimDetail`; both use `noteDetail` and `approvalFact`; leaving early has `earlyLeaveFact` / `earlyLeaveReason`.
- **The page** (`app/…/approvals/page.tsx`): the Owner's groups in `ApprovalColumns` (`columns.tsx`), an Admin's one group. `items.ts` makes a task's row for each (`ownerTaskItem`, `adminTaskItem`).
- **Leaving early** (`early-leave-group.tsx`) keeps its reason in full and both decisions on the row: it is decided within the hour and has no panel. On Today its line opens Approvals, as before.
- **A task's files by name** (`modules/handin/components/review-files.tsx`): read from `/api/handin/versions` when the row is about to be opened, never with the list: at a press or focus, or once the mouse has rested on it for 120 ms (`core/ui/composites/row-intent.ts`, branch `hover-rests`; one drawn across the list asks nothing). The tasks module and the hand-in module meet in `app/…/approvals/owner-tasks.tsx` (`OwnerTasks`), used by Approvals and Today.
- **A leave's panel** has Approve (the row's own path, with its Undo).
- **Today** (`today/owner-today.tsx`) **reads as the Owner walked it on 23 December** (advisor, the same morning: what he settled stays): "Absent (proposed)", "5 days proposed absent", "No receipt", the Review button. Only what a tap opens is new: the panels, and every day of a person's fold in view on Approvals.

## The Crew's This week (its own commits; owner-approved as drawn, 23 Dec 2026)
- **One kind of line** (`WhenAndName` in `modules/dashboards/components/day-blocks.tsx`): the Crew's full row is gone; theirs is Today's line with an optional second one (`detail`), and `whole` cuts nothing. `WeekVariant` says whose week it is (`full`, `agenda`): the "Calendar ›" beside the heading, the empty week's line and "See the week" depend on it, the line does not.
- **The words are the data's** (`weekBlocks`): "4 – 5 pm" from `endAt`, "Due 6 pm", "Holiday", "On leave"; `agendaWords` is gone. Only the Crew's pages hand over `endAt` and `detail` (`tasks/own-week.ts`), so the Owner's and an Admin's Today keep the start alone. My Day and Tasks hand over the same; since the calm Tasks (joined 23 Dec) Tasks' week leaves out what its list says (`said`), so there it is a holiday or their own leave.
- **Their own leave keeps its sentence** ("All day · You're on leave · until Thu 24"; `weekBlocks`' `crew`). It was not in the picture, so the settled words stay (advisor, 23 Dec).
- The loading picture (`ThisWeekSkeleton`) has the same line. No read added.

## What he had decided before, and his answers (23 December, 09:07)
Checked against PRODUCT, DESIGN, WORKFLOWS, the kickoff blocks and the ADRs (the whole table went to the advisor). These were on the picture he approved on 22 December, and each undoes something he had asked for by name, so he was reminded of it:

| On the picture | He had decided, and why | His answer |
|---|---|---|
| A long group shows its oldest three, then "Show all 14" | Everything in one scroll, so he never asks "am I seeing everything?" (PRODUCT §4.7, "The Approvals screen") | the new way |
| No Review button: the line opens the panel | Two actions a row, Approve and Review; what needs thought is behind Review (the same list) | the new way |
| A quiet "Approve all…", nothing solid on the page | A green "Approve all 7": "attendance today, all fine", one tap (the same list; ADR-0015, amendment of 21 October, point 3) | the new way; ADR-0015 has its dated line |
| No coloured labels on the lines | "Absent (proposed)" and "No receipt" as labels on the row (his preview review, 9 October) | the new way: "₹385 · Food", the receipt or "No receipt photo." in the panel |
| "Absent · Fri 18" | "Absent (proposed)", never cut (the same review): MaxOff marked it itself, and it does not count until he approves it | **"(proposed)" stays**: "Absent (proposed) · Fri 18" (`pendingShort`) |

## Put back on 23 December (the owner's rule: nothing lost, nothing changed without his yes)
Two readers compared the live app with this branch and with the calm Today (live since 09:12 that day). What had gone without a yes is back; what stays different is on the picture he approved and is named, a line each, in the walk script.
- **On Approvals:** the reason given with a day; a group stays open on Back; every way in but the tab opens them all; which half of a split day is comp leave; who handed a task in by full name, with "v1" when it has files.
- **On Today (its own commit, so the team gets it with this release):** the reason of a request to leave early; an earlier day's start; an expense's day; the split day's half; who has not noted a task ("Asha +2 not noted · 24 h"); the emails held back outside "See all" (`ShowFirst`'s `last`), with which limit can be changed; how many are free in the fold's words (`foldedWords`); the Owner's own line in Team today while they are booked; work an Admin still has to check in This week (`SAID_OR_DONE`); an Admin's own "Comp leave".
- **On Reports → Month (its own commit, the owner's decision of 23 December, 19:44):** a closed month's "2½ days not decided at close" is the way to Approvals again, with every group open (`APPROVALS_IN_FULL`).

## Reads
Approvals: none added (the files' count was already read; the files themselves only when a task's row is about to be opened). The Owner's Today: one small read more, `handin_counts`, only when tasks wait for the Owner, beside the unread counts. No migration, no pgTAP change, no permission change: the files' route already answers only who may see them.

## Tests
- `e2e/approvals-calm.spec.ts` (working-hours projects: 1280, 375, 430): every kind's line and its panel with Back to the same place; a long group folded, unfolded, still open after Back and over the menu, approved from its panel; every row in view from the bell, a push, the task reminder, End of day and Month; a leave approved in its panel with Undo; the files by name, on both screens, and a lost read; the columns; leaving early, at 200 % text too. The people, tasks and taps are shared with `today-calm.spec.ts` (`e2e/calm-day.ts`).
- Edited for the new rows: `owner-review`, `expenses`, `extra-work`, `split-leave`, `owner-bulk`, `tap-feedback`, `today-routine`, `working-hours`, `dashboards`, `task-page`, `freshness`, `loading-screens`. New helpers: `openApprovals`, `unfoldApprovals`, `approvalRowOf`, `openReview`.
- Unit: `approval-group`, `items`, `review-files`, `review` (attendance, leave), `hours`, `claims`, `split`.
- The builder's walk: `e2e/walks/calm-approvals.walk.ts` (read-only; the Owner and an Admin).

## Reviewed (22 and 23 December)
The review of the calm Approvals found three faults and twelve smaller points; all are fixed on this branch: a task sent back and handed in again lists its new files, not the earlier version's; a refusal stands under the row's fact, never in its place; "Approve all…" can't approve a request that arrived after its question; a late start says how late and why in the panel; a side of the page that stands alone keeps the left column; the guide promises an Undo only where there is one. Two links the review of the screens had found (Everyone today opening attendance first, a person's month opening all their tasks) were built here and taken out again on 23 December: they go with the People pages, where the Owner sees them drawn. What was left as ideas is in `docs/IDEAS.md` ("from the calm Approvals").

## Not touched, on purpose
An Admin's Approvals, the task page, "Approve says whose for a screen reader" (IDEAS, 22 Dec 2026, item 4).

## Next
See PROGRESS for the one-line state.
