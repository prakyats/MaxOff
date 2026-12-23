import { describe, expect, it } from "vitest";

import {
  blockTotals,
  parsePeopleSort,
  peopleBlocks,
  peopleQuery,
  personLine,
  type PersonTasks,
  sortPeople,
  toPersonTasks,
  wantsAllNumbers,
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
    expect(peopleQuery("name", false)).toBeUndefined();
    expect(peopleQuery("overdue", false)).toBe("sort=overdue");
  });

  it("keeps the order and All numbers together in the address", () => {
    expect(wantsAllNumbers({})).toBe(false);
    expect(wantsAllNumbers({ all: "1" })).toBe(true);
    expect(wantsAllNumbers({ all: ["1", "0"] })).toBe(true);
    expect(wantsAllNumbers({ all: "yes" })).toBe(false);
    expect(peopleQuery("name", true)).toBe("all=1");
    expect(peopleQuery("open", true)).toBe("sort=open&all=1");
  });

  it("says a person in one line: only what there is, what is overdue apart", () => {
    const line = (ownedCompleted: number, onTime: number, openNow: number, overdueNow: number) =>
      personLine({ ownedCompleted, onTime, openNow, overdueNow });
    expect(line(3, 2, 1, 1)).toEqual({ quiet: "3 done, 1 late · 1 open", overdue: "1 overdue" });
    expect(line(2, 2, 0, 0)).toEqual({ quiet: "2 done", overdue: null });
    expect(line(0, 0, 10, 0)).toEqual({ quiet: "10 open", overdue: null });
    expect(line(0, 0, 0, 0)).toEqual({ quiet: "No tasks", overdue: null });
    expect(line(0, 0, 0, 2)).toEqual({ quiet: "", overdue: "2 overdue" });
  });

  it("employees first, freelancers apart; everyone a row, with or without tasks", () => {
    const [employees, freelancers] = peopleBlocks(ROWS, "name");
    expect(employees?.engagement).toBe("permanent");
    expect(employees?.rows.map((row) => row.fullName)).toEqual([
      "Arjun",
      "Bala",
      "Chitra",
      "Quiet",
    ]);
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
});
