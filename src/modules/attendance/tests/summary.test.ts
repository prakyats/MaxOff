import { describe, expect, it } from "vitest";

import {
  additionalLeaveWords,
  teamFacts,
  undecidedAtCloseWords,
  waitingWords,
  dayFigure,
  type MonthSummary,
  pendingText,
  summaryLines,
  workedHalfDays,
  teamSoFar,
  sumMonth,
  monthAlso,
  monthDaysWords,
  teamMonthWords,
  workingSoFar,
} from "../domain/summary";

const SUMMARY: MonthSummary = {
  hours: null,
  memberId: "m",
  fullName: "Asha",
  role: "staff",
  workingDays: 24,
  daysWorked: 18.5,
  presentDays: 18,
  leaveDays: 2,
  halfDays: 1,
  absentDays: 1,
  compLeaveDays: 1.5,
  additionalLeave: 3.5,
  daysOffWorked: 1,
  pendingDays: 2,
  overtimeNotes: 3,
  overtimeGranted: 1,
  creditsGranted: 2.5,
  creditsUsed: 1.5,
  creditsExpired: 0.5,
};

describe("a closed month's undecided days (22 Dec 2026)", () => {
  it("are said as they were at the close", () => {
    expect(undecidedAtCloseWords(0.5)).toBe("½ day not decided at close");
    expect(undecidedAtCloseWords(1)).toBe("1 day not decided at close");
    expect(undecidedAtCloseWords(2.5)).toBe("2½ days not decided at close");
  });
});

describe("dayFigure", () => {
  it("writes halves as ½, never as decimals", () => {
    expect(dayFigure(0)).toBe("0");
    expect(dayFigure(0.5)).toBe("½");
    expect(dayFigure(4)).toBe("4");
    expect(dayFigure(18.5)).toBe("18½");
  });
});

describe("summaryLines (PRODUCT §4.18, in its order)", () => {
  const lines = summaryLines(SUMMARY);

  it("lists the table's lines in order", () => {
    expect(lines.map((line) => line.label)).toEqual([
      "Working days",
      "Days worked",
      "Leave",
      "Half days",
      "Absent",
      "Comp leave used",
      "Additional leave",
      "Days off worked",
      "Overtime notes",
      "Comp leave credits",
    ]);
  });

  it("marks additional leave as the one that can reduce pay, with its formula", () => {
    const additional = lines.find((line) => line.key === "additional");
    expect(additional?.emphasis).toBe(true);
    expect(additional?.value).toBe("3½");
    expect(additional?.detail).toContain("Comp leave never counts");
    expect(lines.filter((line) => line.emphasis)).toHaveLength(1);
  });

  it("reads each figure", () => {
    const value = (key: string) => lines.find((line) => line.key === key)?.value;
    expect(value("working")).toBe("24");
    expect(value("worked")).toBe("18½");
    // W6: three labelled rows instead of "2 · 1 · 1".
    expect(value("leave")).toBe("2");
    expect(value("half")).toBe("1");
    expect(value("absent")).toBe("1");
    expect(value("comp")).toBe("1½");
    expect(value("off")).toBe("1");
    expect(value("overtime")).toBe("3");
    expect(value("credits")).toBe("2½");
    expect(lines.find((line) => line.key === "credits")?.detail).toBe(
      "2½ granted · 1½ used · ½ expired",
    );
  });
});

describe("a split day in the month (v2.0.1, WORKFLOWS §2b)", () => {
  // One decided day off made of a ½ comp morning and an ordinary afternoon, nothing else: what
  // `month_summary()` answers for it (½ comp, ½ additional leave, one of the half days, nothing
  // worked).
  const split: MonthSummary = {
    ...SUMMARY,
    daysWorked: 0,
    presentDays: 0,
    leaveDays: 0,
    halfDays: 1,
    absentDays: 0,
    compLeaveDays: 0.5,
    additionalLeave: 0.5,
    daysOffWorked: 0,
    pendingDays: 0,
  };
  const lines = summaryLines(split);
  const line = (key: string) => lines.find((entry) => entry.key === key);

  it("shows ½ comp leave and ½ additional leave, and the day among the half days", () => {
    expect(line("comp")?.value).toBe("½");
    expect(line("additional")?.value).toBe("½");
    expect(line("half")?.value).toBe("1");
    expect(line("leave")?.value).toBe("0");
  });

  it("names no half worked under Days worked: nothing of a split day is worked", () => {
    expect(line("worked")?.value).toBe("0");
    expect(line("worked")?.detail).toBe("0 present · 0 half days");
    expect(workedHalfDays(split)).toBe(0);
  });

  it("counts the half days that were half worked from the server's figures", () => {
    // 18 present and one half day worked: 18½.
    expect(workedHalfDays(SUMMARY)).toBe(1);
    expect(summaryLines(SUMMARY).find((entry) => entry.key === "worked")?.detail).toBe(
      "18 present · 1 half day",
    );
    // A ½ comp day worked its other half: it is in days worked, never in halfDays.
    expect(workedHalfDays({ daysWorked: 3.5, presentDays: 3 })).toBe(1);
  });
});

describe("pendingText", () => {
  it("names the days waiting, and nothing when none wait", () => {
    expect(pendingText(0)).toBeNull();
    expect(pendingText(1)).toBe("1 day waiting for your review");
    expect(pendingText(3)).toBe("3 days waiting for your review");
  });
});

describe("the team's month so far (v3.6, locked design)", () => {
  const team = (over: Partial<Parameters<typeof teamSoFar>[0]>) => ({
    daysWorked: 0,
    leaveDays: 0,
    absentDays: 0,
    pendingDays: 0,
    ...over,
  });

  it("splits the working days so far into worked, leave, absent and not decided", () => {
    const glance = teamSoFar(
      team({ daysWorked: 131.5, leaveDays: 8, absentDays: 2, pendingDays: 2.5 }),
      144,
    );
    expect(glance.percent).toBe(91);
    expect(glance.parts.map((part) => part.part)).toEqual(["worked", "leave", "absent", "waiting"]);
    expect(glance.parts.reduce((sum, part) => sum + part.share, 0)).toBeCloseTo(100);
  });

  it("never past the whole; nothing so far, nothing", () => {
    const glance = teamSoFar(team({ daysWorked: 12 }), 10);
    expect(glance.percent).toBe(100);
    expect(glance.parts.reduce((sum, part) => sum + part.share, 0)).toBeCloseTo(100);
    expect(teamSoFar(team({}), 0)).toEqual({ percent: 0, parts: [] });
  });

  it("adds the team up, half days too", () => {
    const person = (over: object) => ({ workingDays: 22, halfDays: 0, ...team(over) });
    expect(
      sumMonth([
        person({ daysWorked: 5, leaveDays: 1, halfDays: 1 }),
        person({ daysWorked: 3, pendingDays: 2 }),
      ]),
    ).toEqual({
      workingDays: 44,
      daysWorked: 8,
      leaveDays: 1,
      absentDays: 0,
      pendingDays: 2,
      halfDays: 1,
    });
  });
});

describe("the Month report's declutter (owner, 3 Dec 2026)", () => {
  it("says only what the strip cannot: left early not answered, overtime, comp leave", () => {
    const hours = {
      lateDays: 4,
      lateMinutes: 90,
      leftUnanswered: 1,
      earlyLeavesApproved: 0,
      halfDaysMorning: 1,
      halfDaysAfternoon: 0,
    };
    expect(monthAlso({ hours, overtimeNotes: 2, creditsGranted: 1 })).toEqual([
      { key: "unanswered", words: "1 left early, not answered", tone: "attention" },
      { key: "overtime", words: "2 overtime" },
      { key: "comp", words: "1 comp leave" },
    ]);
    expect(
      monthAlso({ hours: { ...hours, leftUnanswered: 0 }, overtimeNotes: 0, creditsGranted: 0 }),
    ).toEqual([]);
    expect(monthAlso({ hours: null, overtimeNotes: 0, creditsGranted: 0.5 })).toEqual([
      { key: "comp", words: "½ comp leave" },
    ]);
  });

  it("counts a person's working days so far from the whole month's", () => {
    const calendar = { working: 27, soFarDays: 16 };
    expect(workingSoFar(27, calendar)).toBe(16);
    // Joined on working day 6: 22 working days in the month, 11 so far.
    expect(workingSoFar(22, calendar)).toBe(11);
    expect(workingSoFar(5, calendar)).toBe(0);
  });

  it("writes the team card's line and the By person header's days", () => {
    const calendar = { working: 27, gone: 15, soFarDays: 16, todayWorking: true, current: true };
    expect(teamMonthWords(calendar, 9)).toBe(
      "Working day 16 of 27 · 15 gone, 12 left including today ·\u00a09\u00a0people",
    );
    expect(teamMonthWords({ ...calendar, todayWorking: false, soFarDays: 15 }, 1)).toBe(
      "15 gone, 12 left ·\u00a01\u00a0person",
    );
    expect(teamMonthWords({ ...calendar, current: false }, 9)).toBe(
      "27 working days ·\u00a09\u00a0people",
    );
    expect(monthDaysWords("2026-12-01", "2026-12-18", 16)).toBe("1–18 Dec · 16 working days");
    expect(monthDaysWords("2026-11-01", "2026-11-30", 1)).toBe("1–30 Nov · 1 working day");
  });
});

describe("v3.12 the Team card's boxes and waiting row", () => {
  const hours = (lateDays: number, leftUnanswered = 0) => ({
    lateDays,
    lateMinutes: lateDays * 20,
    leftUnanswered,
    earlyLeavesApproved: 0,
    halfDaysMorning: 0,
    halfDaysAfternoon: 0,
  });
  const people: MonthSummary[] = [
    { ...SUMMARY, memberId: "a", fullName: "Rohan Das", hours: hours(3, 1), pendingDays: 1.5 },
    { ...SUMMARY, memberId: "b", fullName: "Dev Nair", hours: hours(0), pendingDays: 1 },
    { ...SUMMARY, memberId: "c", fullName: "Anu Rao", hours: null, pendingDays: 0 },
  ];

  it("adds up every row (the card == Σ the rows below it)", () => {
    const facts = teamFacts(people);
    expect(facts.lateStarts).toBe(3);
    expect(facts.latePeople).toBe(1);
    expect(facts.leftUnanswered).toBe(1);
    expect(facts.overtimeNotes).toBe(SUMMARY.overtimeNotes * 3);
    expect(facts.compEarned).toBe(SUMMARY.creditsGranted * 3);
    expect(facts.compUsed).toBe(SUMMARY.creditsUsed * 3);
    expect(facts.waiting).toBe(2.5);
    expect(facts.waitingPeople.reduce((sum, p) => sum + p.days, 0)).toBe(facts.waiting);
  });

  it("names who waits, most first, then by name, leaving out who has none", () => {
    expect(teamFacts(people).waitingPeople.map((p) => [p.fullName, p.days])).toEqual([
      ["Rohan Das", 1.5],
      ["Dev Nair", 1],
    ]);
  });

  it("says the waiting days, or a quiet line when none wait", () => {
    expect(waitingWords(2.5)).toBe("2½ days waiting for your review");
    expect(waitingWords(1)).toBe("1 day waiting for your review");
    expect(waitingWords(0.5)).toBe("½ day waiting for your review");
    expect(waitingWords(0)).toBe("Nothing waiting for your review");
  });
});

describe("v3.12 additional leave with its sum", () => {
  it("writes only the parts above zero", () => {
    expect(additionalLeaveWords({ leaveDays: 1, halfDays: 0, absentDays: 1 })).toBe(
      "1 leave + 1 absent",
    );
    expect(additionalLeaveWords({ leaveDays: 2, halfDays: 1, absentDays: 0 })).toBe(
      "2 leave + ½ × 1 half day",
    );
    expect(additionalLeaveWords({ leaveDays: 0, halfDays: 0, absentDays: 0 })).toBeNull();
  });
});
