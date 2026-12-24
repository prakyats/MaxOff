import { ENTITY_LABELS, SETTINGS_ENTITIES } from "@/core/custom-fields";
import type { DriveEnv } from "@/core/drive/env";
import { connectionView, type DriveStatus, spaceView, toDriveStatus } from "@/core/drive/status";
import { formatRupees } from "@/core/lib/rupees";
import { heldEmailsWords } from "@/core/notifications/held-emails";
import {
  addISTDays,
  formatDateTime,
  formatIST,
  type ISODate,
  istDayStart,
  WEEK_START_MONDAY,
  WEEKDAY_NAMES,
} from "@/core/time";
import { type SettingsOverview, workingHoursLine } from "@/modules/settings";

/**
 * The Settings page's lines (owner-approved 23 Dec 2026): under each name, **what is set now**
 * ("Sunday · next Fri 25 Dec, Christmas"), in amber when somebody must act ("2 can’t be reached"); what
 * the section holds is said on its own page. Pure: `settings_overview()`'s object in, the words out.
 */

/** One section's line. `needs`: somebody must act, so it is amber. */
export type SettingsLine = {
  text: string;
  /** Said after `text` where the row has the room (never on a narrow phone, where it would be cut). */
  more?: string;
  needs?: boolean;
};

/**
 * The longest line, in characters, that a 375 px phone shows whole (285 px of 14 px text). A line made of
 * parts gives way to a shorter one rather than be cut.
 */
const PHONE_LINE = 46;

const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

/** "1st", "22nd", "13th": a day of the month. */
function ordinal(day: number): string {
  const teen = day % 100 >= 11 && day % 100 <= 13;
  const ending = teen ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[day % 10] ?? "th");
  return `${day}${ending}`;
}

/** "Sunday", "Sat and Sun", "No weekly day off". */
function weeklyOff(days: readonly number[]): string {
  const off = WEEK_START_MONDAY.filter((day) => days.includes(day));
  if (off.length === 0) return "No weekly day off";
  if (off.length === 1) return WEEKDAY_NAMES[off[0]!].long;
  const names = off.map((day) => WEEKDAY_NAMES[day].short);
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** "next Fri 25 Dec, Christmas"; the day itself: "today, Christmas"; the year only when it is a year away. */
function holiday(next: { date: ISODate; name: string }, today: ISODate): string {
  if (next.date === today) return `today, ${next.name}`;
  const pattern = next.date < addISTDays(today, 365) ? "EEE d MMM" : "EEE d MMM yyyy";
  return `next ${formatIST(istDayStart(next.date), pattern)}, ${next.name}`;
}

/** "2 on clients · 1 on tasks", in the order of that page's tabs; "9 fields" when that is too long. */
function fieldsLine(fields: Readonly<Record<string, number>>, owner: boolean): string {
  // An Admin's page has no Projects or Deliverables: those fields are the Owner's.
  const shown = SETTINGS_ENTITIES.filter(
    (entity) => owner || (entity !== "project" && entity !== "item"),
  )
    .map((entity) => ({ entity, n: fields[entity] ?? 0 }))
    .filter(({ n }) => n > 0);
  if (shown.length === 0) return "None yet";
  const each = shown
    .map(({ entity, n }) => `${n} on ${ENTITY_LABELS[entity].plural.toLowerCase()}`)
    .join(" · ");
  if (each.length <= PHONE_LINE) return each;
  return many(
    shown.reduce((sum, { n }) => sum + n, 0),
    "field",
    "fields",
  );
}

/**
 * The space left, or what the connection needs. Amber when it can't be used until somebody reconnects it,
 * when Google asks for a reconnect although it still works, when the settings that renew it are missing on
 * the server (both `connectionView`, that page's own rule), and when the space runs low (from 80 % used, as
 * there).
 */
function driveLine(status: DriveStatus, env: DriveEnv): SettingsLine {
  if (status.state === "needs_reconnect") return { text: "Needs reconnecting", needs: true };
  if (status.state === "disconnected") return { text: "Not connected" };
  const view = env.mode === "on" ? connectionView(status, env, formatDateTime) : null;
  if (view?.primary) {
    return {
      text: status.endsAt
        ? `Reconnect before ${formatIST(status.endsAt, "EEE d MMM")}`
        : "Reconnect once",
      needs: true,
    };
  }
  if (view?.notice) return { text: "Not fully set up on the server", needs: true };
  const space = spaceView(status);
  if (!space) return { text: "Connected" };
  return { text: space.line, needs: space.level !== "ok" };
}

/** Who can't be reached, then today's held emails (the Owner's); nobody and none, the good news. */
function notificationsLine(
  { unreachable, emailsHeld }: { unreachable: number; emailsHeld: number },
  { owner, notSetUp }: { owner: boolean; notSetUp: boolean },
): SettingsLine {
  const away = unreachable > 0 ? `${unreachable} can’t be reached` : null;
  if (emailsHeld > 0) {
    const held = heldEmailsWords(emailsHeld);
    // "today" is the one word a 375 px phone has no room for beside both numbers.
    return away
      ? { text: `${away} · ${held}`, more: " today", needs: true }
      : { text: `${held} today`, needs: true };
  }
  if (away) return { text: away, needs: true };
  if (notSetUp) return { text: "Not fully set up on the server", needs: true };
  return { text: owner ? "Everyone can be reached" : "Everyone on your tasks can be reached" };
}

/** Each section's line, by its key in `core/ui/shell/nav`'s `SETTINGS_SECTIONS`. */
export function settingsLines(
  overview: SettingsOverview,
  {
    today,
    owner,
    notSetUp,
    drive,
  }: {
    today: ISODate;
    owner: boolean;
    /** Push or email misses a server setting, as Notifications tells the Owner (`operationalWarning`). */
    notSetUp: boolean;
    drive: DriveEnv;
  },
): Readonly<Record<string, SettingsLine>> {
  const o = overview;
  const lines: Record<string, SettingsLine> = {};
  if (o.company) lines.company = { text: o.company };
  if (o.weekly_off_days) {
    lines["days-off"] = {
      text: [weeklyOff(o.weekly_off_days), o.next_holiday ? holiday(o.next_holiday, today) : null]
        .filter(Boolean)
        .join(" · "),
    };
  }
  if (
    o.working_hours_on !== undefined &&
    o.work_start_time &&
    o.work_end_time &&
    o.late_grace_minutes !== undefined
  ) {
    lines.thresholds = {
      text: workingHoursLine({
        workingHoursOn: o.working_hours_on,
        workStartTime: o.work_start_time,
        workEndTime: o.work_end_time,
        lateGraceMinutes: o.late_grace_minutes,
      }),
    };
  }
  if (o.unreachable !== undefined) {
    lines.notifications = notificationsLine(
      { unreachable: o.unreachable, emailsHeld: o.emails_held_today ?? 0 },
      { owner, notSetUp },
    );
  }
  if (o.job_titles !== undefined) {
    lines["job-titles"] = {
      text: o.job_titles === 0 ? "None yet" : many(o.job_titles, "title", "titles"),
    };
  }
  if (o.two_step !== undefined) {
    lines["sign-in"] = { text: `Two-step sign-in is ${o.two_step ? "on" : "off"}` };
  }
  if (o.receipt_above !== undefined && o.pay_day !== undefined) {
    const receipt =
      o.receipt_above === 0
        ? "Receipt for every claim"
        : `Receipt above ${formatRupees(o.receipt_above)}`;
    lines.expenses = { text: `${receipt} · pay day the ${ordinal(o.pay_day)}` };
  }
  if (o.task_types !== undefined) {
    lines["task-types"] = {
      text: o.task_types === 0 ? "None yet" : many(o.task_types, "type", "types"),
    };
  }
  if (o.fields) lines["custom-fields"] = { text: fieldsLine(o.fields, owner) };
  if (o.stage_presets !== undefined && o.templates !== undefined) {
    lines.templates = {
      text:
        o.stage_presets + o.templates === 0
          ? "None yet"
          : `${many(o.stage_presets, "preset", "presets")} · ${many(o.templates, "template", "templates")}`,
    };
  }
  if (o.drive) lines.drive = driveLine(toDriveStatus(o.drive), drive);
  return lines;
}
