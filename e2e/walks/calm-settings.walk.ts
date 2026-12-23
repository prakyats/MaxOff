import { expect, type Locator, type Page, test } from "@playwright/test";

import { hydrated } from "../helpers";

import { HOME, justLooking } from "./role";

/**
 * The calm Settings (owner 23 Dec 2026), walked as the Owner, an Admin and the Crew (`WALK_ROLE`) at the laptop
 * width and at 375 px, step by step as the Owner's walk has it. The Crew have no Settings: that is their walk. **It changes nothing:** every form is closed
 * with Cancel or Back.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const OWNER = ROLE === "owner";
const CREW = ROLE === "staff";
const SECTIONS = OWNER
  ? [
      "Company",
      "Days off & holidays",
      "Thresholds",
      "Notifications",
      "Job titles",
      "Expenses",
      "Task types",
      "Custom fields",
      "Templates",
      "Google Drive",
    ]
  : ["Notifications", "Job titles", "Custom fields", "Templates"];

const list = (page: Page) => page.locator('[data-slot="settings-list"]');
const section = (page: Page, name: string): Locator =>
  list(page).getByRole("link", { name, exact: true });

async function open(page: Page, path: string) {
  await page.goto(path);
  await hydrated(page);
  // Each test is a browser of its own, so each may be asked "Started working?".
  await justLooking(page);
}

test("the Crew have no Settings, and their own pages say nothing of it", async ({ page }) => {
  test.skip(!CREW, "the Crew's walk");
  for (const path of ["/settings", "/settings/notifications", "/settings/task-types"]) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/forbidden(\?|$)/);
  }
  for (const path of [HOME, "/me"]) {
    await open(page, path);
    await expect(page.locator("main")).toBeVisible();
    await expect(page.locator('a[href^="/settings"]')).toHaveCount(0);
  }
});

test("each line says what is set now, and each name opens its page and comes back", async ({
  page,
}, info) => {
  test.skip(CREW, "the Owner's and an Admin's pages");
  await open(page, HOME);
  await open(page, "/settings");
  await expect(list(page).locator('[data-slot="settings-section"]')).toHaveCount(SECTIONS.length);
  await expect(list(page).locator('[data-slot="settings-value"]')).toHaveCount(SECTIONS.length);
  for (const text of await list(page).locator('[data-slot="settings-value"]').allInnerTexts()) {
    expect(text.trim(), "a line with words").not.toBe("");
  }
  await expect(page.locator('[data-slot="settings-lines-lost"]')).toHaveCount(0);
  const help = (await list(page).locator('[data-slot="settings-help"]').boundingBox())!;
  const last = (await section(page, SECTIONS.at(-1)!).boundingBox())!;
  if (info.project.name.startsWith("phone")) expect(help.y).toBeGreaterThan(last.y);
  for (const name of SECTIONS) {
    await section(page, name).click();
    await expect(page).not.toHaveURL(/\/settings$/);
    await hydrated(page);
    await page.goBack();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(section(page, name)).toBeVisible();
  }
});

for (const [path, slot] of [
  ["/settings/job-titles", "list-item"],
  ["/settings/custom-fields", "field-definition"],
  ["/settings/templates", "stage-preset"],
  ...(OWNER
    ? ([
        ["/settings/task-types", "task-type"],
        ["/settings/expenses", "list-item"],
      ] as const)
    : []),
] as const) {
  test(`${path}: a tap on a row opens its form; its other actions are all there`, async ({
    page,
  }, info) => {
    test.skip(CREW, "the Owner's and an Admin's pages");
    await open(page, path);
    const rows = page.locator(`[data-slot="${slot}"]:has([data-slot="row-open"])`);
    test.skip((await rows.count()) === 0, "no row here this role may change");
    const row = rows.first();
    const phone = info.project.name.startsWith("phone");
    if (phone) {
      await row.getByRole("button", { name: /^Actions for / }).click();
      const sheet = page.getByRole("dialog");
      await expect(sheet.getByRole("button", { name: /^(Edit|Rename)$/ })).toBeVisible();
      await expect(sheet.getByRole("button", { name: "Archive", exact: true })).toBeVisible();
      await expect(sheet.getByRole("button", { name: "Delete", exact: true })).toHaveCount(
        OWNER ? 1 : 0,
      );
      await page.goBack();
      await expect(sheet).toBeHidden();
    } else {
      const icons = row.locator('[data-slot="row-icons"]');
      await page.mouse.move(2, 2);
      await expect(icons).toHaveCSS("opacity", "0");
      await row.hover({ position: { x: 24, y: 12 } });
      await expect(icons).toHaveCSS("opacity", "1");
      await expect(icons.getByRole("button", { name: /^Archive / })).toBeVisible();
      await expect(icons.getByRole("button", { name: /^Delete / })).toHaveCount(OWNER ? 1 : 0);
    }
    await row.click({ position: { x: 24, y: 12 } });
    const form = page.getByRole("dialog");
    await expect(form).toBeVisible();
    await page.goBack();
    await expect(form).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
  });
}

test("Notifications: who can't be reached first; the others open in place", async ({ page }) => {
  test.skip(CREW, "the Owner's and an Admin's pages");
  await open(page, "/settings/notifications");
  await expect(page.getByRole("heading", { name: "Can’t be reached" })).toBeVisible();
  const fold = page.locator('[data-slot="fold-reachable"]');
  const held = page.locator('[data-slot="held-emails-row"]');
  if (!OWNER) {
    await expect(fold).toHaveCount(0);
    await expect(held).toHaveCount(0);
    return;
  }
  // Nobody is listed twice.
  const names = await page
    .locator('[data-slot="reachability-row"] span.truncate')
    .allTextContents();
  expect(new Set(names).size).toBe(names.length);
  if ((await fold.count()) > 0) {
    const entries = await page.evaluate(() => history.length);
    await fold.locator("summary").click();
    await expect(page.getByRole("list", { name: "Can be reached" })).toBeVisible();
    expect(await page.evaluate(() => history.length)).toBe(entries);
  }
  // Only on a day the limit held emails back.
  if ((await held.count()) > 0) {
    await expect(held.first()).toContainText(/emails? held back (today|yesterday)/);
    await held.first().click();
    await expect(page).toHaveURL(/\/settings\/thresholds$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/settings\/notifications$/);
  }
});

test("Holidays read in words; Today says nothing of emails held back", async ({ page }) => {
  test.skip(!OWNER, "the Owner's pages");
  await open(page, "/settings/days-off");
  for (const text of await page
    .locator('[data-slot="holiday-row"] p:nth-child(2)')
    .allTextContents()) {
    expect(text).toMatch(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2} [A-Z][a-z]{2,3}( · past)?$/);
  }
  await open(page, "/today");
  await expect(page.locator('[data-slot="owner-today"]')).toBeVisible();
  await expect(page.locator('[data-slot="owner-today"]')).not.toContainText(/held back/);
});
