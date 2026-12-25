# every-tap-at-once: handoff (26 Dec 2026)

Branch `every-tap-at-once`, for **v4.33.0**, on `quick-first-moments` (v4.32.0). **Early taps only.** No migration, no permission, no new
read, no new words, no sample (nothing looks different). The guide is unchanged: it says nothing of a page's first second.

**Not in it:** how MaxOff reads a screen again (the other half of v7.1). That comes as its own later version, from the local branch
`v71-owed`; re-reads here are exactly v4.32.0's.

## What is in it
| What | Where | Held by |
|---|---|---|
| A tap on Approve, Review or a request's line made before the list works is kept, up to 2 s | `approval-group.tsx`, `approval-hold.ts` (the button's name: the item and its words), the head script (`pre-hydration.ts`, `holdTap`, `sameButton`) | `pre-hydration.test.ts`, `pre-hydration.spec` "an approval row tapped before its script has come" |
| Of two early taps the last one counts: two links, or a link and then Approve | `pre-hydration.ts` (`startNav`, `letLinkGo`, `dropTap`) | `pre-hydration.test.ts` |
| A ⋯ whose code comes between the tap and the look for its button | one name on the stand-in and on the real button (`menuStandIn`, `data-hold-tap`), five menus; the theme's two buttons on Me have a name each | `tests/hold-tap.test.ts`, `pre-hydration.spec` "the real button has come…" |
| A click on the bars in the 25 to 75 ms in which a page changes | `soft-motion.ts`, `keepMissed` | `soft-motion-missed-click.spec` |

## An early Approve: the conditions, and what holds each
The Owner said yes on 23 Dec 2026 (through the advisor), under these:
- One tap, one approval: "two early taps on Approve are one approval".
- Only the item as it was read: `approval-hold.test.ts`, and `pre-hydration.test.ts` (gone, decided or changed: nothing).
- Its Undo of 6 s runs where it can be seen: a phone that slept, or an app put away meanwhile, approves nothing (`ends when the app is
  put away`, the review of 25 Dec; `pre-hydration.spec` "put away before it works", red without it).
- Approve all, Reject, an early leave's Approve (no Undo) and every other write stay outside: `tests/hold-tap.test.ts`.

## Left
- What the review found in today's Approvals (an approval refused or lost is said nowhere once one has left the screen, and others) comes as
  `approvals-say-so`.
