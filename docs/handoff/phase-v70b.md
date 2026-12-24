# phase-v70b: v7.0's first release, a weak signal and nothing made twice (handoff)

Branch from the small fixes (`small-fixes` a975c23b, v4.22.1, on `main` c493b98f = v4.22.0), 24 Dec 2026, local until the advisor approves a push. A re-fit
of the paused `phase-v70` (November), taken over **piece by piece**: a merge of the whole branch gives 60 conflicts, and it
holds more than one walk's worth of screens. This is the first piece; the rest is under "Next releases". Its scope is the
advisor's (22 Dec): the plan's "Weak signal, nothing twice", with no sample needed.

## What is in it
| Piece | Files |
|---|---|
| Request keys: one per opened form, so a Retry is answered with what the first call made | `v70_request_keys` (migration), `core/lib/request-key.ts`, `core/ui/action/use-request-key.ts`, `useAction({ creates, keyed })`, `ActionStatus` |
| on: a task, a suggestion, a client (the Owner's and an Admin's), a contact, a project, a deliverable, a claim, a chat message | their schemas, actions, data and forms in `tasks`, `clients`, `client-work`, `expenses` |
| A chat message leaves the box with the tap, says "Not sent yet" after a lost answer, and goes in order | `use-chat-outbox.ts`, `domain/chat.ts` (`stillOutgoing`), `task-chat*.tsx` in `tasks` |
| The line about a lost connection (and New task's refusal) scrolls into view | `core/ui/viewport/show-in-layer.ts`, `ActionStatus`, `task-form-dialog.tsx` |
| A claim or an extra work note being written stays open when the empty list fills behind it | `add-expense-button.tsx` (`AddExpense`), `add-note-button.tsx` (`AddNote`), their two pages |
| A database request gives up after 10 s, reads too (the library asks a failed read again three times unless the error says it was aborted), and the session doesn't ask its own row a second time after it | `core/db/timeout.ts`, `core/errors/db-timeout.ts`, `core/auth/server.ts` |
| Thresholds keeps an edit typed straight after Save | `thresholds-form.tsx`, its page |
| "Still loading" and Retry on the new screen's outline too, on every screen | `nav-progress.tsx` (`follow`), `progress.ts` (`stillArriving`) |
| Back (and a tab) returns to the place in a list, however late the list comes in | `navigation/back-places.ts`, `navigation/hold-scroll.ts`, `shell/tab-scroll.ts`, `tab-history.ts` |
| Back from a tapped task that is still on its way is one step: its address is not written a second time (24 Dec) | `nav-progress.tsx` (`leftBehind`), `back-gesture.spec` "a back from a tapped page" |
| Forms ask before Back loses what was typed: leave request and change, claim, extra work note, new client, contact, billing | `core/ui/composites/draft-guard.tsx`, `dialog.tsx` (`asking`), the six dialogs |
| After "Discard" in a long form, one back leaves the page: the question and its form close in one step, thirteen forms | `leave-question.tsx` (`LeaveQuestion`) and the forms in `tasks`, `client-work`, `templates` |
| On a phone, a value picked from a list inside a form leaves no dead back press | `overlay-history.ts` (`entriesHere`, `onPopState`) |
| A tap in the moment after a layer closed goes where it says: that layer's own step back is still landing | `overlay-history.ts` (`StepBack`, `landing`, `stepBackForCaller`), `overlay/held-tap.ts` |
| Closing a layer never holds up the app while the screen is being read again: Next is told nothing of a back that only takes a layer's entry, and a "Discard" is not drawn with the re-read | `overlay-history.ts` (`onlyALayer`, `keepFromNext`), the head script (`pre-hydration.ts`, `FIRST_ON_BACK`), `history-writes.ts` (`shownAddress`), `confirm-dialog.tsx` (out of the run's transition before `onConfirm`) |
| Back while a form saves, once or twice: the form has its history entry again at once, and at the latest once the save is over | `overlay-history.ts` (`keepRefused`, `reclaimed`), `use-action.ts` |
| Approve in a review sheet, Mark done in a ⋯ menu, Done in Select and in the calendar's filters, a theme: no dead back after them | `takeAlong`, `committedOn`; `answered()` notes its layer; `data-dismiss` on those buttons |
| A tab tapped from a page with a layer's entry on top, or from a record being edited, leaves none of that page behind | `tab-history.ts`, `guardMarker` (`leavesPage`) |
| A form whose send got no answer says "It may already be saved" when it is closed, and closing it reads the list again: every form that asks before it closes, the edit pattern and a deliverable's sheet too (24 Dec, two independent readers) | `use-action.ts` (`unanswered`), `network-error.ts` (`mayBeSaved`), `leave-question.tsx` (`mayBeSavedWords`, `useCloseAndLook`, `useLook`), `draft-guard.tsx` (`startAnew`) |
| Leaving a form works with no connection, and never loads the app anew: MaxOff is asked first (24 Dec, the last reading) | `ConfirmDialog leaves`, `rereadPage(…, "always")` in `core/upload/sending.ts`; `lost-answer.spec` "a form is left without a connection" |
| Moving planned dates, renaming, adding groups, another revision round: after a lost answer the list is read again; the sheet stays while it sends. A claim whose photo never went up was not sent | `bulk-edit-sheet.tsx`, `item-sheet.tsx`, `expense-claim-dialog.tsx` |
| The tab one is on, tapped again: its own entry is replaced, so the next back leaves (24 Dec, IDEAS) | `moves.ts`, `move-cases.ts`, `pre-hydration.ts`, `tab-history.ts` |
| No button stays on "Saving…": a component waits for an action through `useAction` or `answered()`, nothing else | `core/ui/action/answered.ts`, `maxoff/answered-action` (`eslint.config.mjs`), 14 forms onto `useAction` (`client-work`, `templates`, `settings`), about 30 one-tap places and the forms React runs itself onto `answered()` |
| An answer that breaks off halfway counts as none: the form stays, and an error screen says "Couldn't reach MaxOff" | `network-error.ts`, the two `error.tsx` |
| A second quick back is never lost, **in its own commit** ("a second quick back is never lost"), so it can move earlier | `nav-progress.tsx` (`late`), `back-gesture.spec` "two quick backs" |
| Three reads name the row they mean (v2.0 security review L2, L3) | `v70_security_hardening` (migration) |
| The two diagnostics: 60 a minute per member | `core/http/member-rate-limit.ts` |
| Checks | pgTAP 193, 194; `e2e/weak-network.spec.ts`, `e2e/lost-answer.spec.ts`, `e2e/slow-4g.spec.ts` (its own project, in CI's shards), `settings.spec.ts`; the press test on a settled screen (agreed 25 Nov) |
| Help: "When the signal is weak", each role | `modules/guide/domain/content/*` |

## Different from the November version
- **New task has its key** (it waited for v6.0's form then). Its warnings are left out of the comparison: the task the first
  call made can itself add one.
- **A claim's Retry sends the amount on the screen.** November's would have re-sent the first try's amount after the person
  had corrected it. Red-first in `weak-network.spec.ts`.
- **A chat message's answer no longer clears the box.** On main today, words typed while the message before is still sending
  vanish when its answer comes (proved on main's build).
- **A message without an answer has a place of its own** (found on the sample's photos: main says "Sending…" for ever beside
  an error). "Not sent yet", in the order it was written; Retry or the next Send asks for it first, with its key. It gives way
  to the message it was saved as, matched by id: on main it was matched by its words, and taken off after 5 s whatever came.
- **On a phone, New task's line was out of sight** (main's too): under the pinned buttons at the end of a long form. The
  form now scrolls to it.
- **A repeat with other details is refused** on the plain inserts too (the Owner's New client, Add contact), never answered
  as if the new details had been saved.
- **A form opened from an empty list went with it** (main's too, shown on main's build): the next claim, started while the
  first was still coming in, vanished with what was typed. This branch's own claim check found it, red once by its timing;
  now it has a check of its own (`refresh.spec`).
- **The 10 s message** says it may have been saved, check first: November's said "Try again", which on a create without a key
  could have made it twice.
- A **refused** Thresholds Save keeps what was typed as well.

## What main does today, shown on its own build
| What | Main (3fce092f) | Check |
|---|---|---|
| Back to a list after noting a task, or reading for 30 s | lands at the top, every time, on any connection | `tasks.spec` "just noted", `motion.spec` "a slow signal" |
| A tapped screen whose answer stalls | its grey outline stays, with no line and no Retry | `tap-feedback.spec` "on the new screen's outline too", "starts and then stalls" |
| Two quick backs on a busy phone | the second is lost now and then, and its screen goes from the history (1 round in 16 to 32 with the phone slowed six times) | `back-gesture.spec` "two quick backs", which makes the order happen every time |
| Back from a task whose page is still coming, on a busy phone | its address is written twice, and a later back does nothing (5 of 90 on main 38d0a05e, 10 of 90 on v7.0's build before the mend, 0 of 90 after) | `back-gesture.spec` "a back from a tapped page", which writes it as the router does |
| Back on a leave request, claim or billing form | closes it and what was typed is gone | `back-gesture.spec` "a form asks" |
| "Discard" in New task, Suggest a task and eleven others, then back | the form flashes back, and the first back does nothing, every time | `expectPageOnTop` in their back checks (`tasks`, `task-requests`, `client-work`, `project-templates`, `deliverables`, `dates-first`) |
| A project's details, dates, a preset, a template saved, then back | the first back does nothing, every time: these forms ran their save themselves, so their history entry stayed | `lost-answer.spec` (`expectPageOnTop`) |
| The same forms with no signal | "Saving…" for ever; Cancel, ✕ and Escape do nothing | `lost-answer.spec` |
| An answer cut off halfway | the error screen in the page's place, the typed words gone | `lost-answer.spec` "breaks off halfway" |
| Cancel in a form, then at once the header's back, a tab, or "End day" after "Start day", on a busy phone | two pages up; nothing; "End your day?" closes by itself | `back-gesture.spec` "a tap in the moment", `extra-work.spec` "still landing": they make the step back land after the tap |
| The screen is being read again (a weak signal) and a form is closed | Back closes nothing, and after the ✕ no tap is answered, until the answer comes | `refresh.spec` "a form closes at once" |
| Back twice while a form saves, or once and once more after the save failed | the page is left, what was typed is gone, nothing asked | `lost-answer.spec` "back while a form saves" |
| Me is being edited, nothing changed; the Tasks tab, a suggestion typed, Back | back to Me, what was typed is gone | `back-gesture.spec` "a tab tapped while Me" |
| Approve in a review sheet; Mark done in a deliverable's ⋯; ✕ and Discard on a deliverable being edited | the next back does nothing | `expectPageOnTop` in `task-lists.spec`, `client-work.spec` |
| "Make it a task" on a busy phone, when the list is read again before the form's own step back lands | the task is made, and you stay on the list | `task-requests.spec` "on a busy phone" |
| A type or a category picked from a phone's list in a form, then back | the back after it does nothing, every time | `back-gesture.spec` "a value picked from a list", `task-requests.spec` "New task's Start from" |

- **The slow line does not keep the bar.** `html[data-nav-pending]` means the router is moving, and a dialog's back-out and the
  live re-read wait for it to end; making it last until the content is in would have kept them waiting on every screen.
- **The lost back is an order of events, not a slow phone as such:** the browser stands on the second back's entry, its
  `popstate` still to come, when the router draws the first one. Next's write is then left out.
- **An independent reader** (23 Dec, on the shared back code only) found one fault this branch had added (an entry another page
  takes over kept the layer's mark: a form's words were lost after Approve, a tab and two backs) and four of main's; then, reading
  the fixes, two backs in a row while a form saves, and a "Discard" that waited for a re-read. All seven are fixed, each with its
  check. What he left is rare and on main too (IDEAS, 23 Dec). Chrome's own back button never skips the page when back is answered
  with a question (tried four times in a row, with and without a tap between).
- **Found on the way, and left for v7.1:** while the screen is being read again, a tapped link shows nothing and Back to the page
  before keeps the old screen, until the answer comes. Main does it too. Proof and three ways to cure it: the private store,
  `2026-12-23-v71-reread`.
- **Not done here:** the other forms that close without asking (IDEAS, 22 Dec: the shared reason dialog and Mark done first).

## For the branches that merge after this one
**Shared code that every form, sheet and dialog runs through** changed here; merge `main` before you build on any of it:
`core/ui/overlay/overlay-history.ts` and `held-tap.ts`, `core/ui/composites/leave-question.tsx`, `core/ui/navigation/nav-progress.tsx`,
`core/ui/action/` (`use-action.ts`, `answered.ts`, `network-error.ts`, `use-request-key.ts`), `core/ui/primitives/dialog.tsx` (`asking`),
`core/ui/toast.ts` (an `INTERNAL` error that says more stands alone).
- **Lint refuses a bare `await` of an action in a component** (`maxoff/answered-action`). `setPending(true); const result = await save(…)`
  becomes `useAction` for a form, or `await answered(() => save(…))` for a one-tap thing. `unlessSignedOut` (v7.5) is gone: `answered()`
  does it.
- A question over a form ("Discard this …?") is `LeaveQuestion` (`onKeep`, `onLeave`, `unanswered={action.unanswered}`), and the form's
  action **returns its `Result`**, so an answer that may be saved counts.
- A button that closes its sheet and saves later or nothing (Approve with Undo, Done) carries `data-dismiss=""`.
- **In the tests:** a `goto` or `reload` waits for a closing form's own step back (`e2e/document-loads.ts`), so
  `net::ERR_ABORTED` after "Saved" is gone; `lateStepBack(page)` makes that step land after the next tap.

## Migrations
**`task_page` is Uploads' body with one line changed** (24 Dec). This migration replaces three functions; written from an older body
it would have undone Uploads' `turns`, and every task page would have stopped opening. **On every join, and before the push,** run
`fn-check.sh <checkout> v70_security v70_request` (the private store, `tools/fn-check`): only this branch's own lines may differ.

`20261224110000_v70_security_hardening`, `20261224111000_v70_request_keys`: only add, or replace a function with the same
signature. **Staging already holds November's versions** (`20261125122931`, `…150000`, `…160000`, `…170000`, `…180000`,
Preview run 50616925468), so every statement is safe where its object exists. Proved in one rolled-back transaction each:
production's state, staging's state (November's five first), and run twice give the same functions, columns, indexes,
grants and comments. Two calls at the same moment with one key make one row (the second waits for the first).

## Checks on security C (24 Dec; 4758603c)
- **The whole check, on a fresh database:** types, lint, format, 4,844 unit tests, 10,494 pgTAP, build, first-load limits
  (/tasks/[id] 816.3 of 835 KB, /calendar 691.2 of 712 KB).
- **The functions both this branch and an earlier release replace:** `task_page` is Uploads' body with one line changed; `own_week` and
  `working_day_rule` are nobody else's. Compared by script at every join: only this branch's own lines differ.
- **Browser on this head, on CI's Chrome 153:** in the pull request's text.
- **One join before, on the calm Clients (3107b848 to 43b52ea7):** 34 files at 1280 and 375 px, eight at 430 px, Slow 4G; no red left.
- **Two joins before, on the calm People:** 41 files at 1280 and 375 px, eight at 430 px, the calm screens, hand-in and Uploads with working
  hours on, Slow 4G. Four reds, all green alone: `tap-feedback.spec:328`, `instant-skeleton.spec:643` and `tasks.spec:812` (IDEAS), and
  `task-lists.spec:926`, a real fault that is mended here (the second address of a task left while it was opening).
- **Two last readings (24 Dec), all their points mended:** a form could not be closed offline; closing one after a lost answer could load
  the whole app anew; nine more questions said "has not been saved"; moving dates twice; a claim whose photo never went up.
  Then, on the mended head: a claim or a billing change could be left while it was sent, told "has not been sent"; the Deliverables list
  offered a lost add again; a deliverable's edit left while it was saved; Me's sheet kept the old values. What is left is in IDEAS (24 Dec).
- **The builder's walk** (`e2e/walks/v70.walk.ts`) on a local build, laptop and 375 px: the Owner 6 of 6 steps, Crew 4, an Admin 5. Not
  run, for want of the thing itself: a list longer than a screen and a half for Crew; Approve and Undo are the Owner's.
- **`208_v75_two_step_everywhere.test.sql` test 51** (security C's) went red when the five-minute job wrote its "start your day" alerts
  between the reset and the test: 131 for the seed's people, and the test took the first 50. It takes 1,000 now, in a commit of its own.

## The first round (23 Dec, morning, this machine; main f2212d4a and the security release 717a16c3 merged)
- **`pnpm check`'s parts, all green on the final head:** types, lint, format, unit (367 files, 3,951 tests), build, budgets, and
  pgTAP (177 files, 9,387 tests) on a database that got main and the security release first and this branch's two migrations
  after, as production will (`supabase migration up --include-all`; no function is in both releases). The same tables,
  functions, grants and checks as a fresh database, and as staging's state run twice.
- **Browser, 55 spec files:** 986 passed at 1280 and 375 px, 488 at 430 px, 262 for hand-in, uploads, Drive and working hours (three
  widths), Slow 4G 2 of 2. What was red on the way, and why:
  - **One fault of this branch, fixed:** after Sign out, one back showed the app's address again (`back-gesture.spec`
    "sign-out"): a question that had stepped back for the sign-out took its history entry again, because a redirect counted as a
    failed save (`isNextsOwn`).
  - Two checks brought up to date: Cancel in a billing sheet now asks (`revenue-daily.spec`); two that tapped a Settings row
    before the page was ready now wait (`back-gesture.spec`, `task-settings.spec`).
  - Only beside other tests on one database, on main too, green alone (CI runs one at a time): `where-work-is-stuck.spec:246` (a
    step's time is an average over every project), `notifications.spec:170`, `pull-to-refresh.spec:266`, and taps on a button before
    the page was ready (`archived-lists`, `freelancers`, `owner-review`, `back-gesture:974`): v7.1's list, "every tap counts".
  - `sticky-actions.spec:140`: a live re-read lost with the signal loads the page again. Main does it too: v7.1.
- **Phone speed (`phone-inp.spec`), alone:** 14 of 15; the fifteenth (Tasks → More → Clients) is at the limit on this machine for
  both builds: 176 ms here, 200 ms on main (ten rounds each, turn about).
- **The builder's walk** (`e2e/walks/v70.walk.ts`) on a local build, as Owner, Admin and Crew, laptop and 375 px: every step.
  Skipped where the data has no list longer than a screen and a half (Crew; an Admin's phone).

## Before a push
1. The branch stands straight on the release before it: two commits, the second one only the mend of the double step, so it can go
   alone. If a release goes in between, `git merge` it, compare the functions both replace, then `pnpm check` and the touched specs.
2. The advisor's "push approved phase-v70b <sha>". Then the pull request's full run and the speed A/B: every route for every
   role (the 10 s limit wraps every database request; `own_week`, `task_page` and `working_day_rule` are shared reads, and
   `nav-progress.tsx` is on every screen).
3. The builder's walk (`e2e/walks/v70.walk.ts`) on the preview, for each role, then the Owner's (about 9 minutes).
4. No sample is needed (the advisor, 22 Dec). `docs/design/v70-weak-signal-sample.html` shows the lost-connection screens as
   they are now and as they become, for whoever wants to see them.

## Next releases of v7.0 (the plan of 22 Dec; one branch each, from main)
| Release | What people see | Needs first |
|---|---|---|
| **v7.1: a re-read never stands in the way.** While the app reads the open screen again, a tapped link or Back waits for it, and one that fails loads the whole page again; Approve and Review lose a tap made before the page is ready | every tap and Back answers at once on a weak signal | nothing; proof and ways to cure it in the private store, `2026-12-23-v71-reread` |
| **Clear Late and Stay until ahead of time**, with **Start and End day without a signal** ("No network, tap again.", and the try kept on that day for the Owner). Moved here from this release on 22 Dec: it needs the same sample | new sheets on Approvals' new rows and a person's page | the Owner's yes to the pictures; a migration |
| Each screen's outline on every tap, and a faster calendar; Back from a client's project goes to that client | taps feel immediate on a slow phone | the new screens (Today, Tasks, Approvals) merged; `list_folds` |
| Easier to read and use: names that start with what they show, the calendar's faded days, keyboard use; accessibility checks and an iPhone run on a schedule | faded days a little darker | the picture of the faded days |

**Open questions for Clear Late, with my defaults:** a Late cleared after that day's report was saved: the saved report stays as
it was and its page says "Late cleared"; "Approve all" treats a day whose Late was cleared as on time; a cleared Late also goes
from Today, End of day and the Reports' day strips (PRODUCT §2.1). Both questions go to the Owner beside the picture.

The rush test on staging: moved by the owner to 25 Dec, 05:00 to 06:30 IST, on `phase-v70` (47b32eb5).
