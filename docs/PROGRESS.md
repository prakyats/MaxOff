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

## Current state (22 Dec 2026)
- **Live:** `v4.10.0` (main `2d438499`, 20 Dec 2026). Shipped since v4.5.2, each on its own tag (the handoff files and `RELEASE-NOTES.md` keep the details):
  - **v4.6.0** the Admin release (v3.14 Admin's Reports, v3.16 Dates first, the client Overview) · **v4.6.1**, **v4.6.2** Reports polish (v3.15a, v3.15b) · **v4.6.3** a person's month keeps its way back.
  - **v4.7.0** v5.0 Hand in work · **v4.7.1** the tab's name, Leave out · **v4.7.2** the Owner's audit fixes.
  - **v4.8.0** v6.0 Admin calendar and New task, type first · **v4.8.1** error 1101 reports · **v4.9.0** the laptop sidebar's rail · **v4.10.0** v6.5 Team view.
- **v4.10.1** Steadier when part of a page doesn't load: merged 22 Dec 2026 (#244), the Owner's phone check passed. **Its tag goes on `086fa78e`**, the same evening. #242 (the preview walk job only) goes with it.
- **How we work now** (CLAUDE.md "How we ship"): a sample before code, the build compared with it, then the Owner's walk; one release at a time; the advisor approves each push.
- Every paused branch predates the `src/app/(main)/(app)` move and main's newest migration: re-fit (paths, re-timestamped migrations) before it resumes.

## Queue (one at a time)
- **Now:** **v4.10.1**'s tag → faster tests (#243, nothing in the app) → staging tools and phone timings (nothing people see) → **v4.10.2** small fixes → **v4.11.0** the calm Today.
- **Next:** weak signal, nothing twice (v7.0's first release) → unstable tests → one Uploads place → the calm Approvals → **v7.5** security and privacy → month close keeps everything → paste a Drive link.
- **Then:** Clear a Late and Stay until → the calm Tasks → the calm Calendar → an outline on every tap → accessibility, keyboard and iPhone → nothing left blank.
- **Last:** the Soft look, on the laptop only → the last refinement of every other screen, one screen group per release → **v8.0** full launch → the usage audit and its fixes.

The first release that is approved and green takes the next slot; the advisor hands out the push slots.

## In flight (one row per branch)
| Version | Branch @ head | State | Next step | Handoff |
|---|---|---|---|---|
| ci: faster tests | `ci-balance`, PR #243 | **merged 22 Dec** (f2212d4): shards split by measured time; the required check answers before the report is merged; no head tested twice. Merge to staging live: 7 min 25 s | nothing | `docs/handoff/ci-balance.md` |
| ci: staging tools, with the phone timings | `fix-flaky-specs` (joined 23 Dec) | shared tools for the staging jobs; how long each screen takes on real phones, per version (timings only, no person, kept 30 days); nothing people see | goes out with the row "Unstable tests", in one push | `docs/handoff/ci-staging-tools.md`, `docs/handoff/phone-speed.md` |
| **v4.10.2** small fixes | `fix-taps-text` (PR #246) | slow and lost first taps, a decision lost to a reload, the empty page after a quick tap, large text on phones, the chat message, Put back and left-out files in Hand-in, whole amounts on Revenue, the Owner's 08:00 message, month-end database tests | new head: last checks → push (advisor approval, 23 Dec about 01:00) → PR run → the builder's walk → the Owner's | `docs/handoff/fix-taps-text.md`, `docs/handoff/fix-taps-text-walk.md`, `docs/handoff/owner-morning-message.md`, `docs/handoff/fix-revenue-amounts.md` (with the branch) |
| **v4.11.0** the calm Today | `calm-today` (PR #248, merged 23 Dec, main `e398952c`) | the Owner's Today, the Admin's Today, the Crew's My Day; walked and approved by the Owner on 23 Dec; the full run green at the first attempt | the Owner's tag | `docs/handoff/calm-today.md` |
| An Admin's My clients, both numbers; Extra work fits the phone | `today-client-counts` (local, on main `7dce9d4d`) | open tasks and deliverables done are back on each client's line, what is overdue first (the owner's words, 17 Dec), one read back; a long answer on an extra work note wraps on a phone; no migration | joined by the month close, one run for both | `docs/handoff/today-client-counts.md` |
| A page that has come is always shown | `fix-grey-page` (on `main` `a85e8f37`) | one more line in our correction of Next's router (ADR-0018, the Owner's yes of 23 Dec): a tapped page waited for its own loading screen's slow or lost request; the new checks red on main first; no migration | its slot → its one run → merge | `docs/handoff/fix-grey-page.md` |
| v7.0, first release: weak signal | `phase-v70b` (local) | re-fit on today's main, in its checks | its slot → a short walk | on the branch |
| Unstable tests | `fix-flaky-specs` | tests that fail now and then (eleven causes fixed; `docs/IDEAS.md`, "Flaky on main"), slow-tap reds that say their own cause; main no longer repeats what its pull request passed; joined with the staging tools and the phone timings | whole check → one push (advisor approval; the Owner allowed it 23 Dec) → its one full run → merge | `docs/handoff/fix-flaky-specs.md` |
| **v4.18.0** one Uploads place, with the task page's final layout | `uploads-one-place` (PR #257, on `main` with the calm Settings) | both approved 22 Dec, every new way confirmed 23 Dec; built, migration 20261223170000, pgTAP 210; what the check "nothing lost" found is put back; no question open | PR run → the owner's walk (24 Dec) → tag | `docs/handoff/uploads-one-place.md` |
| **v4.13.0** the calm Tasks | `calm-tasks` (on `main` 4d2bd7ec) | built: one Tasks page a role (version A, 22 Dec), New task's people list, New task and Edit that stay still while someone's day is checked; what the live page had and the new one had lost is back (23 Dec); guide, docs, tests; no migration, one small read more on the Crew's page only | whole check, browser suites and the builder's walk on the local build green (23 Dec) → push (advisor approval) → PR run → the preview's walk → merge → the Owner's walk on staging | `docs/handoff/calm-tasks.md` |
| The task lists stay quick | `task-list-plan` (local, on `calm-tasks` fe82abcd) | Tasks, My Day, Today, Approvals and Calendar read the open tasks only, however many are finished; two small indexes; nothing looks different and nobody sees one task more or less | a free slot; nothing to walk | `docs/handoff/task-list-plan.md` |
| **v4.14.0** the calm Approvals, with the Crew's week | `calm-approvals` (on `main` 2af143fe and `task-list-plan`) | built and compared with the approved pictures (22 and 23 Dec), for the Owner; the owner's answers of 23 Dec are in ("(proposed)" stays on the line); what the check of 23 Dec found missing is back, on Today too (its own commit); an Admin's Approvals is as it was; no migration | next, right after `task-list-plan`: push (advisor approval) → PR run → the builder's walk → the Owner's | `docs/handoff/calm-approvals.md` (on the branch) |
| An Admin's sent-back deliverable says its project | `today-sent-back-project` (local, on `main` a85e8f37) | one line on the Admin's Today, missing since v4.11.0, with its browser check in `client-work.spec` | goes with the next release | `docs/RELEASE-NOTES.md` |
| **v4.15.0** the calm Calendar | `calm-calendar` (#256, merged) | built: the Week and the Day approved 22 Dec, for the Owner and the Admins; the pop-up from the month and the Crew's calendar stay as they are; Back from a task keeps the chosen day; guide, docs, tests; no migration, no new read | **live 24 Dec 00:22 IST** | `docs/handoff/calm-calendar.md` (on the branch) |
| **v4.15.1** one tap, one thing: menus on a phone | `menu-one-tap` (local, on `main` 453e705e) | a ⋯ menu opens as the finger lifts, so the tap that opens it can no longer choose the line that comes up under it (live since v1.8.0); with `hover-rests` | whole check → push (advisor) → PR run → the Owner's short phone walk | `docs/handoff/menu-one-tap.md` |
| A mouse passing over Approvals asks for nothing | `hover-rests` (joined in `menu-one-tap`) | a row's details are read ahead after 120 ms of rest, at once on a press or focus; unit and browser test, red first | goes with v4.15.1 | `docs/handoff/calm-approvals.md` |
| **v4.17.1** small repairs: the wide All tasks table, Edit's first opening, narrow menus, a sent-back deliverable's project, very large text | `small-repairs` (on `main` 987995d1) | seven small faults of the live app, a commit and a test each, red on `main` where it could be shown | early: whole check → push (advisor) → PR run → a short walk | `docs/handoff/small-repairs.md` |
| **v4.19.0** the calm Attendance, Claims and Alerts | `calm-attendance` (local) | approved 23 Dec 2026 with its three picks; built for the three roles and checked against the live pages, nothing lost; three expand-only migrations (20261223172000, 172100, 172200), pgTAP 227 to 229 | joined with everything before it (Tasks to Settings), its own walk green → whole check → its slot: one push (advisor approval), staging walk, speed → the Owner's walk | `docs/handoff/calm-attendance.md`, `docs/handoff/calm-attendance-owner-walk-script.md` |
| The calm People pages | **v4.20.0**, `calm-people` (local) | approved 23 Dec: People, Everyone today, a person's page, the day opened from the calendar's month; one migration of two reads; built, in its checks | after the calm Attendance → walk | `docs/handoff/calm-people.md` |
| **v4.10.3** (v7.5, first part): text and date limits | `v75-protections` (PR #247) | built and reviewed: the Owner's own tasks, error reports without names, limits on text, dates and uploads, who an alert goes to, which POSTs a page takes, the "You're signed out" card (pgTAP 200–203) | walked on the preview by the Owner, an Admin and Crew; v4.10.2 is merged in: one full run → the Admin's walk and the speed cap again → merge → tag `v4.10.3` | `docs/handoff/v75-protections.md` |
| Who may see a task, asked once | `task-rule-once` (with `small-repairs`) | one word of the rule's text, the same answers to everybody; the task list reads the same few pages for every role | the owner said yes and a second reader found it safe (23 Dec); any free slot: push (advisor approval) → PR run → merge; nothing to walk | `docs/handoff/task-rule-once.md` |
| **v7.5** security and privacy | `phase-v75b` (local) | re-fit on today's main; its samples are answered | after weak signal is merged | on the branch |
| **v4.17.0** the calm Settings | `calm-settings` (on `main` 8cdbc2f8, v4.16.0) | approved 23 Dec, for the Owner and the Admins; built: what is set now under each name, rows that open on a tap, who can't be reached first, the held-back emails moved here from Today; one migration (pgTAP 236, 237) | ready: its slot → push → PR run → walk | `docs/handoff/calm-settings.md` |
| **Month close keeps everything** (before 6 Jan) | `month-close-saves-reports` (local) | ready: a closed month keeps Month, Tasks by person and Client work, its own work only, with who moved since; both reviews fixed. With it, on its own commit (owner, 23 Dec): the 08:00 message as a notification only, no email. Two migrations | its slot (merge `main`, fresh migration dates) → walk (13 steps, 6 min) | `docs/handoff/month-close-saves-reports.md` (on the branch) |
| **v4.16.0** the calm Reports, with App speed | `calm-reports-alone` (on `main` after v4.15.1) | built, reviewed twice, walked by script as each role; nothing lost, counted from the running pages; no migration | the owner's walk | `docs/handoff/calm-reports.md` |
| Speed, counted by MaxOff itself | `app-speed-data` (on the calm Tasks, `fe82abcd`) | the phones tell MaxOff how fast its screens open, once, as the app is put away (timings only, no person, 30 days), for the App speed page of the calm Reports; one migration, only adds; nothing people see | the next free slot: push (advisor approval) → PR run → tag | `docs/handoff/app-speed-data.md` |
| Two Google apps (v5.5) | `phase-v55` | built: the Drive connection is renewed by the app that issued it; the studio's own app is optional, so nothing shows until its settings exist; migration 20261223021000, pgTAP 211, ADR-0020 | push (advisor approval) → PR run → staging proof on 23 Dec, one sitting: all of staging shares the connection | `docs/handoff/phase-v55.md` |
| Paste a Drive link (v5.5) | `phase-v55` again, after the two apps (local) | the server side is built and in review | after one Uploads place, with its screens | on the branch |

## Waiting on the owner (the advisor batches these into one message a day)
1. The tag `v4.10.1` on `086fa78e`.
2. The first three facts to make required ("Data-entry gaps" below).
3. v7.5: the staging Owner's authenticator (TOTP) is step 1 of the v7.5 walk.

## Owner decisions not yet built
- **22 Dec 2026:** the calm Today, Approvals, Tasks and Calendar, Uploads, the page inside a task, two-step sign-in, the Me page, the Soft look on the laptop only. All in `docs/decisions/kickoff-decisions.md`, block "22 Dec 2026".
- **Data-entry gaps** (17 Dec audit): hand-in on Done, an Admin review clock, a stage-tick card, repeat overdue notices, a not-started-by-11:00 line, late reason, client label: the owner picks the order.
