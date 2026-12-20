import { formatRupees } from "@/core/lib/rupees";
import {
  formatDateTimeFull as formatDateTime,
  formatFileStamp,
  formatIST,
  formatTimeFull as formatTime,
  istDayStart,
} from "@/core/time";

/**
 * "Everything, for your AI assistant" (master export, advisor-approved plan 3 Dec 2026): the
 * Owner's whole business today as one Markdown text, for an AI assistant to read. A PURE builder:
 * the route assembles each section from the SAME reads the screens use (so the numbers match) and
 * maps them into these plain shapes; this file only words them. Deterministic for the same input.
 * Money appears only in `revenue` and `expenses`, both Owner-only reads (ADR-0007 amendment
 * 2026-12-03); the text is never stored.
 */

export type ExportMode = "full" | "since_last";

/** What the Owner did with the text: each is recorded (a build alone is not). */
export type ExportAction = "copy" | "share" | "download";

/** The section names, in order: also what `export_record` keeps (names only, never content). */
export const SECTIONS = [
  "today",
  "waiting",
  "tasks",
  "client_work",
  "team",
  "expenses",
  "revenue",
  "tomorrow",
  "changes",
] as const;
export type SectionName = (typeof SECTIONS)[number];

/** Long lists are capped, most urgent first, with a "+n more" line (advisor 3 Dec). */
export const TASK_CAP = 200;
export const ACTIVITY_CAP = 150;

/** "What changed" looks back this many days in Full mode. */
export const CHANGES_DAYS = 7;

export type TodayFacts = {
  isDayOff: string | null;
  started: number;
  present: number;
  onLeave: number;
  absent: number;
  waiting: number;
  notStarted: number;
  late: number;
  leftEarly: number;
  overtime: number;
  tasksCompleted: number;
  deliverablesDone: number;
  overdueNow: number;
};

export type WaitingKind = "day" | "early_leave" | "extra_work" | "leave" | "claim" | "task";

export type WaitingItem = {
  kind: WaitingKind;
  who: string;
  what: string;
  /** When it started waiting (an instant). */
  since: string;
};

export type TaskLine = {
  title: string;
  owner: string;
  /** The deadline (an instant). */
  dueAt: string;
  overdue: boolean;
  held: boolean;
  /** "In progress", "Handed in", … */
  state: string;
  client: string | null;
};

export type ClientLine = {
  name: string;
  admin: string | null;
  planned: number;
  done: number;
  overdue: number;
  overdueFromEarlier: number;
  noDate: number;
  onHold: number;
};

export type StuckLine = {
  client: string;
  project: string;
  item: string;
  stage: string;
  days: number;
  admin: string | null;
};

export type TeamLine = {
  name: string;
  worked: number;
  leave: number;
  absent: number;
  notDecided: number;
  late: number;
  overtimeNotes: number;
  compEarned: number;
};

export type ExpenseLine = { name: string; amount: number; date: string };

export type RevenueFacts = {
  month: string;
  potential: number;
  achieved: number;
  remaining: number;
  onHold: number;
  closedNotAchieved: number;
  notPriced: number;
};

export type EventLine = {
  title: string;
  startAt: string | null;
  endAt: string | null;
  location: string | null;
  people: string[];
};

export type ChangeLine = { at: string; actor: string | null; entity: string; action: string };

export type EverythingInput = {
  /** When the text was built (an instant). */
  asOf: string;
  mode: ExportMode;
  /** The last export's time (an instant), the start of "What changed" in Since mode. */
  since: string | null;
  today: TodayFacts;
  waiting: WaitingItem[];
  tasks: TaskLine[];
  /** Tasks due tomorrow among `tasks` (counted from the same rows). */
  dueTomorrow: number;
  clients: ClientLine[];
  stuck: StuckLine[];
  /** Stuck over 3 days in all (the Work card's figure: may exceed `stuck`'s rows). */
  stuckTotal: number;
  unplannedClients: number;
  workingDays: { month: number; soFar: number };
  team: TeamLine[];
  expenses: ExpenseLine[];
  /** Null: no `finance.view`, or the read failed; the section says so. */
  revenue: RevenueFacts | null;
  tomorrow: { date: string; events: EventLine[] };
  changes: ChangeLine[];
  /** The changes read stopped at its limit: older ones exist and are not counted. */
  changesCapped: boolean;
};

/** The Owner's standing prompt, verbatim (the locked spec). */
export const STANDING_PROMPT =
  "You are my operations assistant. From this, tell me what to do tomorrow, what is pending and what is slipping.";

const GLOSSARY = [
  "Times and dates are IST (India). A working day is one the calendar does not call off.",
  "Overdue: past its deadline and not done. A task handed in to the Owner waits for the Owner; it is never overdue.",
  'No date: a deliverable without a deadline. One still open after its period ends counts as overdue ("from earlier").',
  "Stuck: a deliverable that has waited in the same stage for over 3 days.",
  "Employees are permanent members; freelancers are counted apart.",
];

function when(instant: string): string {
  return formatDateTime(instant, "EEE d MMM");
}

function day(date: string): string {
  return formatIST(istDayStart(date), "EEE d MMM");
}

/** The age of something waiting since `since`, against `asOf`: "2 days", "5 hours", "under an hour". */
export function ageWords(since: string, asOf: string): string {
  const hours = Math.floor((Date.parse(asOf) - Date.parse(since)) / 3_600_000);
  if (hours < 1) return "under an hour";
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"}`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"}`;
}

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** Most urgent first: overdue (oldest deadline first), then by deadline; held work last. */
export function byUrgency(tasks: readonly TaskLine[]): TaskLine[] {
  const rank = (task: TaskLine) => (task.held ? 2 : task.overdue ? 0 : 1);
  return [...tasks].sort(
    (a, b) => rank(a) - rank(b) || a.dueAt.localeCompare(b.dueAt) || a.title.localeCompare(b.title),
  );
}

/** The capped list's lines and its "+n more" line. */
function capped<T>(rows: readonly T[], cap: number, line: (row: T) => string, what: string) {
  const lines = rows.slice(0, cap).map(line);
  if (rows.length > cap) lines.push(`- +${rows.length - cap} more ${what} not listed`);
  return lines;
}

/** Table cells never break the table: pipes and new lines become spaces. */
function cell(text: string): string {
  return text
    .replace(/[|\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function todaySection(today: TodayFacts): string[] {
  const lines = ["## 1. Today so far", ""];
  if (today.isDayOff) lines.push(`Today is a day off (${today.isDayOff}).`, "");
  lines.push(
    `- Attendance: ${today.started} started (${today.present} present), ${today.onLeave} on leave, ` +
      `${today.absent} absent, ${today.notStarted} not started, ${today.waiting} waiting for your OK`,
    `- Late starts: ${today.late} · Left early: ${today.leftEarly} · Overtime: ${today.overtime}`,
    `- Tasks completed today: ${today.tasksCompleted}`,
    `- Deliverables done today: ${today.deliverablesDone} · Overdue now: ${today.overdueNow}`,
  );
  return lines;
}

const WAITING_LABELS: Record<WaitingKind, string> = {
  day: "Attendance day",
  early_leave: "Early leave",
  extra_work: "Extra work note",
  leave: "Leave request",
  claim: "Expense claim",
  task: "Task at your step",
};

function waitingSection(items: readonly WaitingItem[], asOf: string): string[] {
  const lines = [`## 2. Waiting for you (${items.length})`, ""];
  if (items.length === 0) return [...lines, "Nothing waits for you."];
  const oldest = [...items].sort((a, b) => a.since.localeCompare(b.since));
  for (const item of oldest) {
    lines.push(
      `- ${WAITING_LABELS[item.kind]} · ${cell(item.who)} · ${cell(item.what)} · waiting ${ageWords(item.since, asOf)}`,
    );
  }
  return lines;
}

function tasksSection(input: EverythingInput): string[] {
  const overdue = input.tasks.filter((task) => task.overdue).length;
  const lines = [
    `## 3. Tasks (${input.tasks.length} open · ${overdue} overdue · ${input.dueTomorrow} due tomorrow)`,
    "",
    "The team's own tasks (never client work). Most urgent first.",
    "",
  ];
  if (input.tasks.length === 0) return [...lines, "No open tasks."];
  return [
    ...lines,
    ...capped(
      byUrgency(input.tasks),
      TASK_CAP,
      (task) =>
        `- ${task.overdue ? "**Overdue** · " : task.held ? "On hold · " : ""}${cell(task.title)} · ` +
        `${cell(task.owner)} · due ${when(task.dueAt)} · ${task.state}` +
        (task.client ? ` · client: ${cell(task.client)}` : ""),
      "tasks",
    ),
  ];
}

function clientSection(input: EverythingInput): string[] {
  const lines = [
    "## 4. Client work this month",
    "",
    `- Stuck over 3 days: ${input.stuckTotal} · Active clients with nothing planned: ${input.unplannedClients}`,
    `- Working days: ${input.workingDays.soFar} of ${input.workingDays.month} so far`,
    "",
  ];
  if (input.clients.length === 0) {
    lines.push("No client work this month.");
  } else {
    lines.push(
      "| Client | Admin | Done of planned | Overdue | from earlier | No date | On hold |",
      "|---|---|---|---|---|---|---|",
    );
    const worst = [...input.clients].sort(
      (a, b) =>
        b.overdue + b.overdueFromEarlier - (a.overdue + a.overdueFromEarlier) ||
        b.noDate - a.noDate ||
        a.name.localeCompare(b.name),
    );
    for (const client of worst) {
      lines.push(
        `| ${cell(client.name)} | ${cell(client.admin ?? "—")} | ${client.done} of ${client.planned} | ` +
          `${client.overdue} | ${client.overdueFromEarlier} | ${client.noDate} | ${client.onHold} |`,
      );
    }
  }
  if (input.stuck.length > 0) {
    lines.push("", "Stuck, longest first:", "");
    const longest = [...input.stuck].sort((a, b) => b.days - a.days);
    lines.push(
      ...longest.map(
        (row) =>
          `- ${cell(row.item)} (${cell(row.client)} · ${cell(row.project)}) · ${cell(row.stage)} · ` +
          `${plural(row.days, "day")}` +
          (row.admin ? ` · ${cell(row.admin)}` : ""),
      ),
    );
  }
  return lines;
}

function teamSection(input: EverythingInput): string[] {
  const lines = [
    "## 5. The team's month",
    "",
    `${input.workingDays.soFar} of ${input.workingDays.month} working days so far.`,
    "",
  ];
  if (input.team.length === 0) return [...lines, "No one to count."];
  lines.push(
    "| Person | Worked | Leave | Absent | Not decided | Late starts | Overtime notes | Comp leave earned |",
    "|---|---|---|---|---|---|---|---|",
  );
  for (const person of input.team) {
    lines.push(
      `| ${cell(person.name)} | ${person.worked} | ${person.leave} | ${person.absent} | ` +
        `${person.notDecided} | ${person.late} | ${person.overtimeNotes} | ${person.compEarned} |`,
    );
  }
  return lines;
}

function expensesSection(rows: readonly ExpenseLine[]): string[] {
  const lines = ["## 6. Expenses to pay", ""];
  if (rows.length === 0) return [...lines, "No approved expense claims wait to be paid."];
  const total = rows.reduce((sum, row) => sum + row.amount, 0);
  lines.push(
    `${plural(rows.length, "approved claim")} not yet paid, ${formatRupees(total)} in all:`,
    "",
  );
  const sorted = [...rows].sort(
    (a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name),
  );
  lines.push(
    ...sorted.map((row) => `- ${cell(row.name)} · ${formatRupees(row.amount)} · ${day(row.date)}`),
  );
  return lines;
}

function revenueSection(revenue: RevenueFacts | null): string[] {
  const lines = ["## 7. Revenue this month", ""];
  if (!revenue) return [...lines, "Not included."];
  return [
    ...lines,
    `${formatIST(istDayStart(revenue.month), "MMMM yyyy")}:`,
    "",
    `- Potential: ${formatRupees(revenue.potential)}`,
    `- Achieved: ${formatRupees(revenue.achieved)}`,
    `- Remaining (still open): ${formatRupees(revenue.remaining)}`,
    `- On hold: ${formatRupees(revenue.onHold)}`,
    `- Closed, not achieved: ${formatRupees(revenue.closedNotAchieved)}`,
    `- Deliverables not priced yet: ${revenue.notPriced}`,
  ];
}

function tomorrowSection(tomorrow: EverythingInput["tomorrow"]): string[] {
  const lines = [`## 8. Tomorrow (${day(tomorrow.date)})`, ""];
  if (tomorrow.events.length === 0) return [...lines, "No events."];
  return [
    ...lines,
    ...tomorrow.events.map((event) => {
      const time = event.startAt
        ? `${formatTime(event.startAt)}${event.endAt ? `–${formatTime(event.endAt)}` : ""}`
        : "All day";
      return (
        `- ${time} · ${cell(event.title)}` +
        (event.location ? ` · ${cell(event.location)}` : "") +
        (event.people.length > 0 ? ` · ${event.people.map(cell).join(", ")}` : "")
      );
    }),
  ];
}

function changesSection(input: EverythingInput): string[] {
  const from =
    input.mode === "since_last" && input.since
      ? `since ${when(input.since)}`
      : `in the last ${CHANGES_DAYS} days`;
  const total = `${input.changes.length}${input.changesCapped ? "+" : ""}`;
  const lines = [`## 9. What changed ${from} (${total})`, ""];
  if (input.changesCapped) {
    lines.push(
      `Only the newest ${input.changes.length} changes were read; older ones in this window are not counted below.`,
      "",
    );
  }
  if (input.changes.length === 0) return [...lines, "Nothing recorded."];
  const counts = new Map<string, number>();
  for (const change of input.changes) {
    const key = `${change.entity} · ${change.action}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  lines.push(
    "By kind:",
    "",
    ...[...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([key, count]) => `- ${key}: ${count}`),
    "",
    "Newest first:",
    "",
  );
  const newest = [...input.changes].sort((a, b) => b.at.localeCompare(a.at));
  lines.push(
    ...capped(
      newest,
      ACTIVITY_CAP,
      (change) =>
        `- ${when(change.at)} · ${change.entity} · ${change.action}` +
        (change.actor ? ` · by ${cell(change.actor)}` : ""),
      "changes",
    ),
  );
  return lines;
}

/** The whole text. */
export function buildEverything(input: EverythingInput): string {
  const header = [
    `# MaxOff · everything as of ${formatDateTime(input.asOf, "EEE d MMM yyyy")} IST`,
    "",
    `Mode: ${input.mode === "full" ? "Full" : "Since my last export"}` +
      (input.since ? ` · last export ${when(input.since)}` : " · first export"),
    "",
    `> ${STANDING_PROMPT}`,
    "",
    "## How to read this",
    "",
    ...GLOSSARY.map((line) => `- ${line}`),
  ];
  const sections = [
    todaySection(input.today),
    waitingSection(input.waiting, input.asOf),
    tasksSection(input),
    clientSection(input),
    teamSection(input),
    expensesSection(input.expenses),
    revenueSection(input.revenue),
    tomorrowSection(input.tomorrow),
    changesSection(input),
  ];
  return [header, ...sections].map((lines) => lines.join("\n")).join("\n\n") + "\n";
}

/** The file's name, the header's moment in IST: "maxoff-2026-12-18-1600-IST.md" (the locked spec). */
export function exportFileName(asOf: string): string {
  return `maxoff-${formatFileStamp(asOf)}-IST.md`;
}

/**
 * The toggle's default (advisor 3 Dec): Full when the read suggests it (Mondays, the month's first
 * and last working day) or when there was no export before; otherwise Since my last export.
 */
export function defaultMode(state: { lastAt: string | null; suggestFull: boolean }): ExportMode {
  return state.suggestFull || state.lastAt === null ? "full" : "since_last";
}

/** "51 KB": the size shown before copying. */
export function sizeWords(text: string): string {
  const bytes = new TextEncoder().encode(text).length;
  return bytes < 1024 ? `${bytes} bytes` : `${Math.round(bytes / 1024)} KB`;
}
