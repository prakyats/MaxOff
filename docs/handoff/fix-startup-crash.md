# fix-startup-crash (advisor, 20 Dec 2026; resumed, reviewed and finished 22 Dec)

Small fix release from main 2d43849 (v6.5, v4.10.0), main 3fce092f merged in. First in the queue. No migration, no read,
permission or money changed, no screen redesigned. Nothing reaches GitHub without the advisor's
"push approved fix-startup-crash <sha>".

## What it holds
1. **A smaller Worker, about a tenth.** Same machine, same command (`wrangler deploy --dry-run --env staging`): main
   34,338 KiB / gzip 7,504 → 30,683 / 6,554 (−10.6 %, gzip −12.7 %). Cloudflare's own figures for main 2d43849: 34,620 KiB /
   gzip 7,551, start-up 43 ms on staging (run 50628383378) and 27 ms on production (run 50628742201). *(The 28,901 KiB
   first noted here compared CI's upload of main with a local build of the branch.)*
   - `wrangler.jsonc` `"keep_names": false`: 36,191 `__name(` calls → 0.
   - `patches/@opennextjs__cloudflare@1.20.6.patch`: OpenNext added its `@vercel/og` rewrite always, about 2.4 MB (resvg
     and yoga wasm, the library), through the Node middleware bundle (`src/proxy.ts`). Now only when a route's traced
     files use it; `tests/opennext-patch.test.ts` holds it. **A route that draws an image still works:** a scratch route
     with `ImageResponse`, built with the patch, served its PNG on workerd, its wasm and font with it. Only an image drawn
     in the proxy itself is not covered.
   - **No faster start is claimed.** A true-cold first /login on workerd measured the same on both (5 runs each,
     interleaved: main 1.04–1.29 s, branch 1.07–1.51 s), as `perf-cold-start.md` found.
2. **`__name is not defined`** (next-themes' inline script, every page): gone with `keep_names: false`. Proof: in Chromium
   on the built Workers, main's /login throws it and the branch's throws nothing. Held by
   `tests/wrangler-keep-names.test.ts`, by `scripts/smoke-deploy.sh` (check 6 fails on any `__name(` in /login; main's
   Worker fails it, the branch's passes) and by the smoke walk. No `next start` spec can see it.
3. **A part whose file doesn't load** (ARCHITECTURE §19). A file gone after a deploy and a dropped request fail alike
   (`ChunkLoadError`), so every loader tells the window (`core/ui/lazy/lazy-failed.ts`), and `AppUpdatedNotice` asks
   `/api/deployment` before it says "MaxOff was updated · Reload" (`core/ui/connection/lost-parts.ts`: one question at a
   time, at most one every 10 s; offline or with no answer it stays quiet and asks when the connection is back). It never
   reloads by itself (owner, 8 Dec).
   - `AfterPage` and the sidebar's tooltips swallowed the failure; the live bell and pull to refresh let it reach the
     window, which raised a false card.
   - `PushSync` and the push band threw it past every screen: one dropped request replaced the whole signed-in app.
     `PushSync` now loads through `AfterPage`; the band, which the server draws, sits in `LostPartBoundary`, and any other
     error in it still reaches the error screen. *(Next's own `catchError`, tried first, put 9 KB on the first load of every
     signed-in page: its import brings the router along.)*
   - First-load JS against main: +0.6 KB gzip a signed-in page, +0.4 on /login, +0.1 on `/upload`; every budget met.
   - **`PushSync` therefore runs after the page, not with it.** Me's device list read this browser's subscription once, on
     arrival, and counted on `PushSync` having gone first: it now looks again whenever the list is new, so a device stored
     while Me is open is marked "This device" (on main, "Turn on here" left it reading "Remove" until the next visit).
   - **In Sentry:** a bell, pull to refresh, `PushSync` or band whose file didn't load is no longer an error event, as
     `AfterPage`'s parts never were; a file that is really missing shows as a 404 in Cloudflare's logs. A part that breaks as
     it loads is still reported, now for `AfterPage`'s parts too, and both error screens report what they catch.
4. **The task form's day check.** "Checking their day…", the warnings and the failure message stand in the place of
   "The primary owner marks it done.", and a chip keeps the room of its word meanwhile. Nothing under it moves when the
   answer comes, and no blank line is left (the hint is 16 px from More options, as on main, in New task and Edit task).
   This was the flake of `tasks.spec` "sets the task's own reminders from the collapsed line".
5. **Merged:** `handin-finish-check` a5858987, a left-out hand-in file is matched with Drive before it is put away.

## What the reviews changed (22 Dec: the advisor's, an independent one and my own)
| In the saved branch | Now |
|---|---|
| Six Sentry integrations dropped as idle: errors nobody awaited stopped reaching Sentry (workerd does fire `unhandledRejection`) | the trim is out of this release: `core/observability` is main's |
| An offline laptop was told "MaxOff was updated" | the server is asked first |
| With a warning the form moved 28 px down; with none, a blank 28 px line stayed | 0 px, no blank line, at 100 % and 200 % text |
| The form spec held a POST, but the check is a GET | it holds `/api/tasks/availability` |
| "The page stays" was not true in the first stale-chunk spec (`PushSync` replaced the app) | it stays, and the spec asserts the shell |

`playwright.config.ts` gives a local e2e build an id (`GITHUB_SHA`, as CI has): "local" is never compared, so a deploy could
not be played.

**Left as it is, in IDEAS (22 Dec):** the card's check on return to the tab never fires and Next reloads an old tab by itself;
a form opened by a tap still shows the full-page "MaxOff was updated" on a dropped connection, and so does the Owner's Today
when one of its approvals preview's eight files is lost; four small things in the task form.

## Checked locally
- `pnpm check` green on this tree in a clean checkout: typecheck, lint, format, unit, pgTAP, build, budgets.
- Browser suites, fresh database, 0 failed on the final code: lost parts, push, onboarding and reachability 94 passed (three
  widths), the lost-part ones again four times over (40 of 40); sign-in, tasks, type-first tasks, sidebar rail and pull to
  refresh; tap-feedback with one worker 42, hand-in 29, push cron 8. *(The second group ran one build earlier, whose only
  difference is where `LostPartBoundary` reports from; its band test was red there and found that.)*
- `e2e/walks/v4101.walk.ts`, the scripted part of the phone check below, on the local final build: Owner, Admin and Crew, 22
  passed.
- **Red where they should be:** the new lost-part specs fail on main (10 of 10) and on the saved branch (9 of 10; it had the
  tooltips), and 8 fail when `AfterPage`'s report and the band's guard are taken out; the form spec fails on main and on the
  saved branch 10 of 10 each.
- **WebKit** (WebKitGTK 2.52, nothing intercepted, a slow local server): the page left while its parts load, 3 full loads and
  3 reloads: no card, 8 parts lost each time. The saved branch and main show it within 0.4 s. After a new version it comes.
- **A deploy played for real** (two builds behind one address, no mocks): the first hover asks for a file that is gone (404),
  the card shows, the page does not reload, one tap on Reload loads the new build. With no deploy: no card.
- **Every late file dropped one at a time** on the final build (262 drops: the Owner's and Admin's Today, the Crew's My Day,
  laptop and 375 px): no false card. For Admins and the Crew only the error screen's own code can still replace the app; on
  the Owner's Today the approvals preview's files can still replace that page (above).
- **The final Worker on workerd:** 43 of 43 main screens open for their roles with no page error and no 5xx; a late part that
  breaks as it loads reaches Sentry once, a lost one doesn't.
- The Worker's source map still leads to `src/`, so Sentry's traces stay readable.
- This container's `graphify-out/` (git-excluded) trips `prettier --check .`; run the check in a clean checkout.

## The owner's phone check (five steps, on the branch preview)
1. Close MaxOff completely and open it again: it opens as it always does.
2. Tasks → New task. Pick a type and a person, then a deadline: "Checking their day…" shows for a moment in the line that said
   "The primary owner marks it done.", and nothing below it jumps. For someone on leave that day, the warning is in that line.
3. Me → Notifications: turn them on for this phone. Under Your devices it says "This device", not "Remove".
4. On Today, turn aeroplane mode on, wait ten seconds, turn it off: "You're offline" comes and goes, and no card says "MaxOff
   was updated". *(Stay on Today: a form never opened before, tapped with no signal, still shows the full-page "MaxOff was
   updated", as on main; IDEAS, 22 Dec.)*
5. A task's hand-in: leave out a file that is in Drive, then Put back.

## What's left
Push (the advisor's approval) → PR (its `pull_request` run is the one full run) → the PR body gets the preview upload's Total
Upload and Worker Startup Time → Preview workflow `job=walk also=smoke` per role with
`base_url=https://fix-startup-crash-maxoff-staging.pixoraclips.workers.dev` (a 1101 there is a known preview-only problem:
re-dispatch that role once and say so) → the advisor's walk decision → merge → tag. The day after the release: Cloudflare's
start-up percentiles, and the page errors in Sentry.
