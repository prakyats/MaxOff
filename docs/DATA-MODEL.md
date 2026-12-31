# MaxOff: Data Model

> **PRODUCTION IS LIVE (since 2026-10-01): `https://app.maxoff.in` is in daily use by the Pixora Clips team with real data.** Expand-only migrations, releases only by an Owner-approved `v*` tag on a green `main` commit, never a seed, reset or hand-written SQL on production. The rules are in `CLAUDE.md` → "Production is live".

> The authoritative list of tables. Migrations must match it. Change it here (and in an ADR for anything structural) **before** writing a migration.
> Conventions (ARCHITECTURE §6): `id uuid pk`, `created_at`, `updated_at` (trigger) and `created_by` on business tables. `archived_at` instead of delete. RLS on every table. Workflow `state` columns change **only** through transition functions.
> **Org seam:** root tables have `org_id uuid not null default current_org_id()`. Child tables inherit scope from their parent. There's one organization row in the prototype.

## 0. Enums (only for categories code depends on)
```
member_role        owner | admin | staff
member_status      invited | active | deactivated
engagement         permanent | freelance      -- ADR-0013 (4A): a freelancer has no login; data, not a role
attendance_choice  present | leave | half_day | comp_leave
day_status         present | leave | half_day | comp_leave | absent
attendance_state   awaiting_choice | pending_review | approved | corrected
leave_type         leave | half_day | comp_leave
leave_state        submitted | approved | rejected | withdrawn | superseded | cancelled
client_state       draft | active | paused | inactive
recurrence         one_time | weekly | monthly
project_state      open | in_progress | completed | cancelled
billing_category   retainer | project | additional   -- money since kickoff 7 amendment C (2026-10-08):
                   -- used only by phase 9's Owner-only billing tables, never on projects
cycle_state        open | settled
item_state         open | done | approved | cancelled | carried
carry_decision     carry_forward | close | leave_pending
task_state         todo | in_progress | submitted | admin_approved | changes_requested | completed | cancelled
admin_step         required | none | skipped
priority           low | medium | high | urgent
task_type_kind     normal | event | custom          -- behaviour category; names are data
review_decision    approved | rejected
request_state      pending | converted | declined | withdrawn
billing_status     not_billed | billed
notification_kind  a lookup table, not an enum (5.1, expand-only across releases): notification_kinds
                   (kind pk, actionable, always_email, description). The 5.1 set: task_assigned*
                   task_unassigned, task_changed, task_submitted, task_admin_approved,
                   task_changes_requested*, task_completed, task_cancelled, task_reopened,
                   task_comment (never email, 5A decision 15), task_request_created,
                   task_request_converted, task_request_declined, coordinator_assigned,
                   coordinator_removed, coordinator_missing, client_admin_assigned, tasks_handed_over,
                   client_admin_removed, attendance_decided*, absent_proposed, leave_requested,
                   leave_decided*, extra_work_submitted, extra_work_decided*, comp_leave_granted*,
                   comp_leave_revoked*, expense_submitted, expense_decided*, end_day_reminder;
                   approvals_moved (5A decision 27, 20261001001614: the Owner's one row when an
                   approving Admin's submitted tasks moved to them); expense_pay_day (v3.13: the
                   Owner's monthly pay-day reminder, counts only, never an amount).
                   * actionable = email fallback when the person has no working push (kickoff 5
                   decision 6); always_email (ADR-0009): none of the 5.1 set since 5B (5B decision
                   12, migration task_assigned_fallback_only: task_assigned was always_email until
                   then, now fallback only). 5B adds the reminder, escalation, digest and
                   reachability kinds by inserting rows; its always-emailed ones carry always_email.
                   in_app (5B, migration owner_digest): false for a kind never shown in-app (owner_digest,
                   the Owner's morning message, a push only; owner_digest_weekly, email only) (§9).
                   member_unreachable (5B 5.4, migration reachability: actionable false,
                   always_email true, in_app true): the Owner's alert that someone has not been
                   reachable by push for 48 h, at most weekly per person (§9 member_reachability).
                   7A (kickoff 7 decision 17, amendments B and C; migrations client_work_schema and
                   client_work_transitions): client_created, project_created, project_completed,
                   project_cancelled, project_reopened, item_cancelled, carry_decided (info: in-app and
                   push, never email); item_rejected*, cycle_generated* (actionable).
                   6b.2 (migration tasks_for_owner, v1.7.1): task_asked_about (info: in-app and
                   push, never email): "<name> is asking about <task>", task_remind's row.
                   v1.9 W0 (6b.1, migration working_hours; all in-app and push, never email):
                   early_leave_requested (the Owner), early_leave_decided, stay_until_set,
                   start_day_reminder, end_time_reminder (the person).
                   v1.9 W3 (6b.5, migration approval_reminders): approval_reminder (info: in-app and
                   push, never email, the Owner only): an urgent task's hourly "<task> is waiting for
                   your approval" (entity the task) or the grouped "N tasks waiting for your approval ·
                   oldest D days" (the leave and attendance waiting as one line each at the daily time).
                   v1.9 W7 (migration on_hold; all in-app and push, never email): task_held, task_resumed
                   (a task's assignees, quietly; its creator when the Owner acts on an Admin's task),
                   project_held, project_resumed (the client's Admin, when the Owner acts).
                   v4.0 D1 (migration drive_connect; actionable: email only as the fallback, the Owner
                   only): drive_needs_reconnect ("Google Drive needs reconnecting"), drive_space_low
                   ("Google Drive is 80% full: X GB free", then once at 90 %).
                   v4.5 (migration upload_links; WORKFLOWS §9 for words and recipients; never to
                   the uploader, never the link itself): upload_not_on_task, upload_names_capped,
                   upload_stuck, upload_said_done, upload_looks_finished (info: in-app and push, never
                   email); upload_files_received* (the primary owner, or a freelancer's coordinator);
                   upload_space_held* (the Owner), upload_daily_limit* (the Owner and the task's
                   Admins) (actionable: email only as the fallback, like drive_*).
field_type         text | long_text | number | date | datetime | checkbox | select |
                   multi_select | url | email | phone | color | member | rating
                   -- deliberately NO currency type: money lives only in the Owner-only tables (§7)
```

### Limits on write (v7.5)
What a write may hold is checked by triggers that look only at the columns it changes, never by a CHECK on the row, so a row written before a limit existed stays editable (migration `20261222145000_v75_write_limits`). The forms check the same things first and say so beside the field. pgTAP `202` lists every date column that is not under these, and every text column that neither these nor a check of its own bounds, each with its reason; a new one joins one list or the other.
- **Texts** (`app.write_texts('column', 'most', …)`): spaces at the two ends are taken off as the forms do, never inside. A column with its own check keeps it (`0` in the trigger); a reason or a note without one takes 5,000 characters, a name in a list 200: VALIDATION, "Keep it under 5000 characters." A file's name is never touched.
- **Business dates** (`app.write_dates('column', …)`): 2000-01-01 to 2100-01-01, the same two days as `core/time` (`BUSINESS_DATE_FIRST` / `BUSINESS_DATE_LAST`, `businessDate()` for a schema): VALIDATION, **"Check the year."** beside the field, with what was typed kept. Attendance, leave, comp leave, holidays, tasks, projects, cycles, deliverables, billing and expenses. No other rule: how far ahead or back a date may be is each form's own. A custom field's date is not one of these (a client's founding day can be older), and no report walks over one.
- **Chat** (`app.write_comment_pace`): one person sends at most 60 messages in 5 minutes on a task, and 1,000 in an IST day: RATE_LIMITED, and the message stays in the box.
- `month_snapshots` has none of them: no trigger ever sees its amounts, and only the Owner's functions write it.

## 0a. Base schema (task 0.2)
Extensions: `pg_cron` (in `pg_catalog`, jobs from 2.5), `pg_net` (in `extensions`). pgTAP is created by the test runner only, never in production.
Schema **`app`** holds the helpers every module uses. It's not exposed through the API. `authenticated` and `service_role` have usage and execute; `anon` has nothing. Every function in `app` (and every `security definer` function later) gets an explicit `revoke all ... from public` + `grant execute ... to authenticated, service_role`, because Postgres grants EXECUTE to PUBLIC on creation and a per-schema default privilege can't undo it. Consequence: a policy or default that calls `app.*` raises `42501` for `anon` instead of returning no rows, so no table may be readable by `anon` (fine: clients never log in).
**v7.5 (the definer audit, pgTAP 205):** every `security definer` function in `app` and `public` sets `search_path = ''`, and EXECUTE is an explicit choice: the API role (`authenticated`) may run only the functions named in pgTAP 205's two lists (`api_app`: the helpers policies, views, invoker functions, defaults and checks call as the caller; `api_public`: the app's RPCs); every other definer is **service_role only** (`revoke execute ... from public, anon, authenticated`). Migration `v75_definer_grants` moved 13 `app` helpers that nothing calls as the caller (`admin_client_ids`, `attendance_require_decider`, `directory_visible`, `expenses_require_decider`, `field_definition_has_values`, `is_approving_admin`, `is_working_day`, `lock_client_for_edit`, `project_visible`, `push_endpoint_valid`, `require_client_manager`, `require_team_manager`, `stage_group_label`) and the 16 definer trigger functions to service_role only; `v75_definer_grants_handin` (22 Dec 2026) did the same for v5.0's six (`handin_can_add`, `handin_file_for_change`, `handin_on_submission`, `handin_open_version`, `handin_own_file`, `task_type_has_handin`), while `upload_manager` keeps the API grant because the `activity_log` policy reads it. The definer functions that use them run as the owner and are unaffected. A branch that adds a definer function the API role must call adds its name to the list in the same change. **Exception (merged from `main` into v7.5, 10 and 22 Dec 2026):** the reports' reads, `export_record` / `export_state`, Drive's connection functions, an Admin's own clients' reports and undated deliverables, and the upload link's member side (v3.0 to v4.5) are deliberately **authenticated only, never service_role** (their own pgTAP files assert it); pgTAP 205 names them in its `api_only` list, and any other definer without service_role still fails.
```
app.set_updated_at()            BEFORE UPDATE row trigger: every table with updated_at attaches it
app.to_ist_date(timestamptz)    -> date in Asia/Kolkata (stable, strict; null in -> null out)
app.today_ist()                 -> app.to_ist_date(now())
app.now()                       -> now(); v1.9 W0 review (migration w0_test_clock): the clock of the
                                   working-hours functions only (attendance_start_day / _end_day /
                                   _late_reason / _stay_until / _ask_leave_early / _own_hours,
                                   early_leave_decide, attendance_hours_today). A transaction-local
                                   app.test_now overrides it on a non-API session (pgTAP runs W0 on
                                   fixed instants); the API role (authenticator) always gets now().
                                   service_role only. today_ist() and everything else keep now().
app.fail(code, detail)          raises SQLSTATE P0001 with message = code, detail = the human reason
                                (ARCHITECTURE 4.3). Every transition function raises through it
app.is_working_day(date)        (1.4) false when the date's weekday is in org_settings.weekly_off_days
                                or a holidays row matches it, true otherwise. Stable, parallel safe,
                                security definer, scoped by app.current_org_id() so a service-role job
                                gets the same answer. **Null in, null out, and null when no single
                                organization is in scope** (none, or more than one): callers treat null
                                as "do not act", never as a working day, so a job cannot mark a team
                                absent on a Sunday. The TS mirror is core/time isWorkingDay()

-- Identity and audit helpers (task 1.1, ARCHITECTURE §5). All security definer, search_path = ''.
-- Since v2.0 X3 (b) (migration rls_helpers_plpgsql) the hot ones are PL/pgSQL, bodies unchanged:
-- current_member, has_permission, is_owner, task_visible, client_visible, admin_client_ids,
-- coordinator_of, directory_visible_ids, labelled_client_ids, task_request_visible, current_org_id,
-- is_working_day, leave_covering, ist_day_start, to_ist_date (ARCHITECTURE §5 "Helpers are PL/pgSQL").
app.current_org_id()            the caller's org; with no member row (bootstrap, service role) the single
                                organizations row; null when there are none or several. Default of every
                                root table's org_id
app.signed_in_at(method)        (v7.5, migration v75_two_step_switch, pgTAP 207; service_role only) when the
                                caller's session signed in, from its token's amr claim (a refreshed token keeps it);
                                with a method (totp), when it last did that. Null when the token does not say
app.sign_in_owed(since)         (v7.5, ADR-0019; service_role only) two-step sign-in's one rule, given the caller's
                                members.second_step_since: it is set, the session signed in since and has not passed
                                the code (aal2)
app.request_claim(key, kind, hash)  (v7.0, migration v70_request_keys, pgTAP 194) for a create sent again: null when the
                                caller's key is new, else the id of what it made; CONFLICT for another kind or other
                                details, and while the first is still being saved
app.request_done(key, entity)   (v7.0) what a claimed key made, in the create's own transaction. Both read and write the
                                caller's own rows of request_keys only (`member_id = auth.uid()`). The API role may run
                                them (pgTAP 205's `api_app`) because the public *_once functions run as the caller
app.session_counts(since, signed_out)  (v7.5, migration v75_two_step_helpers, pgTAP 207-208; service_role only) whether
                                the caller's session counts as the member's, given their two columns: it owes no code,
                                and no reset has ended it. current_member and has_permission call it only when one of
                                the two is set
app.members_second_step()       (v7.5; migration v75_two_step_own) BEFORE INSERT OR UPDATE OF role on members: nobody is added
                                with two-step sign-in on or as signed out. A new role changes nothing
app.current_member()            the caller's member row when status = 'active' and engagement =
                                'permanent', else no row (a freelancer never signs in: a sign-in on
                                a freelancer's id is nobody; phase 4 review S-S3)
app.has_permission(text)        caller's role has this key in role_permissions (active permanent
                                members only)
app.audit_row_change()          AFTER INSERT/UPDATE/DELETE row trigger writing activity_log:
                                entity = table name, action = insert|update|delete, entity_id = new/old.id
                                (or TG_ARGV[0] as the id column), diff = {old:{}, new:{}} of the changed
                                columns only (updated_at excluded), actor_id = auth.uid() or null (system).
                                A transition function that writes an audited table sets the transaction
                                setting app.audit_override = '{"action": "...", "meta": {...}}' first
                                (1.3): the trigger's row then carries the workflow action name and meta
                                (e.g. the deactivation reason) instead of a generic 'update', and the
                                function writes no second row. Consumed by the FIRST audited write of
                                the transaction, so set it right before the row it describes (a
                                function that writes a history row first labels that row instead).
                                on_behalf_of_id (4A): the override's on_behalf_of, else (4A review S2)
                                the row's own on_behalf_of column on an insert or on an update that
                                changes on_behalf_of or done_at (a comment or a stage tick for a
                                freelancer through the API); never on another update or a delete
app.in_transition()             true while the statement runs as the function owner (inside a security
                                definer transition function, a migration, a seed or a service-role job);
                                false for a direct API write as authenticated / anon. Nothing to switch on
app.protect_columns()           BEFORE UPDATE trigger; TG_ARGV = column names that may change only
                                while app.in_transition(). Raises FORBIDDEN otherwise. Every state
                                column gets it (ADR-0006 "trigger guard")
app.members_self_edit_guard()   BEFORE UPDATE on members: without team.manage only full_name and phone
                                change; the Owner row never loses its role outside a transition
app.members_insert_guard()      BEFORE INSERT on members: outside a transition a new row is invited,
                                with no joined_at / deactivated_at
app.create_org_settings()       AFTER INSERT on organizations: the org_settings row with launch defaults

-- Session and bootstrap functions (task 1.2, ADR-0012). public schema (RPC), security definer,
-- search_path = ''. EXECUTE is revoked from public AND anon explicitly: Supabase's default
-- privileges grant it to anon on every new public function.
public.session_login(user_agent, ip_hash)    inserts session_events(login) for the calling active
                                member (app.current_member()); UNAUTHENTICATED otherwise. Called
                                once per sign-in and once when a recovery link opens a session.
                                No activity_log row: the session_events row is the record
public.session_sign_out(user_agent, ip_hash)   "Sign out of this device" (3b.1, §3): the same for
                                logout and nothing else. (session_logout() and app.attendance_logout(),
                                the 2.x pair that also stamped the attendance day, were dropped by the
                                3c.1 contract migration)
public.bootstrap_owner(user_id, email, full_name, org_name)   service_role only. Creates the single
                                organization when none exists and the first, active Owner member for
                                an existing auth user; CONFLICT once any member exists. Called by
                                scripts/bootstrap-owner.mjs, which prints a one-time recovery link and
                                never handles a password

-- Team functions (task 1.3, WORKFLOWS §1a). public schema, security definer, search_path = '', the
-- same grants. Each one writes its activity_log row through app.audit_override (above).
public.member_invite(user_id, email, full_name, role, job_title_id)
                                team.manage. Inserts the invited member row for the auth user the action
                                just created with auth.admin.generateLink(type = invite). role is admin or
                                staff; CONFLICT when a member with that email exists; the auth user's
                                email must match. Audit action 'invited'
public.member_invite_refresh(member_id)
                                team.manage, member must be invited. Bumps invited_at; audit action
                                'invite_link_issued'. The action then generates a fresh link, and the
                                previous link stops working (GoTrue keeps one token per user)
public.member_self_status()     the caller's own status whatever it is (null with no row). RLS shows a
                                member row only to active members, so the invite link and set-password
                                steps read the status through this instead
public.member_accept_invite()   the caller's own row, invited → active with joined_at. Called by
                                setPassword() once the invited person's password is stored. Audit
                                action 'accepted'. Since 5.5 (migration onboarding_reachability, same
                                signature, same behaviour) it also inserts the new joiner's
                                member_onboarding row (§9): their first-login walkthrough starts here
public.member_deactivate(member_id, reason)
                                team.manage. active | invited → deactivated (deactivated_at). Never the
                                caller, never the Owner. Deletes the person's auth.refresh_tokens and
                                auth.sessions rows in the same transaction, so a live session cannot
                                refresh (ADR-0012). reason is optional free text, kept in meta.reason.
                                Audit action 'deactivated'
public.member_leaving(member_id) → jsonb
                                (leaving list, 26 Dec 2026) team.manage. What is open for a person, read
                                as the Deactivate window opens: their open tasks, who may take them, who
                                is busy at a shoot's time (app.leaving_busy), and what waits for the
                                Owner. Counts only, never an amount
public.member_leave(member_id, reason, client_moves, freelancer_moves, task_moves) → jsonb
                                (leaving list) team.manage, never the caller. Moves the clients, the
                                freelancers and the open tasks and then runs member_deactivate, all or
                                nothing; CONFLICT unless the three lists are exactly what the person has.
                                A taker kept in spite of a clash or leave is a task_warnings row
public.member_reactivate(member_id)
                                team.manage. deactivated → active when joined_at is set, otherwise back
                                to invited (they still have to accept). deactivated_at is cleared; the
                                activity log keeps the history. Audit action 'reactivated'
public.list_item_move(list_key, item_id, direction)
                                (1.4) lists.manage. Swaps an entry's `position` with the neighbour
                                above or below it (archived entries skipped) in ONE update that
                                touches no other column, so a reorder cannot revert a rename another
                                editor just made and the order is never half-written. Returns the
                                neighbour's id, or null at either end. A plain edit: the audit
                                trigger's two 'update' rows are the record
public.member_change_email(member_id, new_email)
                                (1.4) team.manage. Changes the login identity of an active, invited
                                or Owner row: CONFLICT when the address is another member's,
                                VALIDATION when it is malformed or unchanged. Writes members.email
                                only; the sign-in itself is moved by the action through
                                auth.admin.updateUserById(email_confirm: true), which is the
                                supported way and the reason this is not one transaction (the
                                action rolls the Auth change back when the rpc refuses). Sessions
                                are left alive: nothing reads the email from the JWT. Audit action
                                'email_changed', meta.from / meta.to
app.members_job_title_guard()   BEFORE INSERT/UPDATE on members: job_title_id, when set, is an
                                unarchived list_items row with list_key = 'job_title' of the same org
app.seed_org_lists()            AFTER INSERT on organizations: the launch job titles (PRODUCT §7)

-- Freelancers (4A, ADR-0013, WORKFLOWS §1b). Same conventions and grants as the team functions.
public.member_add_freelancer(full_name, job_title_id, phone, coordinator_id)
                                team.manage. The freelance member row (a fresh uuid, role staff, active,
                                engagement freelance, no email, joined_at now) and its first
                                member_coordinators row. The coordinator: an active permanent Admin or
                                Staff (VALIDATION otherwise, the Owner included). Audit actions
                                'freelancer_added' (members) and 'coordinator_set' (member_coordinators).
                                Notifies the coordinator (§9; the row is 5.1's)
public.member_set_coordinator(member_id, coordinator_id, reason)
                                team.manage. Closes the freelancer's current member_coordinators row
                                (to_at) and opens the next (set_by, reason) in one transaction; allowed
                                on a deactivated freelancer too (it prepares the reactivation).
                                VALIDATION for a permanent member or an ineligible coordinator,
                                INVALID_STATE when that coordinator is already current. Audit actions
                                'coordinator_closed' and 'coordinator_changed' (or 'coordinator_set'
                                when none was current). Notifies the new coordinator and the previous
                                one if still active (§9)
public.member_invite_employee(member_id, email)
                                team.manage. "Invite as employee": the active freelance row becomes an
                                invited permanent employee with that email on the SAME id (the action
                                created the auth user with this id first; the address must match it and
                                be free), invited_at now, joined_at cleared, the current coordinator row
                                closed (reason 'became_employee'). Audit action 'invited_as_employee'.
                                The action then issues the invite link exactly as member_invite's does
app.coordinator_of(member_id)   the freelancer's current coordinator (to_at null), or null. Security
                                definer, stable: every on-behalf check calls it at the moment of the action
```

**pg_cron's run log kept to 7 days (P2 item 5, v1.7.1, 2026-10-16, migration `p2_db_memory`, expand-only; ARCHITECTURE §19):** `app.cron_history_trim(p_now timestamptz default now(), p_batch integer default 1000)` → integer: deletes the rows of `cron.job_run_details` (pg_cron's own system log, not business data) whose `coalesce(end_time, start_time)` is more than 7 days before `p_now`, at most `p_batch` rows per statement (by `runid`) until a batch comes back short, and returns how many it deleted; a row with neither time is kept; `p_batch` below 1 is refused. Security definer (`search_path = ''`), execute granted to `service_role` only (revoked from `public`, `anon`, `authenticated`), as every internal `app` helper. Scheduled as the pg_cron job `cron_history_trim` at `15 22 * * *` (03:45 IST, after `notifications_remove_read`). No business table is trimmed, `activity_log` never. The same migration narrows two schedules to the runs their functions act on (WORKFLOWS §8): `client_work_alerts` `30-55/5 2 * * *` (08:00–08:25 IST), `digest_weekly` `*/5 2-18 * * *` (07:30–00:25 IST); the `supabase_realtime` publication is unchanged. pgTAP `80_db_memory`.

## 1. Organization, people and access
```
organizations        id, name, logo_file_id → files (3.3), timezone ('Asia/Kolkata'), created_at, updated_at
                     -- API UPDATE grant: name, logo_file_id (timezone stays IST, invariant 8; phase 1 review).
                     -- 3.3: logo_file_id must be a ready image file the caller uploaded (app.files_reference_guard);
                     -- replacing it archives the previous file row (app.files_archive_replaced trigger)
org_settings         org_id pk, weekly_off_days smallint[] (0=Sun..6=Sat), logout_reminder_time time,
                     ack_repeat_hours int (2), ack_escalate_hours int (4), ack_escalate_owner_hours int (8),
                     overdue_escalate_hours int (24), email_daily_cap_per_member int (20),
                     default_task_reminders jsonb, workload_warning_threshold int,
                     expense_receipt_above numeric(12,2) (500; 3b.3, expand-only: a claim above this
                     amount needs a receipt photo; check >= 0; in the API UPDATE grant, so
                     settings.manage edits it like the rest, from Settings -> Expenses),
                     expense_pay_day smallint (1; v3.13, owner 8 Dec 2026, migration
                     v313_pay_day_reminder, expand-only: the day of the month the Owner reimburses
                     approved claims, check 1..28; in the API UPDATE grant, settings.manage through the
                     existing policy, audited; Settings -> Expenses "Pay day"; the 08:00 IST
                     expense_pay_day job reminds the Owner that day or on the next working day,
                     app.expense_pay_day_due / app.expense_pay_day_reminder, service_role only,
                     pgTAP 180-181; WORKFLOWS §8),
                     end_day_cutoff_time time ('05:00'; 3b review, expand-only: yesterday's open day
                     can be ended until this IST time, never once today started; Settings ->
                     Thresholds, which offers 00:00-11:59)
                     -- kickoff 6 (owner decision 2026-10-07, built in 6.5, migration eod_report_weekly_digest,
                     -- expand-only): weekly_digest_day smallint not null default 1 (0=Sun..6=Sat, Monday;
                     -- check 0..6), in the API UPDATE grant (settings.manage through the existing UPDATE
                     -- policy; pgTAP 64 per role), edited in Settings -> Thresholds ("Weekly summary · Sent
                     -- on"): the day the weekly Owner digest goes at 08:00 IST, or straight after the End-day
                     -- cutoff saves the last day's report if later (WORKFLOWS §8 digest_weekly).
                     -- Amended 2026-10-08 (owner, unit 6B2; migration digest_since_last): a digest covers
                     -- the days since the last one sent, at most seven, so moving the day never skips one.
                     -- end_day_cutoff_time also starts the Owner's "End of day not recorded" count of
                     -- yesterday's unended days (attendance_end_not_recorded_yesterday(), decision 24 amended)
                     -- end_day_cutoff_time also sets when eod_reports saves a day (kickoff 6 decision 17)
                     -- Kickoff 7 amendment C E5 (owner 2026-10-08, migration client_work_escalations, expand-only):
                     -- item_overdue_escalate_hours int not null default 24 (check 1..168: hours an overdue client
                     -- item may stay open after its Admin's notice before the Owner's escalation) and
                     -- cycle_decide_escalate_days int not null default 2 (check 1..30: days after a cycle's
                     -- period end and the Admin's prompt before undecided items escalate to the Owner); both in
                     -- the API UPDATE grant, settings.manage through the existing UPDATE policy (the Owner; pgTAP
                     -- 71 per role), Settings -> Thresholds (7B). WORKFLOWS §5.4 item 21, §8 client_work_alerts.
                     -- v1.9 W0 (6b.1, migration working_hours, expand-only): working_hours_on boolean not
                     -- null default false (the switch: every W0 rule, the late mark, the end-time refusal,
                     -- the reminders, applies only while true; the release turns it on with W4),
                     -- late_grace_minutes int not null default 15 (check 0..120) and
                     -- early_leave_wait_minutes int not null default 30 (check 5..240); settings.manage
                     -- through the existing policy and a column grant (the Owner; pgTAP 121 per role).
                     -- v1.9 W4 (migration working_hours_on, owner-approved 2026-10-29): the switch's
                     -- default is now true and every existing organisation was switched on (audited
                     -- per row, action 'working_hours_on', meta source 'migration'); the Owner turns it
                     -- off in Settings -> Thresholds (Working day). pgTAP 121.
                     -- v1.9 W3 (6b.5, kickoff 6b decision 2, owner 2026-10-16; migration approval_reminders,
                     -- expand-only): work_start_time time not null default '10:00' and work_end_time time not
                     -- null default '18:00' (check start < end; the working hours, which W0's late start and
                     -- end time read too), approval_reminder_urgent_minutes int not null default 60 (check
                     -- 15..480: an urgent task waiting for the Owner is reminded this often within the working
                     -- hours), approval_reminder_high_times time[] not null default '{11:00,14:00,17:00}'
                     -- (check 1..8 times: the grouped reminders for high-priority tasks) and
                     -- approval_reminder_daily_time time not null default '11:00' (the grouped reminder for
                     -- medium and low tasks, with the leave and attendance waiting); all in the API UPDATE
                     -- grant, settings.manage through the existing UPDATE policy (the Owner; pgTAP 120 per
                     -- role), Settings -> Thresholds "Working day" and "Approvals" (the screen is W4).
                     -- 5B 5.4 follow-up (owner 2026-10-03, expand-only): reachability_clock_from timestamptz null,
                     -- set once to the release moment by migration reachability_clock_from_release: no one's
                     -- 48 h "can't be reached" clock starts before it (null: no floor).
                     -- kickoff 5 (2026-09-29, expand-only): quiet_hours_start time ('22:00'),
                     -- quiet_hours_end time ('07:00'), email_daily_cap_org int (90; check > 0) **added in
                     -- 5.1 step 1 (20260930050132), in the API UPDATE grant, no UI yet** (Settings ->
                     -- Thresholds edits them in a later 5A step); default_task_reminders becomes the launch
                     -- schedule in 5B (WORKFLOWS "Settled at kickoff 5")
                     -- API UPDATE grant: the eleven settings columns above, never org_id or the timestamps
                     -- defaults in brackets = launch settings (PRODUCT §7); default_task_reminders '[]' until
                     -- 5.3, workload_warning_threshold null until 4.3. Created by trigger with the organization
                     -- kickoff 4 (owner decision 2026-09-28): workload_warning_threshold defaults to 4 and is
                     -- set to 4 on existing rows (open tasks due the same IST day, WORKFLOWS §3.1 "Assignment
                     -- warnings"; check > 0), edited in Settings -> Thresholds
holidays             id, org_id, date, name, created_at, updated_at, unique(org_id, date)
                     -- API UPDATE grant: date, name
                     -- 1.4. RLS: every active member reads (a holiday is everyone's calendar);
                     -- insert/update/delete need settings.manage. Audited. The one configuration
                     -- table with a real DELETE (it has no archived_at): removing a mistyped date
                     -- is the Owner's, and audit_row_change() keeps the removed row. Deleting a
                     -- holiday never rewrites the past: attendance_days carries its own is_day_off
                     -- (2.1), decided on the day itself
members              id (= auth.users.id for a login; a fresh uuid for a freelancer), org_id, full_name,
                     email null (a freelancer has none), phone, avatar_file_id → files (3.3; own upload, raster only),
                     role member_role, job_title_id null → list_items (1.3), status member_status,
                     engagement engagement ('permanent'; 4A, ADR-0013),
                     invited_at, joined_at, deactivated_at, created_at, updated_at,
                     second_step_since null, signed_out_at null (v7.5, ADR-0019, migration v75_two_step_switch,
                     expand-only, no API grant to write either). second_step_since: two-step sign-in: null =
                     this person is not asked for a code, the default; else since when they are. Their own choice, in
                     every role (owner 24 Dec 2026). Written by second_step_choose(), second_step_reset(),
                     app.second_step_recover(), app.second_step_all_off() and app.members_second_step(). signed_out_at: every session that signed in before it is over; written by
                     second_step_reset() and app.second_step_recover()
                     unique partial index (org_id) where role = 'owner'; unique index on lower(email)
                     -- 4A as built: the FK members.id → auth.users is gone (a freelancer has no auth
                     -- row; expand-only, nothing reads it); check members_email_matches_engagement:
                     -- (engagement = 'permanent') = (email is not null). A freelance row has role =
                     -- staff for permission arithmetic, no auth.users row, no invite (member_invite()
                     -- refuses the id: "Use Invite as employee"), joined_at set on creation. Created
                     -- only by member_add_freelancer(full_name, job_title_id, phone, coordinator_id)
                     -- (team.manage): app.members_insert_guard() refuses an API insert with engagement
                     -- = freelance, and engagement is a protected column (transition functions only).
                     -- Every attendance and leave function, the day gate and the 2.5 jobs act on
                     -- permanent members only (PERMISSIONS §3): app.attendance_require_self() refuses a
                     -- freelance caller, comp_leave_grant() a freelance member, app.absent_check(),
                     -- app.end_day_reminder_due(), attendance_today_detail() and month_summary() select
                     -- engagement = 'permanent'. A later tasks-only login attaches an auth.users row to
                     -- this same id (ADR-0013 §7), so nothing about it ever moves.
member_coordinators  id, member_id → members (the freelancer), coordinator_id → members (an active
                     permanent Admin or Staff), from_at, to_at null (the current one), set_by, reason,
                     created_at
                     -- 4A, ADR-0013: history, never rewritten. unique partial index (member_id) where
                     -- to_at is null (exactly one current coordinator); check member_id <> coordinator_id.
                     -- Written only by the team functions (team.manage): member_add_freelancer() opens
                     -- the first row; member_set_coordinator(member_id, coordinator_id, reason) closes
                     -- the current row and opens the next in one transaction (INVALID_STATE when that
                     -- coordinator is already current; allowed on a deactivated freelancer, so
                     -- reactivation can be prepared); refused when the coordinator is not an active
                     -- permanent Admin or Staff, is the freelancer, or the member is not freelance.
                     -- member_deactivate(freelancer) closes the current row (reason 'deactivated') and
                     -- member_reactivate(freelancer) needs a current row again (INVALID_STATE "Set a
                     -- coordinator first"), the handover pattern: two calls. member_deactivate(coordinator)
                     -- is CONFLICT while an active freelancer points at them.
                     -- 4A review (M2): member_deactivate(coordinator) also closes the current rows of
                     -- DEACTIVATED freelancers still pointing at them (a coordinator set to prepare a
                     -- reactivation; reason 'coordinator_deactivated'), and member_reactivate(freelancer)
                     -- also refuses (INVALID_STATE) while the current coordinator is no longer an active
                     -- permanent Admin or Staff (their row locked, as app.coordinator_eligible() does).
                     -- RLS (4A review S4, owner decision 2026-09-29): team.view reads every row, reason
                     -- included; the reason of a coordinator change is the Owner's and the Admins' (like a
                     -- deactivation reason), so a coordinator, current or former, reads their own rows
                     -- only through the coordinated_freelancers view, without it. No API writes. Audited
                     -- (actions coordinator_set, coordinator_changed, coordinator_closed, with meta.reason;
                     -- those entries are team.view only, activity_log_select_member_coordinators).
                     -- kickoff 4 (owner decision 2026-09-28): the coordinator is never the Owner (refused
                     -- as not an Admin or Staff); a coordinator may have many freelancers (no uniqueness on
                     -- coordinator_id). Freelancer -> employee: the Owner's "Invite as employee",
                     -- member_invite_employee(member_id, email) (team.manage): the action first creates
                     -- the auth user WITH THE SAME id (auth.admin.createUser({ id, email })), then the
                     -- function sets engagement = permanent and email, status -> invited (invited_at =
                     -- now(), joined_at cleared so acceptance stamps the join and attendance starts the
                     -- IST day after it), closes the current row (to_at, reason 'became_employee');
                     -- refused on a permanent row, a deactivated freelancer, a taken email or when the
                     -- auth user is missing or carries another address. Never permanent -> freelance.
                     -- member_change_email() refuses a freelance row (INVALID_STATE: no sign-in exists).
                     -- No tasks-only login in phase 4 (ADR-0013 §7 keeps it possible).
                     -- app.coordinator_of(freelancer_id) → the current coordinator (null when none),
                     -- used by every on-behalf check and by notification routing (WORKFLOWS §9).
                     -- status, invited_at, joined_at, deactivated_at are protected columns (transition
                     -- functions only, 1.2/1.3). RLS: own row; every row for team.view; writes team.manage;
                     -- own name/phone/avatar editable (PERMISSIONS §3). job_title_id is in the API
                     -- role's UPDATE grant, and app.members_self_edit_guard() keeps it team.manage-only
member_directory     view (security definer): id, org_id, full_name, phone, role, status, job_title_id,
                     created_at, avatar_file_id (appended in 3.3), engagement (appended in 4A).
                     Everyone's row for team.view, plus the caller's own, plus the freelancers the
                     caller currently coordinates and (Kickoff 4 decision 21, 4C) everyone who was on
                     or acted on a task the caller can see: creator, current and past approvers
                     (activity meta from/to), current and removed assignees and who noted for them,
                     reviewers, commenters, tickers, submitters, every actor of the task's audit
                     entries (warnings aside) and the current coordinator of a freelancer assignee.
                     4C rewrote it set-based: the WHERE is team.view or m.id in
                     app.directory_visible_ids(), computed once per query (4A's per-row walk took 2 s
                     for one Staff read of 82 members); app.directory_visible(uuid) stays as the
                     single-row form. No email (PERMISSIONS §2); phone only for team.view, the person
                     themselves and a freelancer's current coordinator (null on a co-worker seen
                     through a shared task).
freelancer_coordinators  view (security definer; 4C, decision 21): member_id, coordinator_id, from_at of
                     the CURRENT member_coordinators rows, never the reason: every row for team.view,
                     otherwise the rows whose freelancer and coordinator the caller may both name (a
                     freelancer on their task: "Asha · Freelancer · with Ravi"). Select only
coordinated_freelancers  view (security definer; 4A review S4): id, member_id, coordinator_id, from_at,
                     to_at, set_by, created_at: the caller's own member_coordinators rows (coordinator_id =
                     the caller), current (to_at null) and past, never the reason. "Your freelancers"
                     on /me (4C) reads it; names and phones come from member_directory. Select only
role_permissions     role member_role, permission text, pk(role, permission)   -- seeded
session_events       id, member_id, kind ('login'|'logout'), at, user_agent (≤ 512), ip_hash
                     -- append-only, written only by session_login() (1.2) and
                     -- session_sign_out() (3b.1). ip_hash = salted SHA-256 of the client IP
                     -- (SESSION_IP_HASH_SALT) or null; never the IP, never an unsalted hash.
                     -- RLS: own rows; all for attendance.view_all
access_refusals      member_id → members (cascade), org_id → organizations (cascade), day date (IST),
                     refusals int (> 0, default 1), first_at, last_at, noted_at null; pk (member_id, day)
                     -- NOT USED, and empty: the count of refusals ("No access") of v7.5 Q6 was taken back
                     -- before it was live (owner 2026-12-24). The app writes nothing here, the morning job
                     -- access_refusals_daily is off the schedule (migration v75_refusals_not_counted), and the
                     -- functions access_refusal_note() and access_refusals_daily() stay uncalled. RLS on with
                     -- no policy and no API grant: service_role only.
push_subscriptions   id, member_id (default auth.uid(), cascade), endpoint unique, p256dh, auth, user_agent,
                     created_at, last_seen_at,
                     platform ('android'|'ios'|'desktop'|'other'), is_standalone bool (PWA installed),
                     label (device name shown to the member), last_success_at, last_failure_at,
                     failure_count, disabled_at, disabled_reason ('gone'|'expired'|'signed_out'|
                     'deactivated'|'removed'), last_test_at
                     -- kept across closing the app (full payloads, ADR-0009 amendment); removed on
                     -- "sign out of this device"; deactivation disables every row ('deactivated',
                     -- member_deactivate, 5.1). See PRODUCT §4.11 and WORKFLOWS §9a.
                     -- 5.1 as built: RLS own rows only (nobody else ever reads an endpoint). The API
                     -- inserts (member_id = self, endpoint, p256dh, auth, user_agent, platform,
                     -- is_standalone, label; app.push_subscriptions_guard, SECURITY INVOKER since the 5.1
                     -- review (S4; as its owner in_transition() was always true and it never ran): an
                     -- active permanent member, for themselves),
                     -- updates (p256dh, auth, user_agent, platform, is_standalone, label, last_seen_at)
                     -- and deletes its own rows; the result columns (last_success_at, last_failure_at,
                     -- failure_count, disabled_*, last_test_at) are the dispatcher's (service_role,
                     -- protect_columns). 5.2 as built (step 2): the API writes through three RPCs:
                     -- push_subscription_upsert(endpoint, p256dh, auth, platform, is_standalone, label,
                     -- user_agent) (an active permanent member; takes the endpoint over from a disabled
                     -- row, or from another member's ACTIVE row only with that row's own p256dh and auth,
                     -- else FORBIDDEN (20261001003242: a shared browser hands everyone the same keys;
                     -- knowing an endpoint is not enough); clears the result columns; https, or http on the
                     -- loopback host for the local e2e fake push service), push_subscription_remove(
                     -- endpoint) ("Sign out of this device": the row is deleted, own rows only) and
                     -- push_subscriptions_tested() ("Send a test notification" stamps last_test_at; no
                     -- notifications row). The dispatcher's writes: push_subscription_result(id, sent |
                     -- gone | error) (service_role): sent = last_success_at + failure_count 0; gone =
                     -- disabled 'gone'; error = failure_count + 1, disabled 'expired' at the fifth in a
                     -- row; a disabled row stays disabled.
                     -- 5A review fixes (20261001053934_review_5a_fixes): INSERT and UPDATE are revoked
                     -- from authenticated (a direct insert skipped every check of the upsert: any
                     -- http URL, any number of rows); the API writes only through the RPCs (DELETE
                     -- stays granted on own rows; the app uses push_subscription_remove). The upsert
                     -- checks the keys strictly (base64url; p256dh 65 bytes starting 0x04, auth 16
                     -- bytes), takes only https endpoints on a DNS host (no IP literal, no localhost /
                     -- .local / .internal / .localhost), allows http on the loopback host only while
                     -- app.local_flags holds 'push_loopback_endpoints' (the local seed writes it; never
                     -- staging or production), and caps a member at 10 ACTIVE rows: the 11th disables
                     -- the least recently seen other row as 'expired' (never refused: a new phone must
                     -- always work). push_test_claim() ("Send a test notification") refuses
                     -- RATE_LIMITED while any active row of the caller was tested under 30 s ago,
                     -- else stamps last_test_at on them, under a row lock, before anything is sent.
                     -- Not audited (5.1 review S5): the member's own device state, as task_reads; its
                     -- writes are the member's subscribe / sign-out on their own device and the
                     -- dispatcher's result of every send (an audit row per send would flood
                     -- activity_log with nothing anyone reviews); deactivation, the one business event
                     -- that touches it, is audited by member_deactivate itself.
                     -- 5B 5.5 (migration onboarding_reachability, owner decisions 2026-10-03):
                     -- push_subscription_remove_own(p_id) ("Remove" on Me's device list: one of the
                     -- caller's own OTHER devices stops getting notifications; the row was deleted
                     -- (kept as 'removed' since 2026-10-06, below), that device is not signed out;
                     -- anyone else's row, the Owner's included, NOT_FOUND; not audited, as
                     -- push_subscription_remove). push_status_own() (the layout's one
                     -- read, replacing the endpoints select): the caller's active endpoints and
                     -- app.push_band(caller). app.push_band(member) (service_role only): null while an
                     -- active subscription has last_success_at set and failure_count < 2; else the
                     -- member's app.reachability_state when it is not 'ok'; else 'unconfirmed' (on,
                     -- nothing received yet). last_success_at is any delivery on record: a real
                     -- notification the dispatcher sent (since v1.3.0) counts exactly like a test
                     -- (owner 2026-10-06; pgTAP 60). "Send a test notification" now records each device whose
                     -- push service accepted the test with the dispatcher's own
                     -- push_subscription_result(id, 'sent') (last_success_at, failure_count 0), called by
                     -- the server with the service role for the caller's own devices it just pushed to.
                     -- Me reads user_agent (own rows) to name each device in plain words; it is never
                     -- shown.
                     -- 5.5 owner answers 2026-10-06 (migration reachability_owner_answers): **Remove
                     -- sticks.** push_subscription_remove_own(p_id) no longer deletes: it keeps the row,
                     -- disabled 'removed' (the CHECK widened; a row already removed is NOT_FOUND; the
                     -- rule is unchanged: own rows only, anyone else's NOT_FOUND, the Owner included).
                     -- push_subscription_upsert() is now the AUTOMATIC subscribe (the re-subscribe on
                     -- load, the service worker's pushsubscriptionchange) and refuses the caller's own
                     -- 'removed' row for that endpoint with INVALID_STATE, so the device stays off when
                     -- opened again; push_subscription_turn_on() (same arguments, a new RPC) is the
                     -- member's own "Turn on" tap on that device (the band's sheet, Me, the walkthrough)
                     -- and clears the marker (the same row comes back active). Both run
                     -- app.push_subscription_save(…, p_explicit) (service_role only), the upsert's
                     -- latest body plus that one check. push_subscription_remove(endpoint) ("Sign out
                     -- of this device") leaves a 'removed' row alone, so signing in there again does
                     -- not turn it back on. Another member's automatic subscribe on a shared browser
                     -- still takes a removed row over (the mark is the remover's). Me's device list
                     -- leaves 'removed' rows out. Every reader of active devices (push_targets, the
                     -- test, the cap of 10, push_status_own, app.reachability_state, app.push_band)
                     -- already skips disabled rows; reachability counts 'removed' as no device.
                     -- public.push_band_census() (service_role only, stable, read-only): the active
                     -- members whose app.push_band is 'unconfirmed' and their active devices (people,
                     -- devices), for the staging-only dispatch job push-band-count.
app.local_flags      flag text pk check (flag in ('push_loopback_endpoints')), set_at
                     -- 5A review fixes (20261001053934): switches that exist ONLY on a local or CI
                     -- database. Written by supabase/seed.sql, which no hosted project runs (deploy
                     -- runs `db push` only), so staging and production never hold a row. In schema
                     -- app (not exposed by the API); RLS on, no policy, every privilege revoked from
                     -- anon and authenticated: read only inside SECURITY DEFINER functions.
                     -- 'push_loopback_endpoints': push_subscription_upsert also takes
                     -- http://127.0.0.1|localhost[:port]/ endpoints (the e2e fake push service).
```

**P2 session reads (v1.7.1, 2026-10-15, migration `p2_session_bundle`, expand-only; ARCHITECTURE §19):** `public.session_bundle()` → one row `(not_noted, changes_requested, badge, to_decide, unread, pending_days, pending_requests, pending_notes, pending_claims)`: the signed-in shell's counts in one round trip instead of up to six, most of which waited for the member row. **Security invoker** (RLS decides every row it counts, exactly as the separate API reads did); stable; execute granted to `authenticated` only (revoked from `public`, `anon`, `service_role`). The four task columns are `task_counts()`'s; `unread` is the caller's notifications with `read_at` null; `pending_days` (attendance days `pending_review`), `pending_requests` (leave requests `submitted`, `source <> 'attendance'`) and `pending_notes` (extra-work notes `submitted`) only for a caller holding `attendance.decide`, `pending_claims` (expense claims `submitted`, a count, never an amount: invariant 2) only for one holding `attendance.decide` and `expenses.decide`, else null. One row for any authenticated caller, zeros and nulls for anyone who is not an active member. The member row (`getSessionState`: the auth decision, also every action's and route handler's) and `push_status_own()` (the band, which the shell draws) stay their own reads, started in the same wave; the counts stream. pgTAP `81_session_bundle` (renumbered from 79 on 2026-10-16: 79 is `client_work_bulk_and_rounds`) (each role, deactivated, invited, anon refused, every number against the read it replaced).

**v1.9 W4 Q2 (2026-11-02, migration `session_bundle_early_leaves`, expand-only; owner-approved via the advisor):** `public.session_bundle()` is re-created from its P2 definition (dropped first: its result columns grow; same name, no arguments, same grants and security invoker) with one more column at the end, **`pending_early_leaves`**: the early-leave requests waiting for the Owner (`early_leave_requests.state` `waiting`, or `left_unanswered`, which is not yet decided: deciding moves it to `approved` / `corrected`), counted only for a caller holding `attendance.decide` (the Owner), **0 for anyone else**. The Approvals badge adds it (the shared layout, no new read: it rides in the bundle) and the Owner's Today "Needs you" lists both groups ("Leaving early", "Left early, not answered") from the read Approvals already makes. The released v1.8 app reads the columns it knows by name, so the extra one is harmless. pgTAP `126_session_bundle_early_leaves` (each role, each state).

**v5.1.3 (2026-12-31, migration `leaving_early_one_line`, expand-only):** `session_bundle().pending_days` leaves out a waiting day with an ask to leave early whose day is over: that is one line, counted with the asks (`pending_early_leaves`, as it was, so the app still reads the asks whenever there is one, the released app as well). `app.decisions_waiting()` counts such a line under `attendance` and leaves it out of `early_leave`: the same total. Same names, arguments and results. pgTAP `281_v513_leaving_early_one_line` (each path, each role), `126`.

**v7.0 request keys (migration `v70_request_keys`, expand-only; owner Q3, 14 Nov 2026):** **`public.request_keys`** `(member_id → members, request_key uuid, kind text, entity_id uuid null, payload_hash text (an md5, held to its 32 characters), created_at)`, primary key `(member_id, request_key)`: the repeat-safe creates' ledger. RLS on with **no policy** and no grant to `anon` or `authenticated`: no role reads or writes it through the API (pgTAP 194). Written only by **`app.request_claim(key, kind, hash)`** (security definer: inserts the caller's key; on a repeat returns the stored `entity_id`, or `CONFLICT` when the kind or the arguments' hash differ; a concurrent duplicate waits on the key's row) and **`app.request_done(key, entity)`**, inside one `_once` call's transaction, so a refused or failed create keeps no key. **Eight new functions beside the ones they call, each untouched:** `task_create_once`, `task_request_create_once`, `project_create_once`, `project_create_grouped_once`, `item_add_once`, `item_add_grouped_once`, `client_create_once`, `expense_claim_submit_once`, each `(request_key uuid, <the same arguments and defaults>) returns uuid`, security invoker (every check, history row and notification is the called function's), `authenticated` and `service_role` only; a null key is exactly the old call. A new task's warnings are left out of the comparison: they are worked out from the people's bookings, and the task the first call made is one of them. **The plain inserts:** `task_comments.request_key`, `client_contacts.request_key` and `clients.request_key` (uuid null) with the partial unique indexes `task_comments_request_key_idx (author_id, request_key)`, `client_contacts_request_key_idx (client_id, request_key)` and `clients_request_key_idx (org_id, request_key)` (`where request_key is not null`); the data layer reads a unique refusal on a keyed insert as "already saved" and answers with the first row, or refuses when its details differ (`sameDetails`, `core/lib/request-key.ts`). Rows are never deleted (about 100 bytes each). Staging already held the November versions of these objects from the v7.0 branch's preview, so the migration creates only what is missing and replaces functions in place: the same schema on a fresh database, production's and staging's.

**v7.0 security hardening (migration `v70_security_hardening`, expand-only; v2.0 security review L2, L3):** `task_page`'s `last_read` adds `tr.member_id = auth.uid()`, and `own_week`'s thresholds and `working_day_rule`'s weekly days name the caller's organisation, instead of leaning on RLS alone for "own row"; every answer is the same as before (pgTAP 193 widens the policies to prove it). `app.task_request_visible`'s comment points at its security-definer copy, `app.requests_to_decide_count()`.

**v7.5 (22 and 24 Dec 2026, migrations `v75_two_step_switch`, `v75_two_step_helpers` and `v75_two_step_own`, expand-only; ADR-0019, WORKFLOWS §1c, pgTAP 207, 208 and 210): two-step sign-in.** `app.current_member()` and `app.has_permission()` answer nobody for a session that owes its code (`app.sign_in_owed`) or that a reset has ended (`members.signed_out_at`). **`public.sign_in_status()`** → `jsonb` `{status, role, code}`: the caller's own sign-in: their member status, or for an active member `ended` or `owed`; whether an authenticator app is set up; null without a member row. **`public.second_step_choose(on)`** (every member, their own row only, a code entered in the last 10 minutes; else FORBIDDEN; on, only with an app set up, else INVALID_STATE; off, it removes that app, also one set up and never turned on (`app.second_step_app_gone`); no session ends; the same value again changes nothing; history `members` / `second_step_on`, `second_step_off` on their own row). A choice takes the caller's own row, a reset the Owner's and then that person's (pgTAP 210). **`public.second_step_reset(member_id)`** (`team.manage`; never the Owner's own; `INVALID_STATE` when nothing is set up): removes the person's `auth.mfa_factors`, `auth.sessions` and `auth.refresh_tokens`, clears `second_step_since`, sets `signed_out_at` and ends their push subscriptions (`disabled_reason` `signed_out`); history `members` / `second_step_reset`. **`app.second_step_recover()`** (off the API; the Owner's written step, `docs/runbooks/two-step-sign-in.md`): the Owner's own off, their app, sessions and push subscriptions gone, nobody else's touched; history `second_step_recovered`. **`app.second_step_all_off()`** (off the API; `docs/runbooks/incident.md`, before going back to a version without the code's screen): off for everybody, their apps gone, no session ended; returns a line saying for how many; history `second_step_off` by nobody. Two fields of a `members` row, read with it: **`two_step_set_up`** (whether that person has an app; the Owner's only, null for anybody else) and `two_step_offered`. **Since 24 Dec 2026 (migration `v75_two_step_own`, functions only)** two are there only for v4.22.0, which still calls them: `second_step_switch(on)` (`settings.manage`) is the Owner's own `second_step_choose`, and `two_step_offered` is true on one's own row.

**v2.0 X3 (2026-11-05, migration `session_early`, expand-only; advisor-approved on #89):** `public.session_early()` → one `jsonb` object, the shell's three first-byte reads in one round trip instead of three (ARCHITECTURE §19 "Six connections": every route's first wave was 4 shell reads before its own). **Security invoker**, stable, `search_path` empty, execute granted to `authenticated` only (revoked from `public`, `anon`, `service_role`). Keys: **`member`**: the caller's own `members` row as the app read it (`id`, `email`, `full_name`, `role`, `status`, `avatar_file_id`, `job_title` `{name}` or null), **under RLS** (`where id = auth.uid()`), null when RLS shows none; **`own_day`**: `attendance_own_today()`'s one row as an object, **only** for an active permanent member holding `attendance.self`, else null, with **`own_day_refused`** naming the refusal that function would raise (`UNAUTHENTICATED` not an active member, `FORBIDDEN` the Owner or a freelancer), else null; **`push`**: `push_status_own()`'s row (`endpoints`, `band`) or null. Own data only, keyed on `auth.uid()` inside the function; never another member's. `session_bundle()` is unchanged. The app starts it as **one** early token read before the JWT check (`readBeforeCheck`'s guarantees unchanged: its answer is used only once `getClaims()` has verified the session for the same id; otherwise each part is read again the usual way). pgTAP `130_v2_session_early` (each role, an inactive member, anon refused, and each key equal to the read it replaces). **Step 3 (migration `session_early_own_hours`, expand-only, `create or replace`, the same security, grants and existing keys):** one more key, **`own_hours`**: `attendance_own_hours()`'s row where `own_day` is answered, else null (the Owner, a refused day, no session), so the strip's own hours ride in the same read (`getOwnHours`; an answer without the key is read the usual way). pgTAP `131_v2_session_early_own_hours` (each role, own data only, refused days, no session); 130's key check now asserts the first four keys stay. **`public.own_week(from_date, to_date)`** (migration `own_week`, expand-only): one `jsonb`, `{holidays: [{id, date, name}], events: [{id, title, state, event_date, event_start_at, event_end_at, location, client_id, task_type_id, primary_owner_id, assignee_ids}]}`: the holidays in the window and the tasks with an event date in it, not cancelled, current assignees only, by event date then start (no start first). The week strip's two reads in one (`listOwnWeek`: Today, My Day, Tasks). **Security invoker** (RLS decides every task and assignee exactly as for the tasks API read; the strip keeps the reader's own), stable, empty `search_path`, `authenticated` only; the window is 1 to 62 days (Today's events horizon; the Admin's Issues read that far), anything else `VALIDATION`. No client record, no money, no Owner-only table. pgTAP `132_v2_own_week` (grants, each role equal to the API read, 23:30 IST in its own day, cancelled and past-window left out, removed assignees left out, holidays windowed, the window refused). **`public.attendance_board_today()`** (migration `attendance_board_today`, expand-only; `attendance_today_detail()` and `attendance_hours_today()` unchanged): one `jsonb` `{people, hours, refused}`: for a caller holding `attendance.view_all` (the permission both require), `people` is `attendance_today_detail()`'s rows and `hours` `attendance_hours_today()`'s, each in its own order; anyone else gets both null and `refused` (`UNAUTHENTICATED` / `FORBIDDEN`, as those functions raise, never raised here). The Owner's Today board in one read, and an Admin's /today one quick read instead of two refused ones (`readBoardToday`, shared by `getTodayPeople` and `getHoursToday`). Security invoker, stable, empty `search_path`, `authenticated` only. pgTAP `133_v2_attendance_board_today` (grants; the Owner's parts equal to the two functions in order; Admin, Crew and a deactivated member refused with the code those functions raise). **The /my-day folds (migration `x3_my_day_folds`, expand-only, `create or replace` of `own_week` with the same security, grants and existing keys; `session_early()` untouched so the shell stays lean):** two more keys on `own_week`: **`leave`**, the caller's own approved leave touching the window (`[{type, start_date, end_date}]`, `member_id = auth.uid()`, `listApprovedLeaveBetween`'s filter), and **`freelancers`**, the member ids the caller coordinates now (`coordinated_freelancers`, `to_at` null; not windowed; `listOwnFreelancerIds`' read). The week strip's own leave and the lists' "for Asha" ride in the read the page already makes (My Day, Tasks, an Admin's Today); an answer without a key is read the usual way. pgTAP `134_v2_my_day_folds` (each role equal to the API read, own data only, the earlier keys stay, `session_early` has no `freelancers`). **The Tasks tab's counts (migration `own_week_tasks_counts`, expand-only, `create or replace` of `own_week` with the same security, grants and existing keys; `session_early()` and `session_bundle()` untouched, so the shell stays lean):** three more keys on `own_week`, not windowed: **`requests_to_decide`**, the pending task requests the caller may decide, never their own (`countRequestsToDecide`), from **`app.requests_to_decide_count()`** (security definer, as `task_counts()`: `app.task_request_visible`'s branch decided once, the Owner every pending request of the org, a `task_requests.decide` holder those with no client **not made by an Admin** or one of their clients (`app.admin_client_ids()`), anyone else 0, with the policy's org check. **The Admin rule follows migration `20261111030554_requests_to_decide_admin_rule`** (v2.0 X6 review, 2026-11-11, `create or replace`, expand-only, the same security, grants and `language sql`): an Admin decides another member's no-client request only when the requester is not an Admin, exactly as `task_request_visible`'s decider branch, since a no-client request made by an Admin is the Owner's to decide; the first version (`own_week_tasks_counts`) counted, for an Admin, every pending no-client request, other Admins' included; so the cost follows the pending rows, not every request ever made, which RLS would check one by one before the state filter since enum equality is not leakproof; **a change to `task_request_visible` must change it too**, and pgTAP 135's drift guard holds them equal); **`ack_escalate_hours`**, **`ack_escalate_owner_hours`**, the organisation's `org_settings` values under RLS (null when no row is visible; the app then reads the settings the usual way). The Tasks tab and an Admin's Today take them from the week read they already make (`readRequestsToDecideWith`, `readEscalationWith`); an older `own_week` without the keys is read the usual way. pgTAP `135_v2_own_week_tasks_counts` (the helper's grants; the drift guard: the helper, `own_week`'s key and the RLS count equal over a mixed fixture for the Owner, an Admin, Crew, an Admin without `task_requests.decide`, after a client handover and after a decision, and since `20261111030554` a second Admin's pending no-client request, which no Admin counts; the thresholds per role; no session; the earlier keys stay, `session_early` and `session_bundle` untouched). **`public.templates_library()`** (migration `templates_library`, expand-only, a new function): one `jsonb`, Settings → Templates' five reads in one: `task_templates`, `task_types`, `project_templates`, `deliverable_templates`, `stage_presets`, each exactly the rows, columns, filter (not deleted; every type) and order (by name; types by position; an id breaks a tie) of its API read (`listTaskTemplates`, `listTaskTypes`, `listProjectTemplates`, `listDeliverableTemplates`, `listStagePresets`), mapped by each module's own mapper (`readTemplatesLibrary`). **Security invoker**: each table's policy decides (`templates.manage`, `lists.manage`, the org), so a caller without a key gets `[]` as the API read gave them. Stable, empty `search_path`, `authenticated` only. With one field-definitions read for the task and project fields (`listAllDefinitionsOf`), the page's first wave is six. pgTAP `136_v2_templates_library` (grants; each role's keys equal to the five reads; a deleted template left out, an archived one kept; Crew `[]` for the templates). **`public.task_page(p_task_id, p_comments, p_activity)`** (migration `task_page`, expand-only, a new function): one `jsonb`, a task's page's ten unshared reads in one: `task` (`getTask`, every column, or null), `assignees`, `stages`, `comments` (the latest `p_comments`, newest first), `submissions`, `reviews`, `activity` (the task's history, the latest `p_activity`), `last_read` (the caller's own), `coordinators` (`freelancer_coordinators`), `freelancers` (the caller's current) and `labels` (`client_labels`), each exactly the rows, columns, filter and order of its read (where that order could tie, a column breaks it). **Security invoker**: every table's and view's policy decides, so a task the caller may not see is null with every child empty. `p_comments` 1..201 and `p_activity` 1..200, else `VALIDATION`. Stable, empty `search_path`, `authenticated` only. `readTaskPage` maps it with each read's own mapper (`assigneesFrom`, `activityFrom`, `coordinatorsFrom`, `clientLabelsFrom`, …); with the shared types and task fields and the tab title, the page's first wave is six. pgTAP `137_v2_task_page` (grants, limits, each role's keys equal to the reads, Crew not on the task gets null and nothing else). **The /leave folds (migration `leave_folds`, expand-only, two new functions; `comp_leave_balance()`, `comp_leave_dates()` and every table unchanged):** **`public.own_comp_leave()`** → `jsonb` `{balance, balance_refused, dates, dates_refused}`: `comp_leave_balance(auth.uid())`'s row and `comp_leave_dates()`'s rows in its order, each called unchanged; an `app.fail` refusal (SQLSTATE P0001 only) is carried as its code, never raised, so the other part still answers (`readOwnCompLeave`: a refused balance throws as `getCompBalance` did; refused dates are none, as the layout took a failed `listCompDates`). **`public.working_day_rule(from_date, to_date)`** → `jsonb` `{weekly_off_days, holidays}`: `org_settings.weekly_off_days` as RLS shows it and the holiday dates in the window by date (1..62 days, else `VALIDATION`; `getWorkingDayRule`). Both security invoker, stable, empty `search_path`, `authenticated` only. /leave 7 → 6, /leave/attendance 7 → 5, /leave/extra-work 7 → 6. pgTAP `138_v2_leave_folds` (grants; each role equal to the reads, refusals carried as the codes the functions raise, own data only; the window). **`public.client_overview(p_client_id)`** (migration `client_overview`, expand-only, a new function): one `jsonb`, a client's Overview reads in one: `contacts` (`listContacts`), `open_tasks` (`countOpenTasksForClient`), `client_fields` and `contact_fields` (`listDefinitions`, mapped through `core/custom-fields`' `definitionsFrom`), each exactly as its read, and **`owner_notes` only where RLS shows the `client_private` row (the Owner's alone): an Admin or Crew gets no `owner_notes` key at all**. Security invoker, stable, empty `search_path`, `authenticated` only. Not the layout's reads (a client row's prefetch runs the layout and reads no page data). **Used only by the client Overview page: no search, export, Realtime or notification path.** First wave 10 → 6. pgTAP `139_v2_client_overview` (grants; the Owner, the client's Admin, another Admin and Crew each equal to the reads; no `owner_notes` key for anyone but the Owner, the Owner's equal to the row); `clients.spec` asserts the Admin's page HTML and RSC payload never hold a seeded Owner note. **`public.project_page(p_project_id)`** (migration `project_page`, expand-only, a new function): one `jsonb` with exactly the keys `project` (`getProject`'s columns with its `template` {name, deleted_at} and `contact_name`), `cycles`, `stages`, `blueprints`, `unfinished` (`listItemRows({open, done, projectId})`'s items with their project, client and cycle, inner joins as PostgREST's `!inner`), `fields` (the company-wide project fields) and `presets` (the stage presets not deleted), each exactly as its read. **Never money**: only the columns those reads name (invariant 2's tables are untouched; the project page reads no amount or rate at all). Security invoker, stable, empty `search_path`, `authenticated` only. Not the layout's reads or the tab title (a prefetch reads no page data). First wave 12 → 6. pgTAP `140_v2_project_page` (grants; the Owner, the client's Admin, another Admin and Crew each equal to the reads, another Admin and Crew null with empty children; the exact key sets of the answer, the project and an item). **The Owner's board once per call (migration `attendance_hours_once`, X3 (b), read-only):** `app.attendance_hours_on(member, date, settings, working)` is `app.attendance_hours`'s body with the organisation's settings and the day's working-day rule given (internal, `service_role` only); `app.attendance_hours(member, date)` reads them and calls it (every transition and job gets exactly what it got), and `attendance_hours_today()` reads them once per call, not once per member. pgTAP `142_v2_attendance_hours_once` (equal to the old bodies for every member over 50 days with working hours on and off, and the Owner's board).

## 2. Configuration (customization as data)
```
list_items           id, org_id, list_key ('job_title'|...), name, description, color, icon,
                     position, meta jsonb, is_system, archived_at, created_at, updated_at
                     -- API UPDATE grant: name, description, color, icon, archived_at (position only through
                     -- list_item_move(); list_key, is_system and meta never through the API)
                     -- 1.3 (core/lists). unique (org_id, list_key, lower(name)) where archived_at is
                     -- null. RLS: every active member reads; insert/update need lists.manage; no
                     -- DELETE (archive instead). Audited. Seeded per organization by trigger with the
                     -- launch job titles (PRODUCT §7); 1.4 adds the Settings screen
                     -- 3b.3: list_key 'expense_category' (seeded Travel, Food, Materials, Other) is the
                     -- Owner's list: app.list_items_owner_guard() refuses an API insert or update of
                     -- it without expenses.decide, although Admins hold lists.manage
task_types           id, org_id, name, kind task_type_kind, shows_on_calendar bool,
                     has_location bool, default_reminders jsonb, color, icon, position,
                     is_system, archived_at, created_at, updated_at,
                     has_handin bool not null default true
                     -- has_handin ("Takes files" since v5.5; v5.0 "Has hand-in", owner 25 Nov 2026; migration
                     -- 20261217165439_v50_handin_files, pgTAP 187): its tasks take hand-in files (the Files
                     -- card, handin_file_start; app.task_type_has_handin). Every kind; on for every
                     -- existing type and by default for new ones; the Owner turns it off in Settings ->
                     -- Task types (settings.manage: the existing policy and owner guard; an API UPDATE
                     -- column grant). Off: no file is taken (INVALID_STATE) and the card shows only a
                     -- version that already holds files. Mark done never needs a file.
                     -- color (6.4b, kickoff 6 decision 25; migration task_type_colors, pgTAP 66): the
                     -- type's calendar colour, lower-case #rrggbb from the curated palette (blue #2563eb,
                     -- indigo #4f46e5, violet #7c3aed, purple #9333ea, magenta #c026d3, teal #0d9488,
                     -- cyan #0891b2, sky #0284c7; never red, green, amber or grey, which the calendar keeps
                     -- for overdue, holidays, due counts and leave): check task_types_color_palette, NOT
                     -- VALID (earlier values stay; the app draws them in the default, blue); null = blue.
                     -- The launch types' defaults (Normal sky, Shoot / Site Visit blue, Meeting violet,
                     -- Posting teal, Review / Approval indigo, Other cyan, Custom purple) backfilled where
                     -- null (audit 'backfilled') and seeded by app.seed_org_task_types(). Edited in Settings
                     -- -> Task types (settings.manage: the existing policy and owner guard).
                     -- seeds: Normal(normal), Shoot / Site Visit(event, calendar, location),
                     --        Meeting(event, calendar, location), Posting(event, calendar),
                     --        Review / Approval(normal), Other(normal), Custom(custom)
                     -- 4A as built: seeded for every organization by app.seed_org_task_types() (AFTER
                     -- INSERT on organizations) and backfilled; is_system false (the Owner renames or
                     -- archives them). unique (org_id, lower(btrim(name))) where archived_at is null.
                     -- RLS: every active member reads; insert / update need settings.manage, and
                     -- app.task_types_owner_guard() refuses a write without it even where a policy
                     -- would allow one (PERMISSIONS ³), and, for every writer, archiving the
                     -- organization's last active type (INVALID_STATE; 4C review L1). API UPDATE grant: name, shows_on_calendar,
                     -- has_location, default_reminders, color, icon, archived_at (position through a
                     -- move function with the Settings screen). No DELETE. Audited. kind decides the
                     -- task's fields (task_create): event -> event_date required, event times and
                     -- purpose allowed; has_location -> location allowed; default_reminders -> the
                     -- task's reminder_rules when none are given (kickoff 4 decision 14).
                     -- kickoff 4 (owner decision 2026-09-28): the Owner's list. A guard refuses insert,
                     -- update, move and archive without settings.manage (Admins hold lists.manage but only
                     -- pick types; PERMISSIONS ³). Tasks have no stage presets: stage_presets are projects' (7.4)
stage_presets        id, org_id, name, stages text[] (ordered), archived_at
                     -- as built (7.1, migration client_work_schema, pgTAP 67): name 1..80, stages 1..12 each
                     -- 1..120 (trimmed by app.stage_presets_guard, security invoker, which also keeps the
                     -- author: created_by = the caller on an API insert, never changed). API: SELECT, INSERT
                     -- (name, stages), UPDATE (name, stages, archived_at). The seeded row is named "Video"
                     -- with the stages Script, Shoot, Edit, Posted (app.seed_org_stage_presets, AFTER INSERT
                     -- on organizations; backfilled once). Screens: 7.4
                     -- kickoff 7 (owner decision 2026-10-01, decision 22; built in 7.4): + created_by → members,
                     -- created_at, updated_at. RLS: active members with lists.manage read; insert by
                     -- lists.manage (Owner, Admins); an Admin updates and archives only their own
                     -- (created_by = caller), the Owner any (the task_templates rule). 1–12 stages, each
                     -- name non-empty; unique (org_id, lower(btrim(name))) where archived_at is null.
                     -- No DELETE (archive). Audited. Copied into project_stages when chosen, so an edit
                     -- never touches a project. Seeded once per organisation (AFTER INSERT on
                     -- organizations, and backfilled) with "Video: Script → Shoot → Edit → Posted":
                     -- data only (owner note): created_by null, editable and archivable like any other;
                     -- no code, test or migration logic may depend on its name or stage names
field_definitions    id, org_id, entity ('client'|'contact'|'project'|'item'|'task'),
                     client_id null (a field that exists for one client only),
                     task_type_id null (a field that exists for one task type only; FK → task_types since 4A),
                     key, label, help_text, type field_type, options jsonb, required,
                     section, position, archived_at, unique(org_id, entity, key, client_id, task_type_id)
                     -- rows with entity in ('project','item') are Owner-only to create/edit (PERMISSIONS ¹)
                     -- kickoff 3: global client/contact rows Owner-only; client_id rows by the Owner or
                     -- that client's current Admin (PERMISSIONS ²); type immutable once a value exists
                     -- (guard trigger); archive only, never delete; select values store the option key
                     -- 3.2 as built: key ~ ^[a-z][a-z0-9_]{0,39}$ (derived from the label, then fixed);
                     -- options jsonb [{key, label}] (non-empty for select / multi_select, [] otherwise);
                     -- position fractional index (appended); client_id only with entity client|contact,
                     -- task_type_id only with entity task (4.1). Unique on (org_id, entity, key,
                     -- coalesce(client_id), coalesce(task_type_id)). API UPDATE grant: label, help_text,
                     -- type, options, required, section, position, archived_at (entity, key and the
                     -- scope never move). Writes are decided by app.field_definition_writable(entity,
                     -- client_id): lists.manage plus PERMISSIONS ¹ ² (global client/contact and every
                     -- project/item row: the Owner; a client-scoped row: the Owner or that client's
                     -- current Admin; task rows: lists.manage). Reads: task rows for every active
                     -- member (4.1 forms); the rest for lists.manage on a visible scope. Audited.
                     -- app.field_definitions_guard() refuses a type change once any clients.custom_fields
                     -- or client_contacts.custom_fields holds the key (4.1 / 7.x extend it to their tables;
                     -- 7.1: projects, project templates' field_defaults and project_items).
```
Entities with custom fields have `custom_fields jsonb not null default '{}'`, validated against active definitions on every write (`core/custom-fields`).

#### The Owner-only Delete: templates, stage presets and holidays (v1.8 V5a item 6b; owner 2026-10-22)
> Migration `v5_owner_delete` (2026-10-22; pgTAP 87). **Expand-only, works on the team's existing data:** two nullable columns on each of the four template tables (every existing row: both null, so the pair checks hold), one trigger function, three functions and one restrictive DELETE policy on `holidays`. **No existing row is rewritten** except, at the moment the Owner deletes a task template, the open tasks that follow it (below).

**The choice: a soft "deleted" state, not a row delete.** `projects.template_id` and `tasks.template_id` are foreign keys, and the owner's rule keeps the template's name readable on everything made from it ("‹name› (deleted)"). A soft state keeps every FK valid, rewrites no project or task, and keeps the name where it already is (on the template row), so nothing new is copied onto the referencing side. A deleted template is **also archived** (the delete sets `archived_at`, and on `deliverable_templates` the required `archived_reason`, when they are not set yet), so every existing filter (`archived_at is null`: the pickers, the active-name unique indexes, `tasks_template_check`, `project_create`) already leaves it out and its name is free again. The lists filter `deleted_at is null` as well, so it never shows among the archived ones and Undo or a restore cannot bring it back.

```
project_templates, deliverable_templates, task_templates, stage_presets
                 + deleted_at timestamptz null, deleted_by → members null,
                   check (deleted_at is null) = (deleted_by is null),
                   check (deleted_at is null or archived_at is not null)
                 -- deleted by the Owner through template_delete (below) only: no API grant on either
                 -- column. app.template_deleted_guard (BEFORE UPDATE on the four tables): a deleted row
                 -- never changes again (INVALID_STATE "This template was deleted."), so it cannot be
                 -- edited, restored or un-deleted. SELECT is unchanged (the row stays readable to whoever
                 -- read it before), so a project's Details reads its name and says "(deleted)".
holidays         + RLS policy holidays_delete_before_date (AS RESTRICTIVE, FOR DELETE): only a holiday whose
                   date is after app.today_ist(). The screens delete through holiday_delete.
```
- `template_delete(kind text, template_id uuid) returns jsonb` — **the Owner only** (`app.is_owner()`, `FORBIDDEN` otherwise; signed out `UNAUTHENTICATED`). `kind` is `project`, `deliverable`, `task` or `stage_preset` (`VALIDATION` otherwise); the row is the caller's organisation's and not deleted yet (`NOT_FOUND`). Any time, used or not, active or archived. In one transaction: locks the row; writes **one `activity_log` row first** (`entity` = the table, `entity_id` = the template, `action` = `deleted`, `meta {name, kind, used, open}`: "deleted the template ‹name›"); for `task` only, copies the template's `reminder_rules` onto every **open** task (`todo`, `in_progress`, `changes_requested`) that follows it, i.e. `template_id` = it and its own `reminder_rules` = `[]`, and only when the template's list is not empty (the tasks trigger re-arms them with the same rules, so nobody's reminders change; each task's change is audited by `audit_row_change`); then sets `deleted_at`, `deleted_by` and, if not archived, `archived_at` (and `archived_reason` "Deleted" on a deliverable template). Nothing else changes: a project, deliverable, cycle or task keeps every stage, deliverable, month and value it has (templates and presets are copied, never read live; the V5d safety check). A submitted, approved, completed or cancelled task keeps its link, and `app.task_reminder_rules` still reads the deleted template's frozen list if it is ever reopened. Returns `{used, open, copied}`.
- `template_usage(kind text, template_id uuid) returns jsonb` — the Owner only (as above). What the confirm sheet says: `project` → `{used, open}` = the projects started from it and those still `open` / `in_progress`; `task` → the tasks that follow it and the open ones; `deliverable` and `stage_preset` → `{used: 0, open: 0}` (copied, never linked). Reads only.
- `holiday_delete(holiday_id uuid) returns void` — the Owner only (`app.is_owner()`; `settings.manage` is the Owner's). `NOT_FOUND` when it is not the organisation's; **`INVALID_STATE` when its date is today or earlier** ("A holiday on or before today stays: it already shaped attendance and leave."). One `activity_log` row first (`holidays`, `deleted`, `meta {name, date}`), then the row is deleted (`audit_row_change` keeps it too).
- All three: `security definer`, `set search_path = ''`, execute revoked from `public` and `anon`, granted to `authenticated`.

#### The Owner-only Delete of what was never used (v1.8 V5a item 6c; owner 2026-10-22)
> Migration `v5_owner_delete_unused` (2026-10-22; pgTAP 88), its judgement replaced by `v5_owner_delete_own_history` (V5b-0 item 8, owner 2026-10-22: **own history never blocks Delete**; `create or replace` of `app.unused_history_found`, expand-only, no schema change). **Expand-only, works on the team's existing data:** no column, table or policy changes; two public functions and three internal helpers. **No existing row is rewritten**; a row is removed only when the Owner deletes it and nothing has ever pointed at it.

**The owner's rule (22 Oct, with item 8): only OTHER records count as used.** The Owner deletes only a row no other record uses or used: no live, archived, cancelled, closed, paid or deleted row pointing at it, no other record's history row (`activity_log`) naming it, no notification and no old custom-field value. **The row's own lifecycle never blocks** (created, renamed, reordered, edited, archived, restored: every `activity_log` row on its own tables, audit and transition rows alike). Everything else stays Archive-only, so history never loses a name. **Kinds:** task types, job titles, expense categories (`list_items` by `list_key`), custom field definitions, **draft** clients (`state = 'draft'`) and client contacts. Never people, attendance, leave, expenses, tasks, projects, history or money.

**The choice: a real row delete, not a soft state** (unlike templates, which stay linked). The rule guarantees nothing points at the row, so no foreign key, picker or screen can meet a missing row, and no list needs a new filter. The name is never lost: the row's own creation history row keeps it (its `diff.new`), and the delete writes a `deleted` history row with the name (`meta.name`) before the row goes; `audit_row_change` also records the delete (`diff.old`).

**What "pointed at" means, checked inside the function, in its transaction, with the row locked (`for update`, so a concurrent foreign-key insert waits for the decision):**
- **Every foreign key** that references the row's table (read from `pg_constraint` at run time, so a table added later is covered too), whatever the referencing row's state. For a client its own one-to-one parts (`client_private`, `client_brand`) are not references; they go with it, but only when empty (below).
- **History of other records:** any `activity_log` row whose `entity_id` is the row or whose `diff` or `meta` names its id, **except every row on the row's own tables** (its own table; for a client also `client_private` and `client_brand`): its own lifecycle (creation, an edit, a rename, a reorder, an archive or restore, a primary change) never counts (item 8, replacing 6c's "any history beyond its creation"). Another record's history naming it (a member who once held the title, a claim once in the category, a task once of the type) still counts.
- **Notifications** (`entity_id`, `payload` or `link` naming the id) and **client-work alerts** (`entity_id`).
- **A custom field definition** (no foreign key points at it; values are stored under its `key`): any value or template default under its key on its entity's rows (`clients`, `client_contacts`, `tasks` and `task_templates.field_defaults`, `projects` and `project_templates.field_defaults`, `project_items`), and any history row of those tables whose `diff` old or new `custom_fields` / `field_defaults` holds the key. The key is matched across the entity, not only the field's own client or task type: refusing too often is safe, deleting too often is not.
- **A draft client:** also any non-empty note: `clients.notes`, `clients.requirements`, `client_private.owner_notes`, or anything in `client_brand` (logo, colours, fonts, tone of voice, brand notes). Other details on the row itself (phone, email, address…) are the client's own, not references.
- **A contact:** also the **primary** contact while another live contact of the client exists (deleting it would leave the client with no primary; archiving hands it over).
- **A task type:** also the organisation's **last active** type (`INVALID_STATE` "Keep at least one task type", as archiving; the same advisory lock).

```
(no schema change)
app.unused_delete_target(kind, target_id, org, lock) -> text     -- the row's name, locked when asked
app.unused_reference_found(kind, target_id, org)     -> boolean  -- the check above
app.unused_history_found(target_id, own text[])      -> boolean  -- history, notifications, alerts
-- internal helpers: service_role only
```
- `unused_usage(kind text, target_id uuid) returns jsonb` — **the Owner only** (`app.owner_delete_caller()`: signed out `UNAUTHENTICATED`, anyone else `FORBIDDEN`). `kind` is `task_type`, `job_title`, `expense_category`, `field`, `client` or `contact` (`VALIDATION` otherwise); the row is the caller's organisation's and of that kind (a list item of that `list_key`; a client in `draft`), else `NOT_FOUND`. Returns `{used: boolean}` only: no count and nothing about what uses it, so an expense category never tells anything about claims. Reads only.
- `unused_delete(kind text, target_id uuid) returns void` — the Owner only, the same kinds and refusals. In one transaction: locks the row; runs the check (used → `INVALID_STATE` "In use — archive it instead.", for a client "In use — it stays."); writes **one `activity_log` row first** (`entity` = the row's table, `entity_id` = the row, `action` = `deleted`, `meta {name, kind}`, plus `client_id` for a contact); then deletes the row (a client: its `client_brand` and `client_private` rows first).
- All of them: `security definer`, `set search_path = ''`; the two public ones revoked from `public` and `anon`, granted to `authenticated`.

## 3. Attendance and leave
```
attendance_days      id, member_id, work_date date (IST), is_day_off bool,
                     state attendance_state, submitted_choice attendance_choice null, submitted_at,
                     proposed_by_system bool (the absent check, or a day derived from approved leave,
                     or a system correction), final_status day_status null,
                     decided_by null (system), decided_at, decision_reason,
                     overtime_flag bool, overtime_reason,
                     worked_on_leave bool ("1 day worked": Present approved on an approved-leave day),
                     leave_request_id null, created_at, updated_at, unique(member_id, work_date),
                     second_leave_request_id null → leave_requests (v2.0.1, migration split_leave_days,
                     expand-only: on a day where both halves are off through two half-day requests,
                     the afternoon's; leave_request_id is then the morning's. check: needs
                     leave_request_id and differs from it. Under protect_columns. A fully-off split
                     day is `leave`, or `comp_leave` when both halves are comp: no new status)
                     started_at null, ended_at null, end_not_recorded bool (3b.1, expand-only:
                     the Start day and End day taps, and the 00:00 job's "end of day not
                     recorded"; check ended_at needs started_at and is not before it; all three
                     under protect_columns. The 2.x sign-in columns first_login_at /
                     last_logout_at / logout_not_recorded were backfilled onto started_at /
                     ended_at / end_not_recorded (audit 'backfilled', kickoff 3b decision 31) and
                     dropped by the 3c.1 contract migration)
                     -- 2.1. No org_id: the member carries it (like session_events). RLS: own rows,
                     -- all for attendance.view_all. NO insert/update/delete grant for the API role:
                     -- every change is a transition function, and the state columns carry
                     -- protect_columns as well. Audited through app.audit_override.
                     -- is_day_off is decided when the row is created and never re-derived from
                     -- today's holidays / weekly_off_days. Every time is the server clock (now());
                     -- session_events.user_agent / ip_hash are caller-supplied and are not evidence
                     -- v1.9 W0 (6b.1, migration working_hours, expand-only): late_minutes int null (check
                     -- > 0: minutes after org_settings.work_start_time at the Start day tap, set by
                     -- attendance_start_day() past the grace while working_hours_on; never on a day off, a
                     -- full or comp leave day or a morning half day), late_reason text null (<= 200; the
                     -- person's one line, attendance_late_reason()), stay_until timestamptz null and
                     -- stay_until_by null → members (the Owner's "Stay until" for that day,
                     -- attendance_stay_until()). Written by transition functions only, audited.
                     -- v7.2 (migration v72_clear_late, expand-only; owner 14 Nov and 23 Dec 2026): the
                     -- phone's note on a Late start, offline_tried_at timestamptz null (when it first
                     -- tried Start day with no network, by the PHONE'S clock), offline_clock_off_seconds
                     -- int null (that clock minus the server's as the note arrived) and offline_in_time
                     -- bool null (the try, the difference taken off, was within the grace); and the
                     -- Owner's Clear Late, late_cleared_at / late_cleared_by → members /
                     -- late_clear_reason text (<= 200), all three or none, only with late_minutes.
                     -- started_at, late_minutes and late_reason are NEVER changed by any of them: a
                     -- figure that counts a Late asks `late_cleared_at is null` as well.
attendance_stay_plans id, org_id, member_id → members, work_date (IST), until, set_by → members, set_at,
                     cleared_at null, cleared_by null → members (both or none), applied_day_id null →
                     attendance_days
                     -- v7.2 (migration v72_stay_until_any_day; owner 12 Nov and 23 Dec 2026): the Owner's
                     -- "Stay until" for a date whose day hasn't started. One live row per person and
                     -- date (unique partial index where cleared_at is null); a change or "Back to 6 pm"
                     -- clears it and keeps it. attendance_start_day() puts it on
                     -- attendance_days.stay_until (applied_day_id). RLS: SELECT own rows, or
                     -- attendance.decide in the org; no API write. Audited (set | changed | moved |
                     -- cleared | used). Whether it counts is never stored: app.stay_plan_not_used()
early_leave_requests id, org_id, member_id → members, day_id → attendance_days, requested_at (the "Ask to
                     leave early" tap), reason (1-300), end_at (the day's end time when asked), state
                     ('waiting'|'approved'|'stay'|'left_unanswered'|'corrected'|'lapsed'), left_at null
                     (the End day tap after the wait, unanswered), decided_by null → members, decided_at,
                     decision_reason null (<= 500), stay_reminded_at null, created_at, updated_at
                     -- v1.9 W0 (6b.1; owner 2026-10-22: the Owner alone decides, Admins get nothing).
                     -- One waiting request per day (unique partial index on day_id where state =
                     -- 'waiting'); check decided_by set exactly for approved, stay and corrected;
                     -- left_unanswered needs left_at. RLS: SELECT own rows, or attendance.view_all in the
                     -- org (the Owner); no API INSERT / UPDATE / DELETE (attendance_ask_leave_early(),
                     -- early_leave_decide(), attendance_end_day(), and since v5.1.3 early_leave_settle()
                     -- write it). Audited (audit_row_change). Computed column early_leave_over (v5.1.3,
                     -- app.early_leave_over): its day is over and nobody answered, so it is that day's own
                     -- line, settled by early_leave_settle(); attendance_decide() never touches it.
attendance_events    id bigint identity, attendance_day_id, action ('submitted'|'proposed_absent'|'derived_from_leave'|
                     'approved'|'corrected'|'overtime_flagged'|'started'|'ended'|'late_cleared'|
                     'late_clear_undone' (v7.2: the Owner's Clear Late and its Undo)), from_status, to_status, reason,
                     -- started | ended (3b.1): the Start day and End day taps (actor = the member).
                     -- 'logout' (2.x) is closed for new rows by a NOT VALID check (3c.1): rows that
                     -- carry it stay readable (never destroy history), nothing writes it
                     actor_id null (system), at                    -- append-only (no API writes);
                     -- readable with the parent day. Not audited: it is the history
leave_requests       id, member_id, type leave_type, start_date, end_date, reason,
                     state leave_state, source ('form'|'attendance'|'owner'), supersedes_id null,
                     half text null ('morning' | 'afternoon'; v1.9 W0, expand-only: which half of a
                     half day is off; check only with type half_day; older half days stay null and
                     carry no Late or early-leave rule; given by leave_submit(…, half),
                     leave_submit_comp(…, half), attendance_choose_leave_today(…, half))
                     requests_cancellation bool, decided_by null, decided_at, decision_reason,
                     created_at, updated_at
                     -- RLS and grants as attendance_days. Audited. Half day: start_date = end_date.
                     -- requests_cancellation (2.1): an employee's "cancel my approved leave" is a
                     -- new submitted row that supersedes the original; on approval the original AND
                     -- this row end cancelled, so "approved leave covering a date" is always
                     -- state = approved and nothing else
                     pair_id uuid null (v2.0.1, migration split_leave_days, expand-only: the two
                     halves of one "Full day: ½ comp + ½ leave" share it (leave_submit_split, or the
                     Owner's split-day correction); check: a paired row is a half_day with its half;
                     indexed where not null. The Owner decides a waiting pair together; once
                     approved each half stands on its own. `half` and `pair_id` are under
                     protect_columns since v2.0.1)
                     credit_days numeric(2,1) null (3b.2, expand-only: the comp leave credit this
                     request uses; check: null, or type = comp_leave with 1.0, or type = half_day
                     with 0.5. Set by leave_submit_comp() (1.0 / 0.5) and, since the 3c review, by
                     the two Owner routes attendance_decide(correct, comp_leave) and
                     leave_owner_edit(comp_leave) at 1.0; a 2.x gate comp leave carries null.
                     Under protect_columns)
                     -- own_leave_page(p_limit, p_offset) (the calm Leave requests, owner 23 Dec 2026,
                     -- migration own_leave_page, expand-only; pgTAP 228): the caller's own requests by
                     -- their dates, 20 a page: coming (end_date >= today, IST) by the nearest start, then
                     -- past by the latest; each with the leave it changes (original_type / _start / _end),
                     -- has_open_change and total = how many are paged. The withdrawn ones are on no page of
                     -- their own: every page ends with all of them, the latest first (the list's last line
                     -- says the whole number). Security invoker + member_id = auth.uid(), so the Owner gets
                     -- none of the team's here.
                     -- member_leave_page(p_member, p_limit, p_offset) (the calm People pages, owner
                     -- 23 Dec 2026, migration member_leave_for_owner, expand-only; pgTAP 230): one
                     -- person's leave on their page (Owner), the same order and columns, without the
                     -- requests that wait for the Owner (submitted, source not 'attendance'): those stand
                     -- above the list. Withdrawn ones are folded under every page, so each page ends with
                     -- all of them (at most 100) and the total counts the others.
                     -- person_waiting(p_member) -> jsonb { days, leave } (same migration; pgTAP 231): what
                     -- waits for the Owner about one person in one read, as Approvals has it: their days
                     -- in pending_review, of any month, and their requests of its Leave group, oldest
                     -- first, each with the leave it changes. Both security invoker: anyone's for
                     -- attendance.view_all, everybody else only their own rows.
extra_work_notes     id, member_id, work_date (IST, today or up to 7 days back), kind ('overtime'|'day_off'),
                     duration_minutes null (overtime only, rough), note (required), state ('submitted'|'reviewed'),
                     decision null ('granted'|'no_comp_leave'), day_marked_worked bool (day_off only),
                     decided_by null, decided_at, created_at, updated_at, unique(member_id, work_date, kind)
                     -- 3b.2 (PRODUCT §4.3a, kickoff 3b decisions 10-13). An overtime note or an
                     -- "I worked today" note on a day off, reviewed by the Owner in Approvals ->
                     -- Extra work. The grant it earned is the comp_leave_credits row whose note_id
                     -- points here; "Reviewed by the Owner" is decision = no_comp_leave. RLS: own
                     -- rows, all for attendance.view_all; no API writes (functions only). Audited.
comp_leave_credits   id, member_id, days numeric(2,1) (0.5 | 1.0), used_days numeric(2,1), reserved_days numeric(2,1),
                     granted_by, granted_at, granted_on date (IST), expires_on date (its last
                     day: the end of the IST month of granted_on or, where the Owner chose it, of the
                     next month; v5.1.0), note null (the Owner's, shown to the member),
                     note_id null -> extra_work_notes, revoked_at null, revoked_by null, revoke_reason null,
                     request_key uuid null (3b review: the grant dialog's key; unique per
                     (member_id, request_key) where not null), created_at, updated_at
                     -- 3b.2 (decisions 12, 14, 15, 17). check used + reserved <= days; a revoked
                     -- credit has used = reserved = 0. The status is DERIVED, never stored:
                     -- revoked_at -> revoked; used_days = days -> used; expires_on < today ->
                     -- expired (whatever is left is lost, and stays in history as expired);
                     -- reserved_days > 0 and nothing free -> reserved; else available with
                     -- days - used - reserved free. So there is no expiry job. RLS and grants as
                     -- extra_work_notes. Audited.
comp_leave_credit_uses
                     id, credit_id, leave_request_id, days numeric(2,1) (0.5 | 1.0),
                     state ('reserved'|'used'|'released'), created_at, updated_at, unique(credit_id, leave_request_id)
                     -- 3b.2 (decision 16): the ledger between a comp leave request and the credits
                     -- it draws on, oldest credit first. A submitted request reserves; approval
                     -- uses; reject / withdraw / cancel / supersede releases (the days go back to
                     -- the credit, which is simply expired by then if its month has passed). RLS:
                     -- through the credit's member (own, or attendance.view_all). Audited.
```
Functions (2.1, WORKFLOWS §1/§2). `public` schema (RPC), security definer, search_path = '', the usual grants. Each audited write is labelled through `app.audit_override`; a system correction carries `meta.system = true` (the audit trigger records the caller as actor). **No notification rows yet:** 5.1 adds them to every function below; the WORKFLOWS §9 recipient is named in each function's comment. The `app.*` helpers of this task that write or read across members (`attendance_event`, `attendance_apply_leave`, `attendance_release_leave`, `leave_covering`, `leave_overlaps`, and since 2.2 `leave_supersede_gate`, `leave_clash`, `leave_clash_label`; `attendance_logout` went with 3c.1) are **executable by service_role only**: the security definer functions call them as the owner, and `00_core_base` lists them as the exception to "authenticated may execute app.*".
```
app.ist_day_start(date)         -> timestamptz: midnight IST of that date (stable). SQL mirror of
                                core/time istDayStart(); use it for "events on this IST date" so an
                                index on the timestamp still applies
(attendance_touch(user_agent, ip_hash), the 2.x first-request gate that opened the day on sign-in,
                                was dropped by the 3c.1 contract migration; a day is opened by the
                                Start day tap, the prompt's leave choice or the 23:59 job, all through
                                app.attendance_open_day below)
public.attendance_submit(choice, reason, for_date)
                                attendance.self, today's own day. for_date (2.2, optional): the IST
                                date the gate screen was shown for; any other date is INVALID_STATE
                                ("The day changed. Choose again for today."). awaiting_choice -> pending_review;
                                or approved + proposed_by_system -> pending_review for choice =
                                present only ("I'm working today", leave_request_id kept). A leave
                                choice inserts leave_requests(source = attendance, today, submitted)
                                and links it; comp_leave is VALIDATION (3c.1: a credit is spent only
                                through leave_submit_comp). reason optional. Event submitted. Notifies nobody
public.attendance_decide(day_id, decision, status, reason)
                                attendance.decide. decision = 'approve' (pending_review only;
                                final_status = the submitted choice, or the proposed absent;
                                worked_on_leave when the choice was Present on a day linked to
                                approved leave, which stays untouched) or 'correct' (any state,
                                status required, REASON_REQUIRED without a reason; awaiting_choice
                                included, the gate then stops asking; Present on a date covered by
                                the linked approved leave sets worked_on_leave and that leave is
                                never touched, phase 2 review 2026-09-26). A linked submitted request is
                                decided in the same call: approved when the outcome equals its type,
                                otherwise rejected with the same reason. Correcting to a leave type
                                with no approved request of that type behind it creates
                                leave_requests(source = owner, approved) and links it; for
                                comp_leave (3c review) that request carries credit_days 1.0 and
                                draws the member's free credits valid on that date, the one that ends first
                                (app.comp_credit_draw), used at once (app.comp_credit_settle):
                                VALIDATION with none ("Comp leave needs an earned credit valid on
                                that date. Grant one first from their Leave tab.") or on a day off
                                ("That date is a day off. Comp leave is for a working day."); a
                                half comp day is not set here (leave_submit_comp's). A day whose
                                approved request already is comp leave is re-corrected without a
                                new request or credit. Events approved | corrected. Bulk = one call
                                per row. Notifies the member
(app.attendance_logout(member_id), the 2.x logout stamp, was dropped by the 3c.1 contract migration:
                                the End day tap is the end of a day, attendance_end_day below)
public.attendance_note_offline_try(tried_at, phone_now) -> boolean
                                v7.2. attendance.self, own day today: the phone's note, once, on a Late
                                day still pending_review, when the try (tried_at less the clocks'
                                difference) was before started_at and today. Else false, no error.
                                Audited offline_try_noted; nobody is told
public.attendance_clear_late(day_id, undo default false)
                                v7.2. attendance.decide; only while pending_review, both ways
                                (INVALID_STATE after a decision). Needs late_minutes and offline_in_time.
                                Decides nothing: the day still waits. attendance_events and the log
                                late_cleared / late_clear_undone; nobody is told. attendance_own_hours,
                                attendance_hours_today, month_summary_hours, report_people_days (and _v2)
                                and app.eod_report_payload leave a cleared Late out; a saved report and a
                                closed month are not touched
public.attendance_stay_plan_set(member_id, work_date, until) -> plan id
                                v7.2. attendance.decide; an active permanent member with attendance.self;
                                today to 60 days ahead, later than work_end_time that day; refused on a
                                day off and on leave (full, comp, or the afternoon off). Today once
                                started: attendance_stay_until(), returns null. The live one for that date
                                is cleared and replaced; the same time again changes nothing (today too).
                                stay_until_set to the person, push and in-app, never email
public.attendance_stay_plan_move(plan_id, work_date, until) -> plan id
                                v7.2. attendance.decide: changes one still ahead, its time or its day,
                                under the same refusals. To another day the old one is cleared in the same
                                step (audit 'moved') and one alert says both days. Onto today once started:
                                the day's own stay_until, the same one step and one alert (null). Onto a
                                date that has the same time already: only the old one goes, and is told
public.attendance_stay_plan_clear(plan_id)
                                v7.2. attendance.decide, before that day starts; the person is told. Taken
                                back already: nothing
public.attendance_stay_plans_ahead(member_id) -> (id, work_date, until, not_used)
                                v7.2. attendance.decide: live and unused from today on; not_used is
                                day_off | on_leave | null. Left out: today's once the day has started (it
                                never takes one then), and one work_end_time has overtaken. A day running
                                today with a Stay until comes with id null (the sheet's; no line)
app.stay_plan_not_used(member, date), app.stay_plan_rule(day_off, leave)
                                v7.2. The one rule for whether a plan counts, asked each time (a holiday
                                or a leave added later needs no job). service_role only: it says whether
                                somebody is on leave. app.attendance_hours_on() reads the live plan before
                                the start in the statement it already runs. app.stay_plan_put() is what set
                                and move share
public.attendance_flag_overtime(day_id, reason)
                                attendance.self, own day, any state: overtime_flag = true and
                                overtime_reason, REQUIRED (VALIDATION when empty, 2.2; a second call
                                replaces the reason). Event overtime_flagged. No approval, no
                                notification
public.attendance_flag_overtime_today(reason)
                                attendance.self. The Log out note (phase 2 review, 2026-09-26):
                                attendance_flag_overtime() on the caller's day for today, or on
                                yesterday's when there is none today and yesterday has a start and
                                no end, the day attendance_end_day() will close (3c.1). INVALID_STATE
                                when neither exists. Returns the day id
public.leave_submit(type, start_date, end_date, reason)
                                attendance.self. Never comp_leave (VALIDATION, 3c.1: a comp leave
                                request reserves a credit through leave_submit_comp). start_date >=
                                today, end_date >= start_date, at most
                                365 days (phase 2 review, 2026-09-26; app.leave_validate, shared by
                                leave_request_change and leave_owner_edit), half_day a single date,
                                reason optional (VALIDATION otherwise). CONFLICT when
                                the range overlaps the caller's own submitted or approved request;
                                rejected, withdrawn, superseded and cancelled rows never block.
                                source = form. Audit 'submitted'. Notifies the Owner
public.leave_withdraw(request_id)
                                own row, submitted -> withdrawn. Never a source = attendance request:
                                the attendance day is the single door for those. Audit 'withdrawn'
public.leave_request_change(request_id, type, start_date, end_date, reason, cancel)
                                own approved request that has not ended (2.3: end_date < today IST
                                -> INVALID_STATE "This leave has ended. Ask the Owner to correct it.";
                                ongoing leave stays changeable; past leave is the Owner's, through
                                the attendance day) -> a new submitted row with supersedes_id. A
                                change to type comp_leave is VALIDATION (3c.1: no credit would be
                                spent; cancel and request comp leave from the credit instead).
                                cancel = true copies type and dates and sets requests_cancellation;
                                otherwise the new dates are validated as in leave_submit (start may
                                stay the original's, end >= today) and checked for overlap against
                                everything but the original. One open change per request (CONFLICT).
                                The original stays approved until the decision. Audit
                                'change_requested' | 'cancellation_requested'. Notifies the Owner
public.leave_decide(request_id, decision, reason)
                                attendance.decide, submitted only, never source = attendance. reject
                                needs a reason (REASON_REQUIRED). approve: an original this row
                                supersedes becomes superseded (a cancellation: the original becomes
                                cancelled and this row too), then "a later leave wins" over every day
                                in range: pending_review (2.2: only a day not yet decided) ->
                                corrected to the leave type (actor null, reason "leave approved",
                                event corrected, and the gate's own still-submitted request for
                                that day is superseded); an untouched derived day follows the new
                                request; an awaiting_choice day in range -> the derived day. CONFLICT
                                when approved leave already covers the dates. 2.2: only a form or
                                owner request clashes (the message names its type and dates); an
                                approved source = attendance request on those dates is superseded
                                first (app.leave_supersede_gate) and its day, approved or corrected,
                                is corrected to this leave even when the type is the same. A day the
                                Owner decided, approved or corrected (not a gate leave), is kept and
                                its date returned.
                                Returns (state, kept_dates date[]) since 2.2. A cancellation (and a
                                superseded range) returns today's untouched derived day (approved,
                                proposed_by_system, no submission) to awaiting_choice (actor null,
                                reason "leave cancelled") so the gate asks again; past days are
                                history and stay. Audit 'approved' | 'rejected' | 'cancelled'
                                (+ 'superseded' | 'cancelled' on the original). Notifies the member
public.leave_owner_edit(request_id, type, start_date, end_date, reason)
                                attendance.decide, approved only: the original becomes superseded by
                                a new source = owner, approved row (any dates; CONFLICT while the
                                member has another open request on them, a pending change to this
                                one included), then the same day corrections as leave_decide. 2.2:
                                an approved gate leave on the new dates is superseded before the
                                overlap check (app.leave_supersede_gate, as leave_decide). Audit
                                'superseded' + 'approved'. Notifies the member. 2.4: returns
                                (new_id uuid, kept_dates date[]), the new row's id and the dates whose
                                Owner decision was kept, as leave_decide. 3c review: type =
                                comp_leave is one date ("Comp leave is one day at a time. Edit it
                                to a single date.") on a working day ("That date is a day off. Comp
                                leave is for a working day."), the new row carries credit_days 1.0
                                and, after the superseded row's release, draws the member's free
                                credits valid on that date (app.comp_credit_draw) and
                                uses them at once; VALIDATION with none ("Grant one first from
                                their Leave tab"), the original then stays approved. A comp day
                                moved to another date re-uses its own credit
public.leave_owner_cancel(request_id, reason)
                                attendance.decide, approved only, REASON_REQUIRED: -> cancelled, and
                                today's untouched derived day returns to awaiting_choice. Notifies
                                the member
(attendance_today(), the 2.4 read, was dropped by the 3c.1 contract migration in favour of
                                attendance_today_detail() below, which the Owner's card and board read)

-- Jobs (2.5, WORKFLOWS §8). app schema (not an RPC), security definer, search_path = '',
-- executable by service_role only; pg_cron runs them as postgres. Every write is labelled through
-- app.audit_override, actor null (system). No notification rows yet (5.1).
app.job_day(at, cutoff)         -> date: the most recent IST date whose cutoff time has passed at
                                `at` (stable, strict). 23:59 IST on D -> D; 00:00 IST on D+1 -> D; 23:58
                                IST on D -> D-1. Both jobs default to job_day(now(), '23:59')
app.attendance_open_day(member_id, date)
                                the member's day for that date, opened when there is none: approved
                                leave covering it (app.leave_covering) -> approved, final_status =
                                the leave type, proposed_by_system, leave_request_id, event and audit
                                'derived_from_leave'; otherwise awaiting_choice, audit 'opened'.
                                No sign-in time (3c.1 dropped the third argument: a start is the
                                Start day tap); is_day_off = app.is_working_day(date) is false.
                                Named-constraint on-conflict re-read, so a concurrent writer's row
                                is returned. THE CALLER HOLDS THE MEMBER'S leave: LOCK. Used by
                                attendance_start_day, attendance_choose_leave_today and absent_check
app.absent_check(for_date default null)
                                returns (work_date, member_id, day_id, outcome 'proposed_absent' |
                                'derived_from_leave'), one row per day written. for_date null: the
                                7 IST dates ending at job_day(now(), '23:59'), oldest first (catch-
                                up, WORKFLOWS §8); a given date: that date only, INVALID_STATE when
                                its cutoff has not passed. Per date: app.is_working_day null ->
                                INVALID_STATE (no single organization in scope, do not act), false
                                -> nothing at all. Then for each active member whose role holds
                                attendance.self and whose attendance started before the date
                                (app.to_ist_date(joined_at) < date), in id order, under the
                                member's leave: lock (before any row lock): no day + leave covering
                                -> attendance_open_day (a derived day with no start); no day, no
                                leave -> pending_review, final_status = absent, proposed_by_system;
                                awaiting_choice and not is_day_off -> the same
                                update. Event proposed_absent, audit
                                'proposed_absent'. Any other state, and a row marked is_day_off,
                                is left alone: running twice writes nothing. Notifies the Owner
                                once per run with everyone proposed (5.1; the return value is the
                                list)
(app.logout_not_recorded(), the 2.x 00:00 job, and its cron row were dropped by the 3c.1 contract
                                migration; app.end_not_recorded below is the 3b.1 job in its place)
cron.job                        'absent_check' at 29 18 * * * (23:59 IST) -> select
                                app.absent_check(). Scheduled by the 2.5
                                migration through cron.schedule(name, schedule, command), which
                                updates an existing name instead of adding a second job

-- 3b.1 Start day / End day (migration start_end_day; PRODUCT §4.2, WORKFLOWS §1 "Settled in
-- 3b.1", ADR-0012 amendment 2026-09-27). Built EXPAND-ONLY beside the 2.x functions while main's
-- app still called them on the shared staging database; the 3c.1 contract migration
-- (20260928131234_contract_phase3b) then removed attendance_touch(), session_logout(),
-- app.attendance_logout(), attendance_today(), app.logout_not_recorded() and the three sign-in
-- columns, and re-created the readers below without them.
public.attendance_own_today()   attendance.self (FORBIDDEN otherwise: the Owner has no day). Read only,
                                security definer (it needs app.is_working_day). One row for the caller
                                and today (IST): (work_date, attendance_started: today > the IST date
                                of joined_at, is_working_day: app.is_working_day(today) is not false,
                                the day row's columns or nulls, leave_type of the linked request,
                                yesterday_open_day_id / yesterday_started_at: yesterday's day with a
                                start and no end, the one attendance_end_day() will close;
                                covering_leave_type: approved leave covering today while no row
                                exists yet, so a leave day never prompts). The
                                Start-day prompt and the attendance strip read it (one call per
                                request)
public.attendance_start_day()   attendance.self, the caller's own day for today (IST). INVALID_STATE
                                on the joining day, on a day off (app.is_working_day false, or a row
                                marked is_day_off: "add an I worked today note"), when started_at is
                                already set, or when today is a leave or a decided absence.
                                Takes the leave: lock, opens today's row through
                                app.attendance_open_day(member, today) when there is none. Then:
                                awaiting_choice -> pending_review, submitted_choice = present,
                                submitted_at = started_at = now(), event started (null -> present);
                                an untouched day derived from full leave or comp leave -> the same
                                ("I'm working today", leave_request_id kept, event started from the
                                leave status); a half-day leave day, or a day already Present (a
                                2.x gate choice, or one the Owner decided) -> started_at = now()
                                only, the standing unchanged, event started (null -> null). The
                                start time is the tap, never the app opening. Audit action: started.
                                Returns the day id. Notifies nobody (the Owner's Today is the digest)
public.attendance_choose_leave_today(choice, reason)
                                attendance.self. The prompt's "On leave today? Choose leave":
                                choice must be leave or half_day (VALIDATION for present or
                                comp_leave: comp leave is requested from the leave form, decision
                                16). Joining day and a day off are INVALID_STATE. Takes the leave:
                                lock, opens today's row when there is none, then
                                calls attendance_submit(choice, reason, today), so the rules, the
                                source = attendance request and the audit are the 2.1 ones
public.attendance_end_day()     attendance.self. The caller's day with started_at and no ended_at:
                                today's, else yesterday's (an End day after midnight lands on the
                                previous day, the 2.1 late-logout rule carried over: a real time,
                                never made up). ended_at = now() and end_not_recorded = false in one
                                write (a late End day clears the 00:00 flag, as 2.5 did for logout),
                                event ended. INVALID_STATE with no started day ("Start your day
                                first") or when today's day has ended ("Your day has already ended":
                                End day is final, no resume). Yesterday is looked at only when today
                                has no start at all, so a second tap after today ended never writes an
                                end onto an open yesterday (3bA review), and only while the IST time
                                is before org_settings.end_day_cutoff_time (3b review, default 05:00;
                                INVALID_STATE past it: yesterday stays end_not_recorded, late work
                                goes in an overtime note). Returns (day_id, work_date). 3b.2
                                re-creates it with the optional overtime note (below)
public.session_sign_out(user_agent, ip_hash)
                                "Sign out of this device" (ADR-0012 amendment): session_events(logout)
                                for the calling active member and nothing else; the attendance day
                                is never touched. Replaced session_logout(), dropped in 3c.1. The push
                                subscription of the device goes with 5.2 (no table yet)
public.attendance_today_detail()
                                the 2.4 attendance_today() shape plus started_at, ended_at and
                                end_not_recorded per row (and without the three 2.x columns since
                                3c.1): the Owner's Today card and people board (3b: "Not started",
                                "Started 9:12", "End not recorded"). attendance.view_all. The old
                                function keeps its shape for main
public.attendance_end_not_recorded_yesterday()
                                (kickoff 6 decision 24 amended, owner 2026-10-08, unit 6B2;
                                migration end_not_recorded_yesterday, pgTAP 65) attendance.view_all
                                (FORBIDDEN otherwise), read only: from the End-day cutoff
                                (org_settings.end_day_cutoff_time) through the rest of today, the
                                active permanent members who mark attendance whose day for
                                yesterday (IST) has a Start day and no End day and is not decided
                                (state not approved / corrected), in attendance_today_detail()'s
                                columns with yesterday's day (started, end_not_recorded true).
                                The Owner's card counts them as "End of day not recorded"; the
                                board's end_not_recorded group lists them. The rule at a moment is
                                app.attendance_unended_yesterday(org, p_now) (internal, service_role)
app.end_not_recorded(for_date default null)
                                the 00:00 IST job (WORKFLOWS §8), the same date rule as
                                app.absent_check: every day on the date with started_at set,
                                ended_at null and end_not_recorded false gets the flag, under the
                                member's leave: lock; audit end_not_recorded, no event. Returns
                                (work_date, member_id, day_id). Idempotent. Notifies nobody
app.end_day_reminder_due(at default now())
                                read only, service_role: the members to remind at 20:30 IST
                                ("You haven't ended your day", WORKFLOWS §9): every day on the IST
                                date of `at` with started_at set and ended_at null, for active
                                members. Returns (member_id, day_id, started_at). The notification
                                rows and the schedule are 5.1's (kickoff 3b decision 32)
cron.job                        'end_not_recorded' at 30 18 * * * (00:00 IST) -> select
                                app.end_not_recorded() (the 2.x logout_not_recorded row is gone, 3c.1)

-- 3b.2 Extra work and comp leave credits (migration extra_work_comp_leave; PRODUCT §4.3a,
-- WORKFLOWS §2 "Settled in 3b.2", kickoff 3b decisions 10-17). Expand-only again: the 2.x
-- leave functions keep their signatures and meaning (a settle on a request with no credit
-- uses is a no-op); leave_submit() is untouched and stays main's.
public.extra_work_note_submit(kind, work_date, note, duration_minutes default null)
                                attendance.self. kind overtime | day_off; work_date between today - 7
                                and today (IST) (VALIDATION otherwise: "up to 7 days back"); note
                                required (VALIDATION); duration_minutes 1..1440, overtime only (a
                                day_off note stores none). An overtime note on a day off, or a
                                day_off note on a working day (app.is_working_day), is VALIDATION
                                naming the other kind. A day before attendance started (the joining
                                day or earlier) is VALIDATION. One note per member, date and kind
                                (CONFLICT, a concurrent duplicate included). Audit 'submitted'.
                                Returns the id. Notifies the Owner
public.extra_work_note_decide(note_id, decision, days default null, mark_day_worked default false, note default null, use_by default null)
                                attendance.decide, submitted only (INVALID_STATE). decision grant
                                (days 0.5 | 1.0 required, VALIDATION) creates a comp_leave_credits
                                row (granted_on = today IST, expires_on = use_by as
                                comp_leave_grant takes it, v5.1.0; VALIDATION with no_comp_leave,
                                note_id = this note, the Owner's optional note) or no_comp_leave
                                ("Reviewed by the Owner", no credit). mark_day_worked is for a
                                day_off note only (VALIDATION otherwise): under the member's leave:
                                lock, the attendance day for work_date is created (is_day_off,
                                corrected, present, decided by the Owner, reason 'worked on a day
                                off') or corrected to present when it does not already count as
                                Present; the leave request behind it, if any, is not touched. The
                                note -> reviewed with decision, day_marked_worked, decided_by/at.
                                Audit 'reviewed' (+ 'granted' on the credit, 'corrected' on the
                                day). Returns the credit id or null. Notifies the member
public.comp_leave_grant(member_id, days, note default null, request_key default null, use_by default null)
                                attendance.decide, independent of any note (decision 14): an active
                                member of the org whose role holds attendance.self (NOT_FOUND /
                                VALIDATION otherwise), days 0.5 | 1.0, expires_on = use_by (v5.1.0,
                                migration comp_leave_use_by): the last day of this IST month (also
                                without one) or of the next; any other date VALIDATION, a day that
                                is over "The month has turned: …". Takes the member's leave: lock. Idempotent on request_key
                                (3b review): the same key returns the first credit, CONFLICT when the
                                amount or the last day differs. Audit 'granted' (once). Returns the id. Notifies the member
public.comp_leave_revoke(credit_id, reason)
                                attendance.decide, REASON_REQUIRED. Only an unused, unreserved,
                                unexpired, unrevoked credit (INVALID_STATE naming why). The
                                member's leave: lock before the credit row, so a revoke and a
                                comp leave request serialise. Sets
                                revoked_at/by/reason. Audit 'revoked'. Notifies the member
public.comp_leave_balance(member_id default null)
                                read: the caller's own (attendance.self) or, with attendance.view_all,
                                anyone's. Returns (available_days, use_by, parts): the free days over
                                unrevoked credits with expires_on >= today, the latest such
                                expiry, and parts (v5.1.0): the free days of each last day,
                                [{"days", "use_by"}], the first to end first. own_comp_leave() hands
                                the whole row on
public.leave_submit_comp(start_date, half_day default false, reason default null)
                                attendance.self. A comp leave request for ONE date (a full day, type
                                comp_leave with credit_days 1.0, or a half day, type half_day with
                                credit_days 0.5), start_date >= today and a working day (VALIDATION
                                on a weekly day off or a holiday, 3b review), reason optional,
                                CONFLICT on overlap as leave_submit. Under the leave: lock the credits with
                                expires_on >= start_date (the date counts, not the decision) and
                                free days are drawn, the one that ends first and then the oldest
                                (expires_on, granted_at, id; v5.1.0): VALIDATION "not
                                enough comp leave for that date" when they do not cover it (checked
                                again after the draw, so a request never stands on nothing). Writes
                                the request, one comp_leave_credit_uses row per credit drawn
                                (reserved) and reserved_days. Audit 'submitted' (meta comp). Returns
                                the id. Notifies the Owner
public.comp_leave_dates()       attendance.self, read (3b review): the working days (no weekly day off,
                                no holiday) from today to the latest use-by date of the caller's free
                                credits, each with the free days valid on it: (work_date,
                                available_days). Empty with no free credit. What the leave form lists
public.leave_submit_split(work_date, comp_half, reason default null)
                                v2.0.1 (migration split_leave_days): attendance.self. "Full day: ½ comp +
                                ½ leave" on ONE working date, today or later: two submitted half_day rows
                                sharing a pair_id, comp_half (morning | afternoon) with credit_days 0.5
                                (drawn by app.comp_credit_draw and reserved) and the other half
                                as ordinary leave. The whole date must be free (CONFLICT with the half in
                                the way named). VALIDATION: the comp half, a day off, the past, not enough
                                comp leave. Audit 'submitted' (meta pair_id) and 'reserved'. Notifies the
                                Owner once ("requested a full day: ½ comp + ½ leave"). Returns the pair_id
app.holiday_release_comp()      AFTER INSERT / UPDATE OF date on holidays (3b review): every waiting or
                                approved comp leave request (credit_days not null) covering the new
                                date -> cancelled, decided_by = the Owner adding it, a reason naming
                                the holiday; today's untouched derived day released; the credit
                                released (app.comp_credit_settle). Audit 'cancelled' (meta holiday)
                                and 'released'. Notifies the member (5.1)
app.end_day_late_allowed(at, cutoff), app.end_day_cutoff(org)
                                3b review: whether an IST instant is before the End day cutoff, and
                                the org's cutoff (internal)
app.comp_last_day(p_use_by) returns date
                                internal (v5.1.0): the last day of a credit being granted, for
                                comp_leave_grant and extra_work_note_decide: this IST month's last
                                day (also for null) or the next one's, else VALIDATION
app.comp_credit_draw(p_member, p_request_id, p_on, p_days) returns numeric
                                internal (3c review; service_role only; the caller holds the
                                member's leave: lock). Reserves p_days of the member's unrevoked
                                credits with expires_on >= p_on, the one that ends first and then the
                                oldest (expires_on, granted_at, id; v5.1.0; for update): reserved_days on each credit drawn, one
                                comp_leave_credit_uses row (reserved) per credit, audit 'reserved'
                                with {leave_request_id, days}. Returns the days left undrawn; the
                                caller refuses the request when it is above zero. The
                                leave_submit_comp() loop, lifted; that function keeps its own copy
app.comp_credit_settle(request_id, outcome)
                                internal (service_role only). outcome used: every reserved use of
                                the request -> used (reserved_days -> used_days on the credit);
                                released: every reserved or used use -> released (the days go back
                                to the credit; an expired credit shows them as expired). A request
                                with no uses is a no-op, so the 2.x callers below keep their
                                meaning. Audit on the credit: 'used' | 'released'
public.leave_withdraw / leave_decide / leave_owner_cancel / leave_owner_edit
                                re-created with the same signatures: leave_withdraw and
                                leave_decide(reject) settle 'released'; leave_decide(approve)
                                settles the approved request 'used' and a cancelled or superseded
                                original 'released'; leave_owner_cancel and leave_owner_edit settle
                                the cancelled / superseded row 'released'
public.leave_request_change     re-created: a change (cancel = false) of a request with credit_days
                                is INVALID_STATE ("Comp leave can't be changed: ask to cancel it
                                and request it again"); asking to cancel stays allowed and releases
                                the credit on approval
public.attendance_end_day(overtime_note default null, overtime_minutes default null)
                                re-created (dropped, 3b.1's shape; main never called it): after the
                                end, a non-null overtime_note becomes extra_work_note_submit
                                ('overtime', the ended day's date, note, minutes) in the same
                                transaction. Returns (day_id, work_date, note_id)
```

**v2.0.1, halves (migration split_leave_days, pgTAP 150):**
- **Conflicts are per half.** `app.leave_conflict(member, start, end, type, half, exclude, approved_only)`
  replaces `app.leave_overlaps` / `app.leave_clash` in `leave_submit`, `leave_submit_comp`,
  `leave_submit_split`, `leave_request_change`, `leave_decide` and `leave_owner_edit`: two half days
  of one date never conflict when both name a half and the halves differ; a full day, the same half,
  or a half day with no half (older rows) still does. `app.leave_conflict_message(clash, type, half)`
  gives the words when a half is in the way ("You already have the morning off on 25 Nov. Request the
  afternoon instead." / "…as a half day instead." / "You already have 25 Nov off. Request a change to
  one of those requests instead."); a full-day clash keeps each function's earlier words.
  `app.leave_label(r)` names the half in the Owner's clash text ("Half day (comp, morning), 25 Nov 2026").
- **The day of a split date.** `app.leave_halves(member, d)` → (morning_id, afternoon_id), the approved
  halves of a date. `app.leave_covering` gives a fully-off split date as the morning's row with type
  `leave` (or `comp_leave` when both halves are comp) and no half, so the day opener, the absent
  check, today's strip, working hours and their reminder tick treat it as a day off.
  `app.attendance_settle_halves(member, d)` re-derives a system-held leave day from its approved
  halves (both → leave / comp_leave with both links; one → half_day), called by
  `app.attendance_apply_leave` for a half day; `app.attendance_open_day` links both halves;
  `app.attendance_release_leave` releases a day linked through either column and, when the other half
  still stands, makes the day that half day instead of asking again.
- **Deciding.** `leave_decide` approves or rejects a waiting pair together (one reason, one member
  notification, "Full day (½ comp + ½ leave) approved"); `leave_withdraw` withdraws a waiting pair
  together. Once approved, each half is cancelled or changed on its own.
- **Changing.** `leave_request_change(…, half default null)`: a change of a half day keeps the
  original's half unless another is chosen; a cancellation carries it (both were dropped before).
- **The Owner.** `leave_owner_edit(…, half default null, comp default null)`: a half day keeps the
  original's half and its ½ comp (credit 0.5, drawn and used at once) unless the Owner says otherwise;
  before v2.0.1 the edit dropped the half and turned a ½ comp day into ordinary leave.
  `attendance_decide(…, half default null, comp_half default null)`: a correction to Half day names the
  half off, and with comp_half the same half it is a ½ comp day; Leave with comp_half is a split day
  (½ comp + ½ leave: two approved half days sharing a pair_id, the day linking both). Comp draws and
  uses the member's credits valid on that date, as the full comp day does. A half-day or split correction **replaces** the
  day's own halves: an approved request linked to the day and covering only that date is superseded
  (its credit released) first, so a day corrected twice never books the date or the credit twice; a
  waiting gate request is rejected, never approved as a split. Leave over several days stays.
- **The Approvals badge** (`session_bundle().pending_requests`) counts a waiting pair as one request,
  as Approvals lists it.
- **The review's fixes (before the first push):** a correction of a split day never "matches" its
  halves (a split day corrected to Half day, Leave or Comp leave supersedes both halves first and
  gives their credit back); a day the Owner set from halves (a correction to a half or split day)
  follows its halves when one is edited or the other approved later (`app.attendance_settle_halves`),
  while any other Owner-decided day stays as decided; `attendance_own_today().leave_type` is the
  day's own `leave` / `comp_leave` when it links two halves, so today's strip reads a day off.
- **month_summary** counts a decided `leave` day linking one comp half and one ordinary half as ½ comp
  and ½ additional leave, and as one of the half days; days_worked is unchanged.

**Lock order (2.4, migration `attendance_owner_review`):** every function that writes a member's days or leave (`attendance_submit`, `attendance_decide`, `leave_submit`, `leave_withdraw`, `leave_request_change`, `leave_decide`, `leave_owner_edit`, `leave_owner_cancel`) takes `pg_advisory_xact_lock(hashtext('leave:' || member_id))` **before any row lock**. A function that starts from a row id reads the row's member without a lock, takes the advisory lock, then locks the row and re-checks it. `attendance_start_day()` (3b.1) takes the member's `leave:` lock before any row lock too, then looks for today's day and opens it under that lock (it derives the day from approved leave), so a phone and a laptop tapping Start day at the same instant produce one day (pgTAP `09`, two real connections); 2.2's `attendance_touch()`, with its own `touch:` lock in front of the `leave:` lock, went with the 3c.1 contract migration. pgTAP `12` asserts each waits on the advisory lock first. **2.5's jobs follow the same order:** `app.absent_check()` and `app.end_not_recorded()` (3b.1; 2.5's `app.logout_not_recorded()` went with 3c.1) take each member's `leave:` lock before that member's rows (members in id order, so two overlapping runs cannot cross), and `app.attendance_open_day()` is called only under it (pgTAP `14`). The comp leave draw and settle (`app.comp_credit_draw`, `app.comp_credit_settle`) lock credit rows after the day and request rows, under the same `leave:` lock. Partial index `attendance_days_pending_idx (work_date) where state = 'pending_review'` serves the Approvals list and badge.

## 4. Clients
```
clients              id, org_id, name, legal_name, state client_state, admin_id → members,
                     gstin, address, city, phone, email, website, drive_url, requirements, notes,
                     custom_fields, activated_at, archived_at, created_by, search tsvector (generated),
                     created_at, updated_at
                     -- kickoff 3 (2026-09-27): unique (org_id, lower(name)) where state <> 'inactive';
                     -- gstin check (15-char format) when not null; website / drive_url https only;
                     -- archived_at reserved (no archive action in phase 3: inactive is the end state)
                     -- kickoff 7 amendment B (owner decisions 2026-10-02, revised the same day): key
                     -- clients.create (Owner and Admins; seeded for both). The Owner's client: the plain
                     -- INSERT below, a draft with any active Admin or none. An Admin's client: created
                     -- ACTIVE through a transition function (it sets state, ADR-0006) with admin_id = the
                     -- caller (no other Admin), activated_at = now(), the first assignment row, the
                     -- activity entry and the Owner's notification in one transaction; an Admin's API
                     -- INSERT is refused. Pause / close / reactivate / assignment stay clients.manage.
                     -- RLS and pgTAP per role when built (7.1)
                     -- as built (7.1, migration client_work_schema, pgTAP 67): public.client_create(details
                     -- jsonb) for a caller with clients.create and without clients.manage (an Admin; the
                     -- Owner gets FORBIDDEN and keeps the plain insert). details: name (required),
                     -- legal_name, gstin, address, city, phone, email, website, drive_url, requirements,
                     -- notes, custom_fields (company-wide client fields, app.custom_fields_check); any other
                     -- key (admin_id, state…) is VALIDATION. Inserts state active, admin_id = activated by =
                     -- created_by = the caller; the insert trigger opens the assignment row (assigned_by the
                     -- caller) and the notes and brand rows; audited as action created_active (meta
                     -- admin_id; 7A review L6: app.clients_after_insert keeps the override for the
                     -- client's own entry, the rows it adds stay plain inserts); a taken name is CONFLICT,
                     -- a detail out of its format VALIDATION. Notification kind client_created (info) to
                     -- the Owner. clients' RLS is unchanged: the API insert stays clients.manage
                     -- 3.1: created by a plain INSERT under clients.manage (state draft; admin_id may be
                     -- given at creation and opens the first assignment row by trigger). state,
                     -- activated_at, admin_id and archived_at are protected columns (transition
                     -- functions only). API UPDATE grant: name, legal_name, gstin, address, city, phone,
                     -- email, website, drive_url, requirements, notes, custom_fields. Audited.
                     -- RLS: app.client_visible(id) = the org's Owner (clients.manage) or the current
                     -- Admin (admin_id = caller, holding clients.edit_assigned since the phase 3 review);
                     -- writes need clients.edit_assigned on a visible row. members trigger
                     -- client_admin_guard: an Admin who is some client's admin_id cannot stop being an
                     -- active Admin; client_hand_over(from_admin, moves jsonb) moves their clients first.
                     -- custom_fields (and client_contacts.custom_fields) are checked by the database too
                     -- (phase 3 review): ≤ 32 KB, and every key a write adds or changes has an active
                     -- definition in scope and a value of its type (app.custom_field_value_ok, the same
                     -- rules as core/custom-fields; url https only); unchanged keys pass, so an archived
                     -- field keeps its value. client_brand.colors ≤ 12 {name, hex #RRGGBB}, fonts ≤ 6
                     -- {family, usage?} (CHECKs app.brand_colors_ok / app.brand_fonts_ok).
                     -- Staff never read the table.
                     -- v3.0.1 (owner 2026-11-30, #89 7275905224; migration owner_client_assignee, pgTAP
                     -- 90): admin_id names who runs the client: an active Admin OR the Owner
                     -- (app.client_check_admin accepts role admin or owner). An Owner-run client counts as
                     -- assigned (activate, reactivate, cycles, labels); only clients.manage sets it, so an
                     -- Admin never names the Owner. RLS unchanged: an Admin reads admin_id = self only, so
                     -- an Owner-run client is invisible to every Admin. null still means "no Admin yet"
                     -- (a draft). The column keeps its name (expand-only).
client_private       client_id pk, owner_notes, created_at, updated_at   -- Owner-only table
                     -- 3.1: one row per client, created by trigger with the client; single policy
                     -- clients.private_notes for select and update. Its activity_log entries are
                     -- readable by activity.view_all only (never an Admin).
client_close_reasons activity_id pk → activity_log(id), org_id, client_id, reason, created_at
                     -- Owner-only table (phase 3 review, 2026-09-27): the optional reason given to
                     -- client_close(), one row per 'closed' activity entry that had one. The entry's
                     -- meta carries only from_state, so the client's Admin (who reads the entry under
                     -- activity_log_select_clients) never reads the reason. Written only by
                     -- client_close(); select for clients.manage; no API write. Never rewritten.
client_admin_assignments  id, client_id, admin_id, assigned_by, from_at, to_at null, created_at
                     -- 3.1: history, never rewritten; unique partial (client_id) where to_at is null.
                     -- Written only by client_assign_admin() (and the clients insert trigger for an
                     -- admin given at creation). RLS: clients.manage reads all; an Admin reads the
                     -- rows where they are the admin. No API write.
                     -- v3.0.1: admin_id may name the Owner (he runs the client himself); the row is
                     -- written the same way (client_assign_admin, the insert trigger).
client_contacts      id, org_id, client_id, name, designation, email, phone, is_primary, custom_fields,
                     archived_at, created_at, updated_at
                     -- unique partial index (client_id) where is_primary and archived_at is null;
                     -- exactly one primary once any live contact exists: the first live contact is
                     -- made primary by trigger, is_primary and archived_at move only through
                     -- client_contact_set_primary() / client_contact_archive(next) /
                     -- client_contact_restore(). API UPDATE grant: name, designation, email, phone,
                     -- custom_fields. RLS follows the client (clients.edit_assigned to write). Audited.
client_brand         client_id pk, logo_file_id → files (FK from 3.3), colors jsonb [{name, hex}],
                     fonts jsonb [{family, usage}], tone_of_voice, brand_notes, created_at, updated_at
                     -- shape validated by zod (arrays checked in SQL). Created by trigger with the
                     -- client. RLS follows the client. Audited (entity_id = client_id).
view client_labels   (id, name, state, logo_file_id, colors, fonts, tone_of_voice, brand_notes)
                     security-barrier view: rows for clients the caller may see OR that label a task
                     the caller is assigned to (app.labelled_client_ids(): the labels of the caller's
                     visible tasks since 4A)
```
**Functions (3.1, ADR-0006):** `app.admin_client_ids()` (the caller's assigned clients), `app.client_visible(client_id)`, `app.is_owner()`, `app.labelled_client_ids()` (since 4A: the client labels of the tasks the caller can see, `app.task_visible()`; empty before that), `client_activate(client_id)` (draft | paused → active; needs an active Admin), `client_pause(client_id)` (active → paused), `client_close(client_id, reason)` (active | paused → inactive), `client_reactivate(client_id)` (inactive → active; the name must be free again), `client_assign_admin(client_id, admin_id)` (any state; closes the open assignment and opens the next; notifies the new and previous Admin, WORKFLOWS §9, delivered by 5.1), `client_contact_set_primary(contact_id)`, `client_contact_archive(contact_id, next_primary_id)`, `client_contact_restore(contact_id)`. Every lifecycle function is `clients.manage`; the contact functions are `clients.edit_assigned` on a visible client.

## 5. Client work: projects, cycles, items
> **Money never goes in these tables or their history (phase 7 review, 2026-10-09).** Client-work history is
> shown by entity name: `activity_log_select_client_work`, `project_activity` and `item_last_changes` return
> the raw `diff` / `meta` of the `projects`, `project_stages`, `project_item_blueprints`, `project_cycles`,
> `project_items`, `project_item_stages`, `item_reviews` and `project_item_stage_list` entities to whoever
> sees the project: the Owner **and the client's Admin**. So phase 9's billing lives in its own Owner-only, audited entity (e.g.
> `item_billing`): never an amount column on these tables, and never Owner-only `meta` on their audit rows.
> The same holds for Owner-defined custom fields on a project or an item (visible to the Admin, in Realtime
> and in the history): a "Fee" number field there would put money in an Admin payload (PROGRESS, Ideas).

```
projects             id, org_id, client_id (required), name, description, recurrence, delivery_date null,
                     state project_state, template_id null → project_templates, custom_fields, created_by,
                     completed_at, completed_by, cancelled_at, cancelled_by, cancelled_reason, archived_at,
                     search tsvector (generated: name, description), created_at, updated_at
                     -- billing_category: NOT on projects since kickoff 7 amendment C (2026-10-08): it is
                     -- money, in phase 9's Owner-only billing tables (ADR-0007 amendment 2026-10-08)
                     -- app.projects_fixed_columns (BEFORE UPDATE, for every caller, functions included):
                     -- client_id, recurrence and org_id never change (kickoff 7 decision 4); protect_columns
                     -- on state and its timestamps; no API write at all (every write a project_* function)
                     -- kickoff 7 amendment A (owner decision 2026-10-02): + delivery_date date null;
                     -- check (recurrence <> 'one_time' or delivery_date is not null): required for a
                     -- one-time project, none needed for weekly / monthly. Set or moved by projects.manage
                     -- (Owner, the client's Admin) while open or in progress; audited. An operational
                     -- deadline, not money; phase 9 reads it (Owner-only) to place a one-time project's
                     -- revenue in a month (kickoff 9 decision 2)
                     -- kickoff 7 (owner decisions 2026-10-01; WORKFLOWS §5.4): client_id and recurrence
                     -- are fixed after creation (no function changes them in phase 7); unique
                     -- (client_id, lower(btrim(name))) where state in ('open','in_progress'); created on a
                     -- draft, active or paused client, never inactive; completed / cancelled = read-only
                     -- as built (7.1/7.2, migrations client_work_schema + client_work_transitions, pgTAP
                     -- 67-69): name 1..120, description ≤ 5000; checks: completed ⇔ completed_at and _by;
                     -- cancelled ⇔ cancelled_at, _by and _reason (≤ 1000; a reopen clears them, the
                     -- history keeps them). org_id on every client-work table (the audit's organization
                     -- inside the daily job, which has no caller)
                     -- + delivery_armed_at timestamptz null (the 7A review of d9caeab, M1, migration
                     -- client_work_alerts_armed): stamped by the delivery_armed_at trigger on creation, a
                     -- changed delivery date or a reopen; E3 waits for the first 08:00 IST after it
                     -- v1.9 W7 On hold (migration on_hold, ADR-0016: columns beside the state, not a
                     -- project_state value): + held_at timestamptz null, held_by uuid null → members,
                     -- hold_reason text null (1..1000), resumed_at timestamptz null. Checks: the three
                     -- hold columns are null together (projects_hold_pair); held only while open or
                     -- in_progress (projects_hold_state). Set by project_hold, cleared by project_resume
                     -- (resumed_at stamped) and by a complete or cancel (app.on_hold_guard clears them;
                     -- the history keeps them). protect_columns on the four. While held_at is set:
                     -- no project_cycles insert, no project_items state change but to cancelled and no
                     -- carry_decision change, no project_item_stage_list tick (app.on_hold_guard,
                     -- INVALID_STATE); the jobs and reads skip it (WORKFLOWS §5.5, §8). Indexes:
                     -- projects_held_idx (org_id) where held_at is not null; projects_held_by_idx.
                     -- Reads: project_resume_list(project) (what a resume settles: needs_date /
                     -- needs_choice), client_work_on_hold(from, to) (held projects with their count of
                     -- unfinished deliverables, security invoker; never an amount)
project_stages       id, org_id, project_id, name, position, archived_at null, created_at, updated_at
                     -- copied from a preset or typed; may be empty; at most 12 active (as presets and
                     -- templates, decision 22 / 23)
                     -- kickoff 7 decision 8: added, renamed and reordered freely; a removed stage is
                     -- archived (hidden from items, its ticks kept), never deleted
                     -- amendment D2 (owner 2026-10-09): these are the project's DEFAULT stages, what a new
                     -- item (and a new item-list line) starts with; a change never touches an existing item
project_item_blueprints  id, org_id, project_id, title, position, archived_at null,
                     stages text[] not null default '{}' (amendment D2, migration client_work_item_stages:
                     the line's own stages, ≤ 12, copied into each new cycle's item made from it; a new line
                     starts with the project's defaults; set through project_blueprint_update's "stages"),
                     created_at, updated_at
                     -- a recurring project's item list, copied into each new cycle; at most 100 active; a
                     -- removed entry is archived. A one-time project has none (its items go into its cycle)
                     -- kickoff 7 decision 9: feeds later cycles only; never rewrites an existing cycle
project_cycles       id, org_id, project_id, period_start date null, period_end date null, label,
                     state cycle_state, generated_by ('schedule'|'manual'|'create'|'carry'), created_by null,
                     prompted_at timestamptz null (7.2: the Admin's unfinished-items prompt),
                     item_list_copied boolean not null default true (Q4 (a), owner 2026-10-08: false for a
                     cycle a carry made while its client was not Active, holding only the carried items, until
                     the nightly cycle_generate copies the item list in; 00:00 IST, Q12 (b)),
                     ready_armed_at timestamptz null (Amendment C timing answer Q12 (b), owner 2026-10-09;
                     migration client_work_morning_window: when the cycle's "cycle ready"
                     notice to its client's Admin was armed, by the ready_armed_at trigger: on insert for a
                     schedule cycle or a carry made by anyone but the client's Admin, and when a carry-made
                     cycle's item list joins it; null = nothing to announce (create, manual, an Admin's own
                     carry, one-time, every cycle made before the column); app.client_work_alerts() tells
                     the Admin at the first 08:00 IST run after it, once per arming),
                     created_at, updated_at,
                     unique(project_id, period_start),
                     unique partial index (project_id) where period_start is null  -- one cycle per one-time project
                     -- as built: weekly = Monday..Sunday, monthly = the calendar month (IST;
                     -- app.period_start / period_end / period_next); label "October 2026", "5–11 Oct 2026"
                     -- (across months "29 Sep–5 Oct 2026"; app.cycle_label), null for one-time. Every
                     -- creation (create, schedule, manual, carry) copies the active item list in as open
                     -- items (app.cycle_create). settled ⇔ a later cycle of the project exists and none of
                     -- its items is open or done (app.cycle_refresh, recomputed both ways after every
                     -- change); a one-time project's cycle never has a later one, so it stays open
project_items        id, org_id, project_id, cycle_id, title, position, planned_date null, notes, custom_fields,
                     state item_state, done_at, done_by, approved_at, approved_by,
                     cancelled_reason, cancelled_by, cancelled_at,
                     carry_decision null, carry_decided_by, carry_decided_at,
                     carried_from_item_id null, origin_cycle_id (self cycle unless carried in), created_by,
                     search tsvector (generated: title, notes), created_at, updated_at,
                     reopened_at null (Q8, migration client_work_alerts_answers: the last return to open, by trigger),
                     overdue_armed_at null (M1, migration client_work_alerts_armed: the insert, the last planned-date
                     change or return to open, by trigger; E1 waits for the first 08:00 IST after it),
                     close_kind text null (v1.9 W1-db, migration w1_close_kinds: 'not_needed' | 'not_delivered';
                     only on a cancelled item; null = a close made before W1, a project_cancel or a close
                     without a kind; §5b "Close kinds")
                     -- kickoff 7 (WORKFLOWS §5.4): at most 100 items per cycle; new items only in a cycle
                     -- whose period has not ended (or a one-time project's); planned_date any date
                     -- (overdue = planned_date < today IST and state open); item_unmark_done clears
                     -- done_at / done_by (done → open, until approved); a carried item copies title,
                     -- notes, custom_fields and its stage ticks (original done_at / done_by), never
                     -- planned_date. Amendment D3 (owner 2026-10-09): item_mark_done goes open → approved,
                     -- done_* and approved_* stamped together (the done state is no longer entered);
                     -- item_reopen clears both and writes a rejected item_reviews row with the reason. No amounts here, ever (ADR-0007): values live in item_billing (§7)
                     -- as built: the 100 counts the live items (not cancelled, not carried); title 1..200,
                     -- notes ≤ 5000; checks: done ⇒ done_at, open ⇒ no done_at, approved ⇔ approved_at and
                     -- _by (and done_at), cancelled ⇔ cancelled_at, _by, _reason, carried ⇔ carry_decision
                     -- carry_forward; origin_cycle_id of a carried item is its original's origin (the
                     -- first cycle of the chain)
project_item_stages  item_id, stage_id, org_id, done_at, done_by, created_at, updated_at, pk(item_id, stage_id)
                     -- the first tick creates the row; an untick clears done_at / done_by (row kept)
                     -- amendment D2: kept in place, unused by the app (expand-only); its rows were copied into
                     -- project_item_stage_list by the migration (staging only; production had none)
project_item_stage_list  id, org_id, project_id, item_id, name, position, archived_at null,
                     done_at null, done_by null, created_at, updated_at
                     -- amendment D1/D2 (owner 2026-10-09; migration client_work_item_stages): each item's own
                     -- stages with the tick on the row (an untick clears done_at / done_by); ≤ 12 active per
                     -- item, a name once per item (case-insensitive, checked by the functions); none at all
                     -- is fine (the item is simply open or done). A removed stage is archived, its tick kept.
                     -- Written only by item_stage_add / _update / _archive / _tick and the functions that
                     -- create items (project_create, item_add, cycle_create, cycle_copy_item_list, a carry);
                     -- no API write. RLS: project_id in (select id from projects), as the item. Audited
                     -- (entity_id = the item; a new item's starting stages as 'initial'; a tick, move or
                     -- removal names the stage in meta, migration client_work_item_stage_meta). Never affects
                     -- revenue
item_reviews         id, org_id, item_id, decision review_decision, reason, reviewer_id, at   -- append-only
                     -- since amendment D3: a send-back (the Owner) or a reopen (the client's Admin) writes
                     -- 'rejected' with the reason; Mark done writes none (the done is the approval)
project_templates    id, org_id, name, description, recurrence, stages text[], items text[], field_defaults jsonb, archived_at
                     -- no default_billing_category since kickoff 7 amendment C (money: the Owner's template
                     -- default lives in an Owner-only table with phase 9)
                     -- kickoff 7 decision 23 (built in 7.4): + created_by, created_at, updated_at; the
                     -- task_templates rule (templates.manage; shared; an Admin edits and archives their
                     -- own, the Owner any); no billing category (amendment C); stages ≤ 12 (from a preset or typed); items ≤ 100. Audited
                     -- as built (7.1: the table, its RLS and app.project_templates_guard; screens 7.4):
                     -- recurrence required; field_defaults checked like a project's values (32 KB, active
                     -- project fields, a value of the type); API INSERT (name, description, recurrence,
                     -- stages, items, field_defaults), UPDATE (the same + archived_at)
```
**As built (7.1, 7.2; migrations `client_work_schema`, `client_work_transitions`, `client_work_close_prompt`, `client_work_review_fixes`; pgTAP 67, 68, 69, 70).**
- **RLS:** every table above but the two lists is **SELECT only** for the API role (`project_item_stage_list` too, since amendment D2, by its `project_id` as the items) (no INSERT, UPDATE or DELETE grant): `projects` for `projects.manage` on a client `app.client_visible()` answers (the Owner every client, the current Admin their own, live); the rest lean on that policy: `project_id in (select id from projects)` for stages, the item list, cycles and items, `item_id in (select id from project_items)` for ticks and reviews (7A review S3: no per-row helper call; `app.project_visible(project_id)` stays, the same rule, for the functions). Crew hold no `projects.manage`, so they read nothing. `stage_presets` (`lists.manage`) and `project_templates` (`templates.manage`) are plain edits: an Admin writes only the rows they created, the Owner any. The `activity_log` policy `activity_log_select_client_work` gives the same people the history: `entity_id` is the project for `projects`, `project_stages`, `project_item_blueprints` and `project_cycles`, the item for `project_items`, `project_item_stages`, `item_reviews` and (amendment D2) `project_item_stage_list`. **The activity panel's reads (owner 2026-10-09):** `project_activity(project_id, kind, item_id, before_at, before_id, max_rows)` and `item_last_changes(item_ids)`, security invoker over that policy (migration `client_work_item_stages`).
- **Custom fields:** `projects.custom_fields` and `project_items.custom_fields` are checked on every write (the functions' too) by `app.client_work_custom_fields_guard` → `app.custom_fields_check(entity, org, new, old)` against the company-wide `project` / `item` definitions; `app.field_definition_has_values` covers projects, project templates' defaults and items, so a field's type locks once one holds a value.
- **`client_work_alerts`** (Kickoff 7 amendment C E1–E3, migration `client_work_escalations`; Q8–Q11, migration `client_work_alerts_answers`): `id, org_id, kind ('item_overdue'|'item_overdue_escalation'|'cycle_undecided_notice'|'cycle_undecided_escalation'|'delivery_escalation'|'cycle_generated'|'no_date_notice'|'no_date_daily'|'no_date_owner'|'item_due_today'), entity_id (the item, cycle or project; for v3.16's `no_date_daily` / `no_date_owner` the Admin, armed for the IST day), armed_for date (the planned date, period end, delivery date or, for `cycle_generated`, the period start), sent_at, recipient_id null → members` (who was told: a notice's recipient, the client's Admin or, for a client with no Admin, the Owner; an escalation's named Admin; null on rows sent before the Q8–Q11 answers, read as the current recipient), unique `(kind, entity_id, armed_for, sent_at)` (was `(kind, entity_id, armed_for)`: since Q8 / Q11 a notice may go again for the same date): **one row per send**. **`answers_at` timestamptz null** (the 7A review of d9caeab, S2, migration `client_work_alerts_armed`): what the send answers (an E1 notice the item's basis; an escalation the notice it follows, "told"; E2's fresh notice the reopening or Admin change it reports; E3 08:00 IST the morning after the delivery date, so once per date); the unique index `client_work_alerts_once_per_answer (kind, entity_id, armed_for, recipient_id, answers_at) nulls not distinct where answers_at is not null` refuses a second send of the same answer whatever `p_now` a replayed or overlapping run passes (a conflict is a WARNING in the group's savepoint); the check `client_work_alerts_answers_at_set` (`answers_at` and `recipient_id` not null, **NOT VALID**: every row written from this migration on; the rows before keep a null `answers_at`, outside the index, expand-only). A notice counts while it went to the client's current recipient at or after the item's basis (its overdue moment, last return to open and the recipient's assignment; never its last arming, which only delays the next notice to 08:00 IST); an escalation goes once per such notice; `cycle_undecided_notice` is E2's fresh notice (Q8 / Q11), written by the job or by the 08:05 prompt that stands for it (L1). **Once per item and planned date: moving to a new date re-arms; moving back to a date already noticed does not** (migration `client_work_alerts_once_per_date`, the owner's E1 rule; `client_work_alerts_armed` had re-armed it). **`cycle_generated`** (Amendment C timing answer Q12 (b), owner 2026-10-09; migration `client_work_morning_window`, the kind CHECK widened): the "cycle ready" notice to the client's Admin, once per arming of the cycle (`answers_at` = `project_cycles.ready_armed_at`, `recipient_id` = the Admin told). **`no_date_notice`** (v3.0.2, migration `20261202093000_v302_no_date_nudge`, the kind CHECK widened): the once-per-cycle `deliverables_no_date` nudge to the client's Admin (`entity_id` the cycle, `armed_for` its period start); never for an Owner-run client or a held project. **Every row is written in the morning window, 08:00 to before 08:30 IST** (Q13 (a), `app.client_work_send_window`): a run outside it writes nothing. Written by `app.client_work_alerts()` and `app.cycle_close_prompt()` only; RLS on with no policy and no API grant (the notifications are the visible record; pgTAP 71 refuses select, insert, update and delete to the Owner, an Admin, Crew and anon); never deleted. **`project_items.reopened_at`** (timestamptz null, Q8): when the item last went back to open (`item_reject`, `item_unmark_done`), stamped by the `reopened_at` trigger. **`project_items.overdue_armed_at`** and **`projects.delivery_armed_at`** (timestamptz null, M1): when the item was inserted, its planned date changed or it went back to open, and when the project was created, its delivery date changed or it was reopened, stamped by the `overdue_armed_at` and `delivery_armed_at` triggers; they decide only **when** a send may go (E1: `app.client_items_overdue_due`'s `due_from` = the later of the basis and `overdue_armed_at`, since `client_work_alerts_once_per_date`; E3's moment), never what counts as already sent, so a date set in the past is told at the next 08:00 IST, never within minutes (the owner's 08:00 rule). E2 reads the open, prompted cycles through `project_cycles_prompted_open_idx (org_id) where prompted_at is not null and state = 'open'` (L3; an index scan on 10,000 cycles, local `EXPLAIN ANALYZE` 2026-10-08) and `app.cycle_undecided_due(org)`. E2's per-cycle count of undecided items reads the partial index `project_items_cycle_undecided_idx (cycle_id) include (reopened_at) where state = 'open' and carry_decision is null` (the re-review's cost item: an index-only scan; 10,000 prompted cycles and 400,000 items in 13 ms against 9.9 s without it, local `EXPLAIN ANALYZE` 2026-10-08). **E4 (the end-of-day report's per-Admin client work, 7.4):** `project_items.done_at` / `approved_at` and `projects.completed_at` per IST day (partial indexes `project_items_org_done_at_idx`, `project_items_org_approved_at_idx`, `projects_org_completed_at_idx`), the history's `done` / `approved` / `completed` entries, and `client_admin_assignments` (`from_at`, `to_at`) for who ran the client that day.
- **As built (v3.16 "Dates first", owner 17 Dec 2026; migration `v316_dates_first`, pgTAP 153 and 184):** no table or column added. Notification kinds `deliverables_need_dates` (the Admin, every working morning while any are undated) and `deliverables_undated_owner` (the Owner, per Admin after 2 working days); `client_work_alerts.kind` gains `no_date_daily` and `no_date_owner` (one row per send). `app.client_work_alerts` replaces v3.0.2's once-a-cycle section (`deliverables_no_date` / `no_date_notice` stay, unwritten). New: `app.org_is_working_day(org, day)` and `app.org_working_days_after(org, from, to)` (a job's working days, with no caller), `app.undated_deliverables(org, today)` (the reports' one truth, `app.deliverable_status(...) = 'no_date'`, of Active Admin-run clients; *since* = `coalesce(overdue_armed_at, created_at)` as an IST date), all three service_role only; and the read `my_undated_deliverables()` (security definer, `projects.manage` through `app.client_work_caller`, filtered to the caller's organisation and `clients.admin_id = the caller`; item, title, project, client, cycle label, since; authenticated only). "Not sure yet" on Add deliverable is not stored: the item's `planned_date` stays null.
- **As built (v4.16 "The calm Clients", owner 23 Dec 2026; migration `v416_due_today_reminder`, pgTAP 225):** no table, column or job added. Notification kind `reminder_item_due_today` (the client's Admin, 08:00 IST on a deliverable's planned day; in-app and push, never email); `client_work_alerts.kind` gains `item_due_today` (one row per deliverable told: `entity_id` the item, `armed_for` its planned date, `recipient_id` the Admin, `answers_at` 08:00 IST that day). `app.client_work_alerts` gains one section after the E1 notice, its other sections unchanged: it reads `app.client_items_overdue_due(org, tomorrow)`, so the deliverables reminded today are exactly those the overdue notice would name tomorrow (since `20261224140000_v416_due_today_active_clients` those of an **Active** client only: the overdue notice still goes for a Paused or Inactive one); one whose date was set after 08:00 that day waits (`overdue_armed_at`), so an Admin hears once a morning. WORKFLOWS §9.
- **Functions (ADR-0006; WORKFLOWS §5.4 "As built"):** `project_create`, `project_update`, `project_complete`, `project_cancel`, `project_reopen`, `project_stage_add` / `_update` / `_archive`, `project_blueprint_add` / `_update` / `_archive`, `item_add`, `item_update`, `item_cancel`, `item_mark_done` (open → approved since amendment D3), ~~`item_unmark_done`, `item_tick_stage`, `item_approve(item_ids[])`, `item_reject`~~ *(the four 7A functions are unused since amendment D (2026-10-09), kept for expand-only, to drop in a contract migration; `item_tick_stage` refuses with `INVALID_STATE` since migration `client_work_rework_fixes`)*, **amendment D (migration `client_work_item_stages`):** `item_reopen(item_id, reason)` (the Owner's Send back, the client's Admin's Reopen), `item_stage_add` / `_update` / `_archive` (`projects.manage`) and `item_stage_tick` (`items.tick`) on an item's own stages, the reads `project_activity(project_id, kind, item_id, before_at, before_id, max_rows)` and `item_last_changes(item_ids)` (security invoker); `cycle_start_next`, `cycle_carry_decide(item_ids[], decision, reason)`; the jobs `app.cycle_generate()`, `app.cycle_close_prompt()` (with `project_cycles.prompted_at`) and `app.client_work_alerts()` (E1–E3; read committed only); `app.cycle_copy_item_list` (Q4 (a)), `app.cycle_undecided_due` (E2's cycles, shared by the job and the prompt), `app.client_items_overdue_link`, `app.client_work_alert_lines`. Internal helpers (service_role only): `app.client_work_caller`, `app.project_lock`, `app.item_lock` (lock order: the project, then its cycles and items), `app.project_check_writable`, `app.cycle_create`, `app.cycle_refresh`, `app.cycle_live_items`, `app.project_mark_started`, `app.project_lifecycle_notify`, `app.project_link`, `app.project_client`, `app.client_work_text`, `app.client_work_position`, `app.client_work_next_position`, `app.custom_fields_check`; since amendment D `app.project_default_stages`, `app.client_work_stage_names` (≤ 12, each name once ignoring case since `client_work_rework_fixes`, `VALIDATION`), `app.item_stage_list_init`, `app.item_stage_list_copy`, `app.item_stage_item`, `app.item_stage_find`, `app.item_stage_name_free`, and since `client_work_rework_fixes` `app.project_stage_name_free` (a project's active default stage names once each, `CONFLICT`) and `app.client_work_activity_shown(entity, action, diff)` (what the history describes; read by the two activity functions, executable by `authenticated`, the one helper here that is not service_role only).
- **As built (7B = 7.3 + 7.4, migration `client_work_screens`; pgTAP 46, 72):** no table, column or grant changed. `project_items` joins the `supabase_realtime` publication (Today, My Day and Approvals re-read on it; RLS hands Crew no row). `app.eod_report_payload` gains `client_work` (§9 `eod_reports`) and `app.digest_weekly_payload` gains `client_work` per Admin: `[{admin_id, name, done, overdue, projects_completed}]` (done and completed summed from the window's saved reports, overdue = open items planned before today under the client's current Admin; an Admin with nothing to count is left out); `app.eod_report_zero`, `app.eod_report_text` ("Client items: 3 done, 2 approved, 1 sent back") and `app.digest_weekly_zero` read them. The screens read the tables under RLS (`modules/client-work/data`) and write only through the 7A functions; `stage_presets` and `project_templates` are the plain edits their grants allow (`modules/settings`, `modules/templates`).
- **`client_work_summary` (v1.8 speed fix 3, 2026-10-23, migration `v18_client_work_summary`, expand-only; ARCHITECTURE §19; pgTAP 89):** `public.client_work_summary(on_date date default app.today_ist())` → one row per client `(client_id, total, done, closed, late, next_planned)`: the Clients list's work column ("3 open · 9/12 done") and Due (the late count, else the next planned date), added up in SQL instead of reading every current cycle with its items through `allPages` and summing in the app. **Security invoker** (RLS decides every cycle, project and item, exactly as the API read did: the Owner every client, an Admin their own, Crew none); stable; execute granted to `authenticated` only (revoked from `public`, `anon`, `service_role`). The current cycles are `listCurrentCycles`': a working (`open` / `in_progress`) project's cycle whose period covers `on_date`, or a one-time cycle. `total` leaves out `cancelled` and `carried` items, `done` counts `done` and `approved`, `closed` counts `cancelled`; `late` is the open items planned before `on_date`, `next_planned` the earliest open planned date from `on_date` on (null: none). A client whose running cycles hold no item has no row. Counts and dates only, never an amount (invariant 2). Served by `project_items_cycle_state_idx (cycle_id, state)` and `project_cycles_project_period_key (project_id, period_start)`; no new index. `listCurrentCycles` stays for the screens that need each cycle (a client's Projects tab, an Admin's Today).
- **`client_work_counts` (v4.7.2, the Owner's audit of 19 Dec 2026; migration `v472_client_work_counts`, expand-only, a new function; `client_work_summary` is unchanged and no longer read):** `public.client_work_counts(on_date date default app.today_ist())` → one row per client `(client_id, total, done, closed, open_items, late, next_planned)`, the Clients list's work column and Due. `total`, `done` and `closed` are `client_work_summary`'s, over the current cycles ("9/12 done" stays this cycle's). **`open_items`, `late` and `next_planned` count every open item of the client's working (`open` / `in_progress`) projects in any cycle**, not only the current one. Before, a deliverable left open in last month's cycle was missing from the list ("Nothing due") while the client's Overview counted it ("+5 overdue from outside this period"), and the list's open count fell short of the project's unfinished count. **One definition of overdue** (owner decision, 19 Dec 2026, migration `v472_client_work_counts_overdue`, the function replaced in place): an item's date is `app.deliverable_period_date(planned_date, the cycle's period_end, the project's delivery_date)`, `late` counts the open items `app.deliverable_status(...)` calls `overdue` (the rule of the Overview's and the reports' `overdue_outside`), so an undated item of an ended cycle, a forgotten uncarried leftover, is late on the list too; `next_planned` is the earliest such date from `on_date` on among the not-overdue ones. A held project's items read On hold, never late. The app's open is `open_items`, no longer `total − done − closed`, which subtracted cancelled items twice. A client with no current item and no open item has no row. Security invoker (RLS decides every cycle, project and item: the Owner every client, an Admin their own, Crew none), stable, empty `search_path`, execute granted to `authenticated` only. Counts and dates only, never an amount (invariant 2). Its only caller is the Clients list (`listClientWorkSummaries`). pgTAP `190_v472_client_work_counts` (grants; the Owner, the client's Admin, another Admin and Crew; an earlier cycle's open and late items counted; carried, cancelled and done left out; a held project's late left out; an undated item of an ended cycle late, and the list's late equal to `report_client_board_v3`'s overdue for that client).

### 5b. Stage groups and deliverables (phase 6b, Release 1 = v1.7.0; owner 2026-10-12/13, pre-authorised) — the contract
> Migration `client_work_stage_groups` (2026-10-15). **Expand-only, works on the team's existing data:** every column is nullable or loosened, no row is rewritten, and the old columns (`project_item_blueprints.stages`, `project_templates.stages` / `items`) keep being written and read. **Nothing is pre-defined:** no seeded preset, group, deliverable or template; no code, default or test depends on a name. Shared TS shapes and pure helpers: `src/core/lib/stage-groups.ts` (`StageGroup`, `Deliverable`, `groupsFromJson`, `deliverablesFromJson`, `groupRows`, `expandQuantity`, `countDeliverables`, `stageGroupsIssue`, `deliverablesIssue`).

```
project_stages           + group_label text null (null or 1..120 trimmed), + group_position text null (null or ^[0-9a-z]{1,64}$);
                           check (group_label is null) = (group_position is null)
                         -- a stage's group. Rows from before: both null = the ONE untitled group (no heading).
                         -- Order: group_position collate "C" nulls first, then position collate "C". A stage name is
                         -- unique PER GROUP ignoring case (the same name in two groups is fine: shown "Group · Stage").
                         -- At most 100 active per project (was 12).
project_item_stage_list  + group_label, + group_position (the same rules); ticks, dates, notes untouched. ≤ 100 active per item.
project_item_blueprints  + stage_groups jsonb null (StageGroupsJson); stages text[] ≤ 100 (was 12) and ALWAYS the flattened
                           stage_groups when that is set. Read: coalesce(stage_groups, one untitled group of stages).
project_templates        + stage_groups jsonb null (the template's default groups; read: coalesce(…, stages as one untitled group)),
                         + deliverables jsonb null (DeliverablesJson; read null as: each of items with the template's groups),
                           stages ≤ 100 (was 12); stages / items stay the flattened copies when the new columns are set.
stage_presets            stages 1..100 (was 1..12).

StageGroupsJson   = [{"label": text | null, "stages": [text, …]}, …]
                    -- label null = the untitled group, at most one (it always sorts first); labels 1..120 trimmed, each
                    -- once ignoring case; every group ≥ 1 stage; names 1..120 trimmed, each once in its group ignoring
                    -- case; ≤ 100 stages in all. Checked by app.stage_groups_check(jsonb) → normalized jsonb (VALIDATION).
DeliverablesJson  = [{"title": text, "stage_groups": StageGroupsJson | null}, …]
                    -- ≤ 100; title 1..200 trimmed; stage_groups null = "the project's default groups".
                    -- Checked by app.deliverables_check(jsonb).
```
**Functions (authenticated; `projects.manage` on the caller's clients as today; the project open or in progress; an item open; everything audited by the row trigger; group operations set `app.audit_override` meta `{"group": label}`):**
- `project_create_grouped(client_id uuid, name text, recurrence, description text = null, delivery_date date = null, stage_groups jsonb = '[]', deliverables jsonb = '[]', template_id uuid = null, custom_fields jsonb = '{}') returns uuid` — as `project_create` (which stays), but the defaults come as groups and the items as deliverables, each with its own groups (null = the defaults). One-time: the deliverables become the cycle's items; weekly / monthly: the item-list lines (`stage_groups` + flattened `stages`), copied into the first cycle at once when the client is Active. ≤ 100 deliverables.
- `project_stage_add(project_id uuid, name text, group_label text) returns uuid` — into that group (null = untitled); a label no active group has starts a new group at the end. The 2-arg form stays (= untitled).
- `project_stage_update(stage_id uuid, changes jsonb) returns text[]` — keys `name`, `position`, **`group_label`** (move to another existing group, or null = untitled; `position` is then a key in that group's sequence, else the end).
- `project_stage_group_add(project_id uuid, label text, stages text[]) returns void` — a new named group after the last (CONFLICT when an active group has the label; ≥ 1 stage; ≤ 100 active in all). "Fill from a preset" calls it with the preset's name and stages.
- `project_stage_group_update(project_id uuid, label text, changes jsonb) returns text[]` — `label` null names the untitled group; keys `label` (rename; null makes it the untitled group, CONFLICT if one exists; renaming the untitled group places it before the first named group) and `position` (a group key between neighbours, named groups only).
- `project_stage_group_archive(project_id uuid, label text) returns void` — archives every active stage of the group.
- `item_stage_add(item_id uuid, name text, group_label text) returns uuid`, `item_stage_update(stage_id, changes)` (+ `group_label`), `item_stage_group_add(item_id uuid, label text, stages text[])`, `item_stage_group_update(item_id uuid, label text, changes jsonb)`, `item_stage_group_archive(item_id uuid, label text)` — the same on an item's own stages (ticks kept through every rename, move and archive).
- `item_stages_group(item_id uuid, labels text[], starts uuid[]) returns integer` (v1.8 V3, migration `v3_item_stages_group`; the long-stage-list fix D): **"Group stages"** on a deliverable whose active stages are all outside a group: `labels[i]` names the group that starts at the stage `starts[i]` (2–20 groups; the first start is the first stage; the starts in the stages' order; names given, unique ignoring case). Ids, names, order and ticks kept; each stage's `group_label`/`group_position` set, one audited `update` a stage (meta `stage_id`, `name`, `group` null). CONFLICT when the deliverable already has a named group (left as it is). `projects.manage`, the client in scope (`item_stage_item`). Never called automatically.
- `project_blueprint_update(blueprint_id, changes)` — + key `stage_groups` (StageGroupsJson: sets it and the flattened `stages`); the old `stages` key alone still works and clears `stage_groups` (one untitled group).
- `project_blueprint_add(project_id, title)` — the line starts with the project's default groups.
- `app.cycle_create` / `app.cycle_copy_item_list` copy each line's groups into its items; a carry copies the item's active stages with their groups and ticks.
- Positions: the same fractional keys as today (`app.client_work_position`, `domain/positions.ts` `positionBetween`); a group's key is `group_position`, the same alphabet.
- Limits raised to 100 in `app.client_work_stage_names`, `project_create`, `project_stage_add`, `item_stage_add` and every CHECK above.
- **Review fixes (migration `client_work_stage_groups_fixes`, same day):** `item_add` gives a new deliverable the defaults in their groups; the project-side group functions and `project_stage_update` name the stage in `meta` (`stage_id`, `name`) as the item side does; the template guard lets an old-shape update (only `stages` / `items` changed) win and clears the stored `stage_groups` / `deliverables` (a Worker rollback to v1.6 keeps working); `app.stage_group_key_before` is the midpoint key, never running out; `app.stage_groups_of` is service_role only. `deliverablesFromJson(json, items)` reads an old template's items as `stageGroups: null` (they keep following the template's stages).
- **Migration `client_work_stage_meta_group` (same day, the second review):** `item_stage_tick`, `item_stage_archive`, `item_stage_update`, `project_stage_update` and `project_stage_archive` carry `meta.group` (the stage's `group_label`, null outside a group) next to `stage_id` and `name`, so one stage's history reads "Group · Stage".

#### Deliverable templates and Save as template (phase 6b Release 2 = v1.7.1; ROADMAP 6b.13 (2)(b), 6b.16 (f))
> Migration `deliverable_templates` (2026-10-15; pgTAP 78). **Expand-only, works on the team's existing data:** one new table, three new functions and the history describer re-created with every earlier answer kept; nothing existing is touched. **Nothing is pre-defined:** no template is seeded.

```
deliverable_templates    id, org_id, name text (1..120 trimmed; an active name once per organisation ignoring case),
                         stage_groups jsonb not null default '[]' (StageGroupsJson, checked by app.stage_groups_check),
                         created_by → members (default auth.uid()), archived_at null, archived_reason text null (1..1000),
                         check (archived_at is null) = (archived_reason is null), created_at, updated_at
                         -- a reusable deliverable: a name and its stage groups. Shared like project templates:
                         -- templates.manage reads and uses every one; an Admin edits and archives their own, the
                         -- Owner any; Crew nothing. Archived with a reason (invariant 9; a restore clears both,
                         -- the history keeps them), never deleted (no DELETE grant). Audited (audit_row_change).
                         -- app.deliverable_templates_guard: the author is the caller and never changes; the
                         -- groups checked; archived only with a reason (REASON_REQUIRED).
                         -- API: SELECT; INSERT (name, stage_groups); UPDATE (name, stage_groups, archived_at,
                         -- archived_reason). Copied into a deliverable, never linked.
```
- `project_save_as_template(project_id uuid, name text) returns uuid` — `projects.manage` on the caller's clients **and** `templates.manage`; any project state. A new `project_templates` row in the Release 1 shape, copied from the project: `stage_groups` = its active default stages in groups; `deliverables` = its active deliverables-list lines, each with its groups (a line from before groups: its `stages` as one untitled group) or, **one-time** (no list), its deliverables (closed ones left out unless the project was cancelled) each with its active stages in groups, names only; the recurrence. **Never the description or custom field values** (v1.8 V4, owner 2026-10-16, migration `v4_save_as_template_structure`): `description` is null and `field_defaults` `{}`. The guard keeps `stages` / `items` in step. Copied, never linked: nothing on the project changes; one `activity_log` row on the project (`entity` `projects`, `action` `saved_as_template`, `meta {template_id, name}`). `CONFLICT` when an active project template has the name.
- `item_save_as_template(item_id uuid, name text) returns uuid` — the same keys and scope; any deliverable state. A new `deliverable_templates` row from the deliverable's active stages in their groups (names only: ticks, dates and notes stay on it). One `activity_log` row on the deliverable (`project_items`, `saved_as_template`, `meta {template_id, name}`). `CONFLICT` on an active name.
- `item_add_grouped(cycle_id uuid, title text, planned_date date = null, notes text = null, stage_groups jsonb = null, custom_fields jsonb = '{}') returns uuid` — `item_add` (which stays) with the new deliverable's own groups (a deliverable template's, edited before adding; checked, `VALIDATION`); null = the project's defaults. The same rules as `item_add`.
- `app.client_work_activity_shown` shows `saved_as_template` on `projects` and `project_items` (the TS describer in step).

#### Revision rounds, extras kept and bulk edits (phase 6b Release 2 = v1.7.1; ROADMAP 6b.16 (c)(d)(e)(g))
> Migration `client_work_bulk_and_rounds` (2026-10-15; pgTAP 79). **Expand-only, works on the team's existing data:** three nullable columns on `project_cycles` (a pair check every existing row meets: all null), new functions and the history describer re-created with every earlier answer kept. No row is rewritten. **Nothing is pre-defined:** the one generic name, "Revision round N", is what a deliverable with no revision stage of its own gets.

```
project_cycles  + extras_decided_at timestamptz null, extras_decided_by → members null,
                  extras_kept integer null (0..100), check (extras_decided_at is null) = (extras_kept is null)
                  -- "Keep this month's extra deliverables next month?" answered (cycle_keep_extras); asked once.
```
- `item_add_revision_round(item_id uuid) returns text`: `projects.manage` on the caller's clients, the project open or in progress, the deliverable `open` (`INVALID_STATE` otherwise). Adds one stage at the end of a group, through `item_stage_add`: after the deliverable's highest numbered stage with "revision" in its name, the next number ("Revision 2" → "Revision 3", in its group); after an unnumbered one ("Revision"), "Revision 2"; with none, "Revision round 1" in the last stage's group. A taken name moves to the next number. Ticks kept; at most 100 stages (`VALIDATION`). Audited (insert, meta `{group, revision_round: true}`). Returns the new stage's name. **Where it goes (B7, owner decision 2026-10-21, option (a); migration `b7_revision_round_position`):** right after the deliverable's last stage with "revision" in its name (as the list shows it: the untitled group first, then the groups, each by position), else right after its last stage named "Edit" (ignoring case and spaces), in that stage's group; never at the end after "Posted". **With neither (owner decision 2026-10-21, V5a; migration `v5_revision_round_before_posted`, same signature, grants and permission):** just before its go-out stage, the first stage named "Posted", "Published" or "Delivered" (ignoring case and spaces) as the list shows it, in that stage's group; with none of those, after the last stage. pgTAP `86`. The key comes from `app.position_between(before, after)` (internal; the same algorithm as `task_stage_move` and client-work's `positionBetween`); when two neighbouring keys leave no room, that group's stages take fresh keys in their order (positions only).
- `cycle_keep_extras(cycle_id uuid, keep boolean) returns integer`: `projects.manage`, the project open or in progress and **recurring** (`VALIDATION` on one-time). Once per cycle (`INVALID_STATE` once answered). `keep = true` adds each of the cycle's **extras** (`app.cycle_extras`: deliverables added in that cycle, not carried in, not closed, whose trimmed title, ignoring case, is on no active deliverables-list line; one per title) to the end of the deliverables list with its stage groups (names only), so **later cycles only** get them (no existing cycle changes; the list holds at most 100, `VALIDATION`); `false` adds nothing. The cycle records the answer; audited `extras_kept` / `extras_not_kept` with meta `{count, titles, label}` (shown in the project's history). Returns how many lines were added.
- **Bulk edits on selected deliverables**, each ONE call (one transaction), **all or nothing**, `projects.manage`, through `app.client_work_bulk_items` (1..100 selected, de-duplicated, each the caller's (`NOT_FOUND` otherwise), its project writable and the deliverable `open`, `INVALID_STATE` naming the first that is not). One audited update per deliverable that changed (meta `{bulk}`):
  - `items_set_planned_date(item_ids uuid[], planned_date date) returns integer` (null clears it);
  - `items_shift_planned_dates(item_ids uuid[], days integer) returns integer` (1..365 either way; a deliverable without a date is left as it is);
  - `items_add_stage_groups(item_ids uuid[], stage_groups jsonb) returns integer` (every group named; `CONFLICT` naming a deliverable that already has such a group; past 100 stages `VALIDATION`);
  - `items_rename(item_ids uuid[], pattern text, start_at integer = 1, apply boolean = true) returns jsonb` (`{n}` = start_at, +1, … in the order given; `{title}` the current title; 1..200 characters; more than one needs `{n}` or `{title}`; `apply = false` is the preview and writes nothing; returns `[{id, from, to}]`).
- Internal helpers `app.client_work_bulk_items(uuid[])` and `app.cycle_extras(uuid)` (`service_role` only; the core grants test lists them). **`app.client_work_bulk_items` since migration `20261016090349_r2_review_fixes` (Release 2 review, 2026-10-16, expand-only, same signature and grants):** it locks the selection's projects and then its deliverables **in id order** first (only rows the caller may see: their organization, a client they may see), then checks and returns them **in the order given** (`items_rename` numbers in that order), so two overlapping selections made in opposite orders wait for each other instead of deadlocking; the checks and their errors are unchanged (pgTAP 79: the order given is honoured both ways round). The TypeScript twins (`domain/extras.ts` `cycleExtras`, `domain/bulk.ts` `renamePreview`) follow the same rules: change both together.
- "Copy schedule as text" (6b.16 (g)) reads only; no SQL.

#### Close kinds and "Also add ‹title› to ‹period›?" (v1.9 W1-db; ROADMAP 6b.4 (3), (4); OPEN 4 answered as recommended)
> Migration `w1_close_kinds` (pgTAP 123). **Expand-only, works on the team's existing data:** one nullable column with two checks every existing row meets (null), two functions re-created with one more optional argument (the old signatures dropped first so calls without it resolve to the new ones; grants and comments re-made exactly as before), two new functions. No row is rewritten; every close made before stays without a kind. **No money anywhere:** the kind is a word about the close, never an amount (kickoff 9 decision 24 reads it later, in the Owner-only revenue module).

```
project_items  + close_kind text null
                 check project_items_close_kind_values (close_kind is null or close_kind in ('not_needed', 'not_delivered'))
                 check project_items_close_kind_cancelled (close_kind is null or state = 'cancelled')
                 -- 'not_needed' = "Not needed this ‹month/week›" (the scope changed); 'not_delivered' = "Not
                 -- delivered" (we missed it). Written only by item_cancel, cycle_carry_decide (close) and
                 -- item_set_close_kind (which may also clear it; protect_close_kind trigger: no API write; the API role has no UPDATE
                 -- on project_items anyway). Audited by the row trigger.
```
- `item_cancel(item_id uuid, reason text, close_kind text default null) returns item_state` (was `(uuid, text)`): as before (`projects.manage`; the Owner on any client, the client's Admin on theirs, another Admin `NOT_FOUND`, Crew `FORBIDDEN`), plus the kind stored with the close; an unknown kind is `VALIDATION`. Audited `cancelled` with meta `{from_state, close_kind}`. The Owner's `item_cancelled` notice body names the kind when there is one ("… Not delivered. Reason: …").
- `cycle_carry_decide(item_ids uuid[], decision carry_decision, reason text default null, close_kind text default null) returns jsonb` (was `(uuid[], carry_decision, text)`): as before; `close_kind` is taken with `close` only (`VALIDATION` with carry forward or leave pending, and for an unknown kind). The client's Admin's `carry_decided` body names the kind when there is one.
- `item_set_close_kind(item_id uuid, close_kind text) returns boolean` (new): **the Owner only** (OPEN 4: the closed deliverable's sheet, ⋯ "Set close kind"; the screen comes in W4/W5). `projects.manage` first (Crew `FORBIDDEN`), then the Owner (an Admin, on any client, `FORBIDDEN`); the item found in the caller's organization (`NOT_FOUND` otherwise); **any project state** (owner 2026-10-22: a completed or cancelled project's closed deliverables too; only the kind changes, the project stays read-only otherwise); the deliverable `cancelled` (`INVALID_STATE` otherwise); the kind one of the two (`VALIDATION`) or **null to clear it** (owner 2026-10-22). Sets, changes or clears the kind; returns false when it already held that value (nothing written). Audited `close_kind_set` or `close_kind_cleared` with meta `{from}`, both shown in the project's history. No notification (WORKFLOWS §9 names none).
- `project_blueprint_add_to_cycle(project_id uuid, title text, cycle_id uuid) returns jsonb` (new): "Also add ‹title› to ‹period›?" answered **Add to ‹period› too**, ONE transaction: the deliverables-list line (exactly `project_blueprint_add`: `projects.manage`, a recurring project open or in progress, at most 100 active lines, the project's default stages in their groups) **and** an open deliverable at the end of the cycle with the line's stages in their groups (the `item_add` rules: the client not Inactive, at most 100 live deliverables). The cycle must be this project's (`NOT_FOUND`), the one whose period holds today IST (`INVALID_STATE`: a past or a future cycle) and have its list already in (`item_list_copied`; `INVALID_STATE` otherwise, since the line will join it with the list). Any refusal leaves neither row. Returns `{blueprint_id, item_id}`. Audited by the row triggers (`insert` on the line and the deliverable, `initial` on its stages). No notification (as `project_blueprint_add` and `item_add`). "From ‹next period› only" stays `project_blueprint_add`.

## 6. Staff tasks
```
tasks                id, org_id, title, description, task_type_id, client_id null (label only),
                     priority, due_at timestamptz, event_date date null, event_start_at null,
                     event_end_at null, location null, purpose null, state task_state,
                     approving_admin_id null, admin_step admin_step, created_by,
                     primary_owner_id, reminder_rules jsonb, late_reason, cancelled_reason,
                     custom_fields, template_id null,
                     submitted_at, submitted_by null, submitted_on_behalf_of null,
                     admin_approved_at, completed_at, cancelled_at, archived_at,
                     search tsvector (generated: title, description, location), created_at, updated_at
                     -- kickoff 4 (owner decision 2026-09-28): due_at NOT NULL; task_create refuses a due_at
                     -- in the past (later edits may move it anywhere); priority default 'medium'. An Admin
                     -- creator's client_id must be one of admin_client_ids() (so approving_admin_id = the
                     -- creator); the Owner sets any client_id and picks any active Admin as approver
                     -- 4A as built: an event type (task_types.kind = event) requires event_date and may
                     -- carry event_start_at / event_end_at (the optional time, on that IST date; no end =
                     -- 1 hour for the overlap warning; no start = a date-only event) and purpose; location
                     -- only when the type has_location. template_id has no FK until 4.6 creates
                     -- task_templates. Checks: cancelled_reason / cancelled_at exactly when cancelled,
                     -- completed_at exactly when completed, admin_step 'required' | 'skipped' only with an
                     -- approving Admin, event times need event_date, end after start. NO API writes at all
                     -- (every change is a task_* function); the state columns carry protect_columns too.
                     -- RLS select: app.task_visible(id) (the Owner all; created / approving / assigned /
                     -- labelled with an assigned client, except the Owner's own (nobody but the Owner on it
                     -- now: v7.5); a coordinator sees their current freelancers'
                     -- tasks). Audited through app.audit_override; a task's history is every activity_log
                     -- row with entity_id = the task (the child tables audit with entity_id = task_id)
                     -- v1.9 W7 On hold (migration on_hold, ADR-0016: columns beside the state, not a
                     -- task_state value, so the state is the one it resumes to): + held_at timestamptz
                     -- null, held_by uuid null → members, hold_reason text null (1..1000), resumed_at
                     -- timestamptz null (the acknowledgement clock's start after a resume). Checks:
                     -- tasks_hold_pair (the three together), tasks_hold_state (held only in todo,
                     -- in_progress, changes_requested). Set by task_hold, cleared by task_resume (a new
                     -- due_at with it when the old one passed) and by a cancel (app.on_hold_guard; the
                     -- history keeps them). protect_columns on the four. While held: no state change but
                     -- to cancelled, no task_stages tick (app.on_hold_guard, INVALID_STATE); no deadline
                     -- reminder armed (app.task_arm_reminders; the tasks_reminders_hold trigger re-arms on
                     -- hold and resume); never overdue. Indexes: tasks_held_idx (org_id) where held_at is
                     -- not null; tasks_held_by_idx. Read under the task's RLS (its people see the reason)
task_assignees       task_id, member_id, is_primary, assigned_at, assigned_by,
                     -- kickoff 4: member_id is never the Owner (refused by task_create / task_update_assignment)
                     acknowledged_at null, acknowledged_by null (the coordinator when on behalf; else = member_id),
                     removed_at null, pk(task_id, member_id)
                     -- 4A: unique partial index (task_id) where is_primary and removed_at is null. A
                     -- removed person re-added gets a fresh assigned_at and acknowledgement (WORKFLOWS
                     -- §3.2). No API writes. Audited (entity_id = task_id; actions assigned, unassigned,
                     -- acknowledged, primary_changed)
task_stages          id, task_id, name, position, done_at, done_by, on_behalf_of null,   -- optional checklist
                     created_at, updated_at
                     -- 4A: created by task_create / task_update_assignment, or through the API by a task
                     -- manager (creator, approving Admin, Owner) while the task is not completed or
                     -- cancelled: insert, rename, reorder, delete an unticked stage. Ticked (done_at,
                     -- done_by = the caller, on_behalf_of) through the API by an active assignee, or by
                     -- the current coordinator of a freelancer assignee, while the task is todo,
                     -- in_progress or changes_requested (locked from submitted, WORKFLOWS §3.1);
                     -- app.task_stages_guard() enforces it. Audited (entity_id = task_id)
                     -- 4B review (S5): the guard stamps done_at = now() on a tick, whatever the caller
                     -- sent (a non-null done_at only says "tick"), so a tick's time is never forged
                     -- 6b.18 (v1.7.1; owner 2026-10-15, replacing 13 Oct's option A): REORDER also
                     -- through task_stage_move(task_id, stage_id, after_stage_id, on_behalf_of), only
                     -- by a task manager holding tasks.create (the Owner, the creator, the approving
                     -- Admin) until completed / cancelled; Crew never (an assignee or the primary
                     -- owner included), and a non-null on_behalf_of is refused (migration
                     -- task_stage_move_managers redefines the function; the parameter stays). Only
                     -- `position` changes (a key between the new neighbours; a renumber of the task's
                     -- positions when old keys leave no room); ticks untouched. Activity: entity
                     -- task_stages, entity_id = task_id, action stage_moved, meta {stage_id, name,
                     -- from, to, of} (1-based). The guard and the 30-stage bound are unchanged.
task_comments        id, task_id, author_id, on_behalf_of null, body, created_at        -- append-only
                     -- on_behalf_of (4A, ADR-0013): set when a coordinator acts for a freelancer; the
                     -- actor column keeps the coordinator. Same pair on task_submissions (submitted_by,
                     -- on_behalf_of) and on the Done/resubmit transition (tasks.submitted_by,
                     -- tasks.submitted_on_behalf_of). Never set on a review (a freelancer never reviews).
                     -- 4A: inserted through the API (tasks.work, a visible task, author_id = the caller;
                     -- app.task_comments_guard() checks on_behalf_of: a freelancer assignee the caller
                     -- currently coordinates), in any state (assignees still comment once locked).
                     -- UPDATE / DELETE revoked. body 1..5000. Audited (entity_id = task_id)
task_reviews         id, task_id, step ('admin'|'owner'), decision, reason, reviewer_id,
                     submission_id null, at                          -- append-only; written by task_review only
task_submissions     id, task_id, version int, note, submitted_by, on_behalf_of null, at, unique(task_id, version)
                     -- kickoff 4 (owner decision 2026-09-28): built in 4A, before phase 8. Every Done and
                     -- resubmit writes a version; note null or text (≤ 5000) that may contain http/https
                     -- links, rendered as tappable links for the reviewer; no submission_items until 8.1.
                     -- Written by task_submit_done only
submission_items     id, submission_id, kind ('upload'|'drive_link'),
                     file_id null (uploads), source_url null (pasted Drive link),
                     source_file_id null (Google file id of THEIR file),
                     original_name, mime, size_bytes null,
                     preview_file_id null (generated JPEG preview for photos),
                     link_state ('ok'|'private'|'missing'|'unchecked'), link_checked_at,
                     archive_state ('queued'|'archived'|'failed'|'blocked'),
                     drive_file_id null, drive_web_link null, archived_at,
                     archive_error, archive_attempts, local_deleted_at, created_at
task_reminders       id, org_id, task_id (cascade), member_id null (cascade), kind ('before_due'|'due'|'overdue'|'ack'|
                     'ack_escalation'|'overdue_escalation'|'event'), escalation_level int null (1 = Admin, 2 = Owner),
                     offset_minutes int null, last_before_due bool, deadline timestamptz null, held bool,
                     fire_at, sent_at null, cancelled_at null, created_at       -- materialized from reminder_rules + org_settings
                     -- 5.3 as built (migration 20261002103357_task_reminders): deadline rows (member_id null) armed by
                     -- app.task_arm_reminders (trigger tasks_reminders: insert, and a change of due_at, reminder_rules,
                     -- event_date or into / out of completed / cancelled); held rows (held, member_id) bring a paused
                     -- person's before-due / Due now back; ack / ack_escalation rows record each repeat and escalation
                     -- sent (member_id = the assignee). RLS on, no API grant (the job's). Not audited.
task_reminder_arms   task_id pk (cascade), armed_at      -- 5.3: the tasks that get reminders: created after the
                     -- migration (no backfill without the owner's OK). Written by the trigger and by
                     -- app.reminders_backfill(p_now, p_dry_run) (open tasks, armed_at = the backfill; run on
                     -- production only by a release migration the owner approves); app.reminders_backfill_ack_preview()
                     -- counts the acknowledgement repeats and escalations it would start (read only). RLS on, no API grant.
                     -- Reminder rule lists (tasks.reminder_rules, task_templates.reminder_rules, task_types.default_reminders,
                     -- org_settings.default_task_reminders; CHECK app.reminder_rules_valid, NOT VALID): up to 5
                     -- {"before": N, "unit": "minutes"|"hours"|"days"}, N >= 0 (0 = Due now), at most 60 days, no two
                     -- the same; '[]' = the next level. Resolution: task → template → type → organisation → the
                     -- launch schedule (2 days, 1 day, Due now; app.task_reminder_rules).
                     -- Editor (5.3, slice 6c): the task dialog, Settings → Task types (Owner), Templates
                     -- (templates.manage: an Admin their own, the Owner any) and Thresholds (Owner, the
                     -- organisation's); the dialog sends '[]' while "Using the default", so a task resolves
                     -- its list when armed. Writers per level: pgTAP 53.
task_warnings        id, task_id, kind ('overlap'|'workload'|'on_leave'), member_id (the person the
                     warning is about; 4A), details jsonb, overridden_by, at
                     -- 4A: the dialog computes the warnings (4.3, member_availability()); a person kept
                     -- despite one is recorded by task_create / task_update_assignment (the warnings
                     -- argument) and by member_leave (its own reading, app.leaving_busy), overridden_by = the caller; a member_id that is not a uuid is
                     -- VALIDATION. No API writes. Audited (entity_id = task_id).
                     -- RLS (4A review M1): a warning names another person's leave or load, so the rows
                     -- and their warning_overridden entries are read with app.task_visible(task_id) AND
                     -- availability.view (the Owner and Admins, PERMISSIONS §2), never by a Staff
                     -- co-assignee or coordinator
task_requests        id, org_id, requested_by, title, details, client_id null, state request_state,
                     decided_by, decided_at, decision_reason, task_id null, created_at, updated_at
                     -- 4.6 as built (migration phase4c_requests_templates): title 1..200, details <= 5000,
                     -- decision_reason <= 1000; checks: converted <=> task_id, declined <=> reason,
                     -- converted / declined <=> decided_by + decided_at (withdrawn leaves them null).
                     -- NO API writes: task_request_create(title, details, client_id) (task_requests.create:
                     -- Admins and Staff; the client a label the caller can see, Active or Paused;
                     -- an Admin's one of their own clients, FORBIDDEN otherwise: 4C review S8a),
                     -- task_request_withdraw(request_id) (the requester, pending only),
                     -- task_request_decline(request_id, reason) (task_requests.decide on a visible
                     -- request; REASON_REQUIRED), task_request_convert(request_id, <task_create's
                     -- arguments>) (task_create and the conversion in one transaction; the task is the
                     -- decider's own). Neither lets an Admin decide their own request (FORBIDDEN,
                     -- Kickoff 4 decision 23, migration phase4c_review_fixes); the Owner never
                     -- suggests. The requester is told of a conversion or a decline, nobody of a
                     -- withdrawal (decision 24, WORKFLOWS §9; delivery 5.1). RLS select
                     -- app.task_request_visible(requested_by, client_id): the
                     -- Owner all; the requester their own; a decider (an Admin) those labelled with their
                     -- clients and those with no client that an Admin did not make (an Admin's
                     -- no-client suggestion is the Owner's to decide: Kickoff 4 decision 35, migration
                     -- phase4_review_fixes) (PERMISSIONS §2); the same rule decides who may decide. Audited (requested, withdrawn, declined meta.reason, converted meta.task_id);
                     -- the activity entries follow the request's visibility.
task_templates       id, org_id, name, task_type_id, description, default_priority,
                     stages text[], reminder_rules jsonb, field_defaults jsonb, archived_at,
                     created_by                                     -- kickoff 4: shared company-wide; an Admin
                     -- edits and archives only rows they created, the Owner any (PERMISSIONS ³).
                     -- 4.6 as built: name 1..120 (unique among active per organization), description
                     -- <= 10000, stages <= 30 of 1..120 characters (trimmed), reminder_rules (a reminder
                     -- rule list, '[]' = its type's; no API write from 4C review S1 until 5.3's editor,
                     -- migration reminder_editor_grants: insert/update (reminder_rules) granted back,
                     -- written by whoever may write the template, checked by the CHECK constraint; a task
                     -- started from it follows it through tasks.template_id, nothing is copied),
                     -- field_defaults an object of task custom field values (validated by
                     -- core/custom-fields in the action and, since the 4C review (S1), by the guard:
                     -- at most 32 KB, every key the write adds or changes an active task field of the
                     -- organization, company-wide or the template's type, holding a value of its type
                     -- (app.custom_field_value_ok); unchanged keys pass; required never enforced),
                     -- created_by default auth.uid(). A plain edit: RLS select templates.manage; insert
                     -- templates.manage with created_by = the caller; update the Owner any, an Admin their
                     -- own; no DELETE (archive). app.task_templates_guard(): the author never changes,
                     -- the type is the organization's and active when chosen, stage lengths, the
                     -- field defaults (above). Audited.
                     -- No client, assignee or deadline column (PRODUCT §4.6)
                     -- tasks.template_id → task_templates since 4.6 (the stale values nulled first, 4A
                     -- later item L3); app.tasks_template_check() refuses another organization's or an
                     -- archived template when it is set
task_reads           task_id → tasks (on delete cascade), member_id → members (on delete cascade),
                     last_read_at timestamptz default now(), pk(task_id, member_id)
                     -- the task page rework (Kickoff 4 decision 28, owner 2026-09-30; migration
                     -- task_reads): each member's last read of a task's comments, for the Chat tab's
                     -- "N new" and the lists' unread marker. RLS select: the caller's own rows only
                     -- (member_id = app.current_member()), every role, the Owner included. No API
                     -- writes at all: task_mark_read() writes it. NOT audited: a read is the member's
                     -- own view state, not a fact about the task (like session_events, the row is its
                     -- own record), and an audit row per opened chat would flood the history. The
                     -- foreign keys cascade: a read marker means nothing without its task or member
                     -- and is never history (so no pgTAP teardown block needs it). Index member_id.
```
**Helpers (4A, ARCHITECTURE §5), `app` schema, security definer, stable:** `app.task_visible(task_id)` (the RLS gate of every task table: the Owner sees every task of the organization; otherwise the caller created it, is its approving Admin, is an active assignee, holds `clients.edit_assigned` and the label is one of `app.admin_client_ids()` while somebody other than the Owner is on it (v7.5, `v75_owner_own_task`: the Owner's own task stays the Owner's), or is the current coordinator of an active freelancer assignee), `app.task_visible_to(task_id, member_id)` (5.1 review M1, service_role only: the same rules judged for a named active member; keeps a comment's recipients to the people who can still open the task; since `20260930180227` it follows the phase 4 review's rules too: a creator or approver counts only while their role holds `tasks.create` / `tasks.approve_admin`, a coordinator only for an active freelancer), `app.is_task_assignee(task_id, member_id)` (active row, `removed_at` null), `app.is_approving_admin(task_id)`, `app.task_manager(task_id)` (creator, approving Admin or the Owner: who may edit, reassign, cancel, reopen), `app.task_on_behalf_ok(task_id, freelancer_id)` (the freelancer is an active freelance assignee and `app.coordinator_of()` is the caller; a coordinator's on-behalf right on comments and stage ticks). Internal (service_role only, called inside the functions): `app.task_lock(task_id, org_id)` (the row `for update`, NOT_FOUND outside the organization), `app.task_actor(task_id, on_behalf_of)` (who acts and for whom: the caller must hold `tasks.work`, be `permanent` (a freelancer's own id is never an actor: FORBIDDEN) and be an active assignee, or `on_behalf_of` names a freelance assignee whose current coordinator is the caller; a former coordinator, another member or anyone naming a non-freelancer is FORBIDDEN), `app.task_check_fields(..., p_client_changed)` (the field rules shared by `task_create` and `task_update_assignment`; since the 4A review (S1) the own-clients rule runs only when `p_client_changed`: always on create, on an edit only when `client_id` is sent and differs, so the approving Admin edits the other fields of an Owner task labelled with another Admin's client). **4C (Kickoff 4 decision 22):** a label set or changed to a **Draft** client is VALIDATION too, the Owner's included (a label is an Active or Paused client; a task labelled before keeps it). **4B review (S6, S7):** a label set or changed to an **Inactive** client is VALIDATION, the Owner's too (WORKFLOWS §4: no new client-labelled tasks for an Inactive client; a task labelled before the client closed keeps its label); an archived task type is refused only when the type is set or changed (`p_type_changed`, default true for `task_create`; `task_update_assignment` passes whether `task_type_id` is sent and differs), so a task keeps an archived type and stays editable.

**Transition functions (4.2, ADR-0006, WORKFLOWS §3), `public` schema, the usual grants; each names its WORKFLOWS §9 recipients in its comment (delivery 5.1):**
`task_create(title, description, task_type_id, client_id, priority, due_at, assignee_ids, primary_owner_id, approving_admin_id, event_date, event_start_at, event_end_at, location, purpose, stages, custom_fields, reminder_rules, template_id, warnings)` → task id (`tasks.create`; the approval route: the Owner names any active Admin or none, an Admin's task routes to the Admin and its label must be one of their clients; assignees are active Admins, Staff or freelancers, and since 6b.2 the Owner too, the primary among them; `due_at` required and not in the past; the type's field rules; `reminder_rules` default to the type's; `warnings` = `[{kind, member_id, details}]` recorded as overridden; audit `created`, `assigned` per assignee, `warning_overridden`);
`task_acknowledge(task_id, on_behalf_of)` ("Task Noted", any non-final state, once; audit `acknowledged`);
`task_start(task_id, on_behalf_of)` (`todo` → `in_progress`, any assignee; no acknowledgement is implied);
`task_submit_done(task_id, note, late_reason, on_behalf_of)` (the primary owner, or their coordinator, from `todo` / `in_progress` / `changes_requested`; `late_reason` required past `due_at` (REASON_REQUIRED); writes the next `task_submissions` version; acknowledges the primary owner if not yet (audit `acknowledged`, meta `implied`); → `submitted` with `admin_step` `required` when an approving Admin exists and is not an assignee, else → `admin_approved` with `admin_step` `none` (no approver) or `skipped` (approver is an assignee, meta.reason `approver_is_assignee`); audit `submitted`);
`task_review(task_id, decision, reason)` (`submitted`: the approving Admin only, `tasks.approve_admin`, never an assignee → `admin_approved` or `changes_requested`; `admin_approved`: `tasks.approve_final` → `completed` or `changes_requested`; the Owner does not decide at the Admin step (INVALID_STATE: remove or change the approver instead); `rejected` needs a reason (REASON_REQUIRED); one `task_reviews` row pointing at the latest submission; bulk approve = the app calling it per id, as the attendance bulk does; audit `admin_approved`, `completed`, `changes_requested`);
`task_reopen(task_id, reason)` (`app.task_manager`; `completed` → `in_progress`, `cancelled` → `todo`; reason required; `admin_step` back to `required` / `none`, the completion and cancellation stamps cleared (the diff keeps them); acknowledgements kept; audit `reopened`, meta.reason);
`task_cancel(task_id, reason)` (`app.task_manager`; any non-final state → `cancelled`; audit `cancelled`);
`task_update_assignment(task_id, changes, warnings)` → text[] of changed fields (`app.task_manager` with `tasks.create`; not on a final task; `changes` is a jsonb object of the keys to change: title, description, task_type_id, client_id (a label an Admin sets or changes: own clients only; 4A review S1), priority, due_at (any value), event_date, event_start_at, event_end_at, location, purpose, custom_fields, reminder_rules, assignee_ids (the full new set: added rows get a fresh acknowledgement, removed rows get `removed_at`, a person re-added is re-opened; an element that is not a uuid is VALIDATION), primary_owner_id; the field-level audit is the trigger's diff on `tasks` (action `updated`, meta.fields) plus `assigned` / `unassigned` / `primary_changed` rows; notifies the affected assignees);
`task_set_approver(task_id, approving_admin_id)` (the Owner; an active permanent Admin or null; not on a final task; `admin_step` follows: null → `none`, else `required`; while `submitted`, the review moves to the new approver, or the task goes to `admin_approved` at once when the approver is removed (`none`) or is an assignee (`skipped`); audit `approver_changed`, meta.from / meta.to);
**As built (4B):** the screens read the task tables under RLS (no reader function was needed). A stage tick's audit row holds only the columns it changed (`done_at`, `done_by`, `on_behalf_of`; `entity_id` is the task), so the history names the stage when it is still ticked from that instant and says "a stage" otherwise. Task custom fields are company-wide or one type's (`field_definitions.task_type_id`, 4A); a task reads the company-wide ones and its type's (`core/custom-fields` `listDefinitions("task", { taskTypeId })`); Settings → Custom fields edits the company-wide ones (4B), a per-type field is stored and applied but not yet offered there. `org_settings.workload_warning_threshold` is edited on Settings → Thresholds (1–50).
**4C reads and moves:** `task_counts()` → one row `(not_noted, changes_requested, badge, to_decide)` for the caller (security definer, their own counts only; Kickoff 4 decision 16): open tasks not noted by the caller or a freelancer they coordinate now, those in `changes_requested`, the badge (either, each task once), and the tasks the caller may decide now (`tasks.approve_final`: `admin_approved`; `tasks.approve_admin`: `submitted` with the caller as approving Admin and not an assignee). `task_type_move(task_type_id, direction)` (`settings.manage`; swaps positions with the neighbour, archived types skipped, as `list_item_move`; since the 4C review (L2) moves in one organization run one at a time, a transaction advisory lock, and lock the two rows in id order, so opposite moves never deadlock).
**The task page rework (Kickoff 4 decision 28, migration `task_reads`):** `task_mark_read(task_id, up_to)` → timestamptz (`tasks.work`, on a task the caller sees, NOT_FOUND otherwise, UNAUTHENTICATED for a non-member; security definer; moves the caller's own `task_reads` row forward to `up_to`, the newest comment they were shown, `now()` when null and never later than `now()`, never back; not audited; notifies nobody). `task_unread_counts(task_ids uuid[] default null)` → `(task_id, unread)` (security definer, stable: for the caller, per task they see (`app.task_visible`), the comments whose author is not the caller (their own, written for a freelancer included, never count) after the caller's last read, every comment when there is none; only tasks with any; `task_ids` narrows it; nothing for an inactive member or without `tasks.work`; **since the phase 4 review `task_ids` is required and the tasks narrow further: see below**). The lists read it with their own rows' ids, right after those rows (the Tasks tab, All tasks, Approvals); the task page counts from its own comments and the caller's row with the same rule (`unreadCount`, `modules/tasks/domain/page.ts`). pgTAP `39`.

**Phase 4 review (migration `phase4_review_fixes`, 2026-09-30; the review's fixes and the owner's answers, Kickoff 4 decisions 33–36; pgTAP `40`, `41`):** expand-only, every function keeps its signature.
- **A manager's reach needs the key (S-M1):** `app.task_visible`, `app.labelled_client_ids`, the visible-tasks set of `app.directory_visible_ids`, `app.task_manager` and `app.is_approving_admin` count being a task's creator only with `tasks.create` and its approving Admin only with `tasks.approve_admin`; the stage guard's manager paths (add, rename, reorder, delete) also require `tasks.create`. An Admin made Staff keeps only the tasks they are assigned to.
- **Active freelancers only (S-S2):** `app.task_actor` refuses acting for a deactivated freelancer (FORBIDDEN); the coordinator branch of `app.task_visible`, `app.labelled_client_ids`, `app.directory_visible_ids`' visible set, `task_counts()` and the stage guard's untick path count only active freelancers (as `app.task_on_behalf_ok` already did).
- **`app.current_member()` and `app.has_permission()` resolve permanent members only (S-S3 c).**
- **Bounds (L2, L4):** `task_create` takes 1–20 assignees and up to 30 stages; a stage inserted through the API stops at 30 per task; `reminder_rules` a caller gives to `task_create` / `task_update_assignment` is a list of at most 10 objects, 4 KB (`app.task_check_reminders`, internal); `app.task_record_warnings` takes at most 60 warnings, each `details` holding only the keys the dialog writes for its kind (workload: `date`, `open_tasks`, `threshold`; overlap: `date`, `start_at`, `end_at`; on_leave: `date`, `leave`), texts up to 64 characters or numbers, 512 bytes. A tick on an already ticked stage keeps its first `done_at`, `done_by`, `on_behalf_of`.
- **`task_unread_counts(task_ids)` (A-S4, decision 36):** `task_ids` is required (null VALIDATION) and at most 500 (the data layer sends a list's own rows, in chunks); a task counts only when the caller is on it or decides it: an active assignee, the current coordinator of an active freelancer assignee, the approving Admin (`tasks.approve_admin`), the creator (`tasks.create`), and for the Owner also every task with no approving Admin and every task at `admin_approved`. The task page's own Chat count is unchanged.
- **The route (A-M2, decisions 33, 34):** `app.task_approver_on_task(task_id, admin_id)` (internal): the Admin is an active assignee or the current coordinator of an active freelancer assignee. `task_submit_done` skips the Admin step for such an approver (`admin_step` skipped, `meta.reason` `approver_is_assignee` | `approver_is_coordinator`), `task_set_approver` too, and `task_review` refuses them at the Admin step (FORBIDDEN). `app.task_skip_admin_step(task_id)` (internal) moves a `submitted` task whose approver is now on it to `admin_approved` / skipped, audited `admin_step_skipped` (meta.reason, approving_admin_id, from_state, to_state): called by `task_update_assignment` (an assignee added; its result then includes `state`), by the AFTER INSERT trigger `task_route` on `member_coordinators` (a coordinator set) and by the members trigger below (a freelancer reactivated). **`task_route` AFTER UPDATE OF role, status on `members`** (`app.members_task_route`, beside `client_admin_guard`, so `member_deactivate()` and a role edit both run it in their transaction): an active Admin deactivated or no longer an Admin loses every open task they approve (`approving_admin_id` null, `admin_step` none; `submitted` → `admin_approved`), each audited `approver_changed` (meta.from, to null, reason `approver_deactivated` | `approver_role_changed`, from_state, to_state); a completed or cancelled task keeps its record. **Since 26 Dec 2026 (`leaving_list`)** `task_reopen` and `task_submit_done` take off an approving Admin who is no active Admin any more, so the Owner checks (audit `approver_changed`).
- **Suggestions (decision 35):** `app.task_request_visible` leaves an Admin's no-client suggestion out of every other Admin's view, so another Admin neither lists, counts, converts nor declines it (NOT_FOUND); the Owner decides it.
`member_availability(from_date, to_date, member_ids)` (`availability.view`; read only; one row per active member (the Owner too since 6b.2, with `leave` and `present` null) per IST day in the range (≤ 62 days): `open_tasks_due` (tasks not completed / cancelled whose `due_at` falls on that day), `event_blocks` (the person's event tasks that day, never a completed or cancelled one (the owner's decision, 20 Dec 2026, "free once done": migration `v60_done_event_frees_day` undoes the completed-event booking `v60_split_day_is_leave` had added), the caller's own included: `[{start_at, end_at, all_day, type_id, type_name, booked_by, booked_by_name}]`, no end = one hour; since v6.0 (migration `v60_availability_bookings`, expand-only: the same signature, columns and grants, only this JSON grows) the task type and the task's creator, and a date-only event as `all_day` true with `start_at` and `end_at` null, the all-day blocks first; no titles, clients, locations or task ids), `leave` (`leave` / `half_day` / `comp_leave` for approved leave covering the day; `leave` when both halves of the day are approved half days, morning and afternoon, a "½ comp + ½ leave" pair included (v6.0, migration `v60_split_day_is_leave`, the owner's walk 19 Dec 2026); `requested` for a pending request, null for a freelancer), `present` (today only: a Start day recorded). What 4.3's warnings and an Admin's view of others are computed from).

`member_next_booking(after_date, days default null)` (v6.5, migration `v65_team_view_reads`, pgTAP `191`; `availability.view`, read only, security definer): per active **employee** of the caller's organisation (never a freelancer: freelancers are never part of availability, owner 20 Dec 2026), their **first** booking after `after_date`, **however far ahead** (no look-ahead limit, owner 20 Dec 2026; `days`, null by default and never passed by the app, would limit it to that many days): `(member_id, on_date, start_at, end_at, all_day, type_id, type_name, booked_by, booked_by_name)`, from the same bookings and rules as `member_availability()` (the caller's own and the Owner's included; a date-only event first that day, all day with no start or end; no end = one hour; completed and cancelled events are no booking; never a title, a client, a location or a task id). No row for someone with no future booking.

`member_people_glance(after_date, days default null)` (v6.5, migration `v65_team_view_reads`, pgTAP `192`; `availability.view`, read only, security definer): what People reads for an Admin in **one call**: `member_next_booking()`'s columns (null when none) plus `back_on`, for an employee on approved full-day leave or comp leave on `after_date`, the first working day after it with no such leave (`app.member_back_on`, internal, service_role only: weekly offs and holidays by `app.is_working_day`, more leave by `app.leave_covering`; a half day counts as back; null beyond 366 days). One row per active employee with either. The fact of leave only, never its type or reason; the Owner is never listed as away; never a freelancer. Both keep the paused phase-v65's signatures (`date, integer`), replaced with `create or replace`, so staging's leftovers from that branch are replaced in place (add-only, nothing dropped).

**Tasks for the Owner (6b.2, migration `tasks_for_owner`, v1.7.1; owner 2026-10-07; WORKFLOWS §3.1 "Tasks for the Owner"; pgTAP `76`):** expand-only: no table or column; functions re-created with their signatures and grants, one function, one trigger and one notification kind added.
- `app.task_assignee_check(org, member)` no longer refuses the Owner, so `task_create` and `task_update_assignment` accept the Owner as an assignee or the primary owner (an active member of the organization, as before).
- `task_submit_done`: when the primary owner is the organization's Owner, the task goes straight to `completed` (`completed_at` now, `submitted_at` / `submitted_by` set, `admin_step` `skipped` when it has an approving Admin else `none`), audited `completed` with `meta` `{step: 'owner_done', version, late}`; no `task_reviews` row; notifies the assignees and the creator (`task_completed`). Every other Done routes as before.
- `task_remind(task_id)` → timestamptz, the time it can be used again (`app.task_manager`: the creator with `tasks.create`, the approving Admin with `tasks.approve_admin`, the Owner; NOT_FOUND when the caller cannot see the task, FORBIDDEN otherwise; INVALID_STATE unless `todo` / `in_progress` / `changes_requested`; RATE_LIMITED within an hour of the task's last `reminder_sent` entry; VALIDATION when nobody but the sender is on it). Writes `activity_log` (`entity` `tasks`, action `reminder_sent`, `meta.recipients`) and `task_asked_about` to every active assignee but the sender. Security definer, `search_path` ''; `authenticated` and `service_role` only. **Release 2 review (2026-10-16, migration `20261016090349_r2_review_fixes`, expand-only):** redefined with the same signature and grants; the permission check reads `app.task_manager(task) and app.has_permission('tasks.create')` (as `task_stage_move`), so the function itself enforces this line, WORKFLOWS §3.1 "Remind" and PERMISSIONS §3 as written: the creator, the approving Admin and the Owner, each holding `tasks.create`. A creator made Crew is FORBIDDEN on a task they are still on and NOT_FOUND on one they no longer see (pgTAP 76); NOT_FOUND before FORBIDDEN, the rate limit, the activity row and the notification unchanged.
- Escalations never about the Owner: `app.task_arm_reminders` arms no `overdue_escalation` when the primary owner is the Owner; `app.tasks_reminders_trigger` also re-arms on a primary-owner change (new trigger `tasks_reminders_primary`, after update of `primary_owner_id`); `app.reminders_tick` cancels a waiting `overdue_escalation` of such a task and leaves the Owner out of the not-noted escalations (section d); `dashboard_not_noted()` leaves the Owner out the same way.
- `member_availability()` answers for the Owner too (`leave` and `present` null for the Owner): the dialog's warnings for the Owner and an Admin's Busy view of the Owner's timed event tasks.

**The dashboards' reads (6A, migration `dashboards_today`, 2026-10-07; Kickoff 6 decisions 6, 8, 10 and 23; pgTAP `63`, `46`):** expand-only, three read functions and a publication; no table, column or policy changes. Each is `security definer`, `stable`, refused to a non-member (UNAUTHENTICATED) and to a member without its key (FORBIDDEN); revoked from `anon`.
- `dashboard_not_noted()` → `(task_id, member_id, waiting_since)` (`attendance.view_all`: the Owner's **Overdue and risks**): the active assignees of open (not completed / cancelled, not archived), **armed** tasks who have not tapped Task Noted for `ack_escalate_owner_hours`, on 5.3's escalation clock `greatest(assigned_at, task_reminder_arms.armed_at)` (`app.reminders_tick` section d's conditions), so the row and the Owner's escalation agree; `waiting_since` is the clock's start.
- `dashboard_unreachable()` → `(member_id, full_name, state, since, open_tasks)` (`notifications.reachability`): the people on open work who can't be reached by **5.4's 48-hour status** (`member_reachability` not `ok` with `greatest(since, org_settings.reachability_clock_from)` 48 h or more ago; tracked members only, never the Owner), a freelancer assignee through their **current coordinator**, `open_tasks` = the open tasks in scope they answer for. The organisation's Owner: every open task, with `since`; an Admin: the open tasks they created or approve (`reachability_overview()`'s scope), `since` null.
- `emails_held_today()` → `(cap, held)` (`settings.manage`: the Owner): today's (IST) email deliveries the dispatcher recorded `skipped_cap`, by `last_error` (`org_cap` = `email_daily_cap_org`, the email plan's daily limit; `member_cap` = `email_daily_cap_per_member`). Counts only. **No screen asks it since the calm Settings** (the line left Today): it stays for the app version before.
- **Realtime:** the `supabase_realtime` publication holds exactly `notifications`, `tasks`, `task_assignees`, `attendance_days` and `leave_requests` (default replica identity), and since 7B (migration `client_work_screens`, kickoff 7 decision 24) `project_items`; no money or Owner-only table (pgTAP 46). Realtime authorises each change with the subscriber's own RLS; the app re-reads the screen on an event and never shows its row (ARCHITECTURE §10).

**The calm Settings' reads (migration `settings_overview`, 23 Dec 2026; owner-approved pictures and "Move it to Settings"; pgTAP `236`, `237`):** expand-only, two read functions; no table, column, policy or row changes. Both `stable`, `search_path` empty, revoked from `public` and `anon`.
- `emails_held_back()` → `(yesterday, cap, held)` (`settings.manage`: the Owner; security definer; an Admin, whose Notifications page asks before it knows the role, gets no row and no refusal; Crew FORBIDDEN): `emails_held_today()`'s rows for two IST days, today and the day before, by the limit that held them. Counts only: no person, no title. Read by Settings → Notifications.
- `settings_overview()` → one `jsonb` object, what each line of the Settings page says is set now, in one round trip. **Security invoker**: each table's own policy decides every row it counts. **A key is there only for a caller who may open that section**: `unreachable` (`notifications.reachability`: how many of `reachability_overview()`'s rows are not `ok`, so the Owner's everyone and an Admin's own people); `job_titles` and `fields` (`lists.manage`: active entries; active definitions the caller may read, by entity, an entity with none left out); `stage_presets` (`lists.manage`) and `templates` (`templates.manage`; task, project and deliverable templates together), neither archived nor deleted; `receipt_above` and `pay_day` (`expenses.decide`); `drive` (`drive.manage`: `drive_status()` as it is, never a token); and for `settings.manage` `company`, `weekly_off_days`, `next_holiday` (`{date, name}`, today included, null when none is ahead), `working_hours_on`, `work_start_time`, `work_end_time`, `late_grace_minutes`, `task_types` (active), `emails_held_today` (the total) and, since v7.5 (migration `v75_settings_sign_in`), `two_step` (whether the Owner's own two-step sign-in is on; no screen reads it since 24 Dec 2026). A caller with none of these keys (Crew) is FORBIDDEN; no member at all UNAUTHENTICATED. Execute for `authenticated` only.

**The calendar's reads, reworked (6.4b, 2026-10-08; Kickoff 6 decision 25):** one read serves every view: the month grid of the address's day (`rangeFor`). The Due list reads only the open tasks due in that range (`listOpenTaskRowsDueBetween(from, to)`, page by page under the 1000-row limit; 6B review later item (f)), not every open task. An Admin's `member_availability()` now reads everyone in the range ("Who's free" is over everyone they can see; a person filter narrows only what is drawn). `task_types.color` joins the type read. No new function or policy for the calendar itself.

**The calendar's reads (6.4, 2026-10-07; Kickoff 6 decisions 13–15):** no new table, column, function or policy. The page reads, as the signed-in member: `tasks` with an event date in the range (`listEventTasks`, now with `event_end_at`, `client_id` and `task_type_id`) and every open task (`listOpenTaskRows`, the Due list), `task_types` (now with `shows_on_calendar`), `holidays`, `org_settings.weekly_off_days`, `member_directory`, `client_labels`, and `leave_requests` in `approved` or `submitted` (a pending cancellation left out): their own for an Admin or Crew, everyone's for the Owner (`listLeaveBetween`, RLS). An Admin adds `member_availability()` over the range (`listAvailability`, in slices under the 1000-row limit): the `leave` fact and the `event_blocks` of everyone else. The rules are pure (`modules/calendar/domain`).

## 7. Money (all Owner-only tables)
> **Built in 9.1 (v2.1 "Money in", Nov 2026; migration `money_tables`).** Rules: WORKFLOWS §6, kickoff 9 (decisions 1–11, 23, 24) as refreshed on 14 Nov 2026 (`docs/kickoff/phase-9-kickoff-refresh-2026-11-14.md`, OWNER ANSWERS) and the owner's answers of 18 Nov 2026 (R4 "added", Q1 for weekly retainers). ADR-0007 and its amendments.

Enums: `billing_category` (`retainer | project | additional_work`), `billing_status` (`not_billed | billed`).

```
project_billing      project_id pk, org_id, billing_category null, cycle_amount numeric null, fixed_amount numeric null,
                     priced_from date null, created_at, updated_at
                     -- A row exists only once the Owner has set something. No row, or a null category = the
                     -- default from recurrence (weekly / monthly -> retainer, one_time -> project; R6).
                     -- cycle_amount: a retainer's default for new cycles. fixed_amount: a one-time project's
                     -- lump sum. null = "No amount set" (flagged); 0 = "Not billable" (never flagged). Whole
                     -- rupees (check), >= 0. cycle_amount only on weekly / monthly projects, fixed_amount only
                     -- on one-time ones (enforced by billing_set_project).
                     -- priced_from (Q1, "this month on"): the 1st of the IST month in which the first amount
                     -- was entered; set once, never moved. A month before it reads "No amount set".
cycle_billing        cycle_id pk, org_id, project_id, cycle_amount numeric null, billing_status default 'not_billed',
                     billed_on date null, note null, created_at, updated_at
                     -- Decision 3: each retainer cycle keeps its own amount. Written by (a) the AFTER INSERT
                     -- trigger on project_cycles, which copies project_billing.cycle_amount when the project
                     -- has one (no row is written for a project with no amount); (b) billing_set_project: the FIRST amount goes to every cycle whose
                     -- period_start is on or after the 1st of the current IST month (Q1), a LATER change to the
                     -- cycle current today and later ones; (c) billing_set_cycle_amount, one cycle alone.
                     -- No row or a null amount = "No amount set". A one-time project's single cycle carries
                     -- only the billing status of the project as a whole (decision 7).
                     -- billed <=> billed_on is not null.
item_billing         item_id pk, org_id, added boolean (default false), value numeric null, created_at, updated_at
                     -- A retainer deliverable's own value; whole rupees, >= 0; refused on a one-time project.
                     -- On a PLAN deliverable it comes off the top of the cycle's amount (decision 4): the sum
                     -- of the plan's explicit values can't exceed the cycle's amount. On an ADDED deliverable
                     -- (R4) it is the price on top, with no upper limit. value null = "back to the split" /
                     -- "not priced": the row stays (nothing is deleted), set through item_value_set(item, null).
revenue_overrides    id, org_id, scope ('cycle' | 'project'), ref_id, calculated_value, adjusted_value, note,
                     by_id, at, superseded_at null, superseded_note null
                     -- Decision 6: 'cycle' = a retainer cycle, 'project' = a one-time project. Adjusts Achieved
                     -- only. One live row per (scope, ref_id) (partial unique index where superseded_at is
                     -- null). A new override, or "Back to calculated" (note required), supersedes; never deleted.
project_advances     id, org_id, project_id, amount numeric (whole rupees, > 0), received_on date,
                     note null, recorded_by, recorded_at, returned_on date null, return_note null, returned_by null
                     -- Decision 23: one-time projects only. Sum of advances not returned <= fixed_amount (and
                     -- the amount can't go below it). Never Achieved: "Advances received" in the IST month of
                     -- received_on, a return in the month of returned_on.
```
All amounts are `numeric(12,2)` in INR.

**Access (every table above):** RLS with **one** policy, `select` for `finance.view` in the caller's org (the Owner). **No insert, update or delete grant to anyone:** every write goes through a `finance.edit` function below. Each table has the audit trigger under **its own entity name** (`project_billing`, `cycle_billing`, …), which no Admin-readable `activity_log` policy matches. None is in the Realtime publication (pgTAP 46). **No money column, and no money in audit `meta`, on `projects`, `project_cycles` or `project_items`** (§5).

**Plan or added (R4, owner 18 Nov 2026).** A deliverable is **in the plan** of its cycle when the cycle's item list made it: `app.cycle_create` (a new cycle with its list) or `app.cycle_copy_item_list` (the nightly copy for a client that became Active again). Every other retainer deliverable that was not carried in (`item_add`, `item_add_grouped`, `project_blueprint_add_to_cycle`) is **added**. The fact is recorded when the deliverable is written: the `AFTER INSERT` trigger `item_billing_mark_added` on `project_items` reads the functions on the call stack (their names only, so the server's message language does not matter) and, for an added one, writes `item_billing (added = true, value null)`. **No column on `project_items` stores it**, and the existing functions are unchanged. A path the trigger does not know counts as added, so it shows to the Owner as "not priced" instead of silently joining the split; pgTAP 144 pins every path. Deliverables that existed before the migration were marked by `created_at` later than their cycle's and a creator. A carried-in deliverable is neither: it is valued in its origin cycle. A one-time project's deliverables are never marked (one lump sum).

**Q1 is a floor (review M1, migration `money_q1_clamp`):** the project's amount never reaches a cycle whose `period_start` is before `priced_from`: not at the first entry, not on a later change, not through the copy trigger (a back-filled earlier cycle copies nothing). Only `billing_set_cycle_amount` prices an earlier cycle, one at a time, on purpose. `revenue_project_lines_v` likewise shows a one-time project's amount as null in a month before `priced_from` (no back-fill). The over-amount check (`app.cycle_explicit_total`) counts exactly the rows `item_values_v` values as `explicit`. **The money functions check no project or month state** (corrections after completion, cancellation or a month's end are intended, R2); an override of a one-time project needs it completed.

**The Revenue page's read:** `revenue_month_read(month date default null) returns jsonb` (security invoker, FORBIDDEN without `finance.view`; migration `money_revenue_month_read`, re-created in `money_reads_scoped`; pgTAP 146): one IST month (any day of it; null = this month): `month`, `this_month`, `months` (every month that has a retainer cycle or a one-time line), `cycles` (the month's retainer cycles with client and project names), `projects` (the one-time lines sitting in the month), `advances` (received and returned in the month). It finds the month's cycles first and values only those. **Since v3.5 U5** (migration `v35_revenue_read_billing`, pgTAP 166) each cycle and one-time line also carries `billing_status` (`not_billed` / `billed`, the same value `app.month_snapshot_build` stores), so a closed month's page shows the status at close and now; nothing else changed.

**One client's month (v4.16, the calm Clients; migration `20261223175100_v416_client_month_revenue`, expand-only, a new function; pgTAP 226):** `revenue_client_month_read(client_id uuid) returns jsonb` (security invoker, FORBIDDEN without `finance.view`, NOT_FOUND for a client that does not exist): this IST month's lines of one client, in `revenue_month_read`'s shape (`month`, `this_month`, `cycles`, `projects`), so the app adds them up with the Revenue page's own code and the two always agree. Only that client's cycles are valued (`app.revenue_cycles` over their ids). Asked for on the Owner's tap on Show, never with a page.

**The retainer views are functions asked for everything (migration `money_reads_scoped`).** `app.item_values(p_cycle_ids uuid[])` and `app.revenue_cycles(p_cycle_ids uuid[])` hold the logic; `item_values_v` and `revenue_by_cycle_v` are `select … from app.item_values(null)` / `app.revenue_cycles(null)` with the same names and columns. A list of cycles values only those cycles' deliverables (the split is per cycle and a carried deliverable is followed from its origin cycle, so a whole cycle is always valued correctly alone); **null means every cycle, so a caller that has no cycle must pass an empty array, never null**. Both functions are **security invoker** (the tables' own `finance.view` policies apply) **and carry the `finance.view` gate themselves**; the views keep `security_invoker`. They are granted like every `app` function (authenticated and service_role, never anon). `revenue_month_read`, `project_billing_read` and `app.cycle_explicit_total` ask only for their own cycles. pgTAP 146 proves the scoped read equals the whole view for the same month, a carried deliverable included. All three names are in the money-lint list.

**v2.5 "Revenue every day" (migration `revenue_every_day`, pgTAP 148).**
- `project_billing_history(project_id, limit_count default 50) returns jsonb` (Q7; security invoker, FORBIDDEN without `finance.view`): the project's Billing history from the money tables' own `activity_log` rows (`project_billing`, its cycles' `cycle_billing`, its deliverables' `item_billing` **price changes only** (`value_set` / `value_cleared`; the bare "added" mark is not listed), its `project_advances`, and the `revenue_overrides` of the project or its cycles), newest first, at most 200: when, what (entity, action), who (the member's name), the old and new values, and the cycle or deliverable it was about. Never mixed into the project's Activity panel the Admin reads.
- `revenue_month_totals() returns jsonb` (R5; same gate): this IST month's `potential`, `achieved` (the Owner-adjusted figure), `remaining`, and the `not_priced` and `no_amount` counts, for the Owner's Today line; it equals the Revenue page's month (pgTAP 148). *Since v2.5's resume (1 Dec 2026, one truth):* the app no longer calls it; the Today line's figures are the Revenue page's own (`revenue_month_read` for this month summed by the page's `totalsOf`, so its On hold is the page's). The function stays (expand-only).
- `project_billing_read` gains `cycle.billing_status / billed_on / billing_note / achieved_calculated / override {adjusted_value, calculated_value, note, at}`, the same on a one-time `line` (with its `cycle_id`, through which it is marked Billed), and `items` (the cycle's plan deliverables with method and value); `revenue_month_read`'s cycles and projects gain `billing_status`, `billed_on`, `adjusted`. New keys only.
- The notification `deliverable_not_priced` (WORKFLOWS §9) is raised by `app.item_billing_mark_added` when the cycle's amount is more than ₹0; it carries the project id, and `item_id` / `cycle_id` in its payload, never an amount.

**v2.5 review (migration `revenue_every_day_review`, pgTAP 148 and 149).**
- `billing_mark_unbilled(cycle_ids uuid[], billed_on date) returns integer` (`finance.edit`, security definer, audited): the Revenue page's **"Mark all N billed"**. Billed on the day (null = today IST, never in the future) for the cycles given that are **not billed yet**; a cycle billed already (on another screen since the page was drawn) keeps its day, its note and its history (`insert … on conflict do update … where billing_status <> 'billed'`, so two at once are safe). Answers how many it changed; a "billed" audit row only for those. Same checks as `billing_mark` except the cap: the caller's org, **at most 2,000 ids in one call** (migration `billing_mark_unbilled_one_call`: the screen sends the whole list at once, so it is one transaction, all marked or none), VALIDATION for nothing to mark, NOT_FOUND (the whole call) when an id is not the caller's. Which lines are offered is the screen's (WORKFLOWS §6). In the money-lint list.
- `project_billing_history` re-created, same signature, grants, rows and order: the project's own ids are listed first (its cycles, deliverables, advances, and the adjustments of the project or its cycles), then the five tables' rows are found **branch by branch** (`UNION ALL`, each `entity = … and entity_id = any (ids)`, each its newest `limit` only), so `activity_log_entity_idx (entity, entity_id, at desc)` serves every branch; then newest first (`at desc, id desc`), clamped to 1..200. (The v2.5 OR'ed filter read every money row of the organisation: EXPLAIN on volume, ~580–650 ms and ~59k buffers → ~20 ms and ~900 buffers.) pgTAP 148 compares it row for row with the v2.5 body.
- `project_billing_read` re-created, same signature, grants and output keys: a retainer cycle's deliverables are valued **once** (one materialised CTE over `app.item_values(array[cycle_id])` feeds both `items` and `added`; the cycle's figures still come from `app.revenue_cycles`). pgTAP 148 compares its JSON with the v2.5 body's for a retainer cycle, no cycle, and a one-time project.

**Not money, but beside it:** `item_mark_done_and_complete(item_id) returns project_state` (migration `item_mark_done_and_complete`, pgTAP 147; §5's transitions): for a **one-time** project's last open deliverable, `item_mark_done` and `project_complete` in one transaction (`items.tick` and `projects.complete`; the Owner or the client's Admin). Each keeps its own checks, history entry and notifications; if the project cannot be completed nothing is marked; a deliverable that is not open is refused. It reads and shows no amount; completing is what makes the lump sum count (WORKFLOWS §6).

**The Billing section's read:** `project_billing_read(project_id, cycle_id default null) returns jsonb` (security invoker, FORBIDDEN without `finance.view`; migration `money_billing_read`, pgTAP 145): category and amount, a retainer cycle's figures and its added deliverables, or a one-time project's line and advances, in one trip.

**Functions (all `finance.edit`, security definer, audited; refusals carry no amount):**
```
billing_set_project(project_id, amount numeric, set_amount boolean, category billing_category)
billing_set_cycle_amount(cycle_id, amount numeric)                -- null = back to "No amount set"
item_value_set(item_id, value numeric)                            -- null = back to the split / not priced
advance_record(project_id, amount, received_on date, note) -> uuid
advance_return(advance_id, returned_on date, note)
billing_mark(cycle_ids uuid[], billed boolean, billed_on date, note)
billing_mark_unbilled(cycle_ids uuid[], billed_on date) -> integer    -- v2.5 review: only the not-billed ones
revenue_override_set(scope, ref_id, adjusted_value, note) -> uuid
revenue_override_clear(scope, ref_id, note)
```

**Views (security invoker, select granted to `authenticated`; a non-Owner reads zero rows because the tables under them are Owner-only):**
```
item_values_v              one row per retainer deliverable valued in its ORIGIN cycle: kind (plan | added),
                           value, method (explicit | split | added | not_priced | no_amount), in_potential,
                           achieved, closed_not_achieved; month = the IST month the origin cycle starts in
revenue_by_cycle_v         one row per retainer cycle: month, amount, potential, calculated and headline
                           achieved (override), closed_not_achieved, added total, not-priced count, billing status
revenue_project_lines_v    one row per one-time project: its month (delivery month; the current month while
                           overdue; the completion month; the cancellation month), amount (null before
                           priced_from), potential, achieved, was_due, ready_to_complete, held, advances
revenue_advances_v         advances received and returned, each in its own IST month
revenue_by_client_month_v  the two above summed by org, client, month and billing category
```

### 7a. Expense claims (a member's own money; ADR-0007 amendment 2026-09-27, task 3b.3)
Not business money and not in `modules/revenue`: a member's own reimbursement claims, read and written only through `modules/expenses` (lint: the relation name appears nowhere else in `src/`).
```
expense_claims       id, member_id → members, expense_date date (IST), amount numeric(12,2) (> 0, INR),
                     category_id → list_items (list_key 'expense_category'), note (required, ≤ 500),
                     receipt_file_id null → files (unique: one upload, one claim), state ('submitted'|
                     'approved'|'rejected'|'withdrawn'|'paid'), decided_by null, decided_at null,
                     decision_reason null (the reject reason, shown to the member), paid_on date null,
                     paid_by null, paid_at null, created_at, updated_at
                     -- 3b.3 (PRODUCT §4.18, kickoff 3b decisions 21-27). checks: decided_* set exactly
                     -- when approved | rejected | paid; decision_reason exactly when rejected; paid_*
                     -- exactly when paid. RLS: SELECT own rows, or every row for expenses.decide (the
                     -- Owner); **an Admin reads no one else's row, not even their team's** (pgTAP per
                     -- role). No API writes at all (functions only), protect_columns on every column,
                     -- audited (the claimant and the Owner read the entries: activity_log policy
                     -- activity_log_select_expenses_self + activity.view_all). Never in a Realtime
                     -- publication, search or an export. Admins and Staff claim (attendance.self);
                     -- freelancers never (phase 4 adds engagement = permanent to the check).
```
Functions (3b.3, `public`, security definer, `search_path = ''`, audited through `app.audit_override`; the WORKFLOWS §9 recipient is named in each comment, delivery is 5.1's, **an amount never appears in a notification's text**):
```
expense_claim_submit(expense_date, amount, category_id, note, receipt_file_id default null) -> uuid
                                attendance.self. The claim window (app.expense_window_start: the 1st of
                                this IST month, or of last month through the 5th; never a future date),
                                an active expense_category, > 0 with at most two decimals, the note
                                required; a receipt required when amount > org_settings.expense_receipt_above;
                                a receipt is a ready, unarchived PNG / JPEG / WebP original the caller
                                uploaded less than 6 days ago and attached nowhere else. Audit: submitted.
expense_claim_withdraw(claim_id)    the claimant, while submitted -> withdrawn. Audit: withdrawn.
expense_claim_decide(claim_id, decision 'approve'|'reject', reason)
                                expenses.decide, submitted only; reject needs the reason. Audit:
                                approved | rejected.
expense_claim_mark_paid(claim_id, paid_on default today IST)
                                expenses.decide, approved only -> paid; paid_on not in the future and not
                                before the expense. Audit: paid.
app.expense_claim_words(claim_id) -> text
                                what the alerts of submit, decide and mark_paid say (owner 24 Dec 2026): the
                                kind, what it was for, the date; an amount typed into the words is left out.
                                service_role only; migration claim_alerts_say_what_for.
app.file_visible(file)          re-created (same signature): also true for a receipt when the caller holds
                                expenses.decide (the claimant is its uploader already).
```

### 7b. Month summary (task 3b.4)
No table: the summary is computed live from the attendance and extra-work tables (PRODUCT §4.18, kickoff 3b decisions 18–20, 31).
```
month_summary(month date, member_id uuid default null)
                                attendance.view_all (the Owner). One row (id = the member, full_name,
                                role, status, then the figures) per member who marks attendance
                                (a role holding attendance.self), joined by the month's last day and not
                                deactivated before its first, or the one member asked for, over the IST
                                month containing `month`: working_days (days of the month that are
                                working days by app.is_working_day), days_worked (decided Present on a
                                working day + ½ per decided half day), present_days, leave_days, half_days
                                (a half day that is not comp leave), absent_days, comp_leave_days (a
                                comp_leave day, + ½ for a half day that used a comp credit; the Owner's
                                comp leave uses a credit too since the 3c review, so comp_leave_days and
                                credits_used agree), additional_leave (leave_days + ½ × half_days + absent_days;
                                comp leave never counts), days_off_worked (decided Present on a day off,
                                its own line), pending_days (days waiting for the Owner: pending_review),
                                overtime_notes, overtime_granted (notes of the month whose decision is
                                granted), credits_granted / credits_used / credits_expired (days of the
                                month's unrevoked comp credits: granted, used, and what was left when
                                the month ended). "Decided" is state approved | corrected: attendance is
                                the Owner's decision (invariant 7), so a day still waiting shows as
                                pending, never as worked. The 2.x gate days count like any other (their
                                final_status is the same; decision 31). No money: the Owner's
                                approved-unpaid expenses come from modules/expenses beside it.
```

## 8. Google Drive archive (Owner-managed, core module `drive`)
```
drive_account        org_id pk → organizations, google_email, google_sub (the Google account id),
                     refresh_token_encrypted null, access_token_encrypted null, token_expires_at null,
                     scopes text[], root_folder_id null (MaxOff's top folder in that Drive),
                     state ('connected'|'needs_reconnect'|'disconnected'), last_error null (≤ 500),
                     connected_by → members, connected_at, quota_total_bytes null, quota_used_bytes null,
                     quota_checked_at null, quota_alert_level smallint (0, 80 or 90: the highest space
                     alert already sent), updated_at,
                     quota_claimed_at null (v4.5 H1, migration 20261210161655: when a start last
                     claimed the 5-minute quota refresh; quota_checked_at moves only with a reading),
                     oauth_app default 'main' (v5.5, ADR-0020: the Google app that issued the
                     connection, 'main' or 'personal'; a name's shape is checked, not a list),
                     grant_ends_at null (v5.5: when Google ends the access by itself, if it said so)
                     -- connected ⇒ a refresh token; disconnected ⇒ no token at all
drive_folders        id, org_id, account_sub (the Google account the folder lives in),
                     kind ('root'|'clients'|'internal'|'client'|'month'|'task'), client_id null → clients,
                     task_id null → tasks, month null ('YYYY-MM'), parent_id null → drive_folders,
                     drive_folder_id, name, created_at,
                     -- a task folder's name is "DD - <task title>" (owner, 10 Dec 2026): the IST day
                     -- (core/time todayIST) it was first made, under the month folder 'YYYY-MM';
                     -- the 120-character cap covers the whole name; made once, never renamed
                     shared_at null (v4.5, migration 20261210122506: when a task folder was shared
                     "anyone with the link can view", allowFileDiscovery false; owner 10 Dec 2026)
                     -- unique (org_id, account_sub, kind, client_id, month, task_id) NULLS NOT DISTINCT
drive_jobs           later (v4.5+): id, subject, kind ('copy_link'|'upload_file'|'recheck_link'|
                     'delete_local'), state ('queued'|'running'|'done'|'failed'|'blocked'),
                     attempts, next_attempt_at, last_error, created_at, finished_at
```
- **As built (v4.0 D1, migration `drive_connect`, pgTAP 178).** Tokens are AES-GCM encrypted by the Worker with a server-side key and never sent to the browser. **Neither table is readable by an API role** (RLS on, no policy, privileges revoked from anon and authenticated): the Owner reads the safe columns through `drive_status()` (`drive.manage`; state, address, connected_at, root folder, quota, last error; never a token); the Worker (service_role) reads the tokens.
- **`drive_account` has no audit trigger** (token columns must never reach `activity_log`). The functions write their own history rows (entity `drive_account`, entity_id = org_id) with the address and state only: `connected`, `reconnected`, `account_switched`, `disconnected`, `needs_reconnect` (with the error), `space_low` (with the level and bytes). Storing a refreshed access token and the plain daily quota reading are not history.
- Functions: `drive_status()`, `drive_connect_complete(email, sub, refresh_enc, access_enc, expires_at, scopes, root_folder_id)` and `drive_disconnect()` for `drive.manage`; service_role only: `drive_mark_needs_reconnect(org, error)`, `drive_store_access_token(org, access_enc, expires_at)`, `drive_record_quota(org, total, used)` (returns the alert sent: 0, 80 or 90), `drive_folder_put(...)` (insert or return the cached row), `drive_folder_find(...)` and `drive_folder_rename(org, id, name)` (owner Q3: a renamed client's folder takes the new name; the key never changes).
- Since migration `drive_connection_guard` (v4.0 review): the Worker calls the guarded overloads `drive_store_access_token(org, read_refresh_enc, access_enc, expires_at)`, `drive_mark_needs_reconnect(org, read_refresh_enc, error)` and `drive_record_quota(org, read_refresh_enc, total, used)`, which do nothing when `refresh_token_encrypted` is no longer the one it read (a reconnect or switch happened in between); the unguarded signatures stay, unused. `drive_folder_replace(org, id, drive_folder_id)` re-points a cached key whose Drive folder is gone (trashed or deleted); the connect checks the root this way.
- **Two Google apps (v5.5, migration `drive_two_google_apps`, pgTAP 211, ADR-0020).** A connection can be renewed only by the app that issued it, so `oauth_app` says which one that was; it stays after a disconnect. `drive_connect_complete` has a second signature with `(…, oauth_app, grant_ends_at)`: it refuses (`INVALID_STATE`) to move an account connected through another app back to `main`, and its history row also holds the app and the permissions. The first signature stays for a Worker from before v5.5, which only knows the main app: what it stores is always `main`. `drive_status()` also returns `oauth_app` and `grant_ends_at`.
- Folder rules (owner Q1–Q4, 18 Nov): folders are made on first use; a task's folder sits under the month it was first made in and stays there; a client folder whose cached name differs from the client's name is renamed in Drive when MaxOff next uses it; a task with no client goes under `Internal`.
- **An account switch** (a different `google_sub`; only by "Use another account" or by Connect after a disconnect, never by a Reconnect) starts quota, `quota_alert_level` and the root folder again; disconnecting clears the tokens and keeps the address, quota and folder cache.
- **The folder cache** is keyed by what a folder is for (client id, month, task id), never by a name, and by `account_sub`, so a renamed client keeps its folder and switching accounts never reuses (or deletes) another account's folders.
- `drive_jobs` was planned as one retry queue and never built: an upload's own row (§8a, §8b) and a pasted link's own row and items (§8c) are their retry state.
- **`drive_folder_claims` (v4.5 walk, migration `20261210092359_upload_walk_fixes`, pgTAP 182): one maker per Drive folder.** Columns `org_id`, `account_sub`, `claim_key` (what the folder is for: `task:<kind>:<client>:<month>:<task>` for the task tree, `sub:<parent drive id>:<top>/<path>` for an uploader's folders, `root:<replaced id|new>` for the top folder), `state` ('making'|'made'), `drive_folder_id` null, `claimed_at`, `made_at`; primary key (`account_sub`, `claim_key`). RLS on, no policy, no grant: service_role only. `drive_folder_claim(org, account_sub, key, now)` answers `yours` (make it), `made` + `drive_folder_id` (reuse it) or `wait` (another run is making it; a `making` claim older than 60 s is taken over); another organisation's key is FORBIDDEN. `drive_folder_claim_done(org, account_sub, key, drive_folder_id, now)` records it and answers the id kept (the first one made wins). The Worker waits for a `wait` up to 15 s (then "try again soon") and shares one claim per key inside a Worker. Every folder MaxOff makes goes through it: the v4.0 task tree, the upload link's folders and connect's top folder.

### 8a. The upload link (v4.5)

> **v4.5, built; the CORS gate (the plan's E0) covers the upload unit only** (advisor, 25 Nov 2026). Migrations `upload_links` and `upload_links_public`, pgTAP 182. Drafted 19 Nov 2026 from the approved sample (`docs/design/v45-upload-link-sample.html`, Q1–Q13), the security review plan (`docs/handoff/v45-security-review-plan.md`, cited as "plan A1" and so on) and ADR-0010's amendment of 2026-11-19. Expand-only: six new tables, new functions, two re-created task functions (same signatures), new notification kinds; nothing renamed or dropped.

A link lets anyone who holds it send files for **one task** straight into that task's Drive folder, with no login (WORKFLOWS §5B). The bytes go from the uploader's browser to a Google resumable session the Worker opened; MaxOff stores only what it needs to know who sent what, to check it arrived whole, and to stop the link.

```
upload_links         v4.5. id, org_id, task_id → tasks, token_hash bytea (sha256 of the
                     token; unique), token_salt bytea (16 random bytes), key_version smallint (which
                     UPLOAD_LINK_KEY derived it; 1 at first), created_by → members, created_at,
                     renewed_from_id null → upload_links (unique: the link this one replaced),
                     stopped_at null, stopped_by null → members, stop_reason null ('stopped' |
                     'files_received' | 'task_done' | 'task_cancelled' | 'renewed'),
                     files_received_at null, files_received_by null → members,
                     paused_until null, pause_step smallint (0 | 1 | 2; Google's daily limit, §5B.6),
                     paused_day date null (the IST day pause_step counts in), updated_at
                     -- one active link per task: unique (task_id) where stopped_at is null
                     -- checks: stopped_at and stop_reason together; files_received_at and
                     -- files_received_by exactly when stop_reason = 'files_received'; pause_step 0
                     -- whenever paused_until is null
                     -- the token itself is never stored: token = base64url(HMAC-SHA256(UPLOAD_LINK_KEY,
                     -- id ‖ token_salt)), 43 characters (plan A1–A3); the Worker derives it for Copy link
upload_uploaders     v4.5. id, org_id, link_id → upload_links, task_id → tasks (the link's
                     task, copied for scope), name (1–60 after cleaning: NFC, trimmed, control,
                     zero-width and bidi characters removed; plan B2), name_key (the folded form:
                     lower case, accents and repeated spaces removed; used for matching only),
                     on_task boolean (the name matched an active assignee when the uploader started),
                     matched_member_id null → members, folder_name (the uploader's Drive folder:
                     the name, or "Sam (2)" when another uploader on this task already has it),
                     device_key_hash bytea null (sha256 of the browser's 32-byte device key),
                     ip inet null, user_agent null (≤ 300), device_label null (≤ 60, "phone · Android",
                     made from the user agent), said_done_at null (the latest "I'm done"),
                     first_file_at null, last_activity_at, network_erased_at null, created_at,
                     declared_files null (0–100,000) and declared_at null (walk fix F2, migration
                     20261210092359: the files the device is sending in all, at its last declare),
                     hidden_skipped null (0–100,000; walk fix R3: hidden or system files the page left
                     out of its folders, a count only, never names)
                     -- unique (link_id, device_key_hash) where device_key_hash is not null;
                     -- unique (task_id, folder_name)
                     -- no phone, email or location, ever (Q3, owner 19 Nov; plan I2)
upload_files         v4.5. id, org_id, uploader_id → upload_uploaders, link_id →
                     upload_links, task_id → tasks, name (the cleaned file name, ≤ 255; `/` and `\`
                     removed), relative_path ('' on a phone; on a laptop the folders under the
                     uploader's folder, '/'-joined, depth ≤ 12, each part ≤ 120), size_bytes bigint
                     (declared by the browser, ≥ 0), mime_hint null (the browser's claim, ≤ 100; Drive
                     decides), state ('held' | 'uploading' | 'done' | 'failed' | 'missing_in_drive'),
                     failed_reason null ('damaged' | 'size_mismatch' | 'wrong_folder' | 'gave_up' |
                     'unreadable'), account_sub (the Google account the file goes to), drive_parent_id
                     null, drive_file_id null (unique), session_uri_encrypted null (AES-GCM, like the
                     Drive tokens), session_opened_at null, bytes_at_google bigint (0; the last offset
                     Google reported), bytes_reported bigint (0; the browser's last report),
                     last_moved_at null (the last time bytes moved), md5_page null (32 hex, the page's
                     own hash), md5_drive null (32 hex, Drive's md5Checksum), check_kind null ('md5' |
                     'size_only'), done_at null, after_stop boolean (false), drive_checked_at null
                     (the last Drive metadata read of a received file), missing_seen_at null (when
                     that read found the file gone from Drive or in its bin), ip inet null,
                     user_agent null (≤ 300), created_at, updated_at
                     -- checks: done ⇒ drive_file_id, done_at and check_kind; missing_in_drive ⇒
                     -- drive_file_id, done_at and missing_seen_at (only a received file goes missing);
                     -- failed ⇒ failed_reason; held ⇒ no session; session_uri_encrypted is null once
                     -- done, failed for good or missing_in_drive
                     -- missing_in_drive ("Removed in Drive") is set by the service role only, never
                     -- by a member: MaxOff has no Remove and never deletes a file (Q7, owner 19 Nov)
                     -- "already sent": a done row of the same uploader with the same relative_path,
                     -- name and size_bytes (plan B4; never another uploader's)
                     -- the risky-type chip ("Check before opening", Q13) is worked out from the name
                     -- when shown; not stored
upload_folders       v4.5. id, org_id, uploader_id → upload_uploaders, account_sub,
                     relative_path ('' = the uploader's own folder), drive_folder_id, created_at
                     -- unique (uploader_id, account_sub, relative_path); at most 2,000 per uploader
                     -- (plan C11). Sits under drive_folders' task folder (§8), keyed by what it is for,
                     -- like drive_folders; an account switch never reuses another account's rows
upload_alerts        v4.5. id, org_id, link_id → upload_links, uploader_id null,
                     file_id null, kind ('not_on_task' | 'not_on_task_summary' | 'names_capped' |
                     'stuck' | 'looks_finished' | 'space_held' | 'daily_limit'), answers text (what the
                     send answers: the stall's start instant, the quiet period's start, the IST day),
                     recipient_id null → members, sent_at
                     -- unique (link_id, kind, uploader_id, answers, recipient_id) NULLS NOT DISTINCT:
                     -- each signal goes once (plan C10), as client_work_alerts does
upload_rate_hits     v4.5. bucket ('bad_link' | 'open'), key_hash bytea (HMAC of the IP
                     with a server key; never the IP), window_start timestamptz, hits int,
                     blocked_until null; pk (bucket, key_hash, window_start)
                     -- plan C1–C2 beside the Cloudflare rate-limit binding; bookkeeping, not history:
                     -- rows older than a day are removed by upload_housekeeping (as cron_history_trim)
```

- **Who reads and writes (v4.5).** RLS is on for every table above, in the migration that creates it, with **no policy and every API privilege revoked from `anon` and `authenticated`** (the v4.0 pattern: hashes, salts, session addresses and IPs sit in these rows). Members read through security-definer functions; the Worker reads and writes as `service_role` through the functions below. pgTAP per table and role: the Owner, the task's Admin, a coordinator, another Admin, a Crew assignee, Crew not on the task, a freelancer's id, anon, another organisation: every one is refused a direct `select`, `insert`, `update` and `delete`.
- **"The task's Admin" (Q1; owner 19 Nov: three people)** is `app.upload_manager(task_id)` (internal): the Owner, and the task's Admins: **its creator** while holding `tasks.create`, **its approving Admin** while holding `tasks.approve_admin`, and **the Admin who coordinates the freelancer who is the task's primary owner** (the current `member_coordinators` row, `app.coordinator_of`, ADR-0013, while that coordinator is an active Admin). Each counts only while the condition holds (scope is live). A Crew coordinator, the coordinator of a freelancer who is only an assignee, a Crew assignee, the primary owner as such and an Admin who only sees the task through a client label are not. This is wider than `app.task_manager` (who may edit the task) by the coordinating Admin only. **Since v5.5 (§8b.2) an Admin on the task and an Admin who coordinates any freelancer on it are too.**
- **Member reads (`uploads.manage`, PERMISSIONS §1; NOT_FOUND when the caller cannot see the task, FORBIDDEN when they see it but are not `app.upload_manager`, UNAUTHENTICATED for a non-member, no EXECUTE for anon):**
  - `upload_card(task_id)` → the link's state (none / active / looks finished / stopped, with stop_reason, who and when), its age in days, the masked link and the Drive state, and one row per uploader (name, on_task, files done / uploading / held / failed / removed in Drive, bytes done and total, last activity, said_done_at, stuck_since, looks_finished). No token, hash, salt, IP, user agent or session address.
  - `upload_uploader_files(uploader_id)` → that uploader's sheet: each file's name, relative_path, size, state (a `missing_in_drive` file shows "Removed in Drive"), bytes, done_at, check_kind, after_stop, drive_file_id, missing_seen_at; the uploader's device_label and first_file_at. Opening the sheet never waits on Google: the Drive check below runs after it is on screen. **`ip` and `user_agent` only for `uploads.network` (the Owner, Q12).**
  - `upload_link_secret(link_id, copy boolean)` → (link_id, token_salt, key_version) to the server action, which derives the token with `UPLOAD_LINK_KEY` (plan A3). Only for an active link. `copy = true` writes the history row `upload_links` / `copied` (who copied it); showing the masked link on the card writes nothing.
- **Member transitions (ADR-0006: permission + scope + state + change + `activity_log` + notifications in one transaction; `uploads.manage` and `app.upload_manager`, errors as above):**
  - `upload_link_create(task_id)` → link id. The task is `todo`, `in_progress` or `changes_requested`, not archived, has no active link, and the Drive is connected or needs reconnecting (not `disconnected`, never connected: INVALID_STATE). History `upload_links` / `created`.
  - `upload_link_stop(link_id)` → stop_reason `stopped`. History `upload_links` / `stopped`. Files already uploading may finish (`after_stop`).
  - `upload_link_renew(task_id)` → new link id ("Make a new link", Q9): stops the active link if there is one (stop_reason `renewed`) and makes a new one with `renewed_from_id`, in the same task states as create. History `upload_links` / `renewed` (meta: from, to).
  - `upload_files_received(link_id, mark_done boolean, late_reason text)` → `'marked_done' | 'primary_told'`. Stops the link (stop_reason `files_received`, files_received_at/by), then: when `mark_done` and the caller may mark Done themselves (the current coordinator of a freelancer primary owner, as `task_submit_done` already allows), it calls the existing Done logic unchanged (`task_submit_done(task_id, null, late_reason, on_behalf_of)`: `late_reason` is required past `due_at` as today); otherwise it notifies the primary owner (`upload_files_received`; a freelancer's goes to their coordinator, ADR-0013). Invariants 5 and 6 unchanged. History `upload_links` / `files_received` (meta: files, bytes, uploaders, path taken). The sheet asks for the late reason past `due_at` (advisor, 19 Nov). The caller who is the task's primary owner may take the Done path too (advisor 25 Nov). The notification names the senders only to someone who sees the upload link (the Owner, or `app.upload_recipients`); anyone else reads how many files came (v7.5), "by link" since v5.5.
  - `upload_uploader_erase_network(uploader_id)` (`uploads.network`, the Owner, plan I4): nulls that uploader's and their files' ip, user_agent, device_label and device_key_hash now; sets network_erased_at. History `upload_uploaders` / `network_erased` (who; no values). Erased for good: `upload_file_start_v2` writes no network detail for that uploader afterwards.
- **The public API's functions (service_role only; `anon` and `authenticated` have no EXECUTE; called by the Worker after its own checks of the token, the body size and the rate limits; plan H2).** Every one finds the link by `token_hash` and the uploader by `device_key_hash`, never by an id the browser sends (plan A4, M7). **Alive** = not stopped, and the task `todo`, `in_progress` or `changes_requested` and not archived (plan A5); checked inside each function. There is no switch that pauses every link (C12 dropped, owner 19 Nov): a link is stopped one task at a time.
  - `upload_resolve(token_hash, device_key_hash)` → for an alive link: the studio's name, the task's title (Q5: nothing else), whether new files may start now (Drive state, `paused_until`), and, when the device key matches an uploader, that uploader's name and their own files (name, relative_path, size, state) for "Welcome back" (Q4); a file removed in Drive shows to the uploader as `done` (`missing_in_drive` is for the studio only, advisor 25 Nov). **Anything else** (unknown, stopped, Done, cancelled, malformed) → null, one answer (plan A6). The exact key set is pinned by pgTAP (plan A7).
  - `upload_register(token_hash, device_key_hash, name, ip, user_agent)` → uploader id. Cleans and checks the name (VALIDATION), matches it to the task's active assignees (on_task, matched_member_id; the rule, advisor 19 Nov: a case- and accent-insensitive match of the full or first name of an active assignee, freelancers included), picks the folder name, answers `{refused: 'rate_limited'}` for the 21st new uploader on the link in an IST day (plan C3; an answer, not an error, so the notice commits) and tells the task's Admins once (`names_capped`). An uploader not on the task tells the task's Admins once per name per link, at most 5 a day per link, then one summary (plan C10). History `upload_uploaders` / `started` (name, on_task; no IP). Returns `{uploader_id}` only (S4). The link is checked alive again under its lock (S1).
  - `upload_file_start(token_hash, device_key_hash, name, relative_path, size_bytes, mime_hint, ip, user_agent)` → `('already_sent') | ('held', file_id) | ('start', file_id, folder steps) | ('wait', seconds)`. Checks the link is alive and Drive can take files; cleans the name and path (VALIDATION); "already sent" against this uploader's own done files; at most 12 files uploading per uploader (plan C4; owner, 10 Dec 2026, was 6) and 3,000 new files an hour, 10,000 a day per link (C5; owner 10 Dec 2026, was 600 / 5,000): `wait`; `paused_until` in the future: `wait`; the space guard (Q11, plan C8): a file larger than free space rounded down to a 10 GB step (S7, advisor 25 Nov) − 10 GB − the bytes still to come on open sessions (files on live links that moved in the last 15 minutes; a stalled file or one on a stopped link never holds anyone's start) becomes `held`; a declared size over 5 TB is VALIDATION (no session) and the Owner is told once per link per IST day (`space_held`). A held file asked for again starts when it fits.
  - **Security review pass 2 (migration `20261125203748`, advisor 25 Nov 2026):**
    - `upload_file_start_v2` also counts, against the free space, what Google took since the quota was read: files received since the reading, and what files opened since already hold. Parallel starts within the reading's five minutes can't overshoot.
    - `upload_quota_stale(token_hash, max_age)` returns the organisation of an alive link whose connected Drive's reading is older than `max_age` (at least 1 minute), else null. The Worker reads Google's quota again (`drive_record_quota`) before the start.
    - `upload_files.google_checked_at` (nullable) with `upload_done_check_claim(file_id, now)`: `done` asks Google about a file at most once per 5 s.
    - `upload_rate_hits.bucket` also takes `call`: every public call per network, 6,000 a minute (owner, 10 Dec 2026, "speed can't be compromised"; was 1,200), then a wait to the next minute.
    - Housekeeping's "failed for good" (`gave_up`) writes one `upload_files` / `failed` history row per file (G1).
    - All are service_role only.
  - `upload_file_start_v2(…the same…, space_step, space_reserve)` (v4.5, migration `20261125191730`; advisor 25 Nov 2026): the same function with the space guard's step and reserve as parameters, no defaults (no ambiguous overload). Null means the decided value; a step is at least 1 GB and a reserve at least 0. service_role only. `upload_file_start` is now a thin wrapper that calls it with the decided 10 GB / 10 GB, so the rule lives once. The Worker calls `_v2` with `UPLOAD_SPACE_STEP_BYTES` / `UPLOAD_SPACE_RESERVE_BYTES` when set, **staging's test override only** (`wrangler.jsonc`: a 1 GB step, no reserve, because its free 15 GB test Gmail can never take a file under 10 GB / 10 GB), else the decided values (`modules/uploads/domain/space.ts`). Production never sets them.
  - `upload_folder_put(uploader_id, account_sub, relative_path, drive_folder_id)` (insert or return the row, as `drive_folder_put`).
  - `upload_session_set(file_id, account_sub, drive_parent_id, session_uri_encrypted)` → the file is `uploading`. The Worker opened the Google session with the file's fixed name, parent, declared size and a description linking to the task (plan E2); the browser gets only the session address.
  - `upload_progress(token_hash, device_key_hash, file_id, bytes)` (at most one per file per 5 s, plan C6) and `upload_file_failed(token_hash, device_key_hash, file_id, reason)`: the uploader's own uploading files only. A failed file may be retried: `upload_file_start` with the same file finds it and goes back to `uploading` on the same session while it lasts.
  - `upload_file_done(file_id, drive_file_id, size, md5_drive, parent_id, md5_page)` (INVALID_STATE for a file with no recorded parent, i.e. no session): called by the Worker **after it asked Google itself** (plan F1). Size ≠ declared or parent ≠ expected: `failed` (`size_mismatch` / `wrong_folder`). An MD5 from the page that differs from Drive's: `failed` (`damaged`). Otherwise `done`, check_kind `md5` or `size_only` (the page sent none, plan F2), session address cleared, **after_stop = the link had stopped before this moment** (Q8). Idempotent on a retry. Allowed for a stopped link, but only for a file already `uploading` (a file on its way may finish). History `upload_files` / `received` (name, path, size, check, Drive id, after_stop).
  - `upload_declare(token_hash, device_key_hash, pending)` (owner walk, 10 Dec 2026; migration `20261210092359`; service_role only): the page says how many of the device's files have not reached the server yet (0–100,000, VALIDATION otherwise; NOT_FOUND for a dead link or an unknown device). `declared_files` = the uploader's files the server knows plus `pending`; `said_done_at` cleared (sending again, F3). Called before every Upload, Send more and Retry. `upload_card` returns `declared_files` per uploader, and an uploader is not "looks finished" while fewer files than declared have reached the server (F2: the card reads "40 of 757 done · 713 still to send"). Its 4th argument `hidden_skipped` (default 0) is the page's count of hidden or system files it left out (R3). The card also returns `hidden_skipped` and `files_not_finished` (N2: a file with a session whose bytes stopped 15 minutes ago is not finished, no longer "uploading"). The "not on this task" notice (plan C10) is sent by `upload_file_start_v2` on the uploader's first file, no longer by `upload_register` (F4).
  - `upload_said_done(token_hash, device_key_hash)`: said_done_at = now; tells the task's Admins (`upload_said_done`). History `upload_uploaders` / `said_done`. Allowed again later ("Send more files", then I'm done again), but only when a file was received since the uploader's last "I'm done" and at most once per uploader per 10 minutes; otherwise nothing is written and nobody is told (advisor review). The link is locked before the uploader, as in register.
  - **Reviews 1–3 of the upload link (migration `20261210122506_upload_review_fixes`, pgTAP 182; every function service_role only):**
    - `upload_file_start_v2` (re-created, same signature): a second start of the same file while the first is still opening its session (row `uploading`, no session, updated in the last 60 s) answers wait `busy` 3 s, and "already sent" is checked again after the row lock (R1). Plan C4 counts only files whose session moved bytes in the last 15 minutes, or a sessionless row touched in the last 10, and allows 12 (S8). **And at most 120 files on their way per link** (v7.5, migration `20261222143600_v75_upload_limits`, pgTAP `201`; moved or started in the last 15 minutes, whoever sends them): the next one answers wait `busy` 30 s, never a refusal.
    - `upload_session_put(file_id, device_key_hash, sealed_session, account_sub, replace default false)`: the first session stored for a file wins; a second device's start gets the kept session back (and resumes it). `replace` true (the page says Google lost the session, S12/B6) stores the new one.
    - `upload_token_known(token_hash)`: whether any link ever had this token (a dead link's calls are not counted as bad links; only an unknown token is).
    - `upload_rate_gate(token_hash, now, open)` → jsonb `{bad_link, call, open}`: the three per-network gates in one call (R6). `upload_quota_claim(token_hash, max_age)`: the stale-quota check that also stamps the claim, so one start per five minutes re-reads Google's quota. Re-created by `20261210161655_upload_quota_claim_column` (owner re-check walk, H1): it stamps `quota_claimed_at`, never `quota_checked_at`, which only `drive_record_quota` sets, so a refresh that fails never drops the files received since the last real reading from the space guard's "taken since".
    - `upload_already_sent_file(token_hash, device_key_hash, name, relative_path, size)` → `(file_id, drive_file_id, org_id)` (migration `20261210161655`, owner re-check walk, 10 Dec 2026; service_role only): the done file `upload_file_start_v2` would answer "already sent" for (same link, same device, same cleaned folder path and name, same size). The Worker asks Google whether that copy still exists; when it is binned or deleted it records it (`missing_in_drive`, as the Drive check does) and starts again, so the file is sent anew instead of being skipped. When Google can't be asked, the page waits 30 s.
    - `drive_folder_mark_shared(org, id)`: sets `shared_at` on a **task** folder (VALIDATION for another kind).
    - `drive_folder_claim` / `drive_folder_claim_done` re-created to use the database's own `now()` (the `now` argument is kept, unused; R8), and `drive_folder_claim_release(org, account_sub, key)` frees a `making` claim at once when making the folder failed.
    - **R3, a folder binned or deleted in Drive** (advisor 10 Dec 2026: files opened into a binned folder are emptied after 30 days). Before a session opens, the Worker asks Google about the folder the file goes into, at most once every 10 minutes per Worker; when it is gone (404 or in the bin, which reaches everything under it) the cached chain is walked from MaxOff's folder down and every folder from the first one gone is made again (claims keyed `replace:<old Drive id>`). `drive_folder_replace` (re-created) also clears `shared_at`, so a task folder made again is shared again; `upload_folder_replace(uploader_id, account_sub, relative_path, drive_folder_id)` (new, service_role only) re-points an uploader's cached folder (NOT_FOUND when nothing is cached there). A folder Drive refuses to make inside a deleted one (404) triggers the same repair of what is cached above it.
    - `upload_signals` (re-created): an uploader is not "looks finished" while fewer files than they declared have reached the server, and "stuck" counts against the declared total (S10). `upload_uploader_erase_network` (re-created) keeps `device_key_hash` while the link still works, so the uploader's page still knows them (S3). `upload_watch_due` (re-created): a session silent over an hour is asked every 30 minutes, others every 2; at most 100 a run (R7).
  - Job functions: `upload_watch_due(now)` (open sessions whose browser has been silent ≥ 2 min), `upload_record_offset(file_id, bytes, at)`, `upload_daily_limit_hit(link_id, at)` (§5B.6; each pause is a history row `upload_links` / `paused`) and `public.upload_signals (service role only; the Worker calls it over the API)(now)` (stuck and looks finished, WORKFLOWS §5B.4); `app.upload_housekeeping(now)` (pg_cron: the 90-day erasure, the 8-day stale sessions, a hand-in's as well since v7.5 (§8b), and the counters; one summary history row per organisation it changed, entity `upload_housekeeping`, action `ran`, counts only).
  - The Drive check ("Removed in Drive", below): `upload_drive_check_claim(uploader_id, file_ids, now)` (the files on the sheet the caller has open, after the server action passed `upload_uploader_files`' permission and scope check) and `upload_drive_check_daily(now)` (the daily pass) each return the `done` files due for a check, with their Drive ids, and set `drive_checked_at = now` on them in the same statement, so two Admins opening one sheet read Drive once; `upload_drive_seen(file_id, outcome, at)` records the answer.
- **"Removed in Drive" (Q7, owner 19 Nov; advisor 19 Nov for how it is found).** MaxOff has **no Remove**: no member function moves, trashes or deletes an uploaded file, and nothing in MaxOff calls Google to do so. The Owner or an Admin who wants a file gone deletes it **in the studio's Google Drive** (invariant 9 holds: MaxOff never deletes anything). MaxOff then finds out by a **Drive metadata read**, `files.get` with `fields=id,trashed` (allowed under `drive.file`: MaxOff's own sessions made the files), and never by reading the bytes:
  - **When an Admin opens an uploader's sheet:** for the files on screen only, each at most once every 10 minutes (`drive_checked_at`). It runs after the sheet is on screen and the sheet updates when the answer comes; **never on the task page's first render or on any page load**, and the Uploads card's own refresh never triggers it.
  - **Once a day**, in the existing `drive_space_check` Worker run (WORKFLOWS §8; no new cron): the files of links active in the last 30 days (`stopped_at` null or within 30 days), in batches, skipping any file checked in the last 10 minutes.
  - **What counts as removed:** Google answers 404 for the file, or `trashed = true` (a file in the Drive bin counts as removed too). `upload_drive_seen` then sets `state = 'missing_in_drive'` and `missing_seen_at`, and writes the history row `upload_files` / `missing_in_drive` (actor null; meta: name, Drive id, `seen` = `not_found` | `trashed`). Any other answer (the Drive needs reconnecting, 401, 403, 429, 5xx, a timeout) records nothing and marks nothing. Only `done` files are checked, and only on the account now connected: after an account switch the old account's files are not checked (they stay `done`). Nobody is notified (no notification was decided).
  - **v4.5.1 (migration `20261210201050_upload_removed_counts`, owner's staging check of v4.5.0):** (F1) when `upload_drive_seen` marks a file removed, the task's other `done` files checked more than two minutes earlier get `drive_checked_at = null`, so the next check asks Drive about them at once (a binned folder had shown rows "Done" beside "Removed in Drive" for up to 10 minutes); the sheet makes one more pass when a check finds a newly removed file, and the Worker drops its one-minute folder answers (R3). (F2) **A `missing_in_drive` file is not received:** `upload_card`'s `files` and `bytes`, and each uploader's `bytes_done` and `bytes_total`, leave it out; `files_removed` stays and the card names it apart ("118 removed in Drive").
  - **The row and its history stay** ("Removed in Drive", a neutral grey chip, never red). A `missing_in_drive` row is no longer "already sent" (plan B4 reads `done` rows only), so the uploader may send that file again. **A file restored from the Drive bin comes back** (advisor, 19 Nov): the daily pass also re-checks rows that became `missing_in_drive` in the last 30 days; when Drive answers the file is there and not trashed, `upload_drive_seen` sets it back to `done` (`missing_seen_at` kept for the record) and adds a history row `upload_files` / `back_in_drive`. The sheet's check reads `done` files only.
- **The task's own functions, re-created with their signatures and grants (v4.5):** `task_submit_done` (every path: to `submitted`, to `admin_approved`, and the Owner primary's straight `completed`) and `task_cancel` stop the task's active link in the same transaction (stop_reason `task_done` / `task_cancelled`, stopped_by the actor). `task_reopen` and `task_review`'s send-back do **not** revive it (Q9): the task's Admin makes a new link.
- **What is history (v4.5).** **No upload table has the audit trigger** (`app.audit_row_change()` would copy hashes, salts, session addresses and IPs into `activity_log`, which is append-only and never erased). The functions write their own `activity_log` rows with safe fields only, entity `upload_links` / `upload_uploaders` / `upload_files` and `meta.task_id`: link `created`, `copied` (who), `renewed`, `stopped` (who, stop_reason), `files_received`; uploader `started` (name, on_task), `said_done`, `network_erased`; file `received` (name, path, size, check_kind, Drive id, after_stop), `failed` (for good, with the reason), `missing_in_drive` (name, Drive id, seen; no actor); signals `stuck_signalled`, `looks_finished_signalled`. **An uploader's action has `actor_id` null and `meta.uploader_id`** (plan G3's "the actor is the uploader row"; `activity_log` keeps its columns). **No IP, user agent, device key, token or session address is ever in `activity_log`** (plan G2), so the erasure never rewrites history. Progress reports, offsets and counters are not history.
- **RLS on those history rows:** a policy on `activity_log` for the three upload entities: `activity.view_all` (the Owner) or `app.upload_manager(meta.task_id)`. Crew, other Admins, a Crew coordinator and the coordinator of a freelancer who is only an assignee do not read them, so the task's History tab shows upload entries only to the people who see the Uploads card (Q1).
- **What is service-role only (v4.5):** every write above but the member transitions; `token_hash`, `token_salt` and `key_version` (read only inside the functions and returned to the derivation step); `device_key_hash`; `session_uri_encrypted` (never logged, never in a response but to the device that asked, never in Realtime or history; plan E4); `upload_alerts`; `upload_rate_hits`. The browser never sees a Google token or the studio's address (plan E1).
- **New secret:** `UPLOAD_LINK_KEY` (32 random bytes, base64url), a Worker secret in `.env.example` with a comment and uploaded by `deploy.yml` like `DRIVE_TOKEN_KEY` (an Owner-approved production change). Rotating it (a new key_version) stops every link working: the Owner's guide says so (plan A3). A second key for `upload_rate_hits.key_hash` may be the same secret with a fixed label.
- **Money is untouched** (invariant 2): no amount in any upload table, read, notification or response; pgTAP 46's money list is unchanged. **Realtime is unchanged**: no upload table joins the publication; the Uploads card re-reads `upload_card` while something is uploading (WORKFLOWS §5B.3; ARCHITECTURE §10a exception, report clash 1).
- **Indexes:** `upload_links(task_id) where stopped_at is null` (unique), `upload_links(token_hash)` (unique), `upload_uploaders(link_id, device_key_hash)`, `upload_files(uploader_id, state)`, `upload_files(state, last_moved_at) where state = 'uploading'`, `upload_files(link_id, drive_checked_at) where state = 'done'` (the Drive check), `upload_uploaders(created_at) where network_erased_at is null`.
- The upload link does not use `drive_jobs`: a file's own row is its retry state (WORKFLOWS §5B). Where the code lives (`core/drive` beside v4.0, or a new module the task page imports) is the new ADR's to settle (plan §9 row 6).

### 8b. Hand in work (v5.0)

> **v5.0.** The owner's decisions of 25 Nov 2026 (#89 7161998756, 7163887745) and 10 Dec 2026 (files on hold; Has hand-in on), the plan `docs/handoff/v50-hand-in-plan.md` and ADR-0010's amendment of 2026-11-25; re-fitted on `main` after v4.5 on 17 Dec 2026. Migration `20261217165439_v50_handin_files` (pgTAP 186, 187). Expand-only: two new tables, new functions, one new kind, one `task_types` column, `task_submit_done` re-created with its signature and grants. Written idempotent because staging already holds the unreleased `20261125131800` / `20261125140522` of the same shape. "The task's Admins" are v4.5's `app.upload_manager`; `task_submit_done` keeps v4.5's `app.upload_stop_link` beside the hand-in lines; the `v‹n›` folder sits inside v4.5's day-prefixed task folder (`drive_folders`, `drive_folder_claims`).

A task's **hand-in version** is the files that go with a Mark done. While the task is open, the people on it add files to the **open version** (`coalesce(max(task_submissions.version), 0) + 1`); each goes from the browser straight into the task folder in the studio Drive as `v‹n› - ‹name›` (§8b.1; was `‹task folder›/v‹n›/…`) through a Google resumable session the Worker opened (no MaxOff copy). Mark done writes `task_submissions` version `n` as before and ties the version's files to it.

```
handin_files         v5.0. id, org_id, task_id → tasks, version int (≥ 1), submission_id null →
                     task_submissions (set by task_submit_done), added_by → members, on_behalf_of null →
                     members (a freelancer assignee, ADR-0013), name (cleaned, 1–255, no / or \),
                     relative_path ('' on a phone; a laptop's folders under v‹n›, split on "/", depth ≤ 12 (the shared rule, `core/drive/resumable.ts`), parts ≤ 120),
                     size_bytes bigint ≥ 0, mime_hint null (≤ 100), state ('uploading' | 'done' | 'failed' |
                     'left_out' | 'missing_in_drive'), failed_reason null ('damaged' | 'size_mismatch' |
                     'wrong_folder' | 'gave_up' | 'unreadable'), account_sub, drive_parent_id null,
                     drive_file_id null (unique), session_uri_encrypted null (AES-GCM), session_opened_at null,
                     bytes_at_google, bytes_reported, last_moved_at null, md5_page null, md5_drive null,
                     check_kind null ('md5' | 'size_only'), done_at null, left_out_at null, left_out_by null,
                     drive_checked_at null, missing_seen_at null, created_at, updated_at
                     -- checks: done / missing_in_drive ⇒ drive_file_id, done_at, check_kind; missing ⇒
                     -- missing_seen_at; failed ⇔ failed_reason; left_out ⇔ left_out_at and left_out_by;
                     -- submission_id ⇒ done or missing; a session address only while uploading or failed
handin_folders       v5.0. id, org_id, task_id → tasks, version, account_sub, relative_path
                     ('' = the v‹n› folder), drive_folder_id, created_at; unique (task_id, account_sub,
                     version, relative_path)
```

- **RLS on both, no policy, every API privilege revoked from `anon` and `authenticated`** (session addresses). No audit trigger: the functions write history rows on **entity `tasks`, entity_id = the task** (so the task's own history policy decides who reads them), with no Drive id and no session address: `handin_file_added` (name, path, size, version, check_kind; actor = the adder, `on_behalf_of_id`), `handin_file_left_out`, `handin_file_missing_in_drive`, `handin_file_back_in_drive`.
- **Helpers:** `app.upload_manager(task)` ("the task's Admins", Q6: the same people as the v4.5 upload link's Q1, wider since v5.5, §8b.2), `app.handin_clean_name` / `app.handin_clean_path` (the shared cleaning: invisible characters removed, split on "/", at most 12 levels), `app.handin_open_version(task)`, `app.handin_can_add(task)` (since v5.5 through `app.upload_way`, §8b.2).
- **Member functions** (security definer; NOT_FOUND when the caller cannot see the task, FORBIDDEN when they see it but may not act, UNAUTHENTICATED for a non-member; no EXECUTE for anon):
  - `handin_versions(task)` → jsonb: `open_version`, `task_open`, `can_add`, `drive` (the Drive state, or `never`), `reviewer`, and `versions` newest first, each with `handed_in`, the submission's id, time and people, `folder_id`, and `files` (name, path, size, state, bytes, adder, on behalf of, `mine`, done / left-out stamps, check_kind, `after_handin`, `drive_file_id`). **`drive_file_id` and `folder_id` only for `app.upload_manager`** (Q6); never a session address.
  - `handin_file_start(task, name, relative_path, size, mime_hint, on_behalf_of)` → jsonb `outcome`: `already_added` (a done file of the open version with the same path, name and size, whoever added it), `resume` (the caller's own uploading or failed try of it: carries on with that row), `wait` (6 of the caller's files on their way on this task: moved, opened or started in the last 15 minutes, v7.5), `space_full` (with `count_is_old`, v5.5: too big by a count of the space older than 5 minutes; the Worker reads Google's and asks again. Otherwise: free space − 10 GB − bytes in flight is smaller than the file; the Owner gets `handin_space_held` once an IST day, `app.handin_space_held`), `start` (a new row, uploading). Refused unless `app.task_actor` allows the caller, the task is `todo` / `in_progress` / `changes_requested` and not archived (INVALID_STATE), and the Drive is `connected` (INVALID_STATE); VALIDATION for a name with nothing left, a negative size, a path deeper than 8, or a 2,001st file in a version.
  - **A file that has not finished in 8 days** (v7.5; the days an upload link's session has, §8a) is failed as `gave_up` by `app.upload_housekeeping` and its session address dropped; choosing it again carries on with the same row. Nothing in Drive is touched, and there is no shorter clean-up. The space guard counts only files on their way, by the same 15 minutes.
  - `handin_progress(file, bytes)` (the adder's own uploading file; at most one write per 5 s) and `handin_file_failed(file, reason)` (`damaged` | `gave_up` | `unreadable`). Not history.
  - `handin_file_left_out(file, on_behalf_of)` (Q3): the open version only (INVALID_STATE once handed in); the adder or the primary owner (or a freelancer primary's coordinator); the session address dropped. Nothing is deleted.
- **Service-role functions (the Worker):** `handin_folder_find` / `handin_folder_put` (insert or return) / `handin_folder_replace` (a cached folder found gone in Drive points at the one made again, v4.5 R3), `handin_session_set` (the file must be uploading; since v5.5 a new session starts from nothing: no bytes; a damaged copy it replaces goes on the row's `damaged_copies`), `handin_damaged_put_away(file, drive_file_id, trashed)` (v5.5: that copy is in Drive's trash, history `handin_damaged_trashed` with no actor, or was no longer the one recorded and stays; off the list either way. The Worker leaves one alone, on the list, while another Google account than the file's is connected), `handin_file_no_room(file)` (v5.5: Google said the Drive is full: the file is failed, the Owner told as by the space guard), `handin_session_get`, `handin_file_done(file, drive_file_id, size, md5_drive, parent_id, md5_page)` (after the Worker asked Google itself: size or parent wrong → failed `size_mismatch` / `wrong_folder`; an MD5 mismatch → failed `damaged`; otherwise done, session cleared, history `handin_file_added`; idempotent for the same Drive id; since v5.5 a call that names a copy that arrived damaged before answers failed and changes nothing, so the upload in its place goes on), `handin_drive_check_claim(file_ids)` (done or missing files not checked for 10 minutes, stamped in the same statement), `handin_drive_check_daily(now, limit)` (the daily pass after `drive_space_check`: handed-in files received or seen missing in the last 30 days, at most 500, claimed the same way) and `handin_drive_seen(file, 'present' | 'not_found' | 'trashed')` (done ⇄ missing_in_drive, with history).
- **`task_submit_done` (re-created, every path):** refuses with INVALID_STATE ("2 files are still uploading. Wait for them, or leave them out.") while a file of the open version is uploading; after writing the version, sets `submission_id` on its done files; the `submitted` / `completed` history row's meta gains `files` and `bytes`; the `task_submitted` / `task_completed` body gains " · v2 · 14 files" when there are files.
- **`handin_counts(submission_ids)`** (≤ 500; security definer; the tasks the caller sees): per handed-in version, its files in Drive and their bytes, for the Approvals rows ("v2 · 14 files").
- **New kind:** `handin_space_held` (actionable, email only as the fallback; the Owner).
- **`task_types.has_handin`** boolean not null default true (owner 25 Nov and 10 Dec 2026: on for every existing and new type); the Owner edits it (a column grant; `settings.manage` through the owner guard); `app.task_type_has_handin(task)`; off, `handin_file_start` refuses and `can_add` is false.
- **On hold** (owner 10 Dec 2026): `handin_file_start` takes files on a held task; Mark done stays refused by the hold guard.
- **Money is untouched; Realtime is unchanged** (no hand-in table in the publication).
- **Supersedes the unbuilt `submission_items`** (§6: R2 uploads, previews, retention, `drive_link`): never migrated; task hand-ins use `handin_files` (ADR-0010 amendment 2026-11-25).

### 8b.1 Leave out frees the space; one folder (v5.0, owner 18 Dec 2026)

> ADR-0010 amendment 2026-12-18. New expand-only migration `‹ts›_v50_handin_trash_one_folder` (pgTAP 188); `20261217165439` is untouched. v5.0 never shipped, so no production data moves.

```
handin_files (added) drive_name null (the name in Drive: "v‹n› - ‹name›", " (2)" on a clash within the
                     version; set by handin_file_start), cleanup null ('cancel' | 'trash' | 'untrash': a
                     Drive step owed after Leave out or Put back), cleanup_failed_at null, cleanup_error
                     null (≤ 200), cancel_session_encrypted null (the sealed session address kept for the
                     cancel only), trashed_at null
handin_redo          id, org_id, task_id → tasks, review_id → task_reviews, file_id → handin_files,
                     ticked_by → members, redone_in null (the version whose Mark done moves it),
                     moved_at null, move_failed_at null, move_error null (≤ 200), move_claimed_at null
                     (one mover at a time; a claim older than 2 minutes is taken again), created_at;
                     unique (review_id, file_id)
```

- **RLS on `handin_redo`, no policy, every API privilege revoked** (as `handin_files`); read through `handin_versions`, which gains per file `drive_name`, `trashed_at`, `cleanup`, `cleanup_failed`, `redo` (ticked for redo) and `redone_in`.
- **Leave out:** `handin_file_left_out` keeps its signature and checks; a file still uploading or failed keeps its sealed session in `cancel_session_encrypted` with `cleanup = 'cancel'`; a done file gets `cleanup = 'trash'`. The Worker then cancels the session or trashes the file and calls `handin_cleanup_done(file, ok, error)` (service role): ok → `cleanup` cleared (and `trashed_at` for a trash, history `handin_file_trashed`); not ok → `cleanup_failed_at`, `cleanup_error`, the step kept for Try again (`handin_cleanup_retry(file)`, the same people as Leave out).
- **A file left out while it still read "Uploading" but already finished at Google** (owner's re-walk, 19 Dec 2026; migration `20261219042809`): before cancelling, the Worker asks Google where the session stands; a finished session, or a file with its Drive name found in its folder (after a cancel too, in case the last chunk landed meanwhile), makes `handin_left_out_finished(file, drive_file_id)` (service role) record the Drive id and owe a **trash** instead; a finish call that lands after the Leave out makes the Worker look again, the same way. It is never reported as "nothing kept".
- **A hand-in file is matched with Drive before it is put away or brought back** (22 Dec 2026): Google says what the id is, and the Worker acts only on a file (never a folder) of the row's `size_bytes`; to put it away it must also have the row's `drive_name` and `drive_parent_id`. A file somebody renamed or moved in Drive can still be brought back: its id is its own, and nothing is taken away. Anything else stays where it is: `handin_cleanup_done` records `check_drive`, the row says to check Drive, and a Put back can be tried again once the file is right there.
- **Put back:** `handin_file_put_back(file, on_behalf_of)`: a left-out, trashed file of the open version, the same people; `cleanup = 'untrash'`; on the Worker's ok the file is done again (left-out stamps and `trashed_at` cleared, history `handin_file_put_back`). One that had just finished when it was left out was never recorded as in Drive: Put back records it then, checked by its size. One that was damaged on the way never comes back (its two checksums are kept when it fails): it is added again. The damaged copy stays named on the row (v5.5; once the new session is stored, in `damaged_copies`), so neither `handin_file_done` nor `handin_left_out_finished` ever takes it for the file. The Worker puts it in Drive's trash when the good one is recorded, or when the file is left out, and the daily check does it again when Drive didn't answer: for a file left out, together with what its Leave out still owes.
- **A Put back always ends** (22 Dec 2026; migration `*_handin_put_back_ends`): one that Drive did not do changes nothing. `handin_cleanup_done(file, false, …)` clears the step, stamps the failure and keeps `trashed_at`, so the file is left out as before the tap and Put back can be tapped again. When **Drive no longer has the file** (error `gone`: its 30 days are over, or the trash was emptied), `trashed_at` is cleared too: it stays left out, the row says so, history `handin_file_gone`. A Leave out whose file is already gone ends the same way.
- **Mark done** also refuses while a Put back is on its way (`cleanup = 'untrash'`): "A file is still being put back. Try again in a moment.", and for at most 2 minutes after the tap: one that failed or was cut off never holds Mark done and ends with it. A trash or a cancel never changes what is handed in, so it never holds Mark done, and Try again still works for it after Mark done.
- **Request changes with files:** `task_review_files(task, reason, file_ids)`: `task_review(task, 'rejected', reason ‖ "\nRedo: v1 - a.jpg, …")` in the same transaction (its permission, step and notification), then one `handin_redo` row per ticked file (files of the latest handed-in version that are done; none is allowed). 
- **The move:** `task_submit_done` sets `redone_in` on the open redo rows of the task. The Worker claims them in one statement (`handin_redo_claim(task)`, service role; two page views never move a file twice), moves each file into the task folder's "Earlier versions" (made once, `drive_folder_claims`) and calls `handin_redo_moved(redo, ok, error)`: ok → `moved_at`, history `handin_file_moved_earlier`; not ok → `move_failed_at` for a retry (the task page view and the daily pass).

### 8b.2 One Uploads place (v5.5, owner 22 Dec 2026)

> The owner's table (PERMISSIONS §1, 18:03 IST) and "Uploads approved, A" (18:17 IST). Migration `20261223170000_uploads_one_place`, pgTAP 210. Expand-only: four nullable columns and a list that starts empty, `handin_redo.file_id` may be null, new helpers, functions re-created with their signatures and the rights they have.

```
upload_files (added) version null (≥ 1: the version the file belongs to, set when it arrives), submission_id
                     null → task_submissions (set by Mark done, as on handin_files); submission_id ⇒ version
handin_files (added) google_limit_at null (when Google last refused it for its daily limit; null once Google
                     takes it), damaged_copies text[] default '{}' (Drive ids of copies that arrived
                     damaged and are still in Drive while it is sent again)
handin_redo (added)  upload_file_id null → upload_files; file_id is null for these: exactly one of the two;
                     unique (review_id, upload_file_id)
```

- **`task_page()` carries the task's `turns` too:** every `submitted`, `completed` and `reopened` entry of its history (the newest 200), apart from the 50 newest of `activity`: each file added is an entry, so after 50 files the page no longer knew why a version was late or why the task was reopened. Everything else in it is as before (security invoker; pgTAP 137).
- **Who may use which way: `app.upload_way(task, 'files' | 'link')`**, one table inside one function. Null: yes. Otherwise why not: `not_yours`, `no_files` (the type takes none; a link that already works there may still be replaced), `task_closed`, `drive_off`, `too_many` (2,000 files in the open version). `handin_can_add`, `handin_file_start`, `upload_link_create`, `upload_link_renew` and the read all ask it.
- **"The task's Admins" (`app.upload_manager`) are wider:** also an Admin on the task, and an Admin who coordinates any active freelancer on it (it was the primary owner's only). `app.upload_recipients` (the notices about senders) follows.
- **An Admin adds files without being on the task: `app.handin_actor(task, on_behalf_of)`.** With no `on_behalf_of`, one of the task's Admins who isn't on it acts as themselves; everyone else goes through `app.task_actor`, unchanged. Only `handin_file_start` and `app.handin_file_for_change` use it, so Noted, Start and Mark done are as strict as before.
- **Files that came by the upload link belong to a version.** `upload_file_done` takes the task row `for share` first and stamps the open version, or the last one handed in when the task is no longer with its people ("Arrived after Mark done"). `task_submit_done` ties the open version's received files to the submission, so its count, history and notice hold both kinds, as do `handin_counts` rows. A size there is that of the files added on the task only: the Crew can read both, and of the others they are told the number. A file that lands on a cancelled task belongs to the version a reopen opens. Rows from before were placed once, by the migration (`app.upload_files_place`, internal), from `done_at` and the submissions' times.
- **Ticking them to redo:** `task_review_files` takes ids of either kind. The reason's "Redo:" line names the files added on the task and only counts the others ("2 files received by link"), because the Crew read it. `handin_redo_claim` returns both kinds; the history of such a move is on `upload_files` (`moved_earlier`), which only the task's Admins read.
- **An upload that stopped moving** (`app.upload_moving`: bytes, a new session or the start itself in the last 15 minutes; while a piece takes longer than that on a very slow line, the page says every 4 minutes how much has left the device, and `handin_progress` moves the clock even when that is less than before) no longer holds Mark done, one of the person's 6 places, or room in Drive. It stays `uploading`: if its page comes back it carries on. **One that waits for Google's daily limit isn't stopped:** the Worker marks it (`handin_file_at_limit`, service role: `google_limit_at`), and Mark done waits for it until Google takes it or it is left out; asking Google again doesn't end the wait. Once another Google account is connected it can't go on: it holds nothing up, reads Stuck, and added again it is a new file. `app.handin_on_its_way(file)` is both together; the refusal and the read ask it. Its place and its room are as for the others: 15 minutes.
- **Mark done's refusal says whose files it waits for:** "Kavya Rao is still uploading 3 files. Wait for them, or leave them out."
- **`handin_versions` keeps its shape and gains:** `choices` (`files`, `link`: `shown` and `reason`), `received` (`files`, `more`; for whoever is on the task but not one of its Admins: null for those, and for somebody who may only look; since migration `received_by_version` each version that isn't in view has the number alone, `received`, for the same people), `link_sending` (people sending now; the task's Admins only), `waiting` (whose uploads hold Mark done), per file `stuck`, `at_limit` (uploading, and Google takes no new file today), `can_leave_out`, `can_put_back`, `can_retry` (also a step in Drive cut off more than 2 minutes ago), `handed_in` (part of what its version handed in: only these can be ticked to redo; a file gone from Drive at the hand-in is neither that nor `after_handin`, `app.upload_was_gone`), and per version `link` (`files`, `bytes`, `senders`, and the first 200 as `rows`), **present for the task's Admins only**. pgTAP pins the exact keys the Crew get.
- **`app.task_lock` takes the lock an update takes** (`for no key update`; it was `for update`), so a row that only points at the task doesn't wait for a task function: a file that comes by the upload link locks its link first, Mark done the task first, and neither is refused when both happen at once.
- **Speed:** the read asks per file whether it was ticked, by an index on each of `handin_redo`'s two file columns; `handin_counts` asks once per hand-in who sees it.

### 8c. Pasted Google Drive links (v5.5, owner 22 Dec 2026)

> WORKFLOWS §5D says what people see and what happens; PERMISSIONS §1 who may do what; ADR-0010 (amendment 2026-12-22) and ADR-0020 why. Migrations `v55_drive_links` (the links and the copier's steps), `v55_drive_links_handed_in` (Mark done, redo, late and overdue, the read) and `v55_empty_folder` (an empty folder is looked at again), pgTAP 212, 213 and 215; the whole way with a pretend Google in `e2e/drive-copy.spec.ts`. Expand-only.

A person pastes a link to a file or a folder. MaxOff looks at it as a stranger would, counts what is behind it, copies it on Google's side into the task's folder of the studio Drive (no byte passes through MaxOff), checks every copy and lists the source again later. **The database decides what comes next (`drive_link_next`) and keeps it; the Worker only asks Google and reports.**

```
drive_account (added)  copy_paused_until null, copy_pause_reason null ('busy' | 'daily_limit'), copy_refused_since null
                       (the first of the refusals running now), copier_ran_at null (when the every-minute job last ran)
drive_links            id, org_id, task_id, version (the open one when it was pasted; moves with the task while nothing is
                       copied), submission_id null, pasted_by, on_behalf_of null, pasted_at, source_id, source_key_sealed null
                       (Google's resource key), kind null ('folder' | 'file' | 'doc'), name null (its own, once a stranger
                       could read it), state, problem null, started_at / _by null ("The upload is finished, copy it"),
                       account_sub null, parent_drive_id null (the task's folder), drive_id null unique (its one top item),
                       drive_name null ("v2 - Day 1"), round, rounds_done, relists, relist_at null (listings of the source),
                       files_total, folders_total, bytes_total, files_copied, bytes_copied, files_refused, files_owned,
                       not_open, said_missing (how many that can't be copied somebody has read of: at the tap that started the copy,
                       or in the last notice), files_handed_in / bytes_handed_in null, next_at null (when the copier looks at it), lease_token / _until null,
                       moved_at, failures, failing_since null, waiting_since null, stuck_at null, done_at null,
                       empty_since null (since when a stranger has seen no file in an open folder),
                       state_before / left_out_at / left_out_by null, cleanup null ('trash' | 'untrash'),
                       cleanup_by / cleanup_for null (who tapped it, and for whom), cleanup_failed_at / cleanup_error null,
                       trashed_at null, placed_at null (when the task's folder was last asked for), drive_checked_at /
                       missing_seen_at null
                       -- unique (task_id, version, source_id) unless left out
drive_link_items       every file and folder behind a link, the pasted one included (parent_id null): kind, source_id,
                       source_key_sealed null, name, path (its folders inside the pasted one), size_bytes, md5, changed_at,
                       arrived_at, state ('waiting' | 'copying' | 'copied' | 'checked' | 'refused' | 'owned'), reason null,
                       drive_id null unique, kept_id null (the copy that is in, while a newer one is made of a file replaced
                       at its source), aside_id null (an older copy to be renamed), listed_round, seen_round (the listing it
                       was last found in), not_open, tries,
                       again, next_try_at null, failing_since null, copied_at null -- unique (link_id, source_id)
drive_link_alerts      link_id, kind, answers, sent_at -- unique (link_id, kind, answers): each notice goes once
task_submissions (added) judged_at null: on time or late is judged by this when a pasted link is in the version
tasks (added)          copying_since null: a link pasted before the deadline is being copied; the task isn't overdue meanwhile
handin_redo (added)    drive_link_id null (exactly one of file_id, upload_file_id, drive_link_id)
```

- **States:** `checking` → `counting` → `ready` (only once it is known to fit in the Drive) → `copying` → `verifying` → `done`, or `partly` (some items can't be copied). Also `private` (nobody can open it: looked at daily for 7 days), `failed` (Try again), `stopped` (the task was cancelled), `left_out`. **`problem`:** `shortcut`, `copy_off` (looked at daily for 7 days), `studio_owned`, `empty` (looked at every minute for ten minutes, then daily for 7 days), `too_many` (over 20,000 files), `too_big` (over 750 GB, Google's most), `no_room`, `still_private`, `account_changed`, `folder_removed`, `gave_up`; while it goes on: `busy`, `daily_limit`, `arriving` (a file still changing).
- **No API access at all:** RLS without a policy, every privilege revoked. With an item's id and key anyone can open somebody's footage, so the address is never stored (its id and sealed key are) and only `handin_versions` gives them, to whoever pasted the link and the task's Admins. History rows are on entity `tasks`, with a link's name and counts only: `drive_link_pasted`, `_started`, `_copied`, `_left_out`, `_trashed`, `_put_back`, `_missing_in_drive`, `_back_in_drive`.
- **Members** (security definer, each through `app.handin_actor`): `drive_link_paste(task, source_id, source_key_sealed, on_behalf_of)` (`app.upload_way(task, 'drive')`; at most 10 a version and 30 an hour; the same item once a version), `drive_link_start`, `drive_link_retry`, `drive_link_left_out(link, on_behalf_of, unstarted)` (`unstarted`: the person saw a link nobody had asked to copy; `CONFLICT` once somebody has, and the screen asks first), `drive_link_put_back` (`app.drive_link_for_change`: whoever pasted it, or whoever marks the task done, until the version is handed in; `drive_link_retry` is always the Owner's and the task's Admins' too, `app.upload_manager`). Start and Try again send the link back to `checking`: it is looked at and counted again first. `drive_link_not_copied(link)`: up to 200 items with why, for the paster, the primary owner (or a freelancer primary's coordinator) and the task's Admins.
- **`app.upload_way`** knows the third way: `not_ready` until the connection has permission for the whole Drive (`app.drive_can_copy`), `too_many` at 10 links.
- **The Worker (service_role only), each call naming the lease its run holds the link by (`app.drive_link_held`, five minutes, longer with each call):** `drive_links_claim` (due links, oldest first, `for update skip locked`; without a link it stamps `copier_ran_at`), `drive_link_next` (**the one place that decides**: look, list, place, make, copy, find, aside, trash, untrash, ids, space or nothing), `drive_link_looked`, `_listed` (a page is compared here, so an unchanged listing writes nothing), `_placed`, `_made`, `_copied`, `_missed`, `_rests` (Google takes no copies: the whole studio waits 1, 5, 15 minutes, then hourly; an hour of refusals counts as the daily limit), `_waits` (a step about no single file got no answer), `_folder_gone` (one folder of the copy was removed in Drive), `_fails`, `_asided`, `_cleaned`, `_release`.
- **What is in stays in** (`app.drive_link_settles`): a link that was through once, or handed in, ends with what it has when its source is closed, emptied or limited later, or another account is connected; what isn't in is `refused` / `gave_up`. **Started over** (`app.drive_link_anew`) only when nothing of it is in the studio's Drive any more: the copy's top folder removed, or Try again after another Google account was connected.
- **Looked at again as a stranger:** at Start and Try again, daily while it is private or its owner has copying off (7 days), and by `drive_link_next` before more is copied when nothing moved for an hour.
- **Never a second copy:** the id a copy will have comes from Google beforehand and is stored on the item before the copy is asked for. A run that dies, or never hears the answer, is followed by one that looks for that id first. A Google document takes no chosen id: its copy carries the item's id as a marker (`appProperties.maxoff_copy`) and is found by it.
- **A copy is right** when its size and checksum are the original's (a Google document: when it is there). When they differ, the original is read again: the copy may be right by now; otherwise the file is copied again once it has been still for 10 minutes, twice at most, and the older copy keeps its place as "clip (older copy).mp4". A file replaced at its source after it was copied is copied again the same way; until the newer copy is in, the one that is there stays the file's (`kept_id`), and it stays for good when the newer one can't be made (trigger `drive_item_keeps`), so nothing that is in ever drops out of a count.
- **A count is of what is there:** each listing marks what it found (`seen_round`), and at its end `app.drive_link_forgets` removes the items a whole listing no longer found and nothing was copied of. What was copied, or asked for without an answer, stays on record. `app.drive_link_why`: why nothing behind a link could be copied, its owner's to put right first.
- **Limits:** 500 GB of copies in 24 hours, less what was uploaded in that time and what Google is copying now (`app.drive_on_its_way`, until two hours after an answer was due: nobody looks for the copies of a link that was left out or has ended; `app.drive_copy_left`; Google's own 750 GB counts all three); a file over 250 GB may go alone over it, once the day's traffic leaves room for it under Google's limit. A tenth of the Drive stays free, counting everything on its way (`app.drive_room`): asked as soon as a link is counted, and again before each file. A link is refused only on a count Google gave after the link last moved (`drive_link_next` answers `space`, the Worker reads it again), so Try again never meets an old number.
- **Names:** `app.drive_top_name(task, name)` is the one rule for a file added on the task and a pasted link's top item, " (2)" for the second, asked under the task's lock. A name is kept without control characters and, over 200 characters, shortened before its ending (`app.drive_name`).
- **Mark done** waits for a link that is being looked at, counted, ready or copied only while MaxOff is copying (`app.drive_copying_on`: Drive is connected for copying and the copier ran in the last 15 minutes) and the link isn't stuck (`app.drive_links_wait_for`), so a dead job, a disconnected Drive or a hanging copy frees it. The deadline is held by the same links (`app.drive_copying_since`). `task_submit_done` hands in every link something was copied of, with `files_handed_in`.
- **On time or late:** `app.drive_links_judged_at`: with such a link in the version, the last thing somebody put into it (the last paste, file or stage; a file uploaded into the pasted folder after the paste counts from its upload, Drive's `createdTime`, which a move doesn't change), never Google's time. Kept as `task_submissions.judged_at`; the reports read `coalesce(judged_at, at)`. **Overdue:** the callers of `app.task_is_overdue` pass `coalesce(held_at, copying_since)`; `isTaskOverdue` is the screens' twin.
- **Triggers:** `drive_links_on_task` (cancelled: links stop, copies stay; sent back or reopened: a link of the last version nothing was copied from moves to the open one, under its name; opened again after a cancel: links carry on, and one that was in is listed again), `drive_links_copying` on the links and `drive_links_deadline` on the task's deadline (keep `copying_since`, which `app.audit_row_change` leaves out of the history).
- **`drive_links_watch`** (pg_cron, every 5 minutes): keeps `copying_since` by the clock, and calls a link stuck that hasn't moved for 30 minutes, unless Google is known to be busy with it: its limit, until half an hour after it should have gone on, or a very big file whose answer isn't due yet. A Drive connected in the last 30 minutes is left alone. The notice is remembered by how much is in (`drive_link_alerts.answers` "3 of 10"), so one stop is said once however often the link is looked at again; Try again forgets it. Nobody is told while the copier itself isn't running. It takes the task before the link, one task at a time, and skips a task somebody is changing until its next run (pgTAP 215).
- **Leave out never takes another file with it:** `drive_ids_elsewhere(file, ids)` says which Drive ids are recorded for something else; the Worker asks before it chooses, and `handin_left_out_finished` refuses them.
- **`handin_versions` gains** `choices.drive`, `copying` (what Mark done waits for, in its words), `judged_at`, and per version `drive_links`: one line a link, everyone on the task the same but for `source_id` / `source_key` (the paster and the task's Admins) and `drive_id` (the Admins). pgTAP pins the keys. While a link is being counted `files` is the number found so far; `fits` and `today` (only while it is `ready`) look at what will be copied, never at what can't be. `handed_in` (as a file's): only those can be ticked to redo. `files_refused` counts refused folders too, `folders_refused` says how many; `can_list_not_copied`: `drive_link_not_copied` would answer the viewer, also after Mark done; `files_late` and `bytes_late` are what came after the hand-in. `can_retry` for whoever may tap it now.
- **`drive_links_check_claim`, `drive_links_check_daily`, `drive_link_seen`** (service_role): "Removed in Drive" for a handed-in link's top item, as for a file. Only what is in the connected account is asked about; since v5.5 `handin_drive_check_claim` and `_daily` do the same for files added on a task.
- **Speed:** the items are found by link and state in the order they are copied (by how path and name begin, so any length fits the index), those on their way by an index of their own, and the read asks the Drive's room and the day's allowance once, for however many links.

## 9. Files, notifications, audit, reports
```
files                id, org_id, storage_key, name, mime, size_bytes, sha256 null, uploaded_by,
                     status ('pending'|'ready'|'failed'|'deleted'), created_at, archived_at,
                     preview_of null → files (a browser-made JPEG preview of that original; 3.3)
                     -- 'deleted' = the R2 object was removed by retention; the row stays
                     -- kickoff 3 (3.3): logos and avatars ≤ 5 MB (logo PNG/JPEG/WebP/SVG, avatar no
                     -- SVG); replacing archives the old row; storage_cleanup deletes objects of rows
                     -- archived 30 days ago, of pending or failed rows older than 24 h and of ready
                     -- originals nothing references after 7 days (3B review). Served to the browser
                     -- through /api/files/<id> (permission-checked, Cache-Control: private) for
                     -- previews; presigned GET (5 min) for downloads. Local and e2e use MinIO
                     -- 3.3 as built: status and archived_at are protected columns. A member inserts their
                     -- own pending row (uploaded_by = caller, status pending; preview_of must be their own
                     -- file); file_complete(id, size, sha256) moves pending → ready and file_fail(id) → failed
                     -- (uploader only); file_mark_deleted(id) (service_role only, the cleanup job) sets
                     -- deleted. app.file_visible(id): the uploader; any member for the company logo; any active
                     -- member for a member's current avatar (v1.8 V5b-D, migration w2_avatar_visibility; was
                     -- team.view or the person); app.client_visible or a label row for a client logo; a
                     -- preview follows its original. storage_key = <org>/<yyyy>/<mm>/<file id>/<name>. Audited.
                     -- v1.8 V5b-D (profile photos, no schema change): an avatar's original has two browser-made
                     -- JPEG previews (preview_of → the original): 512 px for the person page and Me, and a
                     -- 96 px thumbnail for every list. /api/files/<id>?variant=thumb serves the smallest ready
                     -- preview, ?variant=preview the largest (one preview: the same file; none: the original),
                     -- with Cache-Control private, immutable (a file id never changes).
                     -- 3A review: file_cleanup_candidates also returns failed rows past the pending window
                     -- (a browser that gave up after the PUT left an object); files_archive_replaced audits
                     -- each archived row (original and previews) as 'archived'; files_reference_guard
                     -- resolves client_brand's org through clients.
                     -- 3B review (owner decision 2026-09-27): an **orphaned ready** original is a
                     -- candidate too: status ready, not archived, older than 7 days, and referenced by
                     -- no foreign key column that points at files (read from the catalog, so a new
                     -- consumer is protected by declaring its FK; files.preview_of is not a reference).
                     -- Phase 3 review (security must-fix, 2026-09-27): **no API insert**. A row is created
                     -- only by file_begin(id, uploader, name, mime, size_bytes, preview_of) and made ready
                     -- only by file_complete(id, uploader, size_bytes, sha256), both service_role only and
                     -- called by core/storage's actions after their own checks (permission, type and size
                     -- against the purpose; the object's size from the bucket; the SVG rewrite). file_begin
                     -- builds storage_key itself (<org>/<IST yyyy/mm>/<id>/<name>, a name of '', '.' or '..'
                     -- becomes 'file'), so a key can never alias another object; created_at is always now().
                     -- Both record the uploader as the activity actor. file_fail(id) stays the uploader's.
                     -- Phase 3 review (should-fix, 2026-09-27): **one upload, one place**: files_reference_guard
                     -- refuses an archived file and a file already attached elsewhere
                     -- (app.file_reference_count(id), the catalog scan), and the cleanup's archived branch
                     -- spares a file any foreign key still references, and a preview whose original is.
                     -- A preview follows its original: a candidate once the original is one or is
                     -- deleted, unless a foreign key references the preview itself (ADR-0010: a
                     -- submission's preview outlives its deleted local original). Signature:
                     -- file_cleanup_candidates(archived_before, pending_before, orphaned_before, batch
                     -- default 200); the 3-argument form is dropped (phase-3 only, never on main).
                     -- files_reference_guard refuses to attach an upload 6 days old or more ("Upload the
                     -- file again"), so nothing the 7-day rule takes can be referenced mid-cleanup
                     -- (20260927134340). A new column referencing files needs its FK **and an index**:
                     -- the cleanup runs one not-exists per FK column on every batch.
notification_kinds   kind pk, actionable bool, always_email bool, description   -- §0 (5.1); API select only
                     in_app bool not null default true (5B, migration owner_digest, expand-only): false =
                     -- a kind never in the bell, its unread count, the Alerts list or
                     -- Realtime (the notifications SELECT policy hides it). Two such kinds, both the
                     -- Owner's, actionable false, written directly by their pg_cron function (not through
                     -- app.notify()) with read_at set at insert: owner_digest, the 08:00 IST morning
                     -- message (public.digest_daily(); since v3.1 with one push delivery, and since
                     -- 23 Dec 2026 a push only: always_email false, migration morning_message_push_only),
                     -- and owner_digest_weekly (6.5, public.digest_weekly(); always_email true, no push).
                     -- access_refusals (v7.5 Q6): never sent, taken back before it was live (owner
                     -- 2026-12-24); the kind stays.
job_runs             job pk ('push_dispatch' | 'upload_watch' | 'drive_copy'), quiet_after, ran_at null, reported_at null
                     -- v5.5: when the Worker's every-minute timer last called each job (job_ran), so one that
                     -- stops is told to us once an outage (jobs_stopped; WORKFLOWS §8). No org_id: they are the
                     -- app's own. No API access; both functions are service_role only.
notifications        id, org_id, recipient_id → members (cascade), actor_id null → members (set null),
                     kind → notification_kinds, title (≤ 200), body null (≤ 2000), link null (an app route,
                     '/…', ≤ 500), entity null, entity_id null (together or neither), payload jsonb
                     (object), escalation_level int (0-2), created_at, read_at null
                     -- B1 (v1.8 V0, migration b1_one_time_format): every time in a title or body reads
                     -- `6:00 pm` (lower-case, 12-hour, IST): app.ist_time(timestamptz), app.wall_time(time)
                     -- and app.notify_when ("19 Oct, 6:00 pm"), the same as core/time's formatTime;
                     -- service_role only. Rows already written keep their words. Compact since
                     -- migration v65_compact_db_times (owner 20 Dec 2026): `6 pm`, `9:51 pm`, `5 am`,
                     -- "19 Oct, 6 pm" (the minutes only when not :00).
                     -- no_email boolean not null default false (v1.9 W3, 6b.9, migration approval_reminders,
                     -- expand-only): set by app.notify() when the row is an attendance_decided, leave_decided
                     -- or expense_decided about a record the same transaction audited 'approved' (an approved
                     -- day, leave, comp leave or expense claim); email_claim() never emails such a row, even
                     -- with no working push. Rejected and corrected keep the email fallback (actionable).
                     -- Owner's answer 2026-10-22 (migration decision_emails_owner_answer): also on
                     -- comp_leave_granted, extra_work_decided with payload decision grant and expense_decided
                     -- with payload decision paid; a declined note and a revoked grant keep the fallback.
                     -- 5.1 as built: written only by app.notify() (service_role only, called inside the
                     -- transition or job that caused it, ADR-0006): one row per remaining recipient after
                     -- dedupe, the actor dropped, deactivated / invited / unknown ids dropped, and since
                     -- v7.5 whoever cannot open the task a row is about (app.task_visible_to; migration
                     -- 20261222151500_v75_alerts_follow_access, pgTAP 203), a freelancer's row to their current coordinator with " · for <name>" on the title
                     -- and payload.for_member_id (ADR-0013 §4; nobody when they have none or the
                     -- coordinator is the actor). RLS: the recipient only, while they are active
                     -- (app.current_member(); push_subscriptions and member_onboarding too), and only a kind with in_app
                     -- (5B, migration owner_digest: an email-only row such as the digest is never visible
                     -- to the API role, so the bell, its count, notifications_inbox and Realtime never see
                     -- it; service_role reads it); the API updates read_at alone
                     -- (column grant + protect_columns), no insert or delete; notifications_mark_read(entity,
                     -- entity_id) and notifications_mark_all_read() for the caller's own rows.
                     -- notifications_inbox(p_unread_only, p_offset, p_limit) (5B decision 10, migration
                     -- notifications_inbox): the Alerts list, newest first, the caller's own rows (security
                     -- invoker + recipient_id = auth.uid()); consecutive rows about the same record (entity +
                     -- entity_id, both with a link) on the same IST day are one entry: the newest row's fields,
                     -- run_size, run_kinds, run_unread (the run's unread ids) and the total of entries for the
                     -- pager; paged over entries, so a run never splits across pages. Not audited
                     -- (the event is audited by its transition; a read is view state, as task_reads).
                     -- v1.8 V5b-D (migration v5_alerts_keyset_actor, expand-only): notifications_inbox_page(
                     -- p_unread_only, p_before_at, p_before_id, p_limit) is what Alerts reads now: the same
                     -- entries in keyset pages (before = the newest row of the last entry shown; that row is
                     -- read even under Unread so its run is never shown twice; at most 51 a call, no total),
                     -- each with the newest row's actor_id and the actor's full_name and avatar_file_id from
                     -- member_directory (null outside the caller's directory). Security invoker, own rows.
                     -- notifications_inbox stays (unused by the app).
                     -- The calm Alerts (owner 23 Dec 2026, migration calm_alerts_waiting, expand-only; pgTAP
                     -- 227) adds five columns, last: waiting = the line holds a request the caller still has
                     -- to decide (leave_requested, early_leave_requested, extra_work_submitted,
                     -- expense_submitted, task_request_created, a task handed in to this Admin or on to the
                     -- Owner, a reminder about one task, or a day this very absent_check run proposed: its
                     -- events and its alert share one moment), read under the caller's own policies, false
                     -- for any other kind, so always for Crew; record = entity_id, so a task told of twice
                     -- is one task; more = an older entry of the same kind, person and IST day comes after it
                     -- (a line over them says "11+"); one_actor = all it stands for is one person's doing, so
                     -- "Asha added 8 deliverables" is said of nobody else's; roster = the active team's full names for
                     -- nameShortener, first row only, team.view only. Never an amount.
                     -- Never purged in 5A (kickoff 5 decision 4); from 5B a daily job removes READ rows older than 90 days
                     -- (owner decision 2026-10-01, PROGRESS "5B decisions" (11)); unread rows stay. Money never in title, body, link or payload.
                     -- public.notifications_remove_read(p_now, p_dry_run default true) (service_role; read rows created
                     -- > 90 days before p_now, deliveries by cascade; returns (notifications, deliveries)), run daily at
                     -- 03:30 IST by pg_cron notifications_remove_read from v1.4.0 (owner decision 2026-10-06; pgTAP 57).
                     -- The cascade exists for the local stack's fixture deletes; production deactivates.
                     -- Indexes: (recipient_id, read_at, created_at desc), (recipient_id, created_at desc),
                     -- (entity, entity_id), actor_id, org_id.
                     -- Realtime (5.1 the bell, migration 20261001003253_notifications_realtime): the
                     -- ONLY table in the supabase_realtime publication (pgTAP 46; money tables in none).
                     -- Realtime checks each INSERT / UPDATE against the subscriber's RLS, so a member
                     -- receives their own rows, the rows the API already lets them read; the browser
                     -- uses an event only as a signal to re-read the screen (for the member's own
                     -- reads on that device, the bell's count alone: owner 2026-10-01). Default replica identity:
                     -- an UPDATE sends the new row; a DELETE (local fixtures only) is not RLS-checked
                     -- by Realtime and carries the id alone. A connection with no member token (the
                     -- publishable key) hears at most that a change happened, never a row (e2e).
                     -- The API's read receipt: a tap on a history row (`/open?n=<id>` updates read_at
                     -- of the caller's own row; RLS + the column grant).
notification_deliveries  id, notification_id → notifications (cascade), channel ('push'|'email'),
                     state ('queued'|'held'|'sent'|'failed'|'skipped_cap') default 'queued',
                     -- kickoff 5 (2026-09-29): 'held' = push waiting out quiet hours (one summary push per person at
                     -- the window's end); 'skipped_cap' = over the per-person or org-wide email ceiling
                     attempts, last_error, sent_at, next_attempt_at (default now()), created_at,
                     unique (notification_id, channel)
                     -- 5.1 as built: app.notify() queues the push row; the email row is the dispatcher's
                     -- (step 4: queued for an always_email kind, or an actionable kind when the person has
                     -- no working push; skipped_cap over a ceiling); the hold and the summary push are the
                     -- dispatcher's too (step 3). No API access at all (service_role only, RLS with no
                     -- policy). Index (next_attempt_at) where state in ('queued', 'held').
                     -- 5.2 as built (step 2, migration push_dispatch; the dispatcher is
                     -- /api/cron/push-dispatch every minute and after() a transition): push_claim(now,
                     -- limit) (service_role, public for PostgREST) holds due queued push rows whose
                     -- org is in quiet hours (push_quiet(at, org): [start, end) IST, crossing midnight
                     -- when start > end, none when equal); leases the due queued rows and the held rows
                     -- whose window is over (attempts + 1, next_attempt_at + 5 min, FOR UPDATE SKIP
                     -- LOCKED) and returns them as work items: a held person's rows as one summary item
                     -- ("N updates while you were away", link /notifications) or, for one row, as
                     -- itself. push_targets(recipient) lists the active devices. push_record(ids,
                     -- sent | retry | failed, error): sent + sent_at; retry after 1, 5, 15, 60 min by
                     -- the attempt (app.push_backoff), failed after the fifth; failed with last_error
                     -- 'no_subscription' when the person has no active device (or every device answered
                     -- gone): the seam step 3's email fallback reads. A lease that expires (a crashed
                     -- run) is claimed again. Rows and email are never held.
                     -- 5.2 as built (step 3, migration 20261001003353_email_dispatch): the email row is
                     -- created by the DISPATCHER at claim time, never by app.notify(): email_claim(now,
                     -- limit) (service_role) queues one for a row of the last 24 hours of an active
                     -- member with an address when its kind is always_email, or actionable while the
                     -- person has no active push subscription and the row's push was not sent;
                     -- comments, task changed and information rows never. Under a transaction advisory
                     -- lock it then counts, per IST day of the email row's created_at, the rows already
                     -- leased (attempts > 0, last_error not 'not_configured') against
                     -- org_settings.email_daily_cap_org (org-wide) and email_daily_cap_per_member (that
                     -- person; bypassed when notifications.escalation_level > 0): over either the row is
                     -- 'skipped_cap' with last_error 'org_cap' | 'member_cap' (the notification and its
                     -- push untouched); else leased. Due retries are leased too, never re-counted.
                     -- email_record(id, sent | retry | failed, error) uses app.push_backoff (1, 5, 15,
                     -- 60 min, failed after the fifth); 'not_configured' when RESEND_API_KEY is unset,
                     -- 'resend_<status>' otherwise. Invites, password and email-change mails never use
                     -- deliveries, so they are never counted or skipped. Index notifications(created_at).
                     -- 5B (migration owner_digest): email_claim re-created, same signature, one more
                     -- result column (payload, the notification's): the Owner's digest (kind owner_digest,
                     -- and since 6.5 owner_digest_weekly, the only one emailed since 23 Dec 2026)
                     -- is always an email of its own (never in a batch, batch_id null), taken into a run
                     -- before other ordinary rows and ordered after escalations and before every other
                     -- ordinary group; it is capped as an ordinary email (email_daily_cap_org - 10 and
                     -- the per-person cap). public.digest_daily(p_now) (service_role only; pg_cron
                     -- 'digest_daily' at 02:30 UTC = 08:00 IST) writes one owner_digest row a day for each
                     -- organisation's active Owner (advisory lock; none when one exists for that IST day),
                     -- payload = app.owner_digest_payload(org, now): counts only, never an amount;
                     -- owner_digest_preview() (authenticated, the org's Owner only, writes nothing) reads
                     -- the same payload for the staging/preview sample at /diagnostics/digest.
                     -- 5B 5.4 (migration reachability): owner_digest_payload re-created, same signature,
                     -- one key added: unreachable {count, names (≤ 5, by name), more}, the tracked people
                     -- (not the Owner) whose member_reachability row is not 'ok' and whose since is 48 h or
                     -- more before p_now; owner_digest_text adds the section "People" with the line
                     -- "Can't be reached: N (names +N more)" (left out at 0). An old payload without the key
                     -- reads as 0 (the renderer's parser).
member_app_reports   member_id pk → members (cascade), org_id, platform ('android'|'ios'|'desktop'|'other'),
                     is_standalone bool (the installed app), reported_at
                     -- 5B 5.4 (owner decision 2026-10-03): what the app said about itself the last time
                     -- it opened on one of the member's devices: its platform (the push setup's own
                     -- platformOf) and whether it runs installed (display-mode standalone, or
                     -- navigator.standalone on iOS). Sent once per app open, lazily, after the first
                     -- load. No user agent, no IP. Written only by app_open_report(platform,
                     -- is_standalone) (security definer, the caller's own row, an active permanent
                     -- member): a report that says what the row already says writes nothing, so
                     -- reported_at is when the device last reported a change. RLS on, no policy, every
                     -- privilege revoked from anon and authenticated (read only by the reachability
                     -- functions). Audited (audit_row_change on insert and update; entity_id = member_id);
                     -- never deleted but by the members cascade on a local fixture.
member_onboarding    member_id pk → members (cascade), org_id, started_at, finished_at null,
                     finished_via null ('test'|'later'), check (finished_at is null) = (finished_via is null)
                     -- 5B 5.5 (owner decisions 2026-10-03; WORKFLOWS §9a "Onboarding"): a new joiner's
                     -- first-login walkthrough (iPhone install, turn on notifications, send a test).
                     -- Inserted only by member_accept_invite() (the first login), so members who joined
                     -- before 5.5 shipped have no row and never see it (no backfill). Finished once by
                     -- onboarding_finish(p_via) (security definer, the caller's own row): 'test' only
                     -- while an active subscription of theirs has last_success_at (INVALID_STATE
                     -- otherwise), 'later' always; returns whether it finished now (false with no row or
                     -- already finished). RLS on: SELECT own row, while active (app.current_member()); no INSERT,
                     -- UPDATE or DELETE for the API role. Audited (audit_row_change on insert and update,
                     -- entity_id = member_id). Owner answers 2026-10-06: "Send a test notification"
                     -- calls onboarding_finish('test') itself once a device's push service accepted the
                     -- test (from the walkthrough, the band or Me → Help); a test no device accepted
                     -- finishes nothing. A real notification delivered does not finish it. While the
                     -- row is unfinished, every sign-in (and a reset password) lands on the welcome
                     -- screen unless a safe `next` was asked for (the app's rule, no schema change).
member_reachability  member_id pk → members (cascade), org_id, state ('ok'|'no_subscription'|
                     'permission_revoked'|'ios_not_installed'|'failing'), since timestamptz,
                     alerted_at timestamptz null, created_at, updated_at
                     -- 5B 5.4 (WORKFLOWS §9a "Reachability"). A table kept by the hourly pg_cron job
                     -- public.reachability_check(now) (not a view: the 48 h clock needs to remember when the
                     -- state changed). Tracked: active, permanent, joined members (the Owner included; not
                     -- invited people, not freelancers). The job classifies each tracked member with
                     -- app.reachability_state(member) and writes only a change: a new member's row starts
                     -- with since = joined_at (their first login); a changed state sets since = the run's
                     -- time; the same state leaves the row alone. Then, for each tracked member who is not
                     -- the organisation's Owner, not 'ok', with since 48 h or more ago and alerted_at null or
                     -- 7 days or more ago: one member_unreachable notification to the Owner through
                     -- app.notify() (link /settings/notifications, no entity, payload {member_id, state},
                     -- no actor) and alerted_at = the run's time (kept across state changes: at most one a
                     -- week per person). A row of someone no longer tracked stays as it was.
                     -- RLS on, no policy, every privilege revoked from anon and authenticated: read only
                     -- through reachability_overview() and the digest. Audited (audit_row_change on insert
                     -- and update, entity_id = member_id; the job writes only changes, so an entry is a
                     -- state change or an alert).
                     -- app.reachability_state(member) (service_role only, stable): the first that holds:
                     --   ok              an active subscription (disabled_at null) with failure_count < 2
                     --                   (it succeeded since its last error, was never tried, or failed once)
                     --   failing         active subscriptions, each with failure_count ≥ 2 (repeated errors,
                     --                   not yet disabled at the fifth)
                     --   ios_not_installed  the member's member_app_reports row says ios and not installed
                     --   permission_revoked the most recently disabled subscription ('gone' or 'expired') is 'gone'
                     --   failing         … is 'expired'
                     --   ios_not_installed  no member_app_reports row, and the latest session_events(login)
                     --                   user_agent names an iPhone, iPad or iPod (the fallback until the
                     --                   member opens the app once after 5.4 ships; an iPad that presents
                     --                   itself as a Mac is not seen here)
                     --   no_subscription everything else (never turned on, or every device signed out)
                     -- app.reachability_live(org, now) (service_role only): every tracked member of the
                     -- organisation with the state now and its since (the row's since when the state is
                     -- the row's, joined_at when there is no row, else now).
                     -- public.reachability_overview() (authenticated; security definer): the Settings →
                     -- Notifications rows, live: member_id, full_name, role, state, since, platform,
                     -- last_success_at. The organisation's Owner: every tracked member with since, platform
                     -- (the app report's, else the most recently seen subscription's) and last_success_at
                     -- (the latest of any subscription). An Admin with notifications.reachability: only the
                     -- members currently assigned to open tasks (not completed or cancelled, not archived)
                     -- they created or approve, and the current coordinator of a freelancer assignee of
                     -- such a task, with state alone (since, platform and last_success_at null). Anyone
                     -- else FORBIDDEN. Never an endpoint, a key or a user agent.
activity_log         id bigint identity, org_id, actor_id null (system), on_behalf_of_id null (4A,
                     ADR-0013: the freelancer a coordinator acted for; actor_id stays the coordinator;
                     written by app.audit_row_change() from the override's on_behalf_of key, else
                     from the audited row's own on_behalf_of on an insert or a tick (4A review S2: the
                     API comments and stage ticks), or by a transition function's own insert),
                     entity, entity_id, action,
                     diff jsonb (old/new), meta jsonb, at               -- append-only (UPDATE/DELETE revoked)
                     -- written only by app.audit_row_change() and transition functions (no INSERT grant).
                     -- RLS: activity.view_all, or entries about the caller's own member row except its
                     -- deactivated entry (the reason is the Owner's note). Scope is per entity, never per
                     -- actor: a row an Admin's action produced may describe an Owner-only table.
                     -- Each module adds a policy for the entities it owns (PERMISSIONS §2)
approval_reminder_sends  id, org_id, recipient_id → members (cascade), slot_at timestamptz (the slot's instant),
                     slot text ('urgent' | 'grouped'), task_id null → tasks (cascade; an urgent slot's task; null for a
                     grouped slot), notified bool (false: the slot was decided and nothing was waiting),
                     created_at
                     -- v1.9 W3 (6b.5, migration approval_reminders): the record that each slot was handled
                     -- once. Unique (org_id, slot_at, slot) where task_id is null; unique (org_id, slot_at,
                     -- task_id) where task_id is not null. Written only by app.approval_reminders() (pg_cron
                     -- every 5 minutes); RLS enabled with no policy and every API grant revoked: no role reads
                     -- or writes it (pgTAP 120). Not audited (a job's own bookkeeping, like client_work_alerts).
eod_reports          id, org_id, report_date, data jsonb (check: an object), generated_at, created_at,
                     unique(org_id, report_date)
                     -- kickoff 6 (owner decision 2026-10-01, built in 6.5, migration
                     -- eod_report_weekly_digest): written only by app.eod_report() (pg_cron every 5 min:
                     -- one row per IST date, every date, saved once the next day's end_day_cutoff_time
                     -- has passed (owner 2026-10-07), the 7-day catch-up, never updated: no API
                     -- INSERT/UPDATE/DELETE grant, audited 'generated'; the grants are set by migration
                     -- eod_reports_grants (20261008020456): revoke all from anon and authenticated,
                     -- then SELECT to authenticated, kept apart from the applied 6.5 file, which
                     -- staging had already run); data holds no money, ever
                     -- (WORKFLOWS §8a; pgTAP 64 checks no amount-like key). RLS: one SELECT policy,
                     -- reports.all (the Owner), org match (ADR-0007 amendment 2026-10-01).
                     -- data (app.eod_report_payload(org, date, now), the same builder the live view
                     -- uses through eod_report_preview(date), the Owner only): date, day_off {holiday,
                     -- weekly_off}, attendance {counts {present, on_leave, absent, proposed_absent,
                     -- waiting, end_not_recorded, overtime}, people [{member_id, name, status, waiting,
                     -- proposed, started_at, ended_at, end_not_recorded, overtime, overtime_reason}]
                     -- (active employees with a day on the date; never the Owner or a freelancer)},
                     -- decisions {attendance (the Owner's events), leave {approved, rejected}, comp_leave
                     -- {granted, revoked, reviewed}, expense_claims (a count)}, tasks {completed,
                     -- handed_in, overdue, cancelled, created: each {count, freelance, more, items[≤50:
                     -- id, title, owner, freelance, due_at + late_reason (overdue), since (handed in),
                     -- reason (cancelled)]}}, approvals [{reviewer_id, name, step, approved,
                     -- changes_requested}], tomorrow {date, events [{id, title, start_at, end_at,
                     -- location, people}]}, and since 7.4 (migration client_work_screens, kickoff 7
                     -- decision 25) client_work {admins [{admin_id (the client's Admin at the event's
                     -- moment, client_admin_assignments; null = a client with no Admin, the Owner's
                     -- own, and since v3.0.1 also a client the Owner ran himself: one group "Yours",
                     -- migration owner_client_assignee_yours), name, done, approved, sent_back, closed, carried, projects_completed:
                     -- each {count, more, items[≤50: id, title, project, client, reason (sent back,
                     -- closed)]}}], counts {done, approved, sent_back, closed, carried,
                     -- projects_completed}} (done = the history's `done` entries, each item once a
                     -- day; a report saved before 7.4 has no client_work and reads as none). Since the
                     -- 7B rework's review (2026-10-09, migration client_work_rework_fixes): sent_back =
                     -- the Owner's send-backs, reopened (new group and count) = the client's Admin's
                     -- own reopens, each with the reason; approved holds only approvals made apart
                     -- before amendment D3 (a report saved before has no reopened: zero). Read in
                     -- the app through modules/reports (zod-checked).
month_snapshots      id, org_id, month date (1st of the IST month), version int (1, 2, ...), data jsonb,
                     closed_by → members, closed_at, corrects_id null → month_snapshots, correction_note null,
                     unique(org_id, month, version)
                     -- v3.5 "Month close" (WORKFLOWS §7; kickoff 9 decisions 10, 16-19; the table, RLS and
                     -- pgTAP 160 built in U1, migration v35_month_snapshots; its functions are U2 and U3).
                     -- Owned by modules/revenue (ADR-0007 amendment
                     -- 2026-11-25): the snapshot holds revenue, so it is a money table.
                     -- One row per version, never changed: version 1 is the close, version N+1 a
                     -- correction (corrects_id = the version it replaces, correction_note 10-500
                     -- characters; both null on version 1, both set after it: a check). The latest
                     -- version is the month's report; every earlier one is kept.
                     -- RLS: ONE policy, select for has_permission('finance.view') in the caller's org
                     -- (the Owner). Was 'reports.all' in this document until v3.5 (v3.5 Q5, advisor
                     -- autopilot 2026-11-25, owner to confirm): the snapshot is money, so it reads
                     -- like every table of §7. No insert, update or delete grant to anyone: rows are
                     -- written only by month_close() / month_correct() (months.close), and UPDATE and
                     -- DELETE are REVOKED from authenticated (append-only, ARCHITECTURE §6), not just
                     -- left without a policy. Never in the Realtime publication (pgTAP 46 names it),
                     -- never in search, notifications or an Admin or Crew payload. Audited by the two
                     -- functions under the entity name month_snapshots, with no amount in meta.
                     -- As built (U1): checks month = a 1st, version >= 1, data is a JSON object, the
                     -- correction pair, the note's 10-500 trimmed characters, corrects_id <> id. NO
                     -- audit_row_change() trigger, unlike the tables of §7: it would copy data (the
                     -- amounts) into activity_log.diff.
                     -- As built (U3, migration v35_month_correct): unique (org_id, month, id); a foreign key
                     -- (org_id, month, corrects_id) -> it (a correction corrects a version of the same org
                     -- and month); unique (corrects_id) (a version is corrected once): the versions of a
                     -- month form one line v1 <- v2 <- v3, whoever writes.
                     -- As built (U6, migration v35_month_reminder): app.month_close_reminder reads the
                     -- month column only (never data) for the Reports line and the weekly digest. pgTAP
                     -- 168 (U7) pins the catalog: only month_close, month_correct, month_close_read and
                     -- app.month_close_reminder name the table, no view, rule, trigger or other policy.
                     -- After the v2.5 merge (migration v35_revenue_read_after_v25): month_snapshots_read
                     -- (the Revenue page's light read) names it too; pgTAP 168 lists it.
                     -- eod_reports (above) keeps its own reports.all policy and holds no money.
feature_flags        key pk, enabled, description
```

### 9a. The month snapshot's `data` (v3.5; WORKFLOWS §7; the builder built in U2, see "As built" below)
Decision 17 (owner 2026-10-09): "The snapshot holds everything the Owner's month reports show, with stable ids: revenue lines and totals (retainer items with value, method, approval, override; one-time projects; advances received and returned; billing status at close), client work progress, the people report, `month_summary()` per person, expense totals per person (approved and paid). Owner-only; no ADR change for the expense totals."

**Versioned (v3.5 Q2, advisor autopilot 2026-11-25, owner to confirm):** `data.schema` is `1`. A reader checks it (zod in `modules/revenue`); a later shape is `schema: 2` and old rows keep reading as 1. Rows are never rewritten to a new shape.

```
data = {
  schema: 1,
  month: 'YYYY-MM-01', built_at: timestamptz,
  revenue: {                                       -- U2 (first stage)
    cycles:   [{ id (cycle), client_id, client, project_id, project, category, amount, potential,
                 achieved_calculated, achieved (headline), override {id, adjusted_value, note} | null,
                 closed_not_achieved, added_total, not_priced, billing_status, billed_on,
                 items: [{ id (item), title, kind (plan | added), value,
                           method (explicit | split | added | not_priced | no_amount),
                           in_potential, achieved, closed_not_achieved, approved_at, approved_by }] }],
    projects: [{ id (project), client_id, client, project, category, amount, potential, achieved,
                 override | null, was_due, ready_to_complete, held, billing_status, billed_on }],
    advances: [{ id (advance), project_id, kind (received | returned), amount, on }],
    totals:   { potential, achieved, remaining, closed_not_achieved, advances_received,
                advances_returned, by_client: [{client_id, ...}], by_category: [{category, ...}] }
  },
  expenses: [{ member_id, full_name, approved, paid }],   -- U2; totals per person for the month
  month_summary: [ one object per member: the columns of month_summary(month), §7b ],   -- U2
  -- Added on 22 Dec 2026, same schema number while only keys are added ("As built (every report)" below):
  -- team, people, client_work: Month, Tasks by person and Client work
}
```
- **Stable ids:** every line carries the id of the row it came from (cycle, item, one-time project, advance, override, member), and names are copied beside them as they read at close. "Changed since close" and a correction compare by these ids (WORKFLOWS §7.1), so a renamed client is not a change and a reopened deliverable is.
- **Revenue comes from §7's own views** (`revenue_by_cycle_v` / `app.revenue_cycles`, `item_values_v` / `app.item_values`, `revenue_project_lines_v`, `revenue_advances_v`) for the month, so the snapshot and the live Revenue page share one definition. The block above was the plan; **the exact field names are in "As built (U2)" below**, which wins.
- **Billing status at close** is `billing_status` and `billed_on` on each cycle and one-time line. The live status is read beside it, and both show only when they differ (v3.5 Q13, advisor autopilot 2026-11-25, owner to confirm).
- **Staging (v3.5 Q2, advisor autopilot 2026-11-25, owner to confirm):** U1–U2 built `revenue`, `expenses` and `month_summary`; `team`, `people` and `client_work` came on 22 Dec 2026. A month closed before then gets them through a correction.
- **No raw rows (v3.5 Q3, advisor autopilot 2026-11-25, owner to confirm):** the v3.5 snapshot holds report figures and revenue lines only. The raw rows the AI export needs (attendance, tasks, items) are not in it: exports are deferred (ROADMAP 9.5) and the rows come later via a correction.
- **Expense totals** are read in SQL by the snapshot builder (`app.month_snapshot_build`, internal), per person, approved and paid, for claims with an expense date in the month. `modules/revenue` still imports nothing from `modules/expenses` (ADR-0007 amendment 2026-09-27); the totals reach the app only inside the Owner-only snapshot.

**As built (U2, 25 Nov 2026; migration `v35_month_close`, pgTAP 161).** `app.month_snapshot_build(org, month)` returns exactly this (field names follow the money reads; the line objects are a superset of `revenue_month_read`'s, so the Revenue page can draw a closed month from the same shape):
```
data = {
  schema: 1,
  month: 'YYYY-MM-01',
  revenue: {
    cycles: [{ cycle_id, label, period_start, period_end, client_id, client_name, project_id, project_name,
               category, amount, potential, achieved_calculated, achieved,
               override: { id, calculated_value, adjusted_value, note, by_id, at } | null,
               on_hold, closed_not_achieved, remaining, added_value, added_count, not_priced_count, plan_count,
               done_count, held, billing_status, billed_on, billing_note,
               items: [{ item_id, title, position, kind (plan | added),
                         method (explicit | split | added | not_priced | no_amount | excluded), value,
                         in_potential, achieved, closed_not_achieved, leaf_item_id, leaf_state,
                         approved_at, approved_by }] }],              -- app.revenue_cycles + app.item_values
    projects: [{ project_id, cycle_id, client_id, client_name, project_name, category, state, delivery_date,
                 amount, potential, achieved_calculated, achieved, override | null, on_hold, closed_not_achieved,
                 remaining, was_due, ready_to_complete, held, advances_kept, advances_returned,
                 billing_status, billed_on, billing_note }],          -- revenue_project_lines_v, month = M
    advances: [{ advance_id, event (received | returned), on_date, amount, note, returned, client_id,
                 client_name, project_id, project_name }],            -- revenue_advances_v, month = M
    totals:   { potential, achieved, on_hold, closed_not_achieved, remaining, advances_received, advances_returned,
                by_client: [{ client_id, client_name, potential, achieved, on_hold, closed_not_achieved, remaining }],
                by_category: [{ category, potential, achieved, on_hold, closed_not_achieved, remaining }] },
    remaining_basis: 'open'                                             -- since v35_remaining_open (below)
  },
  expenses: [{ member_id, full_name, approved, approved_count, paid, paid_count }],
  month_summary: [ month_summary(M)'s own columns, one object per row (id = the member) ]
}
```
- **Which lines:** the org's retainer cycles whose `period_start` is in M (as `revenue_month_read`), each valued through `app.revenue_cycles` / `app.item_values` for just those cycles (a carried deliverable stays in its origin cycle); the one-time lines and advance events whose `month` is M. A one-time project's `remaining` is `greatest(potential − achieved, 0)`, as the page's `totalsOf` and `revenue_by_client_month_v`.
- **Totals** are the stored lines summed (cycles and projects together), exactly as the page sums them; the advances apart (`advances_received`, `advances_returned`), never in Achieved.
- **Remaining = open work only (owner decision 3 Dec 2026; migration `v35_remaining_open`).** `remaining` = potential − achieved − on hold − closed not achieved, floored at 0, through v3.6's one definition: each cycle and one-time line is split by `app.revenue_parts(potential, achieved, held, closed_not_achieved)` → `on_hold` (held ? greatest(p − a − c, 0) : 0), `closed_not_achieved` and `remaining` (its open work); the totals, each `by_client` and each `by_category` store the four parts **summed** and `remaining = app.revenue_open(` those summed parts `)`, never a sum of the lines' `remaining` (a line above its potential floors at 0 and would break "the four add up to Potential"). Achieved is not capped (an Adjust can exceed potential; then `remaining` is 0). `app.revenue_cycles`' own `remaining` (potential − achieved) is not copied into the snapshot. `revenue.remaining_basis = 'open'` marks such a document; one without it holds the earlier potential − achieved (built before this migration; none in production, and saved documents are never rewritten). Keys only were added, so `schema` stays 1. pgTAP 161 checks, at every level and line, `remaining = greatest(p − a − h − c, 0)` and `a + h + c + remaining = p` whenever `a + h + c ≤ p`; 164 the one-time lines against the view through `app.revenue_parts`. Intended change: a cancelled one-time line used to keep remaining = its whole potential; it is now closed not achieved, 0 open (say so in the PR body).
- **Expenses:** claims of the org's members with an `expense_date` in M; `approved` = state `approved` (approved, not paid yet: the month summary's expense line, `unpaidTotal`), `paid` = state `paid`; a person with neither is left out. Totals and counts only, never a claim.
- **Deterministic:** every array is ordered by ids and dates only, never by a name (cycles by `period_start, cycle_id`; items, projects, expenses and `month_summary` by their ids; advances by `on_date, event, advance_id`; `by_client` by `client_id`, `by_category` by category), and **`built_at` is not stored** (the row's `closed_at` is the time): the same data always builds the same document (pgTAP 161 compares a stored snapshot with a fresh build). Readers sort for display.
- **Live inputs that read today** stay as the live reads have them: a one-time project still open past its delivery month sits in the current month (`revenue_project_lines_v`), and `month_summary`'s `credits_expired` counts credits expired by today.
- **The builder builds only for an Owner of `org`** (`finance.view` and the caller's organization = `org`, else `FORBIDDEN`): the money views are gated on the caller's `finance.view` and `month_summary()` reads the caller's organization, so it never builds an empty document by mistake. It runs inside the security-definer functions, where the views see every organization, so every read in it is filtered by `org` (pgTAP 161: another org's figures, clients and people never enter). Executable by `service_role` only.
- **`app.first_priced_month(org)`** reads the tables, not the gated views (the reminder, U6, asks from a job with no caller): the earliest `period_start` month of a retainer cycle with `cycle_billing.cycle_amount` set, or the month of a one-time line priced by the view's own rules (the line's month as `revenue_project_lines_v`, `fixed_amount` set and month ≥ `priced_from`); ₹0 counts. pgTAP 161 pins it against the views. `service_role` only.

**As built (every report, 22 Dec 2026; migration `month_close_saves_reports`, pgTAP 220).** Expand-only: three new keys, no column, no stored row touched. `app.month_snapshot_reports(org, month)` builds them, apart from `app.month_snapshot_build` (which stays "the same data builds the same document"), because they also hold what was only true at the moment of the close. `month_close` and `month_correct` store `build || reports`.
```
team: [{ month_summary_v2(M)'s own columns (id = the member),                                -- Month
         hours: month_summary_hours(M)'s columns | null,
         days: [ report_people_days_v2's word for each IST day of M ] | null }],
people: { rows: [ report_people_v2(M)'s columns, open_now and overdue_now of the tasks due by M's    -- Tasks by person
                  end only; without someone who joined after M, unless work of theirs is in it, and without
                  someone who has left and is on the live page for later work alone ],
          late: [ report_task_delays_v2(M)'s columns, for the people in rows (never the Owner's own),
                  without an open task due after M ] },
client_work: {                                                                               -- Client work
  clients: [ report_client_board_v3(M, the month before)'s client rows (no project columns), with
             overdue_earlier (open, overdue and dated before M) in place of overdue_outside and due_next_3_days,
             oldest_overdue_days and stuck of the deliverables dated by M's end only (no stuck_oldest_*; every one,
             where the live lists stop at the 200 longest waits), and on_board: By Admin lists it too (a deliverable
             of M, of the month before or still open from earlier, or a project completed in M); without a client
             first Active after M, unless work of theirs is in it, and without one no longer Active who is on the live
             page for later work alone ],
  admins:  [{ admin_id | null (the Owner's own), sent_back, approve_median_hours, overdue_earlier }] }
```
- **No amount in any of the three**, though the table is money: they are read by `month_saved_report` only, which can name no other key.
- **Order:** `team` keeps the page's (by name, then id), so a closed month reads as it did; the others are by id and sorted by their pages. **The comparison** (`app.month_snapshot_figures`) takes each, and `month_summary` with them, by its id and drops the names, the states, what is only true at the moment and the rows that hold nothing (WORKFLOWS §7.1); a row is compared by the keys it was saved with; `client_work.admins` is not compared (a client's Admin may change; the clients' own rows hold what moved).
- `app.month_report_changes(stored, live)` answers who moved: ids and names. Both helpers are `service_role` only. The builder writes its times in UTC whatever the session's time zone, because they are compared as written.
- **Read back for years:** `modules/attendance` and `modules/reports` check the rows with zod and map them with the live reads' own functions. A key added to one of these reads later must be optional there.

**Functions (WORKFLOWS §7.4 has the checks and paths):**
```
month_close(month date) returns int               months.close; version 1; refused for the current or a later
                                                  month, a month before the first priced month, a closed month
month_correct(month date, note text) returns int  months.close; note 10-500; a full rebuild as version N+1,
                                                  corrects_id = the latest; "Nothing changed" when equal
month_close_read(month date) returns jsonb        finance.view (security definer, its own check; U3): can it be closed, the waiting
                                                  list's counts, the latest snapshot (without team, people and
                                                  client_work), the versions' headers, "Changed since close"
                                                  (revenue lines and totals) and changed_reports: who moved in
                                                  the other three (ids and names)
month_saved_report(month date, report text) returns jsonb
                                                  finance.view + reports.all + attendance.view_all (security
                                                  definer, its own check; 22 Dec 2026): { version, saved_at,
                                                  report } of the latest version, report = team | people |
                                                  client_work (null: not saved with it); null: not closed
month_snapshots_read(month date) returns jsonb    finance.view (security definer, its own check; after the
                                                  v2.5 merge): the Revenue page's light read of an ended month:
                                                  the versions (number, closed_at), the latest version's schema
                                                  and revenue section, and the first priced month
month_close_line() returns jsonb                  finance.view (security definer, its own check; migration
                                                  v35_month_close_line, pgTAP 173): the Reports close line's one
                                                  read: { due: month_close_reminder()'s {month, more} | null,
                                                  last_closed: { month, version, first_closed_at } | null }
month_close_states(last_month date default null) returns jsonb
                                                  finance.view (security definer, its own check; migration
                                                  v35_month_close_states, pgTAP 172): Revenue's six month rows,
                                                  the six IST months ending at last_month (default this one):
                                                  { first_priced_month, months: [{ month, version (latest),
                                                  first_closed_at, potential, achieved (that version's, since
                                                  22 Dec 2026) }] } for the closed ones only; no other part of
                                                  data, no note
app.month_snapshot_build(org_id, month) returns jsonb   internal (service_role only): the document above (U2)
app.first_priced_month(org_id) returns date             internal: the earliest month with a cycle amount or a
                                                  priced one-time line in the org (v3.5 Q1, advisor autopilot
                                                  2026-11-25, owner to confirm); null when nothing is priced
```
**As built (U3, 25 Nov 2026; migration `v35_month_correct`, pgTAP 162–164).** Three more internal helpers, `service_role` only, called only inside `month_correct` and `month_close_read`: `app.month_snapshot_figures(data) returns jsonb` (the document with the keys `client_name`, `project_name`, `title`, `full_name` and `label` removed at every depth: what a correction compares, so a rename alone is "Nothing changed."), `app.month_revenue_changes(org, stored, live, since) returns jsonb` ("Changed since close": revenue lines and totals by stable id, figures only) and `app.month_waiting(org, month, today) returns jsonb` (the waiting list's counts). `month_close_read` is **security definer** with its own `finance.view` check, because its live rebuild calls the builder. The return shapes and the comparison's exact rules are in WORKFLOWS §7.4 "As built (U3)"; the TypeScript twin of the comparison is `changedSinceClose` in `modules/revenue/domain/month-close.ts`.

**pgTAP for v3.5 is numbered from 160** (150 is v2.0.1's and 151 is v6.5's `151_v65_next_booking`).

### 9.x One truth: the shared definitions (v3.1, migration `20261130140000_v31_one_truth`; PRODUCT §2.1)
No table or column changes. New functions (security invoker unless noted; `revoke` from public/anon, `grant` to authenticated and service_role; pgTAP 55, 64, 71, 72 and the contract test 151):
- Row predicates (immutable): `app.task_is_overdue(state, due_at, held_at, now)`, `app.deliverable_status(item_state, planned_date, project_state, project_held_at, today)` → done / overdue / on_track / on_hold / null, and since v3.0.2 `app.deliverable_period_date(planned, period_end, delivery)` and the six-argument `app.deliverable_status(item_state, planned_date, period_date, project_state, project_held_at, today)` → done / on_hold / overdue / **no_date** / on_track (read by `report_*_v2`, `app.deliverables_by_admin` and `app.eod_report_payload`; E1 stays dated-only), `app.attendance_bucket(state, final_status)` → waiting / not_started / the decided status, `app.attendance_is_in(state, final_status, started_at)`.
- Per organisation: `app.decisions_waiting(org)` (jsonb: one count per Approvals group and `total`), `app.tasks_overdue(org, now)` (setof tasks), `app.deliverables_by_admin(org, today)` (per client Admin now: overdue, on_track, on_hold, due_next_3_days, done_today, status behind / at_risk / on_track).
- The morning message: `app.morning_message_payload(org, now)` (version 2), `app.morning_message_title(jsonb)`, `app.morning_message_text(jsonb)`; `public.morning_message_preview()` (security definer, the Owner only). `public.digest_daily` re-created to write it with one push delivery. It is a push only since 23 Dec 2026 (migration `20261223034400_morning_message_push_only`, pgTAP 221: `always_email` off for `owner_digest`, an email of it still waiting recorded `failed` / `push_only`). Its pg_cron row (`digest_daily`, `30 2 * * *` UTC = 08:00 IST), gone since 6.5, is back since v4.10.2 (migration `20261222145526_v4102_morning_message_schedule`); pgTAP 145 lists every pg_cron job.
- Re-created with the same signatures: `app.owner_digest_payload` (overdue by `task_is_overdue`; attendance gains `waiting`, a waiting day is never present), `app.eod_report_payload` (version 2: `strip`, `attendance.counts.in` / `not_started`, a waiting day's status null, tasks in one list, `client_work` per Admin `status`, `pace`, `overdue` group, no `approved`), `app.eod_report_text` (one is singular since migration `eod_report_words`, 23 Dec 2026: "1 task completed"; pgTAP 229), `app.client_work_alerts` (the Owner's E1 escalation and Q9 reminder recorded, not sent). `notification_kinds` descriptions say "deliverables".
- Migration `20261130140505_v31_morning_escalated` (advisor 30 Nov): `app.morning_message_payload` / `_text` re-created; each `behind` row gains `escalated` (overdue deliverables whose E1 notice to that Admin counts and whose `item_overdue_escalate_hours` have passed, read from the notices, never from the escalation row), `told_at` and `told_days` ("Ravi: 3 overdue · 2 escalated (told 2 days ago)"; escalated rows first, the oldest told first).
- Migration `20261130151500_v31_one_truth_yours` (after v3.0.1, advisor 30 Nov): re-creates `app.client_work_alerts` (v3.0.1's body from `20261130134139`, which sorts before v3.1, + v3.1's two edits), `app.eod_report_payload` (v3.1's v2 + v3.0.1's "Yours" attribution from `20261130140244`, which sorts after v3.1, the overdue-now group included), `app.deliverables_by_admin` (an Owner-run client under `admin_id` null, "Yours"), `app.morning_message_payload` (never escalated about an Owner-run client) and `app.morning_message_text` ("Yours"). pgTAP 90 and 151 prove both releases' rules on the final schema.
- **Superseded, still callable (expand-only):** `app.owner_digest_text` (no writer since `digest_daily` writes the morning message; kept for a digest row written before), `public.owner_digest_preview` (the old daily sample; `/diagnostics/digest` shows the weekly one, `/diagnostics/morning` the morning message), `app.client_items_overdue` (already unread). `app.owner_digest_payload` is not superseded: the weekly digest and the morning message's held-back / unreachable lines read it.

### 9x. v3.0 report functions (task 9.3, migration `v30_reports`)
The Owner's reports read four functions; no table is added. Each is `security invoker` (every row policy still decides), `stable`, `search_path = ''`, granted to `authenticated` only, and refuses anyone without `reports.all` with FORBIDDEN through `app.report_window(p_from, p_to)`. That guard also refuses a period that ends before it starts, or is longer than 366 days (VALIDATION; kickoff 9 decision 12), and returns the period as `[start, end)` IST instants. No function reads a money table (invariant 2) or `activity_log`. pgTAP `144` covers each role and every figure.

| Function | Returns, per row |
|---|---|
| `report_people(p_from, p_to)` | `member_id`, `completed` (Owner-approved tasks completed in the period, counted for every active assignee), `on_time` of `owned_completed` (the primary owner's first hand-in ≤ `due_at`), `revision_loops` (send-backs on those tasks), `hand_in_hours` (median, assignment → first hand-in), `ack_lag_hours` (median, notes tapped in the period), `open_now`, `overdue_now` (never a held task). The rows are every active non-Owner member plus anyone with a fact. |
| `report_people_v2(p_from, p_to)` | v3.11 (migration `20261207150000_v311_report_people_v2`), Tasks by person: one row per non-owner member (every active one, and anyone else with a fact in the period): `member_id`, `full_name`, `engagement`, `status`; **each task counted once, for its primary owner**: `due` / `due_done` (due in the IST period, not cancelled, archived or on hold; of those completed), `owned_completed` / `on_time` / `completed_late` (completed in the period with the primary owner an active assignee; first hand-in by `due_at`), `helped` (completed tasks they were on but did not own: shown apart, never summed), `revision_loops` (send-backs on the tasks they own, once per task), `hand_in_hours` (median; a hand-in older than the owner's assignment left out), `noted_in_hours` (median **working hours** from assignment to Task Noted: 10:00–18:00 IST on working days, owner 3 Dec), `open_now` / `overdue_now` (tasks they own; overdue by `app.task_is_overdue` since `20261208090000`: never handed in and waiting, never on hold). `reports.all` only (`app.report_window` first). **Security definer** on the `report_admin_facts_v2` terms (explicit org filters, `search_path ''`, authenticated only; answers with `app.is_working_day` revoked from authenticated). The employees' rows sum to `report_tasks_month` (due, done, on time, late, loops): pgTAP `177`. `report_people` stays (expand-only), no longer read by the app. |
| `report_task_delays_v2(p_from, p_to)` | v3.11 (migration `20261208090000_v311_overdue_one_truth_and_delays`), Tasks by person's "Late and overdue tasks": `task_id`, `title`, `primary_owner_id`, `type_name`, `client_name`, `due_at`, `handed_in_at` (first hand-in), `open` (true: overdue now), `late_reason`. Each task once, on the rows' own terms: completed in the period with the primary owner an active assignee and the first hand-in after the deadline (= `report_people_v2.completed_late`), and overdue now by `app.task_is_overdue` whatever its deadline (= `overdue_now`). At most 500, overdue first. `reports.all` only (`app.report_window` first); security definer, explicit org filters, authenticated only. pgTAP `177` (per person, rows == counts). `report_task_delays` (v3.0, due in the period) stays, no longer read by the app. |
| `report_task_delays(p_from, p_to)` | The tasks due in the period that were handed in after `due_at`, or not handed in and past it (never held, cancelled or archived): `task_id`, `title`, `primary_owner_id`, `type_name`, `client_name` (the label), `due_at`, `handed_in_at`, `open`, `late_reason`. At most 500, by deadline. |
| `report_stage_durations(p_from, p_to)` | Deliverable stages (`project_item_stage_list`, not archived) ticked in the period, **grouped by `lower(btrim(name))`** (R7). Rows with `project_id` null are overall; the others are per project, with `project_name` and `client_name`. Each row gives `ticks`, `median_days` and `longest_days`, counted from the latest earlier tick on the deliverable in stage order, else its cycle's `period_start` (IST), else its `created_at`. `stage_name` is the period's most common spelling of the name, a tie going to one neither all lower case nor all capitals (owner walk, `20261126071201_v30_stage_name_spelling`). |
| `report_client_work(p_from, p_to)` | Per client: `planned` (deliverables planned in the period, not cancelled or carried), `done` and `done_on_time` of those (approved ≤ planned date), `done_in_period`, `overdue_now` (open, past the planned date, project working and not held), `on_hold`, `projects_completed`. Counts only. |
| `report_client_deliverables(p_client_id, p_from, p_to)` | One client, one row (the Owner's summary on the client's page, owner 30 Nov 2026; migration `20261130111159_v30_client_deliverables`): `planned`, `done`, `done_on_time` as above; `pending` (planned and not done, overdue included), `pending_overdue` (of the pending, overdue), `overdue_now`, `on_hold`, `projects_completed`. The same definitions as `report_client_work`. `reports.all` only; counts only. |
| `report_client_work_by_admin(p_from, p_to)` | Reports → Client work "By Admin" (owner 29 Nov 2026; migration `20261130121253_v30_client_work_by_admin`): per client as `report_client_work`, plus `admin_id` (the client's Admin now, null when none), `pending` and `pending_overdue`. The page groups by Admin; the Owner's own clients (null, or run by him since v3.0.1) are one "Yours" group. `reports.all` only; counts only. |
| `report_client_board(p_from, p_to, p_prev_from, p_prev_to, p_client_id default null)` | **What the app reads** for By Admin and the client summary (owner 30 Nov 2026; migration `20261130130850_v30_client_board`). Per client (or one client) with `admin_id` (By Admin puts null and the Owner's own in one "Yours" card, v3.0.1, in `boardByAdmin`): the period's planned split into `done`, `overdue`, `held` and `on_track` (they add up to `planned`), `done_on_time`, `overdue_outside` (overdue planned outside the period, never in that sum), `oldest_overdue_days`, `due_so_far`, `due_next_3_days`, `projects_completed`, and the previous period's `prev_planned`, `prev_done`, `prev_done_on_time`, `prev_open`. Supersedes `report_client_deliverables`, `report_client_work_by_admin` and `report_client_pace` (left in place, unused). `reports.all` only; counts only. |
| `report_work_stuck(p_from, p_to)` | **Where work is stuck** (v3.3, owner 1–2 Dec 2026; migration `20261202044625_v33_where_work_is_stuck`; replaces what Reports → Stage durations read). One read, two kinds of row. `kind = 'stuck'`: open deliverables **now** (item `open`, project `open`/`in_progress`, not held) whose next unticked stage (stage order as `report_stage_durations`, archived stages skipped) has waited **more than 3 days** since the latest earlier tick, else since the cycle's `period_start` (IST) or the item's `created_at`, **whichever is later** (owner, 24 Dec 2026: work added later in a month counted days on which it did not exist; a carried copy, `carried_from_item_id`, was made in its earlier cycle, so its new cycle's start counts; migration `20261224142000_v425_stuck_from_its_own_day`, pgTAP 255; the same expression in all seven reads of "stuck": this one, `report_work_stuck_count`, `report_landing_work`, `report_work_waiting`, `report_client_board_v3`, `report_my_client_board` and `app.month_snapshot_reports`; what a stage took, `report_stage_durations`, is unchanged); oldest first, at most 200; with `client_id`, `client_name`, `project_id`, `project_name`, `cycle_id`, `item_id`, `item_title`, `stage_key`, `stage_name`, `admin_id` / `admin_name` (the client's Admin now) and `waiting_days`. Not tied to the period. `kind = 'stage'`: exactly `report_stage_durations(p_from, p_to)`'s rows. No new column, table or index. `reports.all` only (through `app.report_window`); granted to `authenticated` and `service_role` (refused by the guard), never `anon`. pgTAP `152`. |
| `report_work_stuck_count()` | v3.4 (advisor 3 Dec 2026, migration `20261203070000_v34_work_stuck_count`): the Reports brief's stuck line. `report_work_stuck`'s `kind = 'stuck'` rows counted, without its stage half: `total` (at most 200, as that report) and `red` (waiting 5 days or more, rounded as the report shows). `reports.all` only (through `app.report_window`), security invoker, granted to `authenticated` only. Its `v_window` variable is never read: it exists only so `app.report_window` (the `reports.all` guard) runs first (noted here rather than by editing the applied migration; advisor review, 3 Dec 2026). pgTAP `156` (each role; equal to `report_work_stuck`'s stuck rows; security invoker). |
| `app.revenue_open(p, a, h, c)`, `app.revenue_parts(p, a, held, c)` | v3.6 (owner decision 3 Dec 2026; advisor 3 Dec; migration `20261203085900_v36_revenue_parts`): **the one split** of a revenue line and of a set of lines, used by every Revenue screen and by v3.5's month snapshot. `revenue_parts` → `on_hold` = held ? greatest(p − a − c, 0) : 0, `closed_not_achieved` = c, `open` = `revenue_open(p, a, on_hold, c)` = greatest(p − a − h − c, 0), the screens' **Remaining**. A set of lines (client, category, month) sums a, h and c, then takes `revenue_open` of the sums; per-line opens are never summed. Achieved above Potential (an adjustment, added work): open 0, nothing capped. Immutable, empty `search_path`, `authenticated` and `service_role` (no anon). The app's mirror is `revenueParts` / `remainingOpen` (`modules/revenue/domain/revenue.ts`), unit-tested on the same rows as pgTAP `171`. `app.revenue_cycles`' per-line `remaining` (Potential − Achieved, on hold and closed inside: the line's "open before hold") is unchanged and is no longer shown as "Remaining". |
| `revenue_months_summary(last_month)` | v3.6 (advisor 3 Dec 2026, migration `20261203090000_v36_revenue_months_summary`): the Revenue page's six month rows. Six IST months ending at `last_month` (default this month), oldest first, a month with nothing a row of zeros; per month `potential`, `achieved`, `remaining`, `on_hold`, `closed_not_achieved`, added up as the page adds up one month (`app.revenue_cycles` for the month's retainer cycles + `revenue_project_lines_v`; a project line's Remaining is Potential less Achieved, never below zero; On hold is a held line's Remaining). **The column `remaining` keeps that meaning; the screens show Remaining as Potential − Achieved − On hold − Closed, not achieved** (owner, 3 Dec 2026; WORKFLOWS §6 "Totals", `remainingOpen`). Owner only (`finance.view`, as `revenue_month_read`), security invoker; in `MONEY_NAMES`. pgTAP `157` (each role; each month equals `revenue_month_read`'s own lines). |
| `month_summary_v2(month, member_id)` | v3.6 (advisor 3 Dec 2026, migration `20261203100100_v36_month_summary_v2`): `month_summary` with **`pending_days` numeric**: a `pending_review` day whose choice (`final_status`) is `half_day` counts ½, any other `pending_review` day 1 (the Team card's "2½ not decided", agreeing with the strip's `waiting_half`). Every other column, the people, the gate (`attendance.view_all`) and the security (definer) are `month_summary`'s; a new function because `create or replace` cannot widen an integer column (the `_v2` precedent). The app reads it (`getMonthSummary`); `month_summary` is unchanged. pgTAP `170` (½ and 1, every other column equal to `month_summary`'s for everyone of the month, roles). |
| `report_people_days_v2(p_from, p_to)` | v3.6 speed (the CI speed A/B on #202, 3 Dec 2026: Month's last byte 370 → 1060 ms; migration `20261203100300_v36_report_people_days_v2`): **one row per person**, `(member_id, statuses text[])`, `report_people_days`' words for each IST day from `p_from` in order, so a team up to 1000 people is one call (the row-a-day v1 passed PostgREST's 1000 rows on a large team and was read page after page). The same body, people, words and security as v1 since `20261203100200` (definer, guard first, org filters, authenticated only). The app reads only v2 (`listPeopleDays`); v1 stays (expand-only). pgTAP `158` (v2 equals v1 regrouped, one row per person, a word a day, cross-org, deny). |
| `report_people_days(p_from, p_to)` | v3.6 (advisor 3 Dec 2026, migration `20261203100000_v36_report_people_days`): the day strips (since the locked Reports design, 3 Dec 2026, on **Month**, each person's row; People is tasks only). Per person (`month_summary`'s people: permanent Admins and Crew who mark attendance, joined by `p_to`, not gone before `p_from`) and IST day of the period, `status` in one word: `in`, `late` (decided Present with `late_minutes` > 0), `half`, `leave` (Leave or Comp leave), `absent`, `waiting` (pending_review / awaiting_choice, up to today), `waiting_half` (the same, its choice a half day: the strip's "Half not decided", advisor 3 Dec), `off` (`app.is_working_day` false, nothing on it), `none` (a past working day with nothing), `ahead` (today or later, nothing yet). `reports.all` only (`app.report_window` first); **security definer since `20261203100200_v36_report_people_days_definer`** (the owner's walk, 3 Dec 2026: it called `app.is_working_day` as the caller, and phase-v75's `v75_definer_grants` revokes that helper's execute from authenticated; on the terms of `report_admin_facts_v2`: the guard first, every read filtered by the caller's organization, empty `search_path`, authenticated only, words and dates only). Month reads it for the month shown (its rows' strips, and the working days gone and so far). One row per person and day, so a month passes PostgREST's 1000 rows at about 33 people: the data layer pages (`listPeopleDays`, ordered by `member_id`, `work_date`). Its days are a `materialized` CTE, so `app.is_working_day` runs once a day (inlined it ran once per person and day: ~650 ms for 132 people, now ~5 ms). pgTAP `158` (it runs with `app.is_working_day` revoked from authenticated, as v7.5 leaves it, and checks another organization never appears). |
| `report_landing_work()` | v3.7 (owner-approved Reports landing, advisor 3 Dec 2026, migration `20261203110000_v37_report_landing_work`): the Work card's footer in one read. `total` and `red` exactly as `report_work_stuck_count` (which stays, unused by the page since v3.7: expand-only), plus `unplanned_clients`: Active clients (`state = 'active'`, not archived: the Clients list's Active) with no live deliverable (not cancelled or carried) counted in this IST month by `app.deliverable_period_date`; and the IST month's working days (corrected locked design, advisor 3 Dec 2026): `working_days` (the month), `working_days_gone` (before today), `working_days_so_far` (up to and including today; the Team card's "of so far", the same read, no second one). A working day is one `app.is_working_day` does not call off (`is not false`). `reports.all` only (`app.report_window` first). **Security definer** (v7.5 revokes `app.is_working_day` from `authenticated`): every read filtered by `app.current_org_id()` explicitly, `search_path ''`, authenticated only, counts only. pgTAP `159` (definer, cross-org, working days with the helper revoked). |
| `report_work_waiting()` | **v3.10 Where work is stuck** (Reports redesign locked 3 Dec 2026; advisor approval 7 Dec; migration `20261207120000_v310_report_work_waiting`; pgTAP 176): every open deliverable waiting at a stage now, `report_landing_work`'s scan unchanged (open deliverables of open, unheld projects; the wait at the next unticked stage since the tick before it, else since the cycle's start or the creation, whichever is later, a carried copy the start), one row per stage: `stage_name`, `open` and five age buckets `b_lt1` (<1 d), `b_1_2` (1–<2), `b_2_3` (2–3), `b_3_5` (over 3–<5: stuck, amber), `b_ge5` (≥5 as the landing rounds it: red). Σ(`b_3_5`+`b_ge5`) == the landing's total (below its 200 cap), Σ `b_ge5` == its red. Feeds Waiting by age and Open work by stage. `report_work_stuck_count` is left untouched (expand-only). `reports.all` only (`app.report_window` first); **security definer**, every read filtered by the caller's organization, `search_path ''`, authenticated only. Counts and stage names; never money. |
| `report_tasks_month(p_month)` | v3.7 (migration `20261203110100_v37_report_tasks_month`): the Reports landing's Tasks card, for `p_month`'s IST month. Staff tasks only, and only **employee tasks**: the primary owner's engagement is `permanent` (freelancers stay on People). **Due this month** = `due_at` falls in the IST month, the task is not cancelled, not archived and **not on hold** (held work sits apart, as on the Work card). `due`, `due_done` (of those, completed), `completed_late` (= `owned_completed − on_time`: completed this month, the primary owner an active assignee, first hand-in after `due_at` or never), `on_time` / `owned_completed` (report_people's on time, summed over employees: pgTAP checks Σ) and `prev_on_time` / `prev_owned_completed` (the month before **at the same point**: up to the same working day of that month as today is of this one, or its last working day when it has fewer; a month that has ended compares with the whole month before; the card's "Nov, same point: 84%"), `revision_loops` (send-backs on the tasks completed this month, once per task), `open_top` (jsonb: the two active employees with the most open tasks, counted by primary owner since v3.11 (migration `20261207150100_v311_tasks_month_open_by_owner`; equal to their `report_people_v2.open_now`, pgTAP 177), `{member_id, full_name, open}`, most first, ties by name, only above zero). `reports.all` only (`app.report_window` first, both months). **Security definer** (advisor 3 Dec, on the `report_admin_facts_v2` terms; 190 ms as invoker against 9 ms): every read filtered by the caller's organization, `search_path ''`, authenticated only, counts and full names only. pgTAP `160`. Revision loops are per task here; `report_people` credits a loop to every assignee, so only `owned_completed` and `on_time` are checked against its Σ (aligned in v3.10). |
| `export_record(p_kind, p_mode, p_bytes, p_sections)` | Master export (advisor-approved plan, 3 Dec 2026; migration `20261203160000_export_record`): records that the Owner exported "Everything, for your AI assistant". One `activity_log` row: entity `export`, `entity_id` = the caller's member id, action `exported`, `meta` = `{kind, mode, bytes, sections}` (kind `everything`; mode `full` or `since_last`; at most 20 section names). **Never the content, never an amount** (ADR-0007 amendment 2026-12-03: the text is built in memory and sent only to the Owner's browser). Returns the row's time. `reports.all` only, checked first; security definer, filtered by the caller's organization and member id; authenticated only. pgTAP `174`. |
| `export_state(p_kind)` | Master export: one row, `last_at` = the caller's last export of `p_kind` (null when none; the start of "Since my last export") and `suggest_full` = today is a Monday or the IST month's first or last working day (advisor 3 Dec 2026: the toggle **defaults** to Full then, otherwise to Since my last export; the Owner can switch either way). The export page's one read at load. `reports.all` only; security definer (it calls `app.is_working_day`, which v7.5 revokes from `authenticated`), filtered by the caller's organization and member id. pgTAP `174`. |
| `export_record(p_kind, p_mode, p_action, p_bytes, p_sections)` | Master export review (advisor 3 Dec 2026; migration `20261203170000_export_record_action`): the audit records what the Owner **did** with the text: one `activity_log` row per Copy for AI, Share to… or Download .md, `meta` = `{kind, mode, action, bytes, sections}` (action `copy`, `share` or `download`). **A build alone records nothing**, so `export_state.last_at` ("Last: …" and the start of "Since my last export") moves only when the text left MaxOff. The same guard, checks and security as the four-argument version, which stays (expand-only) and is no longer called. pgTAP `174`. |
| `report_client_board_v3(p_from, p_to, p_prev_from, p_prev_to, p_client_id default null)` | **v3.9 Client work** (Reports redesign locked 3 Dec 2026; migration `20261207090000_v39_client_board_v3`; pgTAP 175): `report_client_board_v2`'s columns plus `admin_name`, `active` (every Active, unarchived client has a row; `planned = 0` is "Nothing planned", the landing's `unplanned_clients` rule), `stuck` (open deliverables waiting more than 3 days at their next stage now: `report_landing_work`'s rule and 200 cap, so Σ stuck == the landing's total), `stuck_oldest_days` and `stuck_oldest_stage`, `sent_back` (reviews rejected in the period, as `report_admin_facts` counts them). With `p_client_id`, one more row per project with a live deliverable in the period (`project_id`, `project_name`, `recurrence`, `delivery_date` and the five parts; they add up to the client's row), so the client page's card is one read. Used by Client work · By client and the client page's Deliverables summary; v2 stays for By Admin and the landing. `reports.all` only (`app.report_window` first); **security definer**, every read filtered by the caller's organization, `search_path ''`, authenticated only. Counts, names and dates; never money. |
| `report_client_board_v2(...)`, `report_client_work_v2(p_from, p_to)` | **v3.0.2, undated deliverables count** (owner 1 Dec 2026; migrations `20261202041500_v302_undated_deliverables`, `20261202050500_v302_client_work_v2`): as `report_client_board` and `report_client_work`, with a deliverable's period date `app.deliverable_period_date(planned_date, cycle.period_end, project.delivery_date)` (dates stay optional), and a `no_date` column: Done + Overdue + No date + On track + On hold = Planned. An undated deliverable still open after its period date is overdue. The v1 functions stay (expand-only, unused). `reports.all` only; counts only. |
| `report_admin_facts(p_from, p_to)` | The By Admin card's facts row (v3.0.2, migration `20261202063000_v302_admin_facts`): per Admin card (`admin_id` null = Yours) `sent_back` (rejections in the period), `approve_median_hours` (done → approved, approved in the period), `escalated` (open escalations now, the morning message's rule via `app.client_items_overdue_due`) and `told_at`. Security definer, `app.report_window` first (`reports.all`), own org only. No money columns, no revenue tables. |
| `report_admin_facts_v2(p_from, p_to)` | v3.4 (owner 2 Dec 2026, migration `v34_admin_facts_v2`): `report_admin_facts`' columns plus the card's next action, undated-aware (`app.deliverable_status` / `app.deliverable_period_date`, IST): `overdue_earlier` (open overdue deliverables whose period date is before `p_from`), `oldest_overdue_*` (the open overdue deliverable with the earliest period date: item, project, cycle, client, title, client name, `oldest_overdue_days` = today − its period date), `next_due_*` (the open on-track deliverable with the earliest planned date from today: item, project, cycle, client, title, client name, `next_due_date`) and `due_this_week` (open on-track deliverables planned from today to Sunday of this IST week). Held projects never count. One row per card with anything to say. Security definer, `app.report_window` first (`reports.all`), own org only. No money. |
| (speed) | Migration `20261202145550_v302_reports_per_client_once` (v3.0.2's same-machine A/B, 2 Dec 2026): `report_client_board_v2` and `report_client_work_v2` keep their signatures and results; `per_client` is materialized (under the row policy the planner looped the aggregate once per client: 2.2 s and 0.57 s on the measure seed), the board's `items` too, and the period window is applied to `planned_date` before the joins. `app.deliverable_period_date` and the six-argument `app.deliverable_status` are PL/pgSQL (ARCHITECTURE §205), immutable, invoker, empty `search_path`. Warm, measure seed: 16 ms and 20 ms (v1: 8 ms and 8 ms). |

**Indexes** (EXPLAIN on `scripts/measure-seed.sql` + `scripts/measure-seed-work.sql`) let the period reach its rows by index, so the row policy runs only on them:
- `tasks_org_completed_at_idx (org_id, completed_at) where state = 'completed'`;
- `tasks_open_due_idx (due_at)` over the tasks with neither `completed_at` nor `cancelled_at`, and `tasks_finished_updated_idx (updated_at desc)` over the rest (migration `20261223160000_task_list_indexes`, pgTAP 239): the task lists' own (ARCHITECTURE §19 "A list asks by its dates");
- `tasks_org_open_idx (org_id, due_at)` over open, unarchived tasks;
- `task_assignees_acknowledged_at_idx`;
- `project_item_stage_list_org_done_at_idx`.

The assignees of each task are read by a correlated subquery. A plain join scans every assignee row through `app.task_visible()`.

### 9.y v3.2 Today (migration `20261201164357_v32_today_behind`)
- `public.deliverables_behind()` → (admin_id, name, overdue, status): the Owner's Today Attention, "Ravi's clients · n overdue". A thin read over v3.1's `app.deliverables_by_admin` (the By Admin rule; admin_id null = the Owner's own, "Yours"), rows with overdue > 0, the caller's organisation, `reports.all` only (anyone else: no row). security definer (`app.deliverables_by_admin` needs `app.org_owner_id`, which members cannot run). pgTAP 154 (renumbered from 152 on 2 Dec 2026: v3.3 holds 152). No table change.

### 9.z App speed (owner 2, 3, 23 and 24 Dec 2026; migrations `app_speed`, `app_speed_seven_days`, `app_speed_laptops`)
How fast each screen opens on the team's phones and laptops, for the Owner's page (Reports → More reports → App speed). **It measures the app, never a person** (the owner's rule: timings only, no name, no role, kept 30 days). How a phone times and sends it: ARCHITECTURE §18.4.
```
app_speed_times      org_id → organizations, day date (IST), version text (the MaxOff version the phone ran),
                     screen text (its pattern, `/tasks/:id`: never an id), answer_ms int (0 to 120000: the tap
                     to the server's first answer, a warm server, what the 300 ms limit is about),
                     openings int > 0; pk (org_id, day, version, screen, answer_ms)
```
```
app_speed_laptop_times  the same columns, checks and key, for laptops
```
- **Phones and laptops are counted apart and never added together**, not even to reach 20 (owner 24 Dec 2026, "Yes, all of it"): a laptop on the office's Wi-Fi answers on other terms. A laptop is a device with a mouse or a trackpad, whatever its window's width; a tablet is neither and is not counted. What a laptop sends and what is kept of it is what stands here for a phone, and the one fact that it was a laptop.
- **No row is anybody's.** It counts the openings that took so many milliseconds on a day; no column says who, which phone, at what time of day, after what or with what else. So it has no id, no timestamp and **no audit trigger** (`activity_log` would name the member).
- **RLS on, no policy, every privilege revoked** from `anon` and `authenticated`: no member reads or writes the table itself, the Owner included, so no request can ask how often a screen was opened.
- **`app_speed_add(p_version, p_times)`** writes it: an active permanent member (else UNAUTHENTICATED), `p_times` an object of screens, each with its list of milliseconds, 1 to 40 times in all (else VALIDATION), today's IST date, nothing about the caller. In the same call it deletes what is older than 30 days (kept: today and the 29 days before). Security definer, `authenticated` only; answers nothing.
- **`app_speed()`** reads it: `reports.all` only (the Owner; FORBIDDEN for anyone else), security definer, the caller's organization, stable. One row per screen and one with `screen` null, every screen together, **only once a release has 20 openings of it** in the last 30 days: `now_ms` (the median since the newest such release), `since` (that release's first day), `before_ms` (the same for the next older one; null: nothing to compare with) and `days` (the last 14 IST days, oldest first: each day's median, null under 20 openings). Never a count. **Twenty openings, for a release and for a day:** under that a median is noise (the runbook's rule), and one or two people's phones could be behind it; a screen with fewer is not even named, for its name would tell that somebody opened it.
- **`app_speed_recent()`** (owner 24 Dec 2026, a day with seven releases) is what v4.28.0's page reads: `app_speed()`'s rows by the same rules and for the same caller, and **where no release has its own 20** the median of the **last 7 days** (today and the six before), every version together, once those are 20; `since` and `before_ms` are null, for a mix of versions is no release and is never compared. By screen, and by the same rule for all of them together. As soon as one release has its own 20, that one is said again. The same limits: nothing under 20, never a count. A function of its own, because the version before (v4.27.0) reads `app_speed()` while v4.28.0 goes out and after a rollback, and its page fails on a `since` that is null; `app_speed()` stays as it was, read by nobody else.
- **What the database itself could still tell** someone with its SQL console, which no role in the app has: rows first written by one sending carry the same hidden transaction number, and the nightly backups (encrypted, 30 days) hold the table as they hold every other.
- A release is a `version`, and the newest has the highest number, whichever phone still runs an older one. A test copy's label (`staging · 36b4b95`) is no number: by the day it was first seen, and after every release.
- **For laptops** `app_speed_add_laptop(p_version, p_times)` writes, by the same checks (`app.app_speed_counted`), and **`app_speed_devices()` is the page's one read**: `app_speed_recent()`'s rows for the phones (`laptop` false) and, by the same rules (`app.app_speed_of`), for the laptops. `app_speed_recent()` stays for the version before, by the same helper. Either kind's sending clears both tables' days past 30.
- pgTAP `233` (the table and `app_speed_add`, each role), `234` (`app_speed`, each role and every figure), `261` (`app_speed_recent`, the same, the last 7 days, and that `app_speed` never answers them) and `260` (laptops, each role, and that the two never mix).

## 10. Key indexes
- Every FK column.
- `tasks(state, due_at)`, `tasks(approving_admin_id, state)`, `tasks(client_id)`, `task_assignees(member_id) where removed_at is null`.
- `attendance_days(work_date, state)`, `leave_requests(state)`, `leave_requests(member_id, start_date, end_date)`.
- `project_items(cycle_id, state)`, `project_cycles(project_id, period_start)`.
- `task_reminders(fire_at) where sent_at is null and cancelled_at is null`.
- `notifications(recipient_id, read_at, created_at desc)`.
- `drive_jobs(state, next_attempt_at)`, `submission_items(archive_state)`, `submission_items(link_state) where kind = 'drive_link'`.
- `activity_log(entity, entity_id, at desc)`, `activity_log(actor_id, at desc)`; since 7B `activity_log_client_work_day_idx (org_id, at)` where the entry is an item's `done` or a project's `completed` (the end-of-day report's Client work reads a day's entries by time).
- Full-text search: `tsvector` generated columns on clients, tasks, projects, items and contacts, with GIN indexes.
