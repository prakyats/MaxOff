# calm-people: handoff

Branch `calm-people`, v4.20.0, on top of `calm-attendance` (v4.19.0: its rows are the ones a person's Leave and Attendance use). **The calm People pages** (owner-approved 23 Dec 2026, seven real-screen pictures, all "the new way"), for the Owner, with People and the calendar's pop-up for the Admins too. Its own release, after the calm Attendance. PRODUCT §4.2 "The calm People pages" is the rule; this file is the build.

## What changed, by screen
- **People** (`people/(list)/`, `modules/team/components/team-table.tsx`): a status only when it is not Active; the orders as words at the head of the list (`OrderWords`, `DataTable`'s `sortOnly`). They are buttons of their own: the Name column has no sorting of its own, because a button inside the table's button makes the browser throw the server's list away and an early tap is lost (found by the browser tests; `people-glance.spec` watches for it). An Admin's day line without the kind of booking (`people-days.ts`), which is the dot's words.
- **Everyone today** (`today/people/`): `boardPlaces` (`modules/attendance/domain/board.ts`) says who stands where, `PeopleBoard` draws it. The filters, `?group=` and the page's second read of yesterday's sentence are gone; an old address opens the whole page.
- **A person** (`people/[id]/`): `PersonNeeds` (what waits, of any month, from `person_waiting`; the month's leave with halves; comp leave), `PersonFacts` in `EditableRecord`'s new `summary` (the facts stay while the form is open), the Coordinator card.
- **A person's Leave**: `MemberLeaveList` on `LeaveGroups` (shared with the member's own list, `forOwner`), `member_leave_page` for the page; `PendingLeaveGroup` above it is Approvals' own group; `CompLeaveOwnerLine`. After Edit or Cancel leave the panel closes, as on the member's own list.
- **A person's Attendance**: `AttendanceHistory` on `DayRows` (shared with the member's own) and `ReviewSheet`; `dayLine(day, today, viewpoint)` says "Changed by you" to the Owner.
- **Month → All tasks**: the tasks line opens `/tasks/all?person=…`; All tasks knows `/people/*` as "Month" to go back to.
- **The day opened from the calendar's month** (`day-sheet.tsx`, `day-agenda.tsx`, `calm-day.tsx` with `popup`): the calm Day in it, "Booked · n", who booked whom. `crew-day.tsx` and `crew-sections.tsx` are gone; `DayAgenda` is the Crew's only.
- `LeaveWaiting` moved from the calendar to `core/ui/composites`.

- **People's outline** (`people/(list)/people-outline.tsx`) is a client component so that it is sent whole: in pieces it was left out of every third cold open (found by `pull-to-refresh.spec` on the first full run; ARCHITECTURE §14.1).

## Database
`20261223173000_member_leave_for_owner.sql`, expand-only: `member_leave_page` and `person_waiting`, both `security invoker`: whoever holds `attendance.view_all` (the Owner) reads anyone's, everybody else only their own rows; pgTAP 230 and 231. No table, no policy and no permission changed.

## When a neighbour's work is joined
- **The two People links** (a tap in Everyone today opens Attendance, or Leave for who is away; "‹Name›'s tasks") are this branch's: the releases under it took them out. `owner-review.spec` ("their tasks, from a person's month…", "Today: the attendance line and the board…") is red without them.
- `own_leave_page` (`calm-attendance`) and `member_leave_page` have the same columns and the same pages (the withdrawn ones end every page); `toLeavePage` reads both, and pgTAP 230 compares them.

## Reads and money
Everyone today reads the directory too (for first names and photos), a person's first tab reads `person_waiting`; Leave reads as many as before. No money on any of these pages but the claims on Month, which is not touched.
