import { describe, expect, it } from "vitest";

import { istInstant } from "@/core/time";

import type { AvailabilitySource, EventItem, EventSource } from "../domain/calendar";
import { bookedLines, buildCrew, crewNames, crewOn, dayLines, wholeTime } from "../domain/crew";

/**
 * The calm Calendar (owner, 22 Dec 2026): a day is lines of when, what and who, first names, each
 * booking said once; and who booked whom, with the time, is on every view of a day.
 */
const DAY = "2026-11-14";
const people = [
  { id: "n", name: "Nikhil Rao" },
  { id: "k", name: "Ravi Kumar" },
  { id: "s", name: "Ravi Shetty" },
  { id: "m", name: "Meera Nair" },
];

const event = (id: string, over: Partial<EventItem> = {}): EventItem => ({
  kind: "event",
  id,
  title: `Event ${id}`,
  date: DAY,
  startAt: istInstant(DAY, "11:00"),
  endAt: istInstant(DAY, "13:00"),
  location: null,
  clientName: null,
  typeName: "Shoot",
  color: "#f5a524",
  rank: 0,
  completed: false,
  people: ["Ravi Kumar"],
  ...over,
});

const read = (over: Partial<EventSource> = {}): EventSource => ({
  id: "read",
  title: "Range shoot",
  state: "todo",
  eventDate: DAY,
  eventStartAt: istInstant(DAY, "11:00"),
  eventEndAt: istInstant(DAY, "13:00"),
  location: null,
  clientId: null,
  taskTypeId: "shoot",
  primaryOwnerId: "k",
  createdById: "n",
  assigneeIds: ["k"],
  ...over,
});

const block = (start: string | null, end: string | null, name: string, by = "x") => ({
  startAt: start ? istInstant(DAY, start) : null,
  endAt: end ? istInstant(DAY, end) : null,
  typeId: "shoot",
  typeName: "Shoot",
  bookedById: by,
  bookedByName: name,
});

/** Nikhil, an Admin: the bookings they read are events of theirs, the rest only bookings. */
function admins(availability: AvailabilitySource[], events: EventSource[] = []) {
  const crew = buildCrew({
    scope: "admin",
    viewerId: "n",
    owner: { id: "o", name: "Prakash Menon" },
    people,
    types: [{ id: "shoot", name: "Shoot", color: "#f5a524" }],
    nameOf: () => null,
    fallbackColor: "#2563eb",
    events,
    leave: [],
    availability,
  });
  if (!crew) throw new Error("an Admin has a Crew");
  return { crew, nameOf: crewNames(crew), day: crewOn(crew, DAY) };
}

describe("a time with little room", () => {
  it("breaks at its dash, never before am or pm", () => {
    expect(wholeTime("10:30 am – 12:30 pm")).toBe("10:30\u00a0am – 12:30\u00a0pm");
    expect(wholeTime("2 – 4 pm")).toBe("2 – 4\u00a0pm");
    expect(wholeTime("All day")).toBe("All day");
  });
});

describe("a day's lines", () => {
  const { nameOf } = admins([]);

  it("go in time order, all day first, each with when, what and who, by first name", () => {
    const lines = dayLines(
      {
        events: [
          event("late", { startAt: istInstant(DAY, "15:00"), endAt: istInstant(DAY, "17:00") }),
          event("early", { people: ["Ravi Kumar", "Meera Nair"] }),
          event("all", { startAt: null, endAt: null, people: ["Nikhil Rao"] }),
        ],
      },
      null,
      { every: false, nameOf },
    );
    expect(lines.map((line) => [line.when, line.what, line.who])).toEqual([
      ["All day", "Event all", "You"],
      ["11 am – 1 pm", "Event early", "Ravi K, Meera"],
      ["3 – 5 pm", "Event late", "Ravi K"],
    ]);
  });

  it("hold the client and the place for the quiet line under the title", () => {
    const lines = dayLines(
      {
        events: [
          event("both", { clientName: "Riverside Cafe", location: "Temple Road" }),
          event("place", { location: "Temple Road" }),
          event("neither"),
        ],
      },
      null,
      { every: false, nameOf },
    );
    expect(lines.map((line) => line.place)).toEqual([
      "Riverside Cafe · Temple Road",
      "Temple Road",
      "",
    ]);
  });

  it("an Admin's Week says a booking they may not read once: when, who and by whom, never its type", () => {
    const { day, nameOf: names } = admins([
      {
        memberId: "s",
        day: DAY,
        leave: null,
        blocks: [block("14:00", "16:00", "Vikram Deshpande")],
      },
      {
        memberId: "m",
        day: DAY,
        leave: null,
        blocks: [block("14:00", "16:00", "Vikram Deshpande")],
      },
      {
        memberId: "k",
        day: DAY,
        leave: null,
        blocks: [block("09:00", "10:00", "Prakash Menon", "o")],
      },
    ]);
    const lines = dayLines({ events: [event("mine")] }, day, {
      every: true,
      nameOf: names,
    });
    expect(lines.map((line) => [line.when, line.what, line.who, line.event !== null])).toEqual([
      ["9 – 10 am", "booked by Owner", "Ravi K", false],
      ["11 am – 1 pm", "Event mine", "Ravi K", true],
      ["2 – 4 pm", "booked by Vikram", "Meera, Ravi S", false],
    ]);
    expect(JSON.stringify(lines.filter((line) => !line.event))).not.toContain("Shoot");
    // The Day has a list of bookings beside it, so its own lines leave these out.
    expect(
      dayLines({ events: [event("mine")] }, day, { every: false, nameOf: names }),
    ).toHaveLength(1);
  });

  it("a booking of an event they read is the event's own line, never a second one", () => {
    const { day, nameOf: names } = admins(
      [
        {
          memberId: "k",
          day: DAY,
          leave: null,
          blocks: [block("11:00", "13:00", "Nikhil Rao", "n")],
        },
      ],
      [read()],
    );
    expect(day.busy.map((row) => row.taskId)).toEqual(["read"]);
    const lines = dayLines({ events: [event("read")] }, day, {
      every: true,
      nameOf: names,
    });
    expect(lines.map((line) => line.key)).toEqual(["read"]);
  });

  it("someone else's booking of the same person at the same hour is still said (22 Dec 2026)", () => {
    // Ravi, 11 am – 1 pm, booked by Nikhil (who reads it). Each other booking differs in one thing.
    const mine = block("11:00", "13:00", "Nikhil Rao", "n");
    const said = (other: ReturnType<typeof block>, events: EventSource[] = [read()]) => {
      const { day, nameOf: names } = admins(
        [{ memberId: "k", day: DAY, leave: null, blocks: [mine, other] }],
        events,
      );
      // The events they read have lines of their own; what is left is said quietly.
      return dayLines({ events: events.map((mineToo) => event(mineToo.id)) }, day, {
        every: true,
        nameOf: names,
      }).flatMap((line) => (line.event ? [] : [`${line.when} ${line.what}`]));
    };
    expect(said(block("11:00", "15:00", "Vikram Deshpande"))).toEqual([
      "11 am – 3 pm booked by Vikram",
    ]);
    expect(said(block("11:00", "13:00", "Vikram Deshpande"))).toEqual([
      "11 am – 1 pm booked by Vikram",
    ]);
    expect(said({ ...mine, typeId: "meet", typeName: "Meeting" })).toEqual([
      "11 am – 1 pm booked by you",
    ]);
    // Two alike of which they read one: the other is still a booking.
    expect(said(mine)).toEqual(["11 am – 1 pm booked by you"]);
    expect(said(mine, [read(), read({ id: "read-2" })])).toEqual([]);
    // A completed event books nobody, so it stands for no booking.
    expect(said(mine, [read(), read({ id: "read-2", state: "completed" })])).toEqual([
      "11 am – 1 pm booked by you",
    ]);
  });

  it("an event with no end, or on the day alone, is still the booking it made", () => {
    const { day } = admins(
      [
        {
          memberId: "k",
          day: DAY,
          leave: null,
          // The database ends a booking with no end an hour on; one with no time is busy all day.
          blocks: [
            block(null, null, "Nikhil Rao", "n"),
            block("11:00", "12:00", "Nikhil Rao", "n"),
          ],
        },
      ],
      [read({ eventEndAt: null }), read({ id: "day", eventStartAt: null, eventEndAt: null })],
    );
    expect(day.busy.map((row) => row.taskId)).toEqual(["day", "read"]);
  });

  it("whatever a filter leaves out of the events, everyone booked is still said (owner, 23 Dec 2026)", () => {
    const { day, nameOf: names } = admins(
      [
        {
          memberId: "k",
          day: DAY,
          leave: null,
          blocks: [block("11:00", "13:00", "Nikhil Rao", "n")],
        },
        {
          memberId: "m",
          day: DAY,
          leave: null,
          blocks: [block("11:00", "13:00", "Nikhil Rao", "n")],
        },
        { memberId: "s", day: DAY, leave: null, blocks: [block("16:00", "17:00", "Asha Rao")] },
      ],
      [read({ assigneeIds: ["k", "m"] })],
    );
    const said = (events: EventItem[]) =>
      dayLines({ events }, day, { every: true, nameOf: names }).map((line) => [
        line.when,
        line.what,
        line.who,
      ]);
    const others = ["4 – 5 pm", "booked by Asha", "Ravi S"];
    // On the page: its own line. Filtered away, or of a type kept off the calendar: one quiet line with
    // both its people, so neither looks free.
    expect(
      said([event("read", { title: "Range shoot", people: ["Ravi Kumar", "Meera Nair"] })]),
    ).toEqual([["11 am – 1 pm", "Range shoot", "Ravi K, Meera"], others]);
    expect(said([])).toEqual([["11 am – 1 pm", "booked by you", "Meera, Ravi K"], others]);
  });

  it("the Owner's say it too, by the whole time, and never of an event that is over", () => {
    const crew = buildCrew({
      scope: "owner",
      viewerId: "o",
      owner: { id: "o", name: "Prakash Menon" },
      people,
      types: [{ id: "shoot", name: "Shoot", color: "#f5a524" }],
      nameOf: (id) => people.find((person) => person.id === id)?.name ?? null,
      fallbackColor: "#2563eb",
      events: [
        read(),
        read({ id: "other", assigneeIds: ["s"], createdById: "o" }),
        read({ id: "done", assigneeIds: ["m"], state: "completed" }),
      ],
      leave: [],
      availability: null,
    })!;
    // A filter shows the first alone.
    const lines = dayLines({ events: [event("read")] }, crewOn(crew, DAY), {
      every: true,
      nameOf: crewNames(crew),
    });
    expect(lines.map((line) => [line.when, line.what, line.who])).toEqual([
      ["11 am – 1 pm", "Event read", "Ravi K"],
      ["11 am – 1 pm", "booked by you", "Ravi S"],
    ]);
  });
});

describe("who booked whom", () => {
  it("a line a booking, in time order; someone booked twice has two", () => {
    const { day, nameOf } = admins([
      {
        memberId: "m",
        day: DAY,
        leave: null,
        blocks: [
          block("15:00", "17:00", "Nikhil Rao", "n"),
          block("11:00", "13:00", "Vikram Deshpande"),
        ],
      },
      { memberId: "n", day: DAY, leave: null, blocks: [block(null, null, "Prakash Menon", "o")] },
    ]);
    expect(bookedLines(day, nameOf).map((line) => [line.who, line.when, line.by])).toEqual([
      ["You", "All day", "Owner"],
      ["Meera", "11 am – 1 pm", "Vikram"],
      ["Meera", "3 – 5 pm", "you"],
    ]);
  });

  it("nothing is claimed of a booking whose booker is unknown", () => {
    const { day, nameOf } = admins([
      {
        memberId: "m",
        day: DAY,
        leave: null,
        blocks: [{ startAt: null, endAt: null, typeId: "shoot", typeName: "Shoot" }],
      },
    ]);
    expect(bookedLines(day, nameOf)[0]?.by).toBe("");
    expect(dayLines({ events: [] }, day, { every: true, nameOf })[0]?.what).toBe("booked");
  });
});

describe("the names", () => {
  it("first names, the last initial only on a clash, the reader as You, a freelancer still marked", () => {
    const { crew } = admins([]);
    const nameOf = crewNames(crew, [
      { events: [{ people: ["Imran Sheikh (freelancer)", "Meera Nair"] }] },
    ]);
    expect(
      ["Ravi Kumar", "Ravi Shetty", "Meera Nair", "Nikhil Rao", "Imran Sheikh (freelancer)"].map(
        nameOf,
      ),
    ).toEqual(["Ravi K", "Ravi S", "Meera", "You", "Imran (freelancer)"]);
  });
});
