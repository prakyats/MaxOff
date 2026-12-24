import { type Page } from "@playwright/test";

import { addISTDays, istInstant, todayIST } from "../src/core/time";
import { expect, test } from "./fixtures";
import {
  animationsSettled,
  hydrated,
  memberIdOf,
  removeTasksTitled,
  rpcAs,
  storageStateFor,
  taskTypeId,
  USERS,
} from "./helpers";

/**
 * The select (owner decision 2026-09-27, 3B review, ARCHITECTURE §14.1): below 768px it opens a
 * nested bottom sheet titled with the field's label (48px rows, a ✓ on the current value, a tap
 * picks and closes, swipe-down closes without a change), over a dialog as its own layer; from
 * 768px up it is a popper below the trigger, at the trigger's width or as wide as its longest line. The installed back order
 * (sheet, then dialog) is in `back-gesture.spec.ts`. Opens the leave form without sending it.
 */
test.use({ storageState: storageStateFor("staff") });

async function openLeaveForm(page: Page) {
  await page.goto("/leave");
  await hydrated(page);
  await page.getByRole("button", { name: "Request leave" }).click();
  const dialog = page.getByRole("dialog", { name: "Request leave" });
  await expect(dialog).toBeVisible();
  return { dialog, trigger: dialog.getByRole("combobox", { name: "Kind of leave" }) };
}

/** A real touch drag (the phone projects have touch), through the DevTools protocol. */
async function touchDrag(page: Page, x: number, y: number, by: number) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let step = 1; step <= 8; step += 1) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x, y: y + (by * step) / 8 }],
    });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

test.describe("on a phone: a nested bottom sheet", () => {
  test.skip(({ isMobile }) => !isMobile, "the sheet is the phone layout");

  test("titled by the label, 48px rows, ✓ on the value; a tap picks and closes", async ({
    page,
  }) => {
    const { dialog, trigger } = await openLeaveForm(page);
    const before = (await trigger.textContent())?.trim() ?? "";
    await trigger.click();

    const sheet = page.locator('[data-slot="select-sheet"]');
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("heading", { name: "Kind of leave" })).toBeVisible();
    // Docked to the bottom edge of the screen, once it has slid in.
    await expect
      .poll(async () => {
        const box = (await sheet.boundingBox())!;
        return Math.round(box.y + box.height);
      })
      .toBe(page.viewportSize()!.height);

    const options = sheet.getByRole("option");
    expect(await options.count()).toBeGreaterThanOrEqual(2);
    for (const option of await options.all()) {
      expect((await option.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    }
    const current = sheet.getByRole("option", { name: before, exact: true });
    await expect(current).toHaveAttribute("aria-selected", "true");
    await expect(current.locator('[data-slot="select-sheet-check"]')).toBeVisible();

    await sheet.getByRole("option", { name: "Half day", exact: true }).click();
    await expect(sheet).toBeHidden();
    await expect(trigger).toHaveText("Half day");
    // The dialog under it stays, with the field the choice brings.
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("Date")).toBeVisible();
  });

  test("swipe-down closes the sheet and changes nothing", async ({ page }) => {
    const { dialog, trigger } = await openLeaveForm(page);
    const before = (await trigger.textContent())?.trim() ?? "";
    await trigger.click();
    const sheet = page.locator('[data-slot="select-sheet"]');
    const title = sheet.getByRole("heading", { name: "Kind of leave" });
    await expect(title).toBeVisible();
    // It comes up from the foot of the phone: the title's place is read once it stands.
    await animationsSettled(page);

    // A short slow pull springs back.
    const start = (await title.boundingBox())!;
    const x = start.x + start.width / 2;
    const y = start.y + start.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 30, { steps: 6 });
    await page.waitForTimeout(400);
    await page.mouse.up();
    await expect(sheet).toBeVisible();

    // A long pull closes it, by touch from the title...
    await touchDrag(page, x, y, 160);
    await expect(sheet).toBeHidden();
    await expect(trigger).toHaveText(before);
    await expect(dialog).toBeVisible();

    // ...and from a row, which it never picks.
    await trigger.click();
    const row = sheet.getByRole("option", { name: "Half day", exact: true });
    await expect(row).toBeVisible();
    await animationsSettled(page);
    const at = (await row.boundingBox())!;
    await touchDrag(page, at.x + at.width / 2, at.y + at.height / 2, 200);
    await expect(sheet).toBeHidden();
    await expect(trigger).toHaveText(before);
  });
  test("fits the phone at 130% and 200% system text", async ({ page }) => {
    const { trigger } = await openLeaveForm(page);
    const sheet = page.locator('[data-slot="select-sheet"]');
    for (const scale of [130, 200]) {
      await page.evaluate((percent) => {
        document.documentElement.style.fontSize = `${percent}%`;
      }, scale);
      await trigger.click();
      await expect(sheet.getByRole("heading", { name: "Kind of leave" })).toBeVisible();
      const wide = await sheet.evaluate((element) =>
        [...element.querySelectorAll<HTMLElement>("*")]
          .filter(
            (el) => el.getBoundingClientRect().right > document.documentElement.clientWidth + 1,
          )
          .map((el) => el.tagName.toLowerCase()),
      );
      expect(wide, `nothing in the sheet reaches past the edge at ${scale}%`).toEqual([]);
      await page.keyboard.press("Escape");
      await expect(sheet).toBeHidden();
    }
  });
});

test.describe("from 768px: a popper below the trigger", () => {
  test.skip(({ isMobile }) => isMobile, "the popper is the desktop layout");

  test("at the trigger's width, under it, and never a sheet", async ({ page }) => {
    const { trigger } = await openLeaveForm(page);
    await trigger.click();
    const list = page.getByRole("listbox");
    await expect(list).toBeVisible();
    await expect(page.locator('[data-slot="select-sheet"]')).toHaveCount(0);

    const content = page.locator('[data-slot="select-content"]');
    // An open list hides the dialog from the accessibility tree, so the trigger is found by its
    // slot; both boxes are read once the dialog's and the list's opening zoom has settled.
    const box = page.locator('[role="dialog"] [data-slot="select-trigger"]');
    await expect
      .poll(async () => {
        const at = (await box.boundingBox())!;
        const list = (await content.boundingBox())!;
        return {
          below: list.y >= at.y + at.height,
          sameWidth: Math.abs(list.width - at.width) <= 1,
          sameLeft: Math.abs(list.x - at.x) <= 1,
        };
      })
      .toEqual({ below: true, sameWidth: true, sameLeft: true });

    await page.getByRole("option", { name: "Half day", exact: true }).click();
    await expect(list).toBeHidden();
    await expect(trigger).toHaveText("Half day");
  });

  test("a narrow filter's list is as wide as its longest line: none breaks in two", async ({
    page,
  }, info) => {
    // The owner's walk, 24 Dec 2026: "With the reviewers" and "Changes requested" stood on two lines.
    // Without a task the page draws no filters: the person has one of the test's own.
    const { owner, staff } = USERS;
    const title = `Narrow filter ${info.project.name}`;
    await removeTasksTitled(title);
    const crew = await memberIdOf(staff.email);
    await rpcAs(owner.email, owner.password, "task_create", {
      title,
      description: null,
      task_type_id: await taskTypeId("Normal"),
      client_id: null,
      priority: "medium",
      due_at: istInstant(addISTDays(todayIST(), 20), "18:00"),
      assignee_ids: [crew],
      primary_owner_id: crew,
      approving_admin_id: null,
    });
    try {
      await page.goto("/tasks/all");
      await hydrated(page);
      const filter = page.getByRole("combobox", { name: "State" });
      await filter.click();
      await expect(page.getByRole("option", { name: "With the reviewers" })).toBeVisible();
      const lines = await page
        .getByRole("option")
        .evaluateAll((options) => options.map((option) => option.getBoundingClientRect().height));
      expect(lines.length).toBeGreaterThan(5);
      expect(new Set(lines.map(Math.round)).size, `one height: ${lines.join(", ")}`).toBe(1);
      const [list, box] = [
        (await page.locator('[data-slot="select-content"]').boundingBox())!,
        (await page.locator('[data-slot="select-trigger"]').first().boundingBox())!,
      ];
      expect(list.width).toBeGreaterThanOrEqual(box.width - 1);
      expect(list.x + list.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    } finally {
      await removeTasksTitled(title);
    }
  });
});
