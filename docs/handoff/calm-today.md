# calm-today: handoff

Branch `calm-today`, from `main` 3fce092, with `main` c4de3b8 (the crash fix, the 22 December docs) merged. **v4.11.0, the calm Today** (owner-approved 22 Dec 2026, version A of the real-screen sample): the Owner's Today, the Admin's Today and the Crew's My Day. Its own release, after the crash fix and the small fixes. PRODUCT §4.7 "The calm Today" is the rule; this file is the build.

**The Owner's direction:** the Owner's row is a name and the one fact that drives the decision; an Admin's is a name, when and who; the Crew see everything they need to turn up and deliver. Nothing twice; what a row leaves off is one tap in; what waits, is late or is money is never hidden. First names in lists, full names one tap in.

## What changed, by screen
- **Owner** (`today/owner-today.tsx`): Needs you → Attention → Attendance and revenue (one line each, `today-glance`) → Team today → This week. Rows are `CompactLine` (`core/ui/composites/compact-line.tsx`): one line from 26 rem, two under it; a longer name or a task's fact ends in “…”, except at very large text. A person's fact ends in its day and is never cut (found by the review of the calm Approvals: a split leave lost its date on a phone, beside Approve). The rows' words live in the domains: `pendingDetail`, `earlyLeavePreviewDetail`, `noteDetail` (attendance), `pendingLeaveDetail` (leave), `claimDetail` (expenses), `approvalFact` / `ownTaskFact` (tasks), `riskWords().fact`, `attendanceFacts`, `todayRevenueLine`.
- **Admin** (`today/admin-today.tsx`): when and who under a task's name (`rowMeta` with `eventDayTime`, `notNotedMeta`), no state chip; a client says one fact; a deliverable its client. Two reads fewer (the clients' progress and their client labels).
- **Crew** (`my-day/page.tsx`, `tasks/own-week.ts`): "With Meera, Kiran" and the brief on the row (`withPeople`, `rowBrief`), This week without what the list says (`withoutSaid`). `rowNote` (`my-day/words.ts`) writes that line and names everyone on a task once, a coordinator's second freelancer under "Not noted" too. The brief comes with the list's own read (`listOpenTaskRowsWithBriefs`): no read added. The row cuts nothing the Crew need (`TaskRow`'s `whole`, the approved calm Tasks' name for it).
- **Everyone today** starts with who didn't end yesterday; a row says "Stayed past end time" (Today no longer counts it).
- **"See all" in Attention stays open** when Back returns from one of its rows: what is open stands in the address (`KeptDetails`, `core/ui/navigation/open-parts.ts`; `?all=today-risk-rows`, no history).
- **A request that changes an approved leave says so** (its own commit; found while testing the rows, on `main` before it): "Change to half day · …" on the Owner's rows, the leave it changes in the panel, "Change of leave on …" on the member's new card alone. The read asked for the original the wrong way round: in PostgREST `leave_requests!supersedes_id` is the rows that point here, `supersedes_id(…)` the one pointed at.
- **Back:** `today/back.ts` (`FROM_TODAY`) on By Admin, Revenue, Thresholds, Notifications and the client items list.
- **Team today:** a booking says when and who booked them, for the Owner too (the owner's rule of 22 December, given after the picture was approved: never taken off a view of a day); someone away who is still booked says both ("… · booked by Asha · on leave"); a leave request still waiting is the amber hourglass beside the name (`LeaveWaiting`, `modules/calendar`; the owner's rule of 22 December for every screen). The Owner's own booking is left out by `teamToday`'s `except`.
- **This week says only what is still to come** on the Owner's Today (`today/owner-week.ts`, `leftOutOfWeek`) and on My Day (`own-week.ts` with `said`): nothing handed in or done (`isStillToCome`). An Admin's is the whole agenda, as in the approved picture; the Tasks tab's is unchanged.
- **Nothing ahead for the Crew** (advisor, 22 Dec): beside the list on a laptop, "This week" keeps its heading over "Nothing else this week." (`ThisWeek`; one row's height), on My Day and on Tasks; `DayColumns`' `besideOnly` leaves it out where the section would sit under the list. The column stays, so nothing moves when the page takes its loading picture's place.
- **A block whose file does not load** (advisor, 22 Dec) says so in its place, with Try again, and the rest of Today stays: `today/lost-rows.tsx` (`keepsThePage`) around the Owner's seven approval groups (`approvals-preview.tsx`; what is missing is counted by `missingWords`) and an Admin's Client work (`client-work-lazy.tsx`). The boundary is the crash fix's (`LostPartBoundary`, now with `instead`). `next/dynamic` needs its `import()` where it is called, so each group names its file twice, and the build makes a second copy for Try again.
- **Loading rows:** the Needs you and Client work boundaries draw the rows' own words as bars (`ApprovalRowSkeletons` with words, `skeleton-words`), so a name that wraps on a phone moves nothing. The loading screen itself draws a number of rows.

## Reads
Owner: none added. Admin: two fewer. Crew: none added (the same list read carries the brief). No migration, no pgTAP change, no permission change. Money: the revenue line reads nothing until Show (as before).

## Tests
- `e2e/today-calm.spec.ts` (working-hours projects: 1280, 375, 430): every fact taken off a row is opened with a tap and Back returns to the same place; long lists counted right; the loading rows' height; 200 % text; a block whose file is dropped, for the Owner and an Admin; the Crew's empty week. It scrolls by hand (`scrollByHand`; must-know "A test of Back's place").
- `e2e/leave.spec.ts`: a change, a cancellation and a plain request, as the member and the Owner read them (it fails with the old read).
- Edited for the new rows: `dashboards`, `today-v32`, `owner-review`, `team-today` (seven people of its own), `client-work`, `revenue-daily`, `loading-screens`, `back-link`, `working-hours`.
- Unit: `today-rows`, `compact-line`, `people-board`, `attention-rows`, `week`, `own-week`, `owner-week`, `team-today`, `leave-waiting`, `this-week`, `lost-rows`, `words` (My Day), `items`, `review`, `notes`, `claims`, `hours`, `format-time`.
- The builder's walk: `e2e/walks/calm-today.walk.ts` (Preview → `walk`, `also=calm-today`, one run per role; read-only).

## Reviewed (22 December)
The architecture review found two faults, both fixed: a shoot marked Done came back in the Crew's week as one still to come, and someone away who was still booked showed only the booking. No leak of money, client records or the Owner's tasks. What it left for the owner is in `docs/IDEAS.md` ("from the calm Today"). On a laptop, This week starts where Team today's lines end, so its place on the loading screen is a guess (three booked, one away), as Attention's under Needs you always was. Once the page is drawn nothing on it moves (the browser's own layout-shift record, the Owner, an Admin and the Crew at 375 and 1280), except the masked amount by 4 px when the ₹ sign's font arrives on a first visit.

## Not touched, on purpose
Approvals, Tasks, Calendar and the task page (their own passes). v7.5's reminder card will sit on Today: nothing here takes its place.

## Next
See PROGRESS for the one-line state.
