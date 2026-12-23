import { type Locator, type Page, type TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";

import { addISTDays, istInstant, istWeekday, todayIST } from "../src/core/time";

import {
  holdReads,
  hydrated,
  memberIdOf,
  ownSession,
  removeTasksTitled,
  rpcAs,
  serviceInsert,
  serviceSelect,
  signIn,
  storageStateFor,
  taskTypeId,
  USERS,
} from "./helpers";

/**
 * The Owner's final v5.0 walk (18 Dec 2026), its fixes held in place:
 * - B2: in a narrow window (one column) the sticky Work · Chat bar stays above the action box
 *   once scrolled; Approve and Request changes never draw over it.
 * - N1: on a laptop the right column sticks below the top bar, never under it.
 * - B3: a sent message shows at once as "Sending…" and the field clears, before the server answers.
 * - B4: a task whose type has no hand-in loads with nothing moving: the skeleton stops at the
 *   first block's head, and the Brief takes that slot.
 * - N2: "Edit stages" closes when the task moves on, so "Add stage" never shows under the locked
 *   note without a tap.
 */

const PASSWORD = "task-local-password";
const staffOf = (info: TestInfo) => `task-staff-${info.project.name}@maxoff.local`;
const NO_HANDIN_TYPE = "Walk check (no hand-in)";

function workingDay(offset: number): string {
  let day = addISTDays(todayIST(), offset);
  while (istWeekday(day) === 0 || istWeekday(day) === 6) day = addISTDays(day, 1);
  return day;
}

async function newTask(
  title: string,
  info: TestInfo,
  fields: { typeId?: string; stages?: string[]; description?: string; staff?: string } = {},
): Promise<string> {
  const staffId = await memberIdOf(fields.staff ?? staffOf(info));
  return rpcAs<string>(USERS.owner.email, USERS.owner.password, "task_create", {
    title,
    description: fields.description ?? "The highlight reel.",
    task_type_id: fields.typeId ?? (await taskTypeId("Normal")),
    client_id: null,
    priority: "medium",
    due_at: istInstant(workingDay(30), "18:00"),
    assignee_ids: [staffId],
    primary_owner_id: staffId,
    approving_admin_id: null,
    stages: fields.stages ?? ["Shoot", "Edit"],
  });
}

/** Handed in once, waiting for the Owner's Approve. */
async function waitingTask(title: string, info: TestInfo): Promise<string> {
  const taskId = await newTask(title, info);
  await rpcAs(staffOf(info), PASSWORD, "task_submit_done", { task_id: taskId, note: "First cut" });
  return taskId;
}

/** A task type with no hand-in, made once and kept (nothing is deleted under other specs). */
async function noHandinType(): Promise<string> {
  const [found] = await serviceSelect<{ id: string }>(
    `task_types?name=eq.${encodeURIComponent(NO_HANDIN_TYPE)}&select=id`,
  );
  if (found) return found.id;
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  const made = await serviceInsert<{ id: string }>("task_types", {
    org_id: org!.id,
    name: NO_HANDIN_TYPE,
    kind: "normal",
    has_handin: false,
    position: 90,
  });
  return made.id;
}

async function box(locator: Locator) {
  const found = await locator.boundingBox();
  expect(found, "it has a box").not.toBeNull();
  return found!;
}

/** What is drawn on top at a point: inside the views bar, or not. */
function onTopIsBar(page: Page, x: number, y: number): Promise<boolean> {
  return page.evaluate(
    ([px, py]) =>
      document.elementFromPoint(px!, py!)?.closest('[data-slot="task-tabs-band"]') instanceof
      HTMLElement,
    [x, y],
  );
}

test.describe("the task page on a laptop after the final walk (v5.0)", () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 768, "laptop widths");
  test.use({ storageState: { cookies: [], origins: [] } });

  test("B2: at 960 px, scrolled, the Work · Chat bar stays on top of the action box; N1: at 1280 the right column sticks under the top bar", async ({
    page,
  }, info) => {
    const prefix = `Walk fix bar ${info.project.name} `;
    await removeTasksTitled(prefix);
    const taskId = await waitingTask(`${prefix}reel`, info);
    await page.setViewportSize({ width: 960, height: 640 });
    await signIn(page, USERS.owner.email, USERS.owner.password);
    await page.goto(`/tasks/${taskId}`);
    await hydrated(page);

    const bar = page.locator('[data-slot="task-tabs-band"]');
    const approve = page.locator('[data-slot="task-now"]').getByRole("button", { name: "Approve" });
    await expect(approve).toBeVisible();
    // Scroll (the wheel, whichever element scrolls) until Approve's middle sits behind the
    // stuck bar, which stays under the top bar.
    const before = await box(approve);
    const barHeight = (await box(bar)).height;
    const topBarPx = await page.evaluate(
      () =>
        parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--app-top-bar-h")) *
        parseFloat(getComputedStyle(document.documentElement).fontSize),
    );
    await page.mouse.move(480, 400);
    await page.mouse.wheel(0, before.y + before.height / 2 - (topBarPx + barHeight / 2));
    await expect(bar).toHaveAttribute("data-stuck", "true");
    const now = await box(approve);
    const barNow = await box(bar);
    const y = now.y + now.height / 2;
    expect(y, "Approve's middle is behind the bar").toBeGreaterThan(barNow.y);
    expect(y).toBeLessThan(barNow.y + barNow.height);
    expect(await onTopIsBar(page, now.x + now.width / 2, y), "the bar is drawn on top").toBe(true);

    // N1: two columns, scrolled: the right column's first line stays below the top bar.
    await page.setViewportSize({ width: 1280, height: 640 });
    const side = page.locator('[data-slot="task-side"]');
    await expect(side).toHaveCSS("position", "sticky");
    const expected = await page.evaluate(() => {
      const root = getComputedStyle(document.documentElement);
      return (parseFloat(root.getPropertyValue("--app-top-bar-h")) + 1) * parseFloat(root.fontSize);
    });
    await expect(side).toHaveCSS("top", `${expected}px`);
  });

  test("B3: a sent message shows at once as Sending…, the field cleared, before the server answers", async ({
    page,
  }, info) => {
    const prefix = `Walk fix chat ${info.project.name} `;
    await removeTasksTitled(prefix);
    const taskId = await newTask(`${prefix}reel`, info);
    await page.setViewportSize({ width: 1280, height: 800 });
    await signIn(page, staffOf(info), PASSWORD);
    await page.goto(`/tasks/${taskId}?tab=chat`);
    await hydrated(page);

    // The send's server action is held until the bubble has been seen.
    let releaseSend = () => {};
    const sendHeld = new Promise<void>((resolve) => {
      releaseSend = resolve;
    });
    await page.route(`**/tasks/${taskId}*`, async (route) => {
      const request = route.request();
      if (request.method() === "POST" && request.headers()["next-action"]) {
        await sendHeld;
      }
      await route.continue();
    });

    const chat = page.locator('[data-slot="task-panel-chat"]');
    const field = chat.getByRole("textbox", { name: "Message" });
    await field.fill("On my way to the venue.");
    await chat.getByRole("button", { name: "Send" }).click();
    const sending = chat.locator('[data-slot="task-comment-sending"]');
    await expect(sending).toContainText("On my way to the venue.");
    await expect(field).toHaveValue("");
    // The next message, typed meanwhile, stays when the first one lands (v7.5).
    await field.fill("Drone shots at 5.");
    releaseSend();
    await expect(chat.locator('[data-slot="task-comment"][data-own="true"]')).toContainText(
      "On my way to the venue.",
    );
    await expect(sending).toHaveCount(0);
    await expect(field).toHaveValue("Drone shots at 5.");
  });

  test("signed out meanwhile, a message goes back to the field and the notice says why (v7.5)", async ({
    page,
  }, info) => {
    const prefix = `Walk fix signed out ${info.project.name} `;
    await removeTasksTitled(prefix);
    const taskId = await newTask(`${prefix}reel`, info);
    await page.setViewportSize({ width: 1280, height: 800 });
    await signIn(page, staffOf(info), PASSWORD);
    await page.goto(`/tasks/${taskId}?tab=chat`);
    await hydrated(page);
    const chat = page.locator('[data-slot="task-panel-chat"]');
    const field = chat.getByRole("textbox", { name: "Message" });
    await field.fill("On my way to the venue.");
    await page.context().clearCookies();
    await chat.getByRole("button", { name: "Send" }).click();
    await expect(page.locator('[data-slot="signed-out-notice"]')).toBeVisible();
    await expect(field).toHaveValue("On my way to the venue.");
    await expect(chat.locator('[data-slot="task-comment-sending"]')).toHaveCount(0);
  });

  test("N2: Edit stages closes when the task is handed in; Add stage never shows under the locked note", async ({
    page,
  }, info) => {
    const prefix = `Walk fix stages ${info.project.name} `;
    await removeTasksTitled(prefix);
    const taskId = await newTask(`${prefix}reel`, info);
    await page.setViewportSize({ width: 1280, height: 800 });
    await signIn(page, USERS.owner.email, USERS.owner.password);
    await page.goto(`/tasks/${taskId}`);
    await hydrated(page);

    await page.getByRole("button", { name: "Edit stages" }).click();
    await expect(page.getByRole("button", { name: "Add stage" })).toBeVisible();
    await rpcAs(staffOf(info), PASSWORD, "task_submit_done", { task_id: taskId, note: "Done" });
    // The page follows live (or on the next look); the locked note comes, Add stage goes.
    await expect(async () => {
      await page.reload();
      await hydrated(page);
      await expect(page.locator('[data-slot="task-stages-locked"]')).toBeVisible();
    }).toPass();
    await expect(page.getByRole("button", { name: "Add stage" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Edit stages" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });
});

test.describe("a task with no hand-in loads with nothing moving (v5.0, walk B4)", () => {
  // The seeded Crew member's own task: the Work view the loading spec traces for Staff (the
  // Owner's glance is traced only to its first line on a phone).
  test.use({ storageState: storageStateFor("staff") });

  test("the skeleton draws no button row and no stages; the Brief starts where the skeleton's block did", async ({
    page,
  }, info) => {
    const prefix = `Walk fix meeting ${info.project.name} `;
    await removeTasksTitled(prefix);
    const taskId = await newTask(`${prefix}client call`, info, {
      typeId: await noHandinType(),
      stages: [],
      description: "Agenda: the reel's music.",
      staff: USERS.staff.email,
    });
    const session = await ownSession(page, USERS.staff.email, USERS.staff.password);
    const held = await holdReads("/rest/v1/rpc/task_page", session);
    try {
      await page.goto(`/tasks/${taskId}`, { waitUntil: "commit" });
      const loading = page.locator('[aria-label="Loading the task"]');
      await expect(loading).toBeVisible();
      await expect.poll(() => held.caught()).toBe(true);
      const work = page.locator('[data-slot="loading-task-work"]');
      // One block: the head row and one line; no button row, no stage rows.
      await expect(work.locator('[data-slot="loading-task-handin"]')).toHaveCount(1);
      await expect(work.locator(":scope > *")).toHaveCount(1);
      const skeletonTop = (await box(work.locator('[data-slot="loading-task-handin"]'))).y;
      held.release();
      await expect(loading).toHaveCount(0);
      await hydrated(page);
      await expect(page.locator('[data-slot="handin-card"]')).toHaveCount(0);
      const brief = page.locator('[data-slot="task-brief"]');
      await expect(brief).toContainText("Agenda");
      expect(
        Math.abs((await box(brief)).y - skeletonTop),
        "the Brief starts where the skeleton's block did",
      ).toBeLessThan(2);
    } finally {
      held.release();
    }
  });
});
