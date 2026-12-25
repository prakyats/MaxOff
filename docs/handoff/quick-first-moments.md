# quick-first-moments: handoff (24 Dec 2026)

Branch `quick-first-moments`, for **v4.32.0**, on `main` with v4.31.0 (Smooth movement); built and measured on v4.22.1's end `d8e3e409`. **No migration, no permission, no new words.** Its own small release.

**Built and taken out again: the page left stays up to 0.8 s (25 Dec).** Instead of the empty "Loading" the page tapped from stood under the progress bar until the next one's outline came. It looked calmer (films in `maxoff_data` 2026-12-25-quick-first-moments), but address and page then differ for that time: Back right after a save, a phone's Back on the home page, More opened meanwhile. With the owner's yes to the film it can be a version of its own (IDEAS). So a tap inside the app to a page of which nothing was fetched ahead shows the empty "Loading" first, as on `main`.

**The tapped line is marked at the tap** (the advisor's find in the film): the menu and a record's tabs took their mark only with the new page; now they do as the phone's bar always did (`marked:`; `tap-feedback.spec.ts`, "is marked at the tap"). One gap is older and the same without this release: a mouse click in the 25 to 75 ms in which the browser takes its picture of the old page is lost (IDEAS, 25 Dec).

**The move.** Joined by hand, both sides kept: the menu button (v4.25.0 fetches a window's code as its ⋯ is reached; here it keeps an early tap), a person's frame (v7.2's Stay until reads start early, for the Owner only), and two outlines in Soft's sizes. v7.0's "Still loading" and its place on Back watch for `loading-state`, `skeleton` and `[data-slot="route"]`: `LateScreen` carries the first two, and the third is unchanged.

## 1. A page's own outline is the first thing there
**The fault.** `(app)/loading.tsx`, the bare "Loading", stood around every page. React sends the outermost loading screen with the first piece and, once that is painted, waits 300 ms before it shows what stands inside it (`FALLBACK_THROTTLE_MS`). So every cold opening began with it: for one frame on a fast line, about 330 ms as soon as the answer paused 60 ms. The same one level down: Company began with the outline of the Settings list, a person's Leave with their first page's. Inside the app a tap to a page not fetched ahead showed the bare one at 90 ms, and the page's own at 386, since most outlines read the member first, to draw the role's own.

**The mend** (ARCHITECTURE §14.1, "A page's own outline is the first thing there"):
- `(app)/loading.tsx` is gone. Nine pages with others under them keep `page.tsx` and `loading.tsx` in `(index)`: Me, Settings, Today, a client's Work, All deliverables, Leave requests, Reports, End of day, a person's Profile. Addresses don't change.
- `<ByRole outline={…} />` (`core/ui/shell/by-role.tsx`) draws an outline for each role and lets the shell show the right one (`viewer-role.tsx`). No loading screen reads anything. (A role cookie was the first idea: not needed, nothing to go stale.)
- The frames of a client, a person and Attendance no longer wait for the member. What differs by role is `RoleSwitch`. **The checks:** a person's frame asked `team.view` itself; that check stands in `loadPerson` and each page, where it also was. The Owner's line under a client's name, and a person's ⋯, ask the viewer themselves. `e2e/role-frames.spec.ts` holds each page and part, per role, down to what the server sends.
- **A boundary stands around a page only once what the app opened with is left** (`motion/after-first.tsx`, `late-screen.tsx`): `RouteTransition` for a new screen, `TabPages` in the four layouts with tabs (the independent reader's find: a client opened from a link, then About, the client gone meanwhile; main shows "Page not found", the first version did not). The whole browser suite showed why: a tapped task that is gone, its outline's own request still out, ended on "This page couldn't load" (React error 482: with nowhere to hold the page it starts over a hundred times and gives up). Now the empty "Loading" stands there, then the page's own answer. On a cold opening there is still nothing around a page.
- Everybody receives every role's outline, so what is the Owner's alone is a grey bar (`GhostWords`): money words, their Settings sections, reports, guide topics. `src/app/outline-words.test.tsx` lists the few words of theirs that stay (frames' names).
- **Back keeps the list's place** (`nav-progress.tsx`, 25 Dec) also when the page left is still being read again (the app put away and opened again) and is drawn once more after the Back, address and all. The app took that for a move elsewhere and let the list's place go: the list came in at the top. Common with the wait that is out again, rare without it (`main` lost 1 of 24 in the review). The check is "back while the screen left is still being read again".

- **The head leaves before the outline** (`core/ui/shell/head-first.tsx`, 25 Dec). An answer to a tap holds the page's title too, and Next draws that outside every error boundary: a line that breaks off before it takes the whole app to "MaxOff couldn't load", not the page to "Couldn't reach MaxOff". Asking for nothing, the outlines were written before it, every role's: on Clients it ended at byte 28,594 of 34,264, not 6,836 of 24,029. Found by the whole browser suite (`lost-answer.spec.ts:680`: 32 red of 40 with three at once, the base 0 of 40). `ByRole` now waits one turn of the server's loop, no read: the title is where it was, on 17 screens. The gap itself is older and stays (IDEAS, 25 Dec).

- **The independent review of 862dbfa3 (25 Dec), mended:** Back right after a save (the page left was held under the other page's address; the wait is out, and the bar stays on a Back until the router has drawn its screen); the page one is on, tapped to stay there (the other line stayed marked, and Retry opened the page given up; `staysHere`); the Owner's sample lines in the Reports outline are grey bars without words; the Money card's Show box has the button's height. Left in IDEAS: two early taps on a record's tabs, and More opened during the wait.

**What it costs:** what is fetched ahead is about double uncompressed (the Owner's Today 193 to 463 KB), since every role's outline goes along; 4 to 11 KB more compressed.

**Measured** (same machine, +150 ms a read; `maxoff_data` wip/quick-first-moments):

| | Before | After |
|---|---|---|
| Cold opening, 48 screens, the line pausing 60 ms: bare "Loading" | 144 of 144 | 0 of 144 |
| 37 taps never fetched ahead: the page's own outline (middle) | 386 ms | 114 ms with the wait that is out again; not measured without it: the empty "Loading" stands first there, as before |
| The phone's tabs one after the other with an alert in between, then Back (480 moves each, 26 Dec), every answer 0 / 400 / 800 / 2,000 ms late: the page is there (middle) | 61 / 285 / 473 / 1,068 ms | 63 / 330 / 474 / 1,062 ms; the longest 536 / 849 / 1,214 / 2,386 (before 574 / 806 / 1,181 / 2,379); marked within 8 ms on both; none stays |
| The page itself (middle) | 441 ms | 410 ms; up to 370 sooner |
| First bytes; the answer, gzip | 190 to 226 ms | within 11 ms; at most 2.7 KB more |

Five taps bring the page itself 30 to 45 ms later (Owner, Tasks to Today: 688, now 733). One cause: React counts its 300 ms from the first thing shown, and an outline is drawn about 30 ms later than an empty "Loading". Not worth a mend.

An old address that only redirects (a client's Activity, Projects, Brand; Stage presets) is a real redirect now. A page that isn't yours answers as before, at the same speed.

## 2. First taps
- **Every ⋯ keeps an early tap** (`DropdownMenuTrigger`, `data-hold-tap`), with the buttons that stand in for a menu whose code comes after the page (`menuStandIn`: a task's, a project's and a stage's ⋯, the calendar's Show, the theme), and People's More on a phone (`data-table.tsx`). The rest of what loses one is in IDEAS (24 Dec).
- **Tasks after a cold opening** (IDEAS, `instant-skeleton:643`): "+n more of your own tasks" was fetched ahead before the bar's Tasks, which changed the name the service worker keeps the outline under. It waits for the bar now, as the rows do (`waitForTab`), with an Admin's "suggested tasks to decide" and My Day's rows; "Can't be reached" waits for Settings the same way.

## The independent reader (24 Dec)
No permission fault. Six smaller points, all mended: the stand-in buttons above; topic, section and report names travelled as React keys (now by place); a person's alerts could count as read before "No access" (`PersonReceipt`); an empty box in an Admin's person header; the order of the link to Settings; and what the server really sends to an Admin and the Crew is checked in the browser too (`role-frames`), since the unit test reads only the drawn page. Help texts travel to both the Owner and Admins (People, Clients, All deliverables): plain sentences, left. The grey bars break into as many lines as the words at 360 to 1280 px (measured on the real pages); one title of an Admin's guide, far down the page at 390 px, takes a line more.

**The press on People (`tap-feedback` 330, on `main` too):** a press on a piece React has not taken over yet makes it do so there and then, all of the
list. Traced on v4.29.0, v4.31.0 and here alike: 80 to 200 ms in the press's own turn. The test pressed before that; it waits until the piece works now.

## Tests
`first-outline`, `role-frames` (new), `pre-hydration` (⋯), `today-calm` ("long lists": the bar first), `loading-routes.test` (no outline around another page, none that waits), `by-role.test`, `outline-words.test`; `quick-tap` ("a task that is gone", "another of its tabs", "not theirs") and `loading-routes.test` hold the boundary; `motion` ("still being read again") the place at a Back.
