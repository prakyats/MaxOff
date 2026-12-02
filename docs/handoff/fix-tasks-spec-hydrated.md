# fix-tasks-spec-hydrated

**Brief (advisor, 2 Dec 2026):** `tasks.spec.ts:1000` [mobile] reds on `main` (push CI 46833691502 on 7ab3aa3c, shard 6): the stage tick's `data-done` stayed "false". Writes are never held before hydration (by design), so the spec waits for `hydrated(page)` before the first tick; sweep `tasks.spec` for other goto-then-commit gaps; log the flake and the "show a commit control as not-yet-ready before hydration" option in IDEAS. Small PR, after `fix-live-refresh-move-race`.

## Status
- `await hydrated(page)` after each of the 12 goto-then-act places in `tasks.spec` (the tick, Approve ×3, Request changes, Noted, Task actions ×3, Add stage, Add field). Clicks and assertions unchanged. Openers the held-tap fix covers (New task, the bottom bar's tabs) are left as they are.
- `tasks.spec`: 55 passed locally (all projects).
- IDEAS: the flake (fixed) and the owner option.
- **Next:** push after (b)'s probes, full CI, PR (docs/test only: no probe needed).
