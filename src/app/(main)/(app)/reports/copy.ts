/**
 * The Owner's Reports header line, shared by the page and its loading screen, so the header does
 * not change when the page arrives (4C review S7, ARCHITECTURE §14.1).
 */
export const REPORTS_DESCRIPTION = "Reports on the team and the work, by month and by day.";

/** The Admin's Reports header line (v3.14, locked page 13), shared with its loading screen. */
export const ADMIN_REPORT_DESCRIPTION =
  "Your clients' work and the tasks you can see, for the period.";

/**
 * The Owner's reports (v3.0, 9.3): each one's header line, shared by the page and its loading
 * screen. Plain words: what the report holds, and that it is facts, never a score.
 */
/** The Month report's header line (3b.4), shared with its loading screen (v3.6 trace). */
export const MONTH_DESCRIPTION =
  "Each person's IST month, live: days worked, leave, late starts, overtime, comp leave and approved expenses not yet paid.";
/** A closed month's figures are the saved ones: its line leaves "live" out (owner 22 Dec 2026). */
export const MONTH_CLOSED_DESCRIPTION =
  "Each person's IST month: days worked, leave, late starts, overtime, comp leave and approved expenses not yet paid.";
export const PEOPLE_DESCRIPTION =
  "Each person's tasks for the period, counted once, for the primary owner. Days and leave are on Month.";
/** v3.3: Stage durations became "Where work is stuck" (owner 1–2 Dec 2026). */
export const STAGES_TITLE = "Where work is stuck";
export const STAGES_DESCRIPTION =
  "What is waiting now and where, then the steps that took longest in the period, then each project's slowest stage.";
export const CLIENT_WORK_DESCRIPTION =
  "Each client's deliverables for the period: planned and done, on time, overdue and on hold now.";
/** A closed month's, without "now" (owner 22 Dec 2026). */
export const CLIENT_WORK_CLOSED_DESCRIPTION =
  "Each client's deliverables for the period: planned and done, on time, overdue and on hold.";
/** App speed (owner 23 Dec 2026). */
export const SPEED_DESCRIPTION =
  "How fast each screen opens on the team’s phones and laptops. Timings only, kept 30 days.";
