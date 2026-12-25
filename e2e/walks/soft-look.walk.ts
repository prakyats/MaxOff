import { expect, type Locator, type Page, test, type TestInfo } from "@playwright/test";

import {
  animationsSettled,
  calendarReady,
  expectNoHorizontalScroll,
  expectSettled,
  hydrated,
  pixels,
} from "../helpers";
import { justLooking } from "./role";
import { otherErrors } from "./script-errors";

/**
 * Soft, the laptop's look (owner, 22 and 24 Dec 2026; ADR-0021), walked as a person does on its branch
 * preview, as the walk's role (`WALK_ROLE`: `owner`, `admin` or `staff`). At the laptop width every page of
 * the role has the look, and what opens from it; at 375 px the same pages keep the phone's look, value for
 * value. It only reads and opens: nothing is saved, so no test data is needed, and what staging has not got
 * is said as "not met". It says what it met in kinds and counts only: CI's logs are public.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const phone = (info: TestInfo) => info.project.name.startsWith("phone");
const press = (info: TestInfo, target: Locator) => (phone(info) ? target.tap() : target.click());

const PAGES: Record<string, string[]> = {
  owner: [
    "/today",
    "/today/people",
    "/approvals",
    "/clients",
    "/clients/items",
    "/tasks",
    "/tasks/all",
    "/calendar",
    "/calendar?view=week",
    "/calendar?view=day",
    "/people",
    "/reports",
    "/reports/stages",
    "/reports/end-of-day",
    "/reports/revenue",
    "/settings",
    "/settings/task-types",
    "/notifications",
    "/me",
    "/me/guide",
  ],
  admin: [
    "/today",
    "/approvals",
    "/clients",
    "/clients/items",
    "/tasks",
    "/tasks/all",
    "/calendar",
    "/calendar?view=week",
    "/calendar?view=day",
    "/people",
    "/reports",
    "/leave",
    "/leave/attendance",
    "/leave/extra-work",
    "/notifications",
    "/me",
    "/me/guide",
  ],
  staff: [
    "/my-day",
    "/tasks",
    "/calendar",
    "/calendar?view=week",
    "/leave",
    "/leave/attendance",
    "/leave/extra-work",
    "/leave/expenses",
    "/notifications",
    "/me",
    "/me/guide",
  ],
};

function walked(info: TestInfo, what: string): void {
  info.annotations.push({ type: "walked", description: what });
  process.stdout.write(`walk [${info.project.name}] ${what}\n`);
}

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await hydrated(page);
  await expectSettled(page);
  await justLooking(page);
}

/** The look a page has: three of its values and whether the two lights are behind it. */
const lookOf = (page: Page) =>
  page.evaluate(() => {
    const read = getComputedStyle(document.documentElement);
    const value = (name: string) => read.getPropertyValue(name).trim();
    return {
      rem: ["--button-h", "--title-size", "--radius"].map((name) => parseFloat(value(name))),
      lights: value("--ground").includes("radial-gradient"),
    };
  });
const SOFT = { rem: [2.25, 1.875, 1.5], lights: true };
const PHONE = { rem: [2, 1.5, 0.625], lights: false };

// A page the browser throws away and draws again loses the tap in that moment.
let errors: string[] = [];
test.beforeEach(({ page }) => {
  errors = otherErrors(page);
});
test.afterEach(() => {
  expect(errors, "no script on the page threw").toEqual([]);
});

test("every page of the role: the laptop has Soft, the phone keeps its look, nothing runs past the side", async ({
  page,
}, info) => {
  test.setTimeout(300_000);
  const pages = PAGES[ROLE]!;
  for (const path of pages) {
    await open(page, path);
    expect(await lookOf(page), path).toEqual(phone(info) ? PHONE : SOFT);
    await expectNoHorizontalScroll(page);
    if (phone(info)) continue;
    // The title stands beside the bell, and never under it.
    const title = await page.getByRole("heading", { level: 1 }).first().boundingBox();
    const bell = await page.locator('[data-slot="top-bar-controls"]').boundingBox();
    if (title && bell) {
      const beside = title.y < bell.y + bell.height;
      if (beside) expect(title.x + title.width, `${path}: clear of the bell`).toBeLessThan(bell.x);
    }
  }
  walked(info, `${pages.length} pages, ${phone(info) ? "the phone's look" : "Soft"} on every one`);
});

test("the light stands still at five scroll places, and nothing that scrolls away can be pressed", async ({
  page,
}, info) => {
  test.skip(phone(info), "the laptop's");
  await open(page, "/me/guide");
  const { width, height } = page.viewportSize()!;
  const last = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  // The page's own ground, beside the menu, from the window's top to its foot.
  const edge = { x: 0, y: 0, width: 10, height };
  let first: Uint8Array | undefined;
  const places = [0, 24, height, Math.round(last / 2), last].filter((y) => y <= last);
  for (const y of places) {
    await page.evaluate(async (y) => {
      window.scrollTo(0, y);
      for (let frame = 0; frame < 3; frame += 1)
        await new Promise((next) => requestAnimationFrame(next));
    }, y);
    const now = await pixels(page, edge);
    first ??= now;
    const moved = now.reduce((most, part, i) => Math.max(most, Math.abs(part - first![i]!)), 0);
    expect(moved, `scrolled ${y}: the light moved by ${moved} of 255`).toBeLessThan(5);
    if (y < 48) continue;
    const under = await page.evaluate(
      (x) => !!document.elementFromPoint(x, 20)?.closest('[data-slot="top-bar"]'),
      Math.round(width / 2),
    );
    expect(under, `scrolled ${y}: what is hidden under the bell takes no press`).toBe(true);
  }
  walked(info, `the light, at ${places.length} scroll places`);
});

test("a row's details open in a panel as tall as what it holds; ✕ and Back close it and the page stays", async ({
  page,
}, info) => {
  const [path, row] =
    ROLE === "owner"
      ? ["/approvals", '[data-slot="approval-row-open"]']
      : ["/leave/attendance", '[data-slot="own-day"]'];
  await open(page, path!);
  const first = page.locator(row!).locator("visible=true").first();
  if ((await first.count()) === 0) {
    walked(info, "a panel: not met, no line to open");
    return;
  }
  const address = page.url();
  await press(info, first);
  const panel = page.locator('[data-slot="review-sheet"]');
  if (
    !(await panel.waitFor({ timeout: 5_000 }).then(
      () => true,
      () => false,
    ))
  ) {
    walked(info, "a panel: not met, this line opens a page");
    return;
  }
  await animationsSettled(page);
  const box = (await panel.boundingBox())!;
  const view = page.viewportSize()!;
  if (phone(info)) {
    expect(box.width, "a phone's sheet is as wide as the phone").toBe(view.width);
  } else {
    // 14 px off the edges, 432 px wide, never a full-height wall.
    expect(Math.round(view.width - box.x - box.width)).toBe(14);
    expect(Math.round(box.y)).toBe(14);
    expect(Math.round(box.width)).toBe(432);
    expect(box.height).toBeLessThanOrEqual(view.height - 28);
  }
  await page.goBack();
  await expect(panel).toHaveCount(0);
  await expect(page).toHaveURL(address);
  await press(info, first);
  await expect(panel).toBeVisible();
  await press(info, panel.getByRole("button", { name: "Close", exact: true }));
  await expect(panel).toHaveCount(0);
  await expect(page).toHaveURL(address);
  walked(info, `a panel, ${Math.round(box.height)} px tall, closed by Back and by ✕`);
});

test("a day opened from the calendar's month: no wider than 60 % of the screen, every word whole", async ({
  page,
}, info) => {
  test.skip(phone(info), "the laptop's window");
  await open(page, "/calendar?view=month");
  await calendarReady(page);
  const days = page.locator('[data-slot="calendar-day"]').locator("visible=true");
  const fullest = await days.evaluateAll((all) =>
    all.reduce(
      (most, day, at) => (day.textContent!.length > all[most]!.textContent!.length ? at : most),
      0,
    ),
  );
  const address = page.url();
  await days.nth(fullest).click();
  const window_ = page.locator('[data-calendar="day-sheet"]');
  await expect(window_).toBeVisible();
  await animationsSettled(page);
  const fit = await window_.evaluate((sheet) => ({
    width: sheet.getBoundingClientRect().width,
    // Words said to a screen reader only are 1 px wide on purpose.
    cut: [...sheet.querySelectorAll<HTMLElement>("span, p, dd, dt, li")].filter(
      (part) => part.clientWidth > 1 && part.scrollWidth > part.clientWidth + 1,
    ).length,
  }));
  expect(fit.width).toBeLessThanOrEqual(page.viewportSize()!.width * 0.6 + 1);
  expect(fit.cut, "no word is cut").toBe(0);
  await page.goBack();
  await expect(window_).toHaveCount(0);
  await expect(page).toHaveURL(address);
  walked(info, `the day's window, ${Math.round(fit.width)} px wide`);
});

test("a task: its page, and the large chat on a laptop", async ({ page }, info) => {
  await open(page, "/tasks");
  const task = page.locator('main a[href^="/tasks/"]').filter({ visible: true });
  const links = await task.evaluateAll((all) =>
    all
      .map((link) => link.getAttribute("href")!)
      .filter((href) => /^\/tasks\/[0-9a-f-]{36}/.test(href)),
  );
  if (links.length === 0) {
    walked(info, "a task: not met, the role has none open");
    return;
  }
  await open(page, links[0]!);
  await expect(
    page.getByRole("heading", { level: 1 }).locator("visible=true").first(),
  ).toBeVisible();
  await expectNoHorizontalScroll(page);
  const larger = page.locator('[data-slot="task-chat-enlarge"]').locator("visible=true").first();
  if (!phone(info) && (await larger.count()) > 0) {
    await larger.click();
    const chat = page.locator('[data-slot="task-chat-enlarged"]');
    await expect(chat).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(chat).toHaveCount(0);
    walked(info, "a task, and its large chat");
  } else walked(info, "a task");
});

test("the side menu closes and opens; light and dark both have the look", async ({
  page,
}, info) => {
  test.skip(phone(info), "the laptop's");
  await open(page, PAGES[ROLE]![0]!);
  const menu = page.locator('[data-slot="sidebar"]');
  const wide = (await menu.boundingBox())!.width;
  const toggle = menu.getByRole("button").first();
  await toggle.click();
  await expect.poll(async () => (await menu.boundingBox())!.width).toBeLessThan(wide - 60);
  await expectNoHorizontalScroll(page);
  await menu.getByRole("button").first().click();
  await expect.poll(async () => (await menu.boundingBox())!.width).toBe(wide);
  for (const scheme of ["light", "dark"] as const) {
    // As the person's own choice in the theme menu writes it.
    await page.evaluate((theme) => localStorage.setItem("theme", theme), scheme);
    await page.reload();
    await hydrated(page);
    await expect(page.locator("html")).toHaveClass(new RegExp(`(^|\\s)${scheme}(\\s|$)`));
    expect(await lookOf(page), scheme).toEqual(SOFT);
  }
  walked(info, "the small menu, light and dark");
});
