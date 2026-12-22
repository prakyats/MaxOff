# calm-calendar: handoff

Branch `calm-calendar`, on top of `calm-tasks` (it needs that branch's rows and `calm-today`'s hourglass). **The calm Calendar** (owner-approved 22 Dec 2026: the Week in version A, the Day in version 1), for the Owner and Admins, laptop and phone. Its own release, after the calm Tasks. PRODUCT §4.8 "The calm Calendar" is the rule; this file is the build.

**The Owner's words:** "The week, yeah, as it is, I've put already. The day, proceed with the one, and don't change the pop-up. Keep it as it is, because I believe that we will be changing it later again when we switch to the soft look."

## What changed, by screen (`src/modules/calendar/`)
- **The Week** (`week-table.tsx`): Day · What's on · On leave · Free. A booking is one line, once: when, what, who (`dayLines`, `domain/crew.ts`). An Admin's unreadable ones (`CrewBooking.hidden`, from `member_availability()`) are lines too: the time, "booked by Vikram", who. The old "Crew busy" column and the help line are gone. "Client work" takes those lines out, as it takes "Ravi busy" out of the month; the other filters leave them, as in the month (IDEAS, 22 Dec).
- **Which bookings are an Admin's own to read** (`isBookingOf`, `domain/crew.ts`): the same person, time, type and booker, each event standing for one booking. By person and start alone, someone else's booking at that hour was never said.
- **Away and asking for more** (`CrewDay.onLeave[].waiting`): a half day approved with the other half still waiting, or a change asked, has the hourglass beside the leave in the Day, the phone's day and the Week. The pop-up and the sheet say it as before, in their chip.
- **The laptop's Day** (`day-view.tsx`, `calm-day.tsx`): the pills, the day's lines (`day-lines.tsx`), and a card with who booked whom, who is away and who is free (`crew-lists.tsx`), then "+ New task".
- **The phone's day** (`calm-day.tsx`, under the week strip and the compact month): the same lines, then the same lists; "+ New task" in the bar.
- **The laptop's month** (`month-grid.tsx`, `waitingMark`): a request still waiting is the person and the amber hourglass; the words are on hover and in the box's name.
- **Names** (`crewNames`): first names, the last initial on a clash, "Imran (freelancer)", "You".
- **Back keeps the chosen day** (`openingDay`, `domain/calendar.ts`; every role): a day tapped in the month on screen is written to the address only, so Back from its task brought the page back on the day it had first opened on. It is so in the live app (v6.5); found by the walk.
- **The now line** (`timeline.tsx`, the Crew's hour timelines): behind the words of the booking it crosses. The booking rises above the line and each line of words has its own ground.

## Not touched, on purpose
- **The month's pop-up and the phone's day sheet**: v6.0's code and look (`crew-day.tsx`, `crew-sections.tsx`, `day-agenda.tsx`), compared pixel by pixel with the live app.
- The phone's months, the toolbar, the filters, the Crew's calendar (but for the now line and Back).
- The month's names: two people with one first name read the same there, as live (IDEAS, 22 Dec).

## Reads, permissions, money
No read added, no migration, no permission change, no money. An Admin's page holds what it held: `hidden` says only that the task is not among the ones they read.

## Tests
- `e2e/calendar.spec.ts` (1280, 375, 430; installed back on the phones): the Week, the Day and the phone's day moved to the lines and lists; the hourglass; the pop-up's and the sheet's tests are as they were. New: "the now line on Crew's day" (8 and 28 minutes into a booking, on the browser's clock, by pixels), "back from a day's task", and a Crew member's own request keeps its words in the month.
- Unit: `day-lines.test.ts` and `calm-views.test.tsx` (new), `crew.test.ts`, `calendar.test.ts`, `rework.test.ts`, `split-day.test.ts`.
- The builder's walk: `e2e/walks/calm-calendar.walk.ts` (Preview → `walk`, `also=calm-calendar`, one run per role; read-only).

## Checked (22 and 23 Dec 2026, on the local build with made-up data)
- The whole `pnpm check`; `e2e/calendar.spec.ts` on a fresh database, one worker: 1280 44 passed, 375 36 passed, 430 36 passed.
- An independent review of the whole diff found four faults (the waiting half day, the booking at the same hour, "Client work" in the Week, a test that depended on the date) and some words; all fixed, each with a test.
- Beside the approved pictures, dark, both roles, a usual week and a very full one: the Week and the Day at 1024, 1280 and 1440, the phone's day at 360, 375 and 430, all the same to the pixel. The pop-up, the phone's sheet, the phone's months and the Crew's calendar: the same as the live app to the pixel, but for the now line.
- Not in the pictures, found by looking: from 768 to 880 px a Week line ran into On leave and the Day's list was squeezed beside its card; at very large text a long time ran under the arrow. Both fixed; the approved widths did not change.
- Light, 150 and 200 % text, 320 px: nothing sideways, nothing cut.
- The Owner's walk script, every step, as Owner, Admin and Crew, at the laptop width and at 375 px with real taps, and the read-only walk as each role, also with nobody's day started, as on staging; the branch preview's own walk comes after the push.

## Next
See PROGRESS for the one-line state.
