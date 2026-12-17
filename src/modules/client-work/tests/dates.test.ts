import { describe, expect, it } from "vitest";

import {
  dateCardTitle,
  needsDate,
  picksByDate,
  saveDatesLabel,
  undatedByClient,
  type UndatedDeliverable,
} from "../domain/dates";
import { setDatesSchema } from "../domain/schemas";

const TODAY = "2026-12-17";

describe("v3.16: a deliverable needs a date (the reports' one truth)", () => {
  const open = { state: "open", plannedDate: null };
  it("open, undated, its period not ended, its project working", () => {
    expect(needsDate(open, { periodDate: "2026-12-31", working: true, today: TODAY })).toBe(true);
    expect(needsDate(open, { periodDate: TODAY, working: true, today: TODAY })).toBe(true);
    // A one-time project with no delivery date.
    expect(needsDate(open, { periodDate: null, working: true, today: TODAY })).toBe(true);
  });
  it("never a dated, finished or closed one, one whose period ended, or a held project's", () => {
    const period = { periodDate: "2026-12-31", working: true, today: TODAY };
    expect(needsDate({ state: "open", plannedDate: "2026-12-20" }, period)).toBe(false);
    expect(needsDate({ state: "approved", plannedDate: null }, period)).toBe(false);
    expect(needsDate({ state: "cancelled", plannedDate: null }, period)).toBe(false);
    expect(needsDate(open, { ...period, periodDate: "2026-12-16" })).toBe(false);
    expect(needsDate(open, { ...period, working: false })).toBe(false);
  });
});

const row = (itemId: string, clientId: string, clientName: string): UndatedDeliverable => ({
  itemId,
  title: `Reel ${itemId}`,
  projectId: "p",
  projectName: "Monthly reels",
  clientId,
  clientName,
  cycleLabel: "December 2026",
  since: "2026-12-15",
});

describe("v3.16 Admin Today's card", () => {
  it("one line per client, in the read's order", () => {
    const lines = undatedByClient([
      row("1", "a", "Blue Bakery"),
      row("2", "a", "Blue Bakery"),
      row("3", "b", "Lumen"),
    ]);
    expect(lines.map((line) => [line.clientName, line.items.length])).toEqual([
      ["Blue Bakery", 2],
      ["Lumen", 1],
    ]);
  });
  it("says how many to date", () => {
    expect(dateCardTitle(1)).toBe("Date 1 deliverable");
    expect(dateCardTitle(4)).toBe("Date 4 deliverables");
  });
});

describe("v3.16 Set dates", () => {
  it("Save counts what was picked", () => {
    expect(saveDatesLabel(0)).toBe("Pick a date");
    expect(saveDatesLabel(1)).toBe("Save 1 date");
    expect(saveDatesLabel(3)).toBe("Save 3 dates");
  });
  it("saves one date at a time, earliest first", () => {
    expect(picksByDate({ x: "2026-12-22", y: "2026-12-18", z: "2026-12-22" })).toEqual([
      { plannedDate: "2026-12-18", itemIds: ["y"] },
      { plannedDate: "2026-12-22", itemIds: ["x", "z"] },
    ]);
  });
  it("needs at least one pick, each a real date", () => {
    expect(setDatesSchema.safeParse({ picks: [] }).success).toBe(false);
    expect(
      setDatesSchema.safeParse({
        picks: [{ itemId: "00000000-0000-4000-8000-000000000001", plannedDate: "2026-13-01" }],
      }).success,
    ).toBe(false);
    expect(
      setDatesSchema.safeParse({
        picks: [{ itemId: "00000000-0000-4000-8000-000000000001", plannedDate: "2026-12-18" }],
      }).success,
    ).toBe(true);
  });
});
