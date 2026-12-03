import { readFile } from "node:fs/promises";

import { expect, test } from "./fixtures";
import {
  expectBackStack,
  expectNoHorizontalScroll,
  expectSettled,
  hydrated,
  runInstalled,
  storageStateFor,
} from "./helpers";

/**
 * Master export (advisor-approved plan, 3 Dec 2026): "Everything, for your AI assistant" from
 * Reports → More reports. The Owner builds the text on a tap, then downloads it; its client-work
 * figures equal the landing's Work card (the same reads); the toggle is a view control; Admins and
 * Crew are refused.
 */

test.describe("Export for AI (Owner)", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("More reports opens it; Build, then Download gives the nine sections, matching the landing", async ({
    page,
  }, info) => {
    await page.goto("/reports");
    await hydrated(page);
    await expectSettled(page);
    const stuck =
      (await page.locator('[data-slot="work-stuck"]').innerText()).match(/^(\d+)/)?.[1] ?? "0";
    const unplannedText = await page.locator('[data-slot="work-unplanned"]').innerText();
    const unplanned = unplannedText.match(/^(\d+) clients?/)?.[1] ?? "0";

    const row = page.locator('[data-slot="report-link"]', {
      hasText: "Everything, for your AI assistant",
    });
    await expect(row).toHaveAttribute("href", "/reports/exports");
    expect((await row.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    await row.click();
    await expect(page).toHaveURL(/\/reports\/exports$/);
    await hydrated(page);

    const card = page.locator('[data-slot="everything-card"]');
    await expect(
      card.getByRole("heading", { name: "Everything, for your AI assistant" }),
    ).toBeVisible();
    await expect(card.locator('[data-slot="everything-mode"] [role="radio"]')).toHaveCount(2);
    await card.locator('[data-choice="full"]').click();
    await expect(card.locator('[data-choice="full"]')).toHaveAttribute("aria-checked", "true");

    await card.locator('[data-slot="everything-build"]').click();
    await expect(card.locator('[data-slot="everything-size"]')).toHaveText(
      /^Ready: \d+ (KB|bytes) · as of /,
    );
    await expect(card.locator('[data-slot="everything-copy"]')).toBeVisible();
    // 44 px targets on a phone (the mobile standard).
    if (info.project.name !== "desktop") {
      for (const slot of ["everything-copy", "everything-download"]) {
        expect(
          (await card.locator(`[data-slot="${slot}"]`).boundingBox())?.height ?? 0,
        ).toBeGreaterThanOrEqual(44);
      }
    }

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      card.locator('[data-slot="everything-download"]').click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^maxoff-everything-\d{4}-\d{2}-\d{2}\.md$/);
    const text = await readFile(await download.path(), "utf8");
    expect(text).toMatch(/^# MaxOff · everything as of /);
    expect(text).toContain("Mode: Full");
    for (const heading of [
      "## 1. Today so far",
      "## 2. Waiting for you (",
      "## 3. Tasks (",
      "## 4. Client work this month",
      "## 5. The team's month",
      "## 6. Expenses to pay",
      "## 7. Revenue this month",
      "## 8. Tomorrow (",
      "## 9. What changed in the last 7 days (",
    ]) {
      expect(text).toContain(heading);
    }
    // The same reads as the landing's Work card: the same figures.
    expect(text).toContain(
      `- Stuck over 3 days: ${stuck} · Active clients with nothing planned: ${unplanned}`,
    );
    // The Owner's money section is there, in rupees.
    expect(text).toMatch(/- Potential: ₹/);

    // The page now knows the last export, and Since my last export is offered.
    await page.reload();
    await hydrated(page);
    await expect(page.locator('[data-slot="everything-last"]')).toHaveText(/^Last export /);
    await expect(page.locator('[data-choice="since_last"]')).toBeEnabled();
    await expectNoHorizontalScroll(page);
  });

  test("the toggle is a view control: it adds no history", async ({ page }) => {
    await page.goto("/reports/exports");
    await hydrated(page);
    const entries = await page.evaluate(() => history.length);
    await page.locator('[data-choice="full"]').click();
    await expect(page.locator('[data-slot="everything-mode-words"]')).toHaveText(/last 7 days/);
    expect(await page.evaluate(() => history.length)).toBe(entries);
  });

  test("installed: Reports → Export for AI, a toggle tap, one back returns to Reports", async ({
    page,
  }, info) => {
    test.skip(info.project.name === "desktop", "the installed app is a phone");
    await runInstalled(page);
    await page.goto("/reports");
    await hydrated(page);
    await page
      .locator('[data-slot="report-link"]', { hasText: "Everything, for your AI assistant" })
      .click();
    await expect(page).toHaveURL(/\/reports\/exports$/);
    await hydrated(page);
    await page.locator('[data-choice="full"]').click();
    await expectBackStack(page, [{ url: /\/reports$/ }]);
  });
});

for (const role of ["admin", "staff"] as const) {
  test.describe(`Export for AI refuses the ${role === "admin" ? "Admin" : "Crew"}`, () => {
    test.use({ storageState: storageStateFor(role) });

    test("the build is refused (403)", async ({ page }, info) => {
      const origin = new URL(info.project.use.baseURL ?? "http://localhost:3000").origin;
      const response = await page.request.post("/api/exports/everything", {
        data: { mode: "full" },
        headers: { origin },
      });
      const status = response.status();
      expect(status).toBe(403);
    });
  });
}
