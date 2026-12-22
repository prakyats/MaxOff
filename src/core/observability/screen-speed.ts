/**
 * Phone speed (owner, 2 Dec 2026: "real-phone timing": timings only, no person identified, kept
 * 30 days, so each release can be compared with the one before on the team's own phones;
 * ARCHITECTURE §18.4, the runbook `docs/runbooks/phone-speed.md`).
 *
 * Every signed-in screen opened **from the server** sends two times to Sentry as metrics:
 *
 * - `screen.first_answer`: from the tap to the server's first byte (what the 300 ms cap is about);
 * - `screen.ready`: from the tap to the screen's content being there (no loading outline left).
 *
 * **Nothing personal is sent.** A screen is a pattern (`/tasks/:id`, never the id or the search
 * words), and `scrubMetric` lets through the four labels named here and the SDK's own `sentry.*`
 * ones: no member id, no name, no role (there is one Owner, so a role would name a person).
 *
 * Pure functions, unit-tested; the browser half is `screen-speed-sdk.ts`, loaded with the SDK.
 */
export const SPEED_METRICS = ["screen.first_answer", "screen.ready"] as const;
export type SpeedMetricName = (typeof SPEED_METRICS)[number];

/** How the screen was opened: a tap (or the app's own move), a back or forward, or the app itself. */
export type OpenedBy = "tap" | "back" | "launch";
/** Whether the request started the server up (`isolate.ts`): the cap is for a warm one. */
export type ServerStart = "warm" | "cold" | "unknown";

export type ScreenOpen = {
  how: OpenedBy;
  /** Tap → the server's first byte, ms. */
  answer: number;
  /** Tap → the content is there, ms. */
  ready: number;
};

/** Past this a time is a clock that moved or a phone that slept, never a screen opening. */
export const LONGEST_OPEN_MS = 120_000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_MONTH = /^\d{4}-\d{2}$/;
/** A part of a route's own name ("end-of-day"): what the app's folders are called. */
const ROUTE_WORD = /^[a-z][a-z-]{0,30}$/;
const SCREEN = /^\/(?:(?:[a-z][a-z-]{0,30}|:id|:date|:month|:x)(?:\/(?!$)|$))*$/;

/**
 * The screen an address shows, as its pattern: ids, dates and months become `:id`, `:date` and
 * `:month`, and anything that is not a plain route word becomes `:x`, so no record and no typed
 * text can be named. The query string and the fragment are dropped.
 */
export function screenPattern(address: string): string {
  const path = address.split(/[?#]/)[0] ?? "";
  const parts = path
    .split("/")
    .filter(Boolean)
    .map((part) => {
      if (UUID.test(part)) return ":id";
      if (ISO_DATE.test(part)) return ":date";
      if (ISO_MONTH.test(part)) return ":month";
      return ROUTE_WORD.test(part) ? part : ":x";
    });
  return `/${parts.join("/")}`;
}

function sane({ how, answer, ready }: ScreenOpen): ScreenOpen | null {
  const possible = answer >= 0 && ready >= answer && ready <= LONGEST_OPEN_MS;
  return possible ? { how, answer, ready } : null;
}

/** A move that has ended, on the browser's own clock (`performance.now()`), as its records are. */
export type Move = {
  history: boolean;
  tappedAt: number;
  /** When the app called it finished: the new address, and no loading outline left. */
  finishedAt: number;
};

/** The part of the browser's record of a request this reads (`PerformanceResourceTiming`). */
export type AnswerRecord = { startTime: number; responseStart: number; responseEnd: number };

/** The tap's time is whole milliseconds, the record's is not: they agree within this. */
const SAME_MOMENT_MS = 20;

/**
 * A move as a timed opening, with the browser's record of the screen's own request, or null when
 * the screen came from the phone's memory: the request is an earlier move's, or a back showed
 * the screen first and re-read it after. Counted, those would make every release look faster.
 *
 * A tap made before the screen's outline was fetched can be called finished while the answer is
 * still out (the address moves first, IDEAS "`NavProgress` can end a move"). Its content is there
 * once the answer is, so the record's end is taken: skipped, the slowest openings would be the
 * ones never counted.
 */
export function openFromMove(move: Move, record: AnswerRecord): ScreenOpen | null {
  const { history, tappedAt, finishedAt } = move;
  if (record.startTime < tappedAt - SAME_MOMENT_MS || record.responseStart <= 0) return null;
  const early = finishedAt < record.responseStart;
  if (early && history) return null;
  return sane({
    how: history ? "back" : "tap",
    answer: Math.max(0, record.responseStart - tappedAt),
    ready: (early ? record.responseEnd : finishedAt) - tappedAt,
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
    ready: load.domInteractive - from,
  });
}

/**
 * Whether an answer's request started the server up, from the `Server-Timing` header the proxy
 * puts on every answer (`isolate;desc="n=1 age=3"`: the isolate's first request).
 */
export function serverStart(
  timings: readonly { name: string; description: string }[] | undefined,
): ServerStart {
  const isolate = timings?.find((timing) => timing.name === "isolate");
  const count = isolate ? /(?:^|\s)n=(\d+)/.exec(isolate.description)?.[1] : undefined;
  if (count === undefined) return "unknown";
  return count === "1" ? "cold" : "warm";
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
    { name: "screen.ready", value: Math.round(open.ready), attributes },
  ];
}

const LABELS: readonly string[] = [
  "screen",
  "how",
  "server",
  "version",
] satisfies (keyof SpeedLabels)[];

/**
 * `beforeSendMetric`, the last word before a metric leaves the browser. Only the two speed
 * metrics pass, with their four labels and the SDK's own `sentry.*` ones (release, environment,
 * version of the SDK). The SDK adds the member id the error reports carry (`user.id`); it is
 * dropped here. A screen that is not a pattern is not sent at all.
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
  if (typeof attributes.screen !== "string" || !SCREEN.test(attributes.screen)) return null;
  return { ...metric, attributes };
}
