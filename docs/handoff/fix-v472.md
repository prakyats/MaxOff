# fix-v472: handoff

Branch `fix-v472`, from fix-v471 (a8ea1e5, the prefetched-rows tab-title test), with `main` merged after #234 (d8c0fa8). Scope: the Owner's audit of 19 Dec 2026, as the advisor briefed it.

## Items
1. **Clients list counts.** Done. `client_work_counts(on_date)` (migration `20261219112029`, security invoker, pgTAP 190) counts each client's open deliverables in **any** cycle, not only the current period. It no longer subtracts cancelled items twice. `clientWorkLine` reads "N open · d/t done", or "N open" when the period has nothing planned. **Owner check fix (19 Dec):** the list's late and Due now use the Overview's rule (`app.deliverable_status` over `app.deliverable_period_date`, migration `20261219130818`): an undated leftover of an ended cycle reads late, not "Nothing due". pgTAP 190 (late equals `report_client_board_v3`'s overdue), unit, `clients.spec` (fails without the migration: "1 open · Nothing due").
2. **Reports: the red outside-period line.** Done (`client-deliverables.tsx`, `text-danger`).
3. **Hidden clients with work.** Done. Under the Clients list, "+N other clients with open work (1 Draft, 1 Paused)" (`otherClientsWithWorkLine`). One tap shows every state. DataTable gained a `below` slot.
4. **Approvals: Approve in the task review sheet.** Done. Forest Approve (the row's own path, with Undo) beside a neutral "Request changes…".
5. **The back link's address.** Not changed, by rule: ARCHITECTURE §14.2 k, "It is a real link to the parent, so it works before hydration (the head script runs the same `backSteps`, carried as source, with the link's `data-back-from`)". The label names where one tap lands (back to Everyone today); the address stays the parent. A first attempt that moved the address broke `back-link.spec` (CI 50489156361) and was reverted.
6. **One-cycle line.** Done. A project with nothing planned this cycle but open work from another reads "Nothing planned in this cycle yet · still open from another cycle:".
7. **Person summary spacing** before Review. Done.
8. **The All tasks title column** keeps its words (min width, wraps). Done.
9. **To-approve rows on Tasks.** (i) Done: a task waiting for your approval shows its state chip only, no "To approve" chip or note. (ii) Deferred to the Owner's UI fixes pass (IDEAS).
10. **Approvals → Attendance "Approve all" = Today's** (owner 19 Dec 2026). Done. `routineSelection` (domain, shared with Today): today's on-time Present days of people with set hours, two or more. "Approve all N on-time days…" (`RoutineApproveAll`) opens the same sheet (person and start time) and sends after the same 6 s Undo by the same `RoutineBatch`, one approve call per day. Every other day stays its own row; fewer than two on-time days, no Approve all. Approvals reads today's hours (Today's board read) only when two or more days could be on time.
11. **The tab on an alert → task.** Done. `TabTitleKeeper` in the signed-in shell: "Task" on a task's address until the task page names itself, "Opening" on `/open`, the last title when the tab has none. It follows the Navigation API's entry change and the head. `tab-title.spec`: alert, back, and a push tap (document load).
- (a) **Priority only for High and Urgent** on the task page. The skeleton drops its priority bar.
- (b) **The pending attendance chip** on Approvals → Attendance is neutral for an on-time Present (`pendingNeedsNoLook`). A proposed absence, a late start, a half day, a day off or a leave choice keeps amber. The Today preview rows have no status chip. `status-tones.ts` is untouched.
- (c) **Reports wording:** "Sent back for changes" for "Revision loops", with the Owner guide. "Overtime notes" stays everywhere (owner correction, 19 Dec 2026).

## Specs
`today-routine.spec` (Approvals: only on-time days in the batch, an exception stays, Undo sends nothing, then the send; installed back closes the sheet at 375/430), `owner-bulk.spec` and `owner-review.spec` (no plain Approve all on Attendance), `dashboards.spec` (no "To approve" chip or note), `tab-title.spec` (alert → task, back, push tap).
`clients.spec` (the hidden line, then a tap shows all states, then "2 open"), `task-lists.spec` (Approve from the sheet), `task-page.spec` (no priority on Medium; the layout test uses a High task), `reports-glance.spec` (the new words). Unit: client-work, clients, attendance review.

## Walk script (laptop 1280 and phone 375)
1. **Owner, Clients.** With a Paused client that has open work, the Active list ends with "+1 other client with open work (1 Paused)". Tap it: All states, and the client shows "N open".
2. **Owner, a client page.** A project with nothing this cycle but open work from last month says "Nothing planned in this cycle yet · still open from another cycle:" over that work.
3. **Admin and Owner, Approvals → Tasks.** Review a task: Approve (green) and Request changes… (neutral). Approve closes the sheet and offers Undo.
4. **Owner, Approvals → Attendance.** An on-time Present reads grey. A late start or a proposed absence reads amber.
5. **Owner, Reports.** The Tasks card says "Sent back for changes"; Team and Month still say "Overtime notes".
6. **Every role, a task page.** A Medium task shows no priority. A High one shows "High priority".
8. **Owner, Approvals → Attendance with two on-time days and a late one.** "Approve all 2 on-time days…" (green) lists both with start times; the late day stays its own row. Approve, then Undo: both back. Approve again: both approved, the late one waits.
9. **Every role, an alert.** Open a task from the bell's history: the tab says "Task · MaxOff", then the task's name, never blank.
7. **Owner, People.** Open a person: the space before "Review" in their summary.

## Walk rehearsed by the builder (19 Dec 2026)
All steps passed, with a scripted browser (Playwright, real taps and waits) on a local production build (no staging credentials for builders; advisor, option c), each at 1280 and 375. Steps 1, 2, 4, 5 and 7 as the Owner; step 3 as the Admin then the Owner; step 6 as Owner, Admin and Crew (12/12 on 645be9f; untouched since). After the last items, on dce3897: steps 4 and 8 together (on-time grey, late amber; Approve all 2 on-time days lists only those two, the late day stays; Undo then nothing sent; again then both approved), step 5 ("Sent back for changes", "Overtime notes" kept), step 9 (a real tap on a bell row: the tab never blank, then the task): 8/8.
Admin and a task they are not on (no approving Admin): "Page not found", correct by permissions.
Local only: the client logo specs (clients.spec:364, :814) need Supabase storage (accepted as environment-only); `reports-glance.spec:522` "overdue from earlier months" is the known local instability (IDEAS, 15 Dec), 2 of 3 on a fresh database.

## Next
Push approval with the full sha → PR → one full run → READY.
