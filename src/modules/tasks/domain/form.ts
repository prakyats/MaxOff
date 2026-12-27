import {
  draftFromRules,
  type ReminderDraft,
  type ReminderRule,
  rulesFromDraft,
  sameReminders,
} from "@/core/lib/reminder-rules";
import { type ISODate, istInstant, isISODate, isISTTime, toISTDate, toISTTime } from "@/core/time";
import { businessDateProblem } from "@/core/time/business-date";

import {
  DEFAULT_DUE_TIME,
  DESCRIPTION_MAX,
  LOCATION_MAX,
  PURPOSE_MAX,
  STAGE_NAME_MAX,
  STAGES_MAX,
  TITLE_MAX,
} from "./limits";
import { canStartTaskOnDate, LAST_TIME_OF_DAY } from "./start-on-date";
import { activeAssignees } from "./task";
import type { Priority, Task, TaskAssignee, TaskType } from "./types";
import { type EventWindow, eventWindow } from "./warnings";

/**
 * The create / edit dialog's draft (4.3), as typed: dates and times apart, strings everywhere a
 * field can be empty. `taskFromDraft` turns it into the instants and nulls the functions take;
 * `draftChanges` says what an edit changed, so `task_update_assignment` gets only that (4A
 * mechanics 4: it answers "Nothing changed" otherwise).
 */
export type TaskDraft = {
  title: string;
  description: string;
  /** "" = no type chosen yet: the form asks for the type first (v6.0). */
  taskTypeId: string;
  /** "" = no client label, or none chosen yet (`noClient`). */
  clientId: string;
  /** "No client" picked on purpose: a new task asks for a client or this (owner, 26 Dec 2026). */
  noClient: boolean;
  priority: Priority;
  dueDate: string;
  dueTime: string;
  /**
   * An event's deadline follows the end of the event until it is changed by hand (v6.0, "Done by
   * … · the end of the event"). It means nothing for a type with no event.
   */
  dueFollowsEvent: boolean;
  eventDate: string;
  eventStart: string;
  eventEnd: string;
  location: string;
  purpose: string;
  assigneeIds: string[];
  primaryOwnerId: string;
  /** The Owner's choice of approving Admin: "" = the Owner approves directly. */
  approverId: string;
  stages: string[];
  customFields: Record<string, unknown>;
  /**
   * The template the form started from (4.6), "" for none: recorded on the task, it fixes
   * nothing. In the draft, so it survives "Discard?" → Keep editing with the values it gave.
   */
  templateId: string;
  /**
   * The task's own reminders as edited (5.3): `null` while it uses the default (saved as `[]`,
   * so the template's, the type's or the organisation's list applies when the task is armed).
   */
  reminders: ReminderDraft;
};

export function emptyDraft(): TaskDraft {
  return {
    title: "",
    description: "",
    taskTypeId: "",
    clientId: "",
    noClient: false,
    // Kickoff 4 decision 4: priority defaults to Medium, the time to 6:00 pm IST.
    priority: "medium",
    dueDate: "",
    dueTime: DEFAULT_DUE_TIME,
    dueFollowsEvent: true,
    eventDate: "",
    eventStart: "",
    eventEnd: "",
    location: "",
    purpose: "",
    assigneeIds: [],
    primaryOwnerId: "",
    approverId: "",
    stages: [],
    customFields: {},
    templateId: "",
    reminders: null,
  };
}

/**
 * A new task started on a calendar day (6.4b; Kickoff 6 decision 25 D): the day is the deadline's
 * date (at the default 6:00 pm IST) and, should the type be an event, the event's date. The type
 * is picked in the form, first (v6.0), so both carry the day and the form shows the one the type
 * asks for: When for an event, whose deadline then follows it, or the deadline.
 * A new deadline must be in the future (kickoff 4 decision 4), so today after 6:00 pm IST the time
 * is the next whole hour instead, or 11:59 pm when that hour is already the next day (23:00–23:58).
 * The calendar offers no "+ New task" on a day with no valid deadline left (`canStartTaskOnDate`):
 * a day before today, or today from 11:59 pm IST.
 */
export function draftOnDate(date: ISODate, now: Date): TaskDraft {
  return { ...emptyDraft(), dueDate: date, dueTime: dueTimeOnDate(date, now), eventDate: date };
}

export { canStartTaskOnDate };

function dueTimeOnDate(date: ISODate, now: Date): string {
  if (toISTDate(now) !== date) return DEFAULT_DUE_TIME;
  if (Date.parse(istInstant(date, DEFAULT_DUE_TIME)) > now.getTime()) return DEFAULT_DUE_TIME;
  const nextHour = Number(toISTTime(now).slice(0, 2)) + 1;
  return nextHour > 23 ? LAST_TIME_OF_DAY : `${String(nextHour).padStart(2, "0")}:00`;
}

/** What the create function answers for a deadline not in the future (kickoff 4 decision 4). */
export const DEADLINE_NOT_LATER = "Pick a time later than now.";

/**
 * The deadline's own check, shown while it is picked so nobody fills in a whole new task to be
 * refused: creating, a picked date and time must be later than now. An edit may move the deadline
 * anywhere. `null` when nothing is wrong (or the date or time is not picked yet).
 */
export function deadlineError(
  draft: Pick<TaskDraft, "dueDate" | "dueTime">,
  options: { creating: boolean; now: Date },
): string | null {
  if (!options.creating || !isISODate(draft.dueDate) || !isISTTime(draft.dueTime)) return null;
  return Date.parse(istInstant(draft.dueDate, draft.dueTime)) <= options.now.getTime()
    ? DEADLINE_NOT_LATER
    : null;
}

/** The edit dialog starts from the task as it stands (its active assignees, its primary owner). */
export function draftFromTask(task: Task, assignees: readonly TaskAssignee[]): TaskDraft {
  // A deadline that is the event's end keeps following it when the event is moved (v6.0).
  const eventEnd = task.eventStartAt ? eventWindow(task.eventStartAt, task.eventEndAt) : null;
  return {
    title: task.title,
    description: task.description ?? "",
    taskTypeId: task.taskTypeId,
    clientId: task.clientId ?? "",
    noClient: task.clientId === null,
    priority: task.priority,
    dueDate: toISTDate(task.dueAt),
    dueTime: toISTTime(task.dueAt),
    dueFollowsEvent: eventEnd !== null && sameInstant(eventEnd.endAt, task.dueAt),
    eventDate: task.eventDate ?? "",
    eventStart: task.eventStartAt ? toISTTime(task.eventStartAt) : "",
    eventEnd: task.eventEndAt ? toISTTime(task.eventEndAt) : "",
    location: task.location ?? "",
    purpose: task.purpose ?? "",
    assigneeIds: activeAssignees(assignees).map((a) => a.memberId),
    primaryOwnerId: task.primaryOwnerId,
    approverId: task.approvingAdminId ?? "",
    stages: [],
    customFields: { ...task.customFields },
    templateId: "",
    reminders: draftFromRules(task.reminderRules),
  };
}

/**
 * The type chosen in the form; null until one is (v6.0: the type is asked first and nothing is
 * assumed, so a new task has no default type). An archived type still answers for the task that
 * has it.
 */
export function chosenType(draft: TaskDraft, types: readonly TaskType[]): TaskType | null {
  return types.find((type) => type.id === draft.taskTypeId) ?? null;
}

/**
 * The draft with another type chosen. Moving to an event type from one that is not, the day
 * already chosen for the deadline becomes the event's day ("When"), and the deadline follows the
 * event from there (owner's recheck, 20 Dec 2026: a deadline set to 22 Dec, then Shoot, showed
 * When on the day the form was opened). Between two event types, or with no deadline day yet,
 * only the type changes.
 */
export function withType(draft: TaskDraft, typeId: string, types: readonly TaskType[]): TaskDraft {
  const before = chosenType(draft, types);
  const next = { ...draft, taskTypeId: typeId };
  const after = chosenType(next, types);
  if (after?.kind !== "event" || before?.kind === "event" || !isISODate(draft.dueDate)) return next;
  return { ...next, eventDate: draft.dueDate, dueFollowsEvent: true };
}

/**
 * The deadline an event gives its task (v6.0, owner-approved sample "Done by Mon 16 Nov, 4:00 pm ·
 * the end of the shoot"): the event's end; with a start and no end, an hour after the start (the
 * busy rule, kickoff 4 decision 12); with a date and no time, that day at the time a new deadline
 * on it would take (6:00 pm IST; today past that, the next whole hour, as `draftOnDate`). Null
 * until the event has a date.
 */
export function eventDeadline(
  draft: Pick<TaskDraft, "eventDate" | "eventStart" | "eventEnd">,
  now: Date,
): { date: ISODate; time: string; from: "end" | "start" | "day" } | null {
  if (!isISODate(draft.eventDate)) return null;
  if (isISTTime(draft.eventStart)) {
    if (isISTTime(draft.eventEnd) && draft.eventEnd > draft.eventStart) {
      return { date: draft.eventDate, time: draft.eventEnd, from: "end" };
    }
    const end = eventWindow(istInstant(draft.eventDate, draft.eventStart), null);
    if (end) return { date: toISTDate(end.endAt), time: toISTTime(end.endAt), from: "start" };
  }
  return { date: draft.eventDate, time: dueTimeOnDate(draft.eventDate, now), from: "day" };
}

/**
 * The draft with its deadline on the event's end, while it follows it: an event type, and the
 * deadline not changed by hand. Anything else comes back untouched.
 */
export function followEvent(draft: TaskDraft, type: TaskType | null, now: Date): TaskDraft {
  if (type?.kind !== "event" || !draft.dueFollowsEvent) return draft;
  const deadline = eventDeadline(draft, now);
  if (!deadline) return draft;
  if (draft.dueDate === deadline.date && draft.dueTime === deadline.time) return draft;
  return { ...draft, dueDate: deadline.date, dueTime: deadline.time };
}

/**
 * What a followed deadline is the end of, in words: the type's name in lower case when it is one
 * plain word ("the meeting", "the posting"), else "the event" ("Shoot / Site Visit" does not read
 * as a sentence). Never decided by which type it is: only by how its name reads.
 */
export function eventWord(typeName: string): string {
  const name = typeName.trim();
  return /^\p{L}+$/u.test(name) ? name.toLowerCase() : "event";
}

/** "the end of the meeting", "an hour after the meeting starts", "the day of the meeting". */
export function followedDeadlineWords(from: "end" | "start" | "day", typeName: string): string {
  const word = eventWord(typeName);
  if (from === "end") return `the end of the ${word}`;
  if (from === "start") return `an hour after the ${word} starts`;
  return `the day of the ${word}`;
}

/**
 * Adds a person; the first one becomes the primary owner. Picking the same person again changes
 * nothing.
 */
export function addAssignee(draft: TaskDraft, memberId: string): TaskDraft {
  if (draft.assigneeIds.includes(memberId)) return draft;
  return {
    ...draft,
    assigneeIds: [...draft.assigneeIds, memberId],
    primaryOwnerId: draft.primaryOwnerId || memberId,
  };
}

/** Removes a person; when it was the primary owner the next one takes over. */
export function removeAssignee(draft: TaskDraft, memberId: string): TaskDraft {
  const assigneeIds = draft.assigneeIds.filter((id) => id !== memberId);
  const primaryOwnerId =
    draft.primaryOwnerId === memberId ? (assigneeIds[0] ?? "") : draft.primaryOwnerId;
  return { ...draft, assigneeIds, primaryOwnerId };
}

export type DraftErrors = Partial<
  Record<
    | "title"
    | "taskTypeId"
    | "clientId"
    | "assigneeIds"
    | "dueDate"
    | "dueTime"
    | "eventDate"
    | "eventStart"
    | "eventEnd"
    | "location"
    | "purpose"
    | "description"
    | "stages"
    | "reminders",
    string
  >
>;

/**
 * A task being made still waits for its client, or for "No client" on purpose. `offered` are the
 * clients to choose from; with none (an Admin who runs no client) nothing is asked, nor in Edit.
 * The form's rule alone: the server takes a task without a client, as it always did.
 */
export function clientMissing(
  draft: TaskDraft,
  options: { creating: boolean; offered: readonly string[] },
): boolean {
  if (!options.creating || options.offered.length === 0 || draft.noClient) return false;
  return !options.offered.includes(draft.clientId);
}

/**
 * The form's own checks, before anything is sent (the functions check again): a title, a client
 * or "No client" on a new task, someone to do it, a deadline in the future when creating (kickoff 4 decision 4; an edit may move it
 * anywhere), an event's date and a sane window.
 */
export function validateDraft(
  draft: TaskDraft,
  type: TaskType | null,
  options: { creating: boolean; now: Date; offered?: readonly string[] },
): DraftErrors {
  const errors: DraftErrors = {};
  const title = draft.title.trim();
  if (!title) errors.title = "Give the task a title.";
  else if (title.length > TITLE_MAX) errors.title = `Keep the title under ${TITLE_MAX} characters.`;
  if (draft.description.trim().length > DESCRIPTION_MAX) {
    errors.description = `Keep the description under ${DESCRIPTION_MAX} characters.`;
  }
  if (!type) errors.taskTypeId = "Choose a task type.";
  if (clientMissing(draft, { creating: options.creating, offered: options.offered ?? [] })) {
    errors.clientId = "Choose a client, or No client.";
  }
  if (draft.assigneeIds.length === 0) errors.assigneeIds = "Assign at least one person.";

  // An event's deadline follows the event (v6.0): with no event date yet, the date is what is
  // missing, and When says so below.
  const awaitsEvent =
    type?.kind === "event" && draft.dueFollowsEvent && !isISODate(draft.eventDate);
  if (!awaitsEvent) {
    const dueDate = businessDateProblem(draft.dueDate, "Pick the deadline's date.");
    if (dueDate) errors.dueDate = dueDate;
    else if (!isISTTime(draft.dueTime)) errors.dueTime = "Pick the deadline's time.";
    else {
      const deadline = deadlineError(draft, options);
      if (deadline) errors.dueDate = deadline;
    }
  }

  if (type?.kind === "event") {
    const eventDate = businessDateProblem(draft.eventDate, "Pick the event's date.");
    if (eventDate) errors.eventDate = eventDate;
    if (draft.eventEnd && !draft.eventStart) errors.eventStart = "An end time needs a start time.";
    if (draft.eventStart && !isISTTime(draft.eventStart)) errors.eventStart = "Pick a start time.";
    if (draft.eventEnd && !isISTTime(draft.eventEnd)) errors.eventEnd = "Pick an end time.";
    if (
      !errors.eventStart &&
      !errors.eventEnd &&
      draft.eventStart &&
      draft.eventEnd &&
      draft.eventEnd <= draft.eventStart
    ) {
      errors.eventEnd = "The event ends after it starts.";
    }
    if (draft.purpose.trim().length > PURPOSE_MAX) {
      errors.purpose = `Keep the purpose under ${PURPOSE_MAX} characters.`;
    }
  }
  if (type?.hasLocation && draft.location.trim().length > LOCATION_MAX) {
    errors.location = `Keep the location under ${LOCATION_MAX} characters.`;
  }
  const stages = draft.stages.map((stage) => stage.trim());
  if (stages.some((stage) => stage.length === 0)) errors.stages = "Name each stage, or remove it.";
  else if (stages.some((stage) => stage.length > STAGE_NAME_MAX)) {
    errors.stages = `Keep each stage under ${STAGE_NAME_MAX} characters.`;
  } else if (stages.length > STAGES_MAX) {
    errors.stages = `Up to ${STAGES_MAX} stages.`;
  }
  if (rulesFromDraft(draft.reminders) === null)
    errors.reminders = "Fix the reminders, or use the default.";
  return errors;
}

/** The task's fields as the functions take them: instants, nulls, only what the type carries. */
export type TaskFields = {
  title: string;
  description: string | null;
  taskTypeId: string;
  clientId: string | null;
  priority: Priority;
  dueAt: string;
  eventDate: ISODate | null;
  eventStartAt: string | null;
  eventEndAt: string | null;
  location: string | null;
  purpose: string | null;
  assigneeIds: string[];
  primaryOwnerId: string;
  customFields: Record<string, unknown>;
  /** The task's own reminders; `[]` = the default (5.3). */
  reminderRules: ReminderRule[];
};

function textOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

/** A valid draft (`validateDraft` answered nothing) as the fields to send. */
export function taskFromDraft(draft: TaskDraft, type: TaskType): TaskFields {
  const event = type.kind === "event";
  const eventDate = event && isISODate(draft.eventDate) ? draft.eventDate : null;
  return {
    title: draft.title.trim(),
    description: textOrNull(draft.description),
    taskTypeId: type.id,
    clientId: draft.clientId || null,
    priority: draft.priority,
    dueAt: istInstant(draft.dueDate, draft.dueTime),
    eventDate,
    eventStartAt: eventDate && draft.eventStart ? istInstant(eventDate, draft.eventStart) : null,
    eventEndAt: eventDate && draft.eventEnd ? istInstant(eventDate, draft.eventEnd) : null,
    location: type.hasLocation ? textOrNull(draft.location) : null,
    purpose: event ? textOrNull(draft.purpose) : null,
    assigneeIds: [...draft.assigneeIds],
    primaryOwnerId: draft.primaryOwnerId,
    customFields: draft.customFields,
    reminderRules: rulesFromDraft(draft.reminders) ?? [],
  };
}

/** The task as it stands, in the same shape: the "before" of an edit. */
export function fieldsFromTask(task: Task, assignees: readonly TaskAssignee[]): TaskFields {
  return {
    title: task.title,
    description: task.description,
    taskTypeId: task.taskTypeId,
    clientId: task.clientId,
    priority: task.priority,
    dueAt: task.dueAt,
    eventDate: task.eventDate,
    eventStartAt: task.eventStartAt,
    eventEndAt: task.eventEndAt,
    location: task.location,
    purpose: task.purpose,
    assigneeIds: activeAssignees(assignees).map((a) => a.memberId),
    primaryOwnerId: task.primaryOwnerId,
    customFields: task.customFields,
    reminderRules: task.reminderRules,
  };
}

/** The draft's event window, when it has a start time (for the overlap warning). */
export function draftEventWindow(draft: TaskDraft, type: TaskType | null): EventWindow | null {
  if (type?.kind !== "event" || !isISODate(draft.eventDate) || !isISTTime(draft.eventStart)) {
    return null;
  }
  const start = istInstant(draft.eventDate, draft.eventStart);
  const end = isISTTime(draft.eventEnd) ? istInstant(draft.eventDate, draft.eventEnd) : null;
  return eventWindow(start, end);
}

/** The keys `task_update_assignment` takes (4A mechanics 4), camelCase. */
export type TaskChanges = Partial<Omit<TaskFields, "assigneeIds">> & { assigneeIds?: string[] };

function sameSet(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id) => b.includes(id));
}

function sameValues(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) {
    if (JSON.stringify(a[key]) !== JSON.stringify(b[key])) return false;
  }
  return true;
}

/**
 * Two instants as the same moment: the task's own come from PostgREST (`…+00:00`), the dialog's
 * from `istInstant` (`….000Z`), so the strings differ for the same time.
 */
function sameInstant(a: string | null, b: string | null): boolean {
  return a === null || b === null ? a === b : Date.parse(a) === Date.parse(b);
}

/**
 * What an edit changes: only the keys whose value differs from the task as it stands, so the
 * function's audit names exactly what moved. Custom-field keys the new type does not carry are
 * dropped with a type change (4A later item L4) by the caller, through `keepFieldKeys`.
 */
export function draftChanges(before: TaskFields, after: TaskFields): TaskChanges {
  const changes: TaskChanges = {};
  const scalar = [
    "title",
    "description",
    "taskTypeId",
    "clientId",
    "priority",
    "eventDate",
    "location",
    "purpose",
    "primaryOwnerId",
  ] as const;
  for (const key of scalar) {
    if (before[key] !== after[key]) Object.assign(changes, { [key]: after[key] });
  }
  for (const key of ["dueAt", "eventStartAt", "eventEndAt"] as const) {
    if (!sameInstant(before[key], after[key])) Object.assign(changes, { [key]: after[key] });
  }
  if (!sameSet(before.assigneeIds, after.assigneeIds)) changes.assigneeIds = [...after.assigneeIds];
  if (!sameValues(before.customFields, after.customFields))
    changes.customFields = after.customFields;
  // Sent only when they changed (5.3): "Using the default" stays `[]`.
  if (!sameReminders(before.reminderRules, after.reminderRules)) {
    changes.reminderRules = after.reminderRules;
  }
  return changes;
}

/** Only the custom-field values whose definitions apply to the task's type. */
export function keepFieldKeys(
  values: Record<string, unknown>,
  keys: readonly string[],
): Record<string, unknown> {
  return Object.fromEntries(Object.entries(values).filter(([key]) => keys.includes(key)));
}

/** Has the person changed anything since the dialog opened? (Back then asks first, §14.2 f.) */
export function isDraftDirty(initial: TaskDraft, draft: TaskDraft): boolean {
  return JSON.stringify(initial) !== JSON.stringify(draft);
}

/** The people an edit adds, and whether the deadline's day or the event moved (warnings). */
export function assignmentChange(
  before: TaskFields,
  after: TaskFields,
): { added: string[]; datesMoved: boolean } {
  const added = after.assigneeIds.filter((id) => !before.assigneeIds.includes(id));
  const datesMoved =
    toISTDate(before.dueAt) !== toISTDate(after.dueAt) ||
    before.eventDate !== after.eventDate ||
    !sameInstant(before.eventStartAt, after.eventStartAt) ||
    !sameInstant(before.eventEndAt, after.eventEndAt);
  return { added, datesMoved };
}
