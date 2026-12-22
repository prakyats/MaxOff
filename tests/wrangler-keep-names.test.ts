import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Wrangler bundles the Worker with esbuild, which by default wraps every function in
 * `__name(...)` to keep its name. next-themes writes one of its functions into each page as an
 * inline <script> (`fn.toString()`), where `__name` does not exist: every page threw "__name is
 * not defined" and the theme script never ran (staging and production, 20 Dec 2026). `keep_names`
 * stays off, at the top level and in no environment turned back on. The e2e suite runs
 * `next start`, not wrangler, so only this test sees it.
 */
type Config = { keep_names?: boolean; env: Record<string, { keep_names?: boolean }> };

/** `wrangler.jsonc` as JSON: its `//` comments and trailing commas removed, strings kept. */
function readConfig(): Config {
  const text = readFileSync(path.join(process.cwd(), "wrangler.jsonc"), "utf8");
  let out = "";
  let quote = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quote) {
      out += char;
      if (char === "\\") out += text[++i] ?? "";
      else if (char === '"') quote = false;
      continue;
    }
    if (char === '"') {
      quote = true;
      out += char;
      continue;
    }
    if (char === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += "\n";
      continue;
    }
    out += char;
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, "$1")) as Config;
}

describe("wrangler.jsonc", () => {
  it("bundles without __name wrappers (keep_names off), in every environment", () => {
    const config = readConfig();
    expect(config.keep_names).toBe(false);
    for (const [name, env] of Object.entries(config.env)) {
      expect(env.keep_names ?? false, name).toBe(false);
    }
  });
});
