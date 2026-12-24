# Handoff: nothing lost (branch `nothing-lost`)

**Owner, 23 Dec 2026:** "whatever content, tabs, button, features … after redesigning it should be visible in one or the
other way … don't remove anything explicitly without asking me." A test tool; **not one line of the app changes.**

## What it is
- **Part 1, the tool:** `scripts/page-inventory.sh <live> <new>` reads every page of two builds as the Owner, an Admin and
  the Crew at 1280 and 375 px, opens every menu, sheet and dialog that is safe to open, and writes one table: gone, moved,
  reworded. Runbook: `docs/runbooks/page-inventory.md`. Parts: `scripts/lib/page-inventory/`.
- **Part 2, the permanent test:** `e2e/z-nothing-lost.spec.ts` against `e2e/inventory/` (one readable file a role and
  width). Something gone fails unless `removed-with-approval.txt` names it with the date and the owner's words; anything
  new, moved or reworded only needs `pnpm inventory`.

## Decisions
- **A studio of its own.** The rows are a second organisation, so nothing else in the database shows. The history can't
  tell whose a service write is once there are two (`app.current_org_id()`), so the test is the last file of the last
  project (`working-hours-430`, shard 15) and reads both widths there. No workflow file changes.
- **Its week looks the same on any day:** the weekly day off is always three days ahead, the holiday two, the working
  hours began five hours ago.
- **Never presses what isn't proved** to change only the screen: the build's own source is followed call by call. Behind
  that a lock that passes on reads only.
- **It waits for the page's own work** (timers up to half a second, requests, scripts, steps back), never for a fixed time.
- **The permanent test is the small one.** Each page is loaded once and read at both widths, and only its ⋯ menus and
  the parts folded away are opened, all of them: two minutes on two processors. What stands behind every other button is
  the big comparison's.
- **Its lists hold on any day and at any hour.** Pages that open on this month are opened on last month (or the last seven
  weeks), with rows of every kind there: on the 1st this month says almost nothing. What still follows the month's turn or
  the night is told, not judged (`inMotion`).

## State (25 Dec 2026, night)
- On main `b0c56c0b4` (v4.26.0, the Soft look), its lists written there. **Goes in first on 25 Dec** (advisor), so every
  release after it is held by it. The next one, two-step sign-in as each person's own, takes `/settings/sign-in` out of
  `PAGES` and writes its own lists.
- **Mended that night**, found by the two-step session on the first heads:
  - Every part that is folded away is read, also inside another one. Before, four of a kind: 58 of the Owner's 129 Help
    topics stood in the lists. Every kind of ⋯ menu as well ("Copy invite link", "Reactivate").
    None is skipped for its name ("Save…", "Install…"); a unit test holds that every topic of Help is in the lists.
  - The rows hold at any hour: the Stay until was refused from 20:45, the shoot no longer ended after the working day from
    20:48, an upload that had stopped was not "Stuck" until 00:25.
  - A project's page is told, not judged, from seven days before the next month ("Start January", and what to carry over).
  - The build's own name is kept out ("Version <build>"), and the scheduled jobs are off while the test reads: every five
    minutes they send the Owner alerts, and the 20th, "A wedding", fell off the page.
  - Tried for the months ahead: a lone "May" or "Mar" is a month too, and a line about somebody that leaves one list is no
    longer taken for another line about them.
- **Tried** with the stack's clock moved to 27 days and hours: every month from January to December, every weekday, 25, 26
  and 31 December, 1 and 25 January, and 00:20, 20:50, 22:43 and 23:40. The last five Help topics came after that: four.
- **As CI runs it:** shard 15 from its sign-ins to its end, the jobs on, a pull request's build name, this test last: green.
  Two-step sign-in's own specs could not run there: a code needs the real clock, and the stack's was moved to daytime.
- **From 23:50 to midnight it does not hold:** today's deadlines pass one by one then. A run in CI takes 11 to 15
  minutes and none starts between 23:29 and 00:01 (`scripts/wait-for-ist-day.mjs`), so it is done before.
- `pnpm check` green on v4.26.0.
- `e2e/windows-at-once.spec.ts` on this branch: main's own red from the 25th of a month (the menu's "Start January"), mended
  by the smooth-motion session, taken in here because this branch is merged first.
- `e2e/lost-answer.spec.ts` likewise: the first run of #276 was red there alone, from the same date. On a phone the
  question about the next month pushes a line under two messages; the test now waits until they have gone.
- Every version of the release line was read with the whole comparison, laptop and phone: nothing gone without the owner's
  yes. Those readings opened six of Help's topics a section; from the source, none of its topics or links has gone since
  v4.10.3, and the six topics that became much shorter follow their redesigned screens.
- The line in CLAUDE.md's Definition of Done: the owner's yes of 24 Dec 2026 ("Yes to all three", point 3, through the advisor).
- Any merge of `main` that changes a screen: `pnpm db:reset && pnpm inventory`, look at the difference, commit it,
  `pnpm db:reset`.

## Not explained
- Once, 24 Dec, with the stack's clock moved to 9 Dec 09:30, the first group of pages ran over a test's 30 seconds, and
  nothing said on which page. Not again since: ten whole runs and eight of that group at the same time of the same day, and
  every other day tried. A stuck page now says its name and its step after 15 seconds: if it shows again, start there.

## Known faults
- The Uploads card's file and sender rows are not proved safe to press, so the big comparison lists them as not opened.
- The big comparison, the calendar's Week: of two days that look alike ("8 overdue", "2 overdue") either is opened, so their
  views can come as gone or new. By hand each opens its own day.
