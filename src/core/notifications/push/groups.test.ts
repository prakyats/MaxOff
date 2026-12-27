import { describe, expect, it } from "vitest";

import { GROUPED_KINDS, NOTIFY_GROUPS, notifyGroupFor } from "./groups";

/** The kinds `notification_kinds` holds today (5A, 5.3, 5.4, 6.5, 7A, amendment C's escalations and Q9's reminder, 6b.2's Remind, v1.9 W3's approval reminder, v1.9 W0's five working-hours kinds, v1.9 W7's four On hold kinds, v2.5's not-priced notice, v3.0.2's no-date nudge, v3.16's two dates notices, v4.16's due-today reminder, v3.13's pay-day reminder, v4.0's two Drive kinds, v4.5's eight upload-link kinds, v5.5's five pasted-link kinds and v7.5's access_refusals; the email-only digest is never pushed); a new kind falls back to `other` until mapped. */
const KINDS = [
  "absent_proposed",
  "access_refusals",
  "approval_reminder",
  "approvals_moved",
  "attendance_decided",
  "carry_decided",
  "client_admin_assigned",
  "client_admin_removed",
  "client_created",
  "comp_leave_granted",
  "comp_leave_revoked",
  "coordinator_assigned",
  "coordinator_missing",
  "coordinator_removed",
  "cycle_generated",
  "deliverable_not_priced",
  "deliverables_need_dates",
  "deliverables_no_date",
  "deliverables_undated_owner",
  "drive_link_late",
  "drive_link_needs_you",
  "drive_link_no_room",
  "drive_link_paused",
  "drive_link_stuck",
  "drive_needs_reconnect",
  "drive_space_low",
  "early_leave_decided",
  "early_leave_requested",
  "end_day_reminder",
  "end_time_reminder",
  "eod_report_ready",
  "escalation_cycle_undecided",
  "escalation_delivery_missed",
  "escalation_item_overdue",
  "escalation_not_noted",
  "escalation_overdue",
  "expense_decided",
  "expense_pay_day",
  "expense_submitted",
  "extra_work_decided",
  "extra_work_submitted",
  "item_cancelled",
  "item_rejected",
  "items_to_decide",
  "leave_decided",
  "leave_requested",
  "member_unreachable",
  "owner_digest_weekly",
  "project_cancelled",
  "project_completed",
  "project_created",
  "project_held",
  "project_reopened",
  "project_resumed",
  "reminder_before_due",
  "reminder_before_due_last",
  "reminder_delivery_missed",
  "reminder_due_now",
  "reminder_event",
  "reminder_item_due_today",
  "reminder_item_overdue",
  "reminder_not_noted",
  "reminder_overdue",
  "start_day_reminder",
  "stay_until_set",
  "task_admin_approved",
  "task_asked_about",
  "task_assigned",
  "task_cancelled",
  "task_changed",
  "task_changes_requested",
  "task_comment",
  "task_completed",
  "task_held",
  "task_reopened",
  "task_request_converted",
  "task_request_created",
  "task_request_declined",
  "task_resumed",
  "task_submitted",
  "task_unassigned",
  "tasks_handed_over",
  "upload_daily_limit",
  "upload_files_received",
  "upload_looks_finished",
  "upload_names_capped",
  "upload_not_on_task",
  "upload_said_done",
  "upload_space_held",
  "upload_stuck",
];

describe("notifyGroupFor (the push's large picture, owner 2026-10-02)", () => {
  it("names every kind there is, each in one of the five groups", () => {
    expect([...GROUPED_KINDS].sort()).toEqual(KINDS);
    for (const kind of KINDS) expect(NOTIFY_GROUPS).toContain(notifyGroupFor(kind));
  });

  it("groups by what the reader does with it", () => {
    expect(notifyGroupFor("task_assigned")).toBe("tasks");
    expect(notifyGroupFor("task_comment")).toBe("tasks");
    expect(notifyGroupFor("task_submitted")).toBe("approvals");
    expect(notifyGroupFor("leave_requested")).toBe("approvals");
    expect(notifyGroupFor("expense_submitted")).toBe("approvals");
    expect(notifyGroupFor("leave_decided")).toBe("leave");
    expect(notifyGroupFor("attendance_decided")).toBe("leave");
    expect(notifyGroupFor("end_day_reminder")).toBe("reminders");
    // 5.3: every reminder and escalation is the alarm clock.
    for (const kind of KINDS.filter((k) => /^(reminder|escalation)_/.test(k))) {
      expect(notifyGroupFor(kind)).toBe("reminders");
    }
    // 6b.2: Remind is a nudge too.
    expect(notifyGroupFor("task_asked_about")).toBe("reminders");
    expect(notifyGroupFor("coordinator_missing")).toBe("other");
    expect(notifyGroupFor("member_unreachable")).toBe("other");
    // 6.5: the report is its own group; the weekly digest is never pushed (email only).
    expect(notifyGroupFor("eod_report_ready")).toBe("reports");
    expect(notifyGroupFor("owner_digest_weekly")).toBe("other");
    // v1.9 W7: a hold on your task is about your work; a project's hold is information.
    expect(notifyGroupFor("task_held")).toBe("tasks");
    expect(notifyGroupFor("task_resumed")).toBe("tasks");
    expect(notifyGroupFor("project_held")).toBe("other");
    expect(notifyGroupFor("project_resumed")).toBe("other");
    // v4.5: "Files received: mark it done" is the reader's work; the other upload notices inform.
    expect(notifyGroupFor("upload_files_received")).toBe("tasks");
    expect(notifyGroupFor("upload_stuck")).toBe("other");
    // v5.5: a pasted link that needs somebody is their work on the task; what Google did informs.
    expect(notifyGroupFor("drive_link_needs_you")).toBe("tasks");
    expect(notifyGroupFor("drive_link_paused")).toBe("other");
  });

  it("the quiet-hours summary and an unknown or inherited name are other", () => {
    expect(notifyGroupFor("task_assigned", true)).toBe("other");
    expect(notifyGroupFor("summary")).toBe("other");
    expect(notifyGroupFor("something_new")).toBe("other");
    expect(notifyGroupFor("constructor")).toBe("other");
    expect(notifyGroupFor("__proto__")).toBe("other");
  });
});
