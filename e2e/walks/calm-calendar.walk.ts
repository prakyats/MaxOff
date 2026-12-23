import { expect, type Locator, type Page, test, type TestInfo } from "@playwright/test";

import { addISTDays, todayIST } from "../../src/core/time";
import {
  animationsSettled,
  calendarReady,
  expectNoHorizontalScroll,
  hydrated,
  scrollByHand,
} from "../helpers";

import { justLooking } from "./role";

/**
 * The calm Calendar (owner, 22 Dec 2026), walked as a person does on its branch preview
 * (docs/handoff/calm-calendar-owner-walk-script.md), as the walk's role (`WALK_ROLE`), at the laptop
 * width and at 375 px, with real taps on the phone. Staging's data is whatever it is, so the walk reads
 * the next two weeks, opens the first of **every kind of line that is there**, and goes Back to the same
 * day; it changes nothing but that one task's alerts (read by opening it), and says how many of each kind
 * it met (kinds and counts only: CI's logs are public). A kind with nothing in those days is covered by
 * `calendar.spec.ts`, which makes its own.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const phone = (info: TestInfo) => info.project.name.startsWith("phone");
const press = (info: TestInfo, target: Locator) => (phone(info) ? target.tap() : target.click());
const DAYS = 14;

/** Says what was walked, in the report and the log. */
function walked(info: TestInfo, what: string, rows: number): void {
  info.annotations.push({ type: "walked", description: `${what}: ${rows}` });
  process.stdout.write(`walk [${info.project.name}] ${what}: ${rows}\n`);
}

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await hydrated(page);
  await calendarReady(page);
  await expect(page.locator('[data-slot^="loading"]:visible')).toHaveCount(0);
  await justLooking(page);
}

const detail = (page: Page) => page.locator('[data-slot="calendar-detail"]:visible').first();
const onTask = async (page: Page) => {
  await expect(page).toHaveURL(/\/tasks\/[0-9a-f-]{36}/);
  await hydrated(page);
  await expect(page.locator('[data-slot="task-page"]')).toBeVisible();
};

/** Who is booked, away and free, in that order, each list only with someone in it. */
async function expectLists(scope: Locator): Promise<void> {
  const groups = await scope
    .locator('[data-slot="calendar-away-free"] > div')
    .evaluateAll((nodes) =>
      nodes.map((node) => ({
        word: node.querySelector("dt")?.textContent ?? "",
        says: (node.querySelector("dd")?.textContent ?? "").trim(),
      })),
    );
  const words = groups.map((group) => group.word);
  expect(words).toEqual(["Booked", "On leave", "Free"].filter((word) => words.includes(word)));
  for (const group of groups) expect(group.says, group.word).not.toBe("");
}

test("each day says who booked whom, and when; its lines open their tasks, and Back returns to the day", async ({
  page,
}, info) => {
  test.skip(ROLE === "staff", "the Crew's calendar is its own test");
  test.setTimeout(240_000);
  const met = { events: 0, due: 0, bookings: 0, waiting: 0, away: 0 };
  let opened = false;
  for (let offset = 0; offset < DAYS; offset += 1) {
    const day = addISTDays(todayIST(), offset);
    await open(page, `/calendar?view=day&date=${day}`);
    const body = detail(page);
    await expect(body).toHaveAttribute("data-date", day);
    await expectNoHorizontalScroll(page);
    const crew = phone(info) ? body : page.locator('[data-slot="calendar-people-card"]');
    await expectLists(crew);
    // Nothing is headed or counted: the lines say it.
    await expect(
      page.locator(
        '[data-slot="calendar-tasks-title"]:visible, [data-slot="calendar-events-title"]:visible, [data-slot="calendar-bookings-title"]:visible',
      ),
    ).toHaveCount(0);
    const events = body.locator('[data-slot="calendar-event"]');
    met.events += await events.count();
    met.due += await body.locator('[data-slot="calendar-due"]').count();
    met.waiting += await crew.locator('[data-slot="leave-waiting"]').count();
    met.away += await crew.locator('[data-slot="calendar-on-leave"] li').count();
    for (const line of await crew.locator('[data-slot="calendar-booking"]').all()) {
      met.bookings += 1;
      const [who, when, by] = await line.locator("> span").allInnerTexts();
      expect(who).not.toBe("");
      expect(when?.replace(/\s+/g, " ")).toMatch(/^(All day|\d{1,2}(:\d{2})?( [ap]m)?( – .+)?)$/);
      expect(by).toMatch(/^(by .+)?$/);
    }
    if (!opened && (await events.count()) > 0) {
      opened = true;
      const first = events.first();
      await scrollByHand(page, first);
      await press(info, first);
      await onTask(page);
      await page.goBack();
      await hydrated(page);
      await expect(detail(page)).toHaveAttribute("data-date", day);
      await expect(first).toBeVisible();
    }
  }
  for (const [kind, count] of Object.entries(met)) walked(info, `${DAYS} days, ${kind}`, count);

  // "+ New task" opens on the day; Back closes it and stays.
  const day = addISTDays(todayIST(), 1);
  await open(page, `/calendar?view=day&date=${day}`);
  const button = page.locator('[data-slot="new-task-on-day"]:visible');
  await expect(button).toHaveText("New task");
  await press(info, button);
  const form = page.locator('[data-slot="task-form-dialog"]');
  await expect(form).toBeVisible();
  await animationsSettled(page);
  await page.goBack();
  await expect(form).toHaveCount(0);
  await expect(detail(page)).toHaveAttribute("data-date", day);
});

test("the Week says each booking once, a row opens its day; the month's day is as it was", async ({
  page,
}, info) => {
  test.skip(ROLE === "staff", "the Crew's calendar is its own test");
  test.setTimeout(120_000);
  if (phone(info)) {
    // The full month's day: v6.0's sheet, the date on its button.
    await open(page, `/calendar?date=${todayIST()}`);
    await press(info, page.locator('button[data-slot="calendar-handle"]'));
    await expect(page.locator('[data-slot="calendar-phone"]')).toHaveAttribute("data-size", "3");
    await press(
      info,
      page.locator(`[data-slot="calendar-day"][data-date="${todayIST()}"]`).locator("visible=true"),
    );
    const sheet = page.locator('[data-calendar="day-sheet"]');
    await expect(sheet).toBeVisible();
    await animationsSettled(page);
    await expect(sheet.locator('[data-slot="calendar-hours"]')).toHaveCount(0);
    // The sheet, not the month behind it: a bar there cuts "3 on leave" at its own box, as live.
    const out = await sheet.evaluate((node) => {
      const edge = document.documentElement.clientWidth + 1;
      return [...node.querySelectorAll("*")].filter(
        (inside) => inside.getBoundingClientRect().right > edge,
      ).length;
    });
    expect(out, "nothing in the sheet reaches past the right edge").toBe(0);
    await page.goBack();
    await expect(sheet).toHaveCount(0);
    return;
  }
  let own = 0;
  let others = 0;
  for (const offset of [0, 7]) {
    await open(page, `/calendar?view=week&date=${addISTDays(todayIST(), offset)}`);
    const table = page.getByRole("table", { name: /^Week of / });
    await expect(table.getByRole("columnheader")).toHaveText([
      "Day",
      "What's on",
      "On leave",
      "Free",
    ]);
    await expect(table.locator("tbody tr")).toHaveCount(7);
    own += await table.locator('[data-slot="calendar-week-event"]').count();
    const unread = table.locator('[data-slot="calendar-booking"]');
    others += await unread.count();
    for (const line of await unread.all())
      await expect(line.locator("> span").nth(1)).toHaveText(/^booked( by .+)?$/);
    for (const free of await table.locator('[data-slot="calendar-week-free"]').allTextContents())
      // All, a number, one or two by name, or a dash that says "Nobody free".
      expect(free.trim()).toMatch(/^(None|All|\d+ free|—Nobody free|[^\d—]+)$/);
    await expectNoHorizontalScroll(page);
  }
  walked(info, "two weeks, events", own);
  walked(info, "two weeks, bookings said quietly", others);

  const row = page.locator('[data-slot="calendar-week-row"]').nth(2);
  const date = (await row.getAttribute("data-date"))!;
  await row.locator('[data-slot="calendar-week-events"]').click();
  await expect(detail(page)).toHaveAttribute("data-date", date);

  // The month: a request still waiting is a name and the hourglass, its words on hover; the pop-up.
  await open(page, "/calendar");
  const bars = page.locator('[data-slot="calendar-leave-bar"][data-pending][title]:visible');
  walked(info, "the month, requests waiting", await bars.count());
  for (const bar of await bars.all())
    await expect(bar).toHaveAttribute("title", /Leave requested$|on leave$/);
  await page.locator(`[data-slot="calendar-day"][data-date="${todayIST()}"]:visible`).click();
  const popup = page.locator('[data-calendar="day-sheet"]');
  await expect(popup).toHaveAttribute("data-layout", "laptop");
  await expect(popup.locator('[data-slot="calendar-open-day"]')).toBeVisible();
  await page.goBack();
  await expect(popup).toHaveCount(0);
});

test("the Crew's calendar is their own, on its hours", async ({ page }, info) => {
  test.skip(ROLE !== "staff", "the Crew's");
  test.setTimeout(120_000);
  let events = 0;
  for (let offset = 0; offset < DAYS; offset += 1) {
    const day = addISTDays(todayIST(), offset);
    await open(page, `/calendar?view=day&date=${day}`);
    await expect(detail(page)).toHaveAttribute("data-date", day);
    await expect(
      page.locator(
        '[data-slot="calendar-away-free"]:visible, [data-slot="calendar-booking"]:visible, [data-slot="calendar-people-card"]:visible',
      ),
    ).toHaveCount(0);
    events += await page.locator('[data-slot="calendar-timeline"]:visible a').count();
    await expectNoHorizontalScroll(page);
  }
  walked(info, `${DAYS} days, their events`, events);
});

test("the guide says what the screen shows", async ({ page }) => {
  await page.goto("/me/guide");
  await hydrated(page);
  await justLooking(page);
  await page
    .getByText(ROLE === "staff" ? "What the Calendar shows you" : "Use the calendar", {
      exact: true,
    })
    .first()
    .click();
  await expect(page.locator("main")).toContainText(
    ROLE === "staff" ? "Today’s date is a red circle" : "who booked whom, and when",
  );
});
