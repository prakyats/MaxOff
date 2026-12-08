import { describe, expect, it } from "vitest";

import {
  briefStuckWords,
  clockCaption,
  daysLeftWords,
  unplannedWords,
  workingDaysLeftWords,
} from "../domain/brief";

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

describe("the Work card's unplanned row (v3.7)", () => {
  it("counts the Active clients with nothing planned, or keeps its place with a quiet line", () => {
    expect(unplannedWords(0)).toBe("Every active client has work planned");
    expect(unplannedWords(1)).toBe("1 client with nothing planned");
    expect(unplannedWords(3)).toBe("3 clients with nothing planned");
  });
});

describe("the Work card's working days (corrected locked design, 3 Dec 2026)", () => {
  it("says the working days left including today, then the last, then none", () => {
    expect(workingDaysLeftWords(12)).toBe("12 working days left, including today");
    expect(workingDaysLeftWords(1)).toBe("Last working day of the month");
    expect(workingDaysLeftWords(0)).toBe("No working days left this month");
    expect(clockCaption(56, 48)).toBe("56% of working days gone · 48% done");
  });
});
