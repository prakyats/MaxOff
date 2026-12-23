/**
 * What the Owner's walk of the calm Approvals and the Crew's week uses on staging, all of it named "WALK
 * appr" (`calm-approvals-items.walk.ts` makes it, `calm-approvals.walk.ts` finds it where the walk script
 * says, `calm-approvals-clear.walk.ts` takes it away).
 */
export const MARK = "WALK appr";
/** The Admin's, on the next working day, 4 to 5 pm, for the test Crew member: a line of their week. */
export const VISIT = `${MARK} · rooftop site visit`;
export const PLACE = "Temple Road, second floor";
/** The Admin's, due the day after at 6 pm: "Due 6 pm" in the same week. */
export const CUT = `${MARK} · menu reel, first cut`;
/** The Admin's, handed in: it waits for their check. */
export const TO_CHECK = `${MARK} · price cards`;
/** The Owner's, handed in with two files: its panel lists them. */
export const WITH_FILES = `${MARK} · poster for the café`;
export const FILES = ["poster-print.jpg", "poster-story.jpg"] as const;
export const NOTE = "The second is the shorter one, for stories.";
/** Five requests for leave, so their group folds; the first is for three days. */
export const LEAVE_REQUESTS = 5;
export const LEAVE_WHY = `${MARK} · a family function out of town`;
export const CLAIM_FOR = `${MARK} · parking at the venue`;
export const WORKED_ON = `${MARK} · the hotel night shoot ran late`;

/** What is open under these names, as PostgREST filters it. */
const like = `like.${encodeURIComponent(`${MARK}*`)}`;
export const OPEN = {
  tasks: `tasks?title=${like}&state=not.in.(completed,cancelled)&select=id,state,title,client_id`,
  leave: `leave_requests?reason=${like}&state=in.(submitted,approved)&select=id,state,start_date,end_date&order=start_date`,
  claims: `expense_claims?note=${like}&state=eq.submitted&select=id,state`,
  notes: `extra_work_notes?note=${like}&state=eq.submitted&select=id,state`,
};
export type WalkTask = { id: string; state: string; title: string; client_id: string | null };
export type WalkLeave = { id: string; state: string; start_date: string; end_date: string };
export type WalkRow = { id: string; state: string };
