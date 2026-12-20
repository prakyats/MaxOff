import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";

import { hydrated, storageStateFor } from "./helpers";

/**
 * A tab opened before a deploy (production, 20 Dec 2026: `/_next/static/chunks/*` 404s from such
 * a tab). Its page still works, but every part it loads later asks for a chunk the new deployment
 * no longer serves. Those parts load "after the page" (`AfterPage`) or on first use (the
 * sidebar's tooltips) and used to swallow the failure: the part just never arrived. Now the
 * failure turns on "MaxOff was updated · Reload", and nothing reloads by itself (owner, 8 Dec).
 *
 * The second test is the one that was red before the fix (the tooltips swallowed it); the first
 * holds the whole picture: the notice, the same address, no reload by itself.
 *
 * The deploy is played by the network: every chunk the page's own document did not ask for (the
 * lazy ones) answers 404, as the new deployment does for the old build's chunk names. The service
 * worker is blocked so every chunk request reaches the route.
 */
test.use({ storageState: storageStateFor("admin"), serviceWorkers: "block" });

/** 404s every script chunk not named in the first document, the way a newer deployment answers. */
async function failLazyChunks(page: Page): Promise<{ failed: () => number }> {
  const shipped = new Set<string>();
  let failed = 0;
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (request.resourceType() === "document") {
      const response = await route.fetch();
      const html = await response.text();
      for (const match of html.matchAll(/\/_next\/static\/chunks\/[^"'\s?]+\.js/g)) {
        shipped.add(match[0]);
      }
      return route.fulfill({ response, body: html });
    }
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/_next/static/chunks/") && path.endsWith(".js") && !shipped.has(path)) {
      failed++;
      return route.fulfill({ status: 404, contentType: "text/plain", body: "Not found" });
    }
    return route.fallback();
  });
  return { failed: () => failed };
}

test.describe("a lazy part's chunk from an older deploy: the notice, never a silent gap", () => {
  test("every lazy part fails: the notice shows, the page stays, nothing reloads", async ({
    page,
  }) => {
    const chunks = await failLazyChunks(page);
    let documents = 0;
    page.on("request", (request) => {
      if (request.resourceType() === "document") documents++;
    });

    await page.goto("/today");
    await hydrated(page);
    const notice = page.locator('[data-slot="app-updated"]');
    await expect(notice).toBeVisible();
    await expect(notice).toContainText("MaxOff was updated");
    expect(chunks.failed(), "a lazy chunk was asked for and refused").toBeGreaterThan(0);
    await expect(page).toHaveURL(/\/today$/);
    expect(documents, "it never reloads by itself").toBe(1);
  });

  test("the sidebar's tooltips chunk fails on first hover: the notice shows", async ({
    page,
    isMobile,
  }) => {
    test.skip(Boolean(isMobile), "the sidebar is the laptop's");
    await page.goto("/today");
    await hydrated(page);
    // Everything the page loads by itself is in; only the first hover's chunk is left.
    await page.waitForLoadState("networkidle");
    const notice = page.locator('[data-slot="app-updated"]');
    await expect(notice).toHaveCount(0);

    await page.route("**/_next/static/chunks/**", (route) =>
      route.fulfill({ status: 404, contentType: "text/plain", body: "Not found" }),
    );
    await page.locator("#app-sidebar").hover();
    await expect(notice).toBeVisible();
  });
});
