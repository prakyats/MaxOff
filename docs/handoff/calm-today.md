# calm-today: handoff

Branch `calm-today`, from `main` 3fce092. **The calm Today** (owner-approved 22 Dec 2026, version A of the real-screen sample): the Owner's Today, the Admin's Today and the Crew's My Day. Its own release, after the crash fix and the small fixes. PRODUCT §4.7 "The calm Today" is the rule; this file is the build.

**The Owner's direction:** the Owner's row is a name and the one fact that drives the decision; an Admin's is a name, when and who; the Crew see everything they need to turn up and deliver. Nothing twice; what a row leaves off is one tap in; what waits, is late or is money is never hidden. First names in lists, full names one tap in.

## What changed, by screen
- **Owner** (`today/owner-today.tsx`): Needs you → Attention → Attendance and revenue (one line each, `today-glance`) → Team today → This week. Rows are `CompactLine` (`core/ui/composites/compact-line.tsx`): one line from 26 rem, two under it; a longer name or fact ends in “…”, except at very large text. The rows' words live in the domains: `pendingDetail`, `earlyLeavePreviewDetail`, `noteDetail` (attendance), `pendingLeaveDetail` (leave), `claimDetail` (expenses), `approvalFact` / `ownTaskFact` (tasks), `riskWords().fact`, `attendanceFacts`, `todayRevenueLine`.
- **Admin** (`today/admin-today.tsx`): when and who under a task's name (`rowMeta` with `eventDayTime`, `notNotedMeta`), no state chip; a client says one fact; a deliverable its client. Two reads fewer (the clients' progress and their client labels).
- **Crew** (`my-day/page.tsx`, `tasks/own-week.ts`): "With Meera, Kiran" and the brief on the row (`withPeople`, `rowBrief`), This week without what the list says (`withoutSaid`). The brief comes with the list's own read (`listOpenTaskRowsWithBriefs`): no read added.
- **Everyone today** starts with who didn't end yesterday; a row says "Stayed past end time" (Today no longer counts it).
- **Back:** `today/back.ts` (`FROM_TODAY`) on By Admin, Revenue, Thresholds, Notifications and the client items list.
- **Loading rows:** the Needs you and Client work boundaries draw the rows' own words as bars (`ApprovalRowSkeletons` with words, `skeleton-words`), so a name that wraps on a phone moves nothing. The loading screen itself draws a number of rows.

## Reads
Owner: none added. Admin: two fewer. Crew: none added (the same list read carries the brief). No migration, no pgTAP change, no permission change. Money: the revenue line reads nothing until Show (as before).

## Tests
- `e2e/today-calm.spec.ts` (working-hours projects: 1280, 375, 430): every fact taken off a row is opened with a tap and Back returns to the same place; long lists counted right; the loading rows' height; 200 % text. It scrolls by hand (`scrollByHand`; must-know "A test of Back's place").
- Edited for the new rows: `dashboards`, `today-v32`, `owner-review`, `team-today` (seven people of its own), `client-work`, `revenue-daily`, `loading-screens`, `back-link`, `working-hours`.
- Unit: `today-rows`, `compact-line`, `people-board`, `attention-rows`, `week`, `items`, `review`, `notes`, `claims`, `hours`, `format-time`.
- The builder's walk: `e2e/walks/calm-today.walk.ts` (Preview → `walk`, `also=calm-today`, one run per role; read-only).

## Not touched, on purpose
Approvals, Tasks, Calendar and the task page (their own passes). v7.5's reminder card will sit on Today: nothing here takes its place.

## Next
See PROGRESS for the one-line state.
