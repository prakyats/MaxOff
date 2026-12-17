import { formatRupees } from "@/core/lib/rupees";
import { formatIST, istDayStart, type ISODate } from "@/core/time";

import {
  amountText,
  BILLING_CATEGORIES,
  BILLING_CATEGORY_LABELS,
  type BillingCategory,
  isBillingCategory,
  monthName,
  shortDay,
} from "./billing";

/**
 * The Owner's Revenue page (9.2, v2.1 "Money in"; WORKFLOWS §6, DATA-MODEL §7): what the one read
 * (`revenue_month_read`) answers for one IST month, in the app's own names, and everything the
 * page works out from it: the month's totals, the lines grouped by client, what needs a look,
 * the category filter and the month switcher. Pure, and **Owner only**: nothing here is ever in
 * an Admin's or a Crew member's payload (invariant 2).
 *
 * Sums are made in **paise as integers**, so a column of amounts adds up exactly.
 */

/** A retainer's cycle that starts in the month. */
export type CycleLine = {
  kind: "cycle";
  clientId: string;
  clientName: string;
  projectId: string;
  projectName: string;
  cycleId: string;
  /** "November 2026", "Week of 16 Nov"; null when the cycle has no label. */
  label: string | null;
  category: BillingCategory;
  /** The cycle's own amount; null = "No amount set". */
  amount: number | null;
  potential: number;
  achieved: number;
  remaining: number;
  closedNotAchieved: number;
  /** What the priced additions add on top of the amount. */
  addedValue: number;
  addedCount: number;
  /** Additions still waiting for a price. */
  notPricedCount: number;
  planCount: number;
  doneCount: number;
  held: boolean;
  /**
   * A closed month's line only: the On hold saved at close (snapshot `on_hold`, v3.5
   * remaining_open), which `onHoldOf` reads instead of working it out again. Absent on a live line.
   */
  storedOnHold?: number;
  /** Not billed / Billed (decision 7); null when the read does not say (an older answer). */
  billingStatus: BillingStatus | null;
  /** v2.5: Billed (with its day) or Not billed. */
  billed: boolean;
  billedOn: string | null;
  /** v2.5: the Owner adjusted this cycle's Achieved. */
  adjusted: boolean;
};

/** A one-time project sitting in the month: one lump sum. */
export type ProjectLine = {
  kind: "project";
  clientId: string;
  clientName: string;
  projectId: string;
  projectName: string;
  category: BillingCategory;
  state: "open" | "in_progress" | "completed" | "cancelled";
  deliveryDate: string | null;
  /** The lump sum; null = "No amount set". */
  amount: number | null;
  potential: number;
  achieved: number;
  /** Potential − Achieved (WORKFLOWS §6), never below zero. */
  remaining: number;
  closedNotAchieved: number;
  wasDue: boolean;
  readyToComplete: boolean;
  held: boolean;
  /**
   * A closed month's line only: the On hold saved at close (snapshot `on_hold`, v3.5
   * remaining_open), which `onHoldOf` reads instead of working it out again. Absent on a live line.
   */
  storedOnHold?: number;
  /** Advances received and not returned, over the project's life. */
  advancesKept: number;
  /** Not billed / Billed (decision 7); null when the read does not say (an older answer). */
  billingStatus: BillingStatus | null;
  /** v2.5: the project's one cycle, through which it is marked Billed; null if it has none. */
  cycleId: string | null;
  billed: boolean;
  billedOn: string | null;
  adjusted: boolean;
};

export type RevenueLine = CycleLine | ProjectLine;

/** A cycle's or one-time project's billing status (DATA-MODEL §7 `billing_status`). */
export type BillingStatus = "not_billed" | "billed";

const billingStatus = (value: unknown): BillingStatus | null =>
  value === "billed" || value === "not_billed" ? value : null;

/** An advance received, or returned, in the month. Never Achieved. */
export type AdvanceEvent = {
  advanceId: string;
  event: "received" | "returned";
  onDate: string;
  amount: number;
  projectId: string;
};

export type RevenueMonth = {
  /** The month shown: its first day (IST). */
  month: string;
  /** This IST month's first day. */
  thisMonth: string;
  /** The months that have revenue lines, oldest first. */
  months: string[];
  lines: RevenueLine[];
  advances: AdvanceEvent[];
};

export type Totals = {
  potential: number;
  achieved: number;
  remaining: number;
  /** v2.5 (R3): the part of Remaining whose project is on hold: neither earned nor lost. */
  onHold: number;
  closedNotAchieved: number;
};

type Json = Record<string, unknown>;

function record(value: unknown, what: string): Json {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`The revenue read's ${what} is missing.`);
  }
  return value as Json;
}

function rows(value: unknown): Json[] {
  return Array.isArray(value) ? value.map((row) => record(row, "row")) : [];
}

function text(value: unknown, what: string): string {
  if (typeof value !== "string") throw new Error(`The revenue read's ${what} is missing.`);
  return value;
}

const textOrNull = (value: unknown): string | null => (typeof value === "string" ? value : null);

/** A `numeric` arrives as a JSON number (or a string from an older driver); null stays null. */
function amountOrNull(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const amount = Number(value);
  // The message never repeats the value: an error report carries no money (ARCHITECTURE §18.2).
  if (!Number.isFinite(amount)) {
    throw new Error("The revenue read holds an amount that is not one.");
  }
  return amount;
}

const amount = (value: unknown): number => amountOrNull(value) ?? 0;

const count = (value: unknown): number => {
  const n = Number(value ?? 0);
  return Number.isInteger(n) && n > 0 ? n : 0;
};

const PROJECT_STATES = ["open", "in_progress", "completed", "cancelled"] as const;

function projectState(value: unknown): ProjectLine["state"] {
  const state = PROJECT_STATES.find((known) => known === value);
  if (!state) throw new Error("The revenue read holds a project state MaxOff does not know.");
  return state;
}

/** v2.5: a line's Billed mark and whether its Achieved was adjusted. */
function billingOf(row: Json): { billed: boolean; billedOn: string | null; adjusted: boolean } {
  const billed = row.billing_status === "billed";
  return {
    billed,
    billedOn: billed ? textOrNull(row.billed_on) : null,
    // The live read says `adjusted`; a month snapshot (v3.5, schema 1) stores the override itself.
    adjusted:
      row.adjusted === true ||
      (row.adjusted === undefined && typeof row.override === "object" && row.override !== null),
  };
}

/** Rupees as whole paise. */
const paise = (rupees: number): number => Math.round(rupees * 100);

/** The read's JSON (snake_case, DATA-MODEL §7) as the page's own shape. */
export function toRevenueMonth(value: unknown): RevenueMonth {
  const read = record(value, "answer");
  const cycles = rows(read.cycles).map((row): CycleLine => ({
    kind: "cycle",
    clientId: text(row.client_id, "client"),
    clientName: text(row.client_name, "client name"),
    projectId: text(row.project_id, "project"),
    projectName: text(row.project_name, "project name"),
    cycleId: text(row.cycle_id, "cycle"),
    label: textOrNull(row.label),
    category: isBillingCategory(row.category) ? row.category : "retainer",
    amount: amountOrNull(row.amount),
    potential: amount(row.potential),
    achieved: amount(row.achieved),
    remaining: amount(row.remaining),
    closedNotAchieved: amount(row.closed_not_achieved),
    addedValue: amount(row.added_value),
    addedCount: count(row.added_count),
    notPricedCount: count(row.not_priced_count),
    planCount: count(row.plan_count),
    doneCount: count(row.done_count),
    held: row.held === true,
    billingStatus: billingStatus(row.billing_status),
    ...billingOf(row),
  }));
  const projects = rows(read.projects).map((row): ProjectLine => {
    const potential = amount(row.potential);
    const achieved = amount(row.achieved);
    return {
      kind: "project",
      clientId: text(row.client_id, "client"),
      clientName: text(row.client_name, "client name"),
      projectId: text(row.project_id, "project"),
      projectName: text(row.project_name, "project name"),
      category: isBillingCategory(row.category) ? row.category : "project",
      state: projectState(row.state),
      deliveryDate: textOrNull(row.delivery_date),
      amount: amountOrNull(row.amount),
      potential,
      achieved,
      remaining: Math.max(paise(potential) - paise(achieved), 0) / 100,
      closedNotAchieved: amount(row.closed_not_achieved),
      wasDue: row.was_due === true,
      readyToComplete: row.ready_to_complete === true,
      held: row.held === true,
      advancesKept: amount(row.advances_kept),
      billingStatus: billingStatus(row.billing_status),
      cycleId: textOrNull(row.cycle_id),
      ...billingOf(row),
    };
  });
  return {
    month: text(read.month, "month"),
    thisMonth: text(read.this_month, "current month"),
    months: Array.isArray(read.months)
      ? read.months.filter((month): month is string => typeof month === "string").sort()
      : [],
    lines: [...cycles, ...projects],
    advances: rows(read.advances).map((row) => ({
      advanceId: text(row.advance_id, "advance"),
      event: row.event === "returned" ? "returned" : "received",
      onDate: text(row.on_date, "advance date"),
      amount: amount(row.amount),
      projectId: text(row.project_id, "advance project"),
    })),
  };
}

// --- The address: ?month=YYYY-MM and ?category= ------------------------------------------------

/** The filter's choices: every category, or one. */
export const CATEGORY_FILTERS = ["all", ...BILLING_CATEGORIES] as const;
export type CategoryFilter = (typeof CATEGORY_FILTERS)[number];

export const CATEGORY_FILTER_LABELS: Record<CategoryFilter, string> = {
  all: "All",
  ...BILLING_CATEGORY_LABELS,
};

/**
 * The filter's chips: since v3.15 V2 (owner, 10 Dec 2026) every category has one name, so the
 * chip says what the rows and sheets say ("Extra work").
 */
export const CATEGORY_CHIP_LABELS: Record<CategoryFilter, string> = CATEGORY_FILTER_LABELS;

/** `?category=`: anything that is not a category is "all". */
export function parseCategory(value: unknown): CategoryFilter {
  return isBillingCategory(value) ? value : "all";
}

/** `?month=YYYY-MM` as that month's first day; null (the read then takes this IST month). */
export function parseMonth(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return null;
  return `${value}-01`;
}

/** The first day of the month `by` months away, in plain calendar arithmetic (no clock). */
export function shiftMonth(month: string, by: number): string {
  const index = Number(month.slice(0, 4)) * 12 + (Number(month.slice(5, 7)) - 1) + by;
  const year = Math.floor(index / 12);
  return `${String(year).padStart(4, "0")}-${String((index % 12) + 1).padStart(2, "0")}-01`;
}

/** The page's address for a month and a category; this month and "all" are left out. */
export function revenueHref(
  view: { month: string; category: CategoryFilter },
  thisMonth: string,
): string {
  const query = new URLSearchParams();
  if (view.month.slice(0, 7) !== thisMonth.slice(0, 7)) query.set("month", view.month.slice(0, 7));
  if (view.category !== "all") query.set("category", view.category);
  const text = query.toString();
  return text ? `/reports/revenue?${text}` : "/reports/revenue";
}

/**
 * The month switcher: the month before and after, within the months that hold anything (and
 * this month, always reachable). Null at either end.
 */
export function monthSwitcher(read: Pick<RevenueMonth, "month" | "thisMonth" | "months">): {
  label: string;
  previous: string | null;
  next: string | null;
} {
  const known = [...read.months, read.thisMonth].sort();
  const first = known[0] ?? read.thisMonth;
  const last = known[known.length - 1] ?? read.thisMonth;
  return {
    label: monthName(read.month),
    previous: read.month > first ? shiftMonth(read.month, -1) : null,
    next: read.month < last ? shiftMonth(read.month, 1) : null,
  };
}

// --- Totals, the filter, the groups ------------------------------------------------------------

export function filterLines(lines: readonly RevenueLine[], filter: CategoryFilter): RevenueLine[] {
  return filter === "all" ? [...lines] : lines.filter((line) => line.category === filter);
}

/** Potential · Achieved · Remaining · Closed, not achieved over some lines, summed in paise. */
export function totalsOf(lines: readonly RevenueLine[]): Totals {
  const sum = (pick: (line: RevenueLine) => number) =>
    lines.reduce((total, line) => total + paise(pick(line)), 0) / 100;
  return {
    potential: sum((line) => line.potential),
    achieved: sum((line) => line.achieved),
    remaining: sum((line) => line.remaining),
    onHold: sum(onHoldOf),
    closedNotAchieved: sum((line) => line.closedNotAchieved),
  };
}

/**
 * **The one split of a line** (owner decision 3 Dec 2026; the app's mirror of SQL's
 * `app.revenue_parts`, migration v36_revenue_parts, tested on the same rows): what a held line
 * keeps waiting (Potential − Achieved − Closed, not achieved, never below zero; 0 when not held),
 * its Closed, not achieved, and what is still open (`remainingOpen`). In paise.
 */
export function revenueParts(line: {
  potential: number;
  achieved: number;
  held: boolean;
  closedNotAchieved: number;
}): { onHold: number; closedNotAchieved: number; open: number } {
  const onHold = line.held
    ? Math.max(paise(line.potential) - paise(line.achieved) - paise(line.closedNotAchieved), 0) /
      100
    : 0;
  return {
    onHold,
    closedNotAchieved: line.closedNotAchieved,
    open: remainingOpen({ ...line, onHold }),
  };
}

/**
 * What a line keeps waiting while its project is on hold (`revenueParts`); 0 when not held. A
 * closed month's line answers what was saved at close (`storedOnHold`).
 */
export function onHoldOf(line: RevenueLine): number {
  return line.storedOnHold ?? revenueParts(line).onHold;
}

/** "On hold ₹12,000", or null when nothing is held. */
export function onHoldText(onHold: number): string | null {
  return onHold > 0 ? `On hold ${formatRupees(onHold)}` : null;
}

/** "Billed 3 Dec" or "Not billed": a line's billing word on the Revenue page (v2.5). */
export function lineBilling(line: RevenueLine): string {
  return line.billed && line.billedOn ? `Billed ${shortDay(line.billedOn)}` : "Not billed";
}

/**
 * Whether a line has something to bill: an amount above ₹0, or priced work on top of none. A line
 * whose figure reads "No amount set" or "Not billable" (₹0) has nothing, and "Mark all" leaves it
 * out (owner, v2.5 review). A held line still counts: its work so far can be billed.
 */
export function hasSomethingToBill(line: RevenueLine): boolean {
  return (line.amount ?? 0) > 0 || line.potential > 0;
}

/**
 * "Mark all N billed" (v2.5): the cycles of the lines shown that are not billed yet and have
 * something to bill, a one-time project through its one cycle (one without a cycle cannot be
 * marked). Each cycle once.
 */
export function unbilledCycleIds(lines: readonly RevenueLine[]): string[] {
  const ids = new Set<string>();
  for (const line of lines) {
    if (line.billed || !hasSomethingToBill(line)) continue;
    if (line.cycleId) ids.add(line.cycleId);
  }
  return [...ids];
}

/** "Mark all 3 billed", "Mark 1 billed". */
export function markAllLabel(count: number): string {
  return count === 1 ? "Mark 1 billed" : `Mark all ${count} billed`;
}

/**
 * "Advances received" in the month and what was returned in it, apart from Achieved. Under a
 * category filter, only the advances of the projects that are among the lines shown.
 */
export function advanceTotals(
  advances: readonly AdvanceEvent[],
  lines?: readonly RevenueLine[],
): { received: number; returned: number } {
  const shown = lines ? new Set(lines.map((line) => line.projectId)) : null;
  const sum = (event: AdvanceEvent["event"]) =>
    advances
      .filter((advance) => advance.event === event && (!shown || shown.has(advance.projectId)))
      .reduce((total, advance) => total + paise(advance.amount), 0) / 100;
  return { received: sum("received"), returned: sum("returned") };
}

export type ClientGroup = {
  clientId: string;
  clientName: string;
  totals: Totals;
  lines: RevenueLine[];
};

const byName = (a: string, b: string) => a.localeCompare(b, "en", { sensitivity: "base" });

/** One group per client, by name; inside, by project name, a retainer's cycles in the read's order. */
export function groupByClient(lines: readonly RevenueLine[]): ClientGroup[] {
  const groups = new Map<string, RevenueLine[]>();
  for (const line of lines) {
    const list = groups.get(line.clientId);
    if (list) list.push(line);
    else groups.set(line.clientId, [line]);
  }
  return [...groups.values()]
    .map((list) => {
      // A stable sort: cycles of one project keep the read's order (by period).
      const sorted = [...list].sort((a, b) => byName(a.projectName, b.projectName));
      const first = sorted[0]!;
      return {
        clientId: first.clientId,
        clientName: first.clientName,
        totals: totalsOf(sorted),
        lines: sorted,
      };
    })
    .sort((a, b) => byName(a.clientName, b.clientName) || a.clientId.localeCompare(b.clientId));
}

// --- What a line says ---------------------------------------------------------------------------

/** The project page a line opens: a retainer at that cycle, at its Billing section. */
export function lineHref(line: RevenueLine): string {
  const base = `/clients/${line.clientId}/projects/${line.projectId}`;
  return `${base}${line.kind === "cycle" ? `?cycle=${line.cycleId}` : ""}#project-billing`;
}

/** A stable key for a line. */
export const lineKey = (line: RevenueLine): string =>
  line.kind === "cycle" ? `cycle:${line.cycleId}` : `project:${line.projectId}`;

/** "November 2026 · 4 of 12 done", or a one-time project's "Due 15 Nov" / "Completed" / … */
export function lineStatus(line: RevenueLine): string {
  if (line.kind === "cycle") {
    const total = line.planCount + line.addedCount;
    const done = `${line.doneCount} of ${total} done`;
    return line.label ? `${line.label} · ${done}` : done;
  }
  if (line.state === "cancelled") return "Cancelled · closed, not achieved";
  if (line.state === "completed") return "Completed";
  const parts = [
    line.deliveryDate
      ? `${line.wasDue ? "Was due" : "Due"} ${shortDay(line.deliveryDate)}`
      : "No delivery date",
    line.readyToComplete ? "Ready to complete" : null,
  ];
  return parts.filter(Boolean).join(" · ");
}

/** The quiet extras under a line: "+₹2,718 added", "2 not priced", "Advance ₹30,000". */
export function lineNotes(line: RevenueLine): string[] {
  if (line.kind === "cycle") {
    return [
      line.addedValue > 0 ? `+${formatRupees(line.addedValue)} added` : null,
      line.notPricedCount > 0 ? `${line.notPricedCount} not priced` : null,
    ].filter((note): note is string => note !== null);
  }
  return line.advancesKept > 0 ? [`Advance ${formatRupees(line.advancesKept)}`] : [];
}

/**
 * A line's own figure: "No amount set" without an amount, "Not billable" for ₹0 with nothing on
 * top, else its Potential.
 */
export function lineFigure(line: RevenueLine): string {
  if (line.amount === null && line.potential === 0) return amountText(null);
  if (line.amount === 0 && line.potential === 0) return amountText(0);
  return formatRupees(line.potential);
}

// --- Needs a look --------------------------------------------------------------------------------

export type ExceptionKind = "no_amount" | "not_priced" | "ready_to_complete" | "was_due";

export type RevenueException = {
  key: string;
  kind: ExceptionKind;
  /** "No amount set", "2 not priced", "Ready to complete", "Was due 15 Nov". */
  text: string;
  /** "Client · Project". */
  where: string;
  href: string;
};

const EXCEPTION_ORDER: ExceptionKind[] = [
  "no_amount",
  "not_priced",
  "ready_to_complete",
  "was_due",
];

/** What the Owner should look at this month: each a line that names its client and project. */
export function exceptionsOf(lines: readonly RevenueLine[]): RevenueException[] {
  const found: (RevenueException & { client: string; project: string })[] = [];
  for (const line of lines) {
    const add = (kind: ExceptionKind, words: string) =>
      found.push({
        key: `${kind}:${lineKey(line)}`,
        kind,
        text: words,
        where: `${line.clientName} · ${line.projectName}${
          line.kind === "cycle" && line.label ? ` · ${line.label}` : ""
        }`,
        href: lineHref(line),
        client: line.clientName,
        project: line.projectName,
      });
    if (line.amount === null) add("no_amount", "No amount set");
    if (line.kind === "cycle") {
      if (line.notPricedCount > 0) add("not_priced", `${line.notPricedCount} not priced`);
    } else {
      if (line.readyToComplete) add("ready_to_complete", "Ready to complete");
      if (line.wasDue && line.deliveryDate) {
        add("was_due", `Was due ${shortDay(line.deliveryDate)}`);
      }
    }
  }
  return found
    .sort(
      (a, b) =>
        EXCEPTION_ORDER.indexOf(a.kind) - EXCEPTION_ORDER.indexOf(b.kind) ||
        byName(a.client, b.client) ||
        byName(a.project, b.project) ||
        a.key.localeCompare(b.key),
    )
    .map(({ key, kind, text: words, where, href }) => ({ key, kind, text: words, where, href }));
}

/** Everything the page draws for one month and one category. */
export type RevenueView = {
  filter: CategoryFilter;
  totals: Totals;
  advances: { received: number; returned: number };
  exceptions: RevenueException[];
  clients: ClientGroup[];
  /** Nothing at all in the month under this filter. */
  empty: boolean;
  /** v2.5: the lines shown that are not billed yet, by cycle, for "Mark all N billed". */
  unbilled: string[];
  /** v3.6 (locked design): the lines with a deliverable not priced yet ("2 lines not priced yet"). */
  notPricedLines: number;
  /** v3.12 (locked design): achieved of potential per category, from every line, whatever the filter. */
  categories: CategoryRow[];
};

export function revenueView(read: RevenueMonth, filter: CategoryFilter): RevenueView {
  const lines = filterLines(read.lines, filter);
  const advances = advanceTotals(read.advances, filter === "all" ? undefined : lines);
  return {
    filter,
    totals: totalsOf(lines),
    advances,
    exceptions: exceptionsOf(lines),
    clients: groupByClient(lines),
    empty: lines.length === 0 && advances.received === 0 && advances.returned === 0,
    unbilled: unbilledCycleIds(lines),
    notPricedLines: lines.filter((line) => line.kind === "cycle" && line.notPricedCount > 0).length,
    categories: categoryRows(read.lines),
  };
}

// --- By category and by client (v3.12; the locked Reports design, page 11) ----------------------

export type CategoryRow = { category: BillingCategory; potential: number; achieved: number };

/**
 * The summary card's category rows: achieved of potential for each category, in the filter's
 * order, from every line of the month (so the split is visible without tapping each chip). Their
 * achieved add up to the month's Achieved under "All".
 */
export function categoryRows(lines: readonly RevenueLine[]): CategoryRow[] {
  // All three, always (the locked design draws three rows; a fixed height, so the skeleton
  // traces it): a category with no line reads "₹0 of ₹0".
  return BILLING_CATEGORIES.map((category) => {
    const totals = totalsOf(lines.filter((line) => line.category === category));
    return { category, potential: totals.potential, achieved: totals.achieved };
  });
}

/** A bar's fill as a share (0–100) of a scale; nothing when the scale is empty. */
export function barShare(value: number, scale: number): number {
  if (scale <= 0 || value <= 0) return 0;
  return Math.min(100, (value / scale) * 100);
}

/** By client's one scale: the largest potential (or achieved, if an override lifts it) shown. */
export function clientScale(clients: readonly Pick<ClientGroup, "totals">[]): number {
  return clients.reduce(
    (max, client) => Math.max(max, client.totals.potential, client.totals.achieved),
    0,
  );
}

/** A client bar's quiet notes (the locked design): "₹45,000 on hold", "1 not priced". */
export function clientNotes(client: Pick<ClientGroup, "totals" | "lines">): string[] {
  const notPriced = client.lines.reduce(
    (count, line) => count + (line.kind === "cycle" ? line.notPricedCount : 0),
    0,
  );
  return [
    // The locked design's words: "₹45,000 on hold", "1 not priced".
    client.totals.onHold > 0 ? `${formatRupees(client.totals.onHold)} on hold` : null,
    notPriced > 0 ? `${notPriced} not priced` : null,
  ].filter((note): note is string => note !== null);
}

// --- At a glance (v3.4 part 2, owner-approved sample 1–2 Dec 2026) ------------------------------

/** The month's money as the ring and the bar draw it: shares of the whole, in the sample's order. */
export type MoneyGlance = {
  /** Achieved as a share of Potential (0–100), the ring's fill. */
  percent: number;
  /** Achieved, what is still open, what waits on held projects, and what was closed unachieved. */
  parts: { part: "achieved" | "remaining" | "onHold" | "notAchieved"; share: number }[];
};

/**
 * **Remaining, as every Revenue view shows it** (owner decision, 3 Dec 2026): only the work still
 * open, Potential − Achieved − On hold − Closed, not achieved, never below zero (SQL's
 * `app.revenue_open`; a set of lines passes its summed parts, never a sum of per-line opens). With those three
 * it adds up to Potential. (The read's own `remaining` is Potential − Achieved, with On hold and
 * Closed, not achieved still inside; it stays as it is for what already reads it.) In paise, so
 * the four add up exactly.
 */
export function remainingOpen(
  totals: Pick<Totals, "potential" | "achieved" | "onHold" | "closedNotAchieved">,
): number {
  const open =
    paise(totals.potential) -
    paise(totals.achieved) -
    paise(totals.onHold) -
    paise(totals.closedNotAchieved);
  return Math.max(0, open) / 100;
}

/**
 * The money ring's four figures (v3.6; the locked Reports design, 3 Dec 2026): Achieved, Remaining
 * (`remainingOpen`), On hold and Closed, not achieved. They add up to Potential, as the bar's
 * parts do.
 */
export function moneyParts(totals: Totals): {
  achieved: number;
  open: number;
  onHold: number;
  closedNotAchieved: number;
} {
  return {
    achieved: totals.achieved,
    open: remainingOpen(totals),
    onHold: totals.onHold,
    closedNotAchieved: totals.closedNotAchieved,
  };
}

/**
 * Splits Potential into the four parts that add up to it: Achieved, Remaining (`remainingOpen`),
 * On hold and Not achieved. An override that lifts Achieved above Potential fills the whole bar
 * with Achieved.
 */
export function moneyGlance(totals: Totals): MoneyGlance {
  const whole = Math.max(totals.potential, totals.achieved);
  if (whole <= 0) return { percent: 0, parts: [] };
  const share = (amount: number) => (Math.max(0, amount) / whole) * 100;
  const open = remainingOpen(totals);
  return {
    percent:
      totals.potential > 0
        ? Math.min(100, Math.round((totals.achieved / totals.potential) * 100))
        : 100,
    parts: [
      { part: "achieved" as const, share: share(totals.achieved) },
      { part: "remaining" as const, share: share(open) },
      { part: "onHold" as const, share: share(totals.onHold) },
      { part: "notAchieved" as const, share: share(totals.closedNotAchieved) },
    ].filter((part) => part.share > 0),
  };
}

/** One of the six month rows (v3.6): the month's first day and its totals as the page adds them. */
export type MonthTotalsRow = { month: string; totals: Totals };

/** `revenue_months_summary`'s rows, oldest first; amounts in rupees. */
export function toMonthTotalsRows(
  rows: readonly {
    month: string;
    potential: number | string | null;
    achieved: number | string | null;
    remaining: number | string | null;
    on_hold: number | string | null;
    closed_not_achieved: number | string | null;
  }[],
): MonthTotalsRow[] {
  return [...rows]
    .map((row) => ({
      month: row.month,
      totals: {
        potential: amount(row.potential),
        achieved: amount(row.achieved),
        remaining: amount(row.remaining),
        onHold: amount(row.on_hold),
        closedNotAchieved: amount(row.closed_not_achieved),
      },
    }))
    .sort((a, b) => a.month.localeCompare(b.month));
}

/** "Jul", or "Jul 2025" when the year is not the shown month's (the month rows' labels). */
export function shortMonth(month: string, shown: string): string {
  const name = monthName(month).split(" ")[0] ?? month;
  return month.slice(0, 4) === shown.slice(0, 4)
    ? name.slice(0, 3)
    : `${name.slice(0, 3)} ${month.slice(0, 4)}`;
}

/**
 * v3.12 Last 6 months figure (the locked design's `L()`; owner, 8 Dec): from ₹1 L up in lakhs, two
 * decimals with a trailing zero dropped ("₹6.55 L", "₹7.2 L"); under ₹1 L in rupees ("₹3,000").
 * Owner only, like the page.
 */
export function lakhs(amount: number): string {
  // Whole rupees, as everywhere else in Reports (owner, 8 Dec): never "₹3,333.34".
  if (Math.abs(amount) < 100000) return formatRupees(Math.round(amount));
  const text = (Math.round((amount / 100000) * 100) / 100).toFixed(2).replace(/0$/, "");
  return `₹${text} L`;
}

/**
 * v3.15 V1 (owner, 10 Dec 2026): the last six months, newest first, with two or more months in a
 * row at ₹0 of ₹0 folded into one line ("No revenue Jul–Sep"). The month the page shows always
 * keeps its own row.
 */
export type MonthListEntry =
  | { kind: "month"; row: MonthTotalsRow }
  | { kind: "none"; from: string; to: string; months: number };

export function foldEmptyMonths(
  newestFirst: readonly MonthTotalsRow[],
  shown: string,
): MonthListEntry[] {
  const out: MonthListEntry[] = [];
  let run: MonthTotalsRow[] = [];
  const flush = () => {
    if (run.length >= 2) {
      const newest = run[0];
      const oldest = run[run.length - 1];
      if (newest && oldest)
        out.push({ kind: "none", from: oldest.month, to: newest.month, months: run.length });
    } else {
      for (const row of run) out.push({ kind: "month", row });
    }
    run = [];
  };
  for (const row of newestFirst) {
    const empty = row.totals.potential === 0 && row.totals.achieved === 0;
    if (empty && row.month.slice(0, 7) !== shown.slice(0, 7)) {
      run.push(row);
    } else {
      flush();
      out.push({ kind: "month", row });
    }
  }
  flush();
  return out;
}

/** "No revenue Jul–Sep" (one year), "No revenue Nov 2025–Jan 2026" (across a year's end). */
export function noRevenueWords(from: string, to: string): string {
  const name = (month: string, pattern: string) =>
    formatIST(istDayStart(`${month.slice(0, 7)}-01` as ISODate), pattern);
  return from.slice(0, 4) === to.slice(0, 4)
    ? `No revenue ${name(from, "MMM")}–${name(to, "MMM")}`
    : `No revenue ${name(from, "MMM yyyy")}–${name(to, "MMM yyyy")}`;
}
