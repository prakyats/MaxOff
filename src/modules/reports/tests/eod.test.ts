import { describe, expect, it } from "vitest";

import { istInstant } from "@/core/time";

import {
  eodReportSchema,
  approvalDetail,
  attendanceLine,
  cutoffWords,
  decisionLines,
  type EodReport,
  eodDateHeading,
  eodListHeading,
  eodDayState,
  eodHref,
  eodListEntries,
  eventDetail,
  daysLateWords,
  groupCount,
  CLIENT_WORK_GROUPS,
  clientAdminName,
  clientItemDetail,
  clientWorkLine,
  isQuietDay,
  liveNote,
  parseEodDate,
  parseEodReport,
  personDetail,
  personStatus,
  savedNote,
  taskDetail,
  adminRowLine,
  attendanceDots,
  attendanceRow,
  withLatesCleared,
  eodStrip,
  PACE_WORDS,
  taskBoxes,
  tasksRow,
} from "../domain/eod";

const TODAY = "2026-10-07";
const KIRAN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TASK = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const group = (count = 0, items: EodReport["tasks"]["completed"]["items"] = [], freelance = 0) => ({
  count,
  freelance,
  more: 0,
  items,
});

function report(patch: Partial<EodReport> = {}): EodReport {
  return {
    date: "2026-10-06",
    day_off: { holiday: null, weekly_off: false },
    attendance: {
      counts: {
        not_started: 0,
        present: 2,
        on_leave: 1,
        absent: 1,
        proposed_absent: 1,
        waiting: 1,
        end_not_recorded: 1,
        overtime: 1,
        late: 0,
        left_early: 0,
      },
      people: [
        {
          member_id: KIRAN,
          name: "Kiran",
          status: "present",
          waiting: false,
          proposed: false,
          started_at: istInstant("2026-10-06", "09:30"),
          ended_at: istInstant("2026-10-06", "20:00"),
          end_not_recorded: false,
          overtime: true,
          overtime_reason: "Late shoot",
          late_minutes: null,
          late_reason: null,
          left_early: null,
        },
      ],
    },
    decisions: {
      attendance: 2,
      leave: { approved: 1, rejected: 0 },
      comp_leave: { granted: 0, revoked: 1, reviewed: 0 },
      expense_claims: 2,
    },
    tasks: {
      completed: group(2, [{ id: TASK, title: "Reel", owner: "Asha", freelance: true }], 1),
      handed_in: group(),
      overdue: group(1, [
        {
          id: TASK,
          title: "Edit",
          owner: "Kiran",
          freelance: false,
          due_at: istInstant("2026-10-06", "18:00"),
          late_reason: "Client moved it",
        },
      ]),
      cancelled: group(),
      created: group(),
    },
    approvals: [
      { reviewer_id: KIRAN, name: "Owner", step: "owner", approved: 2, changes_requested: 1 },
    ],
    tomorrow: {
      date: "2026-10-07",
      events: [
        {
          id: TASK,
          title: "Shoot",
          start_at: istInstant("2026-10-07", "10:00"),
          end_at: istInstant("2026-10-07", "12:00"),
          location: "Studio B",
          people: ["Kiran", "Lata"],
        },
      ],
    },
    client_work: { admins: [] },
    ...patch,
  };
}

describe("the report's payload", () => {
  it("is checked, and a payload that is not one reads as null", () => {
    expect(parseEodReport(report())).toEqual(report());
    expect(parseEodReport({ date: "nope" })).toBeNull();
    expect(parseEodReport(null)).toBeNull();
  });

  it("reads a report saved before 7.4 with no Client work section (kickoff 7 decision 25)", () => {
    const older: Partial<EodReport> = report();
    delete older.client_work;
    expect(parseEodReport(older)?.client_work).toEqual({ admins: [] });
  });

  it("reads the Client work section per Admin, each group defaulted", () => {
    const parsed = parseEodReport(
      report({
        client_work: {
          admins: [
            {
              admin_id: KIRAN,
              name: "Kiran",
              done: {
                count: 2,
                more: 0,
                items: [{ id: TASK, title: "Reel", project: "Monthly", client: "Sharma" }],
              },
            },
          ],
        } as unknown as EodReport["client_work"],
      }),
    );
    const admin = parsed?.client_work.admins[0];
    expect(admin && clientWorkLine(admin)).toBe("2 done");
    expect(admin?.sent_back).toEqual({ count: 0, more: 0, items: [] });
    expect(admin?.reopened).toEqual({ count: 0, more: 0, items: [] });
    expect(admin && clientAdminName(admin)).toBe("Kiran");
    expect(clientAdminName({ ...admin!, admin_id: null })).toBe("Yours");
    expect(
      clientItemDetail({
        id: TASK,
        title: "Reel",
        project: "Monthly",
        client: "Sharma",
        reason: "Wrong logo",
      }),
    ).toBe("Monthly · Sharma · Wrong logo");
  });

  it("words the Owner's send-backs and an Admin's own reopens apart, Approved only when any", () => {
    const group = (count: number) => ({ count, more: 0, items: [] });
    const parsed = parseEodReport(
      report({
        client_work: {
          admins: [
            {
              admin_id: KIRAN,
              name: "Kiran",
              done: group(3),
              sent_back: group(1),
              reopened: group(2),
            },
          ],
        } as unknown as EodReport["client_work"],
      }),
    );
    const admin = parsed?.client_work.admins[0];
    expect(admin && clientWorkLine(admin)).toBe("3 done · 1 sent back · 2 reopened");
    expect(CLIENT_WORK_GROUPS.map((g) => g.title)).toEqual([
      "Done",
      "Overdue now",
      "Sent back",
      "Reopened",
      "Closed",
      "Carried forward",
      "Projects completed",
    ]);
  });

  it("has no amount anywhere in its shape", () => {
    expect(JSON.stringify(report())).not.toMatch(/amount|rupee|paid|salary|revenue/i);
  });
});

describe("live, saved or still to come (decision 17)", () => {
  const at = (time: string) => new Date(istInstant(TODAY, time));

  it("today is live; yesterday live until the cutoff, saved after; earlier saved; later future", () => {
    expect(eodDayState({ date: TODAY, today: TODAY, cutoff: "05:00", now: at("09:00") })).toBe(
      "today",
    );
    expect(
      eodDayState({ date: "2026-10-06", today: TODAY, cutoff: "05:00", now: at("04:59") }),
    ).toBe("yesterday_live");
    expect(
      eodDayState({ date: "2026-10-06", today: TODAY, cutoff: "05:00", now: at("05:00") }),
    ).toBe("saved");
    expect(
      eodDayState({ date: "2026-10-06", today: TODAY, cutoff: "09:30", now: at("09:29") }),
    ).toBe("yesterday_live");
    expect(
      eodDayState({ date: "2026-10-01", today: TODAY, cutoff: "05:00", now: at("01:00") }),
    ).toBe("saved");
    expect(
      eodDayState({ date: "2026-10-08", today: TODAY, cutoff: "05:00", now: at("23:00") }),
    ).toBe("future");
  });

  it("says when a live day saves, in the setting's words", () => {
    expect(cutoffWords("05:00")).toBe("5 am");
    expect(cutoffWords("00:00")).toBe("12 am");
    expect(cutoffWords("11:45")).toBe("11:45 am");
    expect(liveNote("yesterday_live", "05:00")).toBe("Live until it saves at 5 am.");
    expect(liveNote("today", "05:00")).toBe("Live: today so far. It saves tomorrow morning.");
    expect(liveNote("saved", "05:00")).toBeNull();
    // A saved day says when, in IST, on the live note's line.
    expect(savedNote("2026-10-06T23:30:00.000Z")).toBe("Saved 7 Oct, 5 am");
  });

  it("names the day and its address", () => {
    // As drawn: the date only, today and yesterday too (the note says live or saved).
    expect(eodDateHeading(TODAY)).toBe("Wed 7 Oct 2026");
    expect(eodDateHeading("2026-10-06")).toBe("Tue 6 Oct 2026");
    // The End of day list keeps its "Today ·" / "Yesterday ·" words.
    expect(eodListHeading(TODAY, TODAY)).toBe("Today · Wed 7 Oct 2026");
    expect(eodListHeading("2026-10-06", TODAY)).toBe("Yesterday · Tue 6 Oct 2026");
    expect(eodHref("2026-10-06")).toBe("/reports/end-of-day/2026-10-06");
    expect(parseEodDate("2026-10-06")).toBe("2026-10-06");
    expect(parseEodDate("yesterday")).toBeNull();
    expect(parseEodDate(undefined)).toBeNull();
  });

  it("lists today, yesterday, then the saved history newest first", () => {
    const entries = eodListEntries({
      today: TODAY,
      cutoff: "05:00",
      now: at("04:30"),
      saved: [
        { date: "2026-10-04", generatedAt: istInstant("2026-10-05", "05:00") },
        { date: "2026-10-05", generatedAt: istInstant("2026-10-06", "05:00") },
      ],
    });
    expect(entries.map((e) => [e.date, e.state, e.detail])).toEqual([
      [TODAY, "today", "Live, so far"],
      ["2026-10-06", "yesterday_live", "Live · saves at 5 am"],
      ["2026-10-05", "saved", "Saved 6 Oct, 5 am"],
      ["2026-10-04", "saved", "Saved 5 Oct, 5 am"],
    ]);
    const after = eodListEntries({ today: TODAY, cutoff: "05:00", now: at("06:00"), saved: [] });
    expect(after[1]).toMatchObject({ date: "2026-10-06", state: "missing", detail: "Not saved" });
  });
});

describe("words", () => {
  it("says what a person's day was", () => {
    const [kiran] = report().attendance.people;
    expect(personStatus(kiran!)).toBe("Present");
    expect(personDetail(kiran!)).toBe("Started 9:30 am · Ended 8 pm · Overtime: Late shoot");
    expect(personStatus({ ...kiran!, status: "absent", waiting: true, proposed: true })).toBe(
      "Absent (proposed)",
    );
    expect(personStatus({ ...kiran!, status: "leave", waiting: true, proposed: false })).toBe(
      "Leave · waiting",
    );
    expect(
      personDetail({ ...kiran!, ended_at: null, end_not_recorded: true, overtime: false }),
    ).toBe("Started 9:30 am · End of day not recorded");
  });

  it("names a late start with its reason and how an early leave ended (v1.9 W4)", () => {
    const [kiran] = report().attendance.people;
    expect(
      personDetail({
        ...kiran!,
        overtime: false,
        late_minutes: 22,
        late_reason: "Traffic",
        left_early: "left_unanswered",
      }),
    ).toBe("Started 9:30 am · Ended 8 pm · Late 22 min: “Traffic” · Left early, not answered");
    expect(
      personDetail({ ...kiran!, overtime: false, late_minutes: 65, left_early: "approved" }),
    ).toBe("Started 9:30 am · Ended 8 pm · Late 1 h 5 min · Left early, approved");
    expect(attendanceLine({ ...report().attendance.counts, late: 2, left_early: 1 })).toContain(
      "1 waiting · 2 late · 1 left early · 1 end not recorded",
    );
  });

  it("reads a report saved before v1.9: no late or early-leave fields", () => {
    const saved = JSON.parse(JSON.stringify(report())) as {
      attendance: { counts: Record<string, unknown>; people: Record<string, unknown>[] };
    };
    delete saved.attendance.counts.late;
    delete saved.attendance.counts.left_early;
    for (const person of saved.attendance.people) {
      delete person.late_minutes;
      delete person.late_reason;
      delete person.left_early;
    }
    const parsed = eodReportSchema.parse(saved);
    expect(parsed.attendance.counts.late).toBe(0);
    expect(parsed.attendance.people[0]?.late_minutes).toBeNull();
  });

  it("sums the attendance, lists the decisions, counts freelancers apart", () => {
    expect(attendanceLine(report().attendance.counts)).toBe(
      "2 present · 1 on leave · 1 absent (1 proposed) · 1 waiting · 1 end not recorded · 1 overtime",
    );
    expect(decisionLines(report().decisions)).toEqual([
      "2 attendance decisions",
      "1 leave request approved",
      "1 comp leave taken back",
      "2 expense claims decided",
    ]);
    expect(groupCount(report().tasks.completed, "completed")).toBe(
      "2 completed, 1 by a freelancer",
    );
    expect(groupCount(report().tasks.overdue, "overdue")).toBe("1");
    expect(groupCount({ count: 2, freelance: 1, more: 0, items: [] }, "overdue")).toBe(
      "2 overdue, 1 by a freelancer",
    );
    expect(groupCount({ count: 5, freelance: 2, more: 0, items: [] }, "overdue")).toBe(
      "5 overdue, 2 by freelancers",
    );
  });

  it("says how late an overdue deliverable is on the day (v3.15 E3)", () => {
    expect(daysLateWords("2026-10-29", "2026-12-11")).toBe("43 days late");
    expect(daysLateWords("2026-12-10", "2026-12-11")).toBe("1 day late");
    expect(daysLateWords("2026-12-11", "2026-12-11")).toBeNull();
    expect(daysLateWords(undefined, "2026-12-11")).toBeNull();
  });

  it("details a task, an approver and an event", () => {
    expect(taskDetail("overdue", report().tasks.overdue.items[0]!)).toBe(
      "Kiran · due 6 Oct, 6 pm · Late: Client moved it",
    );
    expect(taskDetail("completed", report().tasks.completed.items[0]!)).toBe("Asha (freelancer)");
    expect(
      taskDetail("cancelled", {
        id: TASK,
        title: "X",
        owner: "Kiran",
        freelance: false,
        reason: "Not needed",
      }),
    ).toBe("Kiran · Not needed");
    expect(approvalDetail(report().approvals[0]!)).toBe("Approved 2 · Changes requested 1");
    expect(eventDetail(report().tomorrow.events[0]!)).toBe(
      "10 am – 12 pm · Studio B · Kiran, Lata",
    );
  });

  it("knows a quiet day", () => {
    expect(isQuietDay(report())).toBe(false);
    expect(
      isQuietDay(
        report({
          attendance: {
            counts: {
              not_started: 0,
              present: 0,
              on_leave: 0,
              absent: 0,
              proposed_absent: 0,
              waiting: 0,
              end_not_recorded: 0,
              overtime: 0,
              late: 0,
              left_early: 0,
            },
            people: [],
          },
          decisions: {
            attendance: 0,
            leave: { approved: 0, rejected: 0 },
            comp_leave: { granted: 0, revoked: 0, reviewed: 0 },
            expense_claims: 0,
          },
          tasks: {
            completed: group(),
            handed_in: group(),
            overdue: group(),
            cancelled: group(),
            created: group(),
          },
          approvals: [],
          tomorrow: { date: "2026-10-07", events: [] },
        }),
      ),
    ).toBe(true);
  });
});

describe("v3.1 one truth: the end-of-day report v2", () => {
  // A raw saved Admin entry: the schema fills its missing groups on parse.
  const admin = (over: Record<string, unknown>) =>
    ({
      admin_id: "00000000-0000-4000-8000-000000000001",
      name: "Ravi",
      ...over,
    }) as unknown as EodReport["client_work"]["admins"][number];
  const group = (count: number) => ({ count, more: 0, items: [] });

  it("reads the strip when saved, else derives what a report saved before can say", () => {
    const saved = parseEodReport(
      report({
        strip: { deliverables_done: 9, overdue_now: 5, tasks_completed: 3, wait_for_you: 4 },
      }),
    );
    expect(saved && eodStrip(saved)).toEqual({
      deliverablesDone: 9,
      overdueNow: 5,
      tasksCompleted: 3,
      waitForYou: 4,
    });
    const old = parseEodReport(
      report({
        client_work: {
          admins: [admin({ done: group(2) }), admin({ admin_id: null, done: group(1) })],
        },
      }),
    );
    expect(old && eodStrip(old)).toMatchObject({
      deliverablesDone: 3,
      overdueNow: null,
      waitForYou: null,
    });
  });

  it("gives one row per Admin: '9 done · 5 overdue' with the By Admin status", () => {
    const parsed = parseEodReport(
      report({
        client_work: {
          admins: [
            admin({ status: "behind", done: group(9), overdue: group(5), sent_back: group(1) }),
          ],
        },
      }),
    );
    const row = parsed?.client_work.admins[0];
    expect(row && adminRowLine(row)).toBe("9 done · 5 overdue · 1 sent back");
    expect(row?.status).toBe("behind");
    expect(PACE_WORDS).toEqual({ behind: "Behind", at_risk: "At risk", on_track: "On track" });
  });

  it("says a waiting day is waiting, never present (attendance in one row)", () => {
    const parsed = parseEodReport(report());
    const counts = { ...parsed!.attendance.counts, in: 5, waiting: 2, absent: 1, on_leave: 0 };
    expect(attendanceRow(counts)).toBe(
      ["In 5"]
        .concat(counts.late > 0 ? [`${counts.late} late`] : [])
        .concat(["2 not decided", "1 absent"])
        .concat(counts.left_early > 0 ? [`${counts.left_early} left early`] : [])
        .concat(counts.end_not_recorded > 0 ? [`${counts.end_not_recorded} not ended`] : [])
        .concat(counts.overtime > 0 ? [`${counts.overtime} overtime`] : [])
        .join(" · "),
    );
    const person = {
      ...parsed!.attendance.people[0]!,
      status: null,
      waiting: true,
      proposed: false,
    };
    expect(personStatus(person)).toBe("Waiting for you");
    expect(personStatus({ ...person, proposed: true })).toBe("Absent (proposed) · waiting");
    // A saved day says how it closed (owner's walk, 10 Dec 2026).
    expect(personStatus(person, true)).toBe("Waiting at close");
    expect(personStatus({ ...person, proposed: true }, true)).toBe(
      "Absent (proposed) · waiting at close",
    );
  });

  it("names the late starts and the days not decided, and gives a dot per person", () => {
    const parsed = parseEodReport(report());
    const base = parsed!.attendance.people[0]!;
    const late = {
      ...base,
      name: "Arjun",
      status: "present" as const,
      waiting: false,
      proposed: false,
      late_minutes: 38,
      started_at: "2026-12-17T05:08:00.000Z",
    };
    const waiting = { ...base, name: "Rohan", status: null, waiting: true, proposed: false };
    const inside = { ...late, name: "Isha", late_minutes: null };
    const counts = {
      ...parsed!.attendance.counts,
      in: 3,
      late: 1,
      waiting: 1,
      absent: 0,
      on_leave: 0,
      not_started: 0,
      left_early: 0,
      end_not_recorded: 0,
      overtime: 0,
    };
    expect(attendanceRow(counts, [late, waiting, inside])).toBe(
      "In 3 · 1 late (Arjun, 10:38 am) · 1 not decided (Rohan)",
    );
    expect(attendanceDots([waiting, late, inside])).toEqual(["in", "late", "undecided"]);
  });

  it("keeps a saved Late the Owner cleared since, counted no more and marked (v7.2)", () => {
    const parsed = parseEodReport(report())!;
    const base = parsed.attendance.people[0]!;
    const person = (id: string, name: string, minutes: number | null) => ({
      ...base,
      member_id: id,
      name,
      status: "present" as const,
      waiting: false,
      proposed: false,
      late_minutes: minutes,
      late_reason: null,
      left_early: null,
      started_at: "2026-12-17T05:08:00.000Z",
    });
    const saved = {
      ...parsed,
      attendance: {
        ...parsed.attendance,
        counts: {
          ...parsed.attendance.counts,
          in: 3,
          late: 2,
          waiting: 0,
          absent: 0,
          on_leave: 0,
          not_started: 0,
          left_early: 0,
          end_not_recorded: 0,
          overtime: 0,
        },
        people: [person("a", "Joel", 22), person("b", "Arjun", 38), person("c", "Isha", null)],
      },
    };
    // Nobody cleared, or somebody whose saved day had no Late: the report as it was saved.
    expect(withLatesCleared(saved, new Set())).toBe(saved);
    expect(withLatesCleared(saved, new Set(["c", "z"]))).toBe(saved);

    const { counts, people } = withLatesCleared(saved, new Set(["a"])).attendance;
    expect(attendanceRow(counts, people)).toBe(
      "In 3 · 1 late (Arjun, 10:38 am) · 1 Late cleared (Joel)",
    );
    expect(attendanceDots(people)).toEqual(["in", "in", "late"]);
    expect(personDetail(people[0]!)).toContain("Late cleared, was 22 min");
    expect(saved.attendance.counts.late).toBe(2);
  });

  it("puts the day's tasks in five boxes, Overdue the only red", () => {
    const parsed = parseEodReport(report());
    const boxes = taskBoxes({
      ...parsed!.tasks,
      completed: { ...group(7), freelance: 0 },
      handed_in: { ...group(3), freelance: 0 },
      created: { ...group(5), freelance: 0 },
      overdue: { ...group(9), freelance: 0 },
      cancelled: { ...group(1), freelance: 0 },
    });
    expect(boxes.map((box) => `${box.value} ${box.label}`)).toEqual([
      "7 Done",
      "3 Handed in",
      "5 Created",
      "9 Overdue",
      "1 Cancelled",
    ]);
    expect(boxes.filter((box) => box.tone === "danger").map((box) => box.key)).toEqual(["overdue"]);
  });

  it("puts tasks in one row, handed-in ones as waiting for you", () => {
    const parsed = parseEodReport(report());
    const tasks = {
      ...parsed!.tasks,
      completed: { ...group(3), freelance: 0 },
      handed_in: { ...group(2), freelance: 0 },
      overdue: { ...group(1), freelance: 0 },
      cancelled: { ...group(0), freelance: 0 },
      created: { ...group(0), freelance: 0 },
    };
    expect(tasksRow(tasks)).toBe("3 completed · 2 waiting for you · 1 overdue");
  });
});
