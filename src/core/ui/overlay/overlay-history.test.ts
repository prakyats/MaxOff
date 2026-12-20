import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import { describe, expect, it, vi } from "vitest";

import {
  type BackOutEnv,
  carriedAddress,
  type CloseThenEnv,
  createAfterBackOut,
  createCloseOverlaysThen,
  createWhenOnPageEntry,
  keepMarker,
  NAV_PENDING,
  type PageEntryEnv,
  shouldBackOut,
} from "./overlay-history";
import { NAV_PENDING_ATTRIBUTE } from "../navigation/progress";

/**
 * `useOverlayHistory` rests on undocumented behaviour of the Next App Router, and on two race
 * conditions that were found the hard way. Both halves are pinned here: the first against the
 * installed copy of Next, so an upgrade that changes it fails the build instead of quietly
 * turning every back press into a page reload; the second against our own source, so the
 * reasoning behind an unobvious shape cannot be refactored away by accident.
 */
const require_ = createRequire(import.meta.url);
const nextRoot = path.dirname(require_.resolve("next/package.json"));
const nextVersion = (require_("next/package.json") as { version: string }).version;
const appRouter = readFileSync(path.join(nextRoot, "dist/client/components/app-router.js"), "utf8");

describe(`the Next App Router's history contract (next@${nextVersion})`, () => {
  it("copies __NA onto whatever state we push", () => {
    // Why it matters: we push an entry to make back close the overlay. If that entry lacked
    // __NA, Next's own popstate handler would reload the whole page instead of restoring.
    const copy = appRouter.match(/function copyNextJsInternalHistoryState\([\s\S]*?\n}/)?.[0];
    expect(copy, "copyNextJsInternalHistoryState is gone from Next").toBeDefined();
    expect(copy).toContain("__NA");
    expect(copy).toContain("__PRIVATE_NEXTJS_INTERNALS_TREE");
    const patched = appRouter.match(
      /window\.history\.pushState = function pushState[\s\S]*?\n {8}};/,
    )?.[0];
    expect(patched, "Next no longer patches pushState").toBeDefined();
    expect(patched).toContain("copyNextJsInternalHistoryState");
  });

  it("reloads the page for a history entry without __NA", () => {
    // The failure mode the test above protects against: assert it really is the consequence,
    // so the reasoning stays checkable rather than folklore in a comment.
    const onPopState = appRouter.match(/const onPopState = \(event\)=>\{[\s\S]*?\n {8}\};/)?.[0];
    expect(onPopState, "Next's popstate handler moved").toBeDefined();
    expect(onPopState).toContain("!event.state.__NA");
    expect(onPopState).toContain("window.location.reload()");
  });

  it("skips the router dispatch when pushState is called without a url", () => {
    // We push state with no url so the address bar and usePathname never change: opening a
    // sheet is not a navigation. That shortcut holds only while the dispatch stays guarded.
    const patched = appRouter.match(
      /window\.history\.pushState = function pushState[\s\S]*?\n {8}};/,
    )?.[0];
    expect(patched).toMatch(/if \(url\) \{\s*applyUrlFromHistoryPushReplace\(url\);\s*\}/);
  });

  it("rewrites history.state without custom keys after a navigation or a server action", () => {
    // Why the marker is guarded (2.6): HistoryUpdater replaces the current entry's state with a
    // fresh object unless `preserveCustomHistoryState` is set, and the segment-cache navigation
    // (every replace navigation, a refresh after a server action included) sets it to false.
    // If Next ever preserved custom state by default, the guard could go.
    const updater = appRouter.match(/function HistoryUpdater\([\s\S]*?\n}/)?.[0];
    expect(updater, "HistoryUpdater is gone from Next").toBeDefined();
    expect(updater).toContain("pushRef.preserveCustomHistoryState ? window.history.state : {}");
    expect(updater).toContain("window.history.replaceState(historyState, '', canonicalUrl)");
    const navigation = readFileSync(
      path.join(nextRoot, "dist/client/components/segment-cache/navigation.js"),
      "utf8",
    );
    expect(navigation).toContain("preserveCustomHistoryState: false");
  });
});

describe("keepMarker (the marker survives Next's replaceState)", () => {
  it("carries the marker over when the replaced entry has one and the new state does not", () => {
    expect(keepMarker({ __NA: true, maxoffOverlay: 3 }, { __NA: true, tree: [] })).toEqual({
      __NA: true,
      tree: [],
      maxoffOverlay: 3,
    });
    expect(keepMarker({ maxoffOverlay: 3 }, null)).toEqual({ maxoffOverlay: 3 });
    expect(keepMarker({ maxoffOverlay: 3 }, undefined)).toEqual({ maxoffOverlay: 3 });
  });

  it("leaves the new state alone when the entry being replaced is a plain page", () => {
    const next = { __NA: true };
    expect(keepMarker({ __NA: true }, next)).toBe(next);
    expect(keepMarker(null, next)).toBe(next);
    expect(keepMarker(undefined, null)).toBe(null);
  });

  it("keeps a marker the new state already carries, and never wraps a non-object state", () => {
    const next = { maxoffOverlay: 5 };
    expect(keepMarker({ maxoffOverlay: 3 }, next)).toBe(next);
    expect(keepMarker({ maxoffOverlay: 3 }, "opaque")).toBe("opaque");
  });
});

describe("overlay-history wiring", () => {
  const hook = readFileSync(new URL("./overlay-history.ts", import.meta.url), "utf8");

  /** The body of a top-level function, by name — clearer here than a multiline regex. */
  const body = (name: string): string => {
    const from = hook.indexOf(`function ${name}(`);
    return from === -1 ? "" : hook.slice(from, hook.indexOf("\n}", from));
  };

  it("is applied by the primitives, so no overlay can forget it", () => {
    for (const file of ["dialog", "alert-dialog", "sheet"]) {
      const primitive = readFileSync(new URL(`../primitives/${file}.tsx`, import.meta.url), "utf8");
      expect(primitive, file).toContain("useOverlayOpenState");
    }
  });

  it("closes only the topmost overlay on back", () => {
    // Nested case: a confirm dialog over a detail sheet. Back must take one, not both.
    expect(body("onPopState")).toContain("const top = open.pop();");
  });

  it("never pops while reconciling, so a navigation from inside an overlay survives", () => {
    // A link in the More sheet closes the sheet and starts a transition in the same tick. A
    // popstate arriving mid-transition makes Next abandon it, and the tap did nothing at all.
    expect(body("reconcile")).not.toContain("history.back()");
    expect(body("reconcile")).toContain("pushState");
  });

  it("pops only a dismissed or committed layer's own entries, one traversal at a time (§14.2 a, §14.3)", () => {
    // Escape, a way out (`[data-dismiss]`), the backdrop and a swipe start no navigation, so
    // backing their entry out cannot race one. Each is counted only for an overlay that closes
    // inside that same event, and nothing is pushed or popped again until its popstate has
    // landed (a second back in flight is absorbed by the browser).
    expect(body("backOutDismissed")).toContain("shouldBackOut({");
    expect(body("backOutDismissed")).toContain("navigating: navigating(),");
    expect(body("backOutDismissed")).toContain("window.history.back()");
    expect(body("closingOnDismiss")).toContain(".event === dismissEvent");
    expect(body("reconcile")).toContain("if (backOutInFlight) return;");
    expect(body("onPopState")).toContain("if (backOutInFlight) {");
    // The close that counts: a dismissal in its own event, or the layer a commit was noted on.
    expect(hook).toContain(
      "if (closingOnDismiss() || committedLayer === entry) backOutOwed = true;",
    );
  });

  it("a way out is a [data-dismiss] control, never one inside a link, heard before the app", () => {
    expect(body("onDismissClick")).toContain("closest(DISMISS_SELECTOR)");
    expect(body("onDismissClick")).toContain('control.closest("a[href]")');
    expect(body("startListening")).toContain(
      'window.addEventListener("click", onDismissClick, true);',
    );
    for (const file of ["dialog", "sheet"]) {
      const primitive = readFileSync(new URL(`../primitives/${file}.tsx`, import.meta.url), "utf8");
      // The ✕ and the exported Close are ways out; the backdrop is noted as one.
      expect(primitive, file).toContain('-close" data-dismiss=""');
      expect(primitive, file).toContain("onLayerOutside(event, onPointerDownOutside)");
    }
    const alert = readFileSync(new URL("../primitives/alert-dialog.tsx", import.meta.url), "utf8");
    expect(alert).toContain('data-dismiss=""');
  });

  it("a commit is noted by useAction after its action answered, and forgotten when navigation begins", () => {
    const action = readFileSync(new URL("../action/use-action.ts", import.meta.url), "utf8");
    expect(action).toContain("const layer = commitLayer();");
    expect(action).toMatch(/await latest\.current\(\.\.\.args\);\s*noteCommitted\(layer\);/);
    // Any pointer or key input, a popstate, and the app's two ways to navigate from a layer.
    expect(body("onInput")).toContain("committedLayer = null;");
    expect(body("onPopState")).toContain("committedLayer = null;");
    expect(body("closeOverlaysThen")).toContain("committedLayer = null;");
    expect(body("whenOnPageEntry")).toContain("committedLayer = null;");
    // A run that saw a back press or a navigation from its layer before it answered notes none.
    expect(body("noteCommitted")).toContain("epoch === leaveEpoch");
    for (const name of ["onPopState", "closeOverlaysThen", "whenOnPageEntry"]) {
      expect(body(name), name).toContain("leaveEpoch += 1;");
    }
  });

  it("skips a spent entry instead of making a back press look ignored", () => {
    expect(body("onPopState")).toContain("historyState()[MARKER] !== undefined");
    expect(body("onPopState")).toContain("window.history.back()");
  });

  it("reuses a spent entry so open and close cannot pile entries up", () => {
    expect(body("reconcile")).toContain("pushedCount < open.length");
  });

  it("resyncs from where the browser landed, not from a running count", () => {
    expect(body("onPopState")).toContain("pushedCount = open.length;");
    expect(body("onPopState")).toContain("pushedCount = 0;");
  });

  it("preserves the existing history state when pushing", () => {
    expect(hook).toContain("{ ...historyState(),");
  });

  it("guards replaceState so Next's rewrites keep the marker, once per document", () => {
    expect(body("guardMarker")).toContain("keepMarker(this.state, data)");
    expect(body("guardMarker")).toContain("if (history.replaceState[GUARDED]) return;");
    expect(body("startListening")).toContain("guardMarker();");
  });

  it("backs out only an entry it owns, and never on a timer", () => {
    // The 2.6 logout bug: a 300 ms fallback ran the redirect while the back was in flight.
    expect(hook).toContain("pushedCount > 0 && historyState()[MARKER] !== undefined");
    expect(hook).not.toContain("setTimeout");
    expect(hook).not.toContain("FALLBACK");
  });
});

describe("closeOverlaysThen (§14.2 c, e: a tab root or a redirect lands with home underneath)", () => {
  /** A fake browser: the controller owns the top entry or not; a popstate we fire by hand. */
  function setup(ownsTopEntry: boolean) {
    let popListener: (() => void) | null = null;
    const env: CloseThenEnv = {
      ownsTopEntry: () => ownsTopEntry,
      back: vi.fn(),
      onNextPopState: (callback) => {
        popListener = callback;
        return () => {
          popListener = null;
        };
      },
    };
    const fn = vi.fn();
    const closeThen = createCloseOverlaysThen(env);
    const pop = () => popListener?.();
    return { env, fn, closeThen, pop };
  }

  it("runs at once when it owns nothing on top", () => {
    const { env, fn, closeThen } = setup(false);
    expect(closeThen(fn)).toBe(true);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(env.back).not.toHaveBeenCalled();
  });

  it("goes back first and runs on the popstate, once, however long it takes", () => {
    const { env, fn, closeThen, pop } = setup(true);
    closeThen(fn);
    expect(env.back).toHaveBeenCalledTimes(1);
    expect(fn).not.toHaveBeenCalled();
    pop();
    expect(fn).toHaveBeenCalledTimes(1);
    // The listener was one-shot: a second popstate changes nothing.
    pop();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("ignores a second call while the first is under way (a fast double tap)", () => {
    const { env, fn, closeThen, pop } = setup(true);
    const second = vi.fn();
    expect(closeThen(fn)).toBe(true);
    expect(closeThen(second)).toBe(false);
    expect(env.back).toHaveBeenCalledTimes(1);
    pop();
    expect(fn).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
    // Once finished, the next tap is served again.
    expect(closeThen(second)).toBe(true);
  });
});

describe("whenOnPageEntry (§14.2 d: an address rewritten after the overlays closed sticks)", () => {
  /**
   * A fake history: `entries` marked or not, `at` the current one. A back moves one entry down
   * and lands on the next `land()`, as a real traversal lands on a later popstate.
   */
  function setup(marks: boolean[], paths: string[] = marks.map(() => "/calendar")) {
    let at = marks.length - 1;
    let pending = false;
    const listeners = new Set<() => void>();
    const env: PageEntryEnv = {
      onPageEntry: () => !marks[at],
      backPending: () => pending,
      back: vi.fn(() => {
        pending = true;
      }),
      onPopState: (callback) => {
        listeners.add(callback);
        return () => listeners.delete(callback);
      },
      pathname: () => paths[at] ?? "",
    };
    /** The traversal lands: one entry down, then every listener, as the browser fires them. */
    const land = () => {
      at -= 1;
      pending = false;
      for (const listener of [...listeners]) listener();
    };
    /** Someone else (the controller stepping over a spent entry) starts a traversal. */
    const othersBack = () => {
      pending = true;
    };
    return { env, land, othersBack, run: createWhenOnPageEntry(env), listeners };
  }

  it("runs at once on the page's own entry", () => {
    const { env, run } = setup([false]);
    const fn = vi.fn();
    run(fn);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(env.back).not.toHaveBeenCalled();
  });

  it("steps over every spent entry before it runs, never before (the filters' lost type=)", () => {
    // The page, the filters sheet's spent entry, the select sheet's spent entry on top.
    const { env, run, land, listeners } = setup([false, true, true]);
    const fn = vi.fn();
    run(fn);
    expect(env.back).toHaveBeenCalledTimes(1);
    land();
    expect(fn).not.toHaveBeenCalled();
    expect(env.back).toHaveBeenCalledTimes(2);
    land();
    expect(fn).toHaveBeenCalledTimes(1);
    expect(listeners.size).toBe(0);
    // Runs once: a later popstate changes nothing.
    land();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("never starts a second traversal while one is in flight", () => {
    const { env, run, land, othersBack } = setup([false, true, true]);
    othersBack();
    const fn = vi.fn();
    run(fn);
    expect(env.back).not.toHaveBeenCalled();
    // The controller's own step lands on a spent entry and starts the next one itself.
    land();
    expect(env.back).toHaveBeenCalledTimes(1);
    land();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("lets go when the person went elsewhere meanwhile: never rewrites another screen's address", () => {
    // A spent entry on the calendar; the traversal in flight is the person's own, and it lands on
    // another screen's entries (they navigated away meanwhile).
    const { env, run, land, othersBack, listeners } = setup(
      [false, false, true],
      ["/tasks/1", "/tasks", "/calendar"],
    );
    othersBack();
    const fn = vi.fn();
    run(fn);
    expect(listeners.size).toBe(1);
    land();
    // On /tasks's own (unmarked) entry: let go, not run, and no step back from there.
    expect(fn).not.toHaveBeenCalled();
    expect(env.back).not.toHaveBeenCalled();
    expect(listeners.size).toBe(0);
    // A later back on that screen changes nothing.
    land();
    expect(fn).not.toHaveBeenCalled();
  });
});

describe("shouldBackOut (a dismissed or committed layer's spent entries go, §14.2 a)", () => {
  // Asked only once a dismissal or a commit owes a back-out.
  const base = {
    pushedCount: 1,
    openCount: 0,
    onOwnEntry: true,
    backPending: false,
    navigating: false,
  };

  it("reads the navigation bar's own attribute (written out, not imported)", () => {
    expect(NAV_PENDING).toBe(NAV_PENDING_ATTRIBUTE);
  });

  it("backs out every spent entry of ours above the layers still open, one at a time", () => {
    expect(shouldBackOut(base)).toBe(true);
    // A confirmation over a sheet: the confirmation's entry goes, the sheet's stays.
    expect(shouldBackOut({ ...base, pushedCount: 2, openCount: 1 })).toBe(true);
    // A select's spent entry under a form closed by Cancel: after one landing, one more.
    expect(shouldBackOut({ ...base, pushedCount: 2, openCount: 0 })).toBe(true);
  });

  it("keeps the entry when the count already matches (a handoff, a Discard? in its place)", () => {
    expect(shouldBackOut({ ...base, openCount: 1 })).toBe(false);
    expect(shouldBackOut({ ...base, pushedCount: 0 })).toBe(false);
  });

  it("never off a page's own entry, never beside a traversal, never during a navigation", () => {
    // A navigation committed: the entry on top is the new page's, not ours.
    expect(shouldBackOut({ ...base, onOwnEntry: false })).toBe(false);
    // `closeOverlaysThen` or `whenOnPageEntry` is already backing out.
    expect(shouldBackOut({ ...base, backPending: true })).toBe(false);
    // A link was tapped (`data-nav-pending`): a popstate now would make Next abandon it.
    expect(shouldBackOut({ ...base, navigating: true })).toBe(false);
  });
});

describe("carriedAddress (an address written over the layer is the page's, §14.2 d)", () => {
  it("carries the screen's address down when it changed on the same screen", () => {
    // The item sheet opened from `?item=` dropped it as it closed, on the layer's entry.
    expect(carriedAddress("/clients/c/projects/p", "/clients/c/projects/p?item=1")).toBe(
      "/clients/c/projects/p",
    );
    expect(carriedAddress("/tasks?view=board#x", "/tasks")).toBe("/tasks?view=board#x");
  });

  it("writes nothing when nothing changed, nothing was recorded, or the screen is another", () => {
    expect(carriedAddress("/tasks", "/tasks")).toBeNull();
    expect(carriedAddress(null, "/tasks")).toBeNull();
    expect(carriedAddress("/tasks?view=board", "/calendar")).toBeNull();
  });
});

describe("afterBackOut (the calendar's filters apply at once, owner's audit 19 Dec 2026)", () => {
  function harness(settledAtStart: boolean) {
    let settled = settledAtStart;
    const listeners = new Set<() => void>();
    const env: BackOutEnv = {
      settled: () => settled,
      onPopState: (callback) => {
        listeners.add(callback);
        return () => listeners.delete(callback);
      },
    };
    const pop = (nowSettled: boolean) => {
      settled = nowSettled;
      for (const listener of [...listeners]) listener();
    };
    return { run: createAfterBackOut(env), pop, listeners };
  }

  it("runs at once when nothing is owed", () => {
    const { run, listeners } = harness(true);
    const fn = vi.fn();
    run(fn);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(listeners.size).toBe(0);
  });

  it("waits for the back-out to land, past a popstate that leaves more owed, and runs once", () => {
    const { run, pop, listeners } = harness(false);
    const fn = vi.fn();
    run(fn);
    expect(fn).not.toHaveBeenCalled();
    pop(false);
    expect(fn).not.toHaveBeenCalled();
    pop(true);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(listeners.size).toBe(0);
    pop(true);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
