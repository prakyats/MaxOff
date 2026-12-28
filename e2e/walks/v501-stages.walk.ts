import { expect, type Locator, test, type TestInfo } from "@playwright/test";

import {
  animationsSettled,
  chooseTaskType,
  hydrated,
  openMoreOptions,
  scrollByHand,
  templatesTab,
} from "../helpers";
import { asMember } from "./as-member";
import { HOME, justLooking } from "./role";
import { LONG_PERSON, personId } from "./v501";

/**
 * v5.0.1's step 6 after its mend (28 Dec 2026), on the branch preview, as `owner`: four stages in a row with nothing
 * scrolled between, at 1280 x 656, 500 x 650 and 375; then step 8 at 375 and a look at step 1's window. It only cancels.
 */
const isPhone = (info: TestInfo) => info.project.name.startsWith("phone");
const walked = (info: TestInfo, what: string) =>
  process.stdout.write(`walk [${info.project.name}] ${what}\n`);

for (const size of [{ width: 1280, height: 656 }, { width: 500, height: 650 }, null])
  test(`6: four stages in a row, ${size ? `${size.width} x ${size.height}` : "a phone"}`, async ({
    page,
  }, info) => {
    test.skip(isPhone(info) !== (size === null), "the other project's size");
    if (size) await page.setViewportSize(size);
    const press = (target: Locator) => (isPhone(info) ? target.tap() : target.click());
    await page.goto("/tasks");
    await hydrated(page);
    await justLooking(page);
    await press(page.getByRole("button", { name: "New task" }).filter({ visible: true }).first());
    const form = page.locator('[data-slot="task-form-dialog"]');
    await chooseTaskType(page, form, "Normal");
    await openMoreOptions(form);
    await animationsSettled(page);
    const add = form.getByRole("button", { name: "Add stage" });
    const foot = form.locator('[data-slot="dialog-footer"]');
    await scrollByHand(page, add);
    // Half under the pinned buttons, as the owner's walk had it.
    await add.evaluate((button) => {
      const box = button.closest<HTMLElement>('[role="dialog"]')!;
      const pinned = box.querySelector('[data-slot="dialog-footer"]')!.getBoundingClientRect();
      const mine = button.getBoundingClientRect();
      box.scrollTop += mine.top + mine.height / 2 - pinned.top;
    });
    const seen: string[] = [];
    for (const [index, word] of ["Cut", "Edit", "Sound", "Check"].entries()) {
      const at = (await add.boundingBox())!;
      const point = { x: at.x + at.width / 2, y: at.y + 8 };
      await (isPhone(info)
        ? page.touchscreen.tap(point.x, point.y)
        : page.mouse.click(point.x, point.y));
      const field = form.getByLabel(`Stage ${index + 1}`, { exact: true });
      await expect(field).toBeFocused();
      await page.keyboard.type(word);
      await expect(field).toHaveValue(word);
      await animationsSettled(page);
      const boxes = await Promise.all([field, add, foot].map((one) => one.boundingBox()));
      const [one, button, pinned] = boxes.map((box) => box!);
      const room = (box: { y: number; height: number }) => pinned!.y - box.y - box.height;
      seen.push(`${Math.round(room(one!))}/${Math.round(room(button!))}`);
      expect(room(one!)).toBeGreaterThanOrEqual(12);
      expect(room(button!)).toBeGreaterThanOrEqual(12);
    }
    await info.attach("four stages", {
      body: await page.screenshot(),
      contentType: "image/png",
    });
    await press(form.getByRole("button", { name: "Cancel" }));
    await press(page.getByRole("button", { name: "Discard task" }));
    await expect(form).toBeHidden();
    walked(info, `6. field/button above the foot, px: ${seen.join(" ")}`);
  });

test("8: a stage preset, Add stage", async ({ page }, info) => {
  test.skip(!isPhone(info), "once, at 375");
  await page.goto("/settings/templates");
  await hydrated(page);
  await justLooking(page);
  await templatesTab(page, "presets");
  await page.locator('[data-slot="add-stage-preset"]').tap();
  const form = page.getByRole("dialog", { name: "Add a stage preset" });
  await scrollByHand(page, form.getByRole("button", { name: "Add stage" }));
  await form.getByRole("button", { name: "Add stage" }).tap();
  const field = form.getByLabel("Stage 2", { exact: true });
  await expect(field).toBeFocused();
  await expect(field).toBeInViewport({ ratio: 1 });
  await scrollByHand(page, form.getByRole("button", { name: "Cancel" }));
  await form.getByRole("button", { name: "Cancel" }).tap();
  await expect(form).toBeHidden();
  walked(info, "8. the cursor is in the new stage; nothing saved");
});

test("1: Deactivate with a long name, looked at", async ({ page }, info) => {
  test.skip(isPhone(info), "a laptop's window");
  await page.goto(HOME);
  await hydrated(page);
  await justLooking(page);
  const api = await asMember(page);
  await page.goto(`/people/${await personId(api, LONG_PERSON)}`);
  await hydrated(page);
  await page
    .getByRole("button", { name: /^Actions for / })
    .first()
    .click();
  await animationsSettled(page);
  await page.getByRole("menuitem", { name: "Deactivate", exact: true }).click();
  const layer = page
    .getByRole("dialog", { name: /^Deactivate / })
    .or(page.getByRole("alertdialog", { name: /^Deactivate / }));
  await expect(layer).toBeVisible();
  await expect(layer.locator('[data-slot$="-loading"]')).toHaveCount(0);
  await animationsSettled(page);
  await expect(layer.getByRole("button", { name: /^Deactivate / })).toBeInViewport({ ratio: 1 });
  await expect(layer.getByRole("button", { name: "Cancel" })).toBeInViewport({ ratio: 1 });
  expect(await layer.evaluate((one) => one.scrollWidth - one.clientWidth)).toBe(0);
  await layer.getByRole("button", { name: "Cancel" }).click();
  await expect(layer).toBeHidden();
  walked(info, "1. the long name stands inside the window, Cancel beside it");
});
