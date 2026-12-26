# fresh-after-error (26 Dec 2026)

On `every-tap-at-once` ea588550 (v4.33.0). A repair: after an outage the menu and Back bring the page as soon as MaxOff answers again.

- **What was wrong:** the router keeps a page that ended in an error (30 s for a tap, any age for Back).
- **What was built:** `src/app/(main)/(app)/error.tsx` (`useKeptErrorAskedAgain`), `fromEarlierVisit` in `history-freshness.ts`, one line in
  `nav-progress.tsx`. No change to the Next patch, no migration, no new read on an ordinary tap. ARCHITECTURE 10a.
- **What a person sees:** a plain "Loading" for the moment of the new request, then the page. Nothing else looks different; the guide says nothing
  of this and needs nothing.
- **Tests:** `e2e/kept-error.spec.ts` (tap, address, Back, an outage that goes on, no signal), `history-freshness.test.ts`.
- **For the walk:** nothing to see without an outage, so nothing to walk.

## The independent reading of 50df5cfe (26 Dec), all mended
- The database still down: the second tap took the menu away. Now the frame's own row is asked for first (`frameCanBeRead`).
- An address spelled another way than the router's (`?a=1,2`) was asked for without end: the attempt is noted where it is judged.
- A page that hangs: the error with Try again is back after 8 s. Back after 30 s read twice: `own-reread.ts` drops what has been read since.
- The same page under another query (Calendar with a day, then Calendar) kept the old error: the page lets go of it with the query.
