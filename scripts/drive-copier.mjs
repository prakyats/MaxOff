#!/usr/bin/env node
// v5.5 (WORKFLOWS §5D): a branch preview has no timer, so nothing copies the Google Drive links pasted on it. This
// asks the preview's own /api/cron/drive-copy every minute, as the Worker's cron does (worker/index.js), for as
// long as a walk lasts. Run by the Preview workflow's dispatch-only `drive-copier` job, for STAGING's previews only.
// Each line is what a run did, in numbers: no link, no id, no name.
//
// Environment (the staging GitHub environment): BASE (the preview's https *.workers.dev address), CRON_SECRET,
// MINUTES (60 when empty, 240 at most).
const MINUTE = 60_000;

const env = (name) => {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not set`);
  return value;
};

/** The preview's address, refused when it is anything but one of the studio's staging previews (or this machine). */
function previewOf(base) {
  const { protocol, hostname, origin } = new URL(base);
  const preview =
    protocol === "https:" &&
    /^[a-z0-9-]+-maxoff-staging\.pixoraclips\.workers\.dev$/.test(hostname);
  if (!preview && hostname !== "127.0.0.1") {
    throw new Error(
      `Only a branch preview of staging (https://<name>-maxoff-staging.…), not ${hostname}.`,
    );
  }
  return origin;
}

function minutes(text) {
  const asked = text?.trim() ? Number(text) : 60;
  if (!Number.isInteger(asked) || asked < 1 || asked > 240) {
    throw new Error("Minutes: a whole number from 1 to 240.");
  }
  return asked;
}

async function run(origin, secret, n, of) {
  const started = performance.now();
  const took = () => `${((performance.now() - started) / 1000).toFixed(1)} s`;
  try {
    const response = await fetch(`${origin}/api/cron/drive-copy`, {
      method: "POST",
      headers: { authorization: `Bearer ${secret}` },
      // The secret goes to the address checked above and nowhere it may point to.
      redirect: "error",
      signal: AbortSignal.timeout(5 * MINUTE),
    });
    const text = response.ok ? await response.text() : "";
    process.stdout.write(`${n}/${of} | ${response.status} | ${took()} | ${text.slice(0, 200)}\n`);
    return response.status;
  } catch (error) {
    process.stdout.write(`${n}/${of} | no answer | ${took()} | ${error.name}\n`);
    return 0;
  }
}

async function main() {
  const origin = previewOf(env("BASE"));
  const secret = env("CRON_SECRET");
  const count = minutes(process.env.MINUTES);
  process.stdout.write(`Copying on ${origin}, once a minute, ${count} times.\n`);
  // Once first, alone: a preview without this route, or with another secret, is said at once.
  const first = await run(origin, secret, 1, count);
  if (first === 404)
    throw new Error("This preview has no copier: does its branch hold v5.5's pasted links?");
  if (first === 401)
    throw new Error("This preview refused the cron secret: is CRON_SECRET on its Worker version?");
  const answers = [first];
  const running = [];
  for (let n = 2; n <= count; n += 1) {
    await new Promise((resolve) => setTimeout(resolve, MINUTE));
    // Never waited for: the Worker's timer doesn't wait for the last run either (each link is held by one run).
    running.push(run(origin, secret, n, count).then((status) => answers.push(status)));
  }
  await Promise.all(running);
  const failed = answers.filter((status) => status !== 200).length;
  process.stdout.write(
    failed === 0 ? "Every run answered.\n" : `${failed} of ${count} runs failed.\n`,
  );
  if (failed === count) process.exitCode = 1;
}

main().catch((error) => {
  process.stderr.write(`::error::${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
