# MaxOff: instructions for Claude Code

MaxOff is the **internal operations and control system for Pixora Clips**. It covers attendance, leave, staff tasks with acknowledgement and approvals, clients, client work (projects → cycles → items), notifications, dashboards, Owner-only revenue and reports. It's internal and invite-only. **Clients never log in.** The business timezone is **IST**.

## Production is live (since 2026-10-01)
**`https://app.maxoff.in` is in daily use by the Pixora Clips team** (the Owner, Admins and Crew): real attendance, leave, comp leave, expense claims, tasks and client records. Every change is a change to a running business.
- **Migrations are expand-only, across releases too.** Never drop, rename or rewrite data in place; never edit an applied migration.
- **Nothing reaches production except a `v*` tag on a `main` commit with green CI, approved by the Owner** (the `production` environment's required reviewer). **Merges to `main`** are done by the advisor session (owner decision 2026-10-07), only once a PR meets its bar: docs, green CI; code and phases, a full run with every Playwright shard run and green, the review's must-fix items fixed and, for a phase, the Owner's phone walk passed. Never with a bypass. **No session tags `v*` or approves a production deploy: those are the Owner's alone.**
- **Never run a seed, reset, `migration repair` or hand-written SQL against production**, and never test with production accounts or data. Local, the phase preview and staging come first.
- **Nothing is deleted.** Records are archived or cancelled with a reason (invariant 9).
- **User-visible changes get the Owner's phone check** before a release, and the Owner is told what the Crew will notice. **One walk, on the release's preview** (owner 2026-12-03): once staging is green and its smoke check passes, the Owner tags without a second staging walk.
- **A bad release is fixed the same day**: roll back the Worker in Cloudflare or fix forward with a new tag; say so in PROGRESS.

## Read before any work
1. `docs/PROGRESS.md`: the short status board (who is on what, what waits on the owner). **Always read this first.** Then your branch's handoff `docs/handoff/<branch>.md` and `docs/handoff/must-know.md` (local stack, CI and test gotchas).
2. `docs/ROADMAP.md`: only your version's section. Work on one task at a time.
3. Never read whole: `docs/archive/` (history: grep it), `docs/IDEAS.md` (grep), `docs/decisions/kickoff-decisions.md` (only your phase's block). Use `grep -n` / `graphify query` and read the lines you need.
4. Only the sections your task needs from:
   - `docs/PRODUCT.md`: what and why (it wins over everything in `docs/research/`)
   - `docs/PERMISSIONS.md`: who can see and do what
   - `docs/WORKFLOWS.md`: states, transitions, jobs, notification recipients
   - `docs/DATA-MODEL.md`: the authoritative tables
   - `docs/ARCHITECTURE.md`: how to build it
   - `docs/decisions/`: ADRs. Don't contradict one without writing a new ADR.

## Business invariants (never break these)
1. Roles are exactly **Owner (one) / Admin / Staff**. Job titles are data, not permissions. The Staff role is **shown to people as "Crew"**: a label only, read from `ROLE_LABELS` (`src/core/lib/role-labels.ts`), never typed into a screen; the value, permission keys, RLS and these docs stay `staff` / Staff.
2. **Money is Owner-only**, in Owner-only tables, readable only through `modules/revenue`. Never in Admin or Staff payloads, Realtime, search or exports. **One exception:** a member's **own** expense claims (`modules/expenses`), visible to that member and the Owner only, never to Admins (ADR-0007 amendment 2026-09-27).
3. **Revenue counts only for approved project items (approved by the Owner, or by the client's Admin).** Staff tasks carry no revenue. (Kickoff 7 amendment C, owner 2026-10-08: "Admin can tick the projects as done and closed, and that will add to the revenue without owner's intervention"; the amounts themselves stay Owner-only, invariant 2.)
4. **Client work and staff tasks are separate** (ADR-0005). The only link is a task's optional client *label*. Staff never see client records or progress.
5. **Approval route:** Done → (approving Admin, if any and not an assignee) → **Owner**. Final completion is always the Owner's.
6. **Every assignee acknowledges** ("Task Noted"). Only the **primary owner** marks Done.
7. Attendance and leave are decided **only by the Owner**. History is never overwritten, and corrections sit alongside the original.
8. **IST everywhere** through `app.today_ist()` / `core/time`. Never `new Date()` or `now()::date` for business dates.
9. **Never destroy history:** archive, cancel with a reason, and add history rows. Permanent delete is Owner-only.
   Submitted work is **never re-encoded** (originals stay full quality; previews are separate), and a local copy is deleted only **after** its Google Drive copy is confirmed (ADR-0010).
10. Don't invent business rules. If WORKFLOWS or PRODUCT don't cover a case, **ask**.

## Engineering rules
1. **Customization is data.** Task types, stage presets, job titles, holidays, custom fields and templates live in tables. Code depends only on the enums in DATA-MODEL §0.
2. **Modules are isolated:** `app → modules (index.ts only) → core`. **One exception:** `app/` imports a module's **client** components one file at a time from `components/` (the barrel exports none; ADR-0011 amendment). `data/`, `domain/` and `actions/` are still reached only through `index.ts`. Core never imports modules. Lint enforces all of this.
3. **Only `data/` layers touch the database:** `src/modules/*/data/` plus the core areas that own tables (`core/db`, `core/auth`, `core/activity`, `core/lists`, `core/custom-fields`, `core/notifications`, `core/storage`, `core/drive`). Lint enforces the list; type-only imports are fine anywhere.
4. **Workflow changes go through Postgres transition functions** (ADR-0006): permission + scope + state check + change + `activity_log` + notifications in one transaction. State columns are never updated directly.
5. **Plain edits:** server action = zod → `requirePermission` → repository → revalidate → `Result`. Auditing is done by the `audit_row_change()` trigger. **Actions stay thin** — no business logic in an action, and `modules/*/domain` never imports React, Next or DOM APIs (ADR-0011, lint-enforced).
6. **RLS on every table** in the same migration that creates it, with **pgTAP tests for each role** (allowed and denied). Every transition function gets pgTAP tests for each path.
7. **Migrations are append-only** (`pnpm db:new <name>`). Never edit an applied migration. Update `DATA-MODEL.md` first.
8. **Custom fields only through `src/core/custom-fields`.**
9. **TypeScript strict:** no `any`, no `@ts-ignore` without a written reason. Types come from `pnpm db:types`.
10. **No secrets in code or chat.** New environment variables go into `.env.example` with a comment.
11. **Phone = native app.** Every screen, overlay and in-page control follows the native navigation model (ARCHITECTURE §14.2): back closes the top layer, history holds only real drill-down, view controls never add history.
12. **First glance, then depth** (PRODUCT §2): a tab's first screen answers the role's question and holds today's actions; detail is one tap deeper, never more than two.

## Commands
`pnpm dev` · `pnpm typecheck` · `pnpm lint` · `pnpm test` · `pnpm test:e2e` · `pnpm db:test` (pgTAP) · `pnpm build`
`pnpm check` = typecheck + lint + format + unit + db tests + build + first-load JS budget. **It must pass before any commit.**
`pnpm db:reset` · `pnpm db:new <name>` · `pnpm db:types` · `pnpm budget`

> `check` = typecheck + lint + format:check + unit tests + pgTAP (`db:test`, needs Docker and `pnpm db:start`) + build + `budget` (first-load JS per route against `bundle-budget.json`, 2.8). Playwright stays **outside** `check` on purpose (a gate that takes minutes gets skipped): run `pnpm test:e2e` when a flow changed; CI runs it as its own job. No stub scripts: a command is in `check` only once it really runs.

## Definition of Done (every task)
- [ ] `pnpm check` passes. New logic has unit tests, new tables have RLS tests for each role, new transition functions have tests for each path, and new flows have Playwright tests.
- [ ] **Every route that loads data has its own `loading.tsx` whose skeleton traces that screen** (ARCHITECTURE §14.1): same row height, line count, column positions and status-chip placement, so nothing moves when the data arrives. A generic skeleton is not acceptable.
- [ ] The UI has loading, empty, error and permission-denied states, and forms show validation messages. Every screen meets the **mobile standard** (ARCHITECTURE §14.1: safe areas, 16px inputs, 44px targets, bottom-sheet dialogs, sticky primary action, cards instead of tables) at 375px and 430px — mobile is a first-class layout for every role, not only for Staff.
- [ ] Every new screen, overlay and view control follows ARCHITECTURE §14.2 and has an installed-mode back-gesture Playwright spec at 375px and 430px.
- [ ] Actions follow the colour rule (ADR-0015, `docs/DESIGN.md`; owner option A, 6b.8): one solid commit action per layer, neutral for Save/Create/Send; red only for urgent or destructive, destructive confirmed with a named red button, red never decorative.
- [ ] Every mutation is audited (a transition function or the audit trigger). Notifications follow WORKFLOWS §9.
- [ ] Docs are updated: your branch's handoff `docs/handoff/<branch>.md` and your one row in `PROGRESS.md`, the task is ticked in `ROADMAP.md`, and DATA-MODEL / WORKFLOWS / PERMISSIONS / an ADR if something changed.
- [ ] No `console.log`, no commented-out code, and no TODO that isn't also listed in `docs/IDEAS.md`.
- [ ] **Speed gate before every release** (owner 2026-10-22: "every release we need to ensure that the app stays fast"; after v1.7.0 the team felt it slow). Before READY FOR OWNER, run the Preview workflow's `perf-probe` on the release branch **with the staging before/after** (staging = the live release), signed in as Owner, Admin and Crew. **Scope (owner 2026-11-14, "don't take longer because of the checks"):**
  - probe **the routes the release touches** (changed pages, their layouts and any read they share), for **each role that opens them**;
  - probe **every route for every role** only when the release changes the shared layout, a shared read, or a screen every role uses;
  - **no India check before release** (owner 2026-12-02): India speed is measured from the team's real phones in production (real-phone timing, timings only, kept 30 days). The day after each release the advisor compares it with the release before; a slowdown is fixed or rolled back the same day. Until real-phone timing ships, the owner waives the India check per release;
  - a slow route is re-probed automatically under the two-run rule.

  **Gate method (owner 2026-12-03):** the pass/fail comparison is the **same-machine A/B** (release head vs its merge base, production builds behind the +150 ms proxy, measure seeds, `perf-probe --pair`, read-log diff), run in CI for Owner, Admin and Crew in parallel beside the full run; reads must be identical apart from the release's intended changes. One CI probe of the touched routes against `main-maxoff-staging` remains, for the 600 ms TTFB cap only. The two-run rule below applies to that probe.
  The gate: every route's warm TTFB p50 ≤ 600 ms from CI, and ≤ 300 ms on the team's real phones the day after (TTFB is judged against these caps only; a TTFB rise under the cap is a warning, not a failure); **no route's finished page (last byte) slower than the live release** by more than 100 ms, or by more than 10 % and at least 50 ms (fresh and kept-alive; owner option A, 2026-11-11); tap → skeleton ≤ 300 ms (`instant-skeleton` green in the full CI run); first-load JS budgets never raised; no new read added to a shared layout. The probe table goes into the READY post and the release notes. **A slowdown blocks the release** until it is fixed at the cause. **Pairing and repeats (owner, confirmed 2026-10-29):** the comparison is **paired against a preview of `main`** (`main-maxoff-staging`, rebuilt from `main`; never the stale `main-preview` branch) (the same probe, the same time, the release branch beside `main`), and a route counts as slower **only if it is slower in two consecutive runs** (one slow run is re-probed, never waived).
- [ ] **The in-app guide ("How MaxOff works", `src/modules/guide`) is up to date** (owner 2026-10-15: "it should be up-to-date, so I can tell the team to refer to it"). Any user-visible change (a new or changed screen, button, wording, rule or permission) updates the guide content for every affected role in the same task. **Pictures are retaken once per release, before READY** (`pnpm guide:screenshots` for every topic the release touched, in one run inside its daytime window), not per task (owner 2026-11-30). **No release is READY FOR OWNER unless the guide matches the release**: the release review checks it, and the walk script includes opening the guide for the changed topics.
  Owner 7 Dec 2026: guide pictures are paused for every version until MaxOff is complete; the text is still updated per task; all pictures are retaken in one run at the end.

## How to work
- **One roadmap unit per session** (ROADMAP groups a phase's tasks into units; `/run-phase` builds a phase one subagent per unit). Plan first. **Proceed without waiting when the phase's kickoff (`/kickoff-phase`, the "Kickoff N decisions" block in `docs/decisions/kickoff-decisions.md`) settled every business question the unit raises; otherwise plan and wait for approval** before editing files.
- **Stop and ask, only on:** a business question the kickoff did not settle; tests red after two fix attempts; a new ADR, or one that would be contradicted; anything touching money, permissions or RLS beyond the unit's plan; anything touching production (`deploy.yml`, `v*` tags, production secrets or environment); an unexplained failure. Never make a test pass by raising a timeout, adding a retry, skipping or weakening it.
- Stay inside the unit. Put ideas and discovered issues at the end of `docs/IDEAS.md`, dated.
- Use subagents for broad searches and reviews to keep the main context small.
- **Plugins (owner 2026-10-16; advisory, never above these rules):** before writing code against a library or platform API (Next.js, React, Supabase, Cloudflare/OpenNext, Playwright, zod…), look up the **current, version-specific docs with Context7** when it is available, instead of relying on memory. **21st** is for UI *inspiration only*: never paste its components in; rebuild any idea with MaxOff's own `core/ui` primitives, tokens, colour rule, mobile standard and §14.2. Graphify may map the codebase for broad tasks to save reading. A plugin that suggests breaking a rule here loses.
- **Premium UI, every UI task (owner 2026-10-16: "make use of all the good UI plugins to get premium UI across MaxOff"):** the design tools serve MaxOff's own design system and rules, never replace them. **Before building** a new or reworked screen: shape it with **Impeccable** (direction, hierarchy, layout) and **frontend-design**, glance at **21st** for ideas only. **Before calling the unit done:** **Impeccable** critique + polish (spacing, typography, alignment, motion, empty/loading/error states), **design:ux-copy** (every label and message says what happens, in plain words), **design:accessibility-review** (contrast, focus, 44 px targets, labels). **Once per release, in the review:** **design:design-critique** and an Impeccable audit across the release's screens, plus **design:design-system** to keep tokens and components consistent. Usage: run the per-release passes once, not per commit.
- If context gets heavy in the middle of a unit, run `/save-progress` before anything else. At every unit boundary, update your handoff file `docs/handoff/<branch>.md` so a stop can resume.
- The real-phone gesture walk is **one per phase**, in `/review-phase`; the installed-mode Playwright specs stay per screen. Every Definition of Done item above is unchanged by this.
- Design plugins (Impeccable, design:*) are used **where the session has them**; in a cloud session without them, do the same passes by hand against DESIGN.md and say so in the READY post.

## How we ship (owner 2026-11-30: "minimize tokens, ship proper fixes and versions quicker, never a broken release")
Every quality gate above stays. What changed is how work flows, so finished work stops waiting:
- **Each version ships on its own tag as soon as it is ready** (walk passed, full CI green on `main`, speed gate passed). Versions are never batched behind one combined tag. The Owner tags; one release can follow another the same day.
- **One piece of work at a time (owner 2 Dec 2026: "proceed with one work at a time so that we don't face conflicts… make no mistakes and keep very minimal room for error").** One version or fix is built, checked and merged before the next starts; the advisor keeps the queue in PROGRESS. The final full CI runs on a head that already contains the latest `main`, and nothing is pushed after the green run the advisor merges on. Keep a version small: if it grows past one walk's worth of screens, split it.
- **No wasted test runs (owner 2 Dec 2026).** Push only when a change is ready for its one full run (batch commits locally behind `pnpm check`). One full CI per head: once a PR is open its `pull_request` run is that run, so never dispatch another; dispatch only before a PR exists. Cancel superseded runs at once. Docs-only commits never get a run of their own. Locally, run only the specs the change touches.
- **Merge `main` into your branch daily** (small, early conflicts instead of big late ones). The advisor merges green, walked work to `main` the same day.
- **One handoff file per branch: `docs/handoff/<branch>.md`.** Only that branch writes it. In `PROGRESS.md` each branch owns one row. On a `PROGRESS.md` merge conflict: take `main`'s file, re-apply your row.
- **A red that is not yours does not block you.** If the same test fails the same way on `main` (shown by a run of `main` or a same-machine A/B), it does not block an unrelated PR: the advisor merges, logs it in `docs/IDEAS.md` under "Flaky on main" and assigns its fix the same day. It is never skipped or weakened; a red that is yours is always fixed first. **Standing OK (owner 2026-12-03):** when a red test is already listed under "Flaky on main", the advisor may re-run that run's failed jobs **once**, without asking, and logs it in IDEAS; a second red, or any test not on the list, goes to the owner.
- **Builders report live to the advisor (owner 2026-12-01):** every builder sends the advisor session a short `send_message` each time it starts or finishes a step (merge, check, push, CI dispatched and its result, each probe and its result, screenshots, READY), and at once on any question, red or blocker. Post on #89 only if a message would wait on a permission prompt, and never stop working to wait for it.
- **The owner is asked once a day:** the advisor batches every owner question, walk and check into one message (PROGRESS "Waiting on the owner"). Builders never wait on an answer they could get from the kickoff blocks or the docs.
- **Tokens:** read only what the task needs (sections, grep, `graphify query` for cross-layer questions; `graphify update .` after switching branches). Mechanical work (merging `main`, reading CI logs, distilling docs, moving notes) goes to a cheaper-model subagent. Never read `docs/archive/` whole. No session logs in PROGRESS.
