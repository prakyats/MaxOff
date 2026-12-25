import { describe, expect, it } from "vitest";

import type { TaskListRow } from "../domain/lists";
import { personOpenCounts } from "../domain/person-counts";

const NOW = new Date("2026-12-24T06:00:00Z");
const on = (memberId: string, removedAt: string | null = null) => ({
  memberId,
  isPrimary: false,
  assignedAt: "2026-12-01T00:00:00Z",
  acknowledgedAt: null,
  removedAt,
});
const row = (more: Partial<TaskListRow>): TaskListRow => ({
  id: "t",
  title: "Reel",
  state: "in_progress",
  adminStep: "none",
  priority: "medium",
  dueAt: "2026-12-30T12:30:00Z",
  clientId: null,
  taskTypeId: "edit",
  primaryOwnerId: "asha",
  approvingAdminId: null,
  createdBy: "owner",
  submittedAt: null,
  createdAt: "2026-12-01T00:00:00Z",
  assignees: [on("asha")],
  ...more,
});

describe("personOpenCounts", () => {
  it("counts every open task they are on, as All tasks shows them, and which are overdue", () => {
    const rows = [
      row({}),
      row({ dueAt: "2026-12-23T12:30:00Z" }),
      // Somebody else's, with them on it.
      row({ primaryOwnerId: "ravi", assignees: [on("ravi"), on("asha")] }),
      // On hold, finished, taken off it, not theirs.
      row({ heldAt: "2026-12-20T00:00:00Z", dueAt: "2026-12-21T12:30:00Z" }),
      row({ state: "completed" }),
      row({ primaryOwnerId: "ravi", assignees: [on("ravi"), on("asha", "2026-12-10T00:00:00Z")] }),
      row({ primaryOwnerId: "ravi", assignees: [on("ravi")] }),
    ];
    expect(personOpenCounts(rows, "asha", NOW)).toEqual({ open: 3, overdue: 1 });
    expect(personOpenCounts(rows, "nobody", NOW)).toEqual({ open: 0, overdue: 0 });
  });
});
