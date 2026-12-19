# v5.0 "Hand in work": handoff (`phase-v50c`)

> Builder session, 17 Dec 2026. Only this branch writes this file. Re-fit of `phase-v50b` (bundle on `hold/phase-v50b`, head 4bdbdfe1; its handoff lists the decisions) onto `main` c5233bef (v4.6.3). `phase-v50b` was never merged.

## Decisions (all settled; none open)
Owner 25 Nov and 10 Dec 2026, as in `phase-v50b`'s handoff: no previews; files may be added while a task is on hold, Mark done stays blocked by the hold; "Has hand-in" ON for existing task types; the global upload pill deferred; 12-level path rule split on "/"; "Removed in Drive" through `driveFilesSeen`.

## What the re-fit changed (against `phase-v50b`)
- **Shared core is `main`'s:** `core/upload` and `core/drive/{resumable,upload-session,endpoints}.ts` are v4.5's; the branch's copies were dropped. The adder now also uses v4.5's off-thread hasher (`createFileHasher`) and `xhrSendChunk`, and answers the engine's `sessionGone` (a session Google says is gone is never handed back; `/api/handin/start` takes `sessionGone`).
- **Folders:** `v‹n›` sits inside `main`'s day-prefixed task folder (`TaskFolderInput.today`), with `drive_folder_claims` and the R3 re-make. New service-role `handin_folder_replace` backs the store's `replace` (a cached `v‹n›` folder found gone in Drive is made again).
- **Migration `20261217165439_v50_handin_files`** (one file, via `pnpm db:new`, idempotent): `app.handin_manager` dropped, `app.upload_manager` used; `task_submit_done` = `main`'s with `app.upload_stop_link` kept beside the hand-in lines. **Proved:** applies on `main` + the old staging `20261125131800` / `140522`, and Done then has both the stop-link and the hand-in lines.
- **pgTAP:** 186 (was 182; 129 tests, +4 for `handin_folder_replace`) and 187 (was 183). 40 and 49 count 85 kinds (main's 84 + `handin_space_held`).
- **Screens on `src/app/(main)/(app)/…`:** the Files card on `/tasks/[id]` streams after v4.5's Uploads card (Uploads first, then the Files card in the hand-in order); Approvals "v2 · N files"; Settings → Task types "Has hand-in".
- `e2e/drive-settings.spec.ts`: the cron answer carries both `uploads` (v4.5) and `handin` (v5.0). `playwright.config.ts`: `handin` joins the working-hours specs.

## Checks (local)
- typecheck, lint, format (changed files), unit 3586, pgTAP 165 files 9007 tests, build, budget (`/tasks/[id]` 817.1 KB): green.

- e2e (local, fresh build against the hold proxy, CI=true): `handin` + `drive-settings` at working-hours 1280/375/430: 41 passed, 1 expected skip (the back gesture is a phone's). `task-page`, `task-settings`, `loading-screens`, `tasks` on desktop/mobile/mobile-lg: 302 passed, 77 skipped, 5 failed, all `/reports` loading traces ("More reports" moves 20 px). Same-machine check on `main` c5233bef (one worker, `-g /reports`): `/reports/end-of-day` fails there too; on this branch the same command fails only `/reports/end-of-day`. Not this release's (no reports file changed); reported to the advisor.
- Guide: text for every role (Crew add files; Admin/Owner open files, Files vs Uploads note; Owner Has hand-in). Walk script and release notes updated for `phase-v50c` (phone, 375).
- Design passes done by hand against DESIGN.md (no design plugins in this session); the screens are `phase-v50b`'s approved sample, unchanged apart from sitting under v4.5's Uploads card.

## CI and gates (PR #230, head f7c6ce61)
- Pushed 18 Dec 00:02 IST with the advisor's approval (main still c5233bef). PR #230.
- Full run 50127259338: all green (typecheck/lint/format/unit/build, pgTAP, migrations check, all 12 Playwright shards). The local `/reports/end-of-day` red did not reproduce, so no "Flaky on main" entry.
- Speed A/B (Owner, Admin, Crew): PASS. Reads differ only as declared (handin_versions, handin_counts). Table in `v50-release-notes-draft.md`.
- Staging Drive gate: upload-roundtrip run 50128243562 (advisor-approved single dispatch) PASS on the phase-v50c preview: 5 files, MD5s and bytes match Drive, the link stopped by All files received.

## Fix after the staging probe (18 Dec)
- The staging probes (Owner 50137961529, Crew 50137988969) showed the task page's last byte +114 / +143 ms against main; the A/B (local database) showed +4–8 ms. Cause: `readHandin` started only when `HandinFiles` rendered, after the page's own awaits, one Worker→Supabase round trip behind the rest. Fix: the page starts `readHandin(id)` beside `loadTask` (`startEarly`) and `HandinFiles` awaits the promise it is given. Same reads, same count. The advisor said ship it now; the speed table gets the new head's numbers.

## Owner's walk on 35b2e06 (18 Dec), fixed locally
- F1: Mark done's line is drawn on the server (`HandinDoneSummary` in `tasks/[id]/handin-files.tsx`), so it is in the sheet when it opens. The client `handin-done-line.tsx` is removed.
- F2: on a type with hand-in, Files carries each version's note and late reason, and the old `task_submissions` Hand-in card is not drawn (`workPanel` `filesHoldHandIn`). B5's reopened fold moves into Files (`task-hand-in-earlier`). The note hint reads "Anything the reviewer should know." Guide updated for all roles.
- F3: the add area no longer repeats files the card lists. F4: left-out files leave its counter.
- F5: Task types say "no Files section"; the help text says "the Files section". The checkbox stays "Has hand-in" (the owner's name).
- N1: each sent-back version shows its request (`sendBacksByVersion` in tasks/domain/page.ts, unit-tested). N2: while a new version is open, every handed-in one is folded.
- N3: Approve's 3–5 s of stale status is not v5.0's; logged in IDEAS (18 Dec). N4: the add area's stand-in has its own idle layout.
- A v2 file stayed "Uploading" after "2 of 2": the page re-read is now scheduled after finish or fail reaches the server. The Files row's chip is `HandinUploadingBadge` (`live-status.ts`): "In Drive" as soon as this browser has finished the file.
- Local commits: e0e3995 (F1–F5, N1–N4), then the uploading fix once check is green. Nothing pushed.
- Local e2e gotchas: run `pnpm check` before the e2e build (check's own build overwrites the proxy build). Run handin with `--workers=1` (two projects share the drive_account row). The `/reports` loading traces fail locally on main too.

## Task page layout (v5.0, owner 18 Dec 2026), built locally
- Reference: branch `origin/design-v50-task-layout` @83bd4a5 (`docs/design/v50-task-layout-sample.html`, the `after/B-*` pictures, `source/build.mjs`). Not merged here; it stays the reference.
- Direction B with the owner's answers (kickoff-decisions, v5.0 task page layout block):
  - **Columns:** two columns only from a 56rem content width (container query). Below it, one column in the phone's order. Phones get the sticky bar.
  - **Right column:** `task-side`, holding the action box `task-now` over Details. Work / Chat as before.
  - **Hand-in panel:** `HandinVersions`, with the v2 / v1 switch as a view control, reason pinned "on vN", the uploads slot at the foot, and the compact add area until a file is added or dragged.
  - **Order:** Hand-in, Brief, Stages.
  - **Stages:** "Edit stages", and the completed fold. A completed task shows no due date.
  - **Chat:** the "Sending…" bubble. File names wrap. ⤢ closes where the page was. The skeleton is on the same query.
- Specs:
  - New `e2e/task-layout-back-gesture.spec.ts` (1280 / 1024 / 900 / 375 / 430).
  - Reorder and review tests tap Edit stages; Remind uses `:visible`; hand-in "Handed in"; trace selectors updated.
- Local results: check green (/tasks/[id] 829.9 KB, budget 835 KB, not raised). Handin 15/15. task-page, tasks, layout, loading-screens, approvals and back-gesture: 390 passed; 5 failed, all the known local `/reports` traces.

## Final walk fixes (18 Dec, after c18c847; 18/20 passed)
- B2: StickyActions kept z-30 as a flex item on md, drawing over the views bar (z-20) in one column: `md:z-auto`.
- N1: the right column sticks at the top bar's height + 1rem (was 1.5rem, under the bar); the skeleton too.
- B3: the "Sending…" bubble and the field clear ran inside useAction's transition (held until the send ended); they now run in the submit handler before `action.run(sent, takeBack)`.
- B4: the type and stages can't be known at skeleton time; the work skeleton is the panel's head row and one line only (no buttons, no stages). The loading trace drops "first stage" and gains a no-hand-in entry ("first block" = the Brief). Trade-off (advisor-agreed): a hand-in task's skeleton is less detailed below its first line; nothing ever moves up or down.
- B6: guide admin.ts and crew.ts describe the v2 · v1 switch, its dot and "Changes requested by … on v1".
- N2: Edit stages closes when the task's state moves on (lockedNote / held / completed change).
- N3: rows say "Starting…" until the first byte leaves (core/drive and core/upload are unchanged from main).
- N4: the shared checkbox's unchecked edge is `control-border` (3.66:1), not `input` (1.3:1).
- B1: not reproduced on the v5.0 build (right title after each move, history and task → task); the known v2.0 lag during loading (IDEAS). B5: from main, in IDEAS. NOT NOW items: in IDEAS.
- Spec: `e2e/task-walk-fixes.spec.ts` (B2 at 960, N1, B3 with the send held, N2, B4 no-hand-in skeleton).


### Spec A + B built (local, 18 Dec)
- Migration `20261218142854_v50_handin_trash_one_folder` (pgTAP 188, 77 tests); 186 and 187 unchanged and green. Mark done waits only for a Put back in progress; a trash or cancel never blocks; Try again works after Mark done for a trash or cancel. A version's `folder_id` = the task folder (falls back to an old v‹n› folder for staging test data).
- core/drive: `setTrashed`, `moveFile`, `cancelSession`, `driveSetTrashed`, `driveCancelSession`, `driveMoveToEarlier`, `earlierName`; subfolder chains can have no top folder.
- core/upload: engine `cancel(key)`; `SessionRefusal` gains `left_out`.
- handin: one task folder, `handinFolderPath`; `leaveOut` / `putBack` / `retryCleanup` (member RPC, then the Worker step, outcome recorded); `moveRedoneFiles` after the task page renders (`after()`) and in the daily pass; `stop-upload.ts` registry; file rows show the Drive name, trash note, Put back, Try again, To redo, Redone in vN.
- tasks: Request changes tick list (`task-redo-files.tsx`), `rpcReviewWithFiles` → `task_review_files`; Approvals sheet hint.
- e2e: handin.spec gains 3 fake-Google tests (5 runs across widths); fake-google: session DELETE, PATCH trashed/parents/name, patch-fail. loading-screens: no-hand-in entry.
- Local e2e note: after ~20:00 IST, without the earlier projects, the start-day sheet opens for Crew/Admin; `e2e/zz-start-days.spec.ts` (LOCAL ONLY, never committed) starts their days first.
- Budget: /tasks/[id] 831.0 of 835 KB.

## Next
0. **Merged: PR #230 merged by the advisor (19 Dec 2026, 13:45 IST). The docs follow-up PR is branch `phase-v50c-docs`.** **19 Dec, 13:13 IST: PR #230 head 76536e6 is GREEN (run 50458815419, all 19 jobs).** Pushed today on advisor approval: 531e982 (re-walk R1–R4), fd39922 (check-Drive name guard), 6035c7c (the row's data-known; handin.spec:594 race), 0fe0b04 (the not-yet-known Leave out test), 76536e6 (task-page:1669 waits for each close to settle). The advisor confirmed green and is waiting on the owner's re-check. After the advisor merges and says so: open the docs-only follow-up PR from `main` with these local docs commits.
1. **READY sent (19 Dec, 00:37 IST)** for PR #230 head 69d567a (run 50361679094 all green, mergeable clean). Pushed on advisor approval: 5ab74ba (walk fixes), 9ebd1a1 (spec A + B), 70f163d (pgTAP 184 tiebreaker), 69d567a (uploads-card copy-history race). Waiting on the Owner's re-walk (walk script steps 1–18) and the advisor's merge.
2. Local docs commits on `phase-v50c` (it diverged from the remote, never force-push): handoff, walk script, release notes, IDEAS. They go to a docs PR from `main` after #230 merges (cherry-pick the docs commits onto a fresh branch).
3. The fix worktree is /tmp/…/scratchpad/v50fix on local branch `phase-v50c-fix` (= remote phase-v50c). `stash@{0}` in the main checkout is a duplicate working copy of 9ebd1a1 plus the local-only `e2e/zz-start-days.spec.ts`.
