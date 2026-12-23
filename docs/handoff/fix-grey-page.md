# fix-grey-page: handoff

Branch `fix-grey-page`, on `main` a85e8f37 (the calm Approvals). One commit, no migration, nothing on the server: one more line in
`patches/next@16.3.5.patch` (both builds of Next). The owner's yes, 23 Dec 2026, 20:08: "Yes, correct it" (ADR-0018, second
amendment).

**Why:** tap a task on a weak signal, and its page can arrive and not be shown: the grey outline stays, and after 25 seconds the
list is back. A client or a person: the list stays, under "Still loading". The page was waiting for its own loading
screen's request, which alone was to bring its title.

## What changed
- **`createCacheNodeForSegment`** (Next's `ppr-navigations.js`): one head (title, viewport), settled by the prefetch or by the
  page's own answer, whichever comes first. Its two small costs are in the ADR.
- **Checks:** `tests/next-patch.test.ts` (the installed line, both builds) and `e2e/quick-tap.spec.ts` (seven more, at 1280, 375
  and 430: lost, late, failed, first, renamed on the way, gone, no access, two quick taps, Back and the same tap
  again).
- `pnpm-lock.yaml`: the patch's fingerprint only. ADR-0018, release notes, IDEAS ("Flaky on main").

## Proof
- **Red first:** six of the seven new browser checks are red on main c436fe15 at 1280, 375 and 430; the seventh is the usual order
  (the loading screen first), which main does right. With the line all seven are green at every width, also three at once and
  with a year of data. "A tapped task that is gone" (`instant-skeleton.spec.ts`), red in 4 to 9 of 60 before: 40 of 40 green.
- **Ordinary taps, both builds in turn on one machine** (database 150 ms away; the phone's processor slowed 4×): the same requests
  from the browser and the same reads on the server for /tasks → a task, /clients → a client and /today → a task. On a
  laptop the page is drawn after 407 and 411 ms (main, with the line), 395 and 404, 401 and 390; on a phone within the spread
  of its own rounds.
- **A tap the moment the row appears** is where the line works, and its cost is there too: the ADR has the numbers (0.3 s later at
  most, the loading picture sooner).
- **The wide round,** twelve spec files about moving between pages: 419 of 420. The one red, 302 ms against 300 in `instant-skeleton`
  (:786, 375 px), came while other tests ran beside it: 15 of 15 alone, with and without the line. The new checks also stand an
  alert every two seconds (126 of 126).
- **CI's first run was red in the new checks only** (run 51415967911, every width), and the cause was the check: CI's browser, Chrome
  153, reports most answers the page has read to their end as aborted, and Playwright's `response.finished()` never returns for
  those. Measured inside the page, main and the line, Chrome 153 and 159: 1,677 loading-screen answers, all read to the end, none
  cancelled, none left open. The checks now wait for the request's end under either name and ask for its 200.
- One independent reader, twice. The first form of the line was changed after the first look.

## For whoever upgrades Next
Make the patch again and run `e2e/quick-tap.spec.ts` with a fresh build: green without the line means it is fixed upstream. The
patch's header has the issue to file (its fourth).
