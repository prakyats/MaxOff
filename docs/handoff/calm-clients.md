# calm-clients: handoff

Branch `calm-clients` (v4.21.0; the migrations' `v416` is only a name), on `calm-people` (v4.20.0), so with Uploads, Attendance and People. **The calm Clients** (owner-approved 23 Dec 2026 from the real-screen sample of 22 Dec): the client list, a client, a project, a deliverable's panel and All deliverables, for the Owner and the Admins, laptop and phone. Its own release, after the calm People pages. PRODUCT §4.4 "The calm Clients" and §4.5 "A project and a deliverable, calm" are the rule; this file is the build. The plan and the approved pictures are in the private repository (`wip/2026-12-23-calm-clients-plan.md`, `2026-12-22-clients-calm`).

## Decided (advisor, 23 Dec 2026, 08:03 IST)
- Two tabs, Work and About; one money line, hidden until Show, the Owner only. Without Soft: today's tokens, so it fits later. The order of a client's blocks lives in one place (`COLUMNS`, `clients/[id]/(tabs)/page.tsx`).
- The reminder on a deliverable's day: 08:00 IST, the client's Admin, once, any day; nobody for a client the Owner runs. pgTAP 225.
- The client's month of money: one Owner-only read, asked for on Show. pgTAP 226. Never stored, never in a log.
- **Nothing the live page had is lost (owner's rule, 23 Dec):** what the independent comparison found missing came back, each in today's look: the Owner's month card first on Work, the lists of missing dates, the months as tabs, a project's client and rhythm under its name, a finished one's planned day, the list's orders, About's empty fields, colour codes and logo button, the month and the Owner's project filter on All deliverables. A project no longer says Open or In progress: a question for the Owner with the pictures.
- New project's form opens at once; its lists load with it, say so when they can't (Try again), typed words are kept.

## What changed, by screen
- **Clients** (`clients/(list)`, `modules/clients/components/client-list.tsx`): late first (`sortClientsByDue`), one line a client, ten on a phone; All deliverables under it.
- **A client** (`clients/[id]/(tabs)`): Work (`page.tsx`) and About (`about/page.tsx`); `/projects`, `/brand` and `/activity` only redirect. New project's lists come from `GET /api/client-work/new-project` as its button is reached (a pointer over it, a finger or the keyboard on it), again when older than 30 s.
- **The month:** the Owner's is the Deliverables summary card, first on Work (`client-summary.tsx`, `modules/reports/components/client-deliverables*.tsx`, as live); an Admin's one line, its panel on the tap (`clients/[id]/client-month.tsx`, `modules/reports/components/client-month.tsx`).
- **What needs a date** (`client-needs-dates.tsx`, a project's `needs-date-section.tsx`): a list on top, only while there is something.
- **The money** (`modules/revenue/components/client-revenue-*.tsx`): the server's row is a mask with no figure; Show asks `GET /api/revenue/client-month` (`revenue_client_month_read`), added up by the Revenue page's own code.
- **A project** (`projects/[projectId]/page.tsx`, `modules/client-work/components/cycle-items.tsx`, `deliverable-row.tsx`): the small ring, the month, a line a deliverable; Billing and Details are `PanelRow`s; the Owner's Add and Select ask from ⋯ (`deliverables-requests.ts`).
- **A deliverable's panel** (`item-sheet.tsx`, `stage-groups.tsx`): opens at the next step.
- **All deliverables** (`clients/items`, `item-list.tsx`): grouped by when they are due (`dueGroupOf` on the server, `dueGroups` in the browser).
- **When something is due, in one place** (`modules/client-work/domain/due.ts`, on the server, as `app.deliverable_status`; what a row says is `due-words.ts`, which carries no date library to the phone).
- **Shared rows** (`core/ui/composites`): `WorkRow`, `PanelRow`, `FactRow`'s `trailing`, `note` and `holdTap`, `MoreRow`, `FoldedRows`, `ROW_BUTTON`, `OrderWords`, `ReadAgain`. DESIGN has them.
- **The reminder**: migration `20261223175000_v416_due_today_reminder`, its own commit, can ship alone.

## Found on the way and fixed
- **On a client the Owner runs, the buttons are on the page** (the owner, 23 Dec, 09:07; the advisor's reading of 24 Dec found them missing): `reading` (`projects/[projectId]/page.tsx`, `(tabs)/page.tsx`) is true only for the Owner on a client somebody else runs. **A loading outline can't know who runs a client,** so on a laptop both kinds of row are as high (`FactRow`'s `tall`, 53 px); on a phone a row with its button is 61 px where 57 is drawn.
- A deliverable marked done and reopened in the same visit came back faded, its button off (live too): `useUndoSends` lets it go once the server's list no longer shows it as open (`settled`).
- **"Go home" on the root's error screen did nothing when the signed-in layout itself had failed** (live too): a move of the app keeps that failed layout, so the address changed and the error stayed. It is a new load now (`(main)/error.tsx`); `shell.spec.ts` tries both ways out, and the root's not-found screen's.
- **A tap on the month's numbers before their code has come was lost** (live too): the card is live after the page around it. Its four view controls hold the tap now (`data-hold-tap`, §14.2 l).
- **A test that refuses a request runs without the app's service worker** (`serviceWorkers: "block"`): once the worker is in charge the refusal never sees the request. That was the first full run's one red (`client-deliverables.spec.ts` "a read that fails", at 375 and 430); 100 of 100 since.
- The speed gate looks for a client's page by `client-work` (`client-overview` stays for the live baseline).
- Back from All deliverables opened from a client went to Clients; it returns to the client (`clients/items/back.ts`). A contact opened from Work returns to Work.
- A lost connection while another month was read took the whole page to its error screen (the live card does it today); the Owner's card and the Admin's panel say so in their place, with Try again.
- **The client's ⋯ no longer brings its windows with the page** (`client-action-dialogs.tsx`): who runs it, Pause, Close and Delete load as the menu opens, so Work is 829 KB (876 before; its budget is 850).
- **An alert about a project could end on the client's page on a weak signal** (made by this branch, never live): the entry lays the parent under the record, and the parent was still the old `/projects`, which now redirects. The project sits on the client now (`deep-link.ts`), and a test holds every screen of the app to a parent that is a screen of its own.
- A tap on a line that opens a panel, made before the page was live, was lost; it is held (`holdTap`, §14.2 l).

## Reads, permissions, money
- No page asks for more than it did: a client's first wave stays six. New project's lists are read as its button is reached, the money on Show.
- No permission key, grant or policy changed. Two expand-only migrations: a new kind of notice with one section added to `app.client_work_alerts()` (the rest word for word), and one new function.
- **Next's link code came three times with every page** (the root error and not-found screens each brought a copy): it comes once now, with the root layout (`nav-progress.tsx`), 16 KB less on every page; `/clients/items` is 746 of 763 KB.
- **Before the final head:** check that no other branch replaces `app.client_work_alerts()` (the later one must carry both).

## Tests
- pgTAP 225 (the reminder), 226 (one client's month). Unit: `due.test.ts`, `clients.test.ts`, `client-month.test.ts` and the changed views.
- Browser: `client-overview`, `clients`, `client-deliverables`, `client-work`, `deliverables`, `deliverables-list`, `deliverables-bulk`, `dates-first`, `billing`, `on-hold`, `complete-prompt`, `back-link`, `back-gesture`, `loading-screens` (Clients, All deliverables, Work, About and a project, Owner and Admin) moved to the new screens.
- The builder's walks: `calm-clients.walk.ts` (reads what is there), `calm-clients-items` (makes the walk's client, as admin then owner), `calm-clients-steps` (the Owner's own steps), `calm-clients-clear` (closes it, as owner).

## Next
See PROGRESS for the one-line state.
