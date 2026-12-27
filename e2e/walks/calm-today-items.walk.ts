import { expect, type Locator, type Page, test } from "@playwright/test";

import { todayIST } from "../../src/core/time";
import {
  chooseClient,
  chooseTaskType,
  expectSettled,
  hydrated,
  openMoreOptions,
  openPeoplePicker,
} from "../helpers";
import { type Api, asMember } from "./as-member";
import { HANDED_IN, NOTE, SHOOT, taskPath, type WalkTask } from "./calm-today-items";
import { justLooking } from "./role";

/**
 * What the Owner's walk of the calm Today needs on staging
 * (docs/handoff/calm-today-owner-walk-script.md), made **by taps on the app's own forms**, as the
 * people would: run it as `admin` (a shoot today, 4 to 6 pm, for the test Crew member and themself, with a
 * place, a client and what to hand in), as `owner` (a task due today for the Crew member), then as
 * `staff` (that task noted, started and handed in with a note). Made once: what is there already is left as
 * it is. `calm-today-clear.walk.ts` takes both away after the walk. People are found by their id: CI's
 * logs are public, and a locator that fails prints its name.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";

test.beforeEach(({}, info) => {
  test.skip(info.project.name.startsWith("phone"), "made once, at the laptop width");
});

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await hydrated(page);
  await expectSettled(page);
  await justLooking(page);
}

/** The first active person of a role: the one the walks sign in as. */
async function firstOf(api: Api, role: "staff" | "admin"): Promise<string> {
  const [member] = await api<{ id: string }[]>(
    `member_directory?role=eq.${role}&status=eq.active&select=id&order=created_at&limit=1`,
  );
  return member!.id;
}

/** New task on that type and title, its people ticked; the caller fills the rest and creates it. */
async function newTask(page: Page, type: string, title: string, people: string[]) {
  await page.getByRole("button", { name: "New task" }).click();
  const form = page.getByRole("dialog", { name: "New task" });
  await chooseTaskType(page, form, type);
  await form.getByLabel("Title").fill(title);
  const picker = await openPeoplePicker(page, form);
  for (const id of people) {
    await picker
      .locator(`[data-slot="picker-row"][data-member="${id}"]`)
      .getByRole("checkbox")
      .check();
    await expect(form.locator(`[data-slot="task-assignee"][data-member="${id}"]`)).toHaveCount(1);
  }
  return form;
}

async function create(form: Locator): Promise<void> {
  await form.getByRole("button", { name: "Create task" }).click();
  await expect(form).toBeHidden();
}

test("the Admin's shoot today for the test Crew member", async ({ page }) => {
  test.skip(ROLE !== "admin", "made as the Admin");
  await open(page, "/tasks");
  const api = await asMember(page);
  if ((await api<WalkTask[]>(taskPath(SHOOT))).length === 0) {
    const people = [await firstOf(api, "staff"), await firstOf(api, "admin")];
    const form = await newTask(page, "Shoot / Site Visit", SHOOT, people);
    await form.getByLabel("When", { exact: true }).fill(todayIST());
    await form.getByLabel("From", { exact: true }).fill("16:00");
    await form.getByLabel("To", { exact: true }).fill("18:00");
    await form.getByLabel("Where").fill("Temple Road, second floor");
    await form.getByLabel("Client (label)").click();
    // The first is "No client".
    await page.getByRole("option").nth(1).click();
    await openMoreOptions(form);
    await form
      .getByLabel("Description")
      .fill("Ten product photos on the terrace, then a short reel of the view. Send both tonight.");
    await create(form);
  }
  const [task] = await api<WalkTask[]>(taskPath(SHOOT));
  expect(task, "the shoot is there").toBeDefined();
  await open(page, `/tasks/${task!.id}`);
  await expect(page.locator("main")).toContainText(SHOOT);
  await expect(page.locator("main")).toContainText("Temple Road, second floor");
});

test("the Owner's task due today for the test Crew member", async ({ page }) => {
  test.skip(ROLE !== "owner", "made as the Owner");
  await open(page, "/tasks");
  const api = await asMember(page);
  if ((await api<WalkTask[]>(taskPath(HANDED_IN))).length === 0) {
    const [type] = await api<{ name: string }[]>(
      "task_types?kind=neq.event&archived_at=is.null&select=name&order=position&limit=1",
    );
    const form = await newTask(page, type!.name, HANDED_IN, [await firstOf(api, "staff")]);
    await form.getByLabel("Deadline").fill(todayIST());
    await form.getByLabel("Time (IST)").fill("18:00");
    await chooseClient(page, form);
    await create(form);
  }
  expect((await api<WalkTask[]>(taskPath(HANDED_IN))).length, "the task is there").toBe(1);
});

test("the test Crew member hands it in, so it waits for the Owner", async ({ page }) => {
  test.skip(ROLE !== "staff", "handed in as the Crew member");
  await open(page, "/tasks");
  const api = await asMember(page);
  const [task] = await api<WalkTask[]>(taskPath(HANDED_IN));
  expect(task, "not made yet: run this as owner first").toBeDefined();
  await open(page, `/tasks/${task!.id}`);
  const step = page.locator('[data-slot="task-next-step"]');
  if (task!.state === "todo") {
    await step.getByRole("button", { name: "Task Noted" }).click();
    await step.getByRole("button", { name: "Start work" }).click();
  }
  if (task!.state === "todo" || task!.state === "in_progress") {
    await step.getByRole("button", { name: "Mark done" }).click();
    const done = page.getByRole("dialog", { name: "Mark done" });
    await done.getByLabel("Note (optional)").fill(NOTE);
    await done.getByRole("button", { name: "Mark done", exact: true }).click();
    await expect(done).toBeHidden();
  }
  await expect
    .poll(async () => (await api<WalkTask[]>(taskPath(HANDED_IN)))[0]?.state)
    .toMatch(/^(submitted|admin_approved)$/);
});
