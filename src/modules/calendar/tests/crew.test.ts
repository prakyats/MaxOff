import { describe, expect, it } from "vitest";

import { istInstant } from "@/core/time";

import type { AvailabilitySource, EventSource, LeaveSource } from "../domain/calendar";
import {
  buildCrew,
  crewOn,
  everyoneAvailable,
  hasCrew,
  shortDayName,
  weekEvents,
} from "../domain/crew";

const DAY = "2026-11-14";
const NEXT = "2026-11-15";
const OWNER = { id: "o", name: "Owner One" };
const people = [
  { id: "n", name: "Nikhil Rao" },
  { id: "a", name: "Asha" },
  { id: "k", name: "Kiran" },
  { id: "m", name: "Meera" },
  { id: "r", name: "Arjun" },
];
const types = [
  { id: "shoot", name: "Shoot", color: "#f5a524" },
  { id: "meet", name: "Meeting", color: "#b48cff" },
];
const names: Record<string, string> = { o: "Owner One", n: "Nikhil Rao", a: "Asha" };

function admin(availability: AvailabilitySource[], viewerId = "n") {
  const crew = buildCrew({
    scope: "admin",
    viewerId,
    owner: OWNER,
    people,
    types,
    nameOf: () => null,
    fallbackColor: "#2563eb",
    events: [],
    leave: [],
    availability,
  });
  if (!crew) throw new Error("an Admin has a Crew");
  return crew;
}

function event(over: Partial<EventSource>): EventSource {
  return {
    id: "e",
    title: "Secret title",
    state: "todo",
    eventDate: DAY,
    eventStartAt: istInstant(DAY, "14:00"),
    eventEndAt: istInstant(DAY, "16:00"),
    location: "Secret place",
    clientId: "secret-client",
    taskTypeId: "shoot",
    primaryOwnerId: "a",
    createdById: "n",
    assigneeIds: ["a"],
    ...over,
  };
}

const block = (start: string | null, end: string | null, by: string, type = "shoot") => ({
  startAt: start ? istInstant(DAY, start) : null,
  endAt: end ? istInstant(DAY, end) : null,
  typeId: type,
  typeName: type === "shoot" ? "Shoot" : "Meeting",
  bookedById: by,
  bookedByName: names[by] ?? null,
});

describe("the Crew on a day (v6.0)", () => {
  it("an Admin: Busy with the type, the time and who booked it; On leave; Free", () => {
    const crew = crewOn(
      admin([
        { memberId: "a", day: DAY, leave: null, blocks: [block("14:00", "16:00", "n")] },
        { memberId: "m", day: DAY, leave: null, blocks: [block(null, null, "o")] },
        { memberId: "r", day: DAY, leave: "half_day", blocks: [] },
        { memberId: "k", day: DAY, leave: "requested", blocks: [] },
      ]),
      DAY,
    );
    expect(crew.busy).toEqual([
      {
        memberId: "m",
        name: "Meera",
        when: "All day",
        startAt: null,
        allDay: true,
        typeName: "Shoot",
        color: "#f5a524",
        bookedBy: "booked by Owner",
      },
      {
        memberId: "a",
        name: "Asha",
        when: "2 – 4 pm",
        startAt: istInstant(DAY, "14:00"),
        allDay: false,
        typeName: "Shoot",
        color: "#f5a524",
        bookedBy: "booked by you",
      },
    ]);
    expect(crew.onLeave).toEqual([{ memberId: "r", name: "Arjun", kind: "half" }]);
    // A pending request is not leave, nor free; the viewer, with nothing on, is free.
    expect(crew.free.map((person) => person.name)).toEqual(["Nikhil Rao"]);
    expect(crew.requested.map((person) => person.name)).toEqual(["Kiran"]);
  });

  it("the viewer's own booking counts (the 'Everyone is available' bug, staging v2.0)", () => {
    const crew = crewOn(
      admin([{ memberId: "n", day: DAY, leave: null, blocks: [block("11:00", "13:00", "n")] }]),
      DAY,
    );
    expect(crew.busy.map((row) => [row.name, row.bookedBy])).toEqual([
      ["Nikhil Rao", "booked by you"],
    ]);
    expect(crew.free.map((person) => person.name)).not.toContain("Nikhil Rao");
    expect(everyoneAvailable(crew)).toBe(false);
  });

  it("the Owner is named only when busy: never Free, never on leave", () => {
    const quiet = crewOn(admin([{ memberId: "o", day: DAY, leave: "leave", blocks: [] }]), DAY);
    expect(quiet.free.map((person) => person.name)).not.toContain("Owner One");
    expect(quiet.onLeave).toEqual([]);
    expect(quiet.people).toBe(5);
    const busy = crewOn(
      admin([
        { memberId: "o", day: DAY, leave: null, blocks: [block("10:00", null, "o", "meet")] },
      ]),
      DAY,
    );
    expect(busy.busy).toEqual([
      {
        memberId: "o",
        name: "Owner One",
        when: "10 – 11 am",
        startAt: istInstant(DAY, "10:00"),
        allDay: false,
        typeName: "Meeting",
        color: "#b48cff",
        bookedBy: "booked by Owner",
      },
    ]);
  });

  it("someone on full leave who is also booked shows in both lists, never as Free", () => {
    const crew = crewOn(
      admin([
        { memberId: "a", day: DAY, leave: "comp_leave", blocks: [block("09:00", "10:00", "n")] },
      ]),
      DAY,
    );
    expect(crew.onLeave).toEqual([{ memberId: "a", name: "Asha", kind: "full" }]);
    expect(crew.busy).toHaveLength(1);
    expect(crew.free.map((person) => person.name)).not.toContain("Asha");
  });

  describe("who has since left the team (owner, 24 Dec 2026)", () => {
    const BEFORE = "2026-11-13";
    const span = (over: Partial<LeaveSource> = {}): LeaveSource => ({
      memberId: "t",
      type: "leave",
      startDate: BEFORE,
      endDate: NEXT,
      pending: false,
      ...over,
    });
    const source = (leave: LeaveSource[], scope: "owner" | "admin" = "owner") =>
      buildCrew({
        scope,
        viewerId: scope === "owner" ? "o" : "n",
        owner: OWNER,
        people,
        left: [{ id: "t", name: "Tara Pillai", leftOn: DAY }],
        types,
        nameOf: () => null,
        fallbackColor: "#2563eb",
        events: [],
        leave,
        availability: scope === "admin" ? [] : null,
      })!;

    it("the Owner's day names them on leave before they left, and nobody after", () => {
      const crew = source([span()]);
      const before = crewOn(crew, BEFORE);
      expect(before.onLeave).toEqual([{ memberId: "t", name: "Tara Pillai", kind: "full" }]);
      expect(everyoneAvailable(before)).toBe(false);
      for (const date of [DAY, NEXT]) {
        expect(crewOn(crew, date).onLeave).toEqual([]);
        expect(everyoneAvailable(crewOn(crew, date))).toBe(true);
      }
    });

    it("they are never free, never counted, and said as the Month says a request", () => {
      const asked = crewOn(source([span({ pending: true })]), BEFORE);
      expect(asked.requested).toEqual([{ memberId: "t", name: "Tara Pillai" }]);
      expect(asked.people).toBe(people.length);
      expect(asked.free.map((person) => person.name)).not.toContain("Tara Pillai");
      const quiet = source([]);
      expect(quiet.left).toBeUndefined();
      expect(crewOn(quiet, BEFORE).free).toHaveLength(people.length);
    });

    it("an Admin's day never names them", () => {
      const crew = source([span()], "admin");
      expect(crew.left).toBeUndefined();
      expect(crewOn(crew, BEFORE).onLeave).toEqual([]);
    });
  });

  it("two bookings of one person are two rows, in time order", () => {
    const crew = crewOn(
      admin([
        {
          memberId: "a",
          day: DAY,
          leave: null,
          blocks: [block("15:00", "16:00", "n"), block("09:00", "10:00", "o", "meet")],
        },
      ]),
      DAY,
    );
    expect(crew.busy.map((row) => `${row.typeName} ${row.when}`)).toEqual([
      "Meeting 9 – 10 am",
      "Shoot 3 – 4 pm",
    ]);
  });

  it("a person the viewer cannot see is left out", () => {
    const crew = crewOn(
      admin([
        { memberId: "gone", day: DAY, leave: "leave", blocks: [block("09:00", "10:00", "n")] },
      ]),
      DAY,
    );
    expect(crew.busy).toEqual([]);
    expect(crew.onLeave).toEqual([]);
  });

  it("everyone is available only when nobody is busy or on leave", () => {
    const crew = crewOn(admin([]), DAY);
    expect(everyoneAvailable(crew)).toBe(true);
    expect(crew.free).toHaveLength(5);
    expect(crew.people).toBe(5);
  });

  it("a leave request still waiting is no leave and not free: the day never says everyone is available (owner's audit, 19 Dec)", () => {
    const build = (scope: "owner" | "admin", viewerId: string, pendingFor: string) =>
      buildCrew({
        scope,
        viewerId,
        owner: OWNER,
        people,
        types,
        nameOf: () => null,
        fallbackColor: "#2563eb",
        events: [],
        // Only the requests the viewer reads reach `leave`: the Owner's every request, an Admin's own.
        leave: [
          { memberId: pendingFor, type: "leave", startDate: DAY, endDate: NEXT, pending: true },
        ],
        availability: scope === "admin" ? [] : null,
      });
    for (const [scope, viewerId, pendingFor] of [
      ["owner", "o", "k"],
      ["admin", "n", "n"],
    ] as const) {
      const source = build(scope, viewerId, pendingFor);
      if (!source) throw new Error("a Crew");
      const crew = crewOn(source, DAY);
      expect(crew.busy).toEqual([]);
      expect(crew.onLeave).toEqual([]);
      // Asked is not free: its own list, never Free, never On leave.
      expect(crew.requested.map((person) => person.memberId)).toEqual([pendingFor]);
      expect(crew.free).toHaveLength(4);
      expect(crew.free.some((person) => person.memberId === pendingFor)).toBe(false);
      expect(everyoneAvailable(crew), scope).toBe(false);
      // Both days of the request count; a day without one is everyone's again.
      expect(everyoneAvailable(crewOn(source, NEXT))).toBe(false);
      expect(everyoneAvailable(crewOn(source, "2026-11-16"))).toBe(true);
    }
  });

  it("someone away who has asked for more that day is on leave, with the request said beside it (22 Dec)", () => {
    const half = (part: "morning" | "afternoon", pending: boolean) => ({
      memberId: "r",
      type: "half_day" as const,
      startDate: DAY,
      endDate: DAY,
      pending,
      half: part,
    });
    const of = (leave: LeaveSource[]) =>
      crewOn(
        buildCrew({
          scope: "owner",
          viewerId: "o",
          owner: OWNER,
          people,
          types,
          nameOf: () => null,
          fallbackColor: "#2563eb",
          events: [],
          leave,
          availability: null,
        })!,
        DAY,
      );
    const crew = of([half("morning", false), half("afternoon", true)]);
    expect(crew.onLeave).toEqual([{ memberId: "r", name: "Arjun", kind: "half", waiting: true }]);
    // Said once: beside their leave, not in the requests too, and never free.
    expect(crew.requested).toEqual([]);
    expect(crew.free.map((person) => person.name)).not.toContain("Arjun");
    // Once it is decided there is nothing more to say.
    expect(of([half("morning", false)]).onLeave).toEqual([
      { memberId: "r", name: "Arjun", kind: "half" },
    ]);
  });

  it("the Owner's Crew is built from the events and leave the Owner reads, with no title in it", () => {
    const source = buildCrew({
      scope: "owner",
      viewerId: "o",
      owner: OWNER,
      people,
      types,
      nameOf: (id) => names[id] ?? null,
      fallbackColor: "#2563eb",
      events: [
        event({}),
        event({
          id: "f",
          eventStartAt: null,
          eventEndAt: null,
          assigneeIds: ["m", "o"],
          createdById: "o",
        }),
        event({ id: "g", state: "completed", assigneeIds: ["k"] }),
        event({ id: "h", state: "cancelled", assigneeIds: ["k"] }),
      ],
      leave: [
        { memberId: "r", type: "leave", startDate: DAY, endDate: NEXT, pending: false },
        { memberId: "k", type: "leave", startDate: DAY, endDate: DAY, pending: true },
      ],
      availability: null,
    });
    if (!source) throw new Error("the Owner has a Crew");
    const crew = crewOn(source, DAY);
    expect(crew.busy.map((row) => [row.name, row.typeName, row.when, row.bookedBy])).toEqual([
      ["Meera", "Shoot", "All day", "booked by you"],
      ["Owner One", "Shoot", "All day", "booked by you"],
      ["Asha", "Shoot", "2 – 4 pm", "booked by Nikhil Rao"],
    ]);
    expect(crew.onLeave).toEqual([{ memberId: "r", name: "Arjun", kind: "full" }]);
    // Kiran's request is still waiting: not leave, not free.
    expect(crew.free.map((person) => person.name)).toEqual(["Nikhil Rao"]);
    expect(crew.requested.map((person) => person.name)).toEqual(["Kiran"]);
    expect(JSON.stringify(source)).not.toMatch(/secret/i);
    // The leave runs into the next day; nothing else is on it.
    expect(crewOn(source, NEXT).onLeave).toHaveLength(1);
    expect(crewOn(source, NEXT).busy).toEqual([]);
  });

  it("the Owner reads the leave's type; an Admin only the fact (comp leave is a day of leave)", () => {
    const owner = buildCrew({
      scope: "owner",
      viewerId: "o",
      owner: OWNER,
      // A freelancer is named as one (ported from "Who's free", decision 25 D).
      people: [...people, { id: "z", name: "Zoya (freelancer)" }],
      types,
      nameOf: (id) => names[id] ?? null,
      fallbackColor: "#2563eb",
      events: [event({ assigneeIds: ["k", "z"], createdById: "o" })],
      leave: [
        { memberId: "a", type: "comp_leave", startDate: DAY, endDate: DAY, pending: false },
        { memberId: "m", type: "half_day", startDate: DAY, endDate: DAY, pending: false },
        // A whole day wins over a half day of the same person, whichever is read first.
        { memberId: "r", type: "half_day", startDate: DAY, endDate: DAY, pending: false },
        { memberId: "r", type: "leave", startDate: DAY, endDate: DAY, pending: false },
        // The Owner is never on leave here.
        { memberId: "o", type: "leave", startDate: DAY, endDate: DAY, pending: false },
      ],
      availability: null,
    });
    if (!owner) throw new Error("the Owner has a Crew");
    const crew = crewOn(owner, DAY);
    expect(crew.onLeave.map(({ name, kind }) => [name, kind])).toEqual([
      ["Arjun", "full"],
      ["Asha", "comp"],
      ["Meera", "half"],
    ]);
    expect(crew.busy.map((row) => `${row.name} · ${row.bookedBy}`)).toEqual([
      "Kiran · booked by you",
      "Zoya (freelancer) · booked by you",
    ]);
    expect(crew.free.map((person) => person.name)).toEqual(["Nikhil Rao"]);

    const seen = crewOn(
      admin([
        { memberId: "a", day: DAY, leave: "comp_leave", blocks: [] },
        { memberId: "m", day: DAY, leave: "half_day", blocks: [] },
        // Another day's leave is another day's.
        { memberId: "k", day: NEXT, leave: "leave", blocks: [] },
      ]),
      DAY,
    );
    expect(seen.onLeave.map(({ name, kind }) => [name, kind])).toEqual([
      ["Asha", "full"],
      ["Meera", "half"],
    ]);
    expect(JSON.stringify(seen)).not.toMatch(/comp/i);
  });

  it("Crew have no Crew list", () => {
    expect(
      buildCrew({
        scope: "staff",
        viewerId: "k",
        owner: OWNER,
        people,
        types,
        nameOf: () => null,
        fallbackColor: "#2563eb",
        events: [event({})],
        leave: [],
        availability: null,
      }),
    ).toBeNull();
  });

  it("an unknown type reads 'Event' in the default colour", () => {
    const crew = crewOn(
      admin([
        {
          memberId: "a",
          day: DAY,
          leave: null,
          blocks: [{ startAt: null, endAt: null, typeId: "x", typeName: null }],
        },
      ]),
      DAY,
    );
    expect(crew.busy[0]).toMatchObject({ typeName: "Event", color: "#2563eb", bookedBy: "" });
  });
});

describe("the words", () => {
  it("whether the day has anyone to say anything about", () => {
    const day = (free: string[], total: number) => ({
      busy: [],
      onLeave: [],
      requested: [],
      free: free.map((name) => ({ memberId: name, name })),
      people: total,
    });
    // With nobody to name (an organisation of the Owner alone), the day has no Crew section.
    expect(hasCrew(day([], 0))).toBe(false);
    expect(hasCrew(day(["a"], 1))).toBe(true);
  });

  it("a day's short name, and what a Week row says besides its lines", () => {
    expect(shortDayName(DAY)).toBe("Sat 14");
    expect(weekEvents({ holiday: null, weeklyOff: false, due: ["Edit the reel"] })).toEqual({
      due: "Edit the reel",
      off: null,
    });
    expect(weekEvents({ holiday: null, weeklyOff: true, due: [] })).toEqual({
      due: "",
      off: "Weekly off",
    });
    // A holiday on a weekly off is named as the holiday. What is due is named, never only counted
    // (owner's audit, 19 Dec 2026).
    expect(
      weekEvents({ holiday: "Diwali", weeklyOff: true, due: ["Post", "Acme · Reel 1"] }),
    ).toEqual({ due: "Post, Acme · Reel 1", off: "Diwali" });
  });
});
