# Reports parity (branch `reports-parity`)

Owner rule (8 Dec 2026): every Reports page must be identical to `docs/design/reports-final-locked.html`. This branch fixes the live pages that differ from it, following the owner's Chrome audit checklist (advisor brief, 10 Dec 2026).

## State
- Built locally on top of `main` 44e2b02. Passing: typecheck, lint, format, unit (300 files), build, budget. Not run here: pgTAP (no Docker, and no SQL changes) and e2e (CI is the authority).
- **Not pushed**: the advisor says GO after v4.0 and a small fix merge.
- No migration and no new read. Every change is in words, layout or skeleton.

## Done ([F] in the list sent to the advisor)
- Landing: "5 Overdue" stays on one line (`PartCount`); the Team line always shows "n leave · n absent · n not decided yet" (zero parts muted).
- Client work tiles: words instead of arrows (`countTrend`, `pointsTrend`; `previousWords` now gives the bare name "Nov"). "Better" is green, everything else neutral.
- By client: sub-heading "Overdue ↓ · nothing planned · no date ↓ · stuck ↓ · name"; the bar column header on 2 lines (skeleton 3.0625rem).
- By Admin: jump list (`AdminJumpList`, scroll only), clock caption (`periodClockCaption`, calendar share for now), client keys reordered with "Nothing planned" amber (`clientKeyNumber`), 2 columns from `lg`.
- Client page: summary first, with Key people and the tasks line in the right column on a laptop (page and loading); the pager names the month (`summaryPeriodLabel`); the outside line is muted; "By project" is a bold heading; sub-line "Monthly · December 2026"; the bar in the middle; the stuck line plain; Custom range Show and "This month" go through `closeOverlaysThen` (no history).
- Where work is stuck: every row has a wide middle bar (`ROW_CLASS`, `BAR_CELL`, `VALUE_CELL`); age header, "2–<3 d", the tomorrow line, "done n times · longest", no "typical"; fold rows bold; Projects titled "Client · Project" with sub-line "slowest: X" and the header's aside. On a phone the 4 oldest show, then "+ n more" (a CSS checkbox, no history).
- Month close: "By the Owner"; Correct on the left on a laptop.
- End of day · a day: ‹ › day arrows (`eod-day-arrows.tsx`, ViewLink, no history); two columns at `lg`; Admin mini bars; attendance dots with the named line; the Tasks card with 5 boxes and "n waiting for you".
- e2e: client-deliverables (month name, Show adds no history, jump list), where-work-is-stuck (+ n more), eod-report (day arrows).
- Guide text updated (owner.ts). Pictures are paused.

## Owner answers (10 Dec 2026, through the advisor), all built
1. Landing expenses row: one person owed → `/people/<id>/month`; several → `/reports/month#expenses-to-pay` (`expensesRowHref`). The Team card keeps "· n from earlier" (owner, 3 Dec).
2. Trend words: "better" green, "worse" neutral (red only for overdue or absent).
3. Compared line: this month "Compared with the same point in November (working day N)."; a past month "Compared with November."; a week "Compared with last week."; custom "Compared with the same number of days before." (`comparedWords`).
4. The client page's sent-back row reads "Sent back".
5. Who to ask: in Stuck now's header on a laptop (44 px links, no label, as drawn), under the rows on a phone (`StuckSplit place`).
6. End of day · one day: rows open a SHEET (`eod-sheet-row.tsx`); back closes only the sheet.
7. Working days: while the period runs, the tiles compare with the month before up to the same working day (`comparedPeriod`, unit-tested in `compared.test.ts`), and the By Admin clock and caption count working days (`workingShare`). The calendar (`getSettings` + `listHolidays`) is read only while the period runs, beside the permission check (`checkThenRead`), never in series with the board read. **Declare in the PR:** `+ owner GET /rest/v1/holidays` and `+ owner GET /rest/v1/org_settings` on `/reports/client-work`.

8. The client header shows the state chip, then "Admin ‹name›" only: no project count and no read of its own (the names come from `loadPeople`, which the layout's ⋯ already reads, `cache()`d). A client the Owner runs, or one with no Admin, shows the chip alone.
9. End of day Tasks: 3 + 2 boxes on a phone, five in one row from `md`, never hyphenated.
10. End of day · a day (owner, 10 Dec, on the walk list): kept as drawn, the date and its note on the left and ‹ › on the right; on a phone the note keeps two lines' room (`EOD_NOTE_CLASS`), so a long live note never moves the page.
11. Client work tiles and the compared line (owner, 10 Dec): one line with an ellipsis at every width, as drawn.

## Next
Apply the answers → ONE push on GO → PR full CI + speed A/B (touched routes: /reports, /reports/client-work, /reports/stages, /reports/close/[month], /reports/end-of-day/[date], /clients/[id]) → owner walk.

## Owner's laptop walk (10 Dec 2026): bugs only
The owner dropped strict parity; only real bugs are fixed here.
- Kept: the dim › on the current period; By Admin's next action on its own line; Who to ask's even "·"; End of day · a day with bordered square arrows, the date-only title and "Saved …" without a full stop (the list never had one).
- C4: the End of day calendar's spoken day label says "1 deliverable", "1 task".
- Left as built: Key people, Active projects, Month close's dividers and width.
- To the later "Reports polish" version: B6 (a person's month opened from Reports highlights People; the shell picks the active item by path, options in the advisor thread), the A2 wording, and the walker's A3, A4, B1–B5, B7, B8, C1–C3.
- A1 (proposed absences counted as Absent): by code, both reads count absent only when decided. It waits on the walker's same-person/same-day check.
