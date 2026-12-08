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
