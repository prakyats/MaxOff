# MaxOff v5.0: hand in your work (release notes, draft)

**Not released yet.** Release candidate: `phase-v50c` @ ‹sha at READY›. Built on v4.5's upload to Drive (live since v4.5.0). The Owner tags after the phone walk.
This is the plain-words draft for `docs/RELEASE-NOTES.md`.

## What the team will notice

### Everyone: a tidier task page
- **One order on every task:** the Hand-in panel, then the brief, then the stages. Nothing changes place when a task is handed in.
- **Your next step never hides.** On a laptop it sits in a box at the top of the right column (Mark done, Approve, Request changes, Remind), above who is on the task. In a narrower window that box sits at the top of the work. On a phone it is the bar at the bottom, as before. The title is shown in full.
- **v2 / v1 switch** in the Hand-in panel: a version sent back has a dot, and its reason sits with it ("Changes requested by Asha on v1").
- **Stage controls are behind "Edit stages"** (for the Owner, the person who created the task and the approving Admin). Ticking stays one tap.
- **A finished task looks finished:** no due date, and the stages fold to one line ("3 of 6 ticked when the task was completed").
- **Chat:** a message you send shows at once ("Sending…"), instead of after a pause. **Long file names** wrap instead of being cut.

### Crew
- **Hand in photos and videos inside MaxOff.** An open task has a **Hand-in** panel. Tap **Add photos and videos** (on a laptop: choose files or a whole folder, or drop them in). Each file goes straight into the studio's Google Drive, into the task's folder, at full quality. MaxOff keeps no copy and never changes your files.
- **Mark done hands them in.** The sheet says what goes with it, for example "Hand-in v1 · 12 files". If changes are requested, new files go into v2. v1 stays exactly as it was.
- **Keep MaxOff open until every file says "In Drive".** Uploads keep going while you move around MaxOff. A lost connection carries on by itself. Closing MaxOff stops them.
- **Added the wrong file?** Tap **Leave out** on it before Mark done. It isn't counted. It stays in the studio Drive, because MaxOff never deletes files.
- **Files are optional.** A task with nothing to hand in is marked done with a note, as before. Meetings, calls and other types the Owner sets to "no hand-in" in Settings → Task types show no Hand-in panel at all.
- Everyone on the task can add files; only the primary owner marks it done.

### Admins
- **See what was handed in.** On the task page, the Hand-in panel shows each version (v1, v2…): who handed it in, when, the note, and each file's name and size; a sent-back version shows the reason. The old "Hand-in" card is gone on these tasks: everything is in Files. Approvals says it too ("v2 · 14 files").
- **Open in Drive.** On the tasks you created, approve, or run for a freelancer you coordinate, each file has **Open in Drive**, and there's a link to the whole version's folder. They open in the studio's Google Drive, so use the studio's account in your browser.
- **Request changes asks for the files by name.** The box now says "Name the files that need changes, and say what to fix."
- **Flags, not blocks.** A file deleted in Drive shows "Removed in Drive". Programs and web pages show "Check before opening".

### Owner
- Everything the Admins see, on every task.
- **Settings → Task types → "Has hand-in".** It is on for every type. Untick it for types with nothing to hand in (meetings, calls, site visits): their tasks show no Hand-in panel. Files are never required to mark a task done.
- **If the studio Drive is nearly full**, a file that would not fit is refused with "The studio's Drive is nearly full", and you're told once a day.
- **If Google Drive needs reconnecting**, the Hand-in panel says so, and Mark done with a note still works.

## Speed

Same-machine A/B in CI (PR #230 run 50147059782): release head `35b2e06f` beside its merge base `c5233bef` (main), production builds behind the +150 ms proxy, 5 samples a route. Finished page (last byte) p50 in ms, head / base:

| Screen | Role | Fresh | Kept-alive |
|---|---|---|---|
| A task page | Owner | 486 / 486 | 484 / 487 |
| A task page | Admin | 494 / 494 | 491 / 496 |
| A task page | Crew | 544 / 548 | 541 / 550 |
| Approvals | Owner | 672 / 670 | 659 / 668 |
| Approvals | Admin | 992 / 953 | 943 / 956 |

Speed gate **PASS** for all three roles: no route's finished page slower than main beyond the limit, every warm TTFB p50 under 600 ms. Reads differ only as declared: `+ POST /rest/v1/rpc/handin_versions` and `+ POST /rest/v1/rpc/handin_counts`. The task page's first-load JS is 817.1 KB, within its budget, which was not raised.

Staging, warm TTFB p50 in ms against the 600 ms cap, branch preview / `main-maxoff-staging` (runs 50153524812, 50155700311, 50157600256 and 50158435655):

| Role | Approvals | A task | Settings → Task types |
|---|---|---|---|
| Owner | 434 / 401 | 341 / 405 | 326 / 374 |
| Admin | 466 / 478 | 359 / 500 | 323 / 521 |
| Crew | — | 340 / 399, 346 / 342 | — |

A first staging probe of `f7c6ce61` found the task page's finished page 114–143 ms slower than main: the Files card's read started after the page's own reads. `35b2e06f` starts it beside them; the task page now matches main on staging (Owner 954 / 1002 ms, Crew 890 / 932 and 906 / 883 ms).

## Under the hood
1. Files go from the browser straight to Google Drive through a resumable upload the server opens (the v4.5 mechanism); the server never holds a file. Each finished file is checked against Google's own record (size and checksum).
2. Two new tables for the hand-in list, closed to every API role and read only through checked functions. Mark done waits for files still uploading and ties the version's files to it.
3. A per-task-type setting, "Has hand-in" (on by default).
4. Database changes are additions only. Nothing is removed or rewritten, so rolling back to the release before needs no extra step (the new tables simply go unused).

## The team message (WhatsApp, after the release)
> MaxOff is updated (v5.0). You can now hand in your photos and videos inside MaxOff: open the task, tap Add photos and videos, wait until each says "In Drive", then Mark done. The files go straight to the studio's Google Drive at full quality. Keep MaxOff open while they upload. Everything is in Me → How MaxOff works → "Add your photos and videos".
