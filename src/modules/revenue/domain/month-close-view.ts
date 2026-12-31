import { formatRupees } from "@/core/lib/rupees";
import { addISTDays, formatIST, istDayStart } from "@/core/time";

import { amountText, priceText } from "./billing";
import {
  CORRECTION_NOTE_MAX_LENGTH,
  CORRECTION_NOTE_MIN_LENGTH,
  SAVED_REPORTS,
  type SavedReportName,
} from "./month-close";
import type { MonthTotalsRow } from "./revenue";
import type {
  ChangeCause,
  ChangedReports,
  LineChange,
  MonthCloseRead,
  MonthCloseStates,
  SavedReport,
  SnapshotVersion,
  TotalChange,
  TotalKey,
  WaitingList,
} from "./month-close";

/**
 * The close screen's words (v3.5 U4; PRODUCT §4.13, WORKFLOWS §7.1 and §7.2): the waiting list in
 * plain words, the close button ("Close September with 4 things still waiting"), the versions'
 * lines ("Closed 3 Oct · v1", "Corrected: ‹note›") and "Changed since close" with before → after
 * amounts. Pure, and **Owner only**: the changes carry amounts (invariant 2).
 */

/** "2026-09" → "2026-09-01"; anything else is not a month (the route answers Not found). */
export function parseCloseMonth(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return null;
  return `${value}-01`;
}

/** The close screen's address for a month (any of its dates). */
export function closeHref(month: string): string {
  return `/reports/close/${month.slice(0, 7)}`;
}

/** The Revenue page's address for a month (`?month=YYYY-MM`). */
export function revenueMonthHref(month: string): string {
  return `/reports/revenue?month=${month.slice(0, 7)}`;
}

/** "September": the month alone, as the close button says it (decision 16). */
export function shortMonthName(month: string): string {
  return formatIST(istDayStart(`${month.slice(0, 7)}-01`), "MMMM");
}

/** "3 Oct": the day of an instant, in IST. */
export function closeDay(instant: string): string {
  return formatIST(instant, "d MMM");
}

// --- The waiting list (WORKFLOWS §7.2) ---------------------------------------------------------

type WaitingKey = Exclude<keyof WaitingList, "total" | "claimsUntil" | "claimsOpen">;

/**
 * The kinds in the order WORKFLOWS §7.2 lists them: what each counts in one line, and where it is
 * settled (the Owner's Approvals for the people's requests and claims, the deliverables lists for
 * client work, the month's Revenue page for amounts and completions).
 */
const WAITING_KINDS: readonly {
  key: WaitingKey;
  /** The bar's label under its bar (locked page 12, 3 Dec 2026): one or two short words. */
  short: string;
  label: string;
  meaning: string;
  href: (month: string) => string;
}[] = [
  {
    key: "attendance",
    short: "Attendance",
    label: "Attendance",
    meaning: "Days still waiting for your decision.",
    href: () => "/approvals?all=attendance",
  },
  {
    key: "leave",
    short: "Leave",
    label: "Leave",
    meaning: "Leave requests not decided yet.",
    href: () => "/approvals?all=leave",
  },
  {
    key: "leavingEarly",
    short: "Leaving early",
    label: "Leaving early",
    meaning: "Requests to leave early that were never answered.",
    // On their days' lines in Attendance (v5.1.3), which folds.
    href: () => "/approvals?all=attendance",
  },
  {
    key: "extraWork",
    short: "Extra work",
    label: "Extra work",
    meaning: "Extra work notes not decided yet.",
    href: () => "/approvals?all=extra-work",
  },
  {
    key: "expenseClaims",
    short: "Claims",
    label: "Expense claims",
    meaning: "Claims not approved or rejected yet.",
    href: () => "/approvals?all=expenses",
  },
  {
    key: "openWork",
    short: "Open work",
    label: "Open work",
    meaning: "Deliverables neither done nor closed.",
    href: () => "/clients/items",
  },
  {
    key: "carryDecisions",
    short: "Carry",
    label: "Carry decisions",
    meaning: "Ended cycles with deliverables not carried, closed or left pending yet.",
    href: () => "/clients/items/decide",
  },
  {
    key: "noAmount",
    short: "No amount",
    label: "No amount set",
    meaning: "Cycles and projects of the month without an amount.",
    href: revenueMonthHref,
  },
  {
    key: "readyToComplete",
    short: "Ready",
    label: "Ready to complete",
    meaning: "One-time projects with every deliverable done, not completed yet.",
    href: revenueMonthHref,
  },
];

export type WaitingRow = {
  key: WaitingKey;
  short: string;
  label: string;
  meaning: string;
  count: number;
  href: string;
};

/** The kinds with something waiting, in §7.2's order; a kind at 0 is left out. */
export function waitingRows(waiting: WaitingList, month: string): WaitingRow[] {
  return WAITING_KINDS.filter((kind) => waiting[kind.key] > 0).map((kind) => ({
    key: kind.key,
    short: kind.short,
    label: kind.label,
    meaning: kind.meaning,
    count: waiting[kind.key],
    href: kind.href(month),
  }));
}

/**
 * The bars above the waiting rows (locked page 12, 3 Dec 2026): one per kind with a count, in the
 * rows' order, each bar's height its share of the largest count; and the picture's words for a
 * screen reader ("Attendance 1, Claims 2, Open work 3"). The same counts as the rows: no read.
 */
export function waitingBars(rows: readonly WaitingRow[]): {
  bars: { key: WaitingKey; short: string; count: number; height: number }[];
  label: string;
} {
  const top = Math.max(1, ...rows.map((row) => row.count));
  return {
    bars: rows.map((row) => ({
      key: row.key,
      short: row.short,
      count: row.count,
      height: Math.max(2, Math.round((row.count / top) * 100)),
    })),
    label: rows.map((row) => `${row.short} ${row.count}`).join(", "),
  };
}

/** "Close September", or "Close September with 4 things still waiting" (decision 16). */
export function closeButtonLabel(month: string, total: number): string {
  const name = `Close ${shortMonthName(month)}`;
  if (total <= 0) return name;
  return `${name} with ${total} ${total === 1 ? "thing" : "things"} still waiting`;
}

/** "Expense claims for September can still be added until 5 Oct." (decision 16), or null. */
export function claimsLine(waiting: WaitingList, month: string): string | null {
  if (!waiting.claimsOpen) return null;
  const until = formatIST(istDayStart(waiting.claimsUntil), "d MMM");
  return `Expense claims for ${shortMonthName(month)} can still be added until ${until}.`;
}

/**
 * What a close leaves out, on its sheet (22 Dec 2026): "Work due after 31 Dec stays in January."
 * The live page of an ended month counts it, so Open and Overdue can drop at that tap. A month
 * closed later than the next one has work after it in more than one month: "in its own month".
 */
export function laterWorkLine(month: string, today: string): string {
  // The 1st and 31 days more is always in the next month.
  const next = `${addISTDays(`${month.slice(0, 7)}-01`, 31).slice(0, 7)}-01`;
  const last = formatIST(istDayStart(addISTDays(next, -1)), "d MMM");
  const where = next.slice(0, 7) === today.slice(0, 7) ? shortMonthName(next) : "its own month";
  return `Work due after ${last} stays in ${where}.`;
}

// --- The versions (decision 18) ------------------------------------------------------------------

/** "Closed 3 Oct · v1" (the first close's day, the latest version), or null for an open month. */
export function closedLine(versions: readonly Pick<SnapshotVersion, "version" | "closedAt">[]) {
  const first = versions.find((version) => version.version === 1) ?? versions[0];
  const latest = versions.reduce<number>((top, version) => Math.max(top, version.version), 0);
  if (!first || latest === 0) return null;
  return `Closed ${closeDay(first.closedAt)} · v${latest}`;
}

/**
 * A closed month's line on Month, Tasks by person and Client work (owner 22 Dec 2026): "Closed 2
 * Dec · saved figures"; after a correction the day the figures are from, "Corrected 8 Dec · saved
 * figures". "live figures" when that version was saved before these reports were kept.
 */
export function savedReportLine(saved: SavedReport): string {
  const day = `${saved.version > 1 ? "Corrected" : "Closed"} ${closeDay(saved.savedAt)}`;
  return `${day} · ${saved.report === null ? "live" : "saved"} figures`;
}

export type VersionRow = {
  id: string;
  /** "v1 · Closed 3 Oct" or "v2 · Corrected 5 Oct". */
  title: string;
  /** "Corrected: ‹note›" on a correction, null on v1. */
  note: string | null;
  /** "By the Owner" (locked drawing, owner 8 Dec 2026: only the Owner closes or corrects). */
  by: string | null;
};

/** Every version, newest first (the latest is the one the month shows). */
export function versionRows(versions: readonly SnapshotVersion[]): VersionRow[] {
  return [...versions]
    .sort((a, b) => b.version - a.version)
    .map((version) => ({
      id: version.id,
      title: `v${version.version} · ${version.version === 1 ? "Closed" : "Corrected"} ${closeDay(version.closedAt)}`,
      note: version.version === 1 || !version.note ? null : `Corrected: ${version.note}`,
      by: "By the Owner",
    }));
}

// --- "Changed since close" (decision 18; v3.5 Q6) ------------------------------------------------

const CAUSE_WORDS: Record<ChangeCause["action"], string> = {
  done: "Marked done",
  reopened: "Reopened",
  sent_back: "Sent back",
  cancelled: "Cancelled",
  closed: "Closed",
};

const LINE_FIGURE_LABELS = {
  amount: "Amount",
  potential: "Potential",
  achieved: "Achieved",
  remaining: "Remaining",
  closed_not_achieved: "Closed, not achieved",
} as const;

const TOTAL_LABELS: Record<TotalKey, string> = {
  potential: "Potential",
  achieved: "Achieved",
  remaining: "Remaining",
  closed_not_achieved: "Closed, not achieved",
  advances_received: "Advances received",
  advances_returned: "Advances returned",
};

export type ChangeRow = {
  key: string;
  /** The line in plain words: "Reel 3 · Monthly posts". */
  what: string;
  /** Who changed it ("Reopened by Ravi"), else what happened ("Amount changed", "Figures changed"). */
  detail: string;
  /** Each moved figure, before → after: "Achieved ₹6,000 → ₹4,000". */
  figures: string[];
};

/** One figure's move; the missing side of an added or removed line is left out. */
function move(label: string, before: string | null, after: string | null): string {
  if (before === null) return `${label} ${after ?? ""}`.trim();
  if (after === null) return `${label} was ${before}`;
  return `${label} ${before} → ${after}`;
}

function detailOf(change: LineChange): string {
  if (change.cause) {
    const words = CAUSE_WORDS[change.cause.action];
    return change.cause.byName ? `${words} by ${change.cause.byName}` : words;
  }
  if (change.kind === "added") return "Added since the close";
  if (change.kind === "removed") return "No longer in the month";
  return amountMoved(change) ? "Amount changed" : "Figures changed";
}

/**
 * Whether the line's own amount moved (a cycle's or one-time project's amount, a deliverable's
 * value, an advance's amount): "Amount changed". A line where only Potential, Achieved, Remaining
 * or the counts moved (a reopened deliverable's cycle) says "Figures changed" (U7 review).
 */
function amountMoved(change: LineChange): boolean {
  if (!change.before || !change.after) return false;
  switch (change.line) {
    case "cycle":
    case "project":
      return change.before.amount !== change.after.amount;
    case "item":
      return change.before.value !== change.after.value;
    case "advance_received":
    case "advance_returned":
      return change.before.amount !== change.after.amount;
  }
}

function figuresOf(change: LineChange): string[] {
  if (change.line === "cycle" || change.line === "project") {
    const { before, after } = change;
    return (Object.keys(LINE_FIGURE_LABELS) as (keyof typeof LINE_FIGURE_LABELS)[]).flatMap(
      (key) => {
        const was = before ? before[key] : undefined;
        const now = after ? after[key] : undefined;
        if (before && after && was === now) return [];
        // An added or removed line shows its amount and Potential only, not every zero.
        if ((!before || !after) && key !== "amount" && key !== "potential") return [];
        const text = (value: number | null | undefined) =>
          value === undefined
            ? null
            : key === "amount"
              ? amountText(value)
              : formatRupees(value ?? 0);
        return [move(LINE_FIGURE_LABELS[key], text(was), text(now))];
      },
    );
  }
  if (change.line === "item") {
    const { before, after } = change;
    const figures: string[] = [];
    if (!before || !after || before.value !== after.value) {
      figures.push(
        move(
          "Value",
          before ? priceText(before.value) : null,
          after ? priceText(after.value) : null,
        ),
      );
    }
    // Achieved since, without an amount: says so, where "₹0 → ₹0" told of a change nobody could see.
    // An added or a removed line has one side only, and there ₹0 is the figure.
    const counted = (side: typeof before) => {
      if (!side) return null;
      if (side.achieved && before && after) return priceText(side.value);
      return formatRupees(side.achieved ? (side.value ?? 0) : 0);
    };
    if (!before || !after || before.achieved !== after.achieved) {
      figures.push(move("Achieved", counted(before), counted(after)));
    }
    if (before && after && before.in_potential !== after.in_potential) {
      figures.push(after.in_potential ? "Now in Potential" : "No longer in Potential");
    }
    if (before && after && before.closed_not_achieved !== after.closed_not_achieved) {
      figures.push(after.closed_not_achieved ? "Closed, not achieved" : "No longer closed");
    }
    return figures;
  }
  if (change.line === "advance_received" || change.line === "advance_returned") {
    const label = change.line === "advance_received" ? "Received" : "Returned";
    return [
      move(
        label,
        change.before ? formatRupees(change.before.amount) : null,
        change.after ? formatRupees(change.after.amount) : null,
      ),
    ];
  }
  return [];
}

/** "Changed since close" as rows, in the read's order (cycle, deliverable, project, advance). */
export function changeRows(lines: readonly LineChange[]): ChangeRow[] {
  return lines.map((change) => ({
    key: `${change.line}:${change.id}`,
    what: change.what,
    detail: detailOf(change),
    figures: figuresOf(change),
  }));
}

/** The month's totals that moved: "Achieved ₹10,000 → ₹5,000". */
export function totalRows(totals: readonly TotalChange[]): { key: TotalKey; text: string }[] {
  return totals.map((total) => ({
    key: total.key,
    text: move(
      TOTAL_LABELS[total.key],
      total.before === null ? null : formatRupees(total.before),
      total.after === null ? null : formatRupees(total.after),
    ),
  }));
}

/** One of the other saved reports that moved since the close, and who. */
export type ReportRow = { key: string; name: string; who: string };

/** The three reports by the names their pages have. */
const REPORT_NAMES: Record<SavedReportName, string> = {
  team: "Month",
  people: "Tasks by person",
  client_work: "Client work",
};
/** How many names a row says before "and 3 more". */
const MOVED_NAMES = 5;

/** First names, with the next name's initial where two people share one ("Ravi K, Ravi S"). */
function firstNames(names: readonly string[]): string[] {
  const parts = names.map((name) => name.trim().split(/\s+/));
  return parts.map(([first = "", next]) =>
    next && parts.filter(([other]) => other === first).length > 1 ? `${first} ${next[0]}` : first,
  );
}

function namesLine(names: readonly string[]): string {
  // One name past the limit is as short said as counted.
  if (names.length <= MOVED_NAMES + 1) return names.join(", ");
  return `${names.slice(0, MOVED_NAMES).join(", ")} and ${names.length - MOVED_NAMES} more`;
}

/**
 * Who moved since the close in the month's other saved reports, one row a report, in the pages'
 * order (22 Dec 2026: with them saved, "Nothing has moved." must be true of them too). Null (a
 * month closed before they were kept) says so in one row, with what saves them. Names only.
 */
export function reportRows(changed: ChangedReports | null): ReportRow[] {
  if (changed === null) {
    return [
      {
        key: "not-saved",
        name: SAVED_REPORTS.map((report) => REPORT_NAMES[report]).join(", "),
        who: "Not saved with this close. Correct saves them.",
      },
    ];
  }
  return SAVED_REPORTS.flatMap((report) => {
    const names = (changed[report] ?? []).map((one) => one.name ?? "Someone");
    if (names.length === 0) return [];
    const who = namesLine(report === "client_work" ? names : firstNames(names));
    return [{ key: report, name: REPORT_NAMES[report], who }];
  });
}

// --- The correction note (WORKFLOWS §7.4 "As built (U3)") ----------------------------------------

/** The note's rule said before the request, in the function's own words; null when it is fine. */
export function noteProblem(note: string): string | null {
  const length = note.trim().length;
  return length < CORRECTION_NOTE_MIN_LENGTH || length > CORRECTION_NOTE_MAX_LENGTH
    ? `Write a note of ${CORRECTION_NOTE_MIN_LENGTH} to ${CORRECTION_NOTE_MAX_LENGTH} characters.`
    : null;
}

// --- The screen's state --------------------------------------------------------------------------

export type MonthCloseView =
  | { state: "open"; waiting: WaitingRow[]; total: number; claims: string | null; button: string }
  | { state: "cannot"; message: string }
  | {
      state: "closed";
      closed: string;
      versions: VersionRow[];
      /** The other saved reports that moved, and who (or that they were not saved). */
      reports: ReportRow[];
      changes: ChangeRow[];
      /** The heading's count: the reports and the lines that moved. */
      moved: number;
      totals: { key: TotalKey; text: string }[];
      nextVersion: number;
    };

/** What the close screen shows for the read. */
export function monthCloseView(read: MonthCloseRead): MonthCloseView {
  if (read.closed) {
    const latest = read.versions.reduce<number>((top, v) => Math.max(top, v.version), 0);
    const reports = reportRows(read.changedReports);
    const changes = changeRows(read.changedSinceClose?.lines ?? []);
    return {
      state: "closed",
      closed: closedLine(read.versions) ?? "Closed",
      versions: versionRows(read.versions),
      reports,
      changes,
      // "Not saved with this close" is no change: it is not counted.
      moved: changes.length + (read.changedReports === null ? 0 : reports.length),
      totals: totalRows(read.changedSinceClose?.totals ?? []),
      nextVersion: latest + 1,
    };
  }
  if (!read.canClose || !read.waiting) {
    return { state: "cannot", message: read.cannotClose?.message ?? "Nothing to close." };
  }
  return {
    state: "open",
    waiting: waitingRows(read.waiting, read.month),
    total: read.waiting.total,
    claims: claimsLine(read.waiting, read.month),
    button: closeButtonLabel(read.month, read.waiting.total),
  };
}

/** The Revenue page's link in the month header, for an ended month (v3.5 Q11). */
export type CloseLink = { href: string; label: string; closed: boolean };

/**
 * "Closed 3 Oct · v1" for a closed month; "Close month" for an ended one from the organization's
 * first priced month on (`firstPricedMonth`, its 1st); null before it, or when nothing is priced
 * yet, whose close screen would only say "Nothing to close." (WORKFLOWS §7.1, Q2; U7 review).
 */
export function closeLink(
  month: string,
  versions: readonly Pick<SnapshotVersion, "version" | "closedAt">[],
  firstPricedMonth: string | null,
): CloseLink | null {
  const closed = closedLine(versions);
  if (closed) return { href: closeHref(month), label: closed, closed: true };
  if (firstPricedMonth === null || month.slice(0, 7) < firstPricedMonth.slice(0, 7)) return null;
  return { href: closeHref(month), label: "Close month", closed: false };
}

/**
 * A Revenue month row's state (the locked Reports design, page 11; v3.5): "So far" for this month;
 * for an ended month "Closed 4 Nov · v2" when it is closed, else "Not closed" (amber: it needs
 * the Owner, it is not wrong yet) from the first priced month on; nothing before it (that month
 * has "Nothing to close."), for a later month, or when the states could not be read.
 */
export function monthRowState(
  month: string,
  thisMonth: string,
  states: MonthCloseStates | null,
): { text: string; tone: "neutral" | "attention"; key: "so-far" | "closed" | "not-closed" } | null {
  const key = month.slice(0, 7);
  const now = thisMonth.slice(0, 7);
  if (key === now) return { text: "So far", tone: "neutral", key: "so-far" };
  if (key > now || states === null) return null;
  const closed = states.closed.get(key);
  if (closed) {
    const text = closedLine([
      { version: 1, closedAt: closed.firstClosedAt },
      { version: closed.version, closedAt: closed.firstClosedAt },
    ]);
    return text ? { text, tone: "neutral", key: "closed" } : null;
  }
  if (states.firstPricedMonth === null || key < states.firstPricedMonth.slice(0, 7)) return null;
  return { text: "Not closed", tone: "attention", key: "not-closed" };
}

/**
 * Revenue's six month rows with a closed month at its saved figures (22 Dec 2026): the row said
 * today's Achieved beside "Closed 2 Dec · v1" while the page beside it said the saved one.
 */
export function savedMonthRows(
  rows: readonly MonthTotalsRow[],
  states: MonthCloseStates | null,
): MonthTotalsRow[] {
  return rows.map((row) => {
    const closed = states?.closed.get(row.month.slice(0, 7));
    if (!closed) return row;
    const { potential, achieved } = closed;
    return { month: row.month, totals: { ...row.totals, potential, achieved } };
  });
}
