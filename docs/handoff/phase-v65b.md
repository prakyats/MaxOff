# phase-v65b: v6.5 Team view (handoff)

Branch from `origin/main` 5055dbe (v6.0 live), 20 Dec 2026. Local only until the advisor approves a
push; the sidebar release merges first, then merge `main` in, re-check, send the sha.

## Scope: the approved samples only (`design-v65-team` branch, `docs/design/`)
- **S1 Team today** (`v65-s1-team-today.html`, amended 20 Dec): Owner and Admin Today, right panel.
  Bookings only; counts Free now / Booked today / On leave; five lines then "Show all N"
  ("Show fewer"); "Calendar ›" in the header; no Book button; **no freelancers** (lines or counts);
  "Leave requested" its own amber line, counted in no tile; first names, full name on hover. This
  week and the Attendance card unchanged.
- **S2 Upcoming** (`v65-s2-upcoming-shoots.html`): Upcoming shoots and visits on Tasks for Admin and
  Crew only (today + 6 days; listed once; today's stay until done; no deadline on its rows); every
  role's event task rows say the event's day, time and place instead of "Due …" (Open tasks, Needs
  you, All tasks, My Day); All tasks "Deadline" → "When"; an empty client cell "—".
- **S3 People for Admins** (`v65-s3-people.html`): Today in words ("Shoot 2 – 4 pm · booked by
  you", "Free all day", "Free from 11 am", "On leave · back Wed 23", "Leave requested") and Next
  booked (whatever is next, however far ahead; a far bound only if speed needs it). Freelancers "—"
  (laptop) / left out (phone). The Owner's People unchanged.

## Rules
Expand-only migrations with fresh timestamps (the paused `phase-v65` ones are dated 25 Nov, older than
applied v6.0 ones: never reuse them); pgTAP per role; the empty-field rule; specs proof against
Sunday / Monday / time of day from day one (see the v6.0 audit, IDEAS 20 Dec).

## Units (re-fit from the paused `phase-v65`, whose paths are `src/app/(app)/…`)
1. DB: `member_next_booking` (no short horizon), the People glance read, `member_back_on` internal;
   pgTAP 191+.
2. Domain: `calendar/domain/team-today.ts`, `tasks/domain/upcoming.ts` (+ tests), new rules applied.
3. S1 card + Today skeleton. 4. S2 Tasks / All tasks / My Day + skeletons. 5. S3 People + skeleton.
6. e2e, guide, DATA-MODEL / PERMISSIONS / WORKFLOWS, release notes, walk script, IDEAS lines (S4
   attendance-sheet idea; instant-skeleton:635 mobile-lg 313 ms run 50581298189), PROGRESS row.

## Status
- [x] 1 · [x] 2 · [x] 3 · [x] 4 · [x] 5 · [x] 6 · [x] check · [x] e2e · [ ] self-compare · [ ] walk
- 20 Dec: compact booking and event times everywhere (owner): `core/time` `compactTime` / `timeRange`, B1 in DESIGN.md rule 7;
  deadlines, attendance, notifications, chat keep `formatTime`. `pnpm check` green (3689 unit, 9183 pgTAP, budgets).
  Touched e2e at desktop / mobile / mobile-lg green: team-today + people-glance 21, task-lists + tasks 84 (before the
  Show all fix), calendar + type-first 122. Upcoming specs now clean up their bookings (they leaked into calendar's Busy).
- Next: self-compare against `design-v65-team` S1/S2/S3 on a production build (1280, 375), the builder walk of
  `docs/handoff/v6.5-owner-walk-script.md`, then wait for the sidebar release, merge main, re-check, sha to the advisor.
