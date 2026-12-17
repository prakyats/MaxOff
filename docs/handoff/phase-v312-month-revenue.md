# v3.12 Month & Revenue, the rest (Reports redesign, locked 3 Dec 2026)

Branch `phase-v312-month-revenue` from `main` fa75af2 (#211 merged). Builder session: https://claude.ai/code/session_015vyzMSrA6LsFJz6a9qgzyu. Advisor: session_015vyzMUgXy4TaM5bDuVMZze.

## Scope (as drawn, `docs/design/reports-final-locked.html` pages Month, A person's month, Revenue)
- **Month** (`/reports/month`): the Team card gains four boxes (Late starts · n people, Left early not answered (amber), Overtime notes, Comp leave earned · used) and the row "n days waiting for your review · names · Approvals" (quiet "Nothing waiting…" when none). New **Expenses to pay** card beside it: every approved unpaid claim, any month ("· n from earlier months"), one row per person (most to pay first) with **Mark paid** → a sheet listing each claim with its date and month, "Paid on" (today, never future), neutral solid "Mark ₹X paid". By person rows unchanged (v3.6).
- **A person's month** (`/people/[id]/month`): ring (worked of working days so far) + Leave, Absent (red), Late starts, Not decided (amber); the month as a Monday-first calendar (44 px+ cells, 12 px text; a late start shows its clock time; a day opens the Attendance tab, a `ViewLink` that replaces the entry like the tabs); three boxes (Additional leave = its sum, Comp leave · credits, Overtime notes); "Approved, not paid" with the page's one solid **Mark paid** (the month's approved claims, behaviour unchanged) over the claims; "‹Name›'s tasks" → Tasks by person. Back says Month (already in the layout's `from`). The old figures list (`MonthSummaryCard`) is removed.
- **Revenue** (`/reports/revenue`): By category rows inside the summary card (achieved of potential + bar, from every line whatever the filter; a row sets the filter like a chip); each By client card's head is the drawn bar row (achieved of potential, bar on one scale with a mark at potential, Remaining (open), On hold · n not priced), lines unchanged beneath.

## Data
- **No new SQL, no migration** (pgTAP 178–179 unused).
- Mark paid uses the existing `markExpenseClaimsPaid` → `expense_claim_mark_paid` once per claim (each audited). No batch transition exists (advisor OK, 7 Dec). A partial result is said exactly ("2 of 3 paid · Taxi 12 Nov failed: …", `paidOutcome`, unit-tested) and the sheet then offers only the claims still unpaid.
- Labels (advisor, 7 Dec): the Month row says "To pay this month"; the card says "All unpaid · n claims · n from earlier months".
- Month: `listApprovedInMonth` replaced by `listApprovedUnpaidClaims` (same table, same RLS, + member name); the rows' "To pay" is its part dated in the month, so still one expenses read.
- Person's month: + `report_people_days_v2` (the strip's words, so the calendar and the Month row agree) + `listLateStarts` (attendance_days: work_date, started_at where late), both beside the summary.
- Revenue: no read change (all from `RevenueMonth`).

## Tests
- Unit: Σ category / Σ client achieved & potential == ring (revenue.test); payGroups total == landing `unpaidSoFar` (claims.test); teamFacts == Σ rows, waitingWords, additionalLeaveWords (summary.test); calendarDays (people-days.test); leadingBlanks (day-calendar.test).
- e2e: month-summary (Month card + sheet, person's month, installed back for the Month sheet and a calendar day), revenue (client figure, category row adds no history), working-hours (person month late starts).

## State
See PROGRESS row.

## Owner's answers on the design audit (8 Dec, via the advisor; Owner rule: every Reports page identical to the locked file)
- A, B: as drawn: "7 claims · 2 from earlier months"; By person "To pay" / "₹3,200 to pay" (the extra labels are withdrawn).
- C, O: the Mark paid sheets stay as built (Month's lists each claim with its month; the person's month as before).
- D: Revenue By client is ONE card of bar rows (name, one small note, "₹x of ₹y", bar + potential mark); a row opens the client's lines (Remaining + project lines) in a sheet (`RevenueClientRow`, `ReviewSheet`; lines are `OverlayLink`s).
- E: Revenue two columns on a laptop (1.5 : 1; Last 6 months on the right).
- F: keep "Billing · Mark all n billed"; no reserved slots. G: no reserved slots. H: person tabs unchanged (out of scope). I: "10:42 am" kept. J, N: kept.
- K: a calendar day opens THAT DAY in the Attendance tab: `?day=YYYY-MM-DD` opens its day sheet on arrival (`AttendanceHistory focusDay`), the address then drops `day`.
- L: "‹Name›'s tasks" → `/reports/people#person-<memberId>`; v3.11 puts `id="person-<memberId>"` on its rows (format agreed with the advisor).
- M: no standalone Owner claim sheet exists (the only one is Approvals' decide sheet), so claim rows stay not tappable (advisor told).
- P: Expenses to pay shows the 4 drawn rows, then "+ n more" (more than 4 only; a quiet spacer otherwise), which opens everyone in a sheet, each with Mark paid; the skeleton traces 4 + that line; back closes the sheet only (installed spec).
- Design-parity fixes (plain): Left early not amber; the expenses row opens the person's month; 1.5 : 1 columns; calendar cells as `.cal7(.bleed)`; leave swatch 40 %; claims as one card (note, "9 Dec · Travel · Approved"); arrow on the tasks link; `.hb` bar rows; "₹45,000 on hold"; all three category rows always.

## Owner's Chrome audit of the old preview (8 Dec), fixed
1. Pager: "‹ December 2026 ›" together at the left from `md` (`.laptop .pager`) on Month, the person's month and Revenue (`LeavePager compact`, `REVENUE_PAGER`).
3. Day strips: the six-column By person grid starts at `xl` (the 31 squares need ~310 px; below `xl` the strip has its own full-width line), strip column `minmax(308px,1fr)` (31 squares of 8 px).
4. "Expenses to pay" never wraps; "n days waiting for your review" keeps its line, the names after it are cut short first.
5. BUG fixed: the person's month shows and pays EVERY approved unpaid claim (`listMemberUnpaidClaims` + `personClaims`), grouped under their month when more than one; +1 read on `/people/[id]/month` (declared).
6, 7, 9: fixed in 31b23f9 (ViewLink's wrapper span broke the calendar cells and the category rows).
8. Last 6 months in lakhs as the drawing's `L()` ("₹6.55 L", "₹0.3 L"; `lakhs`).
Anchor: `#expenses-to-pay` on Month's card (v3.13's pay-day reminder), scrolled into view once on arrival, no history.
2. "The legend's numbers are coloured": asked the advisor which legend (the drawing colours Absent / Not decided numbers on Month and the person's month itself).
- Owner rule (8 Dec): a photo wherever a person has one, initials otherwise, on Month's By person rows and the Expenses rows (card and sheet): the request-cached directory read (`readDirectory`, as Tasks and Stages), in parallel; +1 read on /reports/month, declared. (2) the coloured numbers: kept as drawn (advisor).

## Owner's walk (8 Dec): steps 1–7 passed; fixes in the next push
1. Strip cells square (`rounded-none`: the design tokens allow no radius below 6 px). 2. The waiting row as drawn (words left; names · Approvals › right). 3. `#expenses-to-pay` clears the sticky bar (`scroll-mt`). 4/(a) below. 5. Claims card: "Nothing to pay · Every approved claim is paid."; claims always under their month's name. 6. A calendar day is a drill-down (`DrillLink`): back closes the day, back returns to the person's month. 7. Last 6 months: the chip on a line under the month. 8. Initials skip digits ("Rush test 01" → "RT", core `avatarInitials`).
- Neutral skeleton text (advisor, after the Admin step): `ghostText()` ("x" per character, spaces kept); no sample facts or money-shaped text reach an Admin's streamed loading screen.
- **Owner decision (a):** calendar words stay 12 px ("Not decided" kept), tight line height; cells 64 px tall at every width so a two-line word sits at the bottom.
- **Owner decision (b):** Last 6 months: under ₹1 L in rupees ("₹3,000 of ₹10,000"), from ₹1 L up in lakhs ("₹6.55 L").
- Owner re-check on d017d3b (8 Dec): items 2, 4–8 passed. Fixed: (1) the waiting row keeps the drawn layout on a phone too (sentence left, at most two lines; names · Approvals › right, names cut short first), the row reserves two lines (56 px) so its height never depends on the data; (3) the drawing's 375 frame shows no undecided day, so per the advisor: 3 px side padding and `overflow-wrap:anywhere`, the word never passes the cell's edge; (6) Last 6 months rupees rounded to whole rupees.
- **Owner-approved exception (8 Dec): calendar day-cell words 10 px on phones** (below `sm`; 12 px from `sm`), so "Not decided" fits on exactly two lines ("Not / decided") and "Absent" on one; no mid-word breaks (normal wrapping); phone side padding 2 px. Measured: at 375 "decided" ends 0.8 px inside the cell's padding; at 440, 10 px inside. One inline `eslint-disable-next-line maxoff/design-tokens` with this reason.
