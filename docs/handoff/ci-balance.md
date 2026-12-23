# ci-balance (22 Dec 2026)

**Owner (22 Dec, through the advisor):** "if there's still a way to reduce the test run time on GitHub, implement that", and no double work from failing runs. No fewer, skipped, weakened or retried tests, no raised timeouts, one worker a shard, every width kept, the speed A/B, `deploy.yml`, tags and production untouched. The required check names stay. Follows `ci-speedup.md` (19 Dec).

## 1. Measured (blob reports of 8 green full runs, 19–20 Dec)

- The regular tests take ≈6,260 s in all (3,450 tests, 246 file + project pairs), so an even share is 524 s a shard. By number of tests the longest shard carried 686–817 s (mean 734).
- The same specs run ±10 % faster or slower from runner to runner. That alone puts the longest of twelve equal shards about 90 s over the mean, whatever the split.
- Outside the tests a shard spends ≈165–185 s: setup and install ≈35, Chromium 10, Supabase 53–72 (images 14–19, Postgres' first start 20, migrations 7, the other containers 12), MinIO 6–10, cache and build ≈22, server start and sign-ins ≈20, the end ≈8.

## 2. Built

- **The split** (`scripts/lib/ci-shards.mjs`, `scripts/ci-shards.mjs`, `e2e/shard-timings.json`, `ci.yml`). Each of shards 1–12 lists the real suite, cuts it into twelve stretches by time, writes its own as a `--test-list` and runs it; after the run it compares the JSON report with the plan. What is split comes from the suite, so a new spec file or project is always placed; the timings only weigh it.
  - **Order kept, only the cuts move.** Specs in a shard share a database. A free repacking (longest first) is ≈11 s better on the longest shard on average (614 against 625 s of tests, simulated with the measured runner noise), but gives nearly every file new neighbours, again at each new timing. As cut, shards 1, 5 and 6 have no new neighbours at all.
  - `dashboards.spec` never runs before `mobile.spec` or `launch.spec` on one database (`NEVER_BEFORE`): its leftovers overflow Today at 200 % text. **Removed on 23 Dec 2026, once `fix-taps-text` (v4.10.2) had merged.**
- **One setting, `REGULAR_SHARDS`** (top of `ci.yml`, 12): the `changes` job writes the matrix from it, so shard numbers, check names, the working hours' shards and main's skip check follow. The split is tested at 8, 12, 16, 20 and 28.
- **Planned against real time**: each regular shard prints "planned X s, took Y s (+Z %)" in its log and in the run's summary, and names a file well past its timing. Refresh by hand with `node scripts/ci-shards.mjs timings` (last three green full runs), through a pull request; CI never rewrites the file.
- **`playwright` answers at once.** It is the pass/fail step alone; the HTML report is `playwright report`, not required. It now also fails when the shards were skipped and no rule skips them.
- **No head tested twice** (`branch-push.yml`). `phase-*` pushes have their own workflow and check names, and skip when CI has a run on that head within the first minute (in 13 of the last 16 phase pull requests the run was there within 42 s of the push); see ARCHITECTURE §18.1a. A skip inside `ci.yml` was rejected: a skipped job reports "pgTAP" as passed on the head before the pull request's run has started. A phase push with no pull request now starts its two jobs a minute later.
- **Chromium, Supabase and MinIO start together**: ≈15–20 s a shard.
- **A red's report is always uploaded.** owner-bulk, push-cron and shards 13–15 wrote their report elsewhere and moved it after the test command, so a failing run never moved it and the merged report left the failure out.

## 3. Not built, on the numbers

- **A 13th regular shard:** ≈44 s shorter if every job started at once, but it is the 21st job of an account that runs about 20, so it starts when pgTAP ends (2–3 min later) and the run gets longer.
- **Lint and unit tests** (47 s and 102 s of a 313 s job): not on the critical path of a pull request run.
- **`next build` while Supabase starts** (≈17 s): the build inlines the stack's key, which is only known once it is up.

## 4. The account's limit

The owner stays on the free plan (22 Dec 2026), so twelve regular shards is final. What 40 jobs at once would give is noted in `ci-speedup.md` §7.

A new job on every pull request makes a shard wait: put it in an existing job with room (`check` ends ≈7 min before the shards), on a schedule, or on a dispatch.

## 5. Order dependence, checked on the local stack (22 Dec, main 2d43849; 3fce092 adds nothing to the app or the suite)

The new shards whose files have the most new neighbours, each on a freshly reset database with CI's commands. All green, every planned test ran:

| New shard | New neighbour pairs | Passed / skipped by design | Seconds of tests: planned → local |
|---|---|---|---|
| 3 | 275 of 666 | 233 / 116 | 491 → 557 |
| 12 | 196 of 630 | 269 / 96 | 526 → 591 |
| 8 | 139 of 496 | 219 / 76 | 539 → 597 |
| 9 | 55 of 136 | 203 / 45 | 519 → 537 |
| 4 | 54 of 231 | 187 / 48 | 492 → 532 |
| 10 | 45 of 105 | 182 / 35 | 492 → 525 |

Shard 12 a second time as CI runs it, with its two steps after the share on the same database, because the new split puts new files in front of them (`owner-review`, for one): share 269 / 96 again, owner-bulk 3 passed, push-cron 8 passed; the three reports merged into one (280 passed, 96 skipped).

Not run locally at first: 1, 2, 5, 6, 7 and 11. **Shard 7 then went red on the pull request.** The count above is of files that got *new* neighbours; what broke was a file that *lost* the ones before it. When the cuts move again, look at both, first of all at the file each shard now starts with.

**The audit after that** (advisor: every file that now runs first in its shard, or lost the files before it, checked for data it only had by luck). 114 file + project pairs lost earlier neighbours. The luck that broke shard 7 was the clock: jobs that run every five minutes. So the start of each re-cut shard ran on a new database with **every scheduled job off**: 2 and 11 in full, about the first 5.5 minutes of 3, 4, 5, 7, 8, 9, 10 and 12 (1 and 6 start as before). All ten green, 1,878 tests passed, none failed, no saved day in the database at the end. 101 of the 114 ran in it; the other 13 start later than that in their shards, after the first tick. To repeat it: `select cron.alter_job(jobid, active => false) from cron.job` after `db:reset`, then the shard's `--test-list`.

One more red showed on the way, not from the split: `mobile.spec` "the explanation is behind the help sheet" tapped the "?" button 0.3 s after opening Settings, before the page had hydrated. It now waits, as the other specs do.

## 6. The pull request's first run (#243, run 51057056976, 5b1d187)

`playwright` answered after **881 s** (50625998853: 1,039; 51045298298: 949). Regular shards 563–829 s (from 498–964), mean 707; the two longest, 3 and 9, ran 25 % and 22 % over their planned time. Shard seconds 1–15: 625, 788, 829, 697, 685, 698, 563, 671, 824, 731, 660, 718, 469, 604, 531. 13 shards green, two red, both causes found and fixed:

- **Shard 7, `loading-screens.spec` /reports/end-of-day on a phone (this branch's):** its pace card needs a closed working day saved, which the `eod_report` job writes every five minutes on the clock. The file now starts its shard on a new database and ran 52 s before the first tick; in five earlier runs all 15 runs of it came after one. The test now writes its own saved day.
- **Shard 13, `handin.spec` "one button from adding to sending" (a race already on main):** a notification's live event re-reads the page about 400 ms later; landing just after `/api/handin/start`, the server's row replaces the local one, so `data-known` never shows. 1 red in 30 plain repeats on main's code, 3 in 10 with a notification sent while the file was being added. The two tests about the local row now keep the live channel closed (as `view-scroll.spec` does): 16 of 16 green under the same notifications. The parallel start is not involved: that shard's first 20 tests ran in 0.77 of the time of the green run before it.

## 7. Next gain, not built here

`next build` takes 41–70 s in a pull request's first run and 14–21 s with the build cache: `main` skips the shards, so it seems never to save their cache for the next branch to start from. Saving it on `main` should cut about 35 s from every first run.

## State
Pull request #243: first run 881 s, two reds, both fixed (§6). Second run (51080764813, 637b1ec) **green in 804 s**, regular shards 613–745 s; its build cache was warm (15 s a shard, against 41–70 in the first). Then main c4de3b8 (v4.10.1 and the 22 Dec docs) merged in: its new `stale-chunk.spec` was placed in shards 3 and 8 by itself, no cut moved. Next: push (advisor approval) → its final full run → merge. Then check that main's own run finds the 15 shard names and skips them. `branch-push.yml` first runs on the next `phase-*` push that contains this: check then that it skips beside an open pull request. After that, `fix-flaky-specs` (tests and CI only): the rest of "Flaky on main", the build cache saved from main (§7), and main not repeating `check` and pgTAP on a tree its pull request already tested.
