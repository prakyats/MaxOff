# Handoff: `phase-v45` (v4.5 "Upload link")

Only this branch writes this file. The history below was moved here from this branch's old `PROGRESS.md` (10 Dec 2026, when `main` was merged in and its status-board PROGRESS replaced ours).

## Now (10 Dec 2026, builder; advisor `session_015vyzMUgXy4TaM5bDuVMZze`)
- Resumed by the advisor. `origin/main` (44e2b02, v3.13) merged locally; nothing pushed. **No push until the advisor's GO.**
- v4.0 (`phase-v40`) merges to `main` first; then `main` is merged here again.
- Merge decisions:
  - `src/app/(main)` move kept; main's new report screens landed inside it, and main's own moves won (`period-controls` now lives in `modules/reports`; `list-row.ts` and the month strip are gone on main).
  - Migrations keep their names (a pushed migration is final; production applies out of order with `--include-all`). No function is redefined both here and on main since the merge base.
  - pgTAP renumbered above main's highest (181): v4.5 `146`→`182` (v4.0 landed as 178/179).
  - `00_core_base`: internal helpers 138 + main 18 + v4.5 13 = 169. `40_notifications_core`: kinds 69 + main 3 + v4.0/v4.5 10 = 82.
  - RELEASE-NOTES: "ships in the combined release" removed (each version ships on its own tag).
- **Speed gate (advisor, 10 Dec):** the CI `speed-ab` job (Owner, Admin, Crew, same machine) is the gate; no separate local A/B. Plus ONE Preview `perf-probe` of `/upload` against staging for the 600 ms TTFB cap only: dispatch with `also=/upload` (main answers 404 there, so it is judged on the cap alone).
- **PR body's declared reads** (paste under "### Speed"; confirm against the run's read-log diff):
  ```speed-ab-reads
  + [owner] POST /rest/v1/rpc/upload_card
  + [admin] POST /rest/v1/rpc/upload_card
  ```
  `upload_card` is the task page's Uploads card, read beside the task's first wave (`startEarly`) for anyone with `uploads.manage` (Owner, Admin); Crew have no such read. `/upload` itself reads nothing on the server (the token is in the `#fragment`). v4.0's own reads (`drive_status` on Settings) come in through `main`.
- **Owner priority change (10 Dec, via the advisor):** v5.0 (Hand in work) and v5.5 (Drive links) ship before v4.5; v4.5 goes to the end of the queue, local work kept. The shared pieces v5.0 can take (`core/drive/resumable.ts`, `upload-session.ts`, `endpoints.ts`, `core/upload/*`, `core/lib/size-words.ts`, `refreshDriveQuota`, the fake Google) were listed to the advisor; expect conflicts on them when v5.0 lands.
- **10 Dec, later:** the owner corrected the queue: v4.5 is next, after Reports parity. `main` fcd3003 (v4.0 merged, #216) merged locally: v4.0's pgTAP is 178/179 on main, so v4.5's is now **182** (main's highest + 1). Owner walk items sent to the advisor for batching.
- **Owner, 10 Dec (via the advisor):** "accept" on all five leftover risks (A9/E5, B3, D, B1, S7), in writing in chat; `UPLOAD_LINK_KEY` added to the production environment. Still at the walk: J9 (advisor recommends keeping `app.maxoff.in/upload`) and A10 (no expiry). Pushed head 047caf2, PR #219 (runs: CI PR 48490857861, CI push 48490890031, Preview 48490890034). This note is local until a walk-fix push.
- **Walk, 10 Dec (owner + Chrome walker):** see the advisor thread; fixed in the one push: branding, the Carrying-on banner, F1 speed (6 open / 2 large, pacing, smoothed ETA, batched row updates, capped full list), F2 declared totals, F3, F4 (+ notice on the first file), F5 archives, F6 privacy line, S1 Copied, N2 not finished, R1 batch record + resume wording, R3 hidden files (owner), C5 3,000/h and 10,000/day (owner), K3 closed-link rows, D1 Drive band, D2 notice, B2 wording, duplicate Drive folders (drive_folder_claims), "Test (2)". **Owner decisions (10 Dec):** the MaxOff folder stays shared "anyone with the link" (accepted risk: a leaked file link opens without sign-in); J9 keep app.maxoff.in/upload; A10 no time limit; "Link active" blue; NO "not on this task" chip or notice at all (kind left unused); acceptance bar for READY: the owner's 757-file / 127 MB folder in ≤5 min with a steady time left, a large video near line speed, zero duplicate folders, zero false "done", "Removed in Drive" works. Drive-check 500 on staging: no Sentry event ever arrived because `action()` never flushed on the Worker (fixed: `flushCaptured` on the INTERNAL path, the log line names the step and Postgres code); the check now reports a failure past its claim and answers the sheet as it was. Its real cause is still to be read from the first event after the push. **Speed (owner, 10 Dec: "speed can't be compromised", the line the only bottleneck):** 6,000 public calls a minute per network (a flood guard), C4 12 files at once per uploader, no fixed pacer (the page waits only after a RATE_LIMITED answer), small files 6 → 10 open while the confirmed-bytes rate holds, large files 3 at once, chunks 8 → 64 MiB (32 on a phone) while a chunk takes under 8 s, halved after one over 20 s or a failure; each slice is sent as a Blob and hashed while it travels (an Md5 checkpoint rewinds a partly kept chunk). Measured locally (fake Google with a shared-line throttle): 757 × 50 KB with +200 ms per call 95.9 s (was 131.9); 2 GB at 100 Mbit/s with 100 ms per call 97 % of the line at 64 MiB (98 % at 128; was 78.5 %). Originals are sent as they are. **Owner's own call (10 Dec, superseding 19 Nov):** the upload page names no inbox: "Questions? Ask the person who sent you this link." **Staging convergence (10 Dec):** staging got `20261125122607`/`…122610` in their 1c0438b form before 13:16 on 25 Nov (runs 45621941580 and 45633370962 failed on "upload_manager already exists"), then both were marked applied, so staging ran the old bodies (the old 2-argument `upload_drive_check_claim`: the drive-check 500). Section 99 of the walk-fixes migration re-creates all 42 functions of those two files with their final bodies and grants, the name_key check and the activity_log policy; proved on a local DB holding the 1c0438b bodies (pgTAP 182 410/410). **Walker round 2 (10 Dec):** masked link + Copy, initials, two-line header, "From the previous link", All files received only after a file, direct Open in Drive, browser in words + Details, Erase as a button with a red confirm, sheet foot padding, toast ✕ inside the toast (core CSS), middle-cut file names (a "Check before opening" name is never cut), Drive notice before the name, "Type your name" + focus, 44 px "Not ‹name›?", no inbox on the page (owner via advisor), the card always leads Work, plain resume line; the People panel duplicate is pre-existing on main (IDEAS). Timings, 757 × 50 KB local: before 131.9 s / full list 133.6 s / raw 109.6 s; B 121.6 / 122.6 / 59.5 s.
- **Reviews 1–3 (10–11 Dec, local, one follow-up push after the user's OK):** every DB change is in the NEW migration `20261210122506_upload_review_fixes` (the walk-fixes migration is applied on staging and is byte-for-byte its pushed form; never edit it). Done: R1 double start (wait busy 3 s + recheck), B1 circuit + auto-retry, B3 dedupe, B5 Web Worker MD5 (`core/upload/hasher.ts`, `md5-worker.ts`), per-task folder sharing (`drive_folders.shared_at`, `drive_folder_mark_shared`) + Open folder in Drive, R5–R8 (session first-writer-wins `upload_session_put`, `upload_rate_gate`/`upload_quota_claim`, watch backoff, DB-clock claims + release), S3/S8/S10, BS2/BS3 (`xhrSendChunk`: in-chunk progress, 60 s stall → resend), BS4, BS7 (ready list 100 + Show more), BS8, BS9 (folder-walk count), BS11 (no `accept` on purpose; device proof in IDEAS), B6 (a failure is reported after Google keeps losing the session). Strict fake Google (`state.violations`, `forget-session/:name`, `fail/:n`) + review-3 e2e in `upload-flows.spec.ts`; S16 proof (layout-shift observer, Owner/Admin/Crew) in `uploads-card.spec.ts`. **R3 built (advisor: not deferrable):** `core/drive/repair.ts` (asks about the file's folder once per 10 min per Worker; remakes from the first gone folder down; a 404 while making a folder repairs what is cached above it), `upload_folder_replace`, `drive_folder_replace` re-created to clear `shared_at`; unit tests (binned task, deleted subfolder, binned client, the 10-minute cache, claim keys) and two e2e. The e2e Drive setup now also clears `drive_folder_claims` (a claim from an earlier test named a folder the reset fake no longer has; the strict fake exposed it). **R10 staging diff dropped (advisor):** not run from a session; affects staging only. Local e2e needs the stack's env from `supabase status` (no `.env.local` in a fresh container) and `--project=setup --project=working-hours --no-deps` (the upload specs run only in the working-hours projects).
- **Owner re-check walk (10 Dec, later; local, NOT pushed, one push after the walk and the user's OK):** commits `699c1dd` (scripts copy the link through Copy link), `d0088eb` (W1 folder made at link time, W2 ETA, W3 card progress), `09ee8b6` (W5, binary sizes, H1 migration `20261210161655`, H2 waiting for space, step 9 overlay-history fix + spec) and the next commit: Already-sent only while Drive has the copy (`upload_already_sent_file`, in the same unpushed migration; `start` asks Drive through `driveFilesSeen`; R3 folder-check cache 60 s + `forgetFolderChecks`), received title "X sent · Y already received earlier", compact chooser + 4 rows + sticky dock, ETA cleared on stop, card "not sent"/"received"/`closedSummary`. Then: full CI, upload-roundtrip, pen test (after the walk).
- **Walk step 13 not walked (owner had no iPhone, 10 Dec):** iOS HEIC/4K original quality and installed swipe-back were not checked on a real iPhone. The guard is BS11 (no `accept` list, no `capture`), proved by `expectNoFormatAsked` in `e2e/upload-page.spec.ts` ("hundreds of files chosen" → "Upload and Add more are on screen…", before and after files are chosen). Same push: the Settings → Google Drive wording and "15 GB" assert (`status.test.ts`), the owner's day prefix on task folders (`taskFolderName`, `drive.test.ts`; e2e in the binned-task test), the IDEAS line on preview logs and Sentry tracing.
- Still before READY: the same-machine A/B (scope in the handoff below), `/upload`'s standalone warm TTFB and last byte from a runner, the owner's written acceptance of the leftover risks (A9/E5, B3, D, B1, S7) at the walk.

## Earlier handoff (moved from PROGRESS, unchanged)
- **HANDOFF v4.5 "Upload link" (26 Nov 2026 ~08:05 IST, builder; branch `phase-v45`, worktree `/home/user/wt/v45`).**
  - **The plan:** the advisor's mandate. Finish v4.5 to READY FOR OWNER:
    - the security fixes;
    - the §7.3 flows;
    - the §7.4 pen test on staging;
    - the speed gate;
    - the release review;
    - the guide pictures;
    - the READY post.
  - **State:**
    - Head is this checkpoint, on top of beeefd8d.
    - Full CI on b6dc039d (45739534774) is green on all jobs.
    - The staging pen test passes (run 2, 45733118056).
    - The release review is done (`docs/reviews/v4.5/release-review.md`).
    - The READY draft is in `docs/handoff/v45-ready-draft.md`.
  - **STOPPED (owner's instruction via the advisor, 26 Nov ~19:50 IST).** Start nothing until the advisor says "resume".
    - **Safe checkpoint:** no A/B, CI dispatch, probe or local DB job was running or half-done.
    - **Heads:**
      - `phase-v40` = cc06f05c: full CI 45765346675 green; v4.0's READY was sent.
      - `phase-v45` = this commit: full CI 45766064706 green on bad4fc39 (only docs commits since).
    - **On resume, in order:**
      1. v4.0's walk fixes (the three checks below, plus the headings-only wording), re-shoot `owner/drive` in the 11:15–17:30 IST window, RELEASE-NOTES, check, full CI, then tell the advisor when Back-after-Google is ready for the owner's installed-app check.
      2. v4.5's same-machine A/B (scope below) and `/upload`'s timing, then READY on #89.
      - Report each result to the advisor (`session_015vyzMUgXy4TaM5bDuVMZze`) with its run ID and head SHA. Probe re-runs only on the advisor's slot GO.
  - **UPDATE 26 Nov ~12:15 IST (read this first):**
    - **Owner's rule (26 Nov ~12:05 IST, via the advisor): talk to the ADVISOR, not the owner.** Every question, decision, status, READY and blocker goes to the advisor (NOW session_015vyzMUgXy4TaM5bDuVMZze) with `send_message`. Never ask the owner in this session. Send each READY to the advisor; keep posting BUILDER on #89 before pushes as before.
    - main moved to 0214c60. The current CI runs count for READY; take main again before each merge (advisor).
    - **v4.0** (`/home/user/wt/v40`, `phase-v40` cc06f05c):
      - main merged; the Owner pictures re-taken, with `owner/drive` on the Connect step; check green.
      - **DONE: full CI 45765346675 green; v4.0's READY was sent to the advisor (26 Nov ~12:35 IST).** **The owner walked v4.0 (26 Nov, his Chrome on the preview, desktop width, test Gmail): Connect, Disconnect and Back-from-Google pass.** The advisor's three checks for v4.0, in `/home/user/wt/v40`:
        1. After returning from Google, the walker's tab showed the old state until a reload. Confirm the return lands on Settings with "Google Drive is connected" without a reload, both in the same tab and when another MaxOff tab is open. If another open tab stays stale, consider a refresh on focus or visibility.
        2. "Disconnecting…" took about 5–8 s. If the Google revoke call runs in series, revoke after marking disconnected, or show the result first.
        3. Reconnect appears only in the "Needs reconnecting" state (while connected: Use another account and Disconnect). Confirm that, and that a test covers it.
        - **Wording, the owner's answer (26 Nov ~12:55 IST): drop the repeated word.** "Not connected" and "Connected" stay as the headings only. The body text starts with the explanation itself, e.g. "Connect the studio's Google account…" and "MaxOff will archive…".
          - Update the guide text where it quotes the card.
          - Re-shoot `owner/drive` inside the 11:15–17:30 IST window, because the picture shows the card.
          - Then, with items 1–3: `pnpm check`, a full CI run, and tell the advisor.
        - Answer each to the advisor with what was found and fixed. Then **tell the advisor when Back-after-Google is ready for the owner's installed-app check** (advisor, 26 Nov ~17:33 IST).
        - **CI probe re-runs only on the advisor's slot GO.**
      Also left for v4.0: add its RELEASE-NOTES entry (the text is in that READY message) to `/home/user/wt/v40/docs/RELEASE-NOTES.md` before the merge, then check, BUILDER, push. ~~Originally: when it's green, post v4.0's READY FOR OWNER on #89, per the 11:20 trigger's list: probe runs 44428827541 and 44430637647, plus the A/B table and "accepted by the owner, 19 Nov"; the walk script; the Google Cloud steps (#89 6985168606 and 6985390913); the release notes. Tell the advisor.
      - Flag in v4.0's READY: the Drive card says "Not connected" twice (the heading, and the first words of its text).
    - **v4.5** (bad4fc39):
      - The Owner's upload pictures are made and wired; the Admin's two re-taken.
      - `smoke-deploy.sh` has the `/upload` checks (it passed locally against a production build). **READY says "touches the production smoke script".**
      - The RELEASE-NOTES v4.5 entry is marked "ships in the combined release after v4.5".
      - **Full CI 45766064706, attempt 1: shards 1 and 3 died before any test ran.** Supabase could not start: "failed to bind host port 0.0.0.0:54322: address already in use" on the runner. **Attempt 2** (the one allowed re-run of the failed jobs) was started 26 Nov ~12:55 IST. If it fails again, that is real: root-cause it.
      - **Attempt 2: GREEN (all jobs).** v4.5 full CI on bad4fc39 = 45766064706.
      - **NEWEST (26 Nov ~17:32 IST): the advisor has moved to a NEW session, `session_015vyzMUgXy4TaM5bDuVMZze`** ("MaxOff advisor (from 26 Nov handoff)"). Report to it with send_message; it accepts builder messages. READY posts still go on #89. The handoff is #89 7191479473. This supersedes the #89-only channel below.
      - (superseded) **NEW CHANNEL (advisor, 26 Nov ~13:37 IST):** post every report, READY, question and blocker as a comment on GitHub issue #89 starting with **"BUILDER (vX.Y) → ADVISOR"**. Do not use send_message (it is refused) and do not ask the owner to relay. The acknowledgement of the v4.0 walk follow-ups was posted there (#89 comment 7186224751).
      - (old) **`send_message` to the advisor now fails:** "elevated_session_untrusted_device: the session you named needs proof of a trusted device". The v4.0 walk-follow-up acknowledgement was NOT delivered. Ask the user to relay it, or post on #89 instead.
    - **v4.5, still to do before READY:**
      1. **The same-machine A/B**, scoped below (re-probe results): a task without and with uploads, /today and /people (Owner and Admin), Crew /calendar, /me, /leave and "a task", each with a read-log diff.
         - The bar: within the gate, or a named and fixed cause.
         - The Uploads card's cost is reported separately; if its read is in series with the first wave, make it parallel or fetch it after first paint.
      2. **`/upload`'s standalone warm TTFB and last byte** from a runner (this container can't reach `*.workers.dev`).
      3. **READY v4.5** from `docs/handoff/v45-ready-draft.md`:
         - the advisor's wording for Admin /clients and Crew /me (first probe), plus the re-probe tables and the A/B;
         - the v7.0 sonner trace;
         - "touches the production smoke script";
         - the pre-tag checklist items.
  - **Checklist:**
    - [x] §7.3 flows (fake Google), the 404 catch-all, the pgTAP lock list, the NUL refusal, the single CSP on /upload, and the architecture and design review fixes.
    - [x] Speed gate run 1 (05eff5f4): accepted by the advisor with a wording correction. READY must say: **"Admin /clients and Crew /me were slower twice in CI preview runs; closed by the same-machine A/B with identical reads (±6 ms), the method the owner accepted for v4.0"**. Put both tables in and flag those two routes. The draft still says "nothing slow twice" for the Owner only (that part is right). Fix the Admin and Crew wording.
    - [ ] **Re-probe (advisor, 26 Nov 02:27 UTC), because the header split and the 404 catch-all touch every response.** Full probe per role, paired with `baseline_url=https://main-maxoff-staging.pixoraclips.workers.dev`, two-run rule.
      - **Owner run 1 dispatched: 45742940716.** Then Owner run 2 if any route fails, then Admin and Crew.
      - **Check before each dispatch that no other perf-probe is queued or running; this session holds the slot.**
      - `/upload` is not in the probe: it is a new route and main answers 404 there, so there is no baseline. **Advisor (02:32 UTC):** add the probe row in a later release (it is in Ideas below). READY gives `/upload`'s own warm TTFB and last byte from the preview as a standalone figure. This container cannot reach `*.workers.dev`, so time it from a runner: a few timed GETs of `/upload` in a Preview job step, or a one-off `curl -w` step in the pen-test job.
      - Message the advisor (session_015vyzMUD3jKaygKBakFdhKZ) **"slot free"** when done.
      - Also mention v7.0's Chrome trace in the READY speed section: sonner's import-time CSS injection forced a 70 ms style recalc (a 120 ms task on /people). The sonner patch removes it, so tap→skeleton should improve.
    - [ ] **`scripts/smoke-deploy.sh`: add `/upload` checks** (advisor yes, read-only GETs only):
      - `/upload` answers 200;
      - the `content-security-policy` header is present exactly once (one header, no comma-joined second policy);
      - a bad token gets the not-found page, not a 500. The token is in the `#fragment`, so the server always serves the page; instead check that POST is not used and that `GET /upload` is not a 5xx.
      - Change nothing else in the pipeline. READY must say **"touches the production smoke script"**.
    - [ ] **11:20 IST (a check-in is scheduled):**
      1. v4.0 first (worktree `/home/user/wt/v40`, its PROGRESS "Left, in order" step 1): `pnpm guide:screenshots -g "owner"`, put `shot: "owner/drive"` back, then check, BUILDER, push, full CI, and v4.0's READY.
      2. Then v4.5: `GUIDE_ONLY=owner/upload-get,owner/upload-card,owner/upload-received pnpm guide:screenshots`, and put the shot ids back on the `owner-upload-link` steps (`src/modules/guide/domain/content/owner.ts`). The guide wording changed today ("camera operator", "primary owner"), so check whether the Admin's upload topics have shots to re-take too.
    - [ ] `pnpm check`, BUILDER on #89 **before** every push (one docs push went out before its note today), push, full CI, then post READY from the draft. Fill in HEAD_SHA, FULL_CI_RUN, GUIDE_SHOTS and PENTEST_TIME (about 01:30 UTC, 26 Nov).
    - [ ] **Owner decision (#89, relayed 26 Nov 04:13 UTC): ONE combined production release** covering v2.0.1 → v4.5.
      - Merge order: #151, #158/#160, #152, v2.5, v3.0, v3.5, then v4.0 and v4.5 (last).
      - Mark v4.5's RELEASE-NOTES entry **"ships in the combined release after v4.5"**.
      - READY's owner steps (the WAF rule, the rate limits, the S7 note) go into the combined release's **pre-tag checklist**. Say so in READY.
      - The order stays: re-probe → 11:20 pictures → v4.0 READY → v4.5 READY.
      - **Probe slot:** v2.5 is next after this re-probe (ahead of v7.0). Send "slot free" when done.
    - **Re-probe status (04:15 UTC):**
      - Owner run 1, 45742940716: FAIL on last byte, TTFB under the cap. /people +193 ms, a task +162 ms, a person +112 ms; /today passed.
      - Owner run 2, then Admin and Crew (each with a second run if the first fails), chained in a background job. The gate lines go to `scratchpad/reprobe-<role>-<n>.md`; read them with `gh run view <id> --log` if the scratchpad is gone.
      - Owner run 2, 45753861240: FAIL. /today +188, a task +119, a client +100.
      - Admin run 1, 45754716719: FAIL. /today +159, /leave +104, /leave/extra-work +51, /settings/templates +59, a task +118.
      - Admin run 2 (45755557821), then Crew, chained in the background.
      - **"A task" was slower twice for the Owner, and again for the Admin.** The probe picks the NEWEST task (`perf-probe.mjs:249`, `order=created_at.desc&limit=1`). On staging that is one of the pen test's throwaway Owner tasks, full of uploaders and files. On v4.5 it renders the Uploads card with all of them; on main there is no card. So the pair is not like for like.
      - **The next session closes "a task" (and any other route slower twice) with the local same-machine A/B:**
        - a task with no uploads on both builds (must be within the gate);
        - a task with uploads, reported as v4.5's new cost.
        - Report both to the advisor; don't waive either.
      - **Advisor (04:44 UTC):**
        1. Finish Admin run 2 and Crew, then send **"slot free" at once**. v2.5 is next and gates the release. The A/B is local and needs no slot.
        2. The A/B also covers **/today and /people for Owner and Admin** (/today failed +188 and +159), with a **read-log diff** (the delay proxy's path logs).
        3. The task with uploads is a real new cost: report its last-byte delta and the reads it adds. **If the Uploads card's read is in series with the task page's first wave, make it parallel or fetch it after first paint, before READY.** Same pattern as v2.5's /today fix.
        4. Ideas: pin the probe to a seeded, fixed task (below).
      - **Re-probe finished; "slot free" sent (about 05:15 UTC).**
        - Admin run 2, 45755557821: PASS.
        - Crew run 1, 45757760221: /calendar +144, /me +105.
        - Crew run 2, 45758266413: /tasks +91, /calendar +219, /leave +371, a task +366.
        - **Slower twice:** Owner "a task", and Crew /calendar.
        - **A/B scope:**
          - the task with and without uploads, /today and /people (Owner and Admin);
          - Crew /calendar and Crew "a task";
          - a read-log diff for each;
          - **plus Crew /me and /leave** (advisor 05:01 UTC).
        - **The bar for READY:** every case within the gate, or a named and fixed cause. The Uploads card's cost is reported separately, as v4.5's new read.
      - A route slower twice → the local same-machine A/B (`scratchpad/ab/delay-proxy.mjs`; worktrees `/home/user/wt/abmain` on main and `/home/user/wt/abv40` re-pointed to the v4.5 head; rebuild both; 150 ms per call, 10 samples).
  - **Decisions this session:**
    - **The fake Google** is honoured only by a local build and only at loopback addresses; the gate reads the build-inlined `NEXT_PUBLIC_APP_ENV`.
    - **The 404 is a catch-all, `(main)/[...missing]`,** not the experimental `global-not-found`.
    - **The global CSP rule skips `/upload` only** (`EVERY_PATH_BUT_UPLOAD_PAGE`). The proxy treats `/upload` in any letter case as the upload page.
    - **A NUL anywhere in a public API body is refused as VALIDATION;** it does not count as a bad link.
    - **The pen test is a dispatch-only Preview job.** M1 runs last on purpose: it blocks the runner's network for 15 minutes.
    - **"All files received" is Forest only when its sheet marks Done.**
  - **Gotchas:**
    - **The Write and Bash tools turn `\u202A`–`\u202E` escapes into literal characters.** Build them with `String.fromCharCode` or check with `grep -P`.
    - **Single specs:** run `pnpm exec playwright test <files> e2e/auth.setup.ts --project=setup --project=<proj> --no-deps --workers=1`. The chain projects otherwise pull in the whole suite.
    - **The container can't reach `*.workers.dev`.** Staging checks run as Preview jobs.
    - **Locally the public API's Origin must be `localhost`,** not 127.0.0.1.
    - **A local pen-test run leaves the network blocked for 15 minutes.** Clear `upload_rate_hits`.
    - **The bare `noindex` on preview addresses is Cloudflare's own header.**
  - **Open:** the watch item `dashboards.spec.ts:261` (Ideas / tech debt). It failed once and is not root-caused.

- **v4.5 screens unit, part A: the Uploads card (25 Nov 2026, `phase-v45`).** The server side is green: full CI 45662191402 on 8ef55c10.
  - **Built:**
    - `modules/uploads/components/uploads-card-body.tsx` (the markup, no hooks), `uploads-card-lazy.tsx` and `uploads-card.tsx` (the live card: Get upload link, Copy link, ⋯ Make a new link and Stop link with a named red confirm, uploader rows with chips, the closed card, the bands, All files received with its sheet and the late reason);
    - `uploader-sheet.tsx` (one uploader's files: Removed in Drive, Check before opening, ⋯ Open in Drive; the Drive check only after the sheet is on screen; the IP and Erase for the Owner);
    - `domain/card-view.ts`, with `tests/card-view.test.ts`;
    - `readUploadCardForPage` in data;
    - the task page wiring, guide topics `admin-upload-link` and `owner-upload-link`, and `e2e/uploads-card.spec.ts`. That spec joins the organisation-wide serial chain (`WORKING_HOURS_SPECS`); the run's server gets a throwaway `UPLOAD_LINK_KEY`. 20 passed at 1280, 375 and 430.
  - **Also:**
    - `sizeWords` moved to `core/lib/size-words.ts` (`core/drive/status` re-exports it), so domain code and the public page share it;
    - `core/time/clock-words.ts` gains `dayKeyWords` and `dayClockWords`, so the card keeps date-fns out of the task page's bundle;
    - the Drive file's description names the app (`NEXT_PUBLIC_APP_URL`), not the page's origin (J9).
  - **Screen decisions (UI only, no business rule; for the release review):**
    1. The card is read **beside** the task's reads (`startEarly`, anyone with `uploads.manage`; the database answers only the Owner and the task's three Admins, anyone else gets no card).
       - It arrives with the page, so the task's `loading.tsx` is unchanged.
       - Its first paint is the server-drawn `UploadsCardBody`. The live card (menu, dialogs, sheet, polling) loads **after the page** (`UploadsCardLazy`, `AfterPage`), so `/tasks/[id]` keeps its first-load budget (858.8 KB against 835 KB before the split). The e2e waits for `data-live` before tapping.
       - Its first paint is the server-drawn `UploadsCardBody`. The live card (menu, dialogs, sheet, polling) loads **after the page** (`UploadsCardLazy`, `AfterPage`), so `/tasks/[id]` keeps its first-load budget (858.8 KB against 835 KB before the split). The e2e waits for `data-live` before tapping.
    2. While a link is open the card leads the Work view (the sample §5); before a link and once closed it comes last.
    3. Before any link, the card is drawn only where Get upload link can work (To do, In progress, Changes requested, with the Drive connected or waiting to be reconnected).
    4. **All files received** is the page's one solid (green) button, sticky at a phone's foot, only when the page has no other next step. Otherwise it is an outline in the card, so a layer never holds two solid buttons (ADR-0015).
    5. The link's address shows only after Get, Copy or Make a new link (the token is never stored). Copy writes the clipboard inside the tap (a `ClipboardItem` holding the answer, for Safari).
  - **Owner decisions (advisor, 25 Nov):**
    - **J9:** build the page on the same origin and keep it origin-agnostic. The owner decides `upload.maxoff.in`.
    - **Two root layouts (option 1):** `/upload` lives at `src/app/(upload)/upload/` with its own minimal root layout. The **`(main)` move** (`git mv` of `layout.tsx`, `page.tsx`, `error.tsx`, `not-found.tsx`, `(app)`, `(auth)` and `offline` into `src/app/(main)/`, plus only the four tests that name those paths) is **one isolated commit, last on phase-v45, just before READY**. The branches merging after v4.5 (v5.0, v6.0, v6.5, v7.0) then rebase over one clean rename.
    - The speed gate for v4.5 covers /login and /offline too.
  - **Part B, the public `/upload` page (pushed after part A):**
    - `src/app/(upload)/upload/page.tsx` renders `modules/uploads/components/upload-page.tsx`, screens A–R of the sample:
      - the name, the privacy line and its sheet;
      - choosing files (and folders and drops on a laptop), the ready list with ✕, uploading with the overall line and time left, paused offline, "Carrying on" after a screen lock;
      - Failed with Retry, the "All received" screen, "I'm done", the thanks, and "Welcome back";
      - the banners for a stopped link, no space, Google's daily limit, too many tries and the Drive unavailable;
      - the one bad-link screen.
    - `upload-client.ts` does the token and device-key work:
      - it reads the token from the fragment, keeps it in this tab's `sessionStorage`, and removes it from the address bar at once (A8);
      - the device key lives in `localStorage` under a name made from the token's hash (B3);
      - every call is `POST` JSON with `credentials: "omit"` and `no-referrer`, origin-agnostic for J9.
    - `upload-page-model.ts` (with tests) holds the pure words and state.
    - `(upload)/layout.tsx` is a **pass-through** until the `(main)` move.
    - The proxy passes `/upload` through untouched (no session read, no cookie). `/upload` is a public page.
    - `next.config` sends `/upload` no-store, noindex (production too), no-referrer, COOP, CORP and Permissions-Policy.
    - `public/sw.js` never answers `/upload` (J8).
    - `bundle-budget.json` `/upload` is 649 KB (618.1 KB measured under today's root layout; lowered after the move).
    - `e2e/upload-page.spec.ts` (serial chain):
      - the flow A → B → R → a waiting file → Welcome back → Not Sam;
      - the token in no URL and gone from the address bar;
      - the L screen for stopped, mistyped and missing links;
      - the privacy sheet's back gesture;
      - the page's headers and no cookie;
      - the API's refusals (no token, an unknown token, no or another origin, not JSON, over 64 KB, GET);
      - **the J1 nonce-CSP guard as `test.fail()`, flipped by the step-3 commit** (advisor).
  - **The upload unit, on staging (25 Nov):**
    - `staging-drive-secrets` now also puts the owner's staging `UPLOAD_LINK_KEY` on a staging version. Its check shows the v45 preview holding all four names.
    - `upload-roundtrip` (dispatch-only, `scripts/upload-roundtrip.mjs`) runs the whole path end to end on the v45 preview with the test Gmail:
      - the staging Owner's magic-link sign-in;
      - a test task of the Owner's own, then Get upload link (masked);
      - a fresh browser sends 5 small files, including a folder;
      - a read-only check of the rows, then All files received.
      - Guards: staging previews only, never production's project, and only a Drive connected after 25 Nov 15:00 UTC.
    - **Finding:** runs 45681565831 and 45682607072 held every file. Under the decided S7 rule a free 15 GB Gmail can never take one: 15 GB free rounds down to a 10 GB step, less the 10 GB reserve, leaves 0.
    - **The advisor's decision: a test-only override, not a rule change.**
      - Migration `20261125191730_upload_space_override`: `upload_file_start_v2` (the body identical but for the guard's two expressions), and `upload_file_start` a thin wrapper with 10 GB / 10 GB.
      - The Worker calls `_v2` with `UPLOAD_SPACE_STEP_BYTES` / `UPLOAD_SPACE_RESERVE_BYTES` when set (`domain/space.ts`, one constant, unit-tested).
      - **Staging sets a 1 GB step and no reserve in `wrangler.jsonc`**; production never names them.
      - pgTAP 146 (378): the wrapper holds a 9 KB file on 15 GB free, `_v2` with the override starts it, both are service_role only, and the wrapper holds no logic.
      - **"Staging uses a test override of S7" goes into the v4.5 READY**, and the owner's walk notes that a free Gmail can never take an upload in production terms.
  - **Security review pass 2 (25 Nov evening): findings and the advisor's decisions.** Do these in this order after the calendar cut and the `(main)` move with J1.
    1. **C8, blocking:**
       - in `start`, the Worker re-reads Google's `about` quota and records it when `quota_checked_at` is more than 5 minutes old, before `_v2`;
       - **also** count bytes started since the check against the free space (the to-come logic), so parallel starts can't overshoot.
    2. **One new migration:**
       - a per-file stamp limiting `done`'s Google check to one per 5 s;
       - every public call counted in the per-network `open` bucket;
       - G1: housekeeping writes a `failed` history row (`gave_up`).
       - With pgTAP.
    3. C1/C2 key IPv6 on its /64.
    4. C7: a streamed 64 KB cap on the body (no `Content-Length`).
    5. A7: drop `parents` from the session's `fields`.
    6. **The token moves into the JSON body** (never a header or a URL). A test asserts no request carries it in a header or URL; extend the round trip's URL check.
    7. upload-roundtrip:
       - the mask lines go to stderr;
       - the link is stopped in a `finally`;
       - the staging project ref is required, not just "not production".
    8. `spaceGuard()` ignores the override when `NEXT_PUBLIC_APP_ENV` is `production`.
    9. J9: a setting for the upload origin used when minting links.
    10. The Crew primary's "files received" notice keeps the uploader's typed name, treated as untrusted (trimmed, at most 60 characters, text only, never in a URL). Put it in the walk script.
    - **§8:**
      - J8's e2e;
      - the §7.3 flows (offline and resume, a second context seeing nothing, held, daily-limit, rate-limited, Retry);
      - the §7.4 pen test on staging (no third-party traffic).
    - **READY must list:**
      - the leftover risks (A9/E5, B3, D, B1, S7) for the owner to accept at his walk;
      - the Cloudflare WAF and rate-limit rules on `/api/upload/*` as an owner dashboard step (also v7.5 Q4);
      - "staging uses a test override of S7".
  - **Done on phase-v45 (25 Nov night):**
    - the sonner patch: −15,288 bytes on every signed-in route;
    - the `(main)` move: one pure rename commit plus path-only fixes;
    - J1: `(upload)` has its own root layout and a per-request nonce CSP from the proxy;
    - the J1 e2e is a normal test, with a CSP-violation check across the flow;
    - J8's e2e: the worker never answers or keeps `/upload`;
    - `/upload`'s budget is down to 612 KB.
    - The worktree `/home/user/wt/v45move` is obsolete (branch `v45-main-move`, never pushed).

  - **Done on phase-v45 (26 Nov, early IST):**
    1. **The §7.3 flows** (daec390e) run against a fake Google (`e2e/fake-google.ts`). It is reached only through `GOOGLE_API_ORIGIN_FOR_TESTS`, which `core/drive/endpoints.ts` honours only when `NEXT_PUBLIC_APP_ENV` is local and the host is 127.0.0.1 or localhost (unit-tested). The flows: a chunked upload with I'm done; a mid-file drop resuming with no byte sent twice; the daily limit with a second device seeing nothing; and Removed in Drive. They are in the serial chain.
    2. **Merging main 3d237d00** (#153's pgTAP lock list) needed two fixes (4196c4df):
       - the upload jobs' tables joined `lib/lock-job-tables.psql`;
       - unknown URLs got Next's bare 404, because there are two root layouts. A lowest-priority catch-all, `(main)/[...missing]`, calls `notFound()`. Full CI 45727023433 is green.
    3. **The speed gate** (phase-v45 05eff5f4, paired with `main-maxoff-staging`, which is app-identical to main 3d237d00):
       - **Owner:** run 1 failed 4 routes on last byte; run 2 passed (45705822651, 45707609851).
       - **Admin:** /clients was slow in runs 1 and 2; run 3 passed (45709960724, 45712130629, 45714413849).
       - **Crew:** /me was slow in runs 1 and 2; run 3 passed (45715543490, 45716830319, 45718181336).
       - **The local same-machine A/B** (two production builds, 150 ms per call, 10 samples): every route for every role was within ±6 ms, with identical reads (admin 2,693/2,693; staff 1,310/1,310; owner 2,093/2,093).
       - /offline is 3.9 vs 3.8 ms locally (it isn't in the probe).
       - /today −14.1 KB first-load JS; /upload 582 KB, under its 612 KB budget.
       - Advisor told "slot free".
    4. **The §7.4 pen test on staging** is a dispatch-only Preview job, `upload-pentest` (`scripts/upload-pentest.mjs`; c5884f9a).
       - Run 1 (45730522373) found two real issues, both fixed:
         - **M4:** a NUL in a name answered 500. The API now refuses it as VALIDATION before the database.
         - **M17:** `/upload` carried two CSPs on the Worker, because a `headers()` rule's CSP joins the proxy's there. The global CSP rule now skips `/upload` only (40866fed).
       - **Run 2 (45733118056, 40866fed): PASS.** 67 PASS, 0 FAIL, 6 NOTE, 6 MANUAL.
       - The X-Robots NOTE: `noindex` on `/upload` and `/login` alike is the preview address's own header.
       - **MANUAL rows for the walk script:**
         - M2: search Worker logs and Sentry for the run's minutes, and paste a staging link into WhatsApp once;
         - M8: one upload push and its email;
         - M15: how Drive shows eicar.com, page.html and picture.svg;
         - M20: a near-full test Drive, and disconnect;
         - M21: bin one file and delete another in the test Drive.
       - **Follow-ups (not done):**
         - plan J says `scripts/smoke-deploy.sh` "gains /upload checks". It has none yet, and it is part of the production pipeline, so it is the advisor's call;
         - check J5 on staging's own address after the merge.
    5. **The release review is done** (`docs/reviews/v4.5/release-review.md`): an architecture review (one must-fix, the recursive NUL walk, plus four should-fixes) and the design passes (two must-fixes, the sheet's wrapping at 375 px and the colour rule on All files received, plus three should-fixes). All are fixed with tests (02c3fa77 and the design commit). It changed the guide text (cameraman, "primary owner"), so the guide pictures are re-taken at 11:20 IST.
  - **Next:**
    4. ~~The release review~~ (done, above): design critique, Impeccable audit, design-system, ux-copy, accessibility.
    5. **READY FOR OWNER:**
       - the walk script (phone and laptop uploads, the card, Removed in Drive, All files received on both paths, the toasts unchanged);
       - the leftover risks to accept;
       - the WAF and rate-limit dashboard step;
       - "staging uses a test override of S7";
       - the probe table and the guide.
    - **At 11:20 IST:** v4.0's pictures first (its READY goes out first), then v4.5's Owner upload pictures (`GUIDE_ONLY=owner/upload-get,owner/upload-card,owner/upload-received`) and putting their ids back on `owner-upload-link`.
  - **The calendar cut was tried and reverted:** `date-fns-tz` runs through the calendar's own code. The owner chose the sonner patch instead.
  - **Next:**
    1. The upload unit (CORS unblocked): a real Google round trip on staging; confirm Google's daily-limit error codes (Ideas item 2).
    2. **Guide screenshots:**
       - the Admin's three upload pictures are made (`admin/upload-get`, `-card`, `-received`; a night run, `GUIDE_ANYTIME`).
       - **The Owner's three are still to make in a daytime run**, then put back on the `owner-upload-link` steps (the ids were taken off until the pictures exist). The Owner's demo can't run between IST midnight and the morning: it ends the Crew member's day at a time still to come (pre-existing). Do them with v4.0's run at 11:20 IST, `GUIDE_ONLY=owner/upload-get,owner/upload-card,owner/upload-received`.
       - The demo setup now clears the local upload rows before it removes its tasks.
    3. **Last before READY:**
       - the `(main)` move (one pure `git mv` commit);
       - then `(upload)/layout.tsx` as the page's own root layout, with the proxy's nonce CSP (J1) and the J1 test flipped;
       - then `/upload`'s budget lowered.
       - The speed gate covers /login and /offline too.
- **PAUSED (owner, 25 Nov 2026 ~14:20 UTC, "pause everything, by saving everything"). v4.0 on `phase-v40`; v4.5 on `phase-v45`.**
  - **v4.0 (`phase-v40` 9281cfc, pushed):**
    - Code is ready: CI green on 11a3a67; speed accepted by the owner on 19 Nov.
    - Since then, two dispatch-only Preview jobs:
      - `staging-drive-secrets`: `wrangler versions secret put`, no deploy. Run 45630606249 put the three Drive settings on the staging versions. Check 45631827540: both phase-v40 preview versions hold them.
      - `drive-cors-check` (`scripts/drive-cors-check.mjs`): v4.5's CORS step 2. **Not run yet.**
    - The push of 9281cfc at ~14:15 UTC landed during the advisor's 15-minute hold (the hold message arrived after it). Preview run 45633121751 was still running at the pause; phase-v40 adds no migrations.
    - **Next, on resume:**
      1. The owner connects a **test Gmail** on `https://phase-v40-maxoff-staging.pixoraclips.workers.dev/settings/drive`, per the script on #89 (7165007512). The redirect URI is already added.
      2. Dispatch `drive-cors-check` on phase-v40 and post the result.
      3. The guide screenshots (11:15–17:30 IST; scheduled task trig_017SGRrCZ4SwybJ1mTRKYaz3, disabled by the pause, needs re-enabling), then `pnpm check`, CI and READY FOR OWNER with the walk script.
  - **v4.5 (`phase-v45`, this commit):**
    - Docs: the ADR-0010 amendment is accepted (owner, 25 Nov); DATA-MODEL §8a, WORKFLOWS §5B and PERMISSIONS are current.
    - `modules/uploads`: domain, data, actions, the public `/api/upload/*` API and the member routes `/api/uploads/*`.
    - Shared `core/upload` engine and `core/drive` upload sessions.
    - Migrations `20261125122607_upload_links` and `20261125122610_upload_links_public`, with pgTAP 146 (369 checks), reviewed twice and fixed.
    - The `upload_watch` cron; `UPLOAD_LINK_KEY` in `deploy.yml`.
    - `pnpm check` green at df18a96c (2,793 unit tests, pgTAP PASS).
  - **The staging state** decides the migrations:
    - v5.0's orphan `20261125122018` on staging made 4cbd176's staging-migrations fail (run 45621941580), so nothing of mine is on staging.
    - v5.0's staging cleanup was in progress at the pause.
    - Pushing this branch runs staging-migrations. **From the first push that applies them, the two migrations are frozen; later fixes go in new migrations** (advisor, 25 Nov).
  - **Next for v4.5, on resume:**
    1. Confirm staging is clean, then check the preview applied 122607 and 122610.
    2. A full CI run.
    3. The screens unit: the Uploads card and sheets, the public `/upload` page using `core/upload` and the API shapes in df18a96c's commit message and PROGRESS "Ideas", the guide, and Playwright.
    4. The upload unit after CORS step 2.
    - Open: PROGRESS "Ideas / tech debt", the v4.5 server-side items (folder depth 8 vs 12, and more).
- **PAUSED (owner, 19 Nov 2026): v4.5 "upload link" on `phase-v45` (from `phase-v40`), docs only, nothing built.**
  - **Approved by the owner, 19 Nov:**
    - the screens: `docs/design/v45-upload-link-sample.html`, every question decided, republished by the advisor from 996e756;
    - the follow-ups: no Remove in MaxOff ("Removed in Drive", checked by `files.get(id,trashed)` on the uploader's sheet and in the daily `drive_space_check`; a file restored from the bin comes back); "the task's Admin" is the creator, the approving Admin and the freelancer's coordinating Admin; the privacy contact is `EMAIL_FROM` from config; no pause-all switch; no phone number; no per-folder sharing.
  - **Advisor, 19 Nov:**
    - the upload card's polling is the one written exception in ARCHITECTURE §10a;
    - ADR-0010 is amended in place;
    - the "All files received" sheet asks for the late reason;
    - `UPLOAD_LINK_KEY` goes into `.env.example` and the optional `deploy.yml` secrets, with the build.
  - **Written, all "proposed":**
    - the ADR-0010 amendment (d827b05; it still needs the Owner's OK as an ADR change);
    - DATA-MODEL §8a, WORKFLOWS §5B plus jobs plus §9, and PERMISSIONS (`uploads.manage`, `uploads.network`) (01a9bae, 3fa05c0, 996e756, aee306e);
    - the security review plan `docs/handoff/v45-security-review-plan.md`, with its "Pass 1 log".
  - **The gate:** CORS step 1 passed (Google's preflight allows our origin, PUT and content-range). **Step 2** is a real resumable session's 308 exposing `Range` to the browser. It needs the owner's Google Cloud setup and a test Gmail on staging, and **gates the upload unit only**. If it fails, stop and tell the advisor.
  - **Next, after v4.0 is READY:**
    1. The ADR amendment approved.
    2. The build, unit by unit. Migrations first: tables, RLS and pgTAP per role and path, per the docs.
    3. The link and the uploader functions.
    4. The page and the Admin card.
    5. The upload unit, after CORS step 2.
  - Open items from the draft (DATA-MODEL "Open questions 2, 3 and 5") still need answers before their unit.
- **PAUSED (owner, 19 Nov 2026 ~08:20 IST, credits needed elsewhere): v4.0 "Drive connected" on `phase-v40`, one step from READY FOR OWNER.**
  - **Done:**
    - Full CI green on 11a3a67 (run 44429963177: unit, pgTAP, all four Playwright shards, and the serial chain with `drive-settings.spec.ts`). 11a3a67 includes `main` 6e89d173.
    - Review fixes in 05cab94.
    - Speed gate **accepted by the owner, 19 Nov**, on the same-machine A/B:
      - preview runs 44428827541 and 44430637647 showed /people, a client and a person slower twice, all routes v4.0 doesn't touch;
      - the local paired run with 150 ms per call had every route within ±8 ms, with identical reads (2,250 each);
      - tables on #89 6996302575.
    - `deploy.yml`: the three optional Google secrets (66231bc).
    - Migrations `drive_connect` (applied on staging and never edited again), `drive_folder_rename`, `drive_connection_guard`.
  - **Left, in order:**
    1. Between 11:15 and 17:30 IST, in this worktree: `pnpm guide:screenshots -g "owner"`, which re-takes `owner/settings` (the Drive row is now a link) and makes the new `owner/drive` shot. Then put `shot: "owner/drive"` and "(highlighted)" back on the Connect step of the `owner-google-drive` topic in `src/modules/guide/domain/content/owner.ts`. Run `pnpm check`, post BUILDER, push, and run a full CI.
    2. The READY FOR OWNER post on #89. It holds:
       - the probe tables and the A/B, "accepted by the owner, 19 Nov";
       - the walk script: Settings → Google Drive "Not set up yet", Connect, Reconnect, Use another account, Disconnect; Connect on iOS and Android installed, including Back after Google, review S8;
       - the Google Cloud steps (#89 6985168606, redirect URIs corrected in 6985390913);
       - the release notes.
  - **The owner's to do:** the Google Cloud setup, and a test Gmail connected on staging. That also unblocks v4.5's CORS step 2.

## Reviewer brief (independent review of v4.5, owner 10 Dec 2026)

Scope: the whole upload link, from the Owner's "Get upload link" to "All files received". Look for bugs, likely bugs, speed, efficiency, stability and refinements.

- **Where the code is:**
  - **Browser engine:** `src/core/upload/` (`engine.ts`, `types.ts`, `md5.ts`). It handles resumable PUTs, adaptive chunks and open slots, the hash while a chunk travels, and the checkpoint.
  - **Drive server side:** `src/core/drive/`, mainly `upload-session.ts` (session open, folder steps, `driveFilesSeen`); `ensure.ts` and `resumable.ts` (folder making through claims); `server.ts` (`folderClaims`, `DriveBusyError`); `connect.ts` (the top folder through the claim).
  - **The module:** `src/modules/uploads/`.
    - `domain/`: API shapes, card, card-view, names, space.
    - `data/`: `service.ts` (every service-role RPC), `links.ts`.
    - `actions/`:
      - `public-api.ts`: the public `/api/upload/*`, including the call and rate limits;
      - `background.ts`: the card, the sheet, and the drive check with its step-named safety net;
      - `links.ts`, `verify.ts`, `watch.ts`.
    - `components/`: `upload-page.tsx` (the uploader's page), `upload-page-model.ts`, `upload-client.ts` (calls, the 429 hold, the batch record), the card (`uploads-card*.tsx`), `uploader-sheet.tsx`, `file-name.tsx`.
  - **Routes:** `src/app/api/upload/*`, `src/app/api/uploads/*`, `src/app/(upload)/`, `src/app/api/cron/upload-watch/`, and the task page's card wiring `src/app/(main)/(app)/tasks/[id]/page.tsx`.
  - **Database:** migrations `supabase/migrations/20261125122607_upload_links.sql`, `…122610_upload_links_public.sql`, `…191730_upload_space_override.sql`, `…203748_upload_review_fixes.sql`, `20261210092359_upload_walk_fixes.sql`. In the last one, section 99 re-creates every function of the first two, for staging. pgTAP: `supabase/tests/182_v45_upload_links.test.sql`.
  - **Tests:**
    - e2e: `e2e/upload-flows.spec.ts` (fake Google, including the whole-journey test), `e2e/upload-page.spec.ts`, `e2e/uploads-card.spec.ts`, `e2e/drive-settings.spec.ts`;
    - the fake: `e2e/fake-google.ts`;
    - the staging scripts: `scripts/upload-pentest.mjs`, `scripts/upload-roundtrip.mjs`.
- **Specs:** `docs/handoff/v45-security-review-plan.md` (the security plan, limits C1–C11), DATA-MODEL §8 and §8a, WORKFLOWS §5B, ADR-0010 (originals never re-encoded; a local copy is deleted only after Drive confirms), and the approved sample `docs/design/v45-upload-link-sample.html`.
- **Decisions to respect** (owner unless noted):
  - links stay on `app.maxoff.in/upload` (J9);
  - no time limit (A10);
  - "Link active" is blue;
  - no "not on this task" chip or notice;
  - hidden and system files are skipped, with See list and Send these too;
  - C5 is 3,000 an hour and 10,000 a day;
  - C4 is 12 at once per uploader;
  - 6,000 public calls a minute per network, and the page waits only after a RATE_LIMITED answer;
  - the MaxOff Drive folder stays "anyone with the link" (accepted risk);
  - the page names no inbox;
  - the phone's way out in dialogs stays quiet text (PP-forms-3, advisor);
  - the Owner listed twice in People is pre-existing (IDEAS).
- **Measured** (local fake Google, shared-line throttle): 757 × 50 KB with +200 ms per call takes 95.9 s; 2 GB at 100 Mbit/s with 100 ms per call reaches 97 % of the line.
