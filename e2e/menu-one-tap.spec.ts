import type { Locator, Page, TestInfo } from "@playwright/test";

import { addISTDays, istInstant, todayIST } from "../src/core/time";
import { expect, test } from "./fixtures";
import {
  animationsSettled,
  expectNoHorizontalScroll,
  expectSettled,
  hydrated,
  memberIdOf,
  removeClientFixture,
  rpcAs,
  runInstalled,
  serviceInsert,
  serviceSelect,
  storageStateFor,
  taskTypeId,
  USERS,
  phoneLooks,
} from "./helpers";

/**
 * One tap, one thing (24 Dec 2026). On a phone a menu is a sheet from the bottom edge. It used to open as
 * the finger went down, so for a button low on the screen it came up under the finger and the same tap
 * chose the line it landed on: "Tick a stage" ticked, "Edit 1" never showed its choices, a deliverable's ⋯
 * added a revision round. Each opener here stands where the menu will be, and is pressed by a real finger
 * (the browser's own touch input): the menu opens and nothing in it is chosen.
 */
const { admin, owner } = USERS;
const phones = (info: TestInfo) => info.project.name.startsWith("mobile");

test.use({ storageState: storageStateFor("owner") });

type Chosen = { __chosen?: string[] };

/** Notes every menu line a click lands on. */
async function noteChoices(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const chosen: string[] = ((window as Chosen).__chosen = []);
    document.addEventListener(
      "click",
      (event) => {
        const line = (event.target as Element).closest?.('[role^="menuitem"]');
        if (line) chosen.push(line.textContent ?? "");
      },
      true,
    );
  });
}

/** A finger on `target`'s middle: down, held, up. Where it lifts can differ (a finger that slid off). */
async function finger(
  target: Locator,
  { hold = 80, lift }: { hold?: number; lift?: { x: number; y: number } } = {},
): Promise<{ x: number; y: number }> {
  const page = target.page();
  // A sheet on its way in is no place to press yet.
  await expect(target).toBeVisible();
  await animationsSettled(page);
  const box = (await target.boundingBox())!;
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const input = await page.context().newCDPSession(page);
  await input.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
  await page.waitForTimeout(hold);
  if (lift) {
    await input.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [lift] });
  }
  await input.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await input.detach();
  return point;
}

const menu = (page: Page) => page.getByRole("menu");

/**
 * The press opened the menu and chose nothing, though a line of it came up where the finger was. (A
 * header's ⋯ is `clear` of the sheet: it never reaches the top fifth of the screen.)
 */
async function onlyOpens(
  page: Page,
  opener: Locator,
  { hold = 80, clear = false }: { hold?: number; clear?: boolean } = {},
): Promise<void> {
  const point = await finger(opener, { hold });
  await expect(menu(page)).toBeVisible();
  // A choice made by the same press comes at once; it closes the menu.
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => (window as Chosen).__chosen), "the same tap chose").toEqual([]);
  await expect(menu(page)).toBeVisible();
  const under = await page.evaluate(
    ({ x, y }) => document.elementFromPoint(x, y)?.closest('[role^="menuitem"]')?.textContent,
    point,
  );
  if (!clear) expect(under, "a line of the menu stands where the finger was").toBeTruthy();
  await page.goBack();
  await expect(menu(page)).toHaveCount(0);
}

/** An Admin's client with a monthly project of three deliverables, four stages each. */
async function work(name: string): Promise<{ project: string; items: string[] }> {
  await removeClientFixture(name);
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  const client = await serviceInsert<{ id: string }>("clients", {
    org_id: org?.id,
    name,
    admin_id: await memberIdOf(admin.email),
  });
  await rpcAs(owner.email, owner.password, "client_activate", { client_id: client.id });
  const project = await rpcAs<string>(admin.email, admin.password, "project_create", {
    client_id: client.id,
    name: "One tap reels",
    recurrence: "monthly",
    stages: ["Script", "Shoot", "Edit", "Posted"],
    items: ["Reel 1", "Reel 2", "Reel 3"],
  });
  const items = await serviceSelect<{ id: string }>(
    `project_items?project_id=eq.${project}&select=id&order=position`,
  );
  // Each waits for another stage, so "Tick a stage" has a line for each.
  for (const [index, { id }] of items.entries()) {
    const stages = await serviceSelect<{ id: string }>(
      `project_item_stage_list?item_id=eq.${id}&select=id&order=position`,
    );
    for (const stage of stages.slice(0, index)) {
      await rpcAs(admin.email, admin.password, "item_stage_tick", {
        stage_id: stage.id,
        done: true,
      });
    }
  }
  return {
    project: `/clients/${client.id}/projects/${project}`,
    items: items.map(({ id }) => id),
  };
}

const stageCount = async (item: string) =>
  (
    await serviceSelect<{ done_at: string | null }>(
      `project_item_stage_list?item_id=eq.${item}&select=done_at`,
    )
  ).map((stage) => stage.done_at !== null);

test.describe("a phone's menu opens by one tap, and that tap chooses nothing", () => {
  test.skip(({ isMobile }) => !isMobile, "a laptop's menu stands beside its button");
  test.beforeEach(async ({ page }) => {
    await runInstalled(page);
    await noteChoices(page);
  });

  async function open(page: Page, path: string): Promise<void> {
    await page.goto(path);
    await hydrated(page);
    await expectSettled(page);
    // The menus' code comes after the page: from here each ⋯ is the real one, not its stand-in.
    await page.waitForLoadState("networkidle");
    // As on a phone whose notifications are on: no band over the bar.
    await page.addStyleTag({
      content: `[data-slot="push-banner"] { display: none !important }
        html { --app-push-h: 0px !important }`,
    });
  }

  test.describe("an Admin's", () => {
    // Select stands on the Admin's page; the Owner's is behind ⋯ (the calm Clients).
    test.use({ storageState: storageStateFor("admin") });

    test("a project's Select: Tick a stage and Edit show their choices", async ({ page }, info) => {
      const client = `One tap bar ${info.project.name}`;
      const { project, items } = await work(client);
      await open(page, project);
      await page.getByRole("button", { name: "Select", exact: true }).click();
      const boxes = page.locator('[data-slot="item-row"] [role="checkbox"]');
      for (let index = 0; index < 3; index += 1) await boxes.nth(index).click();
      const before = await Promise.all(items.map(stageCount));
      await onlyOpens(page, page.locator('[data-slot="bulk-tick"]'));
      await onlyOpens(page, page.locator('[data-slot="bulk-edit"]'));
      await onlyOpens(page, page.locator('[data-slot="bulk-edit"]'), { hold: 300 });
      expect(await Promise.all(items.map(stageCount)), "nothing was ticked").toEqual(before);

      // The tap that is meant: on a line of the open menu it ticks that stage, once, where it waits.
      await finger(page.locator('[data-slot="bulk-tick"]'));
      const line = page.getByRole("menuitem", { name: /^Tick Edit on / });
      await expect(line).toBeVisible();
      await animationsSettled(page);
      const meant = Number(/on (\d+)$/.exec(await line.innerText())?.[1]);
      await finger(line);
      await expect(page.getByText(/ticked Edit$/)).toBeVisible();
      await expect(menu(page)).toHaveCount(0);
      expect(await page.evaluate(() => (window as Chosen).__chosen?.length), "one choice").toBe(1);
      const count = (all: boolean[][]) => all.flat().filter(Boolean).length;
      expect(count(await Promise.all(items.map(stageCount))) - count(before)).toBe(meant);
      await removeClientFixture(client);
    });
  });

  test("a deliverable's ⋯, low under long notes: a tap, a long press, a finger that slides off", async ({
    page,
  }, info) => {
    const client = `One tap notes ${info.project.name}`;
    const { project, items } = await work(client);
    const id = items[0]!;
    await rpcAs(admin.email, admin.password, "item_update", {
      item_id: id,
      changes: { notes: "The first shot is the door, the logo comes last, no faces. ".repeat(30) },
    });
    await open(page, `${project}?item=${id}`);
    const more = page.locator('[data-slot="item-more"]');
    // Its middle where "Another revision round" comes: the fourth line from the bottom, 44 px each.
    await more.evaluate((button) => {
      let scroller = button.parentElement!;
      while (scroller.scrollHeight <= scroller.clientHeight) scroller = scroller.parentElement!;
      const box = button.getBoundingClientRect();
      scroller.scrollBy(0, box.top + box.height / 2 - (window.innerHeight - 12 - 3.5 * 44));
    });
    const before = await stageCount(id);
    await onlyOpens(page, more);
    await onlyOpens(page, more, { hold: 1200 });
    await finger(more, { lift: { x: 20, y: 120 } });
    await page.waitForTimeout(600);
    await expect(menu(page)).toHaveCount(0);
    expect(await stageCount(id), "no revision round came").toEqual(before);
    await removeClientFixture(client);
  });

  test("a task's ⋯ and a person's", async ({ page }, info) => {
    const crew = await memberIdOf(USERS.staff.email);
    const task = await rpcAs<string>(owner.email, owner.password, "task_create", {
      title: `One tap task ${info.project.name}`,
      description: null,
      task_type_id: await taskTypeId("Normal"),
      client_id: null,
      priority: "medium",
      due_at: istInstant(addISTDays(todayIST(), 20), "18:00"),
      assignee_ids: [crew],
      primary_owner_id: crew,
      approving_admin_id: null,
    });
    for (const [path, name] of [
      [`/tasks/${task}`, "Task actions"],
      [`/people/${crew}`, /^Actions for /],
    ] as const) {
      await open(page, path);
      const opener = page.getByRole("button", { name }).first();
      await onlyOpens(page, opener, { clear: true });
      // Greyed out, while something is saved: a finger's press still reaches the button, and opens nothing.
      await opener.evaluate((button: HTMLButtonElement) => (button.disabled = true));
      await finger(opener);
      await page.waitForTimeout(800);
      await expect(menu(page)).toHaveCount(0);
    }
    await rpcAs(owner.email, owner.password, "task_cancel", { task_id: task, reason: "A test's" });
  });

  test("a setting's row and a field's list open by the click: the tap chooses nothing there", async ({
    page,
  }) => {
    await open(page, "/settings/templates");
    const opener = page.getByRole("button", { name: /^Actions for / }).first();
    await opener.evaluate((button) => button.scrollIntoView({ block: "end" }));
    await finger(opener);
    const actions = page.getByRole("dialog");
    await expect(actions).toBeVisible();
    await page.waitForTimeout(600);
    await expect(actions.getByRole("button", { name: "Edit" })).toBeVisible();
    await page.goBack();
    await expect(actions).toHaveCount(0);

    await open(page, "/tasks");
    await page.getByRole("button", { name: "New task" }).click();
    const dialog = page.locator('[data-slot="task-form-dialog"]');
    const type = dialog.locator('[data-field="task-type"]');
    const before = await type.innerText();
    await finger(type);
    const sheet = page.locator('[data-slot="select-sheet"]');
    await expect(sheet).toBeVisible();
    await page.waitForTimeout(600);
    await expect(sheet).toBeVisible();
    await page.goBack();
    await expect(sheet).toHaveCount(0);
    await expect(type).toHaveText(before);
  });
});

test.describe("an Admin's Select, on a laptop", () => {
  test.use({ storageState: storageStateFor("admin") });

  test("a laptop's menu is as wide as its longest line: none breaks in two", async ({
    page,
  }, info) => {
    test.skip(phones(info), "the laptop's");
    const client = `One tap width ${info.project.name}`;
    const { project, items } = await work(client);
    await page.goto(project);
    await hydrated(page);
    await expectSettled(page);
    const broken = async () =>
      page.getByRole("menuitem").evaluateAll((lines) =>
        lines
          .filter((line) => {
            const words = document.createRange();
            words.selectNodeContents(line);
            const text = [...words.getClientRects()].filter(
              (box) => box.width > 0 && box.height < 30,
            );
            const tops = text.map((box) => box.top + box.height / 2);
            return Math.max(...tops) - Math.min(...tops) > 8;
          })
          .map((line) => line.textContent),
      );
    await page.getByRole("button", { name: "Select", exact: true }).click();
    const boxes = page.locator('[data-slot="item-row"] [role="checkbox"]');
    for (let index = 0; index < 2; index += 1) await boxes.nth(index).click();
    for (const slot of ["bulk-tick", "bulk-edit"]) {
      await page.locator(`[data-slot="${slot}"]`).click();
      await expect(menu(page)).toBeVisible();
      expect(await broken(), slot).toEqual([]);
      await page.keyboard.press("Escape");
      await expect(menu(page)).toHaveCount(0);
    }
    await page.goto(`${project}?item=${items[0]!}`);
    await hydrated(page);
    await page.locator('[data-slot="item-more"]').click();
    await expect(menu(page)).toBeVisible();
    expect(await broken(), "a deliverable's ⋯").toEqual([]);
    await expectNoHorizontalScroll(page);
    await removeClientFixture(client);
  });
});

test("from a laptop's width up a press opens the menu as it goes down", async ({ page }, info) => {
  test.skip(phones(info), "the laptop's");
  await page.goto(`/people/${await memberIdOf(USERS.staff.email)}`);
  await hydrated(page);
  await expectSettled(page);
  const opener = page.getByRole("button", { name: /^Actions for / }).first();
  await opener.hover();
  await page.mouse.down();
  await expect(menu(page)).toBeVisible();
  await page.mouse.up();
  await expect(menu(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await opener.focus();
  await page.keyboard.press("Enter");
  await expect(menu(page)).toBeVisible();
});

test.describe("a ⋯ menu that leaves slowly, as on a slow machine", () => {
  /** The menu fades out in 100 ms; on a slow machine the window it opened has the focus before that. */
  async function slowMenus(page: Page): Promise<void> {
    await hydrated(page);
    await expectSettled(page);
    await page.addStyleTag({
      content: `[data-slot="dropdown-menu-content"][data-state="closed"] { animation-duration: 700ms !important }`,
    });
  }

  /** The menu is gone and the focus is in `dialog`; on a laptop what is typed goes into `field`. */
  async function keepsFocus(dialog: Locator, field: Locator, isMobile: boolean): Promise<void> {
    const page = dialog.page();
    await expect(dialog).toBeVisible();
    await expect(menu(page)).toHaveCount(0);
    expect(
      await dialog.evaluate((window) => window.contains(document.activeElement)),
      "the focus is in the window once the menu is gone",
    ).toBe(true);
    if (isMobile) return;
    await expect(field).toBeFocused();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("typed");
    await expect(field).toHaveValue("typed");
  }

  test("the window it opened keeps the focus", async ({ page, isMobile }) => {
    await page.goto(`/people/${await memberIdOf(admin.email)}`);
    await slowMenus(page);
    await page
      .getByRole("button", { name: /^Actions for / })
      .first()
      .click();
    await page.getByRole("menuitem", { name: "Change sign-in email" }).click();
    const dialog = page.getByRole("dialog", { name: /^Change the sign-in for / });
    await keepsFocus(dialog, dialog.getByLabel("New address"), isMobile);
  });

  test("in a window: one it opened keeps the focus, a choice that opens none gives it back", async ({
    page,
    isMobile,
  }, info) => {
    const client = `Slow menu ${info.project.name}`;
    const { project, items } = await work(client);
    await page.goto(`${project}?item=${items[0]!}`);
    await slowMenus(page);
    const more = page.locator('[data-slot="item-more"]');

    await more.click();
    await phoneLooks(page);
    await page.getByRole("menuitem", { name: "Another revision round" }).click();
    await expect(page.getByText(/^Added Revision/)).toBeVisible();
    await expect(menu(page)).toHaveCount(0);
    await expect(more).toBeFocused();

    await more.click();
    await page.getByRole("menuitem", { name: "Save as template" }).click();
    const save = page.getByRole("dialog", { name: "Save as template" });
    await keepsFocus(save, save.getByLabel("Template name"), isMobile);
    await removeClientFixture(client);
  });
});
