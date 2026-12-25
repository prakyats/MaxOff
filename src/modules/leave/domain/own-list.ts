import {
  HALF_LABELS,
  LEAVE_TYPE_LABELS,
  leaveDecisionNote,
  leaveKind,
  type LeaveListEntry,
  type LeavePair,
  type LeaveState,
  leaveStateLabel,
  leaveTitle,
  type OwnLeaveRequest,
  PAIR_TITLE,
  pairDiffers,
  pairState,
  reasonLead,
} from "./requests";
import { pendingPairTitle, shortDates } from "./review";

/**
 * One person's leave as a calm list, their own and as the Owner reads it on their page (owner 23 Dec 2026):
 * what is coming, the nearest first, then what is past, by date; the ones taken back are folded into the last
 * line. The order is the database's (`own_leave_page()`, `member_leave_page()`); this cuts it into its groups
 * and says what a row says. Pure.
 */

/** What an entry's dates and standing come from: a split day's halves are one date. */
function lead(entry: LeaveListEntry): OwnLeaveRequest | undefined {
  return entry.kind === "pair" ? entry.pair.halves[0] : entry.request;
}

export type OwnLeaveGroups = {
  /** Its last day is today or later (IST): leave being taken now is here too. */
  ahead: LeaveListEntry[];
  past: LeaveListEntry[];
  withdrawn: LeaveListEntry[];
};

/** The page's entries in their groups, each in the order they came. */
export function ownLeaveGroups(entries: readonly LeaveListEntry[], today: string): OwnLeaveGroups {
  const groups: OwnLeaveGroups = { ahead: [], past: [], withdrawn: [] };
  for (const entry of entries) {
    const request = lead(entry);
    if (!request) continue;
    if (request.state === "withdrawn") groups.withdrawn.push(entry);
    else if (request.endDate >= today) groups.ahead.push(entry);
    else groups.past.push(entry);
  }
  return groups;
}

/** "Mon 28 Dec 2026", "Fri 8 – Sat 9 Jan 2027", "Wed 30 Dec 2026 – Sat 2 Jan 2027". */
export function ownLeaveDates(startDate: string, endDate: string): string {
  const [from, to] = [startDate.slice(0, 4), endDate.slice(0, 4)];
  return from === to
    ? `${shortDates(startDate, endDate)} ${to}`
    : `${shortDates(startDate, startDate)} ${from} – ${shortDates(endDate, endDate)} ${to}`;
}

export type OwnLeaveRow = {
  dates: string;
  /** "Leave · 2 days", "Half day · afternoon off", "Full day · ½ comp (morning) + ½ leave". */
  what: string;
  /** Still with the Owner: the hourglass and its word. */
  waiting: boolean;
  /** Where it stands, once decided; null for their own approved leave that is past: the ordinary case. */
  word: string | null;
  /** Said quietly: leave that is simply approved. */
  quiet: boolean;
  /** The colour of its dot, as every status has: green approved, red refused or cancelled, grey otherwise. */
  status: LeaveState | "none";
  /** The other leave a change or a cancellation is about, at every width: the two rows may look alike. */
  about: string | null;
  /** Beside it on a laptop, in the panel on a phone: where else it came from, and the Owner's reason. */
  note: string | null;
};

/** Where one request stands, and why: "Not approved", "Too many out that day". */
function standing(
  request: OwnLeaveRequest,
  forOwner: boolean,
): { word: string; why: string | null } {
  const note = leaveDecisionNote(request, forOwner);
  // The Owner's own words, without the lead-in the panel gives them.
  const lead = `${reasonLead(forOwner)}: `;
  // "Cancelled at your request." says both.
  if (note && !note.startsWith(lead)) return { word: note.replace(/\.$/, ""), why: null };
  return { word: leaveStateLabel(request), why: note ? note.slice(lead.length) : null };
}

/** A split day whose halves stand apart: how the other one does ("Afternoon cancelled at your request"). */
function otherHalves(pair: LeavePair, status: LeaveState, forOwner: boolean): string {
  return pair.halves
    .filter((half) => half.state !== status)
    .map((half) => {
      const { word, why } = standing(half, forOwner);
      const which = half.half ? HALF_LABELS[half.half] : LEAVE_TYPE_LABELS.half_day;
      return `${which} ${word.toLowerCase()}${why ? ` (${why})` : ""}`;
    })
    .join(", ");
}

/**
 * What one row says: the dates, what it is, where it stands, and what the table said under them (a change of
 * another leave, leave the Owner set or chosen at the start of the day, the Owner's reason).
 */
export function ownLeaveRow(
  entry: LeaveListEntry,
  today: string,
  /** The Owner reads someone else's: the same row, "at their request". */
  forOwner = false,
): OwnLeaveRow | null {
  const request = lead(entry);
  if (!request) return null;
  const pair = entry.kind === "pair" ? entry.pair : null;
  const { status, label } = pair ? pairState(pair) : { status: request.state, label: "" };
  const apart = pair !== null && pairDiffers(pair);
  const waiting = status === "submitted";
  const said = standing(request, forOwner);
  // Which half is comp leave, as the Owner's rows say it.
  const comp = pair?.halves.find((half) => half.creditDays)?.half;
  const kind = pair ? null : leaveKind(request);
  const asks =
    request.requestsCancellation || (request.original !== null && request.source !== "owner");
  const why = waiting ? null : apart ? otherHalves(pair, status, forOwner) : said.why;
  // On their own list approved leave that is past is the ordinary case, but for one half of a split day
  // standing alone. The Owner's list says it on every row (owner, 24 Dec 2026).
  const settled = !forOwner && status === "approved" && request.endDate < today && !apart;
  return {
    dates: ownLeaveDates(request.startDate, request.endDate),
    what: pair ? (comp ? pendingPairTitle(comp) : PAIR_TITLE) : leaveTitle(request),
    waiting,
    quiet: status === "approved",
    // A cancellation the Owner granted is not a refusal.
    status: request.requestsCancellation && status === "cancelled" ? "none" : status,
    word: waiting || settled ? null : apart ? label : said.word,
    about: asks ? kind : null,
    note: [asks ? null : kind, why].filter(Boolean).join(" · ") || null,
  };
}
