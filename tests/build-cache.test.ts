import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { jobs, runScript, workflow } from "./workflows";

/**
 * main's build cache (`build-cache.yml`): the shards must find it, and it never takes a machine
 * from a pull request's tests.
 */
const CI = workflow("ci.yml");
const CACHE = workflow("build-cache.yml");
const save = jobs(CACHE).save!;

describe("main's build cache", () => {
  it("is the one the shards look for: the same path, key and build", () => {
    const e2e = jobs(CI).e2e!;
    const key = e2e.match(/^ {10}key: (nextjs-e2e-.*)$/m)?.[1];
    expect(key).toBeTruthy();
    expect(save).toContain(`\n          key: ${key}\n`);
    expect(e2e).toContain("\n          path: .next/cache\n");
    expect(save.match(/^ {10}path: (.*)$/gm)).toEqual([
      "          path: .next/cache",
      "          path: .next/cache",
    ]);
    const build = "run: NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54331 pnpm build\n";
    expect(e2e).toContain(build);
    expect(save).toContain(build);
    // The save uses the lookup's own key, so the two can't drift apart.
    expect(save).toContain("key: ${{ steps.cache.outputs.cache-primary-key }}");
  });

  it("is saved from main only, and reports nothing the merge asks for", () => {
    expect(CACHE).toMatch(/^on:\n {2}push:\n {4}branches: \[main\]$/m);
    expect(CACHE).not.toMatch(/^ {2}(pull_request|workflow_dispatch|workflow_run)/m);
    expect(CACHE).toMatch(/^name: Build cache$/m); // Deploy follows the workflow named CI.
    for (const required of ["typecheck", "pgTAP", "playwright"]) {
      expect(save.match(/^ {4}name: (.*)$/m)![1]).not.toContain(required);
    }
  });

  it("does nothing while something is being tested, asked at the start and before the build", () => {
    const [, checkout, first, ...after] = save
      .slice(save.indexOf("\n    steps:\n"))
      .split("\n      - ");
    expect(checkout).toContain("actions/checkout");
    expect(first).toContain("\n        id: first\n");
    expect(first).toContain("\n        run: scripts/pull-request-tests-running.sh");
    const again = after.findIndex((step) => step.includes("\n        id: again\n"));
    expect(after[again]).toContain("run: scripts/pull-request-tests-running.sh");
    for (const step of after.slice(0, again + 1)) {
      expect(step).toContain("if: steps.first.outputs.free == 'true'");
    }
    const rest = after.slice(again + 1);
    expect(rest).toHaveLength(2); // The build and the save.
    for (const step of rest) expect(step).toContain("if: steps.again.outputs.free == 'true'");
  });

  it("gives its token to the two questions alone: the build's environment ends up in the cache", () => {
    const token = "GH_TOKEN: ${{ github.token }}";
    const [job, ...steps] = save.split("\n      - ");
    expect(CACHE.slice(0, CACHE.indexOf("\njobs:\n"))).not.toMatch(/token/i);
    expect(job!.replace(/^ *#.*$/gm, "")).not.toMatch(/token/i);
    for (const step of steps) {
      const asks = step.includes("run: scripts/pull-request-tests-running.sh");
      if (asks) expect(step).toContain(`\n        env:\n          ${token}\n`);
      else expect(step).not.toMatch(/token|secrets\./i);
    }
    expect(save.split(token)).toHaveLength(3);
    // The token may only read.
    expect(save).toContain("    permissions:\n      contents: read\n      actions: read\n");
  });

  describe("whether a pull request is being tested", () => {
    const ask = readFileSync("scripts/pull-request-tests-running.sh", "utf8");
    /** The runs GitHub lists for each status; the step's own `--jq` is applied to them. */
    const answer = (runs: Record<string, string[]>, down = false, minutes = 5) =>
      runScript(
        ask,
        { GITHUB_REPOSITORY: "o/r" },
        {
          gh: `${down ? "exit 1" : ""}
filter=""; previous=""; status=""
for word in "$@"; do
  [ "$previous" = "--jq" ] && filter="$word"
  case "$word" in status=*) status="\${word#status=}" ;; esac
  previous="$word"
done
case "$status" in
${Object.entries(runs)
  .map(
    ([status, events]) =>
      `${status}) body='${JSON.stringify({
        workflow_runs: events.map((event) => ({
          event,
          run_started_at: `@${minutes}`,
        })),
      })}' ;;`,
  )
  .join("\n")}
*) body='{"workflow_runs":[]}' ;;
esac
started="$(date -u -d "${minutes} minutes ago" +%Y-%m-%dT%H:%M:%SZ)"
jq -r "$filter" <<<"\${body//@${minutes}/$started}"`,
        },
      );

    it("saves when nothing runs, or only main's own run", () => {
      expect(answer({})).toMatchObject({ code: 0, output: "free=true\n" });
      expect(answer({ in_progress: ["push"] })).toMatchObject({ code: 0, output: "free=true\n" });
    });

    it.each([
      ["a pull request's run is on", { in_progress: ["push", "pull_request"] }],
      ["one is waiting", { queued: ["pull_request"] }],
      ["a dispatched full run is on", { in_progress: ["workflow_dispatch"] }],
    ])("stands aside when %s", (_, runs) => {
      expect(answer(runs as Record<string, string[]>)).toMatchObject({
        code: 0,
        output: "free=false\n",
      });
    });

    it("stands aside for a run of up to three hours, and no longer for one that is stuck", () => {
      const waiting = { queued: ["pull_request"] };
      expect(answer(waiting, false, 170)).toMatchObject({ code: 0, output: "free=false\n" });
      expect(answer(waiting, false, 190)).toMatchObject({ code: 0, output: "free=true\n" });
    });

    it("stands aside when GitHub does not answer", () => {
      expect(answer({}, true)).toMatchObject({ code: 0, output: "free=false\n" });
    });
  });
});
