# freeze-fix (25-26 Dec 2026)

v4.31.1. Base: main 6d589536 (v4.31.0). One rule in `src/app/(main)/motion.css`, one test, docs. No migration.

- **What happened:** in the pull request run of `quick-first-moments` two phone tests stopped for a whole minute as a window
  opened on Settings, Templates. The page's main thread waits without end for the browser's drawing thread to take the
  next frame, which goes on ticking and never does (CPU 0; ten stacks, all the same). No script runs any more, so nothing in MaxOff can end it:
  the person has to close the page.
- **Counted** (headless Chrome 153, 375 px, a fresh start each time, "Add preset" tapped at once, six at a time): v4.29.0 0 in 9,321
  openings; v4.31.0 25 in 13,523; the cure 0 in 2,770 so far (the pull request has the later counts). In every one looked at, the last thing that
  began was the sheet's own way up; no page picture and nothing of `soft-motion.ts` was running.
- **Which part** (v4.31.0's own build, one style off at a time, about 1,200 openings each): the sheet as a fade, the veil without its blur, the
  sheet from transparent, the sheet by `transform` alone: 0 each, 0 in 4,925 together. Unchanged, by turns: 5 in 1,207 and 4 in 1,331; with a style that does nothing 3 in 1,692.
- **The cure:** `motion.css` has its own `enter` and `exit`, the ready-made ones without their idle `filter: blur(0)`, for every window,
  veil, panel, menu and list; and a phone's sheet, whose ready-made frames also moved an opacity from 1 to 1, moves by `transform` alone.
  Same way, same time, same curve: nothing to see.
- **Not known:** whether real phones could stop too (nobody reported it; tests draw without a graphics chip). A laptop's windows and side
  panels fade in from nothing, a form that never stopped here; they lost only the idle filter.
