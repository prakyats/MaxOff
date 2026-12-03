import { describe, expect, it } from "vitest";

import { briefStuckWords, daysLeftWords, unplannedWords } from "../domain/brief";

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
