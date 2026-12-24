# Handoff: fix-ci-ports (23 Dec 2026)

A small change for CI and the local stack only, after `fix-flaky-specs` (#250). No app code, no migration; `deploy.yml` and `preview.yml` untouched.

## Why
#250's run 51239174779, shard 4: `supabase start` failed a minute in, before any test, with "failed to bind host port 0.0.0.0:54322/tcp: address already in use". The evidence step named the holder: `Runner.Worker`, GitHub's own program, on a connection to GitHub it had opened before the job's first step. So the reservation (3 Dec, `fix-ci-port-reservation.md`), already the first step, came too late, and no step of ours can come earlier. Linux gives outgoing connections a port from 32768 to 60999, and the stack's ports were inside that range.

## What
- The local stack, the hold proxy and the fake Google listen on **24320–24332**: the old numbers with a 2 for the 5. Below 32768 no outgoing connection is ever put on them.
- `ci.yml` (`db`, `e2e`, `speed-ab`) and `branch-push.yml`: the reservation steps are gone, as they no longer do anything. The evidence step stays, on the new ports, and also prints the runner's own range.
- `build-cache.yml` builds for the hold proxy's new address, as `ci.yml` does.
- `tests/ci-ports.test.ts`: every port of `config.toml`, the hold proxy and the fake Google is below 32768; `.env.example` and the workflows point at the API's port; the evidence step covers them all.
- The rest is the address in scripts, unit tests and docs. Older handoffs and the archive keep the old numbers: they are history.

## For everyone's machine, once
`pnpm supabase stop`, then `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:24321` in `.env.local` (and any script of yours), then `pnpm db:start`. Local data stays (must-know).

## Good to know
- Hosted projects don't read these ports: they are `config.toml`'s local ports only.
- The build carries the hold proxy's address, so its first builds reuse less of the cache. The cache's key moves with this change (`src/**`), so a new one is saved right away.

## State
23 Dec, evening. On `main` 68860640, not pushed. Checked and ready to ride with the next release; no app code.

- **The whole check on the new ports, green:** 4,218 unit tests, 9,422 pgTAP tests, types, lint, format, build, budget.
- **The browser specs that use the moved ports, green on a fresh database:** auth-link, session-expiry, quick-tap (desktop, mobile), drive-settings, upload-flows, handin (375 px): 67 passed, 13 skipped by the specs' own width rules, 0 failed.
- **The ten failures of the stopped whole-suite run are not from this branch.** That run put 2,585 tests on one database. The same ten tests: on `main`'s own code with that data all ten fail; on a fresh database all pass, on `main` and here. Each cause is named in `docs/IDEAS.md`, "Flaky on main" (two are small faults of the app, on `main` today).
- **Next:** merge the latest `main` (month close, #251), the whole check once more, then the advisor's push approval and the owner's OK for `ci.yml`, `branch-push.yml` and `build-cache.yml`. The full browser run is CI's, on the branch it rides with.
