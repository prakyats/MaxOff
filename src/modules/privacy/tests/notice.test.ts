import { describe, expect, it } from "vitest";

import { PRIVACY_NOTICE_SECTIONS, RETENTION } from "../domain/notice";

const section = (heading: string) => {
  const found = PRIVACY_NOTICE_SECTIONS.find((one) => one.heading === heading);
  if (!found) throw new Error(`no "${heading}"`);
  return found;
};

describe("the privacy notice (v7.5)", () => {
  it("is five lines, each with more behind it", () => {
    expect(PRIVACY_NOTICE_SECTIONS.map((one) => one.heading)).toEqual([
      "What we keep",
      "Why",
      "Who sees it",
      "How long",
      "Your rights",
    ]);
    for (const one of PRIVACY_NOTICE_SECTIONS) {
      expect(one.short.length, one.heading).toBeLessThanOrEqual(75);
      expect(one.full.length, one.heading).toBeGreaterThan(0);
    }
  });

  it("says the owner's periods (26 Nov and 22 Dec 2026)", () => {
    expect(RETENTION).toEqual({
      attendanceLeaveExpenses: "8 years",
      tasksChat: "3 years",
      signIn: "1 year",
      screenTimes: "30 days",
      errorReports: "at most 90 days",
    });
    expect(section("How long").full.join(" ")).toContain(
      "Attendance, leave and claims: 8 years. Tasks and chat: 3 years. " +
        "Sign-ins, and how often MaxOff says no: 1 year. Screen times: 30 days. Error reports: at most 90 days.",
    );
  });

  it("names nobody's contact details: the Owner only", () => {
    expect(section("Your rights").short).toBe("Ask the Owner to show it, correct it or remove it.");
    expect(JSON.stringify(PRIVACY_NOTICE_SECTIONS)).not.toMatch(/@|\+91|\d{10}/);
  });
});
