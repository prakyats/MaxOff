import { describe, expect, it } from "vitest";

import { joinHalves, type LeaveSource } from "../domain/calendar";
import { buildCrew, crewOn } from "../domain/crew";

/**
 * The owner's walk (19 Dec 2026): a whole day off made of two approved halves (a "Full day: ½ comp
 * + ½ leave" pair, or a morning and an afternoon half day) reads "On leave", never "Half day".
 */
const DAY = "2026-11-25";
const half = (side: "morning" | "afternoon", pending = false): LeaveSource => ({
  memberId: "a",
  type: "half_day",
  startDate: DAY,
  endDate: DAY,
  pending,
  half: side,
});

function ownersCrew(leave: LeaveSource[]) {
  const crew = buildCrew({
    scope: "owner",
    viewerId: "o",
    owner: { id: "o", name: "Owner One" },
    people: [
      { id: "a", name: "Asha" },
      { id: "k", name: "Kiran" },
    ],
    types: [],
    nameOf: () => null,
    fallbackColor: "#2563eb",
    events: [],
    leave,
    availability: null,
  });
  if (!crew) throw new Error("the Owner has a Crew");
  return crewOn(crew, DAY).onLeave.map(({ name, kind }) =>
    kind === "half" ? `${name} · Half day` : name,
  );
}

describe("a day off made of two halves", () => {
  it("both halves approved: one whole day of leave", () => {
    expect(joinHalves([half("morning"), half("afternoon")])).toEqual([
      { memberId: "a", type: "leave", startDate: DAY, endDate: DAY, pending: false, half: null },
    ]);
    expect(ownersCrew([half("morning"), half("afternoon")])).toEqual(["Asha"]);
  });

  it("one half approved, the other still waiting: a half day, and the waiting half stays a request", () => {
    const rows = [half("morning"), half("afternoon", true)];
    expect(joinHalves(rows)).toEqual(rows);
    expect(ownersCrew(rows)).toEqual(["Asha · Half day"]);
  });

  it("a half day alone stays a half day", () => {
    expect(joinHalves([half("afternoon")])).toEqual([half("afternoon")]);
    expect(ownersCrew([half("afternoon")])).toEqual(["Asha · Half day"]);
  });

  it("a full day of leave stays as it is; two halves of different people are not joined", () => {
    const full: LeaveSource = {
      memberId: "a",
      type: "leave",
      startDate: DAY,
      endDate: DAY,
      pending: false,
    };
    expect(joinHalves([full])).toEqual([full]);
    expect(ownersCrew([full])).toEqual(["Asha"]);
    const other = { ...half("afternoon"), memberId: "k" };
    expect(joinHalves([half("morning"), other])).toEqual([half("morning"), other]);
  });
});

describe("a completed event (owner's decision, 20 Dec 2026: free once done)", () => {
  it("frees its people, as a cancelled one does: neither is Busy", () => {
    const shoot = (state: string) => ({
      id: state,
      title: "Long title",
      state,
      eventDate: DAY,
      eventStartAt: `${DAY}T04:30:00.000Z`,
      eventEndAt: `${DAY}T07:30:00.000Z`,
      taskTypeId: "shoot",
      createdById: "o",
      assigneeIds: ["a", "k"],
    });
    const build = (state: string) => {
      const crew = buildCrew({
        scope: "owner",
        viewerId: "o",
        owner: { id: "o", name: "Owner One" },
        people: [
          { id: "a", name: "Asha" },
          { id: "k", name: "Kiran" },
        ],
        types: [{ id: "shoot", name: "Shoot", color: "#f5a524" }],
        nameOf: () => null,
        fallbackColor: "#2563eb",
        events: [shoot(state)] as never,
        leave: [],
        availability: null,
      });
      if (!crew) throw new Error("the Owner has a Crew");
      return crewOn(crew, DAY);
    };
    expect(build("completed").busy).toEqual([]);
    expect(build("cancelled").busy).toEqual([]);
  });
});
