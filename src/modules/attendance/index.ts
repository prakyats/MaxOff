/**
 * modules/attendance: the public API (ARCHITECTURE §3.1: `app → modules (index.ts only) → core`).
 * The working day (3b.1): the Start-day prompt the `(app)` layout mounts, the attendance strip,
 * Start day / End day, the attendance history and, since 2.4, the Owner's review: the Attendance
 * group of Approvals, today's line and people board.
 *
 * Client components are not exported here: a route imports them one file at a time from
 * `components/` (ADR-0011 amendment, task 2.8), because a barrel is not tree-shaken per route.
 */
export { TodayAttendanceStrip } from "./components/today-attendance-strip";
export { TodayAttendanceStripSkeleton } from "./components/today-attendance-strip-skeleton";
export { dayLabel, promptDue } from "./domain/today";
export { getOwnToday, listDays, listLateStarts } from "./data/attendance";
/** Working hours (v1.9 W4): the reads behind the strip, Approvals, Today, the board and the month. */
export { getEarlyLeaveWait, getHoursToday, getMonthHours, getOwnHours } from "./data/hours";
export {
  canSetStayUntil,
  earlyLeavePreviewDetail,
  type EarlyLeaveRequest,
  type LateRule,
  lateToday,
  type HoursToday,
  type MonthHours,
  monthHoursCounts,
} from "./domain/hours";
/** "Stay until" for a day ahead (v7.2): the Owner's, on the person's page. */
export { getPersonStay, type PersonStay } from "./data/stay-plans";
export { stayDay, type StayOn, stayOnDays, stayWords } from "./domain/stay-plans";
export { addMonths, historyMonth, monthLabel, monthOf, monthRange } from "./domain/months";
export {
  PersonTodayLine,
  PersonTodayLineSkeleton,
  TodayAttendanceRow,
  TodayAttendanceRowSkeleton,
} from "./components/today-board";
export { PeopleBoard, PeopleBoardSkeleton } from "./components/people-board";
export {
  countPendingDays,
  getTodayPeople,
  getUnendedYesterday,
  listEarlyLeaveRequests,
  listPendingDays,
} from "./data/review";
/** The member's own month (23 Dec 2026): its loading outline; the list is a client component. */
export { OwnAttendanceDaysSkeleton } from "./components/own-attendance-layout";
/** Extra work notes (3b.2): the member's list and note days, the Owner's group and its count. */
export { countPendingNotes, getNoteDays, listOwnNotes, listPendingNotes } from "./data/notes";
/** The member's own extra work (23 Dec 2026): its loading outline; the list is a client component. */
export { OwnNotesListSkeleton } from "./components/own-notes-layout";
export { type NoteDay, noteDetail } from "./domain/notes";
export {
  pendingDayRows,
  isRoutineDay,
  mayHaveRoutineDays,
  routineSelection,
  setHoursMembers,
  pendingDetail,
  routineDaysLabel,
  type PendingDay,
  type PendingDayRow,
  type PendingPersonDays,
  summariseToday,
  type TodayDetailRow,
  todayPersonFromRow,
  type TodayPerson,
  type TodaySummary,
  splitAsks,
  type UnansweredAsk,
} from "./domain/review";
/** The single approval, for the Approvals delayed send (`app/api/approvals/approve`). */
export { approveDay } from "./actions/review";
export { decideEarlyLeave } from "./actions/hours";
/** The month summary (3b.4): one person's IST month or the team's, for the Owner. */
export { getMonthSummary } from "./data/summary";
/** A closed month's team, from the rows it saved (owner 22 Dec 2026). */
export { savedTeam } from "./domain/summary-rows";
export { TeamCard, TeamCardSkeleton } from "./components/team-card";
export type { MonthCalendar, MonthSummary } from "./domain/summary";
export { monthAlso, monthDaysWords, teamMonthWords, workingSoFar } from "./domain/summary";
export {
  TeamMonthGlance,
  TeamMonthGlanceSkeleton,
  TeamMonthList,
  TeamMonthListSkeleton,
} from "./components/month-summary";
export { PersonMonthGlance, PersonMonthGlanceSkeleton } from "./components/person-month";
/** The Review panel's context (B4): the person's week, behind `GET /api/attendance/review-context`. */
export { readLateRule, readReviewWeek } from "./actions/background";
export type { ReviewContext, WeekDay } from "./domain/review-context";
