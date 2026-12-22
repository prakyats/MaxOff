# phone-speed: real-phone timing (handoff)

Branch from `origin/main` 2d43849 (v4.10.0), 22 Dec 2026. Local only until the advisor approves a push. The first piece
of v7.0 (its unit 1, "real-user speed"), taken out as its own small release (advisor's brief, 22 Dec).

## Decided
- **Owner, 2 Dec 2026** (CHANGE-LOG, CLAUDE.md speed gate): real-phone timing replaces the India check. Timings only, no
  person identified, kept 30 days, each release compared with the one before on the team's own phones.
- **Not here:** the Owner's "App speed" page (`docs/design/reports-final-locked.html`), a later piece with its own table.
  His words of 2 Dec also ask for "one small line at the end of Settings or Me": that comes with it, not now.

## What it is
ARCHITECTURE §18.4 has the design; the runbook is `docs/runbooks/phone-speed.md`. In short: two times per shared screen a
phone opens from the server by a tap or by opening the app (`screen.first_answer`, `screen.finished`), four labels (screen
pattern, version, how, server), sent to Sentry in one request when the app is put away.

| Part | Files |
|---|---|
| Rules (pure), and the list of screens timed | `src/core/observability/screen-speed.ts` |
| Browser half, loaded with the Sentry SDK | `src/core/observability/screen-speed-sdk.ts`, `client-sdk.ts`, `options.ts` |
| What a move says about itself | `NAV_ARRIVED_EVENT` in `core/ui/navigation/attributes.ts`, `nav-progress.tsx` |
| Per-tap session requests off | `BROWSER_UNUSED_INTEGRATIONS` in `client-sdk.ts` (its own commit) |
| The day-after job (its own commit, may be dropped) | `scripts/phone-speed.mjs`, `scripts/lib/phone-speed.mjs`, `.github/workflows/phone-speed.yml` |
| Tests | `screen-speed.test.ts`, `screen-speed-sdk.test.ts` (through the real SDK), `client-sdk.test.ts`, `options.test.ts`, `tests/phone-speed.test.ts`, `e2e/phone-speed.spec.ts` |

## Why not `phase-v70`'s version (`web-vitals.ts`)
- Google's LCP and TTFB exist only for a full page load. In the installed app nearly every screen opens by a tap, so
  most screens would have had no time at all.
- It sent the role: with one Owner that names a person.
- Its metrics carried the page's trace id, which error reports carry beside the member id (proved with the real SDK).
- So `web-vitals.ts`, `vitals-sdk.ts`, the `web-vitals` package and `docs/runbooks/real-user-speed.md` do **not** come over
  with the v7.0 re-fit.

## The independent review (22 Dec) and what it changed
It read the first version cold and said "don't push yet", then read the fixes and named a few more. Every finding was checked
on real pages first, then fixed. **First round:**

| Found | Now |
|---|---|
| The end was the bar's, which goes at the outline on 34 of 52 screens | The end is the later of the bar and the answer's last byte: `screen.finished` |
| A second visit to a screen was mostly dropped (an earlier visit's record answers to the same address) | Each visit has its own record (second round, below) |
| Some names say who it was: 19 screens only the Owner opens | Only `SHARED_SCREENS`, held to the pages and their permissions by a test |
| All the screens of one sitting shared a trace id, in order | A scope each, in no order |
| Laptops were counted as phones | Phones only |
| "Warm" included a launch that waited for the server to start | Cold under five seconds of age |
| The job said "no screen is slower" when it had judged none | Its first line says how many it judged; it can compare with a version you name |
| Retry or a second tap restarted the clock | Timed from the first tap |
| Five guards could be removed with every test green | Each has a test that fails without it |

**Second round:**

| Found | Now |
|---|---|
| "Began after the tap" was too loose: of two answers at one address (a double tap, a screen visited again) the wrong one could be taken | The record that counts **began when the move's own request was sent**: up to 20 ms before by the two clocks, 100 ms after (Safari hands a request to another process first, from its source) |
| A second tap, Retry or a tap on empty space while the outline is up made the opening look like "another view of the same screen", and it was dropped | The first tap's place and time are kept (`departure`); such a tap is not a new move; a back always is |
| The job could compare a version with itself, read an empty median as 0, and hold a launch to the tap's cap | It refuses a version that is not older, reads numbers only (and says so when it can read no row), and keeps the cap for taps |
| The job said nothing of a screen opened often before and never since | It names them |
| Nobody said that a **back after an action** waits for the server and is not measured | ARCHITECTURE §18.4, the runbook and the release notes do |

Backs are not timed at all: the phone shows them from its memory in 20 to 80 ms, except after an action. **My own fix of the
first-tap rule was wrong at first** (every tap's time was 0) and the browser spec passed all the same; the live proof below
caught it, and the spec now reads the tap's time against the test's own clock.

## The advisor's conditions (22 Dec) and where each stands
| Condition | Where |
|---|---|
| Prove the privacy claim on the exact bytes sent, and that no id is shared with an error report | `screen-speed-sdk.test.ts`, "what the SDK sends", through the real SDK |
| Sentry must not add an address or a person on its side | Every request says `infer_ip: never` and `infer_user_agent: never` (tested). Nothing for the Owner to switch |
| It must never slow or break a tap | It loads after the page is idle and only listens; every handler is in a `try`, a blocked or offline Sentry is silent (tested); the tap delay below |
| What "finished" means, the same on every screen | The later of the answer's last byte and the bar going (ARCHITECTURE §18.4). **"No outline left" was dropped:** 34 of 52 loading screens draw their own, which the bar does not know. Left out: a move the app was put away during, one the phone had in memory, a back, one whose request got no answer (offline, given up) |
| The number of openings below which a screen is not judged | 20: the job says "few" |
| The small line in Settings or Me | Not here; it belongs to the App speed page |
| CLAUDE.md's gate says how the day after is compared, and the first two releases | The speed gate's first bullets |
| Nothing else is sent on a normal visit, and an upgrade cannot switch it back on | One request a visit on a phone, none from a laptop's browser; sessions and the SDK's tally off on every side; `sdk-defaults.test.ts` pins what each side starts by itself |
| The report job without a new key | It tries the deploys' key, whose scopes `docs/runbooks/secrets.md` gives as enough. A read-only key of its own is better: the Owner's steps are in the runbook ("The key") |

## Checks
All on 22 Dec, on this machine, after the second round's fixes and with main 3fce092 merged in:
- `pnpm check`'s parts, all green: types, lint, format, unit (347 files, 3,780 tests), pgTAP (171 files, 9,185 tests), build
  and budgets. First load against main: +0.4 KB a route (0.2 gzipped); no budget raised.
- **Each guard taken out in turn fails a test:** nine in the first round, sixteen in the second.
- **The reviewer's fourteen awkward cases** (double taps answered in either order, Retry, a back in the middle, a tap on the
  outline, the installed Home tab), the real `NavProgress` and the real measure in a made-up browser: every time recorded is
  the true one, apart from the two limits in ARCHITECTURE §18.4 (a request that leaves over 600 ms after the tap).
- **Against what the screen shows**, a production build on a phone at 300 ms a round trip, opened from its icon, reporting to
  a local listener: Tasks, Approvals and Calendar report first answers of 304 to 311 ms and finished at 313 to 326 ms, with
  their content on the screen at 336 to 378 ms; Tasks **tapped twice** 31 s later reports 305 and 316 ms from the first tap,
  on the screen at 340. The launch is there too (cold, 681 and 1,252 ms), and the return to Today is not (77 ms, from memory).
  One request when the app is put away; five trace ids for five openings; no person, address or IP lookup in it. A laptop
  doing the same sends no times. An error is still captured, with the member id only and amounts and emails removed.
- **The two clocks agree:** the browser's record of a request begins 0.2 to 1.3 ms after the app says it asked, and 0.3 to
  5.1 ms on a phone six times slower (21 openings each). Safari's could not be measured here: its source says it begins once
  another process has the request, hence the 100 ms.
- **From the icon:** the browser's record of the page load is named after the screen it ended on (`/today`), straight from
  `/?source=pwa` and through the slow launch's own screen alike.
- **Requests to Sentry for the app's opening and five screens: one**, when the app is put away (main sends two on every tap).
- **The tap delay** (`phone-inp.spec`, one browser, turn about on both builds, four times): 56 of 60 pass here, 57 of 60 on
  main. The middle tap took 128 ms here and 120 there (the browser counts in steps of 8), nine in ten took 176 or less on
  both, and the slowest 272 here and 320 there: the difference is within the noise.
- `e2e/phone-speed.spec.ts`: 40 of 40 (four times, 1280 and 375 px).
- **The navigation specs that share the touched code**, at 1280, 375 and 430 px. `tap-feedback` with one browser, as CI runs
  it: 42 of 42. The rest (refresh, pull-to-refresh, instant-skeleton, view-scroll, back-gesture, launch, freshness) with three
  browsers at once: 251 passed, 103 not for that width, **5 failed**: `refresh.spec:60` [desktop], `pull-to-refresh.spec:146`
  [mobile] and `:266` [mobile-lg], `instant-skeleton.spec:635` [mobile, mobile-lg]. **Not this branch's:** one browser at a
  time all five pass, twice each (26 of 26), and main's build under the same three browsers fails `pull-to-refresh.spec:146`
  (both phones) and `instant-skeleton.spec:635` too. Probably the load, and specs beside them that change what the Owner's open
  screen shows (they count its re-reads); not traced further.

## Open
- The day-after job's query is **not verified against Sentry** (no token here, and Sentry's docs don't show how a metric is
  named in a median). Its first run needs data in Sentry, so after the release.
- v7.5's privacy notice should say that phones report opening times with no identity (asked of the advisor).
- The Owner's own screens are not timed. If he agrees to his being recognisable (it is his own data), they can be added to
  `SHARED_SCREENS`, with the test's rule and the privacy wording changed.
