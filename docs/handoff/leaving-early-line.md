# Handoff: `leaving-early-line` (v5.1.3)

**State, 2 Jan 2027:** v5.1.2's `main` (`74cdcb4a`) merged in, without a conflict; not pushed yet. Built 31 Dec 2026 on `plain-address`. The owner approved the pictures the same day (maxoff_data `samples/2026-12-31-leaving-early/`, with the brief).

## The rule (WORKFLOWS §1 "Once the day is over")

An ask to leave early waits only until that person's day ends; then it is a fact of that day, on the day's one line, and one decision settles both.

## How it is built

- `app.early_leave_over(id)`: the one rule, by the end time as it is now. `public.early_leave_over(row)` is the same as a computed column, read with the lists: no read is added. The generated types don't know computed columns, so the two lists name their rows themselves (`data/review.ts`).
- **An ask is only settled from a place that shows it** (the advisor, 31 Dec). `attendance_decide()` is as on `main` and never touches one. The line's Approve and Correct… call `early_leave_settle()`: refused while the day lasts, and once answered. A day approved without it leaves the ask with its own line.
- **Two messages when the line settles a waiting day too:** the day's own, as for every day, and the ask's ("Your early leave was approved", "Your day ended at 5:29 pm."). The brief wanted one. Taking the day's back in the same transaction would send its deletion to every open MaxOff (Realtime doesn't check deletions, `must-know.md`), so both stay, as the advisor allowed.
- `listEarlyLeaveRequests()` brings every ask nobody answered: who waits now, and the others with their day as the line. `splitAsks()` lays them over the waiting days (`listPendingDays()`, as on `main`), for Approvals, Today and the export: one line a day, also when the days were read a moment before the end time, or beyond the 200 listed. A day decided before is `decided`: the same line, and the opened day says "The day was Half day". A line with an ask has the ask's id: the day may have been approved on the same open page, and an approval still in its Undo when the line changes stays the day's alone. Approve on it is `kind: "early"` on `/api/approvals/approve`, remembered for a line the list no longer has when the send leaves.
- Counts: `session_bundle()` counts such a line with the asks and leaves its day out, so the app (the released one too) reads the asks whenever there is one. The total is one a line.
- An absence MaxOff proposed keeps "Absent (proposed)" on its line, has the day's id and is approved as the day alone (`saysAsked()`): the ask is in the opened day, and has its own line once the day is decided.
- The alert's link `/approvals#early-leave` opens every group in full. With nobody waiting, the first day's line with an ask has that id.

## Kept, or chosen, beside the pictures

- **A note given with the day** doesn't stand under such a line (it would be a second row); it is in the opened day, "Their note".
- The Undo says "Approved Kabir Shah's present", as in the pictures; on a day decided before "Approved Kabir Shah's early leave".
- Asked, worked on and ended after midnight: the opened day says "Ended 1:10 am", and that end stays.
- With somebody still waiting, the link lands on that group; the days follow right under it.

## Checked (31 Dec, local)

- pgTAP 281 (74 checks): every path and role; 121, 126, 205 follow. An independent reader went over it twice; no must-fix left.
- `approvals-calm`, `working-hours`, `today-calm` at 1280, 375 and 430: 138 passed. `dashboards`, `owner-review`, `today-routine`, `approvals-say-so`, `name-opens-person`, `pre-hydration`, `guide`, `notifications`, `month-close` at the three widths: 387 passed. None red.
- Nothing lost: what went with the heading "Left early, not answered" stands in `removed-with-approval.txt` with the owner's words.

## The first full run (2 Jan, 53270134642 on `a76928e2`): two reds

- **Shard 14, this branch's own:** "a day of another month is one row as well": "Late, leaving early · 28 Nov" took two rows at 375. The machine there draws letters on whole pixels, as Chromium does with
  `--font-render-hinting=full`: 177 px for 176. Phones don't (171 for 180). A stacked line about a person may now use 4 px of the 12 before its button (`compact-line.tsx`); nothing else moves. Measured at 375, 390 and 430, both
  ways of drawing: every month, every weekday, five dates, 515 lines, one row each. **At 360 px the longest still take two.**
- **Shard 8, not this branch's:** a double tap on Back goes back two pages (IDEAS, "Flaky on main").

## To know

- On Today and Approvals such a line stands among the other days, the oldest first. With many older days waiting it can be behind "+n more" or "Show all", where "Left early, not answered" always stood in front.

## Walk: `v513-owner-walk-script.md`.
