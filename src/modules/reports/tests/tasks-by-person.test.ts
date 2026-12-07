import { describe, expect, it } from "vitest";

import {
  blockTotals,
  loopsWords,
  medianShort,
  parsePeopleSort,
  peopleBlocks,
  type PersonTasks,
  sortPeople,
  sortQuery,
  toPersonTasks,
} from "../domain/tasks-by-person";

function person(over: Partial<PersonTasks> = {}): PersonTasks {
  return {
    memberId: "m1",
    fullName: "Asha",
    engagement: "permanent",
    due: 0,
    dueDone: 0,
    ownedCompleted: 0,
    onTime: 0,
    completedLate: 0,
    helped: 0,
    revisionLoops: 0,
    handInHours: null,
    notedInHours: null,
    openNow: 0,
    overdueNow: 0,
    ...over,
  };
}

const ROWS = [
  person({
    memberId: "c",
    fullName: "Chitra",
    due: 3,
    dueDone: 2,
    ownedCompleted: 2,
    onTime: 1,
    completedLate: 1,
    revisionLoops: 2,
    openNow: 4,
    overdueNow: 1,
  }),
  person({
    memberId: "a",
    fullName: "Arjun",
    due: 5,
    dueDone: 4,
    ownedCompleted: 4,
    onTime: 4,
    openNow: 2,
    overdueNow: 2,
    helped: 3,
  }),
  person({ memberId: "b", fullName: "Bala", due: 1, openNow: 4 }),
  person({ memberId: "q", fullName: "Quiet" }),
  person({
    memberId: "f",
    fullName: "Farah",
    engagement: "freelance",
    due: 2,
    dueDone: 1,
    ownedCompleted: 1,
    onTime: 0,
    completedLate: 1,
    openNow: 1,
    overdueNow: 1,
  }),
];

describe("Tasks by person (v3.11)", () => {
  it("name order by default; Open and Overdue most first, ties by name", () => {
    const names = (sort: Parameters<typeof sortPeople>[1]) =>
      sortPeople(ROWS.slice(0, 3), sort).map((row) => row.fullName);
    expect(names("name")).toEqual(["Arjun", "Bala", "Chitra"]);
    expect(names("open")).toEqual(["Bala", "Chitra", "Arjun"]);
    expect(names("overdue")).toEqual(["Arjun", "Chitra", "Bala"]);
  });

  it("reads the sort from the address, name when missing or unknown, and adds nothing for name", () => {
    expect(parsePeopleSort({})).toBe("name");
    expect(parsePeopleSort({ sort: "open" })).toBe("open");
    expect(parsePeopleSort({ sort: ["overdue", "open"] })).toBe("overdue");
    expect(parsePeopleSort({ sort: "money" })).toBe("name");
    expect(sortQuery("name")).toBeUndefined();
    expect(sortQuery("overdue")).toBe("sort=overdue");
  });

  it("employees first, freelancers apart; the quiet fold into their own line", () => {
    const [employees, freelancers] = peopleBlocks(ROWS, "name");
    expect(employees?.engagement).toBe("permanent");
    expect(employees?.rows.map((row) => row.fullName)).toEqual(["Arjun", "Bala", "Chitra"]);
    expect(employees?.quiet.map((row) => row.fullName)).toEqual(["Quiet"]);
    expect(freelancers?.rows.map((row) => row.fullName)).toEqual(["Farah"]);
  });

  it("each subtotal is the sum of its rows; helped is never summed; freelancers stay out", () => {
    const totals = blockTotals(peopleBlocks(ROWS, "open"));
    expect(totals.permanent).toEqual({
      due: 9,
      dueDone: 6,
      ownedCompleted: 6,
      onTime: 5,
      completedLate: 1,
      revisionLoops: 2,
      openNow: 10,
      overdueNow: 3,
    });
    expect(totals.freelance.ownedCompleted).toBe(1);
    expect(totals.permanent).not.toHaveProperty("helped");
  });

  it("reads report_people_v2's row; numeric medians arrive as strings", () => {
    expect(
      toPersonTasks({
        member_id: "x",
        full_name: "Xavier",
        engagement: "freelance",
        due: 2,
        due_done: 1,
        owned_completed: 1,
        on_time: 1,
        completed_late: 0,
        helped: 0,
        revision_loops: 0,
        hand_in_hours: "30.5",
        noted_in_hours: null,
        open_now: 1,
        overdue_now: 0,
      }),
    ).toMatchObject({ engagement: "freelance", handInHours: 30.5, notedInHours: null });
  });

  it("words: medians short, loops plain", () => {
    expect(medianShort(null)).toBe("—");
    expect(medianShort(4.5)).toBe("4.5 h");
    expect(medianShort(60)).toBe("2.5 days");
    expect(loopsWords(0)).toBe("No revision loops");
    expect(loopsWords(1)).toBe("1 revision loop");
    expect(loopsWords(3)).toBe("3 revision loops");
  });
});
