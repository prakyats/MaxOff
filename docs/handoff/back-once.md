# Handoff: `back-once` (v5.1.4)

**State, 2 Jan 2027:** #297 on v5.1.3's `main` (`99894733`). The owner walked `83676716` (every step passed) and had it widened to 0.4 s ("Yes, widen it first"); that head gets its own run and walk. No migration, no change in looks. The owner, 2 Jan: "Yes, fix Back next".

## The fault (live)

"‹ Back" tapped twice went back two pages: the second tap met the red M, which stands where Back stood, and opened Today. Clicks 50 to 310 ms apart: 30 of 30, and 20 of 20 on v5.1.2.

## The mend (`core/ui/motion/soft-motion.ts`)

The rule for a double tap was there (`secondOfTwo`: 250 ms by the taps' own times, 24 px), but was asked only while a window opened or closed. It is asked on a page that has changed too (`onNextPage`).
There it is 400 ms: in the owner's walk (2 Jan) two clicks 0.27 to 0.35 s apart still went on to Today. Windows keep 250 ms.


- **Another page** is another element at `#main > [data-slot="route"]` than at the first click, or the outline a task's tap draws. `RouteTransition` makes a new one for each `routeKey`, so a screen's tabs and views keep theirs.
- **Not for a `ViewLink`:** End of day's ‹ and › have an address for each day, and two quick taps there are two days.
- **Not on the bars:** they were there before the tap.
- **Not after the person's own Back** or a key. "‹ Back" steps back in the history too, and was taken for the person's own; `personsBack.tapped` says which is which (set by `slideBack`). `personsBack` hears a step back only once a window
  has been open in this visit; until then `soft-motion.ts` notes it.

Until the movements are loaded (at most about 2 s after the first page), a double tap is as before.

## Tests

- `e2e/back-once.spec.ts` at 1280, 375 and 430, mouse and touch. Its taps are real and carry their own times, so 390 and 450 ms are exact on a slow machine. On `main` `99894733` its "twice" stories are red and its "as before" ones green.
- `soft-motion-interrupted.spec.ts`: the two that went red by chance are cured (IDEAS, "Flaky on main").

## Walk: `v514-owner-walk-script.md`.
