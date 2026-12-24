import { groupRows } from "@/core/lib/stage-groups";
import { formatIST, type ISODate } from "@/core/time";

import {
  activeStages,
  carriedFromLabel,
  ITEM_RULES,
  type PlannedLine,
  plannedLine,
  shortDate,
} from "./items";
import { type CloseKind, closeKindLabel } from "./close-kinds";
import { dueGroupOf, dueOf, otherMonth } from "./due";
import type { Due, DueGroupKey } from "./due-words";
import { readyToMarkDone } from "./deliverable";
import { itemMeter } from "./progress";
import {
  ITEM_STATE_LABELS,
  type Item,
  type ItemStage,
  type ItemState,
  type Recurrence,
  type Review,
} from "./types";

/**
 * What an item row and its sheet show (7.3; WORKFLOWS §5.3, kickoff 7 decisions 7, 12, 26; Q5 (b);
 * amendment D: the item's own stages, done = approved, the send-back / reopen), worked out on the
 * server so the client component only draws it. Pure, unit-tested.
 */

/** One of the item's own stages as the row and the sheet draw it, with its group (6b). */
export type ItemStageView = {
  id: string;
  name: string;
  position: string;
  groupLabel: string | null;
  groupPosition: string | null;
  done: boolean;
};

/**
 * One group of the item's stages as the screens draw it (6b): its heading (`label` null: the
 * untitled group, no heading) and its own "n/m".
 */
export type ItemStageGroupView = {
  label: string | null;
  groupPosition: string | null;
  stages: ItemStageView[];
  done: number;
};

/** The stages under their groups, in order, each group with its ticked count. */
export function stageGroupViews(stages: readonly ItemStageView[]): ItemStageGroupView[] {
  return groupRows(stages).map((group) => ({
    label: group.label,
    groupPosition: group.groupPosition,
    stages: group.rows,
    done: group.rows.filter((stage) => stage.done).length,
  }));
}

export type ItemView = {
  id: string;
  projectId: string;
  title: string;
  notes: string | null;
  plannedDate: string | null;
  position: string;
  state: ItemState;
  stateLabel: string;
  /** "Overdue · 6 Oct", "Due today", "Planned 10 Oct". */
  planned: PlannedLine | null;
  /** When it is due as every count says it (`domain/due.ts`): late, dated, no date, on hold. */
  due: Due;
  /** The day it is planned for as a date ("8 Oct"), whatever its state; null with none. */
  planDay: string | null;
  /** "Carried from September" on a carried-in item. */
  carriedFrom: string | null;
  /** The item's own active stages, in order, each ticked or not (amendment D2). */
  stages: ItemStageView[];
  /** The same stages under their groups (6b); one untitled group for a list from before. */
  groups: ItemStageGroupView[];
  /**
   * The item's next stage to tick while it is open (6b.11 (3): outlined and emphasised; the ticked
   * ones before it neutral with a check, the later ones muted); null when none is left or it is
   * not open.
   */
  nextStageId: string | null;
  /**
   * The latest send-back or reopen while the item is open again (6b.11 (4)): "Sent back by
   * Prishit, 9 Oct: the logo" (the Owner's), "Reopened by Ravi, 9 Oct: …" (the client's Admin's).
   */
  sentBack: {
    verb: "Sent back" | "Reopened";
    by: string;
    reason: string;
    /** "9 Oct" (IST). */
    on: string;
    /** The whole note: "Reopened by Ravi, 9 Oct: the logo". */
    text: string;
  } | null;
  /** A closed (cancelled) item's reason. */
  closedReason: string | null;
  /**
   * A closed deliverable (v1.9 W1): its kind (null: a close before W1 or a project's cancel), the
   * kind's words for its project ("Not needed this month") and "Closed 30 Sep by Prakyat".
   */
  closed: { kind: CloseKind | null; kindLabel: string | null; line: string } | null;
  /** The project's repeat: the Close's kind choice names its period (v1.9 W1). */
  recurrence: Recurrence;
  /** The cycle it is in ("October 2026"): the Close says it stays there (v1.9 W1). */
  cycleLabel: string | null;
  /** "Done by Ravi, 8 Oct" (and, for an item approved apart before amendment D3, its approval). */
  history: string[];
  /** An open deliverable of a held project (v1.9 W8): the amber "On hold" chip. */
  onHold: boolean;
  /** What may change (the viewer's keys are applied by the screen). */
  rules: {
    ticks: boolean;
    markDone: boolean;
    reopen: boolean;
    cancel: boolean;
    editAll: boolean;
  };
};

export type ItemViewContext = {
  today: ISODate;
  names: Readonly<Record<string, string>>;
  /** The Owner's member id: his send-back reads "Sent back", the Admin's "Reopened". */
  ownerId: string | null;
  /** The items' own stages (every item's; each view keeps its own active ones). */
  stages: readonly ItemStage[];
  /** Each item's reviews, newest first. */
  reviews: readonly Review[];
  /** Cycle labels by id (a carried-in item's origin). */
  cycleLabels: Readonly<Record<string, string | null>>;
  /** The label of the cycle the item is in. */
  cycleLabel: string | null;
  /** That cycle's end, or a one-time project's delivery date: what an undated item is due by. */
  periodDate?: ISODate | null;
  /** The project's repeat (v1.9 W1: "Not needed this month" / "this week" / "Not needed"). */
  recurrence: Recurrence;
  /**
   * The project is On hold (v1.9 W8, ADR-0016): its open deliverables read On hold, never late,
   * and nothing is ticked, marked done or sent back until the resume (`app.on_hold_guard`);
   * edits and Close stay (W7's open question 7 on #89).
   */
  held?: boolean;
};

const WHEN = "d MMM";

function sentBackNote(
  verb: "Sent back" | "Reopened",
  by: string,
  reason: string,
  on: string,
): NonNullable<ItemView["sentBack"]> {
  return { verb, by, reason, on, text: `${verb} by ${by}, ${on}${reason ? `: ${reason}` : ""}` };
}

export function itemView(item: Item, context: ItemViewContext): ItemView {
  const held = context.held === true;
  const name = (id: string | null) => (id ? (context.names[id] ?? "Someone") : "Someone");
  const stages = activeStages(context.stages.filter((stage) => stage.itemId === item.id)).map(
    (stage) => ({
      id: stage.id,
      name: stage.name,
      position: stage.position,
      groupLabel: stage.groupLabel,
      groupPosition: stage.groupPosition,
      done: stage.doneAt !== null,
    }),
  );
  const latest = context.reviews.find((review) => review.itemId === item.id) ?? null;
  const history: string[] = [];
  if (item.doneAt) history.push(`Done by ${name(item.doneBy)}, ${formatIST(item.doneAt, WHEN)}`);
  if (item.approvedAt && item.approvedAt !== item.doneAt) {
    history.push(`Approved by ${name(item.approvedBy)}, ${formatIST(item.approvedAt, WHEN)}`);
  }
  return {
    id: item.id,
    projectId: item.projectId,
    title: item.title,
    notes: item.notes,
    plannedDate: item.plannedDate,
    position: item.position,
    state: item.state,
    stateLabel: ITEM_STATE_LABELS[item.state],
    planned: plannedLine(item, context.today, held),
    due: dueOf(
      {
        state: item.state,
        plannedDate: item.plannedDate,
        periodDate: context.periodDate ?? null,
        held,
      },
      context.today,
    ),
    planDay: item.plannedDate === null ? null : shortDate(item.plannedDate),
    carriedFrom:
      item.carriedFromItemId !== null && item.originCycleId !== item.cycleId
        ? carriedFromLabel(context.cycleLabels[item.originCycleId] ?? null, context.cycleLabel)
        : null,
    stages,
    groups: stageGroupViews(stages),
    nextStageId: item.state === "open" ? (stages.find((stage) => !stage.done)?.id ?? null) : null,
    sentBack:
      item.state === "open" && latest?.decision === "rejected"
        ? sentBackNote(
            latest.reviewerId === context.ownerId ? "Sent back" : "Reopened",
            name(latest.reviewerId),
            latest.reason ?? "",
            formatIST(latest.at, WHEN),
          )
        : null,
    closedReason: item.state === "cancelled" ? item.cancelledReason : null,
    closed:
      item.state === "cancelled"
        ? {
            kind: item.closeKind,
            kindLabel: item.closeKind ? closeKindLabel(item.closeKind, context.recurrence) : null,
            line: [
              "Closed",
              item.cancelledAt ? formatIST(item.cancelledAt, WHEN) : null,
              item.cancelledBy ? `by ${name(item.cancelledBy)}` : null,
            ]
              .filter(Boolean)
              .join(" "),
          }
        : null,
    recurrence: context.recurrence,
    cycleLabel: context.cycleLabel,
    history,
    onHold: held && item.state === "open",
    rules: {
      ticks: !held && ITEM_RULES.ticks(item.state),
      markDone: !held && ITEM_RULES.markDone(item.state),
      reopen: !held && ITEM_RULES.reopen(item.state),
      cancel: ITEM_RULES.cancel(item.state),
      editAll: ITEM_RULES.editAll(item.state),
    },
  };
}

/** An item in a list that crosses projects and clients (All deliverables). */
export type ItemRowView = {
  id: string;
  title: string;
  /** The project page, on the item's cycle. */
  href: string;
  projectId: string;
  projectName: string;
  clientId: string;
  clientName: string;
  adminId: string | null;
  cycleId: string;
  cycleLabel: string | null;
  /** "November" when it belongs to another month than this one (`otherMonth`). */
  month: string | null;
  state: ItemState;
  stateLabel: string;
  /** When it is due as every count says it (`domain/due.ts`). */
  due: Due;
  /** Where All deliverables lists it; null once finished. */
  group: DueGroupKey | null;
  plannedDate: string | null;
  /** Its month's or week's end, or its project's delivery date: what an undated one is due by. */
  periodDate: string | null;
  /** The deliverable's own stages as a miniature (6b.11 (5)); null when it has none. */
  meter: { done: number; next: number; total: number } | null;
  /** The stage it waits for ("Captions"); null when every one is ticked or it has none. */
  nextStage: string | null;
  /** Its project is On hold (v1.9 W8): the "On hold" chip, never overdue. */
  onHold: boolean;
};

export function itemRowView(
  row: Item & {
    projectName: string;
    clientId: string;
    clientName: string;
    adminId: string | null;
    cycleLabel: string | null;
    cyclePeriodEnd: string | null;
    deliveryDate: string | null;
    projectHeldAt?: string | null;
  },
  today: ISODate,
  /** The deliverable's own stages (active ones, in order, ticked or not), for its miniature. */
  stages: readonly { done: boolean; name?: string }[] = [],
): ItemRowView {
  const meter = itemMeter({ state: row.state, stages });
  const held = Boolean(row.projectHeldAt);
  const periodDate = row.cyclePeriodEnd ?? row.deliveryDate;
  const due = dueOf({ state: row.state, plannedDate: row.plannedDate, periodDate, held }, today);
  return {
    id: row.id,
    title: row.title,
    href: `/clients/${row.clientId}/projects/${row.projectId}?cycle=${row.cycleId}&item=${row.id}`,
    projectId: row.projectId,
    projectName: row.projectName,
    clientId: row.clientId,
    clientName: row.clientName,
    adminId: row.adminId,
    cycleId: row.cycleId,
    cycleLabel: row.cycleLabel,
    month: otherMonth(row.cycleLabel, today),
    state: row.state,
    stateLabel: ITEM_STATE_LABELS[row.state],
    due,
    group: dueGroupOf({ due, plannedDate: row.plannedDate }, today),
    plannedDate: row.plannedDate,
    periodDate,
    meter: meter.total > 0 ? meter : null,
    nextStage: row.state === "open" ? (stages.find((stage) => !stage.done)?.name ?? null) : null,
    onHold: held && (row.state === "open" || row.state === "done"),
  };
}

/**
 * The project page's order (6b.11 (1)): the **open** deliverables first, the late ones at the top
 * (`due`: past their date, or with none past their month's end), then by planned date (none last),
 * then in the list's own order; done, closed and carried ones apart, folded at the end, in the list's
 * order. `items` arrive in the list's order (`sortItems`); the sort is stable.
 */
export function orderDeliverables<T extends Pick<ItemView, "state" | "plannedDate" | "due">>(
  items: readonly T[],
): { open: T[]; finished: T[] } {
  const open = items.filter((item) => item.state === "open");
  const finished = items.filter((item) => item.state !== "open");
  const rank = (item: T) => (item.due.status === "late" ? 0 : item.plannedDate !== null ? 1 : 2);
  // A late one with no date is late since the month's end: after the ones whose own day has passed.
  const date = (item: T) => item.plannedDate ?? "9999";
  open.sort((a, b) => rank(a) - rank(b) || date(a).localeCompare(date(b)));
  return { open, finished };
}

/** "1 done", "2 done · 1 closed": the folded line of a project's finished deliverables. */
export function finishedWords(items: readonly Pick<ItemView, "state">[]): string {
  const count = (states: readonly ItemState[]) =>
    items.filter((item) => states.includes(item.state)).length;
  return [
    [count(["done", "approved"]), "done"] as const,
    [count(["cancelled"]), "closed"] as const,
    [count(["carried"]), "carried"] as const,
  ]
    .filter(([many]) => many > 0)
    .map(([many, word]) => `${many} ${word}`)
    .join(" · ");
}

/**
 * A row's one quick action on Today and a client's page (N5, UX review 2026-10-21): **the next stage**
 * to tick while stages are left, **Mark done** ("done") once every one is ticked or when there are
 * none, or null where neither is offered: a held project's deliverable waits, whichever it would be.
 */
export function rowAction(
  view: Pick<ItemView, "state" | "stages" | "nextStageId" | "rules">,
): ItemStageView | "done" | null {
  if (view.stages.length === 0 || readyToMarkDone(view)) return view.rules.markDone ? "done" : null;
  const next = view.stages.find((stage) => stage.id === view.nextStageId);
  return next && view.rules.ticks ? next : null;
}
