import { type Locator, type Page, type TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";

import { addISTDays, istInstant, istWeekday, todayIST } from "../src/core/time";

import {
  expectNoHorizontalScroll,
  hydrated,
  memberIdOf,
  removeTasksTitled,
  rpcAs,
  runInstalled,
  signIn,
  taskTypeId,
  USERS,
} from "./helpers";

/**
 * The task page's layout (v5.0, owner 18 Dec 2026; the final task page, 22 Dec 2026): both sides
 * from a 50rem (800 px) content width, a container query; one column below it in the phone's order
 * (the action box tops the work); a phone's sticky bar. The Hand-in panel's v2 / v1 switch, the
 * Owner's row of stages and "Edit stages" are view controls: no history step, one back leaves the
 * task.
 */

const PASSWORD = "task-local-password";
const staffOf = (info: TestInfo) => `task-staff-${info.project.name}@maxoff.local`;

function workingDay(offset: number): string {
  let day = addISTDays(todayIST(), offset);
  while (istWeekday(day) === 0 || istWeekday(day) === 6) day = addISTDays(day, 1);
  return day;
}

/** A task the Owner approves, handed in twice: v1 sent back with a reason, v2 waiting. */
async function waitingSecondVersion(title: string, info: TestInfo): Promise<string> {
  const staffId = await memberIdOf(staffOf(info));
  const taskId = await rpcAs<string>(USERS.owner.email, USERS.owner.password, "task_create", {
    title,
    description: "The highlight reel.",
    task_type_id: await taskTypeId("Normal"),
    client_id: null,
    priority: "medium",
    due_at: istInstant(workingDay(30), "18:00"),
    assignee_ids: [staffId],
    primary_owner_id: staffId,
    approving_admin_id: null,
    stages: ["Shoot", "Edit"],
  });
  await rpcAs(staffOf(info), PASSWORD, "task_submit_done", { task_id: taskId, note: "First cut" });
  await rpcAs(USERS.owner.email, USERS.owner.password, "task_review", {
    task_id: taskId,
    decision: "rejected",
    reason: "Re-export the video",
  });
  await rpcAs(staffOf(info), PASSWORD, "task_submit_done", { task_id: taskId, note: "Second cut" });
  return taskId;
}

const now = (page: Page) => page.locator('[data-slot="task-now"]');
const panel = (page: Page) => page.locator('[data-slot="handin-card"]');
const details = (page: Page) => page.locator('aside[aria-label="Details"]');
const option = (page: Page, label: string) =>
  page.locator('[data-slot="handin-version-option"]', { hasText: label });

async function box(locator: Locator) {
  const found = await locator.boundingBox();
  expect(found, "it has a box").not.toBeNull();
  return found!;
}

test.describe("the task page's sides follow the content width", () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 768, "laptop widths; phones below");
  test.use({ storageState: { cookies: [], origins: [] } });

  test("both sides at 1280 and 1100; one column at 1024 and 900, the action box on top; resizing keeps the version shown", async ({
    page,
  }, info) => {
    const prefix = `Layout ${info.project.name} `;
    await removeTasksTitled(prefix);
    const taskId = await waitingSecondVersion(`${prefix}reel`, info);
    await page.setViewportSize({ width: 1280, height: 800 });
    await signIn(page, USERS.owner.email, USERS.owner.password);
    await page.goto(`/tasks/${taskId}`);
    await hydrated(page);

    // 1280, and 1100 with the sidebar open: the step heads the right side, beside the Hand-in
    // panel, over the conversation.
    let action = await box(now(page));
    let files = await box(panel(page));
    for (const width of [1280, 1100]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(now(page).getByRole("button", { name: "Approve" })).toBeVisible();
      await expect
        .poll(async () => (await box(now(page))).x - (await box(panel(page))).x)
        .toBeGreaterThan(400);
      action = await box(now(page));
      files = await box(panel(page));
      expect(action.x, "the step is right of the work").toBeGreaterThan(files.x + files.width);
      const chat = await box(page.locator('[data-slot="task-conversation"]'));
      expect(chat.y, "the conversation under the step").toBeGreaterThan(action.y + action.height);
      // Both of the reviewer's buttons fit on one line at the narrowest right side.
      const buttons = await now(page).getByRole("button").all();
      expect(buttons).toHaveLength(2);
      expect((await box(buttons[0]!)).y).toBe((await box(buttons[1]!)).y);
      await expectNoHorizontalScroll(page);
      await page.screenshot({ path: info.outputPath(`owner-waiting-${width}-light.png`) });
    }

    // The v1 the Owner sent back: its dot, then its reason pinned to it.
    await option(page, "v1").click();
    await expect(option(page, "v1")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator('[data-slot="handin-sent-back"]')).toContainText(
      "Changes requested by",
    );
    await expect(page.locator('[data-slot="handin-sent-back"]')).toContainText("on v1");

    for (const width of [1024, 900]) {
      await page.setViewportSize({ width, height: 800 });
      // One column: the action box tops the work, Details comes after it.
      await expect
        .poll(async () => Math.abs((await box(now(page))).x - (await box(panel(page))).x))
        .toBeLessThan(2);
      action = await box(now(page));
      files = await box(panel(page));
      expect(action.y + action.height, "the action box is above the panel").toBeLessThanOrEqual(
        files.y,
      );
      expect((await box(details(page))).y, "Details after the work").toBeGreaterThan(files.y);
      // A reflow, not a reload: the version chosen before is still the one shown.
      await expect(option(page, "v1")).toHaveAttribute("aria-pressed", "true");
      await expectNoHorizontalScroll(page);
      await page.screenshot({ path: info.outputPath(`owner-waiting-${width}-light.png`) });
      await info.attach(`owner-waiting-${width}-light`, {
        path: info.outputPath(`owner-waiting-${width}-light.png`),
        contentType: "image/png",
      });
    }
  });
});

test.describe("the task page on a phone, installed: the version switch and Edit stages add no history (v5.0 layout)", () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) >= 768, "phones (375, 430)");
  test.use({ storageState: { cookies: [], origins: [] } });

  test("v1, then the row of stages and Edit stages, then one back leaves the task; the switch is 44 px; the action is the sticky bar", async ({
    page,
  }, info) => {
    const prefix = `Layout back ${info.project.name} `;
    await removeTasksTitled(prefix);
    const taskId = await waitingSecondVersion(`${prefix}reel`, info);
    await runInstalled(page);
    await signIn(page, USERS.owner.email, USERS.owner.password);
    await page.goto("/tasks");
    await hydrated(page);
    await page.goto(`/tasks/${taskId}`);
    await hydrated(page);

    // The role's action is the sticky bar at the foot of the screen.
    const approve = page.getByRole("button", { name: "Approve", exact: true });
    await expect(approve).toBeVisible();
    const viewport = page.viewportSize();
    expect((await box(approve)).y).toBeGreaterThan((viewport?.height ?? 800) / 2);

    // The Hand-in panel leads the Work view.
    await expect(panel(page)).toBeVisible();
    await page.screenshot({
      path: info.outputPath("owner-waiting-phone-light.png"),
      fullPage: true,
    });
    // 44 px on a phone (measured on the option not just pressed: a press scales it for a moment).
    expect(Math.round((await box(option(page, "v2"))).height)).toBeGreaterThanOrEqual(44);
    await option(page, "v1").click();
    await expect(option(page, "v1")).toHaveAttribute("aria-pressed", "true");

    await page.locator('[data-slot="task-stages"] summary').click();
    await page.getByRole("button", { name: "Edit stages" }).click();
    await expect(page.getByRole("button", { name: "Done editing" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Add stage" })).toBeVisible();

    // Neither added a history step: one back leaves the task.
    await page.goBack();
    await expect(page).toHaveURL(/\/tasks$/);
  });
});
