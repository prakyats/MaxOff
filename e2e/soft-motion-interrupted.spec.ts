import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import {
  hydrated,
  memberIdOf,
  pageHeader,
  storageStateFor,
  USERS,
  withoutLiveUpdates,
} from "./helpers";

/**
 * Two more taps within 80 ms, in the middle of each kind of movement (owner, 24 Dec 2026: "a second tap
 * interrupts at once"): the screen is where the last tap put it, and nothing of the movement is left.
 * Movements run at an eighth of their speed, so the middle is there to be hit.
 */
test.use({ storageState: storageStateFor("owner") });

async function open(page: Page, path: string) {
  await withoutLiveUpdates(page);
  await page.goto(path);
  await hydrated(page);
  await expect(page.locator("html")).toHaveAttribute("data-motion", "ready");
  const session = await page.context().newCDPSession(page);
  await session.send("Animation.enable");
  await session.send("Animation.setPlaybackRate", { playbackRate: 0.125 });
}

/** One of this movement's own animations is under way. */
async function inTheMiddle(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(() =>
        document
          .getAnimations()
          .some((one) => one.constructor === Animation && one.playState === "running"),
      ),
    )
    .toBe(true);
}

/** Two taps on the same place, 40 ms apart, as a hurried finger makes them. */
async function twice(page: Page, target: Locator) {
  const box = await target.boundingBox();
  if (box === null) throw new Error("nothing there to tap");
  const x = box.x + Math.min(box.width / 2, 60);
  const y = box.y + Math.min(box.height / 2, 20);
  await page.mouse.click(x, y);
  await page.waitForTimeout(40);
  await page.mouse.click(x, y);
}

async function nothingLeft(page: Page) {
  await expect(
    page.locator('[data-slot="motion-layer"], [data-leaving], [data-plate], html[data-old-page]'),
  ).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document
            .getAnimations()
            .filter((one) => one.constructor === Animation && one.playState === "running").length,
      ),
    )
    .toBe(0);
}

test("a page change: Back, tapped twice, goes back one page", async ({ page }) => {
  await open(page, "/today");
  await page
    .locator('a[href="/settings"]')
    .first()
    .evaluate((link: HTMLElement) => link.click());
  await expect(page).toHaveURL(/\/settings$/);
  await page.locator('#main a[href="/settings/job-titles"]').click();
  const back = page.locator('#main [data-slot="page-back"]:visible').first();
  await expect(back).toBeVisible();
  await inTheMiddle(page);
  await twice(page, back);
  await expect(page).toHaveURL(/\/settings$/);
  await expect(pageHeader(page).getByRole("heading", { name: "Settings" })).toBeVisible();
  await nothingLeft(page);
});

test("the browser's own Back in the middle of a page change", async ({ page }) => {
  await open(page, "/settings");
  await page.locator('#main a[href="/settings/job-titles"]').click();
  await expect(page).toHaveURL(/job-titles/);
  await inTheMiddle(page);
  await page.evaluate(() => window.history.back());
  await expect(pageHeader(page).getByRole("heading", { name: "Settings" })).toBeVisible();
  await nothingLeft(page);
});

test("a fold: opened, then tapped twice in the middle, stays open", async ({ page }) => {
  await open(page, "/me/guide");
  const topic = page.locator('[data-slot="guide-topic-toggle"]').first();
  await topic.click();
  await expect(topic).toHaveAttribute("aria-expanded", "true");
  await inTheMiddle(page);
  await twice(page, topic);
  await expect(topic).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Shift");
  await nothingLeft(page);
});

test("tabs: another one in the middle of the first one's way", async ({ page }) => {
  await open(page, `/people/${await memberIdOf(USERS.staff.email)}`);
  const tabs = page.locator('[data-slot="person-tabs"]');
  await tabs.getByRole("link", { name: "Leave" }).click();
  await inTheMiddle(page);
  await twice(page, tabs.getByRole("link", { name: "Profile" }));
  await expect(tabs.getByRole("link", { name: "Profile" })).toHaveAttribute("aria-current", /.+/);
  await expect(page).toHaveURL(/\/people\/[0-9a-f-]+$/);
  await page.keyboard.press("Shift");
  await nothingLeft(page);
});

test("a panel: closed while it still comes in, and opened again", async ({ page }) => {
  await open(page, `/people/${await memberIdOf(USERS.staff.email)}`);
  const history = page.locator('[data-slot="history-open"]:visible').first();
  await history.click();
  const panel = page.getByRole("dialog");
  await expect(panel).toBeAttached();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(40);
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(page, "one step back, never two").toHaveURL(/\/people\/[0-9a-f-]+$/);
  await history.click();
  await expect(panel).toBeVisible();
});

test("a button that is still on its way takes the click that meets it", async ({ page }) => {
  await open(page, "/settings");
  // A part that opens above a button, as a date field does above Save: 60 px of way.
  await page.evaluate(() => {
    const scene = document.createElement("div");
    scene.innerHTML = `<button id="opens" type="button">Opens</button>
      <div id="part" hidden style="height:60px"></div>
      <button id="below" type="button" style="display:block;height:24px;width:200px">Below</button>`;
    document.querySelector("#main")!.prepend(scene);
    const find = (id: string) => document.getElementById(id)!;
    find("opens").addEventListener("click", () => find("part").removeAttribute("hidden"));
    find("below").addEventListener("click", () => find("below").setAttribute("data-hit", ""));
  });
  await page.locator("#opens").click();
  await inTheMiddle(page);
  const box = (await page.locator("#below").boundingBox())!;
  await page.mouse.move(box.x + 60, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(120);
  await page.mouse.up();
  await expect(page.locator("#below")).toHaveAttribute("data-hit", "");
  await nothingLeft(page);
});
