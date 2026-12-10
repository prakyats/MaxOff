import { describe, expect, it } from "vitest";

import {
  ageBuckets,
  stageStuck,
  type StuckItem,
  stuckByAdmin,
  tomorrowWords,
  type WaitingStage,
} from "../domain/stuck";

const stage = (stageName: string, buckets: WaitingStage["buckets"]): WaitingStage => ({
  stageName,
  open: buckets.reduce((sum, count) => sum + count, 0),
  buckets,
});

const item = (over: Partial<StuckItem>): StuckItem => ({
  itemId: "i",
  cycleId: null,
  projectId: "p",
  clientId: "c",
  projectName: "Project",
  clientName: "Client",
  itemTitle: "Reel",
  stageName: "Edit",
  adminId: "lata",
  adminName: "Lata",
  waitingDays: 4,
  ...over,
});

describe("Where work is stuck v3.10: Waiting by age and Open work by stage", () => {
  const stages = [stage("Edit", [3, 2, 2, 1, 1]), stage("Script", [2, 1, 1, 1, 0])];

  it("the five buckets add up over every stage, and to the open count", () => {
    const { buckets, open } = ageBuckets(stages);
    expect(buckets).toEqual([5, 3, 3, 2, 1]);
    expect(open).toBe(14);
    expect(buckets.reduce((sum, count) => sum + count, 0)).toBe(open);
  });

  it("stuck is the two buckets over 3 days: their sum is Stuck now's count", () => {
    expect(stages.map(stageStuck)).toEqual([2, 1]);
    const { buckets } = ageBuckets(stages);
    expect(buckets[3] + buckets[4]).toBe(3);
  });

  it("tomorrow: the 2–3 day bucket, or a quiet line", () => {
    expect(tomorrowWords([5, 3, 3, 2, 1])).toEqual({
      text: "3 reach 3 days tomorrow if nothing moves (the 2–3 days bucket).",
      quiet: false,
    });
    expect(tomorrowWords([0, 0, 1, 0, 0]).text).toBe(
      "1 reaches 3 days tomorrow if nothing moves (the 2–3 days bucket).",
    );
    expect(tomorrowWords([4, 0, 0, 0, 0])).toEqual({
      text: "None reach 3 days tomorrow.",
      quiet: true,
    });
    expect(ageBuckets([])).toEqual({ buckets: [0, 0, 0, 0, 0], open: 0 });
  });

  it("Stuck now by Admin: the most first, Yours for the viewer's and no Admin's, each to its card", () => {
    const groups = stuckByAdmin(
      [
        item({ itemId: "1" }),
        item({ itemId: "2" }),
        item({ itemId: "3", adminId: "owner", adminName: "Owner" }),
        item({ itemId: "4", adminId: null, adminName: null }),
        item({ itemId: "5", adminId: "kiran", adminName: "Kiran" }),
        item({ itemId: "6" }),
      ],
      "owner",
    );
    expect(groups.map((group) => `${group.label} ${group.count}`)).toEqual([
      "Lata 3",
      "Yours 2",
      "Kiran 1",
    ]);
    expect(groups[0]?.href).toBe("/reports/client-work?period=month&view=admin#admin-lata");
    expect(groups[1]?.href).toBe("/reports/client-work?period=month&view=admin#admin-unassigned");
    expect(groups.reduce((sum, group) => sum + group.count, 0)).toBe(6);
  });

  it("every active Admin is named, with 0 when clear, and Yours always (advisor, 7 Dec 2026)", () => {
    const groups = stuckByAdmin([item({ itemId: "1" })], "owner", [
      { id: "lata", name: "Lata" },
      { id: "kiran", name: "Kiran" },
      { id: "owner", name: "Owner" },
    ]);
    expect(groups.map((group) => `${group.label} ${group.count}`)).toEqual([
      "Lata 1",
      "Kiran 0",
      "Yours 0",
    ]);
    expect(groups[1]?.href).toBe("/reports/client-work?period=month&view=admin#admin-kiran");
  });
});
