import type { Locator, Page, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";
import {
  addTaskPeople,
  chooseClient,
  chooseTaskType,
  hydrated,
  memberIdOf,
  openMoreOptions,
  openTaskActions,
  removeClientFixture,
  removeTasksTitled,
  rpcAs,
  serviceSelect,
  serviceInsert,
  signIn,
  storageStateFor,
  taskTypeId,
  USERS,
} from "./helpers";
import { addISTDays, istInstant, systemClock, todayIST } from "../src/core/time";

/**
 * Nothing left blank (owner, 26 Dec 2026): a new task asks for its client, or "No client" on purpose;
 * the Mark done window says how many stages aren't ticked. Neither stops anybody.
 */
const PASSWORD = "task-local-password";
const staff = (info: TestInfo) => ({
  email: `task-staff-${info.project.name}@maxoff.local`,
  name: `Test Task Staff (${info.project.name})`,
});
const TASK_URL = /\/tasks\/[0-9a-f-]{36}$/;
const form = (page: Page) => page.locator('[data-slot="task-form-dialog"]');
const client = (dialog: Locator) => dialog.getByLabel("Client (label)");
const ASK = "Choose a client, or No client.";

async function ownerCreates(info: TestInfo, title: string, stages: string[]): Promise<string> {
  const id = await memberIdOf(staff(info).email);
  return rpcAs<string>(USERS.owner.email, USERS.owner.password, "task_create", {
    title,
    description: null,
    task_type_id: await taskTypeId("Normal"),
    client_id: null,
    priority: "medium",
    due_at: istInstant(addISTDays(todayIST(), 40), "18:00"),
    assignee_ids: [id],
    primary_owner_id: id,
    approving_admin_id: null,
    stages,
  });
}

test.describe("a new task's client, as the Owner", () => {
  test.use({ storageState: storageStateFor("owner") });

  // One to choose from: with no client at all nothing is asked.
  const clientOf = (info: TestInfo) =>
    `Blank Client ${info.title.startsWith("Edit") ? "edit" : "new"} (${info.project.name})`;
  test.beforeEach(async ({}, info) => {
    await removeClientFixture(clientOf(info));
    const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
    await serviceInsert("clients", {
      org_id: org?.id,
      name: clientOf(info),
      admin_id: await memberIdOf(USERS.admin.email),
      state: "active",
      activated_at: systemClock().toISOString(),
    });
  });
  test.afterEach(async ({}, info) => removeClientFixture(clientOf(info)));

  test("Create asks for it, in sight, and sends nothing; No client is one tap", async ({
    page,
  }, info) => {
    const prefix = `Blank client ${info.project.name} `;
    await removeTasksTitled(prefix);
    const title = `${prefix}reel`;
    await page.goto("/tasks");
    await hydrated(page);
    await page.getByRole("button", { name: "New task" }).click();
    const dialog = form(page);
    await chooseTaskType(page, dialog, "Normal");
    await expect(client(dialog)).toHaveText("Choose a client");
    const create = dialog.getByRole("button", { name: "Create task" });

    // With more missing, every field says its own, and the first one is in sight: with the cursor in it on a
    // laptop, without a keyboard thrown up on a phone (§14.3 rule 5).
    await create.click();
    await expect(dialog).toContainText("Give the task a title.");
    await expect(dialog).toContainText(ASK);
    const titleField = dialog.getByLabel("Title");
    await expect(titleField).toBeInViewport();
    if ((page.viewportSize()?.width ?? 0) < 768) await expect(titleField).not.toBeFocused();
    else await expect(titleField).toBeFocused();

    await dialog.getByLabel("Title").fill(title);
    await dialog.getByLabel("Deadline").fill(addISTDays(todayIST(), 30));
    await addTaskPeople(page, dialog, [staff(info).name]);
    await create.click();
    await expect(dialog.getByText(ASK)).toBeInViewport();
    await expect(client(dialog)).toBeFocused();
    await expect(client(dialog)).toHaveAttribute("aria-invalid", "true");
    await expect(dialog.getByLabel("Title")).toHaveValue(title);
    expect(await serviceSelect(`tasks?title=eq.${encodeURIComponent(title)}&select=id`)).toEqual(
      [],
    );

    await chooseClient(page, dialog);
    await expect(dialog.getByText(ASK)).toHaveCount(0);

    // A stage without a name has no marked field of its own: its message comes into sight.
    await openMoreOptions(dialog);
    await dialog.getByRole("button", { name: "Add stage" }).click();
    // Whoever adds a stage wants to name it: the cursor is in it, on a phone too (owner, 27 Dec 2026).
    await expect(dialog.getByLabel("Stage 1", { exact: true })).toBeFocused();
    await expect(dialog.getByLabel("Stage 1", { exact: true })).toBeInViewport({ ratio: 1 });
    await openMoreOptions(dialog);
    await dialog.getByLabel("Title").scrollIntoViewIfNeeded();
    await create.click();
    const unnamed = dialog.getByText("Name each stage, or remove it.");
    await expect(unnamed).toBeInViewport();
    // More options closed again: the next Create opens it, and says so again.
    await dialog.locator('[data-slot="task-more-options"] > summary').click();
    await expect(unnamed).toBeHidden();
    await create.click();
    await expect(unnamed).toBeInViewport();
    await dialog.getByRole("button", { name: "Actions for Stage 1" }).click();
    await page.getByRole("menuitem", { name: "Remove stage" }).click();
    // "Keep editing" keeps the choice too.
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await page
      .getByRole("alertdialog", { name: "Discard this task?" })
      .getByRole("button", { name: "Keep editing" })
      .click();
    await expect(client(dialog)).toHaveText("No client");

    await create.click();
    await expect(page).toHaveURL(TASK_URL);
    expect(
      await serviceSelect(`tasks?title=eq.${encodeURIComponent(title)}&select=client_id`),
    ).toEqual([{ client_id: null }]);
    await removeTasksTitled(prefix);
  });

  test("Edit never asks: a task without one stands on No client and saves", async ({
    page,
  }, info) => {
    const prefix = `Blank edit ${info.project.name} `;
    await removeTasksTitled(prefix);
    const taskId = await ownerCreates(info, `${prefix}old`, []);
    await page.goto(`/tasks/${taskId}`);
    await hydrated(page);
    await openTaskActions(page);
    await page.getByRole("menuitem", { name: "Edit task" }).click();
    const dialog = form(page);
    await expect(client(dialog)).toHaveText("No client");
    await dialog.getByLabel("Title").fill(`${prefix}new`);
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expect(dialog).toBeHidden();
    await expect
      .poll(() => serviceSelect(`tasks?id=eq.${taskId}&select=title,client_id`))
      .toEqual([{ title: `${prefix}new`, client_id: null }]);
    await removeTasksTitled(prefix);
  });
});

test.describe("Mark done says how many stages are left", () => {
  // A tick sent through the service worker never meets the route.
  test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: "block" });

  const line = (page: Page) => page.locator('[data-slot="stages-not-ticked"]');
  async function openDone(page: Page): Promise<Locator> {
    await page
      .locator('[data-slot="task-next-step"]')
      .getByRole("button", { name: "Mark done" })
      .click();
    const dialog = page.getByRole("dialog", { name: "Mark done" });
    await expect(dialog).toBeVisible();
    return dialog;
  }
  async function started(page: Page, info: TestInfo, title: string, stages: string[]) {
    const { email } = staff(info);
    const taskId = await ownerCreates(info, title, stages);
    await rpcAs(email, PASSWORD, "task_acknowledge", { task_id: taskId });
    await rpcAs(email, PASSWORD, "task_start", { task_id: taskId });
    await signIn(page, email, PASSWORD);
    await page.goto(`/tasks/${taskId}`);
    await hydrated(page);
    return taskId;
  }

  test("only the number; a stage just ticked counts at once, before MaxOff has answered", async ({
    page,
  }, info) => {
    const prefix = `Blank stages ${info.project.name} `;
    await removeTasksTitled(prefix);
    // One route, before the page is opened and to the end (must-know: CI's Chrome 153), with a switch inside.
    let held: Promise<void> | null = null;
    await page.route("**/tasks/*", async (route) => {
      if (held && route.request().method() === "POST") await held;
      await route.fallback();
    });
    const taskId = await started(page, info, `${prefix}film`, ["Cut", "Colour", "Sound"]);
    let dialog = await openDone(page);
    await expect(line(page)).toHaveText("3 stages not ticked");
    await expect(dialog).not.toContainText("Colour");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();

    await page.getByRole("checkbox", { name: "Cut", exact: true }).click();
    await expect(page.locator('[data-slot="task-stages-count"]')).toContainText("1 of 3 done");

    // The answer to the next tick is held: the window goes by what the list shows.
    let answer: () => void = () => undefined;
    held = new Promise<void>((resolve) => (answer = resolve));
    await page.getByRole("checkbox", { name: "Colour", exact: true }).click();
    dialog = await openDone(page);
    await expect(line(page)).toHaveText("1 stage not ticked");
    answer();
    await expect
      .poll(() => serviceSelect(`task_stages?task_id=eq.${taskId}&done_at=is.null&select=name`))
      .toEqual([{ name: "Sound" }]);
    await expect(line(page)).toHaveText("1 stage not ticked");

    // It stops nobody: one tap, and it waits for the Owner.
    await dialog.getByRole("button", { name: "Mark done" }).click();
    await expect(dialog).toBeHidden();
    await expect
      .poll(() => serviceSelect(`tasks?id=eq.${taskId}&select=state`))
      .toEqual([{ state: "admin_approved" }]);
    await removeTasksTitled(prefix);
  });

  test("nothing with every stage ticked, nor without stages", async ({ page }, info) => {
    const prefix = `Blank none ${info.project.name} `;
    await removeTasksTitled(prefix);
    await started(page, info, `${prefix}one`, ["Cut"]);
    await page.getByRole("checkbox", { name: "Cut", exact: true }).click();
    await expect(page.locator('[data-slot="task-stages-count"]')).toContainText("1 of 1 done");
    const dialog = await openDone(page);
    await expect(line(page)).toHaveCount(0);
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await removeTasksTitled(prefix);
  });
});
