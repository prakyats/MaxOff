# MaxOff v5.0 "Hand in work" and the new task page: the Owner's walk (about 30 minutes)

Use the **installed app on your phone** (a 375 px-wide phone is the size checked) and a **laptop browser**, on the **preview** of this release (`https://phase-v50c-maxoff-staging.pixoraclips.workers.dev`, release candidate `531e9825` (any later commit is docs only)), never on the live app. Opening files in Drive needs the **studio's Google account** in your browser.
You need three sign-ins: you (Owner), the test Admin, the test Crew member.
Before you start, have ready:
- the studio Drive connected on the preview (Settings → Google Drive says "Connected");
- one **normal task with three stages** given to the test Crew member, with the test Admin approving, noted and started;
- one **Meeting task** given to the test Crew member;
- on the Crew member's phone, two photos and one short video.

Each step: **do this → you should see this.** Anything that moves on its own, jumps, or looks different from this list is a bug: tell me.

## Re-walk of the 18 Dec fixes only (about 10 minutes, then the new rules below)
The 18 steps that passed on 18 Dec are not walked again. On the new candidate:
1. **Admin, laptop, window about 960 px wide (one column):** open a task waiting for your check, scroll down → the Work · Chat bar with the short title stays on top; Approve and Request changes slide under it, never over it.
2. **Same, window wide (two columns), scroll down** → the right column's first line ("Check the hand-in…") stays below the top bar.
3. **Crew, chat (any width, try a ~500 px window too):** type a message, tap Send → it shows at once in the chat as "Sending…" and the box empties; a moment later it is sent.
4. **Open the Meeting task** (from Tasks, and once by its address) → while it loads, one short block is drawn where the Brief then appears; no Hand-in box, no stage rows, nothing jumps.
5. **Admin, a task you tapped Edit stages on, then the Crew hands it in** → under "Locked while it's with the reviewers" there is no "Add stage" until you tap Edit stages.
6. **Crew, add one photo** → the row says "Starting…" for a few seconds, then "Uploading" with a percentage, then "In Drive".
7. **Owner, Settings → Task types → edit a type** → the unticked "Has hand-in" box has a clearly visible edge (every checkbox in MaxOff is the same).
8. **Guide, as Admin and as Crew → Tasks** → it describes the v2 · v1 switch with its dot and the "Changes requested by … on v1" line.
9. **Tab title:** after opening a task, the browser tab names that task once the page has loaded (for a moment during loading it can still show the previous page: a known lag since v2.0, in IDEAS). **/my-day as Owner** still opens the "no access" screen: from before v5.0, in IDEAS.

## The two new hand-in rules (owner 18 Dec; about 10 minutes)
Open the studio Drive's task folder beside MaxOff (as Owner: the task → "Open the folder in Drive").
10. **Crew, phone: add two photos** → each says In Drive, named **"v1 - ‹name›"**; in Drive they sit **straight in the task folder** (no "v1" folder).
11. **Crew: Leave out one** → the sheet says it moves to Drive's trash; tap **Move to trash** (red) → "Moved to Drive's trash. It can be restored there for 30 days."; in Drive it is in the trash. Open "1 left out" → **Put back** → it is In Drive again, and back in the folder.
12. **Crew: add a large video and, staying on the task, tap Leave out on its row while it is still uploading** → **Stop and leave out**: it stops at once; nothing of it appears in Drive (not even in the trash); it does not start again.
12a. **Crew: add another large video and tap Leave out just as it reaches 100 %** → if it had finished, the message says "Moved to Drive's trash…" and the file is in Drive's trash, never left in the task folder.
13. **Crew: Mark done** (one photo left in).
14. **Admin, laptop: Request changes** → the sheet lists v1's files with checkboxes; **tick one**, write the reason → sent. On a phone the sheet closes with back and the task stays.
15. **Crew: open the task** → the reason ends with **"Redo: v1 - ‹name›"**, and that file shows **To redo** on v1. The notification says the same.
16. **Crew: add the redone photo** → it is named **"v2 - ‹name›"**; Mark done.
17. **Admin or Owner: open the task** → in Drive the redone v1 file has moved into a new **"Earlier versions"** folder inside the task folder; the task folder's top holds the final set (the v1 file that was fine, and the v2 one). In MaxOff, on v1 that file reads **Redone in v2** · In "Earlier versions".
18. **Approvals, the list's Request changes** → one quiet line: "To mark which files to redo, open the task."

## As Owner: the setting (about 3 minutes)

1. **More → Settings → Task types** → every type's row reads as before; none says "no hand-in" (every type starts with "Has hand-in" on).
2. **Open Meeting (Edit), untick "Has hand-in", Save** → "Task type saved"; Meeting's row now says "· no hand-in". The line under the box says its tasks show no Hand-in panel and files are never required to mark a task done.

## As the test Crew member, on the phone (about 8 minutes)

3. **Open the normal task** → the title in full under the bar, then the state chip and priority, the due date, and what is needed from you. In Work: the **Hand-in** panel first ("v1 · not handed in yet", **Add photos and videos**), then Brief, then Stages. Your next step is the bar at the bottom.
4. **Tap Add photos and videos, pick the two photos and the video** → each file shows its progress, then **In Drive** (green). Each file is listed once. The counter on top reads "2 of 3 · …", then "3 of 3". A note asks you to keep MaxOff open while they upload. Long file names wrap; nothing is cut.
5. **While one is still uploading, go to My Day and come back** → the upload kept going.
6. **On one photo, tap Leave out, then press back** → the question closes and the task stays. **Tap Leave out again and confirm** → the photo moves to "1 left out", and the counter drops to "2 of 2".
7. **Tap Mark done** → the sheet opens with **"Hand-in v1 · 2 files · … · all in Drive"** already in place; nothing moves. The note says "Anything the reviewer should know". Confirm → the task goes to the Admin.
8. **Open the Meeting task** → **no Hand-in panel at all**. Mark done works as before (don't finish it).
9. **Chat: send "Uploaded"** → your message appears at once, faded with "Sending…", then turns normal.

## As the test Admin, on a laptop (about 7 minutes)

10. **Open Approvals** → the task's row says **"v1 · 2 files"**.
11. **Open the task, full-width window** → two columns. Left: the title in full, the chip under it, Work / Chat, then the **Hand-in** panel ("Handed in", v1, who, when, the note, each file with **Open in Drive**, and **Open the v1 folder in Drive**), Brief, Stages. Right: a box with what is needed and **Approve** (green) over **Request changes**, then People and About the task.
12. **Make the window narrower (about two thirds of the screen), then wider again** → at about two thirds the page turns into one column: the box with Approve on top of the work, People and About the task at the end. Widening brings the two columns back. Nothing reloads or jumps.
13. **Tap "Edit stages"** → each stage gets its ⋯, remove and drag controls, and "Add stage" appears; **"Done editing"** hides them again.
14. **Tap Request changes** → the box asks to **"Name the files that need changes, and say what to fix."** Write "Re-export the video" and send.

## As Crew again, on the phone (about 3 minutes)

15. **Open the task** → in the Hand-in panel, **"Changes requested by ‹Admin› on v1"** sits above "v2 · not handed in yet". The switch reads **v2 · v1**, with a dot on v1. Tap v1 → v1's files and its reason; tap v2 → back. Then one back leaves the task (the switch adds no step).
16. **Add one file, then Mark done** → the sheet says "Hand-in v2 · 1 file".

## As Owner (about 5 minutes)

17. **Open the task** → Hand-in panel first: v2 handed in with its file. On v1 (the switch), its send-back reason. Both Drive links work for you. On a laptop, Approve is in the right-hand box; on the phone, in the bottom bar.
18. **In the studio Drive** (a browser on the studio account) → the task's folder (`‹day› - ‹task›`) has **v1** and **v2** inside it, beside any upload-link uploader folders. The left-out photo is still in v1 (MaxOff never deletes). The files are full quality, with the Crew member's original names.
19. **Approve** → the task completes. The page now shows **no due date**, and Stages folds to one line, "N of 3 ticked when the task was completed". There are no edit controls.
20. **Upload link and Done together:** on a task with an active upload link, the link's card sits at the foot of the Hand-in panel. Once the primary owner marks it done, the card folds to one row, **"Sent with the upload link · N files · Link stopped"**, which opens in place.

## The guide (about 2 minutes)

Open **Me → How MaxOff works** as each role and read these topics:
21. **Owner:** "Edit task types" (Has hand-in), "Open the files handed in", "Stages", "Approve or request changes".
22. **Admin:** "Open the files handed in", "Stages".
23. **Crew:** "Add your photos and videos", "Hand in your work with Mark done", and the task page topic ("Start work": anyone on the task can start it).

## Tidy up

24. **As Owner:** tick "Has hand-in" back on Meeting if you want meetings to take files. The test files stay in the studio Drive's test task folder: delete them there if you like (MaxOff never does).
