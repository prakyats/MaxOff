import { matchesPerson, matchesState } from "./list-filters";
import type { TaskListRow } from "./lists";
import { activeAssignees, isOverdue } from "./task";

/**
 * What All tasks shows for one person as it opens (`/tasks/all?person=…`: every open task they are on, none on
 * hold), and how many of those are overdue: "10 open · 2 overdue" on their Month, by the list's own rules, so
 * the line and the list it opens always agree.
 */
export function personOpenCounts(
  rows: readonly TaskListRow[],
  memberId: string,
  now: Date,
): { open: number; overdue: number } {
  const theirs = rows.filter(
    (row) =>
      matchesState({ state: row.state, held: Boolean(row.heldAt) }, "open") &&
      matchesPerson(
        { activeIds: activeAssignees(row.assignees).map((assignee) => assignee.memberId) },
        memberId,
      ),
  );
  return { open: theirs.length, overdue: theirs.filter((row) => isOverdue(row, now)).length };
}
