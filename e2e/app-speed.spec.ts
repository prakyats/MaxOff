import { seedAppSpeed } from "./app-speed";
import { expect, test } from "./fixtures";
import {
  animationsSettled,
  expectBackStack,
  expectNoHorizontalScroll,
  hydrated,
  runInstalled,
  storageStateFor,
} from "./helpers";

/**
 * App speed (Reports → More reports, owner 23 Dec 2026; ARCHITECTURE §18.4): the answer first, every
 * screen slowest first, each opening its panel. What a phone sends is `phone-speed.spec.ts`'s.
 */
test.use({ storageState: storageStateFor("owner") });
test.beforeEach(seedAppSpeed);

test("from Reports: what is slow, each screen beside the release before, and its panel; Back undoes each", async ({
  page,
}) => {
  await runInstalled(page);
  await page.goto("/today");
  await page.goto("/reports");
  await hydrated(page);
  await page.locator('[data-slot="report-link"][href="/reports/speed"]').click();
  await expect(page).toHaveURL(/\/reports\/speed$/);

  // Slow on phones: the laptops' Calendar is fast. Another screen may be slow too, where this run's own
  // browsers have opened one often enough.
  await expect(page.locator('[data-slot="speed-answer"]')).toContainText(
    /Calendar.* slow on phones/,
  );
  const group = (name: string) => page.getByRole("region", { name, exact: true });
  const row = (name: string, on = "Phones") =>
    group(on)
      .locator('[data-slot="speed-screen"]')
      .filter({ hasText: new RegExp(`^${name}`) });
  for (const on of ["Phones", "Laptops"]) {
    await expect(group(on).getByRole("heading", { name: on })).toBeVisible();
    await expect(group(on).locator('[data-slot="speed-screen"]').first()).toContainText(
      "All screens",
    );
  }
  await expect(row("Calendar")).toContainText("45 ms slower");
  // Red is never alone: the words say it too.
  await expect(row("Calendar")).toContainText("340 ms, over the limit");
  await expect(row("Tasks")).toContainText("15 ms faster");
  await expect(row("Tasks")).not.toContainText("over the limit");
  await expect(row("Calendar", "Laptops")).toContainText("10 ms slower");
  await expect(row("Calendar", "Laptops")).toContainText("190 ms");
  await expect(row("Tasks", "Laptops")).toContainText("147 ms");
  await expectNoHorizontalScroll(page);
  // Never how often, nor who.
  await expect(page.locator("main")).not.toContainText(/openings|2,000|phones reporting/);

  await row("Calendar").click();
  const panel = page.getByRole("dialog", { name: "Calendar, phones" });
  await expect(panel).toContainText("Since the release of");
  await expect(panel).toContainText("295 ms · now 45 ms slower");
  await expect(panel).toContainText("Limit300 ms");
  await expect(panel.getByRole("img", { name: /The last 14 days: 295 to 340 ms/ })).toBeVisible();
  // On a laptop the panel slides in from the right: measured once it stands.
  await animationsSettled(page);
  await expectNoHorizontalScroll(page);

  await page.goBack();
  await expect(panel).toBeHidden();
  await row("Calendar", "Laptops").click();
  const laptops = page.getByRole("dialog", { name: "Calendar, laptops" });
  await expect(laptops).toContainText("180 ms · now 10 ms slower");
  await animationsSettled(page);

  await expectBackStack(page, [
    { closes: laptops, url: /\/reports\/speed$/ },
    { url: /\/reports$/ },
    { url: /\/today$/ },
  ]);
});

test("a screen no release has 20 openings of: the last 7 days together, never faster or slower", async ({
  page,
}) => {
  await page.goto("/reports/speed");
  await hydrated(page);
  const row = page.locator('[data-slot="speed-screen"]').filter({ hasText: /^Job titles/ });
  // Beside screens with a release of their own the line says so, at every width.
  await expect(row.getByText("last 7 days").filter({ visible: true })).toBeVisible();
  await expect(row).toContainText("195 ms");
  await expect(row).not.toContainText(/faster|slower|as before/);
  await expectNoHorizontalScroll(page);

  await row.click();
  const panel = page.getByRole("dialog", { name: "Job titles, phones" });
  await expect(panel).toContainText("In the last 7 days195 ms");
  await expect(panel).toContainText("Limit300 ms");
  await expect(panel).not.toContainText(/release|compare|faster|slower/);
  await animationsSettled(page);
  await expectNoHorizontalScroll(page);
  await page.goBack();
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL(/\/reports\/speed$/);
});
