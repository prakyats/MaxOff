import { expect, type Page, test } from "@playwright/test";

import { hydrated } from "../helpers";

/**
 * v6.5 "Team view", walked as a person does on its branch preview (docs/handoff/v6.5-owner-walk-script.md),
 * as the walk's role (`WALK_ROLE`), at the laptop width and at 375 px. Staging's data is whatever it is, so
 * the walk checks what holds for any day: the card's shape, its lines' words, the drill-downs and back,
 * People's columns, the short times. Real taps on the phone.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const SEES_TEAM = ROLE === "owner" || ROLE === "admin";
const phone = (name: string) => name.startsWith("phone");
/** A whole long time ("6:00 pm"): every shown time is short since v6.5 (owner, 20 Dec 2026). */
const LONG_TIME = /\b\d{1,2}:00 ?(am|pm)\b/;

async function press(
  page: Page,
  locator: ReturnType<Page["locator"]>,
  name: string,
): Promise<void> {
  if (phone(name)) await locator.tap();
  else await locator.click();
}

test("Today: Team today for the Owner and Admins, none for the Crew; Show all in place; Calendar and back", async ({
  page,
}, info) => {
  await page.goto("/today");
  await hydrated(page);
  const card = page.locator('[data-slot^="team-today"]:visible').first();
  if (!SEES_TEAM) {
    await expect(page.locator('[data-slot^="team-today"]')).toHaveCount(0);
    return;
  }
  await expect(card).toBeVisible();
  const counts = card.locator('[data-slot="team-today-counts"]');
  for (const label of ["Free now", "Booked today", "On leave"])
    await expect(counts).toContainText(label);
  // A booked line is its time and who booked it; the type is a colour dot, its name for screen readers.
  for (const words of await card
    .locator('[data-slot="team-today-line"][data-kind="booked"] [data-slot="team-today-words"]')
    .all()) {
    const seen = await words.evaluate((el) =>
      [...el.childNodes]
        .filter((node) => !(node instanceof HTMLElement && node.classList.contains("sr-only")))
        .map((node) => node.textContent ?? "")
        .join("")
        // Non-breaking spaces keep a time range and "·" together (keepTogether); compare words.
        .replace(/\u00a0/g, " "),
    );
    expect(seen).toMatch(/^(All day|\d{1,2}(:\d\d)? ?(am|pm)?.*?(am|pm))( · booked by .+)?$/);
    expect(await words.locator(".sr-only").count()).toBe(1);
  }
  await expect(card.getByText("Book someone free")).toHaveCount(0);
  const more = card.locator('[data-slot="team-today-more"]');
  if (await more.count()) {
    const before = await page.evaluate(() => history.length);
    await press(page, more, info.project.name);
    await expect(more.locator("span:visible")).toHaveText("Show fewer");
    expect(await page.evaluate(() => history.length)).toBe(before);
  }
  await press(page, card.locator('[data-slot="team-today-calendar"]'), info.project.name);
  await expect(page).toHaveURL(/\/calendar\?view=day&date=\d{4}-\d{2}-\d{2}/);
  await hydrated(page);
  await page.goBack();
  await expect(page).toHaveURL(/\/today$/);
  await hydrated(page);
  expect(await page.locator("main").innerText()).not.toMatch(LONG_TIME);
});

test("Tasks: Upcoming shoots and visits for Admins and the Crew only; an Upcoming row opens its task and back returns", async ({
  page,
}, info) => {
  await page.goto("/tasks");
  await hydrated(page);
  const upcoming = page.locator('[data-slot="tasks-upcoming"]');
  if (ROLE === "owner") {
    await expect(upcoming).toHaveCount(0);
  } else if (await upcoming.count()) {
    const row = upcoming.locator("a").first();
    await press(page, row, info.project.name);
    await expect(page).toHaveURL(/\/tasks\/[0-9a-f-]{36}/);
    await hydrated(page);
    await page.goBack();
    await expect(page).toHaveURL(/\/tasks$/);
    await hydrated(page);
  }
  expect(await page.locator("main").innerText()).not.toMatch(LONG_TIME);
});

test("People: Today and Next booked for Admins; the Owner's People has neither", async ({
  page,
}, info) => {
  test.skip(ROLE === "staff", "the Crew have no People list");
  await page.goto("/people");
  await hydrated(page);
  const text = await page.locator("main").innerText();
  if (ROLE === "owner") {
    expect(text).not.toContain("Next booked");
    return;
  }
  if (!phone(info.project.name)) {
    await expect(page.getByRole("columnheader", { name: "Today" })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Next booked" })).toBeVisible();
  } else {
    await expect(page.locator('[data-slot="data-cards"]')).toBeVisible();
  }
  expect(text).not.toMatch(LONG_TIME);
});
