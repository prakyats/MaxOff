# v3.6 "Reports at a glance", part 2 (`phase-v36-reports-glance-2`)

Branched from `phase-v34-reports-glance` (part 1, #199) after `main` merged into it. Advisor answers, 3 Dec 2026:
- **Q1 (a):** Revenue gets ONE new Owner-only read, `revenue_months_summary`, for the last six months, through `modules/revenue`, with pgTAP per role, streamed below the card behind its own traced skeleton.
- **Q2:** People gets ONE new read, `report_people_days(from, to)`, Owner-only via `app.report_window`, using IST working days and holidays, with pgTAP per role. The strip shows for Week and Month, and for Custom only up to 31 days; a longer range shows one line instead.
- **Q3:** Month uses the ring and a small bar per person from `month_summary`, with no new read. The day strip is for People only.
- **Layout (advisor, 3 Dec, option a):** People's "Days" sits **below** "Tasks by person". The strips' height depends on how many people there are, so a section above them would move when they arrive.

## Built (local, not pushed: no push until v3.4 is live and the advisor says go)
- **Revenue** (`modules/revenue`):
  - The money ring (Achieved of Potential) with the three figures and an adding-up bar (Achieved, Remaining, On hold, Not achieved in red) and its key.
  - "Last six months" (`RevenueMonths`, ending with the month on screen): a small bar and "₹42k of ₹1.2 L" per month. Each row is a ViewLink, so a view with no history.
  - Migration `20261203090000_v36_revenue_months_summary` (finance.view, invoker), pgTAP 157.
  - The category filter now fits at 200 % text on a laptop (it was a fixed 32 rem width).
- **Month** (`modules/attendance`):
  - `TeamMonthGlance`: the ring of days worked of working days, Leave / Absent / Waiting for you, and a bar that adds up, with its key.
  - `MonthBar` on each person's row.
  - The loading screen now carries the page's description line.
- **People** (`modules/reports`):
  - `PeopleStrips`: one row per person, one cell per day (in, late, half, leave, absent, waiting, off, none, ahead), ending with what needs a word plus the person's tasks. A row is a DrillLink to the person.
  - Migration `20261203100000_v36_report_people_days`, pgTAP 158.
  - **Speed fix (3 Dec):** the days CTE is `materialized`, which takes the function from 650 ms to 5 ms for 132 people. I edited the file in place because it had never left this machine; I told the advisor.
  - `listPeopleDays` pages past PostgREST's 1000 rows.
- **3 Dec review nits on part 1:**
  - `kind` is optional on `CompactLine` and `ApprovalPersonRow`.
  - pgTAP 156, 157 and 158 check `prosecdef = false`.
  - DATA-MODEL notes why `report_work_stuck_count` keeps `v_window`.
  - IDEAS "Flaky on main": the runner port clash, `client-work:220`, and two-line Needs you rows against their skeleton.
- **Guide** (Owner): the Revenue, Month and People topics are rewritten.
  - Pictures retaken 3 Dec, 13:28–13:40 IST: `owner/revenue`, `owner/revenue-mark-all`, `owner/report-month-counts` (last month, with the row's bar), `owner/report-people`, and the new `owner/report-people-days`.
  - The guide demo gives Sample Member a decided last month (`decidedLastMonth` in `e2e/guide-shots.ts`).
  - The team ring and the six months are described in words only: with the seed's ~130 fixture members, local pictures would read "0 of 3564" and "₹0".

## Checks
- `pnpm check` green at 6fe0da7 (after a fresh `pnpm db:reset`).
- e2e green locally:
  - `reports-glance.spec.ts`: part 1, plus part 2 (Revenue, Month, People, and installed back at 375 and 430), on desktop, mobile and mobile-lg, twice over.
  - `loading-screens.spec.ts`: every `/reports*` entry, including the new Revenue months, Month and People strips entries.
  - `revenue.spec.ts`.
- New reads for the PR's speed-ab-reads block:
  - `/reports/revenue`: + `revenue_months_summary`.
  - `/reports/people`: no new read; the locked design (3 Dec) moved the strips to Month and dropped People's `month_summary` read (one read fewer).
  - `/reports/month`: + `report_people_days_v2` (the strips, one row per person: ONE call; the row-a-day v1 paged serially and failed the A/B, +690 ms), `month_summary` → `month_summary_v2` (no `member_directory`: initials).

## Loading trace for People's strips (advisor 3 Dec, option 2)
- Since Days sits under "Tasks by person" (option a), the strips' skeleton is measured only after that section has settled: `loading-screens.spec.ts` gained a `beforeMeasure` hook (beside `settle`), and the strips entry waits for "Tasks by person" (no `loading-people-report`, a `people-block` or `people-empty` shown). No assertion was weakened; "Tasks by person" keeps its own entry. Green on desktop, mobile and mobile-lg, twice each.

## Locked Reports design (owner, 3 Dec 2026): v3.6 aligned
`docs/design/reports-final-locked.html` (cherry-picked d179904d). Changed to match it:
- **Month:** each person's row carries the day strip (moved from People) in place of the 4-part bar, the legend under the card; the Team card is "Team · ‹Month› so far" with the working days gone and how many people, the ring of days worked of the working days so far, Leave / Absent / Not decided / Half days and the bar of those parts (no key). Month now reads `report_people_days`.
- **People:** tasks only (no Days, no attendance lines; its `month_summary` read is gone).
- **Day strip** (`core/ui/composites/day-strip.tsx`) in the locked colours.
- **Revenue:** the ring says "54% achieved"; the four figures (Achieved, Remaining = what is still open, On hold, Closed, not achieved, neutral) are the bar's key and add up to Potential, said under the bar with the lines not priced yet; the last six months newest first under By client, "So far" on this month, two-decimal lakhs, a bar on one scale with Potential marked.
- Header lines as drawn. The strips' `beforeMeasure` hook went with People's strips (Month's own trace covers them).
- Left for later units (the file's "new"/"planned"): Month's late starts / overtime / comp leave row, "waiting for your review" foot, Expenses card with Mark paid, per-person non-zero facts row (v3.11); Revenue's By category, By client bars, Not billed / Advances / trends / freelancer slots, close state on the six months (v3.5); People's comparable row, Sort, delay charts, Free now (v3.10).

## Next
1. Wait for the advisor: v3.4 live, then "your turn".
2. Merge `main`, `pnpm check`, ONE push, open the PR (its run is the only run).
3. Speed gate: same-machine A/B for Owner, Admin and Crew on the touched routes (`/reports/revenue`, `/reports/month`, `/reports/people`, `/today` through the shared `CompactLine`). Reads must match apart from the two declared additions. Then the CI cap probe against `main-maxoff-staging`.
4. READY post: the probe table, and the design passes done by hand against DESIGN.md (no plugins in this session).

## Corrected locked spec and owner decisions (3 Dec 2026, afternoon): v3.6 changes
- Design commits cherry-picked from `design/reports-locked`: the declutter, the review doc (`docs/handoff/reports-redesign-review-2026-12-03.md`, the checklist for v3.6–v3.13), the corrected sample, and stuck "over 3 days".
- **Month, decluttered (owner):** a row is avatar · name (role on a laptop) · strip · Worked "x of so far" · Also · To pay. "Also" lists only what the strip can't show: "n left early, not answered" (amber), "n overtime", "n comp leave"; it is blank when none. The per-kind columns, "additional leave" and the per-row pending dot are gone (advisor OK; the team "waiting" row is v3.11). The laptop header reads "1–18 Dec · 16 working days" (a past month "1–30 Nov · 21 working days"). The legend sits inside the card. Phone: name + worked, the strip, then a meta line (Also + "₹x to pay").
- **Team card subtitle:** "Working day 16 of 27 · 15 gone, 12 left including today · 9 people"; on a day off "15 gone, 12 left"; a past month "27 working days". `stripTally(strips, today)` is calendar-only now (a date is off when any strip says so); each person's so-far = `workingSoFar(month_summary.working_days, calendar)`. Half days: a plain figure with no swatch. Ring and bar aria labels are in days.
- **½ waiting days:** `month_summary_v2` (numeric pending_days; pgTAP 170) is read by `getMonthSummary`. `report_people_days` gains `waiting_half` (pgTAP 158 +1); the strip draws a half-green cell in the amber outline, legend "Half not decided".
- **Avatars:** initials only (advisor Q4 (a)); the `listDirectory()` read was dropped to pass the last-byte rule on /reports/month.
- **Remaining = only what is still open** (owner): one split, `app.revenue_parts` / `app.revenue_open` (migration `20261203085900_v36_revenue_parts`, pgTAP 171), mirrored by `revenueParts` / `remainingOpen` on the same rows. On hold for a held line = greatest(p − a − c, 0). It applies to the Revenue ring, the client cards ("Remaining ₹X · On hold ₹Y"), and the project page's Billing (Remaining = open, plus the "On hold · Closed, not achieved" line when held or a cycle item was cancelled; the page decides, so the skeleton reserves it). `revenue_months_summary` uses revenue_parts. v3.5's snapshot calls the same SQL (its owner, the v3.0 Reports builder, applies it).
- **Advances** sit in the summary card's footer row (placement only). "Mark all N billed" is unchanged.
- **People → "Tasks by person"** (page title, Reports row, guide). The inner "Tasks by person" section heading stays until v3.10 redraws the rows as Employees / Freelancers.
- Reads for speed-ab-reads: `/reports/month` + `report_people_days` + `listDirectory` (member_directory); `month_summary` → `month_summary_v2` (same cost). Project page: no new read.

## Planned later (advisor 3 Dec)
- v3.10 (Tasks by person): "Noted in" ack lag in WORKING hours (10:00–18:00 IST, working days). report_people uses clock hours today; it needs a new function version + DATA-MODEL. Also counts per task for the primary owner, employees only, and subtotals.
- v3.11 (Month & Revenue): By category, By client bars, Not billed / Advances (received · returned · kept) / trends / freelancer slots; Month's expenses card with Mark paid (all of a person's unpaid claims), the team waiting row, last month beside; the person's month calendar; back label "Month".

## Owner walk and CI fixes (3 Dec 2026, afternoon)
- Month "couldn't load" on the preview: `report_people_days` was security invoker and calls `app.is_working_day`, which phase-v75's `v75_definer_grants` (on shared staging) revokes from authenticated. Now SECURITY DEFINER (`20261203100200`); pgTAP 158 runs with the helper revoked.
- Speed A/B (owner) failed on `/reports/month` (+690 ms last byte): the row-a-day read paged serially on the measure seed. `report_people_days_v2` (`20261203100300`) returns one row per person; the app reads it once.
- Tasks by person: Employees / Freelancers are the h2s (no wrapper heading). Revenue: one-row chip filter (`data-scroll-x`). `/reports/month` added to the speed probe's routes.
- **The owner's walk of v3.6 PASSED (3 Dec 2026, advisor):** Revenue, Month, Tasks by person, past months, Billing, on the preview at 757a805. The speed fix (`report_people_days_v2`) came after the walk and changes no pixel: the same strips from one call instead of serial pages.
- After v2, Month was still +64 ms: page weight (HTML 1.06 → 2.12 MB on the measure seed, the strips' class lists). The cells are bare `<i data-status>` styled once in `globals.css` (`[data-day-strip] > i[...]`), and the avatars are dropped (Q4). Local A/B: run 1 +57 ms, re-probe +35 / +32: PASS (HTML 1.48 MB).
