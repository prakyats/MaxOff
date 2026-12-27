# Handoff: `after-v500` (v5.0.1)

**State, 27 Dec 2026:** v5.0.0 is live (`4a33edc3`). This branch sits on it, **local only, never pushed**, with two things done: the "Live since" lines, and
`e2e/drive-copy.spec.ts:805` steered through `first/:names` in `e2e/fake-google.ts` (it was red once by timing; red again with `AT_ONCE = 1`, so it still
catches the fault). Nothing of v5.0.1 itself is built. **No code before the owner's answers to the pictures**, which the advisor asks for.

The list with its reasons: `docs/IDEAS.md`, "For v5.0.1". The branch `v501-sample` holds the pictures' code: right in idea, not finished, never merged.

## To build, once answered

1. **Long names in a window's button.** `MODAL_FOOTER` (`src/core/ui/primitives/modal-surface.ts`): from `md` up, every button but the way out
   (`:not([data-dismiss])`) gets `h-auto min-h-(--button-h) shrink py-1 whitespace-normal`. Then take the same classes off the button in
   `deactivate-member-dialog.tsx`: one place. Check: buttons that aren't direct children of the footer; the smallest button height. The same buttons get
   `rounded-[calc(var(--button-h)/2)]` (one line looks as before, two get calm corners) and the footer `md:items-center` (Cancel in the middle). A button
   keeps room for its waiting words: "Marking done for <name>…" makes Mark done 70 px high where Deactivate is 50. So the waiting words lose
   the name ("Marking done…", "Closing…"), if the owner says yes. **Then a short name's button gets narrower too** (some 43 px for "Close Kite Toys"): it was that
   wide only for its waiting words. The full list is below; ARCHITECTURE §14.1's words on the working label and `working-label.ts` ("Deactivating Ravi…",
   owner 2026-09-28) change with it. Test: a long name in two windows at 1280, the button inside the window and Cancel in sight; a short one unmoved.
2. **Mark done when nobody checks.** `task-done-dialog.tsx`, by `completes`: with files no hint; without, "Paste a link to the work, such as a Drive folder."
   Test both, and that a task somebody checks keeps its words.
3. **One of them.** `leaving-list.tsx` "Choose who takes it" for one task; `client-handover.tsx` "Choose who runs it" for one client. `handover.spec.ts` lines
   358 and 435 expect "Choose who takes them": look at how many tasks each has.
4. **Add stage puts the cursor in the new stage.** The sample does it in `task-form-dialog.tsx` only, by `requestAnimationFrame`. Build it once in the shared
   list (`src/core/ui/reorder/name-list.tsx`), for New task, `template-dialog.tsx` and `stage-preset-dialog.tsx`; only a tap on Add stage does it, never opening a
   window or choosing a preset. ARCHITECTURE §14.3 gets its sentence. On iOS the keyboard comes only when the focus happens inside the tap itself, so a
   frame later may be too late: prefer a synchronous focus (`flushSync`), and put it on the owner's phone walk. A local browser can't show it.
5. **New task, Retry after a lost connection:** `send()` doesn't set `toWrong` (`task-form-dialog.tsx`, where the other two places do).
6. **A stage without a name** stays hidden when More options was closed after the first refusal: open it again on each refusal.
7. **`own-reread.ts`** (not seen by anybody, needs a reader), 8. the shared count in `approvals-say-so.spec.ts`, 10. the walk `calm-approvals-items` as staff
   looks for the old upload button.
9. **One line in `ci.yml`** (a moment's wait before the read logs are emptied): **only with the owner's own words for it.**

Then: guide text where words changed (`src/modules/guide`; pictures are paused), `pnpm inventory`, RELEASE-NOTES, PROGRESS row, walk script, `pnpm check`,
the latest `main` merged. A push needs the advisor's "push approved" for the exact sha.

## Waiting words that carry a name (for 1)

Written out: `task-done-dialog.tsx` (Marking done for …); `task-next-step.tsx` 151 and 172 (Noting for …, Starting for …: buttons on the page, not in a window).
`month-close-sheets.tsx` says the month, never a name: leave it.

Made by `workingLabel` from the button's own words, in `ConfirmDialog` and `ReasonDialog`:

- `client-action-dialogs.tsx`: Close, Pause, Activate, Reactivate …; Run … yourself; Make … the Admin
- `contact-record.tsx`: Make … primary; Archive …
- `task-next-step.tsx` 330: Remove … as approver
- `holidays-panel.tsx`, `stage-groups-editor.tsx`, `deliverables-editor.tsx`: Remove …
- `list-manager.tsx`, `field-definitions-manager.tsx`, `deliverable-template-manager.tsx`: Archive …
- `uploads-questions.tsx`: Stop link, tell … has its own words already ("Stopping the link…"). So have the task types, the task and project templates, the stage
  presets and the devices.

`workingLabel` also makes "Approving 3 days…" and "Marking ₹… paid…", where the rest is a count and not a name: those stay. So pass `pendingLabel` in the
windows above; don't cut every label down to its verb. `action.test.ts` holds its examples.

## What cost time

- Docker stops when the session rests: start `dockerd`, then the `maxoff` containers, and wait some 15 seconds.
- `.env.local` is not to be read, by any way. Test keys come from `supabase status` or the project's own scripts.
- Naming a spec of the `working-hours`, `owner-bulk` or `push-cron` projects pulls in the whole suite. Run `--project=setup` after a reset, then
  `--project=<name> --no-deps --workers=1`, one width after another. `drive-copy` also needs the test's own `CRON_SECRET` in the environment.
- `--repeat-each` in parallel collides on shared people: one worker.
- `pnpm inventory` wants a fresh database and leaves a person behind: reset after it.
- Prettier trips over the local `graphify-out` folder (git-excluded): leave it out.
- Never commit a linked `node_modules`.
