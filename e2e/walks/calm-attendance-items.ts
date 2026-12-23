/**
 * The names of what the walk of the calm Attendance, Claims and Alerts uses on staging
 * (`calm-attendance-items.walk.ts` makes them, `calm-attendance.walk.ts` finds them where the walk script
 * says, `calm-attendance-clear.walk.ts` takes them back). Each starts with `MARK`: nothing else is ever
 * touched.
 */
export const MARK = "WALK claims";

/** The Crew member's leave: one the Owner approves, one that waits, one taken back. */
export const APPROVED_LEAVE = `${MARK} · a family visit`;
export const WAITING_LEAVE = `${MARK} · a wedding`;
export const WITHDRAWN_LEAVE = `${MARK} · not needed any more`;
/** The Admin's own, which waits. */
export const ADMIN_LEAVE = `${MARK} · the Admin's day off`;

/** The Crew member's evening, answered with a day of comp leave. */
export const EVENING = `${MARK} · packed the lights after the shoot`;

/** The Crew member's claims, by where they end up; the first has a receipt photo. */
export const TO_BE_PAID = `${MARK} · gaffer tape and gels`;
export const WAITING_CLAIM = `${MARK} · auto to the studio`;
export const REJECTED_CLAIM = `${MARK} · snacks`;
export const PAID_CLAIM = `${MARK} · batteries`;
export const WITHDRAWN_CLAIM = `${MARK} · added twice`;
export const WHY_REJECTED = "Snacks are on the studio's own bill";
/** The Admin's own claim, which only the Admin and the Owner may see. */
export const ADMIN_CLAIM = `${MARK} · the Admin's taxi`;

const is = (text: string) => `eq.${encodeURIComponent(text)}`;

/** Our own rows as PostgREST finds them: leave by its reason, a claim and a note by what it says. */
export const leaveOf = (reason: string, more = "") =>
  `leave_requests?reason=${is(reason)}${more}&select=id,state,start_date&order=created_at.desc`;
export const claimOf = (note: string, more = "") =>
  `expense_claims?note=${is(note)}${more}&select=id,state&order=created_at.desc`;
export const eveningOf = () =>
  `extra_work_notes?note=${is(EVENING)}&select=id,state&order=created_at.desc`;
export const creditOf = (noteId: string) =>
  `comp_leave_credits?note_id=eq.${noteId}&select=id,revoked_at`;

/** Everything of ours that still waits for the Owner, whoever made it: nothing, once it is taken back. */
export const STILL_WAITING = [
  ["leave_requests", "reason"],
  ["expense_claims", "note"],
  ["extra_work_notes", "note"],
].map(
  ([table, says]) =>
    `${table}?${says}=like.${encodeURIComponent(MARK)}*&state=eq.submitted&select=id,state`,
);

export type WalkRow = { id: string; state: string };
