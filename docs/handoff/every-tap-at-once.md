# every-tap-at-once: handoff (26 Dec 2026)

Branch `every-tap-at-once`, for **v4.33.0**, on `quick-first-moments` (v4.32.0). Since 26 Dec it carries "a name opens the person" too
(`name-opens-person.md`); this file is the early taps. No migration, no permission, no new
read, no new words, no sample (nothing looks different). The guide is unchanged: it says nothing of a page's first second.

**Not in it:** how MaxOff reads a screen again (the other half of v7.1). That comes as its own later version, from the local branch
`v71-owed`; re-reads here are exactly v4.32.0's.

## What is in it
| What | Where | Held by |
|---|---|---|
| A tap on Approve, Review or a request's line made before the list works is kept, up to 2 s (Today, Approvals, a person's Leave tab) | `approval-group.tsx`, `approval-hold.ts` (the button's name: the item and its words), the head script (`pre-hydration.ts`, `holdTap`, `sameButton`) | `pre-hydration.test.ts`, `pre-hydration.spec` "an approval row tapped before its script has come" |
| Of two early taps the last one counts: two links, or a link and then Approve | `pre-hydration.ts` (`startNav`, `letLinkGo`, `dropTap`) | `pre-hydration.test.ts` |
| A ⋯ whose code comes between the tap and the look for its button | one name on the stand-in and on the real button (`menuStandIn`, `data-hold-tap`), five menus; the theme's two buttons on Me have a name each | `tests/hold-tap.test.ts` (the theme's two names too), `pre-hydration.spec` "the real button has come…" |
| A click on the bars in the 25 to 75 ms in which a page changes | `soft-motion.ts`, `keepMissed` | `soft-motion-missed-click.spec` |
| The Calendar's chosen day, while the page is read again: an answer asked for before the tap threw it back (older than v4.30.0; CI run 51876323657, `calendar.spec` "the Owner's move shows…") | `calendar-screen.tsx` (`chosen`, `unwritten`: only while the address and the view are those it was chosen on) | `calendar.spec` "stays chosen when the older answer lands", "a link to another day of the month", at 1280, 375 and 430; "the next week, then a day's row", Crew's "Open day", at 1280 |
| A view's waiting address (a day, a filter, a task's tab) written while the next screen was on its way: it took the person back (older than v4.30.0). A commit of its own, on top | `view-address.ts` (`whenMoveOver`), `nav-progress.tsx` (`pushState`), `calendar-screen.tsx` (`go`) | `calendar.spec` "a task tapped next stays open" and "another month opened next stays", `view-address.spec` "then a task", `view-address.test.ts` |

## An early Approve: the conditions, and what holds each
The Owner said yes on 23 Dec 2026 (through the advisor), under these:
- One tap, one approval: "two early taps on Approve are one approval".
- Only the item as it was read: `approval-hold.test.ts`, and `pre-hydration.test.ts` (gone, decided or changed: nothing). One changed in the very
  instant the page takes over can still be approved, with its Undo (IDEAS, 26 Dec).
- Its Undo of 6 s runs where it can be seen: a phone that slept, or an app put away meanwhile, approves nothing (`ends when the app is
  put away`, the review of 25 Dec; `pre-hydration.spec` "put away before it works", red without it).
- Approve all, Reject, an early leave's Approve (no Undo) and every other write stay outside: `tests/hold-tap.test.ts`.

## The independent review of 18d2fe47 (26 Dec), mended
- The bell, then Approve: "Still loading · Retry" stood on the finished page (`nav-progress.tsx`, `check`; `pre-hydration.spec` "no line about a move").
- A request's line tapped early and again as its panel came: it opened and shut (`SAME_TAP_MS`; `pre-hydration.spec` "the panel stays").
- More, New task, Request leave and the calendar are kept exactly as before: the 2 s by the clock and the app put away end an Approve only.
- The phone's bell is not among the clicks made again: it is part of each page's title.

## Left
- What the review found in today's Approvals (an approval refused or lost is said nowhere once one has left the screen, and others) comes as
  `approvals-say-so`.
