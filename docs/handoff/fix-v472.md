# fix-v472: handoff

Branch `fix-v472`, from fix-v471 (a8ea1e5, the prefetched-rows tab-title test), with `main` merged after #234 (d8c0fa8). Scope: the Owner's audit of 19 Dec 2026, as the advisor briefed it.

## Items
1. **Clients list counts.** Done. `client_work_counts(on_date)` (migration `20261219112029`, security invoker, pgTAP 190) counts each client's open deliverables in **any** cycle, not only the current period. It no longer subtracts cancelled items twice. `clientWorkLine` reads "N open · d/t done", or "N open" when the period has nothing planned.
2. **Reports: the red outside-period line.** Done (`client-deliverables.tsx`, `text-danger`).
3. **Hidden clients with work.** Done. Under the Clients list, "+N other clients with open work (1 Draft, 1 Paused)" (`otherClientsWithWorkLine`). One tap shows every state. DataTable gained a `below` slot.
4. **Approvals: Approve in the task review sheet.** Done. Forest Approve (the row's own path, with Undo) beside a neutral "Request changes…".
5. **The back link's address.** Done. The link carries the address of the page its label names ("Everyone today" → `/today/people`).
6. **One-cycle line.** Done. A project with nothing planned this cycle but open work from another reads "Nothing planned in this cycle yet · still open from another cycle:".
7. **Person summary spacing** before Review. Done.
8. **The All tasks title column** keeps its words (min width, wraps). Done.
9. **To-approve rows on Tasks.** Waiting on the advisor: (i) a copy fix in this release, (ii) a real-render sample for the layout.
- (a) **Priority only for High and Urgent** on the task page. The skeleton drops its priority bar.
- (b) **The pending attendance chip** on Approvals → Attendance is neutral for an on-time Present (`pendingNeedsNoLook`). A proposed absence, a late start, a half day, a day off or a leave choice keeps amber. The Today preview rows have no status chip. `status-tones.ts` is untouched.
- (c) **Reports wording:** "Sent back for changes" and "Late finish notes", with the Owner guide. Left for the advisor: the Crew's "overtime note" wording, the export header, the EOD "Overtime:" line.

## Specs
`clients.spec` (the hidden line, then a tap shows all states, then "2 open"), `task-lists.spec` (Approve from the sheet), `motion.spec` (the back link's href, both ways), `task-page.spec` (no priority on Medium; the layout test uses a High task), `reports-glance.spec` (the new words). Unit: client-work, clients, attendance review.

## Walk script (laptop 1280 and phone 375)
1. **Owner, Clients.** With a Paused client that has open work, the Active list ends with "+1 other client with open work (1 Paused)". Tap it: All states, and the client shows "N open".
2. **Owner, a client page.** A project with nothing this cycle but open work from last month says "Nothing planned in this cycle yet · still open from another cycle:" over that work.
3. **Admin and Owner, Approvals → Tasks.** Review a task: Approve (green) and Request changes… (neutral). Approve closes the sheet and offers Undo.
4. **Owner, Approvals → Attendance.** An on-time Present reads grey. A late start or a proposed absence reads amber.
5. **Owner, Reports.** The Tasks card says "Sent back for changes". Team and Month say "Late finish notes".
6. **Every role, a task page.** A Medium task shows no priority. A High one shows "High priority".
7. **Owner, People.** From Today → Everyone today, open a person. A long-press on "‹ Everyone today" previews Everyone today.

## Walk rehearsed by the builder (19 Dec 2026)
All steps passed, with a scripted browser (Playwright, real taps and waits) on a local production build (no staging credentials for builders; advisor, option c): steps 1, 2, 4, 5 and 7 as the Owner; step 3 as the Admin then the Owner; step 6 as Owner, Admin and Crew; each at 1280 and 375. 12/12.
Local only: the client logo specs (clients.spec:364 and :814) need Supabase storage, which the local stack doesn't run; untouched here.

## Next
Push approval with the full sha → PR → one full run → READY. Item 9 per the advisor.
