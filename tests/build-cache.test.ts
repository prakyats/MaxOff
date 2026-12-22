import { describe, expect, it } from "vitest";

import { jobs, runScript, script, workflow } from "./workflows";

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

  it("does every step after the question only when nothing is being tested", () => {
    const [, ...steps] = save.slice(save.indexOf("\n    steps:\n")).split("\n      - ");
    const after = steps.slice(1);
    expect(after.length).toBeGreaterThan(5);
    for (const step of after) expect(step).toContain("if: steps.busy.outputs.save == 'true'");
  });

  describe("whether a pull request is being tested", () => {
    const ask = script(save, "Is a pull request being tested?");
    /** The runs GitHub lists for each status; the step's own `--jq` is applied to them. */
    const answer = (runs: Record<string, string[]>, down = false) =>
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
      `${status}) body='${JSON.stringify({ workflow_runs: events.map((event) => ({ event })) })}' ;;`,
  )
  .join("\n")}
*) body='{"workflow_runs":[]}' ;;
esac
jq -r "$filter" <<<"$body"`,
        },
      );

    it("saves when nothing runs, or only main's own run", () => {
      expect(answer({})).toMatchObject({ code: 0, output: "save=true\n" });
      expect(answer({ in_progress: ["push"] })).toMatchObject({ code: 0, output: "save=true\n" });
    });

    it.each([
      ["a pull request's run is on", { in_progress: ["push", "pull_request"] }],
      ["one is waiting", { queued: ["pull_request"] }],
      ["a dispatched full run is on", { in_progress: ["workflow_dispatch"] }],
    ])("stands aside when %s", (_, runs) => {
      expect(answer(runs as Record<string, string[]>)).toMatchObject({
        code: 0,
        output: "save=false\n",
      });
    });

    it("stands aside when GitHub does not answer", () => {
      expect(answer({}, true)).toMatchObject({ code: 0, output: "save=false\n" });
    });
  });
});
