/**
 * The day-after look at phone speed (`docs/runbooks/phone-speed.md`): the pure half of
 * `scripts/phone-speed.mjs`, unit-tested in `tests/phone-speed.test.ts`. It reads what
 * `src/core/observability/screen-speed.ts` sends to Sentry and compares the newest version the
 * phones ran with the one before.
 *
 * **It prints times, never how often a screen was opened:** this repository is public, and so are
 * its workflow logs. A screen with too few openings says "few" and is not judged.
 */

/** The cap on the server's first answer on the team's phones (CLAUDE.md, the speed gate). */
export const ANSWER_CAP_MS = 300;
/** Under this many openings a median is noise. */
export const ENOUGH_OPENS = 20;

const METRICS = { answer: "screen.first_answer", ready: "screen.ready" };

/** The Sentry host for this account's region, from the public DSN's ingest host. */
export function sentryHost(dsn = "") {
  const region = /\.ingest\.(us|de)\.sentry\.io/.exec(dsn)?.[1];
  return region ? `https://${region}.sentry.io` : "https://sentry.io";
}

/**
 * The query for one of the two times, in each form Sentry may take. Its docs name the dataset
 * (`tracemetrics`), the scope it needs (`org:read`) and that a selected label groups the rows,
 * but not how a metric is named inside a median (read 22 Dec 2026), so the caller tries the
 * forms in order and reports Sentry's own words when none is taken.
 * @param {"answer" | "ready"} time
 * @param {{ org: string, days: number, how: string }} scope
 */
export function speedQueries(time, { org, days, how }) {
  const name = METRICS[time];
  const forms = [
    {
      median: `p50(value,${name},distribution,millisecond)`,
      opens: `count(value,${name},distribution,millisecond)`,
      filter: "",
    },
    { median: "p50(value)", opens: "count(value)", filter: `metric.name:${name} ` },
  ];
  return forms.map(({ median, opens, filter }) => {
    const params = new URLSearchParams({
      dataset: "tracemetrics",
      statsPeriod: `${days}d`,
      environment: "production",
      project: "-1",
      per_page: "100",
      query: `${filter}how:${how} server:warm`,
      sort: `-${opens}`,
    });
    for (const field of ["screen", "version", median, opens]) params.append("field", field);
    return {
      path: `/api/0/organizations/${encodeURIComponent(org)}/events/?${params}`,
      median,
      opens,
    };
  });
}

/**
 * @typedef {{ screen: string, version: string, median: number, opens: number }} SpeedRow
 * @param {{ data?: Record<string, unknown>[] }} answer
 * @param {{ median: string, opens: string }} form
 * @returns {SpeedRow[]}
 */
export function speedRows(answer, { median, opens }) {
  return (answer.data ?? []).flatMap((row) => {
    const read = { median: Number(row[median]), opens: Number(row[opens]) };
    const named = typeof row.screen === "string" && typeof row.version === "string";
    if (!named || !Number.isFinite(read.median) || !Number.isFinite(read.opens)) return [];
    return [{ screen: String(row.screen), version: String(row.version), ...read }];
  });
}

/** `v4.10.0` after `v4.9.2`: release tags in order, newest first; anything else is left out. */
export function newestVersions(versions) {
  const parts = (version) => version.slice(1).split(".").map(Number);
  return [...new Set(versions)]
    .filter((version) => /^v\d+\.\d+\.\d+$/.test(version))
    .sort((a, b) => {
      const [x, y] = [parts(a), parts(b)];
      return y[0] - x[0] || y[1] - x[1] || y[2] - x[2];
    });
}

/** The release rule (CLAUDE.md): over 100 ms, or over 10 % and at least 50 ms, is slower. */
export function isSlower(now, before) {
  const more = now - before;
  return more > 100 || (more >= 50 && more > before * 0.1);
}

/**
 * The two newest versions side by side, a line a screen, the slowest to be ready first.
 * @param {{ answer: SpeedRow[], ready: SpeedRow[] }} rows
 * @returns {{ text: string, slower: string[], overCap: string[] }}
 */
export function speedReport({ answer, ready }) {
  const [now, before] = newestVersions([...answer, ...ready].map(({ version }) => version));
  if (!now) return { text: "No times from a released version yet.", slower: [], overCap: [] };
  const pick = (rows, version, screen) =>
    rows.find((row) => row.version === version && row.screen === screen);
  const enough = (row) => row !== undefined && row.opens >= ENOUGH_OPENS;
  const say = (row) =>
    row === undefined ? "–" : enough(row) ? `${Math.round(row.median)}` : "few";

  const slower = [];
  const overCap = [];
  const lines = ready
    .filter(({ version }) => version === now)
    .sort((a, b) => Number(enough(b)) - Number(enough(a)) || b.median - a.median)
    .map((row) => {
      const { screen } = row;
      const first = pick(answer, now, screen);
      const was = pick(ready, before, screen);
      const notes = [];
      if (enough(first) && first.median > ANSWER_CAP_MS) {
        overCap.push(screen);
        notes.push(`over the ${ANSWER_CAP_MS} ms cap`);
      }
      if (enough(row) && enough(was) && isSlower(row.median, was.median)) {
        slower.push(screen);
        notes.push(`slower than ${before}`);
      }
      return `| ${screen} | ${say(first)} | ${say(row)} | ${say(was)} | ${notes.join(", ")} |`;
    });
  const text = [
    `Typical times (median, ms) on the team's phones, warm server, ${now}${before ? ` against ${before}` : ""}.`,
    `"few": under ${ENOUGH_OPENS} openings, not judged.`,
    "",
    `| Screen | First answer | Ready | Ready in ${before ?? "–"} | |`,
    "|---|---|---|---|---|",
    ...lines,
  ].join("\n");
  return { text, slower, overCap };
}
