# leaving-list: handoff (26 Dec 2026)

Branch `leaving-list`, on `phase-v55` 165a1fe1 (v4.34.0). **"When somebody leaves": the Owner's Deactivate window also moves the person's open tasks and says what still waits.** The Owner approved the pictures on 26 Dec 2026 ("Yes, build it so"); WORKFLOWS §1a holds the rules. One expand-only migration, `20261226120000_leaving_list.sql`. No new permission key, no new read on any page.

## What it is
- **The window** (`team/components/deactivate-member-dialog.tsx`): clients and freelancers as before (a client that isn't active says so), then open tasks (`leaving-list.tsx`: one choice for all, or per task), the checks that come to the Owner, what still waits with a › each, and today's day. Words and rules are pure in `team/domain/leaving.ts`.
- **One read as it opens:** `GET /api/team/leaving` → `member_leaving()`. Counts, never an amount.
- **One tap, one transaction:** `member_leave()` moves clients, freelancers and tasks, then runs `member_deactivate()`. Refused, nothing has moved. A list that changed meanwhile is `CONFLICT`: the window reads again and keeps the choices.
- **Choices** live in memory (`kept-choices.ts`) while a › line is opened; Cancel, ✕, back, a done deactivation or a reload forget them.
- **The buttons stay in reach** only while this window is taller than the screen; otherwise its footer is the one it always had.
- **"left"** behind a name on an open task (task page, Edit task), for the Owner and Admins. Remind skips who has left for everybody, "Waiting for …" for the Owner and Admins.
- **Reopened tasks:** `task_reopen` and `task_submit_done` drop a checker who is no active Admin any more; the Owner is told.
- **One alert** `tasks_handed_over` per new person: push, never email; its group is `tasks`.

## What each role may do
| | `member_leaving` | `member_leave` | reads "left" |
|---|---|---|---|
| Owner | yes | yes, never themselves | yes |
| Admin | `FORBIDDEN`, their own row too | `FORBIDDEN` | yes, on tasks they see |
| Crew | `FORBIDDEN`, their own row too | `FORBIDDEN` | no |
| Freelancer | has no sign-in | has no sign-in | – |
| Deactivated | `UNAUTHENTICATED` | `UNAUTHENTICATED` | – |
| Signed out | no execute | no execute | – |

pgTAP 270 (each role, each path of a move, all or nothing, the alert, the reopened task) and 271 (two windows at once, on two real connections).

## The functions re-created from their last definition
`task_reopen` from `20260930050132`, `task_submit_done` from `20261225201000` (v5.5): each has one block added and no line removed or changed. `report_people_v2` likewise. **If `main` brings a newer definition of any, re-create it again from that one.** `member_deactivate`, `client_hand_over`, `member_set_coordinator` and `task_update_assignment` are untouched, so the build before this one works on the new database.

## Compared with the approved pictures
Same rows, words and places. Kept differences: "1 pm" no longer breaks between two lines, and the alert says the Owner's first name, as every alert does. With nothing open the window is the old one to the pixel, laptop and phone. Not in the pictures, from the Owner's answers: "hasn't started today" and "is on leave today"; a taker on leave at a shoot's time. While the window reads there is one more "Checking what … has open…" line for a moment.

## Decided here
- Somebody already on the task who takes it over notes it afresh; somebody who led it all along keeps their note.
- A task whose leader had left before is led by whoever takes the leaver's place.
- The tasks the person checks do not count their own.
- The alert about clients that `client_hand_over` writes to the person leaving stays as it was.

## The review of 124dfc2a (26 Dec), mended
The busy rule is one function, `app.leaving_busy`, read by the window and recorded by `member_leave` (`task_warnings`): an hour without an end, half days said as such, nothing once the shoot is over. A task given to somebody else while the red button runs is `CONFLICT`. A split day is one request and one line. "Days to approve" opens the month of the oldest. Only a deactivated person has left. Whoever stays on a task whose lead changes gets one alert: "Task changed" for one, one row for several. A day still open from yesterday is said until the cutoff. `report_people_v2` (third re-created function, from `20261225201000`, one condition added) leaves a hand-in from before the assignment out of "First handed in". On the phone the buttons let go while the keyboard is open; a › line to the person's own tab replaces; a list that can't be read has "Try again"; "Waiting for …" at the top skips who has left, for the Owner and Admins; the Crew read what they always read. Their tests: pgTAP 271 and 272, `handover.spec.ts`.

## Waits for the Owner's word: the last commit
Two lines, in a commit of their own on top of everything else: "Farah has left. Choose who leads it." as a task's main line, and asks to leave early in "Still waiting for you" ("Leaving early", "Left early, not answered"). **Not approved yet.** The commit also changes the migration, so it goes in or is dropped before the migration is applied anywhere; without it, the branch ends one commit earlier and is complete.

## Tests
`e2e/handover.spec.ts` "the leaving list" (1280, 375 and 430), `team/tests/leaving.test.ts`. The walk: `leaving-list-items` (people for the Owner's own walk), `leaving-list` (the script's), `leaving-list-clear`. On staging they make freelancers "Walk …" only: no sign-in, no email.
