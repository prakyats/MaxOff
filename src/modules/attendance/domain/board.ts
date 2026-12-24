import { attendanceIsIn } from "@/core/lib/one-truth";

import { STATUS_LABELS } from "./choices";
import { clockTime } from "./history";
import { type HoursToday, hoursWords } from "./hours";
import { type BoardBucket, todayBucket, type TodayPerson, type TodaySummary } from "./review";

/**
 * Everyone today (owner 23 Dec 2026): its groups say **where someone is**, in the words of Today's
 * Attendance line, never where their day stands with the Owner; and what a row says beside the name. Pure.
 */

export const BOARD_PLACES = [
  "not_started",
  "on_leave",
  "proposed",
  "absent",
  "present",
  "in",
] as const;
export type BoardPlace = (typeof BOARD_PLACES)[number];

export const BOARD_PLACE_LABELS: Record<BoardPlace, string> = {
  not_started: "Not started",
  on_leave: "On leave",
  // Nobody chose anything and MaxOff proposed it at 23:59: absent only once the Owner decides.
  proposed: `${STATUS_LABELS.absent} (proposed)`,
  absent: STATUS_LABELS.absent,
  // Set present with no Start day: here, but not "in" (Today's "9 in" counts who started).
  present: STATUS_LABELS.present,
  in: "In",
};

/** What their day is: as the Owner decided it, as they chose it while it waits, or the leave that covers it. */
const statusOf = (person: TodayPerson) =>
  person.state === "pending_review"
    ? person.submittedChoice
    : (person.finalStatus ?? person.leaveType);

function placeOf(person: TodayPerson, bucket: BoardBucket): BoardPlace {
  if (person.state !== null && attendanceIsIn({ ...person, state: person.state })) return "in";
  switch (bucket) {
    case "not_chosen":
      return "not_started";
    case "on_leave":
      return "on_leave";
    case "absent":
      return "absent";
    case "present":
      return "present";
    case "waiting":
      if (person.submittedChoice === null) return "proposed";
      return person.submittedChoice === "present" ? "present" : "on_leave";
  }
}

export type BoardRow = {
  person: TodayPerson;
  /** Beside the name, quietly: "10:03 am · Half day", "Photographer", "Editor · Comp leave". */
  fact: string | null;
  /** Out of the ordinary, with its amber dot: "Late 22 min", "Asked to leave early". */
  marked: string | null;
  /** They chose to be away this morning and the Owner has not decided it: the hourglass. */
  waiting: boolean;
  /** Where their day is: their leave once it is leave, else their attendance (where Approve is). */
  opens: "attendance" | "leave";
};

/** The start and end taps: "9:52 am", "9:52 am – 6:10 pm"; null before the first. */
function times(person: TodayPerson): string | null {
  if (!person.startedAt) return null;
  const start = clockTime(person.startedAt);
  return person.endedAt ? `${start} – ${clockTime(person.endedAt)}` : start;
}

/** What the day has besides its times, only where it applies: a half day, overtime, a day off worked. */
function besides(person: TodayPerson): string[] {
  const parts: string[] = [];
  if (person.startedAt && statusOf(person) === "half_day") parts.push(STATUS_LABELS.half_day);
  if (person.overtimeFlag) parts.push("Overtime");
  if (person.isDayOff && person.startedAt) parts.push("Day off");
  return parts;
}

const joined = (parts: (string | null)[]) => parts.filter(Boolean).join(" · ") || null;

function rowOf(person: TodayPerson, bucket: BoardBucket, hours: HoursToday | undefined): BoardRow {
  const place = placeOf(person, bucket);
  const undecided = place === "on_leave" && bucket === "waiting";
  const time = times(person);
  const status = statusOf(person);
  // Under "On leave" the word is said when it is not plain leave, and always while he has to decide it.
  const word =
    place === "on_leave" && status && !time && (undecided || status !== "leave")
      ? STATUS_LABELS[status]
      : null;
  const said = hoursWords(hours);
  return {
    person,
    // Who has no time is told apart by what they do.
    fact: joined([time ?? person.jobTitle, word, ...besides(person), ...said.quiet]),
    marked: joined(said.marked),
    waiting: undecided,
    opens: place === "on_leave" && !undecided ? "leave" : "attendance",
  };
}

const byName = (a: BoardRow, b: BoardRow) =>
  a.person.name.localeCompare(b.person.name) || a.person.memberId.localeCompare(b.person.memberId);

/** Everyone expected today, each once, in their place; a place nobody is in is left out. */
export function boardPlaces(
  board: TodaySummary["board"],
  hours: Readonly<Record<string, HoursToday>>,
): { place: BoardPlace; rows: BoardRow[] }[] {
  const grouped = new Map<BoardPlace, BoardRow[]>(BOARD_PLACES.map((place) => [place, []]));
  for (const { bucket, people } of board) {
    for (const person of people) {
      grouped.get(placeOf(person, bucket))?.push(rowOf(person, bucket, hours[person.memberId]));
    }
  }
  return BOARD_PLACES.flatMap((place) => {
    const rows = (grouped.get(place) ?? []).sort(byName);
    return rows.length > 0 ? [{ place, rows }] : [];
  });
}

/** Someone who didn't end yesterday: when they started, and what that day was besides. */
export function yesterdayFact(person: TodayPerson): string | null {
  return joined([
    person.startedAt ? `Started ${clockTime(person.startedAt)}` : null,
    ...besides(person),
  ]);
}

export type TodayWords = {
  /** "In since 9:52 am · Overtime", "9:52 am – 6:10 pm", "Not started", "On leave". */
  words: string;
  /** Only what is not ordinary has a dot: amber for nobody yet, red for a decided absence. */
  tone: "attention" | "danger" | null;
  waiting: boolean;
};

/**
 * Where a person stands today in one phrase, above their tabs; null when they are not expected. A day that
 * simply waits for the Owner says nothing of it (owner 19 Dec 2026): Needs you, under it, does.
 */
export function todayWords(person: TodayPerson | null): TodayWords | null {
  const bucket = person ? todayBucket(person) : null;
  if (!person || bucket === null) return null;
  const place = placeOf(person, bucket);
  const status = statusOf(person);
  const undecided = bucket === "waiting" && (place === "on_leave" || place === "proposed");
  const time = times(person);
  const lead =
    place === "in"
      ? person.endedAt
        ? time
        : `In since ${time}`
      : place === "on_leave"
        ? // Leave he has not decided is their choice, not yet "on leave".
          status && (undecided || status !== "leave")
          ? STATUS_LABELS[status]
          : BOARD_PLACE_LABELS.on_leave
        : BOARD_PLACE_LABELS[place];
  return {
    words: joined([
      lead,
      place === "in" ? null : time,
      ...besides(person).filter((part) => part !== lead),
      person.endNotRecorded ? "End not recorded" : null,
    ])!,
    tone: place === "absent" ? "danger" : place === "not_started" ? "attention" : null,
    waiting: undecided,
  };
}
