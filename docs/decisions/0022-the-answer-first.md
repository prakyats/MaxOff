# ADR-0022: The app reads a screen again itself, and Next is given the whole answer

- **Status:** accepted by the owner, 23 Dec 2026, who was told that it comes near something they declined on 1 Dec 2026 (ADR-0018; below,
  "What was declined").
- **Date:** 2026-12-23 (v7.1)

## Context

MaxOff reads the open screen again when the app comes back after 30 seconds, when somebody else changes something, after a pull and
after a save: `router.refresh()`, from 45 places. Next 16 puts a new state in its router at once, whose shared parts are promises for
the answer, and works out every later move from that state. On a weak signal that had four effects, all on main (measured 23 Dec):

1. **A tapped link showed nothing, and Back kept the old screen,** until the answer was in.
2. **A re-read that got no answer loaded the whole page again,** or the offline page: the place and what was typed were gone. The
   owner's rule is that MaxOff never reloads by itself.
3. **One that broke off, or met a fault of the server's, put the error screen in the page's place.** Nobody had asked for it.
4. **Back could stay on the loading picture for good:** after a filter had written its address by hand (ADR-0018), a tap in the
   moment the answer landed dropped Next's second try, and the screen left behind was never filled (19 of 30 tries on a laptop, 30 of
   30 on a phone slowed six times).

## Decision

**The answer comes first.** The app asks for the screen itself, with the request Next would send (the whole tree, from its root), and
reads it to its last byte. Only then does Next refresh, and its own request is given that answer. Next is busy for milliseconds,
whatever the signal, and the server is asked once, as before.

- `core/ui/navigation/reread.ts` holds the rules; `router-refresh.ts` puts it in the place of `router.refresh()` for every caller;
  `nav-progress.tsx` hands over the answer and tells of moves and actions.
- **A move to another screen goes first.** The request is dropped, and the screen reached is read again once its own answer is in,
  unless only the screen that was left showed what had changed. There is never more than one request for a screen on the line.
- **No answer, half of one, a server error or a fault in it:** nothing changes on screen. It is asked for again after 5, 15, 30 and
  60 seconds, and as soon as the signal or the app is back. One that keeps coming is waited for, however slow the line; one without a
  sign for 30 seconds is given up.
- **After a change of the person's own, or a pull,** it asks at once, and an answer asked for before is never drawn.
- **A save's own answer draws the screen too.** A re-read asked for before that answer came in may be older than it, so it is never
  drawn over it; one asked for while the save was on its way is asked for again. A save whose answer breaks off is made up for by a
  re-read.
- **After somebody else's change or a return:** a re-read on its way is let finish and drawn, then the next one is sent.
- **Never over something being typed,** an approval that can still be undone, or "You're signed out". The return and the live changes
  look before they ask, as they always did; an answer that comes later, or a request that goes out again by itself, looks once more.
- **"Try again" on an error screen keeps Next's own way:** there is no screen to keep there.

## What was declined, and what is different now

On 1 Dec the owner declined three ways of holding re-reads back in the app, and a patch of Next was taken instead (ADR-0018):

- **B and C, hold re-reads back around view switches and open layers.** This holds none back: the request leaves in the same moment as
  before, whatever is open. Only Next's part of the work waits, until the whole answer is there.
- **E, never start a re-read while one is out, and run one more afterwards.** For somebody else's changes and a return this does just
  that. On 1 Dec it was looked at as a way round one fault (two overlapping re-reads loading the page), and the patch cured that without
  it. The reason now is another: on a weak signal each new change would otherwise throw away an answer half received, and on a busy
  morning none would ever arrive.
  - **What it costs:** when a second live change comes while a re-read is out, the screen shows the first answer, then the second one
    trip later. On a good line that is about a quarter of a second; on a line where an answer takes 5 seconds, the second change shows
    after up to 10 instead of 5. Before, both were asked for at once and the screen waited for the last of them, with every tap.
  - **A change of the person's own, and a pull, never wait:** they ask at once and drop what is out.

## Consequences

- The patch (ADR-0018) stays, unchanged. Its cases can still arise in the milliseconds in which Next draws the answer.
- **In three rare cases Next still asks by itself, and taps wait for that one answer, as before:** when it had another save to send
  first, whose answer is newer than the one in hand; when a tap left the screen before its save was answered (Next refreshes then of
  its own accord); and when a tapped screen has not come for 30 seconds.
- **Two inner functions of Next are used:** its router object (`app-router-instance`), because `useRouter()` hands every caller a copy
  made while it renders, and `invalidateBfCache` (`segment-cache/bfcache`), so that a screen seen a moment before a save is fetched
  anew. `tests/next-reread.test.ts` pins both, and the shape of the request with the mark on its address (without it the server sends
  each one on, a trip more), against the installed Next. On every upgrade: that test, `reread.spec.ts` and `view-scroll.spec.ts`.
- **A request that is dropped is cut off,** so that it does not share a weak line with the screen that was tapped. On the Worker's own
  runtime 264 of them, cut at eleven moments, left nothing in the error reports (measured 23 Dec).
- Not in it: an old tab after a deploy still loads the new version by itself on return (an open question to the owner, IDEAS 22 Dec).
