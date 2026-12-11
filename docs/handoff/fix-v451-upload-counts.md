# Handoff: `fix-v451-upload-counts` (v4.5.1 "Upload counts")

Only this branch writes this file. Builder session reports to the advisor (`session_015vyzMUgXy4TaM5bDuVMZze`).

## Scope (advisor, 10 Dec 2026, from the owner's staging check of v4.5.0)
- **F1 (done):** a binned folder showed rows 1–100 "Done" beside 101–118 "Removed in Drive" (the 10-minute drive-check wait). Migration `20261210201050_upload_removed_counts` re-creates `upload_drive_seen`: a file found gone sets `drive_checked_at = null` on the task's other `done` files checked > 2 min ago. `uploader-sheet.tsx` makes one more pass when a check finds a newly removed file. `actions/background.ts` calls `forgetFolderChecks()` when any file is gone, so a re-send makes the folder again (the new e2e caught a re-send stuck on "checking" without it; another Worker isolate can still hold its answer up to 60 s — IDEAS).
- **F2 (done):** the card read "236 of 236 files · 725 MB" with 118 in Drive. The same migration re-creates `upload_card`: `files`, `bytes`, `bytes_done`, `bytes_total` leave out `missing_in_drive`. `domain/card-view.ts`: `receivableOf`, "N removed in Drive" in the row line, the headline and the closed summary; `uploads-card-body.tsx` earlier-link count.
- **F4 (not reproduced):** typed `/tasks` → typed task → Back, 80 runs (desktop, 375; Back early, on load, late) on the branch: all on `/tasks`. v4.5's dismissal rule can't fire without a dialog. Waiting on the walker's exact steps (IDEAS).
- **F5 (pre-existing since v2.0 a5839db):** tab title lag; IDEAS.

- **Walk items (advisor, 10 Dec, later), commit 6491e9b:** F7 people across links by cleaned name (busiest-link count keeps two same-named devices on one link apart); F8 + F2 `receivedTotals` for the confirm facts and the closed headline; G1 `Overall.sent` = the rows' bytes (sent + in flight), `Overall.confirmed` for the time left and Carrying-on, "Finishing…" at 100 %; G2 plurals; G3 `sheetGroups` + "Show the N removed in Drive" toggle; G4 archives deliberate (owner walk F5), WORKFLOWS fixed; G5 the two staging scripts cancel their own tasks (`task_cancel`, reason "CI … run <id>"); `__name`: PRE_HYDRATION_SCRIPT defines its own (OpenNext keepNames put `__name(k2,"k2")` in staging's /login head script).

## Tests
- pgTAP 182: plan 448 (+4: F1 lease freed; F2 bytes, removed count, card files).
- Unit: `card-view.test.ts` (rows, headline, closed summary, progress), `drive-check.test.ts` (forgetFolderChecks on a gone file).
- e2e: `upload-flows.spec.ts` "v4.5.1: a binned folder reads Removed in Drive for every file at once, and the card leaves them out".

## State
- Local commits only until the one push (the user approved the push once the tests pass).
