import { describe, expect, it } from "vitest";

import { approveHoldKey, reviewHoldKey } from "./approval-hold";

const ROW = {
  id: "4a0c6c0e-6f1a-4c0e-9d55-1f2f4f1f0a11",
  title: "Asha Rao",
  subtitle: "Leave · Thu 8 Oct",
  chip: { status: "submitted", label: "Waiting" },
};

describe("the name of an Approve button, for a tap made before the page is ready", () => {
  it("is the same for the same item with the same words", () => {
    expect(approveHoldKey("leave", { ...ROW })).toBe(approveHoldKey("leave", ROW));
  });

  it.each([
    ["another item", { id: "4a0c6c0e-6f1a-4c0e-9d55-1f2f4f1f0a12" }],
    ["the item in another state", { chip: { status: "approved", label: "Waiting" } }],
    ["its state in other words", { chip: { status: "submitted", label: "Late" } }],
    ["another person", { title: "Asha Rai" }],
    ["another note", { note: "Family function" }],
    ["other days, or another amount", { subtitle: "Leave · Fri 9 Oct" }],
  ])("is another for %s", (_, changed) => {
    expect(approveHoldKey("leave", { ...ROW, ...changed })).not.toBe(approveHoldKey("leave", ROW));
  });

  it("is another in another group: a leave and a day can hold one id", () => {
    expect(approveHoldKey("attendance", ROW)).not.toBe(approveHoldKey("leave", ROW));
  });

  it("can stand in the head script's selector, whatever the row says", () => {
    const quoted = { ...ROW, title: 'Reel "Diwali" \\ ₹5,000 🎬' };
    expect(approveHoldKey("tasks", quoted)).toMatch(/^[\w:-]+$/);
    expect(reviewHoldKey("tasks", ROW.id)).toMatch(/^[\w:-]+$/);
  });
});
