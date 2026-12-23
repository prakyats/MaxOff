/**
 * Phone speed (owner, 2 Dec 2026: "real-phone timing": timings only, no person identified, kept
 * 30 days, so each release can be compared with the one before on the team's own phones;
 * ARCHITECTURE §18.4, the runbook `docs/runbooks/phone-speed.md`).
 *
 * Every shared screen a phone opened **from the server**, by a tap or by opening the app, sends two
 * times to Sentry as metrics:
 *
 * - `screen.first_answer`: from the tap to the server's first byte (what the 300 ms cap is about);
 * - `screen.finished`: from the tap to the whole answer being in and the bar gone (the release
 *   rule's "finished page").
 *
 * MaxOff's own table counts the first of them, for taps a warm server answered (`app-speed.ts`; the
 * Owner's App speed page).
 *
 * **Nothing personal is sent.** A screen is a pattern (`/tasks/:id`, never the id or the search
 * words) and one of `SHARED_SCREENS`: with one Owner, the name of a screen only the Owner opens
 * would say who opened it, so those are not timed. `scrubMetric` lets through the four labels
 * named here and the SDK's own `sentry.*` ones: no member id, no name, no role.
 *
 * Pure functions, unit-tested. The browser half listens in `screen-speed-watch.ts` and sends from
 * `screen-speed-sdk.ts` (Sentry) and `app-speed.ts` (MaxOff).
 */
export const SPEED_METRICS = ["screen.first_answer", "screen.finished"] as const;
export type SpeedMetricName = (typeof SPEED_METRICS)[number];

/**
 * How the screen was opened: a tap (or the app's own move), or the app being opened. A back or
 * forward is not timed: the phone shows it from its memory, and re-reads it after.
 */
export type OpenedBy = "tap" | "launch";
/** Whether the server was only just starting (`isolate.ts`): the cap is for a warm one. */
export type ServerStart = "warm" | "cold" | "unknown";

export type ScreenOpen = {
  how: OpenedBy;
  /** Tap → the server's first byte, ms. */
  answer: number;
  /** Tap → the whole answer in and the bar gone, ms. */
  finished: number;
};

/**
 * The screens more than one person can open, and the only ones timed. `tests/phone-speed.test.ts`
 * holds the list to the pages and their permissions, so a new page fails there until it is put
 * here or found to be the Owner's alone.
 */
export const SHARED_SCREENS: readonly string[] = [
  "/approvals",
  "/calendar",
  "/clients",
  "/clients/:id",
  "/clients/:id/brand",
  "/clients/:id/contacts/:id",
  "/clients/:id/projects",
  "/clients/:id/projects/:id",
  "/clients/items",
  "/clients/items/decide",
  "/leave",
  "/leave/attendance",
  "/leave/expenses",
  "/leave/extra-work",
  "/me",
  "/me/guide",
  "/my-day",
  "/notifications",
  "/people",
  "/people/:id",
  "/reports",
  "/settings",
  "/settings/custom-fields",
  "/settings/job-titles",
  "/settings/notifications",
  "/settings/templates",
  "/tasks",
  "/tasks/:id",
  "/tasks/all",
  "/tasks/requests",
  "/today",
];

/** Past this a time is a clock that moved or a phone that slept, never a screen opening. */
export const LONGEST_OPEN_MS = 120_000;

/** The most times one phone sends MaxOff at once (`app-speed.ts`; `app_speed_add` takes no more). */
export const APP_SPEED_AT_ONCE = 40;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The screen an address shows, as its pattern; null when it is not one that is timed. */
export function timedScreen(address: string): string | null {
  const path = address.split(/[?#]/)[0] ?? "";
  const parts = path.split("/").filter(Boolean);
  const pattern = `/${parts.map((part) => (UUID.test(part) ? ":id" : part)).join("/")}`;
  return SHARED_SCREENS.includes(pattern) ? pattern : null;
}

function sane({ how, answer, finished }: ScreenOpen): ScreenOpen | null {
  const possible = answer >= 0 && finished >= answer && finished <= LONGEST_OPEN_MS;
  return possible ? { how, answer, finished } : null;
}

/** A move that has ended, on the browser's own clock (`performance.now()`), as its records are. */
export type Move = {
  tappedAt: number;
  /** When the bar went: the new address, and no loading screen it knows. */
  finishedAt: number;
};

/** The part of the browser's record of a request this reads (`PerformanceResourceTiming`). */
export type AnswerRecord = { startTime: number; responseStart: number; responseEnd: number };

/** Two clocks' readings of one moment agree within this (a tap's time is whole milliseconds). */
const SAME_MOMENT_MS = 20;
/** A request may begin this long after it was asked for: an iPhone hands it to another process. */
const LATE_START_MS = 100;

/** Whether something happened after a tap, or with it, and not before. */
export function sinceTap(at: number, tappedAt: number): boolean {
  return at >= tappedAt - SAME_MOMENT_MS;
}

/**
 * Whether a record is of the request that was sent at `askedAt`. Its address does not say: a
 * screen asked for twice from the same place (tapped twice, or visited again) often has one
 * address for both, and the two answers can come in either order.
 */
export function isAnswerTo({ startTime }: AnswerRecord, askedAt: number): boolean {
  return sinceTap(startTime, askedAt) && startTime <= askedAt + LATE_START_MS;
}

/**
 * A tap as a timed opening, with the browser's record of the screen's own request, or null when
 * that record is not whole. **The end is the later of the two:** on most screens the bar goes at
 * the outline, long before the content (it knows only the shared loading screen, and can go before
 * even that, IDEAS "`NavProgress` can end a move"); on the others it goes after the last byte.
 */
export function openFromMove(move: Move, record: AnswerRecord): ScreenOpen | null {
  const { tappedAt, finishedAt } = move;
  if (record.responseStart <= 0) return null;
  return sane({
    how: "tap",
    answer: Math.max(0, record.responseStart - tappedAt),
    finished: Math.max(finishedAt, record.responseEnd) - tappedAt,
  });
}

/** The part of the browser's own page-load record this reads (`PerformanceNavigationTiming`). */
export type PageLoad = {
  responseStart: number;
  /** The whole page has arrived and been read (its last streamed section included). */
  domInteractive: number;
  /** When a page prepared ahead was shown; 0 otherwise. */
  activationStart?: number;
};

/** The app's own opening (a page load) as a timed opening, or null when it cannot be told. */
export function openFromPageLoad(load: PageLoad, wasHidden: boolean): ScreenOpen | null {
  if (wasHidden || load.responseStart <= 0 || load.domInteractive <= 0) return null;
  const from = load.activationStart ?? 0;
  return sane({
    how: "launch",
    answer: load.responseStart - from,
    finished: load.domInteractive - from,
  });
}

/** A server this young may still be starting (one to four seconds on staging, `isolate.ts`). */
const STARTING_MS = 5_000;

/**
 * Whether an answer's request met a server that was only just starting, from the `Server-Timing`
 * header the proxy puts on every answer (`isolate;desc="n=1 age=3"`). Its first request is not
 * enough: opening the app asks for `/`, which the proxy answers by itself (n=1), and the home
 * screen after it (n=2) is the one that waits for the rest of the server to start.
 */
export function serverStart(
  timings: readonly { name: string; description: string }[] | undefined,
): ServerStart {
  const isolate = timings?.find((timing) => timing.name === "isolate")?.description ?? "";
  const [, count, age] = /(?:^|\s)n=(\d+) age=(\d+)/.exec(isolate) ?? [];
  if (count === undefined || age === undefined) return "unknown";
  return count === "1" || Number(age) < STARTING_MS ? "cold" : "warm";
}

/** The four labels a time carries, and the only ones. */
export type SpeedLabels = {
  screen: string;
  how: OpenedBy;
  server: ServerStart;
  /** The MaxOff version the phone was running (`NEXT_PUBLIC_APP_VERSION`: the release tag). */
  version: string;
};

export type SpeedMetric = { name: SpeedMetricName; value: number; attributes: SpeedLabels };

/** The two metrics of one opening, in whole milliseconds. */
export function speedMetrics(open: ScreenOpen, labels: Omit<SpeedLabels, "how">): SpeedMetric[] {
  const attributes: SpeedLabels = { ...labels, how: open.how };
  return [
    { name: "screen.first_answer", value: Math.round(open.answer), attributes },
    { name: "screen.finished", value: Math.round(open.finished), attributes },
  ];
}

const LABELS: readonly string[] = [
  "screen",
  "how",
  "server",
  "version",
] satisfies (keyof SpeedLabels)[];

/**
 * `beforeSendMetric`: only the two speed metrics pass, for a shared screen, with their four labels
 * and the SDK's own `sentry.*` ones (release, environment, version of the SDK). The SDK adds the
 * member id the error reports carry (`user.id`) before it; it is dropped here.
 *
 * It is not the last word: an attribute set on a Sentry **scope** is added after it. Nothing sets
 * one (`screen-speed-sdk.test.ts` checks).
 */
export function scrubMetric<
  M extends { name: string; attributes?: Record<string, unknown> | undefined },
>(metric: M): M | null {
  if (!(SPEED_METRICS as readonly string[]).includes(metric.name)) return null;
  const attributes = Object.fromEntries(
    Object.entries(metric.attributes ?? {}).filter(
      ([key]) => LABELS.includes(key) || key.startsWith("sentry."),
    ),
  );
  if (!SHARED_SCREENS.some((screen) => screen === attributes.screen)) return null;
  return { ...metric, attributes };
}
