import { expect, type Page, test } from "@playwright/test";

import { hydrated } from "../helpers";
import { HOME, justLooking } from "./role";
import { otherErrors, watch419 } from "./script-errors";

/**
 * The walk's first step many times over, counted (v4.10.2, 22 Dec 2026): the tabs tapped one after the
 * other while the home screen is still arriving. On a branch's preview and on main's, side by side, it
 * says how often a page being left reports React's error 419 (`script-errors.ts`), how often an empty
 * screen was seen, and it fails on another error, an error screen, or a 419 on a page that stays.
 */
const ROUNDS = 8;

async function watchForEmptyPage(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const look = () => {
      const area = document.querySelector('#main > [data-slot="route"]');
      if (area && !(area.textContent ?? "").trim()) sessionStorage.setItem("empty", "1");
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
}

test("quick tabs, counted", async ({ context }, info) => {
  test.setTimeout(240_000);
  const first = await context.newPage();
  await first.goto(HOME);
  await hydrated(first);
  await justLooking(first);
  await first.close();

  const counts = { rounds: 0, left419: 0, stayed419: 0, empty: 0 };
  const errors: string[] = [];
  for (let round = 0; round < ROUNDS; round += 1) {
    const page = await context.newPage();
    const others = otherErrors(page);
    const seen419 = await watch419(page);
    await watchForEmptyPage(page);
    await page.goto(HOME, { waitUntil: "commit" });
    for (const path of ["/tasks", "/calendar", HOME]) {
      const tab = page.locator(`[data-nav="${path.slice(1)}"]:visible`).first();
      if (info.project.name.startsWith("phone")) await tab.tap();
      else await tab.click();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
    }
    await hydrated(page);
    await page.waitForLoadState("networkidle");
    await expect(page.locator('[data-slot="error-state"]')).toHaveCount(0);
    const { left, stayed } = await seen419();
    counts.rounds += 1;
    if (left > 0) counts.left419 += 1;
    if (stayed > 0) counts.stayed419 += 1;
    if (await page.evaluate(() => sessionStorage.getItem("empty") !== null)) counts.empty += 1;
    errors.push(...others);
    await page.close();
  }
  process.stderr.write(`quick tabs ${info.project.name}: ${JSON.stringify(counts)}\n`);
  expect(errors, "no other error").toEqual([]);
  expect(counts.stayed419, "no page that stayed was cut short").toBe(0);
});
