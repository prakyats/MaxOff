import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { REREAD_HEADERS, rereadAddress } from "../src/core/ui/navigation/reread";

/**
 * What the re-read of a screen (`core/ui/navigation/reread.ts`, ADR-0022) takes from inside Next, pinned
 * against the installed copy as the patch is (`next-patch.test.ts`): an upgrade that moves any of it
 * fails here, instead of quietly bringing back an app that stands still on a weak signal.
 */
const require_ = createRequire(import.meta.url);
const nextRoot = path.dirname(require_.resolve("next/package.json"));
const nextVersion = (require_("next/package.json") as { version: string }).version;
const client = (file: string) => readFileSync(path.join(nextRoot, "dist/client", file), "utf8");

describe(`what the re-read takes from next@${nextVersion}`, () => {
  it("the one router every `useRouter()` copies, with its refresh", () => {
    const instance = client("components/app-router-instance.js");
    expect(instance).toMatch(
      /const publicAppRouterInstance = \{[\s\S]*refresh: \(\)=>\{\s*\(0, _react\.startTransition\)\(\(\)=>\{\s*\(0, _useactionqueue\.dispatchAppRouterAction\)\(\{\s*type: _routerreducertypes\.ACTION_REFRESH/,
    );
    expect(client("components/app-router.js")).toContain(
      "value: _approuterinstance.publicAppRouterInstance",
    );
    // A copy made while rendering: why the refresh is put in place as the file loads, not in an effect.
    expect(client("components/navigation.js")).toMatch(
      /_react\.useMemo\)\(\(\)=>\(\{[\s\S]*refresh: router\.refresh,[\s\S]*bfcacheId: /,
    );
  });

  it("the way a refresh empties the screens kept in store", () => {
    expect(client("components/segment-cache/bfcache.js")).toMatch(
      /function invalidateBfCache\(\) \{[\s\S]*?currentBfCacheVersion\+\+;\s*\}/,
    );
    expect(client("components/router-reducer/reducers/refresh-reducer.js")).toContain(
      "(0, _bfcache.invalidateBfCache)()",
    );
  });

  it("the request for a whole screen, as its own server reads it", () => {
    const { parseAndValidateFlightRouterState } = require_(
      "next/dist/server/app-render/parse-and-validate-flight-router-state.js",
    ) as { parseAndValidateFlightRouterState: (header: string) => unknown };
    expect(
      parseAndValidateFlightRouterState(REREAD_HEADERS["next-router-state-tree"]),
      "the root is to be fetched again",
    ).toEqual(["", {}, null, "refetch"]);
    const names = require_("next/dist/client/components/app-router-headers.js") as Record<
      string,
      string
    >;
    expect(Object.keys(REREAD_HEADERS).sort()).toEqual(
      [names.NEXT_ROUTER_STATE_TREE_HEADER, names.RSC_HEADER].sort(),
    );
  });

  it("the mark on its address, without which the server sends each one on: a trip more", async () => {
    const { computeCacheBustingSearchParam } = require_(
      "next/dist/shared/lib/router/utils/cache-busting-search-param.js",
    ) as {
      computeCacheBustingSearchParam: (
        prefetch: undefined,
        segmentPrefetch: undefined,
        tree: string,
        nextUrl: undefined,
      ) => Promise<string>;
    };
    const mark = await computeCacheBustingSearchParam(
      undefined,
      undefined,
      REREAD_HEADERS["next-router-state-tree"],
      undefined,
    );
    expect(rereadAddress("/today")).toBe(`/today?_rsc=${mark}`);
  });

  it("the mark by which its own refresh is told from a move", () => {
    expect(client("components/router-reducer/ppr-navigations.js")).toMatch(
      /The "refetch" marker is set on the top-most segment[\s\S]{0,240}dynamicRequestTree\[3\] = 'refetch'/,
    );
  });

  it("what it reads off an answer: its address, whether it was sent on, and its words", () => {
    const reads = client("components/router-reducer/fetch-server-response.js");
    expect(reads).toContain("res.redirected ? responseUrl");
    expect(reads).toMatch(/new URL\(res\.url\)/);
  });
});
