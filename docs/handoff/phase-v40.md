# phase-v40: v4.0 "Drive connected"

## State (8 Dec 2026)
- **Paused by the owner, 8 Dec 2026** (via the advisor, after v3.13). Parked on `hold-v40-drive`
  (`[skip ci]`); `phase-v40` on origin is untouched at cc06f05c. Wait for the advisor's RESUME, then
  bring this head onto `phase-v40`, merge the latest `main`, `pnpm check`, and push once.
- `origin/main` 17844fb (v3.4–v3.12) merged in. Conflicts: guide pictures and PROGRESS took main's;
  notification kinds 71 → 73 (main's `deliverable_not_priced`, `deliverables_no_date` + v4.0's two);
  preview jobs, working-hours specs and guide-shot imports unioned.
- v4.0's pgTAP files renumbered 144/145 → 178/179 (after main's highest, 177).
- v4.0's three migrations keep their 18 Nov versions (older than main's newest). Production applies
  them with `--include-all` (out-of-order safe, `scripts/production-migrations.sh`); they only add
  the Drive tables, functions and two notification kinds, and touch nothing main added since.

## Walk fixes done (owner walk, 26 Nov)
1. Stale state after Google: the page re-reads its status when it comes back into view or is
   restored from the back-forward cache (`core/drive/components/drive-status-refresh.tsx`,
   `router.refresh()`, no history entry). e2e: "coming back to the page shows the state now".
2. Slow "Disconnecting…": Google's revoke now runs after the response (`after()`), not in line.
3. Reconnect only in "Needs reconnecting": confirmed; e2e asserts no Reconnect when connected or
   not connected, and no "Use another account" when it needs reconnecting.
4. Wording (owner): the headings alone say "Not connected" / "Connected"; the line under them
   starts with the explanation. The guide text never quoted the line, so it is unchanged.
5. RELEASE-NOTES: v4.0 entry added.

## Left
- Picture `owner/drive` still shows the old card line ("Not connected. Connect…"): pictures are
  paused (owner, 7 Dec); retake in the end-of-project run.
- Owner: Back-after-Google check in the installed app (script below).

## Walk script (Owner, phone, installed app, test Gmail, on the phase-v40 preview)
1. Settings → Google Drive: heading "Not connected", line starts "Connect the studio's Google
   account…", one solid "Connect Google Drive"; no Reconnect, no Disconnect.
2. Tap Connect → Google → choose the test Gmail → allow. Back in MaxOff: "Google Drive is
   connected.", heading "Connected", the account, the space line. No reload needed.
3. Again tap Connect (via "Use another account"), and on Google's screen press **Back** (gesture):
   MaxOff shows the current state at once, not an old one.
4. With MaxOff open, switch to another app and back: the section is still right.
5. Disconnect → the red "Disconnect Drive" in the sheet: the sheet closes in about a second;
   heading "Not connected".
6. Back gesture from Google Drive settings returns to Settings; with the Disconnect sheet open, Back
   closes the sheet first.
7. Guide → "Connect Google Drive": the text matches what you saw (the picture is the old one).
