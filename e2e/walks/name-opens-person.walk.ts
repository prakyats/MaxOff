import { expect, type Locator, type Page, test, type TestInfo } from "@playwright/test";

import { hydrated } from "../helpers";
import { HOME, justLooking } from "./role";
import { otherErrors } from "./script-errors";

/**
 * A name at a window's head opens the person, walked on its branch preview as the Owner, on a laptop
 * and at 375 px. It only looks: nothing is approved, rejected or changed. A kind with nothing waiting
 * is said and passed over (`name-opens-person.spec.ts` has all four).
 */
const press = (locator: Locator, info: TestInfo) =>
  info.project.name.startsWith("phone") ? locator.tap() : locator.click();
const walked = (info: TestInfo, what: string) =>
  process.stdout.write(`walk [${info.project.name}] ${what}\n`);

test.skip((process.env.WALK_ROLE ?? "owner") !== "owner", "the Owner's windows");

let errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors = otherErrors(page);
  await page.goto(HOME);
  await hydrated(page);
  await justLooking(page);
});
test.afterEach(() => {
  expect(errors, "no script on the page threw").toEqual([]);
});

/** Opens the first such line's window, taps the name, and comes back. */
async function through(page: Page, info: TestInfo, from: string, line: Locator, what: string) {
  await press(line.locator('[data-slot="approval-row-open"]'), info);
  const sheet = page.locator('[data-slot="review-sheet"]');
  const name = sheet.locator('[data-slot="window-person"]');
  await expect(name).toBeVisible();
  const to = await name.getAttribute("href");
  await press(name, info);
  await expect(page).toHaveURL(new RegExp(`${to}$`));
  await expect(page.locator('[data-slot="person-tabs"] a:visible').first()).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`${from}$`));
  await expect(page.locator('[data-slot="approval-row"]').first()).toBeVisible();
  await expect(sheet).toHaveCount(0);
  walked(info, `${what}: the name opened the person, and Back came to ${from} with no window`);
}

for (const [group, what] of [
  ["attendance", "a waiting day"],
  ["leave", "a request for leave"],
  ["extra-work", "extra work"],
  ["expenses", "a claim"],
] as const)
  test(`Approvals, ${what}`, async ({ page }, info) => {
    await page.goto("/approvals");
    await hydrated(page);
    await page.waitForLoadState("networkidle");
    const line = page
      .locator(`[data-slot="approval-group"][data-group="${group}"] [data-slot="approval-row"]`)
      .filter({ visible: true })
      .first();
    test.skip((await line.count()) === 0, `${what}: nothing waits here`);
    await through(page, info, "/approvals", line, what);
  });

test("Today", async ({ page }, info) => {
  await page.goto("/today");
  await hydrated(page);
  await page.waitForLoadState("networkidle");
  // A task's line has no person's window, a request to leave early none at all.
  const line = page
    .locator(
      '[data-slot="today-approval-rows"] [data-slot="approval-row"]:is([data-group="attendance"], [data-group="leave"], [data-group="extra-work"], [data-group="expenses"])',
    )
    .filter({ visible: true })
    .first();
  test.skip((await line.count()) === 0, "nobody waits on Today here");
  await through(page, info, "/today", line, "Today");
});
