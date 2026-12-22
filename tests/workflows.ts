import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** A workflow file's text. */
export const workflow = (file: string) =>
  readFileSync(join(process.cwd(), ".github", "workflows", file), "utf8");

/** Every job of a workflow, by its id, as its own text. */
export function jobs(text: string): Record<string, string> {
  const body = text.slice(text.indexOf("\njobs:\n"));
  const starts = [...body.matchAll(/^ {2}([a-z][\w-]*):$/gm)];
  return Object.fromEntries(
    starts.map((match, index) => [
      match[1]!,
      body.slice(match.index, starts[index + 1]?.index ?? body.length),
    ]),
  );
}

/** A job's steps, as written (without the comment that introduces the next job). */
export function stepsOf(job: string): string {
  const steps = job.slice(job.indexOf("\n    steps:\n") + 1);
  return steps.replace(/(\n( {2}#.*)?)+$/, "");
}

/** What each step of ci.yml's `check` and `pgTAP` waits for: main's skip of what its pull request ran. */
export const NOT_TESTED = "needs.changes.outputs.tested != 'true'";

/** The steps of one of those two jobs as they run when nothing was tested before (`tested`). */
export function whenNotTested(steps: string): string {
  return steps
    .replace(
      /(\n {6}#.*)*\n {6}- name: Passed on the pull request's head\n {8}if: .*\n {8}run: .*/,
      "",
    )
    .replaceAll(`\n        if: ${NOT_TESTED}`, "")
    .replaceAll(` && ${NOT_TESTED}`, "");
}

/** One named step of a job, as written. */
export function step(job: string, name: string): string {
  const start = job.indexOf(`\n      - name: ${name}\n`);
  if (start === -1) throw new Error(`No step "${name}".`);
  const end = job.indexOf("\n      - ", start + 1);
  return job.slice(start, end === -1 ? undefined : end);
}

/** The bash of a named step's `run: |`. */
export function script(job: string, name: string): string {
  const [, block] = step(job, name).split("\n        run: |\n");
  if (block === undefined) throw new Error(`"${name}" has no "run: |".`);
  const lines = block.split("\n");
  const end = lines.findIndex((line) => line !== "" && !line.startsWith("          "));
  return lines
    .slice(0, end === -1 ? undefined : end)
    .map((line) => line.slice(10))
    .join("\n");
}

/**
 * Runs a step's bash as the runner does (`bash -e`), with stand-ins for the commands it calls:
 * each is the body of a bash script. Returns its exit code, its output and what it wrote to
 * `$GITHUB_OUTPUT`.
 */
export function runScript(
  bash: string,
  env: Record<string, string>,
  commands: Record<string, string> = {},
  cwd?: string,
) {
  const dir = mkdtempSync(join(tmpdir(), "workflow-step-"));
  try {
    for (const [name, body] of Object.entries(commands)) {
      writeFileSync(join(dir, name), `#!/usr/bin/env bash\n${body}\n`);
      chmodSync(join(dir, name), 0o755);
    }
    const output = join(dir, "github-output");
    writeFileSync(output, "");
    const run = spawnSync("bash", ["-e", "-c", bash], {
      encoding: "utf8",
      cwd,
      env: {
        ...env,
        NODE_ENV: "test",
        PATH: `${dir}:${process.env.PATH ?? ""}`,
        GITHUB_OUTPUT: output,
      },
    });
    return {
      code: run.status,
      text: run.stdout + run.stderr,
      output: readFileSync(output, "utf8"),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export type Run = { id: number; event: string };
export type Check = { name: string; suite: number; conclusion: string | null; app?: string };

/**
 * `gh` answering what `changes` asks about a pull request's head `sha`: ci.yml's runs on it, and its
 * check runs by name. The step's own `--jq` is applied to the answers. "down": GitHub does not answer.
 */
export function github(sha: string, runs: Run[] | "down", checks: Check[] | "down"): string {
  const answer = (body: unknown) => `<<'JSON'\n${JSON.stringify(body)}\nJSON\n`;
  const workflow_runs =
    runs === "down" ? [] : runs.map(({ id, event }) => ({ check_suite_id: id, event }));
  const check_runs =
    checks === "down"
      ? []
      : checks.map(({ name, suite, conclusion, app = "github-actions" }) => ({
          name,
          app: { slug: app },
          check_suite: { id: suite },
          conclusion,
        }));
  return `
filter=""; previous=""; name=""
for word in "$@"; do
  [ "$previous" = "--jq" ] && filter="$word"
  case "$word" in check_name=*) name="\${word#check_name=}" ;; esac
  previous="$word"
done
case "$*" in
*"actions/workflows/ci.yml/runs -f head_sha=${sha} "*)
  ${runs === "down" ? "exit 1" : `jq -r "$filter" ${answer({ workflow_runs })}`}
  ;;
*"commits/${sha}/check-runs "*)
  ${
    checks === "down"
      ? "exit 1"
      : `jq --arg name "$name" '{check_runs: [.check_runs[] | select(.name == $name)]}' > "$GITHUB_OUTPUT.checks" ${answer({ check_runs })}
  jq -r "$filter" "$GITHUB_OUTPUT.checks"`
  }
  ;;
*) echo "unexpected: $*" >&2; exit 9 ;;
esac`;
}
