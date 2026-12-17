# MaxOff Progress

> **PRODUCTION IS LIVE (since 2026-10-01): `https://app.maxoff.in` is in daily use by the Pixora Clips team with real data.** Expand-only migrations, releases only by an Owner-approved `v*` tag on a green `main` commit, never a seed, reset or hand-written SQL on production. The rules are in `CLAUDE.md` → "Production is live".

> **This file is a status board, not a log. Keep it under ~150 lines.** Read it whole. Everything else is read only when needed:
> - **Your version's handoff:** `docs/handoff/<branch>.md` (one file per branch; only that branch writes it, so it never conflicts).
> - **Operational gotchas:** `docs/handoff/must-know.md`.
> - **Kickoff decisions:** `docs/decisions/kickoff-decisions.md` (read the block for your phase only).
> - **Ideas / tech debt / TODOs:** `docs/IDEAS.md` (append; search with grep).
> - **History before 30 Nov 2026:** `docs/archive/PROGRESS-to-2026-11-30.md` (1.2 MB: **grep it, never read it whole**).

## How to update this file
- Change **only your own row** in "In flight" (one line) and, if needed, one line under "Waiting on the owner". Details go in your handoff file.
- When you merge `main` into your branch and this file conflicts: take `main`'s version, then re-apply your one row.
- No session logs here. The git log and your handoff file are the record.

## Current state (1 Dec 2026)
- **Live:** `v3.1.0` (1 Dec, tag on `db236cfc`, deploy run 46569104278): v3.1 One truth (shared definitions, morning message, end-of-day report v2) on top of `v3.0.1` (v3.0 Reports + Owner as a client's assignee; tag on `460059c5`).
- **Fast CI** (#168, 8 Playwright shards + `.next` cache) is on `main`.
- **Resumed:** only the v3.1 builder. Every other builder stays stopped until the owner says start.
- **New workflow (owner, 30 Nov):** lean process in CLAUDE.md → "How we ship". Each version ships under **its own tag** as soon as it's ready; the combined v2.0.1 → v4.5 release is dropped.
- **First after the restart (owner, 30 Nov):** the **"By Admin" view** in Reports → Client work (#89 7252669735), built on `phase-v30-reports` and shipped with v3.0. The v3.0 builder alone is resumed.

## Queue (one at a time, owner 2 Dec)
1. v3.2.1 Today readability (#197) → v3.0.2 tests follow-up → Reports at a glance part 1 (brief + client page) → part 2 (Revenue, Month, People) → real-phone timing.

## In flight (one row per branch)
| Version | Branch @ head | State | Next step | Handoff |
|---|---|---|---|---|
| v2.5 Revenue every day | merged (#182) | **live** as `v2.5.0` (2 Dec, tag on 22b27ad8); India check waived (owner) | — | `docs/handoff/phase-v25-revenue-daily.md` |
| v3.3 Where work is stuck | merged (#189) | **live** as `v3.3.0` (2 Dec, tag on 7ab3aa3c) | — | `docs/handoff/phase-v33-stuck.md` |
| v3.0 Reports | merged (#172) | **live in v3.0.1** (1 Dec) | — | `docs/handoff/phase-v30-reports.md` |
| v3.0 side: phone INP | `fix-phone-inp` @ 713d6189 | (a)+(b) done; full CI 45838102759 unread | read CI → PR | branch PROGRESS |
| v3.2 Today | merged (#190) | **live** as `v3.2.0` (2 Dec, tag on 029ce7ca; with #191 held tap on layer openers, #193/#194 spec fixes) | — | `docs/handoff/phase-v32-today.md` |
| v3.2.1 Today readable | merged (#197) | **live** as `v3.2.1` (3 Dec 2026: owner checked staging, tagged c7584e6f, approved the deploy) | — | `docs/handoff/fix-v321-today-readable.md` |
| v3.5 Month close | `v35-month-close` (#204 open; local head ahead, not pushed) | v3.7 merged in; close row in the Money card (`month_close_line`); check + touched e2e green; pictures retaken | GO on 6 Dec morning: merge main → PATCH PR body → ONE push → owner walks (November) | `docs/handoff/v35-month-close.md` |
| v4.0 Drive | `phase-v40` (main 44e2b029 merged) | `pnpm check` green; full CI on the PR | walk fixes + wording + release notes done → PR, full run, then the owner's walk (Back-after-Google, installed) | `docs/handoff/phase-v40.md` |
| v4.5 Uploads | merged (#219, cd518ae8) | **live** as `v4.5.0` (10 Dec) | — | `docs/handoff/phase-v45.md` |
| v4.5.1 Upload counts | `fix-v451-upload-counts` | F1/F2 built; F4 not reproduced, F5 pre-existing (IDEAS) | ONE push → PR → full CI | `docs/handoff/fix-v451-upload-counts.md` |
| v6.0 Admin calendar | `phase-v60` @ bd8b8ed5 (#154) | conflicts with `main` | merge `main`, full CI | branch PROGRESS |
| v7.0 Reliable anywhere | `phase-v70` @ d3ff9935 | 3 CI reds noted (2 iPhone hangs, tasks:1108) | fix reds, 2nd full run; rush test trigger disabled | branch PROGRESS |
| v7.5 Security | `phase-v75` @ f49120aa | CI green | pictures (IST window) → owner TOTP step → probe + India → READY | branch PROGRESS |
| fix: held press back | `claude/lucid-turing-sfdv10` @ abd5a2f0 | one 430 px failure | fix → full CI → PR | branch PROGRESS |
| v3.0.1 Owner as a client's assignee | merged (#174) | **live** (1 Dec); owner checked on staging and prod | — | `docs/handoff/feat-owner-assignee.md` |
| v3.1 One truth | merged (#175) | **live** as `v3.1.0` (1 Dec); India check waived (owner) | — | `docs/handoff/phase-v31-one-truth.md` |
| v3.0.2 Undated deliverables count | `fix-undated-deliverables` | helpers, v2 reads, By Admin card, no-date nudge, docs, guide + pictures, e2e done; `pnpm check` green | Owner Today row after v3.2 → speed gate → full CI → READY | `docs/handoff/fix-undated-deliverables.md` |
| v3.0.2 tests follow-up | `test-v302-followup` | pgTAP 144 (an escalation) and 153 (window, no Admin, next morning, new cycle); local | after v3.2.1 and #195 merge: merge `main` → ONE push → PR | `docs/handoff/test-v302-followup.md` |
| fix: live refresh (v3.1.1) | merged (#184) | **live** as `v3.1.1` (2 Dec, tag on c17187ad) | — | `docs/handoff/fix-live-refresh-view-switch.md` |
| fix: extra-work held tap | `fix-extra-work-held-tap` | first-screen openers held before hydration; e2e red without, green with | PR #191 (A/Bs pass) → merge | `docs/handoff/fix-extra-work-held-tap.md` |
| fix: live refresh after a move (dashboards:261) | `fix-live-refresh-move-race` (#193) | spec only (advisor): 261 drains the late notice first; the app is unchanged | PR run → merge | `docs/handoff/fix-live-refresh-move-race.md` |
| fix: specs wait for hydration / layout | `fix-tasks-spec-hydrated` | 12 goto-then-act places wait for `hydrated()`; 55 pass locally | ONE push → PR (its run is the only run) | `docs/handoff/fix-tasks-spec-hydrated.md` |
| v3.4 Reports at a glance (part 1) | merged (#199) | **live** as `v3.4.0` (3 Dec 2026: tagged 8de71a2e, production deploy 47080104716 success, health 200) | — | `docs/handoff/phase-v34-reports-glance.md` |
| v3.6 Reports at a glance (part 2) | merged (#202) | **live** as `v3.6.0` (3 Dec, tag on 667ea463, deploy 47127067291, health 200) | — | `docs/handoff/phase-v36-reports-glance-2.md` |
| v3.7 Reports landing, final | merged (#205) | **live** as `v3.7.0` (3 Dec, tag on 51caed43, deploy 47138160429, health 200) | — | `docs/handoff/phase-v37-reports-landing.md` |
| v3.9 Client work (Reports: By client, client page) | `phase-v39-client-work` | check green; touched e2e green locally; pictures retaken | PR full CI + speed A/B → owner walk | `docs/handoff/phase-v39-client-work.md` |
| v3.10 Where work is stuck | `phase-v310-stuck` | PR open; check + touched e2e green | full CI + speed A/B → picture at 08:45 IST (docs-only) → owner walk | `docs/handoff/phase-v310-stuck.md` |
| v3.12 Month & Revenue, the rest | `phase-v312-month-revenue` (#214) | Owner walk 1–7 passed; walk fixes, neutral skeletons, owner (a)(b) built; main (v3.11) merged | ONE push → full CI + speed A/B → merge (advisor) | `docs/handoff/phase-v312-month-revenue.md` |
| Master export (Exports) | `phase-master-export` | built to the design; check green; e2e green | PR: full CI + speed A/B, then the owner's walk | `docs/handoff/phase-master-export.md` |
| v3.11 Tasks by person rows | `phase-v311-tasks-by-person` | built; check green locally (no Docker: pgTAP + e2e in CI) | PR full CI + speed A/B → owner walk | `docs/handoff/phase-v311-tasks-by-person.md` |
| v3.13 End of day (calendar + pace) + pay-day reminder | `phase-v313-end-of-day` (#212) | calendar matched to the locked drawing (owner answers A–H); pay-day reminder built (migration + pgTAP 180–181, not run locally: no Docker); local, not pushed | after v3.11 + v3.12 merge: merge main → check → ONE push (PR run + speed A/B) → owner walk | `docs/handoff/phase-v313-end-of-day.md` |
| fix: stale tab after a deploy | `fix-stale-deploy-reload` (#217) | "MaxOff was updated · Reload" instead of the error screen; input kept; **owner walk passed 10 Dec** | full PR run on the new head → merge (advisor) | `docs/handoff/fix-stale-deploy-reload.md` |
| Reports parity (to the locked drawing) | `reports-parity` | all owner answers built; main merged; check green | ONE push → PR full CI + A/B → owner walk | `docs/handoff/reports-parity.md` |
| v3.14 + v3.16 + O3 (the one Admin release) | `phase-v314-admin-reports` | PR #223 at a9ab8f7 (run 3 green bar launch.spec re-run); owner 17 Dec: ships with v3.16 "Dates first" + O3; O3 and v3.16 (no client page) built locally, migration 20261217120000, pgTAP 184 (153/40/69/71 updated) | client Overview redesign (+ O1, client-page dates card) → pnpm check → ONE push (advisor approval) → PR full run + speed A/B (Admin) → owner walk | `docs/handoff/phase-v314-admin-reports.md` |

## Waiting on the owner (the advisor batches these into one message a day)
1. v7.5: set up the staging Owner's TOTP and save `STAGING_OWNER_TOTP_SECRET` in the staging environment's secrets (click path #89 7186238677).

## Owner decisions not yet built
- **v3.2 Today redesign** (spec approved 30 Nov, `docs/handoff/one-truth-spec.md` part A).

## Scheduled tasks paused for the stop
- v7.0's 22:00 IST rush test (`trig_013kNQ9A4kX6pFqxviqWrDP8`), v7.5's guide pictures (`trig_014QRYL2BzqdgKp5UnFHZugv`), the advisor's hourly watch (`trig_01WSbcxCcdiNke5YBZcbbiwo`).
