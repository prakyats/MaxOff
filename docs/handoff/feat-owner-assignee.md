# feat-owner-assignee: the Owner as a client's assignee (v3.0.1)

Branch `feat-owner-assignee`, off `main` 58d8aee0. Owner decision 30 Nov 2026 (GitHub #89 comment 7275905224), rules confirmed by the owner; ships alone as **v3.0.1**.

## The rules (as confirmed)
1. Wherever a client's Admin is picked (New client, Assign / Change Admin, the hand-over targets), the list also offers **the Owner**, labelled "‹Name› (Owner)". Picker wording: "Choose who runs this client."
2. An Owner-run client counts as assigned: it can be **Active** (activate, reactivate, retainer cycles, client-labelled tasks).
3. Alerts: an Owner-run client follows today's "Owner's own client" rule (WORKFLOWS Q9): the Owner gets the 08:00 reminders (E1 notice, E3 as `reminder_delivery_missed`), never an escalation about himself (E1, E2, E3 escalations). The cycle-ready notice and the unfinished-items prompt (and E2's fresh notice) go to him. No "You now run ‹client›" to himself.
4. Only the Owner assigns or changes the assignee (`clients.manage`, unchanged). An Admin's new client is always theirs (`client_create`, unchanged). An Admin can never hand a client to the Owner (`client_hand_over` is `clients.manage`, unchanged).
5. Admins don't see Owner-run clients (their scope is `admin_id = me` plus `clients.edit_assigned`, unchanged). No money change. Crew unaffected.
6. Reports "By Admin" (v3.0) is not on `main`: nothing here depends on it.

## What the code already does (verified)
- `client_assign_admin`, `client_hand_over`, `client_activate`, `client_reactivate` all start with `app.require_client_manager()` (`clients.manage`): an Admin is FORBIDDEN before any target check. So "an Admin assigns / hands over to the Owner" is already refused; pgTAP will pin it.
- `app.notify` never tells the actor (`p_actor` defaults to `auth.uid()`): the Owner assigning himself gets no `client_admin_assigned`, and no `client_admin_removed` when he hands his own client to an Admin. Pinned in pgTAP, no change needed.
- RLS `clients_select`, `app.client_visible`, `app.admin_client_ids`: an Admin sees `admin_id = me`; an Owner-run client is invisible to every Admin. The Owner sees all through `clients.manage`.
- `app.cycle_close_prompt_recipient(client)` returns `admin_id`, so the Owner of an Owner-run client gets the prompt (rule 3). Only its comment changes.
- `cycle_generated` (cycle ready) goes to `cl.admin_id`: the Owner, for his clients. A carry by the Owner on his own client is "the Admin's own" (no notice), as for an Admin.
- `app.members_client_admin_guard` only acts on `old.role = 'admin'`: the Owner's role never changes, nothing to do.
- Task labels, task requests, project / item notifications to `v_client.admin_id` together with the Owner: `app.notify` de-duplicates and skips the actor.

## Changes

### Docs first
- DATA-MODEL `clients.admin_id` / `client_admin_assignments.admin_id`: an active Admin **or the Owner**.
- WORKFLOWS §4 (assignment, activation), §9 rows (Client's Admin assigned, E1, E2, E3, cycle ready, unfinished items) and the Q9 wording.
- PERMISSIONS: who may be a client's assignee; Admins never see an Owner-run client.

### Migration `owner_client_assignee` (expand-only, functions only)
- `app.client_check_admin(admin, org)`: accepts an active member whose role is `admin` **or `owner`**; message "A client is run by an active Admin or the Owner." (insert guard, `client_activate`, `client_reactivate`, `client_assign_admin` all call it). Explicit revoke / grant.
- `app.client_work_alerts(now)`: re-created from its newest body (`20261102171704_on_hold.sql`) with three edits:
  - E1 escalation: `and o.admin_id <> v_owner` (no escalation about himself; the notice already reaches him through `coalesce(admin_id, owner)`).
  - E2 escalation: `and d.admin_id <> v_owner`.
  - E3: the group key is `nullif(cl.admin_id, v_owner)`, so an Owner-run project takes the no-Admin branch (`reminder_delivery_missed`, no Admin named).
  Revoke / grant as before (service role only).
- `comment on function app.cycle_close_prompt_recipient` updated (the Owner, for a client he runs).
- The weekly digest and the end-of-day report keep grouping by the client's current assignee: an Owner-run client shows under the Owner's name (not "No Admin (yours)"). No change; noted under open questions.

### pgTAP `90_owner_client_assignee.test.sql`
Owner assigns himself (allowed; history row; no notification to himself); Owner hands his own client to an Admin (the Admin is told, the Owner not); Owner creates a draft run by himself (insert guard); activate and reactivate with the Owner (allowed); Admin calls `client_assign_admin` to the Owner (FORBIDDEN) and `client_hand_over` to the Owner (FORBIDDEN); Admin's `client_create` still assigns the Admin; an Admin cannot see an Owner-run client (clients, `client_visible`, `client_labels`, assignments); Staff still refused as a target; anon cannot execute `app.client_check_admin` nor the public functions; alerts: E1 notice to the Owner and no E1 escalation, E2 notice to him and no escalation, E3 `reminder_delivery_missed` not `escalation_delivery_missed`, cycle ready to him.

### TS / UI
- `loadPeople()` (`src/app/(app)/clients/[id]/client.ts`): `assignees` = the Owner first (`owner: true`) then the active Admins; pages pass it only when the viewer has `clients.manage` (an Admin's payload never offers the Owner).
- `AdminOption` gets `owner?: boolean`; one label helper `assigneeLabel` ("Ravi Kumar (Owner)").
- `use-client-actions.tsx` AdminDialog: placeholder "Choose who runs this client", title "Choose who runs ‹client›" / "Change who runs ‹client›", the Owner offered; confirm "Run ‹client› yourself" when he picks himself, toast "You run ‹client› now".
- `new-client-dialog.tsx`: label "Runs this client", hint "Choose who runs this client. Optional now; …", the Owner offered.
- `client-list.tsx`: the Owner's Admin filter includes "‹Name› (Owner)"; the Admin column shows "‹Name› (Owner)" for his clients.
- `client-handover.tsx` + `team/actions/background.ts`: the Owner offered as a target ("‹Name› (Owner)"), placeholder "Choose who runs them"; "no other active Admin" text only when there is nobody (never now, the Owner is always there).
- Client page header / overview: the assignee's name with "(Owner)" where the Admin is named.
- Skeletons unchanged (no layout change).

### After STOP POINT A
Unit tests for `assigneeLabel` / the option list; e2e (1280/375/430): Owner sees himself, Admin never does, Owner assigns himself, activates, no self-notification, 44 px targets; guide (Owner's client topics); PROGRESS row; `pnpm check`.

## Open questions (settled)
- EOD report and weekly digest grouping: settled by the advisor (one "Yours" group), below.
- After v3.0 merges, `report_client_board` (By Admin) must show the Owner's own clients as one "Yours" card (no Admin or run by him), via a new expand-only migration if it groups in SQL.

## After the sample (advisor 2026-11-30)
- **One truth, "Yours":** a client the Owner runs and a client with no Admin are one group, `admin_id` null, named "Yours", wherever client work is grouped by who runs it:
  - end-of-day report: new expand-only migration `20261130140244_owner_client_assignee_yours.sql` re-creates `app.eod_report_payload` (newest body, migration on_hold) with `nullif(<who ran it then>, v_owner)`; pgTAP 90 tests 53–55 (they fail on the old body);
  - weekly digest: `app.digest_weekly_payload` is NOT re-created (phase-v35's `20261125190855_v35_month_reminder.sql` re-creates it too, so two branches would fight over it). Its renderer folds the Owner's row into "Yours" (`mergeOwnClientWork`, the dispatcher passes the recipient, the Owner; the diagnostics preview passes the signed-in Owner). If v3.5 wants this in SQL, it does it in its own later migration;
  - Client deliverables (`ItemList` gets `ownerId`, `groupByAdmin(rows, names, ownerId)`), and the client list's "Admin" filter ("Yours" = no Admin or run by him; he is not a separate choice).
- Wording: pickers "‹Name› (Owner)" (the owner's rule); where a screen names who runs one client for the Owner (the list's column, Key people) "‹Name› (yours)"; groups "Yours"; the ⋯ menu "Choose who runs it" / "Change who runs it".
- **"By Admin" (v3.0, `phase-v30-reports`) must follow the same rule when it lands:** the Owner's own clients (no Admin, or run by him) are one "Yours" card, never a card under his name (a new expand-only migration if `report_client_board` groups in SQL).
- Guide: `owner-clients-list`, `owner-new-client`, `owner-assign-admin` (now "Choose who runs a client"), `owner-client-states`, `owner-client-deliverables`. Pictures retaken with `GUIDE_ANYTIME=1 GUIDE_ONLY=owner/clients,owner/client-states,owner/client-runner` (db reset before and after); `owner/client-runner` is new.
- e2e: `e2e/owner-assignee.spec.ts` (desktop, 375, 430; added to the mobile-lg project's list): the Owner offered first as "‹Name› (Owner)", chooses himself, the client activates, no notification to him, "‹Name› (yours)" and the "Yours" filter, 44 px rows and buttons on a phone; an Admin never sees him as a choice nor his client. The installed back order of the changed dialog stays in `clients.spec.ts` ("Choose who runs it: back closes the select sheet, then the dialog").

## Notes for whoever continues
- The ⋯ menu reads "Choose who runs it" / "Change who runs it"; the dialog reads "Choose who runs ‹client›" / "Change who runs ‹client›", label "Runs this client". `e2e/clients.spec.ts` dialog names updated to match.
- The task form's approver pre-select ignores an Owner-run client's label (the Owner is not in its Admin list), so the Owner approves: correct, nothing to change.
- `loadPeople()` now returns `assignees` (Owner first) and `runnerNames` (the Owner's name + " (yours)"); `admins` is gone.
- Month-end pgTAP reds (71, 127) are not this branch's: logged in `docs/IDEAS.md` "Flaky on main".
- Guide pictures: `pnpm guide:screenshots` only between 11:15 and 17:30 IST (once per release, before READY).
- Sample pictures (git-ignored): `screenshots/2026-11-30-owner-assignee/` (new-client, new-client-picker, change-admin, change-admin-picker, change-admin-owner-chosen; 375 and 1280).

## State
- [x] plan (this file)
- [x] docs: DATA-MODEL §4, WORKFLOWS §4 and §9, PERMISSIONS §1 and §3
- [x] migration `20261130134139_owner_client_assignee.sql`; `pnpm db:types` (no drift)
- [x] pgTAP 90 (52 tests, green; with main's alert body 7 of them fail, as they should)
- [x] TS / UI: pickers, list filter and column, client page key people, hand-over; team background unit test updated
- [x] STOP POINT A screenshots
- [x] after the go-ahead: "Yours" (migration owner_client_assignee_yours, pgTAP 90 to 55 tests), menu wording, unit tests (`clientAssignees`, `assigneeLabel`, `matchesAdmin`, `groupByAdmin`, `mergeOwnClientWork`), e2e 1280/375/430 green (owner-assignee, clients, handover, eod-report, deliverables-list, guide), guide and its pictures
- [x] `pnpm check` after `pnpm db:reset`: green but pgTAP 71 and 127 (month-end, known on main)
- Next: after v3.0 merges, merge main, full CI, READY on #89 with the walk script `docs/handoff/feat-owner-assignee-walk.md`. Probe done 30 Nov (Owner and Admin PASS, paired vs main-preview); migrations frozen (v3.1 builds on them).
- [x] probe 30 Nov, paired vs main-preview, 10 samples: Owner PASS (46457389289, with `/clients/items` and `/reports/end-of-day` through the new `also` input, #173), Admin PASS (46467131554 after run 1 slow at the edge on every route and run 2 timed out on Cloudflare 5xx)
- [x] `working-hours.spec.ts:230` race fixed (waits for `nav-count-settled`)
- [x] main 30a59678 (v3.0) merged: By Admin's Owner-run and no-Admin clients are one "Yours" card (`boardByAdmin(rows, nameOf, ownerId)`, no migration; advisor approved 1 Dec 04:00 IST); unit + e2e; guide step and picture `owner/report-client-work-admin`
- [x] migrations frozen (v3.1 combines them): `20261130134139`, `20261130140244` unchanged
