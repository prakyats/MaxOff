import { describe, expect, it } from "vitest";

import {
  carriedFromLabel,
  currentCycle,
  dueThisWeek,
  groupByAdmin,
  isOverdue,
  matchesFilter,
  parseItemFilter,
  plannedLine,
  progressLine,
  progressOf,
  stageChoices,
  weekEnd,
} from "../domain/items";
import { describeProjectActivity } from "../domain/activity";
import { cycleProgressWords, onTime, onTimeWords, sitLongest, sitWords } from "../domain/kpis";
import {
  cycleLabel,
  itemListCopy,
  itemListPeriods,
  nextStartable,
  periodNext,
  periodStart,
} from "../domain/periods";
import {
  clientDueOf,
  clientProgressLine,
  clientWorkLine,
  dueByClient,
  projectAlert,
  projectFact,
  progressByClient,
  projectSummaries,
  readyToComplete,
  type ProjectSummary,
} from "../domain/projects";
import { movedNames, nameRows } from "../domain/positions";
import { activityPageSchema, createProjectSchema, updateBlueprintSchema } from "../domain/schemas";
import type { Item, ItemStage, ItemState, Project } from "../domain/types";
import { itemRowView, itemView, rowAction } from "../domain/views";

const TODAY = "2026-10-08"; // a Thursday

function item(over: Partial<Item> = {}): Item {
  return {
    id: "i1",
    projectId: "p1",
    cycleId: "c1",
    title: "Reel 1",
    position: "a0",
    plannedDate: null,
    notes: null,
    customFields: {},
    state: "open",
    doneAt: null,
    doneBy: null,
    approvedAt: null,
    approvedBy: null,
    cancelledReason: null,
    cancelledAt: null,
    cancelledBy: null,
    closeKind: null,
    carryDecision: null,
    carriedFromItemId: null,
    originCycleId: "c1",
    createdAt: "2026-10-01T00:00:00Z",
    ...over,
  };
}

describe("overdue and due this week (decision 10, 19)", () => {
  it("is overdue only while open with a planned date before today", () => {
    expect(isOverdue({ state: "open", plannedDate: "2026-10-07" }, TODAY)).toBe(true);
    expect(isOverdue({ state: "open", plannedDate: TODAY }, TODAY)).toBe(false);
    expect(isOverdue({ state: "done", plannedDate: "2026-10-01" }, TODAY)).toBe(false);
    expect(isOverdue({ state: "open", plannedDate: null }, TODAY)).toBe(false);
  });

  it("ends the week on Sunday", () => {
    expect(weekEnd(TODAY)).toBe("2026-10-11");
    expect(weekEnd("2026-10-11")).toBe("2026-10-11");
    expect(weekEnd("2026-10-12")).toBe("2026-10-18");
  });

  it("lists open items overdue or due by Sunday, oldest first", () => {
    const rows = dueThisWeek(
      [
        item({ id: "a", title: "Late", plannedDate: "2026-10-01" }),
        item({ id: "b", title: "Sunday", plannedDate: "2026-10-11" }),
        item({ id: "c", title: "Next week", plannedDate: "2026-10-12" }),
        item({ id: "d", title: "No date" }),
        item({ id: "e", title: "Done", plannedDate: "2026-10-09", state: "done" }),
      ],
      TODAY,
    );
    expect(rows.map((row) => row.id)).toEqual(["a", "b"]);
  });

  it("words the planned date", () => {
    expect(plannedLine({ state: "open", plannedDate: "2026-10-06" }, TODAY)).toEqual({
      text: "Planned 6 Oct · 2 days late",
      overdue: true,
      date: "Planned 6 Oct",
      late: "2 days late",
    });
    expect(plannedLine({ state: "open", plannedDate: "2026-10-07" }, TODAY)?.text).toBe(
      "Planned 7 Oct · 1 day late",
    );
    // A done deliverable is never late.
    expect(plannedLine({ state: "approved", plannedDate: "2026-10-06" }, TODAY)).toEqual({
      text: "Planned 6 Oct",
      overdue: false,
      date: "Planned 6 Oct",
      late: null,
    });
    expect(plannedLine({ state: "open", plannedDate: TODAY }, TODAY)?.text).toBe("Planned today");
    expect(plannedLine({ state: "open", plannedDate: "2026-10-10" }, TODAY)?.text).toBe(
      "Planned 10 Oct",
    );
    expect(plannedLine({ state: "open", plannedDate: null }, TODAY)).toBeNull();
  });
});

describe("the progress line (decision 18, amendment D3)", () => {
  const states = (list: ItemState[]) => list.map((state) => ({ state }));

  it("counts done (approved in the same step) out of the items not closed and not carried out", () => {
    const progress = progressOf(
      states(["open", "done", "approved", "approved", "cancelled", "carried"]),
    );
    expect(progress).toEqual({ total: 4, done: 3, closed: 1 });
    expect(progressLine(progress)).toBe("3/4 done · 1 closed");
  });

  it("reads 'No deliverables in this cycle.' when empty", () => {
    expect(progressLine(progressOf([]))).toBe("No deliverables in this cycle.");
    expect(progressLine(progressOf(states(["open"])))).toBe("0/1 done");
  });
});

describe("carried from (decision 12, 26)", () => {
  it("drops the year when it is the cycle's", () => {
    expect(carriedFromLabel("September 2026", "October 2026")).toBe("Carried from September");
    expect(carriedFromLabel("December 2025", "January 2026")).toBe("Carried from December 2025");
    expect(carriedFromLabel("28 Sep–4 Oct 2026", "5–11 Oct 2026")).toBe(
      "Carried from 28 Sep–4 Oct",
    );
    expect(carriedFromLabel(null, "October 2026")).toBe("Carried forward");
  });
});

describe("cycles", () => {
  it("opens on the running cycle, else the latest begun", () => {
    const cycles = [
      { id: "s", periodStart: "2026-09-01", periodEnd: "2026-09-30" },
      { id: "o", periodStart: "2026-10-01", periodEnd: "2026-10-31" },
      { id: "n", periodStart: "2026-11-01", periodEnd: "2026-11-30" },
    ];
    expect(currentCycle(cycles, TODAY)?.id).toBe("o");
    expect(currentCycle([cycles[0]!, cycles[2]!], TODAY)?.id).toBe("s");
    expect(currentCycle([{ id: "x", periodStart: null, periodEnd: null }], TODAY)?.id).toBe("x");
    expect(currentCycle([], TODAY)).toBeNull();
  });

  it("computes periods and labels as the database does", () => {
    expect(periodStart("weekly", TODAY)).toBe("2026-10-05");
    expect(periodStart("weekly", "2026-10-11")).toBe("2026-10-05");
    expect(periodStart("monthly", TODAY)).toBe("2026-10-01");
    expect(periodNext("monthly", "2026-12-01")).toBe("2027-01-01");
    expect(cycleLabel("monthly", "2026-11-01")).toBe("November 2026");
    expect(cycleLabel("weekly", "2026-10-05")).toBe("5–11 Oct 2026");
    expect(cycleLabel("weekly", "2026-09-28")).toBe("28 Sep–4 Oct 2026");
    expect(cycleLabel("weekly", "2026-12-28")).toBe("28 Dec 2026–3 Jan 2027");
  });

  it("offers the next period at most 7 days ahead, once (decision 3)", () => {
    expect(nextStartable("weekly", TODAY, [])).toEqual({
      start: "2026-10-12",
      label: "12–18 Oct 2026",
    });
    expect(nextStartable("weekly", TODAY, ["2026-10-12"])).toBeNull();
    expect(nextStartable("monthly", TODAY, [])).toBeNull();
    expect(nextStartable("monthly", "2026-10-25", [])).toEqual({
      start: "2026-11-01",
      label: "November 2026",
    });
    expect(nextStartable("one_time", TODAY, [])).toBeNull();
  });
});

describe("the Item list's words (amendment D4)", () => {
  const cycle = (periodStart: string, periodEnd: string, label: string, itemListCopied = true) => ({
    periodStart,
    periodEnd,
    label,
    itemListCopied,
  });
  const october = cycle("2026-10-01", "2026-10-31", "October 2026");
  const november = cycle("2026-11-01", "2026-11-30", "November 2026");

  it("names the running cycle and the period a new line starts from", () => {
    const periods = itemListPeriods("monthly", TODAY, [october], true);
    expect(periods).toEqual({
      unit: "month",
      from: "November 2026",
      running: "October 2026",
      fromIsNext: true,
    });
    const words = itemListCopy(periods!);
    expect(words.description).toBe(
      "Every month starts with these, from November 2026. To add something to October 2026, use Add deliverable on the project page.",
    );
    expect(words.added("Reel 4")).toBe("Reel 4 added from November 2026");
    expect(words.removeDescription).toBe(
      "November 2026 starts without it. October 2026's deliverables don't change.",
    );
  });

  it("starts from the period after one begun early with ⋯ Start", () => {
    expect(itemListPeriods("monthly", "2026-10-28", [october, november], true)?.from).toBe(
      "December 2026",
    );
  });

  it("names this period while its cycle is still to be built from the list (WORKFLOWS §5.4 item 9)", () => {
    // A Draft or Paused client's project (its first Active night builds this period), or a project
    // reopened (the night after): no cycle holds today yet.
    for (const canAddNow of [true, false]) {
      const periods = itemListPeriods("monthly", TODAY, [], canAddNow);
      expect(periods).toEqual({
        unit: "month",
        from: "October 2026",
        running: null,
        fromIsNext: false,
      });
      expect(itemListCopy(periods!).description).toBe("Every month starts with these.");
      expect(itemListCopy(periods!).added("Reel 4")).toBe("Reel 4 added from October 2026");
      expect(itemListCopy(periods!).removeDescription).toBe("October 2026 starts without it.");
    }
    // An earlier period's cycle does not count: only this period onwards is built from the list.
    const september = cycle("2026-09-01", "2026-09-30", "September 2026");
    expect(itemListPeriods("monthly", TODAY, [september], true)?.from).toBe("October 2026");
  });

  it("names this period when a carry made its cycle without the list (Q4 (a))", () => {
    const carried = cycle("2026-10-01", "2026-10-31", "October 2026", false);
    const periods = itemListPeriods("monthly", TODAY, [carried], true);
    expect(periods).toEqual({
      unit: "month",
      from: "October 2026",
      running: null,
      fromIsNext: false,
    });
    expect(itemListCopy(periods!).removeDescription).toBe("October 2026 starts without it.");
    // A next period begun by a carry is likewise still to take the list.
    const carriedNext = cycle("2026-11-01", "2026-11-30", "November 2026", false);
    expect(itemListPeriods("monthly", "2026-10-28", [october, carriedNext], true)?.from).toBe(
      "November 2026",
    );
  });

  it("says only what every period starts with when the running cycle cannot take items", () => {
    // An Inactive client or a closed project: October has its list, nothing can be added to it.
    const periods = itemListPeriods("monthly", TODAY, [october], false);
    expect(periods?.running).toBeNull();
    expect(itemListCopy(periods!).description).toBe("Every month starts with these.");
    expect(itemListCopy(periods!).removeDescription).toBe("November 2026 starts without it.");
  });

  it("names a running cycle without a label by its own period, not today's", () => {
    const unlabelled = { ...cycle("2026-10-05", "2026-10-11", ""), label: null };
    expect(itemListPeriods("weekly", TODAY, [unlabelled], true)?.running).toBe("5–11 Oct 2026");
  });

  it("speaks of weeks on a weekly project, and has no item list on a one-time one", () => {
    const week = cycle("2026-10-05", "2026-10-11", "5–11 Oct 2026");
    const periods = itemListPeriods("weekly", TODAY, [week], true);
    expect(periods).toEqual({
      unit: "week",
      from: "12–18 Oct 2026",
      running: "5–11 Oct 2026",
      fromIsNext: true,
    });
    expect(itemListCopy(periods!).description).toBe(
      "Every week starts with these, from 12–18 Oct 2026. To add something to 5–11 Oct 2026, use Add deliverable on the project page.",
    );
    expect(itemListPeriods("weekly", TODAY, [], true)?.from).toBe("5–11 Oct 2026");
    expect(itemListPeriods("one_time", TODAY, [], true)).toBeNull();
  });
});

describe("the cross-client list", () => {
  it("reads its filter from the address, overdue for E1's link", () => {
    expect(parseItemFilter("overdue")).toBe("overdue");
    expect(parseItemFilter(undefined)).toBe("live");
    expect(parseItemFilter("bogus")).toBe("live");
    // The filters of before amendment D3 read as the open list.
    expect(parseItemFilter("done")).toBe("live");
    expect(matchesFilter({ state: "open", plannedDate: null }, "live", TODAY)).toBe(true);
    expect(matchesFilter({ state: "done", plannedDate: null }, "live", TODAY)).toBe(true);
    expect(matchesFilter({ state: "approved", plannedDate: null }, "live", TODAY)).toBe(false);
    expect(matchesFilter({ state: "open", plannedDate: "2026-10-01" }, "overdue", TODAY)).toBe(
      true,
    );
  });

  it("groups the Owner's view by Admin, his own clients last (amendment C E1)", () => {
    const groups = groupByAdmin(
      [{ adminId: null }, { adminId: "r" }, { adminId: "a" }, { adminId: "r" }],
      { r: "Ravi", a: "Asha" },
    );
    expect(groups.map((group) => [group.name, group.rows.length])).toEqual([
      ["Asha", 1],
      ["Ravi", 2],
      ["Yours", 1],
    ]);
  });

  it("puts the clients the Owner runs into the same Yours group, never a group of his (v3.0.1)", () => {
    const groups = groupByAdmin(
      [{ adminId: null }, { adminId: "o" }, { adminId: "r" }],
      { r: "Ravi", o: "Prishit" },
      "o",
    );
    expect(groups.map((group) => [group.adminId, group.name, group.rows.length])).toEqual([
      ["r", "Ravi", 1],
      [null, "Yours", 2],
    ]);
  });
});

describe("a client's projects, on its Work", () => {
  const project = (over: Partial<Project>): Project => ({
    id: "p",
    clientId: "c",
    name: "Monthly reels",
    description: null,
    recurrence: "monthly",
    state: "in_progress",
    deliveryDate: null,
    customFields: {},
    templateId: null,
    createdBy: "m",
    createdAt: "2026-10-01T00:00:00Z",
    cancelledAt: null,
    cancelledReason: null,
    heldAt: null,
    heldBy: null,
    holdReason: null,
    ...over,
  });

  it("says how each project repeats and when it is due, working ones first", () => {
    const summaries = projectSummaries(
      [
        project({
          id: "done",
          name: "Brand film",
          recurrence: "one_time",
          state: "completed",
          deliveryDate: "2026-10-20",
        }),
        project({ id: "p" }),
        project({ id: "q", name: "Weekly reels", recurrence: "weekly" }),
      ],
      [
        {
          id: "c1",
          projectId: "p",
          clientId: "client",
          label: "October 2026",
          states: ["done", "open"],
        },
      ],
    );
    expect(
      summaries.map((summary) => [summary.id, summary.repeats, summary.delivery, summary.finished]),
    ).toEqual([
      ["p", "Monthly", null, false],
      ["q", "Weekly", null, false],
      ["done", "One-time", "20 Oct", true],
    ]);
    // Without the items' stages there is nothing to count, so no bar.
    expect(summaries.every((summary) => summary.meter === null)).toBe(true);
  });

  it("reads On hold only for a working project with a hold (X1; X5+ M6)", () => {
    const at = "2026-10-05T10:00:00Z";
    const held = (id: string, over: Partial<Project>) =>
      project({ id, name: id, heldAt: at, heldBy: "m1", holdReason: "Client away", ...over });
    const summaries = projectSummaries(
      [
        held("held open", { state: "open" }),
        held("held in progress", { state: "in_progress" }),
        // A finished project never reads On hold, even with a hold left on its row.
        held("held completed", { state: "completed" }),
        held("held cancelled", { state: "cancelled" }),
        project({ id: "working", name: "working", state: "in_progress" }),
      ],
      [],
    );
    expect(Object.fromEntries(summaries.map((summary) => [summary.id, summary.held]))).toEqual({
      "held open": true,
      "held in progress": true,
      "held completed": false,
      "held cancelled": false,
      working: false,
    });
  });

  it("gives each project one fact: the date for the Owner, how it repeats too for an Admin", () => {
    const meter = { units: 2 } as NonNullable<ProjectSummary["meter"]>;
    const summary = (over: Partial<ProjectSummary>): ProjectSummary => ({
      id: "p",
      name: "Monthly reels",
      state: "in_progress",
      stateLabel: "In progress",
      repeats: "Monthly",
      delivery: null,
      meter,
      finished: false,
      readyToComplete: false,
      held: false,
      ...over,
    });
    expect(projectFact(summary({}), false)).toBeUndefined();
    expect(projectFact(summary({}), true)).toBe("Monthly");
    const film = summary({ repeats: "One-time", delivery: "3 Jan" });
    expect(projectFact(film, false)).toBe("3 Jan");
    expect(projectFact(film, true)).toBe("One-time · 3 Jan");
    // Nothing in this month, or every one of it closed: said, or the row would look finished.
    expect(projectFact(summary({ meter: null }), false)).toBe("Nothing planned");
    expect(projectFact(summary({ meter: null }), true)).toBe("Monthly · Nothing planned");
    // What is still open from another month is said, or the project would look empty (19 Dec 2026).
    expect(projectFact(summary({ meter: null }), false, 2)).toBe(
      "Nothing planned · 2 open from another month",
    );
    expect(projectFact(summary({}), false, 2)).toBeUndefined();
    // On hold and ready to complete are said with a dot instead; a finished one is its state.
    const held = summary({ meter: null, held: true });
    expect(projectFact(held, true)).toBe("Monthly");
    expect(projectAlert(held)).toEqual({ label: "On hold", tone: "attention" });
    expect(projectAlert(summary({ readyToComplete: true }))?.label).toBe("Ready to complete");
    expect(projectAlert(summary({}))).toBeNull();
    expect(projectFact(summary({ finished: true, stateLabel: "Completed" }), true)).toBe(
      "Completed",
    );
  });

  it("adds up each client's current cycles (Today's My clients)", () => {
    const sums = progressByClient([
      {
        id: "c1",
        projectId: "p",
        clientId: "k",
        label: null,
        states: ["done", "open", "cancelled"],
      },
      { id: "c2", projectId: "q", clientId: "k", label: null, states: ["approved", "carried"] },
      { id: "c3", projectId: "r", clientId: "m", label: null, states: [] },
    ]);
    expect(sums.get("k")).toEqual({ total: 3, done: 2, closed: 1 });
    expect(sums.get("m")).toEqual({ total: 0, done: 0, closed: 0 });
    // The words, and none for a client with nothing now.
    expect(clientProgressLine(sums.get("k"))).toBe("Deliverables 2/3 done");
    expect(clientProgressLine(sums.get("m"))).toBeNull();
    expect(clientProgressLine(undefined)).toBeNull();
  });

  it("says what is open and done on a client's work (the Clients list), never money", () => {
    // One item is open (done, open and approved count; the cancelled one is closed): "1 open",
    // where total − done − closed said 0 (the Owner's audit, 19 Dec 2026).
    expect(clientWorkLine({ total: 3, done: 2, closed: 1 })).toBe("1 open · 2 of 3 done");
    // total already leaves out the cancelled one: 12 − 9 = 3 open, never 2 (the Owner's audit).
    expect(clientWorkLine({ total: 12, done: 9, closed: 1 })).toBe("3 open · 9 of 12 done");
    // v4.7.2: open counts every cycle's open work (earlier periods too), done/total this cycle's.
    expect(clientWorkLine({ total: 12, done: 9, closed: 1, openItems: 5 })).toBe(
      "5 open · 9 of 12 done",
    );
    expect(clientWorkLine({ total: 0, done: 0, closed: 0, openItems: 2 })).toBe("2 open");
    expect(clientWorkLine({ total: 0, done: 0, closed: 1, openItems: 0 })).toBeNull();
    expect(clientWorkLine({ total: 0, done: 0, closed: 0 })).toBeNull();
    expect(clientWorkLine(undefined)).toBeNull();
  });
});

function stage(over: Partial<ItemStage> = {}): ItemStage {
  return {
    id: "s1",
    itemId: "i1",
    projectId: "p1",
    name: "Script",
    position: "a0",
    groupLabel: null,
    groupPosition: null,
    archived: false,
    doneAt: null,
    doneBy: null,
    ...over,
  };
}

describe("an item's view (Q5 (b), decisions 7, 12, amendment D)", () => {
  const context = {
    today: TODAY,
    names: { r: "Ravi", o: "Prishit" },
    ownerId: "o",
    stages: [
      stage({ id: "s2", name: "Edit", position: "a1" }),
      stage({ doneAt: "2026-10-02T00:00:00Z", doneBy: "r" }),
      stage({ id: "sx", name: "Old", position: "a2", archived: true }),
      stage({ id: "so", itemId: "other", name: "Other's" }),
    ],
    reviews: [
      {
        itemId: "i1",
        decision: "rejected" as const,
        reason: "Wrong logo",
        reviewerId: "o",
        at: "2026-10-03T00:00:00Z",
      },
    ],
    cycleLabels: { old: "September 2026" },
    cycleLabel: "October 2026",
    recurrence: "monthly" as const,
  };

  it("shows a send-back, its own active stages in order with ticks, a carried-in mark", () => {
    const view = itemView(
      item({ carriedFromItemId: "x", originCycleId: "old", plannedDate: "2026-10-01" }),
      context,
    );
    expect(view.sentBack).toEqual({
      verb: "Sent back",
      by: "Prishit",
      reason: "Wrong logo",
      on: "3 Oct",
      text: "Sent back by Prishit, 3 Oct: Wrong logo",
    });
    // The next stage to tick: the first unticked one (6b.11 (3)).
    expect(view.nextStageId).toBe("s2");
    expect(view.stages).toEqual([
      {
        id: "s1",
        name: "Script",
        position: "a0",
        groupLabel: null,
        groupPosition: null,
        done: true,
      },
      {
        id: "s2",
        name: "Edit",
        position: "a1",
        groupLabel: null,
        groupPosition: null,
        done: false,
      },
    ]);
    expect(view.carriedFrom).toBe("Carried from September");
    expect(view.planned?.overdue).toBe(true);
    expect(view.rules).toMatchObject({ ticks: true, markDone: true, reopen: false, editAll: true });
  });

  it("offers one quick action: the next stage, Mark done once none is left, nothing when closed", () => {
    expect(rowAction(itemView(item(), context))).toMatchObject({ id: "s2", name: "Edit" });
    const ticked = itemView(item(), context);
    expect(
      rowAction({ ...ticked, stages: ticked.stages.map((stage) => ({ ...stage, done: true })) }),
    ).toBe("done");
    expect(rowAction({ ...ticked, stages: [] })).toBe("done");
    expect(rowAction({ ...ticked, rules: { ...ticked.rules, ticks: false } })).toBeNull();
    // Of a project on hold: nothing to tap, with stages left, every one ticked or none at all.
    const held = itemView(item(), { ...context, held: true });
    const allTicked = held.stages.map((stage) => ({ ...stage, done: true }));
    for (const stages of [held.stages, allTicked, []]) {
      expect(rowAction({ ...held, stages })).toBeNull();
    }
  });

  it("reads an Admin's reopen as Reopened", () => {
    const view = itemView(item(), {
      ...context,
      reviews: [{ ...context.reviews[0]!, reviewerId: "r", reason: "Not finished" }],
    });
    expect(view.sentBack?.text).toBe("Reopened by Ravi, 3 Oct: Not finished");
  });

  it("locks a done item to its title and notes; it is reopened, never ticked (D3)", () => {
    const view = itemView(
      item({
        state: "approved",
        doneAt: "2026-10-04T04:00:00Z",
        doneBy: "r",
        approvedAt: "2026-10-04T04:00:00Z",
        approvedBy: "r",
      }),
      context,
    );
    expect(view.rules).toEqual({
      ticks: false,
      markDone: false,
      reopen: true,
      cancel: false,
      editAll: false,
    });
    expect(view.stateLabel).toBe("Done");
    expect(view.sentBack).toBeNull();
    expect(view.history).toEqual(["Done by Ravi, 4 Oct"]);
  });

  it("keeps an approval made apart before amendment D3 in the history", () => {
    const view = itemView(
      item({
        state: "approved",
        doneAt: "2026-10-04T04:00:00Z",
        doneBy: "r",
        approvedAt: "2026-10-05T04:00:00Z",
        approvedBy: "o",
      }),
      context,
    );
    expect(view.history).toEqual(["Done by Ravi, 4 Oct", "Approved by Prishit, 5 Oct"]);
  });
});

describe("Tick ‹stage› on N and the line stages (amendment D2)", () => {
  it("offers the names the chosen items carry, each with the unticked stages of that name", () => {
    const choices = stageChoices([
      {
        stages: [
          { id: "a1", name: "Script", done: true },
          { id: "a2", name: "Edit", done: false },
        ],
      },
      { stages: [{ id: "b1", name: "edit", done: false }] },
      { stages: [] },
    ]);
    expect(choices.map(({ name, stageIds }) => ({ name, stageIds }))).toEqual([
      { name: "Edit", stageIds: ["a2", "b1"] },
    ]);
  });

  it("edits a line's names as rows: keys ascend, a move reorders", () => {
    const rows = nameRows(["Script", "Shoot", "Edit"]);
    expect(rows.map((row) => row.id)).toEqual(["0", "1", "2"]);
    expect(rows[0]!.position < rows[1]!.position && rows[1]!.position < rows[2]!.position).toBe(
      true,
    );
    expect(movedNames(rows, "2", "0")).toEqual(["Edit", "Script", "Shoot"]);
  });
});

describe("the item KPIs (7.4, PRODUCT §4.13)", () => {
  it("On time: approved on or before the planned date, of the items planned in the period", () => {
    const period = { from: "2026-10-01", to: "2026-10-31" };
    const result = onTime(
      [
        { plannedDate: "2026-10-05", state: "approved", approvedAt: "2026-10-05T12:00:00Z" },
        { plannedDate: "2026-10-05", state: "approved", approvedAt: "2026-10-06T12:00:00Z" },
        { plannedDate: "2026-10-10", state: "open", approvedAt: null },
        { plannedDate: "2026-10-10", state: "cancelled", approvedAt: null },
        { plannedDate: "2026-09-30", state: "approved", approvedAt: "2026-09-29T12:00:00Z" },
        { plannedDate: null, state: "approved", approvedAt: "2026-10-02T12:00:00Z" },
      ],
      period,
    );
    expect(result).toEqual({ onTime: 1, planned: 3 });
    expect(onTimeWords(result)).toBe("1 of 3 on time (33%)");
    expect(onTimeWords({ onTime: 0, planned: 0 })).toBe("Nothing planned");
  });

  it("Cycle progress in words", () => {
    expect(cycleProgressWords({ total: 12, done: 9 })).toBe("9 of 12 done");
    expect(cycleProgressWords({ total: 0, done: 0 })).toBe("No current deliverables");
  });

  it("where items sit longest: by each item's first unticked stage, the longest wait first", () => {
    const own = (itemId: string, ticked: string | null) => [
      stage({ id: `${itemId}1`, itemId, name: "Script", position: "a0", doneAt: ticked }),
      stage({ id: `${itemId}2`, itemId, name: "Edit", position: "a1" }),
      stage({ id: `${itemId}x`, itemId, name: "Old", position: "a2", archived: true }),
    ];
    const now = new Date("2026-10-08T06:30:00Z");
    const rows = sitLongest({
      items: [
        {
          id: "a",
          cycleId: "c",
          state: "open",
          createdAt: "2026-09-30T18:30:00Z",
          carriedFromItemId: null,
        },
        {
          id: "b",
          cycleId: "c",
          state: "open",
          createdAt: "2026-09-30T18:30:00Z",
          carriedFromItemId: null,
        },
        {
          id: "c",
          cycleId: "c",
          state: "approved",
          createdAt: "2026-09-30T18:30:00Z",
          carriedFromItemId: null,
        },
        {
          id: "d",
          cycleId: "c",
          state: "open",
          createdAt: "2026-09-30T18:30:00Z",
          carriedFromItemId: null,
        },
      ],
      stages: [...own("a", null), ...own("b", "2026-10-06T06:30:00Z"), ...own("c", null)],
      cycles: [{ id: "c", periodStart: "2026-10-01" }],
      now,
    });
    expect(rows.map((row) => [row.stage, row.count, Math.round(row.medianDays)])).toEqual([
      ["Script", 1, 8],
      ["Edit", 1, 2],
    ]);
    // W6: whole days, never "median 20.2 days".
    expect(sitWords({ stage: "Edit", count: 2, medianDays: 20.2 })).toBe(
      "2 waiting at Edit · median 20 days",
    );
    expect(sitWords({ stage: "Edit", count: 8, medianDays: 3 })).toBe(
      "8 waiting at Edit · median 3 days",
    );
  });

  it("where items sit longest: work added later counts from its own day, carried work from its cycle (24 Dec 2026)", () => {
    const now = new Date("2026-12-23T06:30:00Z");
    const waited = (
      createdAt: string,
      carriedFromItemId: string | null,
      periodStart: string | null,
    ) =>
      sitLongest({
        items: [{ id: "a", cycleId: "c", state: "open", createdAt, carriedFromItemId }],
        stages: [stage({ id: "a1", itemId: "a", name: "Idea", position: "a0" })],
        cycles: [{ id: "c", periodStart }],
        now,
      })[0]!.longestDays;
    // Made with its cycle, or ahead of it: since the cycle began, as before.
    expect(Math.floor(waited("2026-11-30T18:30:00Z", null, "2026-12-01"))).toBe(22);
    expect(Math.floor(waited("2026-11-20T06:30:00Z", null, "2026-12-01"))).toBe(22);
    // Added on the 21st: two days, not 22.
    expect(waited("2026-12-21T06:30:00Z", null, "2026-12-01")).toBe(2);
    // Carried on into this cycle on the 21st: the row is new, the work isn't.
    expect(Math.floor(waited("2026-12-21T06:30:00Z", "old", "2026-12-01"))).toBe(22);
    // A one-time project's cycle has no start.
    expect(waited("2026-12-21T06:30:00Z", null, null)).toBe(2);
  });

  it("where items sit longest: one row per stage name, ignoring case (v3.0, R7)", () => {
    const now = new Date("2026-10-08T06:30:00Z");
    const rows = sitLongest({
      items: [
        {
          id: "a",
          cycleId: "c",
          state: "open",
          createdAt: "2026-10-01T00:00:00Z",
          carriedFromItemId: null,
        },
        {
          id: "b",
          cycleId: "c",
          state: "open",
          createdAt: "2026-10-01T00:00:00Z",
          carriedFromItemId: null,
        },
      ],
      stages: [
        stage({ id: "a1", itemId: "a", name: "Edit", position: "a0" }),
        stage({ id: "b1", itemId: "b", name: "edit", position: "a0" }),
      ],
      cycles: [{ id: "c", periodStart: "2026-10-01" }],
      now,
    });
    expect(rows.map((row) => [row.stage, row.count])).toEqual([["Edit", 2]]);
  });
});

describe("the project's history (7A notes for 7B (a))", () => {
  const context = {
    names: { r: "Ravi" },
    items: { i1: "Reel 1" },
    stages: { s1: "Edit" },
  };
  const entry = (patch: Partial<Parameters<typeof describeProjectActivity>[0]>) => ({
    id: 1,
    actorId: "r",
    entity: "project_items",
    entityId: "i1",
    action: "update",
    old: {},
    new: {},
    meta: {},
    at: "2026-10-08T05:00:00Z",
    ...patch,
  });

  it('says "You" for the reader\'s own changes (v1.8 pull-in item 5)', () => {
    expect(
      describeProjectActivity(entry({ action: "done" }), { ...context, viewerId: "r" })?.actor,
    ).toBe("You");
    expect(
      describeProjectActivity(entry({ action: "done" }), { ...context, viewerId: "x" })?.actor,
    ).toBe("Ravi");
  });

  it("describes the client-work actions", () => {
    expect(describeProjectActivity(entry({ action: "done" }), context)?.text).toBe(
      "marked Reel 1 done",
    );
    expect(
      describeProjectActivity(
        entry({ action: "rejected", meta: { reason: "Wrong logo" } }),
        context,
      ),
    ).toMatchObject({ text: "sent back Reel 1", note: "Wrong logo" });
    expect(
      describeProjectActivity(
        entry({ entity: "project_item_stages", action: "ticked", meta: { stage_id: "s1" } }),
        context,
      )?.text,
    ).toBe("ticked Edit on Reel 1");
    expect(
      describeProjectActivity(
        entry({ entity: "projects", entityId: "p", action: "completed", actorId: null }),
        { ...context, projects: { p: "Monthly reels" } },
      ),
    ).toMatchObject({ actor: "MaxOff", text: "completed the project Monthly reels" });
    expect(
      describeProjectActivity(
        entry({
          entity: "project_cycles",
          entityId: "p",
          action: "generated",
          new: { label: "October 2026" },
        }),
        context,
      )?.text,
    ).toBe("started October 2026");
  });

  it("says amendment D's entries: a send-back, a reopen, an item's own stages, a line's stages", () => {
    expect(
      describeProjectActivity(entry({ action: "sent_back", meta: { reason: "Redo" } }), context),
    ).toMatchObject({ text: "sent back Reel 1", note: "Redo" });
    expect(
      describeProjectActivity(entry({ action: "reopened", meta: { reason: "Late fix" } }), context),
    ).toMatchObject({ text: "reopened Reel 1", note: "Late fix" });
    const own = (patch: Partial<Parameters<typeof describeProjectActivity>[0]>) =>
      describeProjectActivity(entry({ entity: "project_item_stage_list", ...patch }), context)
        ?.text;
    expect(own({ action: "insert", new: { name: "Colour" } })).toBe(
      "added the stage Colour to Reel 1",
    );
    expect(own({ action: "ticked", meta: { name: "Shoot" } })).toBe("ticked Shoot on Reel 1");
    expect(own({ action: "unticked", meta: { name: "Shoot" } })).toBe("unticked Shoot on Reel 1");
    expect(own({ action: "archived", meta: { name: "Shoot" } })).toBe(
      "removed the stage Shoot from Reel 1",
    );
    expect(
      own({ action: "update", meta: { name: "Cut" }, old: { name: "Cut" }, new: { name: "Edit" } }),
    ).toBe("renamed the stage Cut to Edit on Reel 1");
    expect(own({ action: "update", meta: { name: "Edit" }, new: { position: "b" } })).toBe(
      "moved the stage Edit on Reel 1",
    );
    expect(
      describeProjectActivity(
        entry({
          entity: "project_item_blueprints",
          entityId: "p",
          old: { stages: [] },
          new: { stages: ["Shoot", "Post"] },
        }),
        context,
      )?.text,
    ).toBe("set the stages of a deliverables list line: Shoot, Post");
    expect(
      describeProjectActivity(
        entry({
          entity: "project_stages",
          entityId: "p",
          action: "insert",
          new: { name: "Caption" },
        }),
        context,
      )?.text,
    ).toBe("added the default stage Caption");
  });

  it("skips the internal keys, and an entry that changed only those says nothing", () => {
    expect(
      describeProjectActivity(
        entry({ new: { overdue_armed_at: "x", reopened_at: "y", updated_at: "z" } }),
        context,
      ),
    ).toBeNull();
    expect(
      describeProjectActivity(
        entry({ new: { planned_date: "2026-10-10", overdue_armed_at: "x" } }),
        context,
      )?.text,
    ).toBe("planned Reel 1 for 10 Oct");
    expect(
      describeProjectActivity(
        entry({ entity: "projects", entityId: "p", new: { delivery_armed_at: "x" } }),
        context,
      ),
    ).toBeNull();
    expect(
      describeProjectActivity(
        entry({ entity: "project_cycles", entityId: "p", new: { ready_armed_at: "x" } }),
        context,
      ),
    ).toBeNull();
  });
});

describe("the activity panel's page query", () => {
  const project = "00000000-0000-4000-8000-000000000001";

  it("defaults to the newest page of everything, and takes a whole cursor", () => {
    expect(activityPageSchema.parse({ projectId: project, itemId: null })).toEqual({
      projectId: project,
      kind: "all",
      itemId: null,
      beforeAt: null,
      beforeId: null,
    });
    expect(
      activityPageSchema.parse({
        projectId: project,
        kind: "stages",
        beforeAt: "2026-10-09T05:00:00+00:00",
        beforeId: "42",
      }).beforeId,
    ).toBe(42);
  });

  it("refuses an unknown chip and half a cursor", () => {
    expect(activityPageSchema.safeParse({ projectId: project, kind: "tasks" }).success).toBe(false);
    expect(
      activityPageSchema.safeParse({ projectId: project, beforeAt: "2026-10-09T05:00:00Z" })
        .success,
    ).toBe(false);
  });
});

describe("every entry the activity reads return is a line (the 7B rework's review, S7)", () => {
  // The SQL's list (`app.client_work_activity_shown`, migration `client_work_rework_fixes`): each
  // entry `project_activity` and `item_last_changes` may return has a sentence, so a page of 20 is
  // 20 lines and "Last change" is never empty while changes exist. Change both together.
  const SHOWN: readonly (readonly [string, string, Record<string, unknown>])[] = [
    ["projects", "insert", {}],
    ["projects", "started", {}],
    ["projects", "completed", {}],
    ["projects", "cancelled", {}],
    ["projects", "reopened", {}],
    // v1.9 W7 (migration on_hold).
    ["projects", "held", {}],
    ["projects", "resumed", {}],
    ["projects", "update", { delivery_date: "2026-11-01" }],
    ["projects", "update", { name: "Reels" }],
    ["projects", "update", { description: "Five" }],
    ["projects", "update", { custom_fields: {} }],
    ["project_stages", "insert", { name: "Edit" }],
    ["project_stages", "archived", {}],
    ["project_stages", "update", { name: "Grade" }],
    ["project_stages", "update", { position: "a0" }],
    ["project_stages", "update", { group_label: "Phase A" }],
    ["project_stages", "update", { group_position: "b" }],
    ["project_stages", "group_renamed", {}],
    ["project_stages", "group_moved", {}],
    ["project_item_blueprints", "insert", { title: "Reel 3" }],
    ["project_item_blueprints", "archived", {}],
    ["project_item_blueprints", "update", { title: "Reel 4" }],
    ["project_item_blueprints", "update", { position: "a0" }],
    ["project_item_blueprints", "update", { stages: [] }],
    ["project_item_blueprints", "update", { stage_groups: [] }],
    ["project_item_stage_list", "insert", { name: "Edit" }],
    ["project_item_stage_list", "archived", {}],
    ["project_item_stage_list", "ticked", {}],
    ["project_item_stage_list", "unticked", {}],
    ["project_item_stage_list", "update", { name: "Grade" }],
    ["project_item_stage_list", "update", { position: "a0" }],
    ["project_item_stage_list", "update", { group_label: "Phase A" }],
    ["project_item_stage_list", "update", { group_position: "b" }],
    ["project_item_stage_list", "group_renamed", {}],
    ["project_item_stage_list", "group_moved", {}],
    ["project_cycles", "generated", {}],
    ["project_cycles", "insert", {}],
    ["project_cycles", "item_list_added", {}],
    // 6b.16 (d) (migration client_work_bulk_and_rounds).
    ["project_cycles", "extras_kept", {}],
    ["project_cycles", "extras_not_kept", {}],
    ...[
      "insert",
      "done",
      "not_done",
      "approved",
      "rejected",
      "sent_back",
      "reopened",
      "cancelled",
      "closed",
      "carried",
      "carried_in",
      "left_pending",
    ].map((action) => ["project_items", action, {}] as const),
    ["project_items", "update", { title: "Reel 9" }],
    ["project_items", "update", { notes: "x" }],
    ["project_items", "update", { planned_date: "2026-10-10" }],
    ["project_items", "update", { custom_fields: {} }],
    ["project_items", "update", { position: "a0" }],
    ["project_item_stages", "ticked", {}],
    ["project_item_stages", "unticked", {}],
  ];
  const context = { names: {}, items: {}, stages: {} };

  it.each(SHOWN)("%s %s %o has a sentence", (entity, action, changed) => {
    expect(
      describeProjectActivity(
        {
          id: 1,
          actorId: null,
          entity,
          entityId: "x",
          action,
          old: {},
          new: changed,
          meta: {},
          at: "2026-10-09T05:00:00Z",
        },
        context,
      ),
    ).not.toBeNull();
  });
});

describe("stage lists name each stage once (the 7B rework's review, S3)", () => {
  const client = "00000000-0000-4000-8000-000000000001";

  it("refuses a default stage named twice on a new project, under its field", () => {
    const result = createProjectSchema.safeParse({
      clientId: client,
      name: "Reels",
      recurrence: "monthly",
      stages: ["Edit", "Shoot", " edit "],
      items: [],
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ["stages"],
        message: "The stage edit is listed twice: each stage needs its own name.",
      }),
    ]);
  });

  it("refuses a line's stages named twice, and takes distinct ones", () => {
    expect(
      updateBlueprintSchema.safeParse({ blueprintId: client, stages: ["Shoot", "SHOOT"] }).success,
    ).toBe(false);
    expect(
      updateBlueprintSchema.safeParse({ blueprintId: client, stages: ["Shoot", "Edit"] }).success,
    ).toBe(true);
  });
});

describe("readyToComplete (PP-client-2)", () => {
  it("is a one-time project with every deliverable done, none open or waiting", () => {
    expect(readyToComplete("one_time", ["approved", "approved", "cancelled"])).toBe(true);
    expect(readyToComplete("one_time", ["approved", "open"])).toBe(false);
    expect(readyToComplete("one_time", ["approved", "done"])).toBe(false);
    expect(readyToComplete("one_time", ["cancelled"])).toBe(false);
    expect(readyToComplete("one_time", [])).toBe(false);
  });
  it("is never a repeating project: its next cycle comes on its own", () => {
    expect(readyToComplete("monthly", ["approved", "approved"])).toBe(false);
  });
});

describe("clientDueOf (v1.8 speed fix 3)", () => {
  it("is the late count and the next date from the summed row", () => {
    expect(clientDueOf({ late: 2, next: "2026-10-25" })).toEqual({ late: 2, next: "2026-10-25" });
    expect(clientDueOf({ late: 0, next: "2026-10-25" })).toEqual({ late: 0, next: "2026-10-25" });
    expect(clientDueOf({ late: 1, next: null })).toEqual({ late: 1, next: null });
  });
  it("is null when nothing open is dated, as dueByClient leaves the client out", () => {
    expect(clientDueOf({ late: 0, next: null })).toBeNull();
  });
  it("v4.7.2: an undated leftover of an ended cycle (late from client_work_counts) reads late, never Nothing due", () => {
    // client_work_counts counts it late by the Overview's rule (the cycle's end is its date).
    expect(clientDueOf({ late: 1, next: null })).not.toBeNull();
    expect(clientDueOf({ late: 1, next: null })?.late).toBe(1);
  });
});

describe("dueByClient (PP-admin-10)", () => {
  const cycle = (clientId: string, states: ItemState[], plannedDates: (string | null)[]) => ({
    id: `${clientId}-c`,
    projectId: `${clientId}-p`,
    label: null,
    clientId,
    states,
    plannedDates,
  });
  it("counts the open late ones and finds the next date, across a client's cycles", () => {
    const due = dueByClient(
      [
        cycle("a", ["open", "open", "approved"], ["2026-10-20", "2026-10-25", "2026-10-01"]),
        cycle("a", ["open", "cancelled"], ["2026-10-23", "2026-10-10"]),
        cycle("b", ["approved", "open"], ["2026-10-01", null]),
      ],
      "2026-10-22",
    );
    expect(due.get("a")).toEqual({ late: 1, next: "2026-10-23" });
    expect(due.has("b")).toBe(false);
  });
  it("counts a deliverable planned today as due, not late", () => {
    expect(dueByClient([cycle("a", ["open"], ["2026-10-22"])], "2026-10-22").get("a")).toEqual({
      late: 0,
      next: "2026-10-22",
    });
  });
});

describe("a held project's deliverables (v1.9 W8, ADR-0016)", () => {
  const context = {
    today: TODAY,
    names: {},
    ownerId: null,
    stages: [stage({ id: "s1" })],
    reviews: [],
    cycleLabels: {},
    cycleLabel: "October 2026",
    recurrence: "monthly" as const,
  };

  it("reads On hold, never late, and waits: no tick, Mark done or send-back; Close stays", () => {
    const late = item({ plannedDate: "2026-10-01" });
    expect(itemView(late, context).planned?.overdue).toBe(true);
    const view = itemView(late, { ...context, held: true });
    expect(view.onHold).toBe(true);
    expect(view.planned).toEqual({
      text: "Planned 1 Oct",
      overdue: false,
      date: "Planned 1 Oct",
      late: null,
    });
    expect(view.rules).toMatchObject({
      ticks: false,
      markDone: false,
      reopen: false,
      cancel: true,
      editAll: true,
    });
    // A finished deliverable is not "On hold".
    expect(itemView(item({ state: "cancelled" }), { ...context, held: true }).onHold).toBe(false);
  });

  it("marks a cross-client row On hold from its project, out of Overdue", () => {
    const row = {
      ...item({ plannedDate: "2026-10-01" }),
      projectName: "Monthly Social",
      clientId: "c",
      clientName: "Yamuna",
      adminId: null,
      cycleLabel: "October 2026",
      cyclePeriodEnd: "2026-10-31",
      deliveryDate: null,
    };
    expect(itemRowView(row, TODAY).onHold).toBe(false);
    expect(itemRowView(row, TODAY).due.status).toBe("late");
    const held = itemRowView({ ...row, projectHeldAt: "2026-10-05T04:00:00Z" }, TODAY);
    expect(held.onHold).toBe(true);
    expect(held.due).toEqual({ status: "on_hold", when: "1 Oct", late: null });
  });

  it("opens the deliverable itself, and names the stage it waits for", () => {
    const row = {
      ...item({ id: "i1", projectId: "p1", cycleId: "c1" }),
      projectName: "Monthly Social",
      clientId: "c",
      clientName: "Yamuna",
      adminId: null,
      cycleLabel: "October 2026",
      cyclePeriodEnd: "2026-10-31",
      deliveryDate: null,
    };
    expect(itemRowView(row, TODAY).href).toBe("/clients/c/projects/p1?cycle=c1&item=i1");
    const stages = [
      { name: "Shoot", done: true },
      { name: "Edit", done: false },
      { name: "Posted", done: false },
    ];
    expect(itemRowView(row, TODAY, stages)).toMatchObject({
      nextStage: "Edit",
      meter: { done: 1, total: 3 },
    });
    expect(itemRowView(row, TODAY).nextStage).toBeNull();
  });
});
