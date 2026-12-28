import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import {
  animationsSettled,
  chooseTaskType,
  expectBackStack,
  expectSheetAboveKeyboard,
  hydrated,
  openKeyboard,
  openMoreOptions,
  storageStateFor,
} from "./helpers";

/**
 * Bottom sheets follow the on-screen keyboard (ARCHITECTURE §14.1, owner's phone walk of phase 7,
 * 2026-10-09: the keyboard opened over the sheet and hid the field being typed in). The fix is in
 * the shared primitives (`core/ui/viewport/keyboard-lift`), so this checks the Crew's two most
 * used form sheets, both `Dialog`s, at 375 and 430 px; `client-work.spec` checks the `Sheet`s
 * (the item list, the default stages, the item's editor) and a reason dialog, and
 * `task-page.spec` the task's Chat composer, which places itself. The keyboard is the
 * `visualViewport` stand-in (`openKeyboard`): it only opens the dialogs, nothing is sent.
 */

test.use({ storageState: storageStateFor("staff") });

test.beforeEach(({}, info) => {
  test.skip(info.project.name === "desktop", "a bottom sheet is the phone's, 375 and 430");
});

test("Request leave: the reason stays above the keyboard", async ({ page }) => {
  await page.goto("/leave");
  await hydrated(page);
  await page.getByRole("button", { name: "Request leave" }).click();
  const dialog = page.getByRole("dialog", { name: "Request leave" });
  await expect(dialog).toBeVisible();
  await expectSheetAboveKeyboard(page, dialog, dialog.getByLabel("Reason (optional)"));
  await expectSheetAboveKeyboard(page, dialog, dialog.getByLabel("First day"));
  await expectBackStack(page, [{ closes: dialog, url: /\/leave$/ }]);
});

test("Add expense: what it was for stays above the keyboard", async ({ page }) => {
  await page.goto("/leave/expenses");
  await hydrated(page);
  await page.getByRole("button", { name: "Add expense" }).click();
  const dialog = page.locator('[data-slot="expense-claim-dialog"]');
  await expect(dialog).toBeVisible();
  await expectSheetAboveKeyboard(page, dialog, dialog.getByLabel("What was it for?"));
  await expectSheetAboveKeyboard(page, dialog, dialog.getByLabel("Amount (₹)"));
  await expectBackStack(page, [{ closes: dialog, url: /\/leave\/expenses$/ }]);
});

test.describe("Add stage low in a sheet, its buttons pinned at the foot", () => {
  test.use({ storageState: storageStateFor("owner") });

  /** The keyboard comes up after the tap that asked for it: the new stage stands above the pinned buttons. */
  async function addsInSight(page: Page, sheet: Locator) {
    const add = sheet.getByRole("button", { name: "Add stage" });
    const foot = sheet.locator('[data-slot="dialog-footer"]');
    await animationsSettled(page);
    // Just above the pinned buttons, so the first row lands low in the sheet; after it, nothing is scrolled.
    await add.evaluate((button) => {
      const layer = button.closest<HTMLElement>('[role="dialog"]')!;
      const pinned = layer.querySelector('[data-slot="dialog-footer"]')!.getBoundingClientRect();
      layer.scrollTop += button.getBoundingClientRect().bottom - pinned.top + 4;
    });
    for (const stage of [1, 2, 3]) {
      const tapped = (await add.boundingBox())!;
      await page.mouse.click(tapped.x + tapped.width / 2, tapped.y + 8);
      if (stage === 1) await openKeyboard(page, 320);
      const field = sheet.getByLabel(`Stage ${stage}`, { exact: true });
      await expect(field).toBeFocused();
      await animationsSettled(page);
      await expect
        .poll(async () => {
          const [at, below, pinned] = await Promise.all([
            field.boundingBox(),
            add.boundingBox(),
            foot.boundingBox(),
          ]);
          return at!.y + at!.height <= pinned!.y && below!.y + below!.height <= pinned!.y;
        }, `Stage ${stage} and Add stage above the buttons`)
        .toBe(true);
      await expect(field).toBeInViewport({ ratio: 1 });
      await page.keyboard.type("Cut");
    }
  }

  test("New task", async ({ page }) => {
    await page.goto("/tasks");
    await hydrated(page);
    await page.getByRole("button", { name: "New task" }).click();
    const sheet = page.locator('[data-slot="task-form-dialog"]');
    await chooseTaskType(page, sheet, "Normal");
    await openMoreOptions(sheet);
    await addsInSight(page, sheet);
  });

  test("New task's description: the line being typed stands above them", async ({ page }) => {
    await page.goto("/tasks");
    await hydrated(page);
    await page.getByRole("button", { name: "New task" }).click();
    const sheet = page.locator('[data-slot="task-form-dialog"]');
    await chooseTaskType(page, sheet, "Normal");
    await openMoreOptions(sheet);
    const field = sheet.getByLabel("Description");
    const foot = sheet.locator('[data-slot="dialog-footer"]');
    await field.click();
    await openKeyboard(page, 320);
    for (let line = 1; line <= 8; line += 1) {
      await page.keyboard.type(`Line ${line}`);
      await animationsSettled(page);
      // The caret stands in the field's last line; below it are only the padding and the border.
      await expect
        .poll(async () => {
          const [at, pinned] = await Promise.all([field.boundingBox(), foot.boundingBox()]);
          return pinned!.y - (at!.y + at!.height - 12);
        }, `line ${line} above the buttons`)
        .toBeGreaterThanOrEqual(0);
      if (line < 8) await page.keyboard.press("Enter");
    }
  });

  test("a description taller than what the keyboard leaves stays where it was tapped", async ({
    page,
  }) => {
    await page.goto("/tasks");
    await hydrated(page);
    await page.getByRole("button", { name: "New task" }).click();
    const sheet = page.locator('[data-slot="task-form-dialog"]');
    await chooseTaskType(page, sheet, "Normal");
    await openMoreOptions(sheet);
    const field = sheet.getByLabel("Description");
    const scrolled = () => sheet.evaluate((layer) => layer.scrollTop);
    // A tap in its middle moves nothing, nor does the keyboard growing by a strip.
    await field.fill(Array.from({ length: 24 }, (_, line) => `Line ${line + 1}`).join("\n"));
    await field.evaluate((box) => {
      (box as HTMLElement).blur();
      const layer = box.closest<HTMLElement>('[role="dialog"]')!;
      layer.scrollTop += box.getBoundingClientRect().top - layer.getBoundingClientRect().top + 160;
    });
    const box = (await field.boundingBox())!;
    const view = (await sheet.boundingBox())!;
    expect(box.height, "it grows with its words").toBeGreaterThan(400);
    const before = await scrolled();
    await page.mouse.click(box.x + 40, view.y + 100);
    await expect(field).toBeFocused();
    for (const cover of [320, 364]) {
      await openKeyboard(page, cover);
      await animationsSettled(page);
      expect(await scrolled(), `the keyboard at ${cover} px`).toBe(before);
    }
  });

  test("a task template", async ({ page }) => {
    await page.goto("/settings/templates#tasks");
    await hydrated(page);
    await page.locator('[data-slot="add-template"]:visible').click();
    const sheet = page.getByRole("dialog", { name: "Add a template" });
    await expect(sheet).toBeVisible();
    await addsInSight(page, sheet);
  });
});
