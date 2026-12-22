// Prints the phone speed of the two newest versions (docs/runbooks/phone-speed.md), read from
// Sentry. Read only: at most four GET requests a run, nothing written anywhere.
//
//   SENTRY_AUTH_TOKEN=… SENTRY_ORG=… node scripts/phone-speed.mjs [--days 14] [--how tap|back|launch]
//
// Run by the "Phone speed" workflow (.github/workflows/phone-speed.yml). The token needs `org:read`.
import { appendFileSync } from "node:fs";
import { parseArgs } from "node:util";

import { sentryHost, speedQueries, speedReport, speedRows } from "./lib/phone-speed.mjs";

const { values } = parseArgs({
  options: {
    days: { type: "string", default: "14" },
    how: { type: "string", default: "tap" },
  },
});
const token = process.env.SENTRY_AUTH_TOKEN;
const org = process.env.SENTRY_ORG;
if (!token || !org) {
  console.error("SENTRY_AUTH_TOKEN and SENTRY_ORG are needed (docs/runbooks/phone-speed.md).");
  process.exit(1);
}
const days = Number(values.days);
if (!Number.isInteger(days) || days < 1 || days > 30) {
  console.error("--days is 1 to 30: Sentry keeps these times for 30 days.");
  process.exit(1);
}
if (!["tap", "back", "launch"].includes(values.how)) {
  console.error("--how is tap, back or launch.");
  process.exit(1);
}
const host = sentryHost(process.env.NEXT_PUBLIC_SENTRY_DSN);

/** The first form of the query Sentry takes; its own words when it takes none. */
async function read(time) {
  const refused = [];
  for (const form of speedQueries(time, { org, days, how: values.how })) {
    const answer = await fetch(`${host}${form.path}`, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(30_000),
    });
    if (answer.ok) return speedRows(await answer.json(), form);
    refused.push(`${answer.status} ${(await answer.text()).slice(0, 300)}`);
    if (answer.status === 401 || answer.status === 403) break;
  }
  throw new Error(`Sentry refused the query for "${time}": ${refused.join(" | ")}`);
}

try {
  const [answer, ready] = [await read("answer"), await read("ready")];
  const { text, slower, overCap } = speedReport({ answer, ready });
  const verdict = [
    slower.length
      ? `Slower than the version before: ${slower.join(", ")}.`
      : "No screen is slower.",
    overCap.length ? `Over the cap: ${overCap.join(", ")}.` : "No screen is over the cap.",
  ].join(" ");
  const page = `## Phone speed (production, last ${days} days, opened by ${values.how})\n\n${verdict}\n\n${text}\n`;
  process.stdout.write(page);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, page);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
