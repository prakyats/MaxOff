import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { FAKE_GOOGLE_PORT } from "../e2e/fake-google-config";
import { HOLD_PROXY_PORT } from "../e2e/hold-proxy-config";

/**
 * The local stack listens below Linux's ephemeral range. Inside it, an outgoing connection could
 * already hold one of its ports, and `supabase start` failed with "address already in use".
 * Reserving the ports was not enough, even as a job's first step: the runner's own connection was
 * there before it (run 51239174779, 23 Dec 2026, `Runner.Worker` on 54322).
 */
const read = (...path: string[]) => readFileSync(join(process.cwd(), ...path), "utf8");
const ci = read(".github", "workflows", "ci.yml");

/** Where Linux's default `net.ipv4.ip_local_port_range` starts, on the runners too. */
const EPHEMERAL_FROM = 32768;

/** Every job of ci.yml, by its id, as its own text. */
function jobs(): Record<string, string> {
  const body = ci.slice(ci.indexOf("\njobs:\n"));
  const starts = [...body.matchAll(/^ {2}([a-z][\w-]*):$/gm)];
  return Object.fromEntries(
    starts.map((match, index) => [
      match[1]!,
      body.slice(match.index, starts[index + 1]?.index ?? body.length),
    ]),
  );
}

/** Every port the local stack and the e2e's own servers beside it listen on. */
function stackPorts(): number[] {
  const config = [...read("supabase", "config.toml").matchAll(/^\w*port = (\d+)$/gm)].map((match) =>
    Number(match[1]),
  );
  return [...config, HOLD_PROXY_PORT, FAKE_GOOGLE_PORT];
}

/** The ports the evidence step looks at: "sport >= :a and sport <= :b". */
const LISTED = /ss -tanpH '\( sport >= :(\d+) and sport <= :(\d+) \)'/;

describe("the local stack's ports", () => {
  it("sit below the range Linux hands to outgoing connections, so none can hold one first", () => {
    const ports = stackPorts();
    expect(ports.length).toBeGreaterThan(6);
    expect(ports.filter((port) => port >= EPHEMERAL_FROM)).toEqual([]);
  });

  it("are the ones the app, the seeds and the tests are pointed at", () => {
    const [api] = read("supabase", "config.toml").match(/(?<=^\[api\][^[]*^port = )\d+/m) ?? [];
    expect(read(".env.example")).toContain(`NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:${api}\n`);
    for (const workflow of ["ci.yml", "branch-push.yml"]) {
      expect(read(".github", "workflows", workflow), workflow).toContain(
        `  NEXT_PUBLIC_SUPABASE_URL: http://127.0.0.1:${api}\n`,
      );
    }
    expect(jobs()["e2e"]).toContain(
      `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:${HOLD_PROXY_PORT} pnpm build`,
    );
  });
});

describe("the CI jobs that start the local stack", () => {
  const starting = Object.entries(jobs()).filter(([, job]) => job.includes("supabase start"));

  it("are the pgTAP job, the Playwright shards and the speed A/B", () => {
    expect(starting.map(([id]) => id)).toEqual(["db", "e2e", "speed-ab"]);
  });

  it("list any socket on its ports right before it starts, as evidence, never a retry", () => {
    for (const [id, job] of starting) {
      const evidence = job.indexOf("Nothing holds the local stack's ports");
      expect(evidence, id).toBeGreaterThan(-1);
      expect(evidence, id).toBeLessThan(job.indexOf("supabase start"));
      const [, from, to] =
        job.slice(evidence, job.indexOf("supabase start")).match(LISTED)?.map(Number) ?? [];
      expect(
        stackPorts().filter((port) => port >= 24000 && !(port >= from! && port <= to!)),
        id,
      ).toEqual([]);
    }
  });
});
