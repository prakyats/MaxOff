# calm-tasks: handoff

Branch `calm-tasks`, on top of `calm-today` (it needs that branch's rows). **The calm Tasks** (owner-approved 22 Dec 2026, version A of the real-screen sample): one Tasks page a role, and New task's people list. Its own release, after the calm Today and the calm Approvals. PRODUCT §4.6 "Tasks tab, first glance" is the rule; this file is the build.

**The Owner's words:** "Approved. And for open questions, go with your recommendations. Let the admin see the full name, task name on the phone, and the removal of free from every line on the new task section is also approved."

## What changed, by screen (`tasks/(list)/`)
- **Owner** (`owner-tasks.tsx`): **Needs you** (`FactRow`: a name, its deadline, why it needs the Owner; `needAlert`, `needFact`) and **Open tasks by day** (`AgendaDay` / `AgendaTask`, `openByDay` in `tasks/domain/by-day.ts`), side by side from a 56 rem content width, the links under Needs you. One part only: a line no wider than 43 rem.
- **Admin** (`page.tsx`): the tasks waiting for their check are rows under Needs you (`needsYou(..., { toCheck: true })`, `isToCheck`: the same tasks `task_counts().to_decide` counts, so never one they are on), so the "1 task waiting for your approval" line goes and Open tasks no longer lists them. A shoot that is late or not noted is under Needs you alone (`upcomingBesides`; the Owner's yes of 22 Dec, 22:18 IST, in place of v6.5's S2). Today keeps its count. Names, people and time are whole on a phone (`whole="phone"`).
- **Crew** (`page.tsx`): a third line, who is with them and what to hand in (`rowNote` in `my-day/words.ts`, the same function as My Day's, and `listTaskBriefs`); nothing cut (`whole`); no state chip under "Changes requested"; This week without what the list says (`ownWeek`'s `said`), so only a holiday or their leave; with neither, one quiet line beside the list, "Nothing else this week." (`calm-today`'s `ThisWeek` and `besideOnly`).
- **A deadline that is not the event's end** stands beside the event's time in every Tasks row that says the time: the Admin's three lists, the Crew's, and All tasks (`eventDayTime` with `place`; `eventLead` is gone). The Owner's rows: their own meeting in Needs you says both (`ownTaskFact`); Open tasks by day keeps when and the name, as approved.
- **New task's people list** (`tasks/domain/people-picker.ts`, `components/people-picker.tsx`): Free is the heading's word (`FREE_LINE`, "Nothing that day", "earlier:" and "later:" are gone); first names (`PickerRow.shown`), the full name on hover, read out and searched; rows 44 px. Someone the read did not answer for says "Their day could not be checked".
- **Loading** (`loading.tsx`): the outline of each role's page. The Crew's week beside the list is its heading and one quiet line (`ThisWeekSkeleton nothing`), as most weeks are.

- **New task and Edit stay still** while someone's day is checked: `task-form-still` (c1ad56d8), merged here once the Owner had said yes to its picture (22 Dec). What it does and why: `docs/handoff/task-form-still.md`.

## Put back on 23 Dec 2026 (the owner's rule: nothing on the live page is lost, nothing works differently, without their yes)
An independent comparison with the live page found these; each is back in a place that fits the new page, with a unit test and a browser test:
- **An Admin's task to check** says "Urgent" or "High" (`reasonFlag` → `rowFlag`) and who still hasn't noted it, for how long (`needsYou` keeps `waitingOn` on it; Done never waits for a note).
- **An Admin's shoot under Needs you** names everyone on it, as Upcoming does, and its client (`rowMeta`'s `people`): since it stands once, that line had only whoever marks it done.
- **The Owner's Needs you:** "Not noted · 26 h" with the photo of whoever has waited longest (`aboutWhom`), as on Today; a shoot, visit or meeting today or still to come says its day and start, its deadline only when that is another day (`needsYouFact`).
- **The Owner's Open tasks:** a task handed in whose day has gone by says "Waiting for check" (`AgendaTask`'s `state`). No other line says its state, as approved.
- **"No open tasks"** also while only a suggestion waits for the Owner.
- **The Crew's Upcoming:** a freelancer's shoot they are not on says who else is on it (`rowNote`'s `everyone`; My Day's rows are as they were).
- **New task and Edit:** who is Busy, on a late answer (`docs/handoff/task-form-still.md`).

## Shared parts added (all additive; Today draws the same)
`ListRow` / `TaskRow` `whole`, `ListRowSkeleton` / `TaskRowsSkeleton` `wrapped`; in `modules/dashboards`: `FactRow` `marker` and `data`, `FactRowsSkeleton`, `AgendaDay`, `AgendaTask`, `AgendaSkeleton`, `WhenAndName`; `dueFact` exported.

## Reads
Owner and Admins: none added. Crew: **one**, the briefs, beside the unread counts (both wait for the rows), so the first wave stays at six (`first-wave.spec.ts`; read in the first wave it was a seventh). It fails quietly: the rows stand without the brief. No migration, no pgTAP change, no permission change, no money.

## Tests
- `e2e/tasks-calm.spec.ts` (working-hours projects: 1280, 375, 430, installed on the phones): every tap from a row and Back to the same place, what a row says and no longer says, names whole, days and order, the outline's place and width, the people list, 200 % text.
- Edited: `task-lists`, `type-first-tasks`, `tasks`, `dashboards` (the Owner's row), `loading-screens` (the Owner's outline; My tasks' week column left it).
- Unit: `by-day`, `lists`, `people-picker`, `list-row`, `compact-line`, `today-rows`, `warnings`, `my-day/words`, and the Owner's page as drawn (`(list)/owner-tasks.test.tsx`).
- The builder's walk: `e2e/walks/calm-tasks.walk.ts` (Preview → `walk`, `also=calm-tasks`, one run per role; read-only). It answers "Started working?" with Just looking, once (`role.ts`).
- The Owner's walk on staging: `calm-tasks-items` makes its five "WALK tasks" (as `admin`, `owner`, `staff`, on the day of the walk), `calm-tasks-steps` walks the Owner's own steps on them (each role, laptop and 375 px, saves nothing), `calm-tasks-clear` takes them away.

## Checked (23 Dec 2026, on the local build with made-up data, `main` 4d2bd7ec merged)
- The whole `pnpm check`: 4,271 unit tests, 9,534 pgTAP, build, first-load budgets.
- Browser suites at 1280, 375 and 430: `tasks-calm` and `today-calm` (each width on its own database), `task-lists`, `type-first-tasks`, `tasks`, `dashboards`, `task-requests`, `first-wave`, and the loading outlines.
- The live page (`main` 4d2bd7ec) and this one side by side on one day with every state, three roles, 1280 and 375 px, every heading, link, button and fact, and New task and Edit step by step: nothing is gone without the Owner's yes.
- The Owner's own steps by script, each role, laptop and 375 px, on the data the walk makes.
- Beside the approved pictures (1280, 1440, 375, 430, dark; light read too, 22 Dec): the same, except an Admin's phone, whose names are whole as asked, and what was put back.

## Not touched, on purpose
Approvals, Calendar, the task page (their own passes). All tasks and Suggested tasks keep their rows.

## Next
See PROGRESS for the one-line state. The calm Calendar (`calm-calendar`) is built on top of this branch.
