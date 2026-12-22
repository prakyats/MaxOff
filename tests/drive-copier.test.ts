import { execFile } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

/**
 * `scripts/drive-copier.mjs` (the Preview workflow's `drive-copier` job) hands staging's cron secret to a preview once a
 * minute. It may only ever go to one of the studio's own staging previews: never to production, to another account's
 * Worker of the same name, or to wherever an answer points.
 */
const SCRIPT = fileURLToPath(new URL("../scripts/drive-copier.mjs", import.meta.url));

function copier(base: string): Promise<{ code: number; said: string }> {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [SCRIPT],
      {
        env: { NODE_ENV: "test", BASE: base, CRON_SECRET: "a-secret-of-this-test", MINUTES: "1" },
      },
      (error, stdout, stderr) =>
        resolve({ code: error ? Number(error.code ?? 1) : 0, said: stdout + stderr }),
    );
  });
}

const servers: Server[] = [];
async function server(answer: (path: string) => { status: number; to?: string }) {
  const asked: { path: string; secret: string | undefined }[] = [];
  const made = createServer((request, response) => {
    asked.push({ path: request.url ?? "", secret: request.headers.authorization });
    const { status, to } = answer(request.url ?? "");
    response.writeHead(status, to ? { location: to } : {}).end("{}");
  });
  servers.push(made);
  await new Promise<void>((resolve) => made.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(made.address() as AddressInfo).port}`, asked };
}
afterEach(() => {
  for (const one of servers.splice(0)) one.close();
});

describe("the preview's copier", () => {
  it.each([
    "https://app.maxoff.in",
    "https://maxoff.pixoraclips.workers.dev",
    "https://maxoff-staging.pixoraclips.workers.dev",
    "https://phase-v55-maxoff-staging.somebody.workers.dev",
    "https://phase-v55-maxoff-staging.pixoraclips.workers.dev.example.com",
    "http://phase-v55-maxoff-staging.pixoraclips.workers.dev",
    "https://phase-v55-maxoff.pixoraclips.workers.dev",
  ])("asks nothing of %s", async (base) => {
    const { code, said } = await copier(base);
    expect(code).toBe(1);
    expect(said).toContain("Only a branch preview of staging");
    expect(said).not.toContain("a-secret-of-this-test");
  });

  it("asks the preview it was given, with the secret", async () => {
    const preview = await server(() => ({ status: 200 }));
    expect((await copier(preview.url)).code).toBe(0);
    expect(preview.asked).toEqual([
      { path: "/api/cron/drive-copy", secret: "Bearer a-secret-of-this-test" },
    ]);
  });

  it("never follows an answer that points somewhere else", async () => {
    const elsewhere = await server(() => ({ status: 200 }));
    const preview = await server(() => ({
      status: 307,
      to: `${elsewhere.url}/api/cron/drive-copy`,
    }));
    expect((await copier(preview.url)).code).toBe(1);
    expect(preview.asked).toHaveLength(1);
    expect(elsewhere.asked).toEqual([]);
  });
});
