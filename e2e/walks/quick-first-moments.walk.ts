import { expect, type Locator, type Page, test, type TestInfo } from "@playwright/test";

import { hideAndShow, hydrated } from "../helpers";
import { outlines, watchOutlines } from "../outlines";
import { HOME, justLooking } from "./role";
import { otherErrors } from "./script-errors";

/**
 * Quick first moments (v4.32.0), walked as a person does on its branch preview, as the walk's role
 * (`WALK_ROLE`): opened, a page's own outline is the first thing there, the tapped line is marked, a ⋯ keeps an
 * early tap and a Back finds the list where it was left. It only reads and
 * opens: nothing is saved. What staging has not got is said as "not met"; the log says kinds and counts only.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const phone = (info: TestInfo) => info.project.name.startsWith("phone");
const press = (info: TestInfo, target: Locator) => (phone(info) ? target.tap() : target.click());

const PAGES: Record<string, readonly string[]> = {
  owner: [
    "/today",
    "/tasks",
    "/clients",
    "/people",
    "/calendar",
    "/approvals",
    "/reports",
    "/reports/month",
    "/settings",
    "/settings/company",
    "/today/people",
    "/notifications",
    "/me",
    "/me/guide",
  ],
  admin: [
    "/today",
    "/tasks",
    "/clients",
    "/people",
    "/leave",
    "/approvals",
    "/reports",
    "/me",
    "/me/guide",
  ],
  staff: [
    "/my-day",
    "/tasks",
    "/calendar",
    "/leave",
    "/leave/expenses",
    "/notifications",
    "/me",
    "/me/guide",
  ],
};
const TABS: Record<string, readonly string[]> = {
  owner: ["tasks", "approvals", "today"],
  admin: ["tasks", "approvals", "today"],
  staff: ["tasks", "calendar", "my-day"],
};

const walked = (info: TestInfo, what: string) =>
  process.stdout.write(`walk [${info.project.name}] ${what}\n`);

/** The day's question is answered once, before what the test looks at. */
async function start(page: Page): Promise<void> {
  await page.goto(HOME);
  await hydrated(page);
  await justLooking(page);
}

let errors: string[] = [];
test.beforeEach(({ page }) => {
  errors = otherErrors(page);
});
test.afterEach(() => {
  expect(errors, "no script on the page threw").toEqual([]);
});

test("each page opened cold: never a bare Loading", async ({ page }, info) => {
  test.setTimeout(240_000);
  await start(page);
  await page.addInitScript(watchOutlines);
  let seen = 0;
  for (const path of PAGES[ROLE]!) {
    await page.goto(path);
    await hydrated(page);
    const shown = await outlines(page);
    expect(shown, path).not.toContain("bare");
    if (shown.length > 0) seen += 1;
    await expect(page.getByRole("heading", { level: 1 }).first(), path).toBeVisible();
    await expect(page.locator('[data-slot="error-state"]'), path).toHaveCount(0);
  }
  walked(info, `${PAGES[ROLE]!.length} pages, an outline met on ${seen}, bare on none`);
});

// Tapped from inside, a page of which nothing was fetched ahead shows the empty "Loading" first, as before.
test("one tab after the other: each is marked at the tap, and comes", async ({ page }, info) => {
  await start(page);
  for (const tab of TABS[ROLE]!) {
    const line = `[data-nav="${tab}"]:visible`;
    await press(info, page.locator(line).first());
    // The mark of the tap, or the page's own once it is there.
    await expect(
      page.locator(`${line}:is([data-nav-target], [aria-current="page"])`).first(),
    ).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/${tab}$`));
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  }
});

test("a ⋯ tapped as soon as it is seen opens", async ({ page }, info) => {
  test.skip(ROLE !== "owner", "the Owner's list");
  await start(page);
  await page.goto("/people", { waitUntil: "commit" });
  const more = page
    .locator(
      'main [data-hold-tap^="card-more:"]:visible, main [data-hold-tap][aria-haspopup="menu"]:visible',
    )
    .first();
  await press(info, more);
  await expect(page.locator('[role="menu"], [role="dialog"]').first()).toBeVisible();
});

test("Back at once after the app was put away: the list is where it was left", async ({
  page,
}, info) => {
  test.skip(ROLE === "staff", "the Crew has no People");
  await page.clock.install();
  await start(page);
  await page.goto("/people");
  await hydrated(page);
  // Staging's list may fit the window: its rows are made tall.
  await page.addStyleTag({ content: 'main a[href^="/people/"] { min-height: 24rem }' });
  const rows = page.locator('main a[href^="/people/"]:visible');
  const row = rows.nth(Math.min(7, (await rows.count()) - 1));
  await row.scrollIntoViewIfNeeded();
  const place = () => page.evaluate(() => Math.round(window.scrollY));
  const y = await place();
  if (y < 300) return walked(info, "not met: too few people to scroll");
  await press(info, row);
  await expect(page).toHaveURL(/\/people\/[0-9a-f-]+/);
  await expect(page.locator('main [data-slot="editable-record"]').first()).toBeVisible();
  await page.clock.fastForward(31_000);
  await hideAndShow(page);
  await page.goBack();
  await expect(page).toHaveURL(/\/people$/);
  await expect(rows.first()).toBeAttached();
  await expect.poll(async () => Math.abs((await place()) - y)).toBeLessThanOrEqual(2);
  walked(info, "the list came back to its place");
});

test("what isn't theirs says so", async ({ page }, info) => {
  test.skip(ROLE === "owner", "everything is the Owner's");
  await start(page);
  const paths = ROLE === "staff" ? ["/clients", "/people", "/reports"] : ["/reports/revenue"];
  if (ROLE === "admin") {
    await page.goto("/people");
    await hydrated(page);
    const href = await page
      .locator('main a[href^="/people/"]:visible')
      .first()
      .getAttribute("href");
    if (href) paths.push(`${href}/leave`);
  }
  for (const path of paths) {
    await page.goto(path);
    await expect(page.getByText("No access").first(), path).toBeVisible();
  }
  walked(info, `${paths.length} pages say No access`);
});
