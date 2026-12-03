# Reports redesign review: locked 3 Dec 2026

The Owner reviewed and **locked** the whole Reports section on 3 Dec 2026. Builders implement it exactly as drawn. Anything the drawing needs that the data cannot give goes to the advisor first; never improvise.

The Owner's principle, quoted: "make the best use of all the data we have, so the owner can hold people accountable and see where work is pending and where it is stuck, tasks or client work, for the overall improvement of the workflow."

## The spec

- `docs/design/reports-final-locked.html`: all 16 pages at 375 px and 1280 px. Each page has a table (element · source · tap opens · status) and "changes against today". Open it in a browser.
- `docs/design/reports-landing-versions.html`: the landing options A, B and C. **C, with the Tasks card, was chosen.**

## Rules that hold on every page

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

## Master export for an AI agent (owner requirement, 3 Dec)

The Owner's words, in short: one master button exports everything in MaxOff up to the exact moment of the click (for example today at 4 pm) as a `.md` file. The Owner gives that file to an AI agent, which reads it and says what to do tomorrow, what is pending and what is left. The Owner acts as a "human API" instead of connecting MaxOff to an outside AI.

Spec (Exports page, `/reports/exports`, Owner only):
- **One primary button:** "Export everything (.md) · as of now". The file name and header carry the IST time, e.g. `maxoff-2026-12-18-1600-IST.md`.
- **Content, in order:**
  1. a short "how to read this" header written for the AI;
  2. today so far: attendance, decisions, tasks done, deliverables done;
  3. everything waiting for the Owner, by kind, with its age;
  4. tasks that are open, overdue or due tomorrow, with their owner and deadline;
  5. client work by client: overdue, no date, stuck over 3 days, nothing planned, on hold;
  6. the team's month: days, leave, late starts, overtime, comp leave;
  7. expenses to pay;
  8. revenue this month (Owner only, decided 3 Dec);
  9. tomorrow's events;
  10. what changed in the last 7 days.
- **Numbers:** every figure uses the same definitions as the screens, through the same reads. A test checks that the file's totals equal the screens'.
- **When it's built:** on the click only, never at page load.
- **Record:** each export is audited in `activity_log`.
- **Money:** allowed for the Owner only (ADR with the unit).
- **Priority:** it is its own unit, scheduled right after v3.7, ahead of the rest of the Exports page. It is no longer "deferred past launch".

### Master export: no download needed (owner, 3 Dec)

The Owner approved two buttons, so the daily file never has to be downloaded:
- **"Copy for AI"** (laptop): one tap copies the whole report to the clipboard, ready to paste into a ChatGPT chat.
- **"Share to…"** (phone): opens the phone's share sheet (Web Share API), so the report goes straight into the ChatGPT app with nothing saved on the phone.

Both of them:
- start the text with the Owner's standing prompt: "You are my operations assistant. From this, tell me what to do tomorrow, what is pending and what is slipping.";
- offer **"since my last export"**: only what changed since the previous export, plus everything still open. "Full" stays the default once a week and at month end.

The **.md download** stays as a fallback.

All of it is Owner only. Every copy, share or download is recorded like an export (`activity_log` / `exports`).

Never use:
- a URL that pre-fills a chat (size limits, and the data ends up in URLs and logs);
- any public link an AI fetches by itself (that is "connecting", which is out of scope).

## Exports: final set (owner, 3 Dec)

Rule (Owner): **never export what the app already shows.** Every Reports page shows **any past month with exactly the same visuals** as the current month, through the month arrows (Month, Tasks by person, Client work, Revenue, Where work is stuck; the person's month too). Looking back never needs a download.

The exports kept are only the three that do something the app can't:
1. **Everything for AI (.md):** Copy for AI, Share to…, "since my last export", with the .md download as a fallback. Owner only.
2. **Client review, to share (PDF, 1 page):** for the client, who can't log in. No money, no team names, no internal waits; late work reads "Running late". Owner only to generate.
3. **Books for the accountant (CSV zip):** revenue lines, advances, expense claims. No attendance. Owner only.

Dropped as repeats of the app: the Month report PDF, the Pay day sheet, the Person review and the Archive.

PDF generation: a server-rendered print route, turned into a file by Cloudflare Browser Rendering. The Owner approved adding one production secret for it (the Browser Rendering token); it is set up through the normal secrets process, never in chat. Browser Print is the fallback. The ADR amends ARCHITECTURE §2 (@react-pdf/renderer).

The design reference is `docs/design/exports-sample.html`, superseded where this section differs: only the three exports above are built.
