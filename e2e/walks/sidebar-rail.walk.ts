import { expect, test } from "@playwright/test";

import { hydrated } from "../helpers";

/**
 * The laptop sidebar's rail (owner 20 Dec 2026), walked as a person does on a branch preview:
 * collapse, point at icons, reload, move around, expand, at 1100, 1280 and 1440; the phone's bar
 * at 375 px untouched. Signed in as the walk's role; its home is wherever "/" lands.
 */
test("the sidebar collapses to icons and back, remembered, at three laptop widths", async ({
  page,
}, info) => {
  test.skip(info.project.name.startsWith("phone"), "the laptop's sidebar");
  const sidebar = page.locator('[data-slot="sidebar"]');
  const toggle = page.locator('[data-slot="sidebar-toggle"]');
  const tip = page.locator('[data-slot="sidebar-tip"]');

  for (const width of [1100, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await hydrated(page);
    const home = page.url();
    await expect(sidebar).toHaveAttribute("data-state", "full");

    await toggle.click();
    await expect(sidebar).toHaveAttribute("data-state", "rail");
    await expect(sidebar.locator('[aria-current="page"]')).toHaveCount(1);
    const second = sidebar.locator("[data-nav]").nth(1);
    await expect(async () => {
      await page.mouse.move(width - 10, 450);
      await second.hover();
      await expect(tip).toBeVisible({ timeout: 500 });
    }).toPass();

    await page.reload();
    await expect(sidebar).toHaveAttribute("data-state", "rail");
    await hydrated(page);
    await second.click();
    await expect(page).not.toHaveURL(home);
    await hydrated(page);
    await page.goBack();
    await expect(page).toHaveURL(home);

    await toggle.click();
    await expect(sidebar).toHaveAttribute("data-state", "full");
    await page.reload();
    await expect(sidebar).toHaveAttribute("data-state", "full");
  }
});

test("a phone keeps its bottom bar", async ({ page }, info) => {
  test.skip(!info.project.name.startsWith("phone"), "the phone's bar");
  await page.goto("/");
  await hydrated(page);
  await expect(page.locator('[data-slot="sidebar"]')).toBeHidden();
  await expect(page.locator('[data-slot="bottom-nav"]')).toBeVisible();
});
