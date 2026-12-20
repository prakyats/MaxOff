import { describe, expect, it } from "vitest";

import { dayOffNote } from "../domain/people-picker";

/** Who's on it? on a day off for everyone (owner's walk, 19 Dec 2026): a note, the chips unchanged. */
describe("dayOffNote", () => {
  const sundays = [0];
  const holidays = [{ date: "2026-12-25", name: "Christmas" }];

  it("a weekly off names the day", () => {
    expect(dayOffNote("2026-12-20", sundays, holidays)).toBe("Sunday is a weekly off");
  });

  it("a holiday names the holiday, even on a weekly off", () => {
    expect(dayOffNote("2026-12-25", sundays, holidays)).toBe("Christmas is a holiday");
    expect(dayOffNote("2026-12-27", sundays, [{ date: "2026-12-27", name: "Founders' Day" }])).toBe(
      "Founders' Day is a holiday",
    );
  });

  it("a working day, or no day yet, has no note", () => {
    expect(dayOffNote("2026-12-21", sundays, holidays)).toBeNull();
    expect(dayOffNote(null, sundays, holidays)).toBeNull();
  });
});
