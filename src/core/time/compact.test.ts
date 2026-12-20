import { describe, expect, it } from "vitest";

import { compactTime, timeRange } from "./compact";

const at = (time: string) => new Date(`2026-12-21T${time}:00+05:30`).toISOString();

describe("compact times (B1, owner 20 Dec 2026)", () => {
  it("a single time: minutes only when not :00", () => {
    expect(compactTime(at("14:00"))).toBe("2 pm");
    expect(compactTime(at("14:30"))).toBe("2:30 pm");
    expect(compactTime(at("12:00"))).toBe("12 pm");
    expect(compactTime(at("00:05"))).toBe("12:05 am");
  });

  it("a range: am/pm once when both ends share it, on each side when they differ", () => {
    expect(timeRange(at("14:00"), at("16:00"))).toBe("2 – 4 pm");
    expect(timeRange(at("11:00"), at("13:00"))).toBe("11 am – 1 pm");
    expect(timeRange(at("10:30"), at("11:45"))).toBe("10:30 – 11:45 am");
    expect(timeRange(at("09:15"), at("12:00"))).toBe("9:15 am – 12 pm");
    expect(timeRange(at("14:00"), at("14:00"))).toBe("2 pm");
  });

  it("IST whatever the machine's zone (the instants are UTC)", () => {
    expect(timeRange("2026-12-21T08:30:00.000Z", "2026-12-21T10:30:00.000Z")).toBe("2 – 4 pm");
  });
});
