# calm-calendar: handoff

Branch `calm-calendar`, on `main` with the calm Tasks and the calm Approvals (it needs their rows and the hourglass). **The calm Calendar** (owner-approved 22 Dec 2026: the Week in version A, the Day in version 1), for the Owner and Admins, laptop and phone. Its own release, after the calm Tasks. PRODUCT §4.8 "The calm Calendar" is the rule; this file is the build.

**The Owner's words:** "The week, yeah, as it is, I've put already. The day, proceed with the one, and don't change the pop-up. Keep it as it is, because I believe that we will be changing it later again when we switch to the soft look."

## What changed, by screen (`src/modules/calendar/`)
- **The Week** (`week-table.tsx`): Day · What's on · On leave · Free. A booking is one line, once: when, what, who (`dayLines`, `domain/crew.ts`). **Every other booking of the day is a quiet line** (`every`): the time, "booked by Vikram", who. That is an Admin's unreadable ones (`CrewBooking.taskId` missing, from `member_availability()`) and, since 23 Dec, whatever a filter, "Client work" or a type kept off the calendar leaves out of the events. The old "Crew busy" column and the help line are gone.
- **Which bookings are an Admin's own to read** (`isBookingOf`, `domain/crew.ts`): the same person, time, type and booker, each event standing for one booking. By person and start alone, someone else's booking at that hour was never said.
- **Away and asking for more** (`CrewDay.onLeave[].waiting`): a half day approved with the other half still waiting, or a change asked, has the hourglass beside the leave in the Day, the phone's day and the Week. The pop-up and the sheet say it as before, in their chip.
- **The laptop's Day** (`day-view.tsx`, `calm-day.tsx`): the pills, the day's lines (`day-lines.tsx`), and a card with who booked whom, who is away and who is free (`crew-lists.tsx`), then "+ New task".
- **The phone's day** (`calm-day.tsx`, under the week strip and the compact month): the same lines, then the same lists; "+ New task" in the bar.
- **The laptop's month** (`month-grid.tsx`, `waitingMark`): a request still waiting is the person and the amber hourglass; the words are on hover and in the box's name.
- **Names** (`crewNames`): first names, the last initial on a clash, "Imran (freelancer)", "You".
- **Back keeps the chosen day** (`openingDay`, `domain/calendar.ts`; every role): a day tapped in the month on screen is written to the address only, so Back from its task brought the page back on the day it had first opened on. It is so in the live app (v6.5); found by the walk.
- **The now line** (`timeline.tsx`, the Crew's hour timelines): behind the words of the booking it crosses. The booking rises above the line and each line of words has its own ground.

## Put back on 23 Dec 2026 (the owner's rule: nothing on the live page is lost, nothing works differently, without their yes)
An independent comparison with the live page found these; each is back, with a test:
- **The Week names everyone booked, whatever is filtered** (above), so nobody who is booked looks free and the lines agree with Free.
- **The whole time** in the Owner's Week too; **first names** in Free when one or two are free, a dash with nobody (`week-table.tsx`; the column is 7 rem).
- **A finished event** in the Week is quiet, with the Day's tick (read out "Done:"). **Names wrap** after a comma and are never cut (`wholeNames`, now beside `wholeTime`).
- **"Nothing on this day."** never stands beside someone away or asking for leave, on the laptop's Day too (`calm-day.tsx`): there the laptop says "Nothing of yours on this day.", so its column is never blank.
- **Two bookings at the same time** stand on the Day as in the month's pop-up (`agendaEvents`).
- **"+ New task"** says its day aloud ("New task on Fri 30 Oct"); the eye reads "New task" (`NewTaskOnDayButton`).

## Not touched, on purpose
- **The month's pop-up and the phone's day sheet**: v6.0's code and look (`crew-day.tsx`, `crew-sections.tsx`, `day-agenda.tsx`), compared pixel by pixel with the live app.
- The phone's months, the toolbar, the filters, the Crew's calendar (but for the now line and Back).
- The month's names: two people with one first name read the same there, as live (IDEAS, 22 Dec).

## Reads, permissions, money
No read added, no migration, no permission change, no money. An Admin's page holds what it held: a booking carries its task's id (`taskId`) only where they read that task.

## Tests
- `e2e/calendar.spec.ts` (1280, 375, 430; installed back on the phones): the Week, the Day and the phone's day moved to the lines and lists; the hourglass; the pop-up's and the sheet's tests are as they were. New: "the now line on Crew's day" (8 and 28 minutes into a booking, on the browser's clock, by pixels), "back from a day's task", and a Crew member's own request keeps its words in the month.
- Unit: `day-lines.test.ts` and `calm-views.test.tsx` (new), `crew.test.ts`, `calendar.test.ts`, `rework.test.ts`, `split-day.test.ts`.
- The builder's walk: `e2e/walks/calm-calendar.walk.ts` (Preview → `walk`, `also=calm-calendar`, one run per role; read-only).
- The Owner's walk on staging: `calm-calendar-items` makes its three "WALK calendar" things (as `admin`, `owner`, `staff`; the two bookings stand on the next working day, which the run prints), `calm-calendar-steps` walks the Owner's own steps on them (each role, laptop and 375 px, saves nothing), `calm-calendar-clear` takes them away.

## Checked (22 and 23 Dec 2026, on the local build with made-up data)
- The whole `pnpm check`; `e2e/calendar.spec.ts` and `e2e/team-today.spec.ts` on a fresh database, one worker, joined with the calm Tasks and Approvals: 1280 48 passed, 375 41 passed, 430 41 passed.
- **The first pull request run had one red** (`tasks.spec.ts`, "Edit opens still"): the test's hold on a request missed it as the service worker took the page over. Shown on purpose: 9 red of 45 with the worker, 0 of 45 without. Those tests run without the worker, as five other specs do; the app was right.
- The Owner's own steps on the branch preview, on the walk's data, as Owner, Admin and Crew, at the laptop width and at 375 px.
- An independent review of the whole diff found four faults (the waiting half day, the booking at the same hour, "Client work" in the Week, a test that depended on the date) and some words; all fixed, each with a test.
- Beside the approved pictures, dark, both roles, a usual week and a very full one: the Week and the Day at 1024, 1280 and 1440, the phone's day at 360, 375 and 430, all the same to the pixel. The pop-up, the phone's sheet, the phone's months and the Crew's calendar: the same as the live app to the pixel, but for the now line.
- Not in the pictures, found by looking: from 768 to 880 px a Week line ran into On leave and the Day's list was squeezed beside its card; at very large text a long time ran under the arrow. Both fixed; the approved widths did not change.
- Light, 150 and 200 % text, 320 px: nothing sideways, nothing cut.
- The Owner's walk script, every step, as Owner, Admin and Crew, at the laptop width and at 375 px with real taps, and the read-only walk as each role, also with nobody's day started, as on staging.

## Next
**Live 24 Dec 2026, 00:22 IST** (v4.15.0, #256, `main` 453e705e). The Owner's walk of 23 Dec: 13 of 13. The walk's own items on staging are taken back with `calm-calendar-clear`. Left over: Edit's form comes only at the click (0.4 s the first time, the same on live): its code asked for as the ⋯ opens, a small branch of its own.
