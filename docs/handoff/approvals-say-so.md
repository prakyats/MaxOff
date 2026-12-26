# approvals-say-so: handoff (26 Dec 2026)

Branch `approvals-say-so`, on `phase-v55` (v4.34.0, with v4.33.0 in it); goes out with **v4.35.0**. Approved by the Owner on 26 Dec 2026 as on
the sample page, nothing more ("Yes, build it so"). Faults of the live Approvals, found by the independent review of v7.1. No
migration, no permission, no new read, only words MaxOff already had. The guide has one more sentence for the Owner.

| What went wrong | The mend | Red before, green after |
|---|---|---|
| Approve, then another screen: a refusal or a lost answer was said nowhere, and the old count stayed | `approval-group.tsx`: told on the page one is on, with the row's title and subtitle, and that page is read again (`rereadByItself`, `everywhere`) | `e2e/approvals-say-so.spec.ts` |
| "Approve all" was called over at the first lost answer; the days recorded after that stayed in the count | `sendEach` waits for every answer (`routine-batch.ts`); the batch itself tells and reads again, whichever page it is (`batch.ended`) | `routine-batch.test.ts`, `today-routine.spec` "one answer is lost" |
| Approvals did not know of a batch started on Today: its days had a working Approve, whose Undo did nothing | `PendingDaysGroup` starts from the batch's days (`daysInBatch`) and hears how it ends | `today-routine.spec` "within the 6 s" |
| Sent, the same days were offered again until the list had been read | the button waits while a day of the batch is still in the list | `today-routine.spec` "not offered once more" |

## Left (the review's 5, 6 and 8, all live)
- A task handed in again while Approvals stays open stands there as "Approved", locked, until one leaves the screen.
- Several quick approvals: on a phone only the newest Undo can be reached. How the others should look needs a picture and the Owner's yes.
- Approve, then a page that has to load in full: it can be read before the approval is recorded, and stays old until the next change.

## The walk (the Owner; nothing is approved by it)
The approvals' own request is blocked in the browser first: developer tools, **More tools → Request blocking** (Network request blocking), pattern
`*/api/approvals/approve*`, switched on. "Offline" won't do: the other screen would not open either.
`e2e/walks/approvals-say-so.walk.ts` does the same steps on a preview.

1. **Laptop, Approvals.** Tap **Approve** on a WALK line under Leave, and at once **Tasks** in the menu → Tasks opens, and a message says the
   name and the dates of that line, and "Couldn't reach MaxOff, so it may or may not have been saved. Check before trying again."
2. **Back** → the line waits again, with its Approve; the number on Approvals is what it was.
3. **Phone (375),** the same with **Tasks** in the bar → the same message above the bar. Back → the line waits.
4. **Undo as ever.** Tap **Approve** on that line, stay, and tap **Undo** → the line waits.
5. Switch the blocking **off**, reload Approvals → the line still waits.
