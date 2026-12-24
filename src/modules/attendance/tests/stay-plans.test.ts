import { describe, expect, it } from "vitest";

import { type OwnHours, stayAheadLine } from "../domain/hours";
import { clearLateSchema, stayPlanSchema } from "../domain/schemas";
import { stayDay, stayOnDays, stayWords } from "../domain/stay-plans";

const EIGHT = "2026-12-24T14:30:00Z"; // 8 pm IST
const ID = "00000000-0000-4000-8000-000000000001";

describe("Stay until for a day ahead (v7.2)", () => {
  it("names the day, and what they were asked", () => {
    expect(stayDay("2026-12-24", "2026-12-23")).toBe("Thu 24 Dec");
    expect(stayDay("2026-12-24", "2026-12-24")).toBe("Today");
    expect(stayWords({ until: EIGHT, notUsed: null })).toBe("Stays until 8 pm");
  });

  it("says why one won't be used: a holiday or a leave that came later", () => {
    expect(stayWords({ until: EIGHT, notUsed: "day_off" })).toBe("Not used: day off");
    expect(stayWords({ until: EIGHT, notUsed: "on_leave" })).toBe("Not used: on leave");
  });

  it("tells the sheet what stands on each day, and whether it counts", () => {
    const plan = { id: ID, workDate: "2026-12-24", until: EIGHT, notUsed: null };
    expect(
      stayOnDays([
        { ...plan, id: null },
        { ...plan, notUsed: "day_off" },
      ]),
    ).toEqual([
      { id: null, workDate: "2026-12-24", time: "20:00", counts: true },
      { id: ID, workDate: "2026-12-24", time: "20:00", counts: false },
    ]);
  });

  it("takes a date and a time of that day", () => {
    const input = { memberId: ID, workDate: "2026-12-24", until: "20:00" };
    expect(stayPlanSchema.safeParse(input).success).toBe(true);
    expect(stayPlanSchema.safeParse({ ...input, workDate: "" }).success).toBe(false);
    expect(stayPlanSchema.safeParse({ ...input, until: "8 pm" }).success).toBe(false);
    expect(clearLateSchema.parse({ dayId: ID })).toEqual({ dayId: ID, undo: false });
  });
});

describe("the morning of that day, under Start day", () => {
  const hours = (patch: Partial<OwnHours>) =>
    ({ rulesOn: true, stayUntil: EIGHT, endSource: "stay", ...patch }) as OwnHours;

  it("says until when", () => {
    expect(stayAheadLine(hours({}))).toBe("Stay until 8 pm today");
  });

  it("says nothing with none set, with the hours off, or when a shoot ends the day later", () => {
    expect(stayAheadLine(null)).toBeNull();
    expect(stayAheadLine(hours({ stayUntil: null, endSource: "work" }))).toBeNull();
    expect(stayAheadLine(hours({ rulesOn: false }))).toBeNull();
    expect(stayAheadLine(hours({ endSource: "shoot" }))).toBeNull();
  });
});
