# fix-flaky-specs (22–23 Dec 2026)

**Joined with `ci-staging-tools-ps` on 23 Dec** (advisor, to spare a full run; the Owner allowed the push by name, `phone-speed.yml` and `preview.yml` included): the staging tools and the real-phone timings come from there, with their own handoffs (`ci-staging-tools.md`, `phone-speed.md`). They are the only app code here (`src/core/observability`, `src/core/ui/navigation`); `deploy.yml` is as on main. What follows is this branch's own part.

Tests and CI only, on top of #243 (`ci-balance`). No app code of its own, no limit raised, nothing skipped or retried. The reds themselves are described in `docs/IDEAS.md`, "Flaky on main".

## Built

- **`e2e/step-back.ts`**, used by the shared page wrapper (`e2e/document-loads.ts`): `page.goto` and `page.reload` wait while a `history.back()`/`history.go()` of the app's is under way, until its `popstate`. One question to the page when none is. `page.goBack` is left alone: a person's back press may come at any moment. Unit test: `tests/step-back.test.ts`.
- **`e2e/late-frames.ts`**: what a page did between two moments, scripts and drawing (the browser's Long Animation Frames). `phone-inp` puts it with every tap ("phone-inp why") and in the red's message; `instant-skeleton` with every skeleton ("tap to skeleton why") and in the red's message. Read only, never a gate.
- **`e2e/fake-google.ts`**: a PUT left over from the test before gets "Session gone" (the v5.5 builder's find). One rule with v4.10.2's fix for a cancelled upload: after any wait, a session that is no longer there is gone. Their branch has the first version of it; whoever merges second keeps this one.

- **`ci.yml`: main does not repeat what its pull request passed.** `changes` has a `tested` answer, asked only when `e2e` is 'false' (push to main, merge commit, the head's own tree, every shard green there); `check` and `db` keep running with every step under `if: … tested != 'true'`, so both end in a real `success`. It rests on the older `e2e` step, which had no test of its own: both are now run against real merges in throwaway repositories, with every case that must run in full (`tests/tested-on-the-pull-request.test.ts`; each rule removed on purpose turns it red). Two holes closed on the reviewer's advice: CI runs only for pull requests aimed at main, and main before the merge must be in the head. `deploy.yml` is untouched.
- **`build-cache.yml`: main's Next build cache**, for the first run of the next pull request. Stands aside while any CI run but main's own is waiting or running (`scripts/pull-request-tests-running.sh`, asked at the start and before the build).
- **Two lines about the taps in every run's summary** (`ci-shards.mjs taps`, advisor's idea): the first tap after a page loads, and the one after it.
- **`loading-screens.spec.ts`** measures once the page's typeface is in, in the helpers every screen goes through; two screens at one path no longer share their data's name.
- **`expectSettled`** (`e2e/helpers.ts`) also waits for a loading screen that has no skeleton element (Settings), and `loading-screens.spec` checks that it knows every one.
- **pgTAP 28, test 16**: a cutoff on a full hour.
- **The split**: `NEVER_BEFORE` is gone (v4.10.2 fixed what `dashboards.spec` left behind), and the timings are the median of seven green runs, v4.10.2's included. The longest shard's plan goes from 598 s to 556 s. Eight files change shard.

## Checked

- The race forced (the app's step back held 150 ms), ten spec files at 1280 and 430 px: main 6 aborted loads, the branch 0. The three tests that still failed then fail from the delay itself (two of them on main too) and pass 9 of 9 without it.
- `expenses.spec.ts:400` at 430 px, not forced: main 1 of 16 red, with a wait 0 of 24.
- The pretend Google: the race script crashes main's version and not this one; `handin` at 375 px, 7 passed.
- The slow taps: 152 taps on main's app, causes in IDEAS.
- The `tested` step run against GitHub's real answers: #243, #244 and #242's merges → true; the docs-only #245 (skipped checks) → false.
- The build cache, `next build` on one machine: no app change 80 s → 13 (#242), one file 12, 23 files 78 → 55 (#244), 63 files 70 → 70 (v4.10.2). Saved with the placeholder key and another commit's id, then built as a shard: 86 → 17.

- The specs most likely to notice the shared wait (clock, offline, reloads, back; about 40 files): 344 passed at 430 px and 327 at 1280, none failed.
- The explaining helper costs the taps nothing: with it 40 rows and 40 More taps, median 176 and 88 ms; without it 60 of each, 192 and 96 (in turns, the same machine).
- An independent review of the whole branch: no must-fix; its three should-fixes and its nits are in. The advisor's three readers after it (nine real merges replayed): the gate holds; three small changes, in: the cache job's token only in its two questions (Turbopack writes the build's environment into the cache), a stuck run no longer stops the cache for good, and a file moved out of `src/` into `docs/` no longer counts as docs only (`--no-renames`; older than this branch).

- The order (23 Dec): shards 8, 3 and 2 in full, each on a new database with every scheduled job off: 194, 242 and 291 passed, none failed. dashboards before launch and mobile on one database: no leftover.
- The joined tree (main e398952c, v4.11.0's code): `pnpm check` green, 4,189 unit tests and pgTAP.

## Lessons

- Force a race before calling it fixed. The first fix (a wait in 18 places) passed 24 of 24 and was wrong: forced, it missed five places and hung in four.

## After the merge

1. This pull request's own merge is the first that uses `tested`: main's CI run should take well under a minute, staging about 3 minutes after it. Check that both checks say `success` (not skipped) on main's commit.
2. `build-cache.yml` runs on the same push: "saved" or "Not saved: a pull request's tests need the machines."
