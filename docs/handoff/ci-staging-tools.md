# Handoff: staging tools (`ci-staging-tools`)

Only this branch writes this file. CI and tooling only: no app code, no migration, nothing a member sees.
Built on `walk-lighter-artifacts` (#242: the walk keeps its report and screenshots, no trace, and signs out).

## What changed
- **One sign-in for every staging tool** (`scripts/lib/staging-signin.mjs`, `roleSession`): the walk, the
  screenshots, the perf probe, the upload round trip and the pen test. Each signs out when it ends, passed or
  failed; the probe says a failed sign-out as a warning, because its exit code is the speed gate's.
- **The probe's heading and JSON name the role** it signed in as.
- **`tests/workflow-evidence.test.ts`** reads every workflow: a job that holds an environment's keys publishes only
  the artifacts listed there, runs Playwright only with a config that records no trace, and runs only tools that use
  the shared sign-in and sign out. A new artifact is added to that list first, with its reason.
- **`job=staging-counts`** (`also` = a day): members added or changed, upload links open and made, the Drive
  connection, and the history rows of the three by action. Read-only, counts only.

## Checked locally
- The guard is red on `main`'s version of each file it covers (the probe, the screenshots, the round trip, the pen
  test, the walk's config and its sign-in) and green on this branch.
- The probe against the local app: same table and gate, the role in the heading, its session gone afterwards. The
  round trip and the pen test stopped right after their sign-in: exit 1, no session left.
- The counts beside the same numbers in SQL on the local database.

## Next
Push on the advisor's word → PR run → merge → one `staging-counts` dispatch with the day the advisor names.
