# v3.14 The Admin's Reports: handoff

Branch `phase-v314-admin-reports`, off `main` 44e2b02. Spec: `docs/design/reports-final-locked.html` page 13 (and the page 4 note: an Admin sees the client page's Deliverables card for their own clients, without money). Owner decisions 2 and 6 (3 Dec 2026). Advisor: session_015vyzMUgXy4TaM5bDuVMZze. **Not pushed: waits for the advisor's GO.**

## Built
- **Reads** (`supabase/migrations/20261210090000_v314_admin_reports.sql`): `app.report_scoped_window` (guard: `reports.scoped` or `reports.all`, period ≤ 366 days); `report_my_client_board(from, to, prev_from, prev_to, client?)` = `report_client_board_v3`'s columns and rules + `held_since`, for `clients.admin_id = the caller` only; `report_my_admin_facts(from, to, prev_from, prev_to)` = `report_admin_facts_v2`'s card row for the caller + the previous period's approve median + the period's working days (definer, so `app.is_working_day` revoked from the caller is fine). pgTAP `185_v314_admin_reports.test.sql` (28): one truth with v3 rows for the same clients, Admin own only (list and id), second Admin, Owner allowed (own-run clients), Crew/freelancer refused, > 366 days refused, anon/service_role, definer, working days with `is_working_day` revoked. **Not run locally (no Docker): CI is the authority.** `database.types.ts` hand-edited for the two functions: regenerate with `pnpm db:types` where Docker exists and commit any drift.
- **Page** `src/app/(app)/reports/admin-report.tsx` (+ `admin-layout.ts`): opens on this month (as drawn); "Your clients · ‹period›" (`MyClientsCard`: landing frame, status chip, ring + counts + bar, clock + next action, facts On time / You approve in / Sent back, client rows with `rowKey` + "· since d MMM", foot "n stuck over 3 days" → the client whose work waits longest); "Where your deliverables sit" (stage bars, `longest n days`, from `sitLongest` + new `longestDays`); "Tasks you can see" tiles vs the same point last period (Rework, Acknowledgement lag, Overdue now with names → `/tasks/all?overdue=overdue`, Handed in on time: new, needs `dueAt` on `listKpiFacts` submissions); "Who is loaded this week" dots, Employees / Freelancers → `/tasks/all?person=<id>`. Two columns from `lg`.
- **Client page**: an Admin's Overview shows the Deliverables card (`getMyClientSummary`); `readClientDeliverables` allows `reports.scoped` and reads the Admin's own board; its stuck line is words for an Admin (`stuckOpens`: Where work is stuck is the Owner's page).
- **Removed**: the old KPI cards (`components/work-report.tsx`), `OnHoldLine` and its test/href helper (its fact is now the row's "on hold · since").
- **Shared parts**: `LandingCard` gained an optional `aside` (header end, used for the chip); `StatusChip`, `FactBox` exported from `by-admin.tsx`. No look change to any shared part.
- Loading: `loading.tsx` Admin branch traces the four cards (neutral skeletons, `ghostText`). Guide: Admin topic "Read your Reports" rewritten (text only; pictures paused).
- e2e: `dashboards.spec.ts` (the page, installed: Week → Previous week → Month, tile drill-down and back), `loading-screens.spec.ts` (Admin trace held on `report_my_client_board`), `on-hold.spec.ts` (row "on hold · since", tap, back). Perf landmark `admin-reports` (kept `work-report` for the baseline).

## Checks (10 Dec, local)
typecheck, lint, format, unit (3181), build, budget: green. pgTAP and e2e: CI only (no Docker here).

## Advisor answers (10 Dec)
Q1 scoped SQL reads: yes (+ pgTAP: the Admin's numbers == the Owner's By Admin card for that Admin, added). Q2 deliverables done→approved: yes. Q3 no reserved box. Q4 the client whose work waits longest, its name as the target: OK. Q5 tiles over every task seen, Q6 stage bars not tappable: OK. "Same point" is in working days through parity's shared `comparedPeriod` (business calendar read while the period runs): the board, the facts and the tiles all compare with that window, as the Owner's By Admin does.

## Next
Advisor GO → merge `main` (after reports-parity lands) → `pnpm check` where Docker exists or rely on CI → ONE push → PR full run + speed A/B (Admin) → owner walk.

## Merge note (advisor, 10 Dec)
Queue (owner, 10 Dec): reports parity → v4.5 Upload link → v3.14. pgTAP 185–183 are taken by v4.0 and 184 (or main's next) by v4.5: when merging `main`, rename `supabase/tests/185_v314_admin_reports.test.sql` to the next free number after `main`'s highest (`ls supabase/tests`), and update this file's references. Switch "same point" to parity's helper only if parity lands a shared one.

## PAUSED (owner decision, 11 Dec 2026) — resume here
- Branch `phase-v314-admin-reports`, work head `6bffb9a` (this pause note is the commit after it). Never pushed; no upstream; nothing uncommitted.
- Provisional numbers (final only at the push-time `main` merge: pgTAP = main's highest + 1; migrations must sort after every migration on `main`): pgTAP `supabase/tests/185_v314_admin_reports.test.sql`; migration `20261210090000_v314_admin_reports.sql`.
- Built: see "Built" above. Left: nothing to build; the push, PR full run, speed A/B (Admin) and the owner's walk.
- On resume: (1) read PROGRESS and the advisor's queue; (2) `git fetch origin main` and merge it (PROGRESS conflict: take main's, re-apply this branch's row); (3) renumber pgTAP / re-check migration timestamps and that `app.eod_report_payload` on main has not changed since 20261202101500 (v3.15a); (4) typecheck, lint, format, unit, build, budget (pgTAP + e2e: CI); (5) ONE push only on the advisor's GO, then the PR's full run + speed A/B, report the run id.
