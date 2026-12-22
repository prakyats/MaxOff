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

## Shared parts added (all additive; Today draws the same)
`ListRow` / `TaskRow` `whole`, `ListRowSkeleton` / `TaskRowsSkeleton` `wrapped`; in `modules/dashboards`: `FactRow` `marker` and `data`, `FactRowsSkeleton`, `AgendaDay`, `AgendaTask`, `AgendaSkeleton`, `WhenAndName`; `dueFact` exported.

## Reads
Owner and Admins: none added. Crew: **one**, the briefs, beside the unread counts (both wait for the rows), so the first wave stays at six (`first-wave.spec.ts`; read in the first wave it was a seventh). It fails quietly: the rows stand without the brief. No migration, no pgTAP change, no permission change, no money.

## Tests
- `e2e/tasks-calm.spec.ts` (working-hours projects: 1280, 375, 430, installed on the phones): every tap from a row and Back to the same place, what a row says and no longer says, names whole, days and order, the outline's place and width, the people list, 200 % text.
- Edited: `task-lists`, `type-first-tasks`, `tasks`, `dashboards` (the Owner's row), `loading-screens` (the Owner's outline; My tasks' week column left it).
- Unit: `by-day`, `lists`, `people-picker`, `list-row`, `compact-line`.
- The builder's walk: `e2e/walks/calm-tasks.walk.ts` (Preview → `walk`, `also=calm-tasks`, one run per role; read-only). It answers "Started working?" with Just looking, once (`role.ts`).

## Checked (22 Dec 2026, on the local build with made-up data)
- The whole `pnpm check`, and `tasks-calm` and `today-calm` after the merge of `calm-today` (each width on its own database).
- The Owner's walk script, every step, as Owner, Admin and Crew, at the laptop width and at 375 px with real taps; the branch preview's own walk comes after the push.
- Beside the approved pictures (1280, 1440, 375, 430, dark): the same, except an Admin's phone, whose names are whole as asked. Light read too.

## Not touched, on purpose
Approvals, Calendar, the task page (their own passes). All tasks and Suggested tasks keep their rows.

## Next
See PROGRESS for the one-line state. The calm Calendar (`calm-calendar`) is built on top of this branch.
