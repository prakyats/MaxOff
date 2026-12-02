import { describe, expect, it } from "vitest";

import { briefStuckWords, daysLeftWords } from "../domain/brief";

describe("the Reports brief's words", () => {
  it("counts the days left in the month, one or many", () => {
    expect(daysLeftWords(1, "December")).toBe("1 day left in December");
    expect(daysLeftWords(30, "December")).toBe("30 days left in December");
  });

  it("says how many are stuck, nothing, or past the read's limit", () => {
    expect(briefStuckWords(0)).toBe("Nothing stuck over 3 days");
    expect(briefStuckWords(3)).toBe("3 stuck over 3 days");
    expect(briefStuckWords(200)).toBe("200+ stuck over 3 days");
  });
});
