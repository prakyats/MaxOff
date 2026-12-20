import { formatIST, type Instant } from "./ist";

/**
 * The compact time format for bookings and event times (B1 as changed by the owner, 20 Dec 2026:
 * "shorter times everywhere, calendar included"): minutes only when not :00, am/pm once when both
 * ends share it. Deadlines, attendance, notifications and chat keep `formatTime` ("6:00 pm"). Pure.
 */

function parts(instant: Instant): { clock: string; meridiem: string } {
  const [hours = "", minutes = "00", meridiem = ""] = formatIST(instant, "h mm aaa").split(" ");
  return { clock: minutes === "00" ? hours : `${hours}:${minutes}`, meridiem };
}

/** "2 pm", "2:30 pm", "12 pm". */
export function compactTime(instant: Instant): string {
  const { clock, meridiem } = parts(instant);
  return `${clock} ${meridiem}`;
}

/** "2 – 4 pm", "11 am – 1 pm", "10:30 – 11:45 am"; one time when both ends are the same. */
export function timeRange(start: Instant, end: Instant): string {
  const a = parts(start);
  const b = parts(end);
  if (a.clock === b.clock && a.meridiem === b.meridiem) return `${a.clock} ${a.meridiem}`;
  return a.meridiem === b.meridiem
    ? `${a.clock} – ${b.clock} ${b.meridiem}`
    : `${a.clock} ${a.meridiem} – ${b.clock} ${b.meridiem}`;
}
