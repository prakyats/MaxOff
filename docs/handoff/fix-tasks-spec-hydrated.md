# fix-tasks-spec-hydrated

**Brief (advisor, 2 Dec 2026):** `tasks.spec.ts:1000` [mobile] reds on `main` (push CI 46833691502 on 7ab3aa3c, shard 6): the stage tick's `data-done` stayed "false". Writes are never held before hydration (by design), so the spec waits for `hydrated(page)` before the first tick; sweep `tasks.spec` for other goto-then-commit gaps; log the flake and the "show a commit control as not-yet-ready before hydration" option in IDEAS. Small PR, after `fix-live-refresh-move-race`.

## Status
- `tasks.spec`: `await hydrated(page)` after the 12 goto-then-act places (the tick, Approve ×3, Request changes, Noted, Task actions ×3, Add stage, Add field).
- Settings link taps (advisor's option (1)): `hydrated(page)` after `goto("/settings…")` before a row-link tap in 8 specs, 12 places (expenses:377, task-requests:337 and the sweep).
- `where-work-is-stuck.spec:97`: the summary is measured once visible.
- `owner-assignee.spec:60`: `expectTapTarget` measures at rest (`animationsSettled`); the layout is exactly 44 px, the 43.99994 was a mid-slide fractional translate.
- IDEAS: the fixed flakes, `phone-inp:91` (Flaky on main, with the A/B), and the two owner options (a not-yet-ready commit control; holding drill-down links).
- **Next:** after #193 merges: merge the latest `main`, `pnpm check`, the touched specs locally, ONE push, the PR (its run is the only run); no speed check (specs and docs only).
