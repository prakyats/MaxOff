# Handoff: phase-v31-one-truth (v3.1 "One truth: numbers")

Spec: `docs/handoff/one-truth-spec.md` (owner-approved 30 Nov 2026) §B, §C, §D and the glossary. v3.2 "Today" (§A) is the next branch, `phase-v32-today`, after this merges.

## State
- Built: glossary (PRODUCT §2.1); migration `20261130140000_v31_one_truth.sql` (shared definitions, morning message, EOD v2, the Owner's E1 notices folded into the morning message, kinds' wording); `src/core/lib/one-truth.ts` (TS twins) used by tasks `isOverdue`, the task page deadline, the work report and the Admin's client counts; morning email renderer `src/core/notifications/morning-message-content.ts` + `/diagnostics/morning`; EOD screen v2 (`modules/reports/components/eod-report.tsx`); guide (EOD topic rewritten, new "Your 08:00 morning message" topic, "deliverables" wording, thresholds note); docs (WORKFLOWS §9, DATA-MODEL §9.x, ROADMAP, IDEAS).
- Tests: pgTAP 55, 64, 71, 72 updated to the new rules; new contract test `151_v31_one_truth_contract.test.sql` (24 assertions: decisions waiting = badge = EOD strip = morning; overdue tasks = digest = EOD = morning, never handed-in or held; overdue deliverables per Admin = EOD rows/strip = morning; waiting ≠ present). Unit: `one-truth.test.ts`, EOD v2 tests. e2e: `eod-report.spec.ts` (fold, chip, 44 px, folds add no history in installed mode), `digest-diagnostics.spec.ts` (morning sample, Owner only).
- Samples sent to the advisor 30 Nov (screenshots in git-ignored `screenshots/2026-11-30-v31/`). Local sample data: `scripts/one-truth-sample.sql` (local only).

## Decisions taken (told to the advisor; change if they say so)
- E1 for the Owner: escalation + Q9 own-client reminder are recorded in `client_work_alerts` but not sent; the morning message's "who is behind" carries them. Admins' E1 unchanged. Task escalations stay instant.
- The morning message keeps kind `owner_digest` (email settings, held-back label), adds a push (opens /today), stays read-at-insert.
- "No Admin (yours)" (the existing label) for the Owner's own clients, not "Your clients".
- EOD "overdue now" is read at the day's end (planned ≤ the date) or now while the day is live.

## Must know
- **Advisor guardrails (30 Nov):** only the Owner's side is folded (Admins' E1/E2 untouched); an Owner escalation that fires at 08:00 lives in the morning message, others arrive once on their own; expand-only, superseded functions named in DATA-MODEL; the morning message follows the existing push/email rules (quiet hours, email cap). Escalated marker added (migration `v31_morning_escalated`).
- **Shipping order:** v3.0 → v3.0.1 → v3.1. **Follow-up after v3.0.1** (the Owner as a client's assignee): the Owner-run and no-Admin clients read "Yours" everywhere (morning message, EOD rows, By Admin, the deliverables list; "No Admin (yours)" today): merge `main` first (owner-approved 30 Nov).
- **Ships after v3.0**: the By Admin links (`/reports/client-work?view=admin`) live on `phase-v30-reports`.
- Known date traps today (month's last day): pgTAP 71 (tests ~103–127 after the renumbering) and 127 #134 fail on `main` too; not this branch.
- After v3.0 merges: point v3.0's `report_client_work` / `owner-reports.ts` at `app.deliverable_status` / `deliverableStatus` (IDEAS).

## Next
- **Probe verdicts (30 Nov, head 2b7e2811, paired vs main-preview, samples 10, also /reports/end-of-day):** Crew 46483129012 PASS; Admin 46479450152 + 46488397084 PASS (two-run rule); Owner 46476859864, 46486038327, 46491031872: Today and EOD pass every run; /diagnostics/timing slow twice (+62, +100 ms), closed by the same-machine A/B (Worker total equal or faster: 296|284, 287|299, 266|297; the gap is outside the Worker: 78|116, 168|117, 201|60). Advisor: in the post-merge Owner re-probe pass `also=/reports/end-of-day,/diagnostics/timing`; if slow again, a second A/B on that head; put the A/B table in READY.
- **State 30 Nov 15:45 UTC:** the merge migration `20261130151500_v31_one_truth_yours` + pgTAP 90/151 + the push-cron fix are on the LOCAL branch `v31-prep` (= phase-v31-one-truth + a local merge of origin/feat-owner-assignee, whose migrations the advisor froze). When the advisor says v3.0.1 is on `main`: `git checkout v31-prep && git merge origin/main`, check `ls supabase/migrations | tail` (ours last), then `git push origin v31-prep:phase-v31-one-truth` (a fast-forward), full CI, the probe on GO, READY with the walk script. If this container is gone: redo it from this note (the migration is built from the three bodies named in DATA-MODEL §9.x).
- **Before READY (advisor 30 Nov; v3.0.1 merges overnight):** merge `main`, then ONE new migration timestamped after both branches that re-creates (a) `app.client_work_alerts` = v3.0.1's body (`20261130134139`, which sorts BEFORE ours and would otherwise be lost) + our two v3.1 edits; (b) `app.eod_report_payload` = our v2 + v3.0.1's `nullif(admin, owner)` "Yours" attribution (`20261130140244`, which sorts AFTER ours and would overwrite v2), also on the overdue-now group; (c) `app.deliverables_by_admin` with `nullif(c.admin_id, owner)` and the morning payload's escalated count skipping Owner-run clients. Check `digest_weekly_payload` / `owner_digest_payload`. "No Admin (yours)" → "Yours" (EOD, morning SQL text and email). Extend pgTAP 151 with an Owner-run client. Full CI, READY by 07:30 IST with the walk script (EOD + morning message, ~5 phone steps).
- **Probe (wait for the advisor's GO; one slot at a time: v3.0 → owner-assignee → v3.1):** `gh workflow run Preview --ref phase-v31-one-truth -f job=perf-probe -f role=<owner|admin|staff> -f samples=10 -f compare=true` (pairs with the `main-preview` alias, as v3.0's runs 46430555509 / 46432980619). One role at a time: a new dispatch cancels a queued one. Two-run rule on a slow route. The unpaired Owner run 46436716949 (30 Nov) does not count.
- CI on d7fbef94 (run 46436068943): all green except the month-end pgTAP date traps (71 E2 block, 127 #134, same as `main`); Playwright pending at the time of writing.
1. `pnpm check` green → push → dispatch full CI → "CI dispatched" to the advisor.
2. Impeccable/a11y/ux-copy passes by hand (no plugins in this cloud session) on the EOD screen and the email.
3. Guide pictures (`owner/report-eod`) once per release in the daytime window; perf-probe Today + EOD for every role; India check is v3.2's (Today unchanged here).
4. READY on #89.
