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
