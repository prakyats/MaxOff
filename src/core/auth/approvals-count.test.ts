import { describe, expect, it } from "vitest";

import { approvalsWaiting } from "./approvals-count";

const bundle = {
  tasks: { notNoted: 0, changesRequested: 0, badge: 0, toDecide: 2 },
  pending: { days: 3, requests: 1, notes: 1, claims: 4, earlyLeaves: 1 },
};

describe("approvalsWaiting: the one count of the tab badge and Today's Needs you (v3.2)", () => {
  it("adds up every wait for whoever decides attendance, with claims for expenses.decide", () => {
    expect(approvalsWaiting("owner", bundle)).toBe(3 + 1 + 1 + 4 + 1 + 2);
  });
  it("gives an Admin the tasks at their step only", () => {
    expect(approvalsWaiting("admin", bundle)).toBe(2);
  });
  it("treats an unread count as zero", () => {
    expect(
      approvalsWaiting("owner", {
        ...bundle,
        pending: { days: null, requests: null, notes: null, claims: null, earlyLeaves: 0 },
      }),
    ).toBe(2);
  });
});
