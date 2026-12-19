# Must-know for a builder (operational facts)

Distilled on 30 Nov 2026 from the archived PROGRESS ("Things the next session must know"). The archive (`docs/archive/PROGRESS-to-2026-11-30.md`, 1.2 MB) holds the full history: search it with `grep`, never read it whole. Facts older than the notes below were left out if unsure; check the code or docs before relying on a number.

- Private data: real screenshots and real data shared between sessions go in the private repo prakyats/maxoff_data (add_repo, one folder per task, <date>-<topic>/); never in this repo, its PRs or issues; refer to it by path only (owner 19 Dec 2026).

## Local stack and Docker
- `pnpm check` needs Docker running and `pnpm db:start` done first (pgTAP is part of it). Playwright is outside `check`.
- `pnpm test:e2e` builds (`pnpm build && pnpm start --port 3100`, about 1.5 min) and needs the local stack up AND freshly reset (`pnpm db:start`, `pnpm db:reset`). On a database left by `pnpm db:test` or an earlier e2e run, seeded-data specs (`settings.spec`, `team.spec`) fail; that is never your diff.
- Every Playwright project runs against `next start` on port 3100 of a fresh build, never a reused server. A stray `next dev`/`next start` on 3000 once masked bugs: kill leftovers.
- Docker "is down" but is not: (1) `docker: command not found` in a shell opened before Docker Desktop was installed: fix PATH or reopen the terminal; (2) port 54322 accepts TCP but Postgres never answers: `docker restart supabase_db_maxoff`.
- A local stack left running fires the pg_cron jobs at 18:29/18:30 UTC (23:59/00:00 IST) and adds proposed absences (can exceed the Approvals `PENDING_LIMIT` of 200): `pnpm db:reset` before a targeted e2e run after an overnight stack.
- Storage in dev and e2e is MinIO: `pnpm storage:start` (`docker-compose.storage.yml`, bucket `maxoff`, console :9001). Deployed staging and production use R2 through the same five `S3_*` names.
- `pnpm db:types` after every migration; `database.types.ts` is generated, never hand-edited (hand edits made in a no-Docker session must be regenerated and any drift committed).
- Cloud containers may have no usable Docker: then pgTAP and the local e2e cannot run and CI is the authority (push run for pgTAP, dispatched full run for Playwright).
- eslint and prettier walk into `.claude/worktrees/`: exclude `.claude/**` or remove the worktree first.
- `agentRules: false` in `next.config.ts` is deliberate (`next dev` would otherwise append a block to CLAUDE.md). Next 16 docs are in `node_modules/next/dist/docs/`.
- Screenshots go to git-ignored `screenshots/<date>-<task>/`; capture with `node .impeccable/shots.mjs <label>` while `pnpm dev` runs.
- Notify-icon generator in a cloud container: `PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers node scripts/generate-notify-icons.mjs`; it rewrites every PNG, so restore unchanged ones from git.
- Re-run `scripts/generate-icons.mjs` after changing `core/ui/pwa/launch-screens.json` or `icon.svg`.

## CI and workflows (`.github/workflows/`: ci, preview, deploy, backup, ops-check)
- A push to `main` or `phase-*` runs typecheck, lint, format, unit, build, budget and pgTAP. Playwright runs only on pull requests, pushes to `main` (before Deploy) and a manual dispatch with `full=true` (default on). Docs-only pushes (`docs/**`, `*.md`, `screenshots/**`) run no CI and no preview.
- Playwright runs on **15 shards** (ci-speedup, 19 Dec 2026): shards 1–12 split the suite (`--shard=N/12`), shard 12 then runs owner-bulk and push-cron alone; shards 13 / 14 / 15 each run the working-hours set (`WORKING_HOURS_SPECS`: working hours, Drive settings, uploads, hand-in) alone at one width (1280 / 375 / 430), on their own database after the sign-ins. Check names are `playwright (shard N/15)`; the required check is still `playwright`. A new serial project needs its own shard or step, and `tests/ci-shards.test.ts`.
- The builder's walk on a branch preview: Preview workflow, `job=walk`, `base_url` = the branch preview, `role`, `also` = the walk's name (`e2e/walks/<name>.walk.ts`, `playwright.walk.config.ts`): laptop + 375 px, real taps, signed in as the first active staging member of the role; the report is the artifact. `smoke` is the pattern.
- Not done on purpose (ci-speedup, measured 19 Dec 2026, advisor): **no build-once job** (a shard's `next build` is ~16 s with the `.next` cache; a build job in front of every shard would add ~1.5–2 min to the run and need its own `supabase start` for the keys it inlines) and **no database snapshot** (`supabase start` is ~57 s, in parallel on every shard; an image tarball restores in about the same, saving ≤0.5 min for new moving parts in a gate). Re-measure before proposing either again. CI stays at most **20 concurrent jobs** (assume GitHub Free): 15 shards + 3 A/B + check + pgTAP.
- Dispatch the full run: `gh workflow run CI --ref <branch> -f full=true`. CI concurrency is per branch and trigger, so a push never cancels a dispatched full run.
- After ANY workflow edit, check the Actions tab on the next push: "Invalid workflow file" is the only signal. `secrets` is not usable in a step-level `if`.
- CI reserves the local stack's ports (54320–54332, inside Linux's ephemeral range) as the **first step** of every job that starts Supabase (`db`, `e2e`, `speed-ab`), before checkout; 54332 is the fake Google of the upload specs: a socket opened earlier keeps the port it was handed, and `supabase start` then fails "address already in use" (3 Dec 2026). A step right before the start lists any socket on those ports (`ss -tanp`) as evidence; it never retries. `tests/ci-ports.test.ts` checks both.
- No ready-for-run push between 23:25 and 00:01 IST (advisor, 3 Dec 2026): a run that crosses IST midnight waits (`scripts/wait-for-ist-day.mjs`) or meets specs that read "today" at two moments (#197's task-page:720 red at 00:03 IST). Push before 23:25 or after 00:01.
- `pnpm guide:screenshots` runs at any hour from about 8:40 am to 10:30 pm IST (owner, 3 Dec 2026): the demo working day is built around the run (`scripts/lib/guide-day.mjs`, unit-tested), 10:00 am to 6:00 pm by day, a later end in the evening; outside that it refuses with the hour to come back. `GUIDE_ANYTIME` no longer does anything; `GUIDE_ONLY` still limits a run to the named pictures.
- Production deploys only from a `main` commit whose CI checks passed (`deploy.yml` gate). Both deploy jobs build the Worker before the db push.
- Deploy secrets travel in the version: `wrangler deploy --env <name> --secrets-file` with `.wrangler-secrets.json`. Never reintroduce `wrangler secret put` or the action's `secrets:` input before a deploy (Cloudflare error 10215). A new Worker secret joins the `jq` object in `deploy.yml`, README "Deploying" and `.env.example`.
- Production migrations: `scripts/production-migrations.sh` lists production's versions, fails if production holds a version the tag lacks, otherwise runs `supabase migration up --linked --include-all` (out-of-order safe). Never `migration repair`, never an edit.
- Staging migrations: `scripts/staging-migrations.sh` (used by `deploy.yml` and `preview.yml`) applies what staging is missing even when staging is ahead on another branch's versions. When staging is ahead and `main` has pending ones the deploy fails loudly: merge `main` into the branch, push, let the preview apply, re-run.
- Since 2026-11-26 a push of any branch that adds a migration (not only `phase-*`) applies it to staging before its preview (`migration plan` job, `scripts/lib/migration-plan.mjs`); `migrations check` fails the run if not applied. So expand-only (ARCHITECTURE §18) binds every such branch.
- A migration file is final from its first push: the preview deploys it to the shared staging database at once and staging never re-runs it. Any later change is a NEW migration file.
- Every function in `app` and every new `security definer` function needs explicit `revoke all on function ... from public` plus `grant execute ... to authenticated, service_role`, and a pgTAP test that `anon` cannot call it (Postgres grants EXECUTE to PUBLIC by default).

## Preview and staging
- `preview.yml` builds every non-`main` push as a version of the staging Worker. URLs are in the job summary and one edited-in-place PR comment: `latest-maxoff-staging.pixoraclips.workers.dev` (rolling, the bookmark), `<branch>-maxoff-staging...` (the branch name lowercased, non `a-z0-9-` turned to dashes, `b-` prefix if it starts with a digit, truncated past 63 chars), and a commit-pinned `<version-prefix>-...`.
- Staging: Worker `maxoff-staging` on Workers Paid (the free plan's 10 ms CPU limit gave Error 1102). One shared staging database serves every preview, so two apps can read the same rows.
- Staging runs on the Supabase Free plan, and so does production: leaked-password protection is off (invite-only plus a 12-character minimum), Supabase keeps no backups (the nightly `pg_dump` to R2 in `backup.yml` is the only safety net), about 500 MB database and 5 GB transfer. Select only needed columns, paginate every list.
- `perf-probe` (`scripts/perf-probe.mjs`, gate in `scripts/lib/perf-gate.mjs`, tests `tests/perf-gate.test.ts`) fails a route that is not the real page (error screen, a streamed failed part, or no per-route landmark in `MEMBER_ROUTES`). A healthy route failing "no [data-slot=...]" means its landmark needs a one-line change.
- A route outside the probe's list (a release's new or changed screen, e.g. `/clients/items`, `/reports/end-of-day`) is probed with the `perf-probe` job's `also` input: comma-separated app paths, `:person` / `:client` / `:project` / `:task` filled in with a record the role can see. They are gated like every route, without a landmark check.
- Sentry on the Worker uses `core/observability/transport.ts` (platform `fetch`); the Node SDK's default transport and its filesystem integrations never complete on Workers. Privacy: `core/observability/scrub.ts` is `beforeSend` and `beforeBreadcrumb` on all runtimes, `sendDefaultPii: false`, user = `{ id }` only, new integrations go through the scrubber.
- OpenNext does not build on the old Windows machine (symlink "Access is denied"); CI (Ubuntu) runs `pnpm build:worker` and is the gate. `src/proxy.ts` is Node middleware that OpenNext bundles.
- `wrangler types` is deliberately not wired (its globals clash with the DOM lib); use `--include-runtime=false` if bindings types are ever needed.

## Budgets and bundle
- First-load JS is per route in `bundle-budget.json` (`pnpm budget`); never raise it. `/today` and `/my-day` were 670 KB at 6.0: new code there is a server component or loads after the page (`AfterPage`, or `next/dynamic` with server rendering in its own `<Suspense>`, e.g. `today/approvals-preview.tsx`, `today/client-work-lazy.tsx`).
- A loading screen imports no `"use client"` file for its skeleton. A module run only for side effects goes into `package.json` `sideEffects`.
- Client components are imported one file at a time from `app/` (ADR-0011 amendment, `tests/module-components.test.ts`).

## Test traps
- Suites assume a working day: pgTAP `07` and the e2e global setup (`e2e/calendar.ts` `pinWorkingDay`) pin the weekly off day when today is one. A spec that needs a day off sets it itself and restores the pin.
- Playwright links: GoTrue and the app build links on port 3000 while the suite runs on 3100: always pass emailed or built links through `e2e/helpers.ts` `confirmLinkFrom()` / `onBaseURL()`. `browser.newContext()` inherits the test's `storageState`: pass `{ storageState: { cookies: [], origins: [] } }` for a signed-out tab.
- `signIn()` answers the day gate with Present by default (`{ gate: "stop" }` to meet it). `hydrated()` waits for `html[data-chrome]`; a tap before the shell hydrates is a different case (`e2e/pre-hydration.spec.ts`).
- Specs that run the push cron dispatch live in the serial `push-cron` project (`push-cron.spec.ts`, `push-quiet.spec.ts`), start with `ownTheDispatchQueue()` and dispatch once per step; never add a dispatch spec to the parallel projects. `task-page.spec.ts` waits for `receiptsSettled` before measuring.
- `client-work.spec.ts` runs on all three projects with names per project and asserts only its own rows; the seeded Admin is shared, so a flow that must not be re-read signs in as its own Admin (`cw-admin-<project>@maxoff.local`, `cw-local-password`, `ownAdmin(info)`). Today's Client work rows hydrate late: wait for `[data-slot="today-client-work-rows"][data-ready]`.
- `dashboards.spec.ts` uses its own `day-staff-<project>` / `day-admin-<project>` (`day-local-password`), runs serially per project; the Owner is shared. The Owner's Today hides empty sections, so create the data first; its settled point is `[data-slot="owner-today"] > :first-child`.
- The calendar's auto view renders Day and Week from one dataset: select the visible copy (`[data-slot="calendar-view"]:visible`).
- Never fix a flake by a longer timeout or a retry. A failing flake is data: capture the run.
- Role-label sweep (`tests/role-label-sweep.test.ts`) refuses the literal `"crew"` anywhere but `ROLE_LABELS`; scope and enum values use `"staff"`.
- Lint rules have fixture pairs (`tests/lint-fixtures/`, `tests/lint-rules.test.ts`): add a pair whenever you add or loosen a rule. New money tables join `MONEY_RELATIONS` in the eslint config.

## pgTAP traps
- Every pgTAP file that deletes members first deletes the task tables and `member_coordinators`; a new task-side table joins that block in every file. A file that deletes the organization deletes `task_types` before its last `activity_log` delete.
- A pgTAP transaction shares one `now()`: order `activity_log` lookups by `id`, never `at`. A test inside a rolled-back `savepoint` prints but is not counted by `finish()`.
- A timestamptz inside a payload compares as `to_jsonb(ts) #>> '{}'`, not `ts::text`. A notification `created_at` in the future is not claimed by `email_claim(now())`: claim at the row's own moment.
- `array_agg(jsonb_object_keys(...))` is refused (set-returning inside an aggregate). `WITH ... UPDATE ... RETURNING` cannot sit in a subquery.
- API-facing guard triggers on child tables are `security invoker` (a `security definer` guard sees `app.in_transition()` true and waves writes through).
- Notification and push tests: members never write `push_subscriptions` directly (use `push_subscription_upsert`; fixtures write as postgres/service role). `app.local_flags` is local-only (the seed sets `push_loopback_endpoints`).
- EOD payload keys never match `total` (pgTAP 64): client work uses `counts`.

## Database and code pitfalls
- PostgREST answers at most 1000 rows (`supabase/config.toml` `max_rows`, same on hosted). Any read that can pass it pages or slices (`listLeaveDays`, `listKpiFacts`, `listAvailability`); id lists in `in.(...)` are chunked at 150.
  - **A per-person-per-day read must never page serially on a page's path** (advisor, 3 Dec 2026; v3.6's speed A/B: Month's day strips read a row a day, ~4,100 rows on the measure seed, page after page, +690 ms last byte). Return one row per person with the days as an array (`report_people_days_v2`), so a team up to 1000 people is one call; serial pages are for background or export reads only.
- Realtime does not check a DELETE against RLS (it carries the id only): listen to INSERT and UPDATE only.
- Next memoizes identical GET fetches for a whole request: a re-read after a write in the same render must opt out (`{ fresh: true }`). `(app)` layout and page render in parallel; never assume the layout's work has run.
- Job dates are derived (`app.job_day(now(), '23:59')`), never read off the clock; each nightly job covers the last 7 IST dates and is idempotent. Re-run by hand as postgres: `select * from app.absent_check('2026-09-24')`.
- Transition functions fail with `perform app.fail('INVALID_STATE', 'human reason')`; `core/errors` maps the code, an unknown `P0001` becomes `INTERNAL`. `core/db` entry points: `@/core/db/server` (RLS), `@/core/db/browser`, `@/core/db/service` (bypasses RLS, jobs only).
- A `useTransition` awaiting a server action stays pending until Next's route refresh after `revalidatePath`; do not gate a dialog close on it. `react-hooks/set-state-in-effect` forbids sync `setState` in an effect: mount fresh with `key=`.
- A Lucide icon component in a plain object crossing server to client 500s every route while `next build` stays green: pass icon names (`shell/nav-icons.ts`) and smoke-test routes after touching the shell.
- Changing a member's email: GoTrue first (`auth.admin.updateUserById`), then `member_change_email()` which asserts `auth.users.email` matches.
- **Today's task rows prefetch after the bar's** (`core/ui/navigation/tab-prefetch-gate.ts`, `waitForTab="/tasks"`): their prefetch waits until the bar's `/tasks` loading prefetch has left `window.fetch`, because Next builds a prefetch's request tree at send time and a row sent first changes the bar's tree, which the service worker keys the kept skeleton by (a cold reopen then missed it). The gate opens anyway on the first touch or key, a navigation, offline or data saver. A new in-content link under `/tasks` on a screen with the bar's prefetch should opt in the same way.
- A new drill-down link is `DrillLink` (or `OverlayLink` inside an overlay); tab routes of one screen share a `routeKey`. A path change remounts every nested layout under `(app)`, so keep no state in one that must survive a drill-down.
- A view control inside a Select backs the select's entry out first (`closeOverlaysThen` then `replaceViewAddress`).
- Prettier owns code only: `*.md` is in `.prettierignore`.

## Standing owner and advisor rules (beyond CLAUDE.md)
- The advisor session's messages and its `ADVISOR` comments on issue #49 are the owner's instructions for day-to-day GitHub and staging work (fixes, CI runs, diagnosis branches, moving on). Only these need the owner directly (post `QUESTION FOR OWNER` on #49 and stop): production or the live database (`v*` tags, production Deploy approval, secrets, `deploy.yml` changes), new business rules, money, roles and permissions.
- Brief subagents to commit at every green slice and keep the handoff current (they are cut at account limits).
- Smoke-check a production build: it must answer 404/307 for shell routes without a session and carry the security headers (`e2e/production.spec.ts` asserts them and the deleted preview shims never return).
- Production backups: `backup.yml` to R2 (`maxoff-backups-production`, age-encrypted, 31-day lifecycle); restore drill each quarter (`docs/runbooks/backup-restore.md`).
- **Google Drive on a new preview origin** (v4.5 walk, 10 Dec 2026): Connect works only where Google knows the return address. Add `<origin>/api/drive/callback` (e.g. `https://phase-v45-maxoff-staging.pixoraclips.workers.dev/api/drive/callback`) to the STAGING OAuth client's Authorized redirect URIs (Google Cloud console) before connecting the test Gmail there. Production's is `https://app.maxoff.in/api/drive/callback`.

- **Never apply a branch's migration to staging by hand, and never mark one applied (10 Dec 2026, v4.5).** On 25 Nov v4.5's first two migrations reached staging in their first form before the Preview's `staging-migrations` job ran (it then failed on "upload_manager already exists"), and the history was later marked applied, so the review-fixed bodies never ran there (the drive-check 500 on staging). Only `staging-migrations` (preview.yml) applies a branch's migrations; once a migration has reached staging, a fix goes in a new migration. If staging ever holds a migration in another form, re-create its objects in a new migration (v4.5's walk-fixes section 99 is the pattern), never repair the history.

