# Handoff: fix-bar-prefetch-first (approved by the advisor, 3 Dec 2026; queued after v3.6)

From main 7e99a881. A small product PR after the tooling PR (#201).

## Why
`instant-skeleton.spec:529` (Owner, mobile) goes red on CI, and real phones miss the instant skeleton once. Cause, proven (IDEAS "Flaky on main" 529):
- The service worker keys a loading-skeleton prefetch by the router state tree.
- The form of a fresh router's `/tasks` prefetch depends on Today's prefetch order. When a task row's `/tasks/<id>` prefetch goes first, the router holds the `tasks` segment, and the bar's `/tasks` prefetch is sent as form A (`tasks` unmarked, `(list)` "refetch"). Otherwise it's form B (`tasks` "refetch").
- A cold reopen hits only when its order matches the warm visit's. The two forms give structurally different answers, so one key can't serve both.

Seen locally (with the tooling PR's diagnostics): task row `/_tree` at 187 ms, its loading prefetch at 278 ms, the bar's `/tasks` loading prefetch at 306 ms after hydration.

## What (approved)
- The bar and More links' loading prefetches go first; Today's in-content task-row prefetches wait until those are kept, or run at a lower priority. That makes the fresh-router form deterministic (B).
- Then the 529 guard becomes "the kept form equals the form a fresh router sends". The guard draft is in the builder's scratchpad: `keepsColdOpen`, keys not paths.

## Design notes so far
- Next 16.3.5's segment-cache scheduler (`node_modules/next/dist/client/components/segment-cache/scheduler.js`) has priorities Intent (hover/touch) > Default > Background, with no public API to set one. Links get Default; a hover or touch gets Intent.
- Candidate approaches, to read the scheduler for before choosing:
  1. Today's task-row `<Link prefetch={false}>`, then `router.prefetch(href)` for the rows once the bar links' prefetches have completed. Needs a reliable "done" signal, not a timer; e.g. the scheduler's own queue drained.
  2. Mount Today's in-content links' prefetch after the shell's bar has prefetched, through an `AfterPage`-like gate.
  3. Keep the order and change the SW key so the row-first form also keeps the bar-first answer. Ruled out: the payloads differ structurally.
- Watch out for:
  - the task-row instant skeleton on a cold Worker (529's "task row" step) must stay instant;
  - no added reads;
  - no first-load JS growth.

## Proof required (advisor)
- Red without / green with, at `--repeat-each` ≥ 20 on mobile, Owner + Admin.
- A same-machine A/B with read-log diff for /today (Owner, Admin), plus the prefetch timeline before and after.
- No added reads, no first-load JS growth.
- Mechanism written in IDEAS and must-know.

## Also in this PR (advisor, from the #201 review)
- ci.yml main-skip lookup: accept only check runs from the CI workflow (`app.slug == "github-actions"` and the CI check suite / workflow name), so a same-named check from another workflow can't satisfy the skip. Unit test in `tests/ci-shards.test.ts`. This needs #201's ci.yml, so merge main after #201 lands.
