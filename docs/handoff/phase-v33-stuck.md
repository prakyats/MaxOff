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
- **Guide:** owner topic `owner-report-stages` rewritten ("See where work is stuck"), Admin and Reports-hub mentions renamed; `e2e/guide-shots.ts` alt + badge updated. **Picture not retaken yet** (once per release, daytime window).
- **e2e:** new `e2e/where-work-is-stuck.spec.ts` (desktop, 375, 430: stuck row red + link + 44 px, unfold with no history + installed back, Admin kept away); `owner-reports`, `back-gesture`, `mobile` renamed. Local: 29 + 6 passed.
- **Sample screenshots:** `docs/handoff/samples/v33-stuck-375.png`, `v33-stuck-1280.png` (local data, neutral names; custom range 3 Nov–2 Dec).

## Settled with the advisor (2 Dec)
- **Owner only** (the brief's "Owner and the client's Admin" line was wrong, advisor 04:45): `app.report_window` guard, page `reports.all`, pgTAP Owner allowed, Admin, Crew and a freelancer FORBIDDEN, anon no execute. Speed gate: Owner only.
- **Reports hub:** rename and a static description only. The "‹n› stuck over 3 days" count belongs to the later Reports-brief work ("Reports at a glance"), not v3.3.
- **Middle bucket:** the conditional wording above is confirmed.
- **Deviation from the sample (for the owner's screenshots):** the Slowest-steps bars are neutral grey, where the sample showed the top one red (the colour rule; red never decorative).
- **Sample approved** (05:06). Polish done: (a) a truncated row line keeps its full text as a `title`; (b) the Stuck now edge is red only when a row has waited 5 days or more, else amber.
- ROADMAP has no v3.3 section to tick.

## Next
Advisor feedback on the sample → polish (design passes by hand vs DESIGN.md) → guide picture → merge `main` → full CI (`gh workflow run CI --ref phase-v33-stuck -f full=true`) → speed gate on `/reports/stages` for the Owner (tell the advisor before dispatch; baseline `main-maxoff-staging`) → PR → READY.
