/**
 * modules/leave: the public API (ARCHITECTURE §3.1: `app → modules (index.ts only) → core`).
 * The member's own leave requests (WORKFLOWS §2) and, since 2.4, the Owner's side: the Leave
 * group of Approvals and a person's requests with Edit and Cancel.
 *
 * Client components are not exported here: a route imports them one file at a time from
 * `components/` (ADR-0011 amendment, task 2.8), because a barrel is not tree-shaken per route.
 */
export {
  LEAVE_PAGE_SIZE,
  listApprovedLeaveBetween,
  listLeaveBetween,
  listMemberLeave,
  listOwnLeave,
  type LeaveSpan,
} from "./data/leave";
export {
  countPendingRequests,
  listPendingRequests,
  type PersonWaiting,
  readPersonWaiting,
} from "./data/review";
/** A waiting request's words: on the Owner's Today, and on a person's page ("Leave · 1 day", its dates). */
export { pendingLeaveDetail, pendingLeaveTitle, shortDates } from "./domain/review";
/** Comp leave credits (3b.2): the balance for the leave form and the cards, the credit history. */
export { getCompBalance, listCompDates, listCredits, readOwnCompLeave } from "./data/credits";
export { CompLeaveLineSkeleton } from "./components/comp-leave-line-layout";
export { compBalanceWords, compLeaveLine, type CompBalance, daysLabel } from "./domain/credits";
/** The single approval, for the Approvals delayed send (`app/api/approvals/approve`). */
export { approveLeave } from "./actions/review";
/** The balance that leads Attendance (PP-crew-1, V5b), and the list's loading outline. */
export { leaveTakenThisMonth } from "./domain/balance";
export { LeaveBalanceStrip, LeaveBalanceStripSkeleton } from "./components/leave-balance-strip";
export { OwnLeaveListSkeleton } from "./components/own-leave-layout";
