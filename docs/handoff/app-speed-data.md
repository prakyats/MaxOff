# app-speed-data: handoff

Branch `app-speed-data`, on `main` 4d2bd7ec. **Behind the scenes only: nothing on any screen changes.** One migration (expand-only: one new table, two functions). The Owner's page that shows it, Reports → App speed, is the next release (`calm-reports`), so the numbers have gathered when it arrives.

**Why:** the owner approved the App speed page on 23 December 2026 ("the answer first"), after "real-phone timing" on 2 and 3 December: timings only, no name, no role, kept 30 days. Until now the phones told Sentry alone, and reading Sentry needs a key nobody has made yet.

## What it does
- **The phone** (`src/core/observability/app-speed.ts`): remembers how long the first answer took for each tap a warm server answered, and tells MaxOff **once, as the app is put away**. Phones only, and only the screens more than one person can open.
- **The route** `POST /api/app-speed` → `countAppSpeed` (`modules/reports/actions/background.ts`) → `app_speed_add`.
- **The table** `app_speed_times`: how many openings of a screen took so many milliseconds, by day and version. **The read** `app_speed()`: the Owner only, typical times, never a count (DATA-MODEL §9.z, ARCHITECTURE §18.4).
- The listening half moved out of the Sentry sender into `screen-speed-watch.ts`, word for word, so each has its own listener and neither depends on the other. What Sentry is sent is unchanged.

## The limits (advisor, 23 December) and what holds each
| Limit | Held by |
|---|---|
| Nobody can be rebuilt from it: no name, role, phone, clock time, order, or which times came together | the table's columns (pgTAP 233, first test); the body is grouped by screen and sorted (`screen-speed-sdk.test.ts`, "says the same whatever order") |
| One or two phones behind a number: it says nothing | 20 openings, for a release **and** for a day (pgTAP 234) |
| It never delays a tap, a screen or the closing | sent only at `hidden`/`pagehide`, `keepalive`, nobody waits for the answer (`e2e/phone-speed.spec.ts`, a stalled line) |
| No request while the app is in use | the same specs: taps first, not one request; also not at 40 openings, as Sentry's is |
| Never tried again, never says it failed | "never tries again, and never says so" |
| Offline | kept in memory, the newest 40, for the next time it is put away (unit and browser) |
| A few hundred bytes | 40 times over eight screens: under 450 bytes |

## Checks
See "Checks run" at the end; the pull request's run is the full one.

## Reads
None added to any page. One request per put-away on a phone:

```speed-ab-reads
```

