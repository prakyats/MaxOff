# ci-speedup (19 Dec 2026)

**Owner (19 Dec, through the advisor):** "reduce the time from built to live, but everything tested properly". Target about 15 min wall clock for the full CI run, with no fewer, skipped, weakened or retried tests, no raised timeouts, no in-shard parallelism, every viewport width kept, every gate kept. `deploy.yml`, production and `v*` tags untouched.

## 1. Measured (the last 3 green full runs, the PR runs that became `main`)

`main`'s own push runs skip the shards (the merge tree equals the PR head's), so the full runs are the PRs': 50472493379 (fix-v50-followup, 32.5 min), 50458815419 (phase-v50c, 26.4), 50361679094 (phase-v50c, 33.0). Job minutes per run:

| Job | 504724… | 504588… | 503616… |
|---|---|---|---|
| shard 12 (own slice / owner-bulk / push-cron / **working hours**) | 31.3 (7.8 / 0.2 / 0.3 / **20.9**) | 24.9 (6.1 / 0.1 / 0.2 / **16.6**) | 31.9 (8.2 / 0.2 / 0.3 / **21.1**) |
| shard 5 | 14.3 | 14.1 | 14.8 |
| shard 10 | 12.9 | 14.5 | 15.1 |
| shard 6 | 12.8 | 13.8 | 13.1 |
| shards 1-4, 7-9, 11 | 7.1–11.5 | 8.1–11.4 | 7.8–11.6 |
| speed A/B (3 roles) | 6.1–8.0 | 6.1–7.5 | 5.8–7.5 |
| check / pgTAP | 3.9 / 2.5 | 5.3 / 3.1 | 3.4 / 3.2 |
| merge job after the last shard | 0.7 | 0.7 | 0.6 |

Per-shard fixed cost ≈2.3 min: install 8 s, Chromium 8 s, `supabase start` 57 s (images, migrations, seed), MinIO 9 s, `next build` 16 s (the `.next` cache hits), stop and upload 5 s.

Inside the working-hours step (blob reports), minutes at 1280 / 375 / 430: upload-flows 4.7 / 4.6 / 4.6, working-hours 0.6 / 0.7 / 0.7, handin 0.9 / 0.5 / 0.5, uploads-card 0.4 / 0.6 / 0.6, upload-page 0.3 each, drive-settings 0.1 each, today-routine 0 (skipped on the weekly off).

## 2. Built

- **Rebalance (`ci.yml`, `tests/ci-shards.test.ts`, comments in `playwright.config.ts`).** Three more matrix shards, 13 / 14 / 15, each its own runner and database, run the serial `WORKING_HOURS_SPECS` set alone at one width: 13 = `working-hours` (1280), 14 = `working-hours-375`, 15 = `working-hours-430` (`matrix.include` → `matrix.hours`). Each runs `--project=setup` (the sign-ins), then that one project `--no-deps --workers=1`. Shards 1–12 split the rest exactly as before (`--shard=N/12`, its step now `if: matrix.shard <= 12`); shard 12 keeps owner-bulk then push-cron. Check names are `playwright (shard N/15)`; the changes job's `SHARDS` is 15; the required `playwright` check and its gate step ("All fifteen shards passed") keep their meaning. Expected run ≈16 min (longest job: shard 5 or 10 at ~15), from 26–33.
  - The one difference: the 375 and 430 runs used to follow the 1280 run on the same database; now each width starts from its own freshly seeded database.
  - Peak concurrency: 15 shards + 3 A/B + check + pgTAP = 20 jobs (GitHub Free's limit for a public repo's account).
  - A PR whose head predates this and merges after it: its head has no `/15` checks, so `main`'s push runs the shards in full (safe, slower).
- **Preview walk job (`preview.yml` `walk`, `playwright.walk.config.ts`, `e2e/walks/`).** `workflow_dispatch`, `job=walk`, `base_url` = a branch preview (`https://<name>-maxoff-staging.<sub>.workers.dev`, checked), `role`, `also` = the walk's name (`e2e/walks/<also>.walk.ts`). Projects `laptop` (1280) and `phone-375` (touch, real taps). The global setup signs in as the first active staging member of the role through `scripts/lib/staging-signin.mjs`, now shared with `scripts/staging-shots.mjs` (same magic-link mint, same refusals: *.workers.dev only, never production's Supabase project; `tests/staging-signin.test.ts`). Trace and a screenshot for every test; artifact `walk-<name>-<run>` (HTML report + test-results). `e2e/walks/smoke.walk.ts` is the pattern (Today, then the Tasks tab, tapped at 375, clicked at 1280). The suite's config never matches `*.walk.ts` (tested).
  - Dispatch: `gh api -X POST repos/prakyats/maxoff/actions/workflows/preview.yml/dispatches -f ref=<branch> -f inputs[job]=walk -f inputs[base_url]=https://<branch>-maxoff-staging.pixoraclips.workers.dev -f inputs[role]=owner -f inputs[also]=smoke`.
  - No new dispatch input (the form has 10; `also` is reused).

## 3. Not built, on the numbers (advisor: dropped, 19 Dec; assume Free, so no 13th regular shard)

- **Build once:** the build is 16 s per shard. A build job in front of every shard (setup + build + artifact) would add ~1.5–2 min to the wall clock, and it would need its own `supabase start` for the keys it inlines.
- **DB snapshot:** `supabase start` is 57 s in parallel on every shard; a docker-image tarball restores in about the same, and a dump/restore still needs the stack's containers. At most ~0.5 min, for new moving parts in a gate.
- **A 13th regular shard** (`/13`) would cut the longest regular shard to ~13.5 min, but makes 21 concurrent jobs. Only if the account allows 40.

## 4. Flaky on main (docs/IDEAS.md), not fixed here

This container has no Docker, so none could be reproduced or proved; each needs a trace or a local run. Open, for later: pgTAP `71` deadlock (apply `34`'s remedy), `client-work.spec.ts:1966` Undo held, `upload-flows.spec.ts:460` (now on shard 13), `phone-inp.spec.ts:91`, `push.spec.ts:430`, `launch.spec.ts:337`, pgTAP `81` test 21, `auth.spec.ts:80`, `instant-skeleton.spec.ts:635`, `eod-report.spec.ts:109` (push banner over the row), `eod-report.spec.ts:230` (strip counted before it streams in; seen twice), `complete-prompt.spec.ts:146`, `reports-glance.spec.ts:396`.

## 5. Measured after (PR #235, run 50483314712, head 14c3ffb, merged → main 4187a7b)

**Full run 17.3 min, green** (from 26–33). Job minutes: shard 10 **16.0** (the longest), s5 14.8, s9 13.8, s6 12.7, s1 11.7, s12 11.1 (slice + owner-bulk + push-cron), s2 10.7 (queued 2.4 min first: the Preview push run took runner slots), s7 10.1, s8 10.1, s11 9.8, s3 8.8, s4 8.8; **s13 9.6, s14 9.7, s15 10.1** (the working-hours set, one width each, fresh database: no 375/430 spec needed the 1280 run's rows); A/B 5.5–7.8; check 3.8; pgTAP 2.4; merge job 0.8. The next cut is the regular split (s10/s5 run 15–16 min while s3/s4 run 9), which needs a 13th regular shard (over the 20-job cap on Free) or moving slow specs; not done.

## 6. The walk job's first run (Preview run 50485004963, 19 Dec)

Red before any test: Playwright's TypeScript loader compiles `scripts/lib/staging-signin.mjs` to CommonJS for the walk's global setup, and its `createRequire(import.meta.url)` failed ("Cannot use 'import.meta' outside a module"). Fixed on `ci-speedup-docs`: static imports of `@supabase/ssr` and `@supabase/supabase-js`, no `import.meta`. Reproduced locally before the fix (the same SyntaxError) and after it the setup reaches its own refusal ("Staging Supabase env is missing"); `staging-shots.mjs` still loads under plain Node (it reaches the network). The walk needs one dispatch after this merges to prove the sign-in on staging.

## 7. For later: with 40 jobs at once (measured in ci-balance, 22 Dec 2026)

**Not built: the owner stays on the free plan (22 Dec 2026).** Limits are per account, all repositories together: Free 20, Pro 40, Team 60. Average minutes for the whole run, simulated from the 8 runs with the measured runner noise:

| Regular shards | working hours on 3 shards, as now | on 6 (`upload-flows` apart, each its own database) |
|---|---|---|
| 12 | 13.0 | – |
| 16 | 10.7 | 10.5 |
| 20 | 10.4 | 9.2 |
| 22 | 10.3 | 8.6 (33 jobs) |
| 28 | 10.4 | 7.8 (39 jobs) |

Past 16 the working hours (≈390–440 s of tests a width, `upload-flows` ≈265 of it) are the longest jobs; past 22 + 6 the speed A/B (≈8 min) is. To build it: set `REGULAR_SHARDS` (top of `ci.yml`), and split the working hours in the `changes` job's matrix after an order check. GitHub Pro's price is not on its public pages; the account's billing page shows it.

## State
Shard split merged (#235). The walk's sign-in fix is on `ci-speedup-docs` (advisor push approval, then its PR run); then one walk dispatch (`also=smoke`) proves it. See the PROGRESS row.
