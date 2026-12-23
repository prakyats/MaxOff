import { describe, expect, it } from "vitest";

import { savedTeam } from "../domain/summary-rows";

/** One person as `app.month_snapshot_reports` stores them (DATA-MODEL §9a `team`). */
const ROW = {
  id: "10000000-0000-4000-8000-000000000003",
  full_name: "  Asha   Nair ",
  role: "admin",
  status: "active",
  working_days: 24,
  days_worked: 22.5,
  present_days: 22,
  leave_days: 1,
  half_days: 1,
  absent_days: 0,
  comp_leave_days: 0,
  additional_leave: 1.5,
  days_off_worked: 1,
  pending_days: 0.5,
  overtime_notes: 2,
  overtime_granted: 1,
  credits_granted: 1,
  credits_used: 0.5,
  credits_expired: 0,
  hours: {
    late_days: 3,
    early_leaves: 1,
    left_unanswered: 1,
    late_minutes: 40,
    early_leaves_approved: 0,
    half_days_morning: 1,
    half_days_afternoon: 0,
  },
  days: ["off", "in", "late"],
};

describe("a closed month's team (22 Dec 2026)", () => {
  it("is read back as the live summary is, with the day words apart", () => {
    const { summaries, days } = savedTeam([ROW]);
    expect(summaries).toEqual([
      {
        memberId: ROW.id,
        fullName: "Asha Nair",
        role: "admin",
        workingDays: 24,
        daysWorked: 22.5,
        presentDays: 22,
        leaveDays: 1,
        halfDays: 1,
        absentDays: 0,
        compLeaveDays: 0,
        additionalLeave: 1.5,
        daysOffWorked: 1,
        pendingDays: 0.5,
        overtimeNotes: 2,
        overtimeGranted: 1,
        creditsGranted: 1,
        creditsUsed: 0.5,
        creditsExpired: 0,
        hours: {
          lateDays: 3,
          lateMinutes: 40,
          leftUnanswered: 1,
          earlyLeavesApproved: 0,
          halfDaysMorning: 1,
          halfDaysAfternoon: 0,
        },
      },
    ]);
    expect(days).toEqual([{ memberId: ROW.id, statuses: ["off", "in", "late"] }]);
  });

  it("keeps the stored order, and reads a person without hours or days", () => {
    const { summaries, days } = savedTeam([
      { ...ROW, id: "b", full_name: "Zoya", hours: null, days: null },
      { ...ROW, id: "a", full_name: null },
    ]);
    expect(summaries.map((row) => [row.fullName, row.hours === null])).toEqual([
      ["Zoya", true],
      ["Someone", false],
    ]);
    expect(days[0]).toEqual({ memberId: "b", statuses: [] });
  });

  it("refuses a shape it does not read, without repeating a figure", () => {
    expect(() => savedTeam([{ ...ROW, days_worked: "22.5 days" }])).toThrow(
      "A closed month's team couldn't be read.",
    );
    expect(() => savedTeam({})).toThrow("A closed month's team couldn't be read.");
  });
});
