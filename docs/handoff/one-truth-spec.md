# "One truth" release: the spec (owner-approved 30 Nov 2026)

The owner approved every sample on the advisor's "MaxOff Redesign Samples" page on 30 Nov 2026. That page is private to the owner, so this file is the builder's copy. Where it differs from today's code, **this file wins**.

The audit behind it: the same concept is computed differently on different screens. "Overdue" has about 5 definitions; a task handed in to the Owner is "waiting" on Today but "overdue" in the end-of-day report and the digests; and so on. The goal: **one number, one meaning, one place.**

## Rules for every screen

1. **One definition per word** (the glossary below), computed in ONE place (one SQL function or one TS domain function) and reused by every screen, report and email. A contract test proves they agree.
2. **Numbers on a card add up.** For deliverables: Done + Overdue + No date + On track + On hold = Planned. A bar shows exactly those parts (green, red, amber, grey, hatched); No date since v3.0.2 (an undated deliverable in a running cycle; overdue once its period ends).
3. **One home per question:**

   | Question | Home |
   |---|---|
   | What needs me now? | Today |
   | What do I decide? | Approvals |
   | How did we do over a period? | Reports |
   | Money | Revenue |
   | Who's where? | Calendar |

   The others link to the home; they don't repeat it.
4. **Same words everywhere.** "Deliverables", never "client items". One time format: "3 h late", "2 days late", "waiting 1 day".
5. **Told once.** One fact reaches the owner once a morning.
6. **No accidental taps (phone first):**
   - every target is at least 44 px tall, with gaps of at least 12 px between buttons;
   - a row tap only opens details; only the button decides;
   - two decision buttons are never side by side;
   - bulk actions go through a confirm sheet listing what they cover, with a named button and Undo for 6 s;
   - nothing shifts while loading;
   - a scroll that starts on a button never presses it;
   - Reject and Cancel live in the review screen only.

   An e2e test asserts the 44 px rule at 375 and 430 px.

## Glossary (add to PRODUCT.md as a section, then implement)

| Word | Means |
|---|---|
| **Overdue** | Not done, and its date or deadline has passed. A task handed in and waiting for the Owner is **"waiting for you"**, never overdue. Held work is never overdue. |
| **Pending** (deliverables) | Planned, not done, not yet due, not on hold. Called **"On track"** on screen. |
| **Done** | Finished. A deliverable is done when approved (since D3, the same step). Revenue still counts a one-time project when the project completes, and Revenue says so. |
| **On time** | "x of y done (z%)": done on or before its date. The denominator is always "done". |
| **Waiting** | Needs the Owner's decision. A waiting attendance day is never counted as present or absent anywhere. |
| **Late** (attendance) | A cleared Late disappears everywhere: Today, the end-of-day report, the month counts. |
| **Free / Half day** | Someone on a half day is "Half day", never "Free". |

## Screens and messages

### A. Today (Owner)
> **Rows and cards superseded by the calm Today (owner-approved 22 Dec 2026, version A; PRODUCT §4.7).** Every rule here stands: the same count everywhere, Attention only when something is wrong, the waiting time only from a day, Approve all's confirm sheet, nothing twice. What changed: a row is a name and one fact, Attendance and the month's revenue are one line each, and Team today and This week are names and times.

Four blocks, in this order. Nothing appears twice.
1. **Needs you.**
   - One line per row, with the outlined button at the row's end.
   - The waiting time shows only from 1 day (amber) or 3 days (red).
   - Routine on-time attendance days fold into one row, "‹n› days, all on time · Approve all…". It opens the confirm sheet ("Approve ‹n› attendance days?", listing each person and start time) with the button "Approve ‹n› days", then Undo for 6 s. The Owner still decides every day (invariant 7).
   - Show at most 5 rows, then "+n more · Approvals ›".
   - The count is the SAME number on the heading, the tab badge and the Approvals page.
2. **Attention.** Only when something is red: overdue tasks (not handed in), each Admin behind on deliverables ("Ravi's clients · 2 overdue ›", opening the By Admin view), tasks not noted (amber). It replaces "Overdue and risks", the "Client work" line, and the overdue part of "My tasks".
3. **Attendance.**
   - Reads "In ‹n› (‹k› await your OK) · Not started ‹n› · On leave ‹n›", plus the late / absent / not-ended lines.
   - No more "Waiting 2 · Present 0" while people are at work.
   - Started-but-undecided days count as **In**.
4. **This week.**
   - A chip only for exceptions (overdue, on leave, holiday). Plain deadlines show only their time.
   - Fix the laptop bug where each row's › arrow wraps onto its own line.
- **Laptop:** two columns. Left: Needs you, Attention, Attendance. Right: This week.

- **Owner amendment, 1 Dec 2026** (the scope question, answered "recommendation"; it wins over the lines above):
  1. The Owner's own tasks due today stay on Today, as rows in Needs you (each with Open). The overdue ones are in Attention only, never both.
  2. Leave clashes (a task due today or tomorrow whose assignee is on leave), people who can't be reached and emails held back move into Attention, shown only when present; not a separate block. The Calendar keeps the leave clashes and the 08:00 message keeps unreachable / held too.
  3. The "Today's tasks" line and the "Client work" line are removed.
  Still four blocks, nothing twice. In Needs you the task rows drop the "Needs you" status words (the block says it); the waiting time shows from 1 day.

### B. The morning message (08:00 IST)
- One message replaces the daily digest, plus the E1 overdue notice and escalation where they repeat each other:
  - "‹n› decisions wait for you";
  - who is behind ("Ravi: 5 overdue");
  - one line on yesterday ("5 in, 1 absent, 12 deliverables done").
- Tapping it opens Today.
- Urgent escalations that need action still arrive at once, ONCE (never also in the morning message).
- In every email and notification: a task handed in is not "overdue", and a waiting day is "waiting", not "present".

### C. End-of-day report
- A top strip: deliverables done · overdue now · tasks completed · wait for you.
- Then one row per Admin with a status chip (Behind / At risk / On track, the same rule as the By Admin view) and "9 done · 5 overdue ›". Then attendance in one row.
- Details fold under each row.
- Remove the "Approved" group, which is the same as Done since D3.
- A task sits in one list only.

### D. Shared definitions in code
- One SQL function per concept for the server side (overdue tasks, overdue deliverables, waiting decisions), used by Today, the end-of-day report, the digests and alerts. One TS domain function per concept for the screens.
- A contract test seeds one fixture and asserts every surface reports the same counts.

## Out of scope here
- Each version branch fixes its own bits when it resumes:
  - v6.0: half day treated the same everywhere;
  - v7.0: a cleared Late disappears everywhere;
  - v3.5: drop the meaningless "N things waiting" total;
  - v2.5: Today's money line matches Revenue's "On hold".
- The gaps (open escalations, stalled clients, workload vs plan, a month review page) are later.

## Gates
- Every CLAUDE.md gate applies: pgTAP per role and path, e2e at 1280/375/430, installed back-gesture specs, loading skeletons, the guide updated with pictures retaken once per release, the speed gate on Today for every role, and the India check (Today changes).
- **Sample first:** screenshots of the built Today, the morning message and the end-of-day report go to the advisor before polish. The owner approved the designs, so the samples confirm the build matches them.
- Split into two versions if it grows past one walk: **v3.1** (the definitions, the morning message, the end-of-day report) and **v3.2** (the Today layout).
