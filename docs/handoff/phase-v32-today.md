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

## Open
- Not started colour: decision 24 keeps amber above zero; asked the advisor whether to take a new "neutral before the start time" rule (kept (a) until answered).
- Existing e2e that read the old Today (dashboards.spec, owner-review.spec counts, loading-screens Today trace, guide-shots `owner/attendance-board` / `owner/today`): update from the full CI run.
- Guide pictures (owner/today, owner/attendance-board) once, before READY.
- Probes: Today for every role, paired vs main-preview, samples 10 (Admin 5 if it hits the 20-min limit), two-run rule; slot after v2.5 and live-refresh. India check: the owner's (command in READY).
