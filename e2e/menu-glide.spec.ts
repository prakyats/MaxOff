import type { Page } from "@playwright/test";

import { SIDEBAR_COOKIE } from "../src/core/ui/shell/sidebar-state";
import { expect, test } from "./fixtures";
import { hydrated, type SessionRole, storageStateFor, withoutLiveUpdates } from "./helpers";

/**
 * From the laptop's menu a line's name glides to its page's title, for every line of every role, menu open or
 * narrow, at any window size; but never from the three that stand low in it (owner, 25 Dec 2026: "don't
 * include that effect for reports and settings because I feel that it is a bit lower on the page"; Help is
 * lower still). Every line the menu has is walked, so a new one is held to it as well.
 */
const PLAIN = ["reports", "settings", "help"];

/** Counts the titles that travel. */
async function watchTitles(page: Page) {
  await page.addInitScript(() => {
    const count = Object.assign(window, { __glides: 0 });
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (this: Element, ...given) {
      const [frames] = given as unknown as [Keyframe[]];
      if (this.matches("h1") && Array.isArray(frames) && "transform" in (frames[0] ?? {})) {
        count.__glides += 1;
      }
      return animate.apply(this, given);
    };
  });
}
/** How many have since the last time this was asked. */
const glides = (page: Page) =>
  page.evaluate(() => {
    const count = window as unknown as { __glides: number };
    const since = count.__glides;
    count.__glides = 0;
    return since;
  });
const glided = async (page: Page) => (await glides(page)) > 0;

for (const role of ["owner", "admin", "staff"] as const satisfies readonly SessionRole[]) {
  for (const state of ["full", "rail"] as const) {
    for (const size of [
      { width: 1280, height: 720 },
      { width: 1440, height: 900 },
    ]) {
      test.describe(`${role}, the ${state} menu, ${size.width} × ${size.height}`, () => {
        test.use({ storageState: storageStateFor(role), viewport: size });

        test("every line's name glides to its page's title, but the low ones", async ({
          page,
          baseURL,
        }, info) => {
          test.skip(info.project.name !== "desktop", "a laptop's menu");
          test.slow();
          await page
            .context()
            .addCookies([{ name: SIDEBAR_COOKIE, value: state, url: baseURL ?? "" }]);
          await watchTitles(page);
          await withoutLiveUpdates(page);
          await page.goto("/");
          await hydrated(page);
          await expect(page.locator("html")).toHaveAttribute("data-motion", "ready");
          const side = page.locator('[data-slot="sidebar"]');
          await expect(side).toHaveAttribute("data-state", state);
          const lines = await side
            .locator('[data-nav], [data-slot="sidebar-help"]')
            .evaluateAll((all) =>
              all.map((line) => ({
                key: line.getAttribute("data-nav") ?? "help",
                href: new URL((line as HTMLAnchorElement).href).pathname,
              })),
            );
          expect(lines.length).toBeGreaterThan(4);
          // The page one is on first, so that it is walked too; then each a second time, from memory.
          for (const round of ["first", "from memory"]) {
            for (const { key, href } of [...lines.slice(1), lines[0]!]) {
              await glided(page);
              await side
                .locator(key === "help" ? '[data-slot="sidebar-help"]' : `[data-nav="${key}"]`)
                .click();
              await expect(page).toHaveURL(new RegExp(`${href}(\\?|$)`));
              await expect(page.locator('#main [data-slot="route"] h1').first()).toBeVisible();
              await expect(page.locator('#main [data-slot^="loading"]:visible')).toHaveCount(0);
              await page.waitForTimeout(350);
              expect.soft(await glided(page), `${key}, ${round}`).toBe(!PLAIN.includes(key));
            }
          }
        });
      });
    }
  }
}

test.describe("a hurried hand", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("a glide cut short by the next tap costs no later name its own", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "a laptop's menu");
    await watchTitles(page);
    await withoutLiveUpdates(page);
    await page.goto("/");
    await hydrated(page);
    await expect(page.locator("html")).toHaveAttribute("data-motion", "ready");
    const go = (key: string) => page.locator(`[data-slot="sidebar"] [data-nav="${key}"]`).click();
    const stands = async (path: string) => {
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(page.locator('#main [data-slot="route"] h1').first()).toBeVisible();
      await expect(page.locator('#main [data-slot^="loading"]:visible')).toHaveCount(0);
      await page.waitForTimeout(350);
    };
    for (const key of ["clients", "tasks", "people"]) {
      await go(key);
      await stands(`/${key}`);
    }
    await go("tasks");
    await page.waitForFunction(() =>
      document
        .getAnimations()
        .some(
          (one) =>
            one.playState === "running" &&
            one.effect instanceof KeyframeEffect &&
            one.effect.target?.matches("h1") === true,
        ),
    );
    await go("clients");
    await stands("/clients");
    for (const key of ["people", "tasks"]) {
      await glides(page);
      await go(key);
      await stands(`/${key}`);
      expect(await glides(page), key).toBe(1);
    }
  });
});
