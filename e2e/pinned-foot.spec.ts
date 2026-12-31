import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import {
  animationsSettled,
  chooseTaskType,
  hydrated,
  openMoreOptions,
  storageStateFor,
} from "./helpers";

/**
 * A window's buttons pinned at its foot cover what scrolls under them, with no keyboard on the screen too: a laptop, or
 * a phone with a keyboard of its own (the owner's walk of v5.1.1, 28 Dec 2026: the stage just added stood half behind
 * them). `sheet-keyboard.spec` has the same with the on-screen keyboard.
 */
test.use({ storageState: storageStateFor("owner") });

/** The windows of the walk; the phone projects keep their own. */
const SIZES = {
  desktop: [
    { width: 1280, height: 656 },
    { width: 500, height: 650 },
  ],
} as const;
const sizesOf = (name: string) => (name === "desktop" ? SIZES.desktop : [null]);

const footOf = (layer: Locator) => layer.locator('[data-slot="dialog-footer"]');
const scrolled = (layer: Locator) => layer.evaluate((el) => el.scrollTop);

/** The whole field (or "Add stage") above the buttons, with the room between, or in the window where none are pinned. */
async function standsClear(layer: Locator, field: Locator, pinned: boolean) {
  await expect
    .poll(async () => {
      const [at, foot] = await Promise.all([field.boundingBox(), footOf(layer).boundingBox()]);
      return pinned ? Math.round(foot!.y - (at!.y + at!.height)) : 12;
    }, "room above the buttons")
    .toBeGreaterThanOrEqual(12);
  await expect(field).toBeInViewport({ ratio: 1 });
}

/** "Add stage" half under the pinned buttons, as the walk had it (or the end of the window, none pinned); twice. */
async function addsTwice(page: Page, layer: Locator, first: number, pinned: boolean) {
  for (const stage of [first, first + 1]) {
    await layer
      .getByRole("button", { name: "Add stage" })
      .evaluate((button: HTMLElement, under) => {
        const box = button.closest<HTMLElement>('[role="dialog"]')!;
        if (under) {
          const foot = box.querySelector('[data-slot="dialog-footer"]')!.getBoundingClientRect();
          const mine = button.getBoundingClientRect();
          box.scrollTop += mine.top + mine.height / 2 - foot.top;
        } else box.scrollTo(0, box.scrollHeight);
        button.click();
      }, pinned);
    const field = layer.getByLabel(`Stage ${stage}`, { exact: true });
    await expect(field).toBeFocused();
    await animationsSettled(page);
    await standsClear(layer, field, pinned);
    await page.keyboard.type("Cut");
  }
}

async function newTask(page: Page): Promise<Locator> {
  await page.goto("/tasks");
  await hydrated(page);
  await page.getByRole("button", { name: "New task" }).click();
  const layer = page.locator('[data-slot="task-form-dialog"]');
  await chooseTaskType(page, layer, "Normal");
  await openMoreOptions(layer);
  await animationsSettled(page);
  return layer;
}

for (const at of [0, 1]) {
  test.describe(at === 0 ? "the first size" : "a narrow laptop window", () => {
    test.beforeEach(async ({ page }, info) => {
      const sizes = sizesOf(info.project.name);
      test.skip(at >= sizes.length, "a phone has one size");
      const size = sizes[at];
      if (size) await page.setViewportSize(size);
    });

    test("New task: a stage added low in it stands above the buttons", async ({ page }) => {
      await addsTwice(page, await newTask(page), 1, true);
    });

    test("New task: stage after stage with no scrolling, the field and Add stage in sight; a tap into one moves nothing", async ({
      page,
    }) => {
      const layer = await newTask(page);
      const add = layer.getByRole("button", { name: "Add stage" });
      // Its lower part just under the buttons, so the first stage lands low.
      await add.evaluate((button) => {
        const box = button.closest<HTMLElement>('[role="dialog"]')!;
        const foot = box.querySelector('[data-slot="dialog-footer"]')!.getBoundingClientRect();
        box.scrollTop += button.getBoundingClientRect().bottom - foot.top - 4;
      });
      for (const stage of [1, 2, 3, 4]) {
        // A tap where the button stands, nothing scrolled for it.
        const at = (await add.boundingBox())!;
        await page.mouse.click(at.x + at.width / 2, at.y + 8);
        const field = layer.getByLabel(`Stage ${stage}`, { exact: true });
        await expect(field).toBeFocused();
        await animationsSettled(page);
        await standsClear(layer, field, true);
        await standsClear(layer, add, true);
        await page.keyboard.type("Cut");
      }
      // Down so far that the last field is whole and the button under it is not: tapped, all stays.
      const last = layer.getByLabel("Stage 4", { exact: true });
      await layer.getByLabel("Stage 3", { exact: true }).focus();
      await last.evaluate((input) => {
        const box = input.closest<HTMLElement>('[role="dialog"]')!;
        const foot = box.querySelector('[data-slot="dialog-footer"]')!.getBoundingClientRect();
        box.scrollTop += input.getBoundingClientRect().bottom - foot.top + 14;
      });
      const before = await scrolled(layer);
      const at = (await last.boundingBox())!;
      await page.mouse.click(at.x + 40, at.y + at.height / 2);
      await expect(last).toBeFocused();
      expect(await scrolled(layer)).toBe(before);
    });

    test("New task: the last stage the list takes, its button gone: the field stands above the buttons", async ({
      page,
    }) => {
      const layer = await newTask(page);
      const add = layer.getByRole("button", { name: "Add stage" });
      let stage = 0;
      while (await add.isVisible()) {
        stage += 1;
        await add.click();
        await expect(layer.getByLabel(`Stage ${stage}`, { exact: true })).toBeFocused();
      }
      await animationsSettled(page);
      await standsClear(layer, layer.getByLabel(`Stage ${stage}`, { exact: true }), true);
    });

    test("New task: too low a window for both: the field is the one in sight", async ({ page }) => {
      const layer = await newTask(page);
      const add = layer.getByRole("button", { name: "Add stage" });
      await add.evaluate((button: HTMLElement) => button.click());
      const foot = (await footOf(layer).boundingBox())!;
      const whole = (await layer.boundingBox())!;
      // What is left above the buttons takes a field and its room, not the button as well.
      await layer.evaluate(
        (box, height) => (box.style.maxHeight = `${height}px`),
        whole.y + whole.height - foot.y + 80,
      );
      await add.evaluate((button: HTMLElement) => button.click());
      const field = layer.getByLabel("Stage 2", { exact: true });
      await expect(field).toBeFocused();
      await expect
        .poll(async () => {
          const [at, view, pinned] = await Promise.all([
            field.boundingBox(),
            layer.boundingBox(),
            footOf(layer).boundingBox(),
          ]);
          return at!.y >= view!.y - 1 && at!.y + at!.height <= pinned!.y;
        })
        .toBe(true);
    });

    test("New task: Tab into a field behind the buttons brings it out whole", async ({ page }) => {
      const layer = await newTask(page);
      const add = layer.getByRole("button", { name: "Add stage" });
      await add.evaluate((button: HTMLElement) => button.click());
      const field = layer.getByLabel("Stage 1", { exact: true });
      const before = layer.getByLabel("Description");
      await before.focus();
      // The field's upper half shows, the lower one lies behind the buttons.
      await field.evaluate((input) => {
        const box = input.closest<HTMLElement>('[role="dialog"]')!;
        const foot = box.querySelector('[data-slot="dialog-footer"]')!.getBoundingClientRect();
        const mine = input.getBoundingClientRect();
        box.scrollTop += mine.top + mine.height / 2 - foot.top;
      });
      for (let step = 0; step < 12; step += 1) {
        if (await field.evaluate((input) => input === document.activeElement)) break;
        await page.keyboard.press("Tab");
      }
      await expect(field).toBeFocused();
      await standsClear(layer, field, true);
    });

    test("New task: the pinned buttons themselves move nothing, tapped into sight or reached by Tab", async ({
      page,
    }) => {
      const layer = await newTask(page);
      const cancel = footOf(layer).getByRole("button", { name: "Cancel" });
      await layer.getByLabel("Title").focus();
      await layer.evaluate((box) => (box.scrollTop = 40));
      expect(await scrolled(layer)).toBe(40);
      await cancel.focus();
      expect(await scrolled(layer), "the cursor on it").toBe(40);
      await cancel.scrollIntoViewIfNeeded();
      expect(await scrolled(layer), "brought into sight").toBe(40);
      await page.keyboard.press("Tab");
      await page.keyboard.press("Shift+Tab");
      await expect(cancel).toBeFocused();
      expect(await scrolled(layer), "by Tab and back").toBe(40);
    });

    test("New task: a field in sight is focused where it stands", async ({ page }) => {
      const layer = await newTask(page);
      const field = layer.getByLabel("Description");
      await field.fill(Array.from({ length: 24 }, (_, line) => `Line ${line + 1}`).join("\n"));
      await field.evaluate((box) => {
        (box as HTMLElement).blur();
        const dialog = box.closest<HTMLElement>('[role="dialog"]')!;
        dialog.scrollTop +=
          box.getBoundingClientRect().top - dialog.getBoundingClientRect().top + 160;
      });
      const before = await scrolled(layer);
      expect(before).toBeGreaterThan(0);
      const box = (await field.boundingBox())!;
      const view = (await layer.boundingBox())!;
      await page.mouse.click(box.x + 40, view.y + 100);
      await expect(field).toBeFocused();
      expect(await scrolled(layer)).toBe(before);
    });

    test("a stage preset, its buttons not pinned: whole in the window", async ({ page }) => {
      await page.goto("/settings/templates");
      await hydrated(page);
      await page.getByRole("button", { name: "Add preset" }).click();
      const preset = page.getByRole("dialog", { name: "Add a stage preset" });
      await expect(preset).toBeVisible();
      await animationsSettled(page);
      await addsTwice(page, preset, 2, false);
      await addsTwice(page, preset, 4, false);
      await addsTwice(page, preset, 6, false);
      await addsTwice(page, preset, 8, false);
    });

    test("a task template: the same button", async ({ page }) => {
      await page.goto("/settings/templates#tasks");
      await hydrated(page);
      await page.locator('[data-slot="add-template"]:visible').click();
      const template = page.getByRole("dialog", { name: "Add a template" });
      await expect(template).toBeVisible();
      await animationsSettled(page);
      const pinned = await footOf(template).evaluate(
        (foot) => getComputedStyle(foot).position === "sticky",
      );
      await addsTwice(page, template, 1, pinned);
      await addsTwice(page, template, 3, pinned);
      await addsTwice(page, template, 5, pinned);
    });
  });
}
