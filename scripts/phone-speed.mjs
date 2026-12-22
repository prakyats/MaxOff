// Prints the phone speed of one version beside an earlier one (docs/runbooks/phone-speed.md), read
// from Sentry. Read only: a handful of GET requests a run, nothing written anywhere.
//
//   SENTRY_AUTH_TOKEN=… SENTRY_ORG=… node scripts/phone-speed.mjs
//     [--days 14] [--how tap|launch] [--against v4.10.0]
//
// The newest version is compared with the one before it, or with `--against`. Run by the "Phone
// speed" workflow (.github/workflows/phone-speed.yml). The token needs `org:read`.
import { appendFileSync } from "node:fs";
import { parseArgs } from "node:util";

import {
  isOlder,
  isVersion,
  newestVersions,
  sentryHost,
  speedQueries,
  speedReport,
  speedRows,
} from "./lib/phone-speed.mjs";

const stop = (message) => {
  console.error(message);
  process.exit(1);
};

const { values } = parseArgs({
  options: {
    days: { type: "string", default: "14" },
    how: { type: "string", default: "tap" },
    against: { type: "string", default: "" },
  },
});
const { how, against } = values;
const token = process.env.SENTRY_AUTH_TOKEN;
const org = process.env.SENTRY_ORG;
if (!token || !org)
  stop("SENTRY_AUTH_TOKEN and SENTRY_ORG are needed (docs/runbooks/phone-speed.md).");
const days = Number(values.days);
if (!Number.isInteger(days) || days < 1 || days > 30)
  stop("--days is 1 to 30: Sentry keeps these times for 30 days.");
if (!["tap", "launch"].includes(how)) stop("--how is tap or launch.");
if (against !== "" && !isVersion(against)) stop("--against is a released version, like v4.10.0.");
const host = sentryHost(process.env.NEXT_PUBLIC_SENTRY_DSN);

/** The first form of the query Sentry takes; its own words when it takes none. */
async function read(time, version) {
  const refused = [];
  for (const form of speedQueries(time, { org, days, how, version })) {
    const answer = await fetch(`${host}${form.path}`, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(30_000),
    });
    const rows = answer.ok ? speedRows(await answer.json(), form) : null;
    if (rows) return rows;
    refused.push(
      answer.ok
        ? "200, but no row of it can be read"
        : `${answer.status} ${(await answer.text()).slice(0, 300)}`,
    );
    if (answer.status === 401 || answer.status === 403) break;
  }
  throw new Error(`Sentry gave no times for "${time}": ${refused.join(" | ")}`);
}

try {
  const versions = newestVersions((await read("finished")).map(({ name }) => name));
  const now = versions[0];
  if (against && now && !isOlder(against, now))
    stop(`--against is a version before the newest the phones ran, which is ${now}.`);
  const before = against || versions[1];
  const title = `## Phone speed: ${now ?? "no version yet"}${before ? ` against ${before}` : ""} (production, last ${days} days, opened by ${how})`;
  const body = now
    ? speedReport({
        now,
        before,
        how,
        answer: await read("answer", now),
        finished: await read("finished", now),
        was: before ? await read("finished", before) : [],
      }).text
    : "No times from a released version yet: nothing was judged.";
  const page = `${title}\n\n${body}\n`;
  process.stdout.write(page);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, page);
} catch (error) {
  stop(error instanceof Error ? error.message : String(error));
}
