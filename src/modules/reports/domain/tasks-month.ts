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

/** "3 completed late this month", "1 …", or that none were. */
export function lateWords(late: number): string {
  if (late <= 0) return "None completed late this month";
  return `${late} completed late this month`;
}

/** The On time cell's second line: last month's share ("November 80%"), or that it had none. */
export function lastMonthOnTime(month: TasksMonth, lastMonthName: string): string {
  const share = percent(month.prevOnTime, month.prevOwnedCompleted);
  return share === null ? `${lastMonthName}: none completed` : `${lastMonthName} ${share}%`;
}

/** "Most open: Asha 9 · Ravi 7", or the quiet line that keeps the row's place. */
export function mostOpenWords(top: readonly OpenPerson[]): string {
  if (top.length === 0) return "No open tasks";
  return `Most open: ${top.map((person) => `${firstName(person.fullName)} ${person.open}`).join(" · ")}`;
}

/** A first name for a short line ("Asha Rao" → "Asha"). */
function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? fullName;
}
