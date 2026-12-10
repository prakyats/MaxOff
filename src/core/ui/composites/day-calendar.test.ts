import { describe, expect, it } from "vitest";

import { leadingBlanks } from "./day-calendar";

describe("the month calendar starts on Monday", () => {
  it("puts the 1st under its IST weekday", () => {
    expect(leadingBlanks("2026-12-01")).toBe(1); // a Tuesday
    expect(leadingBlanks("2026-06-01")).toBe(0); // a Monday
    expect(leadingBlanks("2026-11-01")).toBe(6); // a Sunday
  });
});
