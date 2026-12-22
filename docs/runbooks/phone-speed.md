# Runbook: phone speed (the day after a release)

How fast MaxOff opens on the team's own phones, compared with the release before. **Owner, 2 Dec 2026:** real-phone
timing instead of the India check; timings only, no person identified, kept 30 days. CLAUDE.md's speed gate asks for
this look the day after each release; a slowdown is fixed or rolled back the same day. How it is measured, and what
is never sent: ARCHITECTURE §18.4.

## What the numbers are

| Name in Sentry | What it is | Judge it against |
|---|---|---|
| `screen.first_answer` | From the tap to the server's first byte | **300 ms** (the cap, for a warm server) |
| `screen.ready` | From the tap to the screen's content being there | The release before: slower by over 100 ms, or by over 10 % and at least 50 ms |

Each time carries four labels: **`screen`** (`/tasks/:id`: a pattern, never a record), **`version`** (`v4.10.0`),
**`how`** (`tap`; `back`; `launch`, the app being opened) and **`server`** (`warm`, or `cold` for the first request after
the server slept). Use the **median (p50)**: one phone in a lift moves an average, not a median.

## The quick way: the job

GitHub → **Actions → Phone speed → Run workflow**. It prints a table of the two newest versions in the run's
summary: first answer, ready, ready in the version before, and "slower" or "over the cap". It shows times and never
how often a screen was opened, because this repository's logs are public. "few" means under 20 openings: not judged.

- It needs `SENTRY_AUTH_TOKEN` (GitHub `staging` environment) to have **`org:read`** (`docs/runbooks/secrets.md` says it
  has). A **403** means it does not: Sentry → Settings → Custom Integrations → a new internal integration with
  *Organization: Read* only, and its token as that secret (the Owner).
- **_(Unverified until its first run.)_** Sentry's docs don't show how a metric is named in a median, so the script
  tries two forms and prints Sentry's own words if it takes neither. Then fix `speedQueries` in
  `scripts/lib/phone-speed.mjs`; the page below works meanwhile.

## By hand, in Sentry

1. sentry.io → **Explore → Metrics**, project **maxoff**, environment **production**, last **14 days**.
2. Metric **`screen.ready`**, aggregate **p50**, group by **`screen`** and **`version`**.
3. Filter `how:tap server:warm`.
4. The same with **`screen.first_answer`** for the cap.

_(The menu names follow Sentry's docs of Dec 2026, not checked in this account. Correct this file if they differ.)_

## When a screen is slower

1. Is it enough openings (20 or more in each version), and more than a day of them? A quiet Sunday is not a slowdown.
2. Did `first_answer` grow too? Then the server or a read is slower: compare the release's reads (the speed A/B's
   log). If only `ready` grew, the phone has more to draw or load: compare the first-load sizes (`pnpm budget`).
3. `server:cold` growing on every screen at once is the Worker starting more often, not the release's screens.
4. Fix forward or roll back the same day (CLAUDE.md, "Production is live"), and say so in PROGRESS.

## When something looks wrong

- **No times at all:** they are sent when the app is **put away**, not as screens open. Open MaxOff, tap two tabs,
  switch to another app, wait a minute. In DevTools the request goes to Sentry's ingest host as the tab is hidden.
- **Any label beyond the four, or a screen with an id in it:** a bug, and the first thing to fix (invariant: no person
  identified). `scrubMetric` in `src/core/observability/screen-speed.ts` is the gate.
- Local runs and CI send nothing (no DSN). Staging and previews send under the environment `staging`.
