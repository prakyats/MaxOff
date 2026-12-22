import { describe, expect, it } from "vitest";

import { jobs, NOT_TESTED, runScript, script, step, stepsOf, workflow } from "./workflows";

/**
 * A merge to main whose very code its pull request tested does not repeat typecheck to build and
 * pgTAP (22 Dec 2026, "no double work"): the two required checks end in a real `success` with
 * their steps off. Every doubt runs them in full.
 */
const CI = workflow("ci.yml");
const CHECKS = ["typecheck · lint · format · unit · build", "pgTAP"];

describe("whether main repeats check and pgTAP", () => {
  const changes = jobs(CI).changes!;
  const decide = script(changes, "Whether check and pgTAP ran on this very code");
  const app = { slug: "github-actions" };
  type Run = { id: number; event: string };
  type Check = { name: string; suite: number; conclusion: string | null; app?: { slug: string } };

  /** The step against GitHub's answers: `gh` applies the step's own `--jq` to them. */
  function answer(runs: Run[] | "down", checks: Check[] | "down") {
    const workflow_runs = runs === "down" ? [] : runs;
    const reply = (body: unknown, down: boolean) =>
      down ? "exit 1" : `jq -r "$filter" <<'JSON'\n${JSON.stringify(body)}\nJSON\n`;
    const byName = CHECKS.map((name) => {
      const check_runs = (checks === "down" ? [] : checks)
        .filter((check) => check.name === name)
        .map(({ suite, conclusion, ...rest }) => ({
          app: rest.app ?? app,
          check_suite: { id: suite },
          conclusion,
        }));
      return `*"check_name=${name} "*) ${reply({ check_runs }, checks === "down")} ;;`;
    }).join("\n");
    return runScript(
      decide,
      { GITHUB_REPOSITORY: "o/r" },
      {
        git: `[ "$*" = "rev-parse HEAD^2" ] && echo abc123 || exit 9`,
        gh: `
filter=""; previous=""
for word in "$@"; do [ "$previous" = "--jq" ] && filter="$word"; previous="$word"; done
case "$*" in
*"actions/workflows/ci.yml/runs -f head_sha=abc123 "*) ${reply(
          {
            workflow_runs: workflow_runs.map((run) => ({
              check_suite_id: run.id,
              event: run.event,
            })),
          },
          runs === "down",
        )} ;;
*"commits/abc123/check-runs "*) case "$*" in
${byName}
esac ;;
*) echo "unexpected: $*" >&2; exit 9 ;;
esac`,
      },
    );
  }
  const pullRequest: Run = { id: 1, event: "pull_request" };
  const both = (conclusion: string | null, suite = 1): Check[] =>
    CHECKS.map((name) => ({ name, suite, conclusion }));

  it("does not when both passed on the pull request's head", () => {
    const run = answer([pullRequest], both("success"));
    expect(run).toMatchObject({ code: 0, output: "tested=true\n" });
  });

  it("does not when a dispatched run passed them", () => {
    const run = answer([{ id: 1, event: "workflow_dispatch" }], both("success"));
    expect(run).toMatchObject({ code: 0, output: "tested=true\n" });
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
      both("success").map((entry) => ({ ...entry, app: { slug: "someone-else" } })),
    ],
  ];
  it.each(repeated)("does when %s", (_, runs, checks) => {
    const run = answer(runs, checks);
    expect(run).toMatchObject({ code: 0, output: "tested=false\n" });
  });

  it("is asked only after the merge was found to be the pull request's very code, every shard green", () => {
    const asked = step(changes, "Whether check and pgTAP ran on this very code");
    expect(asked).toContain("\n        if: steps.e2e.outputs.e2e == 'false'\n");
    // The step before it says 'false' in one place, after the tree and every shard were compared.
    expect(changes.match(/"e2e=false" >> "\$GITHUB_OUTPUT"/g)).toHaveLength(1);
    expect(changes.indexOf('if [ "$tree" != "$pr_tree" ]')).toBeLessThan(
      changes.indexOf('"e2e=false" >>'),
    );
    expect(changes).toContain("\n      tested: ${{ steps.tested.outputs.tested }}\n");
  });
});

describe("the two jobs", () => {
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
      expect(one.match(/(^|\n {8})if: (.*)/)?.[2], one.split("\n")[0]).toMatch(
        new RegExp(`^(always\\(\\) && )?${NOT_TESTED.replaceAll(".", "\\.")}$`),
      );
    }
  });
});
