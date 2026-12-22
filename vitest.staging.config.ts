import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

/**
 * Checks against the real Google Drive with STAGING's test account, by hand from the Preview workflow
 * (`drive-copy-check`). Never part of `pnpm test`: that one never leaves this machine.
 */
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["scripts/staging/*.check.ts"],
    // Each step builds on the one before it.
    bail: 1,
    fileParallelism: false,
    testTimeout: 180_000,
    hookTimeout: 180_000,
  },
});
