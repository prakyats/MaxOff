import { expect, type Locator, type Page, test, type TestInfo } from "@playwright/test";

import { animationsSettled, expectNoHorizontalScroll, hydrated, scrollByHand } from "../helpers";

import { HOME, justLooking } from "./role";

/**
 * The small repairs (24 Dec 2026), walked as a person does on their branch preview, as the walk's role
 * (`WALK_ROLE`), at the laptop width and at 375 px, with real taps on the phone. It only looks: every
 * menu and form is closed again, nothing is saved. Staging's data is whatever it is, so each step says how
 * much it met (counts only: CI's logs are public); a step with nothing to look at is covered by the
 * browser tests, which make their own.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const phone = (info: TestInfo) => info.project.name.startsWith("phone");
const press = (info: TestInfo, target: Locator) => (phone(info) ? target.tap() : target.click());
const menu = (page: Page) => page.getByRole("menu");

/** Says what was walked, in the report and the log. */
function walked(info: TestInfo, what: string, rows: number): void {
  info.annotations.push({ type: "walked", description: `${what}: ${rows}` });
  process.stdout.write(`walk [${info.project.name}] ${what}: ${rows}\n`);
}

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await hydrated(page);
  await expect(page.locator('[data-slot^="loading"]:visible')).toHaveCount(0);
  await justLooking(page);
}

/** The lines of the open menu that stand on more than one row. */
const broken = (page: Page) =>
  page.getByRole("menuitem").evaluateAll(
    (lines) =>
      lines.filter((line) => {
        const words = document.createRange();
        words.selectNodeContents(line);
        const text = [...words.getClientRects()].filter((box) => box.width > 0 && box.height < 30);
        const rows = text.map((box) => box.top + box.height / 2);
        return Math.max(...rows) - Math.min(...rows) > 8;
      }).length,
  );

test("All tasks on a laptop: six columns inside the table, no cell cut", async ({ page }, info) => {
  test.skip(phone(info), "a phone has a card a task");
  for (const width of [1280, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    for (const state of ["", "?state=all"]) {
      await open(page, `/tasks/all${state}`);
      const table = page.getByRole("table", { name: "Tasks" });
      const rows = table.locator("tbody tr");
      if ((await rows.count()) === 0) continue;
      walked(info, `All tasks at ${width}${state ? ", any state" : ""}`, await rows.count());
      await expect(table.getByRole("columnheader")).toHaveText([
        "Task",
        "State",
        "When",
        "Primary owner",
        "Client",
        "Type",
      ]);
      const outside = await table.evaluate((el) => {
        const edge = el.closest(".border-border")!.getBoundingClientRect().right + 1;
        return [...el.querySelectorAll("th, td")].filter(
          (cell) =>
            cell.getBoundingClientRect().right > edge || cell.scrollWidth > cell.clientWidth + 1,
        ).length;
      });
      expect(outside, `${width}: cells cut or past the table's edge`).toBe(0);
    }
  }
});

test("Edit on a task: the form is there with the tap, and Cancel leaves the task as it was", async ({
  page,
}, info) => {
  test.skip(ROLE === "staff", "the Crew edit no task");
  test.setTimeout(120_000);
  await open(page, "/tasks/all");
  const tasks = await page
    .locator('main a[href^="/tasks/"]')
    .evaluateAll((links) => [
      ...new Set(
        links
          .map((link) => link.getAttribute("href") ?? "")
          .filter((href) => /^\/tasks\/[0-9a-f-]{36}$/.test(href)),
      ),
    ]);
  for (const task of tasks.slice(0, 8)) {
    await open(page, task);
    const more = page.getByRole("button", { name: "Task actions" });
    if ((await more.count()) === 0) continue;
    await press(info, more);
    await expect(menu(page)).toBeVisible();
    if (!phone(info)) expect(await broken(page), "lines on two rows").toBe(0);
    const edit = page.getByRole("menuitem", { name: "Edit task" });
    if ((await edit.count()) === 0) {
      await page.goBack();
      continue;
    }
    // Read for a moment, as a person does.
    await page.waitForTimeout(1200);
    await press(info, edit);
    const form = page.locator('[data-slot="task-form-dialog"]');
    await expect(form).toBeVisible();
    await animationsSettled(page);
    await expect(form.getByRole("button", { name: "Save changes" })).toBeVisible();
    await press(info, form.getByRole("button", { name: "Cancel" }));
    await expect(form).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`${task}$`));
    walked(info, "Edit opened and cancelled", 1);
    return;
  }
  walked(info, "Edit opened and cancelled", 0);
});

test("a project's Select: Tick a stage and Edit open their choices, whole, and tick nothing", async ({
  page,
}, info) => {
  test.skip(ROLE !== "admin", "Select stands on the Admin's page in every release");
  test.setTimeout(120_000);
  await open(page, "/clients/items");
  const projects = await page
    .locator('main a[href*="/projects/"]')
    .evaluateAll((links) => [
      ...new Set(links.map((link) => (link.getAttribute("href") ?? "").split("?")[0] ?? "")),
    ]);
  for (const project of projects.slice(0, 8)) {
    await open(page, project);
    const select = page.getByRole("button", { name: "Select", exact: true });
    if ((await select.count()) === 0) continue;
    await scrollByHand(page, select);
    await press(info, select);
    const boxes = page.locator('[data-slot="item-row"] [role="checkbox"]:not([disabled])');
    if ((await boxes.count()) < 2) continue;
    for (const at of [0, 1]) await press(info, boxes.nth(at));
    let menus = 0;
    for (const slot of ["bulk-tick", "bulk-edit"]) {
      const opener = page.locator(`[data-slot="${slot}"]`);
      if ((await opener.count()) === 0) continue;
      await press(info, opener);
      await expect(menu(page)).toBeVisible();
      await page.waitForTimeout(600);
      await expect(menu(page), "the tap that opens it chooses nothing").toBeVisible();
      if (!phone(info)) {
        // A very long stage name may take a second row; the four of Edit never do.
        if (slot === "bulk-edit") expect(await broken(page), "lines on two rows").toBe(0);
        const wide = await menu(page).evaluate((el) => el.getBoundingClientRect().width);
        expect(wide).toBeLessThanOrEqual(320);
      }
      await page.goBack();
      await expect(menu(page)).toHaveCount(0);
      menus += 1;
    }
    await press(info, page.getByRole("button", { name: "Clear selection" }));
    walked(info, "menus of the Select bar", menus);
    return;
  }
  walked(info, "menus of the Select bar", 0);
});

test("an Admin's Today: a sent-back deliverable names its client and its project", async ({
  page,
}, info) => {
  test.skip(ROLE !== "admin", "the Admin's");
  await open(page, "/today");
  const rows = page.locator('[data-slot="today-sent-back-row"]');
  const said = await rows.allInnerTexts();
  walked(info, "sent-back deliverables on Today", said.length);
  for (const words of said) expect(words).toMatch(/\S · \S[^·]* · Sent back by /);
});

test("at a phone's largest text: the start question and a review panel keep their words whole", async ({
  page,
}, info) => {
  test.skip(!phone(info), "a phone's");
  const large = () => page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  await page.goto(HOME);
  await hydrated(page);
  const question = page.locator('[data-slot="just-looking"]');
  if ((await page.locator('[data-slot="start-day-prompt-mount"]').count()) > 0) {
    await question.waitFor({ timeout: 5000 }).catch(() => undefined);
  }
  if (await question.isVisible()) {
    await large();
    await animationsSettled(page);
    await expectNoHorizontalScroll(page);
    await question.click();
    walked(info, "the start question", 1);
  } else walked(info, "the start question", 0);

  if (ROLE !== "owner") return;
  await open(page, "/approvals?all=attendance");
  const row = page.locator('[data-slot="approval-row-open"]:visible').first();
  if ((await row.count()) === 0) {
    walked(info, "review panels", 0);
    return;
  }
  await scrollByHand(page, row);
  await row.tap();
  const sheet = page.locator('[data-slot="review-sheet"]:visible').first();
  await expect(sheet).toBeVisible();
  await large();
  await animationsSettled(page);
  const lettered = await sheet.locator("dl dd").evaluateAll(
    (answers) =>
      answers.filter((answer) => {
        const words = document.createRange();
        words.selectNodeContents(answer);
        const lines = new Set([...words.getClientRects()].map((box) => Math.round(box.top)));
        return lines.size > (answer.textContent ?? "").trim().split(/\s+/).length;
      }).length,
  );
  expect(lettered, "answers broken inside a word").toBe(0);
  await page.goBack();
  await expect(sheet).toBeHidden();
  walked(info, "review panels", 1);
});
