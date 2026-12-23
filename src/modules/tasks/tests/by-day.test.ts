import { describe, expect, it } from "vitest";

import { istInstant } from "@/core/time";

import { openByDay } from "../domain/by-day";
import type { TaskListEvent, TaskListRow } from "../domain/lists";

const TODAY = "2026-12-22";

function row(id: string, due: [string, string], event: TaskListEvent | null = null): TaskListRow {
  return {
    id,
    title: id,
    state: "todo",
    adminStep: "required",
    priority: "medium",
    dueAt: istInstant(due[0], due[1]),
    clientId: null,
    taskTypeId: "t",
    primaryOwnerId: "p",
    approvingAdminId: null,
    createdBy: "a",
    submittedAt: null,
    createdAt: istInstant("2026-12-20", "09:00"),
    assignees: [],
    event,
  };
}

const at = (date: string, start: string | null): TaskListEvent => ({
  date,
  startAt: start ? istInstant(date, start) : null,
  endAt: null,
  location: null,
});

/** "2026-12-22: 11 am shoot, Due 6 pm edit". */
const words = (days: ReturnType<typeof openByDay>) =>
  days.map((day) => `${day.date}: ${day.tasks.map((t) => `${t.when} ${t.row.id}`).join(", ")}`);

describe("the Owner's open tasks by day (owner, 22 Dec 2026)", () => {
  it("an event on its day at its start, every other task on its deadline, in time order", () => {
    const rows = [
      row("edit", ["2026-12-22", "18:00"]),
      row("reel", ["2026-12-24", "18:00"], at("2026-12-24", "10:00")),
      // Its deadline is days later: it still stands on the day it happens.
      row("shoot", ["2026-12-26", "18:00"], at("2026-12-22", "11:00")),
      row("stills", ["2026-12-22", "16:00"]),
    ];
    expect(words(openByDay(rows, TODAY))).toEqual([
      "2026-12-22: 11 am shoot, Due 4 pm stills, Due 6 pm edit",
      "2026-12-24: 10 am reel",
    ]);
  });

  it("all-day events lead their day; the same time goes by title", () => {
    const rows = [
      row("b", ["2026-12-23", "18:00"]),
      row("a", ["2026-12-23", "18:00"]),
      row("visit", ["2026-12-23", "18:00"], at("2026-12-23", null)),
      row("open day", ["2026-12-23", "18:00"], at("2026-12-23", null)),
    ];
    expect(words(openByDay(rows, TODAY))).toEqual([
      "2026-12-23: All day open day, All day visit, Due 6 pm a, Due 6 pm b",
    ]);
  });

  it("an event whose day has passed waits for its deadline; a late one keeps its day", () => {
    const rows = [
      row("shot, not edited", ["2026-12-24", "18:00"], at("2026-12-20", "11:00")),
      // Handed in and late: with an Admin, never under Needs you yet.
      row("handed in", ["2026-12-21", "18:00"]),
    ];
    expect(words(openByDay(rows, TODAY))).toEqual([
      "2026-12-21: Due 6 pm handed in",
      "2026-12-24: Due 6 pm shot, not edited",
    ]);
  });

  it("the day is the Indian day, whatever the hour", () => {
    // 12:30 am IST on the 23rd is still the 22nd in UTC.
    expect(words(openByDay([row("late night", ["2026-12-23", "00:30"])], TODAY))).toEqual([
      "2026-12-23: Due 12:30 am late night",
    ]);
  });

  it("keeps the soonest ones when the screen holds fewer, whatever order they came in", () => {
    const rows = [
      row("last", ["2026-12-30", "18:00"]),
      row("shoot", ["2026-12-31", "18:00"], at("2026-12-22", "11:00")),
      row("second", ["2026-12-23", "18:00"]),
    ];
    expect(words(openByDay(rows, TODAY, 2))).toEqual([
      "2026-12-22: 11 am shoot",
      "2026-12-23: Due 6 pm second",
    ]);
    expect(openByDay([], TODAY)).toEqual([]);
  });
});
