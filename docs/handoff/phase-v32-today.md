# Handoff: phase-v32-today (v3.2 "Today")

Spec: `docs/handoff/one-truth-spec.md` §A (owner-approved 30 Nov; it wins over the old code). Advisor GO 1 Dec (v3.1.0 live).

## Built
- **Needs you** (`app/(app)/today/owner-today.tsx`): one-line rows (`core/ui/composites/compact-line.tsx`, shared by `CompactRow`, the folded person row and the early-leave row; `APPROVAL_ROW_MIN_H` = 56 px), waiting only from a day; routine days (`isRoutineDay`: Present by choice, started on time, no note, not proposed / day off / on approved leave) folded when ≥ 2 into `RoutineDaysRow` (`modules/attendance/components/routine-days-row.tsx`, lazy chunk): confirm sheet listing each person + start time, "Approve n days", one 6 s Undo for the batch (DelayedSends), each day sent by its own `/api/approvals/approve` call; max 5 rows then "+n more · Approvals". Heading count = `approvalsWaiting()` (`core/auth/approvals-count.ts`), the same function as the Approvals tab badge (`(app)/layout.tsx`).
- **Attention**: overdue tasks (`overdueRisks`, handed-in never), not noted (amber), each Admin behind (`public.deliverables_behind()`, migration `20261201164357_v32_today_behind`, pgTAP 152, over v3.1's `app.deliverables_by_admin`) → `/reports/client-work?view=admin`.
- **Attendance** (`today-board.tsx`): three cells, "In n (k await your OK)" (`summary.in`, `attendanceIsIn`), Not started, On leave; the absent / not-ended / late lines unchanged.
- **This week**: `WeekRow.exception` (overdue by `isOverdue`, leave, holiday); `chips="exceptions"` on the Owner's Today only (My Day / Tasks / Admin keep the "Due" chip); the row no longer wraps (› on the title's line).
- Skeleton: the Owner's loading traces Needs you only (Attention may come before the card); `ApprovalRowSkeletons` one line.
- Guide: `owner-today`, `owner-today-needs-you` rewritten. Release notes v3.2.
- Tests: unit (isRoutineDay, In count, approvalsWaiting, week exceptions); pgTAP 152; e2e `today-v32.spec.ts` (order + one count, fold + sheet + Cancel, Undo, 44 px / 12 px at 375/430, installed back closes the sheet).

## Resumed (2 Dec, advisor: v3.2's turn); paused earlier the same day (owner: one piece of work at a time)
- Walk PASSED (owner, 2 Dec). Review of #190 fixed (42e50fb7) and the large-text squeeze fixed (e2c73422); head **e2c73422**, PR #190.
- Last full CI 46839834237 on e2c73422: every Today spec green, instant-skeleton green; two reds not in v3.2's files (below).
- **No pushes, no CI, no probes until the advisor says it's v3.2's turn.** #190's pull_request run is then the only full run (never also dispatch; cancel superseded runs).
- **On resume:** merge main → instant-skeleton trace (below) → fix at the cause → push once → the PR run green → merge.

### instant-skeleton: the trace (2 Dec, resumed; main f80d2dca merged)
- Installed Owner at 375 px, CPU 4× (CDP), CI-like Today data, longtask observer, the 2 s after hydration, 5 rounds a side, same machine:
  - branch c694781f: 2.6 long tasks per round, 177 ms of long-task time per round;
  - main f80d2dca: 3.6 per round, 259 ms.
- The same shape on both (the hydration task, ~55 ms right after it, one 60-75 ms task 250-600 ms later); main has extra 50-55 ms tasks the branch lacks. **No branch-only long task: nothing to fix.**
- Locally with one worker (as CI's shards): the Today specs, large text and instant-skeleton, 56/56. Run with several workers locally, the shared Owner's Today churns (other projects' fixtures, live refresh), which reds what is measured mid-change; CI runs one worker per shard.

### instant-skeleton (required before merge)
- On this branch it redded in 6 of 9 full runs, across three steps:
  - Owner "bar tab → Tasks: skeleton never in the page": 46696281800, 46703658068, 46720790938, 46731635318;
  - Admin variant, mobile-lg: 46830418308, cancelled run;
  - Owner "More sheet → Clients" 307 ms vs 300: 46833728229.
- Green in 46726059749, 46741734821, 46824868638, 46839834237 and the diag run 46738185455.
- Main: 0 reds today.
- Ruled out so far:
  - Today's first-paint prefetch order (the same as main; /tasks in the first wave).
  - Local counts, same machine, CI-like data, `--repeat-each=10 --workers=1`: branch 39/40, main 40/40; the "never" mode 0 of 80.
- **Next (advisor):** trace the installed Owner mobile flow from Today on this head, locally with CPU 4× throttle; list long tasks over 50 ms in the 2 s after hydration, branch vs main; fix any branch-only long task at its cause.
- Suspects to check first:
  - the routine row's module-scope `RoutineBatch` and its listeners;
  - the lazy chunks of Needs you;
  - Realtime subscribe work on Today;
  - `useSyncExternalStore` `data-ready` re-render.
- Never raise the 300 ms.

### Reds seen on e2c73422 / cd6722f8, not v3.2's (log on main's IDEAS when the advisor's queue item 3 takes them; here only for now)
- `where-work-is-stuck.spec.ts:97` [mobile] (v3.3, Reports stages): `summary` box 0 vs ≥ 44 right after goto. Same-machine A/B, `--repeat-each=3`, mobile + mobile-lg: main 7ab3aa3c 2/6 red the same way; branch 1/6.
- `owner-assignee.spec.ts:60` [mobile-lg] (client screens): a tap target measured 43.99994 px vs ≥ 44 (subpixel); branch 6/6 green locally.
- `expenses.spec.ts:377` [mobile-lg] (46833728229): an unasked document load of /settings/expenses. The Settings link was tapped at `live:false, hydrated:false` (the pre-hydration tap fallback, as task-requests:337 in IDEAS). Not Today's; the held-tap work (#191) is in that area.

## Owner amendment (1 Dec, recorded in the spec §A)
- The Owner's own tasks due today: Needs-you rows (`today-my-task-row`, "Open", `ownerMyTasks` over the not-overdue tasks; "+n more · My tasks" past 3); overdue ones in Attention only.
- Attention also holds leave clashes (`leaveRisks`, today and tomorrow), who can't be reached (`readUnreachable`), emails held back (`heldEmailsLine`), only when present.
- Today's tasks and Client work lines stay removed. Task rows in Needs you show who handed in and when ("Admin approved · …" after an Admin's check), never "Needs you".

- Not started stays amber above zero (kickoff 6 decision 24; advisor confirmed (a), 1 Dec).
- Task rows in Needs you: no meta under a day (only "Admin approved" / "late"); the row opens the review.
- Large text: `CompactLine` is one line from an 11 rem line (container query `@container/line`), else what-and-when wraps (keeps 64 px); the routine label wraps; This week's chip wraps under the title, never the ›.

## Status
- Old-Today specs moved to v3.2 (order, three counts, one count = badge, one-line rows, exception chips, own tasks, leave clash, loading trace with the new row kinds).
- Guide pictures retaken (owner/today, owner/attendance-board, owner/today-late-line), 10fe589c.
- Full CI green: 46741734821 on 78ec638f. Watch: instant-skeleton owner installed ("skeleton never in the page") was red in 4 of 6 earlier runs (main 1/1 green; not reproducible locally in shard order, 1 CPU or with CI-like data); complete-prompt:133 red 2 of 4. Diagnostic branch `diag-v32-skeleton` (throwaway, never merged) records the /tasks prefetch around the tap.

## Speed and instant-skeleton (2 Dec)
- Probes, the A/B and the A/A: in RELEASE-NOTES v3.2 "Speed gate". India check waived by the owner (2 Dec).
- instant-skeleton: logged in IDEAS "Flaky on main" (advisor accepted; local 39/40 branch vs 40/40 main; the CI failure mode 0 of 80). The final full CI on the READY head must be green on every shard.
- Merged `main` c17187ad (2 Dec): v2.5's revenue line stays the main column's last line, under Attendance.

## Review of #190 (advisor, 2 Dec): fixed
- M1/M2: Approve all sends exactly the days the sheet listed (a snapshot at confirm), and the batch outlives the row (`components/routine-batch.ts`, module scope): a refresh that unmounts the row neither cancels nor sends it early; only leaving the page sends it at once. Unit tests `routine-batch.test.ts`.
- M3: one budget of five rows for Needs you (approvals first, then the Owner's own due-today tasks; "+n more · Approvals" / "+n more · My tasks").
- M4: the Owner's loading traces the attendance card after Needs you (`TodayCardSkeleton`).
- M5: `isRoutineDay(day, setHours)`: a day with no set hours (working hours off, the org's day off, an older day, a first day) is never routine. The fold specs moved to `e2e/today-routine.spec.ts`, in the working-hours projects (hours on), with a no-set-hours case.
- S6: "+n more · Approvals" is the heading's count less the items shown (`data-shown-items`), asserted equal in today-v32.spec.
- S7: guide: the routine row opens the same sheet.

## Open
- Probes: Today for every role, paired vs main-preview, samples 10 (Admin 5 if it hits the 20-min limit), two-run rule; slot after v2.5 and live-refresh. India check: the owner's (command in READY).
