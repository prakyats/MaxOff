import { expect, type Locator, type Page, test, type TestInfo } from "@playwright/test";

import { expectNoHorizontalScroll, hydrated, scrollByHand, scrollPlace } from "../helpers";

import { justLooking } from "./role";

/**
 * The calm Tasks (owner, 22 Dec 2026), walked as a person does on its branch preview
 * (docs/handoff/calm-tasks-owner-walk-script.md), as the walk's role (`WALK_ROLE`), at the laptop
 * width and at 375 px, with real taps on the phone. Staging's data is whatever it is, so the walk
 * opens **every kind of row that is there**, checks its words and what opens, and goes Back to the same
 * place; it changes nothing and says how many of each kind it opened (kinds and counts only: CI's logs
 * are public). A kind with no row that day is covered by `tasks-calm.spec.ts`, which makes its own.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const phone = (info: TestInfo) => info.project.name.startsWith("phone");
const press = (info: TestInfo, target: Locator) => (phone(info) ? target.tap() : target.click());

/** Says what was walked, in the report and the log. */
function walked(info: TestInfo, what: string, rows: number): void {
  info.annotations.push({ type: "walked", description: `${what}: ${rows}` });
  process.stdout.write(`walk [${info.project.name}] ${what}: ${rows}\n`);
}

/** Opens `target` with a tap where it is, checks what opened, then Back to the same place. */
async function openAndBack(
  page: Page,
  info: TestInfo,
  target: Locator,
  opened: () => Promise<void>,
): Promise<void> {
  const home = page.url();
  const tapped = await scrollByHand(page, target);
  await press(info, target);
  await opened();
  await page.goBack();
  await expect(page).toHaveURL(home);
  await hydrated(page);
  await expect(target).toBeVisible();
  await expect
    .poll(async () => Math.abs((await scrollPlace(page)) - tapped), {
      message: "Back returns to the same place",
    })
    .toBeLessThanOrEqual(2);
}

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await hydrated(page);
  await expect(page.locator('[data-slot^="loading"]:visible')).toHaveCount(0);
  await justLooking(page);
}

/** No name, time, place or person on these rows is cut. */
async function expectWhole(rows: Locator): Promise<void> {
  const cut = await rows
    .locator('[data-slot="task-row-title"]:visible, [data-slot="task-row-meta"]:visible')
    .evaluateAll((lines) => lines.filter((line) => line.scrollWidth > line.clientWidth + 1).length);
  expect(cut, "lines cut on the rows").toBe(0);
}

test("the first screen: each role's own rows, each opening its task, and Back to the same place", async ({
  page,
}, info) => {
  test.setTimeout(180_000);
  await open(page, "/tasks");
  await expect(page).toHaveURL(/\/tasks$/);
  const main = page.locator("main");
  await expectNoHorizontalScroll(page);
  const onTask = async () => {
    await expect(page).toHaveURL(/\/tasks\/[0-9a-f-]{36}/);
    await hydrated(page);
    await expect(page.locator('[data-slot="task-page"]')).toBeVisible();
  };

  // No task is listed twice (the Crew's own shoot to note stands under Not noted too, by design).
  const ids = await main
    .locator('[data-slot="task-row"]:visible')
    .evaluateAll((rows) => rows.map((row) => (row as HTMLElement).dataset.task));
  if (ROLE !== "staff") expect(new Set(ids).size, "each task once").toBe(ids.length);

  if (ROLE === "owner") {
    // Needs you: every kind of reason that is there, opened once.
    const needs = main.locator('[data-slot="tasks-needs-rows"] > li');
    const kinds = new Map<string, number>();
    for (let at = 0; at < (await needs.count()); at += 1) {
      const row = needs.nth(at);
      const kind = (await row.getAttribute("data-kind")) ?? (await row.getAttribute("data-slot"))!;
      kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
      if ((kinds.get(kind) ?? 0) > 1) continue;
      await openAndBack(page, info, row.getByRole("link"), async () => {
        if (kind === "tasks-requests-waiting") await expect(page).toHaveURL(/\/tasks\/requests$/);
        else if (kind === "tasks-to-approve") await expect(page).toHaveURL(/\/approvals$/);
        else await onTask();
        await hydrated(page);
      });
    }
    for (const [kind, count] of kinds) walked(info, `Needs you, ${kind}`, count);
    // Open tasks by day: when, then the name.
    const days = main.locator('[data-slot="tasks-open-days"] > li');
    const open = main.locator('[data-slot="tasks-open-days"] [data-slot="task-row"]');
    walked(info, "Open tasks, days", await days.count());
    walked(info, "Open tasks, lines", await open.count());
    for (const when of await open.locator('[data-slot="week-row-when"]').allInnerTexts()) {
      expect(when.replace(/\s+/g, " ").trim()).toMatch(
        /^(All day|(Due )?\d{1,2}(:\d{2})? (am|pm))$/,
      );
    }
    if ((await open.count()) > 0) await openAndBack(page, info, open.first().locator("a"), onTask);
  }

  if (ROLE === "admin") {
    for (const [slot, name] of [
      ["tasks-needs-rows", "Needs you"],
      ["tasks-upcoming-rows", "Upcoming shoots and visits"],
      ["tasks-open", "Open tasks"],
    ] as const) {
      const rows = main.locator(`[data-slot="${slot}"]:visible [data-slot="task-row"]`);
      const count = await rows.count();
      walked(info, name, count);
      if (count > 0) await openAndBack(page, info, rows.first().locator("a"), onTask);
    }
    await expect(main.locator('[data-slot="tasks-to-approve"]')).toHaveCount(0);
    if (phone(info)) await expectWhole(main.locator('[data-slot="task-row"]'));
    await expect(main).not.toContainText("₹");
  }

  if (ROLE === "staff") {
    const rows = main.locator('[data-slot="task-row"]:visible');
    const count = await rows.count();
    walked(info, "My tasks", count);
    walked(info, "with who is on it", await rows.filter({ hasText: "With " }).count());
    if (count > 0) await openAndBack(page, info, rows.first().locator("a"), onTask);
    await expectWhole(rows);
    // This week, on a laptop, only when it has something the list doesn't.
    const week = page.locator('[data-slot="day-week"]:visible');
    walked(info, "This week beside the list", await week.count());
    if (phone(info)) await expect(week).toHaveCount(0);
    await expect(main).not.toContainText("₹");
  }

  // The links deeper.
  for (const [slot, where] of [
    ["tasks-see-all", /\/tasks\/all$/],
    ["tasks-requests", /\/tasks\/requests$/],
  ] as const) {
    const link = main.locator(`[data-slot="${slot}"]:visible`);
    const target = (await link.locator("a").count()) > 0 ? link.locator("a") : link;
    await openAndBack(page, info, target, async () => {
      await expect(page).toHaveURL(where);
      await hydrated(page);
    });
  }
});

test("the guide says what the screen shows", async ({ page }) => {
  await open(page, "/me/guide");
  const topic =
    ROLE === "staff"
      ? "Find your tasks"
      : ROLE === "admin"
        ? "The Tasks screen"
        : "Read the Tasks screen";
  await page.getByText(topic, { exact: true }).first().click();
  await expect(page.locator("main")).toContainText(
    ROLE === "owner"
      ? "Each line is a name and one fact"
      : ROLE === "admin"
        ? "On a phone the name, the people and the time are always shown in full"
        : "Each task says what you need to turn up and deliver",
  );
});
