import { describe, expect, it, vi } from "vitest";

import { istInstant } from "@/core/time";
import type { isOverdue } from "@/modules/tasks";

import { leftOutOfWeek } from "./owner-week";

// The barrels carry the modules' reads; only their pure rules run here.
vi.mock("server-only", () => ({}));

const TODAY = "2026-12-22";
/** 1 pm IST. */
const now = new Date(istInstant(TODAY, "13:00"));
type State = Parameters<typeof isOverdue>[0]["state"];
const task = (id: string, state: State, due: string, heldAt: string | null = null) => ({
  id,
  state,
  dueAt: istInstant(TODAY, due),
  heldAt,
});

describe("what the Owner's This week leaves out (nothing twice, only what is still to come)", () => {
  it("his own tasks Needs you lists, late work, and work handed in or done", () => {
    const left = leftOutOfWeek({
      listed: [{ id: "his-meeting" }],
      open: [
        task("his-meeting", "todo", "17:00"),
        task("late-this-morning", "in_progress", "11:00"),
        task("handed-in", "submitted", "18:00"),
        task("admin-approved", "admin_approved", "18:00"),
        task("still-to-come", "in_progress", "18:00"),
        task("sent-back", "changes_requested", "18:00"),
      ],
      events: [
        { id: "shoot-done", state: "completed" },
        { id: "shoot-handed-in", state: "submitted" },
        { id: "shoot-to-come", state: "todo" },
      ],
      now,
    });
    expect([...left].sort()).toEqual([
      "admin-approved",
      "handed-in",
      "his-meeting",
      "late-this-morning",
      "shoot-done",
      "shoot-handed-in",
    ]);
  });

  it("keeps his own task that Needs you had no room for, and a held one, which is never late", () => {
    const left = leftOutOfWeek({
      listed: [],
      open: [
        task("his-second", "todo", "18:00"),
        task("on-hold", "todo", "11:00", istInstant(TODAY, "09:00")),
      ],
      events: [],
      now,
    });
    expect(left.size).toBe(0);
  });
});
