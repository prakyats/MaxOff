# MaxOff design

> The one design brief for MaxOff (v1.8 "Settings and colours" onwards). It replaces the colour,
> type, radius and shadow text that used to live in ARCHITECTURE §3.3 and §14.1; those sections
> now point here and keep the rest (layout, the mobile standard, navigation, tap feedback).
> The direction was settled by the owner on 2026-10-16 ("all as recommended"; PROGRESS "Release
> order after v1.7.1"), the colour code by ADR-0015 (ROADMAP 6b.8, option A).
> Tokens live in `src/app/globals.css` (`:root` light, `.dark` dark) and reach Tailwind through
> `@theme`. Lint holds screens to them (`maxoff/design-tokens`, below).

## 1. Direction
- **The feel: "Vercel's clarity with Linear's calm", in MaxOff red.** Traits only, never a copy
  of either brand: clear hierarchy, quiet surfaces, hairlines over boxes, one strong thing per
  screen, nothing that moves without a reason.
- **Premium through restraint.** Graphite and bone surfaces, generous space, and red only where
  it means something (§4). Pixora Clips' brand is red `#C42126`, white and black.
- **Compact on a laptop, comfortable on a phone.** A laptop shows more rows at 14 px with 32 px
  controls; a phone shows fewer, larger rows at 16 px with 44 px targets (ARCHITECTURE §14.1).
  Density follows the device, never the role.
- **Calm, functional motion only** (§7): motion explains a change (a sheet arriving, a page
  sliding in, a tick landing); it never decorates.
- **Both themes are equal.** Every token has a light and a dark value designed together, every
  contrast check runs in both, and the owner's checks look at both.
- **Geist** (UI) and **Geist Mono** (data) through `next/font`. Nexa and Robot Heroes are logo
  and marketing faces only.
- **First glance, then depth** (PRODUCT §2): a screen's first view answers the role's question;
  detail is one tap deeper.
- **Content by role** (owner 2026-12-22). MaxOff is minimal: a list row says only what that role
  needs to act.
  - **Owner:** the name and the one fact that drives the decision (deadline or lateness).
  - **Admin:** name, when, who.
  - **Crew:** everything they need to do the work (day, time, place, client).
  - Everything else is one tap in, on the detail view. Never make a first screen busier than it was;
    judge the whole screen, per role.

## Decisions (v1.8 V5b, the premium polish; issue #89, owner 2026-10-21/22)
These win over anything below that disagrees (the earlier sections are brought into line as V5b
lands). Precedence: the owner's later rulings (the truncation rule, the Me restructure, the nine
approved major changes, change 6) win over the FINAL UI DECISIONS, which win over any earlier
polish item (`docs/reviews/v18-polish/SCOPE.md`). The approved sample for the nine changes is
`docs/design/v18-major-changes-sample.html` (each change's real screen before and the target after, with
a Dark/Light toggle).

### FINAL UI DECISIONS (issue #89, comment 6322652532)
1. **Hierarchy, on every screen.** One clear first thing: the title plus a one-line context (the
   date on Today / My Day; "client · repeat" on a project). The role's question is answered in the
   first viewport. Exceptions get rows; the normal case collapses to a count or a muted line.
   **Empty sections never take a heading**: one muted line, or nothing (`EmptyRow`). One solid
   button per layer (the colour plan); everything else is outline or quiet.
2. **Surfaces and depth, in both themes.** The page is surface-0; cards and rows are surface-1
   with a hairline border; overlays are surface-2/3, one shadow per step. The sidebar is a second
   neutral one step off the page (cooler in dark, warmer in light), so it reads as chrome. **Light
   gets the same depth as dark**: card borders visible at about 1.15:1, cards carry the raised
   shadow, the page tint distinct from the cards. No card inside a card: sections separate by
   spacing and headings, not by boxing everything.
3. **Type.** Geist only, on the scale 12/14/16/18/20/24. Page title 24/semibold; section heading
   14/semibold with a muted "· n" count; body 14; meta 12, muted. Numbers that are the point
   (attendance tiles, ring %, report figures) are one step up and tabular.
4. **Colour and state.** The approved colour plan: red final or urgent actions, Forest approve,
   neutral commit, outline secondary; status chips red, amber, blue, green, grey. Text colour
   alone never carries status: always a chip, or a dot plus a word. **No thick left-edge accent
   stripes** on calendar chips and agenda rows (`border-l-4` / `border-l-2` in day-agenda,
   day-detail, month-grid, timeline): a small leading type dot plus the soft tinted fill. Red only
   where the plan says; today is a red circle on the date plus a neutral tint on the cell.
5. **Rows and lists: one row anatomy app-wide** (`ListRow`, `core/ui/composites/list-row.tsx`): the
   title (one line, an ellipsis only where a tap opens the full text), a muted meta line, then on
   the right the chips, then › (with ⋯ before › when the row has actions). The chat count is a
   small muted badge **next to the title**, never among the chips. Overdue and due text becomes a
   chip; a risk reason becomes a chip plus plain text.
6. **Headers and navigation.** Detail header (`DetailHeader`): back · title · status chip, then on
   the right the History clock, then ⋯ (the person page too). Laptop: the page's one primary action
   sits in the header's action area (e.g. a project's), except on a detail page with a right side,
   where it **tops the right side** (the task page: the one step, or one line on where the task
   stands and Remind; owner 18 and 22 Dec 2026), so the title stays whole and the action never
   scrolls away; phone: a sticky bottom bar. The laptop
   top bar is slimmer (about 56 px): the bell, theme and avatar, no empty band. Help is reachable
   in two taps or fewer for every role: the laptop sidebar foot plus the profile menu; the phone's
   More / Me.
7. **Empty, loading, no-access.** Empty states teach and offer the one action ("Add expense"
   inside it). The no-access page keeps the header, names what was blocked, and its button goes to
   the role's home. Skeletons trace the new layouts (a Definition of Done rule).
8. **Wide screens.** When a list has three rows or fewer on a laptop, the right column holds "This
   week" (due dates plus own leave) on My Day, My tasks and Today instead of blank space (within
   major change 1's conditions below). Since the calm Tasks (owner, 22 Dec 2026) My tasks' says only
   what its list doesn't, a holiday or own leave; with neither, one quiet line beside the list.
9. **Motion.** State transitions of 150–250 ms only (a sheet in or out, a row expanding, a toast).
   No page-load choreography.

### The truncation rule (owner, comment 6322342277)
- **Where a tap opens more** (an expandable row, a chip that opens a sheet, a calendar item that
  opens the day, a tab or row that drills down): the first view stays **one line with an
  ellipsis**, and the opened view **always shows the full text**.
- **Where nothing opens further** (the final detail view, a dialog body, a details field, a
  sheet's content): **never truncate**; wrap as needed.
- **A row whose words are read where it stands wraps, though it opens (owner, 22 Dec 2026):**
  `ListRow`'s `whole`. The Crew's task rows on Tasks at every width, and an Admin's on a phone ("let
  the admin see the full … task name on the phone"): the name, the time, the place and the people take
  the lines they need. On a phone two chips stand one over the other, so the name keeps its room;
  chips and › stay centred beside it. (My Day's rows are the same row.)
- Withdrawn: PP-phone-5 and the min-width part of PP-project-3. Instead, expanded rows, checklists
  and the deliverable sheet show every group and stage name in full.
- **Leave in the laptop calendar (owner 23 Oct, #89 comment 6367337528): never an ellipsis.** A
  month bar or a Week/Day leave chip shows the first wording that fits on its one line, measured
  before paint (never guessed from a name's length): "Asha · On leave", then "Asha · Leave", then
  the person's photo (`PersonAvatar`, initials when there is none, drawn at 14 px inside the bar's
  line so its height never changes) and "Leave". The day's accessible name always says the first
  name in full ("Asha, on leave"), and a tap opens the day popup with every name whole. This is the
  one place a photo sits inside a month box. "2 on leave" stays as it is.
- **Leave on the phone's full month (owner, #89 comment 6370526089; the last rung owner 23 Oct,
  asked directly in the v1.8 fix round): the same rungs, never an ellipsis.** "Asha · On leave",
  "Asha · Leave", the photo and "Leave", then, only where even that overflows (a seventh of a 375
  or 430 phone has about 41 to 49 px), **the photo alone** on the striped leave-tone bar. The
  accessible name stays the full first name ("Jayalakshmi, on leave"); a tap opens the day sheet.
- **The phone's full month counts what is due (v1.7.1's day cells, restored in the v1.8 fix
  round; advisor audit #89 comment 6370400281, item 1).** The events by title (done struck
  through), then one count for the tasks and the open deliverables, "3 due" in amber (tight letters, so
  "12 due" reads whole at 375), a past day's open work a red soft pill with the alert icon and the
  count. Per-item chips there were never v1.7.1's nor owner-approved; the laptop month keeps
  naming each one (PP-calendar-5, SCOPE §6).
- **Audit:** every ellipsis in the app sits on something that opens to the full text. An ellipsis
  on an element that opens nothing is a bug. **One ellipsis at most** (v1.9 W10): a chip is one
  text flow cut once at its end, never a cut part inside a cut line ("Ya… …" was a bug); the month's
  client-work chip ("Shetty · Reel 1") is cut once, the day popup shows it whole. (This replaces "two lines, then an ellipsis" in §2 and
  §6 where they disagree.)

### The nine major changes, all approved (comments 6331638458, 6331819942, 6331870421)
1. **Today and My Day:** the date line under the title; empty sections collapsed to one quiet line;
   larger attendance figures with the tiles keeping their current width (bigger numbers only, not
   a wider bar; since the calm Today, owner 22 Dec 2026, the Owner's Attendance is one line, "6 in ·
   5 not started · 1 late", with no tiles); risk chips; a laptop **"This week"** column of **at most 25–30% of the content
   width** (`minmax(260px, 30%)`), two columns **from a content width of 896 px** (owner 23 Oct, #89 comment 6370526089: a 1280 px laptop shows it; its content is about 960 px wide; was 1200 px);
   below that "This week" moves **under** "Overdue and risks" as a full-width section, never a
   squeezed third column and never hidden.
2. **New project in 3 steps** (PP-forms-7): 1 Basics (start from a template, name, repeats), 2
   Deliverables & stages, 3 Preview & create; one primary per step; back goes to the previous step
   (§14.2); one "Start from a template" button opens the browser and shows the chosen template as
   a chip.
3. **Me restructure**, every role, laptop and phone, in this order: identity header (photo with a
   ring and an initials fallback, name, role and sign-in email, Edit profile; one block); My work
   (Admin, Crew); Your freelancers (an Admin who coordinates one); Notifications (Turn on here,
   Your devices each with Remove, Send a test notification); Appearance (Light / Dark / System);
   Help (How MaxOff works, Reload app); Sign out of this device last, a red outline button with a
   confirm (nothing is destroyed); the version in small muted text at the very bottom. **Shorter since
   v7.5** (owner 22 Dec 2026): a name and how it stands on each line, the rest one tap in; Two-step
   sign-in (On or Off, everybody's own: it opens the set-up, or turns it off) follows
   Notifications, Your information follows How MaxOff works.
4. **Light-theme depth, the same on every screen** (many of the team use light; it must not feel
   too bright): a warm cream page (about `#F6F5F2`), white cards with a hairline border and a soft
   shadow, the sidebar one tone darker, **no pure `#FFFFFF` page background anywhere**; every
   route, sheet, dialog, table and empty state is checked in light.
5. **Calendar chips:** a dot plus a tint, no side stripe.
6. **Date and time fields, option C, labelling only** (`DateInput` / `TimeInput`,
   `core/ui/primitives/date-time-input.tsx`): the native device and browser pickers and the
   current form layouts stay; only how a chosen value reads changes: a date reads `Thu 22 Oct`
   (the year only when it is not the current year), a time `6:00 pm` (the B1 formatter); empty,
   the field says `Choose a date` / `Choose a time`. **No** quick-pick buttons, no custom calendar
   popover, no layout change (PP-forms-2 dropped; PP-forms-1 replaced). Keyboard entry and the
   native picker keep working; a screen reader hears the full date (`Thursday 22 October 2026`).
   Every date and time input in the app.
7. **Every shown time is compact** (B1 as changed by the owner, 20 Dec 2026: "shorter times
   everywhere, calendar included"; `core/time` `formatTime` (= `compactTime`), `formatWallTime`,
   `formatDateTime`, `timeRange`, and `clockWords` in the browser): `2 – 4 pm`, `11 am – 1 pm`
   (am/pm once when both ends share it), minutes only when not :00 (`10:30 – 11:45 am`), a single
   time `2 pm` / `2:30 pm`, a deadline `Due Sat 19 Dec, 6 pm`, `work starts 10 am`, `Started 9:12
   am`. Bookings, deadlines, attendance, reminders, This week, notifications and chat alike. Only
   two keep their own form: time inputs keep the native `HH:mm` field, and the master export
   ("Everything, for your AI assistant") keeps the full `6:00 pm` (`formatTimeFull`).
7. **Reports summary strip** (PP-reports-1, PP-admin-5): this month's days worked against
   expected, decisions waiting, overtime notes and expenses to pay, from the existing month-report
   reads (no new tables); a metric with no data collapses into one muted line.
8. **Person page summary-first** (PP-person-2/3); the same header and summary pattern wherever a
   record has a summary.
9. **Slimmer top bar plus one row layout** (FINAL 5 and 6). **The bell:** the app's outline bell
   icon at 20 px; the count a small pill **offset to the top-right, outside the glyph**, with a
   2 px ring in the bar's background colour; capped at "99+" (`BellCount`).

### Sheets and dismiss buttons (PP-forms-3, PP-sheet-4)
- On a phone a sheet's ✕ and its grab handle are the dismiss: the way out in a dialog footer
  (marked `data-dismiss`: `AlertDialogCancel`, `ReasonDialog`'s, `DialogFooter`'s Close, every
  form's Cancel) is a quiet muted text button under the commit, keeping its 44 px target
  (`MODAL_FOOTER`, `modal-surface.ts`); from `md` it is the dialog's outline button. A new dialog
  marks its way out `data-dismiss=""`.
- **A long name in a window's button takes a second line, on a laptop as on a phone** (owner, 27 Dec 2026), instead of
  pushing the button out of the window's side: `commit-lines` (globals.css, in `MODAL_FOOTER`) does it for every window. Only
  the button that commits breaks its words, never the way out or a quiet button beside it. On two lines the corners stay calm
  (`rounded-button-lines`, half of one line's height) and the way out stands in the middle. A row whose words fit looks as it
  always did: the hidden waiting words ("Closing …") keep their width, but never make the button taller. While it works,
  the waiting words lie over the button as it was, on one line that ends with … where there is no room, so the window never
  jumps. A button whose words must be read whole says `data-one-line` (an upload's per cent).
- A destructive confirmation's dismiss says what it keeps: `ConfirmDialog` and `ReasonDialog`
  default to "Keep it" when `destructive` ("Close" when there is nothing to commit).
- The row ⋯ bottom sheet on a phone uses 44 px rows in More's list-item style (12 px in, a 12 px
  gap to a 20 px icon, the card's rounded tint), under a title line over a hairline: every row ⋯
  passes `title` (the record's name) to `DropdownMenuContent`.

### Sample fidelity (SCOPE §6, owner 22 Oct)
The tokens in `globals.css` are the approved samples' own values: the `.mx` / `.mx.light` blocks of
`docs/design/v18-major-changes-sample.html` (the calendar sample uses the same block), with the
project-page sample's sheet shadow. `status-badge.test.ts` ("sample fidelity") pins them. Where a
sample value fails AA in the app's real compositions, the nearest passing value is kept and
flagged here:

| Flag | Sample | Kept | Why |
|---|---|---|---|
| Light green chip ink (`success`) | `#15803D` | `#157E3C` | `#15803D` on the green tint `#E6F4EA` is 4.42:1; `#157E3C` is 4.53:1. The Forest approve button stays `#15803D` (white on it is 5.0:1). |
| Light count red (`brand`) | `#D92D34` | `#C42126` | white on `#D92D34` passes (4.8:1), but `brand` is also a chip ink and reads 4.20:1 on its tint `#FDECEC`; `#C42126` reads 5.1:1. |
| Dark count red (`brand`) | `#E5484D` with white numerals | `#F2686D` with near-black numerals | white on `#E5484D` is 3.91:1, and as a chip ink it reads 4.13:1 on `#3A1517`. |
| Placeholders | `faint` (`#8B8B93` / `#6B6B73`) | `muted-foreground` | placeholder text is text: `faint` is 3.4–3.5:1. `faint` is used for the row's › only. |
| Chat: others' bubbles on the laptop panel, light (V5b E) | `--s3` (`#FFFFFF`) on the panel's `--s1` (`#FFFFFF`) | `muted` (`#EEEDE8`) from `md` | white on white has no edge; the phone's feed is the page (`background`), where `surface-3` shows, so the phone keeps the sample's value; dark keeps `surface-3` everywhere. |
| Chat: the group's time (V5b E) | `faint` | `muted-foreground` | text, as for placeholders. |
| Chat: Send on a laptop (V5b E) | solid `--primary` | solid only when the screen holds no next-step solid; else the neutral outline | one solid commit per layer (colour rule): the header's next step is already solid. The phone's Chat view is its own layer, so Send is solid there. |
| Chat: the first bubble's top corner (V5b E) | the sample's CSS rounds it (16 px), but its name line defeats `:first-child` for others' groups | rounded on both sides | the sample's evident intent; joined corners are 6 px. |

The mocks' type sizes (13 px body, 12.5 px meta, 11.5 px chips) are the sample drawn at a reduced
scale inside a frame; the app keeps the approved scale of FINAL 3 (12/14/16/18/20/24).

### The V5b shared foundations (where they live)
| Pattern | Use |
|---|---|
| Light depth (major change 4) | tokens in `globals.css`; a grouped list or card is `bg-card shadow-raised` + hairline (`ListRows`, `Card`); a list inside a sheet or dialog stays flat |
| The one row (FINAL 5) | `ListRow` / `ListRows` / `ListRowsSkeleton`, `ChatCount` (`core/ui/composites/list-row.tsx`); `whole`: its words wrap though it opens (the truncation rule) |
| A calm list inside one record (v5.5; owner, 22 Dec 2026: "a minimal app") | `QuietRow` / `WorkingRow` (`core/ui/composites/quiet-row.tsx`) and, in the panel behind it, `DetailRow` (`detail-row.tsx`, which loads with the panel), first on a task's Uploads. **A line is a mark, a name, and a quiet word only while something is still to come**; the whole line opens the rest (›), or ends in ↗ for what opens elsewhere, a target of its own. Whoever works on it gets two lines and what can be done (✕, Try again). Five names, then "n more" (six when that is all there are). Red only where the viewer has to act, amber where only they can help. Everything left out is one tap in, a `DetailRow` in the panel (`ReviewSheet`). A list of records keeps `ListRow` |
| Today's one-fact row (the calm Today, owner 22 Dec 2026) | `CompactLine` (`core/ui/composites/compact-line.tsx`): a photo or a quiet `RowMark`, a name, **one fact**, then "Waiting 1 day" from a day, and at most one outlined button. One line where there is room and two where there is not (a container query on the row, never the viewport); a long name ends in “…” after one line there and after two on a phone, a task's long fact after two (whole one tap in); a person's fact ends in its day, so it takes the lines it needs and is never cut ("½ comp (morning) + ½ leave · Fri 1 Jan"); what the person wrote stands under it, quiet and whole (`note`); at very large text nothing is cut. The Owner's approvals, the Owner's own tasks and Attention (`FactRow`) use it, and since the calm Tasks the Owner's Needs you on Tasks; `ApprovalRowSkeletons` and `FactRowsSkeleton` trace it. A row says a name and the fact that decides it; the rest is one tap in |
| A group on the Owner's Approvals (the calm Approvals, owner 22 Dec 2026) | `ApprovalGroup` with `layout="list"`: `ApprovalListHeading` ("Attendance · 14" and a quiet "Approve all…"), then the one-fact rows; from five rows the oldest three and "Show all n" in place (its button hands its focus to the fourth row; the group then stays open while MaxOff does). Only the tab opens it folded: an alert, a report and Today's "+n more" link to `APPROVALS_IN_FULL`. A row that is only decided in its panel has no button and ends in ›. `ApprovalListSkeleton` traces it; the numbers are in `row-metrics.ts` (`APPROVAL_LIST*`, `APPROVAL_SHOW_ALL`). `layout="rows"` is Today, `layout="group"` an Admin's |
| The Owner's Approvals' columns (22 Dec 2026) | `ApprovalColumns` (`app/…/approvals/columns.tsx`): people beside money and work, `3fr 2fr` from a 56rem content width, as `DayColumns`; a side alone stands in the left column |
| Tasks by day (the calm Tasks, owner 22 Dec 2026) | `AgendaDay` / `AgendaTask` (`modules/dashboards/components/day-blocks.tsx`): a day's name, then a line a task, **when, then the name**, as This week on the Owner's Today. One word at the end only for Urgent or High, the comment bubble only with new comments; its state, quietly ("Waiting for check"), only on a task handed in whose day has gone by. `AgendaSkeleton` traces it |
| A leave request still waiting (owner, 22 Dec 2026, every screen) | `LeaveWaiting` (`modules/calendar`): the amber hourglass beside the first name; the words only on hover, for a screen reader and on the request itself. The Owner's and Admins' laptop month draws the same in its amber bar (`WaitingWords`, `month-grid.tsx`). Words stay where someone reads one request: New task's people list, a Crew member's own calendar. It is in `core/ui/composites/leave-waiting.tsx` since the calm People pages, for People and Everyone today |
| A day as lines (the calm Calendar, owner 22 Dec 2026) | `DayLines` (`modules/calendar/components/day-lines.tsx`): **when, the type's dot, what, who**, a client and a place quietly under the title, then what is due ("Due 6 pm"). By the list's own width: columns from 38 rem (as wide as the longest time, so titles start in one line), else the title on the full width with the time and the people under it. `CrewLists` beside or under it: Booked · On leave · Free, plain lines, each only with someone in it. The Week (`WeekTable`) says the same lines in its What's on, a booking no event there says as a quiet line ("booked by Vikram"), names whole everywhere. Since the calm People pages the month's pop-up and the phone's day sheet are the same lines (`CalmDay` with `popup`), 32 rem wide at most (on a laptop the month's day window is `DaySoft` instead, §9); `CrewLists` then says how many are booked ("Booked · 3") |
| The Owner's list row (the calm Clients, owner 23 Dec 2026) | `FactRow` (`core/ui/composites/fact-row.tsx`): `CompactLine`'s name and one fact with ›, by an address or `onOpen` over the page; `trailing` (a short bar) stands before the ›, `note` says a state quietly beside the name ("· Draft"). `MoreRow` ("All 9 open") and `FoldedRows` (a plain `<details>`: "1 done", "2 finished") end a list; `FactRowsSkeleton` traces it |
| An Admin's working row (the calm Clients, owner 23 Dec 2026) | `WorkRow` (`core/ui/composites/work-row.tsx`): the name, never cut; a quiet line under it (when · where); what is wrong as a dot and words; a short bar; **one button** and ›. The whole row opens, the button is a target of its own above it. By the row's own width (26 rem): narrower, what is wrong goes under the name and the bar's figures join the quiet line. `WorkRowsSkeleton` traces it. A button inside a row is `ROW_BUTTON` (`row-metrics.ts`): 44 px on a phone, 28 from `md` |
| A block that is one line (the calm Clients, owner 23 Dec 2026) | `PanelRow` (`core/ui/composites/panel-row.tsx`): its name, its one fact and ›; the rest opens over the page (`ReviewSheet`). A project's Details and Billing, a client's month. `anchor` opens it from an address (`#project-billing`) |
| How far a deliverable is (the calm Clients, owner 23 Dec 2026) | `GroupBar` (`modules/client-work`): one bar cut where a stage group ends, then "4/15" in a column of its own; a project's and the lists' `StageProgress` is the same without the cuts. The project's page has the ring small beside the name (`ProgressRing`, its figure inside) |
| A list's orders (the calm Clients, owner's rule 23 Dec 2026: what a column heading could sort by is kept) | `OrderWords` (`core/ui/composites/order-words.tsx`): quiet words above a laptop's list, the one in use bright with its arrow; a second tap turns it round. A phone keeps the list's own order. A view control: no history (§14.2 d) |
| One part of a page that could not be read | `ReadAgain` (`core/ui/composites/read-again.tsx`): that part says it couldn't load, with Try again; the rest of the page stays. Never the page's error screen for one failed read |
| A calm list (Attendance, Claims, Alerts, a person's pages; owner 23 Dec 2026) | `PlainGroup` / `PlainRow` / `FoldRow` / `WaitingSign` (`core/ui/composites/plain-list.tsx`): a group's name (a sum quietly after it, the tab's one button beside the first), its card, rows of 48 px on a laptop and 56 px on a phone (a day 48 px on both) that end in › and open a panel (`ReviewSheet`), which holds the rest and every action, so **no row has a button**. By the list's own width: shared columns from 38 rem (a subgrid), lines under each other below. Several groups stand in one `PlainGroups`, so their columns are the same. From that width the list names its columns, once, over the first card's rows (`names`). A decided standing keeps its colour as a `StatusDot`. Nothing on a row is cut: a long text wraps. `FoldRow` is the card's last line for what is seldom wanted ("2 withdrawn"); unfolding is a view, no history. `PlainGroupSkeleton` / `PlainRowsSkeleton` trace them. An alert of the Owner's or an Admin's (`AlertLines`) has the same heights: the title, then its detail beside it where both fit, else under it |
| People by where they are (Everyone today; owner 23 Dec 2026) | `PeopleBoard` (`modules/attendance/components/people-board.tsx`): `PlainGroup`s in a fixed order, only those with someone in them, a row the photo, the first name, one fact, and an amber dot only for what is out of the ordinary. `PeopleBoardSkeleton` traces it |
| A person's card (owner 23 Dec 2026) | `PersonFacts` inside `EditableRecord`'s `summary`: the photo at 64 px and each fact once, a cell each, with Edit in the card; the facts stay while the form is open under them. "Not added" in the quiet colour for what is missing |
| An order without a column (owner 23 Dec 2026) | `DataTable`'s `sortOnly`: the words beside the first column's name ("Name · Status · Joined") put the list in that order; a phone has no order, as before |
| The now line (Crew's hour timelines) | `timeline.tsx`: behind the words of the booking it crosses, never over them: the booking rises above the line, and each line of words has its own ground (the type's tint on `--timeline-ground`, the page's colour unless a sheet says its own) |
| The detail header (FINAL 6) | `DetailHeader` / `PageHeader`'s `status`, `history`, `primary` (`page-header.tsx`) |
| The top bar's bell (change 9) | `TopBar` + `NavBadgeMark` place `topbar` |
| Dates and times (change 6) | `DateInput` / `TimeInput` / `DateTimeInput` (`core/ui/primitives/date-time-input.tsx`), labels from `core/time/field.ts` |
| An empty section (FINAL 1, 7) | `EmptyRow` (`empty-state.tsx`); a whole empty list keeps `EmptyState`, with its one action inside it (`action`) and no heading row above it (Expenses' Add expense, Extra work's Add note; V5b C). One exception: the Crew's "This week" keeps its heading beside the list on a laptop, over "Nothing else this week." (22 Dec 2026), so the column its loading picture drew is not left empty |
| Rows whose file did not load (22 Dec 2026) | `keepsThePage` / `LostRows` (`today/lost-rows.tsx`): in the rows' own place, one `ErrorText` line that names what is missing ("Couldn't load 2 leave requests.") and one neutral Try again; the rest of the page stays |
| Today / My Day's columns (change 1) | `DayColumns` + `ThisWeek` (`modules/dashboards`, `day-blocks.tsx`): a container query, two columns from a 56rem (896 px) content width, "This week" `minmax(260px, 30%)`; `laptopOnly` hides it below `md` (My tasks); `besideOnly` shows it only as a column (an empty week's one line); `PhoneDateLine` for the phone's date. Every line of the week is one component (`WhenAndName`): when in a 68 px column, then the name; the Crew's adds where and for whom under it and cuts nothing. The words are made in `weekBlocks`, never in the row |
| A page's primary in the header (FINAL 6, PP-crew-8) | `DetailHeader`'s `primary`; with `primaryOwnBar` the same element is the phone's sticky bar (`StickyActions`), so its dialogs mount once |
| A stepped form (change 2) | New project: each later step a `useOverlayHistory` layer over the one before, Back via `closeOverlaysThen`; one primary a step (Next, then the commit) |
| Waiting words (FINAL 4) | from a day a dot plus the word (amber, red from three), never colour alone (`ApprovalGroup`, `ApprovalPersonRow`) |
| A calendar item (change 5) | `TypeDot` + `typeTint` (`modules/calendar/components/calendar-chip.tsx`); secondary words on a tint are `text-foreground/80`, never muted (PP-light-3) |
| Light tint contrast (PP-light-3) | `core/ui/theme/tint-contrast.ts`: a tint composited over its surface, checked at 4.5:1 (`tint-contrast.test.ts`, `type-tint-contrast.test.ts`) |
| An alert's row (PP-alerts-2; the design gate, 23 Oct) | unread `bg-row-unread`, read `bg-row-read`: unread one shade lighter, never dimmer (light: unread the white card `#FFFFFF`, read `#F9F8F5` one warm step under it; dark: read the card `#131315`, unread `surface-2` `#1A1A1D`); text AA on both |
| A person's photo (pull-in sample, V5b-D) | `PersonAvatar` / `AvatarStack` (`core/ui/composites/person-avatar.tsx`): 20 list rows, 28 chat and Alerts, 40 People and headers, 64 a person's page and Me; initials on `--avatar-1…4` (stable per member id, `core/lib/avatar.ts`); the ring and sizes in `globals.css`; lists load the 96 px thumbnail (`fileUrl(id, "thumb")`); never in calendar month boxes or long tables |
| No access (FINAL 7, V5b-D) | `/forbidden?for=<keys>`; `blockedLine` (`core/permissions/blocked.ts`) names the area and who it is for from the permission table |

## 2. Type: six steps, nothing under 12 px
Tailwind's own names, so a class says its step. Nothing else: no `text-[…]` sizes, no `text-3xl`
or above (lint).

| Step | Class | Size / line | Used for |
|---|---|---|---|
| Caption | `text-xs` | 12 / 16 px | meta lines, chips, timestamps, counts, helper text |
| UI | `text-sm` | 14 / 20 px | the laptop's body: rows, buttons, labels, menus |
| Body | `text-base` | 16 / 24 px | the phone's body, every input (iOS zooms below 16 px) |
| Section | `text-lg` | 18 / 28 px | a card's or a section's title |
| Title | `text-xl` | 20 / 28 px | a page title |
| Display | `text-2xl` | 24 / 32 px | one large figure ("68%", a count tile) |

- **One exception under 12 px:** `text-count` (11 / 11 px, semibold) is the bell's count pill and
  nothing else (owner, #89 comment 6338991185: a 16 px pill, so one digit makes a circle). Every
  other count (bottom bar, sidebar, sheet) stays `text-xs`.

- **Weights:** 400 for text, 500 for labels and buttons, 600 for titles and the one figure. No
  700+ in the app (the logo is the brand, not type).
- **Numbers** are tabular everywhere (`tabular-nums` on `body`): counts, dates, times, amounts.
- **Long names** follow the truncation rule (§Decisions): one line with an ellipsis only where a
  tap opens the full text; wrapped in full where nothing opens further; never centred inside a
  chip.

## 3. Surfaces and elevation: four steps, one shadow each
Depth comes from the surface step first and a hairline second; the shadow only confirms it. In
dark, a higher step is a lighter graphite, because shadows barely read on black.

| Step | Surface token | Light | Dark | Shadow token | Used for |
|---|---|---|---|---|---|
| 0 Page | `surface-0` (= `background`) | `#F6F5F2` (warm cream; V5b) | `#0B0B0C` | none | the page |
| 1 Raised | `surface-1` (= `card`) | `#FFFFFF` | `#131315` | `shadow-raised` (= `shadow-sm`, `shadow`) | cards and grouped lists (`bg-card shadow-raised` + hairline) |
| 2 Floating | `surface-2` | `#FFFFFF` | `#1A1A1D` | `shadow-floating` (= `shadow-md`) | menus, popovers, tooltips, toasts, a floating sticky bar |
| 3 Modal | `surface-3` | `#FFFFFF` | `#222226` | `shadow-modal` (= `shadow-lg`, `shadow-xl`) | dialogs and sheets |

- `popover` is step 2 (`#FFFFFF` / `#1A1A1D`), the sample's sheet surface.
- **The sidebar** (`sidebar`, `#EFEEE9` / `#0F0F11`) is chrome, a second neutral one step off the
  page: warmer and darker in light, cooler in dark, under the cards (V5b, FINAL 2); its active item
  `sidebar-accent` is the sample's `s3` (`#FFFFFF` / `#222226`).
- `muted` / `secondary` / `accent` (`#EEEDE8` / `#1F1F23`) are quiet fills (hover rows, active
  nav), not elevation. `border` / `input` (`#E3E2DD` / `#25252A`) are hairlines (about 1.3:1 on a
  card). The raised shadow is the approved sample's: light `0 1px 2px` + `0 4px 14px` at 6%; dark a 3% white top edge + `0 6px 18px` at 35% black. The modal shadow is the project-page sample's sheet shadow.
- **No pure white page** anywhere (V5b major change 4): white is a card or an overlay, never the
  page. `status-badge.test.ts` holds the three layers apart and their text at AA.
- Text: `foreground` (`#18181B` / `#EDEDEE`) and `muted-foreground` (`#62626A` / `#9D9DA5`,
  ≥ 4.5:1 on the page, every surface, the quiet fills and the sidebar). `faint` (`#8B8B93` /
  `#6B6B73`) is for decorative marks only (a row's ›), a 3:1 graphic, never text.
- No other shadows: no `shadow-xs`, `shadow-2xl`, `shadow-inner`, no `shadow-[…]` (lint).

## 4. Colour: red is urgent or destructive only (ADR-0015)
**One meaning per colour, the same on every screen.**

| Tone | Token | Light | Dark | Means |
|---|---|---|---|---|
| Red | `danger` (chips and red text; `brand` `#C42126` / `#F2686D` for counts; `destructive`) | `#B42318` on `#FDECEC` | `#FF8A8F` on `#3A1517` | act now, a limit passed (overdue, rejected, absent, escalated, not noted past its reminder), **cancelled** (final; owner correction 2026-10-21, reversing C5), and destructive or final actions |
| Amber | `attention` | `#8F5400` on `#FDF3E2` | `#F5B55A` on `#33240E` | soon or at risk: due today, waiting 1–3 days, a late start, something waiting for the Owner |
| Blue | `info` | `#2952CC` on `#E9EFFD` | `#8FB0FF` on `#18203A` | in progress, new, unread: work in motion only |
| Green | `success` | `#157E3C` on `#E6F4EA` (flagged, see §Decisions) | `#5FD497` on `#10291C` | done, approved, present, active |
| Grey | `neutral` | `#62626A` on `#EFEFEF` | `#9D9DA5` on `#232327` | nothing to do: zero, closed, archived, past, plain labels |
| Holiday green | `holiday` | `#15803D` | `#4ADE80` | a holiday on the calendar (decision 25), never a status |
| Neutral, striped | `leave` (+ `leave-soft`, `leave-stripe`, utility `leave-stripes`) | `#62626A` on `#F8F8F9`, stripes `#DFDFE1` (PP-light-2: stronger stripes, 1.25:1 on the bar, with the text still 4.5:1 on a stripe; the sample's `#EFEFEF` stripes on a clear bar were too faint for PP-light-2) | `#9D9DA5` on `#27272A`, stripes `#232327` | leave on the calendar: the month's bar ("Asha · On leave", the palm icon) and the day's chips, a soft neutral bar with faint diagonal stripes, apart from every task type's colour (PP-calendar-3, 10), never a status |
| Today tint | `today` | `#F3F3F3` | `#222226` (= `surface-3`) | today's whole box on the calendar, under the red circle on its date: a neutral tint (light: one grey step under the white boxes; dark: one surface step up), never a red wash, never an outline (the selection's outline skips today, the design gate of 23 Oct) and never the weekly off's `muted` tint (PP-calendar-15, replacing PP-calendar-12's faint red); normal, grey and holiday text on it keeps 4.5:1, never a status |
| Logo | `logo` | `#C42126` | `#C42126` | the logo tile only (a fixed brand asset) |

- Each tone has a `*-soft` background (the samples' chip tints) whose text reads at ≥ 4.5:1, and
  the ink reads at ≥ 4.5:1 on the page and the card too; `status-badge.test.ts` reads `globals.css` and fails below that.
- **Status → colour is one map:** `STATUS_TONES` and `attendanceStatus` in
  `src/core/lib/status-tones.ts` (B13). A screen asks for a tone from a status (`statusTone`), a
  domain function or `StatusBadge` / `StatusDot`; it never types a colour of its own.
- **How colour shows:** a dot, coloured text or a thin row edge, never a filled red block.
  **Colour is never alone**: always a word or an icon ("Overdue · 2 days"). Counts take the colour
  of their worst item; zero is always grey. The most urgent rows sort first.
- **Raw colours are not allowed** in screens: no hex, `rgb()`, `hsl()`, `oklch()`, no Tailwind
  palette colours (`bg-red-500`, `text-white`), no `bg-[#…]` (lint). A new colour is a token here
  first.

- **The calendar's marks (V5b, PP-calendar-1..8, owner 2026-10-21):** today is a filled solid red (`destructive-solid`, white digit 5.85:1 in both themes; the gate follow-up, 23 Oct)
  red circle on its date number and its whole box the neutral `bg-today` tint, never outlined (PP-calendar-15; the design
  gate, 23 Oct), any other selected day the outlined box; the phone's full month is the live v1.7.1 seven-column
  month (the owner's correction, 23 Oct: the two-column `PhoneMonth` is gone); the weekly off's date number is `muted-foreground` and its box tinted
  `bg-muted/50` (blue means in progress); weekdays read "Mon Tue …" on a laptop, single letters on a phone. One chip look for the month and the day's
  dialog (`calendar-chip`): an event in its type's colour (tint and left edge), the title before
  the time; what is due by name in `attention` (amber) or `danger` (red, overdue) with its clock or
  alert icon and the type's colour on its edge; leave in `leave` with the palm icon; done dimmed
  with a small ✓, never struck through. **Exception (owner, 24 Oct):** the phone's full month, where a day box has no room for the ✓, strikes a done item through and dims it, as v1.7.1 did; the laptop keeps the dimmed ✓.
- **Tasks vs client work (the approved calendar sample, SCOPE §6, owner 2026-10-22):** a task is a
  filled soft chip, its type's colour as the tint and a small leading dot (`TypeDot`), no side
  stripe; client work is an outlined chip (`border-border`, no fill) with the box icon and the
  client first, "Shetty · Reel 1", outlined and written in `danger` when late. A month box's order
  is fixed: timed tasks, due tasks, client work, then "+N more" (`allStrips`). Every chip is one
  line at a fixed height ending in "…"; the day's popup or sheet shows the full text. The Owner's
  and Admins' **All · Tasks · Client work** switch (`calendar-show`, a segmented control beside
  Filters, a full-width row under the phone's header) is view state remembered per device
  (`localStorage`, read after mount), never the address; leave, holidays and the weekly off always
  show. On Tasks or Client work the button is outlined red (a view that hides work, ADR-0015
  amendment 2026-10-23), as is Filters with real filters on. Their day popup is "Tasks · n", then "Client work · n" grouped by client, then who is away,
  then "Open day" and "+ New task on ‹day›". Crew's calendar is unchanged. **Today** is dimmed
  (`aria-disabled`, out of the tab order) while the shown day, week or month holds today. The
  Day and Week hour rail reads "10 am", "12 pm" (`formatHour`, `core/time`).

### The action colour rule (option A, with the approved colour plan of 2026-10-21)
**The colour plan (owner-approved 2026-10-21, "colour plan approved with forest"; ADR-0015
amendment):** four looks for buttons, five tones for status chips, one meaning each.

| Variant | Colour | Use |
|---|---|---|
| `danger` (solid) | red `#C42126`, white text | final / irreversible: Close deliverable, Cancel project / task, Reject (leave, attendance, expense, suggestion), Revoke comp leave, Cancel approved leave, Deactivate, Withdraw invite, Remove device, Discard changes, Delete |
| `approve` (solid) | **Forest green `#15803D`**, white text, the same in both themes (5.0:1) | positive final decisions: Approve, Approve all, Mark done, Grant comp leave |
| `primary` (solid) | neutral (ink on light, light on dark) | everyday commits: Save, Create, Send, Start day |
| `secondary` (outline) | quiet | second choices: Review, Edit, Correct, Request changes, Send back, Keep it / a dialog's dismiss |

| Chip tone | Statuses |
|---|---|
| red | Overdue / Late, Cancelled, Rejected, Absent |
| amber | Proposed, Waiting for you, Due soon, Nearly done |
| blue | In progress, Open, Planned, Noted |
| green | Done, Approved, Present, Active |
| grey | Draft, Archived, Withdrawn, Replaced, Not started |

Chips are a soft background with strong text, per theme (the tokens above). `STATUS_TONES`
holds the map; `status-badge.test.ts` checks the table and the contrast in both themes, and
`final-actions.test.ts` checks every confirmation's commit by its label (final → `danger`,
Approve / Mark done / Grant → `approve`, a red "Cancel …" never dismissed by a bare "Cancel").

| Variant | Look | Used for |
|---|---|---|
| `primary` | **neutral solid** (`primary`: `#18181B` with `#FAFAF9` text; inverted in dark) | **the everyday commit**: Save, Send, Create, Start day. Disabled is muted, never faded |
| `approve` | **Forest green solid** (`approve`: `#15803D` with white text, both themes) | **a positive final decision**: Approve, Approve all, Mark done, Grant comp leave. `ConfirmDialog` / `ReasonDialog` take `approve`; a trigger that only opens the commit's layer (Approve all, a task's Mark done, the bulk bar's Mark N done, Grant comp leave) passes `opens` |
| `danger` | **solid red** (`destructive-solid`: `#C42126` with white text, both themes) | **the commit of a destructive action**, named for it: "Discard changes", "Remove Diwali", "Withdraw request", "Reject claim", "Deactivate Ravi". Only inside its confirmation |
| `destructive` | red outline and red text | a destructive action **before** its confirmation (Deactivate, Cancel leave, Withdraw, Reject…, Close, Cancel task) |
| `secondary` | neutral outline (`control-border`, ≥ 3:1) | second choices: Keep it, Keep editing, Review, Edit, Correct, Request changes, Send back, the pager |
| `ghost` | no fill | icon and utility buttons |
| `strong` | neutral solid | a trigger that opens a form or a confirmation where the commit happens (a FAB, New task, Add person) |

- **One solid button per layer.** A layer is the screen, each dialog, each sheet and each floating
  sticky bar. At most one `primary`, `approve` or `danger` commit per layer, and never beside a
  solid trigger (`strong`, or an `approve` marked `opens`). An Admin's Approvals: the group's "Approve
  all" is the green trigger, its rows' Approve quiet outlines. The Owner's (22 Dec 2026) has no solid
  button at all: "Approve all…" is `ghost`, a row's Approve an outline, and the one solid Approve is in
  the panel.
- **Dismiss buttons say what they keep** ("Keep it", "Keep project", "Keep task"), never a bare
  "Cancel" beside a red "Cancel …".
- **The Add pattern for Settings lists (C4, decided in V2).** Every list on a Settings screen
  (Job titles, Expenses' categories, Holidays, Task types, Stage presets, Custom fields' groups,
  the three template groups) adds the same way: **"Add ‹thing›"**, a `secondary` outline button
  with a plus that names the thing ("Add job title", "Add holiday", "Add project template"), at the
  right end of the **list's heading row** (`ListHeading` + `ListAddButton`, `core/ui/composites/
  list-rows.tsx`), one per list or group. It opens the add dialog (a bottom sheet on a phone),
  whose commit is the `primary` "Add ‹thing›". Never a solid Add, never a floating Add on a Settings
  screen, never an inline add form; an empty list's empty state names the same button and adds no
  second one. Outside Settings a screen's main creation stays the page action (`strong`, the FAB
  on a phone: New task, Add person, New project).
- **Settings rows** (`ListRowActions` in a `SETTINGS_ROW`, C3/P2; the calm rows, owner 23 Dec 2026): **a tap
  anywhere on the row opens its form** (Edit or Rename), at every width, only for whoever may change it. From
  `md` up, grey icon buttons (Move up / Move down when the list has an order, Edit or Rename, Archive), **in view
  on the row under the pointer or the keyboard**; every other row shows a quiet ⋯ in their place, a sign and not a
  button. That is for a laptop only (the `pointing` variant, `globals.css`: a fine pointer that hovers, with a
  touchscreen or without). **With a touchscreen** (`touch-laptop`; owner 24 Dec 2026, "B, as approved") the ⋯ is a 44 px
  button for a finger that opens the phone's sheet, and a finger's tap never shows or presses an icon out of view
  (`useFingerMark`). On a tablet the icons stay on every row, so nothing is hover-only. The keyboard has the row once (the pencil is the pointer's twin). On a phone one 44 px ⋯ opens a bottom
  sheet with the same actions as full-width rows (Move up / Move down keep it open). **The Owner's
  Delete** (templates and stage presets, V5a 6b, owner 2026-10-22) is last: permanent, so red before
  its confirmation too (`destructive`: a red outline bin on a laptop, a red outline "Delete" row in
  the sheet); its confirmation (`TemplateDeleteDialog`) says exactly what happens and commits with
  the red `danger` "Delete ‹name›", way out "Keep it". Admins and Crew never see it. **Delete of what was never used** (task types, job titles, expense categories, custom fields; a draft client's and a contact's ⋯, V5a 6c) uses the same red Delete; its confirmation (`UnusedDeleteDialog`) asks first and, for anything in use, shows only the plain reason "In use — archive it instead." and "Close", with no commit (`ConfirmDialog` `confirmHidden`).
- **Confirmations name the action** ("Deactivate Ravi", "Approve 3", "Discard changes"), never
  "OK", "Yes" or "Confirm". `ConfirmDialog` and `ReasonDialog` take `destructive` for a destructive
  act: their commit is then `danger`, otherwise `primary`.
- **Final actions are red** (owner correction 2026-10-21): Close deliverable, Cancel project / task,
  Reject, Revoke, Cancel approved leave, Deactivate, Withdraw (an invite, a claim, a request), Remove
  (a device, a holiday, a stage), Discard and Delete commit with the red `danger`
  (`destructive`). A unit test (`final-actions.test.ts`) sweeps every `ConfirmDialog` /
  `ReasonDialog` call site by its commit label, so none can silently be neutral.
- **Archive is not destructive** (owner, 2026-10-16: "archive never red"): it can be restored, so
  its question commits with `primary` (the same test keeps it so).
- **Archive and Remove are grey everywhere** (C3): a `ghost` icon in a row, a `secondary` button
  in a sheet or a footer ("Remove photo", a device's Remove), a plain menu item ("Remove stage").
  The red appears only in the confirmation step, on the named `danger` commit ("Remove Diwali",
  "Remove Chrome on Android"); a remove with no confirmation (a stage in an unsaved form) is never
  red.
- **Red elsewhere, only where it means "act now":** error text, always with an icon (`ErrorText`);
  the navigation count badges; the Owner's Today problem facts ("2 absent" on the Attendance line) and a risk
  row's "2 days late", each with a dot and words; an approval waiting three days or more;
  **a view that hides work** (ADR-0015 amendment 2026-10-23, v1.9 W9): the calendar's `All ▾` on
  Tasks or Client work and its Filters with real filters on ("Filters · 2"; the phone's icon "·2")
  take a thin red outline (`border-destructive`), the text neutral, never filled; All and no
  filters stay neutral. Red is never decorative, never a selected state (a view that hides work
  is the one exception, and only where ADR-0015 lists it), never the focus ring.
- **Neutral, always:** the focus ring (`ring` = `foreground`, 2 px with an offset), caret,
  `accent-color` and `::selection`, selected tabs, the active nav item, a selected radio or
  checkbox (`strong`), a ticked stage.
- **An unticked checkbox** draws its edge in `control-border` (≥ 3:1 against the card, WCAG 1.4.11),
  never the faint `input` line (owner's v5.0 walk, 18 Dec 2026).
- **Enforcement:** the lint rule `BUTTON_COLOUR_SELECTORS` (no colour classes on a button outside
  `core/ui/primitives`), the lint rule `maxoff/design-tokens` (§8), and the e2e fixture
  (`e2e/fixtures.ts`, every spec) that fails a test whose layer ever shows two solid commits or a
  commit beside a `strong`.

### Progress (P4)
- **One bar:** `ProgressBar` (`core/ui/progress/segmented-meter.tsx`), a 6 px continuous track:
  done in `success`, the next step in `success` at 35%, the rest `neutral-soft`, whatever the
  number of steps (a row of dots or segments is never drawn for a list). Its numbers and words
  sit beside it ("2/3", "68%"); it is decorative (`label={null}`) where they already say it.
- **The ring** stays the cycle's figure on its project page (segments up to 48 steps).
- Never red: lateness is said by the row's words and its dot (§4), not by the bar.

## 5. Radii: four
| Token | Class | Value | Used for |
|---|---|---|---|
| `radius-control` | `rounded-control` (= `rounded-sm`, `rounded-md`) | 6 px | buttons, inputs, selects, small chips' squares, menu items |
| `radius-card` | `rounded-card` (= `rounded-lg`, `rounded`) | 10 px | cards, list groups, banners |
| `radius-segment` | `rounded-segment` | the bar's corner less the gap (6 px in 10, gap 4; Soft: 20 in 24) | every button in a switch, so it turns round one centre with the bar behind it (owner, 25 Dec 2026). A bar with another corner or gap says so in `--segment-bar`, `--segment-gap` |
| `radius-button-lines` | `rounded-button-lines` | half of one line's height, never more than a button's own corner | a button that may take two lines (`MODAL_FOOTER`) |
| `radius-sheet` | `rounded-sheet` (= `rounded-xl`) | 14 px (the sample's sheet) | dialogs, sheets, large panels |
| full | `rounded-full` | round | chips, pills, dots, avatars |

Chat only (V5b E, the approved chat sample): `rounded-bubble` (16 px, a message bubble; a group's joined corners are `rounded-control`) and `rounded-composer` (22 px, the message field).

No `rounded-xs`, `rounded-2xl` and above, no `rounded-[…]` (lint).

## 6. Spacing and layout
- A 4 px grid (Tailwind's spacing scale); hairline borders; **dashed borders mean "empty" only**.
- **The task page's two sides (its final layout, owner 22 Dec 2026, "Option B, but you can reduce the width of the right column"; v5.0's columns before it):** a container query on the content width, as Today's columns: **both sides from 50rem (800 px)**, so a 1280 laptop has them and 1100 with the sidebar open too. **The work** on the left takes what is left; **the right side** is 38 % of the content, at most 26.25rem (420 px) and at least 20rem: 392 at 1280, 420 from 1440. It is as tall as the screen and sticky exactly where it stands (`top: --app-top-bar-h + 1.5rem`, the page's own padding), so it never slips. From its top: the viewer's step (a lone button takes the row's right half, Approve's place) or one line on where the task stands with Remind; then **one card with Details | Chat, which take turns**, Chat first, ⤢ at its right end, the field to write in at its foot. The card is only as tall as what it holds in Details and before the first message, never a tall empty panel. Below 50rem, from `md` up (a smaller window, half a screen, a tablet), **one column in the phone's order**: the Work · Chat bar, the step's box at the top of the work (not a sticky bar), then Uploads, Brief, Stages, then People and About the task. Below `md`, the phone (the sticky bar). The wrappers are `contents` below 50rem and each block is placed by `order-*`; **everything is placed by CSS alone**, so the first paint is where it stays, and resizing only reflows.
- **Its loading outline uses the same query and is neutral on the right:** the step's place, the card's frame to the foot, its switch and the field to write in, with nothing between them (whether anyone has written is not known yet). **The work side draws only the first block's head** (the Uploads place's head and one line; owner's walk 18 Dec, B4): the task's type and stages are not known before the task is, so no button row and no stage rows are guessed; the page grows down from that block, a task that takes no files shows its Brief in its place, and nothing above it moves (traced for both kinds in `loading-screens.spec`).
- **Drawn for whoever reads it (the task page, owner 22 Dec 2026):** the same section is whole for whoever works from it and folds for whoever only checks it (the brief, the stages); a fact shows only when it has a value and only where it is needed (a shoot's place, the client for the Crew); nothing on screen says what a button beside it already says. Hiding never covers something to act on, or lateness.
- The phone's sticky action row is `z-auto` from `md` (a flex item keeps its z-index; walk B2: it drew over the views' bar).
- **A detail page in two columns (a client's Work and About, owner 17 and 23 Dec 2026):** from `lg`, the work on the left (all the width that is left) and the client's own column on the right (15 to 19 rem); About's two are equal; on a phone one column, in the same order for every role (`COLUMNS` in the page says it once). The skeleton uses the same grid and order (`clients/[id]/shape.ts`).
- **One header bar on a phone (L4):** the page's own title bar (`PageHeader`), 44 px, sticky at
  the top edge: the back chevron (on a top-level tab instead the small MaxOff mark, which goes home
  by replace, adding no history; owner 2026-10-21, V4), the title, the record's ⋯ and the
  bell. No brand bar above it (home is the bottom bar's first tab; Me is in the bar or More), and
  nothing slides away. The screen's main creation stays the FAB above the bottom bar. The laptop
  keeps its top bar (bell, theme, account) beside the sidebar.
- **⋯ menus are bottom sheets on a phone (L5):** every `DropdownMenu` below `md` is a full-width
  sheet at the bottom edge (surface step 3, `rounded-sheet` top corners, a grab handle, the scrim,
  the record's name as its title when the menu passes `title`, 44 px rows at 16 px, clear of the
  home indicator). From `md` up it is a floating menu (surface step 2). Pure CSS (`globals.css`), so
  the lazily loaded menus cost nothing more; back closes it first like any layer (§14.2 a).
  **They open as the finger lifts** (`openOnLift`, 24 Dec 2026), never as it goes down: the sheet comes up over the low part of the
  screen, and a press that opened it there also chose the line under the finger. Anything new that opens a layer from the bottom
  edge opens on the click too.
- **Tables scroll with the page (L2):** no inner scroll box; from `lg` the header row sticks under
  the top bar (`DataTable`). A phone shows cards instead of a table.
- **One page grid (L1, V3).** Every page's content takes the main column's full width (the shell's
  `main`, up to 80rem beside the sidebar): lists, boards, cards, a project's month bar, progress and
  Details all share the deliverables list's width, so no section stops short of another. A page
  never sets its own `max-w-*`. **Running text** (a description, a note, a paragraph of help) takes
  the `reading` utility (`globals.css`, at most 70 characters a line) inside that width. Dialogs and
  sheets keep their own sizes. V4's pages (Settings, People, Reports, Me, Alerts) adopt the same
  grid by dropping their `max-w-*` (done in V4; the guide's reading column stays).
- Laptop: compact rows (32 px controls). Phone: 16 px side gutters, 44 px targets, bottom sheets, a
  sticky primary action, cards instead of tables (ARCHITECTURE §14.1).
- **Bottom-bar labels (V3):** 12 px (`text-xs`, the scale's minimum), one line. Each of the five
  cells is a size container: when a cell is narrower than 3rem (system text at about 160% and above
  on a 375 px phone) its label leaves the picture and stays as the item's accessible name
  (`sr-only`, with its count's words), so the bar shows icons only rather than slivers of words; at
  130% the labels stay. Never two lines (the bar's height is fixed by the safe area and the FAB).

- **The project page (V3, the v1.8 sample and the long-stage-list fixes A–G).** Every section
  shares the full width (G). Beside the ring, **Needs you** (Owner and Admin only; Crew never see
  client work): a dot and a sentence per pill, late in `danger` ("Reel 1 is 1 day late"), nearly
  done in `attention` ("Interview 2: 1 stage left", "Reel 3: ready to mark done"), at most four and
  "+N more"; always drawn ("Nothing late or nearly done."), one line on a phone (the first pill and
  "+N more") so the page never moves. **Deliverable rows are collapsed by default (A):** name ·
  one continuous `ProgressBar` with "n/m" over every stage (C, never dots) · "Next: ‹stage›" on one
  line, cut with an ellipsis, the full name on hover (`title`) · planned date · action. The bar is
  the row's expand toggle, a view control (no history). **Opened (B, F):** each group under its
  heading and "n/m" (no heading for a single untitled group), a left-aligned checklist (tick box and
  name, two lines then an ellipsis) in three columns on a laptop, two on a tablet, one on a phone;
  ticked = filled `strong` box, **the next stage bold and outlined**, later ones muted; never a chip.
  For whoever edits the project, a long ungrouped list (9+ stages) adds "n stages: split them into
  groups?" with **Group stages** (D: the Admin picks each group's first stage and names it; never
  automatic), and two or more stages typed as numbered rounds add the tip to use "+ Another revision
  round" (E). **N5:** a row's action is "Next: ‹stage›" until every stage is ticked, then a neutral
  Mark done (Admin Today's Client work; the project page keeps Mark done in ⋯ until ready).
- **The project page matches the approved sample (owner 2026-10-21, V4; supersedes the rows above
  where they differ; the ring stays as built).** On a laptop the deliverables are a **table**: a
  header row (Deliverable · Progress by group · Next · Planned), then one row each: the name over
  "3 groups · 1 of 9 stages"; **one line per group** (its name, a segmented bar, a segment a stage,
  ticked green, and "n/m"; an untitled short list is one "Stages" line; the single continuous bar
  only for one long ungrouped list, fix C); the next stage as a **chip** in its own column, or, once
  every stage is ticked, **Mark done** there (the first ready row's in **Forest green**, the
  `approve` Button variant, token `--approve` #15803D, still one solid per layer; V5 extends it to
  Approve, Approve all and Grant comp leave); the planned date in its own column ("15 Oct · 1 day
  late" in red, "Not planned" muted); then ⋯ and ›. A phone keeps its cards with the same lines per
  group. **Needs you** beside the ring only when something is late or nearly done: nothing at all
  otherwise. **Details** is a full-width field grid (Repeats, Delivery date, Notes; then the
  project fields), a cell each, its small label over its value.
- **Long names (F) everywhere:** the truncation rule (§Decisions) replaces "two lines, then an
  ellipsis": one line and an ellipsis where a tap opens more, the full text where nothing does.

- **Toasts (P3):** bottom-centre on laptop and phone (a surface-2 card), never over the page
  header. On a phone they sit above the bottom nav, the home indicator and the offline/push bands,
  and above whatever is docked there: the FAB, a floating save bar (its measured height) and the
  Select bar (`--app-bulk-bar-h`); one variable, `--app-toast-bottom` in `globals.css`, places them.

- **Settings (V4).** **N3:** the Settings page is four groups (Company and working days, Lists and
  fields, Templates, Integrations), each a quiet heading over one bordered list; every row is the
  section's name over one line, on a phone and a laptop alike (two groups to a row from `lg`). **The line says
  what is set now** (owner 23 Dec 2026, in place of what the section holds), `text-attention` when somebody must act;
  it streams in after the names, in its own 20 px, so nothing moves. Help is the last group of the grid: beside
  the Owner's lists from `lg`, under an Admin's two groups, at the foot on a phone. **A long "all is well" list folds** (`FoldCard`, `core/ui/composites/fold-card.tsx`):
  a card of one line, its name and its count, opening in place (a view control, no history). **D6, one list pattern:** "Add ‹thing›" on the list's heading (C4); each row's
  actions are Edit · Archive (`ListRowActions`: grey icons from `md`, one ⋯ sheet on a phone), plus a
  labelled **Preview** at every width where there is something to look at (templates). **Archive**
  (V4 named it "Delete"; named Archive again with the archive box, owner 2026-10-21, PP-templates-2):
  the toast "‹name› archived" offers Undo for 6 s where unarchive exists, and **every list with Archive ends in a collapsed "Archived (n)"** (V5b-0 item 9, owner 2026-10-22; `ArchivedSection` / `ArchivedRow`, `list-rows.tsx`): hidden when nothing is archived, a native `<details>` (a view control, no history), each row the name muted with **Restore** (whoever may archive it) and the Owner's **Delete** (the list's own confirmation, which checks use first); records
  that carry it keep it; the row's icon stays grey, and the confirmation's named commit ("Archive
  ‹name›") is the neutral `primary` (archive is never red); a deliverable template still asks its
  reason (invariant 9). **The one Templates page (6b.6 owner note):** Stage presets →
  Deliverable templates → Project templates, a divider, then Task templates; one search across all
  four; one "Add …" per section. On a phone the four sections are a **segmented control** (a view
  control, no history; a muted track with the chosen segment raised; while a search is typed each
  segment shows its number of matches, so a hit is never hidden); `#presets` (the old Stage presets
  path redirects there by replace), `#deliverables`, `#projects`, `#tasks` pick a segment on
  arrival. **Thresholds (6b.6, P5):** first glance, then depth: each group (Working day, Tasks,
  Client work, Notifications; Approvals joins with 6b.5) is a bordered row with its name over a
  one-line summary of the saved values ("Not noted: remind every 2 h → Admin at 4 h → Owner at
  8 h"); a tap opens it in place (native `<details>`, a view control); a group with a refused field
  opens by itself; one Save stays in reach (the phone's bar, and sticky at the window's bottom on a
  laptop).
- **Short forms first (L9, V4):** New task asks the title, the people and the deadline; the rest sits
  under **More options** (a bordered native `<details>` row naming what it holds), with the same
  defaults; it opens by itself when needed (an event type, a refused field). New project gives each
  section one short line (the shared editors' extra hints off) and a real **Browse templates**
  button (secondary, with an icon), never text that looks like a link.
- **Words (W1–W4, V4):** "deliverables" wherever people read (never "items"); the bell's screen is
  **Alerts** and the profile is **Me** everywhere (on a laptop the avatar at the top right opens Me; Help is at the sidebar's foot, v3.4); a
  destructive question's way out names what is kept ("Keep project" beside "Cancel project"); a
  line is written for the person reading it (no "the Owner changes this" to the Owner).

- **Shared shapes are values** (22 Dec 2026). A button's and a field's height, the corners, the quiet
  button's fill and line, a row's height, name and fact, a page's title: each is a value in `globals.css`
  (`--button-h`, `--field-h`, `--control-radius`, `--button-fill`, `--row-h`, `--title-size`…) that the
  parts read. A skeleton that stands for a button reads the same value, never a number.

## 6a. Patterns: one per concept (the consistency sweep, owner 2026-10-21, V5a)
The advisor's rules (the owner may adjust them on the walk). Each concept has **one** pattern;
the table lists every screen using it and what V5a changed (before → after).

| Concept | The one pattern | Screens | V5a: before → after |
|---|---|---|---|
| **History** | the clock icon labelled "History" (`HistoryButton`, `core/ui/composites/history-button.tsx`), 44 px, in the detail header just before ⋯; it opens the record's History in the same sheet (`HistorySheet` / `ReviewSheet`: bottom sheet on a phone, side panel from `md`), a layer back closes | project, deliverable sheet ("History" in its facts), task, client | project: aria-label "Activity" → "History", panel title "Activity" → "History"; task: the **Activity view** (Work · Chat · Activity · Details) → the header's History sheet (Work · Chat · Details), an old `?tab=activity` lands on Work with the sheet open; client: the **Activity tab** (Overview · Projects · Brand · Activity) → the header's History sheet (three tabs), the old `/clients/[id]/activity` redirects to `?history=1` (the sheet drops it by replace). Person: no per-person history is read today (none added; a new read is a later unit's) |
| **Detail header** | back · title · (status) · right side: History, then ⋯, then the bell | project, task, client | task and client gain History before ⋯; the bell wraps under them at 200 % (`flex-wrap`), as the project's did. Status placement (the project's and the task's state sit on the first-glance line under the header, the client's in the header's description) is unchanged: V5b's polish list decides |
| **Icons** | `ICONS` (`core/ui/icons.ts`): History = clock (`HistoryIcon`), Edit = pencil, Archive = box (`ArchiveIcon`), Remind = bell, Approve = check, Add = plus, More = ⋯ (`MoreHorizontalIcon`), Open = › | every screen | the card list's ⋯ (`data-table.tsx`) `EllipsisIcon` → `ICONS.more`; a task's Remind `BellRingIcon` → `ICONS.remind`; the History empty states and panel take `ICONS.history`. Guard: `icons.test.ts` (no synonym for More or Edit; History's clock and Remind's bell only from the map) |
| **Tabs / view controls** | one segmented control: a muted track (`bg-muted`, `p-1`, `gap-1`), 44 px cells, the chosen one raised (`bg-background` + shadow); `ViewLink` / `replace`, never history (§14.2 d) | client, person, leave, task views, calendar views, the Templates phone segments, **the project's months** | the project's cycle pager (two arrows round the name) → **month tabs** (previous · this · next, the sample's 08) |
| **List pages** | title + one-line purpose; the main "+ New …" top-right on a laptop, floating on a phone; filters in one row; headings "Name · n" | Tasks, Clients, People, Approvals | unchanged (already so) |
| **Rows** | the row opens on tap (›), secondary actions in ⋯; one row height per kind (`row-metrics.ts`) | lists, Settings rows | unchanged |
| **States and words** | chips only via `status-tones`, dates and times only via `core/time`, one `EmptyState`, "You", "deliverables", "Alerts", "Me" | every screen | the client History's empty state uses `EmptyState` with the map's clock |

## 7. Motion: calm
| Token | Value | Used for |
|---|---|---|
| `--motion-fast` | 120 ms | press and hover feedback, a tick |
| `--motion-out` | 160 ms | whatever leaves: the page left, a window, an outline's bars |
| `--motion-base` | 200 ms | a page, a window, a tab's part, a fold, a line that comes |
| `--motion-slow` | 280 ms | a panel, a phone's sheet, words that travel to a title |
| `--motion-soft` | `cubic-bezier(0.22, 0.8, 0.24, 1)` | every movement below (fast start, long soft landing) |
| `--motion-ease` | `cubic-bezier(0, 0, 0.2, 1)` | the parts older than that: the phone's page slide (260 ms), menus on a phone |

**Between any two states (owner, 24 Dec 2026).** `core/ui/motion/soft-motion.ts`, loaded after the page, and
`motion.css`. Pages and parts hold no motion of their own; the two files look at what changed:
- **Page to page and "‹ Back":** the page left stays as one picture and fades above the new one; a tapped line's words
  travel to the title (laptop, and only from nearby: a quarter of the window's width). **From the laptop's menu** a
  line's name always glides to its page's title, however far, but never from Reports, Settings and Help, which stand low in it
  (owner, 25 Dec 2026). **The outline** dissolves into the page: what says the same in both stands still.
- **Windows, panels, sheets, questions, menus:** in and out, the veil with them, also where their owner takes them
  away whole. **Tabs:** the plate glides, the part under it comes in. **Folds, "Show all", Edit:** what is under them
  glides to its new place. **Lists:** a line that leaves fades, the rest closes up; a new one comes in.
- **A window on its way out** is whole to the end, before its own veil, and takes no tap: the next one is for what is
  under it. Only the second tap of a double tap (250 ms by the taps' own times, the same spot) is held back while a window
  opens or closes; not after a Back or after typing. **The same on a page the first tap brought** (v5.1.4; owner, 2 Jan 2027, "Yes, fix Back
  next"): "‹ Back" twice goes back one page, a row twice opens it and no more. There it is 0.4 s (phones call a double tap up to 0.35 s). Another page is another `routeKey`: a screen's tabs and views, a
  `ViewLink` (End of day's ‹ ›) and the bars count every tap.
- **Never moved:** a block that holds something fixed to the screen (a phone's bar at the foot would go with it).
- **It decides how, never when.** The new state is whole and tappable from its first frame; a finger or a key ends
  every movement; what glides under the finger stands still, with all that moves around it, until it lifts. Only `transform` and `opacity`, but for a window that grows and a tab's plate (their real edges move, or they
  would be stretched). Read places at finger-down, never at the click (a slow machine works
  the page's styles out twice otherwise, +200 ms).
- **No idle filter:** `animate-in` and `animate-out` (tw-animate-css) also move a `filter: blur(0)`, and beside a veil's blur that could
  stop Chrome's drawing for good (25 Dec 2026). `motion.css` has its own `enter` and `exit` without it, for every window, veil, panel and
  menu, and a phone's sheet moves by `transform` alone (`sheet-in`, `sheet-out`). `soft-motion-windows.spec.ts` reads what they move.
- **Stays plain, on purpose:** light and dark (a cut since v2.0); a browser's own Back and Forward and a phone's back gesture (the browser has changed the
  page before a script may keep the old one); the outline a tap draws itself when the router is slow; the first load; a
  re-read that changes nothing; a dragged line. The laptop menu's narrow and wide keep their own movement.

- Nothing bounces, nothing loops except a spinner, nothing moves on its own.
- `prefers-reduced-motion`: movement goes, the state change stays (a press keeps its tint, a
  slide becomes a cut, a fill is static).
- Modal surfaces animate open and close and never transition (ARCHITECTURE §14.1). **Amended (owner, 25 Dec 2026, on
  New task once its type is chosen: "that moment is rough. It should expand very smoothly and should have a premium feel"):**
  New and Edit task, a window that asks for a reason, Request leave and Add a deliverable go to a new size in one movement (one that keeps its size moves nothing in it) (`grow` in `soft-motion.ts`, 280 ms).
  It is laid out once, at its last size, and has no transition; a plate behind it has the ground, corners and shadow of the
  moment, and the window is cut to it. What stood in it keeps its place in it, a field's edge goes with the window's, what is
  new comes in, once what passes it has gone by. Typing goes on through it; a tap, a key that does something, a scroll or a
  phone's keyboard ends it. **A window is marked `data-grows` only once it was looked at frame by frame, on a laptop and on a
  phone; every other one changes at once.** Not a side panel: its height is the screen's.

## 8. Guard rails (lint)
`maxoff/design-tokens` (`eslint.config.mjs`, proved by `tests/lint-rules.test.ts` with the
`denied-design-*` fixtures in `tests/lint-fixtures/src/modules/tasks/components/`) fails any string in `src/` that carries:
- a raw colour: a hex value, `rgb()`/`rgba()`/`hsl()`/`hsla()`/`oklch()`/`oklab()`/`lab()`/`lch()`,
  a Tailwind palette colour (`bg-red-500`, `text-white`) or an arbitrary colour (`bg-[…]`);
- a one-off font size: `text-[…]` with a length, `text-3xl` and above;
- a one-off radius: `rounded-[…]`, `rounded-xs`, `rounded-2xl` and above;
- a one-off shadow: `shadow-[…]`, `shadow-2xs`, `shadow-xs`, `shadow-2xl`, `shadow-inner`.

The files that held exceptions when the rule landed (2026-10-20) are listed in
`DESIGN_TOKEN_EXCEPTIONS` in `eslint.config.mjs`; they move onto the tokens in V2–V4 and leave the
list as they do (PROGRESS, Ideas / tech debt). V2 took it from 50 files to 21, V3 to 15: the bottom bar's labels are 12 px with the
icon-only rule above, and the calendar's five are on the tokens; the fifteen left are exceptions by
nature. New tokens on the way: `scrim` (the veil behind a dialog, sheet or
phone menu sheet: 10% black light, 30% dark), `logo-foreground` (the logo tile's white M), the
`hairline-b` utility (a sticky table header's rule) and `--app-top-bar-h`. Emails (HTML mail clients have no CSS variables) and
the theme-colour metas are exceptions by nature and stay listed.

## 9. Soft: the laptop's look (owner, 22 Dec 2026; ADR-0021)
On a laptop MaxOff is Soft: sheets that lift off an even ground with a breath of light, quiet type,
round buttons, a quiet menu, panels that float. **The phone keeps everything above** ("The phone look will stay as it is"), and so do a
phone held sideways, a tablet and a window of 768 px or less. Where this section and the ones above
differ, this one wins on a laptop. Every value is in `src/app/(main)/soft.css`; none is typed in a screen.

| Part | On a laptop |
|---|---|
| Behind the page | almost black in dark (`#09090c`), a cool off-white in light, with **two dull lights at its top corners only** (`ground`, from `glow-warm` and `glow-blue`), painted and never blurred; from half way down the page is one even colour, and never a light at its foot (owner, 24 Dec: "Keep the dark mode as dark as possible", "The entire page should look even"). **They belong to the screen:** one still layer as big as the window; pages scroll over it, and nothing on it has a flat page colour of its own. Never amber: amber means waiting |
| Under the bell | what scrolls there is gone, and the same light stands in its place: no line, no tint, no word half dim. What sticks under it is a card, or is cut out of the same light (`background-attachment: fixed` on `ground`, only for something that small) |
| The scrollbar | the page's own, 14 px, its track in the page's light; a short page keeps that width free, so the bell never moves. A window's ends before the round corners |
| Greys | one family, all but neutral with a breath of violet: page, card, menu, window step up evenly, dark and light. **Depth comes from the step, the line of light and the shadow, not from colour** |
| A list, a card | dark: a grey sheet, 72 % of rgb(44 44 50), so it looks the same wherever it stands, with a line of light along its top; one inside another is a step lighter; light: white at 92 % with an ink hairline. The edge is light (`edge`, `card-ring`), not an outline. Where rows pass beneath: `card-solid`, `muted-solid`, the same tone made solid |
| Shadows | two layers: a short close one (it lies here) and a wide soft one (how high): `elevation-1` a card, `-2` a menu, `-3` a window or panel; ink in light |
| Labels | glass in their own hue at 9 to 18 %, the word in that hue's light (dark) or deep (light) tone; all kinds one way |
| Contrast | words 7:1, quiet words and labels 4.5:1, lines of a field and a box 3:1, a card against the page 1.2:1 in dark without its shadow, each where a light is strongest (`soft-look.test.ts`) |
| Corners | list 24, window and panel 32, menu 18, small tile 16, field and menu row 14, button round, marks (a checkbox, the logo) 6 |
| Buttons | 36 px high, a small one 32. `secondary` is a filled pill with no outline: white glass on the page, a quiet fill on a sheet. The solid ones keep their colours and stay one per layer |
| Fields | 36 px high, a light fill and a line of 3:1 or more |
| Type | a page's title 30 / 36, a group's heading 15 / 20, a row's name 15.5 / 21, its one fact 13.5 / 19. Everything else keeps §2 |
| Rows | 56 px high, a short one 46 |
| A state | a tinted pill with its word and no dot inside; a dot that stands alone stays. Red words are `--destructive`, a little lighter than the phone's in dark |
| A long name | goes on in a second line, never cut (`CompactLine`, `ListRow`, the task rows) |
| The frame | the menu is no card: its side is the page itself a few notches quieter (`--sidebar`, see-through), from the window's top to its foot, with one fine line to the page that fades out at both ends (`--sidebar-border`). In it only the line one is on is raised; the narrow menu's number stands beside its icon. The bell floats 14 px off the edges; the title sits beside the bell; what sticks starts 68 px down (`--app-top-bar-h`) |
| A side panel | floats at the top right, 432 px wide and as tall as what it holds, its facts in small tiles; it arrives from its own edge in 320 ms |
| The day from the calendar's month | `DaySoft` (`modules/calendar/components/day-soft.tsx`), the one part built another way: work left, people right ("Busy", full names, the kind of task), one column with one side empty, for the Crew and below 1152 px; as wide as its content, 32 rem to 60 % of the screen |
| Asked for less | `prefers-reduced-transparency` or `prefers-contrast: more`: no lights, every sheet solid; more contrast also gives the outlines back |

**Four habits for a new screen:**
1. A list's row is the shared one (`CompactLine`, `ListRow`): it takes the look by itself.
2. A height that stands for a button or a field reads `--button-h` or `--field-h`; the chosen part of a
   switch is `bg-segment`; a quiet button drawn by hand reads `button-line`, `button-fill` and
   `button-fill-hover`.
3. `cn` takes `text-name`, `text-group` and `text-title` for colours: never put one beside a text colour
   in the same `cn`.
4. A `soft:` class is for a part that changes shape, not value, in a screen only when the part exists nowhere
   else. A **shared** part's look goes into `soft.css`, by its slot: it costs no JavaScript there. `soft.css`
   wins over every class, so a page that wants another size has its rule there too.
