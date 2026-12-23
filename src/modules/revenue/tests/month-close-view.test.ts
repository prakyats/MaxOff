import { describe, expect, it } from "vitest";

import { type MonthCloseRead, toMonthCloseStates, type WaitingList } from "../domain/month-close";
import {
  changeRows,
  claimsLine,
  laterWorkLine,
  closeButtonLabel,
  closedLine,
  closeLink,
  monthRowState,
  monthCloseView,
  noteProblem,
  parseCloseMonth,
  reportRows,
  savedMonthRows,
  savedReportLine,
  totalRows,
  versionRows,
  waitingBars,
  waitingRows,
} from "../domain/month-close-view";
import type { MonthTotalsRow } from "../domain/revenue";

const SEPT = "2026-09-01";

const waiting = (counts: Partial<WaitingList> = {}): WaitingList => ({
  attendance: 0,
  leave: 0,
  leavingEarly: 0,
  extraWork: 0,
  expenseClaims: 0,
  openWork: 0,
  carryDecisions: 0,
  noAmount: 0,
  readyToComplete: 0,
  total: 0,
  claimsUntil: "2026-10-05",
  claimsOpen: false,
  ...counts,
});

const read = (over: Partial<MonthCloseRead>): MonthCloseRead => ({
  month: SEPT,
  monthName: "September 2026",
  closed: false,
  canClose: true,
  cannotClose: null,
  waiting: waiting(),
  latest: null,
  versions: [],
  changedSinceClose: null,
  changedReports: null,
  ...over,
});

const v1 = {
  id: "v1",
  version: 1,
  // 3 Oct 2026, 10:00 IST.
  closedAt: "2026-10-03T04:30:00+00:00",
  closedById: "o",
  closedByName: "Asha",
  correctsId: null,
  note: null,
};
const v2 = {
  ...v1,
  id: "v2",
  version: 2,
  closedAt: "2026-10-05T04:30:00+00:00",
  correctsId: "v1",
  note: "Reel 3 was reopened after the close.",
};

describe("the close screen's address", () => {
  it("takes YYYY-MM and nothing else", () => {
    expect(parseCloseMonth("2026-09")).toBe(SEPT);
    expect(parseCloseMonth("2026-13")).toBeNull();
    expect(parseCloseMonth("2026-09-01")).toBeNull();
    expect(parseCloseMonth(undefined)).toBeNull();
  });
});

describe("the waiting list", () => {
  it("lists only the kinds with something waiting, in §7.2's order, each with where to settle it", () => {
    const rows = waitingRows(
      waiting({ readyToComplete: 1, attendance: 3, carryDecisions: 2, noAmount: 1, total: 7 }),
      SEPT,
    );
    expect(rows.map((row) => [row.label, row.count, row.href])).toEqual([
      ["Attendance", 3, "/approvals?all=attendance"],
      ["Carry decisions", 2, "/clients/items/decide"],
      ["No amount set", 1, "/reports/revenue?month=2026-09"],
      ["Ready to complete", 1, "/reports/revenue?month=2026-09"],
    ]);
    expect(rows.every((row) => row.meaning.endsWith("."))).toBe(true);
  });

  it("draws a bar per kind with a count, its height its share of the largest (locked page 12)", () => {
    const rows = waitingRows(
      waiting({ attendance: 1, expenseClaims: 2, openWork: 3, noAmount: 1, total: 7 }),
      SEPT,
    );
    const { bars, label } = waitingBars(rows);
    expect(bars.map((bar) => [bar.short, bar.count, bar.height])).toEqual([
      ["Attendance", 1, 33],
      ["Claims", 2, 67],
      ["Open work", 3, 100],
      ["No amount", 1, 33],
    ]);
    expect(label).toBe("Attendance 1, Claims 2, Open work 3, No amount 1");
    expect(waitingBars([])).toEqual({ bars: [], label: "" });
  });

  it("words the button by the total (decision 16)", () => {
    expect(closeButtonLabel(SEPT, 0)).toBe("Close September");
    expect(closeButtonLabel(SEPT, 1)).toBe("Close September with 1 thing still waiting");
    expect(closeButtonLabel(SEPT, 4)).toBe("Close September with 4 things still waiting");
  });

  it("says the expense claims line only until the 5th", () => {
    expect(claimsLine(waiting({ claimsOpen: true }), SEPT)).toBe(
      "Expense claims for September can still be added until 5 Oct.",
    );
    expect(claimsLine(waiting({ claimsOpen: false }), SEPT)).toBeNull();
  });

  it("says where work due after the month stays, whatever the month's length", () => {
    const line = (month: string, today: string) => laterWorkLine(month, today);
    expect(line("2026-12-01", "2027-01-06")).toBe("Work due after 31 Dec stays in January.");
    expect(line("2026-11-01", "2026-12-31")).toBe("Work due after 30 Nov stays in December.");
    expect(line("2027-02-01", "2027-03-01")).toBe("Work due after 28 Feb stays in March.");
    expect(line("2028-02-01", "2028-03-01")).toBe("Work due after 29 Feb stays in March.");
  });

  it("names no month when more than one has passed since", () => {
    expect(laterWorkLine("2026-10-01", "2026-12-22")).toBe(
      "Work due after 31 Oct stays in its own month.",
    );
    expect(laterWorkLine("2025-12-01", "2026-12-22")).toBe(
      "Work due after 31 Dec stays in its own month.",
    );
  });
});

describe("the screen's state", () => {
  it("an open month: the rows, the claims line and the button", () => {
    const view = monthCloseView(
      read({ waiting: waiting({ leave: 2, expenseClaims: 2, total: 4, claimsOpen: true }) }),
    );
    expect(view.state).toBe("open");
    if (view.state !== "open") return;
    expect(view.button).toBe("Close September with 4 things still waiting");
    expect(view.waiting.map((row) => row.key)).toEqual(["leave", "expenseClaims"]);
    expect(view.claims).toMatch(/until 5 Oct\.$/);
  });

  it("a month that cannot be closed gives the function's reason and no button", () => {
    const view = monthCloseView(
      read({
        canClose: false,
        waiting: null,
        cannotClose: { reason: "nothing_to_close", message: "Nothing to close." },
      }),
    );
    expect(view).toEqual({ state: "cannot", message: "Nothing to close." });
    const notEnded = monthCloseView(
      read({
        canClose: false,
        cannotClose: { reason: "not_ended", message: "November 2026 hasn't ended yet." },
      }),
    );
    expect(notEnded).toEqual({ state: "cannot", message: "November 2026 hasn't ended yet." });
  });

  it("a closed month: Closed 3 Oct · v2, the versions newest first, the next version", () => {
    const view = monthCloseView(
      read({
        closed: true,
        canClose: false,
        waiting: null,
        cannotClose: { reason: "closed", message: "September 2026 is already closed." },
        versions: [v1, v2],
        changedSinceClose: { lines: [], totals: [] },
      }),
    );
    expect(view.state).toBe("closed");
    if (view.state !== "closed") return;
    expect(view.closed).toBe("Closed 3 Oct · v2");
    expect(view.nextVersion).toBe(3);
    expect(view.versions).toEqual([
      {
        id: "v2",
        title: "v2 · Corrected 5 Oct",
        note: "Corrected: Reel 3 was reopened after the close.",
        by: "By the Owner",
      },
      { id: "v1", title: "v1 · Closed 3 Oct", note: null, by: "By the Owner" },
    ]);
  });

  it("the Revenue header's link: no link before the first priced month (Nothing to close.)", () => {
    expect(closeLink("2026-08-01", [], SEPT)).toBeNull();
    expect(closeLink(SEPT, [], null)).toBeNull();
    // A closed month keeps its link whatever the first priced month says now.
    expect(closeLink("2026-08-01", [v1], SEPT)?.label).toBe("Closed 3 Oct · v1");
    expect(closeLink("2026-08-01", [v1], null)?.closed).toBe(true);
  });

  it("the Revenue header's link: Close month, or Closed 3 Oct · v1", () => {
    expect(closeLink(SEPT, [], SEPT)).toEqual({
      href: "/reports/close/2026-09",
      label: "Close month",
      closed: false,
    });
    expect(closeLink(SEPT, [], "2026-08-01")?.label).toBe("Close month");
    expect(closeLink(SEPT, [v1], SEPT)).toEqual({
      href: "/reports/close/2026-09",
      label: "Closed 3 Oct · v1",
      closed: true,
    });
    expect(closedLine([])).toBeNull();
    expect(versionRows([{ ...v1, closedByName: null }])[0]?.by).toBe("By the Owner");
  });
});

describe("Changed since close in words", () => {
  it("a reopened deliverable names who did it, in rupees before → after", () => {
    const [row] = changeRows([
      {
        kind: "changed",
        line: "item",
        id: "i3",
        cycleId: "c1",
        what: "Reel 3 · Monthly posts",
        before: { value: 5000, achieved: true, in_potential: true, closed_not_achieved: false },
        after: { value: 5000, achieved: false, in_potential: true, closed_not_achieved: false },
        cause: { action: "reopened", byId: "a", byName: "Ravi", at: "2026-10-04T05:00:00Z" },
      },
    ]);
    expect(row).toEqual({
      key: "item:i3",
      what: "Reel 3 · Monthly posts",
      detail: "Reopened by Ravi",
      figures: ["Achieved ₹5,000 → ₹0"],
    });
  });

  it("a deliverable without an amount says so when it was done since, not ₹0 → ₹0", () => {
    const line = (value: number | null) => ({
      kind: "changed" as const,
      line: "item" as const,
      id: "i4",
      cycleId: "c1",
      what: "Reel 4 · Monthly posts",
      before: { value, achieved: false, in_potential: true, closed_not_achieved: false },
      after: { value, achieved: true, in_potential: true, closed_not_achieved: false },
      cause: null,
    });
    expect(changeRows([line(null)])[0]?.figures).toEqual(["Achieved ₹0 → Not priced"]);
    expect(changeRows([line(0)])[0]?.figures).toEqual(["Achieved ₹0 → Not billable"]);
    expect(changeRows([line(5000)])[0]?.figures).toEqual(["Achieved ₹0 → ₹5,000"]);
  });

  it("an added or a removed line without an amount achieved ₹0: nothing moved from one to the other", () => {
    const side = { value: null, achieved: true, in_potential: true, closed_not_achieved: false };
    const line = (before: typeof side | null, after: typeof side | null) =>
      changeRows([
        {
          kind: before ? ("removed" as const) : ("added" as const),
          line: "item" as const,
          id: "i5",
          cycleId: "c1",
          what: "Reel 5 · Monthly posts",
          before,
          after,
          cause: null,
        },
      ])[0]?.figures;
    expect(line(null, side)).toEqual(["Value Not priced", "Achieved ₹0"]);
    expect(line(side, null)).toEqual(["Value was Not priced", "Achieved was ₹0"]);
  });

  it("a line with no cause whose amount stayed says Figures changed, with no name, and only the figures that moved", () => {
    const [row] = changeRows([
      {
        kind: "changed",
        line: "cycle",
        id: "c1",
        cycleId: null,
        what: "Monthly posts · First client · September 2026",
        before: {
          amount: 30000,
          potential: 30000,
          achieved: 10000,
          remaining: 20000,
          closed_not_achieved: 0,
        },
        after: {
          amount: 30000,
          potential: 30000,
          achieved: 5000,
          remaining: 25000,
          closed_not_achieved: 0,
        },
        cause: null,
      },
    ]);
    expect(row?.detail).toBe("Figures changed");
    expect(row?.figures).toEqual(["Achieved ₹10,000 → ₹5,000", "Remaining ₹20,000 → ₹25,000"]);
  });

  it("a line whose own amount moved says Amount changed (a cycle, an advance)", () => {
    const figures = { potential: 30000, achieved: 0, remaining: 30000, closed_not_achieved: 0 };
    const rows = changeRows([
      {
        kind: "changed",
        line: "cycle",
        id: "c2",
        cycleId: null,
        what: "Monthly posts · First client · October 2026",
        before: { amount: 30000, ...figures },
        after: { amount: 35000, ...figures, potential: 35000, remaining: 35000 },
        cause: null,
      },
      {
        kind: "changed",
        line: "advance_received",
        id: "a2",
        cycleId: null,
        what: "Advance received · Launch film",
        before: { amount: 20000 },
        after: { amount: 25000 },
        cause: null,
      },
    ]);
    expect(rows.map((row) => row.detail)).toEqual(["Amount changed", "Amount changed"]);
  });

  it("an added line, a removed advance, an unpriced value and the totals", () => {
    const rows = changeRows([
      {
        kind: "added",
        line: "project",
        id: "p9",
        cycleId: null,
        what: "Launch film · First client",
        before: null,
        after: { amount: null, potential: 0, achieved: 0, remaining: 0, closed_not_achieved: 0 },
        cause: null,
      },
      {
        kind: "removed",
        line: "advance_received",
        id: "a1",
        cycleId: null,
        what: "Advance received · Launch film",
        before: { amount: 20000 },
        after: null,
        cause: null,
      },
      {
        kind: "changed",
        line: "item",
        id: "i4",
        cycleId: "c1",
        what: "Extra · Monthly posts",
        before: { value: null, achieved: false, in_potential: false, closed_not_achieved: false },
        after: { value: 2718, achieved: false, in_potential: true, closed_not_achieved: false },
        cause: null,
      },
    ]);
    expect(rows.map((row) => [row.detail, row.figures])).toEqual([
      ["Added since the close", ["Amount No amount set", "Potential ₹0"]],
      ["No longer in the month", ["Received was ₹20,000"]],
      ["Amount changed", ["Value Not priced → ₹2,718", "Now in Potential"]],
    ]);
    expect(totalRows([{ key: "achieved", before: 10000, after: 5000 }])).toEqual([
      { key: "achieved", text: "Achieved ₹10,000 → ₹5,000" },
    ]);
  });
});

describe("the correction note", () => {
  it("is 10 to 500 characters, trimmed, said in the function's words", () => {
    expect(noteProblem("   short   ")).toBe("Write a note of 10 to 500 characters.");
    expect(noteProblem("1234567890")).toBeNull();
    expect(noteProblem(`  ${"x".repeat(500)}  `)).toBeNull();
    expect(noteProblem("x".repeat(501))).toBe("Write a note of 10 to 500 characters.");
  });
});

describe("a Revenue month row's close state (locked page 11)", () => {
  const states = toMonthCloseStates({
    first_priced_month: "2026-08-01",
    months: [
      {
        month: "2026-10-01",
        version: 2,
        first_closed_at: "2026-11-04T05:00:00Z",
        potential: 190000,
        achieved: 172400,
      },
    ],
  });
  const NOW = "2026-12-01";

  it("says So far for this month, and the close state of an ended one", () => {
    expect(monthRowState("2026-12-01", NOW, states)).toEqual({
      text: "So far",
      tone: "neutral",
      key: "so-far",
    });
    expect(monthRowState("2026-10-01", NOW, states)).toEqual({
      text: "Closed 4 Nov · v2",
      tone: "neutral",
      key: "closed",
    });
    expect(monthRowState("2026-11-01", NOW, states)).toEqual({
      text: "Not closed",
      tone: "attention",
      key: "not-closed",
    });
    expect(monthRowState("2026-08-01", NOW, states)?.key).toBe("not-closed");
  });

  it("says nothing before the first priced month, for a later month, or without the states", () => {
    expect(monthRowState("2026-07-01", NOW, states)).toBeNull();
    expect(monthRowState("2027-01-01", NOW, states)).toBeNull();
    expect(monthRowState("2026-11-01", NOW, null)).toBeNull();
    expect(monthRowState("2026-12-01", NOW, null)?.text).toBe("So far");
    const nothingPriced = toMonthCloseStates({ first_priced_month: null, months: [] });
    expect(monthRowState("2026-11-01", NOW, nothingPriced)).toBeNull();
  });

  it("shows a closed month at its saved Potential and Achieved, the others as read", () => {
    const totals = { remaining: 1, closedNotAchieved: 2 } as MonthTotalsRow["totals"];
    const rows: MonthTotalsRow[] = [
      { month: "2026-10-01", totals: { ...totals, potential: 190000, achieved: 166400 } },
      { month: "2026-11-01", totals: { ...totals, potential: 50000, achieved: 10000 } },
    ];
    const shown = savedMonthRows(rows, states);
    expect(shown[0]).toEqual({
      month: "2026-10-01",
      totals: { ...totals, potential: 190000, achieved: 172400 },
    });
    expect(shown[1]).toBe(rows[1]);
    // The states could not be read: the rows as they are, as their close words are left out.
    expect(savedMonthRows(rows, null)).toEqual(rows);
  });

  it("refuses an answer it does not read, without repeating it", () => {
    expect(() => toMonthCloseStates({ months: "x" })).toThrow(
      "The months' close states couldn't be read.",
    );
  });
});

describe("a closed month's line on Month, Tasks by person and Client work (22 Dec 2026)", () => {
  // 2 Dec 2026, 10:00 IST.
  const saved = { version: 1, savedAt: "2026-12-02T04:30:00+00:00", report: [] };

  it("says the close's day, or the latest correction's, whose figures they are", () => {
    expect(savedReportLine(saved)).toBe("Closed 2 Dec · saved figures");
    expect(savedReportLine({ ...saved, version: 3, savedAt: "2026-12-08T04:30:00+00:00" })).toBe(
      "Corrected 8 Dec · saved figures",
    );
  });

  it("gives the day in IST: a close at 23:30 UTC on the 1st is the 2nd's", () => {
    expect(savedReportLine({ ...saved, savedAt: "2026-12-01T23:30:00+00:00" })).toBe(
      "Closed 2 Dec · saved figures",
    );
  });

  it("says live figures when that version did not keep the reports", () => {
    expect(savedReportLine({ ...saved, report: null })).toBe("Closed 2 Dec · live figures");
  });
});

describe("who moved since the close (22 Dec 2026)", () => {
  const one = (name: string | null, id = name ?? "x") => ({ id, name });

  it("is a row for each report that moved, in the pages' order, people by first name", () => {
    expect(
      reportRows({
        client_work: [one("Coral Lane Café")],
        people: [one("Arjun Fernandes"), one("Kiran Rao")],
        team: [one("Arjun Fernandes")],
      }),
    ).toEqual([
      { key: "team", name: "Month", who: "Arjun" },
      { key: "people", name: "Tasks by person", who: "Arjun, Kiran" },
      { key: "client_work", name: "Client work", who: "Coral Lane Café" },
    ]);
    expect(reportRows({ team: [], people: [], client_work: [] })).toEqual([]);
  });

  it("tells two people of one first name apart, and names nobody it doesn't know", () => {
    const rows = reportRows({
      team: [one("Ravi Kumar"), one("Ravi Subramaniam"), one("Sana Qureshi"), one(null)],
      people: [],
      client_work: [],
    });
    expect(rows[0]?.who).toBe("Ravi K, Ravi S, Sana, Someone");
  });

  it("names five and counts the rest; six are all named", () => {
    const people = ["Asha", "Divya", "Joel", "Kiran", "Meera", "Sana", "Vikram"].map((n) => one(n));
    const who = (count: number) =>
      reportRows({ team: people.slice(0, count), people: [], client_work: [] })[0]?.who;
    expect(who(6)).toBe("Asha, Divya, Joel, Kiran, Meera, Sana");
    expect(who(7)).toBe("Asha, Divya, Joel, Kiran, Meera and 2 more");
  });

  it("says once when the close did not keep them, and does not count it as a change", () => {
    const rows = reportRows(null);
    expect(rows).toEqual([
      {
        key: "not-saved",
        name: "Month, Tasks by person, Client work",
        who: "Not saved with this close. Correct saves them.",
      },
    ]);
    const closed = { closed: true, canClose: false, versions: [v1] };
    expect(monthCloseView(read({ ...closed, changedReports: null }))).toMatchObject({
      moved: 0,
      reports: rows,
    });
    expect(
      monthCloseView(
        read({
          ...closed,
          changedReports: { team: [one("Arjun Fernandes")], people: [], client_work: [] },
        }),
      ),
    ).toMatchObject({ moved: 1, reports: [{ name: "Month", who: "Arjun" }] });
  });
});
