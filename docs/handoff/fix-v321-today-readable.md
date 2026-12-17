# Handoff: fix-v321-today-readable (v3.2.1 "Today readable")

A same-day fix for the live app (advisor brief, 2 Dec): what the owner saw on his phone (412 px, production) and the design he approved. Branch from main 029ce7ca. Sample: `docs/handoff/samples/v321-{375,430,1280}.png` (advisor: matches the approval; one tweak, task rows say more than "Task", done).

## Built
- **Needs you, two lines** (`core/ui/composites/compact-line.tsx`): photo 28 px | name (full, "…" only when it truly overflows) / line 2, 14 px muted: kind · detail (the kind dropped from a detail that starts with it) · waiting chip ("1 day" amber, red from 3). Line 2 wraps at large text (the detail keeps 4 rem). Task rows: "Task · due ‹deadline›" (+ "Admin approved", "late"), from the payload. Routine row: "‹n› days, all on time" / "Started on time · ready to approve", photos from `sm`. "Approvals ›" on the heading (`SectionHeaderLink`, also "Calendar ›"). The row wraps its button under the words at large text (v3.2's `APPROVAL_ROW_*`).
- **Attention:** `BehindRows` (`dashboards/components/day-blocks.tsx`), the risk rows' two-line `ListRow`: "Ravi's clients" / "Deliverables overdue · By Admin" / red "n overdue".
- **Attendance, one card** (`attendance/components/today-board.tsx`): "Attendance" + "Everyone ›"; the three big numbers; footer rows inside, 48 px, each only above zero: "k await your OK" (→ Approvals), the red absent / not-ended rows, "n started late", "n stayed past end time" (`hours.ts` words). The heading row wraps at 200 %.
- **Revenue, one row** (`revenue/components/today-revenue-*.tsx`, `domain/today.ts` `todayRevenueHeadline`/`todayRevenueSub`): "December · ₹ ••• of ₹ •••" / "Revenue achieved" is the link to Revenue; a real Show/Hide button; the same after-page, read-on-tap, Owner-only path (v2.5). Failure: "Revenue couldn't load", Show retries. `maskedTodayLine` / `todayRevenueLine` removed (unused).
- **This week, one row per item** (Owner's Today, `chips="exceptions"`): `WeekRow.leave` (who, until, kind) → the name, "until …" under it, one chip ("On leave" / "Half day"); deadlines "Due 6 pm" (`dueWhen`). My Day and the Admin's Today unchanged.
- Skeletons: two-line rows (`ApprovalRowSkeletons`), the card (`TodayCardSkeleton`).
- Guide: `owner-today`, `owner-today-needs-you`, `owner-today-revenue`, the late-start line; pictures retaken once (owner/today, attendance-board, today-late-line, today-revenue).
- Tests: unit (week leave parts, `dueWhen`, revenue two lines); e2e today-v32 long names (≥ 24 chars) at 375/412/430 px and 100/130/200 % (nothing cut below 64 px, nothing past the edge, the name whole or cut only at its line's end); dashboards (two lines, task line 2, week rows, leave row), client-work (behind chip), revenue-daily (the row and Show), working-hours (late row inside the card, 48 px), owner-review / dashboards ("Everyone" link).
- No new read; no money outside v2.5's Owner-only path.

## State (2 Dec, owner pause until the morning)
- PR #197, pushed head **c02538bf** (contains main e0e1944e). GitHub never created a pull_request run for the first head (9711cc1c); the advisor dispatched the one full CI run, which went red on the budget: `/calendar: 712.0 KB is over its budget of 712.0 KB`.
- Budget fix (46f70cb3): the revenue Show button uses the shared `Button` primitive instead of importing `buttonVariants`, whose direct import regrouped a chunk every route shares (+37 B). `/calendar` = 729,048 B, the same as main's build; budget unchanged. `pnpm check` green; revenue-daily + today-v32 (43) and today-routine × 3 widths (13) passed locally.
- Speed gate PASS: Owner probe 46929054203 vs `main-maxoff-staging` (ac6f760b): `/today` warm TTFB 352 vs 366, last byte −21 ms. Only `/today` is touched, so only `/today` is gated (advisor); in the PR body.
- The advisor dispatched CI on c02538bf (run 46934…); it may finish overnight.

## Next (on resume)
1. Read c02538bf's CI run (the advisor's dispatch). Green → the advisor merges. Red → fix at the cause, `pnpm check`, merge the latest main, ONE push.
2. Cancel any CI run that appears for 46f70cb3 (superseded).
3. After the merge: READY on #89 with the probe table, the guide topics changed (owner-today, needs-you, revenue, late line) and the walk script (Today at 375/412 px: Needs you, the Attendance card, the revenue Show, This week).
