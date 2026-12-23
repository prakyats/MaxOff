# calm-attendance: handoff

Branch `calm-attendance`, on top of `calm-calendar`, `calm-tasks` and `calm-approvals` (it uses the hourglass, the first names and the row heights they brought). **The calm Attendance, Claims and Alerts** (owner-approved 23 Dec 2026 with three picks, each the new way): its own release after them. PRODUCT §4.2, §4.3, §4.3a, §4.11 and §4.18 are the rules; this file is the build.

**The three picks.** Alerts, the Owner and Admins: one person's alerts of one kind on one day on one line. Leave requests: by date. Expenses: by where they stand, with the sum to be paid.

## What changed, by screen
- **Shared parts** (`core/ui/composites/plain-list.tsx`, no "use client"): `PlainGroup` (a name, a quiet note, the tab's one button, column names from 38 rem of the list's own width), `PlainCard` (a card with no name), `PlainRow` (opens a panel; no row has a button), `FoldRow`, `WaitingSign`, and their skeletons. Panels are `ReviewSheet`.
- **Attendance → Leave requests** (`own-leave-list.tsx`, `leave/domain/own-list.ts`, `leave-request-details.tsx`): Coming up, Past, then "2 withdrawn". The order, the page of twenty and all the withdrawn ones come from `own_leave_page()`; the arrows are Previous page and Next page. The Owner's list of one person's leave keeps `LeaveRequestList` and `listRequests`.
- **Attendance → Attendance** (`own-attendance-days.tsx`, `dayLine` in `attendance/domain/history.ts`): a line a day. Add overtime note is in the opened day at every width (it was missing on a laptop). The Owner's view keeps `AttendanceHistory`.
- **Claims → Extra work** (`own-notes-list.tsx`, `comp-leave-line.tsx`): comp leave on one line that opens, then the notes.
- **Claims → Expenses** (`own-claims-list.tsx`, `expenses/domain/own-claims.ts`): the groups with how many, the receipt in the claim, withdrawn ones in a card of their own.
- **Alerts** (`alerts-bar.tsx` for everyone; `alert-lines.tsx` for the Owner and Admins; `notification-list.tsx` for the Crew): the words come from `calmPage()` (`calm-words.ts`) on the server, the shared lines from `alertEntries()` (`calm-lines.ts`) in the browser, so Show older can fold them again. Nobody's typed words are ever changed; what is sent is not touched.
- **Loading:** each list's outline sits beside it (`own-*-layout.tsx`, `alerts-*-layout.tsx`).

## Database (three migrations, expand-only)
- `20261223172000_calm_alerts_waiting`: `notifications_inbox_page()` re-created with five columns more, last: `waiting`, `record`, `more`, `one_actor`, `roster` (pgTAP 227). It finds how far back the page reaches before it groups anything, so a long history costs a page nothing: with 8,000 alerts 8 ms, where the released one takes 58 to 85.
- `20261223172100_own_leave_page`: a new function, the caller's own rows only (pgTAP 228).
- `20261223172200_eod_report_words`: one is singular in the end-of-day report (pgTAP 229). It is what the phone receives too.
No permission, policy, table or data changes. The released app runs on them unchanged (checked).

## Reads
Leave requests: one fewer. Attendance, Extra work, Alerts: the same. Expenses: the same; for somebody with 100 claims or more, one more, for the unpaid ones behind them.

## Tests
- Unit: `own-list`, `credits`, `history`, `notes`, `own-claims`, `list-own-claims`, `calm-words`, `calm-lines`.
- Browser (1280, 375, 430, installed on the phones): `leave`, `split-leave`, `extra-work`, `expenses`, `notifications`; outlines in `loading-screens`; large text and targets in `mobile`.
- The builder's walk: `e2e/walks/calm-attendance.walk.ts`, a run per role. Its data: `calm-attendance-items` as `staff`, `admin`, then `owner`; taken back by `calm-attendance-clear` in the same order.

## Nothing lost
The live pages and these were built side by side on one database with every state and every kind of alert, and read row by row, panel by panel, for the three roles on a laptop and a phone. An independent check followed; its nine points are built, each with a test that fails on the old way. What still differs is in the walk script's last section.

## Next
See PROGRESS for the one-line state. The calm People takes its rows from here (`own-list.ts`, `dayLine`, `plain-list.tsx`); for a person's leave by date the Owner needs a function of their own beside `own_leave_page()`.
