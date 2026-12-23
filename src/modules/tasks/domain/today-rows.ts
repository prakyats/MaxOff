import { addISTDays, formatIST, formatTime, type ISODate, toISTDate } from "@/core/time";

import { linkSegments } from "./links";
import { namedPerson, type PersonNames, type TaskListRow } from "./lists";
import { activeAssignees, deadlineLabel } from "./task";
import { dayWords, dueBesideEvent, namedPeople } from "./upcoming";

/**
 * A task's words on Today (owner 22 Dec 2026, the calm Today). **The Owner's**: its one fact, when it
 * is due ("in the task approval tab, the task name is enough, and deadline"). **An Admin's**: when and
 * who (`rowMeta` with `eventDayTime`). For both, the step, who handed it in, the client and the place
 * are one tap in (the review panel, the task's page). **The Crew's** (My Day): everything they need to
 * turn up and deliver, so the row also says who is with them and what to hand in. Pure (ADR-0011).
 */

/** "Due today, 6 pm", "Due tomorrow", "Due Mon 21 Dec": the hour matters only today. */
export function dueFact(dueAt: string, today: ISODate): string {
  const day = toISTDate(dueAt);
  if (day === today) return `Due today, ${formatTime(dueAt)}`;
  if (day === addISTDays(today, 1)) return "Due tomorrow";
  return `Due ${formatIST(dueAt, "EEE d MMM")}`;
}

/** A task waiting for the Owner's approval: its deadline, and "late" when it was handed in late. */
export function approvalFact(
  task: { dueAt: string; lateReason: string | null },
  today: ISODate,
): string {
  const due = dueFact(task.dueAt, today);
  return task.lateReason ? `${due} · late` : due;
}

/**
 * The Owner's own task due today: a meeting or a shoot today says when it starts ("Today, 4:30 pm"),
 * and its deadline when that is not when it ends ("Today, 10 am · due 6 pm": the notes to send); any
 * other task its deadline ("Due today, 6 pm").
 */
export function ownTaskFact(row: Pick<TaskListRow, "dueAt" | "event">, today: ISODate): string {
  const start = row.event?.date === today ? row.event.startAt : null;
  if (!start) return dueFact(row.dueAt, today);
  return [`Today, ${formatTime(start)}`, dueBesideEvent(row, today)].filter(Boolean).join(" · ");
}

/**
 * A task under the Owner's Needs you (the Tasks tab). A shoot, a visit or a meeting **today or still to
 * come** says when it is, "Tomorrow, 2 pm", "Thu 24 Dec, all day", and its deadline only when that is
 * another day, "Tomorrow, 2 pm · due Fri 25 Dec"; once its day has passed, and for any other task, the
 * deadline alone (`dueFact`). The Owner's own one today is said as on Today (`ownTaskFact`). With no room
 * for both on one line it breaks after the "·", never inside the deadline.
 */
export function needsYouFact(
  row: Pick<TaskListRow, "dueAt" | "event">,
  today: ISODate,
  { own }: { own: boolean },
): string {
  const { event, dueAt } = row;
  if (!event || event.date < today) return dueFact(dueAt, today);
  if (own && event.date === today && event.startAt) return ownTaskFact(row, today);
  const when = `${dayWords(event.date, today).alone}, ${event.startAt ? formatTime(event.startAt) : "all day"}`;
  if (toISTDate(dueAt) === event.date) return when;
  const due = dueFact(dueAt, today).replaceAll(" ", "\u00a0");
  return `${when} · ${due.charAt(0).toLowerCase()}${due.slice(1)}`;
}

/**
 * An Admin's task someone has not noted past the escalation: when it is, then whoever still has to
 * note it, the longest waiting first ("Today · 11 am – 1 pm · Meera, Kiran +1"), a freelancer marked
 * as on every row; the row's chip says for how long. `lead` is an event's day and time
 * (`eventDayTime`).
 */
export function notNotedMeta(
  row: Pick<TaskListRow, "dueAt">,
  waitingOn: readonly { memberId: string }[],
  names: PersonNames,
  lead: string | undefined,
): string {
  const who = namedPeople(
    waitingOn.map((person) => person.memberId),
    (id) => namedPerson(id, names),
  );
  return [lead ?? deadlineLabel(row.dueAt), who].filter(Boolean).join(" · ");
}

/**
 * "With Meera, Kiran" on a Crew member's own task: everyone else on it by first name, whoever marks
 * it done first; null when they are alone on it. `nameOf` gives null for someone whose name the
 * reader's directory does not have, and they are left out. `besides`: people the row names already.
 */
export function withPeople(
  row: Pick<TaskListRow, "assignees" | "primaryOwnerId">,
  besides: ReadonlySet<string>,
  nameOf: (memberId: string) => string | null,
): string | null {
  const others = activeAssignees(row.assignees)
    .filter((who) => !besides.has(who.memberId))
    .sort(
      (a, b) =>
        Number(b.memberId === row.primaryOwnerId) - Number(a.memberId === row.primaryOwnerId),
    )
    .flatMap((who) => nameOf(who.memberId) ?? []);
  return others.length > 0 ? `With ${others.join(", ")}` : null;
}

/** How much of a task's brief its row carries (two lines of it show; the page has it whole). */
export const ROW_BRIEF_MAX = 240;

/**
 * A task's description as its row says it: one run of words, cut at a whole word; null when empty. A
 * pasted address is "(link)": it opens from the task's page, and in full it would push out the words.
 */
export function rowBrief(description: string | null): string | null {
  const words = linkSegments(description ?? "")
    .map((part) => (part.kind === "link" ? "(link)" : part.text))
    .join("")
    // One written in brackets already has its own.
    .replaceAll("((link))", "(link)")
    .replace(/\s+/g, " ")
    .trim();
  if (words === "") return null;
  if (words.length <= ROW_BRIEF_MAX) return words;
  const cut = words.slice(0, ROW_BRIEF_MAX);
  const space = cut.lastIndexOf(" ");
  // Never half a character: a cut through an emoji leaves its first half at the end.
  return `${(space > 0 ? cut.slice(0, space) : cut).replace(/[\s,;:.–\uD800-\uDBFF-]+$/, "")}…`;
}
