import { describe, expect, it } from "vitest";

import { addTaskTypeSchema, editTaskTypeSchema } from "../domain/schemas";
import {
  DEFAULT_TASK_TYPE_COLOR,
  isLastActiveType,
  TASK_TYPE_COLORS,
  taskTypeColor,
  taskTypeColorLabel,
  splitTaskTypes,
  taskTypeLine,
  type TaskTypeSetting,
  taskTypeAsks,
} from "../domain/task-types";

function type(overrides: Partial<TaskTypeSetting>): TaskTypeSetting {
  return {
    id: "t",
    name: "Normal",
    kind: "normal",
    showsOnCalendar: false,
    hasLocation: false,
    hasHandin: true,
    archivedAt: null,
    position: "a0",
    defaultReminders: [],
    color: "#2563eb",
    ...overrides,
  };
}

describe("Settings → Task types (4C)", () => {
  it("names a type by its kind, and an event by where it shows and what it asks", () => {
    expect(taskTypeLine(type({}))).toBe("Normal");
    expect(taskTypeLine(type({ kind: "custom" }))).toBe("Custom");
    expect(taskTypeLine(type({ kind: "event", showsOnCalendar: true, hasLocation: true }))).toBe(
      "Event · on the calendar · asks for a location",
    );
    expect(taskTypeLine(type({ kind: "event" }))).toBe("Event · not on the calendar");
    // v5.0 "Has hand-in": said only when off.
    expect(taskTypeLine(type({ hasHandin: false }))).toBe("Normal · no hand-in");
  });

  it("says what a type asks for in New task's list, from its data and never its name (v6.0)", () => {
    expect(taskTypeAsks({ kind: "event", showsOnCalendar: true, hasLocation: true })).toBe(
      "date, time, place · on the calendar",
    );
    expect(taskTypeAsks({ kind: "event", showsOnCalendar: true, hasLocation: false })).toBe(
      "date and time · on the calendar",
    );
    // An event kept off the calendar still asks for its date and time: the form does.
    expect(taskTypeAsks({ kind: "event", showsOnCalendar: false, hasLocation: true })).toBe(
      "date, time, place",
    );
    expect(taskTypeAsks({ kind: "normal", showsOnCalendar: false, hasLocation: false })).toBe(
      "a deadline",
    );
    expect(taskTypeAsks({ kind: "custom", showsOnCalendar: false, hasLocation: false })).toBe(
      "a deadline",
    );
  });

  it("keeps the last active type", () => {
    const types = [type({ id: "a" }), type({ id: "b", archivedAt: "2026-09-29T00:00:00Z" })];
    expect(isLastActiveType(types, "a")).toBe(true);
    expect(isLastActiveType([...types, type({ id: "c" })], "a")).toBe(false);
    expect(isLastActiveType(types, "b")).toBe(false);
  });

  it("lists the active types in the Owner's order and the archived ones by name", () => {
    const { active, archived } = splitTaskTypes([
      type({ id: "2", name: "Meeting", position: "a2" }),
      type({ id: "0", name: "Normal", position: "a0" }),
      type({ id: "z", name: "Zoom", archivedAt: "2026-09-29T00:00:00Z" }),
      type({ id: "b", name: "Blog", archivedAt: "2026-09-29T00:00:00Z" }),
    ]);
    expect(active.map((t) => t.name)).toEqual(["Normal", "Meeting"]);
    expect(archived.map((t) => t.name)).toEqual(["Blog", "Zoom"]);
  });

  it("gives the calendar and location switches to an event only", () => {
    expect(
      addTaskTypeSchema.parse({
        name: " Podcast ",
        kind: "normal",
        showsOnCalendar: true,
        hasLocation: true,
      }),
    ).toEqual({
      name: "Podcast",
      kind: "normal",
      showsOnCalendar: false,
      hasLocation: false,
      hasHandin: true,
      color: "#2563eb",
      defaultReminders: [],
    });
    expect(
      addTaskTypeSchema.parse({ name: "Recce", kind: "event", showsOnCalendar: true }),
    ).toEqual({
      name: "Recce",
      kind: "event",
      showsOnCalendar: true,
      hasLocation: false,
      hasHandin: true,
      color: "#2563eb",
      defaultReminders: [],
    });
    // v5.0 "Has hand-in": on unless turned off, for every kind; an edit must say which.
    expect(
      addTaskTypeSchema.parse({ name: "Call", kind: "normal", hasHandin: false }).hasHandin,
    ).toBe(false);
    expect(
      editTaskTypeSchema.safeParse({
        taskTypeId: "00000000-0000-4000-8000-000000000001",
        name: "Call",
        defaultReminders: [],
      }).success,
    ).toBe(false);
    expect(addTaskTypeSchema.safeParse({ name: "", kind: "normal" }).success).toBe(false);
    expect(addTaskTypeSchema.safeParse({ name: "x", kind: "project" }).success).toBe(false);
  });

  it("takes a colour from the palette only, never red (Kickoff 6 decision 25)", () => {
    const edit = {
      taskTypeId: "00000000-0000-4000-8000-000000000001",
      name: "Shoot",
      hasHandin: true,
      defaultReminders: [],
    };
    expect(editTaskTypeSchema.parse({ ...edit, color: "#7C3AED" }).color).toBe("#7c3aed");
    expect(editTaskTypeSchema.parse(edit).color).toBe(DEFAULT_TASK_TYPE_COLOR);
    for (const red of ["#dc2626", "#ef4444", "#ff0000"]) {
      expect(editTaskTypeSchema.safeParse({ ...edit, color: red }).success).toBe(false);
    }
    // Nothing in the palette is red, green, amber or grey: each is blue to magenta or teal.
    for (const { value } of TASK_TYPE_COLORS) {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16)) as [
        number,
        number,
        number,
      ];
      expect(b, value).toBeGreaterThan(r);
      expect(b, value).toBeGreaterThan(g / 2);
    }
    expect(taskTypeColor("#ABCDEF")).toBe(DEFAULT_TASK_TYPE_COLOR);
    expect(taskTypeColor(null)).toBe(DEFAULT_TASK_TYPE_COLOR);
    expect(taskTypeColor("#0D9488")).toBe("#0d9488");
    expect(taskTypeColorLabel("#0d9488")).toBe("Teal");
  });

  it("never changes the kind on an edit", () => {
    const parsed = editTaskTypeSchema.parse({
      taskTypeId: "00000000-0000-4000-8000-000000000001",
      name: "Shoot",
      kind: "normal",
      hasHandin: true,
      defaultReminders: [{ before: 6, unit: "hours" }],
    });
    expect(parsed).not.toHaveProperty("kind");
    expect(parsed.defaultReminders).toEqual([{ before: 6, unit: "hours" }]);
  });

  it("checks a type's default reminders as every level's (5.3)", () => {
    const edit = {
      taskTypeId: "00000000-0000-4000-8000-000000000001",
      name: "Shoot",
      hasHandin: true,
    };
    expect(editTaskTypeSchema.safeParse({ ...edit, defaultReminders: [] }).success).toBe(true);
    expect(
      editTaskTypeSchema.safeParse({
        ...edit,
        defaultReminders: [{ before: 61, unit: "days" }],
      }).error?.issues[0],
    ).toMatchObject({
      path: ["defaultReminders", 0, "before"],
      message: "Up to 60 days before the deadline.",
    });
    expect(
      editTaskTypeSchema.safeParse({
        ...edit,
        defaultReminders: [1, 2, 3, 4, 5, 6].map((before) => ({ before, unit: "days" })),
      }).error?.issues[0]?.message,
    ).toBe("Up to 5 reminders.");
  });
});
