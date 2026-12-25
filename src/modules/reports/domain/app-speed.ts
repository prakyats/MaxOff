import { addISTDays, formatIST, type ISODate, istDayStart } from "@/core/time";

/**
 * App speed (owner 23 Dec 2026, "the answer first"; DATA-MODEL §9.z, ARCHITECTURE §18.4): how fast each
 * screen opens on the team's phones and laptops, as the Owner's page says it. It judges the app, never a person:
 * a typical time per screen, never how often it was opened. Pure.
 */

/** The limit for the first answer to a tap (CLAUDE.md, the speed gate). */
export const SPEED_LIMIT_MS = 300;
/** The database keeps today and the 29 days before it. */
const KEPT_DAYS = 30;
/** The days the panel draws, today the last. */
export const SPEED_DAYS = 14;

/** What each timed screen is called: its own title, or what it shows. Held to the timed list by a test. */
export const SCREEN_NAMES: Readonly<Record<string, string>> = {
  "/approvals": "Approvals",
  "/calendar": "Calendar",
  "/clients": "Clients",
  "/clients/:id": "A client",
  "/clients/:id/about": "About a client",
  "/clients/:id/contacts/:id": "A client’s contact",
  "/clients/:id/projects/:id": "A project",
  "/clients/items": "All deliverables",
  "/clients/items/decide": "Unfinished deliverables",
  "/leave": "Leave",
  "/leave/attendance": "Attendance",
  "/leave/expenses": "Expenses",
  "/leave/extra-work": "Extra work",
  "/me": "Me",
  "/me/guide": "How MaxOff works",
  "/me/privacy": "Your information",
  "/my-day": "My Day",
  "/notifications": "Alerts",
  "/people": "People",
  "/people/:id": "A person’s profile",
  "/reports": "Reports",
  "/settings": "Settings",
  "/settings/custom-fields": "Custom fields",
  "/settings/job-titles": "Job titles",
  "/settings/notifications": "Notifications",
  "/settings/templates": "Templates",
  "/tasks": "Tasks",
  "/tasks/:id": "A task",
  "/tasks/all": "All tasks",
  "/tasks/requests": "Suggested tasks",
  "/today": "Today",
};

/** One screen of the page, or every screen together. */
export type SpeedScreen = {
  /** The screen's pattern, or "all". */
  key: string;
  name: string;
  /** The typical time since the newest release with openings enough, else of the last 7 days, ms. */
  ms: number;
  /** That release's first day; null: no release has openings enough, so the last 7 days together. */
  since: ISODate | null;
  /** The typical time in the release before; null: nothing to compare with. */
  before: number | null;
  /** The last 14 days' typical times, oldest first; null: too few openings that day. */
  days: readonly (number | null)[];
};

/** The page's two groups, always apart: a laptop on the office's Wi-Fi answers on other terms. */
export const SPEED_DEVICES = ["phones", "laptops"] as const;
export type SpeedDevices = (typeof SPEED_DEVICES)[number];

export type SpeedGroup = {
  /** Every screen together; null until a release has enough openings. */
  all: SpeedScreen | null;
  /** The screens with enough openings, slowest first. */
  screens: readonly SpeedScreen[];
};
export type AppSpeed = Readonly<Record<SpeedDevices, SpeedGroup>>;

export const isSlow = (ms: number): boolean => ms > SPEED_LIMIT_MS;

/** "340 ms", "1,240 ms". */
export const msWords = (ms: number): string => `${ms.toLocaleString("en-IN")} ms`;

/** "45 ms slower", "12 ms faster", "as before"; null with nothing to compare with. */
export function speedChange({ ms, before }: Pick<SpeedScreen, "ms" | "before">): string | null {
  if (before === null) return null;
  if (ms === before) return "as before";
  return `${msWords(Math.abs(ms - before))} ${ms > before ? "slower" : "faster"}`;
}

/** Slowest first, two alike by name. */
export function slowestFirst(screens: readonly SpeedScreen[]): SpeedScreen[] {
  return [...screens].sort((a, b) => b.ms - a.ms || a.name.localeCompare(b.name));
}

/**
 * A screen's name inside a sentence. "A client is slow" would speak of the client, so a record's
 * screen says it is a page.
 */
function inSentence(name: string, first: boolean): string {
  const whole = /^A [^’]+$/.test(name) ? `${name}’s page` : name;
  return first || !whole.startsWith("A ") ? whole : `a ${whole.slice(2)}`;
}

/** Up to this many slow screens are named in the answer; more are counted (the list names them). */
const NAMED = 3;

/**
 * Every screen together reaches 20 openings before each one does, so it speaks first: over the limit while
 * no screen is. Which screen it is, nobody can say yet.
 */
const slowTogether = ({ all, screens }: SpeedGroup): boolean =>
  all !== null && isSlow(all.ms) && !screens.some(({ ms }) => isSlow(ms));

/** What is slow in one group: "Calendar and Tasks", "4 screens", "All screens together"; null: nothing. */
function slowIn(group: SpeedGroup, first: boolean): { what: string; many: boolean } | null {
  if (slowTogether(group)) {
    return { what: `${first ? "All" : "all"} screens together`, many: true };
  }
  const slow = group.screens.filter(({ ms }) => isSlow(ms));
  if (slow.length === 0) return null;
  if (slow.length > NAMED) return { what: `${slow.length} screens`, many: true };
  const names = slow.map(({ name }, index) => inSentence(name, first && index === 0));
  const last = names.pop()!;
  return names.length === 0
    ? { what: last, many: false }
    : { what: `${names.join(", ")} and ${last}`, many: true };
}

/** Whether the very same screens are slow on both, in whatever order: only then are they said once. */
function sameSlow(phones: SpeedGroup, laptops: SpeedGroup): boolean {
  if (slowTogether(phones) || slowTogether(laptops)) {
    return slowTogether(phones) && slowTogether(laptops);
  }
  const [a, b] = [phones, laptops].map(({ screens }) =>
    screens.filter(({ ms }) => isSlow(ms)).map(({ key }) => key),
  ) as [string[], string[]];
  return a.length === b.length && a.every((key) => b.includes(key));
}

/** The page's answer: "Calendar is slow on phones", or "Every screen is fast". Screens: slowest first. */
export function speedAnswer({ phones, laptops }: AppSpeed): string {
  const onPhones = slowIn(phones, true);
  const onLaptops = slowIn(laptops, onPhones === null);
  if (onPhones === null && onLaptops === null) {
    const none = phones.screens.length === 0 && laptops.screens.length === 0;
    return none ? "All screens together are fast" : "Every screen is fast";
  }
  const says = ({ what, many }: { what: string; many: boolean }) =>
    `${what} ${many ? "are" : "is"} slow`;
  if (onLaptops === null) return `${says(onPhones!)} on phones`;
  if (onPhones === null) return `${says(onLaptops)} on laptops`;
  return sameSlow(phones, laptops)
    ? `${says(onPhones)} on phones and laptops`
    : `${says(onPhones)} on phones, ${onLaptops.what} on laptops`;
}

/** The line under the answer: how the others do, and what they are compared with. */
export function speedAnswerSub(speed: AppSpeed): string {
  // Only the kind that has a time is spoken for: the other list says "No timings yet".
  const timed = SPEED_DEVICES.filter(
    (device) => speed[device].all !== null || speed[device].screens.length > 0,
  );
  const where = `On the team’s ${timed.join(" and ")}`;
  const screens = SPEED_DEVICES.flatMap((device) => speed[device].screens);
  if (screens.length === 0 || SPEED_DEVICES.some((device) => slowTogether(speed[device]))) {
    return `${where}. Each screen says its own time once it has been opened 20 times in the last 7 days.`;
  }
  const slow = screens.filter(({ ms }) => isSlow(ms)).length;
  const fast = screens.length - slow;
  const limit = `under ${SPEED_LIMIT_MS} ms`;
  const others =
    fast === 0
      ? `None opens in ${limit}.`
      : slow === 0
        ? fast === 1
          ? `It opens in ${limit}.`
          : `All ${fast} open in ${limit}.`
        : `The other ${fast === 1 ? "one opens" : `${fast} open`} in ${limit}.`;
  if (screens.every(({ since }) => since === null)) {
    return `${others} ${where}, in the last 7 days.`;
  }
  return screens.some(({ before }) => before !== null)
    ? `${others} ${where}, against the release before.`
    : `${others} ${where}; nothing to compare with yet.`;
}

/** A bar's full width, ms: the limit stands at three quarters, or further left for a slower screen. */
export function speedScale(screens: readonly Pick<SpeedScreen, "ms">[]): number {
  return Math.min(1_000, Math.max(400, ...screens.map(({ ms }) => ms)));
}

/** A time's share of a bar, 0 to 100. */
export const speedShare = (ms: number, scale: number): number => Math.min(100, (ms / scale) * 100);

/** "21 Dec". */
const dayWords = (day: ISODate): string => formatIST(istDayStart(day), "d MMM");

/** The first day the panel draws: "10 Dec". */
export const firstDayWords = (today: ISODate): string =>
  dayWords(addISTDays(today, 1 - SPEED_DAYS));

/** The release came out before the days that are kept: its own day is not known any more. */
const dayUnknown = (since: ISODate, today: ISODate): boolean =>
  since <= addISTDays(today, 1 - KEPT_DAYS);

/** The panel's first line: "Since the release of 21 Dec", "In the last 7 days". */
export function sinceWords(since: ISODate | null, today: ISODate): string {
  if (since === null) return "In the last 7 days";
  return dayUnknown(since, today)
    ? `In the last ${KEPT_DAYS} days`
    : `Since the release of ${dayWords(since)}`;
}

/**
 * What stands beside a line's time: how it changed since the release before. A time of the last 7 days
 * together says that instead, where another line has a release of its own (`mixed`): it is no release's, so
 * it is never faster or slower.
 */
export const lineNote = (screen: SpeedScreen, mixed: boolean): string | null =>
  screen.since !== null ? speedChange(screen) : mixed ? "last 7 days" : null;

/** The line under it: "Before that release", or "The release before" where none was named. */
export const beforeWords = (since: ISODate, today: ISODate): string =>
  dayUnknown(since, today) ? "The release before" : "Before that release";

/**
 * "287 to 344 ms"; one day alone is named ("340 ms today", "340 ms on 21 Dec"), or it would read as
 * the first day's, which stands above it. Null when no day has enough openings.
 */
export function speedRange(days: readonly (number | null)[], today: ISODate): string | null {
  const known = days.filter((ms) => ms !== null);
  if (known.length === 0) return null;
  if (known.length === 1) {
    const day = addISTDays(today, days.findIndex((ms) => ms !== null) + 1 - days.length);
    return `${msWords(known[0]!)} ${day === today ? "today" : `on ${dayWords(day)}`}`;
  }
  const [least, most] = [Math.min(...known), Math.max(...known)];
  return least === most ? msWords(most) : `${least.toLocaleString("en-IN")} to ${msWords(most)}`;
}

/** The drawn days for a screen reader: the range, and how many days went over the limit. */
export function daysLabel(days: readonly (number | null)[], today: ISODate): string {
  const over = days.filter((ms) => ms !== null && isSlow(ms)).length;
  const above =
    over === 0
      ? "no day over the limit"
      : `over the limit on ${over} ${over === 1 ? "day" : "days"}`;
  return `The last ${SPEED_DAYS} days: ${speedRange(days, today) ?? "too few openings"}, ${above}`;
}
