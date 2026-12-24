/**
 * **What a deliverable's due date says on a row**, in the browser: the words, from the facts the server
 * worked out (`due.ts`). Nothing here reads a date, so a list carries no date library to the phone
 * (All deliverables' first load, 23 Dec 2026).
 */
export type DueStatus = "late" | "dated" | "no_date" | "on_hold" | "finished";

export type Due = {
  status: DueStatus;
  /** Its planned date in as few letters as it needs: "Today", "Tomorrow", "24 Dec"; null with none. */
  when: string | null;
  /** "3 days late"; null unless late. */
  late: string | null;
};

/**
 * What a row says is wrong, a dot and words: how late (red), that it has no date (amber) or is on hold
 * (amber); null when nothing is.
 */
export function dueAlert(due: Due): { label: string; tone: "attention" | "danger" } | null {
  if (due.late) return { label: due.late, tone: "danger" };
  if (due.status === "no_date") return { label: "No date", tone: "attention" };
  if (due.status === "on_hold") return { label: "On hold", tone: "attention" };
  return null;
}

/** Where All deliverables lists it (`dueGroupOf`). */
export type DueGroupKey = "late" | "week" | "later" | "no_date" | "on_hold";

const GROUP_LABELS: Record<DueGroupKey, string> = {
  late: "Late",
  week: "This week",
  later: "Later",
  no_date: "No date",
  on_hold: "On hold",
};
const GROUP_ORDER: readonly DueGroupKey[] = ["late", "week", "later", "no_date", "on_hold"];

/**
 * All deliverables' groups: Late, This week, Later, No date, On hold; only those with something in
 * them, their rows in the order given.
 */
export function dueGroups<T extends { group: DueGroupKey | null }>(
  rows: readonly T[],
): { key: DueGroupKey; label: string; rows: T[] }[] {
  return GROUP_ORDER.map((key) => ({
    key,
    label: GROUP_LABELS[key],
    rows: rows.filter((row) => row.group === key),
  })).filter((group) => group.rows.length > 0);
}
