import { expect, type Locator, type Page, test } from "@playwright/test";

import { answerStartPrompt, asksForScreen, hydrated, pageHeader } from "../helpers";

/**
 * v7.1 "every tap and every Back answers at once", walked as a person does on its branch preview
 * (docs/handoff/v7.1-owner-walk-script.md), as the walk's role (`WALK_ROLE`), at the laptop width and
 * at 375 px. The app is really put away for half a minute; the signal is made slow, or taken away, for
 * the one request it then makes by itself. It makes and changes nothing.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const phone = (name: string) => name.startsWith("phone");
const HOME = ROLE === "staff" ? "/my-day" : "/today";

async function press(locator: Locator, project: string): Promise<void> {
  if (phone(project)) await locator.tap();
  else await locator.click();
}

/** The app put away and opened again half a minute later, in real time. */
async function putAwayAndBack(page: Page): Promise<void> {
  const show = (state: "hidden" | "visible") =>
    page.evaluate((visibility) => {
      Object.defineProperty(document, "visibilityState", {
        value: visibility,
        configurable: true,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    }, state);
  await show("hidden");
  await page.waitForTimeout(31_000);
  await show("visible");
}

/** What the app asks for by itself, for the screen at `path`, met by `how` until it is `back`. */
async function signal(page: Page, path: string, how: "slow" | "gone") {
  let asked = 0;
  let back = false;
  await page.route("**/*", async (route) => {
    if (back || !asksForScreen(route.request(), path)) return route.fallback();
    asked += 1;
    if (how === "gone") return route.abort("internetdisconnected");
    await new Promise((resolve) => setTimeout(resolve, 8_000));
    return route.fallback().catch(() => undefined);
  });
  return {
    asked: () => asked,
    back: () => {
      back = true;
    },
  };
}

/** The bar's or the sidebar's own link to a screen. */
const tab = (page: Page, project: string, href: string) =>
  page
    .locator(phone(project) ? '[data-slot="bottom-nav"]' : '[data-slot="sidebar"]')
    .locator(`a[href="${href}"]`)
    .first();

async function openHome(page: Page): Promise<void> {
  await page.goto(HOME);
  await answerStartPrompt(page);
  await hydrated(page);
  // A load in full would lose this mark: the app never loads itself again in this walk.
  await page.evaluate(() => {
    (window as unknown as { walkPage: boolean }).walkPage = true;
  });
}
const samePage = (page: Page) =>
  page.evaluate(() => (window as unknown as { walkPage?: boolean }).walkPage === true);

test("opened again on a slow signal: a tab opens at once, and Back goes at once", async ({
  page,
}, info) => {
  test.setTimeout(180_000);
  const project = info.project.name;
  await openHome(page);
  const home = await signal(page, HOME, "slow");
  await putAwayAndBack(page);
  await expect.poll(home.asked).toBeGreaterThan(0);
  await press(tab(page, project, "/tasks"), project);
  await expect(page).toHaveURL(/\/tasks$/, { timeout: 3_000 });
  await expect(pageHeader(page)).toContainText(/tasks/i, { timeout: 3_000 });
  home.back();

  const tasks = await signal(page, "/tasks", "slow");
  await putAwayAndBack(page);
  await expect.poll(tasks.asked).toBeGreaterThan(0);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`${HOME}$`), { timeout: 3_000 });
  tasks.back();
  await expect(page.locator('main [data-slot="loading-state"]')).toHaveCount(0);
  expect(await samePage(page), "never loaded again by itself").toBe(true);
});

test("opened again with no signal: the screen and what was typed stay, and it catches up by itself", async ({
  page,
}, info) => {
  test.setTimeout(180_000);
  const project = info.project.name;
  await openHome(page);
  const path = ROLE === "staff" ? "/tasks" : "/clients";
  if (phone(project) && ROLE !== "staff") {
    await press(page.locator('[data-slot="bottom-nav"] button').first(), project);
    await press(page.locator(`[data-slot="more-sheet"] a[href="${path}"]`), project);
  } else {
    await press(tab(page, project, path), project);
  }
  await expect(page).toHaveURL(new RegExp(`${path}$`));
  await expect(page.locator('main [data-slot="loading-state"]')).toHaveCount(0);
  const search = page.locator('[data-slot="data-search"] input').filter({ visible: true });
  const typed = (await search.count()) > 0;
  if (typed) await search.first().fill("a");

  const line = await signal(page, path, "gone");
  await putAwayAndBack(page);
  await expect.poll(line.asked).toBeGreaterThan(0);
  await page.waitForTimeout(2_000);
  expect(await samePage(page), "never loaded again by itself").toBe(true);
  await expect(page).toHaveURL(new RegExp(`${path}$`));
  if (typed) await expect(search.first()).toHaveValue("a");

  line.back();
  const caughtUp = page.waitForResponse(
    (response) => asksForScreen(response.request(), path) && response.ok(),
  );
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await caughtUp;
  if (typed) await expect(search.first()).toHaveValue("a");
  expect(await samePage(page)).toBe(true);
});

test("a filtered list, a client, Back: the list is there every time", async ({ page }, info) => {
  test.skip(ROLE === "staff", "Crew have no clients");
  const project = info.project.name;
  await openHome(page);
  if (phone(project)) {
    await press(page.locator('[data-slot="bottom-nav"] button').first(), project);
    await press(page.locator('[data-slot="more-sheet"] a[href="/clients"]'), project);
  } else {
    await press(tab(page, project, "/clients"), project);
  }
  await expect(page).toHaveURL(/\/clients$/);
  const filter = page.locator('[data-filter="state"]').filter({ visible: true });
  const none = page.locator('main [data-slot="empty-state"]').filter({ visible: true });
  await expect(filter.or(none).first()).toBeVisible();
  test.skip((await filter.count()) === 0, "no client here yet");
  await press(filter, project);
  await press(page.getByRole("option", { name: /^All/ }), project);
  await expect(page).toHaveURL(/state=all/);
  const first = page
    .locator('main a[href^="/clients/"]:not([href^="/clients/items"])')
    .filter({ visible: true })
    .first();
  for (let round = 0; round < 4; round++) {
    await expect(first).toBeVisible();
    await press(first, project);
    await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}/);
    await page.goBack();
    await expect(page).toHaveURL(/state=all/);
    // The list itself: the client's page, with links of its own, stands there until it is drawn.
    await expect(filter).toBeVisible();
    await expect(page.locator('main [data-slot="loading-state"]')).toHaveCount(0);
  }
  expect(await samePage(page)).toBe(true);
});

test("Approve tapped the moment its row appears, on a slow phone: its Undo comes, and takes it back", async ({
  page,
}, info) => {
  test.skip(ROLE !== "owner", "only the Owner approves these");
  const cpu = await page.context().newCDPSession(page);
  await cpu.send("Emulation.setCPUThrottlingRate", { rate: 6 });
  await page.goto("/approvals", { waitUntil: "commit" });
  const approve = page
    .locator('[data-slot="approval-row"] [data-hold-tap^="approve:"]')
    .filter({ visible: true })
    .first();
  const empty = page.locator('main [data-slot="empty-state"]').filter({ visible: true });
  await expect(approve.or(empty).first()).toBeVisible({ timeout: 30_000 });
  test.skip((await approve.count()) === 0, "nothing waits for the Owner here");
  const name = await approve.getAttribute("data-hold-tap");
  await press(approve, info.project.name);
  const row = page
    .locator('[data-slot="approval-row"]')
    .filter({ has: page.locator(`[data-hold-tap="${name}"]`) });
  await page.getByRole("button", { name: "Undo" }).click({ timeout: 10_000 });
  await expect(row).toHaveAttribute("data-state", "waiting");
});
