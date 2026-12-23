import { describe, expect, it, vi } from "vitest";

import { addISTDays, istInstant } from "@/core/time";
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
/** The task's event: that many days from today, at an hour (none: all day). */
const at = (days: number, start: string | null) => {
  const date = addISTDays(TODAY, days);
  const startAt = start ? istInstant(date, start) : null;
  return { event: { date, startAt, endAt: null, location: null } };
};

describe("what the Owner's This week leaves out (nothing twice, only what is still to come)", () => {
  it("own tasks Needs you lists, late work, and work that waits for the Owner or is done", () => {
    const left = leftOutOfWeek({
      listed: [{ id: "own-meeting" }],
      open: [
        task("own-meeting", "todo", "17:00"),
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
    // What an Admin still has to check stays: nothing else on the page has it (23 Dec 2026).
    expect([...left].sort()).toEqual([
      "admin-approved",
      "late-this-morning",
      "own-meeting",
      "shoot-done",
    ]);
  });

  it("keeps an own task that Needs you had no room for, and a held one, which is never late", () => {
    const left = leftOutOfWeek({
      listed: [],
      open: [
        task("own-second", "todo", "18:00"),
        task("on-hold", "todo", "11:00", istInstant(TODAY, "09:00")),
      ],
      events: [],
      now,
    });
    expect(left.size).toBe(0);
  });

  it("keeps a shoot or a meeting still ahead whose own deadline is today or has passed", () => {
    const left = leftOutOfWeek({
      // Needs you says "Due today, 6 pm" of Thursday's meeting; of today's it says the hour.
      listed: [
        { id: "own-thursday", ...at(2, "10:00") },
        { id: "own-today", ...at(0, "16:30") },
      ],
      open: [
        { ...task("late-shoot-thursday", "in_progress", "11:00"), ...at(2, "10:00") },
        { ...task("late-shoot-friday-all-day", "todo", "11:00"), ...at(3, null) },
        { ...task("late-shoot-this-evening", "todo", "11:00"), ...at(0, "17:00") },
        // Over, or its day begun: only late now, which Attention says.
        { ...task("late-shoot-this-morning", "todo", "11:00"), ...at(0, "10:00") },
        { ...task("late-shoot-today-all-day", "todo", "11:00"), ...at(0, null) },
        { ...task("late-shoot-yesterday", "todo", "11:00"), ...at(-1, "10:00") },
        // Waiting for the Owner, though its day is still to come: Needs you has it.
        { ...task("handed-in-early", "admin_approved", "18:00"), ...at(2, "10:00") },
      ],
      events: [],
      now,
    });
    expect([...left].sort()).toEqual([
      "handed-in-early",
      "late-shoot-this-morning",
      "late-shoot-today-all-day",
      "late-shoot-yesterday",
      "own-today",
    ]);
  });
});
