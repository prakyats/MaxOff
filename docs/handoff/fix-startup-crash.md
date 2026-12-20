# fix-startup-crash (advisor, 20 Dec 2026)

Small fix branch from main 877612e (after #240). **Local only until v6.5 merges**; then one push on the
advisor's "push approved <branch> <sha>", one PR run, speed A/B (no read changes expected).

## The four steps
1. **Start-up.** Worker upload (`wrangler deploy --dry-run --env staging`): main 877612e 34,408 KiB /
   gzip 7,492 → branch 28,901 / gzip 6,154.
   - `wrangler.jsonc` `"keep_names": false` (step 2, −1.2 MB).
   - `patches/@opennextjs__cloudflare@1.20.6.patch`: the Turbopack externals plugin added the
     `@vercel/og` node→edge rewrite unconditionally, pulling resvg/yoga wasm (~2.4 MB) into every
     Worker; it is now added only when a traced file includes `@vercel/og`. MaxOff has no og route.
   - `core/observability/server.ts`: `WORKER_IDLE_INTEGRATIONS` (Http, NodeFetch, OnUncaughtException,
     OnUnhandledRejection, ChildProcess, ProcessSession, ConversationId) are dropped beside the unsafe
     ones; capture is unchanged (InboundFilters, FunctionToString, LinkedErrors, RequestData,
     NodeSystemError, Console kept).
   - Metric: wrangler's "Worker Startup Time" is CF's one start-up CPU sample at upload (main read
     85/95/24/18 ms at the same size: noisy). The dashboard P99 is real cold starts (script load +
     parse/compile + global scope, wall time). `wrangler check startup`: global-scope JS ≈15 ms; the
     rest is parse/compile of the script, so size is the lever. Route code already loads per request.
   - `withEntryReport`: a normal request never flushes (spec); an escaped exception still awaits the
     ≤2 s flush on purpose (waitUntil after a throw isn't guaranteed; that event is the 1101 report).
2. **`__name is not defined`** (next-themes inline script on /login): wrangler's esbuild keepNames
   wrapped 32,355 functions with `__name`, including the stringified theme script. `keep_names: false`
   → 0. Specs: `tests/wrangler-keep-names.test.ts`, `e2e/auth.spec.ts` "runs its scripts without an
   error".
3. **Stale tabs** (advisor: option C, the 8 Dec rule stands: never reload by itself).
   `AfterPage` and the sidebar tooltips loader used to swallow a failed import; they now call
   `reportLazyFailure` (`core/ui/lazy/lazy-failed.ts`, a window event, so a loader imports nothing:
   the first try imported the notice's store and cost /upload 15 KB gzip), and `AppUpdatedNotice`
   turns on "MaxOff was updated · Reload" when it is a stale-deploy error (`announceIfStale`). Other
   lazy imports already reached the window listeners or `error.tsx`. The public `/upload` page has no
   notice (not in the (main) layout), so its engine preload is unchanged. Spec `e2e/stale-chunk.spec.ts`
   (tooltips test red before, green after).
4. **tasks.spec:692** was a layout shift, not a stale popstate: "Checking their day…" disappeared when
   the check answered and the reminders summary moved up under the pointer. The line keeps its place
   now (`task-form-dialog.tsx`), spec in `e2e/tasks.spec.ts`; IDEAS "Flaky on main" entry added.

## State
Commits: d7ddeb1 (step 4), d800173 (step 2), 0713d81 (main merge), 28a75fa (step 1), step 3 + docs.
`pnpm check` green (local pgTAP needs a `pnpm db:reset` after e2e runs). Touched specs green
(stale-chunk, auth, sidebar-rail, tap-feedback; tap-feedback's 100 ms timing tests need `--workers=1`
locally).

## Next
After v6.5 merges: merge main, `pnpm check`, ask the advisor for the push; PR body gets the bundle
numbers, the preview upload's start-up time, and the A/B.
