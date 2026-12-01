import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import { describe, expect, it } from "vitest";

/**
 * `patches/next@16.3.5.patch` (its header says why) is pinned here against the installed copy of
 * Next, in both of its builds (dist/client and dist/esm/client), so a reinstall without the patch
 * or an upgrade that moves the code fails the unit run instead of quietly bringing back a jump to
 * the top (3 Nov, option b) or a full page load after a view switch (1 Dec, option A).
 */
const require_ = createRequire(import.meta.url);
const nextRoot = path.dirname(require_.resolve("next/package.json"));
const nextVersion = (require_("next/package.json") as { version: string }).version;
const BUILDS = ["dist/client", "dist/esm/client"] as const;

const read = (build: string, file: string) =>
  readFileSync(path.join(nextRoot, build, "components/router-reducer", file), "utf8");

/** One function's source, from its `function name(` to the first line that closes it. */
function functionSource(source: string, name: string): string | undefined {
  return source.match(new RegExp(`function ${name}\\([\\s\\S]*?\\n}`))?.[0];
}

describe.each(BUILDS)(`the MaxOff Next patch (next@${nextVersion}) in %s`, (build) => {
  const ppr = read(build, "ppr-navigations.js");
  const restore = read(build, "reducers/restore-reducer.js");
  const serverPatch = read(build, "reducers/server-patch-reducer.js");

  it("a retry keeps a refresh's NoScroll (3 Nov, option b)", () => {
    expect(ppr).toContain("accumulation.scrollBehavior); // MaxOff patch");
    expect(serverPatch).toMatch(
      /action\.scrollBehavior === (_routerreducertypes\.)?ScrollBehavior\.NoScroll/,
    );
  });

  it("a history restore notes the tree it commits (1 Dec, option A)", () => {
    const body = functionSource(restore, "restoreReducer");
    expect(body, "restoreReducer moved").toBeDefined();
    // Noted right before the restore commits, with the tree it commits.
    expect(body).toMatch(
      /noteRestoredTree\)?\(task\.route\);\s*return (\(0, _navigation\.)?completeTraverseNavigation\)?\(state, restoredUrl, renderedSearch, task\.node, task\.route,/,
    );
  });

  it("a retry dropped by that restore forgets the mismatch, then refreshes (1 Dec, option A)", () => {
    const body = functionSource(serverPatch, "serverPatchReducer");
    expect(body, "serverPatchReducer moved").toBeDefined();
    const dropped = body?.match(
      /if \(action\.previousTree !== state\.tree\) \{[\s\S]*?\n {4}\}/,
    )?.[0];
    expect(dropped, "Next no longer drops a retry when the tree changed").toBeDefined();
    expect(dropped).toMatch(
      /forgetMismatchOfRetryDroppedByRestore\)?\(state\.tree\);\s*return (\(0, _refreshreducer\.)?refreshReducer\)?\(state,/,
    );
  });

  it("two mismatches in a row with no restore between them still hard-navigate", () => {
    // The upstream guard against a retry loop stays as it was.
    const retry = functionSource(ppr, "dispatchRetryDueToTreeMismatch");
    expect(retry, "dispatchRetryDueToTreeMismatch moved").toBeDefined();
    expect(retry).toContain("isHardRetry = isHardRetry || previousNavigationDidMismatch;");
    expect(retry).toContain("previousNavigationDidMismatch = true;");
  });

  it("forgets the mismatch only for the tree the last restore committed", () => {
    // Run the patch's own two helpers against the flag they guard.
    const note = functionSource(ppr, "noteRestoredTree");
    const forget = functionSource(ppr, "forgetMismatchOfRetryDroppedByRestore");
    expect(note && forget, "the option A helpers are missing").toBeTruthy();
    const run = new Function(
      `let previousNavigationDidMismatch = false; let lastRestoredTree = null;
       ${note}
       ${forget}
       return {
         mismatch() { previousNavigationDidMismatch = true; },
         flag: () => previousNavigationDidMismatch,
         noteRestoredTree,
         forgetMismatchOfRetryDroppedByRestore,
       };`,
    ) as () => {
      mismatch: () => void;
      flag: () => boolean;
      noteRestoredTree: (tree: object) => void;
      forgetMismatchOfRetryDroppedByRestore: (tree: object | null) => void;
    };
    const restored = {};
    const navigated = {};
    const api = run();

    api.mismatch();
    api.forgetMismatchOfRetryDroppedByRestore(navigated);
    expect(api.flag(), "no restore yet: the mismatch counts").toBe(true);

    api.noteRestoredTree(restored);
    api.forgetMismatchOfRetryDroppedByRestore(navigated);
    expect(api.flag(), "a newer tree that is not the restore's: it counts").toBe(true);
    api.forgetMismatchOfRetryDroppedByRestore(null);
    expect(api.flag()).toBe(true);

    api.forgetMismatchOfRetryDroppedByRestore(restored);
    expect(api.flag(), "the restore's tree: the dropped retry is forgotten").toBe(false);
  });
});
