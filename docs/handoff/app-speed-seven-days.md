# app-speed-seven-days: handoff

Branch `app-speed-seven-days`, v4.28.0, on `main` with v4.27.0. The Owner's page Reports, App speed only. One migration, expand-only.

**Why:** seven releases went out on the morning of 24 December 2026. Every release counts anew and needs 20 openings, so none had enough and the page said "No timings yet". The owner said yes the same day to the picture of the real page.

## What it does
- **By screen:** a release's own 20 openings come first, as before (the newest that has them). Where no release has 20, the last 7 days (today and the six before), every version together, once those are 20. "All screens" goes by the same rule.
- **Never faster or slower on such a line**, and nothing to compare with in its panel: it mixes versions, so it can hide that the newest one is slower.
- **Never a count, never under 20 openings.** The limits of `app-speed-data` stand.

## Words (owner 24 Dec, as in the picture)
| Where | Words |
|---|---|
| under the answer, when no screen has a release of its own | "… On the team's phones, in the last 7 days." |
| a line, only where another line has a release of its own | "last 7 days" |
| the panel | "In the last 7 days" in place of "Since the release of …"; no line for the release before |
| the empty page | "… once it has been opened 20 times in the last 7 days." |

**Not in the picture, changed so that nothing on the page is untrue:** the empty page no longer begins "Every release starts counting anew:", and "Each screen says its own time once it has been opened 20 times since a release" now ends "in the last 7 days".

## Where
Migration `20261224160000_app_speed_seven_days.sql` (`app_speed_recent()`: `app_speed()` with one more set); `modules/reports` (`domain/app-speed.ts`: `since` may be null, `lineNote`; `components/app-speed.tsx`); the Owner's guide topic. DATA-MODEL §9.z, ARCHITECTURE §18.4, the runbook `phone-speed.md`.

## Reads
None added: the page's one read is `app_speed_recent()` in place of `app_speed()`.

## Going out and back
`app_speed()` is left alone. v4.27.0's page has no words for a line without a release: given one, its list drew but its panel failed (`Invalid ISO date: null`; tried on its code, 25 Dec). So while v4.28.0 goes out, and after a rollback, that page reads what it always read; pgTAP 261 holds that no line of the last 7 days reaches it. `app_speed()` is read by no version from v4.28.0 on.

## State (25 Dec 2026)
- On `main` f39204926 (v4.27.0), one commit. The lists of `e2e/inventory/` were written on it; nothing is called gone. Its own part of them is in the App speed topic of the Owner's Help: one "Good to know" line reworded, one new.
- The unit test `tests/page-inventory.test.ts` counts Help's topics in the lists, so after a merge of `main` write them (`pnpm db:reset && pnpm inventory`) before `pnpm check`.
- Walk: `e2e/walks/app-speed-days.walk.ts` (since v4.30.0 `app-speed-laptops.walk.ts`), tried on the local stack as the Owner, an Admin and the Crew.
- Next: push on the advisor's word, the pull request's one full run, the scripted walk on the preview (the Owner, laptop and 375 px), the speed probe of `/reports/speed`, the Owner's walk.
