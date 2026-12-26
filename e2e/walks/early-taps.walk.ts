import { expect, type Locator, test, type TestInfo } from "@playwright/test";

import { hydrated } from "../helpers";
import { HOME, justLooking } from "./role";
import { otherErrors } from "./script-errors";

/**
 * Early taps count (v4.33.0), walked on its branch preview as the walk's role (`WALK_ROLE`), on a laptop and
 * at 375 px, the device slowed six times so that a page stands there before it works. Only the Owner's step on
 * Approvals starts something, and takes it back. A click in the blink while a page changes can't be met by hand
 * here: `soft-motion-missed-click.spec.ts` holds it.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const press = (locator: Locator, project: string) =>
  project.startsWith("phone") ? locator.tap() : locator.click();
const walked = (info: TestInfo, what: string) =>
  process.stdout.write(`walk [${info.project.name}] ${what}\n`);

let errors: string[] = [];
test.beforeEach(({ page }) => {
  errors = otherErrors(page);
});
test.afterEach(() => {
  expect(errors, "no script on the page threw").toEqual([]);
});

test("two tabs tapped as soon as they are seen: the last one opens, and stays", async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  await page.goto(HOME);
  await hydrated(page);
  await justLooking(page);
  let path = "/leave";
  if (ROLE === "owner") {
    await page.goto("/people");
    await hydrated(page);
    // Tabs are an employee's who has joined: not the Owner's own, a freelancer's or somebody's only invited.
    const listed = page.locator('main a[href^="/people/"]:visible');
    await expect(listed.first(), "the list has come").toBeVisible();
    const people = await listed.evaluateAll((links) =>
      links.map((link) => link.getAttribute("href")!),
    );
    const tabbed = page.locator('[data-slot="person-tabs"] a:visible');
    for (path of people.slice(0, 12)) {
      await page.goto(path);
      await hydrated(page);
      await page.waitForLoadState("networkidle");
      if ((await tabbed.count()) > 0) break;
    }
    await expect(tabbed.first(), "one of the first twelve people has tabs").toBeVisible();
  }
  const cpu = await page.context().newCDPSession(page);
  await cpu.send("Emulation.setCPUThrottlingRate", { rate: 6 });
  await page.goto(path, { waitUntil: "commit" });
  const tabs = page.locator(
    '[data-slot="person-tabs"] a:visible, [data-slot="leave-tabs"] a:visible',
  );
  await expect(tabs.nth(1)).toBeVisible({ timeout: 30_000 });
  // The last tab, and then the one before it: on Leave that is the page one is on, which then stays.
  const first = tabs.last();
  const second = tabs.nth((await tabs.count()) - 2);
  const last = await second.getAttribute("href");
  const early = (await first.getAttribute("data-live")) === null;
  await press(first, info.project.name);
  await press(second, info.project.name);
  await expect(page).toHaveURL(new RegExp(`${last}$`), { timeout: 30_000 });
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveURL(new RegExp(`${last}$`));
  await expect(page.locator(`main a[href="${last}"][aria-current]:visible`)).toHaveCount(1);
  walked(info, `two tabs, ${early ? "before" : "after"} the page worked: the last one`);
});

test("Theme in Me, tapped as soon as it is seen: its menu opens, once", async ({ page }, info) => {
  await page.goto(HOME);
  await hydrated(page);
  await justLooking(page);
  const cpu = await page.context().newCDPSession(page);
  await cpu.send("Emulation.setCPUThrottlingRate", { rate: 6 });
  await page.goto("/me", { waitUntil: "commit" });
  const theme = page.locator('[data-hold-tap="theme-menu:me"]:visible');
  await expect(theme).toBeVisible({ timeout: 30_000 });
  const early = (await theme.getAttribute("data-live")) === null;
  await press(theme, info.project.name);
  await expect(page.locator('[role="menu"]:visible')).toHaveCount(1, { timeout: 30_000 });
  walked(info, `Theme, ${early ? "before" : "after"} the page worked: open`);
});

test("Calendar: one day tapped, and at once another: the second is chosen, and stays", async ({
  page,
}, info) => {
  test.skip(!info.project.name.startsWith("phone"), "the phone's Calendar");
  await page.goto(HOME);
  await hydrated(page);
  await justLooking(page);
  await page.goto("/calendar");
  await hydrated(page);
  const days = page.locator('[data-slot="calendar-day"]:visible');
  const detail = page.locator('[data-slot="calendar-detail"]:visible').first();
  await expect(detail).toBeVisible();
  // Two days of this month, neither of them the one that stands there (today, which has no date in the address).
  const standing = await detail.getAttribute("data-date");
  const month = standing!.slice(0, 7);
  const dates = await days.evaluateAll((boxes) =>
    boxes.map((box) => box.getAttribute("data-date")!),
  );
  const [first, second] = dates.filter((date) => date.startsWith(month) && date !== standing);
  const day = (date: string) =>
    page.locator(`[data-slot="calendar-day"][data-date="${date}"]:visible`);
  await press(day(first!), info.project.name);
  await press(day(second!), info.project.name);
  await expect(detail).toHaveAttribute("data-date", second!);
  await page.waitForLoadState("networkidle");
  await expect(detail).toHaveAttribute("data-date", second!);
  await expect(page).toHaveURL(new RegExp(`date=${second}$`));
  await page.reload();
  await hydrated(page);
  await expect(detail).toHaveAttribute("data-date", second!);
  walked(info, "Calendar, two days: the second stays, after a reload too");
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
  // When it was tapped, and when the row worked: a tap is kept for two seconds (`PRE_HYDRATION_WAIT_MS`).
  await page.evaluate((button) => {
    const seen = window as unknown as { tapped?: number; worked?: number };
    const look = () => {
      const row = document.querySelector(`[data-hold-tap="${button}"][data-live]`);
      if (row) seen.worked ??= performance.now();
      else requestAnimationFrame(look);
    };
    look();
    addEventListener("click", () => (seen.tapped ??= performance.now()), true);
  }, name);
  await press(approve, info.project.name);
  const waited = await page
    .waitForFunction(() => {
      const { tapped, worked } = window as unknown as { tapped?: number; worked?: number };
      return tapped !== undefined && worked !== undefined ? { ms: worked - tapped } : null;
    })
    .then(async (value) => (await value.jsonValue())!.ms);
  const row = page
    .locator('[data-slot="approval-row"]')
    .filter({ has: page.locator(`[data-hold-tap="${name}"]`) });
  const undo = page.getByRole("button", { name: "Undo" });
  info.annotations.push({ type: "tap to working row", description: `${Math.round(waited)} ms` });
  if (waited < 1_900) await undo.click({ timeout: 10_000 });
  else {
    // The tap is too old by then, and nothing may be approved by it; at the very edge either may be.
    await page.waitForTimeout(1_000);
    if (waited > 2_100) await expect(undo).toHaveCount(0);
    else if (await undo.isVisible()) await undo.click();
  }
  await expect(row).toHaveAttribute("data-state", "waiting");
});
