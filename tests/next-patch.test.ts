import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import { describe, expect, it } from "vitest";

/**
 * `patches/next@16.3.5.patch` (its header says why) is pinned here against the installed copy of
 * Next, in both of its builds (dist/client and dist/esm/client), so a reinstall without the patch
 * or an upgrade that moves the code fails the unit run instead of quietly bringing back a jump to
 * the top (3 Nov, option b), a full page load after a view switch (1 Dec, option A), an empty page
 * after a quick tap (22 Dec), a page that has come and is not shown (23 Dec) an empty page kept and handed out
 * again, or a view's address that brings back the page before it (28 Dec).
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

  /**
   * The page's title and viewport (its head) when the navigation meets their prefetch still on its way
   * (23 Dec): the patch's one line, run from the installed source with what stands around it. `page` is
   * whether the page itself is asked for, `seed` a head the navigation already has.
   */
  function headMet({ page = true, seed = null }: { page?: boolean; seed?: unknown } = {}) {
    const body = functionSource(ppr, "createCacheNodeForSegment");
    expect(body, "createCacheNodeForSegment moved").toBeDefined();
    expect(body, "Next no longer waits for a head on its way").toMatch(
      /cachedHead = .*waitForSegmentCacheEntry\)?\(metadataEntry\)\.then\(\(entry\)=>entry !== null \? entry\.rsc : null\);/,
    );
    const line = body?.match(
      /doesHeadNeedDynamicRequest = isCachedHeadPartial;\s*}\s*(?:\/\/.*\s*)*(if \(cachedHead instanceof Promise .*})\n/,
    )?.[1];
    expect(line, "the page's own head is not taken").toBeDefined();
    const deferred = functionSource(ppr, "createDeferredRsc");
    expect(deferred, "createDeferredRsc moved").toBeDefined();
    let prefetched: (head: unknown) => void = () => {};
    const upstream = new Promise((resolve) => {
      prefetched = resolve;
    });
    const { head, prefetchHead } = new Function(
      "cachedHead",
      "seedHead",
      "doesSegmentNeedDynamicRequest",
      // Upstream's choice for a complete head: the prefetch's is the page's only one.
      `const DEFERRED = Symbol(); ${deferred}
       let prefetchHead = null, head = cachedHead; ${line} return { head, prefetchHead };`,
    )(upstream, seed, page) as { head: unknown; prefetchHead: unknown };
    return {
      /** The prefetch's answer; null when it failed. */
      prefetched,
      /** The page's own answer, as `finishPendingCacheNode` settles it. */
      own: (value: unknown) =>
        (head as { resolve: (value: unknown, debugInfo: null) => void }).resolve(value, null),
      shown: () =>
        Promise.race([head, new Promise((resolve) => setTimeout(() => resolve("nothing"), 0))]),
      head,
      prefetchHead,
      upstream,
    };
  }

  it("a page that has come is shown under its own title, its prefetch still out (23 Dec)", async () => {
    const met = headMet();
    expect(await met.shown()).toBe("nothing");
    met.own("its own title");
    expect(await met.shown()).toBe("its own title");
    met.prefetched("the prefetched title");
    expect(await met.shown(), "a late one changes nothing").toBe("its own title");
  });

  it("a prefetch that fails leaves the page its own title", async () => {
    const met = headMet();
    met.prefetched(null);
    expect(await met.shown()).toBe("nothing");
    met.own("its own title");
    expect(await met.shown()).toBe("its own title");
  });

  it("the prefetch first, as nearly always: one head, never exchanged for another", async () => {
    const met = headMet();
    met.prefetched("the prefetched title");
    expect(await met.shown()).toBe("the prefetched title");
    met.own("its own title");
    expect(await met.shown()).toBe("the prefetched title");
    expect(met.prefetchHead, "a second head would hold the page's content back").toBeNull();
  });

  it("a head the navigation already has is never waited for", () => {
    const met = headMet({ page: false, seed: "the answer's title" });
    expect(met.head).toBe("the answer's title");
    expect(met.prefetchHead).toBeNull();
  });

  it("a page that is not asked for keeps upstream's: its prefetch is all there is", () => {
    const met = headMet({ page: false });
    expect(met.head).toBe(met.upstream);
  });

  it("an answer for another page empties what is kept, before its retry goes out (28 Dec)", () => {
    const body = functionSource(ppr, "finishNavigationTask");
    expect(body, "finishNavigationTask moved").toBeDefined();
    /** One case of its switch, without the comments. */
    const exit = (status: number) =>
      body
        ?.match(new RegExp(`\\n {8}case ${status}:\\n([\\s\\S]*?)\\n {8}(?:case |default:)`))?.[1]
        ?.replace(/^\s*\/\/.*\n/gm, "");
    const empties = /(\(0, _bfcache\.)?invalidateBfCache\)?\(\);/;
    // The soft retry: the answer awaited, then emptied, then the retry, with nothing between them.
    expect(exit(1)).toMatch(
      /const isHardRetry = false;\s*const primaryRequestResult = await primaryRequestPromise;\s*(\(0, _bfcache\.)?invalidateBfCache\)?\(\);\s*dispatchRetryDueToTreeMismatch\(isHardRetry, .* 3, scrollBehavior\);\s*return;/,
    );
    // A redirect's retry uses what is kept, and the hard one loads the page in full.
    for (const other of [0, 2, 3]) {
      expect(exit(other), `case ${other} moved`).toBeDefined();
      expect(exit(other)).not.toMatch(empties);
    }
    expect(body?.match(new RegExp(empties, "g"))).toHaveLength(1);
    // What it calls is still the one that makes everything kept count as old.
    const bfcache = readFileSync(
      path.join(nextRoot, build, "components/segment-cache/bfcache.js"),
      "utf8",
    );
    expect(functionSource(bfcache, "invalidateBfCache")).toContain("currentBfCacheVersion++;");
    // And that empty page is still left: were this gone upstream, the line could go too.
    expect(functionSource(ppr, "abortPendingCacheNode")).toMatch(/\.resolve\(null, debugInfo\)/);
  });

  it("an address written by hand says where it was written; a push and a Back are upstream (28 Dec)", () => {
    const router_ = readFileSync(path.join(nextRoot, build, "components/app-router.js"), "utf8");
    // Next's two wrappers, run from the installed source: what each asks of the router.
    const from = router_.indexOf("const originalPushState = window.history.pushState.bind");
    const to = router_.indexOf("window.addEventListener('popstate', onPopState);", from);
    expect(from, "Next's history wrappers moved").toBeGreaterThan(0);
    expect(to, "Next's history wrappers moved").toBeGreaterThan(from);
    const kept = { tree: "the entry's own" };
    const asked: { type: string; historyState?: unknown; mxFrom?: unknown }[] = [];
    const written: unknown[] = [];
    const window = {
      location: {
        href: "https://maxoff.test/calendar?date=2026-12-20#day",
        pathname: "/calendar",
        search: "?date=2026-12-20",
      },
      history: {
        state: { __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: kept },
        pushState: (data: unknown) => written.push(data),
        replaceState: (data: unknown) => written.push(data),
      },
    };
    const dispatch = (action: (typeof asked)[number]) => asked.push(action);
    const start = (run: () => void) => run();
    const onPopState = new Function(
      ...[
        "window",
        "location",
        "startTransition",
        "_react",
        "dispatchAppRouterAction",
        "_useactionqueue",
      ],
      ...["ACTION_RESTORE", "_routerreducertypes", "dispatchTraverseAction", "_approuterinstance"],
      `${router_.slice(router_.indexOf("function copyNextJsInternalHistoryState"), router_.indexOf("function Head("))}
       ${router_.slice(from, to)} return onPopState;`,
    )(
      window,
      window.location,
      start,
      { startTransition: start },
      dispatch,
      { dispatchAppRouterAction: dispatch },
      "restore",
      { ACTION_RESTORE: "restore" },
      (_href: string, historyState: unknown) => asked.push({ type: "back", historyState }),
      {
        dispatchTraverseAction: (_href: string, historyState: unknown) =>
          asked.push({ type: "back", historyState }),
      },
    ) as (event: { state: unknown }) => void;
    const history = window.history as unknown as History;
    /* eslint-disable no-restricted-syntax -- Next's own wrappers, on a history made up here */

    history.replaceState(null, "", "/calendar?date=2026-12-22");
    // The address before the write; which tree is taken is the reducer's to say (below).
    expect(asked.at(-1)).toMatchObject({
      type: "restore",
      historyState: kept,
      mxFrom: "/calendar?date=2026-12-20",
    });
    expect(written.at(-1), "the entry itself is as upstream").toMatchObject({
      __PRIVATE_NEXTJS_INTERNALS_TREE: kept,
    });
    history.pushState(null, "", "/calendar?date=2026-12-22");
    expect(asked.at(-1)).toMatchObject({ type: "restore", historyState: kept });
    expect(asked.at(-1)?.mxFrom, "a push says nothing").toBeFalsy();
    onPopState({ state: { __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: kept } });
    expect(asked.at(-1)).toEqual({ type: "back", historyState: kept });
    // The router's own writes, and one without an address, ask nothing.
    const before = asked.length;
    history.replaceState({ __NA: true }, "", "/calendar");
    history.replaceState({}, "");
    /* eslint-enable no-restricted-syntax */
    expect(asked).toHaveLength(before);
  });

  it("the router's own page only while it stands on the address in the bar (28 Dec)", () => {
    const body = functionSource(restore, "restoreReducer");
    const choice = body?.match(
      /const currentUrl = new URL\(state\.canonicalUrl, location\.origin\);\s*const historyState = [\s\S]*?\} else \{[\s\S]*?\n {4}\}/,
    )?.[0];
    expect(choice, "restoreReducer moved").toBeDefined();
    const taken = new Function(
      "state",
      "action",
      "location",
      `let treeToRestore, renderedSearch; ${choice} return [treeToRestore, renderedSearch];`,
    ) as (state: object, action: object, location: object) => unknown;
    const restored = (canonicalUrl: string, mxFrom?: string | false) =>
      taken(
        { canonicalUrl, tree: "the router's", renderedSearch: "its search" },
        { mxFrom, historyState: { tree: "the entry's", renderedSearch: "the entry's search" } },
        { origin: "https://maxoff.test" },
      );
    const own = ["the router's", "its search"];
    const entry = ["the entry's", "the entry's search"];
    expect(restored("/calendar?date=2026-12-20", "/calendar?date=2026-12-20")).toEqual(own);
    expect(restored("/calendar?date=2026-12-20#day", "/calendar?date=2026-12-20")).toEqual(own);
    // A link tapped just before: the router is on the task, the bar still on the list.
    expect(restored("/tasks/7", "/tasks/all?state=all")).toEqual(entry);
    expect(restored("/calendar", "/calendar?date=2026-12-20"), "another view").toEqual(entry);
    // A push, a Back.
    expect(restored("/calendar", false)).toEqual(entry);
    expect(restored("/calendar")).toEqual(entry);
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
