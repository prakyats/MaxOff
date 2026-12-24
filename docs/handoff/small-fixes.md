# small-fixes: handoff (24 Dec 2026)

Branch `small-fixes` (built as `steady-tests`), v4.22.1, on security C (v4.22.0) and `walk-quiet`. Tests that turned red by chance, each measured on `main` first (30 rounds, Chrome 153, one worker). Two were the app's own small faults; two more come from the Owner's walk of v4.17.1. One migration, security C's (`v75_refusals_not_counted`: it takes a morning job off the schedule).

**App changes (six, and one that comes with the next release):**
1. **The daily Drive check renews Google's access once** (`core/drive/server.ts`). Its second half, the files received by upload link, used the account as read before the first half had renewed it, and renewed it again, once a batch of 200. It reads the account once files are due, and only for files of that very account. Harmless before (a renewal never replaces the long-lived key), but an account replaced in those seconds could have had its predecessor's files marked "Removed in Drive". One database read more a batch, only when files are due.
2. **A window opened from a ⋯ menu keeps the focus** (`dropdown-menu.tsx`). The menu fades out after its choice. On a slow machine the window has the focus by then, and the menu took it twice: as the mouse left its line (the window came up over it), and for its button once it was gone; typing went nowhere until a tap: 0 of 44 openings at full speed, 11 of 44 with the CPU slowed twice, 35 of 44 slowed four times. A choice that opens nothing still gives the focus back to the ⋯; a window opened from a ⋯ inside another window keeps it too. Both are in `menu-one-tap.spec.ts`. At laptop width both tests fail on the old source; at phone width they pass on it too, so there they only guard.

3. **A window behind a ⋯ comes as soon as its code is there** (`core/ui/lazy/tap-part.tsx`). `next/dynamic` with `ssr: false` draws a part behind an empty Suspense boundary, and React keeps what follows back until 300 ms after that (`FALLBACK_THROTTLE_MS`), the code long there. `tapPart` holds the part in state and draws it directly; a part that can't be had is thrown as before, to the same error page. Used by the ⋯ of a task, a person, a client, a project and a deliverable (and the task page's Add a stage, the deliverable's Edit stages, Group stages and History, which live in the same files). **Edit task** is drawn a frame and a task after the tap (`requestAnimationFrame`, then `setTimeout` 0, as `more-sheet.tsx`): drawn within it, a phone's tap took 488 ms; drawn in a transition, it waited for every other one under way, a page re-read or a stage being ticked, with nothing on the screen (found by the advisor's reader, 24 Dec 2026).
4. **A list is as wide as its longest line** (`primitives/select.tsx`): never narrower than its button, up to 20 rem, never past the window.
5. **The line under a client's name is as tall as its outline** (`clients/[id]/(tabs)/layout.tsx`, from the Soft lead): it was 1.3 px taller, and the page moved when the name came.
6. **A sign-in that is over at once says "Please sign in again."** (`/login?reason=ended`, security C's; `docs/handoff/phase-v75b.md`): the form came back empty.
7. **Next release: Escape closes a window from the first moment it is there** (branch `escape-mend`; `EscapeFromTheStart`, `core/ui/keyboard/layer.ts`). In the first milliseconds the leaving ⋯ menu was still the top layer for Radix and took the key, and the window stayed open: at that very moment 0 of 10 closed with 3, and on `main` 10 of 10 at full speed, 1 of 10 with the CPU slowed four times. The menu now hands it on, and the top window takes one nobody has had.

| First opening after a fresh load (8 or 5 loads, middle, ms) | Click to window, before | now | Nothing on the screen, before | now |
|---|---|---|---|---|
| Edit task, laptop (v4.17.0 347, v4.17.1 348 of nothing) | 506 | 220 | 355 | 0 |
| Edit task, phone, CPU slowed four times | 691 | 407 | 342 | 0 |
| Task: Add a stage, Change approver | 325, 344 | 50, 68 | 165, 192 | 0 |
| Person: Change sign-in email, Deactivate; the first from the People list | 328, 330; 385 | 52, 58; 153 | 183, 174; 170 | 0 |
| Client: Close | 326 | 29 | 164 | 0 |
| Project: Edit details, Complete project | 333, 335 | 109, 122 | 186, 177 | 0 |
| Deliverable: Save as template | 324 | 79 | 106 | 0 |

The tap itself on Edit: laptop 32 ms, now 40; phone 152, now 112. `windows-at-once.spec.ts` takes the page's timers away after the tap, so a window that waits for one never comes: 8 of 8 red before, at both widths, on any machine.

**Tests:**
| Test | Red on `main` | Cause | Done |
|---|---|---|---|
| `drive-settings` "asks for one reconnect…" | with a received file waiting: always; without: never | app, 1 | the test lays down its own file |
| `focus-return:52` (v7.5's) | 0 of 60; 1 of 20 with 3 | app, 2 and 7 | nothing in the test; `menu-one-tap.spec.ts` forces the one order, a new test beside it the other, at full speed and four times slower |
| `first-wave` records | 3 of 7 with four workers on a fresh database, 0 with one | two workers made the same client or project at once | each worker has its own |
| `scrub-names` "names nobody" (unit) | when an id drawn by chance holds "98765" or "43210"; for certain for 17 minutes on 1 January 2027 | ids, times, `sample_rand` and the test server's port have such digits by chance | passed over by key and exact form; with that id forced: old red, new green; with the scrubber off: still red |
| `loading-screens` a client's page (Owner) | 9 of 244 with four workers (the Soft lead's count) | app, 5 | nothing in the test |
| `month-summary:366` at 430 px | 3 of 16 (v7.2's builder) | the place was noted while the page still moved in | noted once it stands still; 40 of 40 |
| `phone-inp` /me → /my-day | 3 of 30 | the CPU is slowed relative to the machine, and the machine stutters (the same code: middle 152 ms, minutes later 188) | three taps, always, each on a freshly opened page, the middle one against the same 200 ms; every tap stays in the run's summary (the owner's yes, 24 Dec 2026) |
| `pull-to-refresh:201` | 0 of 60 | red on the People release only: that page's own outline | mended there |
| `instant-skeleton` "bar tab, task row…" | 0 of 120 | | nothing to mend |
| `tap-feedback` "the bar's driver…", "before hydration…" | 0 of 60, 0 of 60 | | nothing to mend |

**Loading outlines measured** (nothing changed): a page whose reads all start beside the session's often comes whole, without its outline; nobody waits longer for it (20 cold openings a page, the database 1, 20 and 150 ms away).

## Nothing lost
| What | Before | Now |
|---|---|---|
| The daily Drive check: the space, the alerts at 80 and 90 %, files removed and back | as is | the same, the access renewed once |
| A ⋯ menu closed without a choice, or whose choice opens nothing | the focus goes back to its button | the same |
| Each window behind a ⋯: its fields, its Back, its error page when the code can't be had | as is | the same, sooner |
| A list's lines, their order, the keyboard, a phone's sheet | as is | the same; a laptop's list can be wider than its button |
| Escape on a window: a caller that keeps it open, an IME, a search box with text, its place in the history | as is | the same, from the first moment |
| A ⋯ menu inside a window | the focus goes back to its button in that window | the same |

## What people notice
The windows behind a ⋯ come at once; on a laptop the cursor is always in their field, and no line of a list breaks in two.
