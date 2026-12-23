import { describe, expect, it } from "vitest";

import { jobs, runScript, script, stepsOf, whenNotTested, workflow } from "./workflows";

/**
 * A push to a phase branch with a pull request was tested twice, and the second run,
 * cancelled by hand, left cancelled required checks on the head that blocked the merge (owner
 * 22 Dec 2026: no double work). Those pushes have a workflow of their own now
 * (`branch-push.yml`), and only ci.yml can report a required check.
 */
const CI = workflow("ci.yml");
const PUSH = workflow("branch-push.yml");
const REQUIRED = ["typecheck · lint · format · unit · build", "pgTAP", "playwright"];

const names = (text: string) =>
  Object.values(jobs(text)).map((job) => job.match(/^ {4}name: "?(.+?)"?$/m)?.[1]);

describe("a push to a phase branch", () => {
  it("starts branch-push.yml, never ci.yml", () => {
    expect(PUSH).toMatch(/^ {4}branches: \["phase-\*"\]$/m);
    expect(CI).toMatch(/^ {2}push:\n {4}branches: \[main\]$/m);
    expect(PUSH).toMatch(/^name: Branch push$/m); // Deploy follows the workflow named CI.
  });

  it("reports no required check, whatever happens to it", () => {
    for (const name of REQUIRED) expect(names(CI)).toContain(name);
    expect(names(PUSH)).toHaveLength(3);
    for (const name of names(PUSH)) expect(name).toMatch(/^branch push: /);
  });

  it("runs the same steps as ci.yml's two jobs", () => {
    for (const id of ["check", "db"]) {
      expect(stepsOf(jobs(PUSH)[id]!), id).toBe(whenNotTested(stepsOf(jobs(CI)[id]!)));
      expect(jobs(PUSH)[id], id).toContain("if: needs.covered.outputs.test == 'true'");
    }
  });
});

describe("whether CI is testing the pushed head", () => {
  const job = jobs(PUSH).covered!;
  const decide = script(job, "Look for a CI run on this head");
  const env = { GITHUB_REPOSITORY: "o/r", HEAD: "abc123" };
  /** `gh` answering the lookup of the runs on this head; `sleep` returns at once. */
  const answers = (runs: string) => ({
    sleep: 'echo "slept $1"',
    gh: `case "$*" in *"repos/o/r/actions/workflows/ci.yml/runs -f head_sha=abc123"*) ${runs} ;; *) echo "unexpected: $*" >&2; exit 9 ;; esac`,
  });

  it("skips the jobs when a run for that head exists", () => {
    const run = runScript(decide, env, answers("echo https://example.test/run"));
    expect(run).toMatchObject({ code: 0, output: "test=false\n" });
  });

  it("waits a minute for one: the pull request is usually opened seconds after the push", () => {
    // The run appears at the ninth look, 40 s in.
    const later = `n=$(cat "$GITHUB_OUTPUT.n" 2>/dev/null || echo 0); echo $((n + 1)) > "$GITHUB_OUTPUT.n"; [ "$n" -lt 8 ] && echo || echo https://example.test/run`;
    const run = runScript(decide, env, answers(later));
    expect(run).toMatchObject({ code: 0, output: "test=false\n" });
    expect(run.text.match(/slept 5/g)).toHaveLength(8);
  });

  it("runs them when none appears: no pull request, or one that conflicts with main", () => {
    const run = runScript(decide, env, answers("echo"));
    expect(run).toMatchObject({ code: 0, output: "test=true\n" });
    expect(run.text.match(/slept 5/g)!.length * 5).toBeGreaterThanOrEqual(60);
  });

  it("runs them when GitHub does not answer", () => {
    const run = runScript(decide, env, answers("exit 1"));
    expect(run).toMatchObject({ code: 0, output: "test=true\n" });
  });

  it("does not count a cancelled run", () => {
    expect(decide).toContain('select(.conclusion != "cancelled" and');
  });
});
