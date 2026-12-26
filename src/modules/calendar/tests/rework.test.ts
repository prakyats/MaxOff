import { describe, expect, it } from "vitest";

import { type ISODate, istInstant } from "@/core/time";

import {
  type CalendarDay,
  dueCount,
  dueLate,
  dueNames,
  type EventItem,
  type LeaveItem,
} from "../domain/calendar";
import {
  directionOf,
  grow,
  handleLabel,
  handleNext,
  OPENING_SIZE,
  shrink,
  sizeAfter,
  stepDate,
  swipeOf,
} from "../domain/size";
import {
  allStrips,
  compactBars,
  dayLabel,
  dayStrips,
  dueBadge,
  eventStripText,
  HOLIDAY_COLOR,
} from "../domain/strips";
import { allDayEvents, minutesInDay, openingMinute, placeBlocks, spanOf } from "../domain/timeline";

/**
 * The calendar rework's rules (6.4b; Kickoff 6 decision 25): the month boxes' strips by priority,
 * the corner counts and the compact bars; the phone's three sizes and its swipes;
 * the hour timelines' layout.
 */

const TODAY = "2026-10-08";
const BLUE = "#2563eb";
const VIOLET = "#7c3aed";

function day(patch: Partial<CalendarDay> = {}): CalendarDay {
  return {
    date: TODAY,
    holiday: null,
    weeklyOff: false,
    leave: [],
    events: [],
    busy: [],
    due: [],
    items: [],
    ...patch,
  };
}

function event(id: string, patch: Partial<EventItem> = {}): EventItem {
  return {
    kind: "event",
    id,
    title: `Event ${id}`,
    date: TODAY,
    startAt: istInstant(TODAY, "10:00"),
    endAt: istInstant(TODAY, "11:00"),
    location: null,
    clientName: null,
    typeName: "Shoot / Site Visit",
    color: BLUE,
    rank: 1,
    completed: false,
    people: [],
    ...patch,
  };
}

function off(memberId: string, name: string, patch: Partial<LeaveItem> = {}): LeaveItem {
  return {
    kind: "leave",
    memberId,
    name,
    date: TODAY,
    label: "Leave",
    half: false,
    pending: false,
    own: false,
    ...patch,
  };
}

const busy = (memberId: string, name: string, from: string, to: string) => ({
  kind: "busy" as const,
  memberId,
  name,
  date: TODAY,
  startAt: istInstant(TODAY, from),
  endAt: istInstant(TODAY, to),
});

describe("the month's strips (decision 25 C, amended by the owner 2026-10-08)", () => {
  const dueOn = (date: string) => [
    {
      kind: "due" as const,
      id: `t-${date}`,
      title: "Edit",
      dueAt: istInstant(date, "18:00"),
      owner: "Ravi",
      color: VIOLET,
    },
  ];

  it("orders events › what is due, by name › holiday › others busy › one leave line, at most three then +N", () => {
    const full = day({
      holiday: "Dussehra",
      events: [
        event("meet", { title: "Client call", rank: 2, color: VIOLET }),
        event("shoot", { title: "Brand reel", rank: 1 }),
      ],
      due: dueOn(TODAY),
      busy: [busy("r", "Ravi Kumar", "09:00", "10:00"), busy("r", "Ravi Kumar", "14:00", "15:00")],
      leave: [off("a", "Asha Rao"), off("b", "Meera N")],
    });
    expect(allStrips(full, TODAY).map((strip) => `${strip.kind}:${strip.label}`)).toEqual([
      "event:Brand reel",
      "event:Client call",
      "due:Edit",
      "holiday:Dussehra",
      "busy:Ravi busy",
      "leave:2 on leave",
    ]);
    // The box keeps what the Owner acts on: leave is cut first and "+N more" counts it, as its own
    // last line, so the box holds two lines and the "+N more" (PP-calendar-14); a holiday cut for
    // space turns the date number green.
    const shown = dayStrips(full, TODAY);
    expect(shown.strips.map((strip) => strip.kind)).toEqual(["event", "event"]);
    expect(shown.more).toBe(4);
    expect(shown.holidayHidden).toBe(true);
    // Exactly as many as fit: no "+N more".
    const three = dayStrips(
      day({ events: [event("a"), event("b")], leave: [off("a", "Asha")] }),
      TODAY,
    );
    expect(three.strips.map((strip) => strip.kind)).toEqual(["event", "event", "leave"]);
    expect(three.more).toBe(0);
    expect(dayStrips(day({ holiday: "Diwali", leave: [off("a", "Asha")] }), TODAY)).toEqual({
      strips: [
        { kind: "holiday", key: "holiday", label: "Diwali" },
        {
          kind: "leave",
          key: "leave",
          who: "Asha",
          label: "Asha · On leave",
          short: "Asha",
          person: { id: "a", name: "Asha", avatarFileId: null },
          spoken: "Asha, on leave",
          pending: false,
        },
      ],
      more: 0,
      holidayHidden: false,
    });
  });

  it("gives leave one line a day: the first name for one person, a count for several", () => {
    expect(allStrips(day({ leave: [off("a", "Asha Rao", { half: true })] }), TODAY)).toEqual([
      {
        kind: "leave",
        key: "leave",
        who: "Asha",
        label: "Asha · Half day",
        short: "Asha",
        person: { id: "a", name: "Asha Rao", avatarFileId: null },
        spoken: "Asha, half day",
        pending: false,
      },
    ]);
    expect(
      allStrips(
        day({ leave: [off("a", "Asha"), off("b", "Ravi"), off("a", "Asha", { half: true })] }),
        TODAY,
      ),
    ).toEqual([
      {
        kind: "leave",
        key: "leave",
        who: "2",
        label: "2 on leave",
        short: "2 on leave",
        person: null,
        spoken: "2 on leave",
        pending: false,
      },
    ]);
    expect(
      allStrips(day({ leave: [off("m", "Me", { own: true, pending: true })] }), TODAY),
    ).toEqual([
      {
        kind: "leave",
        key: "leave",
        // The Owner's and Admins' laptop bar draws the hourglass beside it (owner, 22 Dec 2026).
        who: "You",
        label: "You · Leave requested",
        // A request still waiting keeps its status in every wording (owner's recheck, 20 Dec 2026).
        short: "You · Requested",
        person: { id: "m", name: "Me", avatarFileId: null },
        spoken: "You, leave requested",
        pending: true,
      },
    ]);
    // Several requests, all waiting, say so too; one approved among them is "N on leave".
    expect(
      allStrips(
        day({ leave: [off("a", "Asha", { pending: true }), off("b", "Bala", { pending: true })] }),
        TODAY,
      ),
    ).toMatchObject([{ label: "2 · Leave requested", short: "2 · Requested", pending: true }]);
  });

  it("carries one person's photo for the laptop bar's last wording, the photo and the leave icon", () => {
    const [line] = allStrips(
      day({ leave: [off("j", "Jayalakshmi Rao", { avatarFileId: "file-1" })] }),
      TODAY,
    );
    expect(line).toMatchObject({
      kind: "leave",
      short: "Jayalakshmi",
      person: { id: "j", name: "Jayalakshmi Rao", avatarFileId: "file-1" },
      spoken: "Jayalakshmi, on leave",
    });
  });

  it("puts the title, then the time and the client on a laptop's strip; never a red colour of its own", () => {
    expect(eventStripText(event("e", { title: "Brand reel", clientName: "Acme" }))).toBe(
      "Brand reel · 10 am · Acme",
    );
    expect(eventStripText(event("e", { title: "Posting", startAt: null }))).toBe("Posting");
    for (const strip of allStrips(day({ holiday: "Diwali", events: [event("e")] }), TODAY)) {
      if (strip.kind === "event") expect(strip.color).toBe(BLUE);
    }
    expect(HOLIDAY_COLOR).toBe("var(--holiday)");
  });

  it("names what is due (amber, red overdue on a past day) and counts it for the dot and speech", () => {
    expect(dueBadge(day({ due: dueOn(TODAY) }), TODAY)).toEqual({
      tone: "due",
      count: 1,
      label: "1 due",
    });
    const past = day({
      date: "2026-10-07",
      due: dueOn("2026-10-07"),
      items: [
        {
          kind: "item",
          id: "i",
          title: "Reel 2",
          project: "October",
          client: "Acme",
          href: "/clients/c/projects/p",
          done: false,
        },
        {
          kind: "item",
          id: "j",
          title: "Reel 1",
          project: "October",
          client: "Acme",
          href: "/clients/c/projects/p",
          done: true,
        },
      ],
    });
    expect(dueBadge(past, TODAY)).toEqual({ tone: "overdue", count: 2, label: "2 overdue" });
    // PP-calendar-5: each task a named chip; SCOPE §6: then the client work, the client first,
    // late on a past day; a done one is not due.
    expect(allStrips(past, TODAY)).toEqual([
      { kind: "due", key: "due-t-2026-10-07", label: "Edit", tone: "overdue", color: VIOLET },
      {
        kind: "item",
        key: "item-i",
        label: "Acme · Reel 2",
        client: "Acme",
        title: "Reel 2",
        late: true,
      },
    ]);
    expect(dayLabel(past, TODAY)).toBe("Wednesday 7 October, 2 overdue");
    expect(dueBadge(day(), TODAY)).toBeNull();
  });

  it("counts what is due on the phone's full month, as v1.7.1: one line, the tasks and the open deliverables", () => {
    const deliverable = (id: string, done = false) => ({
      kind: "item" as const,
      id,
      title: `Reel ${id}`,
      project: "October",
      client: "Acme",
      href: "/clients/c/projects/p",
      done,
    });
    const busyDay = day({
      holiday: "Dussehra",
      events: [event("shoot", { title: "Brand reel" })],
      due: [...dueOn(TODAY), { ...dueOn(TODAY)[0]!, id: "t-2", title: "Poster" }],
      items: [deliverable("1"), deliverable("2", true)],
      leave: [off("a", "Asha")],
    });
    // The event by title, then one count ("3 due": two tasks and the open deliverable), then the
    // rest in the same priority; never a chip per task.
    expect(
      allStrips(busyDay, TODAY, "counts").map((strip) => `${strip.kind}:${strip.label}`),
    ).toEqual(["event:Brand reel", "tasks:3 due", "holiday:Dussehra", "leave:Asha · On leave"]);
    const shown = dayStrips(busyDay, TODAY, "counts");
    expect(shown.strips.map((strip) => strip.kind)).toEqual(["event", "tasks"]);
    expect(shown.more).toBe(2);
    // A past day's open work is overdue (the red pill); five tasks are still one line.
    const past = day({
      date: "2026-10-07",
      due: [1, 2, 3, 4, 5].map((n) => ({ ...dueOn("2026-10-07")[0]!, id: `t-${n}` })),
    });
    expect(dayStrips(past, TODAY, "counts")).toEqual({
      strips: [{ kind: "tasks", key: "tasks", tone: "overdue", count: 5, label: "5 overdue" }],
      more: 0,
      holidayHidden: false,
    });
    // The laptop's month keeps naming each one; the screen reader hears the count either way.
    expect(allStrips(past, TODAY).filter((strip) => strip.kind === "due")).toHaveLength(5);
    expect(dayLabel(past, TODAY)).toBe("Wednesday 7 October, 5 overdue");
  });

  it("draws the compact month as one bar per kind present, no text, in the strips' order", () => {
    expect(
      compactBars(
        day({
          holiday: "Diwali",
          events: [event("a", { color: VIOLET, rank: 2 }), event("b", { rank: 1 })],
          leave: [off("a", "Asha")],
        }),
      ),
    ).toEqual([
      { kind: "event", color: BLUE },
      { kind: "holiday", color: HOLIDAY_COLOR },
      { kind: "leave", color: null },
    ]);
    expect(compactBars(day())).toEqual([]);
    // Leave only requested is amber; one approved day among them is leave as usual.
    expect(compactBars(day({ leave: [off("a", "Asha", { pending: true })] }))).toEqual([
      { kind: "leave", color: null, pending: true },
    ]);
    expect(
      compactBars(day({ leave: [off("a", "Asha", { pending: true }), off("b", "Ravi")] })),
    ).toEqual([{ kind: "leave", color: null }]);
  });

  it("tells a screen reader what the box holds", () => {
    expect(
      dayLabel(day({ weeklyOff: true, leave: [off("a", "Asha", { pending: true })] }), TODAY),
    ).toBe("Thursday 8 October, today, weekly off, Asha, leave requested");
  });
});

describe("the phone's three sizes (decision 25 A)", () => {
  it("opens on the compact month; swipes down grow, up shrink, within 1..3", () => {
    expect(OPENING_SIZE).toBe(2);
    expect([grow(1), grow(2), grow(3)]).toEqual([2, 3, 3]);
    expect([shrink(1), shrink(2), shrink(3)]).toEqual([1, 1, 2]);
    expect(sizeAfter(2, "down")).toBe(3);
    expect(sizeAfter(2, "up")).toBe(1);
    expect(sizeAfter(2, "left")).toBe(2);
  });

  it("the handle reaches every size in turn and says what it does", () => {
    expect([handleNext(1), handleNext(2), handleNext(3)]).toEqual([2, 3, 1]);
    expect(handleLabel(1)).toBe("Show more of the month");
    expect(handleLabel(2)).toBe("Show more of the month");
    expect(handleLabel(3)).toBe("Show less");
  });

  it("tells a swipe from a tap, by its longer axis", () => {
    expect(swipeOf(5, 8)).toBeNull();
    expect(swipeOf(10, 80)).toBe("down");
    expect(swipeOf(-3, -60)).toBe("up");
    expect(swipeOf(-90, 20)).toBe("left");
    expect(swipeOf(90, -20)).toBe("right");
    expect(directionOf("left")).toBe(1);
    expect(directionOf("right")).toBe(-1);
    expect(directionOf("up")).toBeNull();
  });

  it("moves a week at the week size and a month otherwise, keeping the day of the month", () => {
    expect(stepDate("2026-10-08", 1, 1, TODAY)).toBe("2026-10-15");
    expect(stepDate("2026-10-31", 2, 1, TODAY)).toBe("2026-11-30");
    expect(stepDate("2026-11-30", 3, -1, TODAY)).toBe(TODAY);
    expect(stepDate("2026-01-31", 2, 1, TODAY)).toBe("2026-02-28");
    expect(stepDate("2026-12-15", 2, 1, TODAY)).toBe("2027-01-15");
  });
});

describe("the hour timelines (decision 25 E)", () => {
  it("places blocks at their IST minutes, an hour with no end, overlapping ones side by side", () => {
    const placed = placeBlocks(
      day({
        events: [
          event("a", { startAt: istInstant(TODAY, "10:00"), endAt: istInstant(TODAY, "12:00") }),
          event("b", { startAt: istInstant(TODAY, "11:00"), endAt: null }),
          event("c", { startAt: istInstant(TODAY, "13:00"), endAt: istInstant(TODAY, "13:05") }),
          event("d", { startAt: null, endAt: null }),
        ],
        busy: [busy("r", "Ravi", "16:00", "17:30")],
      }),
    );
    expect(
      placed.map((block) => [
        block.item.kind === "event" ? block.item.id : "busy",
        block.start,
        block.end,
        block.column,
        block.columns,
      ]),
    ).toEqual([
      ["a", 600, 720, 0, 2],
      ["b", 660, 720, 1, 2],
      ["c", 780, 795, 0, 1],
      ["busy", 960, 1050, 0, 1],
    ]);
    expect(allDayEvents(day({ events: [event("d", { startAt: null })] })).map((e) => e.id)).toEqual(
      ["d"],
    );
  });

  it("opens another day at the working day's start when given (owner's audit, 19 Dec 2026)", () => {
    expect(openingMinute("2026-10-09", TODAY, 15 * 60, 10)).toBe(10 * 60);
    expect(openingMinute("2026-10-09", TODAY, 15 * 60, 9.5)).toBe(9 * 60);
    // Today still opens at now, whatever the working day.
    expect(openingMinute(TODAY, TODAY, 15 * 60, 10)).toBe(14 * 60);
  });

  it("names what is due, tasks then deliverables (the client first, as the month), never held work", () => {
    const base = {
      kind: "due" as const,
      dueAt: istInstant(TODAY, "18:00"),
      owner: "Ravi",
      color: "#f00",
    };
    const item = { kind: "item" as const, project: "Monthly", href: "/x", done: false };
    expect(
      dueNames(
        {
          date: TODAY,
          due: [
            { ...base, id: "a", title: "Edit the reel" },
            { ...base, id: "b", title: "On hold one", held: true },
          ],
          items: [
            { ...item, id: "i", title: "Reel 1", client: "Acme" },
            { ...item, id: "j", title: "Done one", client: "Acme", done: true },
          ],
        },
        TODAY,
      ),
    ).toEqual(["Edit the reel", "Acme · Reel 1"]);
  });

  it("clamps an event crossing midnight to the day, and opens at now on today, else 08:00", () => {
    expect(minutesInDay(istInstant("2026-10-09", "01:00"), TODAY)).toBe(1440);
    expect(minutesInDay(istInstant("2026-10-07", "23:00"), TODAY)).toBe(0);
    expect(openingMinute(TODAY, TODAY, 15 * 60)).toBe(14 * 60);
    expect(openingMinute("2026-10-09", TODAY, 15 * 60)).toBe(8 * 60);
    expect(openingMinute(TODAY, TODAY, 30)).toBe(0);
    // Always a whole hour (its label shows whole): the nearest to an hour above now.
    expect(openingMinute(TODAY, TODAY, 15 * 60 + 20)).toBe(14 * 60);
    expect(openingMinute(TODAY, TODAY, 15 * 60 + 40)).toBe(15 * 60);
    expect(openingMinute(TODAY, TODAY, 23 * 60 + 50)).toBe(21 * 60);
  });
});

describe("the phone's day in the page (PP-light-4, V5b): the hours around its blocks", () => {
  const h = (hour: number) => hour * 60;
  it("an hour either side of the blocks, on whole hours", () => {
    expect(spanOf([{ start: h(10), end: h(11) }])).toEqual({ from: h(9), to: h(12) });
    expect(
      spanOf([
        { start: h(10) + 15, end: h(11) + 30 },
        { start: h(14), end: h(16) },
      ]),
    ).toEqual({ from: h(9), to: h(17) });
  });
  it("stays within the day and is never less than two hours", () => {
    expect(spanOf([{ start: 0, end: 30 }])).toEqual({ from: 0, to: h(2) });
    expect(spanOf([{ start: h(23), end: h(24) }])).toEqual({ from: h(22), to: h(24) });
    expect(spanOf([])).toEqual({ from: h(8), to: h(10) });
  });
});

describe("On hold on the calendar (v1.9 W8)", () => {
  it("shows a held task and a held deliverable with their chip, never overdue or counted late", () => {
    const day: CalendarDay = {
      date: "2026-10-01" as ISODate,
      holiday: null,
      weeklyOff: false,
      leave: [],
      events: [],
      busy: [],
      due: [
        {
          kind: "due" as const,
          id: "t",
          title: "Edit",
          dueAt: "2026-10-01T12:30:00Z",
          owner: "Asha",
          color: "#0284c7",
          held: true,
        },
      ],
      items: [
        {
          kind: "item" as const,
          id: "i",
          title: "Reel 2",
          project: "Monthly",
          client: "Acme",
          href: "/x",
          done: false,
          held: true,
        },
      ],
    };
    expect(dueCount(day, "2026-10-08" as ISODate)).toBe(0);
    const strips = allStrips(day, "2026-10-08" as ISODate);
    expect(strips.find((strip) => strip.kind === "due")).toMatchObject({ tone: "due", held: true });
    expect(strips.find((strip) => strip.kind === "item")).toMatchObject({
      late: false,
      held: true,
    });
  });
});

describe("A task whose Drive link was pasted in time and is still being copied (v5.5)", () => {
  const due = (id: string, date: ISODate, copying: boolean) => ({
    kind: "due" as const,
    id,
    title: id,
    dueAt: istInstant(date, "18:00"),
    owner: "Ravi",
    color: VIOLET,
    ...(copying ? { copying: true } : {}),
  });

  it("is due on its day like any other, and never red once the day is past", () => {
    const today = day({ due: [due("copying", TODAY, true), due("other", TODAY, false)] });
    expect(dueBadge(today, TODAY)).toEqual({ tone: "due", count: 2, label: "2 due" });
    expect(dueNames(today, TODAY)).toEqual(["copying", "other"]);

    const yesterday = "2026-10-07" as ISODate;
    const past = day({
      date: yesterday,
      due: [due("copying", yesterday, true), due("other", yesterday, false)],
    });
    expect(dueBadge(past, TODAY)).toEqual({ tone: "overdue", count: 1, label: "1 overdue" });
    expect(dueNames(past, TODAY)).toEqual(["other"]);
    expect(allStrips(past, TODAY)).toMatchObject([
      { kind: "due", label: "copying", tone: "due" },
      { kind: "due", label: "other", tone: "overdue" },
    ]);
    // Nothing else late that day: the box shows it, and no count says "overdue".
    const alone = day({ date: yesterday, due: [due("copying", yesterday, true)] });
    expect(dueBadge(alone, TODAY)).toBeNull();
    expect(allStrips(alone, TODAY, "counts")).toEqual([]);
  });

  it("is the one rule for the colour, as for a held one", () => {
    expect(dueLate({ copying: true }, "2026-10-07" as ISODate, TODAY)).toBe(false);
    expect(dueLate({ held: true }, "2026-10-07" as ISODate, TODAY)).toBe(false);
    expect(dueLate({}, "2026-10-07" as ISODate, TODAY)).toBe(true);
    expect(dueLate({}, TODAY, TODAY)).toBe(false);
  });
});
