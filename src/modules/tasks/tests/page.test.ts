import { describe, expect, it } from "vitest";

import { istInstant } from "@/core/time";

import {
  briefFolds,
  chatLabel,
  earlierHandInLabel,
  moreSteps,
  newestCommentAt,
  nextStep,
  HISTORY_ARRIVAL,
  parseTaskView,
  relativeDeadline,
  reopenAfterHandIn,
  sendBacksByVersion,
  shownView,
  tickedOf,
  unreadCount,
  unreadLabel,
  viewQuery,
  whenAndWhere,
  WRITING_AS_SELF,
  writingAs,
} from "../domain/page";
import { taskActions, type TaskActions, type TaskViewer } from "../domain/task";
import type { PeopleIndex, Task, TaskAssignee, TaskState } from "../domain/types";

function task(overrides: Partial<Task> = {}): Task {
  return {
    id: "t",
    title: "Reel edit",
    description: null,
    taskTypeId: "normal",
    clientId: null,
    priority: "medium",
    dueAt: istInstant("2026-10-01", "18:00"),
    eventDate: null,
    eventStartAt: null,
    eventEndAt: null,
    location: null,
    purpose: null,
    state: "todo",
    approvingAdminId: "admin",
    adminStep: "required",
    createdBy: "admin",
    primaryOwnerId: "asha",
    lateReason: null,
    cancelledReason: null,
    customFields: {},
    submittedAt: null,
    submittedBy: null,
    submittedOnBehalfOf: null,
    adminApprovedAt: null,
    completedAt: null,
    cancelledAt: null,
    createdAt: "2026-09-28T04:30:00.000Z",
    reminderRules: [],
    templateId: null,
    heldAt: null,
    heldBy: null,
    holdReason: null,
    resumedAt: null,
    ...overrides,
  };
}

function assignee(memberId: string, overrides: Partial<TaskAssignee> = {}): TaskAssignee {
  return {
    memberId,
    isPrimary: false,
    assignedAt: "2026-09-28T04:30:00.000Z",
    acknowledgedAt: null,
    acknowledgedBy: null,
    removedAt: null,
    ...overrides,
  };
}

const NOTED = "2026-09-28T05:00:00.000Z";
const people: PeopleIndex = {
  asha: { name: "Asha Rao", engagement: "permanent", coordinatorId: null },
  kiran: { name: "Kiran Das", engagement: "permanent", coordinatorId: null },
  bala: { name: "Bala Freelance", engagement: "freelance", coordinatorId: "ravi" },
  ravi: { name: "Ravi Kumar", engagement: "permanent", coordinatorId: null },
};
const staff = (id: string, coordinates: string[] = []): TaskViewer => ({
  id,
  role: "staff",
  coordinates,
});
describe("relativeDeadline (Kickoff 4 decision 26)", () => {
  // Thursday 1 Oct 2026, 3 pm IST.
  const now = new Date(istInstant("2026-10-01", "15:00"));

  it("names the day relative to today in IST, and the distance", () => {
    expect(relativeDeadline(task(), now)).toEqual({
      label: "Due today 6 pm",
      relative: "in 3 h",
      overdue: false,
    });
    expect(relativeDeadline(task({ dueAt: istInstant("2026-10-02", "10:00") }), now)).toEqual({
      label: "Due tomorrow 10 am",
      relative: "in 19 h",
      overdue: false,
    });
    expect(relativeDeadline(task({ dueAt: istInstant("2026-10-05", "18:00") }), now).label).toBe(
      "Due Mon 6 pm",
    );
    expect(relativeDeadline(task({ dueAt: istInstant("2026-10-05", "18:00") }), now).relative).toBe(
      "in 4 days",
    );
    expect(relativeDeadline(task({ dueAt: istInstant("2026-10-12", "18:00") }), now).label).toBe(
      "Due Mon 12 Oct, 6 pm",
    );
    expect(relativeDeadline(task({ dueAt: istInstant("2027-01-05", "18:00") }), now).label).toBe(
      "Due Tue 5 Jan 2027, 6 pm",
    );
  });

  it("rounds as people say it: 2 h 50 min is 3 h", () => {
    expect(relativeDeadline(task({ dueAt: istInstant("2026-10-01", "17:50") }), now).relative).toBe(
      "in 3 h",
    );
    expect(relativeDeadline(task({ dueAt: istInstant("2026-10-01", "15:59") }), now).relative).toBe(
      "in 59 min",
    );
  });

  it("uses minutes under an hour, and the IST day across UTC midnight", () => {
    expect(relativeDeadline(task({ dueAt: istInstant("2026-10-01", "15:25") }), now).relative).toBe(
      "in 25 min",
    );
    // 00:30 IST on 2 Oct is still 1 Oct in UTC: it is tomorrow in IST.
    const late = new Date(istInstant("2026-10-01", "23:00"));
    expect(relativeDeadline(task({ dueAt: istInstant("2026-10-02", "00:30") }), late).label).toBe(
      "Due tomorrow 12:30 am",
    );
  });

  it("is overdue once the deadline has passed, and says by how much", () => {
    expect(relativeDeadline(task({ dueAt: istInstant("2026-10-01", "11:00") }), now)).toEqual({
      label: "Due today 11 am",
      relative: "overdue 4 h",
      overdue: true,
    });
    expect(relativeDeadline(task({ dueAt: istInstant("2026-09-30", "18:00") }), now)).toEqual({
      label: "Due yesterday 6 pm",
      relative: "overdue 21 h",
      overdue: true,
    });
    expect(relativeDeadline(task({ dueAt: istInstant("2026-09-25", "18:00") }), now).relative).toBe(
      "overdue 6 days",
    );
  });

  it("drops the distance on a completed or cancelled task, which is never overdue", () => {
    for (const state of ["completed", "cancelled"] as const) {
      expect(
        relativeDeadline(task({ state, dueAt: istInstant("2026-09-25", "18:00") }), now),
      ).toEqual({ label: "Due Fri 25 Sep, 6 pm", relative: null, overdue: false });
    }
  });
});

describe("nextStep and moreSteps: one step at a time (decision 26)", () => {
  const actionsFor = (
    state: TaskState,
    assignees: TaskAssignee[],
    viewer: TaskViewer,
    overrides: Partial<Task> = {},
  ): TaskActions => taskActions(task({ state, ...overrides }), assignees, people, viewer);

  it("goes Task Noted → Start work → Mark done for the primary owner", () => {
    const notNoted = actionsFor("todo", [assignee("asha", { isPrimary: true })], staff("asha"));
    expect(nextStep(notNoted)).toEqual({ kind: "note", acting: { onBehalfOf: null } });
    expect(moreSteps(notNoted, nextStep(notNoted))).toEqual(["done"]);

    const noted = actionsFor(
      "todo",
      [assignee("asha", { isPrimary: true, acknowledgedAt: NOTED })],
      staff("asha"),
    );
    expect(nextStep(noted)).toEqual({ kind: "start", acting: { onBehalfOf: null } });
    // Done may come straight from To do: it waits under ⋯.
    expect(moreSteps(noted, nextStep(noted))).toEqual(["done"]);

    const started = actionsFor(
      "in_progress",
      [assignee("asha", { isPrimary: true, acknowledgedAt: NOTED })],
      staff("asha"),
    );
    expect(nextStep(started)).toEqual({
      kind: "done",
      acting: { onBehalfOf: null },
      again: false,
      completes: false,
    });
    expect(moreSteps(started, nextStep(started))).toEqual([]);

    const back = actionsFor(
      "changes_requested",
      [assignee("asha", { isPrimary: true, acknowledgedAt: NOTED })],
      staff("asha"),
    );
    expect(nextStep(back)).toEqual({
      kind: "done",
      acting: { onBehalfOf: null },
      again: true,
      completes: false,
    });
  });

  it("gives another assignee Noted, then Start, and nothing once started", () => {
    const assignees = [
      assignee("asha", { isPrimary: true, acknowledgedAt: NOTED }),
      assignee("kiran"),
    ];
    const first = actionsFor("todo", assignees, staff("kiran"));
    expect(nextStep(first)).toEqual({ kind: "note", acting: { onBehalfOf: null } });
    expect(moreSteps(first, nextStep(first))).toEqual([]);
    const later = actionsFor(
      "in_progress",
      [assignees[0] as TaskAssignee, assignee("kiran", { acknowledgedAt: NOTED })],
      staff("kiran"),
    );
    expect(nextStep(later)).toBeNull();
  });

  it("lets a coordinator note for each freelancer in turn, then act for them", () => {
    const assignees = [assignee("bala", { isPrimary: true })];
    const coordinator = actionsFor("todo", assignees, staff("ravi", ["bala"]), {
      primaryOwnerId: "bala",
    });
    expect(nextStep(coordinator)).toEqual({ kind: "note", acting: { onBehalfOf: "bala" } });
    const noted = actionsFor(
      "todo",
      [assignee("bala", { isPrimary: true, acknowledgedAt: NOTED })],
      staff("ravi", ["bala"]),
      { primaryOwnerId: "bala" },
    );
    expect(nextStep(noted)).toEqual({ kind: "start", acting: { onBehalfOf: "bala" } });
  });

  it("gives the step's reviewer the review, and the Owner's way past a waiting Admin under ⋯", () => {
    const handedIn = [assignee("asha", { isPrimary: true, acknowledgedAt: NOTED })];
    const admin = actionsFor("submitted", handedIn, {
      id: "admin",
      role: "admin",
      coordinates: [],
    });
    expect(nextStep(admin)).toEqual({ kind: "review", step: "admin" });
    const owner = actionsFor("admin_approved", handedIn, {
      id: "owner",
      role: "owner",
      coordinates: [],
    });
    expect(nextStep(owner)).toEqual({ kind: "review", step: "owner" });

    const waiting = actionsFor("submitted", handedIn, {
      id: "owner",
      role: "owner",
      coordinates: [],
    });
    expect(nextStep(waiting)).toBeNull();
    expect(moreSteps(waiting, nextStep(waiting))).toEqual(["takeOver"]);
  });
});

describe("whenAndWhere: the first line's time and place (the final task page, 22 Dec 2026)", () => {
  // Thursday 1 Oct 2026, 3 pm IST.
  const now = new Date(istInstant("2026-10-01", "15:00"));
  const shoot = (overrides: Partial<Task> = {}) =>
    task({
      eventDate: "2026-10-01",
      eventStartAt: istInstant("2026-10-01", "10:00"),
      eventEndAt: istInstant("2026-10-01", "13:00"),
      location: " 14 Hill Road ",
      ...overrides,
    });

  it("says the deadline and how far it is", () => {
    expect(whenAndWhere(task(), now)).toEqual({
      event: null,
      place: null,
      deadline: { text: "Due today 6 pm · in 3 h", overdue: false },
      completedOn: null,
    });
    expect(whenAndWhere(task({ dueAt: istInstant("2026-10-02", "18:00") }), now).deadline).toEqual({
      text: "Due tomorrow 6 pm · in 1 day",
      overdue: false,
    });
    expect(whenAndWhere(task({ dueAt: istInstant("2026-09-30", "18:00") }), now).deadline).toEqual({
      text: "Due yesterday 6 pm · overdue 21 h",
      overdue: true,
    });
  });

  it("leads a shoot, visit or meeting with its day, time and place", () => {
    const line = whenAndWhere(shoot(), now);
    expect(line.event).toBe("Today · 10 am – 1 pm");
    expect(line.place).toBe("14 Hill Road");
    // Due at another moment than the event ends: both are worth knowing.
    expect(line.deadline?.text).toBe("Due today 6 pm · in 3 h");
    expect(whenAndWhere(shoot({ location: "  " }), now).place).toBeNull();
    // A place without an event is not on this line (the task has no day to be there).
    expect(whenAndWhere(task({ location: "Studio" }), now).place).toBeNull();
  });

  it("leaves the deadline out when the event ends then, unless it is late", () => {
    const ends = {
      dueAt: istInstant("2026-10-01", "17:00"),
      eventEndAt: istInstant("2026-10-01", "17:00"),
    };
    expect(whenAndWhere(shoot(ends), now).deadline).toBeNull();
    const late = new Date(istInstant("2026-10-01", "19:00"));
    expect(whenAndWhere(shoot(ends), late).deadline).toEqual({
      text: "Due today 5 pm · overdue 2 h",
      overdue: true,
    });
  });

  it("says an event's time once when it has only a start: it is an hour long, and due then", () => {
    const starts = {
      dueAt: istInstant("2026-10-02", "11:00"),
      eventDate: "2026-10-02",
      eventStartAt: istInstant("2026-10-02", "10:00"),
      eventEndAt: null,
    };
    const line = whenAndWhere(shoot(starts), now);
    expect(line.event).toBe("Tomorrow · 10 – 11 am");
    expect(line.deadline).toBeNull();
    // Work due at another time than it ends: both are said.
    const later = whenAndWhere(shoot({ ...starts, dueAt: istInstant("2026-10-02", "18:00") }), now);
    expect(later.deadline?.text).toBe("Due tomorrow 6 pm · in 1 day");
  });

  it("gives a completed task its day, and no date to meet", () => {
    const done = whenAndWhere(
      task({ state: "completed", completedAt: istInstant("2026-09-30", "20:00") }),
      now,
    );
    expect(done.deadline).toBeNull();
    expect(done.completedOn).toBe("30 Sep");
    // Another year's says so, as a deadline does.
    const old = task({ state: "completed", completedAt: istInstant("2025-12-31", "20:00") });
    expect(whenAndWhere(old, now).completedOn).toBe("31 Dec 2025");
    expect(whenAndWhere(task({ state: "cancelled" }), now)).toMatchObject({
      deadline: { text: "Due today 6 pm", overdue: false },
      completedOn: null,
    });
  });

  it("never calls a held task late", () => {
    const held = task({ dueAt: istInstant("2026-09-30", "18:00"), heldAt: NOTED });
    expect(whenAndWhere(held, now).deadline).toEqual({
      text: "Due yesterday 6 pm",
      overdue: false,
    });
  });
});

describe("briefFolds: what folds is known before the page is drawn", () => {
  it("folds a long brief, counting the lines written and the ones a long line takes", () => {
    expect(briefFolds("One line.", 80)).toBe(false);
    expect(briefFolds("1\n2\n3\n4\n5\n6", 80)).toBe(true);
    expect(briefFolds("x".repeat(80 * 5 + 1), 80)).toBe(true);
    expect(briefFolds(`${"x".repeat(81)}\n3\n\n5\n6`, 80)).toBe(true);
  });

  it("shows one line more than the fold whole: Show all would take as much room", () => {
    expect(briefFolds("1\n2\n3\n4\n5\n", 80)).toBe(false);
    expect(briefFolds("x".repeat(80 * 5), 80)).toBe(false);
  });

  it("answers for a phone and a laptop apart", () => {
    const text = "x".repeat(300);
    expect(briefFolds(text, 48)).toBe(true);
    expect(briefFolds(text, 85)).toBe(false);
  });
});

describe("the views (decisions 27, 32)", () => {
  it("lands on Work unless the address asks for another view", () => {
    expect(parseTaskView(null)).toBe("work");
    expect(parseTaskView("")).toBe("work");
    expect(parseTaskView("chat")).toBe("chat");
    // Activity is no longer a view (v1.8 sweep): an old ?tab=activity lands on Work, with the
    // header's History sheet open (HISTORY_ARRIVAL).
    expect(parseTaskView("activity")).toBe("work");
    expect(HISTORY_ARRIVAL).toEqual({ tab: "activity" });
    expect(parseTaskView("details")).toBe("details");
    expect(parseTaskView("history")).toBe("work");
  });

  it("falls back to Work where a view does not exist: Chat on a phone, Details on a desktop", () => {
    expect(shownView("chat", false)).toBe("work");
    expect(shownView("chat", true)).toBe("chat");
    expect(shownView("details", true)).toBe("work");
    expect(shownView("details", false)).toBe("details");
  });

  it("writes as the viewer again once the freelancer isn't theirs to write for", () => {
    expect(writingAs("asha", [{ id: "asha" }])).toBe("asha");
    expect(writingAs(WRITING_AS_SELF, [{ id: "asha" }])).toBe(WRITING_AS_SELF);
    expect(writingAs("asha", [{ id: "ravi" }])).toBe(WRITING_AS_SELF);
    expect(writingAs("asha", [])).toBe(WRITING_AS_SELF);
  });

  it("keeps the view in the query, leaving Work (the landing view) out", () => {
    expect(viewQuery("", "chat")).toBe("?tab=chat");
    expect(viewQuery("?tab=chat", "work")).toBe("");
    expect(viewQuery("?tab=chat&x=1", "details")).toBe("?tab=details&x=1");
  });
});

describe("unread comments (decision 28)", () => {
  const comments = [
    { authorId: "kiran", createdAt: "2026-10-01T04:00:00.000Z" },
    { authorId: "asha", createdAt: "2026-10-01T05:00:00.000Z" },
    { authorId: "ravi", createdAt: "2026-10-01T06:00:00.000Z" },
  ];

  it("counts the comments by someone else after the viewer's last read", () => {
    expect(unreadCount(comments, null, "asha")).toBe(2);
    expect(unreadCount(comments, "2026-10-01T04:30:00.000Z", "asha")).toBe(1);
    expect(unreadCount(comments, "2026-10-01T06:00:00.000Z", "asha")).toBe(0);
    expect(unreadCount([], null, "asha")).toBe(0);
  });

  it("never counts the viewer's own comments, and each member's reads are their own", () => {
    expect(unreadCount(comments, null, "ravi")).toBe(2);
    expect(unreadCount(comments, "2026-10-01T04:30:00.000Z", "kiran")).toBe(2);
  });

  it("marks up to the newest comment, and labels the count", () => {
    expect(newestCommentAt(comments)).toBe("2026-10-01T06:00:00.000Z");
    expect(newestCommentAt([])).toBeNull();
    expect(chatLabel(0)).toBe("Chat");
    expect(chatLabel(2)).toBe("Chat · 2 new");
    expect(unreadLabel(1)).toBe("1 new comment");
    expect(unreadLabel(3)).toBe("3 new comments");
  });
});

describe("a hand-in after a reopen (B5)", () => {
  const entry = (action: string, at: string, meta: Record<string, unknown> = {}) => ({
    entity: "tasks",
    action,
    at,
    meta,
  });
  const latest = { at: "2026-10-09T10:00:00Z" };

  it("is earlier work once the task is reopened after it, with the reopen's day and reason", () => {
    const reopen = reopenAfterHandIn(latest, [
      entry("reopened", "2026-10-16T06:00:00Z", { reason: " simple ", from_state: "completed" }),
      entry("completed", "2026-10-10T06:00:00Z"),
    ]);
    expect(reopen).toEqual({ at: "2026-10-16T06:00:00Z", reason: "simple" });
    expect(reopen && earlierHandInLabel(reopen)).toBe(
      'Handed in before · reopened 16 Oct: "simple"',
    );
  });

  it("stays the current hand-in when the reopen came before it, or there is none", () => {
    expect(reopenAfterHandIn(latest, [entry("reopened", "2026-10-08T06:00:00Z")])).toBeNull();
    expect(reopenAfterHandIn(latest, [entry("completed", "2026-10-10T06:00:00Z")])).toBeNull();
    expect(reopenAfterHandIn(null, [entry("reopened", "2026-10-16T06:00:00Z")])).toBeNull();
  });

  it("takes the latest reopen, and says nothing more without a reason", () => {
    const reopen = reopenAfterHandIn(latest, [
      entry("reopened", "2026-10-12T06:00:00Z", { reason: "first" }),
      entry("reopened", "2026-10-16T06:00:00Z"),
    ]);
    expect(reopen && earlierHandInLabel(reopen)).toBe("Handed in before · reopened 16 Oct");
  });
});

describe("sendBacksByVersion: each send-back on the version it sent back (v5.0)", () => {
  const v1 = { version: 1, at: "2026-12-18T05:00:00Z" };
  const v2 = { version: 2, at: "2026-12-18T07:00:00Z" };
  const rejected = (at: string, reason: string | null) => ({
    decision: "rejected" as const,
    reason,
    reviewerId: "admin",
    at,
  });

  it("puts a request on the last hand-in made before it", () => {
    expect(
      sendBacksByVersion([v2, v1], [rejected("2026-12-18T06:00:00Z", "Re-export the video")]),
    ).toEqual({ 1: { reviewerId: "admin", reason: "Re-export the video" } });
  });

  it("keeps each version's own request when there are several", () => {
    expect(
      sendBacksByVersion(
        [v1, v2],
        [rejected("2026-12-18T06:00:00Z", "First fix"), rejected("2026-12-18T08:00:00Z", "Second")],
      ),
    ).toEqual({
      1: { reviewerId: "admin", reason: "First fix" },
      2: { reviewerId: "admin", reason: "Second" },
    });
  });

  it("leaves out approvals, requests without a reason and requests before any hand-in", () => {
    expect(
      sendBacksByVersion(
        [v1],
        [
          { ...rejected("2026-12-18T06:00:00Z", "x"), decision: "approved" as const },
          rejected("2026-12-18T06:30:00Z", null),
          rejected("2026-12-18T04:00:00Z", "Too early"),
        ],
      ),
    ).toEqual({});
  });
});

describe("Request changes sends only ticks still in the list", () => {
  it("a file removed in Drive while the window is open goes with its tick", () => {
    expect(tickedOf([{ id: "a" }, { id: "c" }], new Set(["b", "c"]))).toEqual(["c"]);
    expect(tickedOf([{ id: "a" }], new Set(["b"]))).toEqual([]);
  });
});
