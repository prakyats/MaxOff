import { describe, expect, it } from "vitest";

import {
  dayTimes,
  approveDayLabel,
  dayLine,
  dayStatusLabel,
  dayTimesLine,
  describeEvent,
  describeHistoryDay,
  shownEvents,
  eventActor,
  type HistoryDay,
  type HistoryEvent,
} from "../domain/history";
import {
  addMonths,
  historyMonth,
  isMonth,
  monthLabel,
  monthOf,
  monthRange,
} from "../domain/months";

const ME = "00000000-0000-4000-8000-000000000003";
const OWNER = "00000000-0000-4000-8000-000000000001";

const EVENT: HistoryEvent = {
  id: 1,
  action: "submitted",
  fromStatus: null,
  toStatus: "present",
  reason: null,
  actor: "you",
  at: "2026-09-24T03:40:00Z",
};
const event = (patch: Partial<HistoryEvent>): HistoryEvent => ({ ...EVENT, ...patch });

const DAY: HistoryDay = {
  id: "00000000-0000-4000-8000-0000000000aa",
  workDate: "2026-09-24",
  state: "approved",
  submittedChoice: "present",
  finalStatus: "present",
  isDayOff: false,
  workedOnLeave: false,
  startedAt: null,
  endedAt: null,
  endNotRecorded: false,
  overtimeFlag: false,
  overtimeReason: null,
  events: [],
};
const day = (patch: Partial<HistoryDay>): HistoryDay => ({ ...DAY, ...patch });

describe("approveDayLabel (V5b-D)", () => {
  it("names what approving keeps, only on a day waiting for the Owner", () => {
    expect(approveDayLabel(day({ state: "pending_review", submittedChoice: "present" }))).toBe(
      "Approve as present",
    );
    expect(approveDayLabel(day({ state: "pending_review", submittedChoice: null }))).toBe(
      "Approve as absent",
    );
    expect(approveDayLabel(day({ state: "approved" }))).toBeNull();
  });
});

describe("dayTimesLine (V5b-D, the approved pull-in sample)", () => {
  // DAY is 2026-09-24; a later "today" makes it a past day.
  const LATER = "2026-09-30";
  it("reads both taps, or Not recorded for whichever side is missing on a working day (pull-in 2)", () => {
    expect(
      dayTimesLine(
        day({ startedAt: "2026-09-24T03:42:00Z", endedAt: "2026-09-24T13:00:00Z" }),
        LATER,
      ),
    ).toBe("9:12 am · 6:30 pm");
    expect(dayTimesLine(day({ startedAt: "2026-09-24T03:40:00Z" }), LATER)).toBe(
      "9:10 am · Not recorded",
    );
    expect(
      dayTimesLine(day({ startedAt: "2026-09-24T03:40:00Z", endNotRecorded: true }), LATER),
    ).toBe("9:10 am · Not recorded");
    expect(dayTimesLine(day({ endedAt: "2026-09-24T13:00:00Z" }), LATER)).toBe(
      "Not recorded · 6:30 pm",
    );
    expect(dayTimesLine(day({}), LATER)).toBe("Not recorded");
    expect(dayTimesLine(day({ endNotRecorded: true, isDayOff: true }), LATER)).toBe("Not recorded");
  });

  it("leaves today's end as a dash while the day is still open", () => {
    expect(dayTimesLine(day({ startedAt: "2026-09-24T03:40:00Z" }), "2026-09-24")).toBe(
      "9:10 am · —",
    );
    expect(
      dayTimesLine(day({ startedAt: "2026-09-24T03:40:00Z", endNotRecorded: true }), "2026-09-24"),
    ).toBe("9:10 am · Not recorded");
  });

  it("is a dash on a day away, where no time was expected", () => {
    expect(dayTimesLine(day({ finalStatus: "leave" }), LATER)).toBe("—");
    expect(dayTimesLine(day({ finalStatus: "comp_leave" }), LATER)).toBe("—");
    expect(dayTimesLine(day({ isDayOff: true }), LATER)).toBe("—");
  });
});

describe("dayTimes (3b.1, kickoff 3b decision 31)", () => {
  it("shows the Start day and End day taps", () => {
    expect(
      dayTimes(day({ startedAt: "2026-09-24T03:42:00Z", endedAt: "2026-09-24T13:00:00Z" })),
    ).toEqual({
      start: "9:12 am",
      end: "6:30 pm",
    });
    expect(dayTimes(day({ startedAt: "2026-09-24T03:40:00Z" }))).toEqual({
      start: "9:10 am",
      end: "—",
    });
    expect(dayTimes(day({}))).toEqual({ start: "—", end: "—" });
  });

  it("names the nightly flag instead of a time that never came", () => {
    expect(dayTimes(day({ startedAt: "2026-09-24T03:42:00Z", endNotRecorded: true })).end).toBe(
      "not recorded",
    );
    expect(dayTimes(day({ endNotRecorded: true })).end).toBe("not recorded");
  });
});

describe("eventActor", () => {
  it("tells the member, the Owner and MaxOff apart", () => {
    expect(eventActor(ME, ME)).toBe("you");
    expect(eventActor(OWNER, ME)).toBe("owner");
    expect(eventActor(null, ME)).toBe("system");
  });
});

describe("describeEvent speaks to the member, not in database words", () => {
  it("a system correction after a leave approval", () => {
    expect(
      describeEvent(
        event({
          action: "corrected",
          actor: "system",
          fromStatus: "present",
          toStatus: "leave",
          reason: "leave approved",
        }),
      ),
    ).toEqual({ text: "Changed to leave: your leave request was approved", note: null });
  });

  it("a day handed back to the gate when leave was cancelled", () => {
    expect(
      describeEvent(
        event({ action: "corrected", actor: "system", toStatus: null, reason: "leave cancelled" }),
      ).text,
    ).toBe("Your leave was cancelled, so the day asked for a choice again");
  });

  it("the Owner's correction, with the Owner's reason", () => {
    expect(
      describeEvent(
        event({ action: "corrected", actor: "owner", toStatus: "absent", reason: "Not in office" }),
      ),
    ).toEqual({
      text: "The Owner changed it to absent",
      note: "The Owner's reason: Not in office",
    });
  });

  it("the member's own choice and note", () => {
    expect(describeEvent(event({ reason: "Client visit" }))).toEqual({
      text: "You chose present",
      note: "Your note: Client visit",
    });
    expect(describeEvent(event({ toStatus: "half_day" })).text).toBe("You chose half day");
  });

  it("working on a day of approved leave", () => {
    expect(describeEvent(event({ fromStatus: "leave", toStatus: "present" })).text).toBe(
      "You said you're working on a day of approved leave",
    );
  });

  it("every other action", () => {
    expect(describeEvent(event({ action: "approved", actor: "owner" })).text).toBe(
      "The Owner approved present",
    );
    expect(
      describeEvent(
        event({ action: "derived_from_leave", actor: "system", toStatus: "comp_leave" }),
      ).text,
    ).toBe("Comp leave from your approved leave");
    expect(describeEvent(event({ action: "proposed_absent", actor: "system" })).text).toBe(
      "No attendance was chosen, so absent was proposed for the Owner",
    );
    expect(describeEvent(event({ action: "logout", toStatus: null })).text).toBe("Logged out");
    expect(describeEvent(event({ action: "started", toStatus: "present" })).text).toBe(
      "You started your day",
    );
    expect(
      describeEvent(event({ action: "started", fromStatus: "leave", toStatus: "present" })).text,
    ).toBe("You started your day on a day of approved leave");
    expect(describeEvent(event({ action: "ended", toStatus: null })).text).toBe(
      "You ended your day",
    );
    expect(
      describeEvent(event({ action: "started", toStatus: null }), {
        kind: "owner",
        name: "Asha Rao",
      }).text,
    ).toBe("Asha Rao started their day");
    expect(
      describeEvent(event({ action: "overtime_flagged", toStatus: null, reason: "Late edit" })),
    ).toEqual({ text: "You flagged overtime", note: "Your note: Late edit" });
  });
});

describe("describeHistoryDay", () => {
  it("a day with no choice", () => {
    expect(
      describeHistoryDay(
        day({ state: "awaiting_choice", submittedChoice: null, finalStatus: null }),
      ),
    ).toMatchObject({ status: "Not chosen", dotStatus: "awaiting_choice" });
  });

  it("a choice waiting for the Owner, and a proposed absence", () => {
    expect(describeHistoryDay(day({ state: "pending_review", finalStatus: null }))).toMatchObject({
      status: "Present",
      standing: "Waiting for the Owner",
      dotStatus: "pending_review",
    });
    expect(
      describeHistoryDay(
        day({ state: "pending_review", submittedChoice: null, finalStatus: "absent" }),
      ).status,
    ).toBe("Absent (proposed)");
  });

  it("who changed a corrected day", () => {
    const system = event({
      action: "corrected",
      actor: "system",
      toStatus: "leave",
      reason: "leave approved",
    });
    const owner = event({
      id: 2,
      action: "corrected",
      actor: "owner",
      toStatus: "absent",
      reason: "x",
    });
    expect(
      describeHistoryDay(day({ state: "corrected", finalStatus: "leave", events: [system] })),
    ).toMatchObject({ status: "Leave", standing: "Your leave was approved", dotStatus: "leave" });
    expect(
      describeHistoryDay(
        day({ state: "corrected", finalStatus: "absent", events: [system, owner] }),
      ).standing,
    ).toBe("Changed by the Owner");
  });

  it("flags what is worth seeing without opening the day", () => {
    expect(
      describeHistoryDay(day({ isDayOff: true, overtimeFlag: true, endNotRecorded: true })).flags,
    ).toEqual(["Worked on a day off", "Overtime", "End of day not recorded"]);
    expect(describeHistoryDay(day({ endNotRecorded: true })).flags).toEqual([
      "End of day not recorded",
    ]);
    expect(describeHistoryDay(day({ workedOnLeave: true })).flags).toEqual(["1 day worked"]);
    expect(describeHistoryDay(day({ isDayOff: true, finalStatus: "leave" })).flags).toEqual([]);
  });
});

describe("months", () => {
  it("reads and moves months across a year end", () => {
    expect(isMonth("2026-09")).toBe(true);
    expect(isMonth("2026-13")).toBe(false);
    expect(isMonth(["2026-09"])).toBe(false);
    expect(monthOf("2026-09-24")).toBe("2026-09");
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(addMonths("2026-09", -21)).toBe("2024-12");
  });

  it("knows a month's first and last date, February included", () => {
    expect(monthRange("2026-09")).toEqual({ first: "2026-09-01", last: "2026-09-30" });
    expect(monthRange("2028-02")).toEqual({ first: "2028-02-01", last: "2028-02-29" });
    expect(monthLabel("2026-09")).toBe("September 2026");
  });

  it("holds the history between the first month and this one", () => {
    const bounds = { first: "2026-07", current: "2026-09" };
    expect(historyMonth(undefined, bounds)).toEqual({
      month: "2026-09",
      previous: "2026-08",
      next: null,
    });
    expect(historyMonth("2026-07", bounds)).toEqual({
      month: "2026-07",
      previous: null,
      next: "2026-08",
    });
    expect(historyMonth("2025-01", bounds).month).toBe("2026-07");
    expect(historyMonth("2031-01", bounds).month).toBe("2026-09");
    expect(historyMonth("nonsense", bounds).month).toBe("2026-09");
  });

  it("has one month when the member started this month (or starts tomorrow, next month)", () => {
    expect(historyMonth(undefined, { first: "2026-09", current: "2026-09" })).toEqual({
      month: "2026-09",
      previous: null,
      next: null,
    });
    expect(historyMonth(undefined, { first: "2026-10", current: "2026-09" }).month).toBe("2026-09");
  });
});

describe("a day's leave in its label (v2.0.1)", () => {
  const decided = (patch: Partial<HistoryDay>) => describeHistoryDay({ ...DAY, ...patch }).status;

  it("reads a split day of ½ comp + ½ leave as one day off of both", () => {
    const leave = {
      half: "morning" as const,
      comp: true,
      second: { half: "afternoon" as const, comp: false },
    };
    expect(decided({ finalStatus: "leave", leave })).toBe("Off · ½ comp + ½ leave");
    // The comp half in the afternoon reads the same.
    expect(
      decided({
        finalStatus: "leave",
        leave: { ...leave, comp: false, second: { half: "afternoon", comp: true } },
      }),
    ).toBe("Off · ½ comp + ½ leave");
    // Two ordinary halves are a leave day, two comp halves a comp leave day.
    expect(
      decided({
        finalStatus: "leave",
        leave: { ...leave, comp: false, second: { half: "afternoon", comp: false } },
      }),
    ).toBe("Leave");
    expect(
      decided({
        finalStatus: "comp_leave",
        leave: { ...leave, second: { half: "afternoon", comp: true } },
      }),
    ).toBe("Comp leave");
  });

  it("says which half of a half day was off, and a ½ comp day", () => {
    expect(dayStatusLabel("half_day", { half: "morning", comp: false, second: null })).toBe(
      "Half day · morning off",
    );
    expect(dayStatusLabel("half_day", { half: "afternoon", comp: true, second: null })).toBe(
      "Half day · comp · afternoon off",
    );
    // An older half day with no half recorded, and a day with no leave linked.
    expect(dayStatusLabel("half_day", { half: null, comp: false, second: null })).toBe("Half day");
    expect(dayStatusLabel("half_day", null)).toBe("Half day");
    expect(dayStatusLabel("leave", { half: null, comp: false, second: null })).toBe("Leave");
    expect(decided({ finalStatus: "present" })).toBe("Present");
  });
});

describe("dayLine (the calm Attendance, owner 23 Dec 2026)", () => {
  // DAY is Thu 24 Sep 2026.
  const LATER = "2026-09-30";
  const TAPS = { startedAt: "2026-09-24T04:05:00Z", endedAt: "2026-09-24T12:50:00Z" };
  const line = (patch: Partial<HistoryDay>, today = LATER) => dayLine(day(patch), today);

  it("is the day and its times when the day was an ordinary one", () => {
    expect(line(TAPS)).toEqual({
      day: "Thu 24",
      times: "9:35 am – 6:20 pm",
      words: [],
      waiting: false,
    });
  });

  it("says today is still going, and that it waits", () => {
    const open = { startedAt: "2026-09-24T04:10:00Z", state: "pending_review" as const };
    expect(line({ ...open, finalStatus: null }, "2026-09-24")).toEqual({
      day: "Today",
      times: "Started 9:40 am",
      words: [],
      waiting: true,
    });
  });

  it("says a late start, with their own reason", () => {
    expect(line({ ...TAPS, lateMinutes: 22, lateReason: "Flat tyre" }).words).toEqual([
      { text: "Late 22 min", tone: "attention", why: "Flat tyre" },
    ]);
    expect(line({ ...TAPS, lateMinutes: 65 }).words).toEqual([
      { text: "Late 1 h 5 min", tone: "attention" },
    ]);
  });

  it("says when the end was not recorded: once the job flagged it, and before", () => {
    const missing = [{ text: "End not recorded", tone: "attention" }];
    const started = { startedAt: "2026-09-24T04:15:00Z" };
    expect(line({ ...started, endNotRecorded: true })).toMatchObject({
      times: "9:45 am",
      words: missing,
    });
    expect(line(started, "2026-09-25")).toMatchObject({ times: "9:45 am", words: missing });
    expect(line({ endNotRecorded: true })).toMatchObject({ times: "Not recorded", words: missing });
  });

  it("keeps the end of a day whose start is missing", () => {
    expect(line({ endedAt: TAPS.endedAt })).toMatchObject({
      times: "Not recorded – 6:20 pm",
      words: [],
    });
  });

  it("says leave, a half day with its half, and a split day", () => {
    const words = (patch: Partial<HistoryDay>) => line(patch).words.map((word) => word.text);
    const leave = { submittedChoice: null, finalStatus: "leave" as const };
    expect(line(leave)).toMatchObject({ times: null, words: [{ text: "Leave", tone: null }] });
    expect(
      words({
        ...TAPS,
        submittedChoice: null,
        finalStatus: "half_day",
        leave: { half: "afternoon", comp: false, second: null },
      }),
    ).toEqual(["Half day · afternoon off"]);
    expect(
      words({
        ...leave,
        leave: { half: "morning", comp: true, second: { half: "afternoon", comp: false } },
      }),
    ).toEqual(["Off · ½ comp + ½ leave"]);
  });

  it("is red only for an absence the Owner has decided", () => {
    const absent = { submittedChoice: null, finalStatus: "absent" as const };
    expect(line(absent)).toMatchObject({
      times: "Not recorded",
      words: [{ text: "Absent", tone: "danger" }],
      waiting: false,
    });
    expect(line({ ...absent, state: "pending_review" })).toMatchObject({
      words: [{ text: "Absent (proposed)", tone: null }],
      waiting: true,
    });
  });

  it("says a day off worked, and that the Owner counted it", () => {
    const off = { text: "Worked on a day off", tone: null };
    expect(line({ isDayOff: true })).toMatchObject({ times: null, words: [off] });
    expect(
      line({
        isDayOff: true,
        state: "corrected",
        events: [event({ action: "corrected", actor: "owner", toStatus: "present" })],
      }),
    ).toMatchObject({ times: null, words: [off, { text: "Changed by the Owner", tone: null }] });
  });

  it("says what else a day had: a day worked on leave, an early leave, overtime from before the notes", () => {
    const words = (patch: Partial<HistoryDay>) => line(patch).words.map((word) => word.text);
    expect(words({ finalStatus: "leave", workedOnLeave: true })).toEqual(["Leave", "1 day worked"]);
    expect(words({ ...TAPS, earlyLeave: "approved" })).toEqual(["Left early, approved"]);
    expect(words({ ...TAPS, overtimeFlag: true })).toEqual(["Overtime"]);
    expect(words({ ...TAPS, lateMinutes: 20, earlyLeave: "left_unanswered" })).toEqual([
      "Late 20 min",
      "Left early, not answered",
    ]);
  });

  it("says when the Owner changed it, and not when the member's own leave did", () => {
    const corrected = (actor: "owner" | "system") => ({
      ...TAPS,
      state: "corrected" as const,
      events: [event({ action: "corrected", actor, toStatus: "present" })],
    });
    expect(line(corrected("owner")).words).toEqual([{ text: "Changed by the Owner", tone: null }]);
    expect(line(corrected("system")).words).toEqual([]);
  });

  it("reads Not recorded without any taps on a working day, whatever it came to", () => {
    expect(line({})).toMatchObject({ times: "Not recorded", words: [] });
    expect(line({ submittedChoice: null, finalStatus: "half_day" })).toMatchObject({
      times: "Not recorded",
      words: [{ text: "Half day", tone: null }],
    });
    expect(
      line({ state: "awaiting_choice", submittedChoice: null, finalStatus: null }),
    ).toMatchObject({
      times: "Not recorded",
      words: [{ text: "Not chosen", tone: "attention" }],
    });
  });
});

describe("v7.2: a Late the Owner cleared", () => {
  const owner = { kind: "owner", name: "Asha Rao" } as const;
  const cleared = day({
    startedAt: "2026-09-24T04:52:00Z",
    endedAt: "2026-09-24T12:40:00Z",
    lateMinutes: null,
    clearedMinutes: 22,
    events: [
      event({ id: 1, action: "started" }),
      event({
        id: 2,
        action: "late_cleared",
        actor: "owner",
        toStatus: null,
        reason: "No network: first tried 9:52 am, by their phone.",
      }),
    ],
  });

  it("the person's day has lost the mark and says nothing else", () => {
    expect(describeHistoryDay(cleared).flags).toEqual([]);
    expect(dayLine(cleared, "2026-09-30").words).toEqual([]);
    // The Owner's line of it says so in a word; how late it was is in the day.
    expect(dayLine(cleared, "2026-09-30", owner).words).toEqual([
      { text: "Late cleared", tone: null },
    ]);
    expect(shownEvents(cleared, { kind: "self" }).map((item) => item.action)).toEqual(["started"]);
  });

  it("the Owner reads that it was cleared, what it was, and why", () => {
    expect(describeHistoryDay(cleared, owner).flags).toEqual(["Late cleared · was 22 min"]);
    const events = shownEvents(cleared, owner);
    expect(events).toHaveLength(2);
    expect(describeEvent(events[1] as HistoryEvent, owner)).toEqual({
      text: "You cleared the Late",
      note: "No network: first tried 9:52 am, by their phone.",
    });
    expect(describeEvent(event({ action: "late_clear_undone", actor: "owner" }), owner).text).toBe(
      "You put the Late back",
    );
  });
});
