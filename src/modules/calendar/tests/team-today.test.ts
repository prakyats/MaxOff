import { describe, expect, it } from "vitest";

import { nameShortener } from "@/core/lib/short-name";

import type { CrewBooking, CrewSource } from "../domain/crew";
import {
  nextBookedLine,
  type PeopleGlance,
  peopleToday,
  TEAM_FIRST_LINES,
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

  it("counts free now, booked today and on leave; a request is in no tile; the Owner never counted", () => {
    const team = teamToday(source(day), DAY, NOW);
    // Free now: Ravi (later), Kiran (done), Meera (all day). Not Tara (in a shoot), not Arjun (asked).
    expect(team.freeNow).toBe(3);
    expect(team.bookedToday).toBe(3);
    // On leave: Divya and Isha's half day; Arjun's request is not leave.
    expect(team.onLeave).toBe(2);
  });

  it("orders booked by start, then free (free since earlier first), then away", () => {
    const team = teamToday(source(day), DAY, NOW, { shortName: nameShortener(["Asha Nair"]) });
    expect(team.lines.map((line) => [line.memberId, line.kind, line.text])).toEqual([
      ["tara", "booked", "Shoot 1 – 3 pm · booked by Owner"],
      ["ravi", "booked", "Shoot 2 – 4 pm · booked by Asha"],
      ["kiran", "free", "Free from 11 am"],
      ["meera", "free", "Free all day"],
      ["divya", "leave", "On leave"],
      ["isha", "half", "Half day"],
      ["arjun", "requested", "Leave requested"],
    ]);
    expect(team.lines[0]?.color).toBe(SHOOT);
    expect(team.lines.find((line) => line.kind === "free")?.color).toBeNull();
  });

  it("names the Owner only while booked; an all-day booking is busy all day", () => {
    const quiet = teamToday(source({ busy: [], leave: [] }), DAY, NOW);
    expect(quiet.lines.map((line) => line.memberId)).not.toContain("owner");
    const busy = teamToday(
      source({
        busy: [booking("owner", null, null, { typeName: "Meeting", by: "you" })],
        leave: [],
      }),
      DAY,
      NOW,
    );
    expect(busy.lines[0]).toMatchObject({
      memberId: "owner",
      text: "Meeting All day · booked by you",
    });
    expect(busy.freeNow).toBe(people.length);
    expect(busy.bookedToday).toBe(1);
  });

  it("a day with nothing: everyone free all day, by name; five lines first", () => {
    const team = teamToday(source(undefined, false), DAY, NOW);
    expect(team.freeNow).toBe(people.length);
    expect(team.lines.every((line) => line.text === "Free all day")).toBe(true);
    expect(team.lines.map((line) => line.name)).toEqual([...people.map((p) => p.name)].sort());
    expect(TEAM_FIRST_LINES).toBe(5);
  });

  it("the card's words leave the type out; its name stays for the tooltip (owner 20 Dec 2026)", () => {
    const team = teamToday(source(day), DAY, NOW, { shortName: nameShortener(["Asha Nair"]) });
    const ravi = team.lines.find((line) => line.memberId === "ravi");
    expect(ravi?.card).toBe("2 – 4 pm · booked by Asha");
    expect(ravi?.typeName).toBe("Shoot");
    expect(ravi?.text).toBe("Shoot 2 – 4 pm · booked by Asha");
    const kiran = team.lines.find((line) => line.memberId === "kiran");
    expect(kiran?.card).toBe(kiran?.text);
    expect(kiran?.typeName).toBeNull();
  });

  it("names who booked it by the short name it is given (owner 20 Dec 2026)", () => {
    const clash = teamToday(source(day), DAY, NOW, {
      shortName: nameShortener(["Asha Nair", "Asha Rao"]),
    });
    expect(clash.lines.find((line) => line.memberId === "ravi")?.text).toBe(
      "Shoot 2 – 4 pm · booked by Asha N",
    );
    const asGiven = teamToday(source(day), DAY, NOW);
    expect(asGiven.lines.find((line) => line.memberId === "ravi")?.text).toBe(
      "Shoot 2 – 4 pm · booked by Asha Nair",
    );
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
