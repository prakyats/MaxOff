# Reports redesign review: locked 3 Dec 2026

The Owner reviewed and **locked** the whole Reports section on 3 Dec 2026. Builders implement it exactly as drawn. Anything the drawing needs that the data cannot give goes to the advisor first; never improvise.

The Owner's principle, quoted: "make the best use of all the data we have, so the owner can hold people accountable and see where work is pending and where it is stuck, tasks or client work, for the overall improvement of the workflow."

## The spec

- `docs/design/reports-final-locked.html`: all 16 pages at 375 px and 1280 px. Each page has a table (element · source · tap opens · status) and "changes against today". Open it in a browser.
- `docs/design/reports-landing-versions.html`: the landing options A, B and C. **C, with the Tasks card, was chosen.**

## Rules that hold on every page

**Owner 8 Dec 2026: every Reports page is identical to the locked sample; any deviation needs the Owner's approval before it is built.**

Owner 8 Dec 2026: avatars show the person's photo when they have one, initials otherwise, everywhere (the drawing's initials are sample data).

Owner answers on the parity audit (10 Dec 2026; built on `reports-parity`):
- Landing expenses row: one person owed opens their month; several open Month's "Expenses to pay". The Team card keeps "· n from earlier".
- Trend words: "better" green, "worse" neutral.
- Compared line: this month against the same working day of last month ("(working day N)"); a past month, a week and a custom range against the whole period before, each worded.
- Working days for the same point and the By Admin clock caption (a light calendar read, declared for the speed A/B).
- The client page's sent-back row reads "Sent back".
- Where work is stuck: Who to ask in the header on a laptop, under the rows on a phone; on a phone the 4 oldest, then "+ n more".
- End of day · one day: rows open a sheet; the Tasks boxes are 3 + 2 on a phone, one row on a laptop.
- The client page header: the state chip, then "Admin ‹name›" only (no project count, no new layout read).
- End of day · a day: the date and its note on the left, ‹ › right, as drawn; on a phone the note keeps two lines' room.
- Client work tiles and the compared line: one line with an ellipsis, as drawn.

Owner-approved deviation (8 Dec 2026), Tasks by person: name column 155 px, not 170, so the header fits 3 lines with a scrollbar.

1. **Each fact once per depth.** The landing gives the total; the page it opens gives the split, never the same glance again. Reports never repeats Today.
2. Every card has a **fixed height**. When a line has nothing to show, a quiet line stands in its place ("Nothing stuck over 3 days", "No open tasks", "Every active client has work planned").
3. **Colour:** red is only for overdue or absent, amber for no date, late or not decided, and everything else is neutral.
4. **Money is Owner only.** Client work and staff tasks are never summed. Crew never see client records.
5. "More reports" lists only the reports that no card already opens.

## Landing (v3.7)

| Card | Holds | Opens |
|---|---|---|
| Work | Ring, 4 counts (Overdue "· n from earlier"), bar, not done + days left, "n stuck over 3 days", "n clients with nothing planned" | Client work, Where work is stuck |
| Tasks | Done of due this month, completed late, on time % vs last month, revision loops, "Most open: full name n · full name n" | People |
| Team | Days worked of working days, leave · absent · not decided, late starts with "most: full name n", overtime · comp leave, expenses to pay (all unpaid, "· n from earlier") | Month |
| Money | Masked revenue with Show, on hold ₹, not priced, a reserved month-close row | Revenue |

Definitions:
- **Due this month:** deadline within the IST month.
- **Not counted:** held, cancelled and archived tasks.
- **Employees only:** freelancers stay split on People.
- **Completed late:** the first hand-in came after the deadline.
- **Nothing planned:** an active client with no deliverable this month.

Reads:
- `report_tasks_month` is security definer: the guard runs first, it filters by org explicitly, and it returns counts and names only. It is 9 ms against 190 ms as invoker; the precedent is `report_admin_facts_v2`.
- `report_landing_work` replaces `report_work_stuck_count` on the page.

## Owner decisions (all yes)

1. By client: clients are ordered by need (overdue, then no date, then stuck), not by name.
2. An Admin sees "n stuck over 3 days" for their own clients, with the same 3-day rule.
3. People is in name order by default, with Sort (Name · Open · Overdue).
4. Day colours: absent red, late start amber, leave grey, not decided outlined.
5. End of day: the month calendar replaces the 31-row list.
6. Month gets Mark paid on the page itself.
7. **App speed** is kept, **Owner only**. It ships after real-phone timing.
8. **No repeats between People and Month.** The day strips move from People to Month, so People is tasks only.
9. **Month · By person decluttered.** A row is person · strip · Worked · "Also" · To pay. "Also" holds left early not answered, overtime and comp leave, and is blank when there are none. The Leave, Absent, Not decided, Late and Half columns are removed because the strip shows them.

## Release plan

One release at a time, each with its own walk:
1. **v3.6:** Revenue, Month (with the strips and the declutter), People (tasks only).
2. **v3.7:** the landing.
3. **v3.8:** Client work (By client, the client page).
4. **v3.9:** Where work is stuck.
5. **v3.10:** People rows.
6. **v3.11:** the rest of Month and the person's month.
7. **v3.12:** End of day.
8. **v3.13:** the Admin's Reports.

**v3.5 Month close** has its own walk. Exports, Activity history, App speed and the money extras come later, each with its own kickoff.

Before each walk the advisor checks the built screens against the locked file.

## Corrections after the measurement review (3 Dec, same day)

A laptop review measured the sample and found wrong numbers and rule breaks. All were fixed in `reports-final-locked.html` with the design unchanged:
- Tasks are counted once per task, for the primary owner, employees only: 56 of 86, not 58. Freelancers are listed apart with their own subtotal.
- End of day pace = not done ÷ working days left (IST, today not counted, Sundays off): 2.7 a day. The average uses the last 14 closed working days.
- Working days everywhere. Stuck = waited MORE THAN 3 days, the live rule unchanged (owner, 3 Dec: "Keep more than 3"); amber over 3 days, red from 5; age buckets <1, 1–<2, 2–3, over 3–<5, ≥5 d; no new function or migration.
- Colour rule: red = wrong now (overdue, absent); amber = needs attention, not yet wrong (no date, late, not decided).
- The Reports "People" page is renamed **Tasks by person**. Back goes to the real previous layer. Header links and calendar cells are 44 px or more, and text is 12 px or more.
- The landing keeps names ("Most open", "most late") for accountability, which is the owner's principle.
- **Rule for every card: landing total == Σ rows of the page it opens, proved by a pgTAP or unit test.**

Owner answers (3 Dec):
1. Money in exports and Activity search: Owner only, through modules/revenue, with an ADR alongside the Exports unit.
2. Expenses stay visible on the landing; only revenue is masked.
3. Mark paid on Month pays all of that person's approved, unpaid claims; the confirm sheet lists each one with its month.
4. "Noted in" counts working hours (10:00–18:00 on working days, IST).
5. Activity history is search only, with no per-person chart.
6. Everything Admins see ships together (v3.13).

Shipping order: v3.6 → v3.5 Month close → v3.7 landing → v3.8 → v3.13.

## Owner decisions on v3.12's walk (8 Dec 2026)
- **(a)** A person's month calendar: words 12 px ("Not decided" kept), tight line height, cells tall enough (64 px) that a two-line word sits at the bottom under the number.
- **(b)** Revenue · Last 6 months: amounts under ₹1 L in rupees ("₹3,000 of ₹10,000"), from ₹1 L up in lakhs ("₹6.55 L").
- **Owner-approved exception to the 12 px minimum (8 Dec 2026):** calendar day-cell words are 10 px on phones (below `sm`), 12 px from `sm` up; words never break mid-word.
