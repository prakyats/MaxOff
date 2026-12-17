# v3.9 Client work (Reports redesign, locked 3 Dec 2026)

Branch `phase-v39-client-work` from `main` 553f573 (v3.5 merged). Builder session: https://claude.ai/code/session_015vyzMVZCijNJr3diUMdbFF. Advisor: session_015vyzMUgXy4TaM5bDuVMZze.

## Scope (as drawn in `docs/design/reports-final-locked.html`, pages 2 and 4)
- **Client work · By client** (`/reports/client-work`): By Admin's four tiles (the totals = Σ rows), then one row per client, ordered by need exactly as owner Q1 says: overdue ↓ → nothing planned → no date ↓ → stuck ↓ → name. Laptop columns Done "n of N", Overdue, No date, Stuck, On time; phone: key number in words + a line of the non-zero facts. Every row opens `/clients/[id]`.
- **Client page · Deliverables summary** (`/clients/[id]`, Owner only as before): header "Custom range" (a sheet: From, To, Show, This month; back closes it), month pager (a custom range steps to its month), ring/counts/bar and "+n overdue from outside", **By project** rows (→ project page), "n stuck here · oldest n days at ‹stage›" (amber, → Where work is stuck) or "Nothing stuck over 3 days", "Sent back n times ‹period›" / "Not sent back ‹period›" (→ the client's History). The Week tab and the extras line are gone (not drawn).

## Data
- `report_client_board_v3` (migration `20261207090000_v39_client_board_v3`, DATA-MODEL §reports): v2's columns + `admin_name`, `active`, `stuck`, `stuck_oldest_days`, `stuck_oldest_stage`, `sent_back`; with `p_client_id` one row per project. SECURITY DEFINER on the admin_facts_v2 terms (guard first, org filters, `search_path ''`, authenticated only). v2 stays for By Admin and the landing.
- pgTAP `175_v39_client_board_v3` (18): Σ client rows == v2's sums; Active rows with planned 0 == `report_landing_work().unplanned_clients`; Σ stuck == its total; per-client stuck/oldest/stage/sent back; projects Σ == client row; other org never; Admin/Crew/freelancer refused; anon/service_role no execute; stable; definer.
- Unit: `src/modules/reports/tests/by-client.test.ts` (order, keys, Σ rows, words).

## Decisions taken (told to the advisor)
- Order follows the locked file's owner Q1 (includes "nothing planned" second).
- Stuck per client is computed inside v3 (landing's body) instead of a second `report_work_stuck` read: one read per page.
- Sent back links to the client's History (`/clients/[id]/activity`): the drawing says "Project history", a client has several projects.
- The summary stays Owner-only; an Admin's view ships with v3.13.

## State
See PROGRESS row. Speed A/B and guide pictures: in the PR body.
