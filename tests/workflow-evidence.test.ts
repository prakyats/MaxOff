import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * What a workflow run leaves behind (its log, its summary, its artifacts) is as public as the
 * repository. So a job that holds an environment's keys publishes only what is listed here, records
 * no browser trace, and a tool that signs in does it in one place (`scripts/lib/staging-signin.mjs`),
 * never says whose session it is, and signs out again.
 */
const read = (...path: string[]) => readFileSync(join(process.cwd(), ...path), "utf8");

type Job = { name: string; text: string; environment: string | null };

const WORKFLOWS = readdirSync(join(process.cwd(), ".github", "workflows"));

/** Every job of every workflow, as its own text, with the environment whose keys it holds. */
const JOBS: Job[] = WORKFLOWS.flatMap((file) => {
  const workflow = read(".github", "workflows", file);
  const body = workflow.slice(workflow.indexOf("\njobs:\n"));
  const starts = [...body.matchAll(/^ {2}([a-z][\w-]*):$/gm)];
  return starts.map((match, index) => {
    const text = body.slice(match.index, starts[index + 1]?.index ?? body.length);
    const environment = /^ {4}environment:(?: *([\w-]+)|\n {6}name: *([\w-]+))/m.exec(text);
    return {
      name: `${file} ${match[1]}`,
      text,
      environment: environment?.[1] ?? environment?.[2] ?? null,
    };
  });
});
const KEYED = JOBS.filter((job) => job.environment !== null);

/** The paths a job's `upload-artifact` steps publish, sorted. */
function published(job: Job): string[] {
  return job.text
    .split(/\n {6}- /)
    .filter((step) => step.includes("actions/upload-artifact@"))
    .flatMap((step) => {
      const [, first = "", more = ""] =
        /^ {10}path: *([^\n]*)((?:\n {12}[^\n]*)*)/m.exec(step) ?? [];
      return first === "|" ? more.trim().split(/\n */) : [first.trim()];
    })
    .sort();
}

/** What the jobs that hold keys publish. A new line here is a decision: anyone can download it. */
const PUBLISHED: Record<string, string[]> = {
  // The uploader's page as it stood, on a failure: generated files, a made-up name, no address bar.
  "preview.yml upload-roundtrip": ["${{ runner.temp }}/upload-roundtrip.png"],
  // Routes, statuses and times.
  "preview.yml perf-probe": ["${{ runner.temp }}/probe-*.json"],
  // Staging's screens, for the design reviews.
  "preview.yml staging-screenshots": ["${{ runner.temp }}/shots"],
  // The walk's steps, and its screenshots.
  "preview.yml walk": ["test-results", "walk-report"],
};

/** The scripts a job runs with node, by path. */
const scriptsOf = (job: Job) =>
  [...job.text.matchAll(/\bnode (scripts\/[\w./-]+\.mjs)\b/g)].map((match) => match[1]!);

describe("a workflow run's evidence", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("finds every job, and which ones hold an environment's keys", () => {
    for (const file of WORKFLOWS) {
      expect(
        JOBS.some((job) => job.name.startsWith(`${file} `)),
        file,
      ).toBe(true);
    }
    const environments = new Set(KEYED.map((job) => job.environment));
    expect(environments).toEqual(new Set(["staging", "production", "backup"]));
    expect(KEYED.length).toBeGreaterThan(15);
    // Without an environment there is no key to hold: those jobs run on throwaway local data.
    for (const job of JOBS.filter((one) => one.environment === null)) {
      expect(/\$\{\{[^}]*\bsecrets\b|\bsecrets: *inherit/.test(job.text), job.name).toBe(false);
    }
  });

  it("comes from this repository's own run when another workflow starts a job with keys", () => {
    const started = WORKFLOWS.filter((file) =>
      /^ {2}workflow_run:/m.test(read(".github", "workflows", file)),
    );
    expect(started).toEqual(["deploy.yml"]);
    for (const job of KEYED.filter((one) => started.some((file) => one.name.startsWith(file)))) {
      const condition = /^ {4}if: (?:>-\n((?: {6}.*\n)+)|(.*)\n)/m.exec(job.text);
      const when = (condition?.[1] ?? condition?.[2] ?? "").replace(/\s+/g, " ").trim();
      if (when.startsWith("github.event_name == 'push' && startsWith(github.ref, 'refs/tags/v')"))
        continue;
      expect(when, job.name).toContain("github.event.workflow_run.conclusion == 'success'");
      expect(when, job.name).toContain(
        `contains(fromJSON('["push", "workflow_dispatch"]'), github.event.workflow_run.event)`,
      );
      expect(when, job.name).toContain(
        "github.event.workflow_run.head_repository.full_name == github.repository",
      );
      expect(when, job.name).not.toContain("||");
    }
  });

  it("holds only what is listed, in a job with keys", () => {
    const all = Object.fromEntries(
      KEYED.map((job) => [job.name, published(job)] as const).filter(([, paths]) => paths.length),
    );
    expect(all).toEqual(PUBLISHED);
  });

  it("has no browser trace, recording or saved session from a job with keys", async () => {
    const runs = KEYED.flatMap((job) =>
      [...job.text.matchAll(/playwright test\b([^\n]*)/g)].map((match) => match[1]!.trim()),
    );
    expect(runs).toEqual(["--config playwright.walk.config.ts"]);
    vi.stubEnv("WALK", "smoke");
    const { default: config } = await import("../playwright.walk.config");
    expect(config.use?.trace).toBe("off");
    const projects = config.projects ?? [];
    expect(projects.length).toBeGreaterThan(0);
    for (const use of [config.use, ...projects.map((project) => project.use)]) {
      expect(use?.video).toBeUndefined();
      expect(use?.contextOptions).toBeUndefined();
    }
    for (const project of projects) expect(project.use?.trace, project.name).toBeUndefined();
    for (const file of readdirSync(join(process.cwd(), "e2e", "walks"))) {
      expect(read("e2e", "walks", file), file).not.toMatch(
        /\btracing\b|\brecordHar\b|\brecordVideo\b|\bstorageState\(/,
      );
    }
  });

  it("comes from tools that sign in in one place, name nobody, and sign out", () => {
    const scripts = [...new Set(KEYED.flatMap(scriptsOf))];
    expect(scripts).toContain("scripts/perf-probe.mjs");
    const signingIn: string[] = [];
    for (const path of scripts) {
      expect(existsSync(join(process.cwd(), path)), path).toBe(true);
      const source = read(path);
      // Minting a session, and the address it takes, stay in the shared sign-in.
      expect(source, path).not.toMatch(/\bgenerateLink\b|\bverifyOtp\b|\blistUsers\b/);
      expect(source, path).not.toMatch(/\.select\(\s*["'`][^"'`]*\bemail\b/);
      expect(source, path).not.toMatch(/\$\{[^}]*\bemail\b[^}]*\}/);
      if (!/\b(roleSession|stagingSession|signInWithPassword)\(/.test(source)) continue;
      signingIn.push(path);
      expect(source, path).toMatch(/\bfrom "\.\/lib\/staging-signin\.mjs"/);
      expect(source, path).toMatch(/\bend\(\)|\bendSession\(|\bsignEveryoneOut\(/);
    }
    expect(signingIn.sort()).toEqual([
      "scripts/perf-probe.mjs",
      "scripts/staging-shots.mjs",
      "scripts/staging-sign-out.mjs",
      "scripts/upload-pentest.mjs",
      "scripts/upload-roundtrip.mjs",
    ]);
  });
});
