# MaxOff v5.0: hand in your work (release notes, draft)

**Not released yet.** Release candidate: `phase-v50c` @ `9ebd1a14` (any later commit is docs only). Built on v4.5's upload to Drive (live since v4.5.0). The Owner tags after the phone walk.
This is the plain-words draft for `docs/RELEASE-NOTES.md`.

## What the team will notice

### Everyone: a tidier task page
- **One order on every task:** the Hand-in panel, then the brief, then the stages. Nothing changes place when a task is handed in.
- **Your next step never hides.** On a laptop it sits in a box at the top of the right column (Mark done, Approve, Request changes, Remind), above who is on the task. In a narrower window that box sits at the top of the work. On a phone it is the bar at the bottom, as before. The title is shown in full.
- **v2 / v1 switch** in the Hand-in panel: a version sent back has a dot, and its reason sits with it ("Changes requested by Asha on v1").
- **Stage controls are behind "Edit stages"** (for the Owner, the person who created the task and the approving Admin). Ticking stays one tap.
- **A finished task looks finished:** no due date, and the stages fold to one line ("3 of 6 ticked when the task was completed").
- **Chat:** a message you send shows at once ("Sending…"), instead of after a pause. **Long file names** wrap instead of being cut.
- **Checkboxes are easier to see:** an unticked box now has a darker edge everywhere in MaxOff (it was too faint to read against white).

### Crew
- **Hand in photos and videos inside MaxOff.** An open task has a **Hand-in** panel. Tap **Add photos and videos** (on a laptop: choose files or a whole folder, or drop them in). Each file goes straight into the studio's Google Drive, into the task's folder, at full quality. MaxOff keeps no copy and never changes your files.
- **Mark done hands them in.** The sheet says what goes with it, for example "Hand-in v1 · 12 files". If changes are requested, new files go into v2. v1 stays exactly as it was.
- **A file says "Starting…" for a few seconds** while Google gets ready for it (longer for a version's first file, while its folders are made), then "Uploading" with its percentage.
- **Keep MaxOff open until every file says "In Drive".** Uploads keep going while you move around MaxOff. A lost connection carries on by itself. Closing MaxOff stops them.
- **Added the wrong file?** Tap **Leave out** on it before Mark done. It isn't counted, and it doesn't use the studio Drive's space: one still uploading stops at once from its own row and nothing is kept (if it had just finished, it goes to Drive's trash instead, and MaxOff says so); one already in Drive moves to Drive's trash (restorable there for 30 days), and **Put back** brings it back until you mark the task done.
- **Your files are named with their version** in the task folder ("v1 - photo1.jpg", "v2 - …"): no v1/v2 folders. If changes are requested, the files to redo are named in the reason ("Redo: v1 - photo3.jpg").
- **Files are optional.** A task with nothing to hand in is marked done with a note, as before. Meetings, calls and other types the Owner sets to "no hand-in" in Settings → Task types show no Hand-in panel at all.
- Everyone on the task can add files; only the primary owner marks it done.

### Admins
- **See what was handed in.** On the task page, the Hand-in panel shows each version (v1, v2…): who handed it in, when, the note, and each file's name and size; a sent-back version shows the reason. The old "Hand-in" card is gone on these tasks: everything is in Files. Approvals says it too ("v2 · 14 files").
- **Open in Drive.** On the tasks you created, approve, or run for a freelancer you coordinate, each file has **Open in Drive**, and "Open the folder in Drive" opens the task folder (every version's files are in it). They open in the studio's Google Drive, so use the studio's account in your browser.
- **Request changes: tick the files to redo.** The sheet lists the version's files with checkboxes (none is fine), beside the reason. When the redo is handed in, the ticked files move into the task folder's **"Earlier versions"** folder, so the task folder always holds the final set. In MaxOff they read "Redone in v2".
- **Flags, not blocks.** A file deleted in Drive shows "Removed in Drive". Programs and web pages show "Check before opening".

### Owner
- Everything the Admins see, on every task.
- **Settings → Task types → "Has hand-in".** It is on for every type. Untick it for types with nothing to hand in (meetings, calls, site visits): their tasks show no Hand-in panel. Files are never required to mark a task done.
- **If the studio Drive is nearly full**, a file that would not fit is refused with "The studio's Drive is nearly full", and you're told once a day.
- **If Google Drive needs reconnecting**, the Hand-in panel says so, and Mark done with a note still works.

## Speed

Same-machine A/B in CI (PR #230 run 50247906531): release head `c18c8470` beside its merge base `c5233bef` (main), production builds behind the +150 ms proxy, 5 samples a route. Warm TTFB p50 / finished page (last byte) p50 in ms, head / base:

| Screen | Role | Warm TTFB | Last byte |
|---|---|---|---|
| A task page | Owner | 175 / 176 | 485 / 484 |
| A task page | Admin | 171 / 172 | 478 / 477 |
| A task page | Crew | 179 / 181 | 548 / 558 |
| Approvals | Owner | 176 / 174 | 663 / 666 |
| Approvals | Admin | 171 / 173 | 952 / 952 |
| Tasks | Owner | 179 / 176 | 980 / 980 |
| Tasks | Admin | 174 / 175 | 1267 / 1272 |
| Tasks | Crew | 182 / 183 | 1250 / 1252 |

Speed gate **PASS** for all three roles. Reads differ only as declared (`handin_versions`, `handin_counts`).

Staging, warm TTFB p50 in ms against the 600 ms cap, branch preview / `main-maxoff-staging` (runs 50252927440, 50254479683, 50255822768):

| Role | A task | Approvals | Tasks | Settings → Task types |
|---|---|---|---|---|
| Owner | 275 / 297 | 441 / 355 | 298 / 273 | 274 / 292 |
| Admin | 345 / 331 | 572 / 439 | 325 / 317 | 354 / 315 |
| Crew | 484 / 306 | — | 317 / 326 | 313 / 301 |

First-load JS: `/tasks/[id]` 829.0 KB against its 835 KB budget (not raised; about 6 KB of headroom left for the next version).

## Under the hood
1. Files go from the browser straight to Google Drive through a resumable upload the server opens (the v4.5 mechanism); the server never holds a file. Each finished file is checked against Google's own record (size and checksum).
2. Two new tables for the hand-in list, closed to every API role and read only through checked functions. Mark done waits for files still uploading and ties the version's files to it.
3. A per-task-type setting, "Has hand-in" (on by default).
4. Database changes are additions only. Nothing is removed or rewritten, so rolling back to the release before needs no extra step (the new tables simply go unused).

## The team message (WhatsApp, after the release)
> MaxOff is updated (v5.0). You can now hand in your photos and videos inside MaxOff: open the task, tap Add photos and videos, wait until each says "In Drive", then Mark done. The files go straight to the studio's Google Drive at full quality. Keep MaxOff open while they upload. Everything is in Me → How MaxOff works → "Add your photos and videos".
