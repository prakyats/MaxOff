# Handoff: `phase-v30-reports` (v3.0 Reports)

Only this branch writes this file. Moved here from the branch's PROGRESS.md on 30 Nov 2026 (lean workflow, #167).

## Now (30 Nov 2026, resumed: owner's first priority)
- **Building:** the Owner's **client deliverable summary** on a client's Overview (advisor 30 Nov). Owner only (`reports.all`); Week / Month / Custom as view controls; planned, done, pending (planned and not done, overdue included), overdue now, on hold, on-time %, projects completed; a bar of done / pending with overdue marked; its own Suspense and skeleton; no money.
- **Not in this release:** the **"By Admin" view** in Reports → Client work (owner 29 Nov, #89 7252669735). It follows as **v3.0.1** right after.
- **Then:** full CI (4 shards) → probe `/clients/<id>` (Owner, Admin) and `/reports*`, paired with main → READY on #89 with the walk script (steps 6, 8, 13 and the summary).

## READY (30 Nov 2026, evening)
- READY #89 7283041659 at `26ccb81a`. Full CI 46443047558: only the known reds (pgTAP 71/127 month-end, calendar.spec 2658 and 706).
- Owner probe 46437349527 and Admin 46440725790 (on 41ce6131; the diff since is CSS). /calendar settled by the same-machine A/B (#89 7283030367): +11 ms, identical reads; every read difference belongs to the three new report pages.
- The advisor re-runs CI after 00:00 IST and merges; the owner tags v3.0.

## Owner's OK on the samples (30 Nov 2026)
- **By Admin v2: approved as shown** (58abe62b). **Client summary: the trimmed design** (headline, bar, key, one extras line).
- The display rules (advisor, 30 Nov): the four parts add up to the planned; overdue outside the period apart; one on time ("x of y done (z%)").
- Data: `report_client_board` (`20261130130850`), pgTAP 144 is 83 tests. `report_client_deliverables`, `report_client_work_by_admin`, `report_client_pace` are unused (IDEAS).
- Pictures: `owner/report-client-work-admin`, `owner/client-summary` (GUIDE_ANYTIME). The loading-screens "client work" fixture now plans its deliverables for today.

## By Admin view: built (30 Nov 2026, owner's first priority)
- Owner's walk steps 6, 8 and 13: **PASS** (owner checked them himself, 30 Nov; advisor).
- Migration `20261130121253_v30_client_work_by_admin` (`report_client_work_by_admin`, security invoker, `reports.all`); pgTAP 144 is 66 tests.
- `/reports/client-work?view=admin`: `ClientWorkViewSwitch` (view control, period kept), `AdminWorkCard` (pending large, overdue red, bar, secondary line, client lines with bars, calm "All done"), `byAdmin` (urgency order), `AdminWorkSkeleton`; the loading screen follows the view (`PendingClientWork`). `periodHref`, `PeriodControls`, `CustomRange` take an extra `query`.
- Tests: unit (grouping, order, words), e2e (owner-reports By Admin, back-gesture By Admin, loading-screens row). Guide: Client work topic, picture `owner/report-client-work-admin` (GUIDE_ANYTIME, advisor OK).
- Samples for the owner: `docs/handoff/samples/v30-by-admin-{375,1280}.png`, `v30-client-summary-{375,1280}.png`.

## The client deliverable summary: built (30 Nov 2026)
- Migration `20261130111159_v30_client_deliverables` (new `report_client_deliverables(client, from, to)`, security invoker, `reports.all`); pgTAP 144 is 59 tests (values for two clients, every role refused, anon and service_role no grant, guard).
- `modules/reports`: `getClientDeliverables`, the action `readClientDeliverables` (the section's period switch reads through it, so the client's page never reloads and history never grows), `deliverableBar`, `deliverableSummaryLines`, `onTimePercent`, `periodPhrase`; components `client-deliverables.tsx` (client) and `client-deliverables-view.tsx` (shared with `ClientDeliverablesSkeleton`).
- Client Overview: the read starts only after `can(viewer.role, "reports.all")`; its own Suspense; the route's `loading.tsx` draws the skeleton for the Owner. The empty state keeps the full state's height (loading-screens trace).
- e2e `client-deliverables.spec.ts` (Owner at 1280/375/430, installed back, Admin's HTML has none of it); loading-screens row updated.
- Guide: `owner-client-summary` topic. **Picture still to take** (daytime window): add a shot `owner/client-summary` in `e2e/guide-shots.ts` and to the topic's steps.
- Found while building: Custom from a week that runs past today set To after today and the date field's `max` stopped the form; Custom now starts with To at today at most.

## Earlier
- **STOPPED (Thu 26 Nov 2026, 14:22 UTC, owner's instruction via the advisor). v3.0 builder handoff: resume only when the advisor says so.**
  - **`phase-v30-reports`:** head `e078b4606f25ab5541e002e0c314db8032a62dd3`, clean. The walk fixes (steps 6, 7, 8, 9, 12, 13) are in; full CI 45777794458 is green (#89 7186629550). The advisor approved step 12's wording. Migration `20261126071201_v30_stage_name_spelling` is unique across every branch.
  - **`fix-phone-inp`:** (a)+(b) measured (19 → 8 of 300 runs over 200 ms, worst 416 → 248 ms); the advisor said to ship it as is. (c) is in Ideas. Head `26c79165fbcf9209ab7269ff4635a471b8fc59d3` (main merged in). **Full CI run 45838102759 was dispatched at 14:20 UTC and left running** (not cancelled). Its result is still to be read. The scheduled check for it is disabled (`trig_0186Gt8wLL8wxQZUM54xhUcp`).
  - **Local:** only the local stack. The local DB was used for e2e runs; `pnpm db:reset` before the next `pnpm check`. Nothing touches production or staging.
  - **Next, in order, on resume:**
    1. Read run 45838102759. If green, send the advisor the run and the 40-char head so they open the PR. If red, fix the cause.
    2. Wait for the advisor's GO for the v3.0 probe: `/reports*` as Owner and Admin, plus a sample of drill-downs for every role, paired with the main preview under the two-run rule, one dispatch at a time. Post the table on #89.
    3. Then post READY FOR OWNER again on #89 with the probe table, for the owner to re-check walk steps 6, 8 and 13.
    4. Before the advisor merges v3.0 (after v2.5), merge `origin/main` into `phase-v30-reports` again.

- **v3.0 walk fixes (Thu 26 Nov 2026, builder; `phase-v30-reports`).** The Owner's walk found 12 pass, 1 fail. Every fix is below; `fix-phone-inp` is paused until this branch is green again.
  - **6 (must-fix):** a custom range over the limit keeps its **latest** days ending at To (it kept the first days from From, so 1 Jan 2024 – today showed zeros), and says "Showing … (up to a year)" under the dates (`parsePeriod` → `clipped`, `clippedWords`). The Admin's 92-day range does the same. Unit tests, guide lines (Owner People, Admin Reports).
  - **7:** new migration `20261126071201_v30_stage_name_spelling` (a new body for `report_stage_durations`, expand-only): the shown name is the period's most common spelling, a tie going to one neither all lower case nor all capitals. pgTAP 144 is now 50 tests.
  - **8:** a drill-down now opens at its top (`core/ui/motion/drill-top.ts`: `DrillLink` names the destination, `RouteTransition` scrolls it to 0 on commit; back is untouched). Cause: Next scrolls only to the leaf page's first element, which on a client sits under the layout's header and tabs, after the window clamped to the shorter loading screen. The client name on Client work is a `DrillLink`. e2e in `owner-reports.spec` (fails without the fix: 257 px).
  - **9:** each report's loading screen reads the period from the address (`PendingPeriodControls`, a client component in `modules/reports/components`; `PeriodControls` moved into the module), so the chosen segment and its line paint at once.
  - **12:** not a grouping bug: "Edit stage" is the group, "Collect info" the stage. The waiting line now reads "Collect info (Edit stage)" (`sitLongest`).
  - **13:** No access for `reports.all` reads "This report is for the Owner".
  - Local only: `back-gesture` "after dismissing by hand" and `loading-screens` "/clients/:client" fail in this container on HEAD as well (green in CI 45766140218).

- **HANDOFF, v3.0 "Reports" (Wed 25 Nov 2026, builder; branch `phase-v30-reports` from `main` 6e89d17; plan on #89 7161990886).** It is built in parallel and released after v2.1 and v2.5, so keep it merged with `origin/main`.

  **Built:**
  - Migration `v30_reports`: `report_people`, `report_task_delays`, `report_stage_durations` and `report_client_work`, all security invoker and `reports.all` only, with the 366-day guard `app.report_window` and four indexes (DATA-MODEL §9x). pgTAP 144 has 48 tests; its fixtures sit in March 2025, clear of the measure seeds.
  - Screens `/reports/people`, `/reports/stages` and `/reports/client-work`, with loading skeletons that trace each one, three new rows on the Owner's Reports list, and a period control per report (`periodHref(period, base)`; `OWNER_CUSTOM_MAX_DAYS` 366, the Admin's 92 kept).
  - People: in name order, freelancers apart. The Month view adds the attendance lines and the four working-hours counts (Q5, from `getMonthSummary(…, {hours:true})`). The delay patterns are by person (by name), by type and by client, and the list shows the first 30.
  - The Admin's "where deliverables wait longest" now matches names ignoring case (R7).
  - The guide gains three Owner topics (shots `owner/report-people|stages|client-work`) and the Admin's note.
  - e2e: `owner-reports.spec`, back-gesture ×3, mobile, large text, first-wave and loading-screens entries.

  **Speed (EXPLAIN, `scripts/measure-seed-work.sql`, new and local-only):**
  - The floor is RLS: `app.task_visible()` costs about 80 µs per task row for the Owner.
  - For a month: `report_people` 0.4–0.5 s, delays 0.13 s, stages 0.04 s, client work 0.02 s.
  - For 366 days: people about 5.5 s, delays about 1.7 s.
  - Both People sections stream behind their skeletons. **Advisor, 25 Nov: (a) accepted.** It stays security invoker, with no 92-day cap for the Owner and Month as the default period (`parsePeriod(…, "month")`). The speed gate judges the default period.

  **Waiting:**
  - The money seam on Client work (the card's `revenue` slot; fill it from `modules/revenue` for `finance.view` once v2.1 is on `main`).
  - Advisor, 25 Nov: the Admin recommendation is accepted (stage-name grouping, the shared control, 92 days, no new numbers).
  - Full CI, the speed probe (/reports and the three routes for the Owner, /reports for an Admin), the READY post.

  **Not in v3.0:** the 6-period trends table (decision 14), noted in ROADMAP.

  **Resumed (25 Nov, 15:37 UTC). The speed gate is settled at `e4eae34`:**
  - Full CI #2 (45624218411) is green on the first attempt.
  - Owner runs 1–4 (the last is 45647269278, PASS) clear the two-run rule.

  | Route (Owner, run 4) | Warm TTFB | Warm last byte |
  |---|---|---|
  | `/reports` | 389 (main 438) | 674 (main 729) |
  | `/reports/people` | 406 | 721 |
  | `/reports/stages` | 407 | 699 |
  | `/reports/client-work` | 481 | 749 |

  The three new routes are judged against the caps only. The Admin run (45630468291) is PASS, with `/reports` last byte 1069 against main's 1028 (+4 %).

  **Next:**
  1. Re-shoot the guide's `owner/reports` picture in the 11:15 am – 5:30 pm IST window.
  2. Check the picture, then commit and push.
  3. Open the PR to `main`.
  4. Post READY FOR OWNER on #89 with CI, this table and `docs/handoff/v3.0-owner-walk-script.md`.

  **Open:**
  - **Re-shoot the guide's `owner/reports` picture** (the Reports list now has five rows) in the daytime window, 11:15 am – 5:30 pm IST: `GUIDE_ONLY=owner/reports pnpm guide:screenshots`. Its setup asks to leave early, which is refused after the day's end time.

- **v3.0 walk fixes, later (26 Nov 2026):** the People report's loading screen draws its cards for the month (with the attendance lines) even when the address asks for a week or a range; the period switch above them is right (step 9). A custom range's loading screen has no space for the From/To form. A `DrillLink` to the page you are on (same path, new query) leaves its "open at the top" mark until the next arrival.
