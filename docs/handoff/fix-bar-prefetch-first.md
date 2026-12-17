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

## Built (3 Dec 2026, local commits, not pushed)
- `src/core/ui/navigation/tab-prefetch-gate.ts`: a module store. `expectTabPrefetch(href)` (called by `usePrefetchTabs` before its `router.prefetch`), `watchTabPrefetch(pathname, headers, send)` (called from `nav-progress.tsx`'s `window.fetch` wrapper for every `next-router-prefetch: 1` request: a loading-boundary prefetch, i.e. a state tree and no segment header, opens its gate as it leaves; a `/_tree` that fails or is not ok opens it too), `openAllTabPrefetchGates(reason)`, `useTabPrefetchLeft(href)` (`useSyncExternalStore`, server snapshot false; no href = always open, no re-render). An href never expected is open; once open, open for the document. Every gate opens on the first `pointerdown`/`keydown` (capture, once), `offline` (or already offline), `pagehide`, any navigation `nav-progress` begins, and data saver (`usePrefetchTabs` expects nothing then).
- Opt-in `waitForTab` on `DrillLink`, `ListRow`, `TaskRow`, `ApprovalPersonRow` (via the new client `core/ui/composites/tab-gated-link.tsx`, as that row is a server component with a plain `Link`), `RiskRows` (task rows only), `WeekBlocks`/`ThisWeek` (event and deadline rows). Passed only from `today/owner-today.tsx` (This week, Attention, the Owner's own task rows) and `today/admin-today.tsx` (This week, Issues, Needs you and My tasks task rows), each with `TASKS_TAB = "/tasks"`. When shut, the link's `prefetch` is `false`; the tap is a `Link`'s as ever (pre-hydration hold and `TaskTapSkeleton` untouched).
- Tests: `tab-prefetch-gate.test.ts` (14: un-expected open; loading prefetch left, before or after `expect`; `/_tree` not ok and failed; another address and the `/_tree` itself keep it shut; listeners hear an open once; pointerdown, keydown, offline, pagehide, already offline, navigation, data saver). `e2e/bar-prefetch-first.spec.ts` (Owner, installed, mobile): (i) order + the worker's answer + (ii) kept `/tasks` key is form B; (iii) a row tapped while the gate is shut (the bar's `/tasks` `/_tree` held) opens its task with `loading-task` drawn. `instant-skeleton.spec` 529 test: `keepsColdOpen` guard before the warm visit's bar tap.

## Proof (local, this container, mobile, `--workers=1 --retries=0`)
- 529 "bar tab, task row, back and …" `--repeat-each=20`, with the guard: **without the gate** (src at main, stashed) Owner **14/20** (6 red, all at the guard, every kept `/tasks` key form A: `tasks` null, `(list)` "refetch"), Admin **20/20**. **With the gate** Owner **20/20**, Admin **20/20**. Task row tap → skeleton (Admin, with the gate, 20 runs) 150–236 ms; bar tab 150–168 ms; all within 300 ms on the Owner's 20 too.
- `bar-prefetch-first.spec` `--repeat-each=20` with the gate: 40/40. On main's src (10 repeats): the order test 1 red ("before any task row's"), the shut-gate tap test 1 red (a row prefetched while the bar's tree was held).
- Related specs on the branch: `instant-skeleton`, `pre-hydration`, `dashboards` (65 passed, 4 skipped), `today-v32`, `today-routine` (6 passed).
- First-load JS (`pnpm budget`, main → branch): `/today` 654.1 → 632.6 KB (19 → 18 files; gzip 207.3 → 199.5), `/my-day` 650.5 → 629.0 KB; every other route +1.3 to +2.0 KB raw (+0.2 to +0.3 KB gzip: the gate in the shared navigation chunk). No budget raised.
- Not done here: the same-machine A/B of /today (the main session runs it). The ci.yml main-skip item above is still open (needs #201).

## Uncertain
- `/tasks/requests` (Admin's Needs you) and `/tasks/all?person=…` (the Owner's "+n more · My tasks") are links under the `tasks` segment too and could hold it the same way; left unchanged (the design gates `/tasks/<id>` rows only).

## Decisions (advisor, 3 Dec)
- The opt-in scope is accepted: every Today row that links to `/tasks/<id>` (Owner: ThisWeek, ApprovalPersonRow, RiskRows; Admin: ThisWeek, TaskRow in Needs you and My tasks, RiskRows) and nothing else.
- The first-load JS is accepted as is: /today and /my-day are smaller; other routes are +0.2–0.3 KB gzip; no budget raised. Don't lazy-load the gate, since that would delay it.
- The A/B for /today is this PR's own `speed-ab` job (Owner, Admin, Crew; same machine; read-log diff).
- Also in this PR: the main-push shard skip trusts only the CI workflow's own check runs (#201 review; `tests/ci-shards.test.ts`).
- Push queue: after v3.6, v3.5 and v3.7, unless the advisor moves it up. Before the push: merge the latest main and run `pnpm check`. The PR run is then the only run.
