/**
 * The Owner's Reports header line, shared by the page and its loading screen, so the header does
 * not change when the page arrives (4C review S7, ARCHITECTURE §14.1).
 */
export const REPORTS_DESCRIPTION = "Reports on the team and the work, by month and by day.";

/** The Admin's Reports header line (6.3), shared with its loading screen. */
export const ADMIN_REPORT_DESCRIPTION = "How the work you run is going.";

/**
 * The Owner's reports (v3.0, 9.3): each one's header line, shared by the page and its loading
 * screen. Plain words: what the report holds, and that it is facts, never a score.
 */
/** The Month report's header line (3b.4), shared with its loading screen (v3.6 trace). */
export const MONTH_DESCRIPTION =
  "Each person's IST month, live: days worked, additional leave (leave + ½ × half days + absent), comp leave, overtime and approved expenses not yet paid. MaxOff holds no salary; pay is worked out from these.";
export const PEOPLE_DESCRIPTION =
  "Each person's tasks for the period: completed, on time, revision loops and how quickly work is noted and handed in, then the tasks that ran late. Facts only, listed by name.";
/** v3.3: Stage durations became "Where work is stuck" (owner 1–2 Dec 2026). */
export const STAGES_TITLE = "Where work is stuck";
export const STAGES_DESCRIPTION =
  "What is waiting now and where, then the steps that took longest in the period, then each project's slowest stage.";
export const CLIENT_WORK_DESCRIPTION =
  "Each client's deliverables for the period: planned and done, on time, overdue and on hold now, and projects completed.";
