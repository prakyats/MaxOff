import { describe, expect, it } from "vitest";

import { istInstant } from "@/core/time";

import {
  bookingLine,
  chosenLine,
  chosenOwnerLine,
  pickerCount,
  type PickerInput,
  pickerList,
  type PickerList,
  pickerRowOf,
  pickerSubtitle,
  searchPicker,
} from "../domain/people-picker";
import { type AvailabilityDay, type EventBlock, eventWindow } from "../domain/warnings";

const DAY = "2026-11-14";
const VIEWER = "nikhil";
const OWNER = "owner";

const PEOPLE = [
  { id: "arjun", name: "Arjun Mehta" },
  { id: "asha", name: "Asha Rao" },
  { id: "kiran", name: "Kiran Das" },
  { id: "meera", name: "Meera Iyer" },
  { id: OWNER, name: "Prishit Shetty" },
  { id: "zed", name: "Zed Freelance" },
];

function at(time: string): string {
  return istInstant(DAY, time);
}

function block(start: string | null, end: string | null, extra: Partial<EventBlock> = {}) {
  return {
    startAt: start ? at(start) : null,
    endAt: end ? at(end) : null,
    typeName: "Shoot",
    bookedById: "sana",
    bookedByName: "Sana Khan",
    ...extra,
  } satisfies EventBlock;
}

function day(memberId: string, overrides: Partial<AvailabilityDay> = {}): AvailabilityDay {
  return { memberId, day: DAY, openTasksDue: 0, eventBlocks: [], leave: null, ...overrides };
}

/** The new event: 3 – 5 pm IST on 14 Nov. */
const WINDOW = eventWindow(at("15:00"), at("17:00"));

function event(
  rows: AvailabilityDay[],
  extra: Partial<PickerInput> = {},
): Extract<PickerList, { kind: "event" }> {
  const list = pickerList({
    people: PEOPLE,
    when: { kind: "event", date: DAY, window: WINDOW },
    availability: rows,
    viewerId: VIEWER,
    ownerId: OWNER,
    ...extra,
  });
  if (list.kind !== "event") throw new Error("an event's list has two groups");
  return list;
}

const everyone = (overrides: Record<string, Partial<AvailabilityDay>> = {}) =>
  PEOPLE.map((person) => day(person.id, overrides[person.id]));

describe("Who's on it? for an event (v6.0): Free then and Busy then", () => {
  it("free: everyone with nothing that day, in the order given; the Owner offered, never Free", () => {
    const list = event(everyone());
    expect(list.busy).toEqual([]);
    expect(list.free.map((row) => row.memberId)).toEqual(
      PEOPLE.filter((person) => person.id !== OWNER).map((person) => person.id),
    );
    expect(list.free[0]).toEqual({
      memberId: "arjun",
      name: "Arjun Mehta",
      shown: "Arjun",
      // "Free then" is the heading's word: said once (owner, 22 Dec 2026).
      lines: [],
      chips: [],
      short: "Free",
    });
    // The Owner may be on a task (6b.2), so the Owner is offered, but is never listed as Free
    // (PERMISSIONS §2, v6.0): in their own group after Busy then, with no line and no word.
    expect(list.owner).toEqual([
      {
        memberId: OWNER,
        name: "Prishit Shetty",
        shown: "Prishit",
        lines: [],
        chips: [],
        short: "",
      },
    ]);
  });

  it("the Owner: busy when a booking clashes, else in the Owner group with only what else is on", () => {
    const busy = event(
      everyone({ [OWNER]: { eventBlocks: [block("14:00", "16:00", { bookedById: VIEWER })] } }),
    );
    expect(busy.busy.map((row) => row.memberId)).toEqual([OWNER]);
    expect(busy.owner).toEqual([]);
    expect(pickerRowOf(busy, OWNER)).toMatchObject({
      lines: ["Shoot 2 – 4 pm · booked by you"],
      chips: ["clashes"],
      short: "Clashes",
    });
    const around = event(
      everyone({
        [OWNER]: {
          eventBlocks: [
            block("11:00", "13:00", { typeName: "Site visit", bookedById: OWNER }),
            block("18:00", "19:00", { typeName: "Meeting" }),
          ],
        },
      }),
    );
    expect(around.owner).toEqual([
      {
        memberId: OWNER,
        name: "Prishit Shetty",
        shown: "Prishit",
        lines: ["Site visit 11 am – 1 pm · booked by Owner", "Meeting 6 – 7 pm · booked by Sana"],
        chips: [],
        short: "",
      },
    ]);
    // No answer for the Owner: still in the Owner group, never under Free then.
    const partial = event([day("asha")]);
    expect(partial.owner.map((row) => row.memberId)).toEqual([OWNER]);
    expect(partial.free.some((row) => row.memberId === OWNER)).toBe(false);
    // Nor is anyone else left to read as free by the heading over them.
    expect(pickerRowOf(partial, "arjun")?.lines).toEqual(["Their day could not be checked"]);
    // Find a person keeps the Owner's group.
    expect(searchPicker(around, "prishit")).toMatchObject({
      free: [],
      busy: [],
      owner: [{ memberId: OWNER }],
    });
    expect(pickerCount(around)).toBe(PEOPLE.length);
  });

  it("free with an earlier or a later booking: said as it is, its time says which (owner, 22 Dec)", () => {
    const list = event(
      everyone({
        asha: {
          eventBlocks: [
            block("11:00", "13:00", { typeName: "Site visit", bookedById: OWNER }),
            block("18:00", "19:00", { typeName: "Meeting", bookedById: VIEWER }),
          ],
        },
      }),
    );
    expect(pickerRowOf(list, "asha")).toEqual({
      memberId: "asha",
      name: "Asha Rao",
      shown: "Asha",
      lines: ["Site visit 11 am – 1 pm · booked by Owner", "Meeting 6 – 7 pm · booked by you"],
      chips: [],
      short: "Free",
    });
    expect(list.free.some((row) => row.memberId === "asha")).toBe(true);
    // A booking that ends as this one starts does not clash.
    const edge = event(everyone({ asha: { eventBlocks: [block("14:00", "15:00")] } }));
    expect(pickerRowOf(edge, "asha")?.lines).toEqual(["Shoot 2 – 3 pm · booked by Sana"]);
  });

  it("a timed clash: under Busy then, with the Clashes chip, naming who booked it", () => {
    const list = event(
      everyone({
        asha: {
          eventBlocks: [
            block("14:00", "16:00", { bookedById: "n2", bookedByName: " Nikhil  Rao " }),
          ],
        },
        kiran: { eventBlocks: [block("16:30", null, { typeName: "Meeting", bookedById: VIEWER })] },
      }),
    );
    expect(list.busy.map((row) => row.memberId)).toEqual(["asha", "kiran"]);
    expect(pickerRowOf(list, "asha")).toMatchObject({
      lines: ["Shoot 2 – 4 pm · booked by Nikhil"],
      chips: ["clashes"],
      short: "Clashes",
    });
    // No end is an hour (the busy rule).
    expect(pickerRowOf(list, "kiran")?.lines).toEqual(["Meeting 4:30 – 5:30 pm · booked by you"]);
    expect(list.free.some((row) => row.memberId === "asha")).toBe(false);
  });

  it("an all-day clash, both ways: a date-only booking, and a new event with no time", () => {
    const allDay = event(
      everyone({ meera: { eventBlocks: [block(null, null, { bookedById: VIEWER })] } }),
    );
    expect(pickerRowOf(allDay, "meera")).toMatchObject({
      lines: ["Shoot all day · booked by you"],
      chips: ["clashes"],
    });
    expect(allDay.busy.map((row) => row.memberId)).toEqual(["meera"]);
    // The new event has no time: it is busy all day, so any booking that day clashes.
    const dateOnly = event(everyone({ asha: { eventBlocks: [block("09:00", "10:00")] } }), {
      when: { kind: "event", date: DAY, window: null },
    });
    expect(pickerRowOf(dateOnly, "asha")).toMatchObject({
      lines: ["Shoot 9 – 10 am · booked by Sana"],
      chips: ["clashes"],
    });
    expect(dateOnly.free.some((row) => row.memberId === "asha")).toBe(false);
  });

  it("leave: a half day stays free, a full day is busy with On leave, a request is not free (owner's audit, 19 Dec)", () => {
    const list = event(
      everyone({
        arjun: { leave: "half_day" },
        asha: { leave: "leave" },
        kiran: { leave: "requested" },
        meera: { leave: "comp_leave" },
      }),
    );
    expect(list.free.map((row) => row.memberId)).toEqual(["arjun", "zed"]);
    expect(list.busy.map((row) => row.memberId)).toEqual(["asha", "kiran", "meera"]);
    expect(pickerRowOf(list, "arjun")).toMatchObject({
      lines: ["Half day that day"],
      chips: [],
      short: "Half day",
    });
    expect(pickerRowOf(list, "kiran")).toMatchObject({
      lines: ["Leave requested that day"],
      chips: ["leave_requested"],
      short: "Leave requested",
    });
    // No reason and no type: comp leave reads as leave.
    for (const id of ["asha", "meera"]) {
      expect(pickerRowOf(list, id)).toEqual({
        memberId: id,
        name: PEOPLE.find((person) => person.id === id)?.name,
        shown: id === "asha" ? "Asha" : "Meera",
        lines: ["On leave that day"],
        chips: ["on_leave"],
        short: "On leave",
      });
    }
    // On leave and booked: both chips, the booking said.
    const both = event(
      everyone({ asha: { leave: "leave", eventBlocks: [block("15:30", "16:00")] } }),
    );
    expect(pickerRowOf(both, "asha")).toMatchObject({
      lines: ["Shoot 3:30 – 4 pm · booked by Sana"],
      chips: ["clashes", "on_leave"],
      short: "Clashes · On leave",
    });
    // A half day with an earlier booking keeps both facts.
    const half = event(
      everyone({ arjun: { leave: "half_day", eventBlocks: [block("10:00", "11:00")] } }),
    );
    expect(pickerRowOf(half, "arjun")?.lines).toEqual([
      "Half day · Shoot 10 – 11 am · booked by Sana",
    ]);
  });

  it("a freelancer and the Owner never read as on leave: their answer has none", () => {
    // `member_availability()` answers null leave for both; a clash is still a clash.
    const list = event(
      everyone({
        zed: { eventBlocks: [block("15:00", "16:00")] },
        [OWNER]: { eventBlocks: [block("16:00", "18:00", { bookedById: OWNER })] },
      }),
    );
    expect(pickerRowOf(list, "zed")).toMatchObject({ chips: ["clashes"] });
    expect(pickerRowOf(list, OWNER)).toMatchObject({
      lines: ["Shoot 4 – 6 pm · booked by Owner"],
      chips: ["clashes"],
    });
    const free = event(everyone());
    expect(pickerRowOf(free, "zed")).toMatchObject({ lines: [], chips: [], short: "Free" });
  });

  it("editing: the task's own booking is no clash against itself", () => {
    const own = block("15:00", "17:00", { bookedById: VIEWER });
    const current = {
      memberIds: ["asha"],
      dueDate: DAY,
      eventDate: DAY,
      eventWindow: WINDOW,
      open: true,
    };
    const rows = everyone({
      asha: { eventBlocks: [own] },
      // Kiran has the same hours on another task and was not on this one: a real clash.
      kiran: { eventBlocks: [own] },
    });
    const list = event(rows, { current });
    expect(pickerRowOf(list, "asha")).toMatchObject({ lines: [], chips: [], short: "Free" });
    expect(pickerRowOf(list, "kiran")).toMatchObject({ chips: ["clashes"] });
    // The event moved to hours that overlap its old ones: its own block is still not a clash.
    const moved = event(rows, {
      current,
      when: { kind: "event", date: DAY, window: eventWindow(at("16:00"), at("18:00")) },
    });
    expect(pickerRowOf(moved, "asha")).toMatchObject({ lines: [], chips: [], short: "Free" });
    // Its own date-only booking, and a second booking of theirs that does clash.
    const dated = event(
      everyone({ asha: { eventBlocks: [block(null, null), block("15:30", "16:00")] } }),
      { current: { ...current, eventWindow: null } },
    );
    expect(pickerRowOf(dated, "asha")).toMatchObject({
      lines: ["Shoot 3:30 – 4 pm · booked by Sana"],
      chips: ["clashes"],
    });
    // A completed or cancelled task holds no booking of its own.
    const closed = event(rows, { current: { ...current, open: false } });
    expect(pickerRowOf(closed, "asha")).toMatchObject({ chips: ["clashes"] });
  });

  it("never says a title, a client or a place: a booking is its type, time and booker", () => {
    expect(bookingLine(block("14:00", "16:00"), VIEWER, OWNER)).toBe(
      "Shoot 2 – 4 pm · booked by Sana Khan",
    );
    expect(bookingLine(block(null, null, { bookedById: VIEWER }), VIEWER, OWNER)).toBe(
      "Shoot all day · booked by you",
    );
    // An unknown type or booker says less, never something made up.
    expect(
      bookingLine(
        { startAt: at("14:00"), endAt: at("16:00"), typeName: null, bookedById: null },
        VIEWER,
        OWNER,
      ),
    ).toBe("Event 2 – 4 pm");
  });
});

describe("Who's on it? for a deadline only (v6.0): one list, no groups, a status beside each name", () => {
  const deadline = (rows: AvailabilityDay[], extra: Partial<PickerInput> = {}) =>
    pickerList({
      people: PEOPLE,
      when: { kind: "deadline", date: DAY },
      availability: rows,
      viewerId: VIEWER,
      ownerId: OWNER,
      ...extra,
    });

  it("each person with that day's lines and a status: Busy only from bookings, never from tasks due (owner's audit, 19 Dec)", () => {
    const list = deadline(
      everyone({
        arjun: { openTasksDue: 4 },
        asha: { eventBlocks: [block("14:00", "16:00")], leave: "half_day", openTasksDue: 1 },
        kiran: { leave: "leave" },
        meera: { leave: "requested" },
      }),
    );
    expect(list.kind).toBe("day");
    expect(pickerCount(list)).toBe(PEOPLE.length);
    expect(pickerRowOf(list, "arjun")).toEqual({
      memberId: "arjun",
      name: "Arjun Mehta",
      shown: "Arjun",
      lines: ["4 tasks already due"],
      // Tasks due at 6 pm are no booking: still Free.
      chips: ["free"],
      short: "Free",
    });
    expect(pickerRowOf(list, "asha")?.lines).toEqual([
      "Shoot 2 – 4 pm · booked by Sana",
      "Half day that day",
      "1 task already due",
    ]);
    expect(pickerRowOf(list, "kiran")?.lines).toEqual(["On leave that day"]);
    expect(pickerRowOf(list, "meera")?.lines).toEqual(["Leave requested that day"]);
    // Nothing that day: the "Free" chip says it, once (owner, 22 Dec 2026).
    expect(pickerRowOf(list, "zed")?.lines).toEqual([]);
    // The status beside each name: a booking is Busy (it wins over a half day); leave, a request.
    const chips = (id: string) => pickerRowOf(list, id)?.chips;
    expect(chips("asha")).toEqual(["busy"]);
    expect(chips("kiran")).toEqual(["on_leave"]);
    expect(chips("meera")).toEqual(["leave_requested"]);
    expect(chips("zed")).toEqual(["free"]);
    expect(chips(OWNER)).toEqual([]);
    const halfOnly = deadline(everyone({ asha: { leave: "half_day" } }));
    expect(pickerRowOf(halfOnly, "asha")).toMatchObject({ chips: ["half_day"], short: "Half day" });
    // The Owner's day is never claimed empty (their leave is not in the answer), never Free.
    expect(pickerRowOf(list, OWNER)?.lines).toEqual([]);
    const busyOwner = deadline(everyone({ [OWNER]: { openTasksDue: 2 } }));
    expect(pickerRowOf(busyOwner, OWNER)).toMatchObject({
      lines: ["2 tasks already due"],
      chips: [],
      short: "",
    });
    // Never a Clashes chip: a deadline clashes with nothing.
    const rows = list.kind === "day" ? list.rows : [];
    expect(rows.some((row) => row.chips.includes("clashes"))).toBe(false);
  });

  it("editing: the task itself is not in the person's count, nor its own booking in their day", () => {
    const current = {
      memberIds: ["asha"],
      dueDate: DAY,
      eventDate: DAY,
      eventWindow: WINDOW,
      open: true,
    };
    const rows = everyone({
      asha: { openTasksDue: 1, eventBlocks: [block("15:00", "17:00")] },
      kiran: { openTasksDue: 1 },
    });
    const list = deadline(rows, { current });
    expect(pickerRowOf(list, "asha")).toMatchObject({ lines: [], chips: ["free"] });
    expect(pickerRowOf(list, "kiran")?.lines).toEqual(["1 task already due"]);
    // The deadline moved to another day: that day's count is all other tasks.
    const other = deadline(rows, {
      current: { ...current, dueDate: "2026-11-20", eventDate: null },
    });
    expect(pickerRowOf(other, "asha")?.lines).toEqual([
      "Shoot 3 – 5 pm · booked by Sana",
      "1 task already due",
    ]);
  });
});

describe("Who's on it? before its day is known, and Find a person", () => {
  it("lists everyone with no line while there is no day, no answer yet, or the read failed", () => {
    for (const input of [
      { when: null, availability: everyone() },
      { when: { kind: "event" as const, date: DAY, window: WINDOW }, availability: null },
    ]) {
      const list = pickerList({ people: PEOPLE, viewerId: VIEWER, ownerId: OWNER, ...input });
      expect(list.kind).toBe("day");
      expect(pickerCount(list)).toBe(PEOPLE.length);
      expect(pickerRowOf(list, "asha")).toEqual({
        memberId: "asha",
        name: "Asha Rao",
        shown: "Asha",
        lines: [],
        chips: [],
        short: "",
      });
    }
    // A person the answer does not hold is offered, and "Free then" over them claims nothing.
    const partial = event([day("asha")]);
    expect(pickerRowOf(partial, "kiran")).toMatchObject({
      lines: ["Their day could not be checked"],
      short: "",
    });
    expect(partial.free).toHaveLength(PEOPLE.length - 1);
    // Another day's rows say nothing about this one.
    const stale = event(everyone().map((row) => ({ ...row, day: "2026-11-15", leave: "leave" })));
    expect(stale.busy).toEqual([]);
  });

  it("first names, the last initial only when two share one; the search still finds the full name", () => {
    const people = [
      { id: "rk", name: "Ravi Kumar" },
      { id: "rs", name: "Ravi Subramaniam" },
      { id: "sana", name: "Sana Khan" },
    ];
    const list = pickerList({
      people,
      when: { kind: "event", date: DAY, window: WINDOW },
      availability: people.map(({ id }) =>
        day(id, {
          eventBlocks:
            id === "sana"
              ? [block("15:00", "16:00", { bookedById: "rs", bookedByName: "Ravi Subramaniam" })]
              : [],
        }),
      ),
      viewerId: VIEWER,
      ownerId: OWNER,
    });
    const shown = (id: string) => pickerRowOf(list, id)?.shown;
    expect([shown("rk"), shown("rs"), shown("sana")]).toEqual(["Ravi K", "Ravi S", "Sana"]);
    expect(pickerRowOf(list, "sana")?.lines).toEqual(["Shoot 3 – 4 pm · booked by Ravi S"]);
    expect(pickerCount(searchPicker(list, "subramaniam"))).toBe(1);
  });

  it("search: by any part of the name, whatever its case, accents or spacing, in both groups", () => {
    const list = event(everyone({ asha: { leave: "leave" } }));
    const found = searchPicker(list, "  RAO ");
    expect(found).toMatchObject({
      kind: "event",
      free: [],
      busy: [{ memberId: "asha" }],
      owner: [],
    });
    expect(pickerCount(searchPicker(list, "a"))).toBe(5);
    expect(pickerCount(searchPicker(list, "nobody here"))).toBe(0);
    expect(searchPicker(list, "   ")).toBe(list);
    const accented = pickerList({
      people: [{ id: "j", name: "José  Núñez" }],
      when: null,
      availability: null,
      viewerId: VIEWER,
      ownerId: OWNER,
    });
    expect(pickerCount(searchPicker(accented, "jose nunez"))).toBe(1);
  });
});

describe("Who's on it? in words", () => {
  it("the line under the title: type · day · time, in the app's one time format", () => {
    expect(
      pickerSubtitle({
        typeName: "Shoot",
        event: true,
        when: { kind: "event", date: DAY, window: WINDOW },
        dueAt: null,
      }),
    ).toBe("Shoot · Sat 14 Nov · 3 – 5 pm");
    expect(
      pickerSubtitle({
        typeName: "Shoot / Site Visit",
        event: true,
        when: { kind: "event", date: DAY, window: null },
        dueAt: null,
      }),
    ).toBe("Shoot / Site Visit · Sat 14 Nov · all day");
    expect(
      pickerSubtitle({
        typeName: "Normal",
        event: false,
        when: { kind: "deadline", date: DAY },
        dueAt: at("18:00"),
      }),
    ).toBe("Normal · due Sat 14 Nov, 6 pm");
    expect(pickerSubtitle({ typeName: "Shoot", event: true, when: null, dueAt: null })).toBe(
      "Shoot · pick the day to see who is free",
    );
    expect(pickerSubtitle({ typeName: "Normal", event: false, when: null, dueAt: null })).toBe(
      "Normal · pick the deadline to see their day",
    );
  });

  it("who is chosen: the sheet's foot and the dialog's footer", () => {
    expect(chosenLine([])).toBe("Nobody chosen yet");
    expect(chosenLine(["Kiran Das"])).toBe("1 chosen · Kiran Das");
    expect(chosenLine(["Kiran Das", "Asha Rao"])).toBe("2 chosen · Kiran Das, Asha Rao");
    expect(chosenOwnerLine(0, null)).toBe("Nobody chosen yet");
    expect(chosenOwnerLine(1, "Kiran Das")).toBe("1 chosen · Kiran Das (primary owner)");
    expect(chosenOwnerLine(3, "Asha Rao")).toBe("3 chosen · Asha Rao (primary owner)");
  });
});

describe("Freelancers (owner, 20 Dec 2026: never part of availability)", () => {
  const people = [...PEOPLE.slice(0, 5), { id: "zed", name: "Zed Freelance", freelance: true }];
  const busyZed = { zed: { eventBlocks: [block("15:00", "16:00")] } };
  const rows = PEOPLE.map((person) => day(person.id, busyZed[person.id as "zed"]));

  it("an event: their own last group, names only, never under Free or Busy, even when booked", () => {
    const list = event(rows, { people });
    expect([...list.free, ...list.busy, ...list.owner].map((row) => row.memberId)).not.toContain(
      "zed",
    );
    expect(list.freelancers).toEqual([
      { memberId: "zed", name: "Zed Freelance", shown: "Zed", lines: [], chips: [], short: "" },
    ]);
  });

  it("a deadline, and no day yet: the same last group, no status; found, counted and searched", () => {
    const deadline = pickerList({
      people,
      when: { kind: "deadline", date: DAY },
      availability: rows,
      viewerId: VIEWER,
      ownerId: OWNER,
    });
    expect(deadline.kind === "day" && deadline.rows.map((row) => row.memberId)).not.toContain(
      "zed",
    );
    expect(deadline.freelancers.map((row) => row.chips)).toEqual([[]]);
    expect(pickerRowOf(deadline, "zed")?.short).toBe("");
    expect(pickerCount(deadline)).toBe(6);
    expect(searchPicker(deadline, "zed").freelancers.map((row) => row.memberId)).toEqual(["zed"]);
    const none = pickerList({
      people,
      when: null,
      availability: null,
      viewerId: VIEWER,
      ownerId: OWNER,
    });
    expect(none.freelancers.map((row) => row.memberId)).toEqual(["zed"]);
  });
});
