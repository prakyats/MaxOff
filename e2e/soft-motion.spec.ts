import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { hydrated, pageHeader, storageStateFor, withoutLiveUpdates } from "./helpers";

/**
 * How one state becomes the next (owner, 24 Dec 2026; `core/ui/motion/soft-motion.ts`): what it must
 * never do. A movement never holds the page back, any tap ends it and lands right, nothing of it stays,
 * and with less motion asked for nothing travels. How it looks is judged by eye, not here.
 */
test.use({ storageState: storageStateFor("owner") });

/** The movement is loaded after the page. */
async function ready(page: Page) {
  await hydrated(page);
  await expect(page.locator("html")).toHaveAttribute("data-motion", "ready");
}

/** Every movement lasts eight times as long, so a test can act in the middle of one. */
async function slowly(page: Page) {
  const session = await page.context().newCDPSession(page);
  await session.send("Animation.enable");
  await session.send("Animation.setPlaybackRate", { playbackRate: 0.125 });
}

/** Nothing a movement put on the page is left on it. */
async function nothingLeft(page: Page) {
  await expect(
    page.locator('[data-slot="motion-layer"], [data-leaving], [data-plate], html[data-old-page]'),
  ).toHaveCount(0);
}

const moving = (page: Page) =>
  page.evaluate(() => document.getAnimations().some((one) => one.constructor === Animation));

test("from page to page: the new page is live while the old one still fades", async ({ page }) => {
  await withoutLiveUpdates(page);
  await page.goto("/settings");
  await ready(page);
  await slowly(page);
  await page.locator('#main a[href="/settings/job-titles"]').click();
  const back = page.locator('#main [data-slot="page-back"]:visible').first();
  await expect(back).toBeVisible();
  await expect.poll(() => moving(page)).toBe(true);
  // In the middle of it: Back answers at once, on the right control.
  await back.click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(pageHeader(page).getByRole("heading", { name: "Settings" })).toBeVisible();
  await nothingLeft(page);
});

test("a window closed by its owner plays its way out, and nothing of it stays", async ({
  page,
}) => {
  await withoutLiveUpdates(page);
  await page.goto("/tasks");
  await ready(page);
  await page.locator('[data-slot="new-task"]').click();
  const form = page.getByRole("dialog");
  await expect(form).toBeVisible();
  await slowly(page);
  await page.keyboard.press("Escape");
  // Gone for hands and readers at once; its picture leaves a moment later.
  await expect(form).toHaveCount(0);
  await expect(page.locator("[data-leaving]").first()).toBeAttached();
  await expect(page.locator('[data-slot="new-task"]')).toBeFocused();
  // Any key ends it.
  await page.keyboard.press("Shift");
  await nothingLeft(page);
});

test("less motion: every change is plain", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await withoutLiveUpdates(page);
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { __moved: string[] }).__moved = seen;
    const look = () => {
      for (const one of document.getAnimations()) {
        const frames = (one.effect as KeyframeEffect | null)?.getKeyframes() ?? [];
        const travels = frames.some(({ transform }) => transform && transform !== "none");
        if (one.constructor === Animation && one.playState === "running") seen.push("a movement");
        if (one instanceof CSSAnimation && travels) seen.push(one.animationName);
      }
      requestAnimationFrame(look);
    };
    look();
  });
  const moved = () => page.evaluate(() => (window as unknown as { __moved: string[] }).__moved);
  await page.goto("/settings");
  await ready(page);
  await page.locator('#main a[href="/settings/job-titles"]').click();
  await expect(page).toHaveURL(/job-titles/);
  await page.locator('#main [data-slot="page-back"]:visible').first().click();
  await expect(page).toHaveURL(/\/settings$/);
  expect(await moved()).toEqual([]);
  await page.goto("/tasks");
  await ready(page);
  await page.locator('[data-slot="new-task"]').click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await moved()).toEqual([]);
});

test("a second tap while a window still comes in never closes it", async ({ page }) => {
  await withoutLiveUpdates(page);
  await page.goto("/tasks");
  await ready(page);
  await slowly(page);
  await page.locator('[data-slot="new-task"]').click();
  const form = page.getByRole("dialog");
  await expect(form).toBeAttached();
  // Beside it, where only the veil is; then again once it stands, which closes it as ever.
  await page.mouse.click(8, 8);
  await expect
    .poll(() =>
      form.evaluate((node) => node.getAnimations().every((one) => one.playState !== "running")),
    )
    .toBe(true);
  await expect(form).toBeVisible();
  await page.mouse.click(8, 8);
  await expect(form).toHaveCount(0);
});

test("a tab's plate is there from the moment it has arrived", async ({ page }) => {
  await withoutLiveUpdates(page);
  await page.goto("/calendar?view=month");
  await ready(page);
  const week = page.locator("#main").getByRole("link", { name: "Week", exact: true });
  test.skip(!(await week.isVisible()), "a phone's calendar has no such tabs");
  await week.click();
  await expect(week).toHaveAttribute("aria-current", /.+/);
  await nothingLeft(page);
  const plate = () => week.evaluate((node) => getComputedStyle(node).backgroundColor);
  const first = await plate();
  await page.waitForTimeout(200);
  expect(await plate(), "it never comes in a second time").toBe(first);
});

test("a tick answers at once: what changes inside a control never fades", async ({ page }) => {
  await withoutLiveUpdates(page);
  await page.goto("/settings");
  await ready(page);
  // The task page's step: its box gives way to a spinner and comes back ticked (25 Dec 2026: it blinked).
  await page.evaluate(() => {
    const label = document.createElement("label");
    label.id = "step";
    label.innerHTML = '<button type="button" id="box">0</button> A step';
    label.querySelector("#box")!.addEventListener("click", () => {
      const ticked = document.createElement("button");
      ticked.id = "ticked";
      ticked.textContent = "1";
      label.querySelector("#box")!.replaceWith(ticked);
    });
    document.querySelector("#main")!.prepend(label);
  });
  await slowly(page);
  await page.locator("#box").click();
  await expect(page.locator("#ticked")).toHaveCSS("opacity", "1");
  expect(await page.locator("#ticked").evaluate((node) => node.getAnimations().length)).toBe(0);
});
