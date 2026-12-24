# phase-v71: every tap and every Back answers at once (handoff)

Branch from `phase-v70b`'s head 9d61b3fd (v7.0's first release), 23 Dec 2026, local until the advisor approves a push. Its scope is the
advisor's (23 Dec): "a re-read never holds up a tap or Back, never reloads the page when it fails, Back never stays on a loading picture;
then Approve and Review keep an early tap. Nothing else." No sample (nothing looks different), no migration.

**The owner said yes to both on 23 Dec 2026** (through the advisor): the decision record ADR-0022, one part of which comes near something
declined on 1 Dec, and keeping an early tap on Approve, under the advisor's six conditions. The second is a commit of its own, the last
one, so that it can come out by itself.

## What is in it
| Piece | Files |
|---|---|
| A re-read's answer comes first; only then does Next refresh, and is given it | `core/ui/navigation/reread.ts` (the rules), `router-refresh.ts` (in the place of `refresh` for every `useRouter()`), `nav-progress.tsx` (hands the answer over, tells of moves and actions) |
| A re-read nobody's own tap asked for lets the one on its way finish | `unasked()` at its callers: `refresh-on-return.ts`, `live-updates.tsx`; with `"here"`, dropped when that screen is left: the day screens' own changes in `live-updates.tsx`, `fresh-on-return.tsx`, `tasks-fresh-on-return.tsx`, `drive-status-refresh.tsx`, `hours-buttons.tsx` (`RefreshAt`), `handin-card.tsx` (`HandinDriveCheck`) |
| A pull that gets no answer says so; Billing's "Try again" waits for its own answer | `screen-fetches.ts` (`nextScreenFetch` tells how it ended), `pull-to-refresh.tsx`, `billing-retry.tsx` |
| "Try again" on an error screen keeps Next's own refresh | the two `error.tsx`, `asTheRouterDoes` |
| **The last commit, by itself:** a tap on Approve or Review made before its script has come is kept | `approval-group.tsx`, `approval-hold.ts` (the button's name: the item and its words), the head script (`pre-hydration.ts`, `holdTap`, `sameButton`), `tests/hold-tap.test.ts` (no other commit may) |
| Checks | `reread.test.ts`, `screen-fetches.test.ts`, `tests/next-reread.test.ts` (what it takes from inside Next), `e2e/reread.spec.ts`, `pull-to-refresh.spec.ts` "no answer" and "ends the spinner", `view-address.spec.ts` (a view's address no longer waits for a re-read) |

## What main and v7.0 do, shown on v7.0's build
| What | Before | Now |
|---|---|---|
| A link tapped while a re-read's answer is out | nothing until it is in | its outline after 0.12 s |
| Back in the same moment | the old screen until it is in | the screen after 0.02 s |
| The re-read gets no answer, or a server error | the whole page loads, the typed words are gone | nothing changes; asked again after 5, 15, 30, 60 s and when the signal is back |
| A re-read, from asked to drawn, on a good line; with 150 ms more (12 rounds) | 105 ms; 278 ms, one request | 59 ms; 207 ms, one request |
| A filter chosen, a client tapped as the answer lands, Back | on the loading picture for good: 19 of 30 on a laptop, 30 of 30 on a phone slowed six times | 0 of 60, 0 of 30 |

## What the independent reader found, and what holds each now
He put the real router and `NavProgress` on a bench without a browser (a clock, a line and a server made by hand) and ran thousands of
random orders of taps, backs, filters, saves and lost answers through it. Each was red before its cure, in the check named.

| What he found | Held by |
|---|---|
| A save whose answer broke off was counted as over twice: from then on no re-read was ever drawn | a save is over once its answer is read, once (`endOnCompletion`): `screen-fetches.test.ts`, `reread.spec` "a save whose answer broke off is over" |
| A comma in the address (`/forbidden?for=a,b`): read again without end | `addressOf`: `reread.test.ts`, `reread.spec` "a comma in its address" |
| A tapped screen that never came kept every re-read waiting | after 30 s Next's own refresh lets go of it: `reread.test.ts` "that got no answer for as long" |
| On a line where an answer takes 40 s, none was ever drawn | the 30 s count from its last sign: `reread.test.ts` "as long as it keeps coming" |
| A tap or a filter after a pull left its spinner turning for 15 s | `pull-to-refresh.spec` "ends the spinner" |
| Of two early taps the first won: Approve, then Review to look first, approved it | the last one counts: `pre-hydration.test.ts`, `pre-hydration.spec` "Approve and then Review" |
| **Found while curing those:** with two saves in a row, a re-read's older answer was drawn over the second save's; and a re-read asked for while a save was on its way was forgotten | `changed` and `answered`: `reread.test.ts` "an action that changes what is on screen" |

| **Found by a check that was red now and then** (`instant-skeleton.spec` "bar tab, task row, back"): a dropped re-read went out again as soon as the tapped screen's outline stood there, beside its own answer, and landing it emptied what a Back shows at once | it waits until that answer is in (`move`), and while Next asks by itself (`aside`); what the person asks for (Retry, a pull, a save) never waits for it: `reread.test.ts` "keeps the line until" and "does not come", `reread.spec` "the line to itself", `tap-feedback.spec` "Retry asks for it again" |

**An alert for the Owner every 5 seconds, on a server that takes 3 seconds, and the way Today → Tasks → a task → Back → More:** that check,
which allows each tap 0.3 s, was red in 6 of 10 runs on v7.0 and in none of 15 here.

The same 3,000 random orders on a good line, then 3,000 on a bad one, for v7.0 and for this branch: they end on old data 2 and 1 times;
10 and 3. They stay on a loading picture 28 and 3 times; 10 and 5. A whole page loads 48 and 2 times; 1,837 and 808, those that are
left on a bad line after the person's own taps found no answer. What is left is on main too (IDEAS, 23 Dec).

## An early Approve, the advisor's conditions and what holds each
| Condition | Held by |
|---|---|
| The tap belongs to that item, not to the place on screen | the name holds the group and the id: `approval-hold.test.ts`, `pre-hydration.test.ts` "an item that is gone" |
| Gone, decided or changed by then: dropped, nothing approved | the name holds the row's state and words: the same two, "a button that says something else by then" |
| One tap, one approval | `pre-hydration.test.ts` "two taps while it waits are one", `pre-hydration.spec` "two early taps on Approve are one approval" |
| The 6-second Undo is always shown | `pre-hydration.spec`, Today and Approvals. Its delayed send exists from the first draw (`useDelayedSends`, v4.10.2): else it could look approved and never be sent |
| Approve all, Reject and every other write stay outside | `tests/hold-tap.test.ts` |
| The last early tap is the one meant (the reader's point) | `pre-hydration.test.ts` "a later tap takes its place", `pre-hydration.spec` "Approve and then Review" |
| Never later than 2 s, by the clock | `pre-hydration.test.ts` "a phone that slept meanwhile approves nothing" |

An early leave's Approve has no Undo, so it is not kept.

## Worth knowing
- **The request is Next's own, sent by the app:** the whole tree from its root (`REREAD_HEADERS`), with the mark Next puts on such an
  address. Without the mark the server sends each request on to the right address, one trip more every time: found on the Worker's own
  runtime, where the redirect shows; `reread.spec` and `next-reread.test.ts` hold it.
- **`useRouter()` hands out copies** made while rendering, so the refresh is put in place as `router-refresh.ts` loads. An effect came
  too late.
- **A dropped request is cut off,** so that a weak line is the tapped screen's alone. On a plain Node server that logs "The destination
  stream closed early"; on the Worker's runtime 264 requests cut at eleven moments left nothing, in the log or in the error reports.
- **It looks twice before it disturbs anyone** (`waits`): something typed and not saved, an approval still inside its Undo, or
  "You're signed out". Its callers looked before they asked; an answer seconds later, or a request sent again minutes later, needs
  the same look (`reread.spec` "nothing is read again over what is being typed").
- **After an action** a re-read waits until the action's answer is read (`afterActions`): Next would hold it back behind it anyway. What
  counts is when each was asked for (`changedAt`), not which is drawn first: with a second save waiting in Next's queue, the refresh runs
  after that save's answer, and is not given the older one.
- **It is in every page's first load** (3.1 KB of `reread.ts`), and Calendar has little room left: 710.6 of its 712.0 KB here, and the calm
  Today's branch adds 1.2 (measured 23 Dec at 4d28fd17). `createReread` is a function, not a class, for that: its inner names shrink.
- **On an upgrade of Next:** `tests/next-reread.test.ts`, `reread.spec.ts`, `view-scroll.spec.ts`.

- **Older checks that changed because what they describe did:** `view-address.spec` (two: a view's address no longer waits for a
  re-read), `view-scroll.spec` ("two live refreshes that overlap", in both orders, is one now: the app never has two out at once),
  `dashboards.spec` ("never re-reads the screen it moved to" waits until the notice before it is drawn: cut off, its re-read follows to
  the next screen, for the bell's count), `instant-skeleton.spec` (four: the app's own copy of a task's outline is only needed when the router has nothing ready, which they
  now bring about; a re-read on its way no longer does it).

## Left as it is
- **While a save is on its way a tap on another screen waits for its answer,** on main too: React's transitions, not Next's re-read
  (IDEAS 23 Dec, measured). A release of its own.
- **After a save left at once by a tap,** Next still refreshes by itself, and the next tap waits for that one answer, as on main.
- An old tab after a deploy still loads the new version by itself when the app comes back (the owner's open question, IDEAS 22 Dec).
