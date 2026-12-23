import { describe, expect, it } from "vitest";

import { boardByAdmin, EMPTY_ADMIN_FACTS } from "../domain/owner-reports";
import { savedClientWork, savedPeople } from "../domain/report-rows";

/** The rows as `app.month_snapshot_reports` stores them (DATA-MODEL §9a `people`, `client_work`). */
const PERSON = {
  member_id: "p1",
  full_name: "Kiran Rao",
  engagement: "permanent",
  status: "active",
  due: 9,
  due_done: 8,
  owned_completed: 8,
  on_time: 7,
  completed_late: 1,
  helped: 2,
  revision_loops: 1,
  hand_in_hours: 79.5,
  noted_in_hours: null,
  open_now: 2,
  overdue_now: 1,
};
const LATE = {
  task_id: "t1",
  title: "Spa walkthrough edit",
  primary_owner_id: "p1",
  type_name: "Normal",
  client_name: null,
  due_at: "2026-11-28T12:30:00+00:00",
  handed_in_at: null,
  open: true,
  late_reason: null,
};
const CLIENT = {
  client_id: "c1",
  client_name: "Coral Lane Café",
  admin_id: "a1",
  admin_name: "Asha Nair",
  active: true,
  planned: 6,
  done: 5,
  overdue: 1,
  no_date: 0,
  held: 0,
  on_track: 0,
  done_on_time: 4,
  overdue_earlier: 2,
  oldest_overdue_days: 12,
  due_so_far: 6,
  projects_completed: 1,
  prev_planned: 6,
  prev_done: 6,
  prev_done_on_time: 5,
  prev_open: 0,
  stuck: 1,
  sent_back: 1,
  on_board: true,
};

describe("a closed month's Tasks by person (22 Dec 2026)", () => {
  it("is read back as the live rows are", () => {
    const { rows, late } = savedPeople({ rows: [PERSON], late: [LATE] });
    expect(rows).toEqual([
      {
        memberId: "p1",
        fullName: "Kiran Rao",
        engagement: "permanent",
        due: 9,
        dueDone: 8,
        ownedCompleted: 8,
        onTime: 7,
        completedLate: 1,
        helped: 2,
        revisionLoops: 1,
        handInHours: 79.5,
        notedInHours: null,
        openNow: 2,
        overdueNow: 1,
      },
    ]);
    expect(late).toEqual([
      {
        taskId: "t1",
        title: "Spa walkthrough edit",
        primaryOwnerId: "p1",
        typeName: "Normal",
        clientName: null,
        dueAt: "2026-11-28T12:30:00+00:00",
        handedInAt: null,
        open: true,
        lateReason: null,
      },
    ]);
  });

  it("refuses a shape it does not read, without repeating a name", () => {
    expect(() => savedPeople({ rows: [{ ...PERSON, due: "nine" }], late: [] })).toThrow(
      "A closed month's Tasks by person couldn't be read.",
    );
    expect(() => savedPeople({ rows: [] })).toThrow(
      "A closed month's Tasks by person couldn't be read.",
    );
  });
});

describe("a closed month's Client work (22 Dec 2026)", () => {
  const report = {
    clients: [
      CLIENT,
      { ...CLIENT, client_id: "c2", admin_id: null, admin_name: null, planned: 0, on_board: false },
    ],
    admins: [
      { admin_id: "a1", sent_back: 1, approve_median_hours: 5.5, overdue_earlier: 2 },
      { admin_id: null, sent_back: 0, approve_median_hours: null, overdue_earlier: 0 },
    ],
  };

  it("gives By client every client, and By Admin those its own list has", () => {
    const { rows, board } = savedClientWork(report);
    expect(rows.map((row) => row.clientId)).toEqual(["c1", "c2"]);
    expect(rows[0]).toMatchObject({
      clientName: "Coral Lane Café",
      adminName: "Asha Nair",
      planned: 6,
      done: 5,
      overdue: 1,
      overdueOutside: 2,
      prevDoneOnTime: 5,
      stuck: 1,
      sentBack: 1,
      // The longest wait is on the client's page, which is always live.
      stuckOldestDays: null,
      stuckOldestStage: null,
    });
    expect(board.map((client) => client.clientId)).toEqual(["c1"]);
    expect(board[0]).toMatchObject({ adminId: "a1", planned: 6, done: 5, overdue: 1 });
  });

  it("judges a card by the month and what was overdue from before it, never by what comes after", () => {
    const status = (over: object) => {
      const { board } = savedClientWork({ clients: [{ ...CLIENT, ...over }], admins: [] });
      return boardByAdmin(board, () => "Asha Nair")[0]?.status;
    };
    expect(status({})).toBe("behind");
    expect(status({ overdue: 0 })).toBe("behind");
    expect(status({ overdue: 0, overdue_earlier: 0 })).toBe("on-track");
    // A row that also says what was due soon, or overdue later, changes nothing.
    const later = { overdue: 0, overdue_earlier: 0, due_next_3_days: 4, overdue_outside: 3 };
    expect(status(later)).toBe("on-track");
    expect(savedClientWork({ clients: [CLIENT], admins: [] }).board[0]).toMatchObject({
      overdueOutside: 2,
      dueNext3Days: 0,
    });
  });

  it("names an Admin as the month did", () => {
    expect([...savedClientWork(report).adminNames]).toEqual([["a1", "Asha Nair"]]);
  });

  it("keeps a card's facts of the month, and nothing that asks for action today", () => {
    expect(savedClientWork(report).facts).toEqual([
      {
        ...EMPTY_ADMIN_FACTS,
        adminId: "a1",
        sentBack: 1,
        approveMedianHours: 5.5,
        overdueEarlier: 2,
      },
      { ...EMPTY_ADMIN_FACTS, adminId: null },
    ]);
  });

  it("refuses a shape it does not read, without repeating a name", () => {
    expect(() => savedClientWork({ clients: [{ client_id: "c1" }], admins: [] })).toThrow(
      "A closed month's Client work couldn't be read.",
    );
  });
});
