import { describe, expect, it } from "vitest";

import { heldEmailLines, heldEmailsWords, type HeldEmails } from "./held-emails";

const held = (over: Partial<HeldEmails> = {}): HeldEmails => ({
  today: { orgCap: 0, memberCap: 0 },
  yesterday: { orgCap: 0, memberCap: 0 },
  ...over,
});

describe("the emails held back (Settings → Notifications)", () => {
  it("counts them in plain words, one or more", () => {
    expect(heldEmailsWords(1)).toBe("1 email held back");
    expect(heldEmailsWords(3)).toBe("3 emails held back");
  });

  it("says nothing when none were held", () => {
    expect(heldEmailLines(held())).toEqual([]);
  });

  it("names the per-person limit and where to change it", () => {
    expect(heldEmailLines(held({ today: { orgCap: 0, memberCap: 1 } }))).toEqual([
      {
        day: "today",
        title: "1 email held back today",
        reason: "By the per-person limit (change it in Thresholds)",
      },
    ]);
  });

  it("says the email plan's limit can't be changed here", () => {
    expect(heldEmailLines(held({ yesterday: { orgCap: 4, memberCap: 0 } }))).toEqual([
      {
        day: "yesterday",
        title: "4 emails held back yesterday",
        reason: "By the email plan's limit, which can't be changed here",
      },
    ]);
  });

  it("gives each limit its count when both held some, and each day its own line, today first", () => {
    expect(
      heldEmailLines({
        today: { orgCap: 1, memberCap: 2 },
        yesterday: { orgCap: 0, memberCap: 5 },
      }),
    ).toEqual([
      {
        day: "today",
        title: "3 emails held back today",
        reason:
          "2 by the per-person limit (change it in Thresholds) · 1 by the email plan's, which can't be changed here",
      },
      {
        day: "yesterday",
        title: "5 emails held back yesterday",
        reason: "By the per-person limit (change it in Thresholds)",
      },
    ]);
  });
});
