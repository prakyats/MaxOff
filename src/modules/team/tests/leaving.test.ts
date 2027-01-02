import { describe, expect, it } from "vitest";

import { APPROVALS_IN_FULL } from "@/core/ui/navigation/deep-link";

import {
  busyLine,
  checksLine,
  deactivatedWords,
  lateBy,
  lateLine,
  type LeavingData,
  type LeavingTask,
  NO_CHOICE,
  peopleFor,
  sharedLine,
  sharedSummary,
  taskFacts,
  taskMoves,
  todayLine,
  waitingRows,
} from "../domain/leaving";

const TODAY = "2026-12-26";
const NOW = Date.parse("2026-12-26T12:00:00+05:30");

function task(id: string, more: Partial<LeavingTask> = {}): LeavingTask {
  return {
    id,
    title: `Task ${id}`,
    dueAt: "2026-12-30T18:00:00+05:30",
    event: null,
    clientId: null,
    client: null,
    handedIn: false,
    held: false,
    leads: true,
    others: [],
    ...more,
  };
}

function data(more: Partial<LeavingData> = {}): LeavingData {
  return {
    tasks: [],
    people: [
      { id: "o", name: "Meera Nair", owner: true },
      { id: "a", name: "Asha Kulkarni", owner: false },
      { id: "d", name: "Dev Patil", owner: false },
    ],
    busy: [],
    checks: 0,
    days: 0,
    daysFrom: null,
    leaveRequests: 0,
    leavingEarly: 0,
    leftEarly: 0,
    notes: 0,
    claims: 0,
    claimsToPay: 0,
    compLeave: [],
    leaveAhead: [],
    today: null,
    startedAt: null,
    ...more,
  };
}

describe("who takes each task", () => {
  const list = data({ tasks: [task("1"), task("2", { others: ["d"] })] });

  it("waits until every task has somebody; one with others on it needs no pick", () => {
    expect(taskMoves(list, NO_CHOICE)).toBeNull();
    expect(taskMoves(data({ tasks: [task("2", { others: ["d"] })] }), NO_CHOICE)).toEqual([
      { taskId: "2", memberId: "d" },
    ]);
    expect(taskMoves(data(), NO_CHOICE)).toEqual([]);
  });

  it("one choice for all leaves a shared task with who is on it; a pick changes it", () => {
    expect(taskMoves(list, { ...NO_CHOICE, all: "a" })).toEqual([
      { taskId: "1", memberId: "a" },
      { taskId: "2", memberId: "d" },
    ]);
    const picks = { "2": "o" };
    expect(taskMoves(list, { all: "a", each: true, picks })?.[1]?.memberId).toBe("o");
    // "One choice for all" again: the picks count no more, as with the clients.
    expect(taskMoves(list, { all: "a", each: false, picks })?.[1]?.memberId).toBe("d");
  });

  it("a kept choice of somebody who can't take tasks any more counts as none", () => {
    expect(taskMoves(list, { ...NO_CHOICE, all: "gone" })).toBeNull();
    expect(taskMoves(list, { all: "", each: true, picks: { "1": "gone" } })).toBeNull();
  });

  it("offers whoever takes the client first, for that client's tasks only", () => {
    const ids = (one: LeavingTask, admin?: string) =>
      peopleFor(list, one, admin).map((person) => person.id);
    expect(ids(task("1", { clientId: "c" }), "a")).toEqual(["a", "o", "d"]);
    expect(ids(task("1", { clientId: "c" }))).toEqual(["o", "a", "d"]);
    expect(ids(task("1"), "a")).toEqual(["o", "a", "d"]);
  });
});

describe("what the window says", () => {
  it("late, but never while on hold or handed in", () => {
    const dueAt = "2026-12-22T12:00:00+05:30";
    expect(lateBy(task("1", { dueAt }), NOW)).toBe("4 days late");
    expect(lateBy(task("1", { dueAt, held: true }), NOW)).toBeNull();
    expect(lateBy(task("1", { dueAt, handedIn: true }), NOW)).toBeNull();
    expect(lateLine([task("1")], NOW)).toBeNull();
    expect(lateLine([task("1", { dueAt })], NOW)).toBe("1 is late.");
    expect(lateLine([task("1", { dueAt }), task("2", { dueAt })], NOW)).toBe("2 are late.");
  });

  it("a task's facts: its deadline, or a shoot's own day and time", () => {
    expect(taskFacts(task("1", { client: "Kite Toys", held: true }), TODAY)).toBe(
      "Due 30 Dec, 6 pm · Kite Toys · On hold",
    );
    const event = {
      date: "2026-12-29",
      startAt: "2026-12-29T14:00:00+05:30",
      endAt: "2026-12-29T16:00:00+05:30",
    };
    expect(taskFacts(task("1", { event }), TODAY)).toBe("Tue 29 Dec, 2\u00a0pm to 4\u00a0pm");
    expect(taskFacts(task("1", { event: { ...event, endAt: null } }), TODAY)).toBe(
      "Tue 29 Dec, at 2\u00a0pm",
    );
    expect(taskFacts(task("1", { event: { ...event, startAt: null, endAt: null } }), TODAY)).toBe(
      "Tue 29 Dec",
    );
  });

  it("who is on it too: takes it over, or keeps what they lead already; the Owner is you", () => {
    const led = task("1", { others: ["d"] });
    const kept = task("1", { others: ["d"], leads: false });
    const yours = task("1", { others: ["o"] });
    const list = data({ tasks: [led] });
    expect(sharedLine(list, led, "d")).toBe("Dev Patil is on it too and takes it over.");
    expect(sharedLine(list, kept, "d")).toBe("Dev Patil is on it too and keeps it.");
    expect(sharedLine(list, yours, "o")).toBe("You are on it too and take it over.");
    expect(sharedLine(list, led, "a")).toBeNull();
    expect(sharedSummary(list)).toBe("Dev Patil is on “Task 1” too and takes it over.");
    expect(sharedSummary(data({ tasks: [kept] }))).toBe(
      "Dev Patil is on “Task 1” too and keeps it.",
    );
    expect(sharedSummary(data({ tasks: [yours] }))).toBe(
      "You are on “Task 1” too and take it over.",
    );
    expect(sharedSummary(data({ tasks: [led, { ...kept, id: "2" }] }))).toBe(
      "2 go to the people who are on them too.",
    );
    expect(sharedSummary(data({ tasks: [task("1")] }))).toBeNull();
  });

  it("somebody booked or on leave at a shoot's time", () => {
    const one = task("1");
    const busy = (more: object) =>
      data({
        busy: [{ taskId: "1", memberId: "a", leave: null, startAt: null, endAt: null, ...more }],
      });
    const at = { startAt: "2026-12-29T13:00:00+05:30", endAt: "2026-12-29T15:00:00+05:30" };
    expect(busyLine(busy(at), one, "a")).toBe(
      "Asha Kulkarni is already booked 1\u00a0pm to 3\u00a0pm.",
    );
    expect(busyLine(busy({}), one, "a")).toBe("Asha Kulkarni is already booked that day.");
    expect(busyLine(busy({ leave: "leave" }), one, "a")).toBe(
      "Asha Kulkarni is on leave that day.",
    );
    expect(busyLine(busy({ leave: "comp_leave" }), one, "a")).toBe(
      "Asha Kulkarni is on leave that day.",
    );
    expect(busyLine(busy({ leave: "half_day" }), one, "a")).toBe(
      "Asha Kulkarni has a half day that day.",
    );
    expect(busyLine(busy({ ...at, memberId: "o" }), one, "o")).toMatch(/^You are already booked/);
    expect(busyLine(busy(at), one, "d")).toBeNull();
    expect(busyLine(busy(at), task("2"), "a")).toBeNull();
  });

  it("the checks, and what still waits, each with its place", () => {
    expect(checksLine("Ravi", 0)).toBeNull();
    expect(checksLine("Ravi", 1)).toBe("1 task Ravi was checking comes to you.");
    expect(checksLine("Ravi", 4)).toBe("4 tasks Ravi was checking come to you.");
    expect(waitingRows(data(), "m", TODAY)).toEqual([]);
    expect(
      waitingRows(
        data({
          days: 3,
          leaveRequests: 1,
          leavingEarly: 1,
          leftEarly: 1,
          notes: 1,
          claims: 2,
          claimsToPay: 1,
          compLeave: [{ days: "½ day", useBy: "2026-12-31" }],
          leaveAhead: [
            { from: "2027-01-12", to: "2027-01-13" },
            { from: "2027-01-20", to: "2027-01-20" },
          ],
        }),
        "m",
        TODAY,
      ).map((row) => [row.title, row.fact, row.href]),
    ).toEqual([
      ["Days to approve", "3", "/people/m/attendance"],
      ["Leave requests", "1", "/people/m/leave"],
      ["Leaving early", "1", "/approvals?all=attendance"],
      ["Left early, not answered", "1", "/approvals?all=attendance"],
      ["Extra work notes", "1", APPROVALS_IN_FULL],
      ["Claims to approve", "2", APPROVALS_IN_FULL],
      ["Claims to pay", "1", "/people/m/month"],
      ["Comp leave", "½ day, use by Thu 31 Dec", "/people/m/leave"],
      ["Approved leave", "Tue 12 Jan to Wed 13 Jan", "/people/m/leave"],
      ["Approved leave", "Wed 20 Jan", "/people/m/leave"],
    ]);
  });

  it("the waiting days open the month the oldest is in", () => {
    const href = (daysFrom: string) =>
      waitingRows(data({ days: 2, daysFrom }), "m", TODAY)[0]?.href;
    expect(href("2026-12-02")).toBe("/people/m/attendance");
    expect(href("2026-11-30")).toBe("/people/m/attendance?month=2026-11");
  });

  it("today's own day", () => {
    const at = "2026-12-26T09:52:00+05:30";
    expect(todayLine("Ravi", data({ today: "started", startedAt: at }), TODAY)).toBe(
      "Ravi is in since 9:52 am. If you do this now, the day gets no end time.",
    );
    expect(todayLine("Ravi", data({ today: "not_started" }), TODAY)).toBe(
      "Ravi hasn't started today. If you do this now, the day will have no record.",
    );
    expect(todayLine("Ravi", data({ today: "leave" }), TODAY)).toBe(
      "Ravi is on leave today. If you do this now, the day will have no record.",
    );
    expect(todayLine("Ravi", data(), TODAY)).toBeNull();
    expect(todayLine("Ravi", data({ today: "started", startedAt: at }), "2026-12-27")).toBe(
      "Ravi is in since yesterday, 9:52 am. If you do this now, the day gets no end time.",
    );
  });

  it("what moved", () => {
    expect(deactivatedWords({ clients: 0, freelancers: 0, tasks: 0 })).toBe("Deactivated");
    expect(deactivatedWords({ clients: 0, freelancers: 0, tasks: 1 })).toBe(
      "Deactivated · 1 task moved",
    );
    expect(deactivatedWords({ clients: 3, freelancers: 0, tasks: 7 })).toBe(
      "Deactivated · 3 clients and 7 tasks moved",
    );
    expect(deactivatedWords({ clients: 1, freelancers: 2, tasks: 7 })).toBe(
      "Deactivated · 1 client, 2 freelancers and 7 tasks moved",
    );
  });
});
