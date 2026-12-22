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

## Current state (17 Dec 2026)
- **Live:** `v4.5.2` (main `95eb35c9`): v4.5 upload link, v4.5.1 counts and the pre-hydration fix, v4.5.2 Mark paid on a single claim. Every version up to it (v3.4 to v4.5.2) is merged and tagged; their rows are removed from this board (the handoff files keep the history).
- **Owner, 17 Dec:** all Admin-facing work now ships as **one Admin release**: v3.14 Admin's Reports + v3.16 Dates first + v3.15a's O1 and O3, built on `phase-v314-admin-reports`, one walk, one tag. v3.16 waits on the owner's approval of a real-screen sample (CLAUDE.md: design samples are the real screens).
- **Builder pushes:** the advisor's "push approved <branch> <sha>" message is the owner's approval (CLAUDE.md, 17 Dec).
- v6.0, v6.5, v7.0 and v7.5 stay separate later releases (owner, 17 Dec). Every paused branch predates the `src/app/(main)/(app)` move and main's newest migration: re-fit (paths, re-timestamped migrations) before it resumes.

## Queue (one at a time)
1. **Admin release** (v3.14 + v3.16 Dates first + O1 + O3) → 2. v3.15a/b Reports polish, Owner-only (rebuilt on the Admin release, without O1/O3) → 3. v5.0 (re-fit from `hold/phase-v50b`, dropping its copies of v4.5's upload core) → 4. v5.5 Drive links → 5. v6.0 Admin calendar (resume from the `hold/phase-v60` bundle, not #154's older head) → 6. v6.5 Team view (rebase on v6.0's final) → 7. v7.0 → 8. v7.5 → 9. v8.0 Full launch.

## In flight (one row per branch)
| Version | Branch @ head | State | Next step | Handoff |
|---|---|---|---|---|
| v4.10.1 Steadier when part of a page doesn't load (advisor 20 Dec) | `fix-startup-crash`, PR #244 (main 3fce092f and `handin-finish-check` merged) | reviewed twice on 22 Dec: the update card asks the server first, a lost notification part no longer replaces the app, Me marks this device at once, no `__name` error, the Worker about a tenth smaller; the Sentry trim is out, and so is the task form's day check (CI red at two sizes; its own branch `task-form-still`, v4.10.2) | full CI green → walks per role on the preview → the owner's phone check → merge, tag | `docs/handoff/fix-startup-crash.md` |
| Laptop sidebar rail (owner 20 Dec) | `sidebar-rail` (local, main merged) | built with the owner's items: 184 px sidebar, "Attendance"/"Claims", toggle at the logo row (rail: the M turns into expand), Ctrl/⌘+\\, fade-then-move, fixed on resize, same as live otherwise; v6.0 walk fixes (header actions under the top bar, amber requested bar); phone "Requested" wording waits on the owner (A–D) | push (advisor approval) → PR run + A/B every route × role → walk → READY | `docs/handoff/sidebar-rail.md` |
| Admin release: v3.14 Admin's Reports | `phase-v314-admin-reports` @ a9ab8f78 (#223), local ahead | full CI green on a9ab8f78 (run 3, one owner-OK'd re-run of launch.spec:337); **not merged on its own**. Built locally (17 Dec, GO): O3 and v3.16 without the client page (migration 20261217120000, pgTAP 184; 153/40/69/71 updated; typecheck, lint, format, unit, build, budget green) | client Overview redesign approved → O1 + the client-page dates card → check → ONE push (advisor approval) → full CI + A/B → one walk → merge → tag | `docs/handoff/phase-v314-admin-reports.md` |
| v3.15b Reports polish (Owner) | `phase-v315b-reports-polish` (local, from main 84803b2f) | rebuilt (W1, W2, M1, M2, M4, V1, V2, O2; O1/O3 shipped); no migration, no pgTAP | pnpm check → push (advisor approval) → full CI + A/B → owner walk | `docs/handoff/phase-v315b-reports-polish.md` |
| v5.0 Hand-in files | `phase-v50c` @ 76536e6, **merged** (#230, 19 Dec 2026) | built, walked, re-walk fixes (R1–R4, check-Drive guard); migrations 20261217165439, 20261218142854, 20261219042809; pgTAP 186/187/188; full CI green on 76536e6 (run 50458815419) | Owner tags the release; docs follow-up PR (this) | `docs/handoff/phase-v50c.md` |
| v6.0 Admin calendar + New task, type first | `phase-v60b` (local, main d8c0fa8 merged) | built: approved New task + calendar samples, the owner's 19 Dec audit items, /tasks/[id] 771 KB; check + touched e2e green; builder walk passed (Owner/Admin/Crew, 1280 + 375) | push on the advisor's approval at its slot (after v4.7.2) → full CI + speed A/B → owner walk | `docs/handoff/phase-v60.md` |
| v6.5 Team view | `phase-v65b`, PR #241 | ready: full CI green on 16fbc40 (speed gate PASS), builder walks green per role | the owner's phone walk on the preview, then merge and tag | `docs/handoff/phase-v65b.md` |
| v7.0 Reliable anywhere | `phase-v70` (+ docs/hold bundle) | paused | `git merge` the bundle, re-fit | branch PROGRESS |
| v7.5 Security | `phase-v75` (+ docs/hold bundle) | paused; needs the staging Owner TOTP | re-fit; owner TOTP step | branch PROGRESS |
| fix: phone INP | `fix-phone-inp` | (a)+(b) built, never merged; may fix the flaky `phone-inp.spec` | small fix-up after the Admin release | branch PROGRESS |
| fix: held press back | `claude/lucid-turing-sfdv10` @ abd5a2f0 | one 430 px failure | small fix-up after the Admin release | branch PROGRESS |
| fix: person month back | `fix-person-month-back` (local, from main 525c8ae8) | built: header back from a day opened on a person's Month returns to that month | pnpm check + month-summary e2e → push (advisor approval) → PR run → merge (advisor) | `docs/handoff/fix-person-month-back.md` |
| fix: v5.0 follow-up (before v4.7.0) | `fix-v50-followup` @ 2356eda, **merged** (#232, 19 Dec 2026) | honest Leave-out confirm, one row that says "Left out" from the tap, the task-type dialog's 1 px line at 150 %, Owner's /my-day → /today; full CI green, Owner check PASS | Owner tags v4.7.0; tab title is its own fix next | `docs/handoff/fix-v50-followup.md` |
| fix: v4.7.1 (tab title, Leave out button) | `fix-v471`, **merged** (#234, 19 Dec 2026) | the tab names the task as it lands, Leave out goes with "Left out", one Leave out button from adding to sending | live | `docs/handoff/fix-v471.md` |
| fix: v4.7.2 (the Owner's audit) | `fix-v472` (local, main merged debfb45) | built: Clients counts any cycle + hidden clients with work, Approve in the task review sheet, Attendance Approve all = on-time days only (as Today), back link address, one-cycle line, priority only High/Urgent, on-time Present neutral, "Sent back for changes", no repeated To approve, tab never blank on an alert; check green | walk rehearsal → push approval → PR run → READY | `docs/handoff/fix-v472.md` |
| ci: speed-up (owner 19 Dec) | `ci-speedup` **merged** (#235, main 4187a7b); `ci-speedup-docs` (local) | full CI now 17.3 min (from 26–33), shards 13–15 ≈9.7 min each; the walk job's first run was red at load (sign-in lib's `import.meta` under Playwright's loader): fixed locally | push (advisor approval) → PR run → merge → one `walk` dispatch (smoke) | `docs/handoff/ci-speedup.md` |
| ci: balanced shards (owner 22 Dec) | `ci-balance`, PR #243 | built: shards 1–12 split by measured time, `playwright` answers at once (report in its own job), `phase-*` pushes in `branch-push.yml` so no head is tested twice; first run 881 s with two reds, both fixed at the cause (end-of-day skeleton's own saved day; hand-in row without live updates); every re-cut shard's start green with all scheduled jobs off | main in after the crash fix → push (advisor approval) → one full run → merge; then `fix-flaky-specs` | `docs/handoff/ci-balance.md` |
| obs: 1101 visibility (owner 19 Dec) | `obs-1101` (local, main merged) | built: the Worker entry reports an escaped exception to Sentry once and rethrows (no behaviour change, no new secret); `upload_source_maps` off (map 83.9 MB / 20.3 MB gz, over Cloudflare's 60 / 15 MiB); walk log without the email; cold-start findings (`docs/handoff/perf-cold-start.md`: no Sentry trim, IDEAS follow-up) | push slot after v4.7.2 and v6.0 (advisor) → PR run → merge | `docs/handoff/obs-1101.md` |
| ci: staging screenshots | `ci-staging-screenshots` (#181) | light + dark, `base_url` for a branch preview; main merged | PR run → merge (advisor) | PR body |

## Waiting on the owner (the advisor batches these into one message a day)
1. v7.5: set up the staging Owner's TOTP and save `STAGING_OWNER_TOTP_SECRET` in the staging environment's secrets (click path #89 7186238677).

## Owner decisions not yet built
- **v3.16 Dates first** (17 Dec): planned date required with "Not sure yet"; Needs-a-date on the client page, project page, Admin Today and an undismissable Admin Me card; Set dates dialog; daily 08:00 Admin notice; Owner notice after 2 working days; no Reports fact. Built inside the Admin release after the real-screen sample is approved.
- **Data-entry gaps** (17 Dec audit): hand-in on Done, an Admin review clock, a stage-tick card, repeat overdue notices, a not-started-by-11:00 line, late reason, client label: the owner picks the order after v3.16.

## Scheduled tasks paused for the stop
- v7.0's 22:00 IST rush test (`trig_013kNQ9A4kX6pFqxviqWrDP8`), v7.5's guide pictures (`trig_014QRYL2BzqdgKp5UnFHZugv`), the advisor's hourly watch (`trig_01WSbcxCcdiNke5YBZcbbiwo`).
