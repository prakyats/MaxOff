import { describe, expect, it } from "vitest";

import { describeEvent, describeHistoryDay, type HistoryDay } from "../domain/history";
import {
  approvedLabel,
  attendanceFacts,
  expectedToday,
  type PendingDay,
  pendingDayRows,
  pendingDetail,
  pendingShort,
  pendingLabel,
  pendingLate,
  pendingTimes,
  canClearLate,
  withLateCleared,
  pendingOutcome,
  sortPending,
  dayIdOf,
  pendingSince,
  pendingWas,
  saysAsked,
  splitAsks,
  isRoutineDay,
  mayHaveRoutineDays,
  routineSelection,
  setHoursMembers,
  routineDaysLabel,
  summariseToday,
  todayBucket,
  type TodayDetailRow,
  todayPersonFromRow,
  type TodayPerson,
} from "../domain/review";
import { correctDaySchema } from "../domain/schemas";

const PERSON: TodayPerson = {
  memberId: "m-1",
  name: "Asha Rao",
  jobTitle: "Editor",
  started: true,
  dayId: null,
  state: null,
  finalStatus: null,
  submittedChoice: null,
  startedAt: null,
  endedAt: null,
  endNotRecorded: false,
  overtimeFlag: false,
  isDayOff: false,
  onLeave: false,
  leaveType: null,
};
const person = (patch: Partial<TodayPerson>): TodayPerson => ({ ...PERSON, ...patch });

describe("todayBucket: the four counts of today's card (WORKFLOWS §1 'Settled in 2.4')", () => {
  it("waiting for a decision beats everything, a Present on a leave day included", () => {
    expect(
      todayBucket(person({ dayId: "d", state: "pending_review", submittedChoice: "present" })),
    ).toBe("waiting");
    expect(
      todayBucket(
        person({ dayId: "d", state: "pending_review", submittedChoice: "present", onLeave: true }),
      ),
    ).toBe("waiting");
  });

  it("not chosen yet: a day opened without a choice, or no day at all", () => {
    expect(todayBucket(person({ dayId: "d", state: "awaiting_choice" }))).toBe("not_chosen");
    expect(todayBucket(person({}))).toBe("not_chosen");
  });

  it("present and on leave follow the decided outcome", () => {
    expect(todayBucket(person({ dayId: "d", state: "approved", finalStatus: "present" }))).toBe(
      "present",
    );
    expect(todayBucket(person({ dayId: "d", state: "corrected", finalStatus: "present" }))).toBe(
      "present",
    );
    for (const status of ["leave", "half_day", "comp_leave"] as const) {
      expect(todayBucket(person({ dayId: "d", state: "approved", finalStatus: status }))).toBe(
        "on_leave",
      );
    }
  });

  it("approved leave counts before the person signs in; they are not 'not chosen'", () => {
    expect(todayBucket(person({ onLeave: true, leaveType: "leave" }))).toBe("on_leave");
  });

  it("puts a decided absence in Absent, which is on the board but not on the card", () => {
    expect(todayBucket(person({ dayId: "d", state: "corrected", finalStatus: "absent" }))).toBe(
      "absent",
    );
    expect(todayBucket(person({ dayId: "d", state: "approved", finalStatus: "absent" }))).toBe(
      "absent",
    );
    const summary = summariseToday(
      [person({ dayId: "d", state: "approved", finalStatus: "absent" })],
      false,
    );
    expect(summary.counts).toEqual({
      waiting: 0,
      not_chosen: 0,
      present: 0,
      on_leave: 0,
      absent: 1,
      end_not_recorded: 0,
    });
    expect(summary.board.map((group) => group.bucket)).toEqual(["absent"]);
  });

  it("leaves out only whoever is not expected: the joining day, and a day off not come in", () => {
    expect(todayBucket(person({ started: false }))).toBeNull();
    expect(todayBucket(person({ isDayOff: true }))).toBeNull();
    expect(todayBucket(person({ isDayOff: true, onLeave: true }))).toBeNull();
  });

  it("on a day off, those who came in still count", () => {
    expect(todayBucket(person({ isDayOff: true, dayId: "d", state: "awaiting_choice" }))).toBe(
      "not_chosen",
    );
    expect(
      todayBucket(
        person({ isDayOff: true, dayId: "d", state: "pending_review", submittedChoice: "present" }),
      ),
    ).toBe("waiting");
  });
});

describe("summariseToday: the card and the board from one read", () => {
  const people = [
    person({ memberId: "1", name: "Zara", dayId: "d1", state: "approved", finalStatus: "present" }),
    person({ memberId: "2", name: "Bala", onLeave: true, leaveType: "leave" }),
    person({ memberId: "3", name: "Chitra" }),
    person({
      memberId: "4",
      name: "Dev",
      dayId: "d4",
      state: "pending_review",
      submittedChoice: "leave",
    }),
    person({ memberId: "5", name: "Asha", dayId: "d5", state: "approved", finalStatus: "present" }),
    person({ memberId: "6", name: "New", started: false }),
    person({
      memberId: "7",
      name: "Eshwar",
      dayId: "d7",
      state: "pending_review",
      submittedChoice: "present",
    }),
  ];

  it("counts each bucket once", () => {
    expect(summariseToday(people, false).counts).toEqual({
      waiting: 2,
      not_chosen: 1,
      present: 2,
      on_leave: 1,
      absent: 0,
      end_not_recorded: 0,
    });
  });

  it("counts the decided absences, and yesterday's End day not recorded (decision 24, amended 2026-10-08)", () => {
    const yesterday = [
      person({
        memberId: "9",
        name: "Open",
        dayId: "y9",
        state: "pending_review",
        submittedChoice: "present",
        startedAt: "2026-10-07T03:30:00Z",
        endNotRecorded: true,
      }),
    ];
    const summary = summariseToday(
      [
        ...people,
        person({
          memberId: "8",
          name: "Gone",
          dayId: "d8",
          state: "approved",
          finalStatus: "absent",
        }),
        person({
          memberId: "9",
          name: "Open",
          dayId: "d9",
          state: "approved",
          finalStatus: "present",
        }),
      ],
      false,
      yesterday,
    );
    expect(summary.counts).toMatchObject({ present: 3, absent: 1, end_not_recorded: 1 });
    expect(attendanceFacts(summary, 0)).toEqual([
      { key: "in", words: "0 in", tone: "neutral" },
      { key: "not_chosen", words: "1 not started", tone: "attention" },
      { key: "absent", words: "1 absent", tone: "danger" },
      { key: "end_not_recorded", words: "1 didn't end yesterday", tone: "danger" },
    ]);
  });

  describe("attendanceFacts (the Owner's Today, one line, owner 22 Dec 2026)", () => {
    const counts = {
      waiting: 0,
      not_chosen: 0,
      present: 0,
      on_leave: 0,
      absent: 0,
      end_not_recorded: 0,
    };
    const words = (over: Partial<typeof counts>, more: { in?: number; late?: number } = {}) =>
      attendanceFacts(
        { isDayOff: false, counts: { ...counts, ...over }, in: more.in ?? 0 },
        more.late ?? 0,
      ).map((fact) => `${fact.words}${fact.tone === "neutral" ? "" : ` (${fact.tone})`}`);

    it("says who is in, then only what is out of the ordinary", () => {
      expect(words({}, { in: 11 })).toEqual(["11 in"]);
      expect(words({ not_chosen: 5 }, { in: 6, late: 1 })).toEqual([
        "6 in",
        "5 not started (attention)",
        "1 late",
      ]);
      expect(words({ absent: 2, end_not_recorded: 1 }, { in: 3 })).toEqual([
        "3 in",
        "2 absent (danger)",
        "1 didn't end yesterday (danger)",
      ]);
      expect(words({})).toEqual(["0 in"]);
    });

    it("never repeats what the page says elsewhere: the days to approve, who is on leave", () => {
      expect(words({ waiting: 4, on_leave: 2, present: 1 }, { in: 5 })).toEqual(["5 in"]);
    });

    it("says a day off, and counts only who came in", () => {
      const off = (inToday: number) =>
        attendanceFacts({ isDayOff: true, counts, in: inToday }, 0).map((fact) => fact.words);
      expect(off(0)).toEqual(["Day off"]);
      expect(off(2)).toEqual(["Day off", "2 in"]);
    });
  });

  it("orders the board by what needs the Owner, then by name", () => {
    const board = summariseToday(people, false).board;
    expect(board.map((group) => group.bucket)).toEqual([
      "waiting",
      "not_chosen",
      "present",
      "on_leave",
    ]);
    expect(board.map((group) => group.people.map((p) => p.name))).toEqual([
      ["Dev", "Eshwar"],
      ["Chitra"],
      ["Asha", "Zara"],
      ["Bala"],
    ]);
  });

  it("drops empty groups and keeps the day-off flag for the card", () => {
    const summary = summariseToday([person({ isDayOff: true })], true);
    expect(summary.isDayOff).toBe(true);
    expect(summary.board).toEqual([]);
    expect(summary.counts).toEqual({
      waiting: 0,
      not_chosen: 0,
      present: 0,
      on_leave: 0,
      absent: 0,
      end_not_recorded: 0,
    });
  });
});

const PENDING: PendingDay = {
  id: "a",
  memberId: "m",
  memberName: "Asha Rao",
  workDate: "2026-09-24",
  submittedChoice: "present",
  finalStatus: null,
  proposedBySystem: false,
  onApprovedLeave: false,
  isDayOff: false,
  startedAt: null,
  note: null,
  submittedAt: "2026-09-24T03:40:00Z",
  updatedAt: "2026-09-24T03:40:00Z",
};
const pending = (patch: Partial<PendingDay>): PendingDay => ({ ...PENDING, ...patch });

describe("the Attendance group's rows", () => {
  it("says what approving would record", () => {
    expect(pendingOutcome(pending({}))).toBe("present");
    expect(pendingOutcome(pending({ submittedChoice: null, finalStatus: "absent" }))).toBe(
      "absent",
    );
    expect(pendingLabel(pending({ submittedChoice: null, finalStatus: "absent" }))).toBe(
      "Absent (proposed)",
    );
    expect(pendingLabel(pending({ onApprovedLeave: true }))).toBe("Present on a leave day");
    expect(pendingLabel(pending({ isDayOff: true }))).toBe("Present on a day off");
    expect(approvedLabel(pending({ submittedChoice: "half_day" }))).toBe(
      "Approved Asha Rao's half day",
    );
  });

  it("writes the Owner's Approvals row's one fact: what the day is, and which (22 Dec 2026)", () => {
    const today = "2026-10-09";
    const row = (over: Parameters<typeof pending>[0]) => pendingShort(pending(over), today);
    // Proposed by the 23:59 job: the line says so (owner 9 Oct, again 23 Dec 2026).
    expect(row({ submittedChoice: null, finalStatus: "absent", workDate: "2026-10-08" })).toBe(
      "Absent (proposed) · Thu 8",
    );
    expect(row({ workDate: "2026-10-07", lateMinutes: 31 })).toBe("31 min late · Wed 7");
    // Exact, never rounded to the half hour.
    expect(row({ workDate: today, lateMinutes: 65 })).toBe("1 h 5 min late · Today");
    expect(row({ workDate: "2026-10-04", isDayOff: true })).toBe("Day off worked · Sun 4");
    expect(row({ workDate: "2026-10-07", onApprovedLeave: true })).toBe(
      "Present on a leave day · Wed 7",
    );
    expect(row({ workDate: today, submittedChoice: "half_day" })).toBe("Half day · Today");
    expect(row({ workDate: today })).toBe("Present · Today");
    expect(row({ workDate: "2026-09-30" })).toBe("Present · Wed 30 Sep");
  });

  it("writes the Owner's Today row's one fact, what and when, as he walked it (23 Dec 2026)", () => {
    // A proposed absence from the 23:59 job: which day.
    expect(
      pendingDetail(
        pending({ submittedChoice: null, finalStatus: "absent", workDate: "2026-10-08" }),
        "2026-10-09",
      ),
    ).toBe("Absent (proposed) · Thu 8");
    // Today's day, started at 10:12 IST (04:42Z): the start is why it is not among the on-time ones.
    expect(
      pendingDetail(
        pending({ workDate: "2026-10-09", startedAt: "2026-10-09T04:42:00Z" }),
        "2026-10-09",
      ),
    ).toBe("Present · started 10:12 am");
    // An earlier day says when it started too, so a late start never reads as any other day.
    expect(
      pendingDetail(
        pending({ workDate: "2026-10-07", startedAt: "2026-10-07T08:35:00Z" }),
        "2026-10-09",
      ),
    ).toBe("Present · Wed 7, started 2:05 pm");
    expect(pendingDetail(pending({ workDate: "2026-09-30" }), "2026-10-01")).toBe(
      "Present · Wed 30 Sep",
    );
    // Today with no start (a half day chosen before it began).
    expect(
      pendingDetail(
        pending({ workDate: "2026-10-09", submittedChoice: "half_day", startedAt: null }),
        "2026-10-09",
      ),
    ).toBe("Half day · today");
  });

  it("orders oldest first: by date, then by when it was sent", () => {
    const sorted = sortPending([
      pending({ id: "c", workDate: "2026-09-24", submittedAt: "2026-09-24T05:00:00Z" }),
      pending({ id: "a", workDate: "2026-09-23", submittedAt: "2026-09-23T09:00:00Z" }),
      pending({ id: "b", workDate: "2026-09-24", submittedAt: "2026-09-24T03:00:00Z" }),
    ]);
    expect(sorted.map((day) => day.id)).toEqual(["a", "b", "c"]);
  });
});

describe("the history in the Owner's words (one vocabulary, turned around)", () => {
  const owner = { kind: "owner" as const, name: "Asha Rao" };
  const base = {
    id: 1,
    fromStatus: null,
    toStatus: "leave" as const,
    reason: null,
    at: "2026-09-24T03:40:00Z",
  };

  it("names the person where the member reads 'you'", () => {
    expect(
      describeEvent({ ...base, action: "submitted", actor: "you", reason: "Fever" }, owner),
    ).toEqual({
      text: "Asha Rao chose leave",
      note: "Asha Rao's note: Fever",
    });
    expect(
      describeEvent(
        { ...base, action: "submitted", actor: "you", fromStatus: "leave", toStatus: "present" },
        owner,
      ).text,
    ).toBe("Asha Rao said they're working on a day of approved leave");
    expect(
      describeEvent({ ...base, action: "overtime_flagged", actor: "you", reason: "Launch" }, owner),
    ).toEqual({
      text: "Asha Rao flagged overtime",
      note: "Asha Rao's note: Launch",
    });
  });

  it("speaks to the Owner as 'you'", () => {
    expect(describeEvent({ ...base, action: "approved", actor: "owner" }, owner).text).toBe(
      "You approved leave",
    );
    expect(
      describeEvent(
        { ...base, action: "corrected", actor: "owner", toStatus: "absent", reason: "Not in" },
        owner,
      ),
    ).toEqual({ text: "You changed it to absent", note: "Your reason: Not in" });
  });

  it("keeps the system's own changes in the same words", () => {
    expect(
      describeEvent(
        { ...base, action: "corrected", actor: "system", reason: "leave approved" },
        owner,
      ).text,
    ).toBe("Changed to leave: their leave request was approved");
    expect(
      describeEvent(
        {
          ...base,
          action: "corrected",
          actor: "system",
          reason: "leave cancelled",
          toStatus: null,
        },
        owner,
      ).text,
    ).toBe("Their leave was cancelled, so the day asked for a choice again");
  });

  it("tells the Owner a waiting day waits for them", () => {
    const day: HistoryDay = {
      id: "d",
      workDate: "2026-09-24",
      state: "pending_review",
      submittedChoice: "present",
      finalStatus: null,
      isDayOff: false,
      workedOnLeave: false,
      startedAt: null,
      endedAt: null,
      endNotRecorded: false,
      overtimeFlag: false,
      overtimeReason: null,
      events: [],
    };
    expect(describeHistoryDay(day, owner).standing).toBe("Waiting for you");
    expect(describeHistoryDay(day).standing).toBe("Waiting for the Owner");
    expect(
      describeHistoryDay(
        {
          ...day,
          state: "corrected",
          finalStatus: "absent",
          events: [{ ...base, action: "corrected", actor: "owner", toStatus: "absent" }],
        },
        owner,
      ).standing,
    ).toBe("Changed by you");
  });

  it("names the person by their full name in a sentence (Kickoff 4 decision 30)", () => {
    const owner = { kind: "owner" as const, name: "  Asha   Rao " };
    expect(
      describeEvent({ ...base, action: "submitted", actor: "you", reason: null }, owner).text,
    ).toBe("Asha Rao chose leave");
  });
});

describe("correctDaySchema: a correction always asks for a reason", () => {
  const id = "00000000-0000-4000-8000-000000000001";
  it("accepts a status and a reason", () => {
    expect(correctDaySchema.parse({ dayId: id, status: "absent", reason: " Not in " })).toEqual({
      dayId: id,
      askId: null,
      status: "absent",
      half: null,
      compHalf: null,
      reason: "Not in",
    });
    // v5.1.3: from the line of an ask to leave early, which goes with the day.
    const askId = "00000000-0000-4000-8000-000000000002";
    for (const status of ["present", "half_day", "split"])
      expect(
        correctDaySchema.parse({ dayId: id, askId, status, half: "morning", reason: "Was off" }),
      ).toMatchObject({ dayId: id, askId });
  });
  it("maps a half day, a ½ comp day and a split day onto attendance_decide's arguments (v2.0.1)", () => {
    const parse = (input: Record<string, unknown>) =>
      correctDaySchema.parse({ dayId: id, reason: "Was off", ...input });
    expect(parse({ status: "half_day", half: "morning" })).toMatchObject({
      status: "half_day",
      half: "morning",
      compHalf: null,
    });
    // ½ comp: the comp half is the half that is off.
    expect(parse({ status: "half_day", half: "afternoon", comp: true })).toMatchObject({
      status: "half_day",
      half: "afternoon",
      compHalf: "afternoon",
    });
    // "Full day: ½ comp + ½ leave": status leave with the comp half, no half off.
    expect(parse({ status: "split", half: "morning" })).toMatchObject({
      status: "leave",
      half: null,
      compHalf: "morning",
    });
    // Anything else sends neither, whatever came with it.
    expect(parse({ status: "leave", half: "morning", comp: true })).toMatchObject({
      status: "leave",
      half: null,
      compHalf: null,
    });
    expect(parse({ status: "present", half: "morning" })).toMatchObject({
      half: null,
      compHalf: null,
    });
  });
  it("needs the half for a half day and a split day", () => {
    const fields = (status: string) =>
      correctDaySchema
        .safeParse({ dayId: id, status, reason: "Was off" })
        .error?.issues.map((issue) => [issue.path.join("."), issue.message]);
    expect(fields("half_day")).toEqual([["half", "Choose which half was off."]]);
    expect(fields("split")).toEqual([["half", "Choose which half is comp leave."]]);
  });
  it("refuses no status and a missing reason, with the field's own message", () => {
    const result = correctDaySchema.safeParse({ dayId: id, status: "", reason: " " });
    expect(result.success).toBe(false);
    const fields = result.error?.issues.map((issue) => issue.path.join("."));
    expect(fields).toEqual(expect.arrayContaining(["status", "reason"]));
  });
});

describe("the board never drops anyone expected today", () => {
  const states = [null, "awaiting_choice", "pending_review", "approved", "corrected"] as const;
  const statuses = [null, "present", "leave", "half_day", "comp_leave", "absent"] as const;
  const everyone: TodayPerson[] = [];
  let n = 0;
  for (const started of [true, false])
    for (const isDayOff of [false, true])
      for (const onLeave of [false, true])
        for (const state of states)
          for (const finalStatus of statuses) {
            n += 1;
            everyone.push(
              person({
                memberId: `m-${n}`,
                name: `Person ${n}`,
                started,
                isDayOff,
                onLeave,
                leaveType: onLeave ? "leave" : null,
                state,
                dayId: state === null ? null : `d-${n}`,
                finalStatus:
                  state === "approved" || state === "corrected" ? (finalStatus ?? "present") : null,
                submittedChoice: state === "pending_review" ? "present" : null,
              }),
            );
          }

  it("places every expected person in exactly one group, and nobody else", () => {
    const { board } = summariseToday(everyone, false);
    const placed = board.flatMap((group) => group.people.map((p) => p.memberId));
    expect(new Set(placed).size).toBe(placed.length);
    expect(placed.sort()).toEqual(
      everyone
        .filter(expectedToday)
        .map((p) => p.memberId)
        .sort(),
    );
  });

  it("counts on the card everyone on the board, the Absent group as its own count (decision 24)", () => {
    const { board, counts } = summariseToday(everyone, false, everyone.slice(0, 2));
    const size = (bucket: string) =>
      board.find((group) => group.bucket === bucket)?.people.length ?? 0;
    const onCard = board
      .filter((group) => group.bucket !== "absent")
      .reduce((total, group) => total + group.people.length, 0);
    expect(counts.waiting + counts.not_chosen + counts.present + counts.on_leave).toBe(onCard);
    expect(counts.absent).toBe(size("absent"));
    // Amended decision 24 (2026-10-08): the count is yesterday's unended days, not today's board.
    expect(counts.end_not_recorded).toBe(2);
    expect(summariseToday(everyone, false).counts.end_not_recorded).toBe(0);
  });
});

describe("the day reads' rows, exactly as the RPCs answer them (decision 24, amended 2026-10-08)", () => {
  // `attendance_end_not_recorded_yesterday()` answers in `attendance_today_detail()`'s columns:
  // yesterday's day as it stands, `started` and `end_not_recorded` true.
  const yesterdayRow: TodayDetailRow = {
    member_id: "00000000-0000-4000-8000-000000000003",
    full_name: "Kiran Rao",
    job_title: null,
    started: true,
    day_id: "00000000-0000-4000-8000-0000000000d3",
    state: "pending_review",
    final_status: null,
    submitted_choice: "present",
    proposed_by_system: false,
    overtime_flag: false,
    is_day_off: false,
    on_leave: false,
    leave_type: null,
    started_at: "2026-10-07T03:42:00+00:00",
    ended_at: null,
    end_not_recorded: true,
  };
  // A person with no day yet: `attendance_today_detail()` answers nulls in the day's columns.
  const noDayRow: TodayDetailRow = {
    member_id: "00000000-0000-4000-8000-000000000004",
    full_name: "Lata",
    job_title: "Editor",
    started: true,
    day_id: null,
    state: null,
    final_status: null,
    submitted_choice: null,
    proposed_by_system: false,
    overtime_flag: false,
    is_day_off: false,
    on_leave: false,
    leave_type: null,
    started_at: null,
    ended_at: null,
    end_not_recorded: false,
  };

  it("maps a row to the person the card and the board use", () => {
    expect(todayPersonFromRow(yesterdayRow)).toEqual({
      memberId: "00000000-0000-4000-8000-000000000003",
      name: "Kiran Rao",
      jobTitle: null,
      started: true,
      dayId: "00000000-0000-4000-8000-0000000000d3",
      state: "pending_review",
      finalStatus: null,
      submittedChoice: "present",
      startedAt: "2026-10-07T03:42:00+00:00",
      endedAt: null,
      endNotRecorded: true,
      overtimeFlag: false,
      isDayOff: false,
      onLeave: false,
      leaveType: null,
    });
    expect(
      todayPersonFromRow({ ...noDayRow, overtime_flag: null, end_not_recorded: null }),
    ).toMatchObject({ dayId: null, state: null, overtimeFlag: false, endNotRecorded: false });
  });

  it("counts yesterday's rows", () => {
    const today = [todayPersonFromRow(noDayRow)];
    const yesterday = [todayPersonFromRow(yesterdayRow)];
    const summary = summariseToday(today, false, yesterday);
    expect(summary.counts).toMatchObject({ not_chosen: 1, end_not_recorded: 1 });
    expect(summariseToday(today, false, []).counts.end_not_recorded).toBe(0);
  });
});

describe("pendingDayRows (L8: one row per person on the Owner's Today)", () => {
  it("folds a person's several days into one row and keeps a single day as it is", () => {
    const absent = { submittedChoice: null, memberId: "p", memberName: "PShetty" } as const;
    const rows = pendingDayRows([
      pending({ id: "1", ...absent, workDate: "2026-10-12" }),
      pending({ id: "2", workDate: "2026-10-13" }),
      pending({ id: "3", ...absent, workDate: "2026-10-14" }),
      pending({ id: "4", ...absent, workDate: "2026-10-15" }),
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      kind: "person",
      person: { memberName: "PShetty", label: "3 days proposed absent" },
    });
    expect(rows[0]?.kind === "person" && rows[0].person.days.map((d) => d.id)).toEqual([
      "1",
      "3",
      "4",
    ]);
    expect(rows[1]).toMatchObject({ kind: "day", day: { id: "2" } });
  });

  it("names the same choice, or says 'to review' when the days differ", () => {
    const same = pendingDayRows([pending({ id: "1" }), pending({ id: "2" })]);
    expect(same[0]?.kind === "person" && same[0].person.label).toBe("2 days present");
    const mixed = pendingDayRows([
      pending({ id: "1" }),
      pending({ id: "2", submittedChoice: null }),
    ]);
    expect(mixed[0]?.kind === "person" && mixed[0].person.label).toBe("2 days to review");
  });

  it("says a late start's own line in the panel: by how much, and why", () => {
    expect(pendingLate(pending({ lateMinutes: 31, lateReason: "Rain, no autos" }))).toEqual([
      { label: "Late", value: "31 min · “Rain, no autos”" },
    ]);
    expect(pendingLate(pending({ lateMinutes: 95, lateReason: null }))).toEqual([
      { label: "Late", value: "1 h 35 min" },
    ]);
    expect(pendingLate(pending({}))).toEqual([]);
  });
});

describe("v7.2: a Late their phone tried to avoid with no network", () => {
  const TRIED = "2026-09-24T04:22:00Z"; // 9:52 am
  const late = pending({
    startedAt: "2026-09-24T04:52:00Z",
    lateMinutes: 22,
    lateReason: "No network. First tried 9:52 am (phone time)",
    phoneTry: { triedAt: TRIED, clockOffSeconds: 2, inTime: true },
  });

  it("offers Clear Late only for a Late first tried in time", () => {
    expect(canClearLate(late)).toBe(true);
    expect(canClearLate({ ...late, phoneTry: null })).toBe(false);
    expect(canClearLate({ ...late, lateMinutes: null })).toBe(false);
    expect(
      canClearLate({ ...late, phoneTry: { triedAt: TRIED, clockOffSeconds: 0, inTime: false } }),
    ).toBe(false);
  });

  it("says both times in the panel, the phone's as the phone's", () => {
    expect(pendingTimes(late)).toEqual([
      { label: "First tried", value: "9:52 am, no network (phone time)" },
      { label: "Started", value: "10:22 am · 22 min late" },
    ]);
  });

  it("says their own reason when they wrote another, and how far their clock was off from 3 minutes", () => {
    const off = (clockOffSeconds: number) =>
      pendingTimes({
        ...late,
        lateReason: "Lift was stuck",
        phoneTry: { triedAt: TRIED, clockOffSeconds, inTime: true },
      });
    expect(off(179).map((fact) => fact.label)).toEqual(["First tried", "Started", "Reason"]);
    expect(off(-840)).toEqual([
      { label: "First tried", value: "9:52 am, no network (phone time)" },
      { label: "Their phone's clock", value: "14 min off" },
      { label: "Started", value: "10:22 am · 22 min late" },
      { label: "Reason", value: "“Lift was stuck”" },
    ]);
  });

  it("without a try the panel reads as before", () => {
    expect(pendingTimes({ ...late, phoneTry: null, lateReason: "Rain" })).toEqual([
      { label: "Started", value: "10:22 am" },
      { label: "Late", value: "22 min · “Rain”" },
    ]);
  });

  it("cleared, the day is on time, joins the on-time days and says what it was", () => {
    const day = withLateCleared(late);
    expect(isRoutineDay(late, true)).toBe(false);
    expect(isRoutineDay(day, true)).toBe(true);
    expect(canClearLate(day)).toBe(false);
    expect(pendingShort(late, late.workDate)).toBe("22 min late · Today");
    expect(pendingShort(day, day.workDate)).toBe("Present · Today");
    expect(pendingTimes(day)).toEqual([
      { label: "First tried", value: "9:52 am, no network (phone time)" },
      { label: "Started", value: "10:22 am" },
      { label: "Late", value: "Cleared · was 22 min" },
    ]);
  });
});

describe("v5.1.3: an ask to leave early on a day that is over (owner, 31 Dec 2026)", () => {
  const iso = (time: string) => `2026-12-30T${time}:00+05:30`;
  const DAY: PendingDay = {
    id: "r-1",
    memberId: "m-1",
    memberName: "Kabir Shah",
    workDate: "2026-12-30",
    submittedChoice: "present",
    finalStatus: null,
    proposedBySystem: false,
    onApprovedLeave: false,
    isDayOff: false,
    startedAt: iso("09:48"),
    note: null,
    submittedAt: iso("09:48"),
    updatedAt: iso("09:48"),
    asked: {
      dayId: "d-1",
      at: iso("17:29"),
      reason: "Tasks finished",
      leftAt: null,
      endedAt: null,
    },
  };
  const waiting = {
    id: "r-2",
    memberId: "m-2",
    memberName: "Zoya Khan",
    memberAvatarFileId: null,
    workDate: "2026-12-31",
    reason: "Family function",
    requestedAt: iso("17:00"),
  };

  it("is one short line, the same on Approvals and on Today", () => {
    for (const line of [pendingShort, pendingDetail]) {
      expect(line(DAY, "2026-12-31")).toBe("Leaving early · Wed 30");
      expect(line(DAY, "2026-12-30")).toBe("Leaving early · Today");
      expect(line({ ...DAY, lateMinutes: 31 }, "2026-12-31")).toBe("Late, leaving early · Wed 30");
      // A Late the Owner cleared is no Late.
      expect(line(withLateCleared({ ...DAY, lateMinutes: 31 }), "2026-12-31")).toBe(
        "Leaving early · Wed 30",
      );
    }
  });

  it("on a day of another month, the longest line goes without its weekday: one row on a phone", () => {
    const late = { ...DAY, lateMinutes: 31 };
    for (const line of [pendingShort, pendingDetail]) {
      expect(line(late, "2026-12-31")).toBe("Late, leaving early · Wed 30");
      expect(line(late, "2027-01-01")).toBe("Late, leaving early · 30 Dec");
      expect(line(DAY, "2027-01-01")).toBe("Leaving early · Wed 30 Dec");
    }
    expect(pendingShort({ ...late, asked: null }, "2027-01-01")).toBe("31 min late · Wed 30 Dec");
  });

  it("opens to when they asked, the end it gets or has, and why", () => {
    const facts = (patch: Partial<PendingDay>) =>
      pendingTimes({ ...DAY, ...patch }).map(({ label, value }) => `${label}: ${value}`);
    expect(facts({ lateMinutes: 31, lateReason: "Traffic" })).toEqual([
      "Started: 9:48 am",
      "Late: 31 min · “Traffic”",
      "Asked to leave: 5:29 pm",
      "End, once approved: 5:29 pm",
      "Reason: “Tasks finished”",
    ]);
    const asked = DAY.asked!;
    expect(
      facts({ asked: { ...asked, leftAt: iso("17:46"), endedAt: iso("17:46") } }).slice(1),
    ).toEqual([
      "Asked to leave: 5:29 pm",
      "Left, not answered: 5:46 pm",
      "Reason: “Tasks finished”",
    ]);
    // Ended after midnight, never answered: that end stays, so nothing is promised.
    expect(facts({ asked: { ...asked, endedAt: iso("23:50") } })[2]).toBe("Ended: 11:50 pm");
    // First tried with no network as well.
    expect(
      facts({ phoneTry: { triedAt: iso("09:40"), clockOffSeconds: 0, inTime: true } }).slice(-3),
    ).toEqual([
      "Asked to leave: 5:29 pm",
      "End, once approved: 5:29 pm",
      "Reason: “Tasks finished”",
    ]);
  });

  it("is never one of the on-time days", () => {
    expect(isRoutineDay({ ...DAY, asked: null }, true)).toBe(true);
    expect(isRoutineDay(DAY, true)).toBe(false);
  });

  it("keeps its words when a person's days are folded into one row", () => {
    const row = (days: PendingDay[]) => {
      const [first] = pendingDayRows(days);
      return first?.kind === "person" ? first.person.label : null;
    };
    const plain = { ...DAY, id: "d-2", workDate: "2026-12-29", asked: null };
    expect(row([plain, DAY])).toBe("2 days to review");
    expect(row([{ ...DAY, id: "d-3" }, DAY])).toBe("2 days leaving early");
    expect(row([plain, { ...plain, id: "d-3" }])).toBe("2 days present");
  });

  it("splits what nobody answered: who waits now, and a line a day with its ask", () => {
    const plain = { ...DAY, id: "d-1", asked: null };
    const other = { ...plain, id: "d-2", workDate: "2026-12-29" };
    const before = {
      ...DAY,
      id: "r-0",
      workDate: "2026-12-28",
      decided: true,
      asked: { ...DAY.asked!, dayId: "d-0" },
    };
    const split = splitAsks([other, plain], [{ waiting }, { day: before }, { day: DAY }]);
    expect(split.waiting).toEqual([waiting]);
    // The oldest first; a waiting day with an ask on it is the ask's line, once, however the day was read.
    expect(split.days).toEqual([before, other, DAY]);
    // One the list of days didn't bring has its line all the same.
    expect(splitAsks([], [{ day: DAY }]).days).toEqual([DAY]);
    expect(splitAsks([plain], []).days).toEqual([plain]);
  });

  it("keeps Absent (proposed) on an absence MaxOff proposed", () => {
    const absent: PendingDay = {
      ...DAY,
      submittedChoice: null,
      finalStatus: "absent",
      proposedBySystem: true,
      startedAt: iso("14:05"),
    };
    expect(pendingShort(absent, "2026-12-31")).toBe("Absent (proposed) · Wed 30");
    expect(pendingDetail(absent, "2026-12-31")).toBe("Absent (proposed) · Wed 30, started 2:05 pm");
    // Approving it is the day alone: the ask is said in the opened day, without the end it would give.
    expect(saysAsked(absent)).toBe(false);
    expect(pendingTimes(absent).map(({ label }) => label)).toEqual([
      "Started",
      "Asked to leave",
      "Reason",
    ]);
    const [row] = pendingDayRows([absent, { ...absent, id: "r-9" }]);
    expect(row?.kind === "person" && row.person.label).toBe("2 days proposed absent");
  });

  it("says what a day was that was decided before: never what was proposed or chosen", () => {
    // Half-day leave approved, started after lunch: nobody chose anything, and nothing is proposed.
    const half: PendingDay = {
      ...DAY,
      submittedChoice: null,
      proposedBySystem: true,
      finalStatus: "half_day",
      decided: true,
    };
    expect(pendingWas(half)).toEqual({ label: "The day was", value: "Half day" });
    expect(pendingShort(half, "2026-12-31")).toBe("Leaving early · Wed 30");
    // That leave taken back the same day: nothing decided, and never "Absent".
    expect(pendingWas({ ...half, proposedBySystem: false, finalStatus: null })).toEqual({
      label: "The day",
      value: "Not decided yet",
    });
    expect(pendingWas(DAY)).toEqual({ label: "Kabir Shah chose", value: "Present" });
  });

  it("on a day decided before, waits since the ask, and has no Clear Late: that comes before the decision", () => {
    const decided = { ...DAY, decided: true };
    expect(pendingSince(DAY)).toBe(iso("09:48"));
    expect(pendingSince(decided)).toBe(iso("17:29"));
    expect(dayIdOf(DAY)).toBe("d-1");
    expect(dayIdOf({ ...DAY, id: "d-9", asked: null })).toBe("d-9");
    const late = {
      lateMinutes: 22,
      phoneTry: { triedAt: iso("09:50"), clockOffSeconds: 0, inTime: true },
    };
    expect(canClearLate({ ...DAY, ...late })).toBe(true);
    expect(canClearLate({ ...decided, ...late })).toBe(false);
  });

  it("says in the Undo what was approved", () => {
    expect(approvedLabel(DAY)).toBe("Approved Kabir Shah's present");
    expect(approvedLabel({ ...DAY, decided: true })).toBe("Approved Kabir Shah's early leave");
  });
});

describe("v3.2 Today: the routine days and the In count", () => {
  const STARTED = "2026-09-24T04:00:00Z";
  it("folds only a day the person chose Present on and started on time, with nothing to look at", () => {
    expect(isRoutineDay(pending({ startedAt: STARTED }), true)).toBe(true);
    expect(isRoutineDay(pending({ startedAt: STARTED, lateMinutes: 12 }), true)).toBe(false);
    expect(isRoutineDay(pending({ startedAt: null }), true)).toBe(false);
    expect(isRoutineDay(pending({ startedAt: STARTED, note: "Worked from home" }), true)).toBe(
      false,
    );
    expect(isRoutineDay(pending({ startedAt: STARTED, proposedBySystem: true }), true)).toBe(false);
    expect(isRoutineDay(pending({ startedAt: STARTED, submittedChoice: "half_day" }), true)).toBe(
      false,
    );
    expect(isRoutineDay(pending({ startedAt: STARTED, isDayOff: true }), true)).toBe(false);
    expect(isRoutineDay(pending({ startedAt: STARTED, onApprovedLeave: true }), true)).toBe(false);
  });

  it("a day with no set hours is never routine: no late minutes does not mean on time (M5)", () => {
    expect(isRoutineDay(pending({ startedAt: STARTED, lateMinutes: null }), false)).toBe(false);
    expect(isRoutineDay(pending({ startedAt: STARTED, lateMinutes: null }), true)).toBe(true);
    expect(routineDaysLabel(3)).toBe("3 days, all on time");
    expect(routineDaysLabel(1)).toBe("1 day, all on time");
  });

  it("counts a started day waiting for the Owner as In (never Present), and how many await the OK", () => {
    const summary = summariseToday(
      [
        person({
          memberId: "a",
          dayId: "d1",
          state: "pending_review",
          submittedChoice: "present",
          startedAt: STARTED,
        }),
        person({
          memberId: "b",
          dayId: "d2",
          state: "approved",
          finalStatus: "present",
          startedAt: STARTED,
        }),
        person({ memberId: "c", dayId: "d3", state: "pending_review", submittedChoice: "leave" }),
        person({ memberId: "d" }),
      ],
      false,
    );
    expect(summary.in).toBe(2);
    expect(summary.counts.present).toBe(1);
    expect(summary.counts.not_chosen).toBe(1);
  });
});

describe("v4.7.2: the on-time days' Approve all, one selection for Today and Approvals", () => {
  const TODAY = "2026-09-24";
  const STARTED = "2026-09-24T04:00:00Z";
  const onTime = (id: string, memberId: string) =>
    pending({ id, memberId, startedAt: STARTED, workDate: TODAY });

  it("takes only today's on-time Present days of people with set hours, two or more", () => {
    const days = [
      onTime("a", "m1"),
      onTime("b", "m2"),
      pending({ id: "late", memberId: "m3", startedAt: STARTED, workDate: TODAY, lateMinutes: 15 }),
      pending({
        id: "absent",
        memberId: "m4",
        submittedChoice: null,
        finalStatus: "absent",
        proposedBySystem: true,
        workDate: TODAY,
      }),
      pending({
        id: "half",
        memberId: "m5",
        submittedChoice: "half_day",
        startedAt: STARTED,
        workDate: TODAY,
      }),
      pending({
        id: "older",
        memberId: "m6",
        startedAt: "2026-09-23T04:00:00Z",
        workDate: "2026-09-23",
      }),
      onTime("nohours", "m7"),
    ];
    const set = new Set(["m1", "m2", "m3", "m4", "m5", "m6"]);
    const { routine, rest } = routineSelection(days, TODAY, set);
    expect(routine.map((day) => day.id)).toEqual(["a", "b"]);
    expect(rest.map((day) => day.id)).toEqual(["late", "absent", "half", "older", "nohours"]);
  });

  it("fewer than two routine days: no batch, every day its own row", () => {
    const days = [onTime("a", "m1"), onTime("b", "m2")];
    const { routine, rest } = routineSelection(days, TODAY, new Set(["m1"]));
    expect(routine).toEqual([]);
    expect(rest).toHaveLength(2);
  });

  it("set hours only on a working day with the rules on; the hours read only when it could matter", () => {
    const hours = [
      { memberId: "m1", rulesOn: true },
      { memberId: "m2", rulesOn: false },
    ];
    expect([...setHoursMembers(hours, false)]).toEqual(["m1"]);
    expect([...setHoursMembers(hours, true)]).toEqual([]);
    expect(mayHaveRoutineDays([onTime("a", "m1"), onTime("b", "m2")], TODAY)).toBe(true);
    expect(mayHaveRoutineDays([onTime("a", "m1")], TODAY)).toBe(false);
    expect(
      mayHaveRoutineDays(
        [
          onTime("a", "m1"),
          pending({ id: "b", startedAt: STARTED, workDate: TODAY, lateMinutes: 5 }),
        ],
        TODAY,
      ),
    ).toBe(false);
  });
});
