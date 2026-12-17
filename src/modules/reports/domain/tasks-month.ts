/**
 * The Reports landing's Tasks card (v3.7, owner-approved 3 Dec 2026): staff tasks only, employee
 * tasks only (the primary owner is permanent), for one IST month, from `report_tasks_month`. Never
 * summed with client work. Pure.
 */

export type OpenPerson = { memberId: string; fullName: string; open: number };

export type TasksMonth = {
  /** Due this month: deadline in the month, not cancelled, archived or on hold. */
  due: number;
  /** Of those, completed. */
  dueDone: number;
  /** Completed this month with the first hand-in after the deadline. */
  completedLate: number;
  onTime: number;
  ownedCompleted: number;
  prevOnTime: number;
  prevOwnedCompleted: number;
  /** Send-backs on the tasks completed this month, once per task. */
  revisionLoops: number;
  /** The two employees with the most open tasks, most first. */
  openTop: OpenPerson[];
};

export const EMPTY_TASKS_MONTH: TasksMonth = {
  due: 0,
  dueDone: 0,
  completedLate: 0,
  onTime: 0,
  ownedCompleted: 0,
  prevOnTime: 0,
  prevOwnedCompleted: 0,
  revisionLoops: 0,
  openTop: [],
};

const count = (value: unknown): number => {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

/** The read's row (snake case), its open_top a jsonb list; anything missing reads as zero. */
export function toTasksMonth(row: Record<string, unknown> | null): TasksMonth {
  if (!row) return EMPTY_TASKS_MONTH;
  const top = Array.isArray(row.open_top) ? row.open_top : [];
  return {
    due: count(row.due),
    dueDone: count(row.due_done),
    completedLate: count(row.completed_late),
    onTime: count(row.on_time),
    ownedCompleted: count(row.owned_completed),
    prevOnTime: count(row.prev_on_time),
    prevOwnedCompleted: count(row.prev_owned_completed),
    revisionLoops: count(row.revision_loops),
    openTop: top.flatMap((entry) => {
      if (typeof entry !== "object" || entry === null) return [];
      const person = entry as Record<string, unknown>;
      if (typeof person.member_id !== "string" || typeof person.full_name !== "string") return [];
      return [{ memberId: person.member_id, fullName: person.full_name, open: count(person.open) }];
    }),
  };
}

/** A whole percentage, or null when there is nothing to divide. */
export function percent(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 100) : null;
}

/**
 * "6 completed late this month · employees, by primary owner" (the corrected locked design: one
 * population, a task counted once), or that none were.
 */
export function lateWords(late: number): string {
  const who = "employees, by primary owner";
  if (late <= 0) return `None completed late this month · ${who}`;
  return `${late} completed late this month · ${who}`;
}

/**
 * The On time cell's words after "On time": "50 of 56 · 84% by now in Nov" (this month's on time
 * of completed, then last month's share at the same working day; v3.15 O3), "none by now in Nov"
 * when it had none; nothing completed this month says so.
 */
export function onTimeWords(month: TasksMonth, lastMonthShort: string): string {
  const last = percent(month.prevOnTime, month.prevOwnedCompleted);
  // v3.15 O3 (owner, 10 Dec 2026): shorter, so the cell fits two lines at 375 px.
  const before = `${last === null ? "none" : `${last}%`} by now in ${lastMonthShort}`;
  return month.ownedCompleted > 0
    ? `${month.onTime} of ${month.ownedCompleted} · ${before}`
    : before;
}

/**
 * "Most open: Asha Rao 9 · Ravi Kumar 7" (full names: two people can share a first name), or the
 * quiet line that keeps the row's place.
 */
export function mostOpenWords(top: readonly OpenPerson[]): string {
  if (top.length === 0) return "No open tasks";
  return `Most open: ${top.map((person) => `${person.fullName} ${person.open}`).join(" · ")}`;
}
