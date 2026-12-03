import { describe, expect, it } from "vitest";

import {
  monthReminderAction,
  monthReminderLine,
  monthClosedLine,
  monthReminderSchema,
  toMonthCloseLine,
} from "../domain/month-reminder";

describe("the month close reminder's words (v3.5 U6, WORKFLOWS §7.3)", () => {
  it("names one month", () => {
    expect(monthReminderLine({ month: "2026-09-01", more: 0 }, "2026-10-06")).toBe(
      "September isn't closed yet",
    );
    expect(monthReminderAction({ month: "2026-09-01", more: 0 }, "2026-10-06")).toBe(
      "Close September",
    );
  });

  it("counts the others, oldest named", () => {
    expect(monthReminderLine({ month: "2026-08-01", more: 1 }, "2026-10-06")).toBe(
      "August and 1 more month aren't closed yet",
    );
    expect(monthReminderLine({ month: "2026-07-01", more: 2 }, "2026-10-06")).toBe(
      "July and 2 more months aren't closed yet",
    );
    expect(monthReminderAction({ month: "2026-07-01", more: 2 }, "2026-10-06")).toBe("Close July");
  });

  it("names the year only when it is not today's", () => {
    expect(monthReminderLine({ month: "2026-12-01", more: 0 }, "2027-01-06")).toBe(
      "December 2026 isn't closed yet",
    );
    expect(monthReminderAction({ month: "2026-12-01", more: 0 }, "2027-01-06")).toBe(
      "Close December 2026",
    );
    expect(monthReminderLine({ month: "2026-01-01", more: 0 }, "2026-12-06")).toBe(
      "January isn't closed yet",
    );
  });

  it("holds no digit but the year and the count, never an amount", () => {
    for (const line of [
      monthReminderLine({ month: "2026-09-01", more: 0 }, "2026-10-06"),
      monthReminderLine({ month: "2025-09-01", more: 3 }, "2026-10-06"),
    ]) {
      expect(line).toMatch(
        /^[A-Z][a-z]+( \d{4})?( and \d+ more months?)? (isn't|aren't) closed yet$/,
      );
      expect(line).not.toMatch(/₹/);
    }
  });

  it("reads the database's answer: a month's first day and a count, or null", () => {
    expect(monthReminderSchema.parse({ month: "2026-09-01", more: 2 })).toEqual({
      month: "2026-09-01",
      more: 2,
    });
    expect(monthReminderSchema.parse(null)).toBeNull();
    expect(monthReminderSchema.safeParse({ month: "2026-09-15", more: 0 }).success).toBe(false);
    expect(monthReminderSchema.safeParse({ month: "2026-09-01", more: -1 }).success).toBe(false);
  });
});

describe("the month close line's read and its quiet words (month_close_line)", () => {
  it("reads due and the latest closed month", () => {
    expect(
      toMonthCloseLine({
        due: { month: "2026-10-01", more: 1 },
        last_closed: { month: "2026-09-01", version: 2, first_closed_at: "2026-10-03T05:00:00Z" },
      }),
    ).toEqual({
      due: { month: "2026-10-01", more: 1 },
      lastClosed: { month: "2026-09-01", version: 2, firstClosedAt: "2026-10-03T05:00:00Z" },
    });
    expect(toMonthCloseLine({ due: null, last_closed: null })).toEqual({
      due: null,
      lastClosed: null,
    });
    expect(() => toMonthCloseLine({ due: { month: "2026-10-15", more: 0 } })).toThrow(
      "The month close line couldn't be read.",
    );
  });

  it("says the latest closed month with its first close's day and latest version", () => {
    const line = toMonthCloseLine({
      due: null,
      last_closed: { month: "2026-11-01", version: 1, first_closed_at: "2026-12-03T05:00:00Z" },
    });
    expect(monthClosedLine(line, "2026-12-03")).toBe("November closed 3 Dec · v1");
    // Another year is named.
    expect(monthClosedLine(line, "2027-01-08")).toBe("November 2026 closed 3 Dec · v1");
    expect(monthClosedLine({ due: null, lastClosed: null }, "2026-12-03")).toBe(
      "No month waiting to close",
    );
  });
});
