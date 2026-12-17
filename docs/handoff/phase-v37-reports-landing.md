# v3.7 "Reports landing, final" (`phase-v37-reports-landing`)

Owner-approved 3 Dec 2026 (version C plus a Tasks card), via the advisor. Branched off `phase-v36-reports-glance-2` (d9525dd). **Local only: no push until the advisor says.**

The owner's principle (also in PRODUCT §4.13): *"make the best use of all the data we have, so the owner can hold people accountable and see where work is pending and where it is stuck, tasks or client work, for the overall improvement of the workflow."*

## Advisor answers (3 Dec)
- Swap `report_work_stuck_count` for `report_landing_work` (stuck total + red + unplanned clients). The old function stays (expand-only). "Active client" means the Clients list's Active (`state = 'active'`, not archived).
- Task definitions:
  - "employee task": the primary owner is permanent.
  - "due this month": the deadline falls in the IST month; not cancelled, archived **or held**.
  - "completed late": first hand-in after the deadline.
  - on time and loops: as `report_people` defines them.
  - "most open": `open_now` per active employee, ties by name.
- Read budget: 6 first-wave reads on `/reports` (board, landing_work, month_summary, month_summary_hours, expenses, tasks_month). At the limit, not over it.
- Layout (a): every card always drawn, with quiet lines in place of empty data, so every card has a fixed height.

## Built (local commits)
- `66dd402` migrations:
  - `20261203110000_v37_report_landing_work`
  - `20261203110100_v37_report_tasks_month`
  - pgTAP 159 and 160 (each role allowed/denied, each path)
  - DATA-MODEL rows (the "due this month" and "employee task" definitions).
- `fee3fac` cards:
  - `core/ui/composites/landing-card.tsx`: frame, header link, footer rows naming their page, cells, hero, bar, skeletons.
  - **Work** (`modules/reports/components/brief.tsx`): the days-left words follow "n not done this month", and the line's right end stays free (slot C1).
  - **Tasks** (`tasks-card.tsx`, `domain/tasks-month.ts`).
  - **Team** (`modules/attendance/components/team-card.tsx`, `domain/team-card.ts`), with the expenses row from `modules/expenses` (`ExpensesToPayRow`, `listApprovedUnpaid`: no date bound).
  - **Money** (`modules/revenue/components/money-card*.tsx`): the masked Today figures moved into a card, still read only on Show; the masked, loading, failed and shown states share one set of boxes.
  - More reports: End of day only.
  - Removed: the month strip, the report rows and their row keys.
- Then: e2e, loading traces, guide and docs (this commit).

## Checks
- Unit tests green (+ `tasks-month`, `team-card`, `unpaidSoFar`). pgTAP 159/160 green.
- e2e green locally on desktop, mobile and mobile-lg:
  - `reports-glance` (landing, Money Show/Hide, expenses from earlier, installed back);
  - `loading-screens` `/reports` held three ways;
  - `revenue`, `owner-reports`, `back-gesture`, `month-summary`, `where-work-is-stuck`, `eod-report`.
- **Open:** v3.6's `/reports/people?period=month` loading trace on mobile and mobile-lg. Days sits under "Tasks by person" (option a), so its absolute top depends on that section streaming first. I asked the advisor which fix (a `beforeMeasure` hook recommended). The spec is untouched.

## Guide
- "Read the Reports landing" (Owner) is rewritten: one step per card.
- Steps that said "Tap Month / People / Where work is stuck / Client work / End of day" now name the card link.
- Pictures retaken 3 Dec, 14:50 IST: `owner/reports` (Work), plus new `owner/reports-tasks`, `owner/reports-team` and `owner/reports-money`.
- The local seed's ~130 fixture members make the Team picture read "0 of 3564"; logged in IDEAS.

## Corrections a–q, s (advisor approved 3 Dec; built locally, uncommitted → this commit)
- Both v3.7 reads are now **security definer** with explicit org filters (`report_landing_work` also returns `working_days`, `working_days_gone`, `working_days_so_far`; v7.5 revokes `app.is_working_day`). pgTAP 159 (14) and 160 (27): definer, cross-org, revoked helper, Σ `report_people` (owned_completed, on_time), late = owned − on time, same-point cut.
- Work: subtitle "N working days left, including today"; clock caption "x% of working days gone · y% done"; "N not done this month".
- Tasks: link "Tasks by person"; late line "n completed late this month · employees, by primary owner"; On time "50 of 56 · Nov, same point: 84%" (previous month at the same working day).
- Team: worked of the working days **so far** (Σ `workingSoFar`); away line coloured (absent red, waiting amber); "most: Name n"; "N earned comp leave".
- Money: "₹ ••• of ₹ •••" over "Revenue achieved · Month", success bar; On hold / Not priced cells.
- More reports: End of day "Today live, every day before saved".
- e2e `reports-glance` updated; guide text and shot alts updated (pictures retaken once per release, before READY). `pnpm check` green; reports-glance, owner-reports, loading-screens, month-summary, revenue, guide specs green locally.
- Known (advisor accepted 3 Dec): `report_people` credits a revision loop to every assignee, so loops are not Σ-checked. People shows no subtotal until v3.10, so nobody sees the two disagree.
- **v3.10 plan (advisor 3 Dec):** People's subtotal counts revision loops once per task, the same as the Tasks card, and the Σ test (pgTAP 160) adds loops.

## Order change (owner 3 Dec): v3.7 ships before v3.5
- (r) is not built. The Money card's footer is the reserved month-close row: `LandingRowReserved` (`core/ui/composites/landing-card.tsx`), the footer row's box exactly (divider, 48 px), empty, `aria-hidden`, no read, no link, in the card and its skeleton. v3.5 fills the same box.
- Merged origin/main 6abc8144; db:reset; `pnpm check` green (3014); touched e2e green (reports-glance, owner-reports, loading-screens, revenue, month-summary, back-gesture, guide); pictures retaken 3 Dec 20:30 IST (owner/reports, -tasks, -team, -money).

## Next
1. PR: CI full run + speed A/B; then the owner's walk.
2. After v3.5 merges, v3.5 fills the reserved row.
3. Then the master export unit (plan approved: caps 200/150, toggle defaults, ADR with the unit).
