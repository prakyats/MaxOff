import { describe, expect, it } from "vitest";

import type { ExpenseClaim } from "../domain/claims";
import { ownClaimDetail, ownClaimGroups } from "../domain/own-claims";

const TODAY = "2026-12-23";
const claim = (id: string, over: Partial<ExpenseClaim> = {}): ExpenseClaim => ({
  id,
  memberId: "m",
  expenseDate: "2026-12-16",
  amount: 210,
  categoryName: "Travel",
  note: "Auto to the print shop",
  receiptFileId: null,
  state: "approved",
  decisionReason: null,
  paidOn: null,
  createdAt: "2026-12-16T10:00:00Z",
  ...over,
});
const ids = (claims: readonly ExpenseClaim[]) => claims.map((each) => each.id);

describe("ownClaimGroups (owner 23 Dec 2026)", () => {
  it("puts what is to be paid first, with its sum, then waiting, rejected, paid, each with how many", () => {
    const { groups, withdrawn } = ownClaimGroups([
      claim("wait", { state: "submitted", amount: 385 }),
      claim("a", { amount: 210 }),
      claim("back", { state: "withdrawn", amount: 90 }),
      claim("b", { amount: 460 }),
      claim("no", { state: "rejected", decisionReason: "The client paid for it", amount: 180 }),
      claim("done", { state: "paid", paidOn: "2026-12-01", amount: 620 }),
    ]);
    expect(groups.map(({ id, title, note, claims }) => [id, title, note, ids(claims)])).toEqual([
      ["claims-to-pay", "To be paid", "2 · ₹670", ["a", "b"]],
      ["claims-waiting", "Waiting for the Owner", "1", ["wait"]],
      ["claims-rejected", "Rejected", "1", ["no"]],
      ["claims-paid", "Paid", "1", ["done"]],
    ]);
    expect(ids(withdrawn)).toEqual(["back"]);
  });

  it("has the newest expense first in every group, whenever it was paid", () => {
    const { groups } = ownClaimGroups([
      claim("late", { state: "paid", paidOn: "2026-12-20", expenseDate: "2026-10-02" }),
      claim("early", { state: "paid", paidOn: "2026-12-01", expenseDate: "2026-11-14" }),
      claim("first", { state: "submitted", createdAt: "2026-12-16T09:00:00Z" }),
      claim("second", { state: "submitted", createdAt: "2026-12-16T11:00:00Z" }),
    ]);
    expect(groups.map((group) => ids(group.claims))).toEqual([
      ["second", "first"],
      ["early", "late"],
    ]);
  });

  it("adds paise exactly", () => {
    const { groups } = ownClaimGroups([claim("a", { amount: 0.1 }), claim("b", { amount: 0.2 })]);
    expect(groups[0]?.note).toBe("2 · ₹0.30");
  });

  it("leaves a group with nothing in it out, heading and all", () => {
    const { groups } = ownClaimGroups([claim("wait", { state: "submitted" })]);
    expect(groups.map((group) => group.id)).toEqual(["claims-waiting"]);
  });

  it("keeps a card for claims that were all taken back", () => {
    const { groups, withdrawn } = ownClaimGroups([claim("back", { state: "withdrawn" })]);
    expect(groups).toEqual([{ id: "claims-all", title: "Expense claims", note: null, claims: [] }]);
    expect(ids(withdrawn)).toEqual(["back"]);
  });

  it("has nothing to show for no claims (the empty list has its own words)", () => {
    expect(ownClaimGroups([])).toEqual({ groups: [], withdrawn: [] });
  });
});

describe("ownClaimDetail", () => {
  it("says what for and which day; why it was rejected; when it was paid", () => {
    expect(ownClaimDetail(claim("a"), TODAY)).toBe("Travel · Wed 16 Dec");
    expect(
      ownClaimDetail(
        claim("no", { state: "rejected", decisionReason: "The client paid for it" }),
        TODAY,
      ),
    ).toBe("Travel · Wed 16 Dec · The client paid for it");
    expect(
      ownClaimDetail(
        claim("done", { state: "paid", paidOn: "2026-12-01", expenseDate: "2026-11-14" }),
        TODAY,
      ),
    ).toBe("Travel · Sat 14 Nov · paid 1 Dec 2026");
  });
  it("says that a claim was taken back: its row stands apart from the ones to be paid", () => {
    expect(ownClaimDetail(claim("back", { state: "withdrawn" }), TODAY)).toBe(
      "Travel · Wed 16 Dec · withdrawn",
    );
  });
  it("says the year of an old one", () => {
    expect(ownClaimDetail(claim("old", { expenseDate: "2025-11-14" }), TODAY)).toBe(
      "Travel · Fri 14 Nov 2025",
    );
  });
});
