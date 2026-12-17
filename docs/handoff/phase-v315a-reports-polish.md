# v3.15a Reports polish (day and tasks): handoff

Branch `phase-v315a-reports-polish`, off `phase-v314-admin-reports` (merges after v3.14). Owner picked 15 items on 10 Dec 2026 from the Chrome walker's review of the live Reports; the advisor split them: **v3.15a = E1, E2, E3, T1, T2** (this branch), v3.15b = the rest (`phase-v315b-reports-polish`). Specs: the advisor's message of 10 Dec (the samples page is an artifact builders cannot open). **Local only: push on the advisor's GO.**

## Built
- **E1** End of day · a day: the strip tile "Wait for you" → "Waiting in Approvals" (same figure, `decisions_waiting` total); the Tasks card line "n waiting for you" → "n handed in, waiting for you".
- **E2** EOD month calendar: two scales, never capped (`eodScales`: done + completed on the month's busiest day, overdue on the month's highest overdue; `EOD_BAR_FULL` removed); the day's overdue number in red above its bar (12 px: the lint forbids one-off sizes, so not 10 px).
- **E3** EOD Admin sheet: overdue rows "‹title› · ‹client›" left, "n days late" red right, oldest first. Needs each overdue deliverable's date: **new migration `20261210124500_v315_eod_overdue_dates.sql`** replaces `app.eod_report_payload` with 20261202101500's body plus `"date"` on overdue client items (nothing else changes; reports saved before have no date and the page leaves the days out). pgTAP 151 +2 (overdue items carry their date; done items none). Task sheet headings "2 · 1 freelance" → "2 overdue, 1 by a freelancer" (`groupCount(group, key)`).
- **T1** Tasks by person: single-line header Person · Done · Open · Overdue · Sent back · First handed in · Noted within; Done a number (split on xl), Open "n ●" (red dot when overdue), "—" for nothing, no bars; the long meanings in a footnote (`people-footnote`); phone cards "0 done · 1 open · 1 overdue" then "Sent back 0 · First handed in 2 d · Noted within 3 h". Skeleton traced.
- **T2** Late and overdue: no charts under 3 late tasks; "See the overdue task" / "See the late task" / "See both tasks" / "See all n" (`seeAllWords`).
- Guide text (owner): EOD day, calendar, Tasks by person, Late and overdue (pictures paused).
- e2e: `eod-report.spec.ts` (tile label), `owner-reports.spec.ts` (T1 phone/laptop words, footnote).

## Checks (10 Dec, local)
typecheck, lint, format, unit green; both migrations parse in a scratch PG16. pgTAP and e2e: CI only (no Docker).

## Next
After v3.14 merges: merge `main` → check → ONE push on GO → PR full run + speed A/B (Owner: EOD day + month, People) → owner walk.

## PAUSED (owner decision, 11 Dec 2026) — resume here
- Branch `phase-v315a-reports-polish`, work head `175871e` (this pause note is the commit after it). Never pushed; no upstream; nothing uncommitted.
- Provisional numbers (final only at the push-time `main` merge: pgTAP = main's highest + 1; migrations must sort after every migration on `main`): pgTAP: +2 in `supabase/tests/151_v31_one_truth_contract.test.sql` (no new file); migration `20261210124500_v315_eod_overdue_dates.sql`. Includes v3.14 (merges after it).
- Built: see "Built" above. Left: nothing to build; merge v3.14 / main first, then the push, PR run, speed A/B (Owner: EOD day + month, People) and the owner's walk.
- On resume: (1) read PROGRESS and the advisor's queue; (2) `git fetch origin main` and merge it (PROGRESS conflict: take main's, re-apply this branch's row); (3) renumber pgTAP / re-check migration timestamps and that `app.eod_report_payload` on main has not changed since 20261202101500 (v3.15a); (4) typecheck, lint, format, unit, build, budget (pgTAP + e2e: CI); (5) ONE push only on the advisor's GO, then the PR's full run + speed A/B, report the run id.

## 17 Dec 2026: O1 and O3 moved to the Admin release
Owner decision: O1 (client page phone line "Active · Admin ‹name›", the Deliverables card's short Stuck/Sent back labels) and O3 (landing "84% by now in Nov", `text-pretty` in LandingCard, By Admin's line kept together) ship in the Admin release on `phase-v314-admin-reports` (v3.14 + v3.16 + O1 + O3), re-applied there by hand. **When v3.15a/b is rebuilt, drop O1 and O3 from e38b34d** (it mixes them with W1, W2, M1, M2, V1) so nothing is done twice. Also carry the two IDEAS "Flaky on main" lines from local branch `carry-ideas-push-spec` (394e921, 5766ba8).

## 17 Dec 2026 (evening): state after the Admin release merged (main 2bda9ea9)
- O1 shipped as owner option A: the phone line "Active · Admin ‹name›" only; the Stuck / Sent back rows have **no** right label on a phone (laptops keep them). O3 shipped as built. Drop both from e38b34d when rebuilding v3.15a/b.
- The IDEAS "Flaky on main" lines (push.spec:430, launch.spec:337, phone-inp.spec:91) reached main with branch `docs-after-admin-release`; nothing left to carry.
- The local branches `phase-v315a-reports-polish` (46f8fd9 + this file) and `phase-v315b-reports-polish` (1c593c6) exist only in the old session's container; their code is on GitHub as the bundles on `hold/reports-v314-v315` (e41c7f2). Their migrations predate main's: renumber pgTAP to main's highest + 1 and give migrations timestamps after main's newest; re-check `app.eod_report_payload` is unchanged on main before E3's migration replaces it.

## 17 Dec 2026 (rebuild): `phase-v315a-reports-polish` from main be7b8b0
- Rebuilt by hand from the bundle (advisor plan approved): only 6cb003e (E1–E3, T1, T2) + 175871e's rename. Dropped: merge 8e6a376 (v3.14 and its stale migration copy), O1/O3 (shipped in v4.6.0; never in v3.15a). e38b34d is v3.15b-only, so nothing from it. The old local line is kept as `old/phase-v315a-reports-polish` (never pushed).
- Migration `20261217130000_v315_eod_overdue_dates.sql` (after main's 20261217120000); `app.eod_report_payload`'s body on main is still 20261202101500's, the one E3 extends.
- pgTAP: the E3 assertions moved to a new `185_v315a_eod_overdue_dates.test.sql` (4 tests: a dated overdue item's planned date, an undated one's period date, a done item with no date); 151 as on main.
- Checks (local, Docker started in the container): `pnpm check` green (typecheck, lint, format, unit 3558, pgTAP 163 files / 8858 PASS, build, budget). Touched e2e (`eod-report.spec`, `owner-reports.spec`) not run locally (MinIO image pull rate-limited): CI.
- Next: ONE push on the advisor's "push approved" → PR full run + same-machine A/B (Owner: EOD day + month, People) → owner walk on the preview.
