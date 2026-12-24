import { formatIST, formatTime, istDayStart, toISTTime } from "@/core/time";

/**
 * "Stay until", set for a day ahead (v7.2, owner 12 Nov and 23 Dec 2026; WORKFLOWS §1): the words on the
 * person's page. The rules are the database's (`attendance_stay_plan_set`, `app.stay_plan_rule`).
 */

/** How far ahead one can be set: a wrong year is refused (owner 23 Dec 2026). */
export const STAY_DAYS_AHEAD = 60;

export type StayPlan = {
  /** Null: today's own, once they have started. The sheet asks for it; the page has no line of it. */
  id: string | null;
  workDate: string;
  until: string;
  /** A holiday or a leave that came later: this one won't count that day. */
  notUsed: "day_off" | "on_leave" | null;
};

/** One day they are asked to stay, as the sheet needs it. */
export type StayOn = {
  id: string | null;
  workDate: string;
  /** `HH:MM`, IST. */
  time: string;
  /** False: a day off or a leave came later, so the day doesn't end then. */
  counts: boolean;
};

export function stayOnDays(plans: readonly StayPlan[]): StayOn[] {
  return plans.map(({ id, workDate, until, notUsed }) => ({
    id,
    workDate,
    time: toISTTime(until),
    counts: notUsed === null,
  }));
}

/** "Today", "Thu 24 Dec". */
export function stayDay(workDate: string, today: string): string {
  return workDate === today ? "Today" : formatIST(istDayStart(workDate), "EEE d MMM");
}

/** "Stays until 8 pm", or why it won't be used. */
export function stayWords(plan: Pick<StayPlan, "until" | "notUsed">): string {
  if (plan.notUsed === "day_off") return "Not used: day off";
  if (plan.notUsed === "on_leave") return "Not used: on leave";
  return `Stays until ${formatTime(plan.until)}`;
}
