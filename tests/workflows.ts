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
