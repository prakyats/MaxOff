# v3.11 Tasks by person rows (branch `phase-v311-tasks-by-person`)

Scope (locked, owner 3 Dec 2026; `docs/design/reports-final-locked.html` page 6): Reports → Tasks by person as one row per person.

## Built
- Migration `20261207150000_v311_report_people_v2.sql`: `report_people_v2(p_from, p_to)`, security definer (guard first, explicit org filters, `search_path ''`, authenticated only). Each task once, for its primary owner; helped apart; noted in = median working hours (10:00–18:00 IST, working days).
- pgTAP `177_v311_report_people_v2.test.sql`: every figure on fixed March 2025 fixtures, roles (Owner yes; Admin, Crew, freelancer refused; anon/service_role no execute), another org, `app.is_working_day` revoked, **Σ employee rows == `report_tasks_month`** (due, done, on time, late, loops).
- Domain `reports/domain/tasks-by-person.ts` (+ unit tests): sort, blocks, subtotals. Components `reports/components/tasks-by-person.tsx`: rows (phone stacked, md+ the drawn columns), Sort view control, subtotal line, skeleton.
- Page/loading traced; old card code (`PersonCard`, `peopleRows`, `personLines`, `listPeopleFacts`) removed.
- e2e: back-gesture (Sort + pager, no history), owner-reports (rows, name order, subtotal), loading-screens hold → `report_people_v2`, guide-shots highlight → `person-row` (pictures paused, owner 7 Dec).
- Guide text: owner-report-people topic and the Tasks card step.

## Not run locally
- No Docker in this cloud container: pgTAP and Playwright run in CI only.

## Most open aligned (advisor, 7 Dec)
- Migration `20261207150100_v311_tasks_month_open_by_owner.sql`: `report_tasks_month` create or replace, same shape; `open_top` counts open tasks by primary owner. pgTAP 177: Most open == the named person's row.

## Walk fixes (advisor's walk, 8 Dec)
- (b) Table header shortened ("Done · on time · late", "Open now", "Noted in"); the full meanings sit in each header cell's `title` and in the guide text.
- (d) The guide step no longer shows the old People card picture (pictures paused; it showed the replaced design). Re-add `shot: "owner/report-people"` to the "Read a person's row" step when all pictures are retaken.
- (a) `LandingCell` (core) words wrap in a two-line box instead of "…"; its skeleton's second line is 32 px to match. Affects the Tasks and Team cards alike.

## Owner rule and answers (8 Dec 2026, via the advisor)
- Rule: every Reports page is identical to the locked sample; any deviation needs the Owner's approval before it is built.
- Parity fixes (plain mistakes): the header's exact words and alignment, the drawn column widths, avatar + job title, own on time, thin bars for first hand-in (d) and noted in (h), the phone meta line, the Freelancers subtitle, "n revision loops" in the subtotal.
- A: Sort is "Sort: Name · Open · Overdue" text links in the Employees heading, each a 44 px tap area (negative margins keep the row 20 px); a view control.
- B: everyone is a row, with or without tasks (the quiet line is gone).
- C: "0 overdue" stays neutral at 0. D: no "Free now" reserved box. F: the bar scales to the block's highest count.
- E: "Late and overdue tasks" built as drawn from `report_task_delays` (no new SQL): counts beside the heading, By task type and By client label bar charts (at most 5 bars, the rest as "Other"), the list (red dot overdue now, amber handed in late, the reason in quotes), its first 3 rows and "See all n · Freelancers apart: …", which opens the rest in place (a `<details>`, no history), freelancers' rows last.
- Guide picture (d): none until the final retake (advisor OK).
- #person-‹id› anchor on every row (`ScrollToHashCard prefix="person-"`), for v3.12's "‹Name›'s tasks" link; no history.

## Owner's Chrome audit (8 Dec, on the 2e613d37 preview)
1. Period control: a compact 36 px pill from md up (44 px full width on a phone), as drawn (shared `PeriodControls`, every Owner report).
2. Open now: dots only from md up; "n open" on a phone only.
3. Freelancers card: no column header row.
4. Bug: the late list read tasks DUE in the period (`report_task_delays`), the subtotal counted every overdue task. New `report_task_delays_v2` (completed late in the period + overdue now) and `report_people_v2.overdue_now` on `app.task_is_overdue` (migration `20261208090000`), pgTAP 177: per person, rows == counts.

## Phone audit (8 Dec)
- (a) Role line under each name as drawn: "Admin", "Crew" (ROLE_LABELS) or "Freelancer".
- (b) Subtotal: "n revision loops" at every width (one element; already so since 2e613d37).
- (c) The late list counts only people with a row (`lateForRows`: never the Owner's own tasks), each under their block, so the heading's late/overdue == the employees' subtotal (unit test) and, per person, == the row (pgTAP 177).

## Owner's walk differences (8 Dec, after the walk passed)
1. Dropped (owner rule, 8 Dec): the photo when the person has one, initials otherwise, everywhere.
2. Header wraps to 4 lines: no change (advisor, 8 Dec): the walk window was 1132 px; at 1280 it is 3 lines, as drawn.
3. Chart labels: in their own row under the bars, wrapping (2524ecb4).
4. "See all n": right arrow (turns down when open), only when there is more than the rows shown.
5. `#person-‹id›` is a zero-height marker above the row, so the row is never the target and keeps its border.
6. Landing Tasks card: "Most open" right under the two cells (`LandingCard footerFollows`).

## Owner's re-check (8 Dec): 2 and 5
- 2: what differed was the scrollbar. The drawing's laptop frame is 1280 px with no scrollbar (its completed column measures 132.8 px in Chromium, 3 lines); a real 1280 px window loses ~15 px to the scrollbar, so the app's column was 121 px (4 lines). The person column is now 155 px (was 170) and gives those 15 px back: 136 px, 3 lines at 1265 px (measured in Chromium with the built CSS and Geist).
- 5: the `#person-‹id›` marker's scroll margin clears the sticky bar at every width: on a phone the page header bar (44 px + 1 px border + safe area, + 1rem), from md up the top bar (`--app-top-bar-h` + 1rem).
- Owner-approved deviation (8 Dec 2026): name column 155 px, not 170, so the header fits 3 lines with a scrollbar.
