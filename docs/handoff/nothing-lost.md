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
  the parts folded away are opened: two minutes on two processors. What stands behind every other button is the big comparison's.
- **Its lists hold on any day and at any hour.** Pages that open on this month are opened on last month (or the last seven
  weeks), with rows of every kind there: on the 1st this month says almost nothing. What still follows the month's turn or
  the night is told, not judged (`inMotion`). Tried with the stack's clock moved to ten days and hours, every weekday
  among them: the lists are the same.

## State (24 Dec 2026)
- `pnpm check` green on main `8cdbc2f8d`; the permanent test green after it; `scripts/page-inventory.sh` run from start to
  end on v4.10.3 against v4.11.0: the figure "My clients" had lost is found, the calendar button of Team today is not
  reported.
- Any merge of `main` that changes a screen: `pnpm db:reset && pnpm inventory`, look at the difference, commit it,
  `pnpm db:reset`.
- The line in CLAUDE.md's Definition of Done: the owner's yes of 24 Dec 2026 ("Yes to all three", point 3, through the advisor).
- **Goes in after the release line** (advisor, 24 Dec), before the Soft look: merge `main`, write the lists once more, then `pnpm check`.
- **Known fault:** the Uploads card's file and sender rows are not proved safe to press, so the big comparison lists them as
  not opened.
