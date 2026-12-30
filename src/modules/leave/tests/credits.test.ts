import { describe, expect, it } from "vitest";

import {
  compBalanceWords,
  COMP_KIND_LABELS,
  compLeaveLine,
  creditNotes,
  type CompCredit,
  compDateLabel,
  compDatesFor,
  compKindsAvailable,
  creditFree,
  creditStatus,
  daysLabel,
  describeCredit,
  formatDays,
} from "../domain/credits";
import {
  grantCompLeaveSchema,
  requestCompLeaveSchema,
  requestSplitLeaveSchema,
  revokeCompLeaveSchema,
} from "../domain/schemas";

const CREDIT: CompCredit = {
  id: "c",
  days: 1,
  usedDays: 0,
  reservedDays: 0,
  grantedOn: "2026-09-12",
  expiresOn: "2026-09-30",
  note: null,
  noteId: null,
  revokedAt: null,
  revokeReason: null,
};
const credit = (patch: Partial<CompCredit>): CompCredit => ({ ...CREDIT, ...patch });
const TODAY = "2026-09-20";

describe("comp leave credits (PRODUCT §4.3a, kickoff 3b decisions 14-17)", () => {
  it("derives the status as the database does: revoked, used, expired, reserved, available", () => {
    expect(creditStatus(credit({}), TODAY)).toBe("available");
    expect(creditStatus(credit({ reservedDays: 1 }), TODAY)).toBe("reserved");
    expect(creditStatus(credit({ reservedDays: 0.5 }), TODAY)).toBe("available");
    expect(creditStatus(credit({ usedDays: 1 }), TODAY)).toBe("used");
    expect(creditStatus(credit({}), "2026-10-01")).toBe("expired");
    expect(creditStatus(credit({ usedDays: 0.5 }), "2026-10-01")).toBe("expired");
    expect(creditStatus(credit({ revokedAt: "2026-09-13T04:00:00Z" }), TODAY)).toBe("revoked");
  });

  it("counts the free days only while the credit lives", () => {
    expect(creditFree(credit({}), TODAY)).toBe(1);
    expect(creditFree(credit({ usedDays: 0.5, reservedDays: 0.5 }), TODAY)).toBe(0);
    expect(creditFree(credit({}), "2026-10-01")).toBe(0);
    expect(creditFree(credit({ revokedAt: "2026-09-13T04:00:00Z" }), TODAY)).toBe(0);
  });

  it("speaks in halves", () => {
    expect(formatDays(0.5)).toBe("½");
    expect(formatDays(1)).toBe("1");
    expect(formatDays(1.5)).toBe("1½");
    expect(daysLabel(0.5)).toBe("½ day");
    expect(daysLabel(1)).toBe("1 day");
    expect(daysLabel(1.5)).toBe("1½ days");
  });

  it("puts the balance in one line", () => {
    expect(compBalanceWords({ availableDays: 1.5, useBy: "2026-09-30" })).toBe(
      "1½ days · use by 30 Sep",
    );
    expect(compBalanceWords({ availableDays: 0, useBy: null })).toBe("None");
  });

  it("describes a credit as a row", () => {
    expect(describeCredit(credit({}), TODAY)).toEqual({
      title: "1 day · granted 12 Sep",
      detail: "use by 30 Sep",
      status: "available",
    });
    expect(describeCredit(credit({ usedDays: 0.5 }), TODAY).detail).toBe("½ left · use by 30 Sep");
    expect(describeCredit(credit({ usedDays: 0.5 }), "2026-10-02").detail).toBe(
      "½ used, the rest expired",
    );
    expect(describeCredit(credit({ days: 0.5 }), TODAY).title).toBe("½ day · granted 12 Sep");
  });

  it("offers comp leave in the leave form only with a credit (decision 16)", () => {
    expect(compKindsAvailable({ availableDays: 0, useBy: null })).toEqual([]);
    expect(compKindsAvailable({ availableDays: 0.5, useBy: "2026-09-30" })).toEqual([
      "comp_half",
      "comp_split",
    ]);
    expect(compKindsAvailable({ availableDays: 1, useBy: "2026-09-30" })).toEqual([
      "comp_full",
      "comp_half",
      "comp_split",
    ]);
  });

  it("offers the split day (½ comp + ½ leave) only with ½ credit valid on a working date (v2.0.1)", () => {
    const withDates = (dates: { date: string; availableDays: number }[]) =>
      compKindsAvailable({ availableDays: 0.5, useBy: "2026-09-30", dates });
    expect(withDates([{ date: "2026-09-25", availableDays: 0.5 }])).toContain("comp_split");
    // The credit is there, but no working day is left before its use-by date.
    expect(withDates([])).toEqual(["comp_half"]);
    expect(COMP_KIND_LABELS.comp_split).toBe("Full day: ½ comp + ½ leave");
    expect(
      compDatesFor(
        [
          { date: "2026-09-25", availableDays: 0.5 },
          { date: "2026-09-26", availableDays: 1 },
        ],
        "comp_split",
      ),
    ).toEqual(["2026-09-25", "2026-09-26"]);
  });

  it("asks a split day for its date and the comp half, nothing chosen for them (v2.0.1)", () => {
    const schema = requestSplitLeaveSchema(TODAY, "2026-09-30");
    expect(schema.parse({ date: "2026-09-25", compHalf: "afternoon", reason: " " })).toEqual({
      date: "2026-09-25",
      compHalf: "afternoon",
      reason: null,
    });
    const none = schema.safeParse({ date: "2026-09-25", compHalf: null });
    expect(none.success).toBe(false);
    expect(none.error?.issues.map((issue) => [issue.path.join("."), issue.message])).toEqual([
      ["compHalf", "Choose which half is comp leave."],
    ]);
    expect(schema.safeParse({ date: "2026-09-25", compHalf: "evening" }).success).toBe(false);
    expect(schema.safeParse({ date: "2026-09-19", compHalf: "morning" }).success).toBe(false);
    expect(schema.safeParse({ date: "2026-10-01", compHalf: "morning" }).success).toBe(false);
  });

  it("checks the request's date against today and the use-by date", () => {
    const schema = requestCompLeaveSchema(TODAY, "2026-09-30");
    expect(schema.safeParse({ date: "2026-09-25", halfDay: false }).success).toBe(true);
    expect(schema.safeParse({ date: "2026-09-19", halfDay: false }).success).toBe(false);
    expect(schema.safeParse({ date: "2026-10-01", halfDay: true }).success).toBe(false);
    expect(schema.parse({ date: "2026-09-25", halfDay: true, reason: "  " }).reason).toBeNull();
  });

  it("grants half a day or one day, and revokes with a reason", () => {
    const member = "00000000-0000-4000-8000-000000000001";
    const requestKey = "00000000-0000-4000-8000-00000000abcd";
    expect(
      grantCompLeaveSchema.safeParse({ memberId: member, days: 0.5, requestKey }).success,
    ).toBe(true);
    expect(
      grantCompLeaveSchema.safeParse({ memberId: member, days: 1, note: "Sunday edit", requestKey })
        .success,
    ).toBe(true);
    expect(grantCompLeaveSchema.safeParse({ memberId: member, days: 2, requestKey }).success).toBe(
      false,
    );
    // The dialog's key is what makes a double tap one grant (3b review).
    expect(grantCompLeaveSchema.safeParse({ memberId: member, days: 1 }).success).toBe(false);
    expect(
      revokeCompLeaveSchema.safeParse({ creditId: member, reason: "Granted by mistake" }).success,
    ).toBe(true);
    expect(revokeCompLeaveSchema.safeParse({ creditId: member, reason: "no" }).success).toBe(false);
  });

  it("offers comp leave only on the listed working days, per kind (3b review)", () => {
    const dates = [
      { date: "2026-09-28", availableDays: 1.5 },
      { date: "2026-09-29", availableDays: 1.5 },
      // A day off is never listed; 1 Oct is past the half-day credit's month.
      { date: "2026-10-01", availableDays: 1 },
      { date: "2026-10-02", availableDays: 0.5 },
    ];
    expect(compDatesFor(dates, "comp_full")).toEqual(["2026-09-28", "2026-09-29", "2026-10-01"]);
    expect(compDatesFor(dates, "comp_half")).toEqual([
      "2026-09-28",
      "2026-09-29",
      "2026-10-01",
      "2026-10-02",
    ]);
    expect(compDatesFor([], "comp_full")).toEqual([]);
    expect(compDateLabel("2026-09-28")).toBe("Mon 28 Sep");
  });
});

describe("compLeaveLine (5B decision 2)", () => {
  it("says the balance and when to use it, only when there is some", () => {
    expect(compLeaveLine({ availableDays: 1.5, useBy: "2026-09-30" })).toBe(
      "Comp leave: 1½ days · use by 30 Sep",
    );
    expect(compLeaveLine({ availableDays: 0.5, useBy: "2026-10-12" })).toBe(
      "Comp leave: ½ day · use by 12 Oct",
    );
    expect(compLeaveLine({ availableDays: 0, useBy: null })).toBeNull();
    expect(compLeaveLine({ availableDays: 1, useBy: null })).toBeNull();
  });
});

describe("creditNotes", () => {
  it("says whose words they are, the note then why it was taken back", () => {
    const credit = { note: "For the long shoot", revokeReason: "Granted twice" };
    expect(creditNotes(credit, "The Owner's")).toEqual([
      "The Owner's note: For the long shoot",
      "The Owner's reason: Granted twice",
    ]);
    expect(creditNotes({ note: null, revokeReason: "Granted twice" }, "Your")).toEqual([
      "Your reason: Granted twice",
    ]);
    expect(creditNotes({ note: null, revokeReason: null }, "Your")).toEqual([]);
  });
});

describe("compBalanceWords (beside the words Comp leave)", () => {
  it("says the free days and the use-by date, or None", () => {
    expect(compBalanceWords({ availableDays: 1, useBy: "2026-10-30" })).toBe(
      "1 day · use by 30 Oct",
    );
    expect(compBalanceWords({ availableDays: 1.5, useBy: "2026-11-02" })).toBe(
      "1½ days · use by 2 Nov",
    );
    expect(compBalanceWords({ availableDays: 0, useBy: null })).toBe("None");
  });

  it("says each last day where there are two, the first to end first (v5.1.0)", () => {
    const two = {
      availableDays: 2.5,
      useBy: "2027-01-31",
      parts: [
        { days: 1.5, useBy: "2026-12-31" },
        { days: 1, useBy: "2027-01-31" },
      ],
    };
    expect(compBalanceWords(two)).toBe("1½ days by 31 Dec, 1 day by 31 Jan");
    expect(compLeaveLine(two)).toBe("Comp leave: 1½ days by 31 Dec, 1 day by 31 Jan");
    // One last day: the words as ever, whether it is given as a part or not.
    expect(compBalanceWords({ ...two, parts: [{ days: 2.5, useBy: "2027-01-31" }] })).toBe(
      "2½ days · use by 31 Jan",
    );
  });
});
