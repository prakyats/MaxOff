import { expect, type Locator, type Page, test, type TestInfo } from "@playwright/test";

import {
  chooseTaskType,
  closePeoplePicker,
  expectNoHorizontalScroll,
  expectSettled,
  hydrated,
  openPeoplePicker,
  scrollByHand,
  scrollPlace,
} from "../helpers";
import { BRIEF, CAPTIONS, dayAfter, FILM, PHOTOS, PLACE, PLAN, tomorrow } from "./calm-tasks-items";
import { formatIST, istDayStart } from "../../src/core/time";
import { justLooking } from "./role";

/**
 * The Owner's own walk of the calm Tasks, step by step as they get it
 * (docs/handoff/calm-tasks-owner-walk-script.md), done before they do it: run it once a role, after
 * `calm-tasks-items`, at the laptop width and at 375 px with real taps. It saves nothing. People are found by
 * what the page says of them, never by name: CI's logs are public.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const phone = (info: TestInfo) => info.project.name.startsWith("phone");
const press = (info: TestInfo, target: Locator) => (phone(info) ? target.tap() : target.click());
const day = (date: string) => formatIST(istDayStart(date), "EEE d MMM");
const row = (scope: Locator, title: string) =>
  scope.locator('[data-slot="task-row"]:visible').filter({ hasText: title });
const plain = async (line: Locator) => (await line.innerText()).replace(/\s+/g, " ").trim();

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await hydrated(page);
  await expectSettled(page);
  await justLooking(page);
}

/** Opens `target` with a tap where it is, looks at what opened, then Back to the same place. */
async function openAndBack(
  page: Page,
  info: TestInfo,
  target: Locator,
  look: () => Promise<void>,
): Promise<void> {
  const home = page.url();
  const tapped = await scrollByHand(page, target);
  await press(info, target);
  await look();
  await page.goBack();
  await expect(page).toHaveURL(home);
  await hydrated(page);
  await expect(target).toBeVisible();
  await expect
    .poll(async () => Math.abs((await scrollPlace(page)) - tapped))
    .toBeLessThanOrEqual(2);
}

test.describe("as the Owner", () => {
  test.skip(ROLE !== "owner", "the Owner's steps");

  test("Tasks: what needs them, the open tasks by day, and everything else one tap in", async ({
    page,
  }, info) => {
    await open(page, "/tasks");
    const main = page.locator("main");
    const needs = main.locator('[data-slot="tasks-needs-you"]');
    const days = main.locator('[data-slot="tasks-open"]');
    await expect(needs.getByRole("heading")).toHaveText(/^Needs you · \d+$/);
    await expect(days.getByRole("heading", { level: 2 })).toHaveText(/^Open tasks · \d+$/);
    // Side by side on a laptop, one under the other on a phone.
    const [left, right] = [(await needs.boundingBox())!, (await days.boundingBox())!];
    if (phone(info)) expect(right.y).toBeGreaterThan(left.y + left.height);
    else expect(right.x).toBeGreaterThan(left.x + left.width);
    await expectNoHorizontalScroll(page);

    // A meeting still to come says when it is, and what it asks.
    expect(await plain(row(needs, PLAN))).toMatch(/Tomorrow, 4:30 pm Note it$/);
    await expect(main.locator('[data-slot="tasks-requests-waiting"]')).toHaveText(
      /^\d+ suggested tasks?To decide$/,
    );
    // The open tasks: when, then the name; nothing of the place.
    const next = days.locator(`[data-slot="task-day"][data-date="${tomorrow}"]`);
    await expect(next.getByRole("heading")).toHaveText("Tomorrow");
    expect(await plain(row(next, FILM))).toMatch(/^2 pm /);
    expect(await plain(row(next, CAPTIONS))).toMatch(/^Due 6 pm /);
    await expect(main).not.toContainText(PLACE);
    await openAndBack(page, info, row(next, FILM).getByRole("link"), async () => {
      await expect(page.locator('[data-slot="task-page"]')).toBeVisible();
      for (const said of [PLACE, BRIEF]) await expect(main).toContainText(said);
    });

    // All tasks: every task and every filter; a shoot says its own deadline too.
    const all = main.locator('[data-slot="tasks-see-all"]:visible').getByRole("link");
    await openAndBack(page, info, all, async () => {
      await expect(page).toHaveURL(/\/tasks\/all$/);
      await hydrated(page);
      const film = main.locator('a[href^="/tasks/"]:visible').filter({ hasText: FILM }).first();
      await expect(film).toBeVisible();
      await expect(main).toContainText(`due ${day(dayAfter)}, 6 pm`);
    });
  });

  test("New task: Free is said once, whoever is on the film is busy", async ({ page }, info) => {
    await open(page, "/tasks");
    await press(info, page.getByRole("button", { name: "New task" }));
    const form = page.locator('[data-slot="task-form-dialog"]');
    await chooseTaskType(page, form, "Shoot / Site Visit");
    const fields = form.locator('[data-slot="task-fields"]');
    await fields.getByLabel("When", { exact: true }).fill(tomorrow);
    // The morning first: a small team can have nobody left at the film's own time (staging has one
    // Admin and one Crew member, both on it), and then "Free then" is rightly not there.
    await fields.getByLabel("From", { exact: true }).fill("10:00");
    await fields.getByLabel("To", { exact: true }).fill("11:00");
    let picker = await openPeoplePicker(page, form);
    const answered = () =>
      expect(picker.locator('[data-slot="picker-list"]')).not.toHaveAttribute("aria-busy", "true");
    await answered();
    const words = (group: string) =>
      picker.locator(
        `[data-slot="picker-${group}"] :is([data-slot="picker-line"], [data-slot="picker-chip"])`,
      );
    await expect(picker.locator('[data-slot="picker-free"]').getByRole("heading")).toContainText(
      "Free then",
    );
    await expect(words("free").filter({ hasText: /\bfree\b/i })).toHaveCount(0);
    await closePeoplePicker(page);
    await fields.getByLabel("From", { exact: true }).fill("14:00");
    await fields.getByLabel("To", { exact: true }).fill("16:00");
    picker = await openPeoplePicker(page, form);
    await answered();
    await expect
      .poll(
        () =>
          words("busy")
            .filter({ hasText: /^Shoot \/ Site Visit 2 – 4 pm · booked by / })
            .count(),
        { message: "the two people on the film" },
      )
      .toBeGreaterThanOrEqual(2);
    await closePeoplePicker(page);
    await press(info, form.getByRole("button", { name: "Cancel" }));
    await press(info, page.getByRole("alertdialog").getByRole("button", { name: "Discard task" }));
    await expect(form).toHaveCount(0);
  });

  test("Edit: who is busy that day is named under the names", async ({ page }, info) => {
    await open(page, "/tasks");
    const line = row(page.locator("main"), CAPTIONS).getByRole("link");
    await scrollByHand(page, line);
    await press(info, line);
    await expect(page.locator('[data-slot="task-page"]')).toBeVisible();
    await hydrated(page);
    await press(info, page.getByRole("button", { name: "Task actions" }));
    await press(info, page.getByRole("menuitem", { name: "Edit task" }));
    const form = page.locator('[data-slot="task-form-dialog"]');
    await expect(form.locator('[data-slot="task-busy"]')).toHaveText(
      new RegExp(`: Busy on ${formatIST(istDayStart(tomorrow), "d MMM")}$`),
    );
    // It is no warning: nothing is counted above the buttons.
    await expect(form.locator('[data-slot="task-warning"][data-kind="overlap"]')).toHaveCount(0);
    await press(info, form.getByRole("button", { name: "Cancel" }));
    await expect(form).toHaveCount(0);
  });
});

test("as an Admin: every detail, each task once, names whole on a phone", async ({
  page,
}, info) => {
  test.skip(ROLE !== "admin", "the Admin's steps");
  await open(page, "/tasks");
  const main = page.locator("main");
  // Handed in, waiting for their check: once, under Needs you, and that it is urgent.
  const photos = row(main, PHOTOS);
  await expect(photos).toHaveCount(1);
  await expect(row(main.locator('[data-slot="tasks-needs-you"]'), PHOTOS)).toHaveCount(1);
  await expect(photos.locator('[data-slot="badge"]')).toHaveText(["Urgent", "Waiting for check"]);
  await expect(main).not.toContainText("waiting for your approval");
  // The film: once, with its day, time, deadline, place and people.
  const film = row(main, FILM);
  await expect(film).toHaveCount(1);
  await expect(row(main.locator('[data-slot="tasks-upcoming"]'), FILM)).toHaveCount(1);
  expect(await plain(film.locator('[data-slot="task-row-meta"]'))).toMatch(
    new RegExp(`^Tomorrow · 2 – 4 pm · due ${day(dayAfter)}, 6 pm · ${PLACE} · \\S.*, \\S`),
  );
  if (phone(info)) {
    expect(
      await film
        .locator('[data-slot="task-row-title"]')
        .evaluate(
          (name) =>
            name.scrollWidth <= name.clientWidth + 1 && name.scrollHeight <= name.clientHeight + 1,
        ),
      "the whole name",
    ).toBe(true);
  }
  await expectNoHorizontalScroll(page);
  await openAndBack(page, info, photos.getByRole("link"), async () => {
    await expect(page.locator('[data-slot="task-page"]')).toBeVisible();
    await expect(main).toContainText("Twelve dishes, two each.");
  });
});

test("as the Crew member: what they need on the line, nothing cut", async ({ page }, info) => {
  test.skip(ROLE !== "staff", "the Crew member's steps");
  await open(page, "/tasks");
  const main = page.locator("main");
  const film = row(main.locator('[data-slot="tasks-upcoming"]'), FILM);
  await expect(film.locator('[data-slot="task-row-title"]')).toHaveText(FILM);
  expect(await plain(film.locator('[data-slot="task-row-meta"]'))).toMatch(
    new RegExp(`^Tomorrow · 2 – 4 pm · due ${day(dayAfter)}, 6 pm · ${PLACE} · \\S`),
  );
  expect(await plain(film.locator('[data-slot="task-row-note"]'))).toMatch(
    /^With \S.* · Two wide shots, then one reel of the lights\./,
  );
  const cut = await main
    .locator('[data-slot="task-row-title"]:visible, [data-slot="task-row-meta"]:visible')
    .evaluateAll((lines) => lines.filter((line) => line.scrollWidth > line.clientWidth + 1).length);
  expect(cut, "names, times or places cut").toBe(0);
  await expectNoHorizontalScroll(page);
  await openAndBack(page, info, film.getByRole("link"), async () => {
    await expect(page.locator('[data-slot="task-page"]')).toBeVisible();
    await expect(main).toContainText(BRIEF);
  });
  // Beside the list on a laptop: only what the list doesn't say; a phone has the list alone.
  const week = page.locator('[data-slot="day-week"]:visible');
  await expect(week).toHaveCount(phone(info) ? 0 : 1);
  if (!phone(info)) await expect(week).not.toContainText("WALK tasks");
});
