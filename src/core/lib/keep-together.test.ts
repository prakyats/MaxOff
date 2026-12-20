import { describe, expect, it } from "vitest";

import { keepTogether } from "./keep-together";

const N = "\u00a0";

describe("keepTogether (owner's v6.5 walk, 20 Dec 2026)", () => {
  it("keeps a time range whole", () => {
    expect(keepTogether("Meeting 10 – 11 am")).toBe(`Meeting 10${N}–${N}11${N}am`);
    expect(keepTogether("11 am – 1 pm")).toBe(`11${N}am${N}–${N}1${N}pm`);
    expect(keepTogether("10:30 – 11:45 am")).toBe(`10:30${N}–${N}11:45${N}am`);
  });

  it("keeps a lone time and a date whole", () => {
    expect(keepTogether("Free from 2:30 pm")).toBe(`Free from 2:30${N}pm`);
    expect(keepTogether("Leave · Sun 20 – Tue 22 Dec")).toBe(
      `Leave${N}· Sun${N}20 – Tue${N}22${N}Dec`,
    );
    expect(keepTogether("Fri 30 Oct – Mon 2 Nov")).toBe(`Fri${N}30${N}Oct – Mon${N}2${N}Nov`);
  });

  it("never lets a line start with the separator", () => {
    expect(keepTogether("Shoot / Site Visit 6 – 8 pm · booked by you")).toBe(
      `Shoot / Site Visit 6${N}–${N}8${N}pm${N}· booked by you`,
    );
  });

  it("leaves other words alone", () => {
    expect(keepTogether("Free all day")).toBe("Free all day");
    expect(keepTogether("Leave requested")).toBe("Leave requested");
  });
});
