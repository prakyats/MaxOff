# Handoff: `plain-address` (v5.0.2)

**State, 28 Dec 2026:** built on `after-v500` (`23109d76`, v5.0.1, pull request #287), with v5.0.1 (`36b93a18`) merged in, **local only, never pushed**. No migration. Seen by people: Calendar in the bar goes back to today.
The owner said yes to both changes in Next and to Calendar's (28 Dec, through the advisor: "Yes to both"; "Yes, add the second").

## The fault (live since the views change without the server)

A view chosen by hand (another day in Calendar, a filter in a list, a task's Details, a day of somebody's attendance opened from a link), then a read of that page: a live update, a
return after half a minute, a pull, or a Back to it after a save elsewhere. The page's plain link was then dead for 30 s, and from another page it was the grey outline for good.
Calendar's days are chosen by hand on a phone, and on a laptop with the arrows and the arrow keys.

## The mend (ADR-0018, amendment of 28 Dec: why, the options, what it costs)

Two small changes in the patch of Next, in both builds:

1. `finishNavigationTask`, the soft retry only: `invalidateBfCache()` before the retry goes out. The empty page is never handed out again.
2. `app-router.js` and `restore-reducer.js`: after `history.replaceState` the restore takes the router's own tree, not the history entry's older one, **while the router stands on the address that was in the bar**.
   The first change alone made a page jump to its top, threw a quickly tapped day back on a slow phone, read three to five times, and loaded the page in full with no signal. A looser form of the second (always the
   router's own tree) filed the next page under the old address when a view was tapped before it was drawn; measured and dropped.

**Every hand-written history write, and whether it reaches the second** (it needs an address, and no `__NA` in what is written):
- a view's address (`view-address.ts`, `write()`): **yes, the only one.** It is written only while the router neither reads nor moves, onto the address it was chosen on.
- `takeViewAddress()` (`nav-progress.tsx`): no. It writes the entry's own state back, `__NA` in it, and Next lets such a write through without a restore. The entry being left is written as before.
- a layer's entry (`overlay-history.ts`: a push, and a replace that drops its marker): no, neither has an address.
- the upload page's token (`upload-client.ts`): no, it writes the entry's own state back.
- the outline a task's row makes (`task-tap-skeleton.tsx`): a push, unchanged.

**Calendar's own** (`calendar-screen.tsx`): an address that changes without a new day from the server gives its day, unless a tapped day's address is still to be written.

The two versions before read the page once more in the app; the last stands on the local branch `plain-address-debt` (`0f7e729e`).

## Checked

- Red first, 375 unless said. On the first change alone: scrolled down, another day during an update's read or after a window (also 1280); two days tapped, processor x1 and x6 (also 1280); a window, an update, no signal,
  another day (also 1280). On v5.0.1: Calendar in the bar after an update or a return, Back after a save or an update (All tasks also 1280), another day or today again during a read, two updates that overlap, the answer in two
  parts at both moments, the laptop's arrow. With the looser form: a save on its way, Details and Calendar meanwhile, both orders.
- Controls, right before as well: "a task tapped during the read", "a slow phone, Calendar and Details 60 ms later", "Calendar opened on a day, Calendar in the bar, another day tapped".
- Calendar's own rule: "another day tapped, no update" red without it at 1280 and 375. "Today tapped again while an update is read" is right on every frame with it.
- `calendar.spec.ts:4619` as on main: exactly one read.
- The whole check on `bf8bbe5e8`: green (5,610 unit, 11,631 pgTAP, build, budgets). `/tasks/[id]` on CI's build: 854,950 of 855,040. Only texts have changed since.
- The specs near it, one worker, 375, 430 and 1280: 1,087 passed, none red (335 skipped, for another width).
- 300 random sequences of taps in the trial app (8001 to 8300), the final form: 298 finished, 2 stopped by a page load (the harness, not judged). No empty page, no grey page, reads 1.4 on average, 6 at most.
  Three page loads in full. Three dead taps (8062, 8156, 8218). Ten times each, final form / first change alone: 5 / 4, 9 / 10, 10 / 8, so not from the second change. All three are on v5.0.1 too (8062 found there by the advisor, 1 of 3).

## To know

- **Count reads with one worker** (`--workers=1`, as on CI): every test here signs in as the same Owner, and another worker's news re-reads the page.
- After a save and Back to a chosen view, the page just left shows its outline once more, and Forward to it can lose its place. Accepted (ADR-0018).
- `deliverables-list.spec.ts:736` is red now and then locally, on v5.0.1 as well (IDEAS).

## Next

v5.0.1 out first, `main` merged, the advisor's "push approved" for the sha, the owner's walk.
