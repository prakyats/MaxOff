import { describe, expect, it } from "vitest";

import { attendanceBucket, attendanceIsIn, deliverableStatus, isTaskOverdue } from "./one-truth";

const NOW = new Date("2026-11-30T06:00:00.000Z");
const PAST = "2026-11-29T06:00:00.000Z";
const FUTURE = "2026-12-01T06:00:00.000Z";

describe("one truth: the twins of the SQL definitions (PRODUCT §2.1)", () => {
  it("overdue (tasks): with its people, not held, past the deadline; handed in never", () => {
    for (const state of ["todo", "in_progress", "changes_requested"]) {
      expect(isTaskOverdue({ state, dueAt: PAST }, NOW)).toBe(true);
      expect(isTaskOverdue({ state, dueAt: FUTURE }, NOW)).toBe(false);
      expect(isTaskOverdue({ state, dueAt: PAST, heldAt: PAST }, NOW)).toBe(false);
      expect(isTaskOverdue({ state, dueAt: PAST, copyingSince: PAST }, NOW)).toBe(false);
    }
    for (const state of ["submitted", "admin_approved", "completed", "cancelled"]) {
      expect(isTaskOverdue({ state, dueAt: PAST }, NOW)).toBe(false);
    }
    expect(isTaskOverdue({ state: "todo", dueAt: null }, NOW)).toBe(false);
  });

  it("deliverables: done, on hold, overdue, on track; cancelled and carried are not counted", () => {
    const item = (over: Partial<Parameters<typeof deliverableStatus>[0]>) => ({
      state: "open",
      plannedDate: "2026-11-29",
      projectState: "in_progress",
      projectHeldAt: null,
      ...over,
    });
    const today = "2026-11-30";
    expect(deliverableStatus(item({ state: "done" }), today)).toBe("done");
    expect(deliverableStatus(item({ state: "approved" }), today)).toBe("done");
    expect(deliverableStatus(item({}), today)).toBe("overdue");
    expect(deliverableStatus(item({ plannedDate: today }), today)).toBe("on_track");
    expect(deliverableStatus(item({ plannedDate: null }), today)).toBe("on_track");
    expect(deliverableStatus(item({ projectHeldAt: PAST }), today)).toBe("on_hold");
    expect(deliverableStatus(item({ projectState: "completed" }), today)).toBe("on_track");
    expect(deliverableStatus(item({ state: "cancelled" }), today)).toBeNull();
    expect(deliverableStatus(item({ state: "carried" }), today)).toBeNull();
  });

  it("attendance: a waiting day is waiting, never present; started and undecided is In", () => {
    expect(attendanceBucket({ state: "pending_review", finalStatus: null })).toBe("waiting");
    expect(attendanceBucket({ state: "awaiting_choice", finalStatus: null })).toBe("not_started");
    expect(attendanceBucket({ state: "approved", finalStatus: "present" })).toBe("present");
    expect(attendanceBucket({ state: "corrected", finalStatus: "absent" })).toBe("absent");
    expect(attendanceIsIn({ state: "pending_review", finalStatus: null, startedAt: PAST })).toBe(
      true,
    );
    expect(attendanceIsIn({ state: "pending_review", finalStatus: null, startedAt: null })).toBe(
      false,
    );
    expect(attendanceIsIn({ state: "approved", finalStatus: "half_day", startedAt: PAST })).toBe(
      true,
    );
    expect(attendanceIsIn({ state: "approved", finalStatus: "absent", startedAt: PAST })).toBe(
      false,
    );
  });
});
