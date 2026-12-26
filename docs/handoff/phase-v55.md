# phase-v55: v5.5, release by release

One branch name for the whole of v5.5, because `phase-v55-maxoff-staging…` is the preview address registered in the Google console. Each release starts it again from `main`.

| Release | What | State |
|---|---|---|
| **Two Google apps** (this one) | A second Google app beside the first; each connection is renewed by the app that issued it. Nothing new shows until its settings exist | built, on main with v4.10.2; the proof on staging comes next, from 14:00 IST on 23 Dec |
| c1. One Uploads place | One card and one button on a task for every way of adding files | its own branch, `uploads-one-place` |
| c2. Pasted Drive links and the copy | A folder or file shared by link is copied into the task's folder by Google itself | database, copier and actions built (local, on both of the above); the screens come after c1; see the last part here |


**26 Dec 2026, pasted links (v4.34.0) joined with v4.31.1, v4.32.0 and v4.33.0, and with the stories' "the connection comes back by a switch":** four migrations, `20261225200000` to `203000`, all on staging since 26 Dec, 00:05. Taps answer through `answered`, the page is read again by `useOwnReread`, `app.eod_report_payload` stands on v7.2's body (a cleared Late is no Late), laptop heights are `--button-h`, a stage's ⋯ keeps an early tap (`menuStandIn`), and so does the Uploads button wherever it opens the window (`data-hold-tap`). Next: one push, its full run, the short walks on the preview (`pasted-links-items`, then `pasted-links-look`), the owner's walk.

## What is built
- Migration `20261223021000_drive_two_google_apps`, pgTAP 211: `drive_account.oauth_app`, `drive_account.grant_ends_at`, a second signature of `drive_connect_complete`, `drive_status()` with both.
- `core/drive`: two optional settings (`env.ts`), the sign-in through the studio's own app once they are there (`connect.ts`), the renewal by the issuing app (`server.ts`), what Settings offers (`status.ts`, `connectionView`).
- Decision: ADR-0020. Runbooks: `incident.md` ("A bad release" → Google Drive), `secrets.md` (the Drive names were missing from the register).
- Staging tools: `staging-drive-secrets` takes the new names when they are set (also `GOOGLE_DRIVE_API_KEY`, read from c2 on); `drive-cors-check` knows both apps, and its job in `preview.yml` gets both pairs from c2 on.
- Expand-only both ways: an older Worker goes on using the first signature and the first app.

## What people see
- **Production, on release day:** the Owner reads two corrected lines in Settings → Google Drive (it no longer promises that archiving comes later, and it names handed-in files). Nothing else: the new app's settings don't exist there.
- **Once they exist**, only the Owner, in Settings → Google Drive: one reconnect, what Google will ask, and afterwards "Through the studio's own Google app."

## `deploy.yml`: the change it needs (its own commit)
The owner said yes to its three names on 23 Dec 2026, and to the same three in `preview.yml`'s `staging-drive-secrets` job. It has to be on `main` before the owner's steps on production below; staging's proof doesn't need it. Without the two values it changes nothing (run through the step's own `jq` for both environments: with both, with neither, with one).

## On staging, in this order
All of staging shares **one** Drive connection: the staging site, `main`'s preview and every branch's preview. A build without this release can't renew a connection made by the new app: about an hour after the move, uploads fail there until it is moved back or the build has this release. So the proof is one sitting, at a quiet moment, and the other builders are told first. Finish it within 55 minutes of the Reconnect: after an hour, an upload on an older build asks Google to renew, and depending on Google's answer that build marks the shared connection "Needs reconnecting" for every build. Then the owner reconnects once more.

1. The owner puts the test app's values in GitHub → Settings → Environments → `staging`: `GOOGLE_PERSONAL_CLIENT_ID`, `GOOGLE_PERSONAL_CLIENT_SECRET` (made fresh for this), `GOOGLE_DRIVE_API_KEY`.
2. Push this branch (its migration goes to staging with it), then Preview → `staging-drive-secrets` on it, then Preview again so the preview carries them.
3. The owner, on the preview: Settings → Google Drive → **Reconnect**, the staging test account, **Allow**. Expected: "Google Drive is **re**connected." and "Through the studio's own Google app." If it says "Now using the new Google account" instead, stop: Google then gives the account another id through the new app, and the first app's access was taken away.
4. Preview → `upload-roundtrip` on this branch: files arrive in the folder the first app made.
5. **The way back, the same day, tested last** (unless this release is merged that day). The owner, on the staging site itself, which runs `main`: Settings → Google Drive → Use another account → the same test account → Allow. `main` only knows the first app, so that puts it back for the staging site and every preview. Then Preview → `upload-roundtrip` on `main`'s preview: it must pass. Nothing was revoked, so uploads already on their way go on. The files of step 4 stay in Drive; the first app can't see them, which is right.
6. Once it is merged and on staging, do step 3 once more there and leave it. **More than 8 days later** the 9 am check must still read the space ("Checked …" in Settings). That is the last thing to prove (ADR-0020).

## The owner's steps on production, later (before c2 is of use)
1. Make the studio's own app, signed in to Google as the studio's account: the staging steps, with one return address, `https://app.maxoff.in/api/drive/callback`, and permission for the whole Drive.
2. GitHub → Environments → `production`: the two `GOOGLE_PERSONAL_*` values. They reach MaxOff with the next `v*` release: its Deploy run lists both names under "Secrets in this deployment" (with only one of them set, it sends neither and says nothing). **That list says a value is there, not that it is right.** The page decides: Settings → Google Drive must show the box that asks to reconnect. If it says "isn't fully set up here. Missing or wrong: …" instead, paste the value it names again (a Client ID ends in `.apps.googleusercontent.com`).
3. After that release: Settings → Google Drive → Reconnect, the same account, Allow.
4. A week later, in the Google account → Security → Third-party connections: remove the first MaxOff app.

From step 3 on, no deployment from before the one of step 2 may run on production, this release's own included (`docs/runbooks/incident.md`).

**After production has moved:** the loading screen of Settings → Google Drive gets the line "Through the studio's own Google app." too, so nothing moves as the page comes in.

## c2. Pasted Drive links

Rules: WORKFLOWS §5D, PERMISSIONS §1 (third column), DATA-MODEL §8c, ADR-0010 (amendment 2026-12-22, pasted links), ADR-0020 (amendment: the API key). On `uploads-one-place` and the two Google apps; it ships last.

**Built**
- `20261225200000_v55_drive_links`, pgTAP **212**: the three tables, who may paste, the copier's steps, Google's limits, the notices.
- `20261225201000_v55_drive_links_handed_in`, pgTAP **213**: links in a version, Mark done, redo, on time and overdue, "Removed in Drive"; pgTAP **215**: the five-minute watch waits for nobody's lock.
- `20261225202000_v55_job_runs`, pgTAP **214** (its own small commit): the three every-minute jobs say when they were called, and one that stops is told to us (WORKFLOWS §8).
- `20261225203000_v55_empty_folder`, pgTAP **212** (5a): a folder that looks empty is looked at again by itself, every minute for ten minutes and then daily for 7 days, and nobody is told "no files" before those ten minutes are over; the same ten minutes when only the studio's account sees what is in it. The first look at the real Google (25 Dec) had a stranger's list of a folder opened seconds before come back otherwise than expected; the check now says how it differs and after how many seconds it is whole.
- `core/drive/copy.ts` (Google's side) and `pasted-link.ts` (what counts as a link); `modules/drive-links` (the every-minute job, `/api/cron/drive-copy`); `modules/handin/actions/drive-links.ts` (what a person taps).
- `core/lib/one-truth.ts` `isTaskOverdue`: a task whose link was pasted in time isn't overdue while Google copies. Every screen and report that counts overdue goes through it or through the database's own rule; the contract test (151) holds one such task.
- Late and overdue in three more places: the calendar (`dueLate`), the Owner's own tasks on Today, and the late report judge a task with a pasted link as every list does.
- Expand-only: an older Worker works on the new database. Nothing can be pasted there, and links already there wait.

**Proven:** the database by its test files and by thousands of random stories (taps, answers that never came, a full Drive, another account, Mark done and cancel in the middle), each ending with every link settled and no file in Drive twice; the whole way against a pretend Google in a real build, `e2e/drive-copy.spec.ts` (17 stories: 1,050 files, a private link opened later, copying turned off, a file replaced while it is copied, Google's day limit, an answer that never came, cancel, Leave out and Put back…).

**The screens** (rules: WORKFLOWS §5D.1; the types are in `modules/handin/domain/drive-links.ts`)
- `modules/handin/domain/drive-rows.ts` holds what the card says of a link, whom it is for and how soon to read again; `drive-details.ts` what only the panel, the window and Mark done say, and what the viewer can do. Pure, `drive-rows.test.ts`. The database decides all of it (`canStart`, `canRetry`, `canLeaveOut`, `canPutBack`, `resumesAt`, `started`); no screen works a rule out for itself.
- `modules/handin/domain/page-follows.ts`: when the page itself is read again (Mark done's words are the page's, not the card's). Whatever is new on the page and hangs on a link belongs in its `standing`, or the page doesn't hear of it. Pure, `page-follows.test.ts`.
- `components/use-drive-links.ts` (live), `drive-link-taps.ts` (what a tap does), `drive-link-rows.tsx` (the card), `drive-link-details.tsx` (the panel), `paste-link.tsx` (the window's third way).
- On the page: `uploads-window.tsx` (the step), `uploads-card.tsx`, `uploads-panel.tsx`, `uploads-questions.tsx` (✕'s question), `uploads-done.tsx` (what Mark done says of a link), `page.tsx` (a link among what can be ticked to redo).
- Both Mark done sheets ask for the late reason by `judgedAt` (`core/lib/one-truth.ts` `isLateNow`), no longer by the phone's clock alone.
- Shared pieces: `core/ui/use-read-every.ts` (now also under the upload link), `core/ui/share-text.ts`, `core/lib/size-words.ts` `sizeOfWords`, `WorkingRow`'s own tap (`quiet-row.tsx`).
- **The task page's first load:** 822.4 KB of 835 on main 6886064, less than the first release's (827.6). What a tap needs loads after the page: editing the stages (`task-stages-editor.tsx`: drag, move, take out), the window, the panel with its rows (`detail-row.tsx`), the card's questions (`UploadsQuestions`), what a tap on a link does (`drive-link-taps.ts`), and their words (`drive-details.ts`, `left-out.ts`, and the upload link's `uploads/domain/panel-view.ts`, split from `card-view.ts`). A word the card shows belongs in `drive-rows.ts` or `card-view.ts`; any other in its half.
- The guide has "Paste a Drive link" for the Owner, Admins and Crew.
- `e2e/paste-link.spec.ts`: 24 stories against the real copier and the pretend Google: 10 at every width (1280, 375 and 430), 12 at 1280 only, 2 on phones only. It sets the organisation's one Drive connection, so it runs among `WORKING_HOURS_SPECS` (about two minutes more on each of those three shards).

**The Owner's walk of this part** (on the preview, while `drive-copier` runs; the test Drive connected through the new app)

Ready before it, in another Google account: a folder of about 20 photos and videos shared as "Anyone with the link", a private folder, and a folder with one file whose copying is turned off. A Crew member's task "Shoot day" with nothing in it.

| | Do this | You should see |
|---|---|---|
| 1 | Phone, as the Crew member: open the task, tap **Uploads**, then **Paste a Drive link**, and paste the first folder's link | Its name, how many files and how big, a second or two after the paste |
| 2 | Tick "All files are in this folder", tap **Copy 20 files** | The window closes, the row counts along ("6 of 20 copied") |
| 3 | Close MaxOff, wait two minutes, open the task again | It went on without the phone |
| 4 | **Add more**, paste the private folder's link | "This link is private". **Ask the sender** opens the phone's own share sheet with a ready message |
| 5 | Share that folder in Google as "Anyone with the link", then tap **Check again** | Its name and its files |
| 6 | Go back with the phone's gesture | The window closes, the task stays; its row says "Not copied yet" with **Copy** |
| 7 | Tap **Mark done** | It says what isn't copied yet, and doesn't let the task go |
| 8 | ✕ on that row; then paste the third folder's link and copy it | ✕ asks nothing, as nothing was copied. The third says how many can't be copied and copies the rest; its row then says "1 not copied", and **See which** names it |
| 9 | When the rows say "In Drive": ✕ on the first, **Leave it out**, then **Put back** on the message | It asks first; the copy goes to Drive's trash and comes back |
| 10 | **Mark done**. Then as an Admin of the task: open it, tap a pasted folder | The files are counted; ↗ opens the copy in the studio's Drive, in the task's folder, named "v1 - …" |
| 11 | As yourself, on a task you aren't on | The links are listed; there is no way to paste one |

**Good to know, nothing to do:** it changes nothing about today's two ways.
- At most 10 links in a version, 20,000 files behind one, and 30 pastes an hour for one person.
- MaxOff copies at most 500 GB a day, so uploads always have room (Google's own limit is 750).
- The folder is looked at again 3 hours later and the next morning at 9, for files the sender was still uploading.
- A copy that hasn't moved for 30 minutes says "Stuck"; Mark done no longer waits for it.
- Cancelling the task stops the copy and keeps what is there; opened again, it goes on. On hold changes nothing.
- A new version copies the link again, in full.

**On a preview** nothing copies by itself (no timer): Preview → `drive-copier`, "also" = how many minutes. It has to run during every walk.

**On staging, before the owner's walk**
1. The key: `GOOGLE_DRIVE_API_KEY` in GitHub → Environments → `staging`, made in the test app's project and limited to the Google Drive API. Preview → `staging-drive-secrets`, then Preview.
2. Preview → `drive-copy-check`: what only the real Google can answer. It works only in a Drive of at most 20 GB, a test account's, or in the one its owner named in `DRIVE_CHECK_ACCOUNT` (a staging secret), so the studio's own can never be the one it writes to by mistake. There it makes one folder of its own and lists nothing else. That folder goes to the trash at the end, also after a run that failed or was cancelled (the job's last step). With two or three links made in another Google account (`DRIVE_CHECK_LINKS`, a staging secret) it copies those too. Run it again more than 8 days after staging was connected.

**On production:** the studio's own app must be connected first (above), then the key, made in that app's project. Without either, nobody is offered to paste; everything else works.

**For whoever merges**
- `drive_links_watch` is a new pg_cron job (every 5 minutes) and `drive_copy` a third call on the Worker's every-minute trigger.
- v7.5 owns the list of who may run each function. New here for `service_role` only: `drive_links_claim`, `drive_link_next` and the copier's other steps (`drive_link_folder_gone` among them), `drive_links_check_claim`, `drive_links_check_daily`, `drive_link_seen`, `job_ran`, `jobs_stopped`. For members: `drive_link_paste`, `drive_link_start`, `drive_link_retry`, `drive_link_left_out`, `drive_link_put_back`, `drive_link_not_copied`.
- **Joined with v7.5 and v4.10.2 on 23 Dec.** pgTAP 202 names the eleven text columns the server alone writes; `core/observability/scrub.ts` is v7.5's file with the Google Drive patterns first in its list; `00_core_base` counts 217 internal helpers; pgTAP 145 and the restore runbook list 17 scheduled jobs; `lib/lock-job-tables.psql` holds both sides' tables; the every-minute route is in `worker/entry.js`.
- The four migrations are dated after `uploads_one_place` and `drive_two_google_apps`, and must stay last. All four are on staging (the first three since 25 Dec, 22:03 IST, the fourth since 26 Dec, 00:05): never edited again.

**On top, its own small commit: a Reconnect never changes the account** (the owner said yes on 23 Dec; it must be live before production moves to the studio's own app). Google opens with the account in use chosen; an answer from another one stores nothing, makes no folder and takes no access back, and the page names the account it expects, to the Owner only. "Use another account" and Connect after a Disconnect change the account as before. `core/drive/connect.ts` (what was tapped travels in the sign-in's own cookie), `google.ts`, `status.ts`; `connect.test.ts`, and a story in `e2e/drive-settings.spec.ts`. No database change. ADR-0020, point 4.

**And one more small commit: the move to the own app never makes a second "MaxOff" folder.** If the new app can't see MaxOff's folder while the first one still does, nothing is stored and Settings says so (`folder_not_seen`; `connect.ts`, `status.ts`, their tests; ADR-0020, point 4). For the walk, under the small things that differ: this line can't be seen on staging, it only guards January's step.
