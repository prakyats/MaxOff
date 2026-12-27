import { describe, expect, it } from "vitest";

import {
  isOverdue,
  joinNames,
  lateLabel,
  lateReasonNow,
  lateReasonsByVersion,
  latestChangeRequest,
  notNotedLine,
  othersOn,
  pairName,
  remindAgainAt,
  remindAgainLabel,
  remindWho,
  reviewerName,
  routeLine,
  standingLine,
  stateLabel,
  taskActions,
  taskAfter,
  type TaskViewer,
} from "../domain/task";
import type { PeopleIndex, Task, TaskAssignee, TaskState } from "../domain/types";

function task(overrides: Partial<Task> = {}): Task {
  return {
    id: "t",
    title: "Reel edit",
    description: null,
    taskTypeId: "normal",
    clientId: null,
    priority: "medium",
    dueAt: "2026-10-03T12:30:00.000Z",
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
    createdAt: "2026-10-01T04:30:00.000Z",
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
    assignedAt: "2026-10-01T04:30:00.000Z",
    acknowledgedAt: null,
    acknowledgedBy: null,
    removedAt: null,
    ...overrides,
  };
}

const PEOPLE: PeopleIndex = {
  asha: { name: "Asha", engagement: "freelance", coordinatorId: "ravi" },
  ravi: { name: "Ravi", engagement: "permanent", coordinatorId: null },
  meera: { name: "Meera", engagement: "permanent", coordinatorId: null },
  admin: { name: "Local Admin", engagement: "permanent", coordinatorId: null },
};

const OWNER: TaskViewer = { id: "owner", role: "owner", coordinates: [] };
const ADMIN: TaskViewer = { id: "admin", role: "admin", coordinates: [] };
const RAVI: TaskViewer = { id: "ravi", role: "staff", coordinates: ["asha"] };
const MEERA: TaskViewer = { id: "meera", role: "staff", coordinates: [] };

const TEAM = [assignee("asha", { isPrimary: true }), assignee("meera")];

describe("what a viewer may do (4.4; PERMISSIONS §3, ADR-0013)", () => {
  it("offers each assignee Task Noted, and a coordinator Noted for their freelancer", () => {
    expect(taskActions(task(), TEAM, PEOPLE, MEERA).note).toEqual([{ onBehalfOf: null }]);
    expect(taskActions(task(), TEAM, PEOPLE, RAVI).note).toEqual([{ onBehalfOf: "asha" }]);
    // A former coordinator (no longer coordinating) gets nothing.
    expect(taskActions(task(), TEAM, PEOPLE, { ...RAVI, coordinates: [] }).note).toEqual([]);
    const noted = [
      assignee("asha", { isPrimary: true, acknowledgedAt: "x", acknowledgedBy: "ravi" }),
    ];
    expect(taskActions(task(), noted, PEOPLE, RAVI).note).toEqual([]);
  });

  it("lets only the primary owner (or their coordinator) mark it done, until it is submitted", () => {
    expect(taskActions(task(), TEAM, PEOPLE, MEERA).done).toBeNull();
    expect(taskActions(task(), TEAM, PEOPLE, RAVI).done).toEqual({
      onBehalfOf: "asha",
      again: false,
      completes: false,
    });
    expect(taskActions(task({ state: "changes_requested" }), TEAM, PEOPLE, RAVI).done).toEqual({
      onBehalfOf: "asha",
      again: true,
      completes: false,
    });
    for (const state of ["submitted", "admin_approved", "completed", "cancelled"] as TaskState[]) {
      const actions = taskActions(task({ state }), TEAM, PEOPLE, RAVI);
      expect(actions.done, state).toBeNull();
      expect(actions.tick, state).toBeNull();
    }
  });

  describe("whose part of the hand-in they handle", () => {
    const HELPING = [assignee("meera", { isPrimary: true }), assignee("asha")];
    const meeras = task({ primaryOwnerId: "meera" });

    it("is their own for someone on the task, and only the primary owner's part marks it done", () => {
      expect(taskActions(meeras, HELPING, PEOPLE, MEERA).handin).toEqual({
        onBehalfOf: null,
        marksDone: true,
      });
      expect(taskActions(task(), TEAM, PEOPLE, MEERA).handin).toEqual({
        onBehalfOf: null,
        marksDone: false,
      });
    });

    it("is the freelancer's for their coordinator: the primary owner's, or a helper's", () => {
      expect(taskActions(task(), TEAM, PEOPLE, RAVI).handin).toEqual({
        onBehalfOf: "asha",
        marksDone: true,
      });
      expect(taskActions(meeras, HELPING, PEOPLE, RAVI).handin).toEqual({
        onBehalfOf: "asha",
        marksDone: false,
      });
    });

    it("stays the freelancer's on hold and once handed in, when nobody may mark it done", () => {
      for (const now of [
        task({ heldAt: "2026-10-02T04:30:00.000Z" }),
        task({ state: "submitted" }),
      ]) {
        const actions = taskActions(now, TEAM, PEOPLE, RAVI);
        expect(actions.done).toBeNull();
        expect(actions.handin).toEqual({ onBehalfOf: "asha", marksDone: true });
      }
    });

    it("is their own for a coordinator who is on the task too, unless they mark it done for them", () => {
      const both = (rows: TaskAssignee[]) => [...rows, assignee("ravi")];
      expect(taskActions(meeras, both(HELPING), PEOPLE, RAVI).handin).toEqual({
        onBehalfOf: null,
        marksDone: false,
      });
      expect(taskActions(task(), both(TEAM), PEOPLE, RAVI).handin).toEqual({
        onBehalfOf: "asha",
        marksDone: true,
      });
    });
  });

  it("gives the Admin step to the approving Admin, never to one on the task, and the last to the Owner", () => {
    const submitted = task({ state: "submitted" });
    expect(taskActions(submitted, TEAM, PEOPLE, ADMIN).review).toBe("admin");
    expect(taskActions(submitted, [...TEAM, assignee("admin")], PEOPLE, ADMIN).review).toBeNull();
    // Kickoff 4 decision 34: coordinating Asha, a freelancer on the task, counts as being on it.
    expect(
      taskActions(submitted, TEAM, PEOPLE, { ...ADMIN, coordinates: ["asha"] }).review,
    ).toBeNull();
    expect(taskActions(submitted, TEAM, PEOPLE, OWNER).review).toBeNull();
    expect(taskActions(submitted, TEAM, PEOPLE, OWNER).takeOver).toBe(true);
    expect(taskActions(task({ state: "admin_approved" }), TEAM, PEOPLE, OWNER).review).toBe(
      "owner",
    );
    expect(taskActions(task({ state: "admin_approved" }), TEAM, PEOPLE, ADMIN).review).toBeNull();
  });

  it("lets the creator, the approving Admin and the Owner manage it, and no other Admin", () => {
    const other: TaskViewer = { id: "other-admin", role: "admin", coordinates: [] };
    expect(taskActions(task(), TEAM, PEOPLE, ADMIN).manage).toEqual({
      edit: true,
      cancel: true,
      reopen: false,
      stages: true,
    });
    expect(taskActions(task(), TEAM, PEOPLE, other).manage.edit).toBe(false);
    expect(taskActions(task({ state: "completed" }), TEAM, PEOPLE, OWNER).manage).toEqual({
      edit: false,
      cancel: false,
      reopen: true,
      stages: false,
    });
    expect(taskActions(task(), TEAM, PEOPLE, MEERA).manage.edit).toBe(false);
    expect(taskActions(task(), TEAM, PEOPLE, OWNER).changeApprover).toBe(true);
    expect(taskActions(task(), TEAM, PEOPLE, ADMIN).changeApprover).toBe(false);
  });

  it("lets a coordinator start, tick and comment for their freelancer", () => {
    const actions = taskActions(task(), TEAM, PEOPLE, RAVI);
    expect(actions.start).toEqual({ onBehalfOf: "asha" });
    expect(actions.tick).toEqual({ onBehalfOf: "asha" });
    expect(actions.commentFor).toEqual(["asha"]);
    expect(taskActions(task({ state: "in_progress" }), TEAM, PEOPLE, RAVI).start).toBeNull();
  });
});

describe("the task at a glance", () => {
  const nameOf = (id: string) => (id === "meera" ? "you" : (PEOPLE[id]?.name ?? "someone"));

  const noted = TEAM.map((a) => ({ ...a, acknowledgedAt: "x", acknowledgedBy: a.memberId }));

  it("says who holds it, without the chip's own word", () => {
    expect(standingLine(task(), TEAM, nameOf)).toBe("Waiting for Asha and you to note it");
    expect(standingLine(task(), noted, nameOf)).toBe("Asha marks it done");
    expect(standingLine(task({ state: "in_progress" }), noted, nameOf)).toBe("Asha marks it done");
    expect(standingLine(task({ state: "submitted" }), TEAM, nameOf)).toBe(
      "Waiting for Local Admin to check it",
    );
    expect(standingLine(task({ state: "admin_approved" }), TEAM, nameOf)).toBe(
      "Waiting for the Owner's approval",
    );
    expect(standingLine(task({ state: "changes_requested" }), TEAM, nameOf)).toBe("Back with Asha");
  });

  it("says that whoever leads it has left, and what to do for who can", () => {
    expect(standingLine(task(), TEAM, nameOf, "choose")).toBe(
      "Asha has left. Choose who leads it.",
    );
    expect(standingLine(task({ state: "changes_requested" }), noted, nameOf, "say")).toBe(
      "Asha has left.",
    );
    // Handed in: the reviewers have it.
    expect(standingLine(task({ state: "admin_approved" }), TEAM, nameOf, "choose")).toBe(
      "Waiting for the Owner's approval",
    );
    expect(standingLine(task({ state: "completed" }), noted, nameOf, "choose")).toBeNull();
  });

  it("speaks to the viewer who marks it done, and says nothing of a finished task", () => {
    expect(standingLine(task({ primaryOwnerId: "meera" }), noted, nameOf)).toBe("You mark it done");
    expect(standingLine(task({ state: "completed" }), noted, nameOf)).toBeNull();
    expect(standingLine(task({ state: "cancelled" }), noted, nameOf)).toBeNull();
  });

  it("names whoever else hasn't noted it, for someone with a step of their own", () => {
    const missing = (team: TaskAssignee[], viewer = MEERA) =>
      notNotedLine(othersOn(team, viewer), nameOf);
    expect(missing(TEAM)).toBe("Asha hasn't noted it");
    expect(missing([...TEAM, assignee("ravi")])).toBe("2 haven't noted it");
    expect(missing(noted)).toBeNull();
    // The viewer's own Task Noted is their button, not a line about them.
    expect(missing([assignee("meera")])).toBeNull();
    // Someone taken off the task is nobody to wait for.
    expect(missing([assignee("asha", { removedAt: "x" })])).toBeNull();
    // Their own freelancer's is their button too ("Noted for Asha").
    expect(missing([assignee("asha"), assignee("ravi")], RAVI)).toBeNull();
    expect(missing([...TEAM, assignee("admin")], RAVI)).toBe("2 haven't noted it");
  });

  it("gives the late reason of the version now with the reviewers, never an earlier one's", () => {
    const entry = (action: string, at: string, meta: Record<string, unknown> = {}) => ({
      entity: "tasks",
      action,
      at,
      meta,
    });
    const late = task({ lateReason: "The client sent the footage late" });
    const first = entry("submitted", "2026-10-04T04:30:00.000Z", { version: 1, late: true });
    const second = entry("submitted", "2026-10-06T04:30:00.000Z", { version: 2, late: false });
    expect(lateReasonNow(late, [first])).toBe("The client sent the footage late");
    // Sent back with a new deadline and handed in on time: the old reason isn't this version's.
    expect(lateReasonNow(late, [second, entry("changes_requested", "x"), first])).toBeNull();
    // The Owner's own task completes on Done; the final approval says nothing of late.
    const owners = entry("completed", "2026-10-07T04:30:00.000Z", {
      step: "owner_done",
      late: true,
    });
    const approved = entry("completed", "2026-10-08T04:30:00.000Z", { step: "owner" });
    expect(lateReasonNow(late, [approved, owners, second])).toBe(
      "The client sent the footage late",
    );
    // A long history read that stops before the hand-in leaves it as the task has it.
    expect(lateReasonNow(late, [approved])).toBe("The client sent the footage late");
    expect(lateReasonNow(task(), [first])).toBeNull();
  });

  it("keeps each version's own late reason, from its line of the history", () => {
    const entry = (
      version: number,
      day: number,
      late: boolean,
      reason?: string,
      action = "submitted",
    ) => ({
      entity: "tasks",
      action,
      at: `2026-10-0${day}T04:30:00.000Z`,
      new: reason === undefined ? { state: "submitted" } : { late_reason: reason },
      meta: { version, late },
    });
    // The history is read newest first.
    expect(
      lateReasonsByVersion([
        entry(4, 9, true, " The export failed ", "completed"),
        // The same words as before: a line keeps only what changed.
        entry(3, 8, true),
        entry(2, 6, false),
        entry(1, 4, true, "The client sent the footage late"),
      ]),
    ).toEqual({
      1: "The client sent the footage late",
      3: "The client sent the footage late",
      4: "The export failed",
    });
    expect(lateReasonsByVersion([entry(1, 4, false), entry(2, 6, true)])).toEqual({});
    expect(lateReasonsByVersion([])).toEqual({});
  });

  it("knows where an answered step leaves the task, before the refreshed page is in", () => {
    const after = (
      overrides: Parameters<typeof task>[0],
      step: Parameters<typeof taskAfter>[3],
      by: Partial<Parameters<typeof taskAfter>[4]> = {},
      team = TEAM,
      people = PEOPLE,
    ) => {
      const { state, adminStep } = taskAfter(task(overrides), team, people, step, {
        completes: false,
        review: null,
        ...by,
      });
      return { state, adminStep };
    };
    expect(after({ state: "submitted" }, "approved", { review: "admin" })).toEqual({
      state: "admin_approved",
      adminStep: "required",
    });
    expect(after({ state: "admin_approved" }, "approved", { review: "owner" }).state).toBe(
      "completed",
    );
    expect(after({ state: "submitted" }, "rejected", { review: "admin" }).state).toBe(
      "changes_requested",
    );
    expect(after({ state: "in_progress" }, "done")).toEqual({
      state: "submitted",
      adminStep: "required",
    });
    // No approving Admin, or one who is on the task: straight to the Owner (WORKFLOWS §3.1).
    expect(after({ state: "in_progress", approvingAdminId: null }, "done")).toEqual({
      state: "admin_approved",
      adminStep: "skipped",
    });
    expect(after({ state: "in_progress" }, "done", {}, [...TEAM, assignee("admin")]).state).toBe(
      "admin_approved",
    );
    // So does one whose approver coordinates a freelancer on it (Kickoff 4 decision 34).
    expect(after({ state: "in_progress", approvingAdminId: "ravi" }, "done")).toEqual({
      state: "admin_approved",
      adminStep: "skipped",
    });
    const handedOver = { ...PEOPLE, asha: { ...PEOPLE.asha!, coordinatorId: "admin" } };
    expect(
      after({ state: "in_progress", approvingAdminId: "ravi" }, "done", {}, TEAM, handedOver).state,
    ).toBe("submitted");
    // The Owner's own task completes on Done (6b.2).
    expect(after({ state: "in_progress" }, "done", { completes: true }).state).toBe("completed");
  });

  it("names the approval route, and a skipped Admin step", () => {
    const nameOfAdmin = (id: string) => PEOPLE[id]?.name ?? "someone";
    expect(routeLine(task(), TEAM, PEOPLE, nameOfAdmin)).toBe(
      "Local Admin checks it, then the Owner approves it",
    );
    const direct = task({ approvingAdminId: null, adminStep: "none" });
    expect(routeLine(direct, TEAM, PEOPLE, nameOfAdmin)).toBe("The Owner approves it");
    const helping = [...TEAM, assignee("admin")];
    expect(routeLine(task(), helping, PEOPLE, nameOfAdmin)).toMatch(/no Admin check/);
    // Known before it is handed in, for a freelancer's coordinator too.
    expect(routeLine(task({ approvingAdminId: "ravi" }), TEAM, PEOPLE, nameOfAdmin)).toBe(
      "The Owner approves it (Ravi is on the task, so no Admin check)",
    );
  });

  it("reads the state by its Admin step, and overdue from the clock", () => {
    expect(stateLabel(task({ state: "admin_approved", adminStep: "required" }))).toBe("Checked");
    expect(stateLabel(task({ state: "admin_approved", adminStep: "none" }))).toBe(
      "Waiting for approval",
    );
    // The final approver (the Owner) reads what it asks of them (owner 2026-10-09).
    const owner = { finalApprover: true };
    expect(stateLabel(task({ state: "admin_approved", adminStep: "required" }), owner)).toBe(
      "Admin approved · needs you",
    );
    expect(stateLabel(task({ state: "admin_approved", adminStep: "none" }), owner)).toBe(
      "Needs you",
    );
    expect(stateLabel(task({ state: "admin_approved", adminStep: "skipped" }), owner)).toBe(
      "Needs you",
    );
    // Every other state reads the same for everyone.
    expect(stateLabel(task({ state: "submitted" }), owner)).toBe("Waiting for check");
    expect(stateLabel(task({ state: "completed" }), owner)).toBe("Completed");
    expect(
      stateLabel(task({ state: "admin_approved", adminStep: "required" }), {
        finalApprover: false,
      }),
    ).toBe("Checked");
    const after = new Date("2026-10-03T12:31:00.000Z");
    expect(isOverdue(task(), after)).toBe(true);
    expect(isOverdue(task({ state: "completed" }), after)).toBe(false);
    expect(isOverdue(task(), new Date("2026-10-03T12:29:00.000Z"))).toBe(false);
  });

  it("says how late an overdue task is, as Today's risks do (PP-tasks-2)", () => {
    expect(lateLabel(task(), new Date("2026-10-03T15:30:00.000Z"))).toBe("3 h late");
    expect(lateLabel(task(), new Date("2026-10-05T12:30:00.000Z"))).toBe("2 days late");
    expect(
      lateLabel(task({ state: "completed" }), new Date("2026-10-05T12:30:00.000Z")),
    ).toBeNull();
    expect(lateLabel(task(), new Date("2026-10-03T12:29:00.000Z"))).toBeNull();
  });

  it("joins names briefly and finds the latest change request", () => {
    expect(joinNames(["A"])).toBe("A");
    expect(joinNames(["A", "B", "C", "D"])).toBe("A, B and 2 more");
    const reviews = [
      {
        id: "1",
        step: "admin" as const,
        decision: "rejected" as const,
        reason: "old",
        reviewerId: "admin",
        at: "2026-10-01T00:00:00Z",
      },
      {
        id: "2",
        step: "owner" as const,
        decision: "rejected" as const,
        reason: "new",
        reviewerId: "owner",
        at: "2026-10-02T00:00:00Z",
      },
      {
        id: "3",
        step: "owner" as const,
        decision: "approved" as const,
        reason: null,
        reviewerId: "owner",
        at: "2026-10-03T00:00:00Z",
      },
    ];
    expect(latestChangeRequest(reviews)?.reason).toBe("new");
  });
});

describe("naming who acted (ADR-0013: the pair wherever a person is named)", () => {
  const names = { ravi: "Ravi", asha: "Asha" };

  it("names the coordinator and the freelancer", () => {
    expect(pairName(names, "ravi", "asha")).toBe("Ravi for Asha");
    expect(pairName(names, "ravi", null)).toBe("Ravi");
  });

  it("names both from the directory; a missing name reads Someone (a race), never a role", () => {
    expect(pairName(names, "hidden", "asha")).toBe("Someone for Asha");
    expect(pairName(names, "hidden", null)).toBe("Someone");
    expect(pairName(names, null, null)).toBe("MaxOff");
  });

  it("names the reviewer who asked for changes (Kickoff 4 decision 21)", () => {
    expect(reviewerName({ reviewerId: "ravi" }, names)).toBe("Ravi");
    expect(reviewerName({ reviewerId: "owner" }, { owner: "Prishit" })).toBe("Prishit");
    expect(reviewerName({ reviewerId: "gone" }, names)).toBe("Someone");
  });
});

describe("tasks for the Owner (6b.2, owner 2026-10-07)", () => {
  const OWN = [assignee("owner", { isPrimary: true }), assignee("meera")];
  const nameOf = (id: string) => (id === "admin" ? "Local Admin" : id);

  it("lets the Owner, as primary owner, mark it done to complete it", () => {
    expect(taskActions(task({ primaryOwnerId: "owner" }), OWN, PEOPLE, OWNER).done).toEqual({
      onBehalfOf: null,
      again: false,
      completes: true,
    });
    // A Crew co-assignee never marks the Owner's task done.
    expect(taskActions(task({ primaryOwnerId: "owner" }), OWN, PEOPLE, MEERA).done).toBeNull();
    // The Owner as one assignee of several, someone else primary: the normal route, no Done.
    expect(taskActions(task(), [...TEAM, assignee("owner")], PEOPLE, OWNER).done).toBeNull();
  });

  it("says the Owner's own task completes on Done, in the route line", () => {
    expect(routeLine(task({ primaryOwnerId: "owner" }), OWN, PEOPLE, nameOf, "owner")).toBe(
      "The Owner's own task: Done completes it, with no check or approval",
    );
    expect(routeLine(task(), TEAM, PEOPLE, nameOf, "owner")).toBe(
      "Local Admin checks it, then the Owner approves it",
    );
  });

  it("offers Remind to the creator, the approving Admin and the Owner while the task is with its people", () => {
    const other: TaskViewer = { id: "other-admin", role: "admin", coordinates: [] };
    expect(taskActions(task(), TEAM, PEOPLE, ADMIN).remind).toBe(true);
    expect(taskActions(task({ createdBy: "owner" }), TEAM, PEOPLE, ADMIN).remind).toBe(true);
    expect(taskActions(task(), TEAM, PEOPLE, OWNER).remind).toBe(true);
    expect(taskActions(task(), TEAM, PEOPLE, other).remind).toBe(false);
    expect(taskActions(task(), TEAM, PEOPLE, MEERA).remind).toBe(false);
    for (const state of ["submitted", "admin_approved", "completed", "cancelled"] as TaskState[]) {
      expect(taskActions(task({ state }), TEAM, PEOPLE, OWNER).remind, state).toBe(false);
    }
    expect(taskActions(task({ state: "changes_requested" }), TEAM, PEOPLE, OWNER).remind).toBe(
      true,
    );
    // Nobody else on it (the Owner's task with only the Owner): no Remind.
    const alone = [assignee("owner", { isPrimary: true })];
    expect(taskActions(task({ primaryOwnerId: "owner" }), alone, PEOPLE, OWNER).remind).toBe(false);
    // Nor to their own freelancer, whose messages come to them.
    const asha = [assignee("asha", { isPrimary: true })];
    const coordinator: TaskViewer = { ...ADMIN, coordinates: ["asha"] };
    expect(taskActions(task(), asha, PEOPLE, coordinator).remind).toBe(false);
    expect(taskActions(task(), TEAM, PEOPLE, coordinator).remind).toBe(true);
  });

  it("knows when Remind can be used again: an hour after the newest reminder", () => {
    const now = new Date("2026-10-15T10:00:00.000Z");
    const sent = (at: string) => ({ entity: "tasks", action: "reminder_sent", at });
    expect(remindAgainAt([], now)).toBeNull();
    expect(remindAgainAt([sent("2026-10-15T09:30:00.000Z")], now)).toBe("2026-10-15T10:30:00.000Z");
    expect(
      remindAgainAt([sent("2026-10-15T08:00:00.000Z"), sent("2026-10-15T09:15:00.000Z")], now),
    ).toBe("2026-10-15T10:15:00.000Z");
    // Past the hour, or another kind of entry: it can be used now.
    expect(remindAgainAt([sent("2026-10-15T08:59:00.000Z")], now)).toBeNull();
    expect(
      remindAgainAt([{ entity: "tasks", action: "updated", at: "2026-10-15T09:59:00.000Z" }], now),
    ).toBeNull();
    // IST on the button: 10:30 UTC is 4 pm.
    expect(remindAgainLabel("2026-10-15T10:30:00.000Z")).toBe("Reminded · again at 4 pm");
  });

  it("names whom Remind reaches: one, two, then a count", () => {
    expect(remindWho([])).toBe("everyone on the task");
    expect(remindWho(["Sam"])).toBe("Sam");
    expect(remindWho(["Sam", "Ria"])).toBe("Sam and Ria");
    expect(remindWho(["Sam", "Ria", "Asha"])).toBe("Sam and 2 others");
  });
});

describe("who moves a task's stages (6b.18, owner 2026-10-15: whoever may edit it, never Crew)", () => {
  const moves = (state: TaskState, viewer: TaskViewer) =>
    taskActions(task({ state }), TEAM, PEOPLE, viewer).manage.stages;

  it("lets whoever may edit the task move them until it is finished: the Owner, the creator, the approving Admin", () => {
    expect(moves("todo", ADMIN)).toBe(true);
    expect(moves("submitted", ADMIN)).toBe(true);
    expect(moves("admin_approved", OWNER)).toBe(true);
    // An editor who also coordinates a freelancer on it moves as themselves, as the stages guard.
    expect(moves("todo", { ...ADMIN, coordinates: ["asha"] })).toBe(true);
    // The approving Admin who did not make the task.
    expect(taskActions(task({ createdBy: "owner" }), TEAM, PEOPLE, ADMIN).manage.stages).toBe(true);
  });

  it("never gives Crew a handle: not an assignee, not the primary owner, not a coordinator", () => {
    for (const state of ["todo", "in_progress", "changes_requested"] as TaskState[]) {
      expect(moves(state, MEERA), state).toBe(false);
      expect(moves(state, RAVI), state).toBe(false);
      const asPrimary: TaskViewer = { id: "asha", role: "staff", coordinates: [] };
      expect(moves(state, asPrimary), state).toBe(false);
    }
    const stranger: TaskViewer = { id: "other", role: "staff", coordinates: [] };
    expect(moves("todo", stranger)).toBe(false);
  });

  it("gives no handle to an Admin outside the task's edit scope, or once the task is finished", () => {
    expect(moves("todo", { id: "other-admin", role: "admin", coordinates: [] })).toBe(false);
    for (const state of ["completed", "cancelled"] as TaskState[]) {
      expect(moves(state, OWNER), state).toBe(false);
      expect(moves(state, ADMIN), state).toBe(false);
    }
  });
});
