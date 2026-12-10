import { describe, expect, it } from "vitest";

import type { MonthSummary } from "../domain/summary";
import { teamMonth } from "../domain/team-card";

const person = (over: Partial<MonthSummary> & { late?: number }): MonthSummary => {
  const { late, ...rest } = over;
  return {
    hours:
      late === undefined
        ? null
        : {
            lateDays: late,
            lateMinutes: late * 20,
            leftUnanswered: 0,
            earlyLeavesApproved: 0,
            halfDaysMorning: 0,
            halfDaysAfternoon: 0,
          },
    memberId: "m",
    fullName: "Someone",
    role: "staff",
    workingDays: 0,
    daysWorked: 0,
    presentDays: 0,
    leaveDays: 0,
    halfDays: 0,
    absentDays: 0,
    compLeaveDays: 0,
    additionalLeave: 0,
    daysOffWorked: 0,
    pendingDays: 0,
    overtimeNotes: 0,
    overtimeGranted: 0,
    creditsGranted: 0,
    creditsUsed: 0,
    creditsExpired: 0,
    ...rest,
  };
};

describe("the Team card's month (v3.7)", () => {
  it("adds up the team: days worked of working days, the away line, late starts and overtime", () => {
    // 20 working days in the month, 10 of them so far (today counted): "of 30" for three people.
    const team = teamMonth(
      [
        person({
          fullName: "Asha Rao",
          workingDays: 20,
          daysWorked: 17.5,
          leaveDays: 1,
          late: 3,
          overtimeNotes: 2,
          overtimeGranted: 1,
          creditsGranted: 1,
        }),
        person({
          fullName: "Ravi",
          workingDays: 20,
          daysWorked: 18,
          absentDays: 1,
          pendingDays: 1,
          late: 3,
        }),
        person({ fullName: "Meena", workingDays: 20, daysWorked: 20, late: 0 }),
      ],
      { working: 20, soFarDays: 10 },
    );
    expect(team.worked).toBe("55½");
    expect(team.working).toBe(30);
    expect(team.workedShare).toBe(100);
    expect(team.away).toEqual([
      { key: "leave", words: "1 leave", zero: false },
      { key: "absent", words: "1 absent", zero: false },
      { key: "waiting", words: "1 not decided yet", zero: false },
    ]);
    // Ties go by name: Asha before Ravi.
    expect(team.late).toEqual({ days: 6, second: "most: Asha Rao 3" });
    expect(team.overtime).toEqual({ notes: 2, second: "1 earned comp leave" });
  });

  it("keeps every line's place with a quiet line when there is nothing", () => {
    const team = teamMonth([person({ workingDays: 2, daysWorked: 2 })], {
      working: 2,
      soFarDays: 2,
    });
    // Locked drawing (owner 8 Dec 2026): the zero parts keep their place, quiet.
    expect(team.away).toEqual([
      { key: "leave", words: "0 leave", zero: true },
      { key: "absent", words: "0 absent", zero: true },
      { key: "waiting", words: "0 not decided yet", zero: true },
    ]);
    expect(team.late).toEqual({ days: 0, second: null });
    expect(team.overtime).toEqual({ notes: 0, second: null });
    expect(teamMonth([], { working: 0, soFarDays: 0 }).workedShare).toBe(0);
  });

  it("the landing total is the sum of the Month report's rows (a ½ waiting day included)", () => {
    const people = [
      person({ fullName: "A", workingDays: 22, daysWorked: 14.5, leaveDays: 1, pendingDays: 1.5 }),
      person({ fullName: "B", workingDays: 22, daysWorked: 13, absentDays: 2 }),
    ];
    const team = teamMonth(people, { working: 22, soFarDays: 16 });
    expect(team.worked).toBe("27½");
    expect(team.working).toBe(32);
    expect(team.away.map((part) => part.words)).toEqual([
      "1 leave",
      "2 absent",
      "1½ not decided yet",
    ]);
  });
});
