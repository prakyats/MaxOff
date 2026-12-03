import { describe, expect, it } from "vitest";

import { formatRupees, formatRupeesShort } from "./rupees";

describe("formatRupees", () => {
  it("keeps whole rupees whole and shows paise with two digits, Indian grouping", () => {
    expect(formatRupees(1200)).toBe("₹1,200");
    expect(formatRupees(42.5)).toBe("₹42.50");
    expect(formatRupees(150000)).toBe("₹1,50,000");
  });

  it("reads zero and lakhs of rupees the Indian way", () => {
    expect(formatRupees(0)).toBe("₹0");
    expect(formatRupees(1250000)).toBe("₹12,50,000");
    expect(formatRupees(99.05)).toBe("₹99.05");
  });
});

describe("formatRupeesShort (v3.4 part 2)", () => {
  it("reads rupees, thousands, lakh and crore, one decimal at most", () => {
    expect(formatRupeesShort(850)).toBe("₹850");
    expect(formatRupeesShort(42_000)).toBe("₹42k");
    expect(formatRupeesShort(42_500)).toBe("₹42.5k");
    expect(formatRupeesShort(3_10_000)).toBe("₹3.1 L");
    expect(formatRupeesShort(4_60_000)).toBe("₹4.6 L");
    expect(formatRupeesShort(1_20_00_000)).toBe("₹1.2 Cr");
    expect(formatRupeesShort(0)).toBe("₹0");
    expect(formatRupeesShort(-42_000)).toBe("−₹42k");
  });

  it("takes two decimals where a row asks (Revenue's months), never a trailing zero", () => {
    expect(formatRupeesShort(6_55_000, 2)).toBe("₹6.55 L");
    expect(formatRupeesShort(4_10_000, 2)).toBe("₹4.1 L");
    expect(formatRupeesShort(6_00_000, 2)).toBe("₹6 L");
  });
});
