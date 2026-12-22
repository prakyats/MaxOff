# fix-taps-text (v4.10.2 "Every tap counts", 22 Dec 2026)

Bug fixes only: no screen redesigned, no read, permission or money changed. Two expand-only migrations (hand-in's Put
back; the timer of the Owner's 08:00 message, `owner-morning-message.md`). Nothing reaches GitHub without the advisor's "push approved fix-taps-text <sha>". The Owner's walk:
`fix-taps-text-walk.md`; the notes: `docs/RELEASE-NOTES.md`, v4.10.2.

## What it holds, and how each was proven
"Main" is 2d438499 on the same machine.

| What people met | Cause and fix | Main | Here |
|---|---|---|---|
| **A tap on a row of More was slow to show** | Its sheet closed inside the tap; now the tap paints first (`more-sheet.tsx`) | CI: median 112 ms | 84 ms |
| **A quick tap showed an empty page** | Next's router took a missing page for its content: one line in `patches/next@16.3.5.patch` (the owner's OK is in ADR-0018) | 36 of 48 taps empty | 0 of 48 |
| **A mouse press held while the page arrives did nothing** | The loading screen's back control is a new element once the page is in; the head script clicks its replacement once (`press-replay.ts`) | lost | `held-press.spec`, three widths |
| **Mark done on a deliverable shown, never sent** | The Undo's sender was made in an effect; a tap can come before it. It exists from the first render (`useDelayedSends`) | 4 of 4 lost | 40 of 40 sent |
| **Approve, Approve all or Mark done lost on a reload** within the 6 seconds | Sent as the page goes, it came back from the service worker to a page that was gone. Sent at `beforeunload` (`onLeaving`). The new page can be read just before the decision is recorded, so it reads itself again a second later (`sentAtLeaving`) | marks: at least 12 of 30 lost; Approve all: 3 of 8 | 0 of 60; 0 of 6 |
| **Large text on a phone** cut This week, risks, End of day's chips; a chip's dot sat on its first letter; the Clients line pushed the page wide; two long button labels ran out of their buttons; "Nothing planned" squeezed a client's name in the Client work report; a time in Team today ("10 – 11 am", never broken) ran off the screen beside a long name, and only while that booking was on or still to come: found by the tests' night run | Wrapping by container size in rem, never at normal size | `mobile.spec`: long words 6 of 6 red, buttons 5 red, the report red | 30 of 30; 110 of 110 |
| **Chat lost the start of the next message** | The box was emptied again when the answer came (the v7.0 builder's patch and check); a refused message took its place, and now goes back above it | red | green |
| **A claim or note being typed disappeared** when the first one came in behind it | The form belonged to the empty list's button; it is the tab's now (the v7.0 builder's patch and check) | red at every width | green |
| **Amounts on Revenue lost their last digit on a laptop**, from ₹1 lakh | the column was narrower than the amount (the month close builder's commit, `fix-revenue-amounts.md`) | red | green |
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

Also, tests of main's that could turn red by chance, each fixed at its cause with its limits unchanged: `handin.spec` "Leave out
while uploading stops it at once" (2 of 16 rounds on main: the fake Google finished a file whose session had been cancelled);
`sidebar-rail.spec` "the move" (below); `pre-hydration.spec`'s held taps (the box of a loading screen's control, read just as the
page took its place, is empty); `reports-glance.spec`'s narrow card (its size read before the brief was shown). 61, 69, 70 and 71 could deadlock with a scheduled job at any time (`drop trigger` while holding the jobs' tables; seen on 71,
18 Dec); 81 and 126 could count a job's row. `tests/pgtap-job-locks.test.ts` keeps every file to the rule. In the browser,
`calendar.spec` "installed: back closes New task" went red when a day three working days ahead falls in the next month.

## Read with other branches
- **Main c4de3b8f is merged in**: v4.10.1 as it shipped, without the New task form change, so `task-form-dialog.tsx` and
  `tasks.spec.ts` equal main's. `task-form-still` comes in only if it is green by 23 Dec 10:00.
- **calm-today** redraws rows this branch touches (`day-blocks.tsx`): keep `mobile.spec` "large text with long words".
- **The CI builder** has the other flaky-spec fixes (`fix-flaky-specs`). New specs here: `quick-tap`, `undo-sends`, `held-press`.

## Left for later (IDEAS, 22 Dec)
- **The notifications band still holds the app back when its own file stalls.** The crash fix does not change that. The one-line idea
  in IDEAS was tried and is worse: taps are taken, then wait for the file. The right fix is the More button's stand-in, about 40
  lines, and it gains little: that file is one of about twenty the page needs before it answers a tap, all kept after the first load.
- A plain "Loading" can show for a moment before a screen's own outline.
- Reports moves 20 px on a phone when "Most open" names two people; a decision that fails after its list was left says nothing.

## The reviews (22 Dec: one of the whole branch before the push, the advisor's second after it)
All settled in the branch; nothing private found.
| Found | Now |
|---|---|
| After a pause for Google's limit, files the server did not know yet could fill the queue and hold the others back | the ones the server knows go first (`hold.ts`, `hold-many.test.ts`: red without it) |
| After Approve and a reload the decided row could be back in the list | the page reads itself again |
| A refused chat message replaced what was typed since | both are kept |
| Google's passing limit for one user was read as its daily one: 300 photos would have taken 121 minutes instead of 4, and told the Owner so | only Google's exact sentence is the daily limit (`refusals.ts`) |
| A hand-in file left out while it waited, or on another device, came back by itself (in mid-upload on main too) | the page names the file it asked for before, and the server refuses one that was left out (`startFile`, `handin-adder.tsx`); no SQL changed |
| "Never blocked" and "always saved" in the notes | "never for good"; "saved even if you refresh or move to another page" |

## The first push (8b042f14, 22 Dec 21:22 IST) and what its run taught
CI run 51101593930: 13 of 15 browser shards, database, build and speed green (every route within 27 ms of main, reads identical).
Two reds:
- **`phone-inp.spec` [mobile]: the first tap on More took 264 and 224 ms** (Owner and Admin; 200 is the limit). Mine: a queue that
  loaded the parts that come after a page one by one put them under the first finger. My machine was too fast to show it. The queue
  is out (IDEAS has its numbers and the conditions for a next try). With the processor slowed seven times, in turn on one machine:

  | First tap | Main | This branch |
  |---|---|---|
  | More, Owner | median 200 ms, 10 of 21 over 200 | 96 ms, 6 of 21 |
  | More, Admin | 112 ms, 2 of 21 | 112 ms, 5 of 21 |
  | All of `phone-inp`'s taps | 168 ms, 12 of 57 | 152 ms, 8 of 57 |

  The CI builder measured it again on another machine (bfe513f4 against main f2212d4a, 152 taps a side, four times slowed): a row in
  More 152 → 88 ms, over 200: 3 → 0; the More button 2 → 0; the bar's tabs 12 and 14 of 88, no difference.
- **`sidebar-rail.spec` "the move…" [desktop]**: the test's, the same on main. It counted the frames of the closing move while the
  page's late parts were still loading. It waits for them now; its limit is unchanged.

The walk on that preview met React's error 419: main's too, and harmless (IDEAS, 22 Dec).

## Checked
- **The whole check on the final contents**, on a fresh database: typecheck, lint, format, unit, pgTAP, build, budgets.
- **The database tests** of the last pieces also on ten awkward dates, month ends and Sundays: all pass.
- **Browser**, the touched specs at three widths, and hand-in, receipts and logos with file storage.
- **Red without the fix:** the reviews' tests fail on a build without their fixes; the refused chat message, the report's name,
  the amounts on Revenue and the large-text rows also fail on main.
- **The builder's walks:** `v4102` (nothing saved), `v4102-steps` (the steps that save something, on things of its own, in four
  turns: Crew, Owner, Crew, Owner; the last one cancels them), `quick-tabs` (step 1 counted, to compare two previews), and
  `v4102-items`, which makes what the Owner's walk needs on staging.
