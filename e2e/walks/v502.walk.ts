import { expect, type Locator, type Page, test, type TestInfo } from "@playwright/test";

import { todayIST } from "../../src/core/time";
import { animationsSettled, hydrated, scrollByHand, taskView } from "../helpers";
import { asMember } from "./as-member";
import { HOME, justLooking } from "./role";

/**
 * v5.0.2, walked on the branch preview at the laptop width and at 375 px, as `owner`, `admin` and `staff` (one run a
 * role: WALK_ROLE). A day, a filter or Details chosen by hand, the page read again under it, then its plain link: there,
 * never the grey outline. It writes nothing: the read is a return to MaxOff after half a minute, the same read a live
 * update brings, and every form is left with Back. What the test data cannot show is said, "NOT WALKED".
 *
 * 1. Another day chosen, Calendar in the bar: today; the same after a return, and from Tasks.
 * 2. (Phone) A day opened in the full month and closed, Calendar in the bar: today; with a filter on as well.
 * 3. During a return: today chosen, New task (Crew: Suggest a task) opened, Back: today stays.
 * 4. Three days in quick succession, then during a return: the last one stays, and so does the page's place.
 * 5. All tasks with a filter, a return, by way of Tasks: there. A row far down, Back: the same place, the filter on.
 * 6. (Phone) A task's Details, a return, by way of All tasks: the task is there.
 * 7. (Owner) A day of attendance from a person's month, a return, the same day again: there.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const isPhone = (info: TestInfo) => info.project.name.startsWith("phone");
const walked = (info: TestInfo, what: string) =>
  process.stdout.write(`walk [${info.project.name}] ${ROLE}: ${what}\n`);

const today = todayIST();
/** Days of this month, none of them today. */
const first = Number(today.slice(8)) > 14 ? 5 : 19;
const day = (step: number) => `${today.slice(0, 8)}${String(first + step).padStart(2, "0")}`;

const link = (page: Page, href: string) =>
  page.locator(`a[href="${href}"]`).filter({ visible: true }).first();
const outline = (page: Page) => page.locator('[data-slot="skeleton"]').filter({ visible: true });
const shown = (page: Page) => page.locator('[data-slot="calendar-detail"]:visible').first();
const ring = (page: Page) => page.locator('[data-slot="calendar-day"][data-selected]:visible');
const press = (info: TestInfo, target: Locator) => (isPhone(info) ? target.tap() : target.click());

/** The page's reads from now on, each slower by what is asked: one route, set before the page is opened. */
async function begin(page: Page) {
  let slower = 0;
  let out = 0;
  let sent = 0;
  await page.route("**/*", async (route) => {
    const headers = route.request().headers();
    if (headers["rsc"] === "1" && !headers["next-router-prefetch"]) {
      sent += 1;
      out += 1;
      if (slower) await new Promise((resolve) => setTimeout(resolve, slower));
      out -= 1;
    }
    await route.fallback();
  });
  await page.clock.install();
  await page.goto(HOME);
  await hydrated(page);
  await justLooking(page);
  return {
    slow: (ms: number) => (slower = ms),
    /** Back in MaxOff after more than half a minute: the page's read has gone out. */
    comeBack: async () => {
      const before = sent;
      await page.clock.fastForward(31_000);
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await expect
        .poll(() => sent, { message: "the return reads the page" })
        .toBeGreaterThan(before);
    },
    /** Nothing asked and nothing on its way for a second. */
    still: async () => {
      let last = -1;
      await expect
        .poll(
          () => {
            const same = last === sent && out === 0;
            last = sent;
            return same;
          },
          { intervals: [1_000], timeout: 20_000 },
        )
        .toBe(true);
      await expect(outline(page)).toHaveCount(0);
    },
  };
}
/** A tab, tapped: its page stands, without its outline. */
async function tab(page: Page, info: TestInfo, href: string): Promise<void> {
  // The bar's or the sidebar's own: a page's back control has the same address and goes where one came from.
  const nav = page.locator(`a[data-nav][href="${href}"]`).filter({ visible: true });
  await press(info, (await nav.count()) > 0 ? nav.first() : link(page, href));
  await expect(page).toHaveURL(new RegExp(`${href}$`));
  await expect(page.locator("html[data-nav-pending]")).toHaveCount(0);
  await expect(outline(page)).toHaveCount(0);
}
/** Calendar on the day of the phone's month, or on the laptop's Day. */
async function calendar(page: Page, info: TestInfo): Promise<void> {
  await tab(page, info, "/calendar");
  if (isPhone(info)) return;
  await page.keyboard.press("d");
  await expect(page).toHaveURL(/view=day/);
  await expect(shown(page)).toHaveAttribute("data-date", today);
}
const box = (page: Page, date: string) =>
  page.locator(`[data-slot="calendar-day"][data-date="${date}"]:visible`);
/** The full month, the week, the month: a tap on the handle each. */
async function sized(page: Page, size: "1" | "2" | "3"): Promise<void> {
  for (let taps = 0; taps < 3; taps += 1) {
    if ((await page.locator('[data-slot="calendar-phone"]').getAttribute("data-size")) === size)
      break;
    await page.locator('button[data-slot="calendar-handle"]').tap();
    await animationsSettled(page);
    await page.waitForTimeout(300);
  }
  await expect(page.locator('[data-slot="calendar-phone"]')).toHaveAttribute("data-size", size);
}

test("1: another day, then Calendar in the bar: today", async ({ page }, info) => {
  test.setTimeout(120_000);
  const app = await begin(page);
  await calendar(page, info);
  for (const how of ["nothing in between", "a return", "a return, then by way of Tasks"]) {
    let other = day(0);
    if (isPhone(info)) {
      await box(page, other).tap();
    } else {
      await page.keyboard.press("ArrowLeft");
      other = await notToday(page);
    }
    await expect(shown(page)).toHaveAttribute("data-date", other);
    await expect(page).toHaveURL(new RegExp(`date=${other}$`));
    if (how !== "nothing in between") {
      await app.comeBack();
      await app.still();
      await expect(shown(page)).toHaveAttribute("data-date", other);
    }
    if (how.includes("Tasks")) await tab(page, info, "/tasks");
    await calendar(page, info);
    await expect(shown(page)).toHaveAttribute("data-date", today);
    walked(info, `1. ${how}: today`);
  }
});
/** The day on the laptop once it is another than today. */
async function notToday(page: Page): Promise<string> {
  await expect(shown(page)).not.toHaveAttribute("data-date", today);
  return (await shown(page).getAttribute("data-date"))!;
}

test("2: a day opened in the full month, then Calendar in the bar: today", async ({
  page,
}, info) => {
  test.skip(!isPhone(info), "a phone's full month");
  await begin(page);
  await calendar(page, info);
  for (const filter of [false, true]) {
    if (filter) {
      await page.locator('[data-slot="calendar-filters-button"]:visible').tap();
      const sheet = page.locator('[data-calendar="filters-sheet"]');
      await sheet.locator('[data-field="calendar-filter-type"]').tap();
      const type = page.getByRole("option").nth(1);
      await expect(type).toBeVisible();
      await type.tap();
      await expect(page).toHaveURL(/type=/);
      // As a finger: not in the very moment the list closes.
      await page.waitForTimeout(400);
      await sheet.locator('[data-slot="calendar-filters-done"]').tap();
      await expect(sheet).toHaveCount(0);
      await expect(page).toHaveURL(/type=/);
    }
    await sized(page, "3");
    await box(page, day(1)).tap();
    const sheet = page.locator('[data-slot="calendar-day-body"]:visible').first();
    await expect(sheet).toBeVisible();
    await page.goBack();
    await expect(sheet).toBeHidden();
    await expect(ring(page)).toHaveAttribute("data-date", day(1));
    await page.waitForTimeout(400);
    await tab(page, info, "/calendar");
    await expect(ring(page)).toHaveAttribute("data-date", today);
    await sized(page, "1");
    await expect(shown(page)).toHaveAttribute("data-date", today);
    walked(info, `2. the full month, ${filter ? "a filter on" : "no filter"}: today`);
  }
});

test("3: during a return, today chosen and a form opened, Back: today stays", async ({
  page,
}, info) => {
  const app = await begin(page);
  await calendar(page, info);
  if (isPhone(info)) await box(page, day(0)).tap();
  else await page.keyboard.press("ArrowLeft");
  await notToday(page);
  await app.still();
  app.slow(1_500);
  await app.comeBack();
  if (isPhone(info)) await box(page, today).tap();
  else await page.keyboard.press("ArrowRight");
  await expect(shown(page)).toHaveAttribute("data-date", today);
  await press(
    info,
    page
      .locator(`[data-slot="${ROLE === "staff" ? "suggest-task" : "new-task-on-day"}"]:visible`)
      .first(),
  );
  const form = page.getByRole("dialog").filter({ visible: true });
  await expect(form).toBeVisible();
  await app.still();
  await page.goBack();
  await expect(form).toHaveCount(0);
  await page.waitForTimeout(1_500);
  await expect(shown(page)).toHaveAttribute("data-date", today);
  walked(info, `3. ${ROLE === "staff" ? "Suggest a task" : "New task"}, Back: today stays`);
});

test("4: quick days, and a day during a return: the last one, the page in its place", async ({
  page,
}, info) => {
  const app = await begin(page);
  await calendar(page, info);
  // Long whatever the day holds, so there is a place to keep.
  await page.addStyleTag({ content: "main { padding-bottom: 1500px !important }" });
  for (const during of [false, true]) {
    if (during) {
      app.slow(1_200);
      await app.comeBack();
    }
    const days: string[] = [];
    // One after the other, faster than any of them is written.
    for (const step of during ? [3, 4, 5] : [0, 1, 2]) {
      if (isPhone(info)) await box(page, day(step)).tap({ noWaitAfter: true });
      else await page.keyboard.press("ArrowLeft");
      days.push((await shown(page).getAttribute("data-date"))!);
      await page.waitForTimeout(80);
    }
    const last = isPhone(info) ? day(during ? 5 : 2) : days.at(-1)!;
    const top = await page.evaluate(() => {
      window.scrollTo(0, 200);
      return window.scrollY;
    });
    await app.still();
    await page.waitForTimeout(1_000);
    await expect(shown(page)).toHaveAttribute("data-date", last);
    await expect(page).toHaveURL(new RegExp(`date=${last}$`));
    expect(await page.evaluate(() => window.scrollY), "the page's place").toBe(top);
    await page.evaluate(() => window.scrollTo(0, 0));
    walked(
      info,
      `4. three quick days${during ? " during a return" : ""}: the last one, ${top} px down`,
    );
  }
});

const rows = (page: Page) =>
  page.locator('main a[href^="/tasks/"]:visible').filter({ hasNot: page.locator("nav") });
/** A task's own row: its address ends with an id. */
async function taskRow(page: Page, which: "first" | "last"): Promise<string | null> {
  const all = await rows(page).evaluateAll((links) =>
    links.map((one) => one.getAttribute("href") ?? ""),
  );
  const own = all.filter((href) => /^\/tasks\/[0-9a-f-]{36}$/.test(href));
  return (which === "first" ? own[0] : own.at(-1)) ?? null;
}

test("5: All tasks with a filter, a return, by way of Tasks; and its place on Back", async ({
  page,
}, info) => {
  test.setTimeout(90_000);
  const app = await begin(page);
  await tab(page, info, "/tasks");
  await tab(page, info, "/tasks/all");
  const filter = page.locator('[data-filter="state"]:visible');
  if ((await filter.count()) === 0) return walked(info, "5. NOT WALKED: no filter on All tasks");
  await press(info, filter);
  await press(info, page.getByRole("option", { name: "Any state", exact: true }));
  await expect(page).toHaveURL(/state=all$/);
  await app.comeBack();
  await app.still();
  await expect(filter).toHaveText(/Any state/);
  await tab(page, info, "/tasks");
  await tab(page, info, "/tasks/all");
  await expect(filter).not.toHaveText(/Any state/);
  walked(info, "5. the plain link after a return: there, no filter");

  await press(info, filter);
  await press(info, page.getByRole("option", { name: "Any state", exact: true }));
  await expect(page).toHaveURL(/state=all$/);
  const far = await taskRow(page, "last");
  if (!far) return walked(info, "5. NOT WALKED: All tasks has no row");
  await app.comeBack();
  await app.still();
  await scrollByHand(page, link(page, far));
  const top = await page.evaluate(() => window.scrollY);
  await press(info, link(page, far));
  await expect(page).toHaveURL(new RegExp(`${far}$`));
  await expect(outline(page)).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/state=all$/);
  await expect(outline(page)).toHaveCount(0);
  await expect(filter).toHaveText(/Any state/);
  await expect
    .poll(async () => Math.abs((await page.evaluate(() => window.scrollY)) - top))
    .toBeLessThanOrEqual(2);
  walked(info, `5. a task and Back: the same place, ${top} px down, the filter on`);
});

test("6: a task's Details, a return, by way of All tasks: the task is there", async ({
  page,
}, info) => {
  test.skip(!isPhone(info), "a laptop shows both at once");
  const app = await begin(page);
  await tab(page, info, "/tasks");
  await tab(page, info, "/tasks/all");
  const task = await taskRow(page, "first");
  if (!task) return walked(info, "6. NOT WALKED: All tasks has no row");
  await scrollByHand(page, link(page, task));
  await link(page, task).tap();
  await expect(page).toHaveURL(new RegExp(`${task}$`));
  const details = taskView(page, "details");
  await details.tap();
  await expect(page).toHaveURL(/tab=details$/);
  await app.comeBack();
  await app.still();
  await expect(details).toHaveAttribute("aria-current", "true");
  await tab(page, info, "/tasks");
  await tab(page, info, "/tasks/all");
  await scrollByHand(page, link(page, task));
  await link(page, task).tap();
  await expect(page).toHaveURL(new RegExp(`${task}$`));
  await expect(outline(page)).toHaveCount(0);
  await expect(taskView(page, "work")).toHaveAttribute("aria-current", "true");
  walked(info, "6. the same task again: there, on its work");
});

test("7: a day of attendance from a person's month, a return, the same day again", async ({
  page,
}, info) => {
  test.skip(ROLE !== "owner", "the Owner reads a person's days");
  const app = await begin(page);
  const api = await asMember(page);
  const [one] = await api<{ member_id: string; work_date: string }[]>(
    `attendance_days?work_date=gte.${today.slice(0, 8)}01&work_date=lt.${today}&select=member_id,work_date&order=work_date.desc&limit=1`,
  );
  if (!one) return walked(info, "7. NOT WALKED: nobody has a day this month");
  const month = `/people/${one.member_id}/month`;
  await page.goto(month);
  await hydrated(page);
  const there = page
    .locator(`a[href*="/attendance?"][href$="day=${one.work_date}"]:visible`)
    .first();
  for (const time of [1, 2]) {
    await scrollByHand(page, there);
    await press(info, there);
    await expect(page).toHaveURL(/\/attendance\?month=\d{4}-\d{2}$/);
    await expect(outline(page)).toHaveCount(0);
    const panel = page.getByRole("dialog").filter({ visible: true });
    await expect(panel).toBeVisible();
    if (time === 2) break;
    await page.goBack();
    await expect(panel).toHaveCount(0);
    await app.comeBack();
    await app.still();
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${month}$`));
    await expect(outline(page)).toHaveCount(0);
  }
  walked(info, "7. the same day a second time: there, its panel open");
});
