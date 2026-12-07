## v3.5 "Month close"

Closes an ended month from the first priced month on: a frozen snapshot of the month's revenue report (versioned, corrected with a note, never rewritten), "Changed since close", a reminder on Reports and in the weekly digest, and the close state of each of Revenue's last six months. Owner only throughout (money, invariant 2). Branch `v35-month-close` = `phase-v35` (61f7807) + `main` merged in (v3.4.0, v3.6, #203, v3.7, v3.8 Exports) + the locked Reports design's v3.5 parts.

### What the Owner will notice
- **Reports:** the Money card's last row (the box v3.7 reserved): "November isn't closed yet" (from the 6th of the next month), opening its close screen; when nothing is due, "November closed 3 Dec · v1", opening that month's close screen; before any close, "No month waiting to close", opening Revenue. One read (`month_close_line`), one fixed box: the card never moves.
- **Revenue:** "Close month" / "Closed 3 Dec · v1" beside an ended month's name; a closed month shows its saved figures, "Changed since close · See Month close", and the billing status at close beside today's. "Last 6 months" rows say "So far", "Closed 4 Nov · v2" or "Not closed" (amber).
- **Month close screen** (`/reports/close/YYYY-MM`, locked design page 12): "Still waiting" with its total and a bar per kind, the rows, "Close October with N things still waiting"; a closed month's versions beside "Changed since close" (side by side on a computer) and "Correct October". "What will be saved" stays reserved.
- **Money sheets** of a closed month say "October is closed. Its report changes only when you correct it."
- Admins and Crew see none of it (refused in the database; pgTAP for every role).

### Remaining = only work still open (owner decision 3 Dec 2026)
The snapshot stores, per line and at every level (totals, by client, by category): potential, achieved, on_hold, closed_not_achieved and remaining, with `revenue.remaining_basis: "open"`. Lines are split by v3.6's `app.revenue_parts`; each level's Remaining is `app.revenue_open` of that level's **summed** parts (never a sum of line Remainings). pgTAP 161 checks remaining = greatest(p − a − h − c, 0) at every level and line, and that the parts add up to potential wherever a + h + c ≤ p (achieved is not capped).
- **Intended change:** a cancelled one-time line used to keep remaining = its whole potential; it is now closed, not achieved, with 0 open (pgTAP 164).
- A closed month on Revenue reads the **saved** On hold (`storedOnHold`) and gives each stored line the live meaning of Remaining again, so totals and the quick "Changed since close" compare like with like (unit test: a held cycle shows the same On hold ₹ as live at close).
- Saved snapshots are never rewritten (none exists in production).

### Migrations: order proof
v3.5's seven `20261125…` files keep their timestamps (advisor-approved). Staging already holds all seven (main's deploy staging job 144156890489); production holds none and nothing is ahead (v3.4.0 production job, run 47080104716), so the next tag applies them with `migration up --include-all` after `main`'s.
Proof that production's order ends where a fresh build ends: (1) `db:reset` of the merged tree → `pg_dump --schema-only --schema=public --schema=app -O` (grants kept); (2) the seven moved aside, `supabase db reset --local` (main only), put back, `MIGRATIONS_TARGET=local bash scripts/production-migrations.sh` (applies the seven exactly as production will) → the same dump. `diff`: identical except pg_dump's random `\restrict` token. No v3.5 file re-creates a function `main` changed later (`revenue_month_read` last on main 20261125160001, `digest_weekly_payload` 20261102171704, `digest_weekly_text` 20261007130000).
New since: `20261203140000_v35_remaining_open` (re-creates `app.month_snapshot_build`) and `20261203141000_v35_month_close_states` (one new Owner read). Expand-only.

### v7.5 helper check
`phase-v75`'s `v75_definer_grants` revokes EXECUTE from authenticated on 13 app helpers (`is_working_day`, `project_visible`, …). No v3.5 function calls one directly, and a call graph from the database (function bodies and view definitions, walked through invoker-only nodes) finds no invoker-only path from any v3.5 function to them; the only reach is `month_summary → is_working_day`, and `month_summary` is SECURITY DEFINER. The new `month_close_states` is SECURITY DEFINER (guard first, org filter, search_path '', no public/anon).

### Speed
```speed-ab-reads
+ [owner] POST /rest/v1/rpc/month_close_line
+ [owner] POST /rest/v1/rpc/month_close_states
+ [owner] POST /rest/v1/rpc/month_snapshots_read
+ [owner] GET /rest/v1/month_snapshots
+ [owner] POST /rest/v1/rpc/month_close_read
+ [owner] POST /rest/v1/rpc/session_bundle
+ [owner] POST /rest/v1/rpc/session_early
```
`month_close_line` on `/reports` (the close line's one read: what is due and the latest closed month); `month_close_states` on `/reports/revenue`; `month_snapshots_read` on `/reports/revenue?month=` (an ended month); `month_snapshots` (`readClosedMonths`) on the Owner's project page. `month_close_read`, `session_bundle` and `session_early` are the new route `/reports/close/[month]`'s own reads: the base has no such route (404, no read), so the head's samples of it add one of each. Admin and Crew: no read changes. New route: `/reports/close/[month]` (in `perf-gate`). If `month_close_states` costs more than 50 ms it is folded into `month_close_read` (advisor).

### Tests
- `pnpm check` green after `db:reset` (unit 3,076; pgTAP 160–169 and 172 for v3.5, 170/171 v3.6 alongside).
- e2e locally: `month-close` (close, correct, changed since close, an Admin and a Crew member kept away, the reminder, the six-month states, back gestures at 1280 / 375 / 430), `revenue`, `reports-glance` (84 pass, 4 skip); `loading-screens` and `back-gesture` on `/reports*` (incl. the close line's box and the close screen).
- The close-line trace waits for the brief and month strip above it (`beforeMeasure`): main's `MonthStripSkeleton` draws four tiles and can be a row taller than the settled strip on a phone (logged in IDEAS for v3.7).

### pgTAP 71 (fixed here, a red on main from the 7th of every month)
Tests 74, 103, 104 failed on `main` too from the 7th: v3.0.2's no-date nudge correctly fires on the first 08:00 IST inside a running cycle, and the fixtures' retainer blueprint items are undated from the 1st, so the simulated past morning `s(-6)` falls inside the cycle from the 7th. Test-only fix (own commit): the two items carry today's date through the simulated past mornings and lose it before `r`; no expected count changed. Red without, green with. The month's-last-day trap in IDEAS is separate and still open.

### Docs
DATA-MODEL §9 / §9a, WORKFLOWS §7, the guide's Owner topics (Reports line, close screen bars, closed month side by side, the six months), ROADMAP 9.4, PROGRESS row, `docs/handoff/v35-month-close.md`. Guide pictures (`owner/reports`, `owner/revenue`, `owner/month-close`) are retaken before READY, in the daytime window.

### Walk script
`docs/handoff/v3.5-owner-walk-script.md` (about 20 minutes on the preview): **November**, closable since 6 Dec, with **Test1 (Yamuna)** as the setup project. **Re-check first: steps 8, 17, 18 and 22** from the 26 Nov walk (their causes, v2.5's migrations on staging and core history, are fixed on `main` and merged in); the rest is a quick pass of the steps marked (new). Three questions for the owner are at its end.

Session: https://claude.ai/code/session_015vyzMRjnr1Q1GeoVveUEr4

🤖 Generated with [Claude Code](https://claude.com/claude-code)
