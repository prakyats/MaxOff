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
phone opens from the server (`screen.first_answer`, `screen.finished`), four labels (screen pattern, version, how,
server), sent to Sentry in one request when the app is put away.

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
It read the first version cold and said "don't push yet". Every finding was checked on real pages first, then fixed:

| Found | Now |
|---|---|
| The end was the bar's, which goes at the outline on 34 of 52 screens | The end is the later of the bar and the answer's last byte: `screen.finished` |
| A second visit to a screen was mostly dropped (an earlier visit's record answers to the same address) | The record that counts began after the tap |
| Some names say who it was: 19 screens only the Owner opens | Only `SHARED_SCREENS`, held to the pages and their permissions by a test |
| All the screens of one sitting shared a trace id, in order | A scope each, in no order |
| Laptops were counted as phones | Phones only |
| "Warm" included a launch that waited for the server to start | Cold under five seconds of age |
| The job said "no screen is slower" when it had judged none | Its first line says how many it judged; it can compare with a version you name |
| Retry or a second tap restarted the clock | Timed from the first tap |
| Five guards could be removed with every test green | Each has a test that fails without it |

Backs are no longer timed at all: the phone shows them from its memory in 20 to 60 ms. **My own fix of the first-tap rule
was wrong at first** (every tap's time was 0) and the browser spec passed all the same; the live proof below caught it, and
the spec now reads the tap's time against the test's own clock.

## Checks
All on 22 Dec, on this machine, after the review's fixes:
- `pnpm check`'s parts: types, lint, format, unit (346 files, 3,763 tests), build and budgets passed. pgTAP passed before the
  fixes (171 files, 9,185 tests) and no SQL has changed since. First load against main: +0.4 KB (0.2 gzipped); no budget
  raised.
- **Against what the screen shows**, a production build on a phone at 300 ms a round trip, reporting to a local listener:
  Tasks, Approvals, Calendar and Tasks again 31 s later report first answers of 304 to 308 ms and finished at 313 to 322 ms;
  their content was on the screen at 341 to 386 ms. The launch is there too (cold, 399 and 966 ms), and the return to Today is
  not (76 ms, from memory). One request when the app is put away; five trace ids for five openings; no person, address or IP
  lookup in it. A laptop doing the same sends no times. An error is still captured, with the member id only and amounts and
  emails removed.
- Requests to Sentry for the app's opening and three taps: 3 instead of 14, none while a screen was opening.
- `e2e/phone-speed.spec.ts`: 24 of 24 (four times, 1280 and 375 px).
- The navigation specs that share the touched code (tap-feedback, refresh, pull-to-refresh, instant-skeleton, view-scroll,
  phone-speed; 1280, 375 and 430 px): 126 passed, 53 not for that width, **1 failed**: `tap-feedback.spec.ts:257` [mobile],
  the press seen in 132 ms, not under 100. **Not this branch's:** main fails it the same way here. The same press, turn about
  on both builds: three browsers at once (the run's own load), main median 190 ms with 41 of 42 over the limit, this branch
  179 ms with 42 of 42; one browser, main 73 ms with 1 of 16 over, this branch 76 ms with 1 of 16. Nothing this branch adds
  runs on a press.

## Open
- The day-after job's query is **not verified against Sentry** (no token here, and Sentry's docs don't show how a metric is
  named in a median). Its first run needs data in Sentry, so after the release.
- v7.5's privacy notice should say that phones report opening times with no identity (asked of the advisor).
- The Owner's own screens are not timed. If he agrees to his being recognisable (it is his own data), they can be added to
  `SHARED_SCREENS`, with the test's rule and the privacy wording changed.
