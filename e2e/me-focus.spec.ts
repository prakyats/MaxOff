import { expect, test } from "./fixtures";
import { hydrated, storageStateFor } from "./helpers";

/**
 * Me's lines with the keyboard: a card cuts off what is drawn outside its lines, so each line's focus
 * ring is drawn inside it. The line with your own name is alone in its card and showed none at all.
 */
test.use({ storageState: storageStateFor("owner") });
test.skip(({ isMobile }) => Boolean(isMobile), "a laptop's keyboard");

test("every line of Me shows its whole focus ring", async ({ page }) => {
  await page.goto("/me");
  await hydrated(page);
  const met: string[] = [];
  for (let press = 0; press < 40; press += 1) {
    await page.keyboard.press("Tab");
    const line = await page.evaluate(() => {
      const focus = document.activeElement;
      const slot = focus?.getAttribute("data-slot");
      // Sign out stands alone, in no card.
      if (!focus?.closest("main") || !slot?.startsWith("me-") || slot === "me-sign-out")
        return null;
      return { slot, ring: getComputedStyle(focus).boxShadow };
    });
    if (!line) continue;
    met.push(line.slot);
    expect(line.ring, line.slot).toMatch(/0px 0px 0px 2px inset/);
  }
  expect(met).toContain("me-identity");
  expect(met.length).toBeGreaterThan(2);
});

test("the whole Theme line opens its menu, as its neighbours open theirs", async ({ page }) => {
  await page.goto("/me");
  await hydrated(page);
  const line = page.locator('main [data-slot="me-theme"]');
  // By its name, at the far end from the icon.
  await line.click({ position: { x: 30, y: 20 } });
  await expect(page.getByRole("menuitemradio", { name: "Dark" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menuitemradio")).toHaveCount(0);
  await expect(page).toHaveURL(/\/me$/);
});
