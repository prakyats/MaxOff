import { expect, type Page, test } from "@playwright/test";

import { addISTDays, formatIST, istDayStart, todayIST } from "../../src/core/time";
import { hydrated } from "../helpers";

/**
 * A closed month keeps every report (docs/handoff/month-close-saves-reports.md, the owner's walk),
 * on the branch preview as the walk's role, with the month before last as the closed one: last month
 * stays open, for the owner to close himself. The Owner's part gets it to "saved figures" through
 * the app's own screens first: it closes the month when it is open, and corrects it when it was
 * closed before this release ("live figures"). A close is for good on staging too, so a second run
 * finds it closed and goes on.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const today = todayIST();
const thisMonth = `${today.slice(0, 8)}01`;
const last = `${addISTDays(thisMonth, -1).slice(0, 8)}01`;
const closed = `${addISTDays(last, -1).slice(0, 8)}01`;
const slug = closed.slice(0, 7);
const nameOf = (month: string) => formatIST(istDayStart(month), "MMMM");
const name = nameOf(closed);
const REPORTS = [
  { title: "Month", path: `/reports/month?month=${slug}` },
  { title: "Tasks by person", path: `/reports/people?period=month&at=${closed}` },
  { title: "Client work", path: `/reports/client-work?period=month&at=${closed}` },
  { title: "Client work", path: `/reports/client-work?period=month&at=${closed}&view=admin` },
];
const line = (page: Page) => page.locator('[data-slot="closed-month-link"]');
const SAVED = /^(Closed|Corrected) \d{1,2} [A-Z][a-z]{2} · saved figures$/;

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await hydrated(page);
  await page.waitForLoadState("networkidle");
}

test.describe("the Owner", () => {
  test.skip(ROLE !== "owner", "the Owner's part");
  test.describe.configure({ mode: "serial" });

  test(`${name} is closed with every report saved`, async ({ page }) => {
    await open(page, `/reports/close/${slug}`);
    const screen = page.locator('[data-slot="month-close"]');
    await expect(
      screen,
      `${name} can be closed on staging: one of its months or projects needs an amount first`,
    ).toHaveAttribute("data-state", /^(open|closed)$/);
    if ((await screen.getAttribute("data-state")) === "open") {
      await page.locator('[data-slot="month-close-button"]').click();
      await page.locator('[data-slot="month-close-confirm"]').click();
      await expect(screen).toHaveAttribute("data-state", "closed");
    }
    const notSaved = page.locator('[data-slot="month-close-report"][data-report="not-saved"]');
    if ((await notSaved.count()) > 0) {
      await open(page, REPORTS[0]!.path);
      await expect(line(page)).toHaveText(/ · live figures$/);
      await line(page).click();
      await page.locator('[data-slot="month-correct-button"]').click();
      await page
        .getByRole("textbox", { name: "Why you're correcting it" })
        .fill("Keeping every report of this month.");
      await page.locator('[data-slot="month-correct-confirm"]').click();
      await expect(notSaved).toHaveCount(0);
    }
  });

  for (const { title, path } of REPORTS) {
    test(`${title} at ${path.split("?")[1]}: the line, Month close, and Back`, async ({
      page,
      isMobile,
    }) => {
      await open(page, path);
      await expect(line(page)).toHaveText(SAVED);
      const middle = (await line(page).locator("xpath=..").boundingBox())!;
      // On a phone the month's own name is the tap too.
      if (isMobile) await page.touchscreen.tap(middle.x + middle.width / 2, middle.y + 4);
      else await line(page).click();
      await expect(page).toHaveURL(new RegExp(`/reports/close/${slug}$`));
      await hydrated(page);
      await expect(page.locator('[data-slot="month-close-closed"]')).toBeVisible();
      const back = page.locator('[data-slot="page-back"]:visible');
      await expect(back).toHaveAccessibleName(isMobile ? `Back to ${title}` : title);
      await back.click();
      await expect(page).toHaveURL(new RegExp(`${path.replace("?", "\\?")}$`));
      await expect(line(page)).toHaveText(SAVED);
    });
  }

  test("last month's sheet says where later work stays, and Cancel leaves it open", async ({
    page,
  }) => {
    await open(page, `/reports/close/${last.slice(0, 7)}`);
    const button = page.locator('[data-slot="month-close-button"]');
    test.skip((await button.count()) === 0, "last month is closed already, or has no amount yet");
    await button.click();
    const lastDay = formatIST(istDayStart(addISTDays(thisMonth, -1)), "d MMM");
    await expect(page.locator('[data-slot="month-close-dialog-later"]')).toHaveText(
      `Work due after ${lastDay} stays in ${nameOf(thisMonth)}.`,
    );
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(page.locator('[data-slot="month-close-dialog"]')).toHaveCount(0);
    await expect(button).toBeVisible();
  });

  test("this month, a week and a custom range have no line", async ({ page }) => {
    for (const path of [
      "/reports/month",
      "/reports/people",
      "/reports/client-work",
      `/reports/people?period=week&at=${closed}`,
      `/reports/client-work?from=${closed}&to=${addISTDays(last, -1)}`,
    ]) {
      await open(page, path);
      await expect(page.locator('[data-slot="page-header"]:visible')).toBeVisible();
      await expect(line(page), path).toHaveCount(0);
    }
  });

  test("Revenue's row for the month says the closed month's own figure", async ({ page }) => {
    await open(page, `/reports/revenue?month=${slug}`);
    await expect(page.locator('[data-slot="revenue"]')).toHaveAttribute("data-closed", "");
    const row = page
      .locator('[data-slot="revenue-month-row"]')
      .filter({ hasText: formatIST(istDayStart(closed), "MMMM yyyy") });
    await expect(row.locator('[data-slot="revenue-month-state"]')).toHaveText(/^Closed .+ · v\d+$/);
    await expect(row).toContainText("₹");
  });
});

test.describe("an Admin and the Crew", () => {
  test.skip(ROLE === "owner", "for the others");

  test("are kept away from every report of the month, and told nothing", async ({ page }) => {
    for (const path of [...REPORTS.map((report) => report.path), `/reports/close/${slug}`]) {
      const answer = await page.request.get(path, { maxRedirects: 0 });
      expect(await answer.text(), path).not.toMatch(/saved figures|live figures|Closed \d/);
      await page.goto(path);
      await expect(page).toHaveURL(/\/forbidden/);
    }
  });
});
