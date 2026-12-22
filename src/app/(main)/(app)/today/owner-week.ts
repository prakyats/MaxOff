import { isStillToCome } from "@/modules/dashboards";
import { isOverdue } from "@/modules/tasks";

/**
 * What the Owner's This week leaves out (owner 22 Dec 2026: nothing twice, and only what is still to
 * come): the Owner's own tasks that Needs you lists, late work (Attention has it), and work handed in
 * or done. An own task with no room in Needs you's five rows, or due another day, stays in the week.
 */
export function leftOutOfWeek(input: {
  /** The Owner's own tasks, as Needs you lists them. */
  listed: readonly { id: string }[];
  open: readonly (Parameters<typeof isOverdue>[0] & { id: string })[];
  events: readonly { id: string; state: string }[];
  now: Date;
}): Set<string> {
  const { listed, open, events, now } = input;
  return new Set([
    ...listed.map((row) => row.id),
    ...open.filter((row) => isOverdue(row, now) || !isStillToCome(row)).map((row) => row.id),
    ...events.filter((event) => !isStillToCome(event)).map((event) => event.id),
  ]);
}
