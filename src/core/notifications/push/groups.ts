/**
 * The push notification's large picture (owner decision 2026-10-02). Chrome on Android cannot
 * leave the large-picture slot empty: with no `icon` it draws a grey disc with the first letter of
 * the origin, and the app icon there doubled the M (5A's phone test). So every push carries the
 * **group** of its kind, a name and never a URL; the service worker maps it to one of a few fixed
 * same-origin images (`public/icons/notify/<group>.png`, `scripts/generate-notify-icons.mjs`) and
 * falls back to `other` for a group it does not know. No personal data, no avatar, nothing behind
 * auth. The status-bar `badge` (the white M) is unchanged.
 */
export const NOTIFY_GROUPS = [
  "tasks",
  "approvals",
  "leave",
  "reminders",
  "reports",
  "other",
] as const;
export type NotifyGroup = (typeof NOTIFY_GROUPS)[number];

/**
 * Each notification kind's group (`notification_kinds`). What waits for the reader's decision is
 * `approvals`; the answer to their own request about time off is `leave`; work on a task is
 * `tasks`; nudges and escalations are `reminders` (5.3's included); the rest `other`.
 */
const GROUP_OF_KIND: Readonly<Record<string, NotifyGroup>> = {
  // A task's own life, for the people on it.
  task_assigned: "tasks",
  tasks_handed_over: "tasks",
  task_unassigned: "tasks",
  task_changed: "tasks",
  task_comment: "tasks",
  task_cancelled: "tasks",
  task_reopened: "tasks",
  task_completed: "tasks",
  task_changes_requested: "tasks",
  task_request_converted: "tasks",
  task_request_declined: "tasks",
  // v1.9 W7: a task you are on was put on hold or resumed (quiet: in-app and push, never email).
  task_held: "tasks",
  task_resumed: "tasks",
  // Something waiting for the reader's decision.
  task_submitted: "approvals",
  task_admin_approved: "approvals",
  task_request_created: "approvals",
  approvals_moved: "approvals",
  leave_requested: "approvals",
  extra_work_submitted: "approvals",
  expense_submitted: "approvals",
  // v1.9 W3 (6b.5): the Owner's repeat reminder for what still waits for their approval.
  approval_reminder: "approvals",
  // v1.9 W0 (6b.1): someone asks the Owner to leave early.
  early_leave_requested: "approvals",
  // Time off and the working day: the answers a member gets.
  leave_decided: "leave",
  attendance_decided: "leave",
  absent_proposed: "leave",
  comp_leave_granted: "leave",
  comp_leave_revoked: "leave",
  extra_work_decided: "leave",
  // v1.9 W0 (6b.1): the answer to "Ask to leave early", and the Owner's Stay until.
  early_leave_decided: "leave",
  stay_until_set: "leave",
  // Nudges and escalations (the end-day reminder; 5.3's reminders and escalations).
  end_day_reminder: "reminders",
  // v1.9 W0 (6b.1): "Start your day" at the start time, and the end time after a Stay answer.
  start_day_reminder: "reminders",
  end_time_reminder: "reminders",
  reminder_before_due: "reminders",
  reminder_before_due_last: "reminders",
  reminder_due_now: "reminders",
  reminder_overdue: "reminders",
  reminder_event: "reminders",
  reminder_not_noted: "reminders",
  escalation_not_noted: "reminders",
  escalation_overdue: "reminders",
  // 6b.2: Remind, someone who runs the task asking about it (a nudge).
  task_asked_about: "reminders",
  // v3.13 (owner 8 Dec 2026): the Owner's monthly pay-day reminder (approved claims to pay; no amount).
  expense_pay_day: "reminders",
  // Everything else: client Admins, coordinators, an expense's outcome, an unreachable person.
  client_admin_assigned: "other",
  client_admin_removed: "other",
  coordinator_assigned: "other",
  coordinator_removed: "other",
  coordinator_missing: "other",
  expense_decided: "other",
  // 5.4: someone the Owner cannot reach (about a person, like coordinator_missing).
  member_unreachable: "other",
  // v4.0: the company Google Drive needs the Owner (reconnect, or space running out).
  drive_needs_reconnect: "other",
  drive_space_low: "other",
  // v4.5: the upload link (WORKFLOWS §9). "Mark it done" is the reader's own work; the rest tells
  // the task's Admins (or the Owner) what the uploaders and Google did: information.
  upload_files_received: "tasks",
  upload_not_on_task: "other",
  upload_names_capped: "other",
  upload_stuck: "other",
  upload_said_done: "other",
  upload_looks_finished: "other",
  upload_space_held: "other",
  upload_daily_limit: "other",
  // v5.5: a pasted Google Drive link (WORKFLOWS §5D). "Drive link: …" is something the reader has to
  // do for their task; the rest is what Google or the copying did: information.
  drive_link_needs_you: "tasks",
  drive_link_paused: "other",
  drive_link_no_room: "other",
  drive_link_stuck: "other",
  drive_link_late: "other",
  // v7.5 Q6: never sent (taken back 24 Dec 2026); named so the map stays complete.
  access_refusals: "other",
  // 6.5: the Owner's end-of-day report is ready (its own group: a report, not a nudge).
  eod_report_ready: "reports",
  // 6.5: the weekly digest is email only and never pushed; named so the map stays complete.
  owner_digest_weekly: "other",
  // 7A, client work (kickoff 7 decision 17, amendments B and C). Work handed back or ready to name
  // is the reader's work, like a task's; the rest is information.
  item_rejected: "tasks",
  cycle_generated: "tasks",
  // v3.0.2 (owner 1 Dec 2026): a client's deliverables have no date: the Admin's to give them one.
  deliverables_no_date: "tasks",
  // v3.16 (owner 17 Dec 2026, "Dates first"): every working morning while any have no date, the
  // Admin's to date them; the Owner's notice about an Admin's 2-working-day undated ones.
  deliverables_need_dates: "tasks",
  deliverables_undated_owner: "tasks",
  client_created: "other",
  project_created: "other",
  project_completed: "other",
  project_cancelled: "other",
  project_reopened: "other",
  // v1.9 W7: the Owner put a project of your client on hold, or resumed it (information).
  project_held: "other",
  project_resumed: "other",
  item_cancelled: "other",
  // v2.5 (kickoff 9 Q3): the Owner is told an added deliverable is not priced in a priced month.
  deliverable_not_priced: "other",
  carry_decided: "other",
  // 7A: the client's Admin decides unfinished items (issue #56 Q2): waiting for their decision.
  items_to_decide: "approvals",
  // v4.16 (owner 23 Dec 2026): the client's Admin, 08:00 on a deliverable's planned day.
  reminder_item_due_today: "reminders",
  reminder_item_overdue: "reminders",
  escalation_item_overdue: "reminders",
  escalation_cycle_undecided: "reminders",
  escalation_delivery_missed: "reminders",
  // Amendment C Q9: the Owner's own client (no Admin) past its delivery date.
  reminder_delivery_missed: "reminders",
};

/** The group a push for this kind carries; the quiet-hours summary and an unknown kind are `other`. */
export function notifyGroupFor(kind: string, isSummary = false): NotifyGroup {
  if (isSummary) return "other";
  return Object.hasOwn(GROUP_OF_KIND, kind) ? GROUP_OF_KIND[kind]! : "other";
}

/** Every kind the map names (for the test that keeps it in step with `notification_kinds`). */
export const GROUPED_KINDS: readonly string[] = Object.keys(GROUP_OF_KIND);
