import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/** A job that holds an environment's keys, when another workflow's run starts it. */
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

describe("a job with an environment's keys", () => {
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
});
