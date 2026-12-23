/**
 * The day-after look at phone speed (`docs/runbooks/phone-speed.md`): the pure half of
 * `scripts/phone-speed.mjs`, unit-tested in `tests/phone-speed.test.ts`. It reads what
 * `src/core/observability/screen-speed.ts` sends to Sentry and compares one version the phones ran
 * with an earlier one.
 *
 * **It prints times, never how often a screen was opened:** this repository is public, and so are
 * its workflow logs. A screen with too few openings says "few" and is not judged.
 */

/** The cap on the server's first answer on the team's phones (CLAUDE.md, the speed gate). */
export const ANSWER_CAP_MS = 300;
/** Under this many openings a median is noise. */
export const ENOUGH_OPENS = 20;

const METRICS = { answer: "screen.first_answer", finished: "screen.finished" };

/** A released version, and a screen's pattern: the only names the report prints. */
const VERSION = /^v\d+\.\d+\.\d+$/;
const SCREEN = /^(?:\/(?:[a-z][a-z-]{0,30}|:id))+$/;

export const isVersion = (name) => VERSION.test(name);

/** The Sentry host for this account's region, from the public DSN's ingest host. */
export function sentryHost(dsn = "") {
  const region = /\.ingest\.(us|de)\.sentry\.io/.exec(dsn)?.[1];
  return region ? `https://${region}.sentry.io` : "https://sentry.io";
}

/**
 * The query for one of the two times, in each form Sentry may take: a row a screen for one
 * version, or a row a version (`version` left out). Its docs name the dataset (`tracemetrics`),
 * the scope it needs (`org:read`) and that a selected label groups the rows, but not how a metric
 * is named inside a median (read 22 Dec 2026), so the caller tries the forms in order and reports
 * Sentry's own words when none is taken.
 * @param {"answer" | "finished"} time
 * @param {{ org: string, days: number, how: string, version?: string | undefined }} scope
 */
export function speedQueries(time, { org, days, how, version }) {
  const name = METRICS[time];
  const forms = [
    {
      median: `p50(value,${name},distribution,millisecond)`,
      opens: `count(value,${name},distribution,millisecond)`,
      filter: "",
    },
    { median: "p50(value)", opens: "count(value)", filter: `metric.name:${name} ` },
  ];
  const label = version === undefined ? "version" : "screen";
  return forms.map(({ median, opens, filter }) => {
    const params = new URLSearchParams({
      dataset: "tracemetrics",
      statsPeriod: `${days}d`,
      environment: "production",
      project: "-1",
      per_page: "100",
      query: `${filter}how:${how} server:warm${version === undefined ? "" : ` version:${version}`}`,
      sort: `-${opens}`,
    });
    for (const field of [label, median, opens]) params.append("field", field);
    return {
      path: `/api/0/organizations/${encodeURIComponent(org)}/events/?${params}`,
      label,
      median,
      opens,
    };
  });
}

/**
 * The rows Sentry answered, whole ones only, and none whose name is not a version or a screen of
 * the app's: the address the times are sent to is public, so anyone could send a made-up name.
 * **Null when it answered rows and not one could be read:** it took the query and meant something
 * else by it, which is not "no times".
 * @typedef {{ name: string, median: number, opens: number }} SpeedRow
 * @param {{ data?: Record<string, unknown>[] }} answer
 * @param {{ label: string, median: string, opens: string }} form
 * @returns {SpeedRow[] | null}
 */
export function speedRows(answer, { label, median, opens }) {
  const data = answer.data ?? [];
  const rows = data.flatMap((row) => {
    const read = { name: String(row[label] ?? ""), median: row[median], opens: row[opens] };
    const named = (label === "version" ? VERSION : SCREEN).test(read.name);
    // Numbers only: `Number(null)` is 0, a median nothing beats.
    return named && Number.isFinite(read.median) && Number.isFinite(read.opens) ? [read] : [];
  });
  return rows.length === 0 && data.length > 0 ? null : rows;
}

/** `v4.10.0` after `v4.9.2`: release tags in order, newest first; anything else is left out. */
export function newestVersions(versions) {
  const parts = (version) => version.slice(1).split(".").map(Number);
  return [...new Set(versions)].filter(isVersion).sort((a, b) => {
    const [x, y] = [parts(a), parts(b)];
    return y[0] - x[0] || y[1] - x[1] || y[2] - x[2];
  });
}

/** Whether one release came out before another. */
export const isOlder = (version, other) =>
  version !== other && newestVersions([version, other])[0] === other;

/** The release rule (CLAUDE.md): over 100 ms, or over 10 % and at least 50 ms, is slower. */
export function isSlower(now, before) {
  const more = now - before;
  return more > 100 || (more >= 50 && more > before * 0.1);
}

/**
 * One version beside another, a line a screen, the slowest to finish first, under a verdict that
 * claims no more than it judged. The cap is for taps: opening the app also finds the server,
 * connects to it and is sent on from `/`.
 * @param {{ now: string, before?: string | undefined, how: string, answer: SpeedRow[], finished: SpeedRow[], was: SpeedRow[] }} times
 */
export function speedReport({ now, before, how, answer, finished, was }) {
  const enough = (row) => row !== undefined && row.opens >= ENOUGH_OPENS;
  const say = (row) =>
    row === undefined ? "–" : enough(row) ? `${Math.round(row.median)}` : "few";
  const of = (rows, name) => rows.find((row) => row.name === name);

  const capped = how === "tap";
  const slower = [];
  const overCap = [];
  let compared = 0;
  let timed = 0;
  // Opened often before and not once now: broken, moved, or just not opened yet. Said, not judged.
  const unseen = was.filter((row) => enough(row) && of(finished, row.name) === undefined);
  const lines = [...finished]
    .sort((a, b) => Number(enough(b)) - Number(enough(a)) || b.median - a.median)
    .map((row) => {
      const [first, earlier] = [of(answer, row.name), of(was, row.name)];
      const notes = [];
      if (capped && enough(first)) {
        timed += 1;
        if (first.median > ANSWER_CAP_MS) {
          overCap.push(row.name);
          notes.push(`over the ${ANSWER_CAP_MS} ms cap`);
        }
      }
      if (enough(row) && enough(earlier)) {
        compared += 1;
        if (isSlower(row.median, earlier.median)) {
          slower.push(row.name);
          notes.push(`slower than ${before}`);
        }
      }
      return `| ${row.name} | ${say(first)} | ${say(row)} | ${say(earlier)} | ${notes.join(", ")} |`;
    });

  const all = lines.length;
  for (const row of unseen)
    lines.push(`| ${row.name} | – | – | ${say(row)} | no times in ${now} |`);
  const verdict = [
    before === undefined
      ? `No version before ${now} to compare with.`
      : compared === 0
        ? `Nothing to compare yet: no screen has ${ENOUGH_OPENS} openings in both versions.`
        : `Compared ${compared} of ${all} screens with ${before}: ${slower.length ? `slower: ${slower.join(", ")}` : "none is slower"}.`,
    ...(!capped
      ? []
      : timed === 0
        ? [`Nothing to hold to the ${ANSWER_CAP_MS} ms cap yet.`]
        : [
            `Held ${timed} of ${all} to the ${ANSWER_CAP_MS} ms cap: ${overCap.length ? `over it: ${overCap.join(", ")}` : "none is over it"}.`,
          ]),
    ...(unseen.length
      ? [
          `No times in ${now} yet, though opened often in ${before}: ${unseen.map(({ name }) => name).join(", ")}.`,
        ]
      : []),
  ].join(" ");
  const text = [
    verdict,
    "",
    `Typical times (median, ms) on the team's phones, a warm server. "few": under ${ENOUGH_OPENS} openings, not judged.`,
    "",
    `| Screen | First answer | Finished | Finished in ${before ?? "–"} | |`,
    "|---|---|---|---|---|",
    ...lines,
  ].join("\n");
  return { text, compared, timed, slower, overCap };
}
