import { describe, expect, it } from "vitest";

import { ownLeaveDates, ownLeaveGroups, ownLeaveRow } from "../domain/own-list";
import { groupLeavePairs, type OwnLeaveRequest } from "../domain/requests";

const TODAY = "2026-12-23";

function request(over: Partial<OwnLeaveRequest> = {}): OwnLeaveRequest {
  return {
    id: "r1",
    type: "leave",
    startDate: "2026-12-28",
    endDate: "2026-12-28",
    reason: "Passport office",
    state: "submitted",
    source: "form",
    supersedesId: null,
    requestsCancellation: false,
    decisionReason: null,
    createdAt: "2026-12-20T05:00:00Z",
    original: null,
    hasOpenChange: false,
    creditDays: null,
    half: null,
    pairId: null,
    ...over,
  };
}
const single = (over: Partial<OwnLeaveRequest>) => groupLeavePairs([request(over)])[0]!;
const row = (over: Partial<OwnLeaveRequest>) => ownLeaveRow(single(over), TODAY);

describe("the groups", () => {
  it("cuts the page into coming, past and taken back, each in the order it came", () => {
    const page = [
      request({ id: "now", startDate: "2026-12-22", endDate: "2026-12-23", state: "approved" }),
      request({ id: "soon", startDate: "2026-12-28", endDate: "2026-12-28" }),
      request({ id: "refused", startDate: "2027-01-02", endDate: "2027-01-02", state: "rejected" }),
      request({ id: "past", startDate: "2026-12-09", endDate: "2026-12-09", state: "approved" }),
      request({ id: "back1", startDate: "2026-12-26", endDate: "2026-12-26", state: "withdrawn" }),
      request({ id: "back2", startDate: "2026-10-01", endDate: "2026-10-01", state: "withdrawn" }),
    ];
    const groups = ownLeaveGroups(groupLeavePairs(page), TODAY);
    const ids = (entries: { id: string }[]) => entries.map((entry) => entry.id);
    expect(ids(groups.ahead)).toEqual(["now", "soon", "refused"]);
    expect(ids(groups.past)).toEqual(["past"]);
    expect(ids(groups.withdrawn)).toEqual(["back1", "back2"]);
  });

  it("keeps leave in 'coming' until its last day is over", () => {
    const ends = (endDate: string) =>
      ownLeaveGroups([single({ startDate: "2026-12-20", endDate, state: "approved" })], TODAY);
    expect(ends("2026-12-23").ahead).toHaveLength(1);
    expect(ends("2026-12-22").past).toHaveLength(1);
  });

  it("has a split day once", () => {
    const half = (id: string, which: "morning" | "afternoon", creditDays: number | null) =>
      request({ id, type: "half_day", half: which, creditDays, pairId: "p" });
    const entries = groupLeavePairs([half("a", "afternoon", null), half("b", "morning", 0.5)]);
    expect(ownLeaveGroups(entries, TODAY).ahead).toHaveLength(1);
    // Which half is comp leave, as the Owner reads it.
    expect(ownLeaveRow(entries[0]!, TODAY)).toMatchObject({
      dates: "Mon 28 Dec 2026",
      what: "Full day · ½ comp (morning) + ½ leave",
      waiting: true,
      about: null,
      note: null,
    });
  });
});

describe("the dates", () => {
  it("says a day, or both ends of a range", () => {
    expect(ownLeaveDates("2026-12-28", "2026-12-28")).toBe("Mon 28 Dec 2026");
    expect(ownLeaveDates("2026-10-24", "2026-10-26")).toBe("Sat 24 – Mon 26 Oct 2026");
    expect(ownLeaveDates("2026-10-30", "2026-11-02")).toBe("Fri 30 Oct – Mon 2 Nov 2026");
  });
  it("says both years across a new year", () => {
    expect(ownLeaveDates("2026-12-30", "2027-01-02")).toBe("Wed 30 Dec 2026 – Sat 2 Jan 2027");
  });
});

describe("where it stands", () => {
  it("waits, with the hourglass and no other word", () => {
    expect(row({})).toEqual({
      dates: "Mon 28 Dec 2026",
      what: "Leave · 1 day",
      waiting: true,
      quiet: false,
      status: "submitted",
      word: null,
      about: null,
      note: null,
    });
  });

  it("is quietly approved while it is ahead, and says nothing once it is past", () => {
    expect(row({ state: "approved" })).toMatchObject({
      word: "Approved",
      quiet: true,
      status: "approved",
    });
    expect(
      row({ state: "approved", startDate: "2026-12-09", endDate: "2026-12-09" }),
    ).toMatchObject({ word: null, note: null });
  });

  it("the Owner's list says Approved on past leave too, on every row", () => {
    const past = { state: "approved", startDate: "2026-12-09", endDate: "2026-12-09" } as const;
    expect(ownLeaveRow(single(past), TODAY, true)).toMatchObject({
      word: "Approved",
      quiet: true,
      status: "approved",
      note: null,
    });
    expect(ownLeaveRow(single({ ...past, source: "attendance" }), TODAY, true)).toMatchObject({
      word: "Approved",
      note: "Chosen at the start of the day",
    });
  });

  it("says why it was not approved, in the Owner's words", () => {
    expect(row({ state: "rejected", decisionReason: "Too many out that day" })).toMatchObject({
      word: "Not approved",
      quiet: false,
      status: "rejected",
      note: "Too many out that day",
    });
    expect(row({ state: "rejected" })).toMatchObject({ word: "Not approved", note: null });
  });

  it("says what a change or cancellation is about, waiting or decided", () => {
    const original = { type: "leave" as const, startDate: "2027-01-08", endDate: "2027-01-09" };
    const about = "Change of leave on 8 Jan – 9 Jan 2027";
    expect(row({ original, requestsCancellation: true })).toMatchObject({
      waiting: true,
      about: "Cancellation of this leave",
      note: null,
    });
    expect(row({ original })).toMatchObject({ waiting: true, about, note: null });
    // A refused change is not a refused leave: the leave itself stands beside it.
    expect(
      row({ original, state: "rejected", decisionReason: "Too many out that day" }),
    ).toMatchObject({ word: "Not approved", about, note: "Too many out that day" });
    expect(row({ original, state: "withdrawn" })).toMatchObject({ word: "Withdrawn", about });
  });

  it("says where leave came from when it wasn't their own form, and why the Owner set it", () => {
    expect(row({ source: "attendance", state: "approved" })).toMatchObject({
      word: "Approved",
      about: null,
      note: "Chosen at the start of the day",
    });
    const original = { type: "leave" as const, startDate: "2027-01-08", endDate: "2027-01-09" };
    const set = { state: "approved" as const, source: "owner" as const, original };
    expect(row({ ...set, decisionReason: "Moved for the shoot" })).toMatchObject({
      word: "Approved",
      about: null,
      note: "Set by the Owner · Moved for the shoot",
    });
    // Past, it is still not the ordinary case.
    expect(
      row({ ...set, startDate: "2026-12-09", endDate: "2026-12-09", decisionReason: "Agreed" }),
    ).toMatchObject({ word: null, note: "Set by the Owner · Agreed" });
  });

  it("says a cancelled leave once, at whose request", () => {
    expect(row({ state: "cancelled", decisionReason: "cancellation approved" })).toMatchObject({
      word: "Cancelled at your request",
      note: null,
    });
    expect(row({ state: "cancelled", decisionReason: "Client moved the date" })).toMatchObject({
      word: "Cancelled",
      note: "Client moved the date",
    });
    // A cancellation the Owner granted is no refusal: its dot is grey.
    expect(row({ state: "cancelled", requestsCancellation: true, original: null })).toMatchObject({
      word: "Leave cancelled",
      status: "none",
    });
  });

  it("says a replaced leave is replaced, never with an old reason", () => {
    expect(row({ state: "superseded", decisionReason: "Fine" })).toMatchObject({
      word: "Replaced",
      note: null,
    });
  });

  it("says when one half of a split day stands alone, and how the other does, past or not", () => {
    const halves = (date: string, decisionReason: string | null) =>
      groupLeavePairs([
        request({
          id: "a",
          type: "half_day",
          half: "morning",
          creditDays: 0.5,
          pairId: "p",
          state: "cancelled",
          decisionReason,
          startDate: date,
          endDate: date,
        }),
        request({
          id: "b",
          type: "half_day",
          half: "afternoon",
          pairId: "p",
          state: "approved",
          startDate: date,
          endDate: date,
        }),
      ])[0]!;
    expect(ownLeaveRow(halves("2026-12-31", "cancellation approved"), TODAY)).toMatchObject({
      what: "Full day · ½ comp (morning) + ½ leave",
      word: "One half approved",
      note: "Morning cancelled at your request",
    });
    expect(ownLeaveRow(halves("2026-12-03", "No cover that day"), TODAY)).toMatchObject({
      word: "One half approved",
      note: "Morning cancelled (No cover that day)",
    });
  });

  it("says why a split day was not approved", () => {
    const half = (id: string, which: "morning" | "afternoon", creditDays: number | null) =>
      request({
        id,
        type: "half_day",
        half: which,
        creditDays,
        pairId: "p",
        state: "rejected",
        decisionReason: "Too many out that day",
      });
    const [entry] = groupLeavePairs([half("a", "morning", null), half("b", "afternoon", 0.5)]);
    expect(ownLeaveRow(entry!, TODAY)).toMatchObject({
      what: "Full day · ½ comp (afternoon) + ½ leave",
      word: "Not approved",
      note: "Too many out that day",
    });
  });
});
