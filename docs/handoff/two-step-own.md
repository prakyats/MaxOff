# two-step-own: handoff (v4.27.0)

Branch `two-step-own`, on `nothing-lost` (c54e65bc1, with v4.26.0 in it). Nothing pushed. The owner on the walk of v4.22.0, 24 Dec 2026: "I don't want it
to be like that. Everyone should be able to turn it off, on or off … it should be specific to them", and "Yes, Crew too". ADR-0019 is
amended; WORKFLOWS §1c has the rule.

| Piece | Where | Its test |
|---|---|---|
| Everybody turns their own on or off, on their own row and nobody else's | migration `20261224150000_v75_two_step_own`: `second_step_choose()` | pgTAP 207 parts 3 and 4, every path for each role; 208 for Crew in every table and function; 210 |
| A new role takes nothing away | `app.members_second_step()` | 207 part 7 |
| The Owner's written recovery touches the Owner alone | `app.second_step_recover()` | 207 part 9 |
| Off for everybody, before going back to a version without the code's screen | `app.second_step_all_off()`, `docs/runbooks/incident.md` | 207 part 10 |
| What v4.22.0 still calls keeps answering while it goes out | `second_step_switch()`, `two_step_offered()` | 207 part 5 |
| Me's line, the same for every role | `two-step-row.tsx`, `me/page.tsx`, `me/loading.tsx` | `two-step.spec.ts` at 1280, 375 and 430 px |
| Settings' Sign-in goes; its address opens Me | `settings/sign-in/page.tsx`, `nav.ts`, `settings/list.ts` | `two-step.spec.ts`, unit |
| A session that ended while a page was open says "Please sign in again." | `core/auth/server.ts` | `two-step.spec.ts` "Crew's lost phone" |
| A new joiner who opens it from their welcome comes back to that welcome, after "Not now" and once it is on | `setUpPath()`, `second-step/page.tsx`, `second-step-actions.ts` | `two-step.spec.ts` "Crew: invited", unit |
| Two help texts (the owner, 25 Dec 2026: "Yes, add it", through the advisor), for v4.29.0: a wrong code names the entry of an older set-up; "Lost your phone?" stands in the turn-off question too | `second-step.ts`, `lost-phone.tsx`, `turn-off-two-step.tsx` | `two-step.spec.ts` at 1280, 375 and 430 px, unit |
| From the walk of v4.22.1: "Copy the key" on a laptop for everybody (was "Can't scan it?" but for the Owner); Theme's whole line opens its menu; a freelancer's sheet starts with a capital | `second-step-form.tsx`, `me/rows.tsx` | `two-step.spec.ts`, `me-focus.spec.ts` |

**Reads:** none more. Me makes one read less (whether it is offered). The checks in the database ask the same row as before.

**The walk:** `e2e/walks/v75b.walk.ts`, as owner, admin and staff.

**State, 25 Dec 2026:** joined with Soft, its screens looked at in dark and light, laptop and phone. Green on this base, locally: the
whole check on a fresh database, two-step at 1280, 375 and 430 px, the files round it on laptop and phone, "nothing lost" with its lists
written again, the speed comparison beside the base (three roles, no read more or less), the walk on the built Worker. Next: `nothing-lost`
into `main`, this branch's push and its one run, the walk on the preview, the Owner's walk.

## Nothing lost
| What was there | Now |
|---|---|
| Me's line for the Owner and Admins, On or Off, the set-up, the QR code, the key, "Open the app", "Not now", wrong codes, a key that has run out | the same, for Crew too |
| The code at sign-in, "Lost your phone?", Sign out, a new password only after the code | the same |
| "Turn off two-step sign-in?" with a code | the same; the Owner's is the same question as everybody's |
| Reset two-step sign-in on a person's page, its question, the history | the same, for whoever has set one up |
| Who may do what; every other line of Me and of Settings | the same |

## What works differently, and whose yes
| Change | For | Yes |
|---|---|---|
| Each person's own, in place of the Owner's switch; Settings' Sign-in line and page go, with their words ("Each Admin can then turn it on for themselves, in Me.", "Everyone keeps the code they set up") | everybody | the owner, 24 Dec; both pictures, 13:34: "Two-step is right" |
| Crew have the line | Crew | the owner, 24 Dec |
| An Admin need not wait for the Owner | Admin | the owner, 24 Dec |
| The Owner's off removes their own app, as everybody's does | the Owner | follows from it; told with the pictures |
| "Copy the key" in place of "Can't scan it?" on a laptop; it copies the key and shows it | Admin, Crew | found on the walk, through the advisor, 24 Dec |
| An Admin made Crew keeps theirs | Admin, Crew | follows from it; told in the release note |
