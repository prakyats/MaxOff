# uploads-one-place: v5.5's first part, one Uploads place on a task

Three builders, one branch, one push. The backend builder holds the branch. The card and the page arrive as bundles and each has its own part below.

Owner, 22 Dec 2026: "Uploads approved, A" (18:17 IST), the table of who gets which way (18:03 IST), the task page (18:41 IST). Rules: WORKFLOWS §5C.1, PERMISSIONS §1 ("v5.5: one Uploads place"), DATA-MODEL §8b.2, ADR-0010 amendment 2026-12-22.

## 1. The backend

**On main `3fce092f` plus `handin-finish-check` and `handin-put-back`** (v4.10.1 and v4.10.2). If they are on `main` by the time this is pushed, the merge is empty for them.

**Built**
- Migration `20261222131802_uploads_one_place`, pgTAP **210** (183 checks). Expand-only: three nullable columns, `handin_redo.file_id` may be null, new helpers, functions re-created with their signatures. An older Worker works on the new database: it ignores the read's new keys.
- One rule for who may add files which way, `app.upload_way(task, way)`. The read and every write ask it.
- The task's Admins (`app.upload_manager`) also are an Admin on the task and one who coordinates any freelancer on it. They add, leave out and put back their own files without being on the task (`app.handin_actor`). Noted, Start and Mark done are as strict as before.
- Files that came by the upload link belong to a version: counted, handed in, ticked to redo, moved to "Earlier versions" as "‹sender› - ‹name›".
- An upload nothing has moved for 15 minutes no longer holds Mark done, one of the six places, or room in Drive.
- Mark done's refusal says whose files it waits for, in the same words as the card's `markDoneBlock(read.waiting)`.
- "Removed in Drive" for the card asks about both kinds of file.
- A finished upload's file is the one its own Google session names.
- A file that was damaged on the way is sent again when it is added again (its finished session no longer brings the damaged one back). Left out, the damaged one goes to Drive's trash.

**The read** (`readHandin`, also `/api/handin/versions`): the fields are described in `modules/handin/domain/choices.ts` and on `HandinRead`. For the Crew: `received` (a number, and whether more are coming) and nothing else about the link. pgTAP 210 pins the exact keys they get and searches their whole answer for names.

**Changed on purpose in older tests** (each because of the owner's table): 182 (who the task's Admins are: an Admin on the task, a freelancer's coordinator), 186 (the task's Admin may add; the Owner not on it still may not), 00 (four new internal helpers, 177 in all).

**Proven apart from the suites**
- The one-time placing of files received before: 13 cases on a database as it is live, then the migration.
- The read's time, 300 files added and 300 by link, three versions: the Crew's as today (14 to 16 ms in Postgres); the Owner's and Admins' 35 ms, from 15. The page read that share separately before.

**For whoever merges**
- v7.5 owns the list of who may run each function. New here, `service_role` only: `app.upload_way`, `app.handin_actor`, `app.handin_waits_for`, `app.handin_link_files`. For members too: `app.upload_moving` (pure arithmetic on times). Functions it tightened are re-created here without rights lines, so its rights stay.
- `phase-v55` (the two Google apps) adds one internal helper of its own: `00_core_base` counts 178 once both are in.
- `removeTasksTitled` in `e2e/helpers.ts` now removes a task's upload links, senders and files too, in the right order.

**Tell the owner on release day:** switch "Has hand-in" off for Meeting and on for Shoot (advisor's plan, release 8).

## 2. The Uploads card

(The screens builder.)

## 3. The task page

(The page builder.)
