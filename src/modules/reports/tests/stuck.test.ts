import { describe, expect, it } from "vitest";

import { type StageFact, type StageProject } from "../domain/owner-reports";
import {
  ageFoldWords,
  barShare,
  otherWords,
  projectRows,
  projectsFoldWords,
  projectWords,
  quickWords,
  shortDays,
  sortStuck,
  splitSteps,
  stageFoldWords,
  stepsFoldWords,
  stepWords,
  type StuckItem,
  stuckCount,
  stuckHref,
  stuckTone,
  stuckWhere,
  type WaitingStage,
  waitingWords,
} from "../domain/stuck";

const HOUR = 1 / 24;

const fact = (over: Partial<StageFact>): StageFact => ({
  projectId: null,
  projectName: null,
  clientName: null,
  stageKey: "edit",
  stageName: "Edit",
  ticks: 1,
  medianDays: 0,
  longestDays: 0,
  ...over,
});

const item = (over: Partial<StuckItem>): StuckItem => ({
  itemId: "i1",
  cycleId: "c1",
  projectId: "p1",
  clientId: "k1",
  projectName: "Reels",
  clientName: "Client A",
  itemTitle: "Reel 4",
  stageName: "Ideation",
  adminId: "a1",
  adminName: "Admin One",
  waitingDays: 4,
  ...over,
});

describe("stuck now", () => {
  it("is amber from 3 days and red from 5 (owner 2 Dec 2026)", () => {
    expect(stuckTone(3.1)).toBe("amber");
    expect(stuckTone(4.9)).toBe("amber");
    expect(stuckTone(5)).toBe("red");
    expect(stuckTone(9)).toBe("red");
  });

  it("counts the rows, and says 200+ when the read hit its limit", () => {
    expect(stuckCount(3)).toBe("3");
    expect(stuckCount(199)).toBe("199");
    expect(stuckCount(200)).toBe("200+");
  });

  it("words the wait in whole days", () => {
    expect(waitingWords(4.9)).toBe("waiting 4 d");
    expect(waitingWords(9)).toBe("waiting 9 d");
  });

  it("names the stage and who runs the client", () => {
    expect(stuckWhere(item({}), "owner")).toBe("At Ideation · Admin Admin One");
    expect(stuckWhere(item({ adminId: "owner" }), "owner")).toBe("At Ideation · Yours");
    expect(stuckWhere(item({ adminId: null, adminName: null }), "owner")).toBe(
      "At Ideation · No Admin",
    );
  });

  it("opens the deliverable on its project, in its cycle", () => {
    expect(stuckHref(item({}))).toBe("/clients/k1/projects/p1?cycle=c1&item=i1");
    expect(stuckHref(item({ cycleId: null }))).toBe("/clients/k1/projects/p1?item=i1");
  });

  it("sorts oldest first, then by client and deliverable", () => {
    const sorted = sortStuck([
      item({ itemId: "a", waitingDays: 4 }),
      item({ itemId: "b", waitingDays: 9 }),
      item({ itemId: "c", waitingDays: 4, clientName: "Client 0" }),
    ]);
    expect(sorted.map((one) => one.itemId)).toEqual(["b", "c", "a"]);
  });
});

describe("slowest steps", () => {
  it("keeps steps done 3+ times with a median of a day or more, slowest first", () => {
    const split = splitSteps([
      fact({ stageKey: "shoot", ticks: 7, medianDays: 10.4 }),
      fact({ stageKey: "script", ticks: 3, medianDays: 13.7 }),
      fact({ stageKey: "twice", ticks: 2, medianDays: 6 }),
      fact({ stageKey: "final", ticks: 1, medianDays: 14 }),
      fact({ stageKey: "ideas", ticks: 3, medianDays: 0.99 }),
      fact({ stageKey: "post", ticks: 12, medianDays: 0.5 * HOUR }),
    ]);
    expect(split.slowest.map((one) => one.stageKey)).toEqual(["script", "shoot"]);
    expect(split.other.map((one) => one.stageKey)).toEqual(["final", "twice", "ideas"]);
    expect(split.quick.map((one) => one.stageKey)).toEqual(["post"]);
  });

  it("names the folded lines", () => {
    expect(otherWords([fact({ ticks: 1 }), fact({ ticks: 1 })])).toBe(
      "2 slow steps done only once",
    );
    expect(otherWords([fact({ ticks: 1 })])).toBe("1 slow step done only once");
    expect(otherWords([fact({ ticks: 1 }), fact({ ticks: 2 })])).toBe(
      "2 other steps, done less often or quicker",
    );
    expect(quickWords([fact({}), fact({})])).toBe("2 quick steps, ticked together (under an hour)");
    expect(quickWords([fact({})])).toBe("1 quick step, ticked together (under an hour)");
  });

  it("words a step's count and longest", () => {
    expect(stepWords({ ticks: 3, longestDays: 22.43 })).toBe("done 3 times · longest 22.4 d");
  });
});

describe("short days and bars", () => {
  it("shortens days, hours and under an hour", () => {
    expect(shortDays(13.66)).toBe("13.7 d");
    expect(shortDays(1)).toBe("1 d");
    expect(shortDays(5 * HOUR)).toBe("5 h");
    expect(shortDays(0.2 * HOUR)).toBe("< 1 h");
  });

  it("gives a bar its share of the longest, never under 3 or over 100", () => {
    expect(barShare(5, 10)).toBe(50);
    expect(barShare(10, 10)).toBe(100);
    expect(barShare(0, 10)).toBe(3);
    expect(barShare(12, 10)).toBe(100);
    expect(barShare(1, 0)).toBe(3);
  });
});

describe("projects", () => {
  const project = (id: string, client: string, stages: StageFact[]): StageProject => ({
    projectId: id,
    projectName: `Project ${id}`,
    clientName: client,
    stages,
  });

  it("gives one row per project with its slowest stage, the slowest project first", () => {
    const rows = projectRows([
      project("a", "Client B", [fact({ stageKey: "x", medianDays: 0.1 * HOUR })]),
      project("b", "Client A", [
        fact({ stageKey: "edit", stageName: "Edit", medianDays: 2 }),
        fact({ stageKey: "ideation", stageName: "Ideation", medianDays: 15.1 }),
      ]),
      project("c", "Client C", []),
    ]);
    expect(rows.map((row) => row.project.projectId)).toEqual(["b", "a"]);
    expect(projectWords(rows[0]!)).toBe("slowest: Ideation");
    expect(projectWords(rows[1]!)).toBe("every stage under an hour");
  });
});

describe("the page's four other cards, a line each", () => {
  const stage = (stageName: string, buckets: WaitingStage["buckets"]): WaitingStage => ({
    stageName,
    buckets,
    open: buckets.reduce((sum, count) => sum + count, 0),
  });

  it("says the ages that hold something, and the fullest stage", () => {
    const stages = [stage("Shoot", [5, 0, 0, 0, 3]), stage("Design", [1, 0, 2, 0, 1])];
    // Three ages would take a phone two lines: then what is stuck, and what is not.
    expect(ageFoldWords(stages)).toBe("8 up to 3 days · 4 over 3 days");
    expect(ageFoldWords([stage("Shoot", [5, 0, 0, 0, 3])])).toBe("5 under a day · 3 for 5+ days");
    expect(ageFoldWords([stage("Shoot", [5, 1, 2, 0, 0])])).toBe("8 up to 3 days");
    expect(stageFoldWords(stages)).toBe("most at Shoot, 8");
    expect(ageFoldWords([])).toBe("none");
    expect(stageFoldWords([])).toBe("none");
  });

  it("says the slowest step, and the project whose stage is slowest", () => {
    const slow = fact({ stageName: "Design", medianDays: 22.3 });
    const none = { slowest: [], other: [], quick: [] };
    expect(stepsFoldWords({ ...none, slowest: [slow, fact({ medianDays: 2 })] })).toBe(
      "Design, 22.3 d",
    );
    const project = { projectId: "p", projectName: "Café posts", clientName: "Coral Lane Café" };
    expect(
      projectsFoldWords([
        { project: { ...project, stages: [slow] } as StageProject, slowest: slow },
      ]),
    ).toBe("Coral Lane Café · Café posts, 22.3 d");
    expect(stepsFoldWords(none)).toBe("none");
    // Steps were done, none of them slow three times: "none" alone would say nothing was done.
    expect(stepsFoldWords({ ...none, other: [slow] })).toBe("none slow 3 or more times");
    expect(projectsFoldWords([])).toBe("none");
  });
});
