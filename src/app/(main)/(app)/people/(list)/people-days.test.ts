import { describe, expect, it, vi } from "vitest";

import { bookingTime } from "@/core/lib/booking-words";
import { compactTime } from "@/core/time";
import type { AvailabilitySource, PeopleGlanceRow } from "@/modules/calendar";

import { dayName, peopleDays } from "./people-days";

// The barrels carry the modules' reads; only their pure rules run here.
vi.mock("server-only", () => ({}));

// Tue 22 Dec 2026, 10:30 am IST.
const today = "2026-12-22";
const now = new Date("2026-12-22T05:00:00Z");
const at = (hhmm: string, date = today) => new Date(`${date}T${hhmm}:00+05:30`).toISOString();
// The one booking time format (core), whatever its words.
const range = (from: string, to: string, date = today) =>
  bookingTime({ startAt: at(from, date), endAt: at(to, date) });

const viewer = "asha";
const member = (
  id: string,
  extra: Partial<{
    role: "owner" | "admin" | "staff";
    status: "active" | "invited" | "deactivated";
    engagement: "permanent" | "freelance";
  }> = {},
) => ({
  id,
  fullName: `${id[0]?.toUpperCase()}${id.slice(1)} Test`,
  role: extra.role ?? "staff",
  status: extra.status ?? "active",
  engagement: extra.engagement ?? "permanent",
});
const members = [
  member("neha", { role: "owner" }),
  member("asha", { role: "admin" }),
  member("ravi"),
  member("kiran"),
  member("divya"),
  member("arjun"),
  member("meera"),
  member("hari"),
  member("sameer", { engagement: "freelance" }),
  member("gone", { status: "deactivated" }),
];
const types = [{ id: "shoot", name: "Shoot", color: "#2563eb" }];
const row = (
  memberId: string,
  leave: string | null,
  blocks: AvailabilitySource["blocks"] = [],
): AvailabilitySource => ({ memberId, day: today, leave, blocks });
const availability: AvailabilitySource[] = [
  row("ravi", null, [
    {
      startAt: at("14:00"),
      endAt: at("16:00"),
      typeId: "shoot",
      bookedById: viewer,
      bookedByName: "Asha Test",
    },
  ]),
  row("kiran", null, [
    {
      startAt: at("08:00"),
      endAt: at("10:00"),
      typeId: "shoot",
      bookedById: "neha",
      bookedByName: "Neha Test",
    },
  ]),
  row("divya", "leave"),
  row("arjun", "requested"),
  row("hari", "half_day"),
  // The Owner's leave is never read as leave, and a freelancer is never part of availability.
  row("neha", "leave"),
  row("sameer", null, [{ startAt: at("12:00"), endAt: at("13:00"), typeId: "shoot" }]),
  row("gone", "leave"),
];
const glanceRow = (memberId: string, extra: Partial<PeopleGlanceRow>): PeopleGlanceRow => ({
  memberId,
  onDate: null,
  startAt: null,
  endAt: null,
  typeId: null,
  typeName: null,
  bookedById: null,
  bookedByName: null,
  backOn: null,
  ...extra,
});
const glance: PeopleGlanceRow[] = [
  glanceRow("ravi", {
    onDate: "2026-12-23",
    startAt: at("11:00", "2026-12-23"),
    endAt: at("13:00", "2026-12-23"),
    typeName: "Shoot",
    bookedById: "neha",
    bookedByName: "Neha Test",
  }),
  glanceRow("asha", { onDate: "2027-03-01", typeName: "Meeting", bookedById: viewer }),
  glanceRow("divya", { backOn: "2026-12-23" }),
  glanceRow("hari", {
    onDate: "2026-12-24",
    typeName: "Meeting",
    bookedById: "kiran",
    bookedByName: "Kiran Test",
  }),
  glanceRow("sameer", { onDate: "2026-12-23", typeName: "Shoot" }),
];

const days = peopleDays({ members, viewerId: viewer, today, now, types, availability, glance });

describe("People's Today and Next booked for an Admin (v6.5 S3)", () => {
  it("names the day as 'Wed 23', in IST", () => {
    expect(dayName("2026-12-23")).toBe("Wed 23");
  });

  it("says a booking with its colour and who booked it, then the next one however far ahead", () => {
    expect(days.ravi).toEqual({
      today: {
        text: `${range("14:00", "16:00")} · booked by you`,
        kind: "booked",
        color: "#2563eb",
        typeName: "Shoot",
      },
      next: {
        text: `Wed 23 · ${range("11:00", "13:00", "2026-12-23")} · booked by Owner`,
        typeName: "Shoot",
      },
      waiting: false,
    });
    expect(days.asha).toEqual({
      today: { text: "Free all day", kind: "free", color: null, typeName: null },
      next: { text: "Mon 1 · all day · booked by you", typeName: "Meeting" },
      waiting: false,
    });
  });

  it("names someone else who booked it by first name (owner 20 Dec 2026)", () => {
    expect(days.hari?.next?.text).toBe("Thu 24 · all day · booked by Kiran");
  });

  it("says free from the end of a booking done earlier today", () => {
    expect(days.kiran?.today).toEqual({
      text: `Free from ${compactTime(at("10:00"))}`,
      kind: "free",
      color: null,
      typeName: null,
    });
    expect(days.kiran?.next).toBeNull();
  });

  it("says leave with the day back, a half day as away, and a waiting request as its sign", () => {
    expect(days.divya?.today).toEqual({
      text: "On leave · back Wed 23",
      kind: "away",
      color: null,
      typeName: null,
    });
    expect(days.hari?.today).toEqual({
      text: "Half day",
      kind: "away",
      color: null,
      typeName: null,
    });
    expect(days.arjun).toEqual({ today: null, next: null, waiting: true });
  });

  it("says 'On leave' when the day back is not known", () => {
    const unknown = peopleDays({
      members,
      viewerId: viewer,
      today,
      now,
      types,
      availability,
      glance: [],
    });
    expect(unknown.divya?.today?.text).toBe("On leave");
  });

  it("never names the Owner free or on leave: a booking or nothing", () => {
    expect(days.neha).toBeUndefined();
    const booked = peopleDays({
      members,
      viewerId: viewer,
      today,
      now,
      types,
      availability: [
        row("neha", null, [
          { startAt: at("15:00"), endAt: at("16:00"), typeId: "shoot", bookedById: "neha" },
        ]),
      ],
      glance: [],
    });
    expect(booked.neha?.today).toEqual({
      text: `${range("15:00", "16:00")} · booked by Owner`,
      kind: "booked",
      color: "#2563eb",
      typeName: "Shoot",
    });
  });

  it("leaves freelancers and people who are not active out (owner, 20 Dec 2026)", () => {
    expect(days.sameer).toBeUndefined();
    expect(days.gone).toBeUndefined();
  });

  it("gives everyone else a Today, and Next booked only when there is one", () => {
    expect(days.meera).toEqual({
      today: { text: "Free all day", kind: "free", color: null, typeName: null },
      next: null,
      waiting: false,
    });
  });
});
