import { describe, expect, it } from "vitest";

import {
  ADMIN_NEEDS_YOU_EMPTY,
  adminScope,
  boardForGroup,
  clientCounts,
  eventsStrip,
  heldEmailsLine,
  leaveRisks,
  openTaskWords,
  leaveWindow,
  notNotedRisks,
  overdueRisks,
  OWNER_TODAY_EMPTY,
  parsePeopleGroup,
  RISKS_EMPTY,
  riskWords,
  sortRisks,
  spanWords,
  todaysTasks,
  todaysTasksLine,
  type Risk,
  type RiskTask,
  OWNER_MY_TASKS_SHOWN,
  ownerMyTasks,
} from "../domain/today";

const TODAY = "2026-10-07";
const NOW = new Date("2026-10-07T06:30:00.000Z"); // 12:00 IST

function task(id: string, over: Partial<RiskTask> = {}): RiskTask {
  return {
    id,
    title: id,
    state: "assigned",
    dueAt: "2026-10-08T12:30:00.000Z",
    primaryOwnerId: "asha",
    createdBy: "owner",
    approvingAdminId: null,
    assigneeIds: ["asha"],
    ...over,
  };
}

const person = (
  memberId: string,
  over: { endNotRecorded?: boolean; overtimeFlag?: boolean } = {},
) => ({
  memberId,
  endNotRecorded: false,
  overtimeFlag: false,
  ...over,
});

describe("the Owner's Today: the people on the card, the board by group (6.2; decision 24)", () => {
  const board = [
    { bucket: "waiting" as const, people: [person("w")] },
    { bucket: "not_chosen" as const, people: [person("n")] },
    {
      bucket: "present" as const,
      people: [
        person("fine"),
        person("late", { overtimeFlag: true }),
        person("open", { endNotRecorded: true }),
      ],
    },
    { bucket: "on_leave" as const, people: [person("away")] },
    { bucket: "absent" as const, people: [person("a")] },
  ];

  it("narrows the board to a group, or to the people whose end of day was not recorded", () => {
    expect(boardForGroup(board, "all").map((g) => [g.bucket, g.people.length])).toEqual([
      ["waiting", 1],
      ["not_chosen", 1],
      ["present", 3],
      ["on_leave", 1],
      ["absent", 1],
    ]);
    expect(boardForGroup(board, "present").map((g) => g.bucket)).toEqual(["present"]);
    expect(boardForGroup(board, "end_not_recorded")).toEqual([
      { bucket: "present", people: [person("open", { endNotRecorded: true })] },
    ]);
    expect(boardForGroup(board, "waiting")[0]?.people.map((p) => p.memberId)).toEqual(["w"]);
    expect(OWNER_TODAY_EMPTY).toBe("Nothing else needs you today.");
  });

  it("reads the board's group from the address, else everyone", () => {
    expect(parsePeopleGroup("present")).toBe("present");
    expect(parsePeopleGroup(["absent", "x"])).toBe("absent");
    expect(parsePeopleGroup("nope")).toBe("all");
    expect(parsePeopleGroup(undefined)).toBe("all");
  });
});

describe("today's tasks (decision 6)", () => {
  it("counts the open tasks due today and those handed in", () => {
    const open = [
      { dueAt: "2026-10-07T12:30:00.000Z", state: "assigned" },
      { dueAt: "2026-10-07T12:30:00.000Z", state: "submitted" },
      { dueAt: "2026-10-07T13:00:00.000Z", state: "admin_approved" },
      { dueAt: "2026-10-08T12:30:00.000Z", state: "submitted" },
    ];
    expect(todaysTasks(open, TODAY)).toEqual({ due: 3, handedIn: 2 });
    expect(todaysTasksLine({ due: 3, handedIn: 2 })).toBe("3 due today · 2 handed in");
    expect(todaysTasksLine({ due: 0, handedIn: 0 })).toBe("Nothing due today");
  });
});

describe("Overdue and risks (decision 6) and Issues (decision 10)", () => {
  it("counts overdue work still with its people, never a task handed in or finished", () => {
    const risks = overdueRisks(
      [
        task("late", { dueAt: "2026-10-07T05:00:00.000Z" }),
        task("handed-in", { dueAt: "2026-10-07T05:00:00.000Z", state: "submitted" }),
        task("done", { dueAt: "2026-10-07T05:00:00.000Z", state: "completed" }),
        task("ahead"),
      ],
      NOW,
    );
    expect(risks.map((r) => ("taskId" in r ? r.taskId : ""))).toEqual(["late"]);
  });

  it("groups not-noted rows per task, longest first, and drops tasks not on screen", () => {
    const risks = notNotedRisks(
      [
        { taskId: "t", memberId: "b", since: "2026-10-06T10:00:00.000Z" },
        { taskId: "t", memberId: "a", since: "2026-10-06T08:00:00.000Z" },
        { taskId: "gone", memberId: "a", since: "2026-10-06T08:00:00.000Z" },
      ],
      new Map([["t", "Reel 4"]]),
    );
    expect(risks).toEqual([
      {
        kind: "not_noted",
        taskId: "t",
        title: "Reel 4",
        waiting: [
          { memberId: "a", since: "2026-10-06T08:00:00.000Z" },
          { memberId: "b", since: "2026-10-06T10:00:00.000Z" },
        ],
      },
    ]);
  });

  it("finds an assignee on approved leave on the deadline day, never a pending request", () => {
    const leave = [
      { memberId: "asha", day: "2026-10-08", leave: "leave" },
      { memberId: "ravi", day: "2026-10-08", leave: "requested" },
      { memberId: "kiran", day: "2026-10-07", leave: "half_day" },
    ];
    const tasks = [
      task("asha-tomorrow"),
      task("ravi-tomorrow", { assigneeIds: ["ravi"] }),
      task("kiran-today", { assigneeIds: ["kiran"], dueAt: "2026-10-07T12:00:00.000Z" }),
      task("asha-done", { state: "completed" }),
    ];
    const owner = leaveRisks(tasks, leave, { from: TODAY, to: "2026-10-08", eventDays: false });
    expect(owner.map((r) => ("taskId" in r ? r.taskId : ""))).toEqual([
      "asha-tomorrow",
      "kiran-today",
    ]);
    expect(owner[1]).toMatchObject({ kind: "on_leave", leave: "half_day", on: "due" });
  });

  it("the Admin's Issues also check the event's day, within the window", () => {
    const leave = [{ memberId: "asha", day: "2026-10-20", leave: "comp_leave" }];
    const event = task("shoot", { dueAt: "2026-10-25T12:00:00.000Z", eventDate: "2026-10-20" });
    expect(leaveWindow([event], TODAY)).toEqual({ from: TODAY, to: "2026-10-25" });
    const issues = leaveRisks([event], leave, { from: TODAY, to: "2026-10-25", eventDays: true });
    expect(issues).toMatchObject([{ kind: "on_leave", on: "event", date: "2026-10-20" }]);
    expect(leaveRisks([event], leave, { from: TODAY, to: "2026-10-25", eventDays: false })).toEqual(
      [],
    );
  });

  it("keeps the leave window inside 62 days", () => {
    expect(leaveWindow([task("far", { dueAt: "2027-01-01T12:00:00.000Z" })], TODAY)).toEqual({
      from: TODAY,
      to: TODAY,
    });
  });

  it("scopes an Admin's Issues to the open tasks they created or approve (5.4's scope)", () => {
    const tasks = [
      task("made", { createdBy: "admin" }),
      task("approves", { approvingAdminId: "admin" }),
      task("other"),
      task("made-done", { createdBy: "admin", state: "cancelled" }),
    ];
    expect(adminScope(tasks, "admin").map((t) => t.id)).toEqual(["made", "approves"]);
  });

  it("sorts overdue, not noted, leave, then unreachable; no score", () => {
    const risks: Risk[] = [
      { kind: "unreachable", memberId: "z", name: "Zoya", openTasks: 1 },
      {
        kind: "on_leave",
        taskId: "l",
        title: "L",
        memberId: "a",
        date: TODAY,
        leave: "leave",
        on: "due",
      },
      {
        kind: "overdue",
        taskId: "o2",
        title: "O2",
        dueAt: "2026-10-06T00:00:00.000Z",
        ownerId: "a",
      },
      {
        kind: "not_noted",
        taskId: "n",
        title: "N",
        waiting: [{ memberId: "a", since: "2026-10-06T00:00:00.000Z" }],
      },
      {
        kind: "overdue",
        taskId: "o1",
        title: "O1",
        dueAt: "2026-10-05T00:00:00.000Z",
        ownerId: "a",
      },
      { kind: "unreachable", memberId: "a", name: "Asha", openTasks: 2 },
    ];
    expect(sortRisks(risks).map((r) => ("taskId" in r ? r.taskId : r.name))).toEqual([
      "o1",
      "o2",
      "n",
      "l",
      "Asha",
      "Zoya",
    ]);
    expect(RISKS_EMPTY).toBe("Nothing overdue.");
    expect(ADMIN_NEEDS_YOU_EMPTY).toBe("Nothing needs you right now.");
  });

  it("words each risk as a chip plus plain text, and links it (PP-today-5)", () => {
    const context = {
      nameOf: (id: string) => (id === "a" ? "Asha" : "Ravi"),
      today: TODAY,
      now: NOW,
    };
    expect(
      riskWords(
        {
          kind: "overdue",
          taskId: "o",
          title: "Reel",
          dueAt: "2026-10-07T03:30:00.000Z",
          ownerId: "a",
        },
        context,
      ),
    ).toEqual({
      title: "Reel",
      detail: "Asha",
      chip: "3 h late",
      fact: "3 h late",
      tone: "danger",
      href: "/tasks/o",
      icon: "overdue",
    });
    expect(
      riskWords(
        {
          kind: "not_noted",
          taskId: "n",
          title: "Shoot",
          waiting: [
            { memberId: "a", since: "2026-10-06T06:30:00.000Z" },
            { memberId: "r", since: "2026-10-06T08:30:00.000Z" },
          ],
        },
        context,
      ),
    ).toMatchObject({
      detail: "Asha and 1 more hasn't noted it",
      chip: "Not noted · 24 h",
      // The Owner's line names who, and how many more (put back 23 Dec 2026).
      fact: "Asha +1 not noted · 24 h",
      tone: "attention",
      icon: "not_noted",
    });
    expect(
      riskWords(
        {
          kind: "on_leave",
          taskId: "l",
          title: "Edit",
          memberId: "r",
          date: "2026-10-08",
          leave: "half_day",
          on: "due",
        },
        context,
      ),
    ).toMatchObject({
      detail: "Ravi is on a half day tomorrow, the day it's due",
      chip: "Half day",
      // One line on the Owner's Today: who and when, never "On leave" with no day (22 Dec 2026).
      fact: "Ravi on a half day tomorrow",
    });
    expect(
      riskWords(
        {
          kind: "on_leave",
          taskId: "l",
          title: "Edit",
          memberId: "r",
          date: "2026-10-12",
          leave: "leave",
          on: "event",
        },
        context,
      ),
    ).toMatchObject({
      detail: "Ravi is on leave on Mon 12 Oct, the day of the event",
      fact: "Ravi on leave on Mon 12 Oct",
    });
    expect(
      riskWords({ kind: "unreachable", memberId: "a", name: "Asha", openTasks: 3 }, context),
    ).toMatchObject({
      title: "Asha",
      detail: "No notification has reached them for 2 days · 3 open tasks",
      chip: "Can't be reached",
      // The work at stake is on no other page: it stays on the row.
      fact: "Can't be reached · 3 open tasks",
      tone: "attention",
      icon: "unreachable",
      href: "/settings/notifications",
    });
    expect(spanWords(47.9)).toBe("47 h");
    expect(spanWords(50)).toBe("2 days");
  });

  it("names the limit that held emails back, and nothing at zero (decision 23)", () => {
    expect(heldEmailsLine({ orgCap: 0, memberCap: 0 })).toBeNull();
    expect(heldEmailsLine({ orgCap: 0, memberCap: 1 })).toEqual({
      title: "1 email held back today",
      fact: "By the per-person limit (change it in Thresholds)",
    });
    expect(heldEmailsLine({ orgCap: 4, memberCap: 0 })).toEqual({
      title: "4 emails held back today",
      fact: "By the email plan's limit, which can't be changed here",
    });
    expect(heldEmailsLine({ orgCap: 3, memberCap: 2 })).toEqual({
      title: "5 emails held back today",
      fact: "2 by the per-person limit (change it in Thresholds) · 3 by the email plan's, which can't be changed here",
    });
  });
});

describe("the events strip (decision 12)", () => {
  const ev = (id: string, eventDate: string) => ({
    id,
    title: id,
    eventDate,
    eventStartAt: null,
    location: null,
    assigneeIds: [],
  });

  it("shows today and the next six days, at most five rows, then the rest as hidden", () => {
    const events = [
      ev("a", "2026-10-07"),
      ev("b", "2026-10-07"),
      ev("c", "2026-10-09"),
      ev("d", "2026-10-10"),
      ev("e", "2026-10-11"),
      ev("f", "2026-10-12"),
      ev("beyond", "2026-10-14"),
    ];
    const strip = eventsStrip({
      events,
      holidays: [{ date: "2026-10-08", name: "Holiday" }],
      leave: null,
      today: TODAY,
    });
    expect(strip.days.map((d) => [d.date, d.holiday, d.events.map((e) => e.id)])).toEqual([
      ["2026-10-07", null, ["a", "b"]],
      ["2026-10-08", "Holiday", []],
      ["2026-10-09", null, ["c"]],
      ["2026-10-10", null, ["d"]],
    ]);
    expect(strip.hidden).toBe(2);
    expect(strip.days.every((d) => d.onLeave === null)).toBe(true);
  });

  it("gives the Owner N on leave per day (approved only), a day of leave alone included", () => {
    const strip = eventsStrip({
      events: [],
      holidays: [],
      leave: [
        { memberId: "a", day: "2026-10-09", leave: "leave" },
        { memberId: "b", day: "2026-10-09", leave: "half_day" },
        { memberId: "c", day: "2026-10-09", leave: "requested" },
      ],
      today: TODAY,
    });
    expect(strip.days).toEqual([{ date: "2026-10-09", holiday: null, events: [], onLeave: 2 }]);
  });
});

describe("the Admin's clients (decision 9)", () => {
  it("counts each client's open and overdue labelled tasks", () => {
    const counts = clientCounts(
      [{ id: "c1" }, { id: "c2" }],
      [
        { clientId: "c1", state: "todo", dueAt: "2026-10-06T00:00:00.000Z" },
        { clientId: "c1", state: "in_progress", dueAt: "2026-10-09T00:00:00.000Z" },
        { clientId: "c1", state: "completed", dueAt: "2026-10-01T00:00:00.000Z" },
        // v3.1 one truth: handed in past its deadline is waiting for a decision, never overdue.
        { clientId: "c1", state: "submitted", dueAt: "2026-10-01T00:00:00.000Z" },
        { clientId: null, state: "todo", dueAt: "2026-10-01T00:00:00.000Z" },
      ],
      NOW,
    );
    expect(counts.map((c) => [c.client.id, c.open, c.overdue])).toEqual([
      ["c1", 3, 1],
      ["c2", 0, 0],
    ]);
    expect([0, 1, 3].map(openTaskWords)).toEqual(["0 open tasks", "1 open task", "3 open tasks"]);
  });
});

describe("the Owner's My tasks (6b.2, decision 24: exceptions only)", () => {
  const NOW = new Date("2026-10-15T06:30:00.000Z"); // 12:00 IST
  const TODAY = "2026-10-15";
  const row = (
    id: string,
    dueAt: string,
    state = "todo",
    on = "o",
    removedAt: string | null = null,
  ) => ({
    id,
    state,
    dueAt,
    assignees: [{ memberId: on, removedAt }],
  });

  it("lists the open tasks the Owner is on that are overdue or due today, by deadline", () => {
    const open = [
      row("today", "2026-10-15T12:30:00.000Z"),
      row("overdue", "2026-10-14T12:30:00.000Z", "in_progress"),
      row("tomorrow", "2026-10-15T19:00:00.000Z"),
      row("someone-else", "2026-10-14T12:30:00.000Z", "todo", "k"),
      row("removed", "2026-10-14T12:30:00.000Z", "todo", "o", "2026-10-14T00:00:00.000Z"),
      row("with-reviewers", "2026-10-14T12:30:00.000Z", "submitted"),
      row("back", "2026-10-15T08:00:00.000Z", "changes_requested"),
    ];
    const mine = ownerMyTasks(open, "o", NOW, TODAY);
    expect(mine.rows.map((task) => task.id)).toEqual(["overdue", "back", "today"]);
    expect(mine.total).toBe(3);
  });

  it("shows at most three rows and counts the rest; nothing when there is none", () => {
    const open = ["a", "b", "c", "d"].map((id, i) => row(id, `2026-10-14T0${i}:00:00.000Z`));
    const mine = ownerMyTasks(open, "o", NOW, TODAY);
    expect(mine.rows).toHaveLength(OWNER_MY_TASKS_SHOWN);
    expect(mine.total).toBe(4);
    expect(ownerMyTasks([], "o", NOW, TODAY)).toEqual({ rows: [], total: 0 });
  });
});
