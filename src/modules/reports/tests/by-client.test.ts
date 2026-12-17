import { describe, expect, it } from "vitest";

import {
  byNeed,
  type ClientRow,
  EMPTY_BOARD,
  isNothingPlanned,
  nothingPlannedCount,
  projectKindWords,
  rowKey,
  sentBackWords,
  stuckHereWords,
  sumBoard,
} from "../domain/owner-reports";

const row = (name: string, over: Partial<ClientRow> = {}): ClientRow => ({
  ...EMPTY_BOARD,
  clientId: name,
  clientName: name,
  adminId: null,
  adminName: null,
  active: true,
  planned: 4,
  done: 2,
  onTrack: 2,
  stuck: 0,
  stuckOldestDays: null,
  stuckOldestStage: null,
  sentBack: 0,
  ...over,
});

describe("Client work · By client (v3.9, locked 3 Dec 2026)", () => {
  it("orders by need: overdue ↓ → nothing planned → no date ↓ → stuck ↓ → name", () => {
    const rows = [
      row("Zeta"),
      row("Alpha", { stuck: 1 }),
      row("Beta", { stuck: 3 }),
      row("Gamma", { noDate: 1, onTrack: 1 }),
      row("Delta", { noDate: 2, onTrack: 0 }),
      row("Empty", { planned: 0, done: 0, onTrack: 0 }),
      row("One overdue", { overdue: 1, onTrack: 1 }),
      row("Three overdue", { overdue: 3, onTrack: 0, planned: 5 }),
      row("Apple"),
    ];
    expect(byNeed(rows).map((client) => client.clientName)).toEqual([
      "Three overdue",
      "One overdue",
      "Empty",
      "Delta",
      "Gamma",
      "Beta",
      "Alpha",
      "Apple",
      "Zeta",
    ]);
  });

  it("an inactive client with nothing planned is not 'nothing planned' (the landing's rule)", () => {
    const paused = row("Paused", { active: false, planned: 0, done: 0, onTrack: 0 });
    expect(isNothingPlanned(paused)).toBe(false);
    expect(rowKey(paused)).toEqual({ text: "Nothing planned", tone: "quiet" });
    expect(byNeed([row("A"), paused]).map((client) => client.clientName)).toEqual(["A", "Paused"]);
  });

  it("each row's key: the worst thing first, red only for overdue", () => {
    expect(rowKey(row("x", { planned: 0, done: 0, onTrack: 0 }))).toEqual({
      text: "Nothing planned",
      tone: "warn",
    });
    expect(rowKey(row("x", { overdue: 3, noDate: 1 }))).toEqual({ text: "3 overdue", tone: "bad" });
    expect(rowKey(row("x", { noDate: 2 }))).toEqual({ text: "2 no date", tone: "warn" });
    expect(rowKey(row("x", { held: 3, onTrack: 1 }))).toEqual({ text: "3 on hold", tone: "quiet" });
    expect(rowKey(row("x"))).toEqual({ text: "2 on track", tone: "quiet" });
    expect(rowKey(row("x", { done: 4, onTrack: 0 }))).toEqual({ text: "All done", tone: "good" });
  });

  it("the tiles are the sum of the rows, and the landing's 'nothing planned' is their count", () => {
    const rows = [
      row("A", { planned: 10, done: 4, overdue: 3, noDate: 1, onTrack: 2, doneOnTime: 3 }),
      row("B", { planned: 6, done: 6, onTrack: 0, doneOnTime: 6 }),
      row("C", { planned: 0, done: 0, onTrack: 0 }),
      row("D", { planned: 0, done: 0, onTrack: 0, active: false }),
    ];
    const total = sumBoard(rows);
    expect([total.planned, total.done, total.overdue, total.noDate, total.doneOnTime]).toEqual([
      16, 10, 3, 1, 9,
    ]);
    expect(total.done + total.overdue + total.noDate + total.onTrack + total.held).toBe(
      total.planned,
    );
    expect(nothingPlannedCount(rows)).toBe(1);
  });

  it("the client page's lines say what they count, with a quiet line for nothing", () => {
    expect(stuckHereWords(row("x"))).toEqual({ text: "Nothing stuck over 3 days", quiet: true });
    expect(
      stuckHereWords(
        row("x", { stuck: 2, stuckOldestDays: 4.6, stuckOldestStage: "Client review" }),
      ),
    ).toEqual({ text: "2 stuck here · oldest 4 days at Client review", quiet: false });
    expect(sentBackWords(0, "this month").text).toBe("Not sent back this month");
    expect(sentBackWords(1, "this month").text).toBe("Sent back once this month");
    expect(sentBackWords(3, "in November 2026").text).toBe("Sent back 3 times in November 2026");
  });

  it("a project's kind in words", () => {
    expect(projectKindWords({ recurrence: "monthly", deliveryDate: null })).toBe("Monthly");
    // Locked drawing (page 4): "Monthly · December 2026".
    expect(projectKindWords({ recurrence: "monthly", deliveryDate: null }, "December 2026")).toBe(
      "Monthly · December 2026",
    );
    expect(
      projectKindWords({ recurrence: "one_time", deliveryDate: "2026-12-22" }, "December 2026"),
    ).toBe("One-time · delivery 22 Dec");
    expect(projectKindWords({ recurrence: "weekly", deliveryDate: "2026-12-22" })).toBe("Weekly");
    expect(projectKindWords({ recurrence: "one_time", deliveryDate: "2026-12-22" })).toBe(
      "One-time · delivery 22 Dec",
    );
    expect(projectKindWords({ recurrence: "one_time", deliveryDate: null })).toBe(
      "One-time · no delivery date",
    );
  });
});
