# your-answers: handoff (v4.25.0)

Branch `your-answers`, on v4.24.0 (`weak-signal-clear-late`). Nothing pushed. The Owner's answers of 24 Dec 2026, and what the walk of the calm Clients (v4.21.0) found. Each piece is its own commit with its author's test.

| Piece | Where | Its test |
|---|---|---|
| New task on a laptop: the first type chosen hands the cursor on to Title; a press on an empty place leaves it there while Title is empty | `task-form-dialog.tsx` | `type-first-tasks.spec.ts` "the type chosen, on with Title" |
| "Stuck", with no stage ticked: since the cycle's start or since it was made, whichever is later; work carried on from an earlier cycle: its cycle's start | migration `20261224142000_v425_stuck_from_its_own_day`: one expression in seven functions, each its newest body; `sitLongest` (`client-work/domain/kpis.ts`), the Admin's "Where your deliverables sit" | pgTAP 255; `items.test.ts`; 220's fixtures are now made at their month's start |
| The 8 am reminder on a deliverable's day: Active clients only | migration `20261224140000_v416_due_today_active_clients` | pgTAP 225 |
| The Calendar's day and Week name who has since left, before they left (the Owner only) | `calendar/page.tsx`, `calendar/domain/crew.ts`, `team/data/members.ts` (`members` in place of `member_directory`, one read for the page and New task's form: `readTeam`) | `calendar.spec.ts`, unit |
| A person's Month counts what its tap opens | `people/[id]/month/page.tsx`, `tasks/domain/person-counts.ts` | `owner-review.spec.ts`, unit |
| Reports: long names whole | `tasks-by-person.tsx`, `month-summary.tsx`, `expenses-to-pay-card.tsx` (`docs/handoff/reports-names.md`) | `reports-glance.spec.ts` |
| New project's form as soon as its code is there | `new-project-button.tsx` (`tapPart`) | `windows-at-once.spec.ts`: the page's timers taken away, so any wait turns it red |
| Every window behind a ⋯ is asked for as the ⋯ is reached (mouse, keyboard) or opens, not by the tap on its line (the owner's walk 2, 24 Dec 2026: 0.28 to 0.43 s of empty screen at a first opening) | `DropdownMenu`'s `ahead`, `reachedFor` (`press-on-lift.ts`), `WhenShown` for a phone's sheet of actions; the Done sheet and Add deliverable are a `tapPart` too | `windows-at-once.spec.ts`: from the tap on no script is asked for, every line of a task's, person's, client's, project's and deliverable's ⋯; a new line has to be named there |
| The line under Billing history whole; + Date in the middle of its row | `billing-history.tsx`; `ListRow`'s `actionsAcross` | `billing.spec.ts`; `client-overview.spec.ts` |
| Leave requests, a person's leave and Expenses on a laptop: one set of columns | `plain-list.tsx` (`PlainGroups`, `inColumns`) | `leave.spec.ts`, `expenses.spec.ts` |
| A long sign-in email goes on at the @ | `person-facts.tsx` | `team.spec.ts` |
| The keyboard's focus stops clear of the top bar, a list's heading row, Work / Chat and, zoomed, the bottom bar; Me's rings are whole; "In" at 4.5 to 1 | two rules in `globals.css`; `setting-row.tsx`, `me/rows.tsx`; `--day-in` | `focus-in-sight.spec.ts`, `me-focus.spec.ts`, `tint-contrast.test.ts` |

**Reads:** the same number everywhere. Two are swapped for another: a person's Month asks `GET tasks` in place of `report_people_v2`; the Owner's Calendar asks `members` in place of `member_directory`.

**Decided by the Owner, 24 Dec 2026:** each piece above that changes what somebody reads. Dropped on the same day: New task opening where its left half will stand (`08430c0c`): "it shouldn't look odd".

**Left alone:** a letter typed on the closed Type field picks a type and the cursor stays on Type: moving it would send the rest of the word into Title. What a stage took (`report_stage_durations`) counts a first stage from the cycle's start; a question for the Owner, in `docs/IDEAS.md`. The focus is still hidden by the task's Work / Chat bar on a laptop zoomed to the phone's layout, and by the "Turn on" band at a window's foot (IDEAS). Seven functions carry the "stuck" expression, and one change had to touch all seven: a shared helper would be the next step if the rule moves again.

**The walk:** `e2e/walks/your-answers.walk.ts` as owner, admin and staff, after `calm-clients-items` as admin and as owner. It only looks.

## Nothing lost
| What was there | Now |
|---|---|
| New task: its window, size, place, fields, what choosing a type clears, Discard | the same |
| Stuck: the rows, days, colours, order, Who to ask, the counts | the same rule but for work with nothing ticked that was added after its month or week began |
| The reminder on a deliverable's day: when, once, whom, its words | the same, for Active clients |
| The Calendar for an Admin and the Crew; the Owner's Month, a leave after somebody left as well; Today; People | the same |
| A person's Month: the line, its overdue in red, its tap, Back | the same; the count is of what the tap opens: higher with tasks they help on, lower with tasks on hold |
| Tasks by person, Month: columns, order, figures, the tap; the names the Team card shortens on purpose | the same |
| New project: its form, its lists read ahead, Try again, words kept | the same, sooner |
| Billing, the missing dates, Leave requests, Expenses, a person's card, Me: every word and button | the same |

## What works differently, and whose yes
| Change | For | Yes |
|---|---|---|
| The cursor goes to Title | Owner, Admin, laptop | the Owner, 24 Dec |
| Stuck counts from the later of the two days | Owner, Admin | the Owner, 24 Dec |
| The reminder for Active clients only | Admin | the Owner, 24 Dec |
| The day and the Week name who has since left, on the days before they left | the Owner | the Owner, 24 Dec |
| A person's Month counts what the tap opens | the Owner | the Owner, 24 Dec |
| Names whole, the strip of days a little narrower | the Owner | the Owner, 24 Dec |
| "In" a little clearer | the Owner | told beside the walk |
| Columns, + Date, the Billing line, the email, New project's wait, the keyboard | whoever sees them | faults put right, in the release note |

## Added after the walk of v4.24.0: a dead signal never takes the page (24 Dec, by v7.0's builder)
Cause: `refresh-on-return.ts` read the screen again on a return, also with no signal, and Next loads the whole page when that fails.
- **One way for everything the app reads by itself:** `core/ui/navigation/own-reread.ts` (`useOwnReread`), held by the lint rule
  `maxoff/own-reread`; `rereadPage` (`core/upload/sending.ts`) always asks MaxOff first now. ARCHITECTURE §14.2 i.
- **An open form with typed words holds it back:** `core/ui/edit/typed-words.ts`.
- **A tab left open over a deploy** loads the new version by itself on its return, as before; with typed words, an edit, an Undo, a
  file or a chat message not sent yet it stays, and shows "MaxOff was updated · Reload" (the advisor, 24 Dec).
- **A name in a list** (Deliverables list, a template's) is saved once by Enter, not twice (on live too: 1 of 16 under load).
- **Two older checks changed, both in `refresh.spec.ts`:** they had the screen read again over typed words, which the settled rule
  now holds back. The words come while the read is on its way instead; what each protects is asserted as before.
- **Left for v7.1:** a signal that dies between MaxOff's answer and the read, or right after a person's own saved change.
- **Request leave's Cancel:** `show-in-layer.ts` brings the buttons under the line with it.
- **Checks:** `e2e/dead-signal.spec.ts` (the first 16 all red on 87a33d39, and one of six for the buttons), `own-reread.test.ts`, `sending.test.ts`.
