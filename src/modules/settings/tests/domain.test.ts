import { describe, expect, it } from "vitest";

import {
  createHolidaySchema,
  updateCompanySchema,
  updateThresholdsSchema,
  updateWeeklyOffSchema,
} from "../domain/schemas";
import {
  describeWeeklyOff,
  holidaysByYear,
  canRemoveHoliday,
  isUpcoming,
  lateExample,
  thresholdGroupSummaries,
  type Thresholds,
  weeklyOffChoices,
} from "../domain/settings";
import { cleanStages, PRESET_STAGES_MAX, stagesLine } from "../domain/stage-presets";

describe("updateCompanySchema", () => {
  it("trims the name and refuses an empty or overlong one", () => {
    expect(updateCompanySchema.parse({ name: "  Pixora Clips " }).name).toBe("Pixora Clips");
    expect(updateCompanySchema.safeParse({ name: "   " }).success).toBe(false);
    expect(updateCompanySchema.safeParse({ name: "x".repeat(121) }).success).toBe(false);
  });
});

describe("updateWeeklyOffSchema", () => {
  it("sorts the days and drops duplicates", () => {
    expect(updateWeeklyOffSchema.parse({ weeklyOffDays: [6, 0, 6] }).weeklyOffDays).toEqual([0, 6]);
  });

  it("accepts no days off at all", () => {
    expect(updateWeeklyOffSchema.parse({ weeklyOffDays: [] }).weeklyOffDays).toEqual([]);
  });

  it("refuses a week with no working day", () => {
    const result = updateWeeklyOffSchema.safeParse({ weeklyOffDays: [0, 1, 2, 3, 4, 5, 6] });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toMatch(/working day/);
  });

  it("refuses a weekday outside 0..6", () => {
    expect(updateWeeklyOffSchema.safeParse({ weeklyOffDays: [7] }).success).toBe(false);
    expect(updateWeeklyOffSchema.safeParse({ weeklyOffDays: [-1] }).success).toBe(false);
  });
});

describe("createHolidaySchema", () => {
  it("takes a real calendar date and a name", () => {
    expect(createHolidaySchema.parse({ date: "2026-10-02", name: " Gandhi Jayanti " })).toEqual({
      date: "2026-10-02",
      name: "Gandhi Jayanti",
    });
  });

  it("refuses a date that does not exist and an empty name", () => {
    expect(createHolidaySchema.safeParse({ date: "2026-02-30", name: "X" }).success).toBe(false);
    expect(createHolidaySchema.safeParse({ date: "02/10/2026", name: "X" }).success).toBe(false);
    expect(createHolidaySchema.safeParse({ date: "2026-10-02", name: " " }).success).toBe(false);
  });
});

describe("updateThresholdsSchema", () => {
  const valid = {
    logoutReminderTime: "20:30",
    endDayCutoffTime: "05:00",
    ackRepeatHours: "2",
    ackEscalateHours: "4",
    ackEscalateOwnerHours: "8",
    overdueEscalateHours: "24",
    emailDailyCapPerMember: "20",
    workloadWarningThreshold: "4",
    quietHoursStart: "22:00",
    quietHoursEnd: "07:00",
    defaultTaskReminders: [],
    weeklyDigestDay: "1",
    itemOverdueEscalateHours: "24",
    cycleDecideEscalateDays: "2",
    workingHoursOn: true,
    workStartTime: "10:00",
    workEndTime: "18:00",
    lateGraceMinutes: "15",
    earlyLeaveWaitMinutes: "30",
    approvalReminderUrgentMinutes: "60",
    approvalReminderHighTimes: ["17:00", "11:00", "14:00", "11:00"],
    approvalReminderDailyTime: "11:00",
  };

  it("takes the launch settings (PRODUCT §7) as numbers", () => {
    expect(updateThresholdsSchema.parse(valid)).toEqual({
      logoutReminderTime: "20:30",
      endDayCutoffTime: "05:00",
      ackRepeatHours: 2,
      ackEscalateHours: 4,
      ackEscalateOwnerHours: 8,
      overdueEscalateHours: 24,
      emailDailyCapPerMember: 20,
      workloadWarningThreshold: 4,
      quietHoursStart: "22:00",
      quietHoursEnd: "07:00",
      defaultTaskReminders: [],
      weeklyDigestDay: 1,
      itemOverdueEscalateHours: 24,
      cycleDecideEscalateDays: 2,
      workingHoursOn: true,
      workStartTime: "10:00",
      workEndTime: "18:00",
      lateGraceMinutes: 15,
      earlyLeaveWaitMinutes: 30,
      approvalReminderUrgentMinutes: 60,
      approvalReminderHighTimes: ["11:00", "14:00", "17:00"],
      approvalReminderDailyTime: "11:00",
    });
  });

  it("takes the working hours and the approval reminders in their bounds (v1.9 W4)", () => {
    expect(updateThresholdsSchema.parse({ ...valid, workingHoursOn: false }).workingHoursOn).toBe(
      false,
    );
    expect(updateThresholdsSchema.parse({ ...valid, workingHoursOn: "on" }).workingHoursOn).toBe(
      true,
    );
    for (const [field, bad] of [
      ["lateGraceMinutes", "-1"],
      ["lateGraceMinutes", "121"],
      ["earlyLeaveWaitMinutes", "4"],
      ["earlyLeaveWaitMinutes", "241"],
      ["approvalReminderUrgentMinutes", "14"],
      ["approvalReminderUrgentMinutes", "481"],
      ["workStartTime", "25:00"],
      ["approvalReminderDailyTime", "noon"],
    ] as const) {
      expect(updateThresholdsSchema.safeParse({ ...valid, [field]: bad }).success).toBe(false);
    }
    const ends = updateThresholdsSchema.safeParse({ ...valid, workEndTime: "09:00" });
    expect(ends.success).toBe(false);
    expect(ends.error?.issues[0]?.message).toBe("Work has to end after it starts.");
    expect(
      updateThresholdsSchema.safeParse({ ...valid, approvalReminderHighTimes: [] }).success,
    ).toBe(false);
    expect(
      updateThresholdsSchema.safeParse({
        ...valid,
        approvalReminderHighTimes: Array.from({ length: 9 }, (_, i) => `1${i}:00`),
      }).success,
    ).toBe(false);
  });

  it("says Late after as the time it means (sample §7)", () => {
    expect(lateExample("10:00", 15)).toBe("Started at 10:16 am counts as late");
    expect(lateExample("10:00", 0)).toBe("Started at 10:01 am counts as late");
    expect(lateExample("1", 15)).toBeNull();
  });

  it("takes the client-work escalations in their bounds (kickoff 7 amendment C E5)", () => {
    for (const [field, bad] of [
      ["itemOverdueEscalateHours", "0"],
      ["itemOverdueEscalateHours", "169"],
      ["cycleDecideEscalateDays", "0"],
      ["cycleDecideEscalateDays", "31"],
    ] as const) {
      const result = updateThresholdsSchema.safeParse({ ...valid, [field]: bad });
      expect(result.success, `${field} ${bad}`).toBe(false);
    }
    expect(
      updateThresholdsSchema.parse({
        ...valid,
        itemOverdueEscalateHours: "168",
        cycleDecideEscalateDays: "30",
      }),
    ).toMatchObject({ itemOverdueEscalateHours: 168, cycleDecideEscalateDays: 30 });
  });

  it("takes the weekly summary's day as a weekday, 0 to 6 (6.5, kickoff 6 decision 23)", () => {
    expect(updateThresholdsSchema.parse({ ...valid, weeklyDigestDay: "5" }).weeklyDigestDay).toBe(
      5,
    );
    for (const bad of ["7", "-1", "x", "1.5"]) {
      const result = updateThresholdsSchema.safeParse({ ...valid, weeklyDigestDay: bad });
      expect(result.success, bad).toBe(false);
    }
  });

  it("takes the organisation's default reminders as a checked list (5.3)", () => {
    const rules = [
      { before: 3, unit: "days" },
      { before: 2, unit: "hours" },
      { before: 0, unit: "minutes" },
    ];
    expect(
      updateThresholdsSchema.parse({ ...valid, defaultTaskReminders: rules }).defaultTaskReminders,
    ).toEqual(rules);
    const same = updateThresholdsSchema.safeParse({
      ...valid,
      defaultTaskReminders: [
        { before: 1, unit: "days" },
        { before: 24, unit: "hours" },
      ],
    });
    expect(same.success).toBe(false);
    expect(same.error?.issues[0]).toMatchObject({
      path: ["defaultTaskReminders", 1, "before"],
      message: "Another reminder is already at this time.",
    });
    expect(
      updateThresholdsSchema.safeParse({
        ...valid,
        defaultTaskReminders: [{ before: 61, unit: "days" }],
      }).success,
    ).toBe(false);
    expect(
      updateThresholdsSchema.safeParse({ ...valid, defaultTaskReminders: undefined }).success,
    ).toBe(false);
  });

  it("takes quiet hours as IST clock times, past midnight or within one day (5B decision 6)", () => {
    for (const [start, end] of [
      ["22:00", "07:00"],
      ["23:30", "06:15"],
      ["13:00", "14:00"],
      ["00:00", "23:59"],
    ]) {
      expect(
        updateThresholdsSchema.safeParse({ ...valid, quietHoursStart: start, quietHoursEnd: end })
          .success,
      ).toBe(true);
    }
  });

  it("refuses a quiet-hours time that is not HH:MM, or the same start and end", () => {
    for (const bad of ["10pm", "24:00", "7:00", ""]) {
      expect(updateThresholdsSchema.safeParse({ ...valid, quietHoursStart: bad }).success).toBe(
        false,
      );
      expect(updateThresholdsSchema.safeParse({ ...valid, quietHoursEnd: bad }).success).toBe(
        false,
      );
    }
    const same = updateThresholdsSchema.safeParse({
      ...valid,
      quietHoursStart: "22:00",
      quietHoursEnd: "22:00",
    });
    expect(same.success).toBe(false);
    expect(same.error?.issues[0]).toMatchObject({
      path: ["quietHoursEnd"],
      message: "Quiet hours can’t start and end at the same time. Choose a different end time.",
    });
  });

  it("takes a workload warning of 1 to 50 tasks, whole (kickoff 4 decision 11)", () => {
    for (const ok of ["1", "4", "50"]) {
      expect(
        updateThresholdsSchema.safeParse({ ...valid, workloadWarningThreshold: ok }).success,
      ).toBe(true);
    }
    for (const bad of ["0", "2.5", "51", ""]) {
      expect(
        updateThresholdsSchema.safeParse({ ...valid, workloadWarningThreshold: bad }).success,
      ).toBe(false);
    }
  });

  it("refuses a time that is not HH:MM", () => {
    expect(updateThresholdsSchema.safeParse({ ...valid, logoutReminderTime: "8pm" }).success).toBe(
      false,
    );
    expect(
      updateThresholdsSchema.safeParse({ ...valid, logoutReminderTime: "24:00" }).success,
    ).toBe(false);
  });

  it("takes a late End day cutoff only in the morning (3b review)", () => {
    expect(updateThresholdsSchema.safeParse({ ...valid, endDayCutoffTime: "00:00" }).success).toBe(
      true,
    );
    expect(updateThresholdsSchema.safeParse({ ...valid, endDayCutoffTime: "11:59" }).success).toBe(
      true,
    );
    expect(updateThresholdsSchema.safeParse({ ...valid, endDayCutoffTime: "12:00" }).success).toBe(
      false,
    );
    expect(updateThresholdsSchema.safeParse({ ...valid, endDayCutoffTime: "5am" }).success).toBe(
      false,
    );
  });

  it("refuses zero, fractional and absurd hours", () => {
    expect(updateThresholdsSchema.safeParse({ ...valid, ackRepeatHours: "0" }).success).toBe(false);
    expect(updateThresholdsSchema.safeParse({ ...valid, ackRepeatHours: "1.5" }).success).toBe(
      false,
    );
    expect(updateThresholdsSchema.safeParse({ ...valid, ackRepeatHours: "999" }).success).toBe(
      false,
    );
  });

  it("allows an email cap of zero but not a negative one", () => {
    expect(
      updateThresholdsSchema.safeParse({ ...valid, emailDailyCapPerMember: "0" }).success,
    ).toBe(true);
    expect(
      updateThresholdsSchema.safeParse({ ...valid, emailDailyCapPerMember: "-1" }).success,
    ).toBe(false);
  });

  it("refuses an Owner escalation that comes before the Admin one (WORKFLOWS §9)", () => {
    const result = updateThresholdsSchema.safeParse({
      ...valid,
      ackEscalateHours: "8",
      ackEscalateOwnerHours: "4",
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["ackEscalateOwnerHours"]);
  });

  it("allows both escalations at the same hour", () => {
    expect(
      updateThresholdsSchema.safeParse({
        ...valid,
        ackEscalateHours: "4",
        ackEscalateOwnerHours: "4",
      }).success,
    ).toBe(true);
  });
});

describe("weeklyOffChoices", () => {
  it("lists Monday first with the current setting applied", () => {
    const choices = weeklyOffChoices([0]);
    expect(choices.map((choice) => choice.short)).toEqual([
      "Mon",
      "Tue",
      "Wed",
      "Thu",
      "Fri",
      "Sat",
      "Sun",
    ]);
    expect(choices.filter((choice) => choice.checked).map((choice) => choice.label)).toEqual([
      "Sunday",
    ]);
  });
});

describe("describeWeeklyOff", () => {
  it("reads as a sentence", () => {
    expect(describeWeeklyOff([])).toBe("None");
    expect(describeWeeklyOff([0])).toBe("Sunday");
    expect(describeWeeklyOff([0, 6])).toBe("Saturday and Sunday");
    expect(describeWeeklyOff([0, 5, 6])).toBe("Friday, Saturday and Sunday");
  });
});

describe("holidaysByYear", () => {
  const holidays = [
    { id: "3", date: "2027-01-26", name: "Republic Day" },
    { id: "1", date: "2026-10-02", name: "Gandhi Jayanti" },
    { id: "2", date: "2026-08-15", name: "Independence Day" },
  ];

  it("groups by year, oldest first, the day in words", () => {
    const years = holidaysByYear(holidays);
    expect(years.map((year) => year.year)).toEqual(["2026", "2027"]);
    expect(years[0]?.holidays.map((holiday) => holiday.name)).toEqual([
      "Independence Day",
      "Gandhi Jayanti",
    ]);
    expect(years[0]?.holidays[0]?.day).toBe("Sat 15 Aug");
    expect(years[1]?.holidays[0]?.day).toBe("Tue 26 Jan");
  });

  it("has nothing to group when there are no holidays", () => {
    expect(holidaysByYear([])).toEqual([]);
  });
});

describe("isUpcoming", () => {
  it("counts today as upcoming", () => {
    const holiday = { id: "1", date: "2026-10-02", name: "Gandhi Jayanti" };
    expect(isUpcoming(holiday, "2026-10-02")).toBe(true);
    expect(isUpcoming(holiday, "2026-10-03")).toBe(false);
  });
});

describe("canRemoveHoliday (V5a 6b)", () => {
  it("lets the Owner remove a holiday only before its date", () => {
    const holiday = { id: "1", date: "2026-10-02", name: "Gandhi Jayanti" } as const;
    expect(canRemoveHoliday(holiday, "2026-10-01")).toBe(true);
    expect(canRemoveHoliday(holiday, "2026-10-02")).toBe(false);
    expect(canRemoveHoliday(holiday, "2026-10-03")).toBe(false);
  });
});

describe("stage presets", () => {
  it("allow up to 100 stages (6b.12, was 12)", () => {
    expect(PRESET_STAGES_MAX).toBe(100);
  });

  it("clean a typed list: trimmed, blanks dropped, order kept", () => {
    const typed = Array.from({ length: PRESET_STAGES_MAX }, (_, index) => ` Stage ${index + 1} `);
    const cleaned = cleanStages(["", ...typed, "   "]);
    expect(cleaned).toHaveLength(PRESET_STAGES_MAX);
    expect(cleaned[0]).toBe("Stage 1");
    expect(cleaned.at(-1)).toBe(`Stage ${PRESET_STAGES_MAX}`);
    expect(stagesLine(cleaned.slice(0, 3))).toBe("Stage 1 → Stage 2 → Stage 3");
  });
});

describe("thresholdGroupSummaries (6b.6)", () => {
  const thresholds: Thresholds = {
    logoutReminderTime: "20:30",
    endDayCutoffTime: "06:00",
    ackRepeatHours: 2,
    ackEscalateHours: 4,
    ackEscalateOwnerHours: 8,
    overdueEscalateHours: 24,
    emailDailyCapPerMember: 10,
    workloadWarningThreshold: 4,
    quietHoursStart: "22:00",
    quietHoursEnd: "07:00",
    defaultTaskReminders: [],
    weeklyDigestDay: 1,
    itemOverdueEscalateHours: 24,
    cycleDecideEscalateDays: 1,
    workingHoursOn: true,
    workStartTime: "10:00",
    workEndTime: "18:00",
    lateGraceMinutes: 15,
    earlyLeaveWaitMinutes: 30,
    approvalReminderUrgentMinutes: 60,
    approvalReminderHighTimes: ["11:00", "14:00", "17:00"],
    approvalReminderDailyTime: "11:00",
  };

  it("says the working hours are off when they are", () => {
    expect(thresholdGroupSummaries({ ...thresholds, workingHoursOn: false })["working-day"]).toBe(
      "Working hours off · end-of-day reminder 8:30 pm",
    );
    expect(
      thresholdGroupSummaries({ ...thresholds, approvalReminderUrgentMinutes: 90 }).approvals,
    ).toMatch(/^Urgent every 90 min/);
  });

  it("says each group's saved values in one line, the escalation order as one line", () => {
    expect(thresholdGroupSummaries(thresholds)).toEqual({
      "working-day": "10 am – 6 pm · late after 15 min · end-of-day reminder 8:30 pm",
      approvals: "Urgent every hour · high at 11 am, 2 pm, 5 pm · medium and low at 11 am",
      tasks:
        "Not noted: remind every 2 h → Admin at 4 h → Owner at 8 h · overdue → 24 h · warn at 4 tasks a day",
      "client-work": "Overdue deliverable → you after 24 h · undecided period → you after 1 day",
      notifications: "Quiet 10 pm – 7 am · up to 10 emails a day · weekly summary on Monday",
    });
  });
});
