import {
  type BillingStatus,
  type CategoryFilter,
  exceptionsOf,
  filterLines,
  lineKey,
  type RevenueLine,
  type RevenueMonth,
  revenueView,
  type RevenueView,
  toRevenueMonth,
} from "./revenue";

/**
 * A **closed** month on the Revenue page (v3.5 U5; WORKFLOWS §7.1 decisions 10 and 18, v3.5 Q12
 * and Q13): the figures come from the latest snapshot, not the live read, in the same layout. The
 * live read still runs (as for an open month, so the page costs the same): it gives the month
 * switcher, today's names, what still needs a look, the Billed mark "now", and a cheap
 * "Changed since close" check. Pure, and **Owner only**: the snapshot is money (invariant 2).
 */

/** The latest version's revenue section, as the page reads it (`data->schema`, `data->revenue`). */
export type SnapshotRevenue = { schema: unknown; revenue: unknown };

/**
 * The snapshot's revenue lines in the page's own shape (`toRevenueMonth` reads the stored lines:
 * schema 1's lines are a superset of the live read's), with the live read's month, switcher months
 * and **today's names** (a renamed client, project or cycle is not a change, WORKFLOWS §7.1; a line
 * no longer in the live month keeps its stored names). A shape MaxOff does not read is refused,
 * without repeating any value.
 */
export function closedRevenueMonth(snapshot: SnapshotRevenue, live: RevenueMonth): RevenueMonth {
  if (snapshot.schema !== 1) {
    throw new Error("This snapshot is in a shape MaxOff does not read yet.");
  }
  const revenue =
    typeof snapshot.revenue === "object" && snapshot.revenue !== null ? snapshot.revenue : {};
  const stored = toRevenueMonth({
    ...revenue,
    month: live.month,
    this_month: live.thisMonth,
    months: live.months,
  });
  // A document whose Remaining is open work (`remaining_basis: "open"`, v3.5 remaining_open) keeps
  // each line's saved On hold: the page reads it (`storedOnHold`), and the line's Remaining is the
  // live read's own meaning again (Potential − Achieved, never below 0), so the page's totals and
  // the cheap "Changed since close" compare like with like.
  const open = (revenue as { remaining_basis?: unknown }).remaining_basis === "open";
  const savedOnHold = new Map<string, number>();
  if (open) {
    for (const key of ["cycles", "projects"] as const) {
      const rows = (revenue as Record<string, unknown>)[key];
      for (const row of Array.isArray(rows) ? (rows as Record<string, unknown>[]) : []) {
        const id = key === "cycles" ? row.cycle_id : row.project_id;
        const value = Number(row.on_hold);
        if (typeof id === "string" && Number.isFinite(value)) {
          savedOnHold.set(`${key}:${id}`, value);
        }
      }
    }
  }
  const clients = new Map(live.lines.map((line) => [line.clientId, line.clientName]));
  const projects = new Map(live.lines.map((line) => [line.projectId, line.projectName]));
  const labels = new Map(
    live.lines.flatMap((line) => (line.kind === "cycle" ? [[line.cycleId, line.label]] : [])),
  );
  return {
    ...stored,
    lines: stored.lines.map((line): RevenueLine => {
      const saved = open
        ? savedOnHold.get(
            line.kind === "cycle" ? `cycles:${line.cycleId}` : `projects:${line.projectId}`,
          )
        : undefined;
      const named = {
        clientName: clients.get(line.clientId) ?? line.clientName,
        projectName: projects.get(line.projectId) ?? line.projectName,
        ...(open
          ? {
              remaining:
                Math.max(Math.round(line.potential * 100) - Math.round(line.achieved * 100), 0) /
                100,
              ...(saved === undefined ? {} : { storedOnHold: saved }),
            }
          : {}),
      };
      return line.kind === "cycle"
        ? {
            ...line,
            ...named,
            label: labels.has(line.cycleId) ? (labels.get(line.cycleId) ?? null) : line.label,
          }
        : { ...line, ...named };
    }),
  };
}

const paise = (rupees: number | null): number | null =>
  rupees === null ? null : Math.round(rupees * 100);

/** A line's figures as the page shows them, for the comparison (never a name, never a status). */
function figuresOf(line: RevenueLine): (number | null)[] {
  const common = [
    paise(line.amount),
    paise(line.potential),
    paise(line.achieved),
    paise(line.remaining),
    paise(line.closedNotAchieved),
  ];
  return line.kind === "cycle"
    ? [...common, line.planCount, line.addedCount, line.doneCount]
    : common;
}

/**
 * The Revenue page's cheap "Changed since close" (v3.5 U5): whether the live read's lines differ
 * from the snapshot's, by stable id (a cycle, a one-time project, an advance received or returned)
 * and figures only: amount, Potential, Achieved, Remaining, Closed not achieved, and a cycle's
 * planned, added and done counts. Every difference found here is one the close screen's full
 * comparison (`app.month_revenue_changes`) also finds, so the line never shows when the close
 * screen would say nothing moved. A change inside a cycle that moves none of these (two open
 * deliverables' prices swapped, a ₹0 deliverable closed) is left to the close screen, which
 * rebuilds the month in full; the Revenue page never pays for that rebuild.
 */
export function changedSinceCloseQuick(stored: RevenueMonth, live: RevenueMonth): boolean {
  const lines = (month: RevenueMonth) =>
    new Map(month.lines.map((line) => [lineKey(line), figuresOf(line).join("|")]));
  const advances = (month: RevenueMonth) =>
    new Map(
      month.advances.map((advance) => [
        `${advance.advanceId}:${advance.event}`,
        String(paise(advance.amount)),
      ]),
    );
  const differ = (a: Map<string, string>, b: Map<string, string>) =>
    a.size !== b.size || [...a].some(([key, value]) => b.get(key) !== value);
  return differ(lines(stored), lines(live)) || differ(advances(stored), advances(live));
}

const STATUS_WORDS: Record<BillingStatus, string> = {
  not_billed: "Not billed",
  billed: "Billed",
};

/**
 * A closed month's line's billing status at close (decision 10, v3.5 Q13), said beside v2.5's
 * live "Billed 3 Dec" / "Not billed" only when it differs from the status now: "Not billed at
 * close". Null when they agree, when the stored line has none, or when the line is no longer in
 * the live month (its line then shows the status it had at close, with nothing beside it).
 */
export function billingAtCloseText(
  atClose: BillingStatus | null,
  now: BillingStatus | null,
): string | null {
  if (atClose === null || now === null || now === atClose) return null;
  return `${STATUS_WORDS[atClose]} at close`;
}

/** What a closed month's page draws, beyond an open month's view. */
export type ClosedRevenueView = RevenueView & {
  /** The live figures moved since the latest version (the cheap check above). */
  changed: boolean;
  /** "Not billed at close" / "Billed at close", by `lineKey`, only where it differs from now. */
  atClose: Map<string, string>;
};

/**
 * A closed month's view: the totals, groups and figures from the snapshot; **Needs a look** from
 * the live read (it is the Owner's list of what to do today: a "No amount set" fixed since the
 * close is not asked again); each line's Billed mark **now** (v2.5's display and "Mark all N
 * billed" follow today's marks, as on an open month), with the status at close beside it where it
 * differs; and whether anything moved.
 */
export function closedRevenueView(
  stored: RevenueMonth,
  live: RevenueMonth,
  filter: CategoryFilter,
): ClosedRevenueView {
  const now = new Map(live.lines.map((line) => [lineKey(line), line]));
  const lines = stored.lines.map((line): RevenueLine => {
    const current = now.get(lineKey(line));
    return current ? { ...line, billed: current.billed, billedOn: current.billedOn } : line;
  });
  const view = revenueView({ ...stored, lines }, filter);
  const atClose = new Map<string, string>();
  for (const line of filterLines(stored.lines, filter)) {
    const text = billingAtCloseText(
      line.billingStatus,
      now.get(lineKey(line))?.billingStatus ?? null,
    );
    if (text) atClose.set(lineKey(line), text);
  }
  return {
    ...view,
    exceptions: exceptionsOf(filterLines(live.lines, filter)),
    changed: changedSinceCloseQuick(stored, live),
    atClose,
  };
}
