import { describe, expect, it } from "vitest";

import {
  approveWords,
  type BoardClient,
  boardBar,
  boardByAdmin,
  clientKeyNumber,
  clientLines,
  clientTotals,
  daysWords,
  delayPatterns,
  nextActionWords,
  delayWords,
  type DelayFact,
  EMPTY_BOARD,
  isSettled,
  medianWords,
  onTimeWords,
  openCount,
  outsideWords,
  overdueAll,
  paceStatus,
  paceWords,
  peopleRows,
  percentOf,
  type PersonFacts,
  personLines,
  stageReport,
  type StageFact,
  stageWords,
  sumBoard,
  summaryExtras,
  trendArrow,
} from "../domain/owner-reports";
import {
  clippedWords,
  clockWords,
  daysLeftIn,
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
    noDate: 2,
    onHold: 0,
    projectsCompleted: 1,
  };

  it("a client's lines, and nothing planned said plainly", () => {
    expect(clientLines(row).map((line) => [line.label, line.value])).toEqual([
      ["Planned in the period", "2 of 3 done"],
      ["On time", "1 of 2 done (50%)"],
      ["Done in the period", "2 deliverables"],
      ["Overdue now", "1 deliverable"],
      ["No date now", "2 deliverables"],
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
      noDate: 4,
      projectsCompleted: 1,
    });
  });
});

describe("the client figures: the parts add up (owner 30 Nov and 1 Dec 2026)", () => {
  const board = (over: Partial<BoardClient> = {}): BoardClient => ({
    ...EMPTY_BOARD,
    clientId: "c",
    clientName: "Client",
    adminId: "a",
    planned: 9,
    done: 5,
    overdue: 2,
    held: 1,
    onTrack: 1,
    doneOnTime: 3,
    ...over,
  });

  it("the bar's parts are the planned's parts; the overdue from outside stays apart", () => {
    const facts = board({ overdueOutside: 3 });
    const bar = boardBar(facts);
    expect(bar.done + bar.onTrack + bar.held + bar.overdue).toBeCloseTo(100);
    expect(openCount(facts)).toBe(4);
    expect(overdueAll(facts)).toBe(5);
    expect(outsideWords(facts)).toBe("+3 overdue from outside this period");
    expect(outsideWords(board())).toBeNull();
    expect(summaryExtras(board({ projectsCompleted: 1, oldestOverdueDays: 5 }))).toEqual([
      "On time 3 of 5",
      "On hold 1",
      "1 project completed",
      "oldest overdue 5 days",
    ]);
    expect(summaryExtras(board({ done: 0, doneOnTime: 0, held: 0 }))).toEqual([]);
  });

  it("No date is its own part: the five add up to the planned (owner 1 Dec 2026)", () => {
    const facts = board({ planned: 12, noDate: 3 });
    const bar = boardBar(facts);
    expect(bar.done + bar.overdue + bar.noDate + bar.onTrack + bar.held).toBeCloseTo(100);
    expect(bar.noDate).toBeCloseTo(25);
    expect(openCount(facts)).toBe(7);
    const total = sumBoard([
      facts,
      board({ planned: 4, done: 1, overdue: 0, held: 0, onTrack: 1, noDate: 2 }),
    ]);
    expect(total).toMatchObject({
      planned: 16,
      done: 6,
      overdue: 2,
      noDate: 5,
      onTrack: 2,
      held: 1,
    });
    expect(total.done + total.overdue + total.noDate + total.onTrack + total.held).toBe(
      total.planned,
    );
    expect(boardBar(EMPTY_BOARD)).toEqual({ done: 0, overdue: 0, noDate: 0, onTrack: 0, held: 0 });
  });

  it("one on time everywhere: of those done", () => {
    expect(onTimeWords(3, 4)).toBe("3 of 4 done (75%)");
    expect(onTimeWords(0, 0)).toBe("Nothing done yet");
    expect(percentOf(1, 0)).toBeNull();
  });

  it("Behind on any overdue (the period's or earlier), At risk on the next 3 days, else On track", () => {
    expect(paceStatus(board({ overdue: 0, overdueOutside: 1 }))).toBe("behind");
    expect(paceStatus(board({ overdue: 0, dueNext3Days: 2 }))).toBe("at-risk");
    expect(paceStatus(board({ overdue: 0 }))).toBe("on-track");
    expect(isSettled(board({ overdue: 0, held: 0, onTrack: 0 }))).toBe(true);
  });

  it("By Admin: grouped, name order with Yours last; clients worst first", () => {
    const names: Record<string, string> = { a: "Asha", b: "Bina", c: "Chetan" };
    const groups = boardByAdmin(
      [
        board({ clientId: "1", clientName: "Zoo", adminId: "a", overdue: 0, dueNext3Days: 2 }),
        board({
          clientId: "2",
          clientName: "Cafe",
          adminId: "b",
          overdue: 1,
          oldestOverdueDays: 3,
        }),
        board({
          clientId: "3",
          clientName: "Bakery",
          adminId: "b",
          overdue: 2,
          oldestOverdueDays: 9,
        }),
        board({ clientId: "4", clientName: "Rao", adminId: null, overdue: 1 }),
        board({ clientId: "5", clientName: "Done", adminId: "c", overdue: 0, held: 0, onTrack: 0 }),
      ],
      (id) => names[id] ?? "An Admin",
    );
    // The approved card (owner 1 Dec 2026): name order, Yours last, no ranking.
    expect(groups.map((group) => [group.name, group.status])).toEqual([
      ["Asha", "at-risk"],
      ["Bina", "behind"],
      ["Chetan", "on-track"],
      ["Yours", "behind"],
    ]);
    expect(groups[1]?.totals).toMatchObject({ overdue: 3, oldestOverdueDays: 9 });
    // Inside a card, its clients worst first.
    expect(groups[1]?.clients.map((client) => client.clientName)).toEqual(["Bakery", "Cafe"]);
    expect(sumBoard([]).oldestOverdueDays).toBeNull();
  });

  it("By Admin: a client the Owner runs joins the no-Admin ones in one Yours card (v3.0.1)", () => {
    const groups = boardByAdmin(
      [
        board({ clientId: "1", clientName: "Rao", adminId: null, overdue: 1 }),
        board({ clientId: "2", clientName: "Mine", adminId: "owner", overdue: 0 }),
        board({ clientId: "3", clientName: "Cafe", adminId: "a", overdue: 0 }),
      ],
      (id) => (id === "owner" ? "Prakyat" : "Asha"),
      "owner",
    );
    expect(groups.map((group) => [group.name, group.adminId])).toEqual([
      ["Asha", "a"],
      ["Yours", null],
    ]);
    expect(groups[1]?.clients.map((client) => client.clientName).sort()).toEqual(["Mine", "Rao"]);
    expect(groups.some((group) => group.name === "Prakyat")).toBe(false);
  });

  it("trends, the today tick and the period before, in few words", () => {
    expect(trendArrow(11, 3)).toBe("▲8");
    expect(trendArrow(2, 5)).toBe("▼3");
    expect(trendArrow(4, 4)).toBe("=");
    expect(periodShare(monthOf(TODAY), TODAY)).toBeCloseTo((25 / 30) * 100);
    expect(periodShare(monthOf("2026-10-05"), TODAY)).toBe(100);
    expect(periodShare(monthOf("2026-12-05"), TODAY)).toBe(0);
    expect(previousWords(monthOf(TODAY), TODAY)).toBe("vs Oct");
    expect(previousWords(weekOf(TODAY), TODAY)).toBe("vs last week");
    expect(periodPhrase(monthOf(TODAY), TODAY)).toBe("this month");
    expect(periodPhrase(monthOf("2026-10-05"), TODAY)).toBe("in October 2026");
    expect(periodPhrase({ kind: "custom", from: "2026-10-01", to: "2026-10-15" }, TODAY)).toBe(
      "from 1 Oct to 15 Oct",
    );
    expect(periodHref(monthOf(TODAY), "/reports/client-work", "view=admin")).toBe(
      "/reports/client-work?period=month&at=2026-11-01&view=admin",
    );
  });
});

describe("the By Admin card's words (owner 1 Dec 2026)", () => {
  const facts = (over: Partial<BoardClient> = {}): BoardClient => ({
    ...EMPTY_BOARD,
    clientId: "c",
    clientName: "Client",
    adminId: "a",
    ...over,
  });

  it("undated deliverables make a card At risk, never Behind", () => {
    expect(paceStatus(facts({ planned: 4, noDate: 2, onTrack: 2 }))).toBe("at-risk");
    expect(paceStatus(facts({ planned: 4, noDate: 2, overdue: 1, onTrack: 1 }))).toBe("behind");
    expect(paceStatus(facts({ planned: 4, onTrack: 4 }))).toBe("on-track");
  });

  it("the month clock: on pace, or how many a day finish what is open", () => {
    // 14 of 28 done with 71% of the month gone and 9 days left: 14 open, 2 a day.
    expect(paceWords(facts({ planned: 28, done: 14, noDate: 9, onTrack: 5 }), 71, 9)).toEqual({
      text: "2 a day to finish",
      tone: "warn",
    });
    expect(
      paceWords(facts({ planned: 36, done: 18, overdue: 8, noDate: 4, onTrack: 6 }), 71, 9),
    ).toEqual({
      text: "2 a day to finish",
      tone: "bad",
    });
    expect(paceWords(facts({ planned: 24, done: 17, onTrack: 3, held: 4 }), 70, 9)).toEqual({
      text: "On pace",
      tone: "good",
    });
    expect(paceWords(facts({ planned: 4, done: 1, onTrack: 3 }), 50, null)).toBeNull();
    expect(daysLeftIn(monthOf(TODAY), TODAY)).toBe(6);
    expect(daysLeftIn(monthOf("2026-10-05"), TODAY)).toBeNull();
    expect(clockWords(monthOf(TODAY), TODAY)).toBe("this month");
    expect(clockWords(monthOf("2026-10-05"), TODAY)).toBe("at month end");
    expect(clockWords(weekOf(TODAY), TODAY)).toBe("this week");
  });

  it("each client's one key number, the worst thing first", () => {
    expect(clientKeyNumber(facts({ planned: 9, overdue: 5, noDate: 1 }))).toEqual({
      text: "5 overdue",
      tone: "bad",
    });
    expect(clientKeyNumber(facts({ planned: 11, done: 5, noDate: 6 }))).toEqual({
      text: "6 no date",
      tone: "warn",
    });
    expect(clientKeyNumber(facts({ planned: 4, done: 4 }))).toEqual({
      text: "All done",
      tone: "good",
    });
    expect(clientKeyNumber(facts({ planned: 7, done: 3, held: 4 }))).toEqual({
      text: "On hold",
      tone: "quiet",
    });
    expect(clientKeyNumber(facts())).toEqual({ text: "Nothing planned", tone: "quiet" });
  });

  it("approves in, in hours under a day and days after", () => {
    expect(approveWords(null)).toBe("—");
    expect(approveWords(3.4)).toBe("3 h");
    expect(approveWords(33.6)).toBe("1.4 d");
  });
});

describe("the By Admin card's next action (v3.4, owner 2 Dec 2026)", () => {
  const item = {
    itemId: "i1",
    projectId: "p1",
    cycleId: "c1",
    clientId: "k1",
    title: "Reel 3",
    clientName: "North Studio",
  };
  const none = { oldestOverdue: null, nextDue: null, dueThisWeek: 0 };

  it("names the oldest overdue deliverable first, in red, opening it", () => {
    expect(
      nextActionWords(
        { ...none, oldestOverdue: { ...item, days: 16 }, nextDue: { ...item, date: "2026-12-04" } },
        { noDate: 2 },
        "2026-12-02",
      ),
    ).toEqual({
      text: "Oldest overdue: Reel 3 (North Studio), 16 days",
      tone: "bad",
      href: "/clients/k1/projects/p1?cycle=c1&item=i1",
    });
    expect(
      nextActionWords(
        { ...none, oldestOverdue: { ...item, cycleId: null, days: 1 } },
        { noDate: 0 },
        "2026-12-02",
      ),
    ).toMatchObject({
      text: "Oldest overdue: Reel 3 (North Studio), 1 day",
      href: "/clients/k1/projects/p1?item=i1",
    });
  });

  it("else what is due this week and the next one, with its IST day", () => {
    const at = (date: string, week = 2) =>
      nextActionWords(
        { ...none, dueThisWeek: week, nextDue: { ...item, date } },
        { noDate: 0 },
        "2026-12-02",
      )?.text;
    expect(at("2026-12-02")).toBe("Due this week: 2 · next Reel 3 (North Studio), today");
    expect(at("2026-12-03")).toBe("Due this week: 2 · next Reel 3 (North Studio), tomorrow");
    expect(at("2026-12-04")).toBe("Due this week: 2 · next Reel 3 (North Studio), Friday");
    expect(at("2026-12-12", 0)).toBe("Due this week: 0 · next Reel 3 (North Studio), 12 Dec");
  });

  it("asks for dates when every open deliverable is undated; nothing when nothing is open", () => {
    expect(nextActionWords(none, { noDate: 3 }, "2026-12-02")).toEqual({
      text: "Add dates to track deadlines",
      tone: "warn",
      href: null,
    });
    expect(nextActionWords(none, { noDate: 0 }, "2026-12-02")).toBeNull();
  });
});
