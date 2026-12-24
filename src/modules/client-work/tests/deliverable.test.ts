import { describe, expect, it } from "vitest";

import {
  groupStrips,
  itemProgress,
  LONG_STAGE_LIST,
  readyToMarkDone,
  stageGroupLook,
  suggestsGrouping,
  typesNumberedRounds,
  untickedWords,
  UNTITLED_GROUP_LABEL,
  type RowItem,
} from "../domain/deliverable";
import type { ItemState } from "../domain/types";

type Stage = { id: string; name: string; done: boolean; group: string | null };

/** A deliverable from its stages in order (the untitled group first, as `groupRows` keeps it). */
function deliverable(state: ItemState, stages: Stage[]): RowItem & { id: string; stages: Stage[] } {
  const labels = [...new Set(stages.map((stage) => stage.group))];
  const nextStageId = state === "open" ? (stages.find((stage) => !stage.done)?.id ?? null) : null;
  return {
    id: stages.map((stage) => stage.id).join("") || state,
    state,
    nextStageId,
    stages,
    groups: labels.map((label) => ({
      label,
      stages: stages.filter((stage) => stage.group === label),
    })),
  };
}

const stage = (id: string, done: boolean, group: string | null = null): Stage => ({
  id,
  name: `Stage ${id}`,
  done,
  group,
});

describe("a deliverable's strips (E+)", () => {
  it("draws one strip per stage group, the next stage lighter in the group that holds it", () => {
    const item = deliverable("open", [
      stage("a", true, "Shoot"),
      stage("b", true, "Shoot"),
      stage("c", true, "Edit"),
      stage("d", false, "Edit"),
      stage("e", false, "Edit"),
    ]);
    expect(groupStrips(item)).toEqual([
      { key: "Shoot", label: "Shoot", done: 2, next: 0, total: 2 },
      { key: "Edit", label: "Edit", done: 1, next: 1, total: 3 },
    ]);
  });

  it("reads a stage list from before groups as one strip, worded 'Stages'", () => {
    const item = deliverable("open", [stage("a", true), stage("b", false)]);
    expect(groupStrips(item)).toEqual([
      { key: "", label: UNTITLED_GROUP_LABEL, done: 1, next: 1, total: 2 },
    ]);
    expect(UNTITLED_GROUP_LABEL).toBe("Stages");
  });

  it("shows a done deliverable full, a closed one's ticks as they stand, none without stages", () => {
    const stages = [stage("a", true, "Edit"), stage("b", false, "Edit")];
    expect(groupStrips(deliverable("approved", stages))).toEqual([
      { key: "Edit", label: "Edit", done: 2, next: 0, total: 2 },
    ]);
    expect(groupStrips(deliverable("cancelled", stages))).toEqual([
      { key: "Edit", label: "Edit", done: 1, next: 0, total: 2 },
    ]);
    expect(groupStrips(deliverable("open", []))).toEqual([]);
  });
});

describe("what a group of the panel shows (the calm Clients)", () => {
  const stages = [stage("a", true), stage("b", true), stage("c", false), stage("d", false)];
  const before = new Set(["a", "b"]);

  it("opens the group in work at its next stage, the ticked ones folded away", () => {
    expect(stageGroupLook(stages, "c", before)).toEqual({
      kind: "rest",
      working: true,
      shown: ["c", "d"],
    });
  });

  it("keeps a finished group, and one still to come, to its line", () => {
    const finished = [stage("a", true), stage("b", true)];
    expect(stageGroupLook(finished, "c", before)).toMatchObject({ kind: "closed", shown: [] });
    const later = [stage("x", false), stage("y", false)];
    expect(stageGroupLook(later, "c", before)).toMatchObject({ kind: "closed", working: false });
  });

  it("shows all of a group in work that nothing was ticked in", () => {
    const fresh = [stage("c", false), stage("d", false)];
    expect(stageGroupLook(fresh, "c", new Set())).toMatchObject({ kind: "all", shown: ["c", "d"] });
  });

  it("leaves what was ticked since the panel opened where it is, the next group opening under it", () => {
    // "c" ticked just now: still there, checked; "d" next.
    const now = [stage("a", true), stage("b", true), stage("c", true), stage("d", false)];
    expect(stageGroupLook(now, "d", before)).toMatchObject({ kind: "rest", shown: ["c", "d"] });
    // The last one ticked too: the group stays open though the work moved on.
    const whole = now.map((one) => ({ ...one, done: true }));
    expect(stageGroupLook(whole, "z", before)).toEqual({
      kind: "rest",
      working: false,
      shown: ["c", "d"],
    });
  });

  it("shows a stage unticked again, though it was ticked when the panel opened", () => {
    const undone = [stage("a", false), stage("b", true), stage("c", false), stage("d", false)];
    expect(stageGroupLook(undone, "a", before).shown).toEqual(["a", "c", "d"]);
  });

  it("follows the viewer's own tap: all of it, then folded back to where it rests", () => {
    expect(stageGroupLook(stages, "c", before, true)).toMatchObject({
      kind: "all",
      shown: ["a", "b", "c", "d"],
    });
    expect(stageGroupLook(stages, "c", before, false).kind).toBe("rest");
    const fresh = [stage("c", false), stage("d", false)];
    expect(stageGroupLook(fresh, "c", new Set(), false).kind).toBe("closed");
    expect(stageGroupLook([stage("a", true)], "c", before, true).kind).toBe("all");
    expect(stageGroupLook([stage("a", true)], "c", before, false).kind).toBe("closed");
  });
});

describe("ready to be marked done", () => {
  it("is ready only when open and every stage is ticked", () => {
    expect(readyToMarkDone(deliverable("open", [stage("a", true), stage("b", true)]))).toBe(true);
    expect(readyToMarkDone(deliverable("open", [stage("a", true), stage("b", false)]))).toBe(false);
    expect(readyToMarkDone(deliverable("open", []))).toBe(false);
    expect(readyToMarkDone(deliverable("done", [stage("a", true)]))).toBe(false);
  });
});

describe("a long stage list (V3, fixes A, C, D, E)", () => {
  const twelve = (done: number, group: (i: number) => string | null = () => null) =>
    Array.from({ length: 12 }, (_, i) => stage(String.fromCharCode(97 + i), i < done, group(i)));

  it("one continuous bar over every group: done, the next one lighter, the total", () => {
    const item = deliverable(
      "open",
      twelve(5, (i) => (i < 4 ? "Concept" : "Post")),
    );
    expect(itemProgress(item)).toEqual({ done: 5, next: 1, total: 12 });
    expect(itemProgress(deliverable("done", twelve(3)))).toEqual({ done: 12, next: 0, total: 12 });
    expect(itemProgress(deliverable("open", []))).toEqual({ done: 0, next: 0, total: 0 });
  });

  it("suggests groups for a long ungrouped list only, and never for a short or grouped one", () => {
    expect(LONG_STAGE_LIST).toBe(9);
    expect(suggestsGrouping(deliverable("open", twelve(0)))).toBe(true);
    expect(suggestsGrouping(deliverable("open", twelve(0).slice(0, 8)))).toBe(false);
    expect(
      suggestsGrouping(
        deliverable(
          "open",
          twelve(0, (i) => (i < 6 ? null : "Post")),
        ),
      ),
    ).toBe(false);
    expect(suggestsGrouping(deliverable("done", twelve(12)))).toBe(false);
  });

  it("shows the revision-round tip when two or more stages are typed as numbered rounds", () => {
    const named = (names: string[]) =>
      deliverable(
        "open",
        names.map((name, i) => ({ id: String(i), name, done: false, group: null })),
      );
    expect(
      typesNumberedRounds(
        named(["Edit", "Sent for Internal Approval Round 1", "Client approval round 2", "Posted"]),
      ),
    ).toBe(true);
    expect(typesNumberedRounds(named(["Edit", "R1", "R2"]))).toBe(true);
    expect(typesNumberedRounds(named(["Edit", "Revision round 1", "Posted"]))).toBe(false);
    expect(typesNumberedRounds(named(["Around 1", "Ground 2"]))).toBe(false);
  });
});

describe("untickedWords (PP-sheet-2)", () => {
  it("names how many stages are left", () => {
    expect(untickedWords(1)).toBe("1 stage isn't ticked.");
    expect(untickedWords(3)).toBe("3 stages aren't ticked.");
  });
});
