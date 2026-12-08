import { describe, expect, it } from "vitest";

import { guideDay, hhmm, istMinutes } from "../scripts/lib/guide-day.mjs";

const at = (time: string) => {
  const [hours, minutes] = time.split(":").map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
};
const day = (time: string) => {
  const result = guideDay(at(time));
  if (!result.ok) throw new Error(result.reason);
  return {
    start: hhmm(result.start),
    end: hhmm(result.end),
    late: hhmm(result.lateStart),
    onTime: hhmm(result.onTimeStart),
  };
};

describe("the guide pictures' working day (owner, 3 Dec 2026)", () => {
  it("a daytime run is the committed pictures' day: 10:00 to 6:00 pm, late at 10:22", () => {
    for (const time of ["11:40", "13:00", "15:30", "16:59"]) {
      expect(day(time)).toEqual({ start: "10:00", end: "18:00", late: "10:22", onTime: "09:58" });
    }
  });

  it("a morning run starts as late as its oldest ask allows, never before 07:00", () => {
    expect(day("11:00")).toEqual({ start: "09:20", end: "18:00", late: "09:42", onTime: "09:18" });
    expect(day("08:40")).toEqual({ start: "07:00", end: "18:00", late: "07:22", onTime: "06:58" });
  });

  it("an evening run only moves the end: an hour after now, up to the half hour", () => {
    expect(day("17:00")).toEqual({ start: "10:00", end: "18:00", late: "10:22", onTime: "09:58" });
    expect(day("17:01")).toEqual({ start: "10:00", end: "18:30", late: "10:22", onTime: "09:58" });
    expect(day("21:10")).toEqual({ start: "10:00", end: "22:30", late: "10:22", onTime: "09:58" });
    expect(day("22:30")).toEqual({ start: "10:00", end: "23:30", late: "10:22", onTime: "09:58" });
  });

  it("refuses, with the hour to come back, only when no such day fits one IST date", () => {
    for (const time of ["00:00", "05:00", "08:39"]) {
      const result = guideDay(at(time));
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.reason).toContain("run it after 08:40 IST");
    }
    for (const time of ["22:31", "23:59"]) {
      const result = guideDay(at(time));
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.reason).toContain("run it before 22:30 IST");
    }
  });

  it("reads now in IST", () => {
    expect(istMinutes(new Date("2026-12-03T05:30:00Z"))).toBe(at("11:00"));
    expect(istMinutes(new Date("2026-12-03T18:29:00Z"))).toBe(at("23:59"));
  });
});
