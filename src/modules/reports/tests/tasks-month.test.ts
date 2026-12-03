import { describe, expect, it } from "vitest";

import {
  EMPTY_TASKS_MONTH,
  onTimeWords,
  lateWords,
  mostOpenWords,
  percent,
  toTasksMonth,
} from "../domain/tasks-month";

describe("the Tasks card's month (v3.7)", () => {
  it("reads report_tasks_month's row, its open_top a list of people", () => {
    expect(
      toTasksMonth({
        due: 12,
        due_done: 7,
        completed_late: 2,
        on_time: 5,
        owned_completed: 8,
        prev_on_time: 3,
        prev_owned_completed: 4,
        revision_loops: 3,
        open_top: [
          { member_id: "a", full_name: "Asha Rao", open: 9 },
          { member_id: "b", full_name: "Ravi", open: 7 },
          { nonsense: true },
        ],
      }),
    ).toEqual({
      due: 12,
      dueDone: 7,
      completedLate: 2,
      onTime: 5,
      ownedCompleted: 8,
      prevOnTime: 3,
      prevOwnedCompleted: 4,
      revisionLoops: 3,
      openTop: [
        { memberId: "a", fullName: "Asha Rao", open: 9 },
        { memberId: "b", fullName: "Ravi", open: 7 },
      ],
    });
  });

  it("reads nothing as zero", () => {
    expect(toTasksMonth(null)).toEqual(EMPTY_TASKS_MONTH);
    expect(toTasksMonth({ due: "3", open_top: null })).toEqual({ ...EMPTY_TASKS_MONTH, due: 3 });
  });

  it("gives a share only when there is something to divide", () => {
    expect(percent(5, 8)).toBe(63);
    expect(percent(0, 0)).toBeNull();
  });

  it("says the card's words", () => {
    expect(lateWords(0)).toBe("None completed late this month · employees, by primary owner");
    expect(lateWords(2)).toBe("2 completed late this month · employees, by primary owner");
    expect(
      onTimeWords(
        {
          ...EMPTY_TASKS_MONTH,
          onTime: 50,
          ownedCompleted: 56,
          prevOnTime: 21,
          prevOwnedCompleted: 25,
        },
        "Nov",
      ),
    ).toBe("50 of 56 · Nov, same point: 84%");
    expect(onTimeWords(EMPTY_TASKS_MONTH, "Nov")).toBe("Nov, same point: none");
    expect(mostOpenWords([])).toBe("No open tasks");
    expect(
      mostOpenWords([
        { memberId: "a", fullName: "Asha Rao", open: 9 },
        { memberId: "b", fullName: "Ravi", open: 7 },
      ]),
    ).toBe("Most open: Asha Rao 9 · Ravi 7");
  });
});
