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
    // The job's last step runs the cleaning up alone.
    include: [`scripts/staging/drive-copy.${process.env.DRIVE_CHECK_STEP ?? "check"}.ts`],
    // In one order; a step whose folder or file was never made skips itself, and the others still answer.
    fileParallelism: false,
    testTimeout: 180_000,
    hookTimeout: 180_000,
  },
});
