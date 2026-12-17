# fix-person-month-back (17 Dec 2026)

**Bug (owner, phone):** Reports → Month → a person → that person's Month → a calendar day (`/people/<id>/attendance?month=…&day=…`) → the header's back → **People** instead of the person's month.

**Cause:** the day link is a push (a real drill-down, §14.2 b), so the history entry was right and the phone's back gesture already returned to the month (`month-summary.spec` "a calendar day opens that day in Attendance…"). The header's back control (`BACK` in `src/app/(main)/(app)/people/[id]/layout.tsx`) had `from` origins for Today, Approvals, Reports → Month, End of day, but not the person's own `/people/<id>/month`, so `backSteps` saw an unknown page beneath and replaced to `/people`.

**Fix:** `BACK` → `backFor(id)`, adding `{ path: /people/<id>/month, label: "Month" }`. No read added (the id is already awaited), `core/ui/navigation/moves` untouched, the pre-hydration script carries the same origins through `data-back-from`. Tabs still replace, so a tab switch never leaves Month beneath; Attendance opened directly still backs to People. No guide wording changes.

**Tests:** `e2e/month-summary.spec.ts` (installed, 375 and 430): "the header's back from a day opened on the person's month returns to that month" (the gesture closes the day sheet; the header's back is named "Back to Month", lands on the same month with the scroll kept; then back to Reports → Month, then Reports).

**State:** see PROGRESS row.
