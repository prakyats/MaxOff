import { describe, expect, it } from "vitest";

import type { LeaveDay } from "../domain/today";
import {
  dayHref,
  daySpan,
  isStillToCome,
  leaveAfterToday,
  leaveSpans,
  ownLeaveDays,
  ownWeekDays,
  OWNER_WEEK_ROWS,
  SEE_THE_WEEK_HREF,
  shortDay,
  WEEK_DAYS_SHOWN,
  WEEK_ROWS_SHOWN,
  weekBlocks,
  type WeekDay,
  withoutSaid,
} from "../domain/week";

const TODAY = "2026-10-09"; // a Friday

/** The seven days from today, each empty unless patched. */
function week(patch: Record<string, Partial<WeekDay>> = {}): WeekDay[] {
  return ["09", "10", "11", "12", "13", "14", "15"].map((d) => {
    const date = `2026-10-${d}`;
    return { date, holiday: null, due: [], events: [], ...patch[date] };
  });
}

/** `count` open tasks due at 6 pm IST on `date`, named "Task 1", "Task 2"… */
function dueOn(date: string, count: number, prefix = "Task"): WeekDay["due"] {
  return Array.from({ length: count }, (_, i) => ({
    id: `${date}-due-${i}`,
    title: `${prefix} ${i + 1}`,
    dueAt: `${date}T12:30:00.000Z`,
  }));
}

const NAMES: Record<string, string> = {
  anna: "Anna",
  ravi: "Ravi Kumar",
  asha: "Asha",
  prakyat: "Prakyat",
};
const nameOf = (id: string) => NAMES[id] ?? "Someone";
const off = (memberId: string, day: string, leave: string | null = "leave"): LeaveDay => ({
  memberId,
  day,
  leave,
});
/** A block as words: "Today: Holiday Diwali | 11:49 am Shoot | Due 6 pm Task 1". */
const text = (blocks: { label: string; rows: { when: string; title: string }[] }[]) =>
  blocks.map(
    (block) => `${block.label}: ${block.rows.map((row) => `${row.when} ${row.title}`).join(" | ")}`,
  );

describe("the week's day words", () => {
  it("names today and tomorrow, else a short day for a span's ends", () => {
    expect(shortDay("2026-10-09", TODAY)).toBe("Today");
    expect(shortDay("2026-10-10", TODAY)).toBe("Tomorrow");
    expect(shortDay("2026-10-14", TODAY)).toBe("Wed 14");
    expect(daySpan("2026-10-14", "2026-10-15", TODAY)).toBe("Wed 14 – Thu 15");
    expect(daySpan("2026-10-12", "2026-10-12", TODAY)).toBe("Mon 12");
  });

  it("opens the calendar on a day (today: as it opens)", () => {
    expect(dayHref(TODAY, TODAY)).toBe("/calendar");
    expect(dayHref("2026-10-12", TODAY)).toBe("/calendar?date=2026-10-12");
    expect(SEE_THE_WEEK_HREF).toBe("/calendar?view=week");
  });
});

describe("leaveSpans: consecutive days of one person's leave are one span", () => {
  it("joins consecutive days of the same kind", () => {
    expect(
      leaveSpans(
        [off("anna", "2026-10-12"), off("anna", "2026-10-13"), off("anna", "2026-10-14")],
        {
          from: TODAY,
          to: "2026-10-15",
        },
      ),
    ).toEqual([{ memberId: "anna", kind: "leave", from: "2026-10-12", to: "2026-10-14" }]);
  });

  it("splits on a gap and on a change of kind", () => {
    expect(
      leaveSpans(
        [
          off("anna", "2026-10-12"),
          off("anna", "2026-10-14"),
          off("ravi", "2026-10-12", "half_day"),
          off("ravi", "2026-10-13", "leave"),
        ],
        { from: TODAY, to: "2026-10-15" },
      ),
    ).toEqual([
      { memberId: "anna", kind: "leave", from: "2026-10-12", to: "2026-10-12" },
      { memberId: "anna", kind: "leave", from: "2026-10-14", to: "2026-10-14" },
      { memberId: "ravi", kind: "half_day", from: "2026-10-12", to: "2026-10-12" },
      { memberId: "ravi", kind: "leave", from: "2026-10-13", to: "2026-10-13" },
    ]);
  });

  it("keeps approved leave only, inside the window", () => {
    expect(
      leaveSpans([off("anna", "2026-10-12", null), off("anna", "2026-10-20")], {
        from: TODAY,
        to: "2026-10-15",
      }),
    ).toEqual([]);
  });
});

describe("weekBlocks: the Owner's This week, a block per day (owner 2026-10-09)", () => {
  it("lists each day's rows under it: time left, words right; leave as one grouped row", () => {
    const { blocks, hidden } = weekBlocks({
      days: week({
        "2026-10-09": {
          due: dueOn("2026-10-09", 2),
          events: [
            { id: "f", title: "Fire Chandan 2.0", startAt: null },
            { id: "c", title: "cal test", startAt: "2026-10-09T06:19:00.000Z" },
          ],
        },
        "2026-10-10": { events: [{ id: "e", title: "Edit", startAt: null }] },
        "2026-10-12": { holiday: "Diwali" },
      }),
      leave: [off("prakyat", "2026-10-14"), off("prakyat", "2026-10-15")],
      nameOf,
      today: TODAY,
    });
    expect(text(blocks)).toEqual([
      // PP-today-4: each deadline by name and time, never "2 tasks due".
      "Today: All day Fire Chandan 2.0 | 11:49 am cal test | Due 6 pm Task 1 | Due 6 pm Task 2",
      "Tomorrow: All day Edit",
      "Mon 12 Oct: Holiday Diwali",
      // PP-today-4: the block's heading names the first day; the row says only until when.
      "Wed 14 Oct: On leave Prakyat until Thu 15",
    ]);
    expect(hidden).toBe(0);
    // An event and a deadline open their task; a holiday and a leave row the calendar's day.
    expect(blocks[0]?.rows.map((row) => [row.kind, row.href])).toEqual([
      ["event", "/tasks/f"],
      ["event", "/tasks/c"],
      ["due", "/tasks/2026-10-09-due-0"],
      ["due", "/tasks/2026-10-09-due-1"],
    ]);
    expect(blocks[3]?.rows[0]).toMatchObject({ kind: "leave", href: "/calendar?date=2026-10-14" });
  });

  it("leaves out the days with nothing, and never says a day's leave per day", () => {
    const { blocks } = weekBlocks({
      days: week({ "2026-10-13": { due: dueOn("2026-10-13", 1, "Test") } }),
      leave: [
        off("anna", "2026-10-12"),
        off("anna", "2026-10-13"),
        off("ravi", "2026-10-12", "half_day"),
      ],
      nameOf,
      today: TODAY,
    });
    expect(text(blocks)).toEqual([
      "Mon 12 Oct: On leave Anna until Tue 13 | Half day Ravi Kumar",
      "Tue 13 Oct: Due 6 pm Test 1",
    ]);
  });

  it("puts the holiday first, then leave, then the events, then the deadlines", () => {
    const { blocks } = weekBlocks({
      days: week({
        "2026-10-12": {
          holiday: "Diwali",
          due: dueOn("2026-10-12", 1),
          events: [{ id: "s", title: "Shoot", startAt: "2026-10-12T05:30:00.000Z" }],
        },
      }),
      leave: [off("asha", "2026-10-12", "comp_leave")],
      nameOf,
      today: TODAY,
    });
    expect(blocks[0]?.rows.map((row) => row.kind)).toEqual(["holiday", "leave", "event", "due"]);
    expect(text(blocks)).toEqual([
      "Mon 12 Oct: Holiday Diwali | On leave Asha | 11 am Shoot | Due 6 pm Task 1",
    ]);
  });

  it(`shows at most ${WEEK_DAYS_SHOWN} days and counts the rest`, () => {
    const { blocks, hidden } = weekBlocks({
      days: week(
        Object.fromEntries(
          ["09", "10", "11", "12", "13", "14", "15"].map((d) => [
            `2026-10-${d}`,
            { due: dueOn(`2026-10-${d}`, 1) },
          ]),
        ),
      ),
      leave: [],
      nameOf,
      today: TODAY,
    });
    expect(blocks).toHaveLength(WEEK_DAYS_SHOWN);
    expect(blocks.map((block) => block.label)).toEqual([
      "Today",
      "Tomorrow",
      "Sun 11 Oct",
      "Mon 12 Oct",
      "Tue 13 Oct",
    ]);
    expect(hidden).toBe(2);
  });

  it(`shows at most ${WEEK_ROWS_SHOWN} rows, cutting inside a day when they run out`, () => {
    const events = (date: string, count: number) =>
      Array.from({ length: count }, (_, i) => ({
        id: `${date}-${i}`,
        title: `Event ${i + 1}`,
        startAt: `${date}T0${i}:00:00.000Z`,
      }));
    const { blocks, hidden } = weekBlocks({
      days: week({
        "2026-10-09": { events: events("2026-10-09", 5) },
        "2026-10-10": { events: events("2026-10-10", 5) },
        "2026-10-11": { due: dueOn("2026-10-11", 1) },
      }),
      leave: [],
      nameOf,
      today: TODAY,
    });
    expect(blocks.map((block) => block.rows.length)).toEqual([5, 3]);
    expect(blocks.reduce((sum, block) => sum + block.rows.length, 0)).toBe(WEEK_ROWS_SHOWN);
    expect(hidden).toBe(3);
  });

  it("is empty when the week holds nothing", () => {
    expect(weekBlocks({ days: week(), leave: [], nameOf, today: TODAY })).toEqual({
      blocks: [],
      hidden: 0,
    });
    expect(weekBlocks({ days: [], leave: [off("anna", TODAY)], nameOf, today: TODAY })).toEqual({
      blocks: [],
      hidden: 0,
    });
  });
});

describe("a reader's own week (My Day, an Admin's Today; FINAL 8)", () => {
  it("places holidays, events (with their place) and the other deadlines on their IST days", () => {
    const days = ownWeekDays({
      from: TODAY,
      to: "2026-10-11",
      holidays: [{ date: "2026-10-10", name: "Dussehra" }],
      events: [
        {
          id: "s",
          title: "Shoot",
          eventDate: TODAY,
          eventStartAt: "2026-10-09T05:30:00.000Z",
          detail: "Studio 2",
        },
        { id: "m", title: "Meet", eventDate: TODAY, eventStartAt: null },
      ],
      due: [
        // An event task is never listed as due too.
        { id: "s", title: "Shoot", dueAt: "2026-10-09T12:30:00.000Z" },
        // 23:30 IST on the 9th is still the 9th; 00:30 IST on the 11th is the 11th.
        { id: "a", title: "Edit", dueAt: "2026-10-09T18:00:00.000Z" },
        { id: "b", title: "Poster", dueAt: "2026-10-10T19:00:00.000Z" },
      ],
    });
    expect(days.map((day) => day.date)).toEqual([TODAY, "2026-10-10", "2026-10-11"]);
    expect(days[0]?.events.map((event) => [event.title, event.detail])).toEqual([
      ["Meet", null],
      ["Shoot", "Studio 2"],
    ]);
    expect(days[0]?.due.map((task) => task.title)).toEqual(["Edit"]);
    expect(days[1]?.holiday).toBe("Dussehra");
    expect(days[2]?.due.map((task) => task.title)).toEqual(["Poster"]);
  });

  it('reads the reader\'s own leave as one row a span: "You" for an Admin, in full for the Crew', () => {
    const leave = ownLeaveDays(
      "me",
      [
        { type: "leave", startDate: "2026-10-05", endDate: "2026-10-10" },
        { type: "half_day", startDate: "2026-10-14", endDate: "2026-10-14" },
        { type: "comp_leave", startDate: "2026-10-15", endDate: "2026-10-15" },
      ],
      { from: TODAY, to: "2026-10-15" },
    );
    expect(leave.map((day) => day.day)).toEqual([
      "2026-10-09",
      "2026-10-10",
      "2026-10-14",
      "2026-10-15",
    ]);
    const input = { days: week(), leave, nameOf: () => "You", today: TODAY, selfId: "me" };
    expect(text(weekBlocks(input).blocks)).toEqual([
      "Today: On leave You until Tomorrow",
      "Wed 14 Oct: Half day You",
      // Their own comp leave says so (put back 23 Dec 2026); a colleague's reads as leave (above).
      "Thu 15 Oct: Comp leave You",
    ]);
    expect(text(weekBlocks({ ...input, crew: true }).blocks)).toEqual([
      "Today: All day You're on leave · until Tomorrow",
      "Wed 14 Oct: All day You're on a half day",
      "Thu 15 Oct: All day You're on comp leave",
    ]);
  });
});

describe("the Crew's events (as drawn on 23 Dec 2026)", () => {
  const event = (startAt: string | null, endAt: string | null, detail: string | null = null) =>
    weekBlocks({
      days: week({
        "2026-10-09": { events: [{ id: "e", title: "Shoot", startAt, endAt, detail }] },
      }),
      leave: [],
      nameOf,
      today: TODAY,
    }).blocks[0]?.rows[0];
  // 5:30 UTC is 11 am in India.
  const at = (clock: string) => `2026-10-09T${clock}:00.000Z`;

  it("say from when until when, once, and keep where and for whom under the name", () => {
    expect(event(at("10:30"), at("11:30"), "Church Street · Coral Lane Café")).toMatchObject({
      when: "4 – 5\u00a0pm",
      title: "Shoot",
      detail: "Church Street · Coral Lane Café",
    });
  });

  it("break a long range after its dash, never between an hour and its am or pm", () => {
    expect(event(at("06:00"), at("07:00"))?.when).toBe("11:30\u00a0am – 12:30\u00a0pm");
  });

  it("an event with no end says when it starts; one with no time, all day", () => {
    expect(event(at("10:30"), null)?.when).toBe("4 pm");
    expect(event(null, null)?.when).toBe("All day");
  });
});

describe("the agenda on Today (owner 22 Dec 2026: when, and the name)", () => {
  it("says a deadline, a holiday and someone's leave in the time's place", () => {
    const { blocks } = weekBlocks({
      days: week({
        "2026-10-09": {
          due: dueOn("2026-10-09", 1),
          events: [
            { id: "all", title: "Expo", startAt: null },
            { id: "e", title: "New range shoot", startAt: "2026-10-09T05:30:00.000Z" },
          ],
        },
        "2026-10-12": { holiday: "Diwali" },
      }),
      leave: [
        off("prakyat", "2026-10-14"),
        off("prakyat", "2026-10-15"),
        off("ravi", "2026-10-13", "half_day"),
        off("asha", "2026-10-13", "comp_leave"),
      ],
      nameOf,
      today: TODAY,
    });
    expect(text(blocks)).toEqual([
      "Today: All day Expo | 11 am New range shoot | Due 6 pm Task 1",
      "Mon 12 Oct: Holiday Diwali",
      "Tue 13 Oct: On leave Asha | Half day Ravi Kumar",
      "Wed 14 Oct: On leave Prakyat until Thu 15",
    ]);
  });

  it("the Owner's is shorter: six rows, then See the week", () => {
    const input = {
      days: week({
        "2026-10-09": { due: dueOn("2026-10-09", 5) },
        "2026-10-10": { due: dueOn("2026-10-10", 4) },
      }),
      leave: [],
      nameOf,
      today: TODAY,
    };
    const owner = weekBlocks({ ...input, rows: OWNER_WEEK_ROWS });
    expect(owner.blocks.map((block) => block.rows.length)).toEqual([5, 1]);
    expect(owner.hidden).toBe(3);
    // Anyone else's keeps its own length.
    expect(weekBlocks(input).hidden).toBe(9 - WEEK_ROWS_SHOWN);
  });
});

describe("leave that goes on after the days the week shows", () => {
  // `week()` ends on Thu 15 Oct; the callers read one day more.
  const LAST = "2026-10-15";
  const lines = (leave: LeaveDay[], selfId?: string) => {
    const { blocks } = weekBlocks({
      days: week(),
      leave,
      nameOf,
      today: TODAY,
      ...(selfId ? { selfId } : {}),
    });
    return text(blocks);
  };

  it("says 'or later', never the last day it can see as the last day away", () => {
    expect(
      lines([off("anna", "2026-10-14"), off("anna", LAST), off("anna", "2026-10-16")]),
    ).toEqual(["Wed 14 Oct: On leave Anna until Thu 15 or later"]);
    // Beginning on that last day.
    expect(lines([off("anna", LAST), off("anna", "2026-10-16")])).toEqual([
      "Thu 15 Oct: On leave Anna until Thu 15 or later",
    ]);
    // Back at work the day after: the end is known, and someone else's leave says nothing about it.
    expect(
      lines([
        off("anna", "2026-10-14"),
        off("anna", LAST),
        off("anna", "2026-10-16", null),
        off("ravi", "2026-10-16"),
      ]),
    ).toEqual(["Wed 14 Oct: On leave Anna until Thu 15"]);
  });

  it("one's own leave the same, from one day more of the request", () => {
    const own = ownLeaveDays(
      "me",
      [{ type: "leave", startDate: "2026-10-13", endDate: "2026-11-02" }],
      { from: TODAY, to: "2026-10-16" },
    );
    expect(lines(own, "me")).toEqual(["Tue 13 Oct: On leave You until Thu 15 or later"]);
  });
});

describe("leaveAfterToday (who is away today is Team today's)", () => {
  const days = (rows: LeaveDay[]) => rows.map((row) => `${row.memberId} ${row.day.slice(8)}`);

  it("leaves out today alone: someone away for days is in the week from tomorrow on", () => {
    expect(
      days(
        leaveAfterToday(
          [
            off("anna", "2026-10-08"),
            off("anna", TODAY),
            off("anna", "2026-10-10"),
            off("anna", "2026-10-11"),
            off("ravi", "2026-10-14"),
            off("ravi", "2026-10-15"),
          ],
          TODAY,
        ),
      ),
    ).toEqual(["anna 10", "anna 11", "ravi 14", "ravi 15"]);
    // On the page: Team today says "On leave" today, the week until when.
    const { blocks } = weekBlocks({
      days: week(),
      leave: leaveAfterToday(
        [off("anna", TODAY), off("anna", "2026-10-10"), off("anna", "2026-10-11")],
        TODAY,
      ),
      nameOf,
      today: TODAY,
    });
    expect(text(blocks)).toEqual(["Tomorrow: On leave Anna until Sun 11"]);
  });

  it("keeps the leave that begins after today's half day, and a second leave in the same week", () => {
    expect(
      days(
        leaveAfterToday(
          [
            off("asha", TODAY, "half_day"),
            off("asha", "2026-10-10"),
            off("prakyat", TODAY),
            off("prakyat", "2026-10-13"),
          ],
          TODAY,
        ),
      ),
    ).toEqual(["asha 10", "prakyat 13"]);
  });

  it("counts only days with approved leave, never a working day or a request", () => {
    expect(
      days(
        leaveAfterToday(
          [
            off("anna", TODAY, null),
            off("anna", "2026-10-10"),
            off("ravi", TODAY, "requested"),
            off("ravi", "2026-10-10"),
          ],
          TODAY,
        ),
      ),
    ).toEqual(["anna 10", "ravi 10"]);
    expect(leaveAfterToday([], TODAY)).toEqual([]);
  });
});

describe("withoutSaid (nothing twice: the page's own list and its week)", () => {
  it("leaves out the tasks the page already says, events and deadlines alike, and nothing else", () => {
    const days = week({
      "2026-10-09": {
        holiday: "Diwali",
        due: dueOn("2026-10-09", 2),
        events: [
          { id: "said", title: "New range shoot", startAt: null },
          { id: "kept", title: "Expo", startAt: null },
        ],
      },
    });
    const first = days[0]!.due[0]!;
    const left = withoutSaid(days, new Set(["said", first.id]));
    expect(left).toHaveLength(days.length);
    expect(left[0]).toMatchObject({ date: "2026-10-09", holiday: "Diwali" });
    expect(left[0]!.events.map((event) => event.id)).toEqual(["kept"]);
    expect(left[0]!.due.map((task) => task.id)).toEqual([days[0]!.due[1]!.id]);
    // The days handed in are left as they were.
    expect(days[0]!.events).toHaveLength(2);
    expect(withoutSaid(days, new Set())).toEqual(days);
  });
});

describe("isStillToCome (a week says only what is still to come)", () => {
  it("is every state but handed in and done", () => {
    for (const state of ["todo", "in_progress", "changes_requested"]) {
      expect(isStillToCome({ state }), state).toBe(true);
    }
    for (const state of ["submitted", "admin_approved", "completed"]) {
      expect(isStillToCome({ state }), state).toBe(false);
    }
  });
});
