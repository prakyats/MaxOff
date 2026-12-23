import { describe, expect, it } from "vitest";

import { nameShortener } from "@/core/lib/short-name";

import type { CrewBooking, CrewSource } from "../domain/crew";
import {
  foldedWords,
  nextBookedLine,
  type PeopleGlance,
  peopleToday,
  TEAM_FIRST_LINES,
  teamRows,
  teamToday,
} from "../domain/team-today";

const DAY = "2026-11-16";
/** 1:30 pm IST on the day. */
const NOW = new Date("2026-11-16T08:00:00.000Z");
const at = (time: string) => new Date(`${DAY}T${time}:00+05:30`).toISOString();
const SHOOT = "#2563eb";

function booking(
  memberId: string,
  from: string | null,
  to: string | null,
  extra: Partial<CrewBooking> = {},
): CrewBooking {
  return {
    memberId,
    startAt: from ? at(from) : null,
    endAt: to ? at(to) : null,
    typeName: "Shoot",
    color: SHOOT,
    by: "Asha Nair",
    ...extra,
  };
}

const people = [
  { id: "ravi", name: "Ravi Kumar" },
  { id: "kiran", name: "Kiran Rao" },
  { id: "meera", name: "Meera Iyer" },
  { id: "divya", name: "Divya Menon" },
  { id: "arjun", name: "Arjun Shetty" },
  { id: "tara", name: "Tara Das" },
  { id: "isha", name: "Isha Pai" },
];
const owner = { id: "owner", name: "Neha Kapoor" };

function source(day: CrewSource["days"][string] | undefined, withOwner = true): CrewSource {
  return { people, busyOnly: withOwner ? [owner] : [], days: day ? { [DAY]: day } : {} };
}

describe("Team today (v6.5 S1)", () => {
  const day: CrewSource["days"][string] = {
    busy: [
      booking("ravi", "14:00", "16:00"),
      // Kiran's meeting was this morning: free from its end.
      booking("kiran", "10:00", "11:00", { typeName: "Meeting", by: "you" }),
      // Tara is in a shoot now.
      booking("tara", "13:00", "15:00", { by: "Owner" }),
    ],
    leave: [
      ["divya", "full"],
      ["isha", "half"],
    ],
    requested: ["arjun"],
  };

  it("orders booked by start, then free (free since earlier first), then away", () => {
    const team = teamToday(source(day), DAY, NOW, { shortName: nameShortener(["Asha Nair"]) });
    expect(team.map((line) => [line.memberId, line.kind, line.text])).toEqual([
      ["tara", "booked", "Shoot 1 – 3 pm · booked by Owner"],
      ["ravi", "booked", "Shoot 2 – 4 pm · booked by Asha"],
      ["kiran", "free", "Free from 11 am"],
      ["meera", "free", "Free all day"],
      ["divya", "leave", "On leave"],
      ["isha", "half", "Half day"],
      ["arjun", "requested", "Leave requested"],
    ]);
    expect(team[0]?.color).toBe(SHOOT);
    expect(team.find((line) => line.kind === "free")?.color).toBeNull();
  });

  it("names the Owner only while booked; an all-day booking is busy all day", () => {
    const quiet = teamToday(source({ busy: [], leave: [] }), DAY, NOW);
    expect(quiet.map((line) => line.memberId)).not.toContain("owner");
    const busy = teamToday(
      source({
        busy: [booking("owner", null, null, { typeName: "Meeting", by: "you" })],
        leave: [],
      }),
      DAY,
      NOW,
    );
    expect(busy[0]).toMatchObject({
      memberId: "owner",
      text: "Meeting All day · booked by you",
    });
    expect(busy.filter((line) => line.kind === "free")).toHaveLength(people.length);
  });

  it("a day with nothing: everyone free all day, by name; five lines first", () => {
    const team = teamToday(source(undefined, false), DAY, NOW);
    expect(team).toHaveLength(people.length);
    expect(team.every((line) => line.text === "Free all day")).toBe(true);
    expect(team.map((line) => line.name)).toEqual([...people.map((p) => p.name)].sort());
    expect(TEAM_FIRST_LINES).toBe(5);
  });

  it("the card's words leave the type out; its name stays for the tooltip (owner 20 Dec 2026)", () => {
    const team = teamToday(source(day), DAY, NOW, { shortName: nameShortener(["Asha Nair"]) });
    const ravi = team.find((line) => line.memberId === "ravi");
    expect(ravi?.card).toBe("2 – 4 pm · booked by Asha");
    expect(ravi?.typeName).toBe("Shoot");
    expect(ravi?.text).toBe("Shoot 2 – 4 pm · booked by Asha");
    const kiran = team.find((line) => line.memberId === "kiran");
    expect(kiran?.card).toBe(kiran?.text);
    expect(kiran?.typeName).toBeNull();
  });

  it("says who booked each person and when, never the type; any other line its own words", () => {
    const short = nameShortener(["Asha Nair"]);
    const words = teamToday(source(day), DAY, NOW, { shortName: short }).map((line) => [
      line.memberId,
      line.card,
    ]);
    expect(words).toEqual([
      ["tara", "1 – 3 pm · booked by Owner"],
      ["ravi", "2 – 4 pm · booked by Asha"],
      ["kiran", "Free from 11 am"],
      ["meera", "Free all day"],
      ["divya", "On leave"],
      ["isha", "Half day"],
      ["arjun", "Leave requested"],
    ]);
  });

  it("someone away who is still booked says both, on the card and on People", () => {
    const shoots: CrewSource["days"][string] = {
      busy: [booking("divya", "14:00", "16:00"), booking("isha", "17:00", "18:00", { by: "you" })],
      leave: [
        ["divya", "full"],
        ["isha", "half"],
      ],
    };
    const team = teamToday(source(shoots), DAY, NOW, { shortName: nameShortener(["Asha Nair"]) });
    const words = (id: string) => {
      const line = team.find((one) => one.memberId === id);
      return line && [line.kind, line.card, line.text];
    };
    // The leave is one unbroken piece (non-breaking spaces).
    expect(words("divya")).toEqual([
      "booked",
      "2 – 4 pm · booked by Asha · on\u00a0leave",
      "Shoot 2 – 4 pm · booked by Asha · on\u00a0leave",
    ]);
    expect(words("isha")).toEqual([
      "booked",
      "5 – 6 pm · booked by you · half\u00a0day",
      "Shoot 5 – 6 pm · booked by you · half\u00a0day",
    ]);
    // The day it is over, only the leave is left to say.
    const later = teamToday(source(shoots), DAY, new Date(at("19:00")));
    expect(later.find((line) => line.memberId === "divya")?.card).toBe("On leave");
    expect(later.find((line) => line.memberId === "isha")?.card).toBe("Half day");
  });

  it("a request still waiting is never lost behind a booking: the card's sign, People's words", () => {
    const asked: CrewSource["days"][string] = {
      busy: [booking("arjun", "14:00", "16:00")],
      leave: [["divya", "full"]],
      requested: ["arjun", "kiran", "divya"],
    };
    const line = (id: string, now = NOW) =>
      teamToday(source(asked), DAY, now, { shortName: nameShortener(["Asha Nair"]) }).find(
        (one) => one.memberId === id,
      );
    expect(line("arjun")).toMatchObject({
      kind: "booked",
      away: "requested",
      // The hourglass beside the name says it, so the card's words stay the booking's.
      card: "2 – 4 pm · booked by Asha",
      text: "Shoot 2 – 4 pm · booked by Asha · leave\u00a0requested",
    });
    // The booking over, the request is the line's own words, with the same sign.
    expect(line("arjun", new Date(at("19:00")))).toMatchObject({
      kind: "requested",
      away: "requested",
      card: "Leave requested",
    });
    expect(line("kiran")).toMatchObject({ kind: "requested", away: "requested" });
    // Approved leave wins over a second request; nobody else has the sign.
    expect(line("divya")).toMatchObject({ kind: "leave", away: "leave" });
    expect(line("tara")).toMatchObject({ kind: "free", away: null });
  });

  it("the Owner booked by an Admin has a line, with who booked them and until when (23 Dec 2026)", () => {
    const booked: CrewSource["days"][string] = {
      busy: [booking("owner", "16:30", "17:30", { typeName: "Meeting", by: "Asha Nair" })],
      leave: [],
    };
    const line = teamToday(source(booked), DAY, NOW).find((one) => one.memberId === "owner");
    expect(line?.text).toBe("Meeting 4:30 – 5:30 pm · booked by Asha Nair");
    // Not booked, the Owner has none.
    expect(teamToday(source(undefined), DAY, NOW).some((one) => one.memberId === "owner")).toBe(
      false,
    );
  });

  it("names who booked it by the short name it is given (owner 20 Dec 2026)", () => {
    const clash = teamToday(source(day), DAY, NOW, {
      shortName: nameShortener(["Asha Nair", "Asha Rao"]),
    });
    expect(clash.find((line) => line.memberId === "ravi")?.text).toBe(
      "Shoot 2 – 4 pm · booked by Asha N",
    );
    const asGiven = teamToday(source(day), DAY, NOW);
    expect(asGiven.find((line) => line.memberId === "ravi")?.text).toBe(
      "Shoot 2 – 4 pm · booked by Asha Nair",
    );
  });
});

describe("foldedWords (what 'Show all 11' says it hides)", () => {
  it("counts who is on leave and on a half day, booked or not, and whether a request waits", () => {
    const lines = teamToday(
      source(
        {
          busy: [
            ...["ravi", "kiran", "meera", "tara", "arjun"].map((id) =>
              booking(id, "14:00", "16:00"),
            ),
            // Away and booked: on the fold's count all the same.
            booking("isha", "18:00", "19:00"),
          ],
          leave: [
            ["divya", "full"],
            ["isha", "half"],
          ],
          requested: ["arjun"],
        },
        false,
      ),
      DAY,
      NOW,
    );
    const rows = teamRows(lines);
    expect(rows).toHaveLength(7);
    // The first five are the bookings at 2 pm; Isha's evening and Divya's leave are folded.
    expect(foldedWords(rows.slice(TEAM_FIRST_LINES))).toEqual({
      words: "1 on leave · 1 half day",
      waiting: false,
    });
    expect(foldedWords(rows)).toEqual({ words: "1 on leave · 1 half day", waiting: true });
  });

  it("counts how many are free among them, in one line or on their own (put back 23 Dec 2026)", () => {
    const lines = teamToday(source(undefined, false), DAY, NOW);
    expect(foldedWords(teamRows(lines))).toEqual({ words: `${lines.length} free`, waiting: false });
    const one = lines.slice(0, 1);
    expect(foldedWords(teamRows(one))).toEqual({ words: "1 free", waiting: false });
    expect(foldedWords([])).toEqual({ words: null, waiting: false });
  });
});

describe("teamRows (everyone free all day on one line, owner 22 Dec 2026)", () => {
  const rows = (day: CrewSource["days"][string]) =>
    teamRows(teamToday(source(day, false), DAY, NOW)).map((row) =>
      "free" in row ? row.free.map((line) => line.memberId) : row.line.memberId,
    );

  it("puts them where the first of them stood: after the booked and the ones free later", () => {
    expect(
      rows({
        busy: [booking("ravi", "14:00", "16:00"), booking("kiran", "10:00", "11:00")],
        leave: [["divya", "full"]],
        requested: ["arjun"],
      }),
    ).toEqual(["ravi", "kiran", ["isha", "meera", "tara"], "divya", "arjun"]);
  });

  it("one person alone keeps their own line, and so does each person away", () => {
    expect(
      rows({
        busy: [],
        leave: people
          .filter((person) => person.id !== "tara")
          .map((person): [string, "full"] => [person.id, "full"]),
      }),
    ).toEqual(["tara", "arjun", "divya", "isha", "kiran", "meera", "ravi"]);
  });

  it("a day with nothing booked and nobody away is one line", () => {
    expect(rows({ busy: [], leave: [] })).toHaveLength(1);
  });
});

describe("People for Admins (v6.5 S3)", () => {
  const dayName = (date: string) =>
    date === "2026-11-18" ? "Wed 18" : date === "2026-11-19" ? "Thu 19" : date;

  it("Today: the card's line, someone on leave with the day they are back", () => {
    const team = teamToday(
      source({
        busy: [booking("ravi", "14:00", "16:00", { by: "you" })],
        leave: [["divya", "full"]],
      }),
      DAY,
      NOW,
      { shortName: nameShortener([]) },
    );
    const glance = new Map<string, PeopleGlance>([
      ["divya", { memberId: "divya", next: null, backOn: "2026-11-18" }],
    ]);
    const today = peopleToday(team, glance, dayName);
    expect(today.get("ravi")?.text).toBe("Shoot 2 – 4 pm · booked by you");
    expect(today.get("divya")?.text).toBe("On leave · back Wed 18");
    expect(today.get("owner")).toBeUndefined();
  });

  it("Next booked: whatever is next, with its day, type, time and who booked it; null when none", () => {
    const timed: PeopleGlance["next"] = {
      onDate: "2026-11-19",
      startAt: new Date("2026-11-19T11:00:00+05:30").toISOString(),
      endAt: new Date("2026-11-19T13:00:00+05:30").toISOString(),
      typeName: "Shoot",
      by: "Owner",
    };
    expect(nextBookedLine(timed, dayName)).toBe("Thu 19 · Shoot 11 am – 1 pm · booked by Owner");
    expect(
      nextBookedLine({ ...timed, startAt: null, endAt: null, typeName: null, by: null }, dayName),
    ).toBe("Thu 19 · Event all day");
    expect(nextBookedLine(null, dayName)).toBeNull();
    const short = nameShortener(["Neha Kapoor"]);
    expect(nextBookedLine({ ...timed, by: "Neha Kapoor" }, dayName, short)).toBe(
      "Thu 19 · Shoot 11 am – 1 pm · booked by Neha",
    );
  });
});
