# Handoff: v3.3 "Where work is stuck" (`phase-v33-stuck`)

Only this branch writes this file. **Brief** written 1 Dec 2026 by the v2.5 builder from the advisor's message (owner-approved 1 Dec); not started. A fresh session builds it.

## What
Replaces Reports → **Stage durations**. Rename the page **"Where work is stuck"** (the Reports hub row label too). Keep Week / Month / Custom and the month arrows.

Design: `docs/design/where-work-is-stuck-sample.html` (PR #181), in the visual language of `docs/design/reports-at-a-glance-sample.html` (rows with a mini bar, the same colour tokens).

1. **Stuck now**, shown only when non-empty, with a red edge: open deliverables (not done, not held, not cancelled) whose **next unticked stage** has waited **more than 3 days** since the previous tick (or since the item started if none is ticked), oldest first. Row: client · deliverable, "At ‹stage› · Admin ‹name›", a days bar, "waiting ‹n› d"; amber from 3 days, red from 5 (the colours may be tuned later). Tap opens the deliverable.
2. **Slowest steps** for the selected period: only stage names done **≥ 3 times** with a **median ≥ 1 day**, as rows (the median as the bar, "‹n› done · longest ‹x›"). Then two folded lines: "‹n› slow steps done only once" and "‹n› quick steps, ticked together (under an hour)", each expanding to the existing list.
3. **Projects**: one row per project with its slowest stage; tap → today's full per-project stage list (the existing view, one tap deeper).

## Data and rules
- Existing ticks only (`project_item_stages.done_at`, `project_item_stage_list`); **no new columns**.
- **One SQL read** (expand-only, a new function, `security invoker`, `set search_path = ''`): the Owner and the client's Admin per the existing RLS; the Crew nothing. Explicit `revoke … from public` + `grant execute … to authenticated, service_role`; pgTAP per role (allowed and denied, anon refused) and per path.
- Its migration timestamp must sort after `main`'s latest.

## Definition of Done (CLAUDE.md applies in full)
Unit tests, pgTAP per role, e2e at 1280 / 375 / 430 with 44 px tap targets, a `loading.tsx` skeleton that traces the screen, the installed-mode back-gesture spec, the guide updated with pictures (once, in the daytime window), the speed gate on the page for each role that opens it (pair against `main-maxoff-staging`, see `phase-v25-revenue-daily.md`).

## Process
**Sample first:** screenshots of the built screen at 375 and 1280 to the advisor before polish. Live updates to the advisor at each step (CLAUDE.md "How we ship").
