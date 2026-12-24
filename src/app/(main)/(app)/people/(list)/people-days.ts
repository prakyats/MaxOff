import { bookedByWord } from "@/core/lib/booking-words";
import { nameShortener } from "@/core/lib/short-name";
import { formatIST, istDayStart, type ISODate } from "@/core/time";
import {
  type AvailabilitySource,
  buildCrew,
  DEFAULT_EVENT_COLOR,
  nextBookedLine,
  type PeopleGlance,
  type PeopleGlanceRow,
  peopleToday,
  type TeamLine,
  teamToday,
} from "@/modules/calendar";
import type { TeamMember } from "@/modules/team";
import type { PeopleDay } from "@/modules/team/components/team-table";

/** "Wed 23": how People names a day (S3). */
export function dayName(date: ISODate): string {
  return formatIST(istDayStart(date), "EEE d");
}

const KIND: Record<
  Exclude<TeamLine["kind"], "requested">,
  NonNullable<PeopleDay["today"]>["kind"]
> = {
  booked: "booked",
  free: "free",
  leave: "away",
  half: "away",
};

/**
 * An Admin's Today and Next booked on People (v6.5 S3; plan unit 13, approved 20 Dec 2026), per
 * person: Today is the Team today card's line, in its words ("2 – 4 pm · booked by you", "Free all
 * day", "On leave · back Wed 23", "Half day"), from `member_availability()` through the same
 * `buildCrew` + `teamToday` path as the card; Next booked is the first booking after today, however far
 * ahead (`member_people_glance()`). A booking says when and who booked it; what kind it is, its colour's dot
 * and a tooltip say (owner 23 Dec 2026). A request for today still waiting is the hourglass alone.
 *
 * - Freelancers are never part of availability (owner, 20 Dec 2026): no entry, so "—" / left out.
 * - Only active people: the others keep their status.
 * - The Owner (PERMISSIONS §2, 6b.2): a booking or nothing, never free or on leave.
 *
 * Pure (`people-days.test.ts`).
 */
export function peopleDays(input: {
  /** Everyone the Admin reads (the directory). */
  members: readonly Pick<TeamMember, "id" | "fullName" | "role" | "status" | "engagement">[];
  viewerId: string;
  today: ISODate;
  now: Date;
  /** The task types with their colours (a booking's dot). */
  types: readonly { id: string; name: string; color: string }[];
  availability: readonly AvailabilitySource[];
  glance: readonly PeopleGlanceRow[];
}): Record<string, PeopleDay> {
  const counted = input.members.filter(
    (member) => member.status === "active" && member.engagement !== "freelance",
  );
  const owner = counted.find((member) => member.role === "owner") ?? null;
  const ownerId = owner?.id ?? null;
  const crew = buildCrew({
    scope: "admin",
    viewerId: input.viewerId,
    owner: owner ? { id: owner.id, name: owner.fullName } : null,
    people: counted
      .filter((member) => member.role !== "owner")
      .map((member) => ({ id: member.id, name: member.fullName })),
    types: input.types,
    nameOf: (memberId) => input.members.find((member) => member.id === memberId)?.fullName ?? null,
    fallbackColor: DEFAULT_EVENT_COLOR,
    events: [],
    leave: [],
    availability: input.availability,
  });
  const glance = new Map<string, PeopleGlance>(
    input.glance.map((row) => [
      row.memberId,
      {
        memberId: row.memberId,
        next: row.onDate
          ? {
              onDate: row.onDate,
              startAt: row.startAt,
              endAt: row.endAt,
              typeName: row.typeName,
              by: bookedByWord(
                { id: row.bookedById, name: row.bookedByName },
                input.viewerId,
                ownerId,
              ),
            }
          : null,
        backOn: row.backOn,
      },
    ]),
  );
  // First names in the words; the last initial only on a clash (owner 20 Dec 2026).
  const shortName = nameShortener(
    input.members.filter((member) => member.status === "active").map((member) => member.fullName),
  );
  const lines = crew
    ? peopleToday(teamToday(crew, input.today, input.now, { shortName }), glance, dayName)
    : new Map<string, TeamLine>();

  const out: Record<string, PeopleDay> = {};
  for (const member of counted) {
    const line = lines.get(member.id);
    // The Owner's line exists only while booked (teamToday), so it is never "Free" here.
    const today =
      line && line.kind !== "requested"
        ? {
            text: line.card,
            kind: KIND[line.kind],
            color: line.color,
            typeName: line.typeName,
          }
        : null;
    const booked = glance.get(member.id)?.next ?? null;
    const words = nextBookedLine(booked, dayName, shortName);
    const next = words ? { text: words, typeName: booked?.typeName ?? null } : null;
    const waiting = line?.away === "requested";
    if (today || next || waiting) out[member.id] = { today, next, waiting };
  }
  return out;
}
