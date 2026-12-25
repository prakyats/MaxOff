import { expect, type Locator, type Page, type Route, test, type TestInfo } from "@playwright/test";

import { hideAndShow, hydrated, withoutLiveUpdates } from "../helpers";
import { outlines, watchOutlines } from "../outlines";
import { HOME, justLooking } from "./role";
import { otherErrors } from "./script-errors";

/**
 * Quick first moments (v4.32.0), walked as a person does on its branch preview, as the walk's role
 * (`WALK_ROLE`): a page's own outline is the first thing there, a ⋯ keeps an early tap, a Back finds the
 * list where it was left, and a page nothing has come of waits under the progress bar. It only reads and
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

test("one tab after the other: each tap is answered, never by a bare Loading", async ({
  page,
}, info) => {
  await page.addInitScript(watchOutlines);
  await start(page);
  for (const tab of TABS[ROLE]!) {
    await press(info, page.locator(`[data-nav="${tab}"]:visible`).first());
    await expect(page).toHaveURL(new RegExp(`/${tab}$`));
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  }
  expect(await outlines(page)).not.toContain("bare");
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

test.describe("on a very weak signal", () => {
  // The app's own store may answer for the network: then there is nothing to wait for.
  test.use({ serviceWorkers: "block" });

  test("nothing has come of a page: the one left stays at most a moment, under the progress bar", async ({
    page,
  }, info) => {
    const to = TABS[ROLE]![0]!;
    // An alert re-reads the page: until that is in, the app doesn't know the next page's shape.
    await withoutLiveUpdates(page);
    await start(page);
    // The page and its outline are held from here on. Its shape is let through: before the app knows that, it
    // stays where it is until the server answers, as it always did.
    const held: Route[] = [];
    await page.route(
      (url) => url.pathname === `/${to}`,
      async (route) => {
        if (route.request().headers()["next-router-segment-prefetch"] !== undefined)
          return route.continue();
        held.push(route);
      },
    );
    await page.goto(ROLE === "staff" ? "/me" : "/calendar");
    await hydrated(page);
    // Its outline is asked for once its shape is in.
    await expect.poll(() => held.length).toBeGreaterThan(0);
    await page.evaluate(() => {
      const at = window as unknown as { __late: number | null; __tapped: number };
      at.__late = null;
      addEventListener("click", () => (at.__tapped = performance.now()), {
        capture: true,
        once: true,
      });
      new MutationObserver(() => {
        if (at.__late === null && document.querySelector("main [data-late]"))
          at.__late = performance.now();
      }).observe(document, { childList: true, subtree: true });
    });
    await press(info, page.locator(`[data-nav="${to}"]:visible`).first());
    await expect(page.locator("html")).toHaveAttribute("data-nav-pending", /.*/);
    await expect(page.locator("main [data-late]")).toBeVisible();
    const waited = await page.evaluate(() => {
      const at = window as unknown as { __late: number; __tapped: number };
      return Math.round(at.__late - at.__tapped);
    });
    expect(waited).toBeLessThan(1_500);
    await page.unroute((url) => url.pathname === `/${to}`).catch(() => undefined);
    for (const route of held) await route.continue().catch(() => undefined);
    await expect(page).toHaveURL(new RegExp(`/${to}$`));
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    walked(info, `the page left stood ${waited} ms more`);
  });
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
