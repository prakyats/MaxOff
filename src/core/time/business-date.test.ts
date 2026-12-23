import { describe, expect, it } from "vitest";
import { z } from "zod";

import { businessDateProblem, CHECK_THE_YEAR } from "./business-date";
import { businessDate, businessInstant } from "./business-date-schema";

const MISSING = "Pick a date.";

describe("a business date's year (v7.5)", () => {
  it("takes 2000-01-01 to 2100-01-01, the same days as the database", () => {
    for (const day of ["2000-01-01", "2026-12-22", "2100-01-01"]) {
      expect(businessDateProblem(day, MISSING), day).toBeNull();
    }
  });

  it("says to check the year for any other, a year of two or five digits included", () => {
    for (const day of ["1999-12-31", "2100-01-02", "0026-12-22", "20266-12-22", "275760-09-13"]) {
      expect(businessDateProblem(day, MISSING), day).toBe(CHECK_THE_YEAR);
    }
  });

  it("says what is missing for no date, a half-typed one or a day that does not exist", () => {
    for (const day of ["", "2026-12", "2026-02-30", "tomorrow"]) {
      expect(businessDateProblem(day, MISSING), day).toBe(MISSING);
    }
  });
});

describe("the schemas", () => {
  const messages = (result: { success: boolean; error?: { issues: { message: string }[] } }) =>
    result.success ? [] : (result.error?.issues ?? []).map((issue) => issue.message);

  it("give one message, beside the field", () => {
    const schema = businessDate(MISSING);
    expect(schema.parse("2026-12-22")).toBe("2026-12-22");
    expect(messages(schema.safeParse("0026-12-22"))).toEqual([CHECK_THE_YEAR]);
    expect(messages(schema.safeParse(""))).toEqual([MISSING]);
    expect(messages(schema.safeParse(undefined))).toEqual([MISSING]);
    expect(messages(schema.nullable().safeParse(null))).toEqual([]);
  });

  it("stop there: no later check counts days from a date that was refused", () => {
    let counted = 0;
    const range = z.object({ from: businessDate(MISSING) }).superRefine(() => {
      counted += 1;
    });
    expect(messages(range.safeParse({ from: "20266-12-22" }))).toEqual([CHECK_THE_YEAR]);
    expect(
      messages(
        businessDate(MISSING)
          .refine(() => false, "later")
          .safeParse(""),
      ),
    ).toEqual([MISSING]);
    expect(counted).toBe(0);
    range.safeParse({ from: "2026-12-22" });
    expect(counted).toBe(1);
  });

  it("hold a moment to the same years by its day in India", () => {
    const schema = businessInstant("Pick a date and a time.");
    expect(schema.parse("2026-12-22T12:30:00.000Z")).toBe("2026-12-22T12:30:00.000Z");
    expect(messages(schema.safeParse("2100-01-01T18:29:59.000Z"))).toEqual([]);
    expect(messages(schema.safeParse("2100-01-01T18:30:00.000Z"))).toEqual([CHECK_THE_YEAR]);
    expect(messages(schema.safeParse("1999-12-31T18:30:00.000Z"))).toEqual([]);
    expect(messages(schema.safeParse("20266-12-22T12:30:00+05:30"))).toEqual([CHECK_THE_YEAR]);
    expect(messages(schema.safeParse("+020266-12-22T12:30:00.000Z"))).toEqual([CHECK_THE_YEAR]);
    expect(messages(schema.safeParse("2026-12-22"))).toEqual(["Pick a date and a time."]);
    expect(messages(schema.safeParse(""))).toEqual(["Pick a date and a time."]);
  });
});
