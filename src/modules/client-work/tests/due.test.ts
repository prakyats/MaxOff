import { describe, expect, it } from "vitest";

import { dueGroupOf, type DueItem, dueOf, otherMonth, sortByDue, whenWords } from "../domain/due";
import { dueAlert, dueGroups } from "../domain/due-words";

/** A Tuesday. */
const TODAY = "2026-12-22";
const item = (over: Partial<DueItem> = {}): DueItem => ({
  state: "open",
  plannedDate: null,
  periodDate: "2026-12-31",
  held: false,
  ...over,
});

describe("when a deliverable is due, as every count says it", () => {
  it("is late past its planned date, and says how late", () => {
    expect(dueOf(item({ plannedDate: "2026-12-21" }), TODAY)).toEqual({
      status: "late",
      when: "21 Dec",
      late: "1 day late",
    });
    expect(dueOf(item({ plannedDate: "2026-11-20" }), TODAY).late).toBe("32 days late");
    expect(dueOf(item({ plannedDate: TODAY }), TODAY)).toEqual({
      status: "dated",
      when: "Today",
      late: null,
    });
  });

  it("with no date, is late past the end of its month, week or delivery date (app.deliverable_status)", () => {
    expect(dueOf(item({ periodDate: "2026-11-30" }), TODAY)).toEqual({
      status: "late",
      when: null,
      late: "22 days late",
    });
    expect(dueOf(item({ periodDate: TODAY }), TODAY).status).toBe("no_date");
    expect(dueOf(item({ periodDate: null }), TODAY).status).toBe("no_date");
  });

  it("a held project's is neither late nor undated; a finished one is nothing at all", () => {
    expect(dueOf(item({ plannedDate: "2026-11-20", held: true }), TODAY)).toEqual({
      status: "on_hold",
      when: "20 Nov",
      late: null,
    });
    expect(dueOf(item({ state: "approved", plannedDate: "2026-11-20" }), TODAY).status).toBe(
      "finished",
    );
    expect(dueOf(item({ state: "cancelled" }), TODAY).status).toBe("finished");
  });

  it("a row says one thing that is wrong, or nothing", () => {
    expect(dueAlert(dueOf(item({ plannedDate: "2026-12-19" }), TODAY))).toEqual({
      label: "3 days late",
      tone: "danger",
    });
    expect(dueAlert(dueOf(item(), TODAY))).toEqual({ label: "No date", tone: "attention" });
    expect(dueAlert(dueOf(item({ held: true }), TODAY))).toEqual({
      label: "On hold",
      tone: "attention",
    });
    expect(dueAlert(dueOf(item({ plannedDate: "2026-12-24" }), TODAY))).toBeNull();
    expect(dueAlert(dueOf(item({ state: "approved" }), TODAY))).toBeNull();
  });

  it("dates read in as few letters as they need", () => {
    expect(whenWords("2026-12-22", TODAY)).toBe("Today");
    expect(whenWords("2026-12-23", TODAY)).toBe("Tomorrow");
    expect(whenWords("2026-12-24", TODAY)).toBe("24 Dec");
    expect(whenWords("2027-01-03", TODAY)).toBe("3 Jan");
  });
});

describe("what matters first", () => {
  const row = (id: string, over: Partial<DueItem> = {}) => {
    const facts = item(over);
    const due = dueOf(facts, TODAY);
    return { id, title: id, ...facts, due, group: dueGroupOf({ ...facts, due }, TODAY) };
  };

  it("the latest late one, then the nearest date, then no date, then held", () => {
    const rows = [
      row("held", { held: true, plannedDate: "2026-11-01" }),
      row("undated"),
      row("next week", { plannedDate: "2026-12-29" }),
      row("late a little", { plannedDate: "2026-12-19" }),
      row("tomorrow", { plannedDate: "2026-12-23" }),
      row("late undated", { periodDate: "2026-11-30" }),
      row("late a lot", { plannedDate: "2026-11-20" }),
    ];
    expect(sortByDue(rows).map((one) => one.id)).toEqual([
      "late a lot",
      "late undated",
      "late a little",
      "tomorrow",
      "next week",
      "undated",
      "held",
    ]);
  });

  it("groups All deliverables: This week ends on Sunday, as an Admin's Today counts it", () => {
    const rows = [
      row("late", { plannedDate: "2026-12-19" }),
      row("sunday", { plannedDate: "2026-12-27" }),
      row("monday", { plannedDate: "2026-12-28" }),
      row("undated"),
      row("held", { held: true }),
      row("done", { state: "approved", plannedDate: "2026-12-23" }),
    ];
    expect(dueGroups(rows).map((group) => [group.label, group.rows.map((one) => one.id)])).toEqual([
      ["Late", ["late"]],
      ["This week", ["sunday"]],
      ["Later", ["monday"]],
      ["No date", ["undated"]],
      ["On hold", ["held"]],
    ]);
    expect(dueGroups([])).toEqual([]);
  });

  it("names the month only when it is not this one", () => {
    expect(otherMonth("November 2026", TODAY)).toBe("November");
    expect(otherMonth("December 2026", TODAY)).toBeNull();
    expect(otherMonth("December 2025", TODAY)).toBe("December 2025");
    expect(otherMonth("Week of 14 Dec", TODAY)).toBeNull();
    expect(otherMonth(null, TODAY)).toBeNull();
  });
});
