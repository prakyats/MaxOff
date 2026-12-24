import type { ItemState } from "./types";

/**
 * What a deliverable's row and panel read of its stages (ROADMAP 6b.11; the calm Clients, 23 Dec 2026):
 * one strip per stage group, how far it is in all, and which of its stages the panel shows. Pure,
 * unit-tested (`tests/deliverable.test.ts`); works on the team's existing data as it is (a stage list
 * from before groups is one untitled group, which reads as one strip "Stages").
 */

type RowStage = { id: string; name: string; done: boolean };
type RowGroup = { label: string | null; stages: readonly RowStage[] };
export type RowItem = {
  state: ItemState;
  nextStageId: string | null;
  stages: readonly RowStage[];
  groups: readonly RowGroup[];
};

/** One group's strip: its words, its segments (done solid, the next one lighter) and its key. */
export type GroupStrip = {
  /** Stable within the deliverable: the group's label, "" for the untitled group. */
  key: string;
  /** "Edit"; "Stages" for the untitled group (a list from before groups). */
  label: string;
  done: number;
  next: number;
  total: number;
};

/** The words an untitled group's strip reads (the screen's copy, not data). */
export const UNTITLED_GROUP_LABEL = "Stages";

const isDone = (state: ItemState) => state === "done" || state === "approved";

/**
 * Each stage group as a strip, in order. A done deliverable's strips read full (Mark done locks it,
 * so a stage left unticked still counts as delivered, as the cycle's ring counts it); an open one's
 * ticked stages, its next stage drawn lighter in the group that holds it; a closed or carried one's
 * ticks as they stand, with no next.
 */
export function groupStrips(item: RowItem): GroupStrip[] {
  return item.groups
    .filter((group) => group.stages.length > 0)
    .map((group) => {
      const total = group.stages.length;
      const done = isDone(item.state) ? total : group.stages.filter((stage) => stage.done).length;
      const holdsNext =
        item.state === "open" && group.stages.some((stage) => stage.id === item.nextStageId);
      return {
        key: group.label ?? "",
        label: group.label ?? UNTITLED_GROUP_LABEL,
        done,
        next: holdsNext ? 1 : 0,
        total,
      };
    });
}

/** Every stage ticked and still open: Mark done is what is left (the owner's "prominent" case). */
export function readyToMarkDone(item: Pick<RowItem, "state" | "stages">): boolean {
  return (
    item.state === "open" && item.stages.length > 0 && item.stages.every((stage) => stage.done)
  );
}

/**
 * What one group of the panel shows (the calm Clients, 23 Dec 2026):
 * - `closed`: its line alone, a finished group or one still to come;
 * - `rest`: the group in work, from where it stands: what was already ticked when the panel opened
 *   (`before`) is folded away; what was ticked since stays, checked, so nothing folds under the thumb;
 * - `all`: every stage: the viewer opened it (`chosen`), or nothing of it was ticked before.
 *
 * `chosen` is the viewer's own tap on its line: true opens all of it, false folds it back.
 */
export function stageGroupLook(
  stages: readonly RowStage[],
  nextStageId: string | null,
  before: ReadonlySet<string>,
  chosen?: boolean,
): { kind: "closed" | "rest" | "all"; working: boolean; shown: string[] } {
  const working = stages.some((stage) => stage.id === nextStageId);
  const ids = stages.map((stage) => stage.id);
  const rest = stages.filter((stage) => !stage.done || !before.has(stage.id));
  const active = working || stages.some((stage) => stage.done && !before.has(stage.id));
  const whole = rest.length === stages.length;
  if (chosen === true || (chosen === undefined && active && whole)) {
    return { kind: "all", working, shown: ids };
  }
  if (active && !whole) return { kind: "rest", working, shown: rest.map((stage) => stage.id) };
  return { kind: "closed", working, shown: [] };
}

/**
 * How far a deliverable is, "4/15" (V3, the long-stage-list fix A/C): every stage of it, however many
 * groups; a done deliverable reads full, the open one's next stage apart (as the strips counted it).
 */
export function itemProgress(item: RowItem): { done: number; next: number; total: number } {
  return groupStrips(item).reduce(
    (sum, strip) => ({
      done: sum.done + strip.done,
      next: sum.next + strip.next,
      total: sum.total + strip.total,
    }),
    { done: 0, next: 0, total: 0 },
  );
}

/** From how many stages an ungrouped list is "long" (the owner's 2026-10-17 note: above ~8). */
export const LONG_STAGE_LIST = 9;

/**
 * Whether the panel's ⋯ offers "Group stages…" (fix D): an open deliverable with a long list whose
 * stages are all outside a group. Nothing is grouped until the Admin chooses where each group starts.
 */
export function suggestsGrouping(item: Pick<RowItem, "state" | "stages" | "groups">): boolean {
  return (
    item.state === "open" &&
    item.stages.length >= LONG_STAGE_LIST &&
    item.groups.every((group) => group.label === null)
  );
}

/** "Round 2", "round 1", "R3": a stage typed as a numbered round of changes. */
const NUMBERED_ROUND = /\bround\s*\d+\b|\br\d+\b/i;

/**
 * Whether Edit stages shows the revision-round tip (fix E): two or more stages typed as numbered
 * rounds ("… Round 1", "… Round 2"), where "+ Another revision round" adds the next one in its place
 * when it is needed.
 */
export function typesNumberedRounds(item: Pick<RowItem, "state" | "stages">): boolean {
  return (
    item.state === "open" &&
    item.stages.filter((stage) => NUMBERED_ROUND.test(stage.name)).length >= 2
  );
}

/** "1 stage isn't ticked.", "3 stages aren't ticked." (PP-sheet-2: Mark done before they are). */
export function untickedWords(count: number): string {
  return count === 1 ? "1 stage isn't ticked." : `${count} stages aren't ticked.`;
}
