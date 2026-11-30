import { formatIST } from "@/core/time";

import { ENGAGEMENTS, type Engagement, hoursWords, type Split } from "./work-report";

/**
 * The Owner's reports (v3.0, task 9.3; PRODUCT §4.13; kickoff 9 decisions 12–14, the 14 Nov
 * refresh's R7 and Q5): People, Stage durations and Client work. The facts are counted in the
 * database (`report_people`, `report_task_delays`, `report_stage_durations`, `report_client_work`,
 * the Owner's alone); this file only shapes them and words them. **Raw facts, never a score**
 * (PRODUCT §2 principle 10): people are listed by name, never ranked or coloured, and freelancers
 * stand apart (ADR-0013). Never money: a client's revenue joins only through `modules/revenue`
 * (invariant 2), outside this module.
 */

// People ------------------------------------------------------------------------------------------

/** One person's task facts for the period (`report_people`). */
export type PersonFacts = {
  memberId: string;
  /** Owner-approved tasks completed in the period, counted for every active assignee. */
  completed: number;
  /** Of the tasks they own (primary owner) completed in the period, those first handed in by the deadline. */
  onTime: number;
  ownedCompleted: number;
  /** Send-backs on the tasks they completed in the period. */
  revisionLoops: number;
  /** Median hours from assignment to the first hand-in, on the tasks they own; null: none. */
  handInHours: number | null;
  /** Median hours from assignment to "Task Noted", notes tapped in the period; null: none. */
  ackLagHours: number | null;
  openNow: number;
  overdueNow: number;
};

export type Person = { id: string; fullName: string; engagement: Engagement };

export type PersonRow = PersonFacts & { fullName: string; engagement: Engagement };

/** Whether a row has anything to say: a person with no task at all in or around the period. */
function quiet(row: PersonFacts): boolean {
  return (
    row.completed === 0 &&
    row.ownedCompleted === 0 &&
    row.openNow === 0 &&
    row.ackLagHours === null &&
    row.handInHours === null
  );
}

/**
 * The people report's rows, split by engagement and **sorted by name** (decision 13: nothing
 * ranked). A person the directory doesn't know (left the organization) keeps their facts under
 * "Someone". With `withQuiet` false the people with nothing in the period fold away (the page
 * names how many).
 */
export function peopleRows(
  facts: readonly PersonFacts[],
  people: readonly Person[],
): { rows: Split<PersonRow[]>; quiet: Split<PersonRow[]> } {
  const byId = new Map(people.map((person) => [person.id, person]));
  const rows: Split<PersonRow[]> = { permanent: [], freelance: [] };
  const still: Split<PersonRow[]> = { permanent: [], freelance: [] };
  for (const fact of facts) {
    const person = byId.get(fact.memberId);
    const row: PersonRow = {
      ...fact,
      fullName: person?.fullName ?? "Someone",
      engagement: person?.engagement ?? "permanent",
    };
    (quiet(row) ? still : rows)[row.engagement].push(row);
  }
  for (const engagement of ENGAGEMENTS) {
    for (const list of [rows[engagement], still[engagement]]) {
      list.sort(
        (a, b) => a.fullName.localeCompare(b.fullName) || a.memberId.localeCompare(b.memberId),
      );
    }
  }
  return { rows, quiet: still };
}

/** One labelled fact of a person's card, in the report's fixed order. */
export type FactLine = { key: string; label: string; value: string };

/** "1 task", "3 tasks". */
function tasks(count: number): string {
  return count === 1 ? "1 task" : `${count} tasks`;
}

/** A person's facts as the card shows them, always in this order and always all of them. */
export function personLines(row: PersonFacts): FactLine[] {
  return [
    { key: "completed", label: "Completed", value: tasks(row.completed) },
    {
      key: "on-time",
      label: "On time",
      value:
        row.ownedCompleted === 0 ? "None of their own" : `${row.onTime} of ${row.ownedCompleted}`,
    },
    {
      key: "loops",
      label: "Revision loops",
      value: row.revisionLoops === 0 ? "None" : sendBacks(row.revisionLoops),
    },
    { key: "hand-in", label: "To first hand-in", value: medianWords(row.handInHours) },
    { key: "ack", label: "Acknowledgement lag", value: medianWords(row.ackLagHours) },
    { key: "open", label: "Open now", value: tasks(row.openNow) },
    { key: "overdue", label: "Overdue now", value: tasks(row.overdueNow) },
  ];
}

function sendBacks(count: number): string {
  return count === 1 ? "1 send-back" : `${count} send-backs`;
}

/** "Median 3.5 h", "No data". */
export function medianWords(hours: number | null): string {
  return hours === null ? "No data" : `Median ${hoursWords(hours)}`;
}

// Delays ------------------------------------------------------------------------------------------

/** A task due in the period that was handed in late or is still past its deadline. */
export type DelayFact = {
  taskId: string;
  title: string;
  primaryOwnerId: string;
  typeName: string | null;
  clientName: string | null;
  dueAt: string;
  handedInAt: string | null;
  open: boolean;
  lateReason: string | null;
};

export type DelayGroup = { key: string; label: string; count: number };

function groupBy(
  facts: readonly DelayFact[],
  keyOf: (fact: DelayFact) => string,
  labelOf: (fact: DelayFact) => string,
): DelayGroup[] {
  const groups = new Map<string, DelayGroup>();
  for (const fact of facts) {
    const key = keyOf(fact);
    const group = groups.get(key) ?? { key, label: labelOf(fact), count: 0 };
    group.count += 1;
    groups.set(key, group);
  }
  return [...groups.values()];
}

/**
 * The delay patterns (decision 14): the late tasks counted by type and by client label (most
 * first: a pattern, not a person) and **by person, by name** (never a ranking of people).
 */
export function delayPatterns(
  facts: readonly DelayFact[],
  nameOf: (memberId: string) => string,
): { byType: DelayGroup[]; byClient: DelayGroup[]; byPerson: DelayGroup[] } {
  const mostFirst = (a: DelayGroup, b: DelayGroup) =>
    b.count - a.count || a.label.localeCompare(b.label);
  return {
    byType: groupBy(
      facts,
      (fact) => fact.typeName ?? "",
      (fact) => fact.typeName ?? "No type",
    ).sort(mostFirst),
    byClient: groupBy(
      facts,
      (fact) => fact.clientName ?? "",
      (fact) => fact.clientName ?? "No client label",
    ).sort(mostFirst),
    byPerson: groupBy(
      facts,
      (fact) => fact.primaryOwnerId,
      (fact) => nameOf(fact.primaryOwnerId),
    ).sort((a, b) => a.label.localeCompare(b.label)),
  };
}

const DAY_MS = 86_400_000;

/** "Due 5 Mar · handed in 2 days late", "Due 20 Mar · still open, 3 days past". */
export function delayWords(fact: DelayFact, now: Date): string {
  const due = `Due ${formatIST(new Date(fact.dueAt), "d MMM")}`;
  const until = fact.handedInAt ? Date.parse(fact.handedInAt) : now.getTime();
  const days = Math.max(1, Math.round((until - Date.parse(fact.dueAt)) / DAY_MS));
  const span = days === 1 ? "1 day" : `${days} days`;
  return fact.handedInAt ? `${due} · handed in ${span} late` : `${due} · still open, ${span} past`;
}

/** "2 tasks", for a group's count. */
export function delayCountWords(count: number): string {
  return tasks(count);
}

// Stage durations (R7) ----------------------------------------------------------------------------

/** One stage name's durations: overall (`projectId` null) or in one project. */
export type StageFact = {
  projectId: string | null;
  projectName: string | null;
  clientName: string | null;
  stageKey: string;
  stageName: string;
  ticks: number;
  medianDays: number;
  longestDays: number;
};

export type StageProject = {
  projectId: string;
  projectName: string;
  clientName: string;
  stages: StageFact[];
};

/**
 * The stage durations (R7: grouped by stage name, ignoring case; groups and revision rounds are
 * just stages): the overall list across projects, **slowest first**, and each project's own,
 * slowest first, the projects by client then name.
 */
export function stageReport(facts: readonly StageFact[]): {
  overall: StageFact[];
  projects: StageProject[];
} {
  const slowest = (a: StageFact, b: StageFact) =>
    b.medianDays - a.medianDays || b.ticks - a.ticks || a.stageKey.localeCompare(b.stageKey);
  const overall = facts.filter((fact) => fact.projectId === null).sort(slowest);
  const projects = new Map<string, StageProject>();
  for (const fact of facts) {
    if (fact.projectId === null) continue;
    const project = projects.get(fact.projectId) ?? {
      projectId: fact.projectId,
      projectName: fact.projectName ?? "A project",
      clientName: fact.clientName ?? "",
      stages: [],
    };
    project.stages.push(fact);
    projects.set(fact.projectId, project);
  }
  const list = [...projects.values()];
  for (const project of list) project.stages.sort(slowest);
  list.sort(
    (a, b) =>
      a.clientName.localeCompare(b.clientName) ||
      a.projectName.localeCompare(b.projectName) ||
      a.projectId.localeCompare(b.projectId),
  );
  return { overall, projects: list };
}

/** "2.5 days", "1 day", "under an hour" (≈ 0; it follows "Median" or "longest"). */
export function daysWords(days: number): string {
  if (days < 1 / 24) return "under an hour";
  if (days < 1) {
    const hours = Math.round(days * 24);
    return hours === 1 ? "1 hour" : `${hours} hours`;
  }
  const rounded = Math.round(days * 10) / 10;
  return rounded === 1 ? "1 day" : `${rounded} days`;
}

/** "Median 3 days · longest 8 days · 12 done". */
export function stageWords(fact: Pick<StageFact, "medianDays" | "longestDays" | "ticks">): string {
  return `Median ${daysWords(fact.medianDays)} · longest ${daysWords(fact.longestDays)} · ${fact.ticks} done`;
}

// Client work ---------------------------------------------------------------------------------------

/** One client's deliverables for the period (`report_client_work`). Counts only: never money. */
export type ClientWorkFacts = {
  clientId: string;
  clientName: string;
  planned: number;
  done: number;
  doneOnTime: number;
  doneInPeriod: number;
  overdueNow: number;
  onHold: number;
  projectsCompleted: number;
};

function deliverables(count: number): string {
  return count === 1 ? "1 deliverable" : `${count} deliverables`;
}

/** A client's lines, in the report's fixed order. */
export function clientLines(row: ClientWorkFacts): FactLine[] {
  return [
    {
      key: "planned",
      label: "Planned in the period",
      value: row.planned === 0 ? "Nothing planned" : `${row.done} of ${row.planned} done`,
    },
    {
      key: "on-time",
      label: "On time",
      value: row.planned === 0 ? "—" : `${row.doneOnTime} of ${row.planned}`,
    },
    { key: "done", label: "Done in the period", value: deliverables(row.doneInPeriod) },
    { key: "overdue", label: "Overdue now", value: deliverables(row.overdueNow) },
    { key: "held", label: "On hold now", value: deliverables(row.onHold) },
    {
      key: "projects",
      label: "Projects completed",
      value: row.projectsCompleted === 1 ? "1 project" : `${row.projectsCompleted} projects`,
    },
  ];
}

/** The totals across clients, for the line above the list. */
export function clientTotals(rows: readonly ClientWorkFacts[]): ClientWorkFacts {
  const total: ClientWorkFacts = {
    clientId: "",
    clientName: "All clients",
    planned: 0,
    done: 0,
    doneOnTime: 0,
    doneInPeriod: 0,
    overdueNow: 0,
    onHold: 0,
    projectsCompleted: 0,
  };
  for (const row of rows) {
    total.planned += row.planned;
    total.done += row.done;
    total.doneOnTime += row.doneOnTime;
    total.doneInPeriod += row.doneInPeriod;
    total.overdueNow += row.overdueNow;
    total.onHold += row.onHold;
    total.projectsCompleted += row.projectsCompleted;
  }
  return total;
}

/**
 * One client's deliverables for a period (`report_client_deliverables`; the Owner's summary on
 * the client's page, owner 30 Nov 2026). Counts only, never money.
 */
export type ClientDeliverables = {
  planned: number;
  done: number;
  doneOnTime: number;
  /** Planned and not done, overdue ones included (owner 29 Nov). */
  pending: number;
  /** Of the pending, past the planned date (the bar's red part). */
  pendingOverdue: number;
  overdueNow: number;
  onHold: number;
  projectsCompleted: number;
};

/** The summary's bar: shares of the planned, in order done, pending, overdue (each 0..100). */
export type DeliverableBar = { done: number; pending: number; overdue: number };

export function deliverableBar(facts: ClientDeliverables): DeliverableBar {
  if (facts.planned <= 0) return { done: 0, pending: 0, overdue: 0 };
  const share = (count: number) => (Math.max(0, count) / facts.planned) * 100;
  const overdue = Math.min(facts.pendingOverdue, facts.pending);
  return {
    done: share(facts.done),
    pending: share(facts.pending - overdue),
    overdue: share(overdue),
  };
}

/** "50%", or null while nothing planned is done (no percentage of nothing). */
export function onTimePercent(facts: ClientDeliverables): string | null {
  if (facts.done <= 0) return null;
  return `${Math.round((facts.doneOnTime / facts.done) * 100)}%`;
}

/** The summary's lines under the bar, in plain words. */
export function deliverableSummaryLines(facts: ClientDeliverables): FactLine[] {
  const percent = onTimePercent(facts);
  return [
    { key: "planned", label: "Planned", value: deliverables(facts.planned) },
    { key: "done", label: "Done", value: `${facts.done} of ${facts.planned}` },
    {
      key: "pending",
      label: "Pending",
      value:
        facts.pendingOverdue > 0
          ? `${facts.pending} · ${facts.pendingOverdue} overdue`
          : String(facts.pending),
    },
    {
      key: "on-time",
      label: "On time",
      value: percent ? `${percent} of those done` : "Nothing done yet",
    },
    { key: "overdue", label: "Overdue now", value: deliverables(facts.overdueNow) },
    { key: "held", label: "On hold now", value: deliverables(facts.onHold) },
    {
      key: "projects",
      label: "Projects completed",
      value: facts.projectsCompleted === 1 ? "1 project" : `${facts.projectsCompleted} projects`,
    },
  ];
}

/** One client's row in the By Admin view (`report_client_work_by_admin`). */
export type ClientAdminFacts = ClientDeliverables & {
  clientId: string;
  clientName: string;
  /** The client's Admin now; null: no Admin ("Unassigned"). */
  adminId: string | null;
};

export type AdminGroup = {
  /** null: the clients with no Admin ("Unassigned"). */
  adminId: string | null;
  name: string;
  totals: ClientDeliverables;
  clients: ClientAdminFacts[];
};

const ZERO: ClientDeliverables = {
  planned: 0,
  done: 0,
  doneOnTime: 0,
  pending: 0,
  pendingOverdue: 0,
  overdueNow: 0,
  onHold: 0,
  projectsCompleted: 0,
};

function addFacts(total: ClientDeliverables, row: ClientDeliverables): ClientDeliverables {
  return {
    planned: total.planned + row.planned,
    done: total.done + row.done,
    doneOnTime: total.doneOnTime + row.doneOnTime,
    pending: total.pending + row.pending,
    pendingOverdue: total.pendingOverdue + row.pendingOverdue,
    overdueNow: total.overdueNow + row.overdueNow,
    onHold: total.onHold + row.onHold,
    projectsCompleted: total.projectsCompleted + row.projectsCompleted,
  };
}

/** Most urgent first (owner 30 Nov: "nothing visually asserts what's important"): the most
 * overdue, then the most pending, then by name. */
function byUrgency<T extends { name: string; facts: ClientDeliverables }>(a: T, b: T): number {
  return (
    b.facts.overdueNow - a.facts.overdueNow ||
    b.facts.pending - a.facts.pending ||
    a.name.localeCompare(b.name, "en-IN")
  );
}

/** Nothing overdue and nothing pending: the card or line stays quiet ("All done"). */
export function isCalm(facts: ClientDeliverables): boolean {
  return facts.overdueNow === 0 && facts.pending === 0;
}

/**
 * The By Admin view (owner 29 Nov 2026): the clients grouped by their Admin now, with each
 * group's totals; clients with no Admin together under "Unassigned". An Admin with no client in
 * the rows is not listed. Groups and their clients most urgent first.
 */
export function byAdmin(
  rows: readonly ClientAdminFacts[],
  nameOf: (adminId: string) => string,
): AdminGroup[] {
  const groups = new Map<string, AdminGroup>();
  for (const row of rows) {
    const key = row.adminId ?? "";
    const group = groups.get(key) ?? {
      adminId: row.adminId,
      name: row.adminId === null ? "Unassigned" : nameOf(row.adminId),
      totals: ZERO,
      clients: [],
    };
    group.totals = addFacts(group.totals, row);
    group.clients.push(row);
    groups.set(key, group);
  }
  const ranked = [...groups.values()];
  for (const group of ranked) {
    group.clients.sort((a, b) =>
      byUrgency({ name: a.clientName, facts: a }, { name: b.clientName, facts: b }),
    );
  }
  return ranked.sort((a, b) =>
    byUrgency({ name: a.name, facts: a.totals }, { name: b.name, facts: b.totals }),
  );
}

/** A client line's figures, short: "6/9 · 2 overdue", or "All done" / "Nothing planned". */
export function clientLineWords(facts: ClientDeliverables): {
  main: string;
  overdue: string | null;
} {
  if (isCalm(facts)) {
    return { main: facts.planned === 0 ? "Nothing planned" : "All done", overdue: null };
  }
  return {
    main: `${facts.done}/${facts.planned}`,
    overdue: facts.overdueNow > 0 ? `${facts.overdueNow} overdue` : null,
  };
}

/** The small secondary figures under an Admin's big number. */
export function adminSecondary(facts: ClientDeliverables): string[] {
  const parts = [`${facts.done}/${facts.planned} done`];
  const percent = onTimePercent(facts);
  if (percent) parts.push(`${percent} on time`);
  if (facts.onHold > 0) parts.push(`${facts.onHold} on hold`);
  if (facts.projectsCompleted > 0) {
    parts.push(
      facts.projectsCompleted === 1
        ? "1 project completed"
        : `${facts.projectsCompleted} projects completed`,
    );
  }
  return parts;
}

/** The pace and trend figures per client (`report_client_pace`; By Admin v2, owner 30 Nov). */
export type Pace = {
  dueSoFar: number;
  dueNext3Days: number;
  /** Days past its planned date of the oldest open overdue deliverable; null: none overdue. */
  oldestOverdueDays: number | null;
  prevPlanned: number;
  prevDone: number;
  prevDoneOnTime: number;
  prevPending: number;
};

export type PacedFacts = ClientDeliverables & Pace;
export type PacedClient = ClientAdminFacts & Pace;

const NO_PACE: Pace = {
  dueSoFar: 0,
  dueNext3Days: 0,
  oldestOverdueDays: null,
  prevPlanned: 0,
  prevDone: 0,
  prevDoneOnTime: 0,
  prevPending: 0,
};

/** Each client's row with its pace (a client with none: zeros). */
export function withPace(
  rows: readonly ClientAdminFacts[],
  paces: ReadonlyMap<string, Pace>,
): PacedClient[] {
  return rows.map((row) => ({ ...row, ...(paces.get(row.clientId) ?? NO_PACE) }));
}

/** Behind: something overdue. At risk: nothing overdue, but due in the next 3 days and not done. */
export type PaceStatus = "behind" | "at-risk" | "on-track";

export function paceStatus(facts: Pick<PacedFacts, "overdueNow" | "dueNext3Days">): PaceStatus {
  if (facts.overdueNow > 0) return "behind";
  if (facts.dueNext3Days > 0) return "at-risk";
  return "on-track";
}

export const PACE_STATUS_LABELS: Record<PaceStatus, string> = {
  behind: "Behind",
  "at-risk": "At risk",
  "on-track": "On track",
};

const STATUS_RANK: Record<PaceStatus, number> = { behind: 0, "at-risk": 1, "on-track": 2 };

/** The sum of rows' figures (the oldest overdue is the oldest of all). */
export function sumPaced(rows: readonly PacedFacts[]): PacedFacts {
  const total: PacedFacts = { ...ZERO, ...NO_PACE };
  for (const row of rows) {
    total.planned += row.planned;
    total.done += row.done;
    total.doneOnTime += row.doneOnTime;
    total.pending += row.pending;
    total.pendingOverdue += row.pendingOverdue;
    total.overdueNow += row.overdueNow;
    total.onHold += row.onHold;
    total.projectsCompleted += row.projectsCompleted;
    total.dueSoFar += row.dueSoFar;
    total.dueNext3Days += row.dueNext3Days;
    total.prevPlanned += row.prevPlanned;
    total.prevDone += row.prevDone;
    total.prevDoneOnTime += row.prevDoneOnTime;
    total.prevPending += row.prevPending;
    if (row.oldestOverdueDays !== null) {
      total.oldestOverdueDays = Math.max(total.oldestOverdueDays ?? 0, row.oldestOverdueDays);
    }
  }
  return total;
}

export type PacedGroup = {
  adminId: string | null;
  name: string;
  status: PaceStatus;
  totals: PacedFacts;
  clients: PacedClient[];
};

function paceOrder(
  a: { name: string; facts: PacedFacts },
  b: { name: string; facts: PacedFacts },
): number {
  return (
    STATUS_RANK[paceStatus(a.facts)] - STATUS_RANK[paceStatus(b.facts)] ||
    b.facts.overdueNow - a.facts.overdueNow ||
    b.facts.pending - a.facts.pending ||
    a.name.localeCompare(b.name, "en-IN")
  );
}

/**
 * By Admin v2 (owner 30 Nov 2026): the clients grouped by their Admin now ("Unassigned" for
 * none), each group with its totals and status; groups and their clients Behind → At risk → On
 * track, then by overdue, then pending, then name.
 */
export function pacedByAdmin(
  rows: readonly PacedClient[],
  nameOf: (adminId: string) => string,
): PacedGroup[] {
  const members = new Map<string, PacedClient[]>();
  for (const row of rows) {
    const key = row.adminId ?? "";
    members.set(key, [...(members.get(key) ?? []), row]);
  }
  const groups: PacedGroup[] = [...members.entries()].map(([key, clients]) => {
    const totals = sumPaced(clients);
    return {
      adminId: key === "" ? null : key,
      name: key === "" ? "Unassigned" : nameOf(key),
      status: paceStatus(totals),
      totals,
      clients: [...clients].sort((a, b) =>
        paceOrder({ name: a.clientName, facts: a }, { name: b.clientName, facts: b }),
      ),
    };
  });
  return groups.sort((a, b) =>
    paceOrder({ name: a.name, facts: a.totals }, { name: b.name, facts: b.totals }),
  );
}

/** A whole percentage, or null when there is nothing to divide by. */
export function percentOf(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 100) : null;
}

/** "▲3", "▼2" or "=" against the period before (neutral words: the arrow carries it). */
export function trendArrow(now: number, before: number): string {
  if (now === before) return "=";
  return now > before ? `▲${now - before}` : `▼${before - now}`;
}
