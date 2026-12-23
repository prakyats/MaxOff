import { type Page, type Route } from "@playwright/test";

import { expect, test } from "./fixtures";
import { holdReads, hydrated, ownSession, storageStateFor, USERS } from "./helpers";

/**
 * A tap in a screen's first moments shows the next screen's loading screen, never an empty page
 * (22 Dec 2026; ADR-0018's amendment, `patches/next@16.3.5.patch`).
 *
 * As a screen opens, its links' loading screens are prefetched. A tap that comes while one is
 * still on its way uses that same answer, and the answer leaves the page itself out (it stops at
 * the first `loading.tsx`). Next drew the missing page as an empty one: the address changed and
 * the whole area under the shell stayed empty, with no loading screen and no back control, until
 * the page's data came. It showed at every width as `held-press.spec.ts` losing its back control.
 *
 * The order is made exact here, not left to luck: the loading screen's answer is held until the
 * tap's own request has left, and then sent at once, on a phone's slower processor, so it lands
 * before the router has drawn the tap. The page's read is held as well (`holdReads`, this test's
 * own session), so the loading screen is all there is to show.
 */
test.use({ storageState: storageStateFor("owner") });
// The prefetches are held by `page.route`; a service worker would answer them out of its sight.
test.use({ serviceWorkers: "block" });

/** A phone's processor against this machine's: the gap between a tap and its first drawing. */
const CPU_SLOWDOWN = 6;

/** `filled` is drawn by the page alone, never by its loading screen. */
const TAPS = [
  {
    name: "a settings list",
    from: "/settings",
    to: "/settings/task-types",
    read: "/rest/v1/task_types",
    filled: '[data-slot="task-type"]',
  },
  {
    name: "a list view",
    from: "/tasks",
    to: "/tasks/all",
    read: "/rest/v1/tasks",
    // On an empty database the list says so instead.
    filled: '[data-slot="data-search"], [data-slot="empty-state"]',
  },
] as const;

/**
 * What the router knows at the tap: the route (only its loading screen is still on its way), or
 * not even that (the tap's own answer teaches it, `/_tree` a moment later).
 */
const ORDERS = ["the loading screen", "the route and its loading screen"] as const;

/** Holds `to`'s prefetches from here on until the tap's own request has left. */
async function holdPrefetches(page: Page, to: string, order: (typeof ORDERS)[number]) {
  let asked = false;
  let tapped = () => {};
  const tap = new Promise<void>((resolve) => {
    tapped = resolve;
  });
  const afterTap = async (route: Route) => {
    asked = true;
    const response = await route.fetch();
    await tap;
    // The page may be gone by now: the test has ended.
    await route.fulfill({ response }).catch(() => undefined);
  };
  await page.route(
    (url) => url.pathname === to,
    async (route) => {
      const headers = route.request().headers();
      const tree = headers["next-router-segment-prefetch"] !== undefined;
      if (tree) return order === ORDERS[1] ? afterTap(route) : route.continue();
      if (headers["next-router-prefetch"] !== undefined) return afterTap(route);
      tapped();
      return route.continue();
    },
  );
  return { asked: () => asked };
}

/** Notes every frame in which `to` is the address and nothing at all is drawn under the shell. */
async function watchForEmptyPage(page: Page, to: string) {
  await page.evaluate((path) => {
    const w = window as unknown as { __emptyFrames: number };
    w.__emptyFrames = 0;
    const look = () => {
      const area = document.querySelector('#main > [data-slot="route"]');
      if (location.pathname === path && !(area?.textContent ?? "").trim()) w.__emptyFrames += 1;
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }, to);
  return () => page.evaluate(() => (window as unknown as { __emptyFrames: number }).__emptyFrames);
}

type Tap = (typeof TAPS)[number];

/** Opens `from` and taps the link to `to` while its loading screen is still on its way. */
async function quickTap(page: Page, { from, to, read }: Tap, order: (typeof ORDERS)[number]) {
  const session = await ownSession(page, USERS.owner.email, USERS.owner.password);
  const prefetches = await holdPrefetches(page, to, order);
  await page.goto(from);
  await hydrated(page);
  const link = page.locator(`#main a[href="${to}"]:visible`).first();
  // In view, however long the list above it is: only then is it prefetched.
  await link.scrollIntoViewIfNeeded();
  await expect.poll(prefetches.asked, "the link's prefetch has left").toBe(true);
  const hold = await holdReads(read, session);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU_SLOWDOWN });
  const emptyFrames = await watchForEmptyPage(page, to);
  await link.click();
  return { link, hold, emptyFrames };
}

const skeleton = (page: Page) => page.locator('#main [data-slot="skeleton"]:visible');
const back = (page: Page) => page.locator('[data-slot="page-back"]:visible');

test.describe("a quick tap shows the loading screen, never an empty page", () => {
  for (const tap of TAPS) {
    for (const order of ORDERS) {
      test(`${tap.name}, tapped while ${order} is still on its way`, async ({ page }) => {
        const { hold, emptyFrames } = await quickTap(page, tap, order);
        try {
          await expect(page).toHaveURL(new RegExp(`${tap.to}$`));
          // The loading screen, whole: its rows and its own back control.
          await expect(skeleton(page).first()).toBeVisible();
          await expect(back(page)).toBeVisible();
          // Then the page itself, as after any other tap.
          hold.release();
          await expect(skeleton(page)).toHaveCount(0);
          await expect(page.locator(tap.filled).filter({ visible: true }).first()).toBeVisible();
          await expect(back(page)).toBeVisible();
          expect(await emptyFrames(), "frames with nothing drawn").toBe(0);
        } finally {
          hold.release();
        }
      });
    }

    test(`${tap.name}: Back while it loads, then the same tap again`, async ({ page }) => {
      const { link, hold, emptyFrames } = await quickTap(page, tap, ORDERS[0]);
      try {
        await expect(skeleton(page).first()).toBeVisible();
        await back(page).click();
        await expect(page).toHaveURL(new RegExp(`${tap.from}$`));
        await expect(link).toBeVisible();
        // The page that was left behind answers late: nothing moves.
        hold.release();
        await link.click();
        await expect(page).toHaveURL(new RegExp(`${tap.to}$`));
        await expect(page.locator(tap.filled).filter({ visible: true }).first()).toBeVisible();
        expect(await emptyFrames(), "frames with nothing drawn").toBe(0);
      } finally {
        hold.release();
      }
    });
  }
});
