# Handoff: `comp-use-by` (v5.1.0, comp leave with a chosen last day)

**State, 30 Dec 2026:** built on `main` (`4a33edc3`, v5.0.0). One migration, `20261230150000_comp_leave_use_by`, expand-only. The owner approved the picture ("design approved., build it",
30 Dec; maxoff_data `samples/2026-12-30-use-by/`). Wanted live on 31 Dec or 1 Jan.

**Why:** comp leave always ended with the month it was granted in, so the Owner could not give a day in December for 1 January.

## What changed

- **The grant window** (`comp-leave-owner-actions.tsx`): "Use by" with this month's last day (chosen first) and next month's, side by side (`core/ui/composites/use-by-choice.tsx`, for both modules). The dates are kept
  as the window opened with them, and the chosen one is **sent as a date**.
- **The database:**
  - `comp_leave_grant` has a fifth, optional `use_by`: one of those two days, else `VALIDATION`; without it this month's end. The same request key with another day: `CONFLICT`.
  - `comp_leave_balance` has a third column, `parts`: the free days of each last day. `own_comp_leave()` hands the row on, so no read was added.
  - All three are dropped and created in the one migration: never two of one name for PostgREST. **The released app goes on working with them** (four names; five; two columns).
  - `leave_submit_comp` and `app.comp_credit_draw` (the split day, the Owner's correction and edit) draw the credit that **ends first**, then the oldest.
- **The words** (`domain/credits.ts`): with two last days "1 day by 31 Dec, 1 day by 31 Jan" on every place that says the balance; with one exactly as before.
- **Extra work's Decide window** (Approvals, and Today's list) has the same choice once a grant is chosen, not with No comp leave (owner, 30 Dec, on both pictures: "Yes, build both"). `extra_work_note_decide` has a sixth,
  optional `use_by`; both functions check it in one place, `app.comp_last_day`.

## Stays right with a last day in the next month (looked at)

Revoke, the leaving list (it groups by last day), the dates the leave form offers, the message with its push, the month report (`credits_used` and `credits_expired` are left out of
"changed since close": pgTAP 220 has the case granted in one month, used in the next).

## Checked

- pgTAP 280 (83): each role, both days, every day from 40 before to 100 after on six dates (year end, 31 January, leap February), midnight on 31 December, the request key, the balance, the four ways a credit is drawn, Revoke,
  the leaving list. It sets its own day, so it holds on any day.
- `e2e/extra-work.spec.ts` at 375, 430 and 1280: the whole way (granted for next month, asked for, approved), two last days on every screen, the window by keyboard, and Decide with a day of next month.
  An older step there failed at 375 on a month's last days, on `main` too by reading (the short date list lies on the button; `phoneLooks` now).

- `pnpm inventory`: nothing gone; the guide's changed sentences only. Left out as not of this branch: a line on an Admin's Today that comes with the date, and a key missing on this machine.

## For later, on its own, once v5.1.0 is live

- **From the tap on "Sign in" to My Day took 2.0 to 6.4 s on the preview** (30 Dec 2026, seven times, from CI's machine, runs 52793107610 and 52793919329; 0.5 to 0.7 s on a local stack). This branch changes nothing in sign-in. Measure it against
  `main`: where the time goes, and whether a tap before the form is alive is lost.

## Next

The advisor's look, "push approved", the pull request, the builder's walk (`e2e/walks/v510.walk.ts`, branch `comp-use-by-walk`), the owner's walk.
