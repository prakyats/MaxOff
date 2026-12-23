import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { Check, Run } from "./workflows";
import {
  github,
  jobs,
  NOT_TESTED,
  runScript,
  script,
  step,
  stepsOf,
  whenNotTested,
  workflow,
} from "./workflows";

/**
 * A merge to main whose very code its pull request tested repeats nothing: not the Playwright shards
 * (3 Dec 2026), and not typecheck to build and pgTAP (22 Dec 2026, "no double work"), which end in a
 * real `success` with their steps off. Every doubt runs them in full. The first question carries both:
 * is this push the pull request's own code, every shard green on it?
 */
const CI = workflow("ci.yml");
const CHANGES = jobs(CI).changes!;
const CHECKS = ["typecheck · lint · format · unit · build", "pgTAP"];
const pullRequest: Run = { id: 1, event: "pull_request" };

/** Throwaway repositories: the steps' own `git` answers from real commits. */
const root = mkdtempSync(join(tmpdir(), "merge-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const git = (repo: string, ...args: string[]) =>
  execFileSync("git", ["-C", join(root, repo), ...args], {
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_AUTHOR_NAME: "t",
      GIT_AUTHOR_EMAIL: "t@example.test",
      GIT_COMMITTER_NAME: "t",
      GIT_COMMITTER_EMAIL: "t@example.test",
    },
  }).trim();
const commit = (repo: string, file: string, text: string) => {
  mkdirSync(dirname(join(root, repo, file)), { recursive: true });
  writeFileSync(join(root, repo, file), text);
  git(repo, "add", "-A");
  git(repo, "commit", "-qm", `${file}: ${text}`);
};
const create = (repo: string) => {
  execFileSync("git", ["init", "-qb", "main", join(root, repo)]);
  commit(repo, "app", "one");
};
/** The bash of a step of `changes` that has an id and no name. */
const byId = (id: string) =>
  script(CHANGES.replace(`\n      - id: ${id}\n`, `\n      - name: ${id}\n`), id);

describe("whether a pull request touches anything but documents", () => {
  const decide = byId("diff");
  let made = 0;
  /** What the step says of a pull request that makes these changes. */
  const answer = (change: (repo: string) => void, event = "pull_request") => {
    const repo = `docs-${(made += 1)}`;
    create(repo);
    commit(repo, "src/part.ts", "export const part = 1;\n".repeat(20));
    commit(repo, "docs/note.md", "a note\n");
    const BASE = git(repo, "rev-parse", "HEAD");
    git(repo, "checkout", "-qb", "work");
    change(repo);
    const HEAD = git(repo, "rev-parse", "HEAD");
    return runScript(decide, { BASE, HEAD, GITHUB_EVENT_NAME: event }, {}, join(root, repo)).output;
  };

  it("skips the checks for documents, and pictures of them", () => {
    const change = (repo: string) => {
      commit(repo, "docs/note.md", "another\n");
      commit(repo, "README.md", "read me\n");
      commit(repo, "screenshots/one.png", "png");
    };
    expect(answer(change)).toBe("code=false\n");
    expect(answer(change, "push")).toBe("code=true\n");
  });

  it.each<[string, (repo: string) => void]>([
    ["code beside documents", (repo) => commit(repo, "src/part.ts", "changed\n")],
    [
      "a file moved out of src/ into docs/ (a rename is listed by its new name alone)",
      (repo) => {
        git(repo, "mv", "src/part.ts", "docs/part.ts");
        git(repo, "commit", "-qm", "moved");
      },
    ],
    [
      "a file taken out of src/",
      (repo) => {
        git(repo, "rm", "-q", "src/part.ts");
        git(repo, "commit", "-qm", "gone");
      },
    ],
  ])("runs them for %s", (_, change) => {
    expect(answer(change)).toBe("code=true\n");
  });
});

describe("whether main repeats the shards", () => {
  const decide = byId("e2e");
  /** main with one commit, and a branch from it with another. */
  const start = (repo: string) => {
    create(repo);
    git(repo, "checkout", "-qb", "work");
    commit(repo, "work", "done");
    git(repo, "checkout", "-q", "main");
  };
  const heads: Record<string, string> = {};
  beforeAll(() => {
    start("merged");
    git("merged", "merge", "-q", "--no-ff", "work", "-m", "merge");
    start("squashed");
    git("squashed", "merge", "-q", "--squash", "work");
    git("squashed", "commit", "-qm", "squash");
    // main moved on, and the branch never took it in.
    start("behind");
    commit("behind", "app", "two");
    git("behind", "merge", "-q", "--no-ff", "work", "-m", "merge");
    // main had something while the pull request was tested, and took it back before the merge: the
    // merge's tree is the head's, but the run tested the head with that something.
    start("taken-back");
    commit("taken-back", "extra", "here");
    git("taken-back", "revert", "--no-edit", "HEAD");
    git("taken-back", "merge", "-q", "--no-ff", "work", "-m", "merge");
    for (const repo of ["merged", "squashed", "behind", "taken-back"]) {
      heads[repo] = git(repo, "rev-parse", "work");
    }
  });

  const shards = (conclusion: string | null, count = 3): Check[] =>
    Array.from({ length: count }, (_, i) => ({
      name: `playwright (shard ${i + 1}/3)`,
      suite: 1,
      conclusion,
    }));
  const answer = (
    repo: string,
    checks: Check[] | "down" = shards("success"),
    { runs = [pullRequest], ...env }: { runs?: Run[] | "down" } & Record<string, unknown> = {},
  ) =>
    runScript(
      decide,
      {
        SHARDS: "3",
        GITHUB_REPOSITORY: "o/r",
        GITHUB_EVENT_NAME: "push",
        GITHUB_REF: "refs/heads/main",
        ...(env as Record<string, string>),
      },
      { gh: github(heads[repo]!, runs, checks) },
      join(root, repo),
    );

  it("does not for a merge that is its pull request's very code, every shard green there", () => {
    expect(answer("merged")).toMatchObject({ code: 0, output: "e2e=false\n" });
  });

  it.each([
    ["it is a squash", () => answer("squashed"), "not a merge commit"],
    ["main had moved on", () => answer("behind"), "is not its pull request head's"],
    [
      "main took something back that the pull request's run was tested with",
      () => answer("taken-back"),
      "is not in the pull request's head",
    ],
    [
      "it is a dispatch on main",
      () => answer("merged", shards("success"), { GITHUB_EVENT_NAME: "workflow_dispatch" }),
      "not a push to main",
    ],
    [
      "it is a push to another branch",
      () => answer("merged", shards("success"), { GITHUB_REF: "refs/heads/work" }),
      "not a push to main",
    ],
    ["a shard is missing", () => answer("merged", shards("success", 2)), "not every shard"],
    [
      "a shard is red",
      () => answer("merged", [...shards("success", 2), { ...shards("failure")[2]! }]),
      "not every shard",
    ],
    ["the shards are still running", () => answer("merged", shards(null)), "not every shard"],
    ["they were skipped", () => answer("merged", shards("skipped")), "not every shard"],
    ["GitHub does not list the checks", () => answer("merged", "down"), "not every shard"],
    [
      "GitHub does not list the runs",
      () => answer("merged", shards("success"), { runs: "down" }),
      "could not be read",
    ],
  ])("does when %s", (_, run, why) => {
    const { code, output, text } = run();
    expect({ code, output }).toEqual({ code: 0, output: "e2e=true\n" });
    expect(text).toContain(why);
  });
});

describe("whether main repeats check and pgTAP", () => {
  const decide = script(CHANGES, "Whether check and pgTAP ran on this very code");
  const answer = (runs: Run[] | "down", checks: Check[] | "down") =>
    runScript(
      decide,
      { GITHUB_REPOSITORY: "o/r" },
      {
        git: `[ "$*" = "rev-parse HEAD^2" ] && echo abc123 || exit 9`,
        gh: github("abc123", runs, checks),
      },
    );
  const both = (conclusion: string | null, suite = 1): Check[] =>
    CHECKS.map((name) => ({ name, suite, conclusion }));

  it.each(["pull_request", "workflow_dispatch"])("does not when a %s run passed both", (event) => {
    expect(answer([{ id: 1, event }], both("success"))).toMatchObject({
      code: 0,
      output: "tested=true\n",
    });
  });

  const [check, pgtap] = CHECKS as [string, string];
  const pass = { suite: 1, conclusion: "success" };
  const repeated: [string, Run[] | "down", Check[] | "down"][] = [
    ["there is no run of CI on the head", [], both("success")],
    ["GitHub does not list the runs", "down", both("success")],
    ["GitHub does not list the checks", [pullRequest], "down"],
    ["neither check is there", [pullRequest], []],
    ["pgTAP is missing", [pullRequest], [{ name: check, ...pass }]],
    ["typecheck to build is missing", [pullRequest], [{ name: pgtap, ...pass }]],
    [
      "pgTAP is red",
      [pullRequest],
      [
        { name: check, ...pass },
        { name: pgtap, suite: 1, conclusion: "failure" },
      ],
    ],
    ["they were cancelled", [pullRequest], both("cancelled")],
    ["they are still running", [pullRequest], both(null)],
    ["they were skipped (a docs-only pull request)", [pullRequest], both("skipped")],
    [
      "one of two runs on the head is red",
      [pullRequest, { id: 2, event: "workflow_dispatch" }],
      [...both("success"), { name: pgtap, suite: 2, conclusion: "failure" }],
    ],
    ["only a push's run passed them", [{ id: 1, event: "push" }], both("success")],
    ["another workflow's check has the name", [pullRequest], both("success", 7)],
    [
      "another app's check has the name",
      [pullRequest],
      both("success").map((entry) => ({ ...entry, app: "someone-else" })),
    ],
  ];
  it.each(repeated)("does when %s", (_, runs, checks) => {
    expect(answer(runs, checks)).toMatchObject({ code: 0, output: "tested=false\n" });
  });

  it("is asked only once the shards' question found the very code, every shard green", () => {
    expect(step(CHANGES, "Whether check and pgTAP ran on this very code")).toContain(
      "\n        if: steps.e2e.outputs.e2e == 'false'\n",
    );
    expect(CHANGES).toContain("\n      tested: ${{ steps.tested.outputs.tested }}\n");
  });
});

describe("what main trusts", () => {
  it("comes from pull requests aimed at main: a run tests the head merged with its base", () => {
    expect(CI).toMatch(/^ {2}pull_request:\n {4}branches: \[main\]$/m);
  });

  it.each(["check", "db"])("%s still runs, with every step off once tested", (id) => {
    const job = jobs(CI)[id]!;
    // The job itself never waits for it: a skipped job is no `success` for the production gate.
    expect(job.slice(0, job.indexOf("\n    steps:\n"))).not.toContain("tested");
    const rest = stepsOf(job).split("\n      - ").slice(1);
    const last = rest.pop();
    expect(last).toContain("name: Passed on the pull request's head");
    expect(last).toContain("if: needs.changes.outputs.tested == 'true'");
    expect(rest.length).toBeGreaterThan(5);
    for (const one of rest) {
      const condition = one.match(/(^|\n {8})if: (.*)/)?.[2];
      expect([NOT_TESTED, `always() && ${NOT_TESTED}`], one.split("\n")[0]).toContain(condition);
    }
    expect(whenNotTested(stepsOf(job))).not.toContain("tested");
  });
});
