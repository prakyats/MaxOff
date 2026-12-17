# v3.4 "Reports at a glance", part 1 (`phase-v34-reports-glance`)

Owner-approved 1–2 Dec 2026 (sample on PR #181: `docs/design/reports-at-a-glance-sample.html`). Advisor answers 2 Dec: Revenue row masked (v2.5's Today line); People and End of day no number; the brief replaces the On hold line, the month strip stays unchanged (part 2 redesigns Month); "Needs a look" and the KPI tiles are out; the client page gets ring + counts + bar + key only (per-project rows are part 2); "30 days left, including today"; compact two-column counts at 1280.

## Owner walk, 3 Dec 2026 (change 1, via the advisor)
- The brief's Overdue now ends with "· ‹n› from earlier" in red, as on the By Admin card, when deliverables from earlier periods are still overdue (it read "0 Overdue" while Client work said "Overdue now 20"). n is the board's `overdue_outside`, summed: no new read.
- With nothing planned this month but something overdue from earlier, the brief shows its counts (not "Nothing planned yet this month"), so the earlier ones are never hidden.
- The counts wrap inside the ring's height, so the band and the skeleton under it never move (e2e checks it at 1280, 375 and 430). Unit tests in `brief-render.test.tsx`; guide line in "Read Reports at a glance" (the demo has nothing overdue from earlier, so `owner/reports` is unchanged).
- Spec races fixed by waiting, not loosening: `ringLabelsClear` waits for a visible ring; By Admin's 44 px check polls the height.
- Change 2 (the "‹Month› so far" heading) is on hold: the owner is deciding the whole /reports landing. **No push until the advisor says.**

## Speed gate (3 Dec 2026)
- **Same-machine A/B (the pass/fail):** `main` c7584e6 (A) vs this branch (B), production builds (`next start`), each behind its own +150 ms logging proxy to local Supabase, `measure-seed.sql` + `measure-seed-work.sql`, `perf-probe --pair`, 10 samples.
  - Owner on 16204dd: 24/25 PASS; `/reports` last byte +73 ms (+22 %). Cause: `report_work_stuck`'s stage half (22–35 ms, ~110 rows) read only for a count. Fixed with `report_work_stuck_count()` (migration `20261203070000`, pgTAP 156).
  - Owner on 9f8a39a: **PASS 25/25**; `/reports` +25 ms, `/today` −16, `/reports/client-work` −4.
  - Admin (16204dd): **PASS 25/25**. Crew (16204dd): **PASS 16/16** (14 skipped).
  - Reads identical by method and path except the intended `/reports` swap: + `report_client_board_v2`, + `report_work_stuck_count`, − `client_work_on_hold` (By Admin: + `report_admin_facts_v2`, − `report_admin_facts`). Owner 3,143 → 3,163; Admin 3,413 = 3,413; Crew 1,550 = 1,550.
- **CI cap probes (600 ms TTFB only) against `main-maxoff-staging`:** Owner 47051077793 and Admin 47054066497: every route under the cap. Crew skipped (advisor: the A/B covered it).

## RESUME HERE (owner pause 2 Dec 2026, 23:45 IST)
Everything the advisor asked for on 2 Dec is built and committed (`pnpm check` green at e185c42): the brief, row keys, masked Revenue, client ring; the By Admin next action (`report_admin_facts_v2`); the ring fix (88 px phone ring, label clear, 2×2 counts); the brief's pace words dropped; the avatar → /me. Backup: `wip/phase-v34-reports-glance` (its tip carries `[skip ci]` so no preview applied the migration to staging). Next, in order:
1. Wait for the advisor's resume message. Start nothing else.
2. DONE 3 Dec (11:20 IST): in the IST daytime window (no GUIDE_ANYTIME): fresh `pnpm db:reset`, then `pnpm guide:screenshots` for `owner/reports`, `owner/client-summary`, `owner/report-client-work-admin`, plus any shot that shows the laptop header avatar; commit `public/guide/**` + `shots.generated.ts`.
3. Wait for "your turn": merge `main`, `pnpm check`, ONE push of `phase-v34-reports-glance`, open the PR (its run is the only run). The migration reaches staging with that push.
4. Speed gate: every route for every role (shared header changed), one probe set against `main-maxoff-staging` when the advisor says the baseline is fresh; same-machine A/B for `/reports/client-work?view=admin`.
5. READY post: probe table, design passes done by hand (no plugins), the 12 px label deviation.

## State
- Local commits only (lane held by v3.2.1 + a tests-only PR). **Do not push until the advisor says "your turn".** Then: merge `main`, `pnpm check`, ONE push, open the PR (its run is the only run), then the speed gate (Owner probe of `/reports` and `/clients/:client` against `main-maxoff-staging`, when the advisor says the baseline is fresh).
- `pnpm check` green locally (pgTAP needs a fresh `pnpm db:reset` after any e2e run).
- e2e green locally: `reports-glance.spec.ts` (desktop, mobile, mobile-lg: 18/18), `client-deliverables`, `revenue`, `owner-reports`, `month-summary`, `loading-screens`, `mobile`, `where-work-is-stuck`, `on-hold`, `first-wave` (/reports ≤ 6 reads with the brief's two).
- Guide text updated (owner: new topic "Read Reports at a glance"; Month, client summary, On hold and Revenue topics). **Pictures retaken 3 Dec 2026 (11:20 IST run):** `pnpm guide:screenshots` for `owner/reports`, `owner/client-summary` and `owner/report-client-work-admin` in one run inside its IST daytime window, then commit `public/guide/owner/*.webp` + `shots.generated.ts`.
- Sample shots: `docs/handoff/samples/v34-{reports,client}-{375,1280}.png` (local data, made-up names).

## Addition (owner 2 Dec 2026, via the advisor): the By Admin card's next action
- Migration `20261202172822_v34_admin_facts_v2` (expand-only, new function beside `report_admin_facts`): `report_admin_facts_v2` adds `overdue_earlier`, `due_this_week` (today → Sunday IST), `oldest_overdue_*` and `next_due_*` (undated-aware, held never counts). Security definer, `app.report_window` first. pgTAP `155_v34_admin_facts_v2` (16: each path + every role). DATA-MODEL row added.
- `listAdminFacts` now reads v2 (still ONE read, By Admin view only, in parallel as before).
- Card: the pace words on the month line are replaced by `nextActionWords` (oldest overdue, red, links to the deliverable; else "Due this week: n · next ‹item› (‹client›), ‹day›"; else "Add dates to track deadlines", words only). Overdue count shows "· n from earlier" in red. The brief keeps its pace words.
- e2e `reports-glance.spec.ts` "By Admin: the card's next action": the three cases + the 44 px tap target opening the deliverable; one Admin per case.
- Guide: the By Admin paragraph and the `owner/report-client-work-admin` alt; its picture joins tomorrow's single run.
- Speed gate scope adds `/reports/client-work?view=admin` by a same-machine A/B (the probe takes no query).

## Addition 2 (owner 2 Dec 2026, via the advisor): ring, pace, avatar
- Ring (`glance.tsx`, all three places): 88 px on phones (`RING_SIZE`), 112 px from `sm`; stroke 8 at r 44; label = the done count + "of N" in `text-xs` (the advisor asked 13 px; the design-tokens lint allows only the type scale, so 12 px). The By Admin counts are 2×2 beside the ring on phones (`ADMIN_COUNTS`). e2e `ringLabelsClear` checks the label sits inside the inner circle with 8 px clear at 100/130/200 %.
- Pace words removed everywhere (brief and card; `paceWords` and its test deleted). The brief keeps "30 days left, including today" and the stuck line.
- Laptop header: the avatar is a plain link to `/me` (aria-label "Me", 44 px), drawn by the server `PersonAvatar` (no JS); the account menu (`user-menu`, `account-menu`, `account-menu-trigger`) is deleted; `ShellViewer` gains `id`. First-load JS shrinks (/calendar 711.8 → 704.7 KB, /today 660 → 654 KB). Specs: `shell.spec` (click → /me, back), `auth.spec`, `back-link.spec` (the theme menu is now its laptop overlay). Guide: way-finding and Use Me for Owner, Admin and Crew.
- Speed gate scope: **every route for every role** (shared layout change), one probe set after the push.

## What changed
- `modules/reports/components/glance.tsx`: the shared ring (`DoneRing`), `PartCounts` (with `compact`), `PartsBar`, `MonthClock`, `TONE_TEXT`. By Admin uses it (unchanged look).
- `components/brief.tsx` + `domain/brief.ts`: `ReportsBrief` / skeleton, `ReportRowKey` / skeleton; `daysLeftWords`, `briefStuckWords`, `clientWorkKey`, `stuckKey`, `monthKey` (unit tests `tests/brief.test.ts`).
- `/reports` (Owner): brief first from `listClientBoard` (this month vs last, summed) + `listWorkStuck` (this month), both after the permission check; rows `glance` flag in `list-row.ts`; Revenue = `TodayRevenueLine variant="row"` (no money read until Show); On hold line removed (Admin report keeps it). `loading.tsx` traces all of it (`TodayRevenueLineSkeleton` draws the masked words).
- Client page Deliverables summary: ring + compact counts + bar; `SUMMARY_BODY_CLASS` min-height now equals the skeleton (loading-screens caught a 28 px move).
- No migration, no new SQL read, budgets unchanged.

## Notes
- Pre-existing, in IDEAS: at 1280 + 200 % text the client tab bar and the Week·Month·Custom switch reach past the edge.
- Design passes done by hand (no Impeccable / design plugins in this cloud session).
