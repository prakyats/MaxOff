# fix-v50-followup: handoff

Branch `fix-v50-followup`, from `main` 1e78cce (v5.0 merged, #230). The advisor's brief of 19 Dec 2026: the Owner's re-check items, fixed before the v4.7.0 tag.

## Items
1. **Leave out while uploading: the confirm is honest for both outcomes.** Done. It now reads: "It stops uploading and isn't counted. If it already reached Drive, it goes to Drive's trash, where it can be restored for 30 days." (`handin-card.tsx`). The Admin and Crew guide text match.
2. **One row after "Stop and leave out".** Done, at the cause. The adder's own row turned "Left out" (`engine.cancel`) while the file list still listed the file "Uploading", until the page re-read it, about 1.5 s. The adder now keeps a left-out row hidden while the list still lists that file (`handin-adder.tsx`, the `visible` filter). Spec: `handin.spec` "Leave out from the list's own Uploading row…" counts the file's visible rows on every frame for 3 s. It fails with 2 rows on the old code and passes with the fix. The same per-frame check is on the adder-row path.
3. **Task-type dialog: a 1 px line of the colour dots below Cancel/Save.** Done. The Owner's check reproduced it at 150 % on Windows, 1282 × 511/515/531, Edit Meeting at the top, where the dialog's and footer's bottoms are fractional. The footer's surface now reaches 2 px past its edge (the dialog clips it). Spec: `task-type-dialog-footer.spec`, a pixel check of every device row under the buttons, with the dialog trimmed to the Owner's fractional bottoms. Headless Linux paints it clean either way (see IDEAS).
   **And (the Owner's check):** the list's own Uploading row now says "Left out" from the tap on "Stop and leave out" (`live-status.ts` `markLeftOut`, read by `HandinUploadingBadge`); a refused Leave out takes it back. The spec slows Google's answer and expects "Left out" within 0.5 s of the tap; on the old code it still says "Uploading".
4. **The Owner opening /my-day lands on /forbidden.** Done (the Owner's check: PASS); `dashboards.spec`'s old Owner test now expects /today. `my-day/page.tsx` checks the role from the same cached `requireMember()` read and redirects the Owner to `/today`. No new read; Admin and Crew are unchanged. Spec: `auth.spec` "the Owner opening My Day lands on Today…".
5. **Tab title names another page after in-app navigation.** Cause found; it's not small and safe, so it's not in this fix (see IDEAS, under "Tab title lags one tap"). The Owner: v4.7.0 ships without it; it becomes its own small fix right after (the cause, both failed attempts and the proposed approach are in IDEAS).

## Local test notes
The local e2e recipe is the same as v5.0's (`docs/handoff/phase-v50c.md`). Docker can stop: run `setsid nohup dockerd &`, then `pnpm db:start`.

## Next
**Merged: PR #232 (19 Dec 2026, 15:49 IST), green on 2356eda, Owner check PASS. The Owner tags v4.7.0.** The Owner's two notes for the tab-title batch are in IDEAS.

pnpm check + touched specs (handin at 1280/375/430, auth) → ask the advisor for push approval with the full sha → PR → one full run → Owner re-check → merge → the Owner tags v4.7.0.
