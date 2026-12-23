import { expect, type Page, test } from "@playwright/test";

import { addISTDays, formatIST, istDayStart, todayIST } from "../../src/core/time";
import { expectNoHorizontalScroll, hydrated } from "../helpers";
import { justLooking } from "./role";

/**
 * A closed month keeps every report (docs/handoff/month-close-saves-reports.md, the owner's walk),
 * on the branch preview as the walk's role, with last month as the closed one. The Owner's part gets
 * it to "saved figures" through the app's own screens first: it closes the month when it is open, and
 * corrects it when it was closed before this release ("live figures"). A close is for good on staging
 * too, so a second run finds it closed and goes on. The month `month-close-items` made for the Owner
 * to close, two months before it, is only looked at. Then what ships beside it
 * (docs/handoff/today-client-counts.md): an Admin's My clients on Today, and the Crew's Extra work on
 * a phone.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const today = todayIST();
const thisMonth = `${today.slice(0, 8)}01`;
const monthBefore = (month: string) => `${addISTDays(month, -1).slice(0, 8)}01`;
const closed = monthBefore(thisMonth);
const slug = closed.slice(0, 7);
const toClose = monthBefore(monthBefore(closed));
const nameOf = (month: string) => formatIST(istDayStart(month), "MMMM");
const name = nameOf(closed);
/** The words a report's header has only while its figures are live; Tasks by person has none. */
const LIVE = { Month: "IST month, live:", "Client work": "on hold now." } as const;
const reportsOf = (month: string) => [
  { title: "Month", path: `/reports/month?month=${month.slice(0, 7)}`, live: LIVE.Month },
  { title: "Tasks by person", path: `/reports/people?period=month&at=${month}`, live: null },
  {
    title: "Client work",
    path: `/reports/client-work?period=month&at=${month}`,
    live: LIVE["Client work"],
  },
  {
    title: "Client work",
    path: `/reports/client-work?period=month&at=${month}&view=admin`,
    live: LIVE["Client work"],
  },
];
const REPORTS = reportsOf(closed);
const line = (page: Page) => page.locator('[data-slot="closed-month-link"]');
const header = (page: Page) => page.locator('[data-slot="page-header"]');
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

  for (const { title, path, live } of REPORTS) {
    test(`${title} at ${path.split("?")[1]}: the line, Month close, and Back`, async ({
      page,
      isMobile,
    }) => {
      await open(page, path);
      await expect(line(page)).toHaveText(SAVED);
      if (live) await expect(header(page)).not.toContainText(live);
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

  const toCloseScreen = `/reports/close/${toClose.slice(0, 7)}`;
  const closeButton = (page: Page) => page.locator('[data-slot="month-close-button"]');

  test(`${nameOf(toClose)}, still to close: live pages and no line`, async ({ page }, info) => {
    await open(page, toCloseScreen);
    test.skip((await closeButton(page).count()) === 0, "closed already, or without an amount");
    for (const [index, { path, live }] of reportsOf(toClose).entries()) {
      await open(page, path);
      await expect(page.locator('[data-slot="page-header"]:visible')).toBeVisible();
      await expect(line(page), path).toHaveCount(0);
      if (live) await expect(header(page)).toContainText(live);
      await page.screenshot({ path: info.outputPath(`page-${index + 1}.png`), fullPage: true });
    }
  });

  test(`${nameOf(toClose)}'s sheet says where later work stays, and Cancel leaves it open`, async ({
    page,
  }, info) => {
    await open(page, toCloseScreen);
    test.skip((await closeButton(page).count()) === 0, "closed already, or without an amount");
    await closeButton(page).click();
    const lastDay = formatIST(istDayStart(addISTDays(monthBefore(closed), -1)), "d MMM");
    await expect(page.locator('[data-slot="month-close-dialog-later"]')).toHaveText(
      `Work due after ${lastDay} stays in its own month.`,
    );
    await page.screenshot({ path: info.outputPath("sheet.png") });
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(page.locator('[data-slot="month-close-dialog"]')).toHaveCount(0);
    await expect(closeButton(page)).toBeVisible();
  });

  test("this month, a week and a custom range have no line", async ({ page }) => {
    for (const path of [
      "/reports/month",
      "/reports/people",
      "/reports/client-work",
      `/reports/people?period=week&at=${closed}`,
      `/reports/client-work?from=${closed}&to=${addISTDays(thisMonth, -1)}`,
    ]) {
      await open(page, path);
      await expect(page.locator('[data-slot="page-header"]:visible')).toBeVisible();
      await expect(line(page), path).toHaveCount(0);
      if (path.startsWith("/reports/month")) await expect(header(page)).toContainText(LIVE.Month);
      if (path.startsWith("/reports/client-work"))
        await expect(header(page)).toContainText(LIVE["Client work"]);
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

test.describe("an Admin's Today", () => {
  test.skip(ROLE !== "admin", "the Admin's part");

  test("My clients: what is overdue, the open tasks and the deliverables done; a tap, and Back", async ({
    page,
  }) => {
    await open(page, "/today");
    await justLooking(page);
    const rows = page.locator('[data-slot="today-client-row"]:visible');
    await expect(rows.first(), "the test Admin runs a client on staging").toBeVisible();
    for (const row of await rows.all())
      await expect(row.locator('[data-slot="today-client-counts"]')).toHaveText(
        /^(\d+ overdue\s·\s)?\d+ open tasks?(\s·\sDeliverables \d+\/\d+ done)?$/,
      );
    await expect(
      rows.filter({ hasText: /Deliverables \d+\/\d+ done/ }).first(),
      "one of those clients has deliverables now",
    ).toBeVisible();
    await expectNoHorizontalScroll(page);
    const first = rows.first().getByRole("link");
    const href = await first.getAttribute("href");
    await first.click();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await hydrated(page);
    await page.goBack();
    await expect(page).toHaveURL(/\/today$/);
    await expect(rows.first()).toBeVisible();
  });
});

test.describe("the Crew's Extra work", () => {
  test.skip(ROLE !== "staff", "the Crew's part");

  test("Me, Claims, Extra work: the longest answer wraps, the page and Add note fit", async ({
    page,
  }) => {
    await open(page, "/me");
    await justLooking(page);
    await page
      .getByRole("main")
      .getByRole("link", { name: /^Claims/ })
      .click();
    await expect(page).toHaveURL(/\/leave\/extra-work$/);
    await hydrated(page);
    const answer = page
      .getByRole("main")
      .getByText(/^1 comp leave granted · .+ · Counted as a day worked$/)
      .first();
    await expect(answer, "`month-close-items` ran as `staff`, then as `owner`").toBeVisible();
    await expectNoHorizontalScroll(page);
    await page.getByRole("button", { name: "Add note" }).click();
    await expect(page.locator('[data-slot="extra-work-note-dialog"]')).toBeVisible();
    await expectNoHorizontalScroll(page);
  });
});
