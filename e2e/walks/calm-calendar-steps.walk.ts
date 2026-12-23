import { expect, type Locator, type Page, test, type TestInfo } from "@playwright/test";

import { formatIST, istDayStart } from "../../src/core/time";
import {
  animationsSettled,
  calendarReady,
  expectNoHorizontalScroll,
  expectSettled,
  hydrated,
} from "../helpers";
import { asMember } from "./as-member";
import { type Leave, leavePath, MEETING, PLACE, SHOOT, shootDay } from "./calm-calendar-items";
import { HOME, justLooking } from "./role";

/**
 * The Owner's own walk of the calm Calendar, step by step as they get it
 * (docs/handoff/calm-calendar-owner-walk-script.md), done before they do it: a run a role, after
 * `calm-calendar-items`, at the laptop width and at 375 px with real taps. It saves nothing. People are found by
 * what the page says of them, never by name: CI's logs are public.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const phone = (info: TestInfo) => info.project.name.startsWith("phone");
const press = (info: TestInfo, target: Locator) => (phone(info) ? target.tap() : target.click());

/** The day the two bookings stand on (`shootDay`). */
let day = "";
test.beforeEach(async ({ page }) => {
  await page.goto(HOME);
  await hydrated(page);
  const made = await shootDay(await asMember(page));
  expect(made, "not made yet: run calm-calendar-items as admin").toBeDefined();
  day = made!;
});

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await hydrated(page);
  await calendarReady(page);
  await expectSettled(page);
  await justLooking(page);
}

const box = (page: Page, date: string) =>
  page.locator(`[data-slot="calendar-day"][data-date="${date}"]:visible`);
const detail = (page: Page) => page.locator('[data-slot="calendar-detail"]:visible').first();
const eventOf = (scope: Locator, title: string) =>
  scope.locator('[data-slot="calendar-event"]').filter({ hasText: title });
/** Who booked whom, who is away and who is free: under the phone's day, beside the laptop's. */
const lists = (page: Page, info: TestInfo) =>
  phone(info) ? detail(page) : page.locator('[data-slot="calendar-people-card"]');
const booked = (page: Page, info: TestInfo, when: string, by: string) =>
  lists(page, info)
    .locator('[data-slot="calendar-booking"]')
    .filter({ hasText: when })
    .filter({ hasText: by });
const weekRow = (page: Page, date: string) =>
  page.locator(`[data-slot="calendar-week-row"][data-date="${date}"]`);
/** The Week's line of a booking no event there says. */
const quiet = (page: Page, when: string, by: string) =>
  weekRow(page, day)
    .locator('[data-slot="calendar-booking"]')
    .filter({ hasText: when })
    .filter({ hasText: by });

/** The day on screen: a tap in the phone's month, the laptop's Day. */
async function showDay(page: Page, info: TestInfo, date: string): Promise<void> {
  if (!phone(info)) await open(page, `/calendar?view=day&date=${date}`);
  else {
    await open(page, `/calendar?date=${date}`);
    if ((await detail(page).getAttribute("data-date")) !== date) await press(info, box(page, date));
  }
  await expect(detail(page)).toHaveAttribute("data-date", date);
}

test.describe("as the Owner", () => {
  test.skip(ROLE !== "owner", "the Owner's steps");

  test("a day: its lines, who booked whom, Back to the same day, and New task on it", async ({
    page,
  }, info) => {
    await showDay(page, info, day);
    const shoot = eventOf(detail(page), SHOOT);
    await expect(shoot.locator('[data-slot="calendar-event-time"]')).toHaveText("11 am – 1 pm");
    await expect(
      eventOf(detail(page), MEETING).locator('[data-slot="calendar-event-time"]'),
    ).toHaveText("4 – 5 pm");
    await expect(booked(page, info, "4 – 5 pm", "by you").first()).toBeVisible();
    await expect(booked(page, info, "11 am – 1 pm", "by ").first()).toBeVisible();
    await expectNoHorizontalScroll(page);

    await press(info, shoot);
    await expect(page.locator('[data-slot="task-page"]')).toBeVisible();
    await expect(page.locator("main")).toContainText(PLACE);
    await page.goBack();
    await hydrated(page);
    await expect(detail(page)).toHaveAttribute("data-date", day);

    const add = page.locator('[data-slot="new-task-on-day"]:visible');
    await expect(add).toHaveText("New task");
    await expect(add).toHaveAccessibleName(
      `New task on ${formatIST(istDayStart(day), "EEE d MMM")}`,
    );
    await press(info, add);
    const form = page.locator('[data-slot="task-form-dialog"]');
    await expect(form).toBeVisible();
    await press(info, form.getByRole("button", { name: "Cancel" }));
    await expect(form).toHaveCount(0);
  });

  test("a request still waiting is an hourglass", async ({ page }, info) => {
    await open(page, "/calendar");
    const api = await asMember(page);
    const [asked] = await api<Leave[]>(leavePath);
    expect(asked, "not asked for yet: run calm-calendar-items as staff").toBeDefined();
    await showDay(page, info, asked!.start_date);
    await expect(
      lists(page, info).locator(
        '[data-slot="calendar-leave-requested"] [data-slot="leave-waiting"] svg',
      ),
    ).not.toHaveCount(0);
  });

  test("the Week: each booking once, and everyone booked whatever is filtered", async ({
    page,
  }, info) => {
    test.skip(phone(info), "a phone has no Week table");
    await open(page, `/calendar?view=week&date=${day}`);
    const row = weekRow(page, day);
    const line = (title: string) =>
      row.locator('[data-slot="calendar-week-event"]').filter({ hasText: title });
    await expect(line(SHOOT).locator("> span").nth(0)).toHaveText("11 am – 1 pm");
    await expect(line(MEETING).locator("> span").nth(0)).toHaveText("4 – 5 pm");
    await expect(row.getByText(MEETING)).toHaveCount(1);

    const show = async (what: "all" | "client") => {
      await page.locator('[data-slot="calendar-show-menu"]:visible').click();
      await page.getByRole("menu").locator(`[role="menuitemradio"][data-show="${what}"]`).click();
      await expect(page.getByRole("menu")).toHaveCount(0);
      await expect(page.locator('[data-slot="calendar-show-menu"]:visible')).toHaveAttribute(
        "data-current",
        what,
      );
    };

    // Client work alone, then one person who is on neither: both bookings are still said, quietly.
    await show("client");
    await expect(line(MEETING)).toHaveCount(0);
    await expect(quiet(page, "4 – 5 pm", "booked by you")).toHaveCount(1);
    await expect(quiet(page, "11 am – 1 pm", "booked by ")).not.toHaveCount(0);
    await show("all");
    await expect(line(MEETING)).toHaveCount(1);
    const api = await asMember(page);
    const [admin] = await api<{ id: string }[]>(
      "member_directory?role=eq.admin&status=eq.active&select=id&order=created_at&limit=1",
    );
    await open(page, `/calendar?view=week&date=${day}&person=${admin!.id}`);
    await expect(line(MEETING)).toHaveCount(0);
    await expect(quiet(page, "4 – 5 pm", "booked by you")).toHaveCount(1);

    // A click opens that day.
    await open(page, `/calendar?view=week&date=${day}`);
    await weekRow(page, day).locator('[data-slot="calendar-week-leave"]').click();
    await expect(detail(page)).toHaveAttribute("data-date", day);
  });

  test("the month's pop-up and the phone's day sheet, as they were", async ({ page }, info) => {
    await open(page, `/calendar?date=${day}`);
    if (phone(info)) {
      await press(info, page.locator('button[data-slot="calendar-handle"]'));
      await expect(page.locator('[data-slot="calendar-phone"]')).toHaveAttribute("data-size", "3");
    }
    await press(info, box(page, day));
    const sheet = page.locator('[data-calendar="day-sheet"]');
    await animationsSettled(page);
    await expect(sheet.locator('[data-slot="calendar-tasks-title"]')).toContainText("Tasks · ");
    await expect(sheet.locator('[data-slot="calendar-bookings-title"]')).toHaveText(
      /^(Crew busy|Busy) · \d+$/,
    );
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
  });
});

test("as an Admin: the Owner's meeting is when, who and by whom, never its name", async ({
  page,
}, info) => {
  test.skip(ROLE !== "admin", "the Admin's steps");
  await showDay(page, info, day);
  await expect(eventOf(detail(page), SHOOT)).toHaveCount(1);
  await expect(booked(page, info, "4 – 5 pm", "by Owner")).not.toHaveCount(0);
  expect((await page.content()).includes(MEETING), "its name is not in the page").toBe(false);
  await expectNoHorizontalScroll(page);
  if (phone(info)) return;
  await open(page, `/calendar?view=week&date=${day}`);
  await expect(quiet(page, "4 – 5 pm", "booked by Owner")).toHaveCount(1);
  expect((await page.content()).includes(MEETING), "nor in the Week's").toBe(false);
});

test("as the Crew member: their own day on its hours", async ({ page }) => {
  test.skip(ROLE !== "staff", "the Crew member's steps");
  await open(page, `/calendar?view=day&date=${day}`);
  const hours = page.locator('[data-slot="calendar-timeline"]:visible');
  await expect(hours.getByText(SHOOT)).toBeVisible();
  await expect(hours.getByText(MEETING)).toBeVisible();
  await expect(page.locator('[data-slot="calendar-away-free"]:visible')).toHaveCount(0);
});
