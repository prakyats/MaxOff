# Runbook: phone speed (the day after a release)

How fast MaxOff opens on the team's own phones, compared with the release before. **Owner, 2 Dec 2026:** real-phone
timing instead of the India check; timings only, no person identified, kept 30 days. CLAUDE.md's speed gate asks for
this look the day after each release; a slowdown is fixed or rolled back the same day. How it is measured, and what
is never sent: ARCHITECTURE §18.4.

## What the numbers are

| Name in Sentry | What it is | Judge it against |
|---|---|---|
| `screen.first_answer` | From the tap to the server's first byte | **300 ms** (the cap, for a warm server) |
| `screen.finished` | From the tap to the whole answer being in (the release rule's "finished page") | The release before: slower by over 100 ms, or by over 10 % and at least 50 ms |

Each time carries four labels: **`screen`** (`/tasks/:id`: a pattern, never a record), **`version`** (`v4.10.0`),
**`how`** (`tap`, or `launch`: the app being opened, or any other page load in full, such as the first tap after a
release) and **`server`** (`warm`, or `cold` while the server was only just starting). Use the **median (p50)**: one phone
in a lift moves an average, not a median. **The cap is for taps:** a launch also finds the server and connects to it.

**Not in them:**
- **A back.** The phone shows its own copy at once, so an installed app's Home tab is seen mostly as launches. **But a back
  after something was saved waits for the server, as a tap does: that wait is common, and nothing measures it yet.**
- Laptops.
- The screens only the Owner opens (revenue and the other reports, most settings), whose name would say who it was. The
  release's own speed check covers those.

## The quick way: the job

GitHub → **Actions → Phone speed → Run workflow**. It prints the newest version beside the one before it, or beside the
version you give it as **against** (when two went out on one day, compare with the last one that ran for a while):
first answer, finished, finished before, and "slower" or "over the cap". **Its first line says how many screens it could
judge**; "few" means under 20 openings, not judged, and the day after a release that is common. It also names the screens
opened often before and **not once since**: broken, moved, or just not opened yet, so open one yourself. It shows times
and never how often a screen was opened, because this repository's logs are public.

- It needs `SENTRY_AUTH_TOKEN` (GitHub `staging` environment) to have **`org:read`** (`docs/runbooks/secrets.md` says it
  has). A **403** means it does not: Sentry → Settings → Custom Integrations → a new internal integration with
  *Organization: Read* only, and its token as that secret (the Owner).
- **_(Unverified until its first run.)_** Sentry's docs don't show how a metric is named in a median, so the script
  tries two forms and prints Sentry's own words if it takes neither. Then fix `speedQueries` in
  `scripts/lib/phone-speed.mjs`; the page below works meanwhile.

## By hand, in Sentry

1. sentry.io → **Explore → Metrics**, project **maxoff**, environment **production**, last **14 days**.
2. Metric **`screen.finished`**, aggregate **p50**, group by **`screen`** and **`version`**.
3. Filter `how:tap server:warm`.
4. The same with **`screen.first_answer`** for the cap.

_(The menu names follow Sentry's docs of Dec 2026, not checked in this account. Correct this file if they differ.)_

## When a screen is slower

1. Is it enough openings (20 or more in each version), and more than a day of them? A quiet Sunday is not a slowdown.
2. Did `first_answer` grow? Then the server or the reads the screen waits for first are slower. If only `finished`
   grew, a part that streams in after them is slower, or the answer is bigger: compare the release's reads (the speed
   A/B's log). Neither says how long the phone takes to draw it: that is `pnpm budget` and the tap checks.
3. `server:cold` growing on every screen at once is the Worker starting more often, not the release's screens.
4. Fix forward or roll back the same day (CLAUDE.md, "Production is live"), and say so in PROGRESS.

## When something looks wrong

- **No times at all:** they are sent when the app is **put away**, not as screens open, and by phones only. Open MaxOff
  on a phone, tap two tabs, switch to another app, wait a minute. In DevTools (phone view, touch) the request goes to
  Sentry's ingest host as the tab is hidden.
- **Any label beyond the four, or a screen with an id in it:** a bug, and the first thing to fix (invariant: no person
  identified). `scrubMetric` in `src/core/observability/screen-speed.ts` is the gate.
- Local runs and CI send nothing (no DSN). Staging and previews send under the environment `staging`.
