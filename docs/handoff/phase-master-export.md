# Master export: "Everything, for your AI assistant" (`phase-master-export`)

The unit right after v3.7 (merged as #205, main 51caed43). The advisor approved the plan on 3 Dec 2026. The exports' final set (advisor): Everything for AI (.md, Copy for AI / Share to…), Client review PDF, Books CSV zip; this unit is the first.

## Advisor decisions (3 Dec 2026, so the owner isn't asked)
- Caps: 200 tasks and 150 activity items, urgency first, each with a "+n more" line.
- "Full" is not forced. The toggle **defaults** to Full on Mondays and on the last and first working day of a month, otherwise to "Since my last export"; the owner can switch either way.
- The money ADR (invariant 2 amendment) wording is approved and ships with this unit.

## The approved plan
Page /reports/exports, Owner only (reports.all; the revenue section only with finance.view). One card "Everything, for your AI assistant" with:
- Copy for AI (laptop, clipboard);
- Share to… (phone, Web Share API, text);
- Download .md (fallback);
- the toggle Full / Since my last export.
Built on the TAP only, never at page load. The page itself reads only the last export's time.

Sections → reads, the SAME data functions the screens use, so the numbers match:
 0. Header: "as of <IST time>", the Owner's standing prompt, a short glossary (IST, working days, stuck = waited over 3 days, overdue, no date).
 1. Today so far: eod_report_preview(today), the End of day live read (attendance, decisions, tasks done, deliverables done).
 2. Waiting for you, with age: the Approvals page's readers (days, early leave, extra work, leave, claims, tasks at the Owner's step); app.decisions_waiting for the counts.
 3. Tasks open / overdue / due tomorrow, with owner and deadline: the Tasks list read (listTasks filters), urgency first.
 4. Client work by client (overdue incl. from earlier, no date, stuck over 3 days, nothing planned, on hold): report_client_board_v2 + report_work_stuck + report_landing_work.
 5. The team's month (days so far, leave, absent, not decided, late starts, overtime, comp leave): month_summary_v2 + month_summary_hours.
 6. Expenses to pay (all unpaid, by person, with month): listApprovedUnpaid (v3.7).
 7. Revenue this month (Owner): revenue_month_read through modules/revenue (totalsOf + app.revenue_parts definitions; Potential / Achieved / Remaining / On hold / Closed / not priced).
 8. Tomorrow's events: the EOD payload's tomorrow block (the calendar's definition).
 9. What changed in the last 7 days: activity_log under the Owner's RLS, grouped by kind (counts plus the notable items: decided, approved, cancelled, reopened). No money from activity_log: amounts only via section 7.
"Since my last export": every section keeps what is still open, and 9 starts at the last export's time.

Implementation:
- A route handler POST /api/exports/everything (requirePermission reports.all). Reads run in parallel, ≤6 concurrent, so it stays fast.
- A PURE markdown builder in modules/exports/domain (deterministic, unit-tested); the text is returned and never stored server-side.
- Audit: a new transition function export_record(kind, as_of, mode, bytes, sections) writes activity_log (no content, no amounts) and gives "since last". pgTAP per role; Owner only.
- Size: target ≤ 100 KB (~25k tokens) on the measure seed. Long lists are capped (tasks 200, activity 150, urgency first) with "+n more" lines. The card shows the size before copying.
- Tests:
  - unit tests on the builder;
  - an e2e that the file's totals equal the screens' (landing cards, Approvals counts, Month, Revenue);
  - the copy/share/back specs at 375/430 (the share sheet adds no history);
  - pgTAP for export_record;
  - the speed gate: /reports/exports reads one row at load.
- Money ADR (invariant 2 amendment): amounts may appear in an Owner-only export assembled through modules/revenue; never in Admin/Crew payloads, activity_log, search or notifications; the file is built in memory and sent only to the Owner's own browser.

## Carried in
- 841167a0: docs, v3.6.0 live (CHANGE-LOG, PROGRESS), cherry-picked from c9fe5fd1 (advisor: rides in this PR).

## Status
- Branch created from main 51caed43. Nothing built, nothing pushed.
