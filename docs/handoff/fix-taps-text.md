# fix-taps-text (v4.10.2 "Every tap counts", 22 Dec 2026)

Bug fixes only: no screen redesigned, no read, permission or money changed. Two expand-only migrations (hand-in's Put
back; the timer of the Owner's 08:00 message, `owner-morning-message.md`). Nothing reaches GitHub without the advisor's "push approved fix-taps-text <sha>". The Owner's walk:
`fix-taps-text-walk.md`; the notes: `docs/RELEASE-NOTES.md`, v4.10.2.

## What it holds, and how each was proven
"Main" is 2d438499 on the same machine.

| What people met | Cause and fix | Main | Here |
|---|---|---|---|
| **The first taps on a phone were held up** | What loads after a page evaluated in one busy stretch under them; the parts now take turns, what can be tapped first, the live bell last (`core/ui/lazy/idle-queue.ts`). A row of More paints before its sheet closes | 3 of 165 taps over 200 ms, max 240 (375 px, CPU ×4) | 0 of 120, max 168; through More 112 → 72 ms |
| **A quick tap showed an empty page** | Next's router took a missing page for its content: one line in `patches/next@16.3.5.patch` (the owner's OK is in ADR-0018) | 36 of 48 taps empty | 0 of 48 |
| **A mouse press held while the page arrives did nothing** | The loading screen's back control is a new element once the page is in; the head script clicks its replacement once (`press-replay.ts`) | lost | `held-press.spec`, three widths |
| **Mark done on a deliverable shown, never sent** | The Undo's sender was made in an effect; a tap can come before it. It exists from the first render (`useDelayedSends`) | 4 of 4 lost | 40 of 40 sent |
| **Approve, Approve all or Mark done lost on a reload** within the 6 seconds | Sent as the page goes, it came back from the service worker to a page that was gone. Sent at `beforeunload` (`onLeaving`). The new page can be read just before the decision is recorded, so it reads itself again a second later (`sentAtLeaving`) | marks: at least 12 of 30 lost; Approve all: 3 of 8 | 0 of 60; 0 of 6 |
| **Large text on a phone** cut This week, risks, End of day's chips; a chip's dot sat on its first letter; the Clients line pushed the page wide; two long button labels ran out of their buttons; "Nothing planned" squeezed a client's name in the Client work report | Wrapping by container size in rem, never at normal size | `mobile.spec`: long words 6 of 6 red, buttons 5 red, the report red | 30 of 30; 110 of 110 |
| **Chat lost the start of the next message** | The box was emptied again when the answer came (the v7.0 builder's patch and check); a refused message took its place, and now goes back above it | red | green |
| **A claim or note being typed disappeared** when the first one came in behind it | The form belonged to the empty list's button; it is the tab's now (the v7.0 builder's patch and check) | red at every width | green |
| **Hand-in** | `handin-put-back` (the Uploads backend builder): a Put back always ends; Google's daily limit waits; a freelancer's coordinator. On top, at the advisor's word: Put back also brings back a file renamed or moved in Drive | | their check, and the full CI run |

**The reload loss, without any MaxOff code** (a page and a service worker of my own, 20 reloads each): Chrome delivered 4 of 20
sent at `pagehide` and 20 of 20 at `beforeunload`; Safari's engine (WebKitGTK 2.52) all of both. So iPhones never lost one.

**Nothing changes at normal text size:** every element of 134 role screens (Owner, Admin, Crew; 1280 and 375 px; 53,926 elements)
compared with main: no status chip moved. The only differences are wrappers with the same box, and main against itself differs as
much. **Approve was never lost by an early tap:** its effects run in the same turn as the row; only Mark done was reachable.

## The database tests: which files would have gone red, and when
Main's own files, run on a database whose clock was set to each of the 99 days from 23 Dec 2026 to 31 Mar 2027:

| File | Red on | Why |
|---|---|---|
| `69_cycle_generate` | **every day from 1 Jan to 28 Feb 2027** | It counted every cycle that starts on the next 1st, and 1 Feb and 1 Mar are Mondays, when the weekly cycles start too |
| `71_client_work_escalations` | 31 Dec, 31 Jan, 28 Feb, 31 Mar | The month ends inside its simulated mornings |
| `127_w7_on_hold` | 31 Dec, 31 Jan, 28 Feb, 31 Mar | The same |
| `153_v302_no_date_nudge` | the last two days of each of these months | Its dated deliverables, due on the month's last day, turn overdue inside the test |
| `160_v37_report_tasks_month` | 29 Dec, 31 Jan, 28 Mar | With a second organization in the test, its own working-day count no longer knew the weekly day off |
| `183_v314_admin_reports` | 31 Dec, 31 Jan, 28 Feb, 31 Mar | Two deliverables fall due on the same day, and the tie was broken by title |

With this branch's files every one of the 99 days passes.

Also: 61, 69, 70 and 71 could deadlock with a scheduled job at any time (`drop trigger` while holding the jobs' tables; seen on 71,
18 Dec); 81 and 126 could count a job's row. `tests/pgtap-job-locks.test.ts` keeps every file to the rule. In the browser,
`calendar.spec` "installed: back closes New task" went red when a day three working days ahead falls in the next month.

## Read with other branches
- **Main c4de3b8f is merged in**: v4.10.1 as it shipped, without the New task form change, so `task-form-dialog.tsx` and
  `tasks.spec.ts` equal main's. `task-form-still` comes in only if it is green by 23 Dec 10:00.
- **`idle-queue.ts` reports a part that did not load** (`reportLazyFailure`), so `AfterPage` and the live bell do not.
- **calm-today** redraws rows this branch touches (`day-blocks.tsx`): keep `mobile.spec` "large text with long words".
- **The CI builder** has the other flaky-spec fixes (`fix-flaky-specs`). New specs here: `quick-tap`, `undo-sends`, `held-press`.

## Left for later (IDEAS, 22 Dec)
- **The notifications band still holds the app back when its own file stalls.** The crash fix does not change that. The one-line idea
  in IDEAS was tried and is worse: taps are taken, then wait for the file. The right fix is the More button's stand-in, about 40
  lines, and it gains little: that file is one of about twenty the page needs before it answers a tap, all kept after the first load.
- A plain "Loading" can show for a moment before a screen's own outline.
- Reports moves 20 px on a phone when "Most open" names two people; a decision that fails after its list was left says nothing.

## The independent review (22 Dec, one reviewer, the whole branch)
One must-fix and four smaller points, all settled in the branch; nothing private found.
| Found | Now |
|---|---|
| After a pause for Google's limit, files the server did not know yet could fill the queue and hold the others back | the ones the server knows go first (`hold.ts`, `hold-many.test.ts`: red without it) |
| After Approve and a reload the decided row could be back in the list | the page reads itself again |
| A refused chat message replaced what was typed since | both are kept |
| The bell's timing test depended on the machine's speed | both moments are read on the page's clock |
| "Never blocked" in the notes, and a download that hangs kept its turn | "never for good"; a turn ends after two seconds |

## Checked
- **`pnpm check` on the final contents**, on a fresh database (e38341df; only the walk's scripts and this file changed after
  it): typecheck, lint, format, 3,864 unit tests, 9,231 pgTAP assertions, build, budgets.
- **The last pieces' database tests** (55, 64, 145, 186, 188, 204) also on ten awkward dates, month ends and Sundays: all pass.
- **Browser, three widths.** A wide run before main came in: 1,648 passed, 13 red, all explained: 8 needed file storage, 3 met
  other specs' leftovers or a line that is short on main too (IDEAS), 1 was two workers sharing one task, 1 was a real fault of
  main's (the client's name in the Client work report), fixed. Then the touched specs on the final build: 757 passed, 148
  skipped by design, and one red that only two workers side by side can make (one removes the other's task; 24 of 24 with one
  worker, as CI runs it). With file storage: hand-in 33 passed, the client logo and receipts too, also run by the Uploads
  backend builder.
- **Red without the fix:** the three tests the review added fail on a build without them; the refused chat message, the
  report's name and the large-text rows also fail on main.
- **`e2e/walks/v4102.walk.ts`** on the local build as Owner, Admin and Crew, and `v4102-items.walk.ts`, which makes what the
  Owner's walk needs on staging (staff, then owner, then staff).
