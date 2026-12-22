/**
 * The Team today card (v6.5; plan unit 10; the approved sample S1, 19 Dec 2026, amended 20 Dec; the
 * calm Today, owner 22 Dec 2026), for the Owner and Admins on Today: one line per person, booked first
 * by start ("2 – 4 pm · booked by Asha"), then free ("Free from 1 pm", "Free all day"), then away ("On
 * leave", "Half day", "Leave requested"); on the card everyone free all day shares one line
 * (`teamRows`). The names are the counts. Built from the bookings and leave of `CrewSource` (v6.0:
 * `member_availability()`), **never attendance**.
 *
 * - Freelancers are never part of availability (owner, 20 Dec 2026): the caller leaves them out of
 *   `source.people`, as the calendar does.
 * - The Owner is never shown free or on leave (6b.2): named only when booked.
 * - A leave request still waiting is not free (v6.0 audit): its own "Leave requested" line.
 *
 * Pure (ADR-0011).
 */
import { bookingTime } from "@/core/lib/booking-words";
import { compactTime, type ISODate } from "@/core/time";

import { BOOKING_FALLBACK_TYPE, type CrewBooking, type CrewSource } from "./crew";

export type TeamLine = {
  memberId: string;
  /** The full name: the line shows the first name, the full name on hover. */
  name: string;
  kind: "booked" | "free" | "leave" | "half" | "requested";
  /**
   * What their leave says for the day, **booked or not**. A request still waiting is the card's amber
   * hourglass beside the name, whatever else the line says (owner 22 Dec 2026, on every screen).
   */
  away: "leave" | "half" | "requested" | null;
  /**
   * "Shoot 2 – 4 pm · booked by Asha", "Free from 1 pm", "On leave" (People's Today). Someone booked who
   * is away, or has asked to be, says so last: "… · booked by Asha · on leave", "… · leave requested".
   */
  text: string;
  /**
   * The card's words, the Owner's and an Admin's alike: a booking without its type, "2 – 4 pm · booked
   * by Asha" (owner 20 Dec 2026: the type's colour dot says it; the type name goes to the tooltip and
   * screen readers), and without a request still waiting (its sign says it); else `text`. Who booked
   * whom, and when, is never taken off a view of a day (owner 22 Dec 2026).
   */
  card: string;
  /** A booking's type name ("Shoot / Site Visit"), for the card's tooltip; null for anything else. */
  typeName: string | null;
  /** The booking type's colour, for its dot; null for anything else. */
  color: string | null;
};

const FREE_ALL_DAY = "Free all day";
/** Someone away with nothing booked. */
const AWAY_WORDS = { leave: "On leave", half: "Half day", requested: "Leave requested" } as const;

/** After a booking's words, each kept whole where the line wraps. */
const HALF_DAY = "half\u00a0day";
const ON_LEAVE = "on\u00a0leave";
const LEAVE_REQUESTED = "leave\u00a0requested";

/** Lines shown before "Show all N" (the rest open in place: a view control, no history). */
export const TEAM_FIRST_LINES = 5;

const HOUR_MS = 60 * 60 * 1000;

function startOf(booking: CrewBooking): number {
  return booking.startAt ? Date.parse(booking.startAt) : Number.NEGATIVE_INFINITY;
}

function endOf(booking: CrewBooking): number {
  if (!booking.startAt) return Number.POSITIVE_INFINITY;
  return booking.endAt ? Date.parse(booking.endAt) : Date.parse(booking.startAt) + HOUR_MS;
}

/** A line with no booking: the same words everywhere, no type and no dot. */
function unbooked(words: string): Pick<TeamLine, "text" | "card" | "typeName" | "color"> {
  return { text: words, card: words, typeName: null, color: null };
}

/** A short name for compact lists (`nameShortener`, core/lib/short-name); the name as given by default. */
export type ShortName = (name: string) => string;
const asGiven: ShortName = (name) => name;

/** "booked by Asha" (`short` names them), "booked by you", "booked by Owner"; "" when unknown. */
function byWords(by: string | null, short: ShortName): string {
  if (!by) return "";
  if (by === "you" || by === "Owner") return `booked by ${by}`;
  return `booked by ${short(by)}`;
}

export function teamToday(
  source: CrewSource,
  date: ISODate,
  now: Date,
  options: {
    shortName?: ShortName;
    /** Left out: the Owner on their own card, whose own day is in Needs you and This week. */
    except?: string | undefined;
  } = {},
): TeamLine[] {
  const at = now.getTime();
  const day = source.days[date];
  const byPerson = new Map<string, CrewBooking[]>();
  for (const booking of day?.busy ?? []) {
    const list = byPerson.get(booking.memberId) ?? [];
    list.push(booking);
    byPerson.set(booking.memberId, list);
  }
  const leave = new Map(day?.leave ?? []);
  const requested = new Set(day?.requested ?? []);
  const owner = new Set(source.busyOnly.map((person) => person.id));
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

  const booked: { line: TeamLine; start: number }[] = [];
  const free: { line: TeamLine; from: number }[] = [];
  const awayLines: TeamLine[] = [];
  for (const person of [...source.people, ...source.busyOnly]) {
    if (person.id === options.except) continue;
    const bookings = [...(byPerson.get(person.id) ?? [])].sort((a, b) => startOf(a) - startOf(b));
    const kind = leave.get(person.id);
    const away: TeamLine["away"] =
      kind !== undefined
        ? kind === "half"
          ? "half"
          : "leave"
        : requested.has(person.id)
          ? "requested"
          : null;
    const base = { memberId: person.id, name: person.name, away };
    // The booking going on now, else the next one today.
    const named =
      bookings.find((booking) => startOf(booking) <= at && at < endOf(booking)) ??
      bookings.find((booking) => startOf(booking) > at);
    if (named) {
      const type = named.typeName ?? BOOKING_FALLBACK_TYPE;
      // Away today and still booked: the line says both, since nothing else on the Owner's Today
      // says who is away today (`leaveAfterToday`).
      const off = away === "half" ? HALF_DAY : away === "leave" ? ON_LEAVE : null;
      const card = [bookingTime(named), byWords(named.by, options.shortName ?? asGiven), off]
        .filter(Boolean)
        .join(" · ");
      booked.push({
        start: startOf(named),
        line: {
          ...base,
          kind: "booked",
          text: `${type} ${card}${away === "requested" ? ` · ${LEAVE_REQUESTED}` : ""}`,
          card,
          typeName: type,
          color: named.color,
        },
      });
      continue;
    }
    // The Owner is named only while booked (6b.2).
    if (owner.has(person.id)) continue;
    if (away) {
      awayLines.push({ ...base, kind: away, ...unbooked(AWAY_WORDS[away]) });
    } else {
      // Booked earlier today and done: free from the end of the last one.
      const last = bookings.at(-1);
      const from = last ? endOf(last) : Number.NEGATIVE_INFINITY;
      const freeWords = last
        ? `Free from ${compactTime(new Date(from).toISOString())}`
        : FREE_ALL_DAY;
      free.push({ from, line: { ...base, kind: "free", ...unbooked(freeWords) } });
    }
  }
  booked.sort((a, b) => a.start - b.start || byName(a.line, b.line));
  // Free: the ones free since earlier today first (by when), then free all day, by name.
  const freeKey = (entry: { from: number }) =>
    Number.isFinite(entry.from) ? entry.from : Number.POSITIVE_INFINITY;
  free.sort((a, b) => freeKey(a) - freeKey(b) || byName(a.line, b.line));
  const awayOrder = { leave: 0, half: 1, requested: 2, booked: 3, free: 3 } as const;
  awayLines.sort((a, b) => awayOrder[a.kind] - awayOrder[b.kind] || byName(a, b));
  return [...booked.map((entry) => entry.line), ...free.map((entry) => entry.line), ...awayLines];
}

/**
 * The card's rows: everyone free all day shares one ("Free all day · Asha, Kiran, Ravi S"), in the
 * place the first of them had; a booking, a later "Free from 4 pm", leave and a request keep a row
 * each. One person alone keeps their own row.
 */
export type TeamRow = { key: string; line: TeamLine } | { key: string; free: TeamLine[] };

export function teamRows(lines: readonly TeamLine[]): TeamRow[] {
  const free = lines.filter((line) => line.kind === "free" && line.card === FREE_ALL_DAY);
  if (free.length < 2) return lines.map((line) => ({ key: line.memberId, line }));
  return lines.flatMap((line): TeamRow[] => {
    if (!free.includes(line)) return [{ key: line.memberId, line }];
    return line === free[0] ? [{ key: "free-all-day", free }] : [];
  });
}

/**
 * Who is away among the rows "Show all 11" folds, for its own line: "1 on leave · 1 half day", and
 * whether a request still waiting is there. Nothing else on Today says who is away today.
 */
export function foldedAway(rows: readonly TeamRow[]): { words: string | null; waiting: boolean } {
  const away = rows.flatMap((row) => ("line" in row && row.line.away ? [row.line.away] : []));
  const count = (of: TeamLine["away"]) => away.filter((one) => one === of).length;
  const leave = count("leave");
  const half = count("half");
  const words = [
    leave > 0 ? `${leave} on leave` : null,
    half > 0 ? `${half} half ${half === 1 ? "day" : "days"}` : null,
  ].filter(Boolean);
  return { words: words.join(" · ") || null, waiting: count("requested") > 0 };
}

/** One row of `member_people_glance()` (v6.5), as the data layer gives it. */
export type PeopleGlance = {
  memberId: string;
  /** The next booking after today, however far ahead; null when none. */
  next: {
    onDate: ISODate;
    startAt: string | null;
    endAt: string | null;
    typeName: string | null;
    /** "you", "Owner" or the creator's name (`bookedByWord`); null when unknown. */
    by: string | null;
  } | null;
  /** On full-day leave today: the first working day they are back; null when not known. */
  backOn: ISODate | null;
};

/**
 * People's Today for an Admin (S3): the card's line for that person, in full names, with the day
 * someone on leave is back ("On leave · back Wed 23"). Absent for someone with no line (a
 * freelancer; the Owner when not booked).
 */
export function peopleToday(
  lines: readonly TeamLine[],
  glance: ReadonlyMap<string, PeopleGlance>,
  dayName: (date: ISODate) => string,
): Map<string, TeamLine> {
  const out = new Map<string, TeamLine>();
  for (const line of lines) {
    const backOn = glance.get(line.memberId)?.backOn ?? null;
    out.set(
      line.memberId,
      line.kind === "leave" && backOn
        ? { ...line, ...unbooked(`On leave · back ${dayName(backOn)}`) }
        : line,
    );
  }
  return out;
}

/**
 * People's "Next booked" (S3; owner 20 Dec 2026: whatever is next, however far ahead): "Wed 23 ·
 * Shoot 11:00 am – 1:00 pm · booked by Owner", "Tue 22 · Meeting all day · booked by you"; null
 * when there is none (the table shows "—", the phone leaves it out).
 */
export function nextBookedLine(
  next: PeopleGlance["next"],
  dayName: (date: ISODate) => string,
  shortName: ShortName = asGiven,
): string | null {
  if (!next) return null;
  const type = next.typeName ?? BOOKING_FALLBACK_TYPE;
  const when = next.startAt ? bookingTime({ startAt: next.startAt, endAt: next.endAt }) : "all day";
  return [dayName(next.onDate), `${type} ${when}`, byWords(next.by, shortName)]
    .filter(Boolean)
    .join(" · ");
}
