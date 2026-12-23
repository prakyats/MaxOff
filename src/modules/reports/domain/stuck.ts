/**
 * v3.3 "Where work is stuck" (owner 1–2 Dec 2026; replaces Stage durations): what is waiting now,
 * the few slow steps of the period, and one row per project. Pure: the facts come from one read
 * (`report_work_stuck`), these functions only sort, cut and word them. Its "next stage" follows the
 * stage order `report_stage_durations` uses (ungrouped first, then group position, group label,
 * position, id), so a stage's wait and its duration count from the same earlier tick.
 *
 * The owner's cuts (2 Dec 2026): Stuck now is amber from 3 days and red from 5 (the database sends
 * only waits over 3 days); a step is one of the Slowest steps when it was done at least 3 times with
 * a median of at least a day. Every other step folds into one of two lines, so none is lost.
 */

import type { StageFact, StageProject } from "./owner-reports";

/** An open deliverable whose next stage has waited more than 3 days (`kind = 'stuck'`). */
export type StuckItem = {
  itemId: string;
  cycleId: string | null;
  projectId: string;
  clientId: string;
  projectName: string;
  clientName: string;
  itemTitle: string;
  stageName: string;
  adminId: string | null;
  adminName: string | null;
  waitingDays: number;
};

/** Amber from 3 days, red from 5 (owner 2 Dec 2026; "the colours may be tuned later"). */
export const STUCK_AMBER_DAYS = 3;
export const STUCK_RED_DAYS = 5;

/** The most Stuck now rows the read returns (`report_work_stuck`'s `limit 200`). */
export const STUCK_LIMIT = 200;

/** "3", or "200+" when the read hit its limit (more may wait). */
export function stuckCount(count: number): string {
  return count >= STUCK_LIMIT ? `${STUCK_LIMIT}+` : String(count);
}

/** A Slowest step: done at least this often in the period … */
export const SLOW_MIN_TICKS = 3;
/** … with a median of at least this many days. */
export const SLOW_MIN_MEDIAN_DAYS = 1;
/** Under an hour: ticked together with the stage before, so its time says nothing. */
const QUICK_DAYS = 1 / 24;

export type StuckTone = "red" | "amber";

export function stuckTone(days: number): StuckTone {
  return days >= STUCK_RED_DAYS ? "red" : "amber";
}

/** The whole days a deliverable has waited ("waiting 4 d"). */
export function waitingWords(days: number): string {
  return `waiting ${Math.floor(days)} d`;
}

/** "13.7 d", "5 h", "< 1 h": the short form a row's right-hand value uses. */
export function shortDays(days: number): string {
  if (days < QUICK_DAYS) return "< 1 h";
  if (days < 1) return `${Math.round(days * 24)} h`;
  return `${Math.round(days * 10) / 10} d`;
}

/** A bar's share of the longest in its list, 0–100, never under 3 so a short bar still shows. */
export function barShare(value: number, longest: number): number {
  if (longest <= 0) return 3;
  return Math.max(3, Math.min(100, Math.round((value / longest) * 100)));
}

/** "At Shoot · Admin Ravi", "At Shoot · Yours" (the viewer runs the client), "At Shoot · No Admin". */
export function stuckWhere(item: StuckItem, viewerId: string): string {
  const who =
    item.adminId === null
      ? "No Admin"
      : item.adminId === viewerId
        ? "Yours"
        : `Admin ${item.adminName ?? "unknown"}`;
  return `At ${item.stageName} · ${who}`;
}

/** The deliverable's own address: its project, its cycle and the item opened on arrival. */
export function stuckHref(item: StuckItem): string {
  const cycle = item.cycleId ? `cycle=${item.cycleId}&` : "";
  return `/clients/${item.clientId}/projects/${item.projectId}?${cycle}item=${item.itemId}`;
}

/** Oldest first; ties by client, then deliverable. */
export function sortStuck(items: readonly StuckItem[]): StuckItem[] {
  return [...items].sort(
    (a, b) =>
      b.waitingDays - a.waitingDays ||
      a.clientName.localeCompare(b.clientName) ||
      a.itemTitle.localeCompare(b.itemTitle) ||
      a.itemId.localeCompare(b.itemId),
  );
}

const slowestFirst = (a: StageFact, b: StageFact) =>
  b.medianDays - a.medianDays || b.ticks - a.ticks || a.stageKey.localeCompare(b.stageKey);

export type StepSplit = {
  /** Done at least 3 times with a median of a day or more, slowest first. */
  slowest: StageFact[];
  /** The other steps that took an hour or more (most were done only once), slowest first. */
  other: StageFact[];
  /** Under an hour: ticked together with the stage before. */
  quick: StageFact[];
};

/** The period's steps across every project (the overall rows), split three ways. */
export function splitSteps(overall: readonly StageFact[]): StepSplit {
  const split: StepSplit = { slowest: [], other: [], quick: [] };
  for (const fact of [...overall].sort(slowestFirst)) {
    if (fact.ticks >= SLOW_MIN_TICKS && fact.medianDays >= SLOW_MIN_MEDIAN_DAYS) {
      split.slowest.push(fact);
    } else if (fact.medianDays < QUICK_DAYS) {
      split.quick.push(fact);
    } else {
      split.other.push(fact);
    }
  }
  return split;
}

/**
 * The folded line over the other steps: "2 slow steps done only once" when every one of them was
 * done once (the usual case), else "3 other steps, done less often or quicker".
 */
export function otherWords(other: readonly StageFact[]): string {
  const count = other.length;
  if (other.every((fact) => fact.ticks === 1)) {
    return count === 1 ? "1 slow step done only once" : `${count} slow steps done only once`;
  }
  return count === 1
    ? "1 other step, done less often or quicker"
    : `${count} other steps, done less often or quicker`;
}

/** "25 quick steps, ticked together (under an hour)". */
export function quickWords(quick: readonly StageFact[]): string {
  return `${quick.length} quick ${quick.length === 1 ? "step" : "steps"}, ticked together (under an hour)`;
}

/** "3 done · longest 22.4 d". */
export function stepWords(fact: Pick<StageFact, "ticks" | "longestDays">): string {
  return `done ${fact.ticks} ${fact.ticks === 1 ? "time" : "times"} · longest ${shortDays(fact.longestDays)}`;
}

/** One project with its slowest stage of the period. */
export type ProjectRow = {
  project: StageProject;
  slowest: StageFact;
};

/** One row per project, the slowest project first (`project.stages` are slowest first already). */
export function projectRows(projects: readonly StageProject[]): ProjectRow[] {
  const rows: ProjectRow[] = [];
  for (const project of projects) {
    const slowest = [...project.stages].sort(slowestFirst)[0];
    if (slowest) rows.push({ project, slowest });
  }
  return rows.sort(
    (a, b) =>
      b.slowest.medianDays - a.slowest.medianDays ||
      a.project.clientName.localeCompare(b.project.clientName) ||
      a.project.projectName.localeCompare(b.project.projectName) ||
      a.project.projectId.localeCompare(b.project.projectId),
  );
}

/** "Client A · slowest: Ideation 15.1 d", or "Client B · every stage under an hour". */
export function projectWords(row: ProjectRow): string {
  // Locked drawing (page 5): the client is in the row's title ("Client · Project"), the time on
  // the right; the sub-line names the stage only.
  if (row.slowest.medianDays < QUICK_DAYS) return "every stage under an hour";
  return `slowest: ${row.slowest.stageName}`;
}

// v3.10 (locked 3 Dec 2026) -------------------------------------------------------------------------

/** One stage's open deliverables now and how long they have waited there (`report_work_waiting`). */
export type WaitingStage = {
  stageName: string;
  open: number;
  /** Under 1 day, 1 to under 2, 2 to 3, over 3 to under 5 (stuck, amber), 5 or more (stuck, red). */
  buckets: [number, number, number, number, number];
};

/** v3.15 W1 (owner, 10 Dec 2026): plain words ("3–5 days", not "over 3–<5 d"). */
export const AGE_LABELS = ["<1 day", "1–2 days", "2–3 days", "3–5 days", "5+ days"] as const;

/** Waiting by age: the five buckets over every stage (they add up to the open count). */
export function ageBuckets(stages: readonly WaitingStage[]): {
  buckets: [number, number, number, number, number];
  open: number;
} {
  const buckets: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  let open = 0;
  for (const stage of stages) {
    open += stage.open;
    stage.buckets.forEach((count, index) => {
      buckets[index] = (buckets[index] ?? 0) + count;
    });
  }
  return { buckets, open };
}

/** A stage's stuck share: waiting more than 3 days (the two last buckets). */
export function stageStuck(stage: WaitingStage): number {
  return stage.buckets[3] + stage.buckets[4];
}

/** "6 reach 3 days tomorrow if nothing moves" (the 2–3 d bucket), or the quiet line. */
export function tomorrowWords(buckets: readonly number[]): { text: string; quiet: boolean } {
  const next = buckets[2] ?? 0;
  if (next <= 0) return { text: "None reach 3 days tomorrow.", quiet: true };
  return {
    text: `${next} ${next === 1 ? "reaches" : "reach"} 3 days tomorrow if nothing moves (the 2–3 days bucket).`,
    quiet: false,
  };
}

/** One "who to ask" entry in Stuck now's header: an Admin (or Yours) and how many of theirs wait. */
export type StuckByAdmin = { key: string; label: string; count: number; href: string };

/**
 * Stuck now split by Admin ("Lata 3 · Yours 1 · Kiran 0", as drawn; advisor 7 Dec 2026: a 0 tells
 * the Owner who is clear), the most first, then by name: every active Admin, and "Yours" (the
 * clients the viewer runs and those with no Admin, as on By Admin). Each opens that Admin's card on
 * Client work · By Admin.
 */
export function stuckByAdmin(
  items: readonly StuckItem[],
  viewerId: string,
  admins: readonly { id: string; name: string }[] = [],
): StuckByAdmin[] {
  const href = (key: string) =>
    `/reports/client-work?period=month&view=admin#admin-${key === "yours" ? "unassigned" : key}`;
  const groups = new Map<string, StuckByAdmin>();
  groups.set("yours", { key: "yours", label: "Yours", count: 0, href: href("yours") });
  for (const admin of admins) {
    if (admin.id === viewerId) continue;
    groups.set(admin.id, { key: admin.id, label: admin.name, count: 0, href: href(admin.id) });
  }
  for (const item of items) {
    const yours = item.adminId === null || item.adminId === viewerId;
    const key = yours ? "yours" : (item.adminId ?? "yours");
    const group = groups.get(key) ?? {
      key,
      label: item.adminName ?? "An Admin",
      count: 0,
      href: href(key),
    };
    group.count += 1;
    groups.set(key, group);
  }
  return [...groups.values()].sort(
    (a, b) => b.count - a.count || a.label.localeCompare(b.label, "en-IN"),
  );
}

/** Stuck now's first rows: the 4 oldest on a phone, 8 on a laptop (v3.15 W1, owner 10 Dec 2026). */
export const STUCK_PHONE_ROWS = 4;
export const STUCK_LAPTOP_ROWS = 8;

// The page's four other cards, a line each (owner 23 Dec 2026) -------------------------------------

/**
 * "11 under a day · 12 for 5+ days": the ages that hold something. More than two would not fit a
 * phone's line, so they say which are stuck: "9 up to 3 days · 8 over 3 days" (Stuck now's own 8).
 */
export function ageFoldWords(stages: readonly WaitingStage[]): string {
  const { buckets } = ageBuckets(stages);
  const held = buckets.flatMap((count, index) =>
    count > 0 ? [`${count} ${index === 0 ? "under a day" : `for ${AGE_LABELS[index]}`}`] : [],
  );
  if (held.length > 2) {
    const [a = 0, b = 0, c = 0, ...stuck] = buckets;
    const over = stuck.reduce((sum, count) => sum + count, 0);
    return [`${a + b + c} up to 3 days`, ...(over > 0 ? [`${over} over 3 days`] : [])].join(" · ");
  }
  return held.join(" · ") || "none";
}

/** "most at Shoot, 8" (the stages come the most first). */
export function stageFoldWords(stages: readonly WaitingStage[]): string {
  const [most] = stages;
  return most && most.open > 0 ? `most at ${most.stageName}, ${most.open}` : "none";
}

/** "Design, 22.3 d": the slowest step. With steps done, none of them slow three times: says that. */
export function stepsFoldWords({
  slowest,
  other,
  quick,
}: { readonly [part in keyof StepSplit]: readonly StageFact[] }): string {
  const [step] = slowest;
  if (step) return `${step.stageName}, ${shortDays(step.medianDays)}`;
  return other.length + quick.length > 0 ? "none slow 3 or more times" : "none";
}

/** "Coral Lane Café · Café posts, 22.3 d": the project with the slowest stage. */
export function projectsFoldWords(rows: readonly ProjectRow[]): string {
  const [row] = rows;
  return row
    ? `${row.project.clientName} · ${row.project.projectName}, ${shortDays(row.slowest.medianDays)}`
    : "none";
}
