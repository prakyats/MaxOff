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
- [x] 1 · [x] 2 · [x] 3 · [x] 4 · [x] 5 · [x] 6 · [x] check · [x] e2e · [x] self-compare · [x] walk
- 20 Dec (owner, via the advisor): **first names** in compact people lists: `core/lib/short-name` `nameShortener`
  (the last initial only on a clash, the full name if even that clashes) in Team today, the Upcoming rows and People's
  Today / Next booked; the calendar adopts it in the space pass, not now. **Compact times everywhere**: `formatTime`
  (= `compactTime`), `formatWallTime`, `formatDateTime`, `clockWords`, and Postgres `app.ist_time` / `app.wall_time`
  (migration `v65_compact_db_times`); time inputs keep `HH:mm`, the master export keeps `6:00 pm` (`formatTimeFull`).
- Checks: `pnpm check` green (3696 unit, pgTAP 171 / 9183, build, budgets). Touched e2e green: team-today,
  people-glance, task-lists, tasks, dashboards, exports, working-day, calendar, type-first-tasks, task-requests,
  revenue-daily; working-hours / -375 / -430 serially (`--no-deps`; a filter that includes working-hours.spec pulls in
  the whole suite through `owner-bulk`). Load-only reds that pass alone: calendar:678 (mobile), loading-screens
  /reports/end-of-day (mobile). phone-inp fails on this machine for `main` too (same-machine A/B, 7 vs 8 failures):
  not this branch. Storage specs need MinIO (`pnpm storage:start`).
- Builder walk (local production build, fictional data, Owner / Admin / Crew at 1280 and 375): 46/46 checks pass;
  self-compare matches S1/S2/S3. Open question to the owner: Team today's laptop line cuts a long type name
  ("Shoot / Site Visit 2 – 4 pm · booked …"); one line as S1, or wrap a booked line to two.
- 20 Dec, after the sidebar merged (main 877612e): merged main in; PR #241 opened.
  - Preview's staging migrations first failed: staging held the paused phase-v65's functions. Fixed add-only
    (the same signatures with create or replace; `days` default null = no horizon), proven over that state and fresh.
  - The first full runs found Today too wide at 200 % text (Team today's count tiles and long names) and the
    Owner's /today +175 ms (Team today's read started after the page's): tiles reflow, names wrap within 60 %,
    and Today starts `readTeamAvailability` beside its own reads (local A/B 585 → 404 ms).
  - Head 16fbc40: full CI run 50619253075 green, speed gate PASS (Owner /today +26 ms). Builder walks on the
    preview (`e2e/walks/v65.walk.ts`): owner 50619850825, admin 50619858818, staff 50619866263, all green.
- Next: the owner's phone walk on the preview, then the advisor's merge and the Owner's tag.
