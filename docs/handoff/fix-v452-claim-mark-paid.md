# Handoff: `fix-v452-claim-mark-paid` (v4.5.2 "Mark one claim paid")

Only this branch writes this file. Builder session reports to the advisor (`session_015vyzMUgXy4TaM5bDuVMZze`).

## Scope (owner, 15 Dec 2026, via the advisor)
- `src/modules/expenses/components/member-month-claims.tsx`: each approved claim's row has a secondary small **Mark paid** again (removed in v3.12's redraw, 31b23f90), opening the existing confirm sheet for that one claim. The top **Mark paid** stays the page's one solid action. 44 px on a phone without growing the 64 px row (negative margin), 32 px with a mouse. Doc comment fixed.
- `src/app/(main)/(app)/people/[id]/month/loading.tsx`: the two skeleton claim rows draw that shape (text, amount, button).
- Guide (Owner, a person's month) and RELEASE-NOTES.
- e2e added in `e2e/month-summary.spec.ts`: "v4.5.2: one approved claim marked paid from its own row; the other stays to pay" and, installed (375/430), "v4.5.2: back closes one claim's Mark paid, then leaves the person's month".

## Tests skipped locally (owner, 15 Dec 2026: "skip all the tests for now and push soon"; do them later)
- **Not run locally before the push:** `pnpm check` (unit tests, pgTAP `db:test`, `build`, `budget`), and the touched e2e. Only typecheck, lint and format ran.
- **The new e2e has not passed yet.** A first local run (desktop, 375, 430) failed at 375/430 on the new test's `toBeInViewport` (the claims sit under the month card on a phone); the spec now scrolls the row into view first, and that fix has **not been re-run**. The installed back-gesture test for the row's sheet did not run either (the serial file stopped at the failure).
- **To do later, in order:** `pnpm db:reset && pnpm check`; then `npx playwright test e2e/month-summary.spec.ts --project=desktop --project=mobile --project=mobile-lg`; fix any red at the cause. The PR's full CI runs the same and is the first real result.

## After the push (15 Dec 2026)
- PR #221 CI 49571545908: green apart from shard 3, `reports-glance.spec.ts:636` [desktop] (twice). Cause: the Expenses to pay card's " · 1 from earlier month" span was `whitespace-nowrap` and overflowed at large text; v4.5.2's new month-summary test leaves an earlier month's claim unpaid, which shows it. Fixed: `inline-block max-w-full` (`expenses-to-pay-card.tsx`). Also `reports-glance.spec.ts:331`'s total pattern now allows paise ("₹970.50"; month-summary's installed tests leave ₹420.50 unpaid when the files run together).
- Now run before the second push: `pnpm check` green (3526 unit, pgTAP, build, budget); month-summary + reports-glance at desktop/375/430, workers=1: all pass except `reports-glance.spec.ts:522` [mobile-lg] (the Reports brief's overdue from earlier months), which also fails 2 of 3 alone with `--repeat-each=3` and touches nothing in this PR: logged in IDEAS for the next builder. The skipped-tests note above is now closed apart from that.
