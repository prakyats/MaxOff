import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { THEME_COLOR_SCRIPT, THEME_COLORS } from "../theme/theme-color";
import launch from "./launch-screens.json";

/**
 * The PWA files live in public/ with no build step, so this test keeps them consistent with
 * each other and with the design tokens (ARCHITECTURE §14, §3.3).
 */
const root = fileURLToPath(new URL("../../../../", import.meta.url));
const publicDir = path.join(root, "public");
const manifest = JSON.parse(readFileSync(path.join(publicDir, "manifest.webmanifest"), "utf8")) as {
  id: string;
  start_url: string;
  scope: string;
  display: string;
  theme_color: string;
  background_color: string;
  icons: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
};
const sw = readFileSync(path.join(publicDir, "sw.js"), "utf8");
const headers = readFileSync(path.join(publicDir, "_headers"), "utf8");
const css = readFileSync(path.join(root, "src/app/(main)/globals.css"), "utf8");
const layout = readFileSync(path.join(root, "src/app/(main)/layout.tsx"), "utf8");

/** Width and height from a PNG's IHDR chunk. */
function pngSize(file: string): { width: number; height: number } {
  const bytes = readFileSync(path.join(publicDir, file));
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

function token(selector: string, name: string): string | undefined {
  const start = css.indexOf(`${selector} {`);
  const block = css.slice(start, css.indexOf("\n}", start));
  return block.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`))?.[1];
}

describe("manifest.webmanifest", () => {
  it("installs at the root in standalone mode", () => {
    // `/` with the launch marker (walk note 3, 2026-10-08): the service worker tells the
    // installed app's launch from a browser tab's `/` by it, for the launch screen. The proxy
    // answers `/` whatever its query (one redirect home, 2.7). `id` keeps the app the same app.
    expect(manifest.start_url).toBe("/?source=pwa");
    expect(manifest.id).toBe("/");
    expect(sw).toContain('const LAUNCH_SOURCE = "pwa";');
    expect(manifest.scope).toBe("/");
    expect(manifest.display).toBe("standalone");
  });

  it("paints the splash dark and leaves the status bar to the platform", () => {
    // background_color paints the Android splash: dark, so the hand-off to a dark-first app is
    // invisible (owner decision 2026-09-23, round 4). Unchanged.
    expect(manifest.background_color).toBe(token(".dark", "background"));
    expect(manifest.background_color).toBe(THEME_COLORS.dark);
    // No theme_color, on purpose (2026-09-26, owner's device report: "in light mode the status
    // bar is black with dark icons, the clock is unreadable"). An installed Chrome app (WebAPK)
    // takes the status bar's COLOUR from the manifest snapshot baked at install and ignores the
    // page's theme-color meta, while the icons' colour follows the PHONE's light/dark setting.
    // The 2026-09-23 premise, that Chrome picks the icons from this value's luminance, did not
    // hold on the S23. One fixed value cannot be readable in both phone modes (dark: black bar,
    // dark icons in light mode; light: light bar, light icons in dark mode), and Chrome has no
    // dependable per-scheme manifest colour. With none declared, Chrome uses the platform
    // defaults: white with dark icons in light mode, black with light icons in dark mode. The
    // cost: in light mode a white status bar sits above the dark splash for its half second.
    expect(manifest).not.toHaveProperty("theme_color");
  });

  it("names icons that exist, including a maskable one", () => {
    expect(manifest.icons.length).toBeGreaterThanOrEqual(3);
    for (const icon of manifest.icons) {
      expect(existsSync(path.join(publicDir, icon.src)), icon.src).toBe(true);
    }
    expect(manifest.icons.some((icon) => icon.purpose === "maskable")).toBe(true);
    expect(manifest.icons.some((icon) => icon.sizes === "512x512")).toBe(true);
  });

  it("uses the logo red in the icon source", () => {
    const svg = readFileSync(path.join(publicDir, "icons/icon.svg"), "utf8");
    expect(svg).toContain(`fill="${token(":root", "logo")}"`);
  });
});

describe("theme-color", () => {
  it("declares both a light and a dark entry", () => {
    // A single light value left the status-bar band white above a dark screen (task 1.5).
    expect(layout).toContain("(prefers-color-scheme: light)");
    expect(layout).toContain("(prefers-color-scheme: dark)");
    expect(layout).toContain("THEME_COLORS.light");
    expect(layout).toContain("THEME_COLORS.dark");
  });

  it("uses the page background tokens exactly, not approximations of them", () => {
    expect(THEME_COLORS.light).toBe(token(":root", "background"));
    expect(THEME_COLORS.dark).toBe(token(".dark", "background"));
  });

  it("follows an explicit theme choice, which the media queries cannot", () => {
    // prefers-color-scheme follows the OS; picking Dark in-app has to rewrite the meta.
    expect(THEME_COLOR_SCRIPT).toContain('meta[name="theme-color"]');
    expect(THEME_COLOR_SCRIPT).toContain(THEME_COLORS.dark);
    expect(THEME_COLOR_SCRIPT).toContain(THEME_COLORS.light);
    expect(layout).toContain("ThemeColorMeta");
    expect(layout).toContain("THEME_COLOR_SCRIPT");
  });

  it("keeps the iOS status bar readable in light mode", () => {
    // black-translucent forces white glyphs, unreadable on the light page (owner decision 2026-09-23).
    expect(layout).toContain('statusBarStyle: "default"');
  });
});

describe("sw.js", () => {
  it("precaches the offline page and the page exists", () => {
    expect(sw).toMatch(/OFFLINE_URL = "\/offline"/);
    expect(existsSync(path.join(root, "src/app/(main)/offline/page.tsx"))).toBe(true);
  });

  it("tries a failed navigation once more before the offline page", () => {
    // A phone switching networks drops a few seconds; the page is for a real outage.
    expect(sw).toMatch(/NAVIGATION_RETRY_MS = 1500/);
    // Every navigation goes through it, the launch's own included (`sw-launch.test.ts`).
    expect(sw).toContain("answerLaunch(event, fetchNavigation(request))");
    expect(sw).toContain("(held ?? fetchNavigation(request))");
  });

  it("never enables navigation preload (P2, ADR-0014: it hides documents from the e2e routes)", () => {
    expect(sw).not.toContain("navigationPreload");
    expect(sw).not.toContain("preloadResponse");
  });

  it("never intercepts API calls, other origins or non-GET requests", () => {
    expect(sw).toContain('request.method !== "GET"');
    expect(sw).toContain('url.pathname.startsWith("/api/")');
    expect(sw).toContain("url.origin !== self.location.origin");
  });

  it("is served without caching so a new version is picked up", () => {
    expect(headers).toMatch(/\/sw\.js\n\s+Cache-Control: no-cache/);
  });

  it("never caches the manifest, at either layer", () => {
    // A cached manifest cannot reach an installed app, and the failure is invisible: the app
    // just keeps the old name, icons and band. This cost four rounds of debugging in 1.5.
    expect(sw).not.toMatch(/PRECACHE\s*=\s*\[[^\]]*manifest/);
    expect(headers).toMatch(/\/manifest\.webmanifest\n\s+Cache-Control: no-cache/);
    expect(headers).not.toMatch(/\/manifest\.webmanifest\n\s+Cache-Control:[^\n]*max-age=[1-9]/);
  });

  it("shows a push, opens its link through the deep-link entry and re-subscribes on change (5.2)", () => {
    // v7: the push handler shows the group's large picture (owner decision 2026-10-02).
    // v8: the launch screen (walk note 3, 2026-10-08).
    // v9: the instant skeleton (P2, ADR-0014): router prefetches of proven skeletons.
    // v10: kept skeletons keyed by what the answer varies by, not the page that asked (2026-10-16).
    // v11: the tree's "inside-shared-layout" marks left out of the key (V5b integration).
    // v12: one kept task skeleton for every task, its id put back per answer (V5b integration).
    // v13: Tasks' foot links, /tasks/all and /tasks/requests, kept (ADR-0014 amendment 2026-10-24).
    // v14: /second-step joins the signed-out pages, so reaching it drops the kept skeletons (v7.5).
    expect(sw).toMatch(/VERSION = "v14"/);
    expect(sw).toContain('addEventListener("push"');
    expect(sw).toContain("self.registration.showNotification(message.title");
    // The tap lands on the record with its list underneath (ARCHITECTURE §14.2 h).
    expect(sw).toContain("/open?to=");
    expect(sw).toContain('addEventListener("notificationclick"');
    expect(sw).toContain("self.clients.openWindow(target)");
    expect(sw).toContain('addEventListener("pushsubscriptionchange"');
    expect(sw).toContain('fetch("/api/push/subscription"');
    // The caching rules are untouched: the fetch handler still ignores /api and other origins.
    expect(sw.indexOf('addEventListener("push"')).toBeGreaterThan(
      sw.indexOf('addEventListener("fetch"'),
    );
  });

  it("treats only content-hashed files as immutable", () => {
    // /icons names are stable (icon-192.png), so cache-first would pin a changed icon for ever.
    const immutable = sw.match(/function isImmutableAsset\([\s\S]*?\n}/)?.[0] ?? "";
    expect(immutable).toContain("/_next/static/");
    expect(immutable).not.toContain("/icons/");
    expect(sw).toContain("isRevalidatingAsset");
    expect(headers).toMatch(/\/icons\/\*\n\s+Cache-Control:[^\n]*must-revalidate/);
  });
});

describe("launch: icons, iOS launch screens and the intro (2.7)", () => {
  const iconSvg = readFileSync(path.join(publicDir, "icons/icon.svg"), "utf8");
  const intro = readFileSync(path.join(root, "src/core/ui/pwa/launch-intro.tsx"), "utf8");
  const generator = readFileSync(path.join(root, "scripts/generate-icons.mjs"), "utf8");

  it("draws everything on the splash background", () => {
    expect(launch.background).toBe(manifest.background_color);
    expect(css).toMatch(
      /html\[data-launch\] \[data-slot="launch-intro"\] \{[^}]*background: #0b0b0c;/,
    );
    expect(launch.background).toBe(THEME_COLORS.dark);
  });

  it("puts the maskable mark inside the safe zone, at a launch-screen size", () => {
    // Android crops a maskable icon to (at least) a circle of radius 40% of the canvas. The
    // mark is the rounded square (rx 112 of 512), so its farthest point is on a corner arc.
    const side = launch.maskableMarkFraction;
    const radius = (112 / 512) * side;
    const farthest = (side / 2 - radius) * Math.SQRT2 + radius;
    expect(farthest).toBeLessThanOrEqual(0.4);
    expect(side).toBeGreaterThanOrEqual(0.58);
    expect(generator).toContain("launch.maskableMarkFraction");
    expect(pngSize("icons/icon-maskable-512.png")).toEqual({ width: 512, height: 512 });
    // The any-purpose icon stays the plain mark for browsers and desktop installs.
    expect(manifest.icons.some((icon) => icon.src === "/icons/icon-512.png" && !icon.purpose)).toBe(
      true,
    );
  });

  it("has a launch screen for every listed iPhone, at its real pixel size", () => {
    const names = new Set<string>();
    for (const { width, height, ratio } of launch.screens) {
      const file = `icons/startup/iphone-${width}x${height}@${ratio}.png`;
      expect(names.has(file), `${file} listed twice`).toBe(false);
      names.add(file);
      expect(existsSync(path.join(publicDir, file)), file).toBe(true);
      expect(pngSize(file), file).toEqual({ width: width * ratio, height: height * ratio });
    }
    expect(layout).toContain("startupImage: launch.screens.map");
    expect(layout).toContain("/icons/startup/iphone-${width}x${height}@${ratio}.png");
  });

  it("draws the intro's mark exactly like the icon", () => {
    const iconPath = iconSvg.match(/<path d="([^"]+)"/)?.[1];
    expect(iconPath).toBeTruthy();
    expect(intro).toContain(`d="${iconPath}"`);
    expect(intro).toContain('rx="112"');
    expect(intro).toContain("launch.markSize");
    expect(generator).toContain("launch.markSize");
  });

  it("is mounted in the root layout with its pre-paint script", () => {
    expect(layout).toContain("<LaunchIntro />");
    expect(layout).toContain("LAUNCH_INTRO_SCRIPT");
  });

  it("never outlasts 400 ms, and reduced motion drops the settle", () => {
    const durations = [...css.matchAll(/animation: launch-intro-\w+ (\d+)ms/g)].map((m) =>
      Number(m[1]),
    );
    expect(durations.length).toBe(2);
    for (const ms of durations) expect(ms).toBeLessThanOrEqual(400);
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\) \{\s*html\[data-launch\] \[data-slot="launch-intro"\] svg \{\s*animation: none;/,
    );
  });
});

describe("zoom lock (§14.2 i, 2.7b)", () => {
  it("runs on every document, before the launch intro's script", () => {
    expect(layout).toContain("STANDALONE_SCRIPT");
    expect(layout.indexOf("STANDALONE_SCRIPT }}")).toBeLessThan(
      layout.indexOf("LAUNCH_INTRO_SCRIPT }}"),
    );
  });

  it("turns off pinch in CSS where the script locked the viewport", () => {
    expect(css).toMatch(/html\[data-zoom-lock\] body \{[^}]*touch-action: pan-x pan-y;/);
  });
});

describe("touch feel (§14.2 i, 2.7)", () => {
  it("removes the tap highlight, the overscroll leak and long-press selection on controls", () => {
    expect(css).toContain("-webkit-tap-highlight-color: transparent;");
    expect(css).toMatch(/html,\s*body \{[^}]*overscroll-behavior-y: none;/);
    expect(css).toMatch(
      /button,[^{]*\ba \{[^}]*user-select: none;[^}]*-webkit-touch-callout: none;/,
    );
  });
});
