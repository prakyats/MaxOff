# ci-balance (22 Dec 2026)

**Owner (22 Dec, through the advisor):** "if there's still a way to reduce the test run time on GitHub, implement that", and no double work from failing runs. No fewer, skipped, weakened or retried tests, no raised timeouts, one worker a shard, every width kept, the speed A/B, `deploy.yml`, tags and production untouched. The required check names stay. Follows `ci-speedup.md` (19 Dec).

## 1. Measured (blob reports of 8 green full runs, 19–20 Dec)

- The regular tests take ≈6,260 s in all (3,450 tests, 246 file + project pairs), so an even share is 524 s a shard. By number of tests the longest shard carried 686–817 s (mean 734).
- The same specs run ±10 % faster or slower from runner to runner. That alone puts the longest of twelve equal shards about 90 s over the mean, whatever the split.
- Outside the tests a shard spends ≈165–185 s: setup and install ≈35, Chromium 10, Supabase 53–72 (images 14–19, Postgres' first start 20, migrations 7, the other containers 12), MinIO 6–10, cache and build ≈22, server start and sign-ins ≈20, the end ≈8.

## 2. Built

- **The split** (`scripts/lib/ci-shards.mjs`, `scripts/ci-shards.mjs`, `e2e/shard-timings.json`, `ci.yml`). Each of shards 1–12 lists the real suite, cuts it into twelve stretches by time, writes its own as a `--test-list` and runs it; after the run it compares the JSON report with the plan. What is split comes from the suite, so a new spec file or project is always placed; the timings only weigh it.
  - **Order kept, only the cuts move.** Specs in a shard share a database. A free repacking (longest first) is ≈11 s better on the longest shard on average (614 against 625 s of tests, simulated with the measured runner noise), but gives nearly every file new neighbours, again at each new timing. As cut, shards 1, 5 and 6 have no new neighbours at all.
  - `dashboards.spec` never runs before `mobile.spec` or `launch.spec` on one database (`NEVER_BEFORE`): its leftovers overflow Today at 200 % text. **Remove the pair once `fix-taps-text` has merged.**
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

Not run locally: 1, 5 and 6 (no new neighbours), 2 (18 of 190) and 11 (15 of 36), 7 (11 of 78). The pull request's run covers them.

## State
Built, reviewed and checked locally on main 3fce092. Next: push (advisor approval) → its pull request's run is the proof: put its wall clock and per-shard times here, beside run 50625998853's (1,039 s; shards 1–12: 676, 580, 498, 693, 964, 724, 674, 569, 756, 882, 507, 516 s) → merge. `branch-push.yml` first runs on the next `phase-*` push that contains this: check then that it skips beside an open pull request.
