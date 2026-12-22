# phone-speed: real-phone timing (handoff)

Branch from `origin/main` 2d43849 (v4.10.0), 22 Dec 2026. Local only until the advisor approves a push. The first piece
of v7.0 (its unit 1, "real-user speed"), taken out as its own small release (advisor's brief, 22 Dec).

## Decided
- **Owner, 2 Dec 2026** (CHANGE-LOG, CLAUDE.md speed gate): real-phone timing replaces the India check. Timings only, no
  person identified, kept 30 days, each release compared with the one before on the team's own phones.
- **Not here:** the Owner's "App speed" page (`docs/design/reports-final-locked.html`), a later piece with its own table.

## What it is
ARCHITECTURE §18.4 has the design; the runbook is `docs/runbooks/phone-speed.md`. In short: two times per screen opened
from the server (`screen.first_answer`, `screen.ready`), four labels (screen pattern, version, how, server), sent to
Sentry in one request when the app is put away.

| Part | Files |
|---|---|
| Rules (pure) | `src/core/observability/screen-speed.ts` |
| Browser half, loaded with the Sentry SDK | `src/core/observability/screen-speed-sdk.ts`, `client-sdk.ts`, `options.ts` |
| What a move says about itself | `NAV_ARRIVED_EVENT` in `core/ui/navigation/attributes.ts`, `nav-progress.tsx` |
| Per-tap session requests off | `BROWSER_UNUSED_INTEGRATIONS` in `client-sdk.ts` (its own commit) |
| The day-after job (its own commit, may be dropped) | `scripts/phone-speed.mjs`, `scripts/lib/phone-speed.mjs`, `.github/workflows/phone-speed.yml` |
| Tests | `screen-speed.test.ts`, `screen-speed-sdk.test.ts` (through the real SDK), `client-sdk.test.ts`, `tests/phone-speed.test.ts`, `e2e/phone-speed.spec.ts` |

## Why not `phase-v70`'s version (`web-vitals.ts`)
- Google's LCP and TTFB exist only for a full page load. In the installed app nearly every screen opens by a tap, so
  most screens would have had no time at all.
- It sent the role: with one Owner that names a person.
- Its metrics carried the page's trace id, which error reports carry beside the member id (proved with the real SDK).
- So `web-vitals.ts`, `vitals-sdk.ts`, the `web-vitals` package and `docs/runbooks/real-user-speed.md` do **not** come over
  with the v7.0 re-fit.

## Proved locally
See "Checks" for the numbers. A production build reporting to a local listener, 375 px, Owner and Crew: the app's
opening and three taps make one request; no person, address or IP lookup in it; an error is still captured, with the
member id only and amounts and emails removed.

## Open
- The day-after job's query is **not verified against Sentry** (no token here, and Sentry's docs don't show how a metric is
  named in a median). Its first run needs data in Sentry, so after the release.
- v7.5's privacy notice should say that phones report opening times with no identity (asked of the advisor).
