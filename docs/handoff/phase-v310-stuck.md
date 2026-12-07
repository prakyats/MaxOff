# v3.10 Where work is stuck (Reports redesign, locked 3 Dec 2026)

Branch `phase-v310-stuck` from `main` 6013c02 (#210 merged). Builder session: https://claude.ai/code/session_015vyzMVZCijNJr3diUMdbFF. Advisor: session_015vyzMUgXy4TaM5bDuVMZze.

## Scope (as drawn, `docs/design/reports-final-locked.html` page 5)
- **Stuck now**: "Who to ask: Lata 3 · Yours 1 · Kiran 0" (every active Admin, 0 when clear, advisor option B; your clients and those with no Admin are Yours), each opening Client work · By Admin at that card (`ScrollToHashCard` brings the streamed card into view). It sits as a wrapping line under the rows, not in the heading: in the heading it either overlapped (44 px targets on a 20 px row), scrolled sideways (fails the no-sideways rule) or wrapped and pushed the rows down by a number of Admins the skeleton can't know. Amber over 3 days, red from 5.
- **Waiting by age** (new): every open deliverable waiting at a stage now in five buckets (<1, 1–<2, 2–3, over 3–<5 amber, ≥5 red) + "n reach 3 days tomorrow if nothing moves" (the 2–3 bucket).
- **Open work by stage** (new): open count per stage, the most first, "· n stuck" in amber.
- **Slowest steps**: bar = typical, mark = longest, one scale per list.
- Projects unchanged.

## Data
- `report_work_waiting()` (migration `20261207120000_v310_report_work_waiting`, advisor-approved 7 Dec): report_landing_work's scan, one row per stage with `open` and `b_lt1 … b_ge5`. SECURITY DEFINER on the admin_facts_v2 terms. `report_work_stuck_count` untouched.
- pgTAP 176 (17): per-stage buckets; fixtures add exactly their five; buckets add up per stage; Σ over-3 == `report_landing_work().total`; Σ ≥5 == its red; Σ open == open unheld deliverables waiting at a stage (counted directly); a tick moves the item; other org never (with `app.is_working_day` revoked); Admin/Crew/freelancer refused; anon/service_role no execute; stable; definer; search_path ''.
- Unit: `src/modules/reports/tests/waiting.test.ts`.
- +2 reads on /reports/stages only (Owner): `report_work_waiting`, the directory (member_directory), declared in speed-ab-reads.

## Decisions (with the advisor)
- New read instead of widening `report_work_stuck_count` (its columns can't change expand-only).
- Σ open is proved against "open deliverables of open, unheld projects waiting at a stage", not the period board (advisor told).
- Option B (advisor): every active Admin incl. 0, from the cached directory read (+1 read on /reports/stages, declared).

## State
See PROGRESS row.
