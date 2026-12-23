import { describe, expect, it, vi } from "vitest";

import { istInstant } from "@/core/time";
import type { MyTaskItem } from "@/modules/tasks";

import { rowNote } from "./words";

vi.mock("server-only", () => ({}));

/** A My Day row's third line (owner 22 Dec 2026: "for the crew, everything should be visible"). */
const NOTED = istInstant("2026-12-22", "10:00");
const NAMES: Record<string, string> = {
  ravi: "Ravi",
  meera: "Meera",
  asha: "Asha",
  dev: "Dev",
  kiran: "Kiran",
};
const FREELANCERS = ["asha", "dev"];

/** Ravi's task (or one of his freelancers'), with these people on it, each noted unless in `missing`. */
function item(people: string[], missing: string[] = []): MyTaskItem {
  const assignees = people.map((memberId) => ({
    memberId,
    acknowledgedAt: missing.includes(memberId) ? null : NOTED,
    removedAt: null,
  }));
  return {
    row: { primaryOwnerId: people[0], assignees } as unknown as MyTaskItem["row"],
    part: {
      self: people.includes("ravi"),
      forIds: people.filter((id) => FREELANCERS.includes(id)),
      notNoted: people.filter(
        (id) => missing.includes(id) && (id === "ravi" || FREELANCERS.includes(id)),
      ),
    },
  };
}

const note = (
  of: MyTaskItem,
  { notNoted = false, everyone = false, brief = null as string | null } = {},
) =>
  rowNote(of, {
    notNoted,
    everyone,
    viewerId: "ravi",
    nameOf: (id) => (id === "ravi" ? "you" : (NAMES[id] ?? "Someone")),
    withName: (id) =>
      FREELANCERS.includes(id) ? `${NAMES[id]} (freelancer)` : (NAMES[id] ?? null),
    brief,
  });

describe("rowNote", () => {
  it("says who is with them on their own task, then what to hand in", () => {
    expect(note(item(["ravi", "meera"]), { brief: "Ten product photos." })).toEqual({
      note: "With Meera · Ten product photos.",
      peopleSaid: true,
    });
    expect(note(item(["ravi"]))).toEqual({ note: null, peopleSaid: false });
  });

  it("says whose a freelancer's task is, and not who is with them", () => {
    expect(note(item(["asha", "meera"]), { brief: "Trim the intro." })).toEqual({
      note: "For Asha · Trim the intro.",
      peopleSaid: false,
    });
  });

  it("on Tasks' Upcoming, a freelancer's shoot says who else is on it, never whoever marks it done twice", () => {
    // Meera marks it done: the line above names her, and "For Asha" names Asha.
    expect(
      note(item(["meera", "asha", "kiran", "dev"]), { everyone: true, brief: "Two cameras." }),
    ).toEqual({ note: "For Asha and Dev · With Kiran · Two cameras.", peopleSaid: false });
    const NOBODY_ELSE = { note: "For Asha", peopleSaid: false };
    expect(note(item(["asha"]), { everyone: true })).toEqual(NOBODY_ELSE);
    expect(note(item(["meera", "asha"]), { everyone: true })).toEqual(NOBODY_ELSE);
    // His own shoot reads the same with or without it.
    expect(note(item(["ravi", "meera"]), { everyone: true })).toEqual(
      note(item(["ravi", "meera"])),
    );
  });

  it("names a freelancer on their own task once", () => {
    expect(note(item(["ravi", "asha", "meera"])).note).toBe("You, and for Asha · With Meera");
  });

  it("under Not noted, names whose note is missing, and everyone else who is on it", () => {
    // Two freelancers, one of whom has noted it: the other stood nowhere on the row.
    expect(note(item(["ravi", "asha", "dev"], ["asha"]), { notNoted: true }).note).toBe(
      "For Asha · With Dev (freelancer)",
    );
    expect(note(item(["ravi", "asha", "meera"], ["ravi", "asha"]), { notNoted: true }).note).toBe(
      "You, and for Asha · With Meera",
    );
    expect(note(item(["ravi", "asha"], ["ravi"]), { notNoted: true }).note).toBe(
      "With Asha (freelancer)",
    );
  });
});
