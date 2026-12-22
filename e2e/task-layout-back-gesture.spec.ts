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
  uploadsReady,
  USERS,
} from "./helpers";

/**
 * The task page's layout (v5.0, owner 18 Dec 2026; the final task page, 22 Dec 2026): both sides
 * from a 50rem (800 px) content width, a container query; one column below it in the phone's order
 * (the action box tops the work); a phone's sticky bar. The version handed in before opens in the
 * Uploads panel, a layer back closes; the Owner's row of stages and "Edit stages" are view controls:
 * no history step, one back leaves the task.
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
const uploads = (page: Page) => page.locator('[data-slot="uploads-place"]');
/** What was handed in before, one quiet row. */
const earlier = (page: Page) => uploads(page).locator('[data-slot="uploads-version"]');
/** The Owner's checklist: one row that opens. */
const stages = (page: Page) => page.locator('[data-slot="task-stages"] details');
const details = (page: Page) => page.locator('aside[aria-label="Details"]');

async function box(locator: Locator) {
  const found = await locator.boundingBox();
  expect(found, "it has a box").not.toBeNull();
  return found!;
}

test.describe("the task page's sides follow the content width", () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 768, "laptop widths; phones below");
  test.use({ storageState: { cookies: [], origins: [] } });

  test("both sides at 1280 and 1100; one column at 1024 and 900, the action box on top; resizing keeps what was opened", async ({
    page,
  }, info) => {
    const prefix = `Layout ${info.project.name} `;
    await removeTasksTitled(prefix);
    const taskId = await waitingSecondVersion(`${prefix}reel`, info);
    await page.setViewportSize({ width: 1280, height: 800 });
    await signIn(page, USERS.owner.email, USERS.owner.password);
    await page.goto(`/tasks/${taskId}`);
    await uploadsReady(page);

    // 1280, and 1100 with the sidebar open: the step heads the right side, beside the files, over
    // the conversation.
    let action = await box(now(page));
    let files = await box(uploads(page));
    for (const width of [1280, 1100]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(now(page).getByRole("button", { name: "Approve" })).toBeVisible();
      await expect
        .poll(async () => (await box(now(page))).x - (await box(uploads(page))).x)
        .toBeGreaterThan(400);
      action = await box(now(page));
      files = await box(uploads(page));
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

    // The version the Owner sent back is one quiet row under the one to check.
    await expect(uploads(page).getByRole("heading")).toHaveText("Uploads v2");
    await expect(earlier(page)).toContainText("Version 1");
    await expect(earlier(page)).toContainText("Sent back");
    await stages(page).locator("summary").click();
    await expect(stages(page)).toHaveAttribute("open", "");

    for (const width of [1024, 900]) {
      await page.setViewportSize({ width, height: 800 });
      // One column: the action box tops the work, Details comes after it.
      await expect
        .poll(async () => Math.abs((await box(now(page))).x - (await box(uploads(page))).x))
        .toBeLessThan(2);
      action = await box(now(page));
      files = await box(uploads(page));
      expect(action.y + action.height, "the action box is above the files").toBeLessThanOrEqual(
        files.y,
      );
      expect((await box(details(page))).y, "Details after the work").toBeGreaterThan(files.y);
      // A reflow, not a reload: the stages opened before are still open.
      await expect(stages(page)).toHaveAttribute("open", "");
      await expectNoHorizontalScroll(page);
      await page.screenshot({ path: info.outputPath(`owner-waiting-${width}-light.png`) });
      await info.attach(`owner-waiting-${width}-light`, {
        path: info.outputPath(`owner-waiting-${width}-light.png`),
        contentType: "image/png",
      });
    }
  });
});

test.describe("the task page on a phone, installed: back closes the Uploads panel, and Edit stages adds no history", () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) >= 768, "phones (375, 430)");
  test.use({ storageState: { cookies: [], origins: [] } });

  test("Version 1 and back, then the row of stages and Edit stages, then one back leaves the task; the row is 44 px; the action is the sticky bar", async ({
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

    // The files lead the Work view.
    await uploadsReady(page);
    await expect(uploads(page)).toBeVisible();
    await page.screenshot({
      path: info.outputPath("owner-waiting-phone-light.png"),
      fullPage: true,
    });
    const row = earlier(page).getByRole("button");
    expect(Math.round((await box(row)).height)).toBeGreaterThanOrEqual(44);
    // The version before opens over the page, with why it went back and the words it came with; back
    // closes it and nothing else.
    await row.click();
    const before = page.locator('[data-slot="uploads-earlier"]');
    await expect(before).toContainText("Re-export the video");
    await expect(before).toContainText("First cut");
    await page.goBack();
    await expect(before).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`/tasks/${taskId}$`));

    await stages(page).locator("summary").click();
    await page.getByRole("button", { name: "Edit stages" }).click();
    await expect(page.getByRole("button", { name: "Done editing" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Add stage" })).toBeVisible();

    // Neither added a history step: one back leaves the task.
    await page.goBack();
    await expect(page).toHaveURL(/\/tasks$/);
  });
});
