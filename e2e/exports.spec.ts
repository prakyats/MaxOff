import { readFile } from "node:fs/promises";

import { expect, test } from "./fixtures";
import {
  animationsSettled,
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

test.describe("Exports (Owner)", () => {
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

    // A build alone records nothing (advisor review 3 Dec): no audit call until the text leaves.
    const records: string[] = [];
    page.on("request", (request) => {
      if (request.url().endsWith("/api/exports/everything/record")) records.push(request.url());
    });
    await card.locator('[data-slot="everything-build"]').click();
    await expect(card.locator('[data-slot="everything-size"]')).toHaveText(
      /^Ready: \d+ (KB|bytes) · as of \w{3} \d{1,2} \w{3}, \d{1,2}(?::\d{2})? (am|pm)$/,
    );
    await expect(card.locator('[data-slot="everything-copy"]')).toBeVisible();
    expect(records).toHaveLength(0);
    // 44 px targets on a phone (the mobile standard).
    if (info.project.name !== "desktop") {
      await animationsSettled(page);
      for (const slot of ["everything-copy", "everything-download"]) {
        expect(
          (await card.locator(`[data-slot="${slot}"]`).boundingBox())?.height ?? 0,
        ).toBeGreaterThanOrEqual(44);
      }
    }

    // Download: the file, and one audit row for it.
    const [download, recorded] = await Promise.all([
      page.waitForEvent("download"),
      page.waitForResponse((response) => response.url().endsWith("/api/exports/everything/record")),
      card.locator('[data-slot="everything-download"]').click(),
    ]);
    expect(recorded.status()).toBe(200);
    expect(recorded.request().postDataJSON()).toMatchObject({ mode: "full", action: "download" });
    await expect(card.locator('[data-slot="everything-last"]')).toHaveText(
      /^Last: \w{3} \d{1,2} \w{3}, \d{1,2}(?::\d{2})? (am|pm)$/,
    );
    expect(download.suggestedFilename()).toMatch(/^maxoff-\d{4}-\d{2}-\d{2}-\d{4}-IST\.md$/);
    const text = await readFile(await download.path(), "utf8");
    expect(text).toMatch(
      /^# MaxOff · everything as of \w{3} \d{1,2} \w{3} \d{4}, \d{1,2}:\d{2} (am|pm) IST/,
    );
    expect(text).toContain("Mode: Full");
    expect(text).toContain(
      "> You are my operations assistant. From this, tell me what to do tomorrow, what is pending and what is slipping.",
    );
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
    // The same reads as the screens: the same figures.
    expect(text).toContain(
      `- Stuck over 3 days: ${stuck} · Active clients with nothing planned: ${unplanned}`,
    );
    // Waiting for you = the Approvals badge (the phone's bar; none drawn means 0).
    if (info.project.name !== "desktop") {
      const bar = page.locator('[data-slot="bottom-nav"]');
      await expect(bar.locator('[data-slot="nav-count-settled"]')).toHaveCount(
        await bar.locator("[data-nav]").count(),
      );
      const badge = bar.locator('[data-nav="approvals"] [data-slot="nav-badge"]');
      const waiting = (await badge.count()) === 0 ? "0" : (await badge.innerText()).trim();
      expect(text).toContain(`## 2. Waiting for you (${waiting})`);
    }
    // The team's month = Month's rows: each person's days worked.
    await page.goto("/reports/month");
    await hydrated(page);
    const people = page.locator('[data-slot="team-month-row"]');
    await expect(people.first()).toBeVisible();
    for (const person of (await people.all()).slice(0, 5)) {
      const name = (await person.locator('[data-slot="team-month-name"]').innerText()).trim();
      const worked = (await person.locator('[data-slot="team-month-worked"]:visible').innerText())
        .trim()
        .split(" of ")[0];
      expect(text).toContain(`| ${name} | ${worked} |`);
    }
    // Revenue = the Revenue page's Potential and Achieved.
    await page.goto("/reports/revenue");
    await hydrated(page);
    const potential = (await page.locator('[data-slot="revenue-potential"]').innerText()).match(
      /Potential (₹[\d,.]+)/,
    )?.[1];
    const achieved = (await page.locator('[data-slot="revenue-achieved"]').innerText()).match(
      /₹[\d,.]+/,
    )?.[0];
    expect(text).toContain(`- Potential: ${potential}`);
    expect(text).toContain(`- Achieved: ${achieved}`);

    // The page now knows the last export, and Since my last export is offered.
    await page.goto("/reports/exports");
    await hydrated(page);
    await expect(page.locator('[data-slot="everything-last"]')).toHaveText(/^Last: /);
    await expect(page.locator('[data-choice="since_last"]')).toBeEnabled();
    await expectNoHorizontalScroll(page);
  });

  test("the toggle is a view control: it adds no history", async ({ page }) => {
    await page.goto("/reports/exports");
    await hydrated(page);
    const entries = await page.evaluate(() => history.length);
    await page.locator('[data-choice="full"]').click();
    await expect(
      page.locator('[data-slot="everything-includes"] > span:not([aria-hidden])'),
    ).toHaveText(/what changed in the last 7 days$/);
    expect(await page.evaluate(() => history.length)).toBe(entries);
  });

  test("installed: Reports → Exports, a toggle tap, one back returns to Reports", async ({
    page,
  }, info) => {
    test.skip(info.project.name === "desktop", "the installed app is a phone");
    await runInstalled(page);
    await page.goto("/reports");
    await hydrated(page);
    await page.locator('[data-slot="report-link"]', { hasText: "Exports" }).click();
    await expect(page).toHaveURL(/\/reports\/exports$/);
    await hydrated(page);
    await page.locator('[data-choice="full"]').click();
    await expectBackStack(page, [{ url: /\/reports$/ }]);
  });
});

for (const role of ["admin", "staff"] as const) {
  test.describe(`Exports refuse the ${role === "admin" ? "Admin" : "Crew"}`, () => {
    test.use({ storageState: storageStateFor(role) });

    test("the page is forbidden", async ({ page }) => {
      await page.goto("/reports/exports");
      await expect(page).toHaveURL(/\/forbidden/);
    });

    test("the build and the record are refused (403)", async ({ page }, info) => {
      const origin = new URL(info.project.use.baseURL ?? "http://localhost:3000").origin;
      const response = await page.request.post("/api/exports/everything", {
        data: { mode: "full" },
        headers: { origin },
      });
      expect(response.status()).toBe(403);
      const record = await page.request.post("/api/exports/everything/record", {
        data: { mode: "full", action: "copy", bytes: 1 },
        headers: { origin },
      });
      expect(record.status()).toBe(403);
    });
  });
}
