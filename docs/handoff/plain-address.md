# Handoff: `plain-address` (v5.1.2)

**State, 2 Jan 2027:** merged (#294, main `74cdcb4a`); the owner's walk passed; the tag is next.

**State, 31 Dec 2026:** v5.1.1's `main` (`c6ee61db`) merged in; not pushed yet. Built 28 Dec 2026 on `after-v500`. Until 30 Dec this release was called v5.0.2, and v5.1.1 was v5.0.1 (maxoff_data, the walk file `v502`). No migration. Seen by people: Calendar in the bar goes back to today.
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

**Calendar's own** (`calendar-screen.tsx`): **a press on a link to Calendar** (the bar, the sidebar; not a view control's) gives the link's day: when its address lands, or at once if it is the address already here.
A day chosen by hand since that press wins. Nothing else that changes the address moves the day. The first form (`adaebb08`) took every change of address for a link: a day tapped during a read, New task opened
and closed with Back, threw the person back to the day before. Found by the advisor's readers (maxoff_data `wip/train/42-v502-final-read`). Given up knowingly: Back between two visits to Calendar in a browser tab (IDEAS).

The two versions before read the page once more in the app; the last stands on the local branch `plain-address-debt` (`0f7e729e`).

## Checked

- Red first, 375 unless said. On the first change alone: scrolled down, another day during an update's read or after a window (also 1280); two days tapped, processor x1 and x6 (also 1280); a window, an update, no signal,
  another day (also 1280). On v5.1.1: Calendar in the bar after an update or a return, Back after a save or an update (All tasks also 1280), another day or today again during a read, two updates that overlap, the answer in two
  parts at both moments, the laptop's arrow. With the looser form: a save on its way, Details and Calendar meanwhile, both orders.
- Controls, right before as well: "a task tapped during the read", "a slow phone, Calendar and Details 60 ms later", "Calendar opened on a day, Calendar in the bar, another day tapped".
- Calendar's own rule: "another day tapped, no update" red without any at 1280 and 375. "Today tapped again while an update is read" is right on every frame with it.
- **Only a link moves the day** (`calendar-screen.tsx` after `adaebb08`; 375, and 1280 where it applies). Red on `adaebb08`: a live update and a return with New task and Back; All, Tasks (also the laptop's Day); a day opened in the full month,
  then a filter and Done; the same day, then Calendar in the bar (with a filter on as well); Calendar while the next month is read; Calendar, a day right after it, the answer in two parts; another day opened in the full month during a read.
  Right before as well: the laptop's sidebar and D, the installed bar. Tried once and not kept: Crew's week, Open day after a read (3 of 3).
- On `d3a47b1b` (Calendar's rule as it is now): the whole check green (5,610 unit, 11,631 pgTAP, build, budgets); CI's build: `/calendar` 718,815 of 729,088, `/tasks/[id]` 854,950 of 855,040;
  `plain-address`, `calendar` and `view-address` at 375, 430 and 1280: 255 passed, none red. The lines below are from before that rule.
- **With v5.1.1's `main` in it** (`4130382b`, 31 Dec): the whole check green (5,625 unit, 11,714 pgTAP, build, budgets); CI's build: `/calendar` 718,917 of 729,088, `/tasks/[id]` 854,950 of 855,040.
  `plain-address`, `view-address`, `pinned-foot`, `calendar` and `extra-work` at 375, 430 and 1280, one worker: 332 passed, none red (130 skipped, for another width).
- `calendar.spec.ts:4619` as on main: exactly one read.
- The whole check on `bf8bbe5e8`: green (5,610 unit, 11,631 pgTAP, build, budgets). `/tasks/[id]` on CI's build: 854,950 of 855,040. Only texts have changed since.
- The specs near it, one worker, 375, 430 and 1280: 1,087 passed, none red (335 skipped, for another width).
- 300 random sequences of taps in the trial app (8001 to 8300), the final form: 298 finished, 2 stopped by a page load (the harness, not judged). No empty page, no grey page, reads 1.4 on average, 6 at most.
  Three page loads in full. Three dead taps (8062, 8156, 8218). Ten times each, final form / first change alone: 5 / 4, 9 / 10, 10 / 8, so not from the second change. All three are on v5.1.1 too (8062 found there by the advisor, 1 of 3).

## To know

- **Count reads with one worker** (`--workers=1`, as on CI): every test here signs in as the same Owner, and another worker's news re-reads the page.
- After a save and Back to a chosen view, the page just left shows its outline once more, and Forward to it can lose its place. Accepted (ADR-0018).
- `deliverables-list.spec.ts:736` is red now and then locally, on v5.1.1 as well (IDEAS).

## Next

The advisor's "push approved" for the sha, the owner's walk.
Walk: `v512-owner-walk-script.md`.
