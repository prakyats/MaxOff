# fix-flaky-specs (22 Dec 2026)

Tests and CI only, on top of #243 (`ci-balance`). No app code, no limit raised, nothing skipped or retried. The reds themselves are described in `docs/IDEAS.md`, "Flaky on main".

## Built

- **`e2e/step-back.ts`**, used by the shared page wrapper (`e2e/document-loads.ts`): `page.goto` and `page.reload` wait while a `history.back()`/`history.go()` of the app's is under way, until its `popstate`. One question to the page when none is. `page.goBack` is left alone: a person's back press may come at any moment. Unit test: `tests/step-back.test.ts`.
- **`e2e/late-frames.ts`**: what ran in a page between two moments (the browser's Long Animation Frames). `phone-inp` puts it with every tap ("phone-inp why") and in the red's message; `instant-skeleton` with every skeleton ("tap to skeleton why") and in the red's message. Read only, never a gate.
- **`e2e/fake-google.ts`**: a PUT left over from the test before gets "Session gone" (the v5.5 builder's patch; the same fix is on their branch, whoever merges second drops the duplicate).

## Checked

- The race forced (the app's step back held 150 ms), ten spec files at 1280 and 430 px: main 6 aborted loads, the branch 0. The three tests that still failed then fail from the delay itself (two of them on main too) and pass 9 of 9 without it.
- `expenses.spec.ts:400` at 430 px, not forced: main 1 of 16 red, with a wait 0 of 24.
- The pretend Google: the race script crashes main's version and not this one; `handin` at 375 px, 7 passed.
- The slow taps: 152 taps on main's app, causes in IDEAS.

## Lessons

- Force a race before calling it fixed. The first fix (a wait in 18 places) passed 24 of 24 and was wrong: forced, it missed five places and hung in four.

## Next

1. The build cache saved from main in a small workflow of its own.
2. main's push doesn't repeat `check` and pgTAP for a tree its pull request already tested in full.
