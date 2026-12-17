# v3.15b Reports polish (the rest): handoff

Branch `phase-v315b-reports-polish`, on top of `phase-v315a-reports-polish` (merges after v3.15a). Owner picked these on 10 Dec 2026 from the Chrome walker's review; specs from the advisor's messages of 10 Dec. **Local only: push on the advisor's GO.**

## Built
- **W1** Where work is stuck: Stuck now shows 8 rows on a laptop (4 on a phone) then "+ n more ›" in place; ages read "<1 day · 1–2 days · 2–3 days · 3–5 days · 5+ days"; Open by stage says "9 stuck" when every one is (not "9 · 9 stuck"). Row counts `STUCK_PHONE_ROWS` / `STUCK_LAPTOP_ROWS` live in `domain/stuck.ts` (a `"use client"` file's constants are not values on the server).
- **W2** "Show fewer ‹" after opening, both widths; buttons, no history, focus kept.
- **M1** Month: "Also" left out when no row has anything for it; Expenses to pay at ₹0 is one line "Expenses to pay ₹0 · every approved claim is paid", no stretch, no spacer.
- **M2** A person's month: counts never wrap the number over the word; "Days away" under the figure with its parts on a line below ("1 leave + 1 absent"; owner 17 Dec, replacing "Absent (unpaid)"; no repeat of the figure); "Comp leave · n days"; days off muted (`DayCalendar` `off`); "‹Name›'s tasks" shows "n open · n overdue" (red) from `report_people_v2` (the Owner's; one more read on the page: check the speed A/B).
- **M4** Month close: Correct is an outline (secondary) when nothing has moved.
- **V1** Revenue: two or more ₹0-of-₹0 months in a row fold into "No revenue Jul–Sep" (`foldEmptyMonths`; the shown month keeps its row); a key under the heading, "Filled: earned · Mark: could have earned" (advisor option a: the mark is the month's Potential), traced in the skeleton.
- **V2** "Extra work" everywhere (billing category label, chips, history line, guide); the chips are the segmented control.
- **O1** Client page on phones: "Active · Admin Lata" under the title bar; the Deliverables card's Stuck and Sent back rows keep a short right label.
- **O2** Exports: "Export everything (.md)", full-width 44 px solid neutral; subtitle "One file with everything in MaxOff, for your AI assistant."
- **O3** Landing: "On time · 84% by now in Nov" / "none by now in Nov"; cell and sub lines `text-pretty`; By Admin's "14 deliverables this month" kept together.
- Guide text updated for every item (pictures paused). e2e: stuck (phone fewer, laptop 8/more/fewer), revenue and billing names.

## Open
- Nothing. pgTAP and migration numbers are final only at the push-time `main` merge (main's highest + 1; migration sorting after main's).

## Next
After v3.15a: merge `main` → check → ONE push on GO → PR full run + speed A/B (Owner: stages, month, person month, close, revenue, client page, exports, landing) → owner walk.

## PAUSED (owner decision, 11 Dec 2026) — resume here
- Branch `phase-v315b-reports-polish`, work head `62dd24f` (this pause note is the commit after it). Never pushed; no upstream; nothing uncommitted.
- Provisional numbers (final only at the push-time `main` merge: pgTAP = main's highest + 1; migrations must sort after every migration on `main`): no new pgTAP file or migration of its own (carries v3.14's and v3.15a's through its merges).
- Built: see "Built" above. Left: nothing to build; the IDEAS entry on staging speed / Sentry MAXOFF-6 is for a later pass (not this branch). Merge v3.15a / main first, then the push, PR run, speed A/B (Owner: stages, month, person month incl. its added report_people_v2 read, close, revenue, client page, exports, landing) and the owner's walk.
- On resume: (1) read PROGRESS and the advisor's queue; (2) `git fetch origin main` and merge it (PROGRESS conflict: take main's, re-apply this branch's row); (3) renumber pgTAP / re-check migration timestamps and that `app.eod_report_payload` on main has not changed since 20261202101500 (v3.15a); (4) typecheck, lint, format, unit, build, budget (pgTAP + e2e: CI); (5) ONE push only on the advisor's GO, then the PR's full run + speed A/B, report the run id.

## 17 Dec 2026 (rebuild): `phase-v315b-reports-polish` from main 84803b2f
- Rebuilt by hand from the bundle (advisor plan approved): 055e777 (O2, M4, V2), e38b34d without O1/O3, 732e4ac (V1 key, M2 label); the IDEAS lines 56c56be (upload-flows.spec:460 flaky) and 62dd24f (staging Reports speed / Sentry MAXOFF-6) carried. The old local line is `old/phase-v315b-reports-polish` (never pushed).
- O1/O3: shipped in v4.6.0. Their files were already the same on main, except `client-deliverables.tsx`, where e38b34d would have undone option A: main's file is kept.
- M1 on the Expenses to pay card sits on top of v4.5.2's large-text fix (dc43249: the earlier-month span stays `inline-block max-w-full`).
- Guide (owner.ts): merged per item; the person-month claims line keeps v4.5.2's "Mark paid on one approved claim" and adds M2's open / overdue words.
- No migration, no pgTAP. One more read: the person month's `report_people_v2` (Owner only, `reports.all`), in the page's first `Promise.all` beside the existing reads; declared in the PR's `speed-ab-reads` block.
- Admin impact: none (/reports/stages, /reports/month, /reports/exports, revenue and /people/[id]/month are the Owner's; DayCalendar is used only on the person month).
- **#228 run 1 reds, fixed (17 Dec):** (1) `mobile.spec:982`: a person-month count's word wraps beside its number at large text (the row was `whitespace-nowrap`). (2) M2's box is now **"Days away"** (owner, final 17 Dec; was "Absent (unpaid)"): the figure is still Additional leave (leave + ½ half days + absent), with its parts on a second line ("1 leave + 1 absent"); boxes are three lines tall (`min-h-17`) so the skeleton holds; spec 88 asserts "2", "Days away", "1 leave + 1 absent". (3) `reports-glance` 603/701/781: part 2 now makes its own priced retainer with a cycle in each of the five months before this one (`revenueMonthsClient` in `e2e/helpers.ts`, one per worker, removed after), so the six months stay six rows; 603 also asserts the key and V1's fold eight months back ("No revenue ‹Mmm›–‹Mmm›", the shown month's row kept); 701 asserts no state says "So far" (priced past months now say "Not closed"). (4) `loading-screens` /reports/revenue: the trace follows V1 (heading, key, the card's first and last rows), with the same months fixture. Also `reports-glance` 676: the Month head has "Also" only when a row has something for it (M1).
- Local e2e (Docker + MinIO-free local stack): all of `reports-glance`, `loading-screens`, `month-summary`, `mobile`, `revenue`, `where-work-is-stuck`, `billing` on desktop, mobile, mobile-lg: 586 passed, then the 3 left re-run green. `where-work-is-stuck:246` failed once in the whole-file run and passed alone (not W1's lines: the steps fold is untouched).
