import { describe, expect, it } from "vitest";

import { briefStuckWords, clientWorkKey, daysLeftWords, monthKey, stuckKey } from "../domain/brief";
import { EMPTY_BOARD } from "../domain/owner-reports";

describe("the Reports brief's words", () => {
  it("counts the days left with today in, as the pace does", () => {
    expect(daysLeftWords(30)).toBe("30 days left, including today");
    expect(daysLeftWords(2)).toBe("2 days left, including today");
    expect(daysLeftWords(1)).toBe("Last day of the month");
  });

  it("says how many are stuck, nothing, or past the read's limit", () => {
    expect(briefStuckWords(0)).toBe("Nothing stuck over 3 days");
    expect(briefStuckWords(3)).toBe("3 stuck over 3 days");
    expect(briefStuckWords(200)).toBe("200+ stuck over 3 days");
  });
});

describe("the report rows' key numbers", () => {
  it("Client work: done of planned, the five parts adding up to the bar", () => {
    const key = clientWorkKey({
      ...EMPTY_BOARD,
      planned: 10,
      done: 4,
      overdue: 1,
      noDate: 2,
      onTrack: 3,
    });
    expect(key.text).toBe("4 of 10 done");
    expect(key.parts.map((part) => part.part)).toEqual(["done", "overdue", "noDate", "onTrack"]);
    expect(key.parts.reduce((sum, part) => sum + part.share, 0)).toBeCloseTo(100);
    expect(clientWorkKey(EMPTY_BOARD)).toEqual({
      text: "Nothing planned",
      tone: "quiet",
      parts: [],
    });
  });

  it("Where work is stuck: how many wait, red from 5 days, amber below", () => {
    const key = stuckKey([
      { waitingDays: 6 },
      { waitingDays: 4 },
      { waitingDays: 3 },
      { waitingDays: 5 },
    ]);
    expect(key.text).toBe("4 waiting");
    expect(key.parts).toEqual([
      { part: "red", share: 50 },
      { part: "amber", share: 50 },
    ]);
    expect(stuckKey([]).text).toBe("Nothing stuck");
  });

  it("Month: the team's days worked of working days, halves kept", () => {
    const key = monthKey([
      { workingDays: 2, daysWorked: 1.5 },
      { workingDays: 2, daysWorked: 2 },
    ]);
    expect(key.text).toBe("3½ of 4 days worked");
    expect(key.parts).toEqual([{ part: "worked", share: 88 }]);
    expect(monthKey([]).tone).toBe("quiet");
  });
});
