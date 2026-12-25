# app-speed-laptops: handoff

Branch `app-speed-laptops`, v4.30.0, on `main` with v4.29.0. The Owner's page Reports, App speed, and what a laptop tells it. One migration, expand-only.

**Why:** most of the team works on a laptop, and only phones were counted, so the page stayed nearly empty. The owner said "Yes, all of it" to the picture on 24 December 2026, and "Yes, these words" to every changed sentence.

## What it does
- **A laptop** (a mouse or a trackpad, whatever its window's width) sends what a phone sends, once, when MaxOff is covered, closed or reloaded: the version and each screen's milliseconds, under the word `laptop` in place of `times`. A tablet is neither, and is not counted. Sentry still hears of phones only.
- **Kept apart:** `app_speed_laptop_times`, the same shape and as closed as `app_speed_times`. Phones and laptops are never added together, not even to reach 20 openings.
- **The page:** Phones and Laptops, a list each, with its "All screens", slowest first; the answer says where; the panel's title says which ("Calendar, laptops"); a list with nothing yet says "No timings yet".

## Why a table and a function of their own
`app_speed_times` has no place for the kind of device, and its key could only get one by being dropped and made again. A second table only adds. `app_speed_add` and `app_speed_recent` keep their signature, because the version before this one calls them while the release goes out; both go by the same two helpers as the laptops' functions, so each rule stands once (`app.app_speed_counted`, `app.app_speed_of`).

**After a rollback** a laptop with the new page open sends a body the older server refuses (it asks for `times`): those timings are lost, and none lands among the phones'.

**The line under the answer** counts lines, as in the approved picture ("The other 14 open …" with 8 screens on phones and 7 on laptops): a screen in both lists is counted in each. It names only the kind that has a time: on the first day "On the team's phones", though the page has both headings.

## Review (one independent reader, 24 Dec)
Nothing in the migration or the sending. Mended: the answer went by the number of slow screens, so four on phones and four others on laptops read as the same four; the line spoke for laptops before they had a time; two unit tests that would have stayed green without their rule; the browser spec leaned on what other specs leave behind; lines of ARCHITECTURE and PRODUCT.

## Reads
The page's one read changes its name. For the pull request:
```
- [owner] POST /rest/v1/rpc/app_speed_recent
+ [owner] POST /rest/v1/rpc/app_speed_devices
```

## Also in this release: two protections for Google Drive's Reconnect
Three commits of the Drive builder (`drive-guards` 115dcdc5), taken as they are: a Reconnect never changes the Google account; it never makes a second MaxOff folder. ADR-0020 point 4, `docs/handoff/phase-v55.md`, `core/drive/connect.ts`; tests in `connect.test.ts`, `status.test.ts`, `e2e/drive-settings.spec.ts`. No migration. The Owner sees them only when something went wrong, so they are not in the walk.

## State (25 Dec 2026)
- On `main` with v4.29.0 (its final head c489d91e). The page lists (`e2e/inventory/`) show nothing gone: reworded sentences, the Laptops part, and one sentence of the Owner's Google Drive topic.
- `00_core_base.test.sql` counts the helpers of `app`: 233 with v4.29.0, and this release adds two.
- `app_speed()` is not touched here: only v4.27.0 and older read it.
- Walk: `e2e/walks/app-speed-laptops.walk.ts`, tried on the local stack as the Owner, an Admin and the Crew.
- Next: v4.29.0 on `main` → these commits on it → push on the advisor's word → the pull request's one full run → the scripted walk → the Owner's walk → tag.
