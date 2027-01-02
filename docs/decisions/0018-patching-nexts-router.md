# ADR-0018: Patching Next's router (the tree-mismatch retry after a view switch)

- **Status:** accepted
- **Date:** 2026-12-01. This records decisions already made: the owner's option (b) of 3 Nov 2026
  (v1.9), and options A and A2 of 1 Dec 2026 (v3.1.1; the owner approved A with "needs an ADR
  note", and the advisor approved A2 within that scope the same day).
- **Amended:** 2026-12-22, "a missing prefetch is not an empty page", and 2026-12-23, "a page that has come
  is not held back by its prefetch" (the owner, each time: "Yes, correct it"); and 2026-12-28, "an empty page
  is never handed out again" (the owner: "Yes to both", then "Yes, add the second"). All at the end.

## Context

A view control (the task page's views, a list's filters) switches in client state and writes its
address by hand (`replaceViewAddress()`, `core/ui/navigation/view-address.ts`; ARCHITECTURE §14.2 d).
A view switch must fetch nothing and must work offline (an owner condition). Next 16.3.5 keeps the
route tree it saved for the **old** query under the new address, so the router's page segment
stays keyed `__PAGE__` while the server answers `__PAGE__?{"tab":…}`. Any later refresh of that
screen (a live update, a return to the app, pull to refresh, an action that revalidates) then sees
a **tree mismatch**. Next handles a mismatch by retrying once from the tree the server sent (a
seeded retry, `ACTION_SERVER_PATCH`). Three problems followed from that:

1. **The jump to the top (v1.9).** The retry hard-coded `ScrollBehavior.Default`, so a scrolled
   page jumped to its top after a refresh, although a refresh asks for no scroll.
2. **A full page load when a layer closes (v3.1.1, A).** If the router's tree changes before the
   retry runs, Next drops the retry and runs a plain refresh of the stale tree instead
   (`server-patch-reducer.js`: `previousTree !== state.tree` → `refreshReducer`). That refresh
   mismatches again, and two mismatches in a row (`previousNavigationDidMismatch`) become a hard
   (MPA) navigation: a full page load. A back closing a sheet (a history restore) during a live
   refresh did exactly this (CI flake `task-page.spec.ts:1103`).
3. **A full page load when two live refreshes overlap (v3.1.1, A2).** A second refresh committing
   its tree drops the first refresh's retry in the same way. This is CI's shared Owner, and anyone
   who gets two notifications close together after a view switch.

## Options considered

- **D, keep Next's tree key in step with the view write:** rejected. Every variant made each view
  switch fetch, which breaks "a view switch fetches nothing and works offline".
- **B and C, hold refreshes in the app** around view switches and layers: declined by the owner.
- **E, coalesce refreshes in the app** (`LiveUpdates` never starts one while one is out): declined,
  as an app-level hold like B and C.
- **Patch Next (chosen):** a few lines in the router where the problem is. No new fetch, no
  history write. The upstream guard against a retry loop is kept.

## Decision

MaxOff carries `patches/next@16.3.5.patch` (pnpm `patchedDependencies`). It makes the same edits in
`dist/client` and `dist/esm/client`; its header lists them line by line:

- **(b), 3 Nov:** the mismatched navigation's scroll intent is carried onto its retry
  (`navigation.js` → `ppr-navigations.js` → `server-patch-reducer.js`). A refresh and
  `scroll={false}` stay NoScroll; everything else scrolls as before.
- **A, 1 Dec:** a history restore notes the tree it commits (`restore-reducer.js` →
  `noteRestoredTree`). When a retry is dropped and the newer tree is that restore's, the earlier
  mismatch is forgotten, then the plain refresh runs as upstream. That refresh is the first try on
  the restored tree. Only a person going back makes a restore, so this cannot loop by itself.
- **A2, 1 Dec:** a refresh notes the tree it commits (`refresh-reducer.js` → `noteRefreshedTree`).
  When a retry is dropped and the newer tree is that refresh's, the earlier mismatch is forgotten
  and the dropped retry is **let go: no replacement refresh**. The newer refresh fetches everything
  again (`RefreshAll`) and, if it mismatches, retries from the server's tree itself.
  - **Its bound is structural:** letting go spawns nothing, so it can't start a loop.
  - **A counter didn't work.** The first A2, "forgive once per mismatch chain, then refresh",
    failed: two overlapping chains share Next's one flag, each replacement refresh dropped the
    other's retry, and the third mismatch went hard.
- **Everything else follows upstream:**
  - a retry dropped by a navigation elsewhere is replaced by a refresh, and its mismatch counts;
  - two mismatches in a row with nothing dropped between still fall back to a hard navigation.

## Consequences

- **The guards:**
  - **`tests/next-patch.test.ts`** (unit, part of `pnpm check`), against the installed Next in both
    builds:
    - every patched hook is in place;
    - the upstream two-in-a-row lines are untouched;
    - the patch's own helpers, run against the mismatch flag, give A, A2, "A2 can't loop", a
      restore and a refresh in one chain, and the upstream cases (a genuine repeated mismatch
      with no newer refresh still hard-navigates).

    A reinstall without the patch, or an upgrade that moves the code, fails it.
  - **`e2e/view-scroll.spec.ts`:**
    - the scroll cases for (b);
    - "…while a layer closes" for A (red 6/6 before);
    - "…two live refreshes that overlap", in both answer orders, for A2 (red 4/4 without it).
      It also checks that the screen ends on the newer refresh's data, never the stale one.
- **On every Next upgrade:** pnpm refuses to install while the patch names a version that isn't
  installed. Then:
  1. Drop the entry in `pnpm-workspace.yaml` and upgrade.
  2. Run `tests/next-patch.test.ts` and `e2e/view-scroll.spec.ts` (desktop, mobile, mobile-lg)
     with a fresh build.
  3. Green without the patch means it's fixed upstream: delete the file and this ADR's patch
     (leave the ADR as history). Red means re-make it with `pnpm patch next@<version>` (16.4
     moved the router to `app-router-state.js` / `render-tree.js`; see
     `docs/handoff/next-16.4-upgrade.md`) and update the contract test.
- **Upstream:** the header holds the text of two issues to file at github.com/vercel/next.js:
  the retry ignores a refresh's NoScroll, and a dropped seeded retry counts as a second mismatch.
  No session files them; the owner or the advisor does.
- **The cost:** MaxOff owns a few lines of Next's router until upstream fixes them, and each
  upgrade takes the re-check above. In exchange the app keeps no holds on refreshes, and a view
  switch stays a fetch-free state change.

## Amendment (2026-12-22): a missing prefetch is not an empty page

**Decided by the owner**, 22 Dec 2026, through the advisor. Asked "May we correct that one line in the
framework, so a quick tap never shows a blank page?", the owner answered: "Yes, correct it". That one
line is the whole change; nothing else in the patch moves.

**What people saw.** Open a screen and tap a link straight away: the address changes and everything
under the shell is empty, with no loading screen and no back control, until the page's data comes. It
was found as the open failure of the held-press fix (`e2e/held-press.spec.ts` could not find the back
control), and it is on `main` at every width.

**Why.**
- As a screen opens, Next prefetches its links' loading screens. That answer stops at the first
  `loading.tsx`, so it holds no page.
- A tap that comes while the answer is still on its way takes it as the page's first content
  (`createCacheNodeForSegment`, `EntryStatus.Pending`). It resolves to `null` for the page.
- Upstream means `null` to say "missing, keep waiting" (`InnerLayoutRouter` suspends on it), but it checks
  only its own deferred promises and a literal `null`. This promise's `null` is drawn: an empty page.
- It happens both when the router already knows the route and when the tap's own answer teaches it.
- 16.5.3 has the same code (`render-tree.js`), so an upgrade doesn't fix it.

**How often.** With the answer landing 0, 30 and 60 ms after the tap's own request, on a processor slowed
6×: 36 of 48 taps were empty before, 0 of 48 after. The page's data was on screen as fast as before.

**Options.**
- **Hold the tap in the app until the prefetch is in:** rejected. It makes a tap wait on the network,
  and the app can't see the router's prefetches from outside.
- **Prefetch later, or not at all:** rejected. The kept loading screens are what makes a tap instant
  (ADR-0014).
- **One line in the patch (chosen):** a segment missing from the answer never resolves, so React keeps the
  loading screen and takes the real page the moment it is there. That is what upstream does when
  nothing was prefetched. No fetch is added and nothing can loop. The head's own prefetch (title,
  viewport) is left as upstream, because it would hold the whole page back (its own line came the next
  day, below).

**The guards.** `tests/next-patch.test.ts` runs the installed line in both builds, with the page there, left
out and empty; it fails by name if Next's file moves or changes. `e2e/quick-tap.spec.ts` forces both orders at
1280, 375 and 430: the loading screen shows, the page fills in, and Back during the wait works. On every Next
upgrade, run it beside `e2e/view-scroll.spec.ts`; the patch's header has the upstream issue to file.

## Amendment (2026-12-23): a page that has come is not held back by its prefetch

**Decided by the owner**, 23 Dec 2026, through the advisor. Asked "May we correct one more line in the
framework, so that a page that has already arrived is never held back by its loading picture?", the owner
answered: "Yes, correct it". That one line is the whole change; nothing else in the patch moves.

**What people saw.** On a weak signal, tap a task, a client or a person: its page arrives and is not shown. A task
keeps its grey outline, and after 25 seconds the list is back with no word. A client or a person keeps the list,
with "Still loading" for as long as one waits. It was found as an unsteady test (`instant-skeleton.spec.ts`, "a
tapped task that is gone"), and it is live at every width.

**Why.**
- The router knows the shape of a task's page from another task's, and after a `router.refresh()` of every page
  it had already seen. For a row that has just come into view it then sends one request, which brings the
  loading screen and the page's head (title, viewport).
- Next marks that head complete while it is still on its way. A tap in that moment takes it as the page's only
  head (`createCacheNodeForSegment`, `EntryStatus.Pending`) and leaves out the one the page's own answer brings.
- The head is drawn above every loading screen, so nothing at all is drawn before it is there. A request that
  is slow or lost holds back a page that has long arrived; one that fails leaves it without its title.

**How often.** Left to luck, 4 of 60 on `main`, and 8 and 9 of 60 on the two weak signal branches. With that one
request held on purpose, every time: a task, a client, a person who may not be seen any more, a second quick tap.

**Options.**
- **End that request in the app once the page is there:** rejected. It also carries what other rows and the list
  itself wait for, and they missed it for ten seconds.
- **Never use a head that is still on its way:** rejected. The loading screen would come with no title and no
  viewport at all until the page is there.
- **The prefetched head first, then the page's own in its place:** built first, and rejected after the independent
  reader's proof. The exchange mounts the title's Suspense boundary again, and React then holds the page's
  content back for up to 300 ms.
- **One line in the patch (chosen):** one head, settled by the prefetch or by the page's own answer, whichever comes
  first, and it stays. No fetch is added, none is ended, there is no timer, and nothing can loop.

**What it does not change.** A loading screen that had arrived before the tap (the ordinary case) is used as before.
So is a title: one that was fetched ahead stays, even if the record was renamed since (a task's page sets its own).

**What it costs, knowingly.**
- A tap within about a tenth of a second of the row coming into view: the page's own answer can begin before its
  loading screen's request is in. The loading screen then shows sooner and the content can come later, 0.3 s at
  most (React's 300 ms rule again, now after the page's own title). Measured with nothing held, the database
  150 ms away: a client's project 604 before and 740 ms with the line, a client 495 and 736, a task 463 and 412.
  Tapped 150 ms after the request left: 597 and 606, 478 and 473, 415 and 419. The advisor took this on 23 Dec
  2026: a moment, against a page that never appears.
- When the page comes before its loading screen and nothing else on the way to it is there yet, the nearest loading
  screen above it can show for a moment. Until now nothing was shown at all.

**The guards.** `tests/next-patch.test.ts` runs the installed line in both builds: the page first, the prefetch first or
failed, a head already at hand, and a page that is not asked for. `e2e/quick-tap.spec.ts` holds that one request at 1280, 375
and 430 (lost, late, failed, first, renamed on the way, gone, no access, two quick taps, Back and the same tap
again). On every Next upgrade it runs with the rest; the patch's header has the upstream issue to file.

## Amendment (2026-12-28): an empty page is never handed out again

**Decided by the owner**, 28 Dec 2026, through the advisor. Asked "The router line: may I add it to repair the grey
page?" (with Calendar's question, IDEAS), the owner answered: "Yes to both". The line alone could make a page jump to
its top and throw a quickly tapped day back, so the owner was asked "May I add the second small change to the page
router for v5.0.2?", and answered: "Yes, add the second". (v5.0.2 then; it goes out as v5.1.2.)

**What people saw.** Choose another day in Calendar on a phone, a filter in a list, or Details on a task. Something
changes (a live update), or one comes back to MaxOff after half a minute. Then a tap on Calendar in the bar does
nothing for half a minute, and from another page Calendar is the grey outline for good. The same after a save on another
page, Back to the chosen view, and its plain link. Live since the views change without the server.

**Why.**
- A view control writes its address by hand, and Next goes on filing the page under the one before.
- A read of the page then asks for the written address. Its answer carries another page key, so Next takes it for
  another page: it leaves the page it asked for without content (`abortPendingCacheNode`) and tries again from the
  answer it has.
- That empty page stays in the router's memory (`bfcache`) for 30 s, filed under the plain address. The next tap
  there is given it, asks for nothing, and waits for what never comes.

**Options.**
- **Read once more in the app after such a read:** built twice (`plain-address-debt`, local), and rejected after two
  readings. It cost a second read each time. Between the first and the last byte of the answer (0.9 s on staging) a tap
  still did nothing, because the router commits nothing the app could look at. It took room on the task page, whose
  first-load budget is full.
- **Write Next's own key or history entry from the app:** rejected. It is private data, and an open window's entry would
  be rewritten too.
- **Two small changes in the patch (chosen).** Neither asks for anything, neither has a timer, nothing can loop.
  1. **As the soft retry goes out, everything kept so far counts as old** (`invalidateBfCache()` in `finishNavigationTask`), which a
     refresh does itself as it leaves. The empty page is never handed out, from the answer's first byte on.
  2. **An address written by hand keeps the page that is on the screen.** Next answers such a write with a "restore" from the
     history entry, whose page key can be an older one than the router's (after a read of a chosen view, or a window closed over
     one). With the first change alone that restore no longer found the empty page, so it asked the server for the old key,
     mismatched again and tried again: the page jumped to its top, a day tapped on a slow phone was thrown back, there
     were three to five reads for one, and without a signal a full page load. Now the restore after `history.replaceState` takes the
     router's own tree (`restore-reducer.js`, as upstream for an entry without one), **but only while the router stands on the
     address that was in the bar before the write** (`app-router.js` hands it over). Without that condition a view tapped
     just after a link, on a slow phone, left the new page under the old page's address for good; it was measured and dropped.

**Where they are not.** The first: not for a redirect (its retry uses what is kept) and not for the hard retry (it loads the page in full).
The second: not for `history.pushState`, Back or Forward. Of MaxOff's own writes only a view's address (`view-address.ts`) reaches it:
a layer's writes carry no address, and the one written onto the entry being left goes underneath Next's wrapper. Supabase and
Sentry hand the entry's own state on, which Next lets through as it is.

**What it costs.**
- One read for an update on a chosen view, as before; none more for another view chosen during it, and none after a window.
- The other pages kept are read again on their next visit, as after any refresh. So after a Back that has to read
  a chosen view, the pages visited since the update are read once more, with their ordinary outline, and Forward onto one of
  them stands at its top once. Accepted by the advisor, 28 Dec 2026.

**MaxOff's own record of what Next keeps** (`core/ui/navigation/history-freshness.ts`) needs no change. It notes the refresh as it
leaves, and Next empties a second time as the answer begins. A tap between the two waits for that beginning, so no page is
kept from between them. If the person has left, Next drops the retry and refreshes the page they are on, which is noted too.

**The guards.** `tests/next-patch.test.ts`, in both builds: the first line in that case only, right before the retry; Next's history
wrappers run as installed, `replaceState` without the entry's tree, `pushState` and Back with it.
`e2e/plain-address.spec.ts`: a live update, a return and a pull, over Calendar, a list's filter, a task's Details, a person's day and
the deliverables; Back and Forward after a save; an answer in two parts, tapped between them; another view during a read or
after a window, frame by frame; the reads counted, so with one worker (`--workers=1`). On every Next upgrade it runs with the rest; the patch's header has the upstream issue to file.
