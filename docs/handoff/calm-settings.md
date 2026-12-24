# calm-settings: handoff

Branch `calm-settings`, built from `main` 4d2bd7ec; v4.17.0, on top of the calm Reports (v4.16.0), without Uploads, which follows. **The calm Settings** (owner-approved 23 Dec 2026, all four picks the new way; the
decisions are in `docs/decisions/kickoff-decisions.md`, block "23 Dec 2026: the calm Settings"). For the Owner and the Admins; the Crew
see nothing of it. Local only until the advisor approves the push.

## What changed, by screen
- **Settings** (`settings/page.tsx`): each line says what is set now, from one read (`settings_overview()`) started with the permission
  check and awaited by the lines alone (`lines.tsx`, a `<Suspense>` each). The words are pure (`line-words.ts`). Help is the grid's last
  group. A read that fails leaves what each section holds, "Couldn't load what is set now. Everything still opens." and Try again.
- **Lists** (`core/ui/composites/list-rows.tsx`, `SETTINGS_ROW`): the row's own button lies over it (`row-open`), its other controls
  above that. The icons are quiet only under the `pointing` variant (`globals.css`: a laptop as ARCHITECTURE §14.3 means it).
- **Notifications** (`settings/notifications/page.tsx`): who can't be reached, the emails held back (`emails_held_back()`, the Owner's),
  the server warning, then `FoldCard` "Can be reached". An Admin's page is as it was. Its call is
  started before the role is known; the function answers an Admin with no row, not a refusal (the security release counts refusals). Starting it
  after the role cost the Owner 130 ms on that page (measured, over the gate).
- **Today** (the Owner's): the held-emails row and its read are gone, also as the last line of Attention that the calm Approvals put back
  ("Move it to Settings", the Owner, 23 Dec). Its other put-backs stay. `ShowFirst` lost its `last` place, which only that row used.
- **Holidays**: "Fri 25 Dec" on the row and in the Remove question.

## Choices the pictures don't show
- " today" after "3 emails held back" is left out on a line too narrow for it (375 px); the page it opens says it.
- "Sat and Sun" for two days off; "9 fields" when naming each kind would not fit a phone; "Receipt for every claim" when the amount is 0.
- Google Drive's line is amber when it asks to reconnect; the Notifications line also when the server's own settings are missing.
- On a tablet the icons stay on every row: a finger can't point.
- **A laptop with a touchscreen** (the owner's; seen on the walk of 24 Dec, decided "B, as approved" the same night) has the quiet rows too:
  the icons under the mouse or the keyboard, and the ⋯ a real button for a finger, with the phone's sheet. A browser shows what `hover`
  shows before it decides what a tap pressed, so without a mark a finger at the end of a quiet row pressed its bin; `finger-mark.ts` tells
  the two apart. Test: `settings-calm.spec.ts`, in a browser told it has both (`e2e/touch-laptop.ts`), and a step of the walk.

## Database
Migration `settings_overview`: two functions, nothing altered. pgTAP 236 and 237, per role.
`emails_held_today()` stays: the migration only adds, and the version now live still reads it.

## Reads (declared in the pull request)
```speed-ab-reads
+ POST /rest/v1/rpc/settings_overview
+ POST /rest/v1/rpc/emails_held_back
- [owner] POST /rest/v1/rpc/emails_held_today
```
Local A/B against 4d2bd7ec (CI's method), final code: Settings +6 ms, the Owner's Notifications 9 to 12 ms faster, the Owner's Today not slower.
**An Admin's Today** takes 2 s or 5 s a sample on **both** builds in the first minutes after the measure seeds are loaded, so the rule can fail there by
chance (it did, both ways round); two later runs, 24 samples a side, were level (mine against live 1.8 s and 1.8 s; live against live 2.0 and 2.1 s). This
branch changes none of that page's reads. Why the first minutes differ is not known. If CI's admin job goes red on /today alone, look at that first.

## Tests
`e2e/settings-calm.spec.ts` (1280, 375, 430), a row's and Notifications' Back in `back-gesture.spec.ts`, the outlines in
`loading-screens.spec.ts`. A laptop spec points at a row before its icon: `pressRowIcon()` / `rowAction()` (`e2e/helpers.ts`).
Tests that held `emails_held_today` to keep Today loading now hold `deliverables_behind`.

## Walk
`e2e/walks/calm-settings.walk.ts` (Preview → `walk`, `also=calm-settings`, as `owner`, `admin` and `staff`): changes nothing. Passed on the local
stack at 1280 and 375 px. On the preview it runs after the push.

## Reviewed (23 December)
One independent review: no leak, no permission gap. Fixed from it: Drive's line when the settings that renew it are missing, a test that pressed
an icon not yet in view, two guide steps, one WORKFLOWS line, Help's place for an Admin.

## Next
See PROGRESS for the one-line state.
