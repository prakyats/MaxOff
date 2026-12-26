import { isTaskOverdue } from "@/core/lib/one-truth";
import { formatDateTime, formatTime, lateWords } from "@/core/time";

import type {
  MemberRole,
  PeopleIndex,
  Task,
  TaskAssignee,
  TaskReview,
  TaskState,
  TaskTypeKind,
} from "./types";

/**
 * What a task page shows and offers (4.4; PRODUCT §4.6, WORKFLOWS §3, PERMISSIONS §3, ADR-0013).
 * Pure, so the rules are unit-tested; the transition functions decide again on every tap.
 */

export const FINAL_STATES: readonly TaskState[] = ["completed", "cancelled"];
/** Where assignees work: from `submitted` on the task is locked for them (WORKFLOWS §3.1). */
export const WORK_STATES: readonly TaskState[] = ["todo", "in_progress", "changes_requested"];

export function isFinal(state: TaskState): boolean {
  return FINAL_STATES.includes(state);
}

export function isLocked(state: TaskState): boolean {
  return !WORK_STATES.includes(state);
}

/** What says whether a task is overdue: its deadline, its state, and what stops its clock. */
export type DueTask = Pick<Task, "dueAt" | "state"> & {
  heldAt?: string | null;
  copyingSince?: string | null;
};

/**
 * Overdue is derived, never a state (v3.1 one truth, `isTaskOverdue` / `app.task_is_overdue`): still
 * with its people, past the deadline, not On hold. A task handed in waits for a decision and is never
 * overdue; a held task's clocks stop (v1.9 W7), and Google's time copying a link pasted in time is
 * nobody's lateness (v5.5).
 */
export function isOverdue(task: DueTask, now: Date): boolean {
  return isTaskOverdue(task, now);
}

/**
 * A late task's chip, "3 h late" / "2 days late" (PP-tasks-2: the words of the Owner's Today
 * risks, never a bare "Overdue"), or null when it is not overdue.
 */
export function lateLabel(task: DueTask, now: Date): string | null {
  return isOverdue(task, now) ? lateWords(now.getTime() - Date.parse(task.dueAt)) : null;
}

/**
 * A task waiting for the final approval, in the words of the one who gives it (the Owner's Today
 * refresh, owner 2026-10-09): after the approving Admin's approval, "Admin approved · needs you";
 * with no Admin step (none, or skipped), "Needs you". Everyone else still reads "Checked" /
 * "Waiting for approval".
 */
export const FINAL_APPROVER_LABELS = {
  afterAdmin: "Admin approved · needs you",
  direct: "Needs you",
} as const;

/**
 * The state as a short word for the badge. `admin_approved` reads by its Admin step, and, for the
 * viewer who gives the final approval (`tasks.approve_final`, the Owner), as what it asks of them.
 */
export function stateLabel(
  task: Pick<Task, "state" | "adminStep">,
  viewer: { finalApprover: boolean } = { finalApprover: false },
): string {
  if (task.state === "admin_approved" && viewer.finalApprover) {
    return task.adminStep === "required"
      ? FINAL_APPROVER_LABELS.afterAdmin
      : FINAL_APPROVER_LABELS.direct;
  }
  switch (task.state) {
    case "todo":
      return "To do";
    case "in_progress":
      return "In progress";
    case "submitted":
      return "Waiting for check";
    case "admin_approved":
      return task.adminStep === "required" ? "Checked" : "Waiting for approval";
    case "changes_requested":
      return "Changes requested";
    case "completed":
      return "Completed";
    case "cancelled":
      return "Cancelled";
  }
}

/** "Due Thu 1 Oct, 6:00 pm". */
export function deadlineLabel(dueAt: string): string {
  return `Due ${formatDateTime(dueAt, "EEE d MMM")}`;
}

export function activeAssignees<T extends Pick<TaskAssignee, "removedAt">>(
  assignees: readonly T[],
): T[] {
  return assignees.filter((assignee) => assignee.removedAt === null);
}

/**
 * The approving Admin is on the task: themselves, or through a freelancer they coordinate (Kickoff 4
 * decision 34). Their check is skipped then (WORKFLOWS §3.1, `app.task_approver_on_task`).
 */
function approverOnTask(
  task: Pick<Task, "approvingAdminId">,
  assignees: readonly TaskAssignee[],
  people: PeopleIndex,
): boolean {
  const admin = task.approvingAdminId;
  if (admin === null) return false;
  return activeAssignees(assignees).some(({ memberId }) => {
    const person = people[memberId];
    return (
      memberId === admin || (person?.engagement === "freelance" && person.coordinatorId === admin)
    );
  });
}

/**
 * The others on a task, for the lines that name somebody else: never the viewer, nor a freelancer
 * they coordinate, whom they answer for themselves (ADR-0013: what is sent to one reaches their
 * coordinator, and nobody is told of their own tap).
 */
export function othersOn<T extends Pick<TaskAssignee, "memberId" | "removedAt">>(
  assignees: readonly T[],
  viewer: Pick<TaskViewer, "id" | "coordinates">,
): T[] {
  return activeAssignees(assignees).filter(
    ({ memberId }) => memberId !== viewer.id && !viewer.coordinates.includes(memberId),
  );
}

/**
 * Who the Admin step belongs to, and whether it will be skipped (the approver is on the task). A
 * task whose primary owner is the Owner (`ownerId`) completes on the Owner's Done (6b.2): nobody
 * checks or approves it.
 */
export function routeLine(
  task: Pick<Task, "approvingAdminId" | "adminStep" | "primaryOwnerId">,
  assignees: readonly TaskAssignee[],
  people: PeopleIndex,
  nameOf: (id: string) => string,
  ownerId: string | null = null,
): string {
  if (ownerId !== null && task.primaryOwnerId === ownerId) {
    return "The Owner's own task: Done completes it, with no check or approval";
  }
  if (!task.approvingAdminId) return "The Owner approves it";
  if (task.adminStep === "skipped" || approverOnTask(task, assignees, people)) {
    return `The Owner approves it (${nameOf(task.approvingAdminId)} is on the task, so no Admin check)`;
  }
  return `${nameOf(task.approvingAdminId)} checks it, then the Owner approves it`;
}

/** "Asha", "Asha and Ravi", "Asha, Ravi and 2 more". */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  if (names.length === 3) return `${names[0]}, ${names[1]} and ${names[2]}`;
  return `${names[0]}, ${names[1]} and ${names.length - 2} more`;
}

/**
 * Where a task stands while nothing waits for the viewer, in as few words as it takes (the final
 * task page, owner 22 Dec 2026): "Rohan marks it done", "Waiting for Sneha to note it", "Back with
 * Rohan". The state is the chip's own word, so it isn't said again, and a finished task says
 * nothing. `nameOf` answers "you" for the viewer. When whoever leads it has left nobody can mark it done, so that
 * is what the Owner and Admins read (the leaving list, 26 Dec 2026).
 */
export function standingLine(
  task: Pick<Task, "state" | "approvingAdminId" | "primaryOwnerId">,
  assignees: readonly TaskAssignee[],
  nameOf: (id: string) => string,
  /** Whoever leads it has left, for a reader who may know it; `choose`: they can give it a new lead. */
  leadLeft: "choose" | "say" | null = null,
): string | null {
  const primary = nameOf(task.primaryOwnerId);
  if (leadLeft && WORK_STATES.includes(task.state)) {
    return `${capitalise(primary)} has left.${leadLeft === "choose" ? " Choose who leads it." : ""}`;
  }
  switch (task.state) {
    case "todo":
    case "in_progress": {
      const notNoted = activeAssignees(assignees).filter((a) => a.acknowledgedAt === null);
      if (notNoted.length > 0) {
        return `Waiting for ${joinNames(notNoted.map((a) => nameOf(a.memberId)))} to note it`;
      }
      return primary === "you" ? "You mark it done" : `${capitalise(primary)} marks it done`;
    }
    case "submitted":
      return task.approvingAdminId
        ? `Waiting for ${nameOf(task.approvingAdminId)} to check it`
        : "Waiting for the Owner's approval";
    case "admin_approved":
      return "Waiting for the Owner's approval";
    case "changes_requested":
      return `Back with ${primary}`;
    case "completed":
    case "cancelled":
      return null;
  }
}

/** Which of the others (`othersOn`) hasn't noted it, for whoever has a step of their own. */
export function notNotedLine(
  others: readonly Pick<TaskAssignee, "memberId" | "acknowledgedAt">[],
  nameOf: (id: string) => string,
): string | null {
  const missing = others.filter((a) => a.acknowledgedAt === null);
  if (missing.length === 0) return null;
  return missing.length === 1
    ? `${nameOf(missing[0]?.memberId ?? "")} hasn't noted it`
    : `${missing.length} haven't noted it`;
}

/**
 * Why the version now with the reviewers came late, or null when it came in time: the task keeps the
 * reason of an earlier late one (`tasks.late_reason`), which says nothing about this one. The latest
 * hand-in's own entry decides; a history read that stops before it leaves the reason standing.
 */
export function lateReasonNow(
  task: Pick<Task, "lateReason">,
  activity: readonly {
    entity: string;
    action: string;
    at: string;
    meta: Record<string, unknown>;
  }[],
): string | null {
  let latest: { at: number; late: boolean } | null = null;
  for (const entry of activity) {
    if (entry.entity !== "tasks" || typeof entry.meta.late !== "boolean") continue;
    if (entry.action !== "submitted" && entry.action !== "completed") continue;
    const at = Date.parse(entry.at);
    if (latest === null || at > latest.at) latest = { at, late: entry.meta.late };
  }
  return latest === null || latest.late ? task.lateReason : null;
}

/**
 * Why each version that came late did, from its own line of the history. A line keeps only what changed,
 * so the same words given again are in the one before it.
 */
export function lateReasonsByVersion(
  activity: readonly {
    entity: string;
    action: string;
    at: string;
    new: Record<string, unknown>;
    meta: Record<string, unknown>;
  }[],
): Record<number, string> {
  const byVersion: Record<number, string> = {};
  let reason: string | null = null;
  for (const entry of [...activity].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) {
    if (entry.entity !== "tasks" || typeof entry.meta.late !== "boolean") continue;
    if (entry.action !== "submitted" && entry.action !== "completed") continue;
    if (typeof entry.new.late_reason === "string") reason = entry.new.late_reason.trim() || null;
    const { version, late } = entry.meta;
    if (late && reason !== null && typeof version === "number") byVersion[version] = reason;
  }
  return byVersion;
}

/** A step that ends with the task somewhere else: handed in, approved or sent back. */
export type AnsweredStep = "done" | "approved" | "rejected";

/**
 * Where the task is once `step` has been answered, for the moment before its refreshed page is in
 * (the owner's walk, 18 Dec 2026: the old status and its live buttons stayed 3 to 5 seconds after
 * Approve). The database has decided by then; the refreshed page replaces this. `completes`: the
 * Owner's own task, which Done completes (6b.2). `review`: the step the viewer decided.
 */
export function taskAfter(
  task: Pick<Task, "state" | "adminStep" | "approvingAdminId" | "primaryOwnerId">,
  assignees: readonly TaskAssignee[],
  people: PeopleIndex,
  step: AnsweredStep,
  by: { completes: boolean; review: "admin" | "owner" | null },
): Pick<Task, "state" | "adminStep" | "approvingAdminId" | "primaryOwnerId"> {
  if (step === "rejected") return { ...task, state: "changes_requested" };
  if (step === "approved") {
    return by.review === "admin"
      ? { ...task, state: "admin_approved", adminStep: "required" }
      : { ...task, state: "completed" };
  }
  if (by.completes) return { ...task, state: "completed" };
  // The Admin step is skipped without an approving Admin, or with one who is on the task (§3.1).
  return task.approvingAdminId !== null && !approverOnTask(task, assignees, people)
    ? { ...task, state: "submitted", adminStep: "required" }
    : { ...task, state: "admin_approved", adminStep: "skipped" };
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Who asked for changes, by name: a reviewer is always in the viewer's directory (Kickoff 4
 * decision 21). "Someone" only covers a read that raced.
 */
export function reviewerName(
  review: Pick<TaskReview, "reviewerId">,
  names: Readonly<Record<string, string>>,
): string {
  return names[review.reviewerId] ?? "Someone";
}

/** The reason of the latest rejection, shown while the task is back with its assignees. */
export function latestChangeRequest(reviews: readonly TaskReview[]): TaskReview | null {
  const rejections = reviews
    .filter((review) => review.decision === "rejected")
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return rejections[0] ?? null;
}

/** The person acting, and who for: `null` = themselves; an id = the freelancer they act for. */
export type ActingFor = { onBehalfOf: string | null };

export type TaskViewer = {
  id: string;
  role: MemberRole;
  /** The freelancers this member coordinates now (ADR-0013; `coordinated_freelancers`). */
  coordinates: readonly string[];
};

/** What the viewer may do with the task now. Every entry is decided again by the database. */
export type TaskActions = {
  /** "Task Noted": the viewer's own, and each freelancer's they coordinate, still missing. */
  note: ActingFor[];
  /** todo → in_progress (optional; implies no acknowledgement). */
  start: ActingFor | null;
  /**
   * The primary owner's Done (or their coordinator's). `again` after changes were requested;
   * `completes` when the Owner is the primary owner: Done completes the task at once (6b.2).
   */
  done: (ActingFor & { again: boolean; completes: boolean }) | null;
  /** Stage ticks, while the task is with its assignees. */
  tick: ActingFor | null;
  /**
   * Whose part of the hand-in the viewer handles, in any state, on hold too: files are added, left
   * out and put back for them. `marksDone` when that is the primary owner's.
   */
  handin: ActingFor & { marksDone: boolean };
  /** The review step the viewer decides, if any. */
  review: "admin" | "owner" | null;
  /** The Owner past a waiting Admin step: remove the approver, then decide (4A mechanics 5). */
  takeOver: boolean;
  /** The task's creator, approving Admin or the Owner (PERMISSIONS §3). */
  manage: { edit: boolean; cancel: boolean; reopen: boolean; stages: boolean };
  /** The Owner's approver change (`task_set_approver`). */
  changeApprover: boolean;
  /**
   * Remind (6b.2, `task_remind`): the task's creator, its approving Admin or the Owner, while the
   * task is with its people and someone else is on it. The once-an-hour rule is the database's
   * (and `remindAgainAt`'s).
   */
  remind: boolean;
  /** Comments: always as oneself; also for each freelancer on the task the viewer coordinates. */
  commentFor: string[];
};

/**
 * The actions a viewer has on a task (4.4). `people` says who is a freelancer; `assignees`
 * includes removed rows (ignored here).
 */
export function taskActions(
  task: Pick<Task, "state" | "primaryOwnerId" | "approvingAdminId" | "createdBy"> & {
    heldAt?: string | null;
  },
  assignees: readonly TaskAssignee[],
  people: PeopleIndex,
  viewer: TaskViewer,
): TaskActions {
  const active = activeAssignees(assignees);
  const final = isFinal(task.state);
  // v1.9 W8: a held task's work waits (Start, Done, ticks and Remind are refused until the
  // resume, `app.on_hold_guard`); Task Noted, comments, edits and Cancel stay.
  const held = Boolean(task.heldAt);
  const locked = isLocked(task.state) || held;
  const own = active.find((a) => a.memberId === viewer.id) ?? null;
  // The freelancers on this task the viewer coordinates now, the primary owner first.
  const coordinated = active
    .filter(
      (a) =>
        people[a.memberId]?.engagement === "freelance" && viewer.coordinates.includes(a.memberId),
    )
    .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
  const worker: ActingFor | null = own
    ? { onBehalfOf: null }
    : coordinated[0]
      ? { onBehalfOf: coordinated[0].memberId }
      : null;

  // The primary owner's coordinator hands in for them even when on the task too, as for Done below.
  const handinFor = coordinated.some((a) => a.memberId === task.primaryOwnerId)
    ? task.primaryOwnerId
    : own
      ? null
      : (coordinated[0]?.memberId ?? null);

  const note: ActingFor[] = [];
  if (!final) {
    if (own && own.acknowledgedAt === null) note.push({ onBehalfOf: null });
    for (const freelancer of coordinated) {
      if (freelancer.acknowledgedAt === null) note.push({ onBehalfOf: freelancer.memberId });
    }
  }

  let done: TaskActions["done"] = null;
  if (!locked) {
    const again = task.state === "changes_requested";
    if (task.primaryOwnerId === viewer.id && own) {
      done = { onBehalfOf: null, again, completes: viewer.role === "owner" };
    } else if (coordinated.some((a) => a.memberId === task.primaryOwnerId)) {
      done = { onBehalfOf: task.primaryOwnerId, again, completes: false };
    }
  }

  let review: TaskActions["review"] = null;
  if (
    task.state === "submitted" &&
    viewer.role === "admin" &&
    task.approvingAdminId === viewer.id &&
    !own &&
    // Kickoff 4 decision 34: coordinating a freelancer on the task counts as being on it.
    coordinated.length === 0
  ) {
    review = "admin";
  } else if (task.state === "admin_approved" && viewer.role === "owner") {
    review = "owner";
  }

  const isManager =
    viewer.role === "owner" ||
    (viewer.role === "admin" &&
      (task.createdBy === viewer.id || task.approvingAdminId === viewer.id));

  return {
    note,
    start: task.state === "todo" && !held ? worker : null,
    done,
    tick: locked ? null : worker,
    handin: {
      onBehalfOf: handinFor,
      marksDone: (handinFor ?? viewer.id) === task.primaryOwnerId,
    },
    review,
    takeOver:
      viewer.role === "owner" && task.state === "submitted" && task.approvingAdminId !== null,
    manage: {
      edit: isManager && !final,
      cancel: isManager && !final,
      reopen: isManager && final,
      // Add, remove and reorder (6b.18, owner 2026-10-15: the stages are moved only by whoever may
      // edit the task; Crew never, an assignee or the primary owner included).
      stages: isManager && !final,
    },
    changeApprover: viewer.role === "owner" && !final,
    // Someone else to ask: a reminder never reaches the one who sends it (`othersOn`).
    remind: isManager && !locked && othersOn(active, viewer).length > 0,
    commentFor: coordinated.map((a) => a.memberId),
  };
}

/** "Ravi for Asha" when someone acted for a freelancer; else the actor's name. */
export function actorPair(actorName: string, onBehalfOfName: string | null): string {
  return onBehalfOfName ? `${actorName} for ${onBehalfOfName}` : actorName;
}

/**
 * The pair from ids: "Ravi for Asha". Whoever acted on a task and the freelancer they acted for
 * are both in every viewer's directory (Kickoff 4 decision 21), so both are named; "Someone" and
 * "a freelancer" only cover a read that raced, and "MaxOff" an entry with no actor.
 */
export function pairName(
  names: Readonly<Record<string, string>>,
  actorId: string | null,
  onBehalfOf: string | null,
): string {
  const forName = onBehalfOf ? (names[onBehalfOf] ?? "a freelancer") : null;
  const actor = actorId ? (names[actorId] ?? "Someone") : "MaxOff";
  return actorPair(actor, forName);
}

/** An event type carries an event date, optional times and a purpose (4A mechanics 6). */
export function isEventKind(kind: TaskTypeKind | undefined): boolean {
  return kind === "event";
}

/** Remind's limit (6b.2, `task_remind`): one reminder an hour per task, whoever sends it. */
export const REMIND_EVERY_MS = 60 * 60 * 1000;

/**
 * When Remind can be used again: an hour after the task's newest `reminder_sent` entry, while that
 * is still ahead of `now`; null when it can be used now. Read from the task's history (the page
 * reads it already); the database decides again on every tap.
 */
export function remindAgainAt(
  activity: readonly { entity: string; action: string; at: string }[],
  now: Date,
): string | null {
  let newest = Number.NEGATIVE_INFINITY;
  for (const entry of activity) {
    if (entry.entity !== "tasks" || entry.action !== "reminder_sent") continue;
    newest = Math.max(newest, Date.parse(entry.at));
  }
  const again = newest + REMIND_EVERY_MS;
  return Number.isFinite(again) && again > now.getTime() ? new Date(again).toISOString() : null;
}

/** "Reminded · again at 4:05 pm": the Remind button while the hour runs (6b.2). */
export function remindAgainLabel(againAt: string): string {
  return `Reminded · again at ${formatTime(againAt)}`;
}

/**
 * Whom Remind reaches, in the button's words (6b.2, "say what it does"): the others on the task,
 * first names as the page shows them. "Sam", "Sam and Ria", "Sam and 2 others"; "everyone on the
 * task" when the names are not known. The button reads "Remind " + this, the toast "Reminder sent
 * to " + this.
 */
export function remindWho(names: readonly string[]): string {
  const [first, second] = names;
  if (first === undefined) return "everyone on the task";
  if (second === undefined) return first;
  if (names.length === 2) return `${first} and ${second}`;
  return `${first} and ${names.length - 1} others`;
}
