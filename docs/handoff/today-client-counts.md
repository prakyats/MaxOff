# today-client-counts: handoff

Branch `today-client-counts`, on `main` 7dce9d4d (the calm Today and the Drive connection). Small, and it goes out with the month close, whose builder joins it: no push of its own.

**Why:** on 17 December 2026 the owner said of an Admin's My clients on Today: "just show them their clients and number of open tasks and number of deliverables done as it is so that they have a summary". The calm Today's row said one fact only (what is overdue, else how much is open). What he settled goes back.

## What changed
- **The line** (`today/client-counts.tsx`, `ClientCounts`): what is overdue first (the calm rows' red dot and words), then "2 open tasks" and "Deliverables 4/6 done", the words v4.10.3 had. One line under the client's name on a laptop and at 375 px; on a narrower phone or at large text a count moves down whole and the "·" stays with the words before it. The chip and "2 open" at the end of the row are gone.
- **The rules, as they were:** `progressByClient` and `clientProgressLine` (`modules/client-work/domain/projects.ts`), `openTaskWords` (`modules/dashboards/domain/today.ts`).
- **One read back:** the running months of the working projects (`readClientProgress`, `GET project_cycles`). The other read the calm Today dropped, the client labels, stays out: no row names a client from it. The pull request must declare it:

```speed-ab-reads
+ [admin] GET /rest/v1/project_cycles
```

- The loading picture stops above My clients, so nothing in it changes. PRODUCT §4.7, the guide (an Admin's Today, two sentences) and the release notes say it.

## Tests
`client-counts.test.tsx`, `items.test.ts`, `today.test.ts`; `e2e/today-calm.spec.ts` (an Admin's day: "1 overdue · 2 open tasks · Deliverables 0/7 done").

The same spec's double-size text check now measures only the words that are seen, and My clients' line too. It had counted the name an Attention row keeps for screen readers (one clipped pixel), so it went red at 375 and 430 px when the dashboards' tests had left tasks with long names on the same database. Nothing on the screen ran past its card.

## Extra work on a phone (a live fault, 23 December, its own commit)
The answer on an extra work note never wrapped, so "1 comp leave granted · use by 31 Dec · Counted as a day worked" made the whole page 457 px wide on a 375 px phone: the bottom menu left the screen and the Add note form was cut on the right. The answer now takes at most the row's width and wraps, its dot on the first line (`extra-work-notes-list.tsx`). Every other answer is where it was. `e2e/extra-work.spec.ts`, "a long answer on a note wraps": red at 375 and 430 px without the fix.

## For the walk (one step, as the test Admin)
**Open Today, down to My clients** → under each client: what is overdue, if anything, then how many tasks are open and how many deliverables are done.
