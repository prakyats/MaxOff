# phase-v60: v6.0 Admin calendar (PR #154)

Branch `phase-v60`, PR #154. The calendar says, for every day, who is busy, who is on leave and who is free; New task asks the type first and shows who is free at that time. Release notes: `docs/RELEASE-NOTES.md` "v6.0: Admin calendar". Walk: `docs/handoff/v6.0-owner-walk-script.md`.

## State (10 Dec 2026)
- Resumed by the advisor on 10 Dec (local only; pushes go one at a time: parity → v4.5 → v3.14 → v5.0 → v5.5 → **v6.0** → v7.0 → v7.5).
- `main` fcd3003b (production v4.0.1) merged at 4be04b8f, local, **not pushed** (the remote is still bd8b8ed5).
- Conflicts resolved:
  - PROGRESS: main's file, then this branch's row.
  - PERMISSIONS: main's Reports row, v6.0's Calendar row.
  - RELEASE-NOTES: both sections.
  - Imports in `guide-shots.ts`, `task-requests.spec.ts` and `tasks.spec.ts`.
  - `guide-screenshots.ts`: main's `guideDay` end of day; v6.0's booking fixture kept.
- **Pictures:** `owner/calendar.webp` and `owner/new-task.webp` are main's. Guide pictures are paused until MaxOff is complete (owner, 7 Dec), so only the guide **text** follows v6.0; the walk script says so.
- **Renumbered after main:**
  - migration `20261118164807` → `20261210120000_v60_availability_bookings` (it re-creates only `member_availability`, which no later migration touches);
  - pgTAP `144` → `186_v60_availability_bookings` (**provisional**: v4.5 = 182, v3.14 = 183, v5.0 = 184/185). The final number is main's highest + 1 at the merge right before the push.
- `pnpm check` green after `pnpm db:reset`: 3253 unit, 8389 pgTAP (160 files), build, budget.

## Left to do (at v6.0's turn in the queue)
1. Merge the latest `main`; renumber pgTAP (and the migration timestamp if a later one landed); `pnpm db:reset` + `pnpm check`; the touched e2e (calendar, tasks, task-requests).
2. ONE push, which opens #154's `pull_request` run (no extra dispatch).
3. Speed gate (perf-probe, paired against main's preview, 10 samples, two-run rule):
   - `/calendar` and `/tasks` as Owner, Admin and Crew, plus a task;
   - no India check: Today, My Day and the shared layout are unchanged.
4. READY on #89, with the probe table and the walk script.
5. The Owner's phone walk (about 20 minutes; 23 yes / no choices).

## Owner questions (all in the walk script, items 36–58)
- 16 choices made while building: the calendar (Unit 9) and New task (Unit 12).
- Q1–Q7, answered by the advisor on autopilot, for the owner to confirm:
  - the phone's three calendar sizes;
  - a half day without morning / afternoon;
  - one list for a deadline-only task;
  - the "Events" / "Your events" headings;
  - the Crew keep the hour grid;
  - Edit uses the type-first form;
  - a booking shows both in the day's list and in Busy.

## Notes
- Crew see nothing new. The all-day rule reaches them only through whoever books them.
- Known reds on main, not v6.0's: logged in `docs/IDEAS.md` "Flaky on main".
