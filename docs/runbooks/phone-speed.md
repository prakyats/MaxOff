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

**What it answers, and what to do:**

| It says | It means | Do |
|---|---|---|
| "Compared 9 of 14 screens with v4.10.0: none is slower. Held 11 of 14 to the 300 ms cap: none is over it." | A real answer | Nothing: write it in PROGRESS |
| "Compared … slower: /tasks" or "over it: /calendar" | That screen is slower for the team | "When a screen is slower", below, the same day |
| "Nothing to compare yet: no screen has 20 openings in both versions." | Too early | Look again tomorrow |
| "No version before v4.11.0 to compare with." | The first release with the timing: right, once | Wait for the next release |
| "No times from a released version yet: nothing was judged." | No phone has sent anything | "No times at all", below |
| "No times in v4.12.0 yet, though opened often in v4.11.0: /my-day." | Broken, moved, or just not opened yet | Open that screen on a phone yourself |
| A red run, "Sentry gave no times … **401** or **403**" | The key is missing, or may not read | The key, below |
| A red run, "… **400** …" or "200, but no row of it can be read" | Sentry does not take the query as written | Fix `speedQueries` in `scripts/lib/phone-speed.mjs`; the page below works meanwhile |

**Its first run is the first test of the query.** Sentry's docs don't show how a metric is named in a median, so the script
tries two forms. Compare one line of its table with the page below ("By hand"): the two medians should agree.

### The key (once, the Owner)
A key that can only read, so the one the deploys use stays as it is.
1. sentry.io → the organisation's **Settings** → **Integrations** → **Custom Integrations**. Make a new **internal**
   integration, name it `MaxOff phone speed`, give it **Organization: Read** and nothing else, and save it.
2. It shows a token: copy it. (An *organization token* from the Auth Tokens page will not do: it can only upload.)
3. github.com/prakyats/maxoff → **Settings** → **Environments** → **staging** → **Environment secrets** → **Add
   environment secret**. Name: `SENTRY_READ_TOKEN`. Value: the token. Save.

_(Sentry's docs of Dec 2026 give that menu and what the key needs; they don't name the buttons, so those may read a little
differently.)_ Without this key the job tries the deploys' one, which `docs/runbooks/secrets.md` says may read too.

## By hand, in Sentry

1. sentry.io → **Explore → Metrics**, project **maxoff**, environment **production**, last **14 days**.
2. Metric **`screen.finished`**, aggregate **p50**, group by **`screen`** and **`version`**.
3. Filter `how:tap server:warm`.
4. The same with **`screen.first_answer`** for the cap.

_(The menu names follow Sentry's docs of Dec 2026, not checked in this account. Correct this file if they differ.)_

## MaxOff's own count (from the release that carries `app-speed-data`)

The same phones also tell MaxOff itself, once, as the app is put away: the **first answer** of each tap a warm server
answered, counted by day, version and screen, kept 30 days, with nothing that says whose phone it was (ARCHITECTURE
§18.4, DATA-MODEL §9.z). It needs no key. The Owner's page for it is **Reports → App speed**
(`/reports/speed`). A new screen that more than one person can open needs a name there (`SCREEN_NAMES`; a unit test asks for it). The two should agree on first answers: the same taps are behind both.

**Laptops are counted there too** (owner 24 Dec 2026), in a list of their own; Sentry still hears of phones only. A laptop here
is a device with a mouse or a trackpad, whatever its window's width. Tablets are not counted. **Phones and laptops are never added
together**, not even to reach 20 openings: compare a list only with itself. A laptop sends when another tab or window covers MaxOff, and when the page is closed or reloaded.

**"In the last 7 days"** on a line or in its panel is every version of those days together, shown while no release has 20 openings
of that screen. It can hide that the newest release is slower: never judge a release by it.

**After a rollback** it goes on calling the higher number the newest release, until the fix's own version has 20 openings:
judge a rollback in Sentry, version against version.

## When a screen is slower

1. Is it enough openings (20 or more in each version), and more than a day of them? A quiet Sunday is not a slowdown.
2. Did `first_answer` grow? Then the server or the reads the screen waits for first are slower. If only `finished`
   grew, a part that streams in after them is slower, or the answer is bigger: compare the release's reads (the speed
   A/B's log). Neither says how long the phone takes to draw it: that is `pnpm budget` and the tap checks.
3. `server:cold` growing on every screen at once is the Worker starting more often, not the release's screens.
4. Fix forward or roll back the same day (CLAUDE.md, "Production is live"), and say so in PROGRESS.

## When something looks wrong

- **No times at all:** they are sent when the app is **put away**, not as screens open, and to Sentry by phones only. Open MaxOff
  on a phone, tap two tabs, switch to another app, wait a minute. In DevTools (phone view, touch) the request goes to
  Sentry's ingest host as the tab is hidden.
- **Any label beyond the four, or a screen with an id in it:** a bug, and the first thing to fix (invariant: no person
  identified). `scrubMetric` in `src/core/observability/screen-speed.ts` is the gate.
- Local runs and CI send Sentry nothing (no DSN). Staging and previews send under the environment `staging`. MaxOff's own
  count runs in every production build: each copy of the app keeps its own.
