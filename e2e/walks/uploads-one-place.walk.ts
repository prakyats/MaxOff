import { expect, type Locator, type Page, test, type TestInfo } from "@playwright/test";

import { stagingClients } from "../../scripts/lib/staging-signin.mjs";
import { addISTDays, todayIST } from "../../src/core/time";
import {
  chooseTaskType,
  closePeoplePicker,
  expectNoHorizontalScroll,
  hydrated,
  openPeoplePicker,
  taskView,
  uploadsReady,
} from "../helpers";
import { justLooking } from "./role";

/**
 * "One Uploads place" and the task page in its final layout (owner 22 Dec 2026), walked as the team uses
 * them (docs/handoff/uploads-one-place-owner-walk-script.md): one task goes all the way round, on a
 * laptop and on a phone. **Run it six times, as admin, staff, admin, staff, admin, owner.** Each run
 * finds the task and does what is that person's to do next:
 *
 * 1. the Admin makes the shoot, writes in its chat, makes and stops an upload link, adds a stage;
 * 2. the Crew member notes it, starts, ticks, adds files, and marks it done;
 * 3. the Admin sends it back with a file ticked;
 * 4. the Crew member reads why, adds the new version, and marks it done again;
 * 5. the Admin approves; 6. the Owner approves, reopens it, and cancels it, so nothing is left open.
 *
 * With no Drive connected on staging, the files' steps check that the place says so, and go on.
 */
const PLACE = "Walk studio, 2nd floor";
const SAID = "The boxes are at the store. Ask for Meher.";
const ANSWER = "On my way.";
const AGAIN = "Take the logo off the opening.";
const NOTE = "Ribbon is take two.";

// A person's own browser copies at their tap; a scripted one asks.
test.use({ permissions: ["clipboard-read", "clipboard-write"] });

const isPhone = (info: TestInfo) => info.project.name.startsWith("phone");
/** Who walks: the run's role, or its project's (a local run plays all six parts in a row). */
const roleOf = (info: TestInfo): string =>
  (info.project.metadata.role as string | undefined) ?? process.env.WALK_ROLE ?? "owner";
const titleOf = (info: TestInfo) =>
  `WALK one Uploads place (${isPhone(info) ? "phone" : "laptop"})`;

const status = (page: Page) => page.locator('[data-slot="task-status"]');
const step = (page: Page, name: string | RegExp) =>
  page.locator('[data-slot="task-next-step"]').getByRole("button", { name });
const standing = (page: Page) => page.locator('[data-slot="task-standing"]:visible');
const place = (page: Page) => page.locator('[data-slot="uploads-place"]');
const said = (page: Page, text: string) =>
  page.locator('[data-slot="task-comment"]:visible', { hasText: text });

/** A finger on a phone, a click on a laptop. */
const press = (info: TestInfo, target: Locator) => (isPhone(info) ? target.tap() : target.click());

/** One picture a step, when asked for (`WALK_SHOTS=1`, a local run). */
async function shot(page: Page, info: TestInfo, name: string): Promise<void> {
  if (process.env.WALK_SHOTS !== "1") return;
  await page.screenshot({ path: info.outputPath(`${name}.png`) });
}

/** Opens the walk's task from All tasks, as a person looks for one. False: there is none open. */
async function find(page: Page, info: TestInfo): Promise<boolean> {
  await page.goto("/tasks/all");
  await hydrated(page);
  await justLooking(page);
  await page.getByRole("searchbox", { name: "Search tasks" }).fill(titleOf(info));
  const row = page.getByRole("link", { name: titleOf(info) }).filter({ visible: true });
  await expect(row.or(page.getByText(/^(No |Nothing )/).first()).first()).toBeVisible();
  if ((await row.count()) === 0) return false;
  await press(info, row.first());
  await onTask(page);
  return true;
}

/** To the work, the chat or the details, wherever this screen has them; back closes a phone's chat. */
async function go(page: Page, info: TestInfo, view: "work" | "chat" | "details"): Promise<void> {
  const sheet = page.locator('[data-slot="task-chat-sheet"]');
  if (view !== "chat" && (await sheet.isVisible())) {
    await page.goBack();
    await expect(sheet).toBeHidden();
  }
  const control = taskView(page, view);
  if (view === "chat" && isPhone(info)) {
    if (!(await sheet.isVisible())) await press(info, control);
    await expect(sheet).toBeVisible();
    return;
  }
  if ((await control.getAttribute("aria-current")) !== "true") await press(info, control);
  await expect(control).toHaveAttribute("aria-current", "true");
}

async function onTask(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/tasks\/[0-9a-f-]{36}$/);
  await uploadsReady(page);
}

/** What holds for whoever opens a task: where things are, that the right side stays, and back. */
async function shape(page: Page, info: TestInfo): Promise<void> {
  await test.step("the page's shape", async () => {
    await expect(page.locator('[data-slot="task-event"]')).toContainText(/11 am – 1 pm/);
    await expect(page.locator('[data-slot="task-place"]')).toHaveText(`Place: ${PLACE}`);
    const url = page.url();
    const steps = () => page.evaluate(() => history.length);
    const before = await steps();
    if (isPhone(info)) {
      await go(page, info, "details");
      await expect(page.locator('[data-slot="task-people"]')).toBeVisible();
      await go(page, info, "work");
      expect(await steps()).toBe(before);
      // Chat is a layer over the work: back closes it, and only it.
      await press(info, taskView(page, "chat"));
      const chat = page.locator('[data-slot="task-chat-sheet"]');
      await expect(chat).toBeVisible();
      await page.goBack();
      await expect(chat).toBeHidden();
      await expect(page).toHaveURL(url);
    } else {
      const side = page.locator('[data-slot="task-side"]');
      const work = (await page.locator('[data-slot="task-panel-work"]').boundingBox())!;
      const right = (await side.boundingBox())!;
      expect(right.x).toBeGreaterThan(work.x + work.width);
      expect(right.y + right.height).toBeLessThanOrEqual(page.viewportSize()!.height);
      await go(page, info, "details");
      await expect(page.locator('[data-slot="task-people"]')).toBeVisible();
      await expect(page.locator('[data-slot="task-panel-work"]')).toBeVisible();
      await go(page, info, "chat");
      await expect(page.locator('[data-slot="task-panel-chat"]')).toBeVisible();
      expect(await steps()).toBe(before);
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      expect((await side.boundingBox())!.y).toBeCloseTo(right.y, 0);
      await page.evaluate(() => scrollTo(0, 0));
    }
    await expectNoHorizontalScroll(page);
  });
}

/** Writes in the chat, where this screen has it, and is back on the work. */
async function say(page: Page, info: TestInfo, text: string): Promise<void> {
  await go(page, info, "chat");
  const field = page.getByRole("textbox", { name: "Message" }).filter({ visible: true });
  await field.fill(text);
  await press(info, page.getByRole("button", { name: "Send" }).filter({ visible: true }));
  await expect(said(page, text)).toHaveCount(1);
  await expect(field).toHaveValue("");
  await shot(page, info, "chat");
  await go(page, info, "work");
}

/** Adds files the way this person can, and waits until Google has them. Without Drive, nothing. */
async function addFiles(page: Page, info: TestInfo, names: string[]): Promise<boolean> {
  if ((await place(page).locator('[data-slot="uploads-files-input"]').count()) === 0) {
    await expect(place(page)).toContainText("Google Drive");
    info.annotations.push({ type: "no Drive", description: "Google Drive isn't connected here" });
    return false;
  }
  await place(page)
    .locator('[data-slot="uploads-files-input"]')
    .setInputFiles(
      names.map((name) => ({
        name,
        mimeType: "image/jpeg",
        buffer: Buffer.alloc(40_000 + name.length, name.length),
      })),
    );
  for (const name of names) {
    await expect(
      place(page).locator('[data-slot="uploads-file"]', { hasText: name }),
    ).toContainText("In Drive", { timeout: 60_000 });
  }
  return true;
}

/** Mark done and its window; the state has changed by the time it closes. */
async function markDone(page: Page, info: TestInfo, files: number, note: string): Promise<void> {
  await press(info, step(page, /^Mark done/));
  const done = page.locator('[data-slot="task-done-dialog"]');
  if (files > 0) await expect(done).toContainText(files === 1 ? "1 file" : `${files} files`);
  await done.getByLabel("Note (optional)").fill(note);
  await shot(page, info, "mark-done");
  await press(info, done.getByRole("button", { name: /^Mark done/ }));
  await expect(status(page)).toHaveText("Waiting for check");
  await expect(step(page, /./)).toHaveCount(0);
  await expect(standing(page)).toHaveText(/^Waiting for .+ to check it$/);
  await expect(page.locator('[data-slot="task-hand-in-note"]')).toHaveText(`You: ${note}`);
}

/** ⋯, one of its lines. */
async function choose(page: Page, info: TestInfo, line: string): Promise<void> {
  await press(info, page.getByRole("button", { name: "Task actions" }));
  await press(info, page.getByRole("menuitem", { name: line }));
}

async function reason(page: Page, info: TestInfo, text: string, button: string): Promise<void> {
  const asked = page.getByRole("dialog").filter({ visible: true });
  await asked.getByRole("textbox").fill(text);
  await press(info, asked.getByRole("button", { name: button }));
  await expect(asked).toBeHidden();
}

/** Whom the walk signs in as for the Crew: the first active one, by id (never a name in a public log). */
async function crewMember(): Promise<string> {
  if (process.env.WALK_CREW) return process.env.WALK_CREW;
  const { service } = stagingClients({
    supabaseUrl: process.env.SUPABASE_URL,
    publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY,
    secretKey: process.env.SUPABASE_SECRET_KEY,
  });
  const { data, error } = await service
    .from("members")
    .select("id")
    .eq("role", "staff")
    .eq("status", "active")
    .order("created_at", { ascending: true })
    .limit(1);
  if (error || !data?.[0]) throw new Error("no active Crew member to put on the task");
  return data[0].id as string;
}

async function makeIt(page: Page, info: TestInfo): Promise<void> {
  await test.step("New task: a shoot tomorrow, with its place", async () => {
    await page.goto("/tasks");
    await hydrated(page);
    await press(info, page.getByRole("button", { name: "New task" }));
    const form = page.locator('[data-slot="task-form-dialog"]');
    await chooseTaskType(page, form, "Shoot / Site Visit");
    await form.getByLabel("Title").fill(titleOf(info));
    await form.getByLabel("When", { exact: true }).fill(addISTDays(todayIST(), 1));
    await form.getByLabel("From", { exact: true }).fill("11:00");
    await form.getByLabel("To", { exact: true }).fill("13:00");
    await form.getByLabel("Where").fill(PLACE);
    const picker = await openPeoplePicker(page, form);
    const row = picker.locator(`[data-slot="picker-row"][data-member="${await crewMember()}"]`);
    await row.getByRole("checkbox").check();
    await closePeoplePicker(page);
    await press(info, form.getByRole("button", { name: "Create task" }));
    await onTask(page);
  });
  await expect(status(page)).toHaveText("To do");
  await expect(standing(page)).toHaveText(/^Waiting for .+ to note it$/);
  await shot(page, info, "made");
  await shape(page, info);
  await test.step("the first message, and a first stage from ⋯", async () => {
    await say(page, info, SAID);
    await choose(page, info, "Add a stage");
    const asked = page.locator('[data-slot="task-stage-dialog"]');
    await asked.getByLabel("Stage").fill("Shoot");
    await press(info, asked.getByRole("button", { name: "Add stage" }));
    await expect(page.locator('[data-slot="task-stage"]')).toHaveText(/Shoot/);
  });
  await test.step("the upload link: made, copied, stopped", async () => {
    const button = place(page).locator('[data-slot="uploads-button"]');
    if ((await button.count()) === 0) {
      await expect(place(page)).toContainText("Google Drive");
      return;
    }
    await press(info, button);
    const asked = page.locator('[data-slot="uploads-choice"]');
    await expect(asked).toContainText("Where are the files now?");
    await expect(asked.locator('[data-slot="uploads-way"]')).toHaveCount(2);
    await shot(page, info, "ways");
    await press(info, asked.getByRole("button", { name: "Create an upload link" }));
    await expect(asked.locator('[data-slot="uploads-link-ready"]')).toHaveAttribute(
      "data-ready",
      "",
    );
    await press(info, asked.getByRole("button", { name: "Copy link" }));
    await expect(asked).toBeHidden();
    const row = place(page).locator('[data-slot="uploads-link-row"]');
    await expect(row).toBeVisible();
    await shot(page, info, "link");
    await press(info, row.getByRole("button").first());
    const panel = page.locator('[data-slot="uploads-details"]');
    await press(info, panel.locator('[data-slot="uploads-stop-link"]'));
    await press(info, page.getByRole("alertdialog").getByRole("button", { name: /^Stop link/ }));
    await expect(page.getByRole("alertdialog")).toBeHidden();
    // Back closes the panel, and the task is still there.
    if (await panel.isVisible()) await page.goBack();
    await expect(panel).toBeHidden();
    await expect(row).toHaveCount(0);
  });
}

async function doIt(page: Page, info: TestInfo): Promise<void> {
  await shape(page, info);
  await test.step("one button at a time: Task Noted, Start work, Mark done", async () => {
    if ((await step(page, "Task Noted").count()) > 0) {
      await expect(step(page, /./)).toHaveCount(1);
      await shot(page, info, "to-note");
      await press(info, step(page, "Task Noted"));
    }
    if ((await step(page, "Mark done").count()) === 0) {
      await press(info, step(page, "Start work"));
    }
    await expect(step(page, "Mark done")).toBeVisible();
    await expect(status(page)).toHaveText("In progress");
  });
  await test.step("reads the message and answers", async () => {
    await go(page, info, "chat");
    await expect(said(page, SAID)).toHaveCount(1);
    await go(page, info, "work");
    await say(page, info, ANSWER);
  });
  await test.step("ticks the stage", async () => {
    const box = page.getByRole("checkbox", { name: "Shoot" });
    if ((await box.getAttribute("aria-checked")) !== "true") await press(info, box);
    await expect(page.locator('[data-slot="task-stage"]')).toHaveAttribute("data-done", "true");
  });
  const files = await test.step("adds two files, leaves one out and puts it back", async () => {
    if (!(await addFiles(page, info, ["walk-1.jpg", "walk-2.jpg"]))) return 0;
    const row = place(page).locator('[data-slot="uploads-file"]', { hasText: "walk-2.jpg" });
    await press(info, row.getByRole("button", { name: /^Leave out/ }));
    await press(info, page.getByRole("alertdialog").getByRole("button", { name: "Leave it out" }));
    const toast = page.locator("[data-sonner-toast]", { hasText: "Moved to Drive's trash" });
    await press(info, toast.getByRole("button", { name: "Put back" }));
    await expect(row).toContainText("In Drive", { timeout: 30_000 });
    await shot(page, info, "files");
    return 2;
  });
  await test.step("marks it done", () => markDone(page, info, files, NOTE));
  await shot(page, info, "handed-in");
}

async function sendBack(page: Page, info: TestInfo): Promise<void> {
  await shape(page, info);
  await test.step("reads what was handed in", async () => {
    await expect(page.locator('[data-slot="task-hand-in-note"]')).toHaveText(
      new RegExp(`^[^:]+: ${NOTE.replace(".", "\\.")}$`),
    );
    await expect(step(page, "Approve")).toBeVisible();
    await shot(page, info, "to-check");
  });
  await test.step("Request changes, with a file ticked", async () => {
    await press(info, step(page, "Request changes"));
    const asked = page.getByRole("dialog", { name: "Request changes" });
    const files = asked.getByRole("checkbox");
    if ((await files.count()) > 0) await files.first().check();
    await asked.getByLabel("What needs to change?").fill(AGAIN);
    await shot(page, info, "request-changes");
    await press(info, asked.getByRole("button", { name: "Request changes" }));
    await expect(status(page)).toHaveText("Changes requested");
    await expect(step(page, /./)).toHaveCount(0);
    await expect(standing(page)).toHaveText(/^Back with .+$/);
  });
  await shot(page, info, "sent-back");
}

async function doItAgain(page: Page, info: TestInfo): Promise<void> {
  await test.step("reads why it is back, and what went before", async () => {
    await expect(place(page).locator('[data-slot="uploads-asked"]')).toContainText(AGAIN);
    await shot(page, info, "to-fix");
    await press(info, place(page).locator('[data-slot="uploads-version"]').getByRole("button"));
    const before = page.locator('[data-slot="uploads-earlier"]');
    await expect(before).toContainText("Version 1");
    await expect(before).toContainText(NOTE);
    await shot(page, info, "version-1");
    await page.goBack();
    await expect(before).toBeHidden();
    await onTask(page);
  });
  const files = await test.step("adds the new version", async () =>
    (await addFiles(page, info, ["walk-1-fixed.jpg"])) ? 1 : 0);
  await test.step("marks it done again", () => markDone(page, info, files, "No logo now."));
}

async function approve(page: Page, info: TestInfo): Promise<void> {
  await expect(place(page).locator('[data-slot="uploads-version"]')).toContainText("Sent back");
  await shot(page, info, "to-approve");
  await press(info, step(page, "Approve"));
  await press(info, page.getByRole("alertdialog").getByRole("button", { name: "Approve task" }));
}

test("one task, one step further, as whoever opens it", async ({ page }, info) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await part(page, info);
  expect(errors, "no script on the way threw").toEqual([]);
});

async function part(page: Page, info: TestInfo): Promise<void> {
  const there = await find(page, info);
  const role = roleOf(info);
  if (role === "admin") {
    if (!there) return makeIt(page, info);
    if ((await step(page, "Approve").count()) === 0) {
      throw new Error("Nothing waits for the Admin: run it as staff first.");
    }
    if ((await place(page).locator('[data-slot="uploads-version"]').count()) === 0) {
      return sendBack(page, info);
    }
    await approve(page, info);
    await expect(status(page)).toHaveText("Checked");
    await expect(standing(page)).toHaveText("Waiting for the Owner's approval");
    return shot(page, info, "approved");
  }
  if (!there) throw new Error("The walk's task isn't there: run it as admin first.");
  if (role === "staff") {
    return (await status(page).textContent()) === "Changes requested"
      ? doItAgain(page, info)
      : doIt(page, info);
  }
  await expect(status(page)).toHaveText("Admin approved · needs you");
  await shape(page, info);
  await test.step("the stages are one row that opens", async () => {
    const stages = page.locator('details[data-slot="task-stages"]');
    await expect(stages.locator("summary")).toContainText("1 of 1 done");
    await press(info, stages.locator("summary"));
    await expect(stages.locator('[data-slot="task-stage"]')).toBeVisible();
  });
  await test.step("Approve: completed at once, and nothing left to tap", async () => {
    await approve(page, info);
    await expect(status(page)).toHaveText("Completed");
    await expect(step(page, /./)).toHaveCount(0);
    await expect(standing(page)).toHaveCount(0);
  });
  await shot(page, info, "completed");
  await test.step("reopened, then cancelled: nothing is left open", async () => {
    await choose(page, info, "Reopen task");
    await reason(page, info, "One more look.", "Reopen task");
    await expect(status(page)).toHaveText("In progress");
    await expect(place(page).locator('[data-slot="uploads-version"]').first()).toContainText(
      "Reopened",
    );
    await choose(page, info, "Cancel task");
    await reason(page, info, "The walk is finished.", "Cancel task");
    await expect(status(page)).toHaveText("Cancelled");
    await expect(page.locator('[data-slot="task-cancel-reason"]')).toContainText(
      "The walk is finished.",
    );
  });
  await shot(page, info, "cancelled");
}
