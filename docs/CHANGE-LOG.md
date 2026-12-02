# Change log (owner-facing)

One line per change the advisor made or approved **without a sample**, so the owner can ask "what exactly changed?" at any time. Screen changes that need a sample are listed with their sample link and the owner's OK. Newest first. The detail is in the PR or commit named.

| Date | What changed | Why | Where |
|---|---|---|---|
| 2 Dec 2026 | **Released `v3.2.0` to production** (owner walked the preview, tagged `029ce7ca`, approved the deploy). The Owner's Today redesigned: Needs you (at most 5 rows, own due-today tasks inside the budget), Approve all routine days with Undo (approves only the listed days), Attention only when present, Attendance "In n (k await your OK)". Also in this tag: layer-opening buttons keep a tap made before the page is ready (#191); flaky specs fixed (#193, #194). Admins and Crew see no change except the early-tap fix. | Owner's one-truth spec (30 Nov) and the 1 Dec amendment. | tag `v3.2.0`, PRs #190, #191, #193, #194 |
| 2 Dec 2026 | **Speed baseline rebuilt** from `main` 029ce7ca; it had not been rebuilt since 1 Dec. To do: rebuild it automatically after each merge to `main`. | Advisor caught it before v3.0.2's probe. | Preview run 46904533385 |
| 2 Dec 2026 | **Released `v3.3.0` to production** (owner walked the preview and staging, tagged `7ab3aa3c`, approved the deploy). Reports → Stage durations becomes **Where work is stuck**: Stuck now (amber from 3 days, red from 5; a quiet card when nothing waits), Slowest steps (done 3+ times, a day or more; grey bars, not red as in the sample), one row per project that unfolds in place. Owner-only. | Owner, 1–2 Dec: the old page was 30 names saying "under an hour". | tag `v3.3.0`, PR #189 |
| 2 Dec 2026 | **Released `v3.1.1` to production** (owner checked staging, tagged `c17187ad`, approved the deploy). A live update never reloads the page or resets the view. A first tag on `0bff8a3e` was refused by the deploy guard (CI not green on that commit) and moved; nothing deployed from it. | Screens jumping back on a live update. | tag `v3.1.1`, PR #184 |
| 2 Dec 2026 | **v3.1.1 Live refresh merged** (#184): a live update never reloads the page or resets the view. On staging; the owner checks, then tags `v3.1.1`. | Fix for screens jumping back on a live update (options A + A2). | PR #184 |
| 2 Dec 2026 | **Released `v2.5.0` to production** (owner walked staging, tagged `22b27ad8`, approved the deploy). Owner-only: Today money line, project Billing, billed / not billed on Revenue. Admins and Crew see no change. | Revenue every day. | tag `v2.5.0`, PR #182 |
| 2 Dec 2026 | **India check replaced by real-phone timing** (to be built, shown as one small line at the end of Settings or Me, no new page; timings only, kept 30 days). Waived for v2.5 and v3.2 until it ships. | Owner: no keys or passwords per release; real numbers from the team in India. | `CLAUDE.md` speed gate |
| 1 Dec 2026 | **Speed baseline corrected:** probes now pair against `main-maxoff-staging` (rebuilt from `main`). `main-preview` was a stale branch from #138, so earlier "no slower than main" comparisons used an old baseline. | Found by the builders; fixed caps were unaffected. | `CLAUDE.md` speed gate |
| 1 Dec 2026 | **Released `v3.1.0` to production** (owner checked staging, tagged `db236cfc`, approved the deploy). | One truth: handed-in tasks read "waiting for you", waiting days read "waiting", one list per task; morning message and end-of-day report v2. | tag `v3.1.0`, PR #175 |
| 1 Dec 2026 | **v3.1 One truth merged** (#175): a task handed in to you reads "waiting for you", never overdue; a day waiting for your OK reads "waiting", never present or absent; a task sits in one list only; morning message and end-of-day report v2. On staging; the owner checks, then tags `v3.1.0`. | One number, one meaning (spec approved 30 Nov). | PR #175 |
| 1 Dec 2026 | **India check waived for v3.1** (owner, in chat). GitHub runners can't measure from India; v3.1 changes Today's counts, not its layout; the US paired probes pass for every role. Still required for v3.2. | Owner's decision. | PR #175 comment |
| 1 Dec 2026 | **Released `v3.0.1` to production** (owner tagged `460059c5`, approved the deploy). Contains v2.0.1, v2.1, #164–#166, v3.0 Reports (By Admin, trimmed client summary) and v3.0.1 (Owner as a client's assignee; Owner-run and unassigned clients share one "Yours" card in By Admin). | Owner checked both on staging, then on prod. One tag, because v3.0's own merge commit had a red shard on `main`. | tag `v3.0.1`, PRs #172, #174 |
| 1 Dec 2026 | **By Admin: "Yours" card** instead of "Unassigned" (and no card under the Owner's name). No database change. | Follows the owner's confirmed "Owner as assignee" reading and v3.1's "Yours" wording. | PR #174 |
| 30 Nov 2026 | **CI runs browser tests in 8 batches, not 4**, and caches the Next build. Same tests, one worker per batch. | Faster releases: ~26 min per batch → 10–15 min. The repo is public, so CI minutes are free. | PR #168 (merges once the month-end test trap clears) |
| 30 Nov 2026 | **Logged 3 date-dependent tests** under "Flaky on main" in `docs/IDEAS.md`: pgTAP 71/127 on a month's last day, and calendar specs 706 and 2658. | They fail on `main` too, only on the last day of a month or late in the IST day. Fix: pin them to the test clock, never skip. | `docs/IDEAS.md` (PR #168) |
| 30 Nov 2026 | **Lean workflow.** PROGRESS.md became a short status board (the old 1.2 MB file is archived unchanged); one handoff file per branch; kickoff decisions, ideas and gotchas in their own files. Each version ships on its own tag, at most 4 in flight, the owner is asked once a day, guide pictures are retaken once per release, and the India check runs once per release. | Owner: "minimize tokens, ship proper versions quicker, never a broken release". Every quality gate unchanged. | PR #167, `CLAUDE.md` "How we ship" |
| 30 Nov 2026 | PROGRESS.md: "first after the restart" changed to the By Admin view. **Pushed straight to `main` by mistake** (docs only, skipped the required checks). Not reverted, because that would need a force-push. | Owner's priority. Since then every change goes through a PR. | commit `1c12e5be` |
| 30 Nov 2026 | **Graphify** (a local code map, no AI calls) installed in the advisor's cloud environment setup. | Measured: about 1% token saving. Kept because it is free. | Default environment setup script |

## Owner decisions logged (no build yet)

| Date | Decision | Where |
|---|---|---|
| 30 Nov 2026 | **v3.1 samples approved** (the end-of-day report, the morning message with the escalated marker). The morning message **also arrives as a phone push** that opens Today: the only new channel; quiet hours apply. | Chat; samples `docs/handoff/samples/v31-*.png` on `phase-v31-one-truth` |
| 30 Nov 2026 | **Redesign samples approved** (Today, the morning message, the end-of-day report, the shared definitions, the no-accidental-taps rules). The builder's spec is `docs/handoff/one-truth-spec.md`. | Chat; samples page v3 |
| 30 Nov 2026 | **Owner as a client's assignee: reading confirmed, building now** for v3.0.1 (Owner in the picker; Active allowed; reminders not escalations; no self-notification; only the Owner assigns; an Owner card in By Admin). | #89 owner confirmation; branch `feat-owner-assignee` |
| 30 Nov 2026 | **By Admin on a laptop: two Admin cards per row** (one column on phones). Plus the **no accidental taps** rules for every redesigned screen: 44 px targets, gaps, a row never decides, "Approve all" through a confirm sheet, nothing moves while loading. | Chat; samples page "No accidental taps" and "Laptop samples" |
| 30 Nov 2026 | **By Admin view approved** as in the re-cut sample, with the add-up rules: Done + Overdue + On track + On hold = Planned; earlier overdue on its own line; one "on time" format. | #89 / chat, sample `docs/handoff/samples/v30-by-admin-v2-*.png` on `phase-v30-reports` |
| 30 Nov 2026 | **Client summary: the trimmed design** chosen: an overdue headline, the add-up bar, one line of extras; the seven rows removed. | Sample 2 in "MaxOff Redesign Samples" |
| 30 Nov 2026 | Faster CI, the free part first | #89 7276829775 |
| 30 Nov 2026 | Reports must be visual; every report change gets a sample first | #89 7276747719 |
| 30 Nov 2026 | The Owner can be a client's assignee | #89 7275905224 |
| 29 Nov 2026 | "By Admin" view in Reports → Client work | #89 7252669735 |

## Samples waiting for the owner's OK

- None. Every sample shown on 30 Nov is approved.
