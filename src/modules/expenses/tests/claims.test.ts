import { describe, expect, it } from "vitest";

import {
  claimMonth,
  earlierWords,
  ownerClaimLine,
  paidOutcome,
  payGroups,
  personClaims,
  unpaidSoFar,
  expensesRowHref,
  claimActions,
  claimDetail,
  claimOutcome,
  claimShort,
  claimWindow,
  inClaimWindow,
  parseAmount,
  receiptRequired,
  unpaidTotal,
} from "../domain/claims";
import {
  markPaidSchema,
  payDaySchema,
  receiptAboveSchema,
  submitClaimSchema,
} from "../domain/schemas";

describe("a claim's one fact in the Owner's rows (owner 22 Dec 2026)", () => {
  it("on Approvals: how much and what for; the day and the receipt are in its panel", () => {
    expect(claimShort({ amount: 385, categoryName: "Food" })).toBe("₹385 · Food");
    expect(claimShort({ amount: 1150.5, categoryName: "Travel" })).toBe("₹1,150.50 · Travel");
  });

  it("on Today: the day it was spent and a missing receipt too (23 Dec 2026)", () => {
    const claim = {
      amount: 385,
      categoryName: "Food",
      expenseDate: "2026-12-17",
      receiptFileId: null,
    };
    expect(claimDetail(claim, "2026-12-22")).toBe("₹385 · Food · Thu 17 · No receipt");
    expect(claimDetail({ ...claim, receiptFileId: "f" }, "2026-12-22")).toBe(
      "₹385 · Food · Thu 17",
    );
    expect(claimDetail({ ...claim, receiptFileId: "f" }, "2027-01-04")).toBe(
      "₹385 · Food · Thu 17 Dec",
    );
  });
});

describe("claimWindow (decision 24, the mirror of app.expense_window_start)", () => {
  it("is this month up to today after the 5th", () => {
    expect(claimWindow("2026-10-06")).toEqual({ from: "2026-10-01", to: "2026-10-06" });
    expect(claimWindow("2026-09-30")).toEqual({ from: "2026-09-01", to: "2026-09-30" });
  });

  it("reaches back to the 1st of last month through the 5th", () => {
    expect(claimWindow("2026-10-05")).toEqual({ from: "2026-09-01", to: "2026-10-05" });
    expect(claimWindow("2026-10-01")).toEqual({ from: "2026-09-01", to: "2026-10-01" });
  });

  it("crosses the year in January", () => {
    expect(claimWindow("2026-01-03")).toEqual({ from: "2025-12-01", to: "2026-01-03" });
  });

  it("never takes a future date", () => {
    expect(inClaimWindow("2026-10-07", "2026-10-06")).toBe(false);
    expect(inClaimWindow("2026-10-06", "2026-10-06")).toBe(true);
    expect(inClaimWindow("2026-09-30", "2026-10-06")).toBe(false);
    expect(inClaimWindow("2026-09-30", "2026-10-05")).toBe(true);
  });
});

describe("receiptRequired (decision 23)", () => {
  it("is strictly above the Owner's amount", () => {
    expect(receiptRequired(500, 500)).toBe(false);
    expect(receiptRequired(500.01, 500)).toBe(true);
    expect(receiptRequired(1, 0)).toBe(true);
  });
});

describe("parseAmount", () => {
  it("reads rupees with commas, a ₹ sign and up to two decimals", () => {
    expect(parseAmount("250")).toBe(250);
    expect(parseAmount(" 1,200.50 ")).toBe(1200.5);
    expect(parseAmount("₹ 42.5")).toBe(42.5);
  });

  it("refuses what is not an amount above zero", () => {
    for (const text of ["", "0", "0.00", "-5", "10.005", "abc", "1e3", "10.", "99999999999"]) {
      expect(parseAmount(text)).toBeNull();
    }
  });
});

describe("claimOutcome and claimActions (WORKFLOWS §2a)", () => {
  it("says where each state stands, in the claimant's words", () => {
    const base = { decisionReason: null, paidOn: null };
    expect(claimOutcome({ ...base, state: "submitted" }).text).toBe("Waiting for the Owner");
    expect(claimOutcome({ ...base, state: "approved" }).text).toBe("Approved · not paid yet");
    expect(claimOutcome({ ...base, state: "paid", paidOn: "2026-10-03" }).text).toBe(
      "Paid on 3 Oct 2026",
    );
    expect(claimOutcome({ ...base, state: "rejected", decisionReason: "No" }).text).toBe(
      "Rejected",
    );
    expect(claimOutcome({ ...base, state: "withdrawn" }).status).toBe("withdrawn");
    expect(claimOutcome({ ...base, state: "paid" }).status).toBe("completed");
  });

  it("offers Withdraw only while the claim waits, as expense_claim_withdraw allows", () => {
    expect(claimActions({ state: "submitted" }).withdraw).toBe(true);
    for (const state of ["approved", "rejected", "withdrawn", "paid"] as const) {
      expect(claimActions({ state }).withdraw).toBe(false);
    }
  });
});

describe("unpaidTotal (the month summary's expense line)", () => {
  it("adds only approved claims, in paise", () => {
    expect(
      unpaidTotal([
        { state: "approved", amount: 0.1 },
        { state: "approved", amount: 0.2 },
        { state: "paid", amount: 100 },
        { state: "submitted", amount: 50 },
        { state: "rejected", amount: 9 },
      ]),
    ).toEqual({ total: 0.3, count: 2 });
    expect(unpaidTotal([])).toEqual({ total: 0, count: 0 });
  });
});

describe("the schemas", () => {
  const valid = {
    expenseDate: "2026-10-01",
    amount: 120.5,
    categoryId: "00000000-0000-4000-8000-000000000001",
    note: "Auto",
  };

  it("take a claim and default the receipt to none", () => {
    expect(submitClaimSchema.parse(valid).receiptFileId).toBeNull();
  });

  it("take every amount in rupees and paise, floating point notwithstanding (3bB review)", () => {
    for (const amount of [1.1, 4.35, 150.1, 0.07, 999.99, 1200.5, 0.01]) {
      expect(submitClaimSchema.safeParse({ ...valid, amount }).success, String(amount)).toBe(true);
    }
    for (let paise = 1; paise < 100000; paise += 1) {
      if (!submitClaimSchema.safeParse({ ...valid, amount: paise / 100 }).success) {
        throw new Error(`refused ${paise / 100}`);
      }
    }
  });

  it("refuse three decimals, zero and an empty note", () => {
    expect(submitClaimSchema.safeParse({ ...valid, amount: 1.005 }).success).toBe(false);
    expect(submitClaimSchema.safeParse({ ...valid, amount: 0 }).success).toBe(false);
    expect(submitClaimSchema.safeParse({ ...valid, note: "  " }).success).toBe(false);
  });

  it("mark paid needs at least one claim; the date is optional", () => {
    expect(markPaidSchema.safeParse({ claimIds: [] }).success).toBe(false);
    expect(markPaidSchema.parse({ claimIds: [valid.categoryId] }).paidOn).toBeNull();
  });

  it("the receipt amount may be zero, never negative", () => {
    expect(receiptAboveSchema.safeParse({ receiptAbove: 0 }).success).toBe(true);
    expect(receiptAboveSchema.safeParse({ receiptAbove: -1 }).success).toBe(false);
  });

  it("v3.13: the pay day is a whole day from 1 to 28", () => {
    for (const day of [1, 15, 28])
      expect(payDaySchema.safeParse({ payDay: day }).success).toBe(true);
    for (const day of [0, 29, 31, 1.5])
      expect(payDaySchema.safeParse({ payDay: day }).success).toBe(false);
  });
});

describe("the Reports landing's expenses to pay (v3.7)", () => {
  it("adds every approved, unpaid claim exactly, and counts the ones dated before this month", () => {
    expect(
      unpaidSoFar(
        [
          { amount: 0.1, expenseDate: "2026-11-28" },
          { amount: 0.2, expenseDate: "2026-12-02" },
          { amount: 1200, expenseDate: "2026-12-01" },
        ],
        "2026-12-01",
      ),
    ).toEqual({ paise: 120030, count: 3, earlier: 1 });
    expect(unpaidSoFar([], "2026-12-01")).toEqual({ paise: 0, count: 0, earlier: 0 });
  });

  it("the row opens the one person's month, or Month's card when several are owed", () => {
    expect(expensesRowHref([{ memberId: "a" }, { memberId: "a" }])).toBe("/people/a/month");
    expect(expensesRowHref([{ memberId: "a" }, { memberId: "b" }])).toBe(
      "/reports/month#expenses-to-pay",
    );
    expect(expensesRowHref([])).toBe("/reports/month#expenses-to-pay");
  });
});

describe("v3.12 Month's Expenses to pay card", () => {
  const claim = (id: string, memberId: string, amount: number, expenseDate: string) => ({
    id,
    memberId,
    amount,
    expenseDate,
  });
  const claims = [
    claim("c1", "isha", 1200.1, "2026-12-03"),
    claim("c2", "arjun", 1800, "2026-12-09"),
    claim("c3", "arjun", 1400, "2026-11-28"),
    claim("c4", "isha", 1199.9, "2026-11-30"),
    claim("c5", "dev", 0.2, "2026-12-01"),
  ];

  it("groups by person, most to pay first, each person's claims oldest first", () => {
    const groups = payGroups(claims);
    expect(groups.map((group) => [group.memberId, group.paise])).toEqual([
      ["arjun", 320000],
      ["isha", 240000],
      ["dev", 20],
    ]);
    expect(groups[0]!.claims.map((c) => c.id)).toEqual(["c3", "c2"]);
  });

  it("the card's total == Σ the people's rows == the landing's expenses row (in paise)", () => {
    const groups = payGroups(claims);
    const card = groups.reduce((sum, group) => sum + group.paise, 0);
    const landing = unpaidSoFar(claims, "2026-12-01");
    expect(card).toBe(landing.paise);
    expect(groups.reduce((n, group) => n + group.claims.length, 0)).toBe(landing.count);
  });

  it("says how many are from earlier months, quiet when none", () => {
    expect(earlierWords(2)).toBe("2 from earlier months");
    expect(earlierWords(1)).toBe("1 from earlier month");
    expect(earlierWords(0)).toBeNull();
  });

  it("names a claim's month on the confirm sheet", () => {
    expect(claimMonth("2026-11-28")).toBe("November 2026");
  });
});

describe("v3.12 Mark paid says exactly what was paid", () => {
  const claims = [
    { id: "a", categoryName: "Taxi", expenseDate: "2026-11-12" },
    { id: "b", categoryName: "Food", expenseDate: "2026-12-02" },
    { id: "c", categoryName: "Props", expenseDate: "2026-12-04" },
  ];

  it("all paid: says so", () => {
    const result = paidOutcome(claims, { done: ["a", "b", "c"], failed: [] });
    expect(result).toEqual({ complete: true, text: "3 claims marked paid", left: [] });
  });

  it("a partial result names what was paid and each claim that failed, never all paid", () => {
    const result = paidOutcome(claims, {
      done: ["b", "c"],
      failed: [{ id: "a", message: "This claim is no longer approved." }],
    });
    expect(result.complete).toBe(false);
    expect(result.text).toBe("2 of 3 paid · Taxi 12 Nov failed: This claim is no longer approved.");
    expect(result.left.map((claim) => claim.id)).toEqual(["a"]);
  });

  it("nothing paid: 0 of n, each failure named", () => {
    const result = paidOutcome(claims.slice(0, 2), {
      done: [],
      failed: [
        { id: "a", message: "x" },
        { id: "b", message: "y" },
      ],
    });
    expect(result.text).toBe("0 of 2 paid · Taxi 12 Nov failed: x · Food 2 Dec failed: y");
    expect(result.left).toHaveLength(2);
  });
});

describe("v3.12 a claim's line on the person's month (locked design)", () => {
  const base = {
    expenseDate: "2026-12-09",
    categoryName: "Travel",
    decisionReason: null,
    paidOn: null,
  };
  it("says the day, the category and where it stands, in the Owner's words", () => {
    expect(ownerClaimLine({ ...base, state: "approved" })).toBe("9 Dec · Travel · Approved");
    expect(ownerClaimLine({ ...base, state: "submitted" })).toBe(
      "9 Dec · Travel · Waiting for your decision",
    );
    expect(ownerClaimLine({ ...base, state: "rejected" })).toBe("9 Dec · Travel · Rejected");
  });
});

describe("v3.12 the person's month: the month's claims and every unpaid one, by month", () => {
  const c = (id: string, expenseDate: string) => ({
    id,
    expenseDate,
    createdAt: `${expenseDate}T09:00:00Z`,
  });
  it("adds earlier unpaid claims once, oldest first, grouped by their month", () => {
    const month = [c("d1", "2026-12-09"), c("d2", "2026-12-14")];
    const unpaid = [c("s1", "2026-09-20"), c("d1", "2026-12-09")];
    const groups = personClaims(month, unpaid);
    expect(groups.map((g) => [g.month, g.claims.map((x) => x.id)])).toEqual([
      ["September 2026", ["s1"]],
      ["December 2026", ["d1", "d2"]],
    ]);
  });
  it("one month: one group (no headings are drawn)", () => {
    expect(personClaims([c("d1", "2026-12-09")], [])).toHaveLength(1);
  });
});
