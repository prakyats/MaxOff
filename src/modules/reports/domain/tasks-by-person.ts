import { ENGAGEMENTS, type Engagement, hoursWords, type Split } from "./work-report";

/**
 * Tasks by person (v3.11; the locked Reports design, 3 Dec 2026, page 6): one comparable row per
 * person, every task counted **once, for its primary owner** (`report_people_v2`). Employees and
 * freelancers stand apart, each with a subtotal; the employees' subtotal is the landing's Tasks card
 * (`report_tasks_month`, proved equal in pgTAP 177). Name order by default, with Sort (Name · Open ·
 * Overdue) as a view control. Never money, never a score.
 */

/** One person's row (`report_people_v2`). */
export type PersonTasks = {
  memberId: string;
  fullName: string;
  engagement: Engagement;
  /** Tasks they own, due in the period (not cancelled, archived or on hold), and of those, done. */
  due: number;
  dueDone: number;
  /** Tasks they own completed in the period, and of those, first handed in by the deadline. */
  ownedCompleted: number;
  onTime: number;
  completedLate: number;
  /** Tasks completed in the period that they helped on (not the primary owner): never summed. */
  helped: number;
  /** Send-backs on the tasks they own completed in the period, once per task. */
  revisionLoops: number;
  /** Median hours from assignment to the first hand-in; null: none. */
  handInHours: number | null;
  /** Median WORKING hours (10:00–18:00 IST, working days) to "Task Noted"; null: none. */
  notedInHours: number | null;
  openNow: number;
  overdueNow: number;
};

export const PEOPLE_SORTS = ["name", "open", "overdue"] as const;
export type PeopleSort = (typeof PEOPLE_SORTS)[number];

export const PEOPLE_SORT_LABELS: Record<PeopleSort, string> = {
  name: "Name",
  open: "Open",
  overdue: "Overdue",
};

/** The sort the address asks for; name by default (owner, 3 Dec). */
export function parsePeopleSort(params: Record<string, string | string[] | undefined>): PeopleSort {
  const raw = params.sort;
  const value = Array.isArray(raw) ? raw[0] : raw;
  return PEOPLE_SORTS.find((sort) => sort === value) ?? "name";
}

/** The address part a sort adds: nothing for the default. */
export function sortQuery(sort: PeopleSort): string | undefined {
  return sort === "name" ? undefined : `sort=${sort}`;
}

function byName(a: PersonTasks, b: PersonTasks): number {
  return a.fullName.localeCompare(b.fullName) || a.memberId.localeCompare(b.memberId);
}

/** Rows in the chosen order: by name, or most open (or most overdue) first, ties by name. */
export function sortPeople(rows: readonly PersonTasks[], sort: PeopleSort): PersonTasks[] {
  const list = [...rows];
  if (sort === "open") return list.sort((a, b) => b.openNow - a.openNow || byName(a, b));
  if (sort === "overdue") {
    return list.sort(
      (a, b) => b.overdueNow - a.overdueNow || b.openNow - a.openNow || byName(a, b),
    );
  }
  return list.sort(byName);
}

/** Whether a person has anything in or around the period (else they fold into one quiet line). */
export function hasTasks(row: PersonTasks): boolean {
  return (
    row.due > 0 ||
    row.ownedCompleted > 0 ||
    row.helped > 0 ||
    row.openNow > 0 ||
    row.revisionLoops > 0 ||
    row.notedInHours !== null
  );
}

export type Subtotal = Pick<
  PersonTasks,
  | "due"
  | "dueDone"
  | "ownedCompleted"
  | "onTime"
  | "completedLate"
  | "revisionLoops"
  | "openNow"
  | "overdueNow"
>;

const ZERO: Subtotal = {
  due: 0,
  dueDone: 0,
  ownedCompleted: 0,
  onTime: 0,
  completedLate: 0,
  revisionLoops: 0,
  openNow: 0,
  overdueNow: 0,
};

/** The sum of a block's rows (helped is never summed: the same task is someone's own). */
export function subtotal(rows: readonly PersonTasks[]): Subtotal {
  return rows.reduce<Subtotal>(
    (sum, row) => ({
      due: sum.due + row.due,
      dueDone: sum.dueDone + row.dueDone,
      ownedCompleted: sum.ownedCompleted + row.ownedCompleted,
      onTime: sum.onTime + row.onTime,
      completedLate: sum.completedLate + row.completedLate,
      revisionLoops: sum.revisionLoops + row.revisionLoops,
      openNow: sum.openNow + row.openNow,
      overdueNow: sum.overdueNow + row.overdueNow,
    }),
    ZERO,
  );
}

export type PeopleBlock = {
  engagement: Engagement;
  rows: PersonTasks[];
  quiet: PersonTasks[];
  /** Every row of the block, the quiet ones included (they add nothing). */
  total: Subtotal;
};

/** The page's two blocks, employees first, each sorted, with its subtotal. */
export function peopleBlocks(rows: readonly PersonTasks[], sort: PeopleSort): PeopleBlock[] {
  return ENGAGEMENTS.map((engagement) => {
    const mine = rows.filter((row) => row.engagement === engagement);
    return {
      engagement,
      rows: sortPeople(mine.filter(hasTasks), sort),
      quiet: sortPeople(
        mine.filter((row) => !hasTasks(row)),
        "name",
      ),
      total: subtotal(mine),
    };
  });
}

/** The two blocks' subtotals by engagement (the employees' is the landing's Tasks card). */
export function blockTotals(blocks: readonly PeopleBlock[]): Split<Subtotal> {
  const totals: Split<Subtotal> = { permanent: ZERO, freelance: ZERO };
  for (const block of blocks) totals[block.engagement] = block.total;
  return totals;
}

/** "2.5 days", "6 h", "—" (no data). */
export function medianShort(hours: number | null): string {
  return hours === null ? "—" : hoursWords(hours);
}

/** "1 revision loop", "3 revision loops", "No revision loops". */
export function loopsWords(count: number): string {
  if (count === 0) return "No revision loops";
  return count === 1 ? "1 revision loop" : `${count} revision loops`;
}

/** A `report_people_v2` row as the domain reads it. */
export function toPersonTasks(row: {
  member_id: string;
  full_name: string;
  engagement: string;
  due: number | null;
  due_done: number | null;
  owned_completed: number | null;
  on_time: number | null;
  completed_late: number | null;
  helped: number | null;
  revision_loops: number | null;
  hand_in_hours: number | string | null;
  noted_in_hours: number | string | null;
  open_now: number | null;
  overdue_now: number | null;
}): PersonTasks {
  const n = (value: number | string | null) => {
    if (value === null) return null;
    const x = Number(value);
    return Number.isFinite(x) ? x : null;
  };
  return {
    memberId: row.member_id,
    fullName: row.full_name,
    engagement: row.engagement === "freelance" ? "freelance" : "permanent",
    due: row.due ?? 0,
    dueDone: row.due_done ?? 0,
    ownedCompleted: row.owned_completed ?? 0,
    onTime: row.on_time ?? 0,
    completedLate: row.completed_late ?? 0,
    helped: row.helped ?? 0,
    revisionLoops: row.revision_loops ?? 0,
    handInHours: n(row.hand_in_hours),
    notedInHours: n(row.noted_in_hours),
    openNow: row.open_now ?? 0,
    overdueNow: row.overdue_now ?? 0,
  };
}
