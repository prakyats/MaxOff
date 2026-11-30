import { describe, expect, it } from "vitest";

import {
  type PacedClient,
  pacedByAdmin,
  paceStatus,
  percentOf,
  sumPaced,
  trendArrow,
  adminSecondary,
  byAdmin,
  type ClientAdminFacts,
  type ClientDeliverables,
  clientLineWords,
  clientLines,
  isCalm,
  clientTotals,
  daysWords,
  deliverableBar,
  deliverableSummaryLines,
  delayPatterns,
  delayWords,
  type DelayFact,
  medianWords,
  onTimePercent,
  peopleRows,
  type PersonFacts,
  personLines,
  stageReport,
  type StageFact,
  stageWords,
} from "../domain/owner-reports";
import {
  clippedWords,
  monthOf,
  OWNER_CUSTOM_MAX_DAYS,
  parsePeriod,
  periodHref,
  periodPhrase,
  periodShare,
  previousWords,
  weekOf,
} from "../domain/work-report";

const TODAY = "2026-11-25";

function facts(over: Partial<PersonFacts> = {}): PersonFacts {
  return {
    memberId: "m1",
    completed: 0,
    onTime: 0,
    ownedCompleted: 0,
    revisionLoops: 0,
    handInHours: null,
    ackLagHours: null,
    openNow: 0,
    overdueNow: 0,
    ...over,
  };
}

describe("the Owner's report periods (v3.0, decision 12)", () => {
  it("a too-long custom range keeps its latest days: 366 for the Owner, 92 for the Admin", () => {
    const range = { from: "2025-11-01", to: "2026-11-20" };
    expect(parsePeriod(range, TODAY, OWNER_CUSTOM_MAX_DAYS)).toEqual({
      kind: "custom",
      from: "2025-11-20",
      to: "2026-11-20",
      clipped: true,
    });
    expect(parsePeriod(range, TODAY)).toMatchObject({ from: "2026-08-21", to: "2026-11-20" });
  });

  it("over a year ending today shows the last year and says so (owner walk, step 6)", () => {
    const period = parsePeriod(
      { from: "2024-01-01", to: "2026-11-26" },
      TODAY,
      OWNER_CUSTOM_MAX_DAYS,
    );
    expect(period).toEqual({ kind: "custom", from: "2025-11-25", to: "2026-11-25", clipped: true });
    expect(clippedWords(period, OWNER_CUSTOM_MAX_DAYS)).toBe(
      "Showing 25 Nov 2025 – 25 Nov 2026 (up to a year)",
    );
    const admin = parsePeriod({ from: "2026-01-01", to: "2026-11-20" }, TODAY);
    expect(clippedWords(admin, 92)).toBe("Showing 21 Aug 2026 – 20 Nov 2026 (up to 92 days)");
    const whole = parsePeriod(
      { from: "2026-11-01", to: "2026-11-20" },
      TODAY,
      OWNER_CUSTOM_MAX_DAYS,
    );
    expect(whole.clipped).toBeUndefined();
    expect(clippedWords(whole, OWNER_CUSTOM_MAX_DAYS)).toBeNull();
  });

  it("the Owner's reports open on this month; the Admin's on this week", () => {
    expect(parsePeriod({}, TODAY, OWNER_CUSTOM_MAX_DAYS, "month")).toEqual({
      kind: "month",
      from: "2026-11-01",
      to: "2026-11-30",
    });
    expect(parsePeriod({ period: "week" }, TODAY, OWNER_CUSTOM_MAX_DAYS, "month").kind).toBe(
      "week",
    );
    expect(parsePeriod({}, TODAY)).toEqual(weekOf(TODAY));
  });

  it("each report keeps its own address", () => {
    expect(periodHref(weekOf(TODAY), "/reports/people")).toBe(
      "/reports/people?period=week&at=2026-11-23",
    );
    expect(
      periodHref({ kind: "custom", from: "2026-10-01", to: "2026-10-05" }, "/reports/stages"),
    ).toBe("/reports/stages?from=2026-10-01&to=2026-10-05");
    expect(periodHref(weekOf(TODAY))).toBe("/reports?period=week&at=2026-11-23");
  });
});

describe("the people report (decision 13)", () => {
  const people = [
    { id: "a", fullName: "Zara", engagement: "permanent" as const },
    { id: "b", fullName: "Anil", engagement: "permanent" as const },
    { id: "c", fullName: "Meera", engagement: "freelance" as const },
    { id: "d", fullName: "Dev", engagement: "permanent" as const },
  ];

  it("splits by engagement, sorts by name (never by a number) and folds the quiet away", () => {
    const { rows, quiet } = peopleRows(
      [
        facts({ memberId: "a", completed: 9 }),
        facts({ memberId: "b", completed: 1 }),
        facts({ memberId: "c", openNow: 2 }),
        facts({ memberId: "d" }),
      ],
      people,
    );
    expect(rows.permanent.map((row) => row.fullName)).toEqual(["Anil", "Zara"]);
    expect(rows.freelance.map((row) => row.fullName)).toEqual(["Meera"]);
    expect(quiet.permanent.map((row) => row.fullName)).toEqual(["Dev"]);
  });

  it("someone the directory doesn't know keeps their facts", () => {
    const { rows } = peopleRows([facts({ memberId: "x", completed: 1 })], people);
    expect(rows.permanent[0]?.fullName).toBe("Someone");
  });

  it("always all seven facts, in the same order, in plain words", () => {
    const lines = personLines(
      facts({
        completed: 3,
        onTime: 1,
        ownedCompleted: 2,
        revisionLoops: 1,
        handInHours: 30,
        ackLagHours: 1.5,
        openNow: 1,
        overdueNow: 0,
      }),
    );
    expect(lines.map((line) => [line.label, line.value])).toEqual([
      ["Completed", "3 tasks"],
      ["On time", "1 of 2"],
      ["Revision loops", "1 send-back"],
      ["To first hand-in", "Median 30 h"],
      ["Acknowledgement lag", "Median 1.5 h"],
      ["Open now", "1 task"],
      ["Overdue now", "0 tasks"],
    ]);
    expect(personLines(facts()).map((line) => line.value)).toEqual([
      "0 tasks",
      "None of their own",
      "None",
      "No data",
      "No data",
      "0 tasks",
      "0 tasks",
    ]);
    expect(medianWords(72)).toBe("Median 3 days");
  });
});

describe("the delay patterns (decision 14)", () => {
  const delay = (over: Partial<DelayFact>): DelayFact => ({
    taskId: "t",
    title: "Task",
    primaryOwnerId: "a",
    typeName: "Shoot",
    clientName: "Cafe",
    dueAt: "2026-11-05T12:30:00Z",
    handedInAt: null,
    open: true,
    lateReason: null,
    ...over,
  });

  it("types and clients most first, people by name", () => {
    const names: Record<string, string> = { a: "Zara", b: "Anil" };
    const patterns = delayPatterns(
      [
        delay({ taskId: "1", primaryOwnerId: "a", typeName: "Edit" }),
        delay({ taskId: "2", primaryOwnerId: "a", typeName: "Shoot" }),
        delay({ taskId: "3", primaryOwnerId: "a", typeName: "Shoot", clientName: null }),
        delay({ taskId: "4", primaryOwnerId: "b", typeName: null }),
      ],
      (id) => names[id] ?? "Someone",
    );
    expect(patterns.byPerson.map((g) => [g.label, g.count])).toEqual([
      ["Anil", 1],
      ["Zara", 3],
    ]);
    expect(patterns.byType.map((g) => [g.label, g.count])).toEqual([
      ["Shoot", 2],
      ["Edit", 1],
      ["No type", 1],
    ]);
    expect(patterns.byClient.map((g) => [g.label, g.count])).toEqual([
      ["Cafe", 3],
      ["No client label", 1],
    ]);
  });

  it("says how late, handed in or still open", () => {
    const now = new Date("2026-11-08T12:30:00Z");
    expect(delayWords(delay({ handedInAt: "2026-11-07T12:30:00Z" }), now)).toBe(
      "Due 5 Nov · handed in 2 days late",
    );
    expect(delayWords(delay({}), now)).toBe("Due 5 Nov · still open, 3 days past");
    expect(delayWords(delay({ handedInAt: "2026-11-05T13:30:00Z" }), now)).toBe(
      "Due 5 Nov · handed in 1 day late",
    );
  });
});

describe("stage durations (R7)", () => {
  const fact = (over: Partial<StageFact>): StageFact => ({
    projectId: null,
    projectName: null,
    clientName: null,
    stageKey: "edit",
    stageName: "Edit",
    ticks: 2,
    medianDays: 3,
    longestDays: 5,
    ...over,
  });

  it("the overall list and each project's, slowest first; projects by client then name", () => {
    const report = stageReport([
      fact({ stageKey: "shoot", stageName: "Shoot", medianDays: 1 }),
      fact({ stageKey: "edit", medianDays: 4 }),
      fact({
        projectId: "p2",
        projectName: "B",
        clientName: "Cafe",
        stageKey: "shoot",
        medianDays: 1,
      }),
      fact({
        projectId: "p2",
        projectName: "B",
        clientName: "Cafe",
        stageKey: "edit",
        medianDays: 5,
      }),
      fact({
        projectId: "p1",
        projectName: "A",
        clientName: "Zoo",
        stageKey: "edit",
        medianDays: 2,
      }),
    ]);
    expect(report.overall.map((s) => s.stageKey)).toEqual(["edit", "shoot"]);
    expect(report.projects.map((p) => p.projectId)).toEqual(["p2", "p1"]);
    expect(report.projects[0]?.stages.map((s) => s.stageKey)).toEqual(["edit", "shoot"]);
  });

  it("days in words", () => {
    expect(daysWords(0.01)).toBe("under an hour");
    expect(daysWords(0.25)).toBe("6 hours");
    expect(daysWords(1)).toBe("1 day");
    expect(daysWords(2.46)).toBe("2.5 days");
    expect(stageWords({ medianDays: 3, longestDays: 8, ticks: 12 })).toBe(
      "Median 3 days · longest 8 days · 12 done",
    );
  });
});

describe("client work", () => {
  const row = {
    clientId: "c",
    clientName: "Cafe",
    planned: 3,
    done: 2,
    doneOnTime: 1,
    doneInPeriod: 2,
    overdueNow: 1,
    onHold: 0,
    projectsCompleted: 1,
  };

  it("a client's lines, and nothing planned said plainly", () => {
    expect(clientLines(row).map((line) => [line.label, line.value])).toEqual([
      ["Planned in the period", "2 of 3 done"],
      ["On time", "1 of 3"],
      ["Done in the period", "2 deliverables"],
      ["Overdue now", "1 deliverable"],
      ["On hold now", "0 deliverables"],
      ["Projects completed", "1 project"],
    ]);
    expect(
      clientLines({ ...row, planned: 0 })
        .slice(0, 2)
        .map((line) => line.value),
    ).toEqual(["Nothing planned", "—"]);
  });

  it("the totals add every client", () => {
    const total = clientTotals([row, { ...row, clientId: "d", planned: 1, projectsCompleted: 0 }]);
    expect(total).toMatchObject({
      clientName: "All clients",
      planned: 4,
      done: 4,
      projectsCompleted: 1,
    });
  });
});

describe("the Owner's client deliverable summary (owner 30 Nov 2026)", () => {
  const facts = (over: Partial<ClientDeliverables> = {}): ClientDeliverables => ({
    planned: 8,
    done: 4,
    doneOnTime: 3,
    pending: 4,
    pendingOverdue: 1,
    overdueNow: 2,
    onHold: 1,
    projectsCompleted: 1,
    ...over,
  });

  it("the bar splits the planned into done, pending and the overdue part of the pending", () => {
    expect(deliverableBar(facts())).toEqual({ done: 50, pending: 37.5, overdue: 12.5 });
    expect(deliverableBar(facts({ planned: 0, done: 0, pending: 0, pendingOverdue: 0 }))).toEqual({
      done: 0,
      pending: 0,
      overdue: 0,
    });
  });

  it("pending counts overdue ones too (owner 29 Nov); on time is of those done", () => {
    expect(deliverableSummaryLines(facts()).map((line) => [line.label, line.value])).toEqual([
      ["Planned", "8 deliverables"],
      ["Done", "4 of 8"],
      ["Pending", "4 · 1 overdue"],
      ["On time", "75% of those done"],
      ["Overdue now", "2 deliverables"],
      ["On hold now", "1 deliverable"],
      ["Projects completed", "1 project"],
    ]);
    expect(onTimePercent(facts({ done: 0, doneOnTime: 0 }))).toBeNull();
    expect(
      deliverableSummaryLines(facts({ done: 0, doneOnTime: 0, pendingOverdue: 0 }))
        .filter((line) => ["pending", "on-time"].includes(line.key))
        .map((line) => line.value),
    ).toEqual(["4", "Nothing done yet"]);
  });

  it("names the period inside the empty sentence", () => {
    expect(periodPhrase(monthOf(TODAY), TODAY)).toBe("this month");
    expect(periodPhrase(weekOf(TODAY), TODAY)).toBe("this week");
    expect(periodPhrase(monthOf("2026-10-05"), TODAY)).toBe("in October 2026");
    expect(periodPhrase(weekOf("2026-11-10"), TODAY)).toBe("in the week of 9 Nov");
    expect(periodPhrase({ kind: "custom", from: "2026-10-01", to: "2026-10-15" }, TODAY)).toBe(
      "from 1 Oct to 15 Oct",
    );
  });
});

describe("the By Admin view (owner 29 and 30 Nov 2026)", () => {
  const row = (over: Partial<ClientAdminFacts>): ClientAdminFacts => ({
    clientId: "c",
    clientName: "Client",
    adminId: "a",
    planned: 4,
    done: 2,
    doneOnTime: 2,
    pending: 2,
    pendingOverdue: 0,
    overdueNow: 0,
    onHold: 0,
    projectsCompleted: 0,
    ...over,
  });
  const names: Record<string, string> = { a: "Asha", b: "Bina", c: "Chetan" };

  it("groups by Admin, Unassigned apart, most overdue then most pending first", () => {
    const groups = byAdmin(
      [
        row({ clientId: "1", clientName: "Zoo", adminId: "a", pending: 1 }),
        row({ clientId: "2", clientName: "Cafe", adminId: "a", pending: 3, overdueNow: 2 }),
        row({ clientId: "3", clientName: "Bakery", adminId: "b", pending: 5 }),
        row({ clientId: "4", clientName: "Rao", adminId: null, pending: 1, overdueNow: 1 }),
        row({ clientId: "5", clientName: "Done", adminId: "c", pending: 0, done: 4 }),
      ],
      (id) => names[id] ?? "An Admin",
    );
    expect(
      groups.map((group) => [group.name, group.totals.overdueNow, group.totals.pending]),
    ).toEqual([
      ["Asha", 2, 4],
      ["Unassigned", 1, 1],
      ["Bina", 0, 5],
      ["Chetan", 0, 0],
    ]);
    expect(groups[0]?.clients.map((client) => client.clientName)).toEqual(["Cafe", "Zoo"]);
    expect(groups.map((group) => isCalm(group.totals))).toEqual([false, false, false, true]);
  });

  it("a client's line in few words", () => {
    expect(clientLineWords(row({ planned: 9, done: 6, pending: 3, overdueNow: 2 }))).toEqual({
      main: "6/9",
      overdue: "2 overdue",
    });
    expect(clientLineWords(row({ pending: 0, done: 4 }))).toEqual({
      main: "All done",
      overdue: null,
    });
    expect(clientLineWords(row({ planned: 0, done: 0, pending: 0 }))).toEqual({
      main: "Nothing planned",
      overdue: null,
    });
    expect(
      adminSecondary(
        row({ planned: 19, done: 12, doneOnTime: 6, onHold: 1, projectsCompleted: 2 }),
      ),
    ).toEqual(["12/19 done", "50% on time", "1 on hold", "2 projects completed"]);
  });

  it("the view stays in the period's address", () => {
    expect(periodHref(monthOf(TODAY), "/reports/client-work", "view=admin")).toBe(
      "/reports/client-work?period=month&at=2026-11-01&view=admin",
    );
  });
});

describe("By Admin v2: status, order, trends and the today tick (owner 30 Nov 2026)", () => {
  const paced = (over: Partial<PacedClient>): PacedClient => ({
    clientId: "c",
    clientName: "Client",
    adminId: "a",
    planned: 4,
    done: 2,
    doneOnTime: 2,
    pending: 2,
    pendingOverdue: 0,
    overdueNow: 0,
    onHold: 0,
    projectsCompleted: 0,
    dueSoFar: 3,
    dueNext3Days: 0,
    oldestOverdueDays: null,
    prevPlanned: 0,
    prevDone: 0,
    prevDoneOnTime: 0,
    prevPending: 0,
    ...over,
  });

  it("Behind when anything is overdue, At risk when something is due in 3 days, else On track", () => {
    expect(paceStatus({ overdueNow: 1, dueNext3Days: 4 })).toBe("behind");
    expect(paceStatus({ overdueNow: 0, dueNext3Days: 1 })).toBe("at-risk");
    expect(paceStatus({ overdueNow: 0, dueNext3Days: 0 })).toBe("on-track");
  });

  it("orders Admins Behind → At risk → On track, then by overdue; sums the oldest as the oldest", () => {
    const groups = pacedByAdmin(
      [
        paced({ clientId: "1", adminId: "a", dueNext3Days: 2 }),
        paced({ clientId: "2", adminId: "b", overdueNow: 1, oldestOverdueDays: 3 }),
        paced({ clientId: "3", adminId: "b", overdueNow: 2, oldestOverdueDays: 9 }),
        paced({ clientId: "4", adminId: null, overdueNow: 1, oldestOverdueDays: 1 }),
        paced({ clientId: "5", adminId: "c", pending: 0, done: 4 }),
      ],
      (id) => ({ a: "Asha", b: "Bina", c: "Chetan" })[id] ?? "An Admin",
    );
    expect(groups.map((group) => [group.name, group.status])).toEqual([
      ["Bina", "behind"],
      ["Unassigned", "behind"],
      ["Asha", "at-risk"],
      ["Chetan", "on-track"],
    ]);
    expect(groups[0]?.totals).toMatchObject({ overdueNow: 3, oldestOverdueDays: 9 });
    expect(groups[0]?.clients.map((client) => client.clientId)).toEqual(["3", "2"]);
  });

  it("trends and percentages in few words", () => {
    expect(trendArrow(11, 3)).toBe("▲8");
    expect(trendArrow(2, 5)).toBe("▼3");
    expect(trendArrow(4, 4)).toBe("=");
    expect(percentOf(12, 19)).toBe(63);
    expect(percentOf(1, 0)).toBeNull();
    expect(sumPaced([]).oldestOverdueDays).toBeNull();
  });

  it("the today tick and the period before", () => {
    expect(periodShare(monthOf(TODAY), TODAY)).toBeCloseTo((25 / 30) * 100);
    expect(periodShare(monthOf("2026-10-05"), TODAY)).toBe(100);
    expect(periodShare(monthOf("2026-12-05"), TODAY)).toBe(0);
    expect(previousWords(monthOf(TODAY), TODAY)).toBe("vs Oct");
    expect(previousWords(weekOf(TODAY), TODAY)).toBe("vs last week");
    expect(previousWords({ kind: "custom", from: "2026-10-01", to: "2026-10-10" }, TODAY)).toBe(
      "vs the days before",
    );
  });
});
