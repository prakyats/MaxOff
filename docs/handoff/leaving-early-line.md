# Handoff: `leaving-early-line` (v5.1.3)

**State, 31 Dec 2026:** built on `plain-address` (v5.1.2, `f9839448`), local only. The owner approved the pictures the same day (maxoff_data `samples/2026-12-31-leaving-early/`, with the brief).

## The rule (WORKFLOWS §1 "Once the day is over")

An ask to leave early waits only until that person's day ends; then it is a fact of that day, on the day's one line, and one decision settles both.

## How it is built

- `app.early_leave_over(id)`: the one rule, by the end time as it is now. `public.early_leave_over(row)` is the same as a computed column, read with the lists: no read is added. The generated types don't know computed columns, so the two lists name their rows themselves (`data/review.ts`).
- `app.early_leave_settle()`: the one writer of `approved` and `corrected`, called by `attendance_decide()` and `early_leave_decide()`. Whether the ask is over is read before a correction changes the day.
- `listPendingDays()` brings the ask with its day (`asked`). `listEarlyLeaveRequests()` brings the others: those still waiting, and those whose day was decided before (`decided`: the same line, its Approve is `kind: "early"` on `/api/approvals/approve`). `splitAsks()` puts them where they belong, for Approvals, Today and the export.
- The badge, Today's count and the morning message leave out an ask its waiting day carries. Approvals reads the list of asks only when that count is above zero, which still holds: a carried ask comes with its day.
- The alert's link `/approvals#early-leave` opens every group in full. With nobody waiting, the first day's line with an ask has that id.

## Kept, or chosen, beside the pictures

- **A note given with the day** doesn't stand under such a line (it would be a second row); it is in the opened day, "Their note".
- The Undo says "Approved Kabir Shah's present", as in the pictures; on a day decided before "Approved Kabir Shah's early leave".
- Asked, worked on and ended after midnight: the opened day says "Ended 1:10 am", and that end stays.
- With somebody still waiting, the link lands on that group; the days follow right under it.

## Walk: `v513-owner-walk-script.md`.
