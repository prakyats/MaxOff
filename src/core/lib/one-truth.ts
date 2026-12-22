/**
 * "One truth" (v3.1, owner-approved 30 Nov 2026; PRODUCT §2.1, `docs/handoff/one-truth-spec.md`): one
 * definition per word for the screens, the twin of the SQL functions every report, email and
 * notification reads. Each mirrors its SQL twin exactly; `src/core/lib/one-truth.test.ts` and the pgTAP
 * contract test (`supabase/tests/150_one_truth_contract.test.sql`) hold them together. Pure: no
 * module, React or clock (the caller passes `now` / `today`).
 */

/** The states a task is still with its people in (to do, in progress, changes requested). */
export const TASK_WORK_STATES = ["todo", "in_progress", "changes_requested"] as const;

/**
 * **Overdue** (tasks), `app.task_is_overdue`: still with its people, not held, deadline passed. A task
 * handed in (submitted, admin approved) waits for a decision: "waiting for you", never overdue. Nor is one
 * whose Drive link was pasted before the deadline while Google copies it (v5.5, `tasks.copying_since`: the
 * SQL callers pass it where they pass the hold).
 */
export function isTaskOverdue(
  task: {
    state: string;
    dueAt: string | null;
    heldAt?: string | null;
    copyingSince?: string | null;
  },
  now: Date,
): boolean {
  return (
    (TASK_WORK_STATES as readonly string[]).includes(task.state) &&
    !task.heldAt &&
    !task.copyingSince &&
    task.dueAt !== null &&
    Date.parse(task.dueAt) < now.getTime()
  );
}

/**
 * **Late** (a task being marked done), as `task_submit_done` judges it: past the deadline by the clock, or, with a pasted
 * Drive link in the version, by when the version was all there (v5.5, `judgedAt`), never by how long Google takes
 * to copy it.
 */
export function isLateNow(task: { dueAt: string; judgedAt: string | null }, now: Date): boolean {
  const at = task.judgedAt ? Math.min(Date.parse(task.judgedAt), now.getTime()) : now.getTime();
  return at > Date.parse(task.dueAt);
}

export type DeliverableStatus = "done" | "overdue" | "on_track" | "on_hold";

/**
 * A deliverable's status, `app.deliverable_status`: done (done or approved, one step since D3); on hold
 * (open, its project held); overdue (open, project open or in progress and not held, planned date
 * before today); on track (any other open one). Cancelled and carried: null (not counted). Done +
 * Overdue + On track + On hold = Planned.
 */
export function deliverableStatus(
  item: {
    state: string;
    plannedDate: string | null;
    projectState: string;
    projectHeldAt: string | null;
  },
  today: string,
): DeliverableStatus | null {
  if (item.state === "done" || item.state === "approved") return "done";
  if (item.state !== "open") return null;
  if (item.projectHeldAt) return "on_hold";
  if (
    (item.projectState === "open" || item.projectState === "in_progress") &&
    item.plannedDate !== null &&
    item.plannedDate < today
  ) {
    return "overdue";
  }
  return "on_track";
}

export type AttendanceBucket =
  "waiting" | "not_started" | "present" | "leave" | "half_day" | "comp_leave" | "absent";

/**
 * **Waiting** (attendance), `app.attendance_bucket`: a day waiting for the Owner is "waiting", never
 * present or absent by its choice or the system's proposal; a day with no choice is "not_started".
 */
export function attendanceBucket(day: {
  state: string;
  finalStatus: string | null;
}): AttendanceBucket | null {
  if (day.state === "pending_review") return "waiting";
  if (day.state === "awaiting_choice") return "not_started";
  return (day.finalStatus as AttendanceBucket | null) ?? null;
}

/** Today's **In**, `app.attendance_is_in`: started and not decided away (waiting counts as In). */
export function attendanceIsIn(day: {
  state: string;
  finalStatus: string | null;
  startedAt: string | null;
}): boolean {
  return (
    day.startedAt !== null &&
    (day.state === "pending_review" ||
      day.finalStatus === "present" ||
      day.finalStatus === "half_day")
  );
}
