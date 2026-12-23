import { describe, expect, it } from "vitest";

import { istInstant } from "@/core/time";

import type { TaskListRow } from "../domain/lists";
import {
  approvalFact,
  dueFact,
  needsYouFact,
  notNotedMeta,
  ownTaskFact,
  ROW_BRIEF_MAX,
  rowBrief,
  withPeople,
} from "../domain/today-rows";

/** A task's words on the calm Today (owner 22 Dec 2026). */
const TODAY = "2026-12-22";

const names: Record<string, string> = {
  meera: "Meera",
  kiran: "Kiran",
  sana: "Sana",
  ravi: "Ravi K",
};
const nameOf = (id: string) => names[id] ?? null;

function assignee(memberId: string, over: Partial<TaskListRow["assignees"][number]> = {}) {
  return {
    memberId,
    isPrimary: false,
    assignedAt: istInstant(TODAY, "09:00"),
    acknowledgedAt: null,
    removedAt: null,
    ...over,
  };
}

describe("the Owner's one fact: when a task is due", () => {
  it("says the hour only for today, and the day in words for tomorrow", () => {
    expect(dueFact(istInstant(TODAY, "18:00"), TODAY)).toBe("Due today, 6 pm");
    expect(dueFact(istInstant("2026-12-23", "18:00"), TODAY)).toBe("Due tomorrow");
    expect(dueFact(istInstant("2026-12-21", "17:00"), TODAY)).toBe("Due Mon 21 Dec");
    // The IST day, not the UTC one: 00:30 on the 23rd in India is still the 22nd in UTC.
    expect(dueFact(istInstant("2026-12-23", "00:30"), TODAY)).toBe("Due tomorrow");
  });

  it("adds 'late' when it was handed in late, and nothing else", () => {
    const dueAt = istInstant("2026-12-21", "17:00");
    expect(approvalFact({ dueAt, lateReason: null }, TODAY)).toBe("Due Mon 21 Dec");
    expect(approvalFact({ dueAt, lateReason: "The files came late" }, TODAY)).toBe(
      "Due Mon 21 Dec · late",
    );
  });

  it("says when the Owner's own meeting starts, not when it ends", () => {
    const dueAt = istInstant(TODAY, "17:30");
    const event = {
      date: TODAY,
      startAt: istInstant(TODAY, "16:30"),
      endAt: dueAt,
      location: "MG Road",
    };
    expect(ownTaskFact({ dueAt, event }, TODAY)).toBe("Today, 4:30 pm");
    expect(ownTaskFact({ dueAt, event: { ...event, startAt: null } }, TODAY)).toBe(
      "Due today, 5:30 pm",
    );
    expect(ownTaskFact({ dueAt, event: null }, TODAY)).toBe("Due today, 5:30 pm");
    // The meeting is over by then, the notes are due at 6: both are said.
    expect(ownTaskFact({ dueAt: istInstant(TODAY, "18:00"), event }, TODAY)).toBe(
      "Today, 4:30 pm · due 6 pm",
    );
    // An event on another day whose task is due today: its deadline is what is today.
    expect(ownTaskFact({ dueAt, event: { ...event, date: "2026-12-20" } }, TODAY)).toBe(
      "Due today, 5:30 pm",
    );
  });
});

describe("the Owner's Needs you on Tasks: when it is, or its deadline", () => {
  const TOMORROW = "2026-12-23";
  const at = (date: string, clock: string) => istInstant(date, clock);
  const shoot = (date: string, startAt: string | null, endAt: string | null = null) => ({
    date,
    startAt,
    endAt,
    location: "Riverside Cafe",
  });
  const fact = (dueAt: string, event: NonNullable<TaskListRow["event"]> | null, own = false) =>
    needsYouFact({ dueAt, event }, TODAY, { own });

  it("a shoot still to come says its day and start, not its deadline", () => {
    const due = at(TOMORROW, "16:00");
    expect(fact(due, shoot(TOMORROW, at(TOMORROW, "14:00"), due))).toBe("Tomorrow, 2 pm");
    expect(fact(at("2026-12-26", "12:30"), shoot("2026-12-26", at("2026-12-26", "11:30")))).toBe(
      "Sat 26 Dec, 11:30 am",
    );
    expect(fact(due, shoot(TOMORROW, null))).toBe("Tomorrow, all day");
    // Today counts as still to come: it says when.
    expect(fact(at(TODAY, "13:00"), shoot(TODAY, at(TODAY, "11:00")))).toBe("Today, 11 am");
  });

  it("and its deadline beside it only when that is another day", () => {
    const event = shoot(TOMORROW, at(TOMORROW, "14:00"), at(TOMORROW, "16:00"));
    expect(fact(at("2026-12-25", "18:00"), event)).toBe(
      "Tomorrow, 2 pm · due\u00a0Fri\u00a025\u00a0Dec",
    );
    expect(fact(at(TOMORROW, "18:00"), event)).toBe("Tomorrow, 2 pm");
    // The papers for it are due today.
    expect(fact(at(TODAY, "18:00"), event)).toBe("Tomorrow, 2 pm · due\u00a0today,\u00a06\u00a0pm");
  });

  it("a shoot whose day has passed, and any other task, says its deadline", () => {
    expect(fact(at("2026-12-21", "17:00"), shoot("2026-12-21", at("2026-12-21", "15:00")))).toBe(
      "Due Mon 21 Dec",
    );
    expect(fact(at(TOMORROW, "18:00"), null)).toBe("Due tomorrow");
    expect(fact(at(TODAY, "18:00"), null, true)).toBe("Due today, 6 pm");
  });

  it("the Owner's own meeting today is said as on Today, tomorrow's with its hour", () => {
    const today = shoot(TODAY, at(TODAY, "16:30"), at(TODAY, "17:30"));
    expect(fact(at(TODAY, "18:00"), today, true)).toBe("Today, 4:30 pm · due 6 pm");
    const tomorrow = shoot(TOMORROW, at(TOMORROW, "16:30"), at(TOMORROW, "17:30"));
    expect(fact(at(TOMORROW, "17:30"), tomorrow, true)).toBe("Tomorrow, 4:30 pm");
  });
});

describe("an Admin's row nobody has noted: when, then who", () => {
  const row = { dueAt: istInstant("2026-12-25", "18:00") };
  const who = (...ids: string[]) => ids.map((memberId) => ({ memberId }));
  const named = {
    nameOf: (id: string) => names[id] ?? "Someone",
    engagementOf: (id: string) => (id === "sana" ? ("freelance" as const) : undefined),
  };

  it("names whoever has to note it, two at most, after the deadline or the event's time", () => {
    expect(notNotedMeta(row, who("kiran"), named, undefined)).toBe("Due Fri 25 Dec, 6 pm · Kiran");
    // A freelancer is marked, as on every other row (ADR-0013): someone notes it for them.
    expect(notNotedMeta(row, who("kiran", "sana", "meera"), named, undefined)).toBe(
      "Due Fri 25 Dec, 6 pm · Kiran, Sana (freelancer) +1",
    );
    expect(notNotedMeta(row, who("meera"), named, "Today · 11 am – 1 pm")).toBe(
      "Today · 11 am – 1 pm · Meera",
    );
  });
});

describe("the Crew's row: who is with them", () => {
  const row = {
    primaryOwnerId: "meera",
    assignees: [assignee("ravi"), assignee("kiran"), assignee("meera", { isPrimary: true })],
  };

  it("names everyone else on it, whoever marks it done first", () => {
    expect(withPeople(row, new Set(["ravi"]), nameOf)).toBe("With Meera, Kiran");
    expect(withPeople(row, new Set(["meera"]), nameOf)).toBe("With Ravi K, Kiran");
  });

  it("leaves out whoever the row names already, was taken off, or has no name here", () => {
    expect(withPeople(row, new Set(["ravi", "kiran"]), nameOf)).toBe("With Meera");
    expect(
      withPeople(
        {
          primaryOwnerId: "ravi",
          assignees: [
            assignee("ravi"),
            assignee("kiran", { removedAt: istInstant(TODAY, "10:00") }),
            assignee("unknown"),
          ],
        },
        new Set(["ravi"]),
        nameOf,
      ),
    ).toBeNull();
  });
});

describe("the Crew's row: what to hand in", () => {
  it("is the brief as one run of words, nothing for an empty one", () => {
    expect(rowBrief("10 product photos,\n\n  3 close-ups\tand one clip.  ")).toBe(
      "10 product photos, 3 close-ups and one clip.",
    );
    expect(rowBrief("   \n ")).toBeNull();
    expect(rowBrief(null)).toBeNull();
  });

  it("says a pasted address as (link), so the words beside it show", () => {
    expect(rowBrief("https://drive.google.com/drive/folders/1a2B3c?usp=sharing slower, 20 s")).toBe(
      "(link) slower, 20 s",
    );
    expect(rowBrief("Match this: HTTP://example.com/a\nand https://example.com/b")).toBe(
      "Match this: (link) and (link)",
    );
    // The words' own brackets and full stops stay: only the address goes.
    expect(
      rowBrief("Files are here (https://example.com/a). Then cut https://example.com/b."),
    ).toBe("Files are here (link). Then cut (link).");
  });

  it("cuts a long one at a whole word, inside its limit, with no loose comma", () => {
    const long = `${"word, ".repeat(100)}end`;
    const cut = rowBrief(long) ?? "";
    expect(cut.length).toBeLessThanOrEqual(ROW_BRIEF_MAX + 1);
    expect(cut).toMatch(/ word…$/);
    expect(rowBrief("x".repeat(ROW_BRIEF_MAX))).toBe("x".repeat(ROW_BRIEF_MAX));
  });

  it("never leaves half a character when one long word is cut", () => {
    const cut = rowBrief(`${"a".repeat(ROW_BRIEF_MAX - 1)}😀${"b".repeat(20)}`) ?? "";
    expect(cut).toBe(`${"a".repeat(ROW_BRIEF_MAX - 1)}…`);
  });
});
