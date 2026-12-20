# phase-v60: v6.0 Admin calendar + New task, type first

## RE-FIT (19 Dec 2026, advisor brief): branch `phase-v60b`, local only
- Bundle `hold/phase-v60` (096a539f) restored and merged onto main 8d8b948 at ec83f7c; conflicts: PERMISSIONS (v6.0 Calendar row + main's Upload row), PROGRESS (main's file + the v6.0 row), RELEASE-NOTES (v6.0 on top), `guide-screenshots.ts` (main's upload cleanup + the BOOKING removal). `src/app/(app)` → `(main)/(app)` came through by rename detection.
- Renumbered: migration `20261219120000_v60_availability_bookings` (after main's 20261219042809; only `member_availability`), pgTAP `189_v60_availability_bookings`.
- `pnpm typecheck` green; migration applies on `pnpm db:start`.
- **First deliverable done:** `docs/design/v60-new-task-sample.html` on the docs-only branch `design-v60-new-task` (44d3193, from origin/main), real renders of before (main) and after (re-fit), laptop 1280 + phone 375, light + dark. Waiting for advisor push approval and owner approval.
- **Found while rendering (fix next):** laptop, deadline type: the form column stretches to the picker's height, leaving a gap above "Who's on it?".
- **19 Dec, later:** gap fixed (4ebe6f3); sample re-shot, pushed as design-v60-new-task @77d3fa8 (advisor-approved). **Owner approved the New task form** (recorded: kickoff-decisions, e37d6a3). `pnpm check` green on 4ebe6f3 (3634 unit, 9121 pgTAP); touched e2e green (212 passed, 0 failed); main 7e1ff16 merged (dee8720).
- **Calendar sample:** `docs/design/v60-calendar-sample.html` on design-v60-new-task @891a2b9 (local; push needs advisor approval). Admin, before/after, 1280 + 375, light + dark.
- **Owner's audit of the live app (19 Dec), all built:** 3d47501 + 561a579 (no "Everyone is available" while a request waits, "Leave requested" line; picker status beside each name, asked ≠ free, Busy only from bookings; title dot; laptop When row), 6bdf0d9 (popup ≤ 420 px, filters apply at once, one set of leave words, deliverable first on strips, due named in Week and the Crew timeline, hours open at work_start_time), c012111 (/tasks/[id] 831.4 → 771.2 KB: ⋯ and stage Move menus after the page; `ReorderMenuItems` → `core/ui/reorder/reorder-menu.tsx`). Calendar sample approved (artifact named by the advisor), date-only shoot stays busy all day (6d).
- main d8c0fa8 (v4.7.1) merged at 701ac60. Audit material is private: `prakyats/maxoff_data` `ux-audit-2026-12-19/` (never copy it into this repo).
- **19 Dec, ready for the push slot:** `pnpm check` green on f98f555 (3637 unit, 9121 pgTAP, budgets; /tasks/[id] 771 KB). Touched e2e (calendar, tasks, type-first-tasks, task-page, task-settings, task-requests, back-gesture; 1280/375/430): 350 passed, 1 red that was a spec regex (`[2-9]\d*` refused "Tasks · 11"), fixed in 870c1b4 and re-run green. a6be5a8: filters apply once the choice's select has backed out (`afterBackOut`); a fast-Escape quirk that main has too is in IDEAS.
- **Builder walk (CLAUDE.md "Release speed-up"), local production build, Playwright with real taps:** walk steps 1–19, 23–26, 28, 31–35 plus 5a/5b, Owner/Admin/Crew at 1280 and 375: **all passed** (8 of 8 tests). Steps 7, 20–22, 27, 29, 30 are covered by the specs (type-first-tasks Edit, calendar Day/Week, People) rather than the walk script.
- **19 Dec, after the screens comparison** (`prakyats/maxoff_data` `2026-12-19-v60-screens/`, approved sample vs built, one page per screen): the laptop Day Crew card wrapped "Leave requested" in its label column; `crew-sections.tsx` now reads On leave / Leave requested / Free inline in both looks (a bug fix, advisor 19 Dec). `pnpm check` green (after `pnpm db:reset`), calendar e2e green (one Crew-phone "Today" click timed out once, green on re-run).
- **19 Dec, slot open:** main 480b468 (v4.7.2) merged (IDEAS and RELEASE-NOTES: both sides kept, v6.0 above v4.7.2); the advisor's handin.spec fix (either visible row for "Leave out while uploading") and two IDEAS lines added. `pnpm check` green (3651 unit, 9140 pgTAP, budgets). Touched e2e green: calendar, back-gesture, tasks, task-page, task-requests, type-first-tasks, task-settings (desktop + mobile-lg), handin (working-hours, `--no-deps`). task-settings:558 hung twice on its final reload on a loaded run, then green clean on both projects. Note: naming files that belong to later projects (handin, task-settings) without `--project`/`--no-deps` runs every dependency project, i.e. the whole suite. Push only after the owner approves the four screen pages.
- **19 Dec, night (after the owner's walk of 3072fb2; push only after 06:00 IST on the advisor's approval, one head):** 6443c71 (reports-glance:495 race, test-only) plus the walk's 7 bugs, local: (1) a split full day (two approved halves) is leave: migration `20261219200000_v60_split_day_is_leave` (member_availability, pgTAP 190) and `joinHalves` in calendar/crew (unit `split-day.test.ts`); (2) month strips carry their whole words as `title`; (3) no Busy group when nobody is busy, the Week's cell "—" (sr-only "Nobody busy"); (4) Week busy lines: nbsp before each "·", times nowrap; (5) `besideCrew` drops every leave chip (Leave requested said once, in the list); (6) Who's on it? day-off note (`dayOffNote`, setup gains weeklyOffDays + holidays); (7) Filters red outline is main's design (ADR-0015 amendment): IDEAS only. Local side branch `phase-v60b-walk` (3c79f3f) holds e2e/walks/v60.walk.ts + the smoke fix, not for this head.
- **20 Dec (owner: freelancers never part of availability):** calendar page passes `buildCrew` the people without freelancers (every Crew list and count; events and the people filter keep them); `pickerList` puts freelancers in a last `freelancers` group, names only, no lines or chips (event and deadline lists). Workload-threshold warnings still count freelancers (a threshold, not an availability list).
- **20 Dec (owner's recheck of 74c237a):** Day row time by the row's own width (`@container`, column from 512 px), Week busy name+suffix+· kept whole, `REQUESTED_TONE` (attention amber) for every waiting request (chip, month bar dashed; the bar's narrow wordings keep "Requested"), `withType` carries the deadline's day to When, one "Weekly off" on the sheet (`dayOffSaidAbove`), ✓ on the phone month. Self-check on a production build at 1280, 1100, 1024 and 375 (scratchpad, local data).
- **20 Dec (morning):** pushed 9da0f56 → d587521 → 20f495d (PR #238; 20f495d full run green). Sunday-only test fixes (pgTAP 12, the weekly-off note, the agenda fixture, the empty Day) and the audit's Monday fix (21a2edf). **Owner decision "free once done":** a completed event books nobody again; new migration `20261220090000_v60_done_event_frees_day` (the applied 20261219200000 is not edited; its split-day leave is kept), crew.ts back to skipping completed, pgTAP 189 back.
- **19 Dec, late night (the Fable pass + the owner's screenshot; one head, push after 06:00 IST on approval):** 62a4971 every empty group left out (Free · Nobody, Who's on it?'s groups), Leave requested once as its amber chip (an Admin's chips for others' requests from member_availability), a day off says so instead of Everyone is available, Nothing on this day never beside a Crew that says something; 018be97 a completed event still books its day (crew.ts + member_availability in the 20261219200000 migration; pgTAP 189's assertion changed to the new rule, flagged to the advisor); e27ce69 Day event rows two lines, Week one event a line and busy as name · time, nobody free a dash; e191034 Task created toast after the dialog closes (pre-existing). The Crew "This week" card (dashboards, pre-existing, shared by /tasks, /my-day, /today and their skeleton traces) was NOT changed: reported as not small.
- Old next line: pnpm check → touched e2e → builder walk (Owner/Admin/Crew, 1280 + 375, local prod build) → ask the advisor for push approval; v6.0 queues after v4.7.2.
- Sample tooling (not committed): a Playwright script signing in, a local fixture (rename 7 seeded people, deactivate the rest, two bookings, leave; `org_settings.working_hours_on=false`). Rebuild it from the notes above if needed.
- Old next line: fix the gap → `pnpm db:reset` → `pnpm check` → touched e2e (calendar, tasks, task-requests, type-first-tasks at desktop/mobile/mobile-lg) → hold. Push only on the advisor's GO after fix-v471 merges.


Branch `phase-v60`, PR #154. The calendar says, for every day, who is busy, who is on leave and who is free; New task asks the type first and shows who is free at that time. Release notes: `docs/RELEASE-NOTES.md` "v6.0: Admin calendar". Walk: `docs/handoff/v6.0-owner-walk-script.md`.

## PAUSED (11 Dec 2026, owner decision via the advisor)
- **Head:** `3f9a4567` before this note; this note is the next local commit. **Nothing pushed:** the remote `phase-v60` is still `bd8b8ed5`. A push fires Preview and can apply migrations to staging, so don't push until the advisor resumes v6.0.
- **Built and green locally:**
  - main fcd3003b merged (4be04b8f);
  - renumbered: migration `20261210120000_v60_availability_bookings`, pgTAP `186` (provisional);
  - the owner's 25 answers applied: all as recommended, and #18 built (3f9a4567: "Ravi clashes with Shoot …");
  - `pnpm check` green (3253 unit, 8389 pgTAP);
  - touched e2e green at 1280/375/430 (calendar, tasks, task-requests, type-first-tasks).
- **Exact next steps on resume:**
  1. `git fetch origin main && git merge origin/main`. On a PROGRESS conflict, take main's file and re-apply the v6.0 row.
  2. pgTAP: rename `supabase/tests/186_v60_availability_bookings.test.sql` to main's highest number + 1.
  3. Migration: if main has a migration later than `20261210120000`, `git mv` it to a timestamp after that one (it re-creates only `member_availability`; check no later migration touches that function).
  4. `pnpm db:reset` → `pnpm db:types` → `pnpm check`.
  5. Touched e2e: calendar, tasks, task-requests, type-first-tasks at desktop/mobile/mobile-lg. Sign in first: `e2e/auth.setup.ts --project=setup --no-deps`, then the specs with `--no-deps`.
  6. Report to the advisor; push only on their GO (one push = #154's full run); then the probe (touched routes, Owner/Admin/Crew), READY, and the owner's walk on this preview.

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
5. The Owner's walk on this branch's preview (in Chrome, per the advisor). The 25 choices are answered (below).

## Owner questions: 25 yes / no (ANSWERED 10 Dec 2026)
**The owner's answer: "v6.0 all as recommended."** Yes on 1–17 and 19–25; #18 changed. The change is built locally: the warning, its unit and e2e tests, both guide texts, the release notes and walk 51b. Also recorded in `docs/handoff/v2.1-plan.md` §7. Where a choice depends on how today's staging pages look, pick what fits the current app best.

The list as asked (numbers are the walk script's):

**The calendar**
1. (36) The day's button reads "New task on Sat 14 Nov", with the month. **Recommend: yes.**
2. (37) The Week names who booked in full: "booked by Owner", not just "Owner". **Recommend: yes.**
3. (38) An empty On leave or Free list reads "Nobody" in a day and "·" in the Week. **Recommend: yes.**
4. (39) An event's row names its client before the people. **Recommend: yes.**
5. (40) Free lists every name; there's no "and 12 more". **Recommend: yes** (the team is small).
6. (41) On a phone, an event's time and people sit under its title. **Recommend: yes.**
7. (42) The headings say "Crew · Sat 14" and "Crew busy", though the lists also include Admins and freelancers. **Recommend: yes.**
8. (43) Someone on leave shows in the Week's On leave column and the Day's Crew card, not as a chip in the day. **Recommend: yes** (leave is said once).

**New task**
9. (44) In the phone's "Who's on it?" sheet, Done is an outlined button, not solid: it saves nothing, so Create task stays the one solid button. **Recommend: yes.**
10. (45) On a laptop the form and the people list are two equal columns, and each person takes two lines (name, then their status), so full names fit. **Recommend: yes.**
11. (46) Each person shows their job title (or "Freelancer · with ‹coordinator›") and no photo. **Recommend: yes.**
12. (47) On a laptop the form's buttons stay pinned at the bottom. **Recommend: yes.**
13. (48) Before a type is chosen, Title is greyed out but still readable. **Recommend: yes.**
14. (49) On a phone the "Who's on it?" sheet keeps one height, so it doesn't jump while you search. **Recommend: yes.**
15. (50) On a small phone, a long type's hint wraps under its name. **Recommend: yes.**
16. (51) The guide's sample booking exists only for its pictures; no extra task appears anywhere else. **Recommend: yes.**
17. (51a) You're never listed as Free in "Who's on it?". With a clashing booking you're under Busy then; otherwise you're in a small "Owner" group, still choosable. **Recommend: yes** (the Owner isn't part of the Crew's availability).
18. (51b) The clash warning reads "Ravi: Clashes: Shoot 2:00 pm – 4:00 pm · booked by Asha" (two colons). **Recommend: change** to "Ravi clashes with Shoot 2:00 pm – 4:00 pm · booked by Asha". It reads more plainly, and it's a one-line wording change.

**Answered by the advisor provisionally, for you to confirm**
19. (Q1) On a phone the calendar keeps its three sizes (week, small month, full month) instead of Day / Week / Month tabs. **Recommend: yes.**
20. (Q2) A half day has no morning or afternoon: "Who's on it?" says "Half day that day" and lists the person as free. **Recommend: yes** (leave doesn't record which half).
21. (Q3) For a task with only a deadline, "Who's on it?" is one list with each person's day ("2 tasks already due", "Nothing that day"), not Free / Busy groups. **Recommend: yes.**
22. (Q4) Your headings say "Events" and "Tasks · n"; an Admin's say "Your events" and "Your tasks · n". **Recommend: yes.**
23. (Q5) The Crew keep today's laptop Day and Week with the hour grid; only you and the Admins get the new Day and Week. **Recommend: yes** (the Crew see only their own work).
24. (Q6) Edit task uses the same type-first form as New task. **Recommend: yes.**
25. (Q7) A booking you or an Admin made shows both in the day's own list and in Busy. **Recommend: yes.**

## Notes
- Crew see nothing new. The all-day rule reaches them only through whoever books them.
- Known reds on main, not v6.0's: logged in `docs/IDEAS.md` "Flaky on main".
