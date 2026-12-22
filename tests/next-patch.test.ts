import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import { describe, expect, it } from "vitest";

/**
 * `patches/next@16.3.5.patch` (its header says why) is pinned here against the installed copy of
 * Next, in both of its builds (dist/client and dist/esm/client), so a reinstall without the patch
 * or an upgrade that moves the code fails the unit run instead of quietly bringing back a jump to
 * the top (3 Nov, option b), a full page load after a view switch (1 Dec, option A) or an empty
 * page after a quick tap (22 Dec).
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
  const refresh = read(build, "reducers/refresh-reducer.js");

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
      /mx\)?\(task\.route, 1\);\s*return (\(0, _navigation\.)?completeTraverseNavigation\)?\(state, restoredUrl, renderedSearch, task\.node, task\.route,/,
    );
  });

  it("a refresh notes the tree it commits (1 Dec, option A2)", () => {
    const body = functionSource(refresh, "refreshReducer");
    expect(body, "refreshReducer moved").toBeDefined();
    expect(body).toMatch(
      /const refreshed = refreshDynamicData\(state, (_pprnavigations\.)?FreshnessPolicy\.RefreshAll, undefined\);\s*(\(0, _pprnavigations\.)?mx\)?\(refreshed\.tree, 2\);\s*return refreshed;/,
    );
  });

  it("a dropped retry asks the patch first: let go (A2) or refresh as upstream (A, others)", () => {
    const body = functionSource(serverPatch, "serverPatchReducer");
    expect(body, "serverPatchReducer moved").toBeDefined();
    const dropped = body?.match(
      /if \(action\.previousTree !== state\.tree\) \{[\s\S]*?\n {4}\}/,
    )?.[0];
    expect(dropped, "Next no longer drops a retry when the tree changed").toBeDefined();
    expect(dropped).toMatch(
      /if \((\(0, _pprnavigations\.)?mx\)?\(state\.tree\)\) \{\s*return state;\s*\}\s*return (\(0, _refreshreducer\.)?refreshReducer\)?\(state,/,
    );
  });

  it("two mismatches in a row with no dropped retry between them still hard-navigate", () => {
    // The upstream guard against a retry loop stays as it was.
    const retry = functionSource(ppr, "dispatchRetryDueToTreeMismatch");
    expect(retry, "dispatchRetryDueToTreeMismatch moved").toBeDefined();
    expect(retry).toContain("isHardRetry = isHardRetry || previousNavigationDidMismatch;");
    expect(retry).toContain("previousNavigationDidMismatch = true;");
  });

  /**
   * The patch's own helper (`mx`), run against the flag it guards. `mismatch()` is the two lines
   * of dispatchRetryDueToTreeMismatch that read and set the flag (pinned above); `dropped(tree)`
   * is serverPatchReducer's drop branch, read by what the helper did: "skip" (the retry is let
   * go, A2), "refresh" (the mismatch forgotten, then the plain refresh, A) or "upstream" (the
   * plain refresh, and the mismatch still counts).
   */
  function router() {
    const helper = functionSource(ppr, "mx");
    expect(helper, "the option A / A2 helper is missing").toBeDefined();
    expect(ppr, "the helper's trees").toContain("const mxTrees = [];");
    return new Function(
      `let previousNavigationDidMismatch = false;
       const mxTrees = [];
       ${helper}
       return {
         mismatch() {
           const hard = previousNavigationDidMismatch;
           previousNavigationDidMismatch = true;
           return hard ? "hard" : "retry";
         },
         restore() { const tree = {}; mx(tree, 1); return tree; },
         refresh() { const tree = {}; mx(tree, 2); return tree; },
         navigate() { return {}; },
         dropped(tree) {
           const before = previousNavigationDidMismatch;
           if (mx(tree)) return "skip";
           return before && !previousNavigationDidMismatch ? "refresh" : "upstream";
         },
       };`,
    )() as {
      mismatch: () => "hard" | "retry";
      restore: () => object;
      refresh: () => object;
      navigate: () => object;
      dropped: (tree: object | null) => "refresh" | "skip" | "upstream";
    };
  }

  it("A: a retry dropped by a restore is forgotten, then refreshed", () => {
    const r = router();
    expect(r.mismatch()).toBe("retry");
    expect(r.dropped(r.restore())).toBe("refresh");
    expect(r.mismatch(), "the refresh after the restore retries").toBe("retry");
    expect(r.dropped(r.restore()), "every restore: a person went back").toBe("refresh");
    expect(r.mismatch()).toBe("retry");
  });

  it("A2: a retry dropped by a newer refresh is let go; that refresh retries for itself", () => {
    // Two live refreshes out together: the first mismatches after the second committed.
    const r = router();
    const second = r.refresh();
    expect(r.mismatch(), "the first refresh mismatches").toBe("retry");
    expect(r.dropped(second), "let go: no replacement refresh").toBe("skip");
    expect(r.mismatch(), "the second refresh mismatches: a first, not a second").toBe("retry");
  });

  it("A2 cannot loop: letting go spawns nothing, so the next mismatch of the same tree is hard", () => {
    // A tree that keeps mismatching with no newer navigation still ends in a hard navigation.
    const r = router();
    const second = r.refresh();
    r.mismatch();
    expect(r.dropped(second)).toBe("skip");
    expect(r.mismatch()).toBe("retry");
    expect(r.mismatch(), "two in a row with nothing dropped between").toBe("hard");
  });

  it("A and A2 together (CI's trace): a layer closes, then a second live refresh", () => {
    const r = router();
    expect(r.mismatch()).toBe("retry");
    expect(r.dropped(r.restore())).toBe("refresh");
    const replacement = r.refresh(); // the refresh A ran
    const live = r.refresh(); // the overlapping live refresh
    expect(r.mismatch(), "the replacement mismatches").toBe("retry");
    expect(r.dropped(live)).toBe("skip");
    expect(r.mismatch(), "the live refresh retries for itself").toBe("retry");
    expect(replacement).not.toBe(live);
  });

  it("the upstream guard: a genuine repeated mismatch with no newer refresh hard-navigates", () => {
    // Nothing was dropped between the two mismatches: the patch is never asked, upstream rules.
    const r = router();
    expect(r.mismatch(), "the first mismatch retries from the server's tree").toBe("retry");
    expect(r.mismatch(), "the retry mismatches again: a hard navigation").toBe("hard");
    // And after a restore or a refresh that dropped nothing, the same holds.
    r.restore();
    r.refresh();
    expect(r.mismatch()).toBe("hard");
  });

  /**
   * A prefetch the navigation finds still on its way (22 Dec): what its answer becomes, run from
   * the installed source. `waiting` is a promise that has settled nothing by the time every
   * settled one has.
   */
  async function firstContent(entry: { rsc: unknown } | null): Promise<unknown> {
    const body = functionSource(ppr, "createCacheNodeForSegment");
    expect(body, "createCacheNodeForSegment moved").toBeDefined();
    const answer = body?.match(/cachedRsc = promiseForFulfilledEntry\.then\((.*)\);/)?.[1];
    expect(answer, "Next no longer waits for a prefetch on its way").toBeDefined();
    const become = new Function("noop", `return ${answer}`)(() => {}) as (
      entry: { rsc: unknown } | null,
    ) => unknown;
    return Promise.race([
      Promise.resolve(entry).then(become),
      new Promise((resolve) => setTimeout(() => resolve("waiting"), 0)),
    ]);
  }

  it("a prefetch that comes back without the page is missing, not an empty page (22 Dec)", async () => {
    expect(await firstContent({ rsc: "the loading screen" })).toBe("the loading screen");
    expect(await firstContent(null), "the answer left the segment out").toBe("waiting");
    expect(await firstContent({ rsc: null }), "an answer with nothing in it").toBe("waiting");
  });

  it("the page's title and viewport are upstream's: they never hold a page back", () => {
    expect(ppr).toMatch(
      /cachedHead = .*waitForSegmentCacheEntry\)?\(metadataEntry\)\.then\(\(entry\)=>entry !== null \? entry\.rsc : null\);/,
    );
  });

  it("anything else is upstream: a navigation elsewhere, or no tree", () => {
    const r = router();
    r.restore();
    r.refresh();
    expect(r.mismatch()).toBe("retry");
    expect(r.dropped(r.navigate())).toBe("upstream");
    expect(r.dropped(null)).toBe("upstream");
    expect(r.mismatch(), "the mismatch still counts: hard").toBe("hard");
  });
});
