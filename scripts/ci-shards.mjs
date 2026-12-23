#!/usr/bin/env node
// The regular Playwright shards of CI, split by measured time (`e2e` in .github/workflows/ci.yml;
// the rules and why: scripts/lib/ci-shards.mjs).
//
//   node scripts/ci-shards.mjs plan --shard 3 --of 12 --dir <dir>
//     lists the suite (`playwright test --list`), splits it, refuses a split that does not hold
//     every spec file exactly once, and writes this shard's `tests.txt` (for `--test-list`) and
//     `plan.json` (for `ran`) into <dir>;
//   node scripts/ci-shards.mjs ran --dir <dir> --report <report.json>
//     compares the run's JSON report with the plan, fails when a planned test did not run, and
//     prints the planned time beside the real one (in the run's summary too), so aged timings show;
//   node scripts/ci-shards.mjs taps --report <report.json>
//     in the shard that ran phone-inp: how fast its taps were, green or red, in the run's summary;
//   node scripts/ci-shards.mjs timings [run id ...]
//     rewrites e2e/shard-timings.json from the blob reports of those green full CI runs (kept 7
//     days), or of the last three. Needs `gh` and `unzip`. By hand, never in a CI run: the cuts
//     move with it, so the new file goes through a pull request like any change. The timings only
//     balance the shards, a file without one still runs: refresh them when the runs' summaries
//     show a shard well past its planned time.
import { execFileSync } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";

import {
  differences,
  drift,
  secondsOf,
  shardedUnits,
  splitUnits,
  tapLines,
  testList,
  timingsOf,
} from "./lib/ci-shards.mjs";

const TIMINGS = "e2e/shard-timings.json";
const REPO = "prakyats/MaxOff";
const BIG = { encoding: /** @type {const} */ ("utf8"), maxBuffer: 512 * 1024 * 1024 };

/** @param {string} file */
const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));

/** @param {string[]} rest */
function options(rest) {
  /** @type {Record<string, string>} */
  const args = {};
  for (let i = 0; i < rest.length; i += 2) {
    const [key, value] = [rest[i], rest[i + 1]];
    if (!key?.startsWith("--") || value === undefined) throw new Error(`bad argument ${key}`);
    args[key.slice(2)] = value;
  }
  return args;
}

/** @param {Record<string, string>} args @param {string} key */
function required(args, key) {
  if (!args[key]) throw new Error(`--${key} is required`);
  return args[key];
}

/** The real suite. A spec that does not load stops here, with its own error. */
function listSuite() {
  try {
    const args = ["exec", "playwright", "test", "--list", "--reporter=json"];
    return JSON.parse(execFileSync("pnpm", args, BIG));
  } catch (error) {
    const { stdout } = /** @type {{ stdout?: string }} */ (error);
    if (!stdout) throw error;
    /** @type {{ message?: string }[]} */
    const errors = JSON.parse(stdout).errors ?? [];
    process.stdout.write(
      `::error title=The suite does not load::Playwright could not list the suite; its errors are in this step's log.\n${errors.map((each) => each.message).join("\n\n")}\n`,
    );
    process.exit(1);
  }
}

function plan(/** @type {Record<string, string>} */ args) {
  const shard = Number(required(args, "shard"));
  const of = Number(required(args, "of"));
  const dir = required(args, "dir");
  if (!Number.isInteger(shard) || !Number.isInteger(of) || shard < 1 || shard > of) {
    throw new Error(`--shard ${args.shard} --of ${args.of}: a shard is a whole number, 1 to --of.`);
  }
  const list = listSuite();
  const units = shardedUnits(list);
  const timings = readJson(TIMINGS).seconds;
  const split = splitUnits(units, timings, of);
  split.forEach((part, i) => {
    const [first, last] = [part.units.at(0), part.units.at(-1)];
    const tests = part.units.reduce((sum, unit) => sum + unit.tests, 0);
    process.stdout.write(
      `${i + 1 === shard ? "→" : " "} shard ${i + 1}/${of}: ${Math.round(part.seconds)} s, ${tests} tests in ${part.units.length} files, ${first?.project} ${first?.file} to ${last?.project} ${last?.file}\n`,
    );
  });
  const mine = split[shard - 1]?.units ?? [];
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "tests.txt"), testList(mine));
  const seconds = secondsOf(units, timings);
  const planned = mine.map((unit) => ({ ...unit, seconds: seconds[units.indexOf(unit)] }));
  writeFileSync(join(dir, "plan.json"), JSON.stringify({ shard, of, units: planned }));
}

function ran(/** @type {Record<string, string>} */ args) {
  const { shard, of, units } = readJson(join(required(args, "dir"), "plan.json"));
  const report = readJson(required(args, "report"));
  const wrong = differences(units, report);
  if (wrong.length > 0) {
    process.stdout.write(
      `::error title=The shard did not run its share::${wrong.join("; ")}\n${wrong.join("\n")}\n`,
    );
    process.exit(1);
  }
  const { planned, real, slower } = drift(units, report);
  const change = Math.round((real / planned - 1) * 100);
  const lines = [
    `Shard ${shard}/${of}: planned ${Math.round(planned)} s of tests, took ${Math.round(real)} s (${change < 0 ? "" : "+"}${change} %).`,
    ...slower.map(
      (file) =>
        `Slower than its timing: ${file.name}, ${Math.round(file.planned)} s planned, ${Math.round(file.real)} s real.`,
    ),
  ];
  process.stdout.write(`Every planned test ran (${units.length} files).\n${lines.join("\n")}\n`);
  summarize(lines);
}

/** Into the run's summary page, each line a paragraph. @param {string[]} lines */
function summarize(lines) {
  if (!process.env.GITHUB_STEP_SUMMARY || lines.length === 0) return;
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join("\n\n")}\n\n`);
}

/** Never a verdict: a run that wrote no report has already said why. */
function taps(/** @type {Record<string, string>} */ args) {
  const file = required(args, "report");
  const lines = existsSync(file) ? tapLines(readJson(file)) : [];
  process.stdout.write(`${lines.join("\n") || "No phone-inp taps in this shard."}\n`);
  summarize(lines);
}

/** @param {string} path @param {string[]} [more] */
const gh = (path, more = []) =>
  JSON.parse(execFileSync("gh", ["api", "-X", "GET", `repos/${REPO}/${path}`, ...more], BIG));

/** The last three green pull request runs whose shards ran (a docs-only one has no blob report). */
function lastFullRuns() {
  /** @type {string[]} */
  const found = [];
  const { workflow_runs: runs } = gh("actions/workflows/ci.yml/runs", [
    ...["-f", "event=pull_request", "-f", "status=success", "-f", "per_page=30"],
  ]);
  for (const run of runs) {
    if (found.length === 3) break;
    if (blobReports(String(run.id)).length > 0) found.push(String(run.id));
  }
  return found;
}

/** Each shard's newest blob report (a re-run shard uploads a second one). @param {string} run */
function blobReports(run) {
  /** @type {Map<string, { id: number, name: string, expired: boolean }>} */
  const newest = new Map();
  for (const artifact of gh(`actions/runs/${run}/artifacts`, ["-f", "per_page=100"]).artifacts) {
    if (!artifact.name.startsWith("blob-report-") || artifact.expired) continue;
    if ((newest.get(artifact.name)?.id ?? 0) < artifact.id) newest.set(artifact.name, artifact);
  }
  return [...newest.values()];
}

async function refresh(/** @type {string[]} */ given) {
  const runs = given.length > 0 ? given : lastFullRuns();
  const reports = runs.map((run) => {
    const dir = mkdtempSync(join(tmpdir(), "shard-timings-"));
    try {
      const blobs = join(dir, "blobs");
      for (const { id, name } of blobReports(run)) {
        const zip = join(dir, `${name}.zip`);
        writeFileSync(
          zip,
          execFileSync("gh", ["api", `repos/${REPO}/actions/artifacts/${id}/zip`], {
            maxBuffer: BIG.maxBuffer,
          }),
        );
        execFileSync("unzip", ["-qo", zip, "-d", blobs]);
      }
      // To a file: on stdout the report would follow merge-reports' own progress lines.
      const merged = join(dir, "merged.json");
      execFileSync("pnpm", ["exec", "playwright", "merge-reports", "--reporter=json", blobs], {
        ...BIG,
        env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_FILE: merged },
      });
      return readJson(merged);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  if (reports.length === 0) throw new Error("No green full run with its blob reports was found.");
  const { format, resolveConfig } = await import("prettier");
  const content = JSON.stringify({ runs, seconds: timingsOf(reports) });
  const style = await resolveConfig(TIMINGS);
  writeFileSync(TIMINGS, await format(content, { ...style, filepath: TIMINGS }));
  process.stdout.write(`${TIMINGS}: the median of runs ${runs.join(", ")}.\n`);
}

const [mode, ...rest] = process.argv.slice(2);
if (mode === "plan") plan(options(rest));
else if (mode === "ran") ran(options(rest));
else if (mode === "taps") taps(options(rest));
else if (mode === "timings") await refresh(rest);
else throw new Error("usage: ci-shards.mjs plan | ran | taps | timings (see the top of the file)");
