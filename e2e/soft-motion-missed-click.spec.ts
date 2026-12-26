import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { hydrated, storageStateFor, withoutLiveUpdates } from "./helpers";

/**
 * A click made while the browser takes its picture of the old page lands on `<html>`, on nothing (25 Dec 2026,
 * 4 of 52 on a laptop). One on the side menu, the phone's bar or a laptop's bell is made again once the new page
 * stands. Here that moment, 25 to 75 ms, lasts until the test ends it, so the click is sure to fall into it.
 */
test.use({ storageState: storageStateFor("owner") });

type Held = { __hold?: boolean; __held?: boolean; __go?: () => void; __clicks?: string[] };

/** `/today`, its movements ready, and then a tap whose page change stands still in its moment. */
async function inTheChange(page: Page) {
  await withoutLiveUpdates(page);
  await page.addInitScript(() => {
    const world = window as unknown as Held;
    const real = document.startViewTransition?.bind(document);
    if (!real) return;
    document.startViewTransition = ((arg: ViewTransitionUpdateCallback) => {
      if (!world.__hold || typeof arg !== "function") return real(arg);
      world.__hold = false;
      return real(async () => {
        world.__held = true;
        await new Promise<void>((resolve) => (world.__go = resolve));
        await arg();
      });
    }) as typeof document.startViewTransition;
    world.__clicks = [];
    window.addEventListener(
      "click",
      ({ target, isTrusted }) =>
        world.__clicks!.push(
          `${isTrusted ? "hand" : "again"} ${(target as Element).closest("a[href]")?.getAttribute("href") ?? (target as Element).tagName}`,
        ),
      { capture: true },
    );
  });
  await page.goto("/today");
  await hydrated(page);
  await expect(page.locator("html")).toHaveAttribute("data-motion", "ready");
  await page.waitForLoadState("networkidle");
}

const bars = (page: Page) =>
  page.locator('[data-slot="sidebar"]:visible, [data-slot="bottom-nav"]:visible');
const entry = (page: Page, path: string) => bars(page).locator(`a[href="${path}"]`).first();

async function middle(page: Page, path: string) {
  const box = await entry(page, path).boundingBox();
  if (!box) throw new Error(`${path} is not in the bar`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function leaveFor(page: Page, path: string) {
  await page.evaluate(() => {
    const world = window as unknown as Held;
    world.__hold = true;
    world.__clicks = [];
  });
  await entry(page, path).evaluate((link: HTMLElement) => link.click());
  await expect
    .poll(() => page.evaluate(() => (window as unknown as Held).__held === true))
    .toBe(true);
}

const go = (page: Page) => page.evaluate(() => (window as unknown as Held).__go!());
const clicks = (page: Page) => page.evaluate(() => (window as unknown as Held).__clicks!);

test("a click on the bar in the moment a page changes is made again, once", async ({ page }) => {
  await inTheChange(page);
  const at = await middle(page, "/calendar");
  await leaveFor(page, "/tasks");
  await page.mouse.click(at.x, at.y);
  expect(await clicks(page), "the click fell into the moment").toEqual([
    "again /tasks",
    "hand HTML",
  ]);
  await go(page);
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(
    page.locator('#main [data-slot="calendar"], #main [data-slot^="calendar"]').first(),
  ).toBeVisible();
  expect(await clicks(page)).toEqual(["again /tasks", "hand HTML", "again /calendar"]);
});

test("beside the bar, or pressed off it: nobody's click", async ({ page }) => {
  await inTheChange(page);
  const calendar = await middle(page, "/calendar");
  const size = page.viewportSize()!;
  await leaveFor(page, "/tasks");
  // On the page, which is another one a moment later.
  await page.mouse.click(size.width / 2 + 100, size.height / 2);
  // Pressed on the page, lifted over the bar.
  await page.mouse.move(size.width / 2 + 100, size.height / 2);
  await page.mouse.down();
  await page.mouse.move(calendar.x, calendar.y);
  await page.mouse.up();
  await go(page);
  await expect(page).toHaveURL(/\/tasks$/);
  await expect(page.locator("html[data-page-fades]")).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  expect((await clicks(page)).filter((click) => click.startsWith("again"))).toEqual([
    "again /tasks",
  ]);
  await expect(page).toHaveURL(/\/tasks$/);
});

test("of two clicks in that moment the last one counts, and a double click is one", async ({
  page,
}) => {
  await inTheChange(page);
  const calendar = await middle(page, "/calendar");
  const today = await middle(page, "/today");
  await leaveFor(page, "/tasks");
  await page.mouse.click(calendar.x, calendar.y);
  await page.waitForTimeout(300);
  // A hand's double click: the second press comes a moment after the first.
  await page.mouse.click(today.x, today.y);
  await page.waitForTimeout(60);
  await page.mouse.down({ clickCount: 2 });
  await page.mouse.up({ clickCount: 2 });
  await go(page);
  await expect(page).toHaveURL(/\/today$/);
  await page.waitForLoadState("networkidle");
  expect((await clicks(page)).filter((click) => click.startsWith("again"))).toEqual([
    "again /tasks",
    "again /today",
  ]);
});

for (const [slot, path] of [
  ["top-bar-bell", "/notifications"],
  ["top-bar-me", "/me"],
] as const)
  test(`a laptop's ${slot} stands through the change as well`, async ({ page, isMobile }) => {
    test.skip(isMobile, "the laptop's top bar");
    await inTheChange(page);
    const box = (await page.locator(`[data-slot="${slot}"]:visible`).boundingBox())!;
    await leaveFor(page, "/tasks");
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await go(page);
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    expect(await clicks(page)).toEqual(["again /tasks", "hand HTML", `again ${path}`]);
  });
