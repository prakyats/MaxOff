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

## Current state (30 Nov 2026)
- **Live:** `v2.0` (14 Nov). **`main`** = `2b0df599` (v2.0.1, v2.1, #164, #165, #166 merged; not tagged).
- **All builders stopped** at a safe checkpoint (owner, 26 Nov). Start nothing until the owner says start.
- **New workflow (owner, 30 Nov):** lean process in CLAUDE.md → "How we ship". Each version ships under **its own tag** as soon as it's ready; the combined v2.0.1 → v4.5 release is dropped.
- **First after the restart (owner, 30 Nov):** the **"By Admin" view** in Reports → Client work (#89 7252669735), built on `phase-v30-reports` and shipped with v3.0. The v3.0 builder alone is resumed.

## In flight (one row per branch)
| Version | Branch @ head | State | Next step | Handoff |
|---|---|---|---|---|
| v2.0.1 + v2.1 | on `main` 2b0df599 | walks passed, merged | paired probe of `main` vs staging → owner tags | archive |
| v2.5 Revenue every day | `phase-v25-revenue-daily` @ 5b823158 | CI green, Owner + Admin probes PASS | merge `main`, full CI, India (owner) → READY → PR | branch PROGRESS → move to `docs/handoff/` |
| v3.0 Reports | `phase-v30-reports` @ 26ccb81a | READY (#89 7283041659): By Admin v2 + trimmed client summary, owner OK; probes PASS (/calendar by same-machine A/B, #89 7283030367) | advisor re-runs CI after 00:00 IST and merges → owner tags | `docs/handoff/phase-v30-reports.md` |
| v3.0 side: phone INP | `fix-phone-inp` @ 713d6189 | (a)+(b) done; full CI 45838102759 unread | read CI → PR | branch PROGRESS |
| v3.1 One truth: numbers | `phase-v31-one-truth` @ bda2826f (PR #175) | READY on #89 (1 Dec): full CI green, Owner + Crew probes PASS, Admin probe re-running at 5 samples | owner: India check, walk, tag after v3.0 / v3.0.1 | `docs/handoff/phase-v31-one-truth.md` |
| v3.5 Month close | `phase-v35` @ 61f7807c | v2.5 merged in; walk had 4 fails (2 fixed by v2.5's migrations, 1 by #165) | merge `main` → owner re-checks 8, 17, 18, 22 | branch PROGRESS |
| v4.0 Drive | `phase-v40` @ cc06f05c | CI green | walk fixes + wording + owner/drive picture → owner checks Back-after-Google | `phase-v45` PROGRESS |
| v4.5 Uploads | `phase-v45` @ f7edc592 | CI green on bad4fc39 | same-machine A/B + /upload timing → READY | `phase-v45` PROGRESS |
| v6.0 Admin calendar | `phase-v60` @ bd8b8ed5 (#154) | conflicts with `main` | merge `main`, full CI | branch PROGRESS |
| v7.0 Reliable anywhere | `phase-v70` @ d3ff9935 | 3 CI reds noted (2 iPhone hangs, tasks:1108) | fix reds, 2nd full run; rush test trigger disabled | branch PROGRESS |
| v7.5 Security | `phase-v75` @ f49120aa | CI green | pictures (IST window) → owner TOTP step → probe + India → READY | branch PROGRESS |
| fix: held press back | `claude/lucid-turing-sfdv10` @ abd5a2f0 | one 430 px failure | fix → full CI → PR | branch PROGRESS |
| v3.0.1 Owner as a client's assignee | `feat-owner-assignee` | main (v3.0) merged; By Admin's "Yours" card; probe PASS (Owner 46457389289, Admin 46467131554) | full CI → READY on #89 → PR → the Owner's phone walk (`docs/handoff/feat-owner-assignee-walk.md`) | `docs/handoff/feat-owner-assignee.md` |
| fix: live refresh | `fix-live-refresh-view-switch` @ 73fd60a8 | parked (expected-fail spec) | waits on owner: widen the Next patch (option A)? | branch PROGRESS |

## Waiting on the owner (the advisor batches these into one message a day)
1. Owner as a client's assignee (#89 7275905224): confirm the advisor's reading (Active allowed; reminders not escalations; an "Owner" card in By Admin; only the Owner assigns).
2. v2.5's India check: on its preview, or once on `main` before its tag.
3. v7.5: set up the staging Owner's TOTP and save `STAGING_OWNER_TOTP_SECRET` in the staging environment's secrets (click path #89 7186238677).
4. Live-refresh fix: widen the 3 Nov Next patch scope (option A, needs an ADR note)?

## Owner decisions not yet built
- **"By Admin" view** in Reports → Client work (29 Nov, #89 7252669735): being built now on `phase-v30-reports`, ships with v3.0.
- **Owner as a client's assignee** (30 Nov, #89 7275905224).

## Scheduled tasks paused for the stop
- v7.0's 22:00 IST rush test (`trig_013kNQ9A4kX6pFqxviqWrDP8`), v7.5's guide pictures (`trig_014QRYL2BzqdgKp5UnFHZugv`), the advisor's hourly watch (`trig_01WSbcxCcdiNke5YBZcbbiwo`).
