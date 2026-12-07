import { formatIST, type ISODate, istDayStart } from "@/core/time";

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
  /** Open, project working, undated, its period not ended (owner 1 Dec 2026). */
  noDate: number;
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
      value: row.planned === 0 ? "—" : onTimeWords(row.doneOnTime, row.done),
    },
    { key: "done", label: "Done in the period", value: deliverables(row.doneInPeriod) },
    { key: "overdue", label: "Overdue now", value: deliverables(row.overdueNow) },
    { key: "no-date", label: "No date now", value: deliverables(row.noDate) },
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
    noDate: 0,
    onHold: 0,
    projectsCompleted: 0,
  };
  for (const row of rows) {
    total.planned += row.planned;
    total.done += row.done;
    total.doneOnTime += row.doneOnTime;
    total.doneInPeriod += row.doneInPeriod;
    total.overdueNow += row.overdueNow;
    total.noDate += row.noDate;
    total.onHold += row.onHold;
    total.projectsCompleted += row.projectsCompleted;
  }
  return total;
}

/**
 * One client's figures for a period (`report_client_board`; owner 30 Nov 2026: the By Admin view
 * and the client summary). The period's planned deliverables split into five parts that add up
 * to `planned`: done, overdue, no date (open and undated, its period not ended: owner 1 Dec 2026),
 * held (project on hold) and on track (dated, not yet due). Each deliverable counts in the period of
 * its period date (`app.deliverable_period_date`: planned date, else its cycle's end, else the
 * project's delivery date). Overdue from
 * outside the period is apart (`overdueOutside`), never in that sum. Counts only, never money.
 */
export type BoardFacts = {
  planned: number;
  done: number;
  overdue: number;
  /** Open, project working, undated, its period not ended (amber, never red: owner 1 Dec 2026). */
  noDate: number;
  held: number;
  onTrack: number;
  doneOnTime: number;
  overdueOutside: number;
  /** Days past its date of the oldest open overdue deliverable; null: none overdue. */
  oldestOverdueDays: number | null;
  dueSoFar: number;
  dueNext3Days: number;
  projectsCompleted: number;
  prevPlanned: number;
  prevDone: number;
  prevDoneOnTime: number;
  /** The previous period's not done (overdue, on track and on hold alike). */
  prevOpen: number;
};

export type BoardClient = BoardFacts & {
  clientId: string;
  clientName: string;
  /** The client's Admin now (or the Owner, since v3.0.1); null: none. */
  adminId: string | null;
};

export const EMPTY_BOARD: BoardFacts = {
  planned: 0,
  done: 0,
  overdue: 0,
  noDate: 0,
  held: 0,
  onTrack: 0,
  doneOnTime: 0,
  overdueOutside: 0,
  oldestOverdueDays: null,
  dueSoFar: 0,
  dueNext3Days: 0,
  projectsCompleted: 0,
  prevPlanned: 0,
  prevDone: 0,
  prevDoneOnTime: 0,
  prevOpen: 0,
};

/** Not done yet: overdue, no date, on track and on hold (they add up with done to planned). */
export function openCount(facts: BoardFacts): number {
  return facts.overdue + facts.noDate + facts.onTrack + facts.held;
}

/** Everything overdue now: the period's and earlier ones. */
export function overdueAll(facts: BoardFacts): number {
  return facts.overdue + facts.overdueOutside;
}

/** The bar: each part's share of the planned (owner's order: done, overdue, no date, on track, on hold). */
export type BoardBar = {
  done: number;
  overdue: number;
  noDate: number;
  onTrack: number;
  held: number;
};

export function boardBar(
  facts: Pick<BoardFacts, "planned" | "done" | "overdue" | "noDate" | "onTrack" | "held">,
): BoardBar {
  if (facts.planned <= 0) return { done: 0, overdue: 0, noDate: 0, onTrack: 0, held: 0 };
  const share = (count: number) => (Math.max(0, count) / facts.planned) * 100;
  return {
    done: share(facts.done),
    overdue: share(facts.overdue),
    noDate: share(facts.noDate),
    onTrack: share(facts.onTrack),
    held: share(facts.held),
  };
}

/** A whole percentage, or null when there is nothing to divide by. */
export function percentOf(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 100) : null;
}

/** One "on time" everywhere: "3 of 4 done (75%)", done as the denominator. */
export function onTimeWords(doneOnTime: number, done: number): string {
  const percent = percentOf(doneOnTime, done);
  return percent === null ? "Nothing done yet" : `${doneOnTime} of ${done} done (${percent}%)`;
}

/** "+2 overdue from outside this period", or null. */
export function outsideWords(facts: BoardFacts): string | null {
  if (facts.overdueOutside <= 0) return null;
  return `+${facts.overdueOutside} overdue from outside this period`;
}

/**
 * The client summary's one muted line of extras (owner 30 Nov 2026, the trimmed design), each only
 * when it isn't zero: "On time 6 of 6 · On hold 1 · 1 project completed · oldest overdue 5 days".
 */
export function summaryExtras(facts: BoardFacts): string[] {
  const parts: string[] = [];
  if (facts.done > 0) parts.push(`On time ${facts.doneOnTime} of ${facts.done}`);
  if (facts.held > 0) parts.push(`On hold ${facts.held}`);
  if (facts.projectsCompleted > 0) {
    parts.push(
      facts.projectsCompleted === 1
        ? "1 project completed"
        : `${facts.projectsCompleted} projects completed`,
    );
  }
  if (facts.oldestOverdueDays !== null) {
    parts.push(
      `oldest overdue ${facts.oldestOverdueDays === 1 ? "1 day" : `${facts.oldestOverdueDays} days`}`,
    );
  }
  return parts;
}

/** Behind: anything overdue (the period's or earlier). At risk: due in 3 days, not done. */
export type PaceStatus = "behind" | "at-risk" | "on-track";

export function paceStatus(facts: BoardFacts): PaceStatus {
  if (overdueAll(facts) > 0) return "behind";
  // Undated deliverables are a risk until they get a date (owner 1 Dec 2026: amber, never red).
  if (facts.dueNext3Days > 0 || facts.noDate > 0) return "at-risk";
  return "on-track";
}

export const PACE_STATUS_LABELS: Record<PaceStatus, string> = {
  behind: "Behind",
  "at-risk": "At risk",
  "on-track": "On track",
};

/** Nothing open and nothing overdue: the card or line stays quiet ("All done"). */
export function isSettled(facts: BoardFacts): boolean {
  return openCount(facts) === 0 && facts.overdueOutside === 0;
}

const STATUS_RANK: Record<PaceStatus, number> = { behind: 0, "at-risk": 1, "on-track": 2 };

/** The sum of rows' figures (the oldest overdue is the oldest of all). */
export function sumBoard(rows: readonly BoardFacts[]): BoardFacts {
  const total: BoardFacts = { ...EMPTY_BOARD };
  for (const row of rows) {
    total.planned += row.planned;
    total.done += row.done;
    total.overdue += row.overdue;
    total.noDate += row.noDate;
    total.held += row.held;
    total.onTrack += row.onTrack;
    total.doneOnTime += row.doneOnTime;
    total.overdueOutside += row.overdueOutside;
    total.dueSoFar += row.dueSoFar;
    total.dueNext3Days += row.dueNext3Days;
    total.projectsCompleted += row.projectsCompleted;
    total.prevPlanned += row.prevPlanned;
    total.prevDone += row.prevDone;
    total.prevDoneOnTime += row.prevDoneOnTime;
    total.prevOpen += row.prevOpen;
    if (row.oldestOverdueDays !== null) {
      total.oldestOverdueDays = Math.max(total.oldestOverdueDays ?? 0, row.oldestOverdueDays);
    }
  }
  return total;
}

export type BoardGroup = {
  adminId: string | null;
  name: string;
  status: PaceStatus;
  totals: BoardFacts;
  clients: BoardClient[];
};

function urgency(
  a: { name: string; facts: BoardFacts },
  b: { name: string; facts: BoardFacts },
): number {
  return (
    STATUS_RANK[paceStatus(a.facts)] - STATUS_RANK[paceStatus(b.facts)] ||
    overdueAll(b.facts) - overdueAll(a.facts) ||
    openCount(b.facts) - openCount(a.facts) ||
    a.name.localeCompare(b.name, "en-IN")
  );
}

/**
 * By Admin (owner 29 and 30 Nov 2026; the card approved 1 Dec): the clients grouped by their Admin
 * now, each group with its totals and status. The cards stand in name order with "Yours" (the
 * Owner's own clients, and those with no Admin) last: no ranking. Inside a card its clients go
 * worst first (Behind → At risk → On track, then by overdue, then by what is open).
 */
export function boardByAdmin(
  rows: readonly BoardClient[],
  nameOf: (adminId: string) => string,
  ownerId: string | null = null,
): BoardGroup[] {
  const members = new Map<string, BoardClient[]>();
  for (const row of rows) {
    const key = row.adminId === null || row.adminId === ownerId ? "" : row.adminId;
    members.set(key, [...(members.get(key) ?? []), row]);
  }
  const groups: BoardGroup[] = [...members.entries()].map(([key, clients]) => {
    const totals = sumBoard(clients);
    return {
      adminId: key === "" ? null : key,
      name: key === "" ? "Yours" : nameOf(key),
      status: paceStatus(totals),
      totals,
      clients: [...clients].sort((a, b) =>
        urgency({ name: a.clientName, facts: a }, { name: b.clientName, facts: b }),
      ),
    };
  });
  return groups.sort(
    (a, b) =>
      Number(a.adminId === null) - Number(b.adminId === null) ||
      a.name.localeCompare(b.name, "en-IN"),
  );
}

/** One By Admin card's facts row (`report_admin_facts`; null admin: Yours). Never money. */
export type AdminFacts = {
  adminId: string | null;
  /** Deliverables rejected in the period. */
  sentBack: number;
  /** The median hours from done to approved, for those approved in the period; null: none. */
  approveMedianHours: number | null;
  /** Escalations open now (the morning message's rule), and when the oldest was told. */
  escalated: number;
  toldAt: string | null;
  /** v3.4: open overdue deliverables from before the period (`report_admin_facts_v2`). */
  overdueEarlier: number;
  /** v3.4: open on-track deliverables planned from today to Sunday (IST). */
  dueThisWeek: number;
  /** v3.4: the open overdue deliverable with the earliest date, any period. */
  oldestOverdue: (CardDeliverable & { days: number }) | null;
  /** v3.4: the open on-track deliverable planned soonest from today. */
  nextDue: (CardDeliverable & { date: string }) | null;
};

/** A deliverable the By Admin card names (v3.4's next action), with where it opens. */
export type CardDeliverable = {
  itemId: string;
  projectId: string;
  cycleId: string | null;
  clientId: string;
  title: string;
  clientName: string;
};

export const EMPTY_ADMIN_FACTS: Omit<AdminFacts, "adminId"> = {
  sentBack: 0,
  approveMedianHours: null,
  escalated: 0,
  toldAt: null,
  overdueEarlier: 0,
  dueThisWeek: 0,
  oldestOverdue: null,
  nextDue: null,
};

/** Where a named deliverable opens: its project, with the deliverable's sheet open (as Stuck now). */
export function deliverableHref(item: CardDeliverable): string {
  const cycle = item.cycleId ? `cycle=${item.cycleId}&` : "";
  return `/clients/${item.clientId}/projects/${item.projectId}?${cycle}item=${item.itemId}`;
}

/**
 * The By Admin card's next action (owner 2 Dec 2026; replaces the pace words on the month line):
 * the oldest overdue deliverable, else what is due this week and the next one (or, with nothing
 * due this week, "Next: ‹item› (‹client›), ‹day›"), else (every open one
 * undated) a nudge to add dates. Null when nothing is open.
 */
export function nextActionWords(
  facts: Pick<AdminFacts, "oldestOverdue" | "nextDue" | "dueThisWeek">,
  totals: Pick<BoardFacts, "noDate">,
  today: string,
): { text: string; tone: Tone; href: string | null } | null {
  const named = (item: CardDeliverable) => `${item.title} (${item.clientName})`;
  if (facts.oldestOverdue) {
    const days = facts.oldestOverdue.days;
    return {
      text: `Oldest overdue: ${named(facts.oldestOverdue)}, ${days === 1 ? "1 day" : `${days} days`}`,
      tone: "bad",
      href: deliverableHref(facts.oldestOverdue),
    };
  }
  if (facts.nextDue && facts.dueThisWeek === 0) {
    return {
      text: `Next: ${named(facts.nextDue)}, ${dueDayWords(facts.nextDue.date, today)}`,
      tone: "quiet",
      href: deliverableHref(facts.nextDue),
    };
  }
  if (facts.nextDue) {
    return {
      text: `Due this week: ${facts.dueThisWeek} · next ${named(facts.nextDue)}, ${dueDayWords(facts.nextDue.date, today)}`,
      tone: "quiet",
      href: deliverableHref(facts.nextDue),
    };
  }
  if (totals.noDate > 0) return { text: "Add dates to track deadlines", tone: "warn", href: null };
  return null;
}

/** "today", "tomorrow", "Friday" within the week ahead, else "12 Dec" (IST dates, `core/time`). */
function dueDayWords(date: string, today: string): string {
  const day = istDayStart(date as ISODate);
  const days = Math.round((day.getTime() - istDayStart(today as ISODate).getTime()) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "tomorrow";
  return formatIST(day, days < 7 ? "EEEE" : "d MMM");
}

/** "Approves in": "3 h" under a day, "1.4 d" from a day on, "—" when nothing was approved. */
export function approveWords(hours: number | null): string {
  if (hours === null) return "—";
  if (hours < 24) return `${Math.round(hours)} h`;
  return `${(hours / 24).toFixed(1)} d`;
}

export type Tone = "good" | "warn" | "bad" | "quiet";

/** A client's one key number on the card (owner 1 Dec 2026): the worst thing about it first. */
export function clientKeyNumber(client: BoardFacts): { text: string; tone: Tone } {
  if (client.overdue > 0) return { text: `${client.overdue} overdue`, tone: "bad" };
  if (client.overdueOutside > 0)
    return { text: `${client.overdueOutside} overdue earlier`, tone: "bad" };
  if (client.noDate > 0) return { text: `${client.noDate} no date`, tone: "warn" };
  if (client.planned === 0) return { text: "Nothing planned", tone: "quiet" };
  if (openCount(client) === 0) return { text: "All done", tone: "good" };
  if (client.onTrack === 0 && client.held > 0) return { text: "On hold", tone: "quiet" };
  return { text: `${client.onTrack} on track`, tone: "quiet" };
}

/** "▲3", "▼2" or "=" against the period before (neutral words: the arrow carries it). */
export function trendArrow(now: number, before: number): string {
  if (now === before) return "=";
  return now > before ? `▲${now - before}` : `▼${before - now}`;
}

/**
 * Client work · By client and the client page (v3.9, locked 3 Dec 2026): one client's row from
 * `report_client_board_v3`: the board's figures plus whether it is Active (an Active client with
 * nothing planned is the landing's "client with nothing planned"), what is stuck there now (waiting
 * more than 3 days at the next stage, the landing's rule) and how often its work was sent back in
 * the period. Counts only, never money.
 */
export type ClientRow = BoardClient & {
  adminName: string | null;
  active: boolean;
  stuck: number;
  /** The longest stuck wait, in days (one decimal); null: nothing stuck. */
  stuckOldestDays: number | null;
  stuckOldestStage: string | null;
  sentBack: number;
};

export type ProjectRecurrence = "one_time" | "weekly" | "monthly";

/** One project's part of its client's period (the client page's By project rows). */
export type ProjectPart = {
  projectId: string;
  projectName: string;
  recurrence: ProjectRecurrence;
  deliveryDate: ISODate | null;
} & Pick<BoardFacts, "planned" | "done" | "overdue" | "noDate" | "held" | "onTrack" | "doneOnTime">;

/** The client page's card: the client's figures and its projects, in one read. */
export type ClientSummary = { client: ClientRow; projects: ProjectPart[] };

/** An Active client with no live deliverable in the period (amber "Nothing planned"). */
export function isNothingPlanned(row: Pick<ClientRow, "active" | "planned">): boolean {
  return row.active && row.planned === 0;
}

/**
 * By client's order (owner Q1, 3 Dec 2026, exactly): overdue (most first) → clients with nothing
 * planned → no date (most first) → stuck (most first) → name A–Z.
 */
export function byNeed<T extends ClientRow>(rows: readonly T[]): T[] {
  const band = (row: ClientRow) =>
    row.overdue > 0 ? 0 : isNothingPlanned(row) ? 1 : row.noDate > 0 ? 2 : row.stuck > 0 ? 3 : 4;
  return [...rows].sort(
    (a, b) =>
      band(a) - band(b) ||
      b.overdue - a.overdue ||
      b.noDate - a.noDate ||
      b.stuck - a.stuck ||
      a.clientName.localeCompare(b.clientName, "en-IN"),
  );
}

/** The one number that matters most on a row (the drawing's key, in words on a phone). */
export function rowKey(
  row: Pick<BoardFacts, "planned" | "overdue" | "noDate" | "held" | "onTrack"> & {
    active?: boolean;
  },
): { text: string; tone: Tone } {
  if (row.planned === 0) {
    return { text: "Nothing planned", tone: row.active === false ? "quiet" : "warn" };
  }
  if (row.overdue > 0) return { text: `${row.overdue} overdue`, tone: "bad" };
  if (row.noDate > 0) return { text: `${row.noDate} no date`, tone: "warn" };
  if (row.held > 0) return { text: `${row.held} on hold`, tone: "quiet" };
  if (row.onTrack > 0) return { text: `${row.onTrack} on track`, tone: "quiet" };
  return { text: "All done", tone: "good" };
}

/** How many Active clients have nothing planned: the landing's footer count, as rows. */
export function nothingPlannedCount(rows: readonly ClientRow[]): number {
  return rows.filter(isNothingPlanned).length;
}

const RECURRENCE_WORDS: Record<ProjectRecurrence, string> = {
  one_time: "One-time",
  weekly: "Weekly",
  monthly: "Monthly",
};

/** "Monthly", "Weekly", "One-time · delivery 22 Dec" or "One-time · no delivery date". */
export function projectKindWords(
  project: Pick<ProjectPart, "recurrence" | "deliveryDate">,
): string {
  const kind = RECURRENCE_WORDS[project.recurrence];
  if (project.recurrence !== "one_time") return kind;
  return project.deliveryDate
    ? `${kind} · delivery ${formatIST(istDayStart(project.deliveryDate), "d MMM")}`
    : `${kind} · no delivery date`;
}

/** "2 stuck here · oldest 4 days at Client review", or the quiet line when nothing is. */
export function stuckHereWords(
  row: Pick<ClientRow, "stuck" | "stuckOldestDays" | "stuckOldestStage">,
): {
  text: string;
  quiet: boolean;
} {
  if (row.stuck <= 0) return { text: "Nothing stuck over 3 days", quiet: true };
  const days = Math.floor(row.stuckOldestDays ?? 0);
  const at = row.stuckOldestStage ? ` at ${row.stuckOldestStage}` : "";
  return { text: `${row.stuck} stuck here · oldest ${daysWords(days)}${at}`, quiet: false };
}

/** "Sent back 3 times in December", or the quiet "Not sent back in December". */
export function sentBackWords(sentBack: number, phrase: string): { text: string; quiet: boolean } {
  if (sentBack <= 0) return { text: `Not sent back ${phrase}`, quiet: true };
  return {
    text: `Sent back ${sentBack === 1 ? "once" : `${sentBack} times`} ${phrase}`,
    quiet: false,
  };
}
