import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import config from "../playwright.config";

/**
 * CI shards Playwright over twelve runners by naming the projects each shard runs, and runs
 * `owner-bulk` (then `push-cron`) alone after the rest of the twelfth shard (`.github/workflows/ci.yml`,
 * owner decisions 2026-09-28 and 2026-10-09, 6b.0). Three more runners (13-15) run the working
 * hours alone, one width each (ci-speedup, owner 19 Dec 2026). A project added to
 * `playwright.config.ts` but not to that list would silently never run in CI; this keeps the two
 * in step.
 */
const CI = readFileSync(join(process.cwd(), ".github", "workflows", "ci.yml"), "utf8");
const names = (config.projects ?? []).map((project) => project.name ?? "");
/** The projects that run alone, after the sharded step, each in its own step. */
const SERIAL = [
  "owner-bulk",
  "push-cron",
  // v1.9 W4: the working hours switch the organisation's rules, so alone, on shards 13-15.
  "working-hours",
  "working-hours-375",
  "working-hours-430",
];

/** The sharded step's command: from `pnpm test:e2e --shard=` up to the next step. */
function shardStep(): string {
  const start = CI.indexOf("pnpm test:e2e --shard=");
  expect(start, "ci.yml has a sharded Playwright step").toBeGreaterThan(-1);
  const end = CI.indexOf("\n      - ", start);
  return CI.slice(start, end === -1 ? undefined : end);
}

/** The step (from its `- name:` line) whose command holds `needle`, with its `if:`. */
function stepWith(needle: string): string {
  const at = CI.indexOf(needle);
  expect(at, `ci.yml runs ${needle}`).toBeGreaterThan(-1);
  return CI.slice(CI.lastIndexOf("\n      - ", at), at);
}

describe("the CI Playwright shards", () => {
  it("are fifteen, each its own runner with one worker; the first twelve split the suite", () => {
    expect(CI).toMatch(/^\s+shard: \[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15\]$/m);
    expect(CI).toContain("name: playwright (shard ${{ matrix.shard }}/15)");
    expect(stepWith("pnpm test:e2e --shard=")).toContain("if: matrix.shard <= 12");
    expect(shardStep()).toContain("--shard=${{ matrix.shard }}/12");
    expect(shardStep()).toContain("--workers=1");
    expect(CI).not.toContain("}}/2");
  });

  it("run every project but the serial ones, in every shard", () => {
    for (const name of SERIAL) expect(names).toContain(name);
    const step = shardStep();
    for (const name of names.filter((n) => !SERIAL.includes(n))) {
      expect(step, `ci.yml's shard step runs --project=${name}`).toMatch(
        new RegExp(`--project=${name}(\\s|$)`, "m"),
      );
    }
    for (const name of SERIAL) {
      expect(step, `${name} is not sharded`).not.toContain(`--project=${name}`);
    }
  });

  it("run owner-bulk alone after the rest of the last shard, then push-cron after it", () => {
    const shard = CI.indexOf("pnpm test:e2e --shard=");
    const bulk = "--project=owner-bulk --no-deps";
    const cron = "--project=push-cron --no-deps";
    expect(stepWith(bulk)).toContain("if: matrix.shard == 12");
    expect(stepWith(cron)).toContain("if: matrix.shard == 12");
    expect(CI.indexOf(bulk)).toBeGreaterThan(shard);
    expect(CI.indexOf(cron)).toBeGreaterThan(CI.indexOf(bulk));
  });

  it("run the working hours alone on shards 13-15, one width each, one worker (v1.9 W4)", () => {
    // Each width on its own runner and database, after the sign-ins and nothing else.
    const widths = ["working-hours", "working-hours-375", "working-hours-430"];
    const include = CI.match(/^ {8}include:\n((?: {10}- shard: \d+\n {12}hours: \S+\n)+)/m)?.[1];
    expect(include, "ci.yml maps shards 13-15 to the working hours' widths").toBeDefined();
    const mapped = [...(include ?? "").matchAll(/- shard: (\d+)\n {12}hours: (\S+)/g)].map(
      ([, shard, hours]) => `${shard}:${hours}`,
    );
    expect(mapped).toEqual(widths.map((hours, i) => `${13 + i}:${hours}`));
    const setup = "--project=setup --workers=1";
    const hours = "--project=${{ matrix.hours }} --no-deps --workers=1";
    expect(stepWith(setup)).toContain("if: matrix.hours");
    expect(stepWith(hours)).toContain("if: matrix.hours");
    expect(CI.indexOf(hours)).toBeGreaterThan(CI.indexOf(setup));
    // Never on a shard that also runs the rest of the suite.
    expect(CI).not.toMatch(/--project=working-hours/);
  });

  it("keep the required checks' names, and the merge job requires every shard", () => {
    expect(CI).toMatch(/^ {4}name: playwright$/m);
    expect(CI).toMatch(/^ {4}name: pgTAP$/m);
    expect(CI).toMatch(/^ {4}name: typecheck · lint · format · unit · build$/m);
    expect(CI).toContain("name: All fifteen shards passed");
  });

  it("are skipped on main only by a check of every one of them, by the same count", () => {
    // The `changes` job's e2e decision reads each `playwright (shard N/<total>)` check run: its
    // total must be the matrix's, or a shard would go unchecked (owner 3 Dec 2026).
    const total = CI.match(/^\s+shard: \[([\d, ]+)\]$/m)?.[1]?.split(",").length;
    expect(CI).toContain(`SHARDS: "${total}"`);
    expect(CI).toContain('name="playwright (shard $n/$SHARDS)"');
    expect(CI).toContain("needs.changes.outputs.e2e == 'true'");
  });

  it("are skipped on main only by this workflow's own shard check runs (#201 review)", () => {
    // A same-named check from another workflow or app must never count: the lookup reads the CI
    // workflow's runs on the pull request's head and keeps only their check suites' runs from the
    // github-actions app.
    expect(CI).toContain('"repos/$GITHUB_REPOSITORY/actions/workflows/ci.yml/runs"');
    expect(CI).toContain('-f head_sha="$pr_head"');
    expect(CI).toContain(
      'select(.app.slug == "github-actions" and (.check_suite.id as $id | $suites | index($id) != null))',
    );
    expect(CI).toMatch(/\$suites"' as \$suites \| \[\.check_runs\[\] \| select/);
  });
});

describe("the speed A/B's declared reads", () => {
  it("come from the PR description read at run time, as data, so a re-run sees a later edit", () => {
    // #204, run 47125905871 attempt 2: a block added after the push was never seen, because the
    // body came from the event payload of the push.
    const job = CI.slice(CI.indexOf("  speed-ab:\n"));
    expect(job).toContain(
      'gh api "repos/$GITHUB_REPOSITORY/pulls/$PR_NUMBER" --jq \'.body // ""\'',
    );
    expect(job).toContain("pull-requests: read");
    expect(job).toContain('--declared "$RUNNER_TEMP/ab/pr-body.md"');
    // The payload's body is only the fallback, through the environment, never in the script.
    const mentions = job
      .split("\n")
      .filter((line) => line.includes("github.event.pull_request.body"));
    expect(mentions.length).toBeGreaterThan(0);
    for (const line of mentions) {
      expect(line.trim()).toMatch(
        /^PR_BODY_AT_PUSH: \$\{\{ github\.event\.pull_request\.body \}\}$/,
      );
    }
    expect(job).not.toContain("eval ");
  });
});
