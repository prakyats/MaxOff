import { type ISODate, toISTDate } from "@/core/time";
import { isOverdue, type TaskListRow } from "@/modules/tasks";

/**
 * What the Owner's This week leaves out (owner 22 Dec 2026: nothing twice, and only what is still to
 * come): the Owner's own tasks that Needs you lists, late work (Attention has it), and work that waits
 * for the Owner (Needs you has it) or is done. An own task with no room in Needs you's five rows, or due
 * another day, stays in the week. So does **work handed in that an Admin still has to check** (nothing
 * else on the page has it; put back on 23 Dec 2026), and **a shoot or a meeting still ahead whose own
 * deadline is today or has passed**: Needs you and Attention say the deadline, and nothing else on the
 * page says when it is.
 */
export function leftOutOfWeek(input: {
  /** The Owner's own tasks, as Needs you lists them: one today is said there by its time. */
  listed: readonly Pick<TaskListRow, "id" | "event">[];
  open: readonly (Parameters<typeof isOverdue>[0] & Pick<TaskListRow, "id" | "event">)[];
  events: readonly { id: string; state: string }[];
  now: Date;
}): Set<string> {
  const { listed, open, events, now } = input;
  const today: ISODate = toISTDate(now);
  const later = ({ event }: Pick<TaskListRow, "event">) => (event ? event.date > today : false);
  const ahead = (row: Pick<TaskListRow, "event">) =>
    later(row) ||
    (row.event?.date === today &&
      row.event.startAt !== null &&
      Date.parse(row.event.startAt) > now.getTime());
  return new Set([
    ...listed.filter((row) => !later(row)).map((row) => row.id),
    ...open
      .filter((row) => SAID_OR_DONE.has(row.state) || (isOverdue(row, now) && !ahead(row)))
      .map((row) => row.id),
    ...events.filter((event) => SAID_OR_DONE.has(event.state)).map((event) => event.id),
  ]);
}

/** Waiting for the Owner, which Needs you says, or done. */
const SAID_OR_DONE: ReadonlySet<string> = new Set(["admin_approved", "completed"]);
