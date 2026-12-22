import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

/**
 * `patches/@opennextjs__cloudflare@1.20.6.patch` leaves `next/og` and its two wasm modules out of a
 * Worker that draws no image with it (ARCHITECTURE §18.2). Pinned here against the installed copy:
 * an upgrade, or the patch made again for its source maps alone, would bring back about 2.4 MB on
 * every cold start and nothing else would say so.
 */
const turbopack = readFileSync(
  path.join(
    process.cwd(),
    "node_modules/@opennextjs/cloudflare/dist/cli/build/patches/plugins/turbopack.js",
  ),
  "utf8",
);

describe("the MaxOff OpenNext patch", () => {
  it("adds the @vercel/og rewrite only when a traced file uses it", () => {
    const rewrite = 'addCase("next/dist/compiled/@vercel/og/index.node.js"';
    expect(turbopack.split(rewrite), "the rewrite moved, or there is a second one").toHaveLength(2);
    expect(turbopack).toMatch(
      /if \(tracedFiles\.some\(\(f\) => f\.includes\("@vercel\/og"\)\)\) \{\s*addCase\("next\/dist\/compiled\/@vercel\/og\/index\.node\.js"/,
    );
  });
});
