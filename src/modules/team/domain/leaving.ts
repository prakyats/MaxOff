import {
  formatDateTime,
  formatListDay,
  formatTime,
  type ISODate,
  lateWords,
  toISTDate,
} from "@/core/time";

/**
 * "When somebody leaves" (owner 26 Dec 2026, "Yes, build it so"; WORKFLOWS §1a): what the Owner's
 * Deactivate window says about what a person has open, and who takes it. Pure (ADR-0011); the read
 * is `member_leaving()`, the move `member_leave()`.
 */

export type LeavingTask = {
  id: string;
  title: string;
  dueAt: string;
  event: { date: ISODate; startAt: string | null; endAt: string | null } | null;
  clientId: string | null;
  client: string | null;
  handedIn: boolean;
  held: boolean;
  /** Whoever takes the person's place leads it; false when somebody still here leads it already. */
  leads: boolean;
  /** Who else is on it and still here, whoever leads it first. */
  others: string[];
};

export type LeavingPerson = { id: string; name: string; owner: boolean };

export type LeavingData = {
  tasks: LeavingTask[];
  /** Who may take a task: the Owner first, then everyone active by name. */
  people: LeavingPerson[];
  /** Who is booked or on leave at the time of a shoot the person leaves behind. */
  busy: {
    taskId: string;
    memberId: string;
    /** Off that day: `leave`, `comp_leave` or `half_day`; null for a booking. */
    leave: string | null;
    startAt: string | null;
    endAt: string | null;
  }[];
  checks: number;
  days: number;
  /** The oldest of them, of any month. */
  daysFrom: ISODate | null;
  leaveRequests: number;
  /** Asks to leave early, waiting now. */
  leavingEarly: number;
  /** Left early, the ask never answered. */
  leftEarly: number;
  notes: number;
  claims: number;
  claimsToPay: number;
  /** `days` in the leave module's words ("½ day", "1 day"). */
  compLeave: { days: string; useBy: ISODate }[];
  leaveAhead: { from: ISODate; to: ISODate }[];
  today: "started" | "not_started" | "leave" | null;
  startedAt: string | null;
};

export type TaskMove = { taskId: string; memberId: string };

/** One choice for all, or one per task; a pick counts only while its list is open, as for clients. */
export type TaskChoice = { all: string; each: boolean; picks: Record<string, string> };

export const NO_CHOICE: TaskChoice = { all: "", each: false, picks: {} };

/** Who takes this task: the pick, else somebody who is on it too, else the one choice for all. */
export function takerOf(data: LeavingData, task: LeavingTask, choice: TaskChoice): string {
  const offered = (id: string | undefined) =>
    id && data.people.some((person) => person.id === id) ? id : "";
  return (choice.each && offered(choice.picks[task.id])) || task.others[0] || offered(choice.all);
}

/** Every task with its taker, or null while one has nobody: the red button waits. */
export function taskMoves(data: LeavingData, choice: TaskChoice): TaskMove[] | null {
  const moves = data.tasks.map((task) => ({
    taskId: task.id,
    memberId: takerOf(data, task, choice),
  }));
  return moves.every((move) => move.memberId !== "") ? moves : null;
}

/** The picker's order for one task: whoever takes its client first, the rest as they stand. */
export function peopleFor(
  data: LeavingData,
  task: LeavingTask,
  clientAdmin: string | undefined,
): LeavingPerson[] {
  if (!task.clientId || !clientAdmin) return data.people;
  const first = data.people.filter((person) => person.id === clientAdmin);
  return [...first, ...data.people.filter((person) => person.id !== clientAdmin)];
}

export const personLabel = (person: LeavingPerson): string =>
  person.owner ? `${person.name} (Owner)` : person.name;

export const openTasks = (count: number): string =>
  count === 1 ? "1 open task" : `${count} open tasks`;

/** Not late while on hold or handed in: nobody is waited for then. */
export function lateBy(task: LeavingTask, now: number): string | null {
  const ms = now - Date.parse(task.dueAt);
  return ms > 0 && !task.held && !task.handedIn ? lateWords(ms) : null;
}

export function lateLine(tasks: readonly LeavingTask[], now: number): string | null {
  const late = tasks.filter((task) => lateBy(task, now) !== null).length;
  if (late === 0) return null;
  return late === 1 ? "1 is late." : `${late} are late.`;
}

function span(startAt: string, endAt: string | null): string {
  // The time stays on one line with its am or pm.
  const time = (at: string) => formatTime(at).replace(" ", "\u00a0");
  return endAt ? `${time(startAt)} to ${time(endAt)}` : `at ${time(startAt)}`;
}

/** "Due 22 Dec, 6 pm · Bluewood Cafe · On hold", or a shoot's own day and time. */
export function taskFacts(task: LeavingTask, today: ISODate): string {
  const { event } = task;
  const when = !event
    ? `Due ${formatDateTime(task.dueAt)}`
    : [formatListDay(event.date, today), event.startAt ? span(event.startAt, event.endAt) : null]
        .filter(Boolean)
        .join(", ");
  return [when, task.client, task.held ? "On hold" : null].filter(Boolean).join(" · ");
}

function nameOf(data: LeavingData, id: string): { name: string; owner: boolean } {
  const person = data.people.find((one) => one.id === id);
  return { name: person?.name ?? "Someone", owner: person?.owner ?? false };
}

/** Under a task somebody else is on, while that person is who takes it. */
export function sharedLine(data: LeavingData, task: LeavingTask, taker: string): string | null {
  if (task.others[0] === undefined || task.others[0] !== taker) return null;
  const { name, owner } = nameOf(data, taker);
  if (owner)
    return task.leads ? "You are on it too and take it over." : "You are on it too and keep it.";
  return `${name} is on it too and ${task.leads ? "takes it over" : "keeps it"}.`;
}

/** The same, said once for the whole list: the task by its name, several by their number. */
export function sharedSummary(data: LeavingData): string | null {
  const shared = data.tasks.filter((task) => task.others.length > 0);
  const [only] = shared;
  if (!only) return null;
  if (shared.length > 1) return `${shared.length} go to the people who are on them too.`;
  const { name, owner } = nameOf(data, only.others[0] ?? "");
  const verbs = owner ? ["You are", "take", "keep"] : [`${name} is`, "takes", "keeps"];
  return `${verbs[0]} on “${only.title}” too and ${only.leads ? `${verbs[1]} it over` : `${verbs[2]} it`}.`;
}

/** Said, never a stop: whoever takes a shoot is booked or on leave at its time. */
export function busyLine(data: LeavingData, task: LeavingTask, taker: string): string | null {
  const busy = data.busy.filter((one) => one.taskId === task.id && one.memberId === taker);
  if (busy.length === 0) return null;
  const { name, owner } = nameOf(data, taker);
  const who = owner ? "You are" : `${name} is`;
  if (busy.some((one) => one.leave && one.leave !== "half_day")) return `${who} on leave that day.`;
  const booking = busy.find((one) => one.leave === null);
  if (!booking) return `${name} has a half day that day.`;
  return `${who} already booked ${booking.startAt ? span(booking.startAt, booking.endAt) : "that day"}.`;
}

export function checksLine(first: string, checks: number): string | null {
  if (checks === 0) return null;
  return checks === 1
    ? `1 task ${first} was checking comes to you.`
    : `${checks} tasks ${first} was checking come to you.`;
}

/** Approvals with every group in full (`APPROVALS_IN_FULL`): what one came for is never behind "Show all n". */
const IN_FULL = "/approvals?all=all";

export type WaitingRow = { title: string; fact: string; href: string };

/** What still waits for the Owner about this person, each with the place where it is decided. */
export function waitingRows(data: LeavingData, memberId: string, today: ISODate): WaitingRow[] {
  const person = `/people/${memberId}`;
  // Attendance shows one month: the one the oldest of them is in, as the person's Needs you opens it.
  const from = data.daysFrom?.slice(0, 7);
  const month = from && from !== today.slice(0, 7) ? `?month=${from}` : "";
  const counted: [string, number, string][] = [
    ["Days to approve", data.days, `${person}/attendance${month}`],
    ["Leave requests", data.leaveRequests, `${person}/leave`],
    ["Leaving early", data.leavingEarly, "/approvals?all=attendance"],
    ["Left early, not answered", data.leftEarly, "/approvals?all=attendance"],
    ["Extra work notes", data.notes, IN_FULL],
    ["Claims to approve", data.claims, IN_FULL],
    ["Claims to pay", data.claimsToPay, `${person}/month`],
  ];
  return [
    ...counted
      .filter(([, count]) => count > 0)
      .map(([title, count, href]) => ({ title, fact: String(count), href })),
    ...data.compLeave.map(({ days, useBy }) => ({
      title: "Comp leave",
      fact: `${days}, use by ${formatListDay(useBy, today)}`,
      href: `${person}/leave`,
    })),
    ...data.leaveAhead.map(({ from, to }) => ({
      title: "Approved leave",
      fact:
        from === to
          ? formatListDay(from, today)
          : `${formatListDay(from, today)} to ${formatListDay(to, today)}`,
      href: `${person}/leave`,
    })),
  ];
}

/** What deactivating now does to today's own day; nothing on a day off or once it is ended. */
export function todayLine(first: string, data: LeavingData, today: ISODate): string | null {
  if (data.today === "started" && data.startedAt) {
    // After midnight, before the cutoff: yesterday's day is the one still open.
    const yesterday = toISTDate(data.startedAt) < today ? "yesterday, " : "";
    return `${first} is in since ${yesterday}${formatTime(data.startedAt)}. If you do this now, the day gets no end time.`;
  }
  if (data.today === "not_started") {
    return `${first} hasn't started today. If you do this now, the day will have no record.`;
  }
  if (data.today === "leave") {
    return `${first} is on leave today. If you do this now, the day will have no record.`;
  }
  return null;
}

export type Moved = { clients: number; freelancers: number; tasks: number };

/** "Deactivated · 3 clients and 7 tasks moved". */
export function deactivatedWords(moved: Moved): string {
  const parts = (
    [
      [moved.clients, "client"],
      [moved.freelancers, "freelancer"],
      [moved.tasks, "task"],
    ] as const
  )
    .filter(([count]) => count > 0)
    .map(([count, what]) => `${count} ${what}${count === 1 ? "" : "s"}`);
  if (parts.length === 0) return "Deactivated";
  const last = parts.pop();
  return `Deactivated · ${parts.length ? `${parts.join(", ")} and ${last}` : last} moved`;
}
