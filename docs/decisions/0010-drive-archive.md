# ADR-0010: Google Drive is the permanent archive; MaxOff keeps a short-lived working copy

- **Status:** accepted, amended 2026-09-21 (submissions only; previews kept after retention), 2026-11-19 (the upload link, accepted 25 Nov 2026), 2026-11-25 and 2026-12-18 (task hand-ins) and 2026-12-22 (one Uploads place; pasted Google Drive links)
- **Date:** 2026-09-21

## Context
Pixora already keeps final files in Google Drive and has a 2 TB Google One plan on a personal account (no Workspace). Staff must **not** get access to that Drive, but their submitted work must survive them deleting their own copies or leaving. Videos are large, photos are small and must stay at full quality, and the team is on a mix of iPhone, Android, Mac and Windows.

## Decision
- **Two submission paths.** Files up to **25 MB (images)** and **100 MB (video)** are uploaded into MaxOff (R2). Anything larger is submitted as a **Google Drive link** from the person's own Drive.
- **Everything is archived to one company Google account.** Uploads are pushed to Drive from the server. Pasted links are duplicated with Google's server-side `files.copy`, so the bytes never pass through MaxOff and the company owns the copy.
- **MaxOff creates the folder structure and file names** (`Clients/<Client>/<YYYY-MM>/Photos|Videos/`, `YYYY-MM-DD_<task>_v<n>_<Name>_<nn>.<ext>`), and each Drive file's description links back to its task. The submitter fills in nothing.
- **Originals are never re-encoded.** Photos get a separate small JPEG preview (also solving HEIC display on Windows and Android).
- **Only submissions are archived.** Drive jobs are queued by `task_submit_version`, never by the generic upload completion, so logos, avatars and previews stay out of Drive.
- **Retention:** local **originals** are deleted after 90 days (photos) or 30 days (video), and only once the Drive copy is confirmed. Previews are kept. The Drive archive and all metadata are permanent.
- **A private or unreachable link** is flagged and the submitter is asked to fix sharing. It never blocks approval, and MaxOff re-checks and archives by itself once access is granted.
- Connecting or reconnecting the Google account is Owner-only. Tokens are encrypted at rest and never reach the browser.

## Consequences
- Storage stays inside R2's free 10 GB, and the long-term archive costs nothing extra because the Google One plan already exists.
- It depends on a personal Google account, so the connection will occasionally expire. The queue and the "Reconnect" banner make that a visible, recoverable event rather than silent data loss.
- Copying requires the file to be readable, so link hygiene is part of the workflow.
- Moving to Google Workspace later means switching to a shared drive, which changes `core/drive` only.

## Amendment 2026-11-19: the upload link (v4.5), accepted (owner, 25 Nov 2026; #89 7161949171)

The Owner approved the v4.5 upload-link screens on 19 Nov 2026 (`docs/design/v45-upload-link-sample.html` at 86a5e04; decisions on #89: 6879421505, 6879494745, 6879555186 and the sample's Q1–Q13). Three of them differ from the decision above, so this amendment records them. The two submission paths above are unchanged; the upload link is a **third path**, for files people outside the studio (or the Crew in the field) send for one task.

- **The bytes go straight from the uploader's browser to the studio's Google Drive.** The Worker opens a Google resumable upload session on the connected account (`drive.file`), into the task's folder, and hands the browser only that session's address. There is **no R2 copy**, so the 25 MB / 100 MB limits, the 90/30-day retention and "archived only once the Drive copy is confirmed" don't apply to this path: the Drive file *is* the archive copy. No size or type cap, beyond the safety limits in `docs/handoff/v45-security-review-plan.md` (C, D).
- **The uploader's own file and folder names are kept** under `<task folder>/<uploader name>/…`, instead of MaxOff naming each file. The task folder still comes from MaxOff (`Clients/<client>/<YYYY-MM>/<DD> - <task>`, v4.0, folders made on first use; the `<DD> - ` day prefix, the IST day the task folder is first made and never renamed for the date, is the owner's decision of 10 Dec 2026). Each file's history in MaxOff records who sent it, when, its size and its Drive id.
- **Nothing is re-encoded and no preview is made** for this path in v4.5. The Admin opens the files in Drive (Q6: the Admins already use the studio's Drive account).
- **MaxOff never deletes, moves or trashes an uploaded file** (Q7, owner 19 Nov; invariant 9). There is no Remove in MaxOff: the Owner or an Admin who wants a file gone deletes it in the studio's Google Drive. If a file MaxOff recorded is later missing from Drive or in its bin, its row shows **"Removed in Drive"** and its history stays. MaxOff learns this only by a metadata read (`files.get`, fields `id,trashed`, allowed under `drive.file` because MaxOff's sessions made the files): when an Admin opens an uploader's file sheet (the files on screen, at most once every 10 minutes each, never on a page load) and in a daily pass over the files of links active in the last 30 days (advisor, 19 Nov).
- Unchanged: the account and its connection are the Owner's (v4.0); tokens never reach the browser; Crew never get Drive access through MaxOff.

**Gate before the upload unit is built:** a browser on the preview origin must be able to resume a session it was handed (Google's 308 answers must expose `Range` across origins). The preflight half passed on 19 Nov (plan, "Pass 1 log"); the session half needs the staging Google connection. If it fails, the advisor is told before any other design is considered.

**Consequences:** the archive grows with every upload link, not only with approved submissions, so the v4.0 space alerts (80 %, 90 %) matter more. A link is a bearer credential; how it is made, scoped, limited and stopped is in the security review plan.

## Amendment 2026-11-25: task hand-ins (v5.0), accepted (owner, 25 Nov 2026; #89 7161998756, 7163887745)

The owner decided on 25 Nov 2026 (#89 7161998756) that Crew hand in photos and videos on a task inside MaxOff, straight into the task's folder in the studio Drive, by the same browser-to-Drive mechanism as the v4.5 upload link, and that this ADR is amended the same way. On 10 Dec 2026 the owner moved v5.0 ahead of the v4.5 upload link, so v5.0 is the first to ship that mechanism. Plan: `docs/handoff/v50-hand-in-plan.md`; sample: `docs/design/v50-hand-in-sample.html`.

- **The R2 submission path above (uploads ≤ 25 MB / 100 MB, previews, 90/30-day retention, `archive_state`) is replaced for task hand-ins.** It was never built. The browser sends each file to a Google resumable session the Worker opened on the connected account (`drive.file`), in `‹task folder›/v‹n›/…`. There is **no MaxOff copy and no preview**; the Drive file is the original and the archive. Reviewers open the files in Drive.
- **One subfolder per hand-in version** (`v1`, `v2`, …, the `task_submissions.version` the Mark done writes). Originals are never touched, moved, renamed or re-encoded, and a handed-in version's folder never changes. The person's own file names (and a laptop's folders) are kept.
- **MaxOff never deletes, moves or trashes a hand-in file**: "Left out" before handing in leaves the file in Drive; "Removed in Drive" is learnt by a metadata read only.
- **The pasted-link path (8.4a/8.4b) moves after launch** with v5.5 (owner, 25 Nov). A link written in the Mark done note still works.
- **Code placement:** the Google half (opening a resumable session with a fixed name, parent and size; asking Google for a finished file's size, parent and MD5) sits in `core/drive` beside v4.0; the browser half (chunked upload to a session address, resume, a few files at a time, a per-file MD5) in a new `core/upload` with no database access. v5.0's hand-in ships them first; v4.5's upload page will use the same two. The hand-in's own rules, data, actions and screens are `modules/handin`.
- **Gate before v5.0 is READY:** a real browser on the preview origin resumes a session it was handed (Google's 308 answers expose `Range` across origins), checked once against the real Google on staging; the e2e suite checks the same flow against a fake Google.
- Unchanged: the account and its connection are the Owner's; tokens never reach the browser; Crew never get Drive access through MaxOff.

## Amendment 2026-12-18: Leave out frees the space; one folder with version-prefixed names (owner 18 Dec)

The owner decided on 18 Dec 2026, after the final v5.0 walk, two changes to the hand-in rules above, both in v5.0 before its release (v5.0 never shipped, so no production data moves):

- **A. Leave out frees the space.** A wrong 5–6 GB file must not keep using the studio's Drive.
  - Left out **while it uploads**: the Worker cancels its resumable session at Google (a `DELETE` on the session address), so nothing is kept; the row reads "Left out", with nothing to restore.
  - Left out **once In Drive, before the version is handed in**: the Worker moves the file to **Drive's trash** (`files.update trashed=true`; `drive.file` covers files MaxOff made). It can be restored there for 30 days, and from MaxOff with **Put back** (`trashed=false`) until Mark done.
  - **After Mark done a version's files are locked**: nothing handed in is ever trashed, deleted or left out.
  - A trash or cancel that fails keeps the file and its record, says so, and can be tried again. History records who left out what, when, and that it went to the trash.
- **B. One folder, version-prefixed names, "Earlier versions".** The final files of a task sit together.
  - **No `v1/`, `v2/` subfolders.** Hand-in files go straight into the task folder, named `v‹n› - ‹original name›` (extension kept; a clash within a version gets " (2)"). A laptop's picked folder keeps its folders under a prefixed top folder (`v‹n› - ‹folder›/…`).
  - **Request changes names the files to redo:** the reviewer ticks the latest version's files that need redoing (none is allowed, for "add one more photo") beside the reason (still required).
  - **When the next version is handed in**, the ticked older files are **moved** (`addParents`/`removeParents`, no copy, no space) into one subfolder **"Earlier versions"** of the task folder. The task folder's top level is then the current final set. Moves are server-side, retried and audited.
  - Upload-link uploads keep their own uploader folders (unchanged).
- **This replaces two lines of the 2026-11-25 amendment:** "One subfolder per hand-in version" and "MaxOff never deletes, moves or trashes a hand-in file". What stays: originals are never re-encoded or renamed after upload, nothing handed in is deleted, MaxOff never deletes a file outright (the trash is Drive's, restorable), and the person's own file name follows the version prefix.

## Amendment 2026-12-22: one Uploads place (v5.5), accepted (owner, 22 Dec 2026)

The owner approved one **Uploads** place on a task in place of the two cards above ("Uploads approved, A", 18:17 IST), and a table of who gets which way to add files (18:03 IST). WORKFLOWS §5C.1 and PERMISSIONS §1 hold both; what changes in the decisions above is this:

- **The task's Admins add files too, whether they are on the task or not**, under their own name (owner: "let the admin have an option for 3 types of uploads"). They were the assignees' alone. "The task's Admins" now also means an Admin who is on the task and one who coordinates any freelancer on it, in everything: they open its files in Drive, see the senders and are told about them (accepted, owner, 23 Dec 2026). The Owner adds files on a task they are on; on the others they have the upload link ("if it's a drive link then they can paste it in the brief or the chat"). The work itself (Noted, Start, Mark done) stays the assignees'.
- **A file that came by the upload link is part of the version that is open when it arrives**: counted (the number beside a version: accepted, owner, 23 Dec 2026), handed in by Mark done, and listed for whoever checks. Until now it belonged to no version, so a task whose files all came by link read "Handed in without files".
- **It can be ticked to redo, and then it moves once (accepted, owner, 23 Dec 2026).** When the next version is handed in it goes into "Earlier versions", as "‹sender› - ‹name›", like a hand-in's file (2026-12-18). That is the one exception to "never moves" of 2026-11-19: MaxOff still never leaves out, trashes or deletes a file that came by the link.
- **The Crew are told how many files came by the link, and whether more are coming** ("only the number"). Never the link, a sender, a file's name or anything to open.
- **A finished upload's file is the one its own Google session names**, for files added on the task as for the upload link.
- **A copy that arrived damaged goes to Drive's trash once the good one is in (accepted, owner, 23 Dec 2026).** It is MaxOff's own broken upload of a file that somebody added again. Until then it stays, and one that somebody renamed or moved is left alone. Before, only Leave out did this (2026-12-18).
- Unchanged: one task folder with version-prefixed names, each sender's own folder beside them, Leave out and Put back before Mark done, nothing handed in is ever trashed, tokens never reach a browser, and the Crew never get Drive access through MaxOff.

## Amendment 2026-12-22: a pasted Google Drive link, copied by MaxOff (v5.5), accepted (owner, 22 Dec 2026)

This ADR said from the start that a pasted link is duplicated with Google's own `files.copy`. It was never built: v4.5 and v5.0 brought files in another way. The owner's nine answers and his table of 22 Dec 2026 settle how it works now. WORKFLOWS §5D holds the rules, DATA-MODEL §8c the tables, ADR-0020 Google's permission and the key. What changes in the decisions above:

- **A folder may be pasted, not only a file.** Everything inside it is copied with its folders, into the folder of the task (`<Client>/<YYYY-MM>/<task>/<sender> - <name>/`), never into `Photos|Videos/`. A pasted link's top item carries the version prefix like any other file; what is inside keeps its own names.
- **Only what anyone with the link can open is copied.** MaxOff looks as a stranger, without an account, at the link and at every folder in it. Being shared with the studio's account alone isn't enough: whoever pasted it is asked to have the link opened.
- **The database decides, the Worker asks Google.** `drive_link_next` hands out one step at a time under a lease, and only a person or that function changes a link's state. A copy is written down before it is asked for and looked for before it is asked for again, by a marker on the copy (`appProperties`), so a run that is cut off never leaves a second copy.
- **Checked like everything else:** by size and checksum against the original. A copy that doesn't match is made again, and after two tries kept under a name that says it is older.
- **It never holds the work up for longer than it must.** Mark done waits while a link is being looked at or copied, never while it is private, failed, in part or stuck. Google's time never makes anybody late.
- **Leave out trashes only MaxOff's own copy,** the link's one top item, until Mark done. The source is never changed, moved or trashed, and nothing that was handed in is ever trashed.
- **Uploads come first.** MaxOff copies at most 500 GB of Google's 750 GB a day, less what people uploaded, and always leaves a tenth of the studio's Drive free.

Considered and not done: copying with the studio's account alone (it would open what other people shared with it), copying from the person's phone (their data plan, and the phone must stay awake), and telling people when a copy has finished (owner: nothing is sent).
