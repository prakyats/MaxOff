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
  leavesPage,
  NAV_PENDING,
  type PageEntryEnv,
  SAVE_HOLDS_BACK_MS,
  shouldBackOut,
} from "./overlay-history";
import { ACTION_SLOW_MS } from "../action/network-error";
import { FIRST_ON_BACK } from "../navigation/attributes";
import { PRE_HYDRATION_SCRIPT } from "../navigation/pre-hydration";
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

describe("leavesPage (an entry another page takes over is that page's own, v7.0)", () => {
  const here = "https://app.example/approvals?view=days";
  it("is true for a replace that puts another page there: an installed tab, a view of a record", () => {
    expect(leavesPage("/tasks", here)).toBe(true);
    expect(leavesPage("https://app.example/people/1/leave", here)).toBe(true);
    expect(leavesPage(new URL("https://app.example/today"), here)).toBe(true);
  });
  it("is false on the same page: Next's own rewrites, a view's address, no address", () => {
    expect(leavesPage("/approvals", here)).toBe(false);
    expect(leavesPage("/approvals?view=tasks#top", here)).toBe(false);
    expect(leavesPage(null, here)).toBe(false);
    expect(leavesPage(undefined, here)).toBe(false);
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
    expect(body("onPopState")).toContain(": open.length - 1;");
    expect(body("onPopState")).toContain("open.splice(at, 1)");
  });

  it("a step back of its own closes the layer it was asked for, and none opened since (v7.0)", () => {
    // It lands late on a busy phone: Start day's prompt had gone by itself, "End your day?" was open,
    // and closed under the finger.
    expect(body("onPopState")).toContain("open.findIndex((entry) => entry === asked.layer)");
    expect(body("onPopState")).toMatch(/closing\?\.close\(\);[\s\S]*schedule\(\);\s*return;/);
    expect(body("stepBackForCaller")).toContain("layer: open[open.length - 1] ?? null");
    expect(body("reconcile"), "nothing is pushed while one is on its way").toContain(
      "if (landing()) return;",
    );
    // One that never lands (its page put away and brought back) is waited for 5 s, never for ever.
    expect(body("landing")).toContain("performance.now() - step.at < STEP_LOST_MS");
    // Every move goes through the two places that note what it is for.
    const code = hook.replace(/^\s*\/?\*.*$|\/\/.*$/gm, "");
    expect(code.match(/\bhistory\.(back|go)\(/g)).toHaveLength(2);
    expect(body("stepBack")).toContain("history.back()");
    expect(body("stepBackForCaller")).toContain("history.go(");
  });

  it("closeOverlaysThen leaves nothing over the page, and nothing moves beside its caller (v7.0)", () => {
    // A list's pick on a phone leaves an entry over the form's: one move takes both.
    expect(body("stepBackForCaller")).toContain("pushedCount - Math.max(0, open.length - 1)");
    expect(hook).toContain("back: stepBackForCaller,");
    // The form had gone by itself (its row re-read): a step of ours there took the task it opened away.
    expect(body("onPopState")).toContain("if (!asked?.callers) stepBack();");
  });

  it("what comes while a closed layer's step back is landing waits for it (v7.0)", () => {
    // A link tapped in between: `held-tap.test.ts`. Only for a closed layer's step: a second tap on
    // the link that is closing its own sheet is never a second move.
    expect(hook).toContain("landing: () => landing()?.callers === false,");
    expect(body("startListening")).toContain('addEventListener("click", onLinkTap, true);');
    // A form's own way out right after a list closed inside it: two steps are never under way.
    expect(body("closeOverlaysThen")).toMatch(
      /if \(landing\(\)\?\.callers === false\) \{[\s\S]*onceLanded\(\(\) => void closeThen\(fn\)\);/,
    );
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
    expect(body("backOutDismissed")).toContain("stepBack();");
    expect(body("closingOnDismiss")).toContain(".event === dismissEvent");
    expect(body("reconcile")).toContain("if (landing()) return;");
    expect(body("onPopState")).toContain("const backedOut = asked !== null && backOutInFlight;");
    expect(body("onPopState")).toContain("if (backedOut) {");
    // The close that counts: a dismissal in its own event, or a layer a commit was noted on (a
    // question over a sheet closes both, one after the other).
    expect(hook).toContain(
      "if (closingOnDismiss() || (committedOn !== null && entry.id <= committedOn)) {",
    );
  });

  it("a layer that closes while its run still goes is taken along once the run is over (v7.0)", () => {
    // A menu's "Mark done": the first back after it did nothing.
    expect(body("takeAlong")).toContain("if (!layer?.left) return;");
    for (const name of ["noteCommitted", "noteFailed"]) {
      expect(body(name), name).toContain("takeAlong(layer);");
      // A form refuses a back while it saves, which took its entry: still there, it takes one again.
      expect(body(name), name).toContain("reclaimed(layer)");
    }
    // Two impatient backs while it saves: the first gives the entry back at once, for as long as a save
    // is not yet called slow; one that never ends must hold nobody.
    expect(body("onPopState")).toContain(
      "if (!asked && closing && closing.savingSince !== null) askedWhileSaving = closing;",
    );
    expect(body("keepRefused")).toContain("< SAVE_HOLDS_BACK_MS) reclaimed(layer);");
    expect(SAVE_HOLDS_BACK_MS).toBe(ACTION_SLOW_MS);
    const answered = readFileSync(new URL("../action/answered.ts", import.meta.url), "utf8");
    expect(answered).toMatch(/const result = await call\(\);\s*noteCommitted\(layer\);/);
    // An action that leads to another page has not failed: a question that stepped back for it takes no
    // entry again, or the page under it stays beneath the next (Sign out, then back: the app again).
    const leavesFirst =
      /catch \(error\) \{\s*if \(isNextsOwn\(error\)\) throw error;\s*noteFailed\(layer\);/;
    expect(answered).toMatch(leavesFirst);
    const useAction = readFileSync(new URL("../action/use-action.ts", import.meta.url), "utf8");
    expect(useAction).toMatch(leavesFirst);
  });

  it("closes at once on back, though the screen is still being read again (v7.0)", () => {
    // Next's restore of the page already on screen waited for the re-read's answer, and every tap
    // with it (e2e/refresh.spec). It is spared it: heard first, the popstate has no state left.
    expect(body("onPopState")).toContain("if (onlyALayer(asked)) keepFromNext(event);");
    expect(body("keepFromNext")).toContain('"state"');
    expect(body("startListening")).toContain("[FIRST_ON_BACK]: onPopState");
    expect(PRE_HYDRATION_SCRIPT).toContain(`window.${FIRST_ON_BACK}=null;`);
    // Next must leave such a popstate alone, before anything else it does with one.
    const next = appRouter.match(/const onPopState = \(event\)=>\{[\s\S]*?\n {8}\};/)?.[0] ?? "";
    expect(next).toMatch(
      /^const onPopState = \(event\)=>\{\s*if \(!event\.state\) \{[^}]*return;\s*\}/,
    );
    // Only for a layer's entry over the page on screen, and never against a back that cancels a move.
    expect(body("onlyALayer")).toContain("shownAddress() !==");
    expect(body("onlyALayer")).toContain("(open.length > 0 && !navigating())");
    // Where it landed is read first: the calendar's filters ask for a step of their own as they close.
    expect(body("onPopState")).toMatch(
      /const \[closing\][\s\S]*pushedCount = entriesHere\(\);[\s\S]*closing\?\.close\(\);/,
    );
  });

  it("a way out is a [data-dismiss] control, never one inside a link, heard before the app", () => {
    expect(body("onDismissClick")).toContain("closest(DISMISS_SELECTOR)");
    expect(body("onDismissClick")).toContain('control.closest("a[href]")');
    expect(body("startListening")).toContain('addEventListener("click", onDismissClick, true);');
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
    expect(body("onInput")).toContain("committedOn = null;");
    expect(body("onPopState")).toContain("committedOn = null;");
    expect(body("closeOverlaysThen")).toContain("committedOn = null;");
    expect(body("whenOnPageEntry")).toContain("committedOn = null;");
  });

  it("skips a spent entry instead of making a back press look ignored", () => {
    expect(body("onPopState")).toContain("historyState()[MARKER] !== undefined");
    expect(body("onPopState")).toContain("stepBack();");
  });

  it("reuses a spent entry so open and close cannot pile entries up", () => {
    expect(body("reconcile")).toContain("pushedCount < open.length");
  });

  it("resyncs from where the browser landed, not from a running count", () => {
    // From the entry's own marker, never from the open layers: one left spent was forgotten then.
    expect(body("onPopState")).not.toContain("pushedCount = open.length;");
    expect(body("onPopState")).toContain("pushedCount = entriesHere();");
    expect(body("onPopState")).toContain("pushedCount = 0;");
  });

  it("a back press takes along an entry left spent under the layer it closes, never one of ours", () => {
    expect(body("onPopState")).toContain("const asked = landing();");
    expect(body("onPopState")).toContain(
      "if (!asked && pushedCount > open.length) backOutOwed = true;",
    );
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
