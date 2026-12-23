# calm-reports: handoff

v4.16.0, branch `calm-reports-alone`, on `main` after v4.15.1 and before One Uploads place (`calm-reports` was the same release on top of Uploads, used for its walk alone). It needs #253 (`app-speed-data`): that release brings the table, this one the page. **No migration.** Approved by the owner on 23 December 2026, 19:50: every pick the new way.

## What changed, and where
| Page | Change | Code |
|---|---|---|
| Reports, a phone | Tasks, Team and Money: two quiet lines for the pair of boxes; "App speed" in More reports | `core/ui/composites/{fact-line,landing-card}.tsx`, `tasks-card`, `team-card`, `money-card-parts` |
| The buttons above a report | one row; the pager stands before the choice on a phone | `period-controls`, `client-work-view` (`CLIENT_WORK_CONTROLS`) |
| Client work, both views | one line for the four boxes; a client's key number once on a phone | `by-admin` (`TeamStrip`), `by-client` |
| Where work is stuck | four cards behind a line each, native `<details>`: no history, live before the page is | `card-fold`, `stuck` (`StageFolds`) |
| Tasks by person | a line a person where the block is under 48 rem (a container query); "All numbers" (`?all=1`, a `ViewLink`, keeps period and order); the late charts behind a line under the list | `tasks-by-person`, `late-tasks`, `pending-numbers` |
| Month | the team card's four boxes in one line | `month-summary` |
| An Admin's Reports | two names and "nothing to compare with yet" | `admin-report.tsx` |
| App speed | new, `reports.all` | `app-speed*.tsx`, `domain/app-speed.ts`, `reports/speed/` |

## Live faults mended
1. "Nothing handed in" and "No tasks noted" under a real figure (an Admin's Reports).
2. The people's names 0 px wide at 820 px: the table begins where the list itself has 48 rem (a window from about 1,000 px, 880 with the sidebar folded), the lines go up to it.
3. The landing moved 20 px as it loaded: "employees, by primary owner" always has a line of its own on a phone, and Most open keeps the place of two lines on a phone and on a small laptop (both names whole, as before).
4. Counts over each other at 200 % text: one column where two do not fit (`ADMIN_COUNTS`, `COMPACT_COUNTS`).
5. "See all 0" with only a freelancer late (`seeAllWords`).
6. "Achieved ₹0 → ₹0" for a deliverable without an amount (`figuresOf`): "Not priced".

## Kept different from the approved pictures, and why
- **Reports, a phone:** "6 completed late this month / employees, by primary owner" takes two lines (fault 3).
- **App speed, a laptop:** the name column is wider (11 rem, not 8), for "Unfinished deliverables".
- **App speed:** a screen, and a day in its chart, shows from 20 openings (the owner's "never whose phone"); a day with fewer keeps its place, empty.
- **Where the list has no room for the table** Tasks by person is the phone's (fault 2).
- **The buttons on a phone:** a longer name ("November 2026", a week's date) sends Week · Month · Custom under it, as wide as the page; the arrows never move.
- **Most open, a phone:** 20 px taller than drawn, so that two full names have room (owner, 20 Dec: full names in Reports).

- **Words the pictures do not show** (cases they have no example of): the App speed panel with one timed day names it ("316 ms today", owner walk 24 Dec: it read as the first day's); App speed right after a release ("All screens together are slow", while no single screen has 20 openings on it); Waiting by age with three or more ages ("9 up to 3 days · 8 over 3 days"); Slowest steps with steps done but none slow three times ("none slow 3 or more times").
- **Known, left:** the table keeps 30 days, so a release older than that, after a day without a timing, can show its first kept day as its date.

## Reads and speed
App speed has one read of its own; no other page's reads change. Local pair, the Owner, beside `main` (+150 ms a database call): Reports, Client work, Stuck, Tasks by person and Month within 17 ms of `main`, no slower. The pull request declares three reads, because `main` has no such page: `app_speed`, `session_bundle`, `session_early`.

## Nothing lost
Every link, button, number, line and picture of the live report pages was listed from the running app (the Owner and an Admin, laptop and phone, every view, an open and a closed month: over 7,700 things) and found on the new pages: in the same place, or where the approved change puts it. None is gone.

## Checks (23 December, local)
- **The whole check, with the releases before it joined:** typecheck, lint, formatting, 4,555 unit tests, 9,922 database tests on a fresh database, build, size budgets: green.
- **The builder's walk** (`e2e/walks/calm-reports.walk.ts`) as the Owner, an Admin and the Crew, at 1280 and 375 px: every step. It found the buttons on two rows at 375 px (the approved pictures are 390 px wide); mended down to 360 px, with a test.
- **Two independent reviews.** The first: two must-fix (counts in one column at 360 px, "1 late starts") and seven small ones. The second: 21 small ones (whole names under Most open, the table by its own width, the arrows' place, "Week" off the left edge at 200 % text, outlines that moved). All fixed but the date named under "Known, left".
- **Month on a laptop** (found by the v7.5 builder): with nothing to pay, By person moved up 35 px as the page loaded, because the Team card is lower than the Expenses card since its boxes are one line. Expenses keeps the whole card's place now, to pay or not.
- `PendingTeamStrip` is a file of its own on purpose: from the module's index it put 41 KB on a client's Projects page.

## For whoever comes after
- `FactLine`, `CardFold` and `LANDING_LINE` are shared shapes; `LANDING_CELLS` is a laptop's now.
- A new shared screen needs a name in `SCREEN_NAMES` (`tests/app-speed.test.ts` asks).
