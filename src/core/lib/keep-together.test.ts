import { describe, expect, it } from "vitest";

import { keepTogetherParts } from "./keep-together";

const N = "\u00a0";
const whole = (parts: ReturnType<typeof keepTogetherParts>) =>
  parts.filter((part) => part.whole).map((part) => part.text);

describe("keepTogetherParts (owner's v6.5 walk, 20 Dec 2026)", () => {
  it("keeps a time range whole", () => {
    expect(whole(keepTogetherParts("Meeting 10 – 11 am"))).toEqual(["10 – 11 am"]);
    expect(whole(keepTogetherParts("11 am – 1 pm"))).toEqual(["11 am – 1 pm"]);
    expect(whole(keepTogetherParts("10:30 – 11:45 am"))).toEqual(["10:30 – 11:45 am"]);
  });

  it("keeps a lone time and each date whole, a date range breaking only around its dash", () => {
    expect(whole(keepTogetherParts("Free from 2:30 pm"))).toEqual(["2:30 pm"]);
    expect(whole(keepTogetherParts("Leave · Sun 20 – Tue 22 Dec"))).toEqual([
      "Sun 20",
      "Tue 22 Dec",
    ]);
  });

  it("never lets a line start with the separator, and keeps the words", () => {
    const parts = keepTogetherParts("Next: Mon 21 · Meeting 3 – 4 pm · booked by Owner");
    expect(parts.map((part) => part.text).join("")).toBe(
      `Next: Mon 21${N}· Meeting 3 – 4 pm${N}· booked by Owner`,
    );
    expect(whole(parts)).toEqual(["Mon 21", "3 – 4 pm"]);
  });

  it("leaves other words as they are", () => {
    expect(keepTogetherParts("Free all day")).toEqual([{ text: "Free all day", whole: false }]);
  });
});
