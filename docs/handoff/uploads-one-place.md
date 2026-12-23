# uploads-one-place: v5.5's first part, one Uploads place on a task

Three builders, one branch, one push. The backend builder holds the branch. The card and the page arrive as bundles and each has its own part below.

Owner, 22 Dec 2026: "Uploads approved, A" (18:17 IST), the table of who gets which way (18:03 IST), the task page (18:41 IST). Rules: WORKFLOWS §5C.1, PERMISSIONS §1 ("v5.5: one Uploads place"), DATA-MODEL §8b.2, ADR-0010 amendment 2026-12-22.

## 1. The backend

**On `main` with v7.5 and v4.10.2**, whose changes to the same files are settled here (below, "Joined with v7.5 and v4.10.2").

**Built**
- Migration `20261223170000_uploads_one_place`, pgTAP **210** (274 checks). Its date is after the newest on `main`: `month close` came first. Expand-only: four nullable columns and one list that starts empty, `handin_redo.file_id` may be null, new helpers, functions re-created with their signatures. The files received by link before are placed in their version once (`app.upload_files_place`); the Preview job `staging-counts` says how many there are on staging. An older Worker works on the new database (the minutes before the deploy, and after a rollback): it ignores the read's new keys. **Two things are then not as on live:** a file that Google refuses for its daily limit holds Mark done for 15 minutes only, because the older Worker doesn't say why it waits; and a file too big by this morning's count of the space is refused with the usual words, but the Owner isn't told. Both end with the deploy.
- One rule for who may add files which way, `app.upload_way(task, way)`. The read and every write ask it.
- The task's Admins (`app.upload_manager`) also are an Admin on the task and one who coordinates any freelancer on it. They add, leave out and put back their own files without being on the task (`app.handin_actor`). Noted, Start and Mark done are as strict as before.
- Files that came by the upload link belong to a version: counted, handed in, ticked to redo, moved to "Earlier versions" as "‹sender› - ‹name›".
- An upload nothing has moved for 15 minutes no longer holds Mark done, one of the six places, or room in Drive.
- Mark done's refusal says whose files it waits for, in the same words as the card's `markDoneBlock(read.waiting)`.
- "Removed in Drive" for the card asks about both kinds of file.
- A finished upload's file is the one its own Google session names.
- A file that was damaged on the way is sent again when it is added again (its finished session no longer brings the damaged one back). Left out, the damaged one goes to Drive's trash.

**The read** (`readHandin`, also `/api/handin/versions`): the fields are described in `modules/handin/domain/choices.ts` and on `HandinRead`. For the Crew: `received` (a number, and whether more are coming) and nothing else about the link. pgTAP 210 pins the exact keys they get and searches their whole answer for names.

**Changed on purpose in older tests** (each because of the owner's table): 182 (who the task's Admins are: an Admin on the task, a freelancer's coordinator), 186 (the task's Admin may add; the Owner not on it still may not), 00 (six new internal helpers).

**Proven apart from the suites**
- The one-time placing of files received before: 13 cases on a database as it is live, then the migration.
- The read's time, 300 files added and 300 by link, three versions: the Crew's as today (14 to 16 ms in Postgres); the Owner's and Admins' 35 ms, from 15. The page read that share separately before.

**Settled last in the backend, 22 Dec** (each with a test)
- A new Google session starts from nothing, so a file sent again from the start isn't "Stuck" while it goes.
- The damaged copy of a file that is added again stays in Drive until the good one is in, then goes to Drive's trash (`handin_files.damaged_copies`). Google's daily limit is told apart from a page that was closed (`google_limit_at`): Mark done waits for it. Both 23 Dec.
- Google says the Drive is full, or our count of its space is old: the right words, the Owner told, and the file holds nothing up. A start that Google refused for any other reason holds nothing up either.
- A file of the upload link and Mark done at the same moment go through together (`app.task_lock`).
- A Leave out whose step in Drive was cut off offers Try again.
- "Files received" tells the Crew how many, and nothing else.
- The page names the file it carries on with at every start, so one left out from elsewhere stays out while it waits for Google too.
- A file removed in Drive before the hand-in and brought back after it: not counted, no "Arrived after Mark done", no tick.
- Only what was handed in is offered to tick to redo; the first 200 files that came by link, as written in WORKFLOWS §5C.1.
- 300 files added and 300 by link: the read takes 25 ms for the Crew and 57 ms for the Owner on a studio with 6,500 ticks; Approvals' count of 40 hand-ins 10 ms.
- **Not changed:** a file that never got there stays on the version handed in as "Not handed in", with nothing to tap: from Mark done on nobody changes a version. v7.5's nightly job fails it after 8 days.

**Joined with v7.5 and v4.10.2** (23 Dec)
- This migration comes after both. `handin_file_start` and `upload_files_received` here hold v7.5's changes as well (15 minutes, six at once, no names for the Crew); pgTAP 201 now expects "2 files received by link" for the Crew. `00_core_base` counts 182 internal functions.
- v4.10.2's Hand-in fixes live on in the new card: Google's exact words for the daily limit (`core/drive/refusals.ts` is its file, unchanged), Put back for a file renamed or moved in Drive, a file left out while it waits. Its three browser tests on left-out files are in `handin.spec.ts`, written for the new card.
- **New on top:** a file left out on another device stops on this one as soon as the page says so (`settleLeaving`), and picked again it is a new file. An answer about a try that was cancelled changes nothing any more (`core/upload/engine.ts`): before, a file picked again right after ✕ could wait for ever.
- **When the session ends while files are sent**, they wait, v7.5's notice says why, and they go on after a sign-in from another tab (`answered` in `adding-engine.ts`). A file's end never re-reads the page meanwhile.
- The rights v7.5 gave to functions re-created here stay. New for the server only: `app.upload_way`, `app.handin_actor`, `app.handin_waits_for`, `app.handin_link_files`, `app.handin_space_held`, `app.upload_was_gone`, `public.handin_file_no_room`. For members too: `app.upload_moving` (pure arithmetic on times).
- **The Drive connection (#249) and the calm Today (#248) are joined too** (23 Dec): `00_core_base` counts 183 internal functions; the race test of a left-out file also has a file somebody put there by hand (`handin.spec.ts`); Settings names both Google values when they were pasted into each other's box.
- **The owner's answers of 23 Dec** (every new way is a yes) are in `kickoff-decisions.md` and ADR-0010.
- `removeTasksTitled` in `e2e/helpers.ts` now removes a task's upload links, senders and files too, in the right order.

**Tell the owner on release day:** switch "Has hand-in" off for Meeting and on for Shoot (advisor's plan, release 8).

## 2. The Uploads card

Approved by the owner on 22 Dec 2026 ("Uploads approved, A": the file names on the card). The pictures and the tap-through page are in `maxoff_data`; the rules are WORKFLOWS §5C.1, §5B.1, §5B.3, §5B.5 and DESIGN "A calm list inside one record".

**Built** (c1: files and the upload link; a pasted Drive link is c2)
- **One slot, `tasks/[id]/uploads-slot.tsx`**: a server component the page places in one line. It fills the width it is given and is nothing at all when there is nothing to show or add, so the page can move it without touching it.
- **`uploads-card.tsx`**, different for each role: whoever does the work reads every file in full; the Owner and the task's Admins read names, a word only while something isn't in. Five names, then "n more files", "n more people".
- **`uploads-window.tsx`**: the button's question, "Where are the files now?", and the link's own step. One way left: no question, the button is that way and starts at once.
- **`uploads-panel.tsx`**: everything the card leaves out, one tap in. **`uploads-questions.tsx`**: ✕'s question, and Stop link's with its tick.
- **One row, one ✕ from the pick to Drive** (`modules/handin/domain/rows.ts`): this device's list and the server's are joined by the file, never one swapped for the other. `e2e/handin.spec.ts` holds a finger on ✕ while a notice re-reads the page.
- **What this device is sending belongs to one version and one person** (`modules/handin/components/adding.ts`): the next version starts empty, and so does the next person to sign in on the same device.
- **One solid button per page:** the page says whether the card may have it (`solid`, true while the page has no next step of its own).
- The two old cards are gone (`handin-card`, `handin-adder`, `uploads-card` in their modules, and what only they used).
- **Settings → Task types: "Takes files"** ("Has hand-in" before), "no files" on the row. The column stays `has_handin`.

**Changed on the way, each for a reason**
- A start call that got no answer is no refusal: the file waits and is asked for again by itself (before: "Files can't be added to this task now").
- A file's end that never reached MaxOff is sent again (before: it stayed "Uploading" for the others).
- A dropped folder is opened, with every file in it (before: one row that failed).
- Two people asking for the link at once: the second finds the task's one link.
- **On a task whose link's end would tell the person themselves, Stop link only stops the link** (before, "Received, mark Done" did both). Mark done is beside it, and stops the link too.
- "Make a new link" for a working link is gone from the screen: Stop link, then Create an upload link. The database's `upload_link_renew` stays, used for a link made with an older key.
- A ✕ whose call never reached MaxOff says so in its question, and the file goes on meanwhile (before: it was left hanging).
- A file left out before MaxOff knew it is left out there from a route, `/api/handin/leave-out`, not a server action: no action runs outside a tap (ARCHITECTURE §4.4).
- A version handed in without a file that never got there says "Not handed in" on it (before: "Failed", with a Try again that could only be refused).

**Put back on 23 Dec 2026** (the owner: "don't remove anything explicitly without asking me"; our own comparison of every page, both builds, 20 tasks, seven people), each with a test
- **Older versions, whole again in the panel:** how many files and how big, why it was late, everyone who sent by the link (a tap opens their files, as on the live card), what was left out and by whom, and how its link ended.
- **"Handed in with a note only."** (or "without files.") with who and when, for everyone and also once the task is complete; in the panel for an older version. **A link made with an older key** says so on its row, and "Create an upload link" replaces it.
- **↗ on every file** also for an Owner or Admin who does the task's work; **Open in Drive** as long as the task has a folder, also right after changes were asked for; "Check before opening" on the card itself.
- **A tap on any row opens the panel**, for the Crew too: Drive's name, sizes, who and when are one tap in for everyone.
- **The link:** everyone together ("2 people · 30 of 33 files · 51.4 GB"; one person with two links is one), "2 in progress · 1 still to send", "looks finished", how long it works, and a link that stopped unused. Stop link warns while somebody sends, and says who has been told.
- **A folder's every file is sent**, the hidden ones too. The line while sending says how much ("2 of 5 so far · 3.1 of 5.4 GB"); Mark done's window, how many files would stay behind.
- **Who ticked a stage and when**, and why it can't be ticked, in every list; the chat's small lines from before its first message; "in 2 days" after a deadline; ⤢ only while the chat shows; a thin line with the task's name and deadline over the work once the header has scrolled away.
- Sizes of the team's files are written as before ("512.4 MB"). The files to redo are in the card's own order.
- `domain/panel-view.ts`: what only the panel and a sender's sheet say, loaded after the page (as the pasted links' branch has it).

**From the second review, a hunt for bugs on the real store and engine** (each has a test that fails without its fix; the live card has most of them too)
- **The app's own re-reads no longer end an upload.** Next answers a re-read that fails, or one from a server updated since, by loading the whole page, and every file on its way stopped with it: MaxOff opened again without a signal, a notice in a weak spot, a deploy during a long upload. While this device sends files, `rereadPage()` (`core/upload/sending.ts`) asks MaxOff for its version first, for a return, a notice, a pull and a file's end. Next has a flag of its own for this (`experimental.useOffline`), in IDEAS.
- **The browser asks before MaxOff is closed on every screen** while files are on their way (before: only on the task's page).
- **A seventh file at once waits and starts by itself** (before: red, "Too many at once", after almost every ✕ on a file being sent). The order after Google's pause is the small-fixes branch's `createHold({ known })`, line for line.
- **A failed file sent again is on its way in MaxOff too** (`askAgain` in `core/upload`), so Mark done waits for it. The sender's page of the upload link doesn't ask for it, and works as before.
- **A damaged file can be added again** (with the backend's `handin_file_done`, bundle 04).
- A colleague's file left out while their phone sends it stops there, and no longer comes back as a new one (`fileId` in `/api/handin/start`).
- One file whose start never gets an answer keeps no other waiting (the shared engine; the link's page gains it too).
- A link somebody else stopped goes from the card when Copy or Stop is tapped, and says why. A double tap on ✕ takes one file. A file a colleague got in first is named. A big file is read once for its checksum, however often it is sent.
- Removed at the very moment MaxOff says "wait" (six at once, or Google busy), a file no longer comes back by itself.

**Mended on 23 Dec, in the evening** (each with a test that fails without its fix)
- A failure MaxOff hadn't heard of yet is out of date once the file is sent again: it no longer arrives afterwards and marks it failed.
- Every background call says whose files they are (`viewerId`); with somebody else signed in MaxOff refuses it (`OTHER_PERSON`), and the files wait for their own person. Sign out says so and stops them (`stopAllSending`).
- A checksum worker whose code doesn't load is replaced by reading on the page. Before, the end of those files was never told, and after six nothing more started.
- "Finishing…" until MaxOff has answered, and closing MaxOff is asked about until then.
- What the browser couldn't read of a dropped folder is named (`droppedFiles` answers `unread`), on the sender's page too.
- Why a version was late, and why the task was reopened, come from `turns` in `task_page()`, never from the 50 newest history lines.
- Mark done counts this device's refused files too (`onlyHere`). A sender whose link was stopped and replaced stays on the card (`sendersInView`). A version's number never counts files that came after Mark done (`handedInSummary`).
- Request changes names whose file it is ("Sam - C0001.MP4") with its folder under it, and sends only ticks still in the list.
- A cancelled task says why its version was sent back, and lists the unfinished one.
- A tap before the page is alive opens the window once it is. The Crew's button, which opens the phone's own picker, is off until then: a picker opens only within a tap.
- A window whose code was lost says "Couldn't reach MaxOff", and the next tap asks again. ✕ and ↗ each keep 44 px. A screen reader hears the words of the line while sending, never the count.

**Shared pieces this part changes:** `core/upload/engine.ts` (`askAgain`; a cancelled session, 499, is a gone one; a start with no answer waits behind the others), `core/upload/sending.ts` (new), the app's own re-reads (`refresh-on-return`, `live-updates`, `pull-to-refresh`), `alert-dialog.tsx` (a long title wraps), `modal-surface.ts` (a phone question's buttons take two lines when large text leaves no room; at the normal size nothing changes).

**Tests:** `e2e/handin.spec.ts` (files), `e2e/uploads-card.spec.ts` (the link and each role), `e2e/upload-flows.spec.ts` and `e2e/upload-page.spec.ts` (the sender's side, now through `uploadLinkBy` in the helpers), unit tests in both modules and `uploads-words.test.ts`. `scripts/upload-pentest.mjs`, `scripts/upload-roundtrip.mjs` and `e2e/guide-shots.ts` use the new card. The fake Google now keeps a chunk's bytes at their own place, as the real one does: before, the last of a cut-off chunk could be counted twice beside the next.

**For c2** (a pasted Drive link): one more row in the window, one more kind of row on the card and in the panel. `UploadWays` and `heldWords` already take a third way.

## 3. The task page

Approved by the owner on 22 Dec 2026, 18:41 IST: "Option B, but you can reduce the width of the right column". The pictures are in `maxoff_data`, `2026-12-22-task-page-final/`; the rules are WORKFLOWS §3.1 "The task page as it reads", DESIGN §6 "The task page's two sides", ARCHITECTURE §14.1, and the decision block in `docs/decisions/kickoff-decisions.md`.

**Built**
- **A laptop has two sides** (from 800 px of content): the work on the left; on the right the reader's one step, then one card where **Details and Chat take turns, Chat first**. The right side is 38 % of the content, 320 to 420 px (392 at 1280), as tall as the screen, and never scrolls away. Below that, and on a phone, one column with the views' bar as before.
- **The first line** says where and when: the state, a shoot's day, time and place, the deadline (red once it has passed), and the client for the Crew.
- **Drawn for whoever reads it:** the Crew's stages are to tick; an Admin's are a short list; the Owner's are one row that opens. A long brief folds for whoever isn't doing the work.
- **One line on where the task stands** ("Rohan marks it done", "Waiting for the Owner's approval") only while nothing waits for the reader. Beside a step: who else hasn't noted the task.
- **The status follows the answer at once** after Mark done, Approve and Request changes (his walk of 18 Dec), before the page is read again.
- **First names in passing**, full names in Details and History.
- **The words that came with the work** are under the files they came with ("Rohan: …", "Late: …"). On a task that takes no files they lead the work, and fold under "Handed in before · reopened 16 Oct" once it is back with its people.
- **The three small gaps of 18 Dec** are in: ⋯ has "Add a stage" while a task has none, a task nobody has written on shows only the box to write in, and a finished task counts nothing as new.
- The guide says it all for the three roles.

**Where things are**
- `tasks/[id]/page.tsx` puts it together; `<UploadsSlot>` is its one line for the files.
- `modules/tasks/components/`: `task-view.tsx` (the views, the answer that comes before the page), `task-side.tsx` (the switch and Details), `task-chat.tsx` with `task-chat-feed.tsx` and `task-chat-composer.tsx`, `task-next-step.tsx`, `task-stages.tsx` (`look`: tick, read or fold), `task-brief-text.tsx`, `task-remind.tsx`, `task-page-skeleton.tsx`.
- `modules/tasks/domain/`: `whenAndWhere`, `briefFolds` (`page.ts`), `standingLine`, `notNotedLine`, `taskAfter` (`task.ts`), `chat-feed.ts`.

**One solid button a screen:** the reader's step, or Resume; without either, the end of the upload link once everyone has sent; else the chat's Send. The page decides (`free` in `page.tsx`); the card says when it has it (`useTakesSolid` in `task-view.tsx`), and the page knows it for the first paint (`everyoneSent`).

**Found on the walk and on today's `main`, and fixed**
- As the Admin's Approve window closed, its words changed to the Owner's ("This is the final approval"). A reviewer's window now keeps what it was asked about until it is gone.
- With the chat beside the work its message box loads with every task on a laptop. Its file lost on a weak signal would have replaced the task with the error screen; now the outline stays, and the box comes by itself a few seconds later (`e2e/stale-chunk.spec.ts`).

- It holds too (22 Dec): a task left open in a background tab marks no message read (what came meanwhile is under "New" on return); an old "Late:" reason isn't shown under a version handed in on time; a Mark done or Resume window never opens by itself after a hold; the chat opens in its place on a reload; whoever coordinates a freelancer isn't told of them as somebody else.

**For whoever merges**
- What shows where is decided by CSS alone (container queries on the content's width), so the first paint is the page. Nothing asks for the window's size to decide what to draw.
- `task-standing` is the one slot of the line on where the task stands, wherever it sits. `task-needed` is gone.
- Any test that opens a task on a laptop: Chat is already open there. `taskView(page, "work" | "chat" | "details")` in the helpers goes to a view at any width.
- The page's first load is 826 KB of 835 (live 776): the card's code comes with the page now. Little more fits without taking something out. **Splitting the card for whoever can't upload was looked at and left:** what only they need is about 9 KB of it, and this device's own files and the server's list are one row each on purpose (no row goes away under a tap), so the Owner would need a second card kept in step with the first.
- What comes after the page weighs too: a part there takes its numbers from `domain/limits.ts`, never from `schemas.ts` (`light-parts.test.ts`), and nothing measures the page as it comes alive unless the answer is used (ARCHITECTURE §19).
- **The walk:** `e2e/walks/uploads-one-place.walk.ts`, on the preview, one run (`job=walk`, `also=uploads-one-place`, any role): it signs in as each person in turn (`e2e/walks/as-role.ts`) and plays all six parts, on a laptop and at 375 px: Admin, Crew, Admin, Crew, Admin, Owner. One task goes all the way round, with real photos through every way files get in, and ends cancelled. The Owner's own is `uploads-one-place-owner-walk-script.md`.

**Tests:** `e2e/task-page.spec.ts`, `e2e/task-layout-back-gesture.spec.ts`, `e2e/task-walk-fixes.spec.ts`, `e2e/loading-screens.spec.ts` (the outline at every size), and the specs that open a task (`tasks`, `view-scroll`, `back-link`, `notifications`, `push-cron`). Unit tests for every line of words in `modules/tasks/tests`.

**What the team will notice:** on a laptop the chat is beside the work and stays there; the next step is at the top right; a shoot says its place without a tap; the status changes the moment they tap. On a phone the page is where it was, with less on it.
