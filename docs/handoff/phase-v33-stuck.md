# Handoff: v3.3 "Where work is stuck" (`phase-v33-stuck`)

Only this branch writes this file. Brief written 1 Dec 2026 (owner-approved); built from 2 Dec 2026 by session `session_015vyzMUVc93j3UWX2wrosVd`.

## What (the brief, kept)
Replaces Reports → **Stage durations** at the same address `/reports/stages`, renamed **"Where work is stuck"** (hub row too). Week / Month / Custom and the arrows kept. Design: `docs/design/where-work-is-stuck-sample.html` (PR #181).
1. **Stuck now** (only when non-empty, red edge): open deliverables whose next unticked stage waited > 3 days; amber from 3, red from 5; tap opens the deliverable.
2. **Slowest steps**: done ≥ 3 times, median ≥ 1 day; two folded lines below ("slow steps done only once", "quick steps, ticked together").
3. **Projects**: one row per project with its slowest stage; tap → that project's full stage list.

Owner decisions (1–2 Dec): replace, no new page; no phases; 3/5 day colours; ≥3 done & median ≥1 d; one row per project.

## As built (2 Dec)
- **SQL:** `supabase/migrations/20261202044625_v33_where_work_is_stuck.sql` → `public.report_work_stuck(p_from, p_to)` (security invoker, stable, `search_path=''`, `app.report_window` guard = `reports.all`, revoke public/anon, grant authenticated + service_role). Returns `kind='stuck'` rows + `report_stage_durations` rows. DATA-MODEL §9x row added. pgTAP `supabase/tests/152_v33_where_work_is_stuck.test.sql` (31: roles, period guard, every stuck path).
- **Domain:** `src/modules/reports/domain/stuck.ts` (cuts, words, tones, sort; unit tests `tests/stuck.test.ts`). **Data:** `listWorkStuck` in `data/owner-reports.ts`. **UI:** `components/stuck.tsx` (`StuckNow`, `SlowestSteps`, `ProjectStages`, `StuckCardSkeleton`); page `src/app/(app)/reports/stages/page.tsx`, skeleton/loading traced.
- **Project tap (approved by the advisor):** the project row **unfolds in place** (`<details>`) into the old per-project stage lines. No drill route: it needs no second read, no history (§14.2), and no new guide gap (a drill route had failed `guide-coverage`).
- **Folded lines:** steps neither slowest nor quick (e.g. done twice) go in the first line, which reads "n slow steps done only once" when every one was done once, else "n other steps, done less often or quicker" (told the advisor).
- **Colours:** red/amber only on Stuck now; Slowest-step and project bars neutral (ADR-0015).
- **Guide:** owner topic `owner-report-stages` rewritten ("See where work is stuck"), Admin and Reports-hub mentions renamed; `e2e/guide-shots.ts` alt + badge updated. **Picture retaken** 2 Dec ~11:45 IST (`GUIDE_ONLY=owner/report-stages`): its `prepare` ticks the demo Reel 3's and Launch film's Script 6 and 4 days back, so Stuck now shows a red and an amber row (only count pictures follow it in the Owner's run).
- **e2e:** new `e2e/where-work-is-stuck.spec.ts` (desktop, 375, 430: stuck row red + link + 44 px, unfold with no history + installed back, Admin kept away); `owner-reports`, `back-gesture`, `mobile` renamed. Local: 29 + 6 passed.
- **Sample screenshots:** `docs/handoff/samples/v33-stuck-375.png`, `v33-stuck-1280.png` (local data, neutral names; custom range 3 Nov–2 Dec).

## Settled with the advisor (2 Dec)
- **Owner only** (the brief's "Owner and the client's Admin" line was wrong, advisor 04:45): `app.report_window` guard, page `reports.all`, pgTAP Owner allowed, Admin, Crew and a freelancer FORBIDDEN, anon no execute. Speed gate: Owner only.
- **Reports hub:** rename and a static description only. The "‹n› stuck over 3 days" count belongs to the later Reports-brief work ("Reports at a glance"), not v3.3.
- **Middle bucket:** the conditional wording above is confirmed.
- **Deviation from the sample (for the owner's screenshots):** the Slowest-steps bars are neutral grey, where the sample showed the top one red (the colour rule; red never decorative).
- **Sample approved** (05:06). Polish done: (a) a truncated row line keeps its full text as a `title`; (b) the Stuck now edge is red only when a row has waited 5 days or more, else amber.
- ROADMAP has no v3.3 section to tick.

## Speed gate (Owner only; advisor 2 Dec)
- CI probes, paired against `main-maxoff-staging`:
  - 46815694049: `/reports` +2 ms and `/reports/stages` −50 ms last byte, both PASS. The run failed on 4 untouched routes.
  - 46816596363: `/reports` −3 ms PASS, `/reports/stages` +63 ms (once). Untouched `/approvals`, `/reports/client-work` and a person were slow twice, with a uniform TTFB shift of about +110 ms.
- **Same-machine A/B (the advisor's rule): PASS twice.** Setup: `main` c17187a (A) vs 335abc0 (B); production builds, each behind its own +150 ms logging proxy to local Supabase; `measure-seed.sql` + `measure-seed-work.sql`; `perf-probe --pair`; 10 samples; Owner.
- Last byte, B vs A, run 1 / run 2 (ms):

  | Route | Run 1 | Run 2 |
  |---|---|---|
  | `/approvals` | +3 | −44 |
  | `/reports/client-work` | +5 | 0 |
  | a person | −3 | +2 |
  | `/clients` | +2 | 0 |
  | `/notifications` | +1 | −2 |
  | `/reports` | −1 | 0 |
  | `/reports/stages` | +29 | +23 |
  | a task | 0 | 0 |

- Gate PASS on all 25 routes in both runs.
- Reads: 3,120 each, identical by method and path except the intended swap on `/reports/stages` (`report_stage_durations` → `report_work_stuck`, one RPC each).

## Full CI
- 46815570099 was red, and the red was this branch's own: `loading-screens.spec` `/reports/stages` still held `report_stage_durations` and traced an `h2`. Fixed: it holds `report_work_stuck` and traces the first card (`stuck-card-skeleton`). Green locally at 1280, 375 and 430.

## READY (2 Dec 2026)
- **Full CI 46821211593 on 95b8bba: green, every job** (pgTAP, all 8 Playwright shards).
  - The first attempt lost pgTAP and shard 1 to a runner port clash (54322 in use) before any test ran.
  - Shard 8 hit `dashboards.spec:261`, already in IDEAS "Flaky on main". The rerun of the failed jobs passed.
- **PR #189.**

## Advisor review of #189 (2 Dec): two must-fix items, both done
1. **Skeleton jump.**
   - Stuck now is always drawn. When nothing waits, it is a neutral card (no coloured edge) with its heading and one quiet line, "Nothing waiting more than 3 days." That line is a row's height.
   - The skeleton's Stuck now card is now a heading and one row, so on a quiet day it is exactly that card, and on a stuck day the first row sits where the skeleton's row does.
   - A period with no tick keeps both the Slowest steps and Projects cards, each with its heading and one quiet line, so the screen has the skeleton's shape.
   - `loading-screens.spec` also traces "Stuck now's first line" (the quiet line or the first row).
2. **"200+"** when the read hits its limit of 200 (`STUCK_LIMIT`, `stuckCount`, unit-tested). The function's signature is unchanged.
- **Nice-to-have, partly done:** the stage-order note is in `domain/stuck.ts`. The SQL comment is not added: the migration is final since its first push (it is on staging), and a re-comment would need a new migration for a comment only.

## Next
- The advisor merges.
- The owner's phone walk: Reports → Where work is stuck, then Stuck now, Slowest steps, a project unfolding, and the guide topic.
- The owner tags.
