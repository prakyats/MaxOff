# phase-v72: handoff

Branch `weak-signal-clear-late` (v4.24.0), one commit on the weak signal (v7.0); built as `phase-v72`. **v7.2: Clear Late, Stay until for any day, the days ahead readable** (owner-approved 23 Dec 2026, as drawn). The rules: WORKFLOWS §1 and §9, DATA-MODEL §3, PERMISSIONS "v7.2".

## What changed, by screen
- **Start day and End day with no signal** (`day-actions.tsx`): tappable, send nothing, say "No network, tap again." The phone keeps the day's first try per person (`domain/offline-tries.ts`, `localStorage`), a tap that got no answer included: `startTry` keeps it before the request goes and drops it once the server answered, for the button and the late sheet alike. Retry asks what the button asks (`tap`), and the prompt reads the late rule again when the signal is back. `startDay` sends the note also when the start was saved already. It travels **with** the start (`startDay({ offlineTry })`), never in a request of its own; the late sheet's reason starts from it ("From your phone").
- **Approvals and the Owner's Today** (`pending-days-group.tsx`, `clear-late-button.tsx`; `first` in the shared row, `approval-group.tsx`): "no network" beside the name, **Clear Late** in Approve's place; the panel says both times, with Correct…, Approve as late, Clear Late. It is sent at once and **Undo is a call of its own**: Approve waits six seconds, and a Clear Late that waited too could be overtaken by "Approve n on time". Undo is there for 6 seconds, as Approve's (the advisor, 24 Dec 2026: no button in the panel), comes back if it got no answer, and goes once the day is approved here. On Today the folded line counts only the days its batch holds (`batch.held()`).
- **Every figure** that counts a Late leaves a cleared one out, in the database's reads. The Owner's opened day says "Late cleared · was 22 min" and who; the person's says nothing (`shownEvents`). A saved end-of-day report is marked when it is read (`withLatesCleared`, one read more on that page); a closed month is left as it is.
- **A person's page** (`person-stay.tsx`, `person-menu.tsx`, `stay-until-sheet.tsx` with a day): Stay until… in ⋯, a line under their today for each day set. Moved to another day (`attendance_stay_plan_move`), it is one step and one alert. The sheet's sentence, first time and left button are about **the day that is chosen** (`ahead.set`; today's own, once started, comes with id null and has no line); an unused one has "Take it back". Everyone today's own sheet is as it was.
- **My Day, an Admin's Today**: "Stay until 8 pm today" under Start day (no read of its own).
- **The days ahead** at 60 % in `day-calendar.tsx` and `eod-calendar.tsx` (contrast held by a test).
- **Approvals is 64 KB lighter than its base**: the Correct… dialog loads after the page (`correct-day-dialog-lazy.tsx`). The late sheet, lost with the signal, is asked for again by the tap.

## Database (two migrations, expand-only)
`20261224120000_v72_clear_late` and `20261224121000_v72_stay_until_any_day`; pgTAP 250 (the note), 251 (Clear Late and Undo), 252 (the plans), 253 (every figure, corrections, a closed month). Both are written to run where November's draft of this stands (staging holds it from `phase-v70`): `if not exists`, and the draft's two triggers go. Tried both ways locally. `app.attendance_hours_on()` was timed with a year of data: level with before on an ordinary day.

## The review of 24 Dec 2026 (27 points)
All mended, each with a test (the list is in the private notes). One word of its own: an unused day's left button is "Take it back", not "Cancel", or such a day could not be taken back any more.

## A start whose answer was lost (24 Dec 2026, from a red in PR #272's second run)
The start is saved, the phone isn't told, and the page re-reads itself (a live update, or a return to the app): the day has started, so "Started working?" goes, and an open late sheet with it. That is right, but the phone's first try stayed on the phone, and the Owner saw a Late without "no network". **Add a reason** on the strip now starts from it ("From your phone") and takes it along (`LateReasonButton`, `addLateReason`); nothing is sent without that tap. A reason somebody had typed in the sheet that went is typed again there.

## Known, on purpose
- **Correct… leaves the minutes**, as before: a day approved as late stays late in the month. So does a late start on a half day (its leave approved it already, so there is no Clear Late).
- A person's Attendance tab has "Approve as present" on a waiting day and no Clear Late there.
- The note is the phone's word and no proof.

## At the join
- Security part C lists who may run each function: `attendance_note_offline_try`, `attendance_clear_late`, `attendance_stay_plan_set`, `attendance_stay_plan_move`, `attendance_stay_plan_clear`, `attendance_stay_plans_ahead`, `app.stay_plan_rule`, `app.stay_plan_not_used`, `app.stay_plan_put` need their lines.
- v7.1 keeps early taps on Approve and Review: **Clear Late gets none** (a write; `tests/hold-tap.test.ts`).
- `00_core_base.test.sql` counts the internal functions (231 here).
- v7.0's lint rule `maxoff/answered-action` passes as it is: the Undo of Clear Late goes through `answered()`, Start day catches a lost answer itself. **Start day must not go through `answered()`**: it tells "no answer" from an answer by the throw, and `answered()` turns it into a refusal, so the first try would be forgotten.
- The calm People draws the Owner's days as lines (`dayLine` with his viewpoint): a cleared Late must read "Late cleared" there too, and `person-stay.tsx` keeps its place under today.

## Equal reads of one page (24 Dec 2026, found by CI's speed check on PR #272)
v7.0's 10 s limit gives every database request a signal, and Next shares no `fetch` that has one: `/calendar` read holidays, settings, the directory and the task types twice (its own, and the New task form's setup). Both use `tasks/reads.ts` now (`cache()`, once per request; `tests/shared-reads.test.ts`). Counted on every page as Owner, Admin and Crew: 153 loads, 4 with a repeated read before (all `/calendar`), 0 after. **New code:** what two parts of one page read goes through one shared reader.

## Tests
Unit: `offline-tries`, `stay-plans`, `review`, `history`, `eod`, `day-calendar-contrast`. Browser: `eod-report.spec.ts` (a saved report's cleared Late) and `working-hours.spec.ts` (1280, 375, 430; it runs only in that project, and not between 23:56 and 00:01 IST).
