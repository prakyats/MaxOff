import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { expect, type FileChooser, type Locator, type Page, type TestInfo } from "@playwright/test";

import { addISTDays, todayIST } from "../../src/core/time";
import {
  chooseTaskType,
  closePeoplePicker,
  expectNoHorizontalScroll,
  hydrated,
  openPeoplePicker,
  taskView,
} from "../helpers";
import { test, type WalkRole } from "./as-role";
import {
  choose,
  clear,
  closePanel,
  crewMember,
  find,
  go,
  isPhone,
  onTask,
  panel,
  place,
  press,
  question,
  reason,
  shot,
  standing,
  status,
  step,
} from "./task-steps";

/**
 * "One Uploads place" and the task page in its final layout (owner 22 Dec 2026), walked as the team uses
 * them (docs/handoff/uploads-one-place-owner-walk-script.md): one task goes all the way round, on a
 * laptop and on a phone. **One run plays all six parts** (`as-role.ts`; the job's `role` doesn't matter).
 * Whoever's turn it is finds the task, as a person does, and does what is theirs to do next:
 *
 * 1. the Admin makes the shoot, writes in its chat, adds a stage, adds a file of their own (and on a
 *    laptop a folder), makes an upload link, which somebody outside sends a file by, and stops it: once
 *    telling the Crew member, once not;
 * 2. the Crew member notes it, starts, ticks, adds files (picked, and on a laptop a folder picked, and
 *    files and a folder dropped), leaves one out and puts it back, closes MaxOff while one is sent and
 *    stays after all, and marks it done;
 * 3. the Admin sends it back with a file ticked;
 * 4. the Crew member reads why, adds the new version, and marks it done again;
 * 5. the Admin approves; 6. the Owner approves, reopens it, makes an upload link on it (the one way of
 *    whoever isn't on the task), stops it once a file came, and cancels the task, so nothing is left open.
 *
 * Every file goes the way a person sends it: the tap, the phone's or the computer's own picker, real
 * photos, and into the Drive that is connected. With none connected, the files' steps check that the
 * place says so, and go on.
 */
const PLACE = "Walk studio, 2nd floor";
const SAID = "The boxes are at the store. Ask for Meher.";
const ANSWER = "On my way.";
const AGAIN = "Take the logo off the opening.";
const NOTE = "Ribbon is take two.";
/** Whoever sends by the Admin's upload link, and by the Owner's: nobody with an account. */
const SENDER = "Walk Sender";
const SECOND_SENDER = "Walk Second";
/** The Admin's own files on the task: a photo, and on a laptop a folder with one in it. */
const ofAdmin = (info: TestInfo) =>
  isPhone(info) ? ["walk-admin.jpg"] : ["walk-admin.jpg", "walk-admin-roll.jpg"];

// A person's own browser copies at their tap; a scripted one asks.
test.use({ permissions: ["clipboard-read", "clipboard-write"] });

const titleOf = (info: TestInfo) =>
  `WALK one Uploads place (${isPhone(info) ? "phone" : "laptop"})`;

const said = (page: Page, text: string) =>
  page.locator('[data-slot="task-comment"]:visible', { hasText: text });
const fileRow = (page: Page, name: string) =>
  place(page).locator('[data-slot="uploads-file"]', { hasText: name });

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

/** Real photos, each its own: what a camera leaves, only smaller. */
async function photos(
  page: Page,
  names: string[],
): Promise<{ name: string; mimeType: string; buffer: Buffer }[]> {
  const drawn = await page.evaluate(
    (all) =>
      all.map((name) => {
        const canvas = Object.assign(document.createElement("canvas"), {
          width: 1600,
          height: 1200,
        });
        const pen = canvas.getContext("2d")!;
        const hue = [...name].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 360;
        const light = pen.createLinearGradient(0, 0, 1600, 1200);
        light.addColorStop(0, `hsl(${hue} 60% 25%)`);
        light.addColorStop(1, `hsl(${(hue + 70) % 360} 70% 70%)`);
        pen.fillStyle = light;
        pen.fillRect(0, 0, 1600, 1200);
        pen.fillStyle = "white";
        pen.font = "110px sans-serif";
        pen.fillText(name, 90, 640);
        return canvas.toDataURL("image/jpeg", 0.92).split(",")[1]!;
      }),
    names,
  );
  return names.map((name, index) => ({
    name,
    mimeType: "image/jpeg",
    buffer: Buffer.from(drawn[index]!, "base64"),
  }));
}

/** A folder of photos on this computer, with a hidden file in it when asked for. */
async function folderOf(
  page: Page,
  info: TestInfo,
  name: string,
  names: string[],
  hidden: string | null = null,
): Promise<string> {
  const at = info.outputPath(name);
  await mkdir(at, { recursive: true });
  for (const photo of await photos(page, names))
    await writeFile(join(at, photo.name), photo.buffer);
  if (hidden) await writeFile(join(at, hidden), "left by the computer");
  return at;
}

/** The tap that opens the phone's or the computer's own picker, as this person has it: the Admin is asked first. */
async function picker(
  page: Page,
  info: TestInfo,
  who: WalkRole,
  what: "files" | "folder",
): Promise<FileChooser> {
  const opened = page.waitForEvent("filechooser");
  if (who === "admin") {
    await press(info, place(page).locator('[data-slot="uploads-button"]'));
    await press(info, page.locator(`[data-slot="uploads-choice"] [data-way="${what}"]`));
  } else {
    const slot = what === "folder" ? "uploads-pick-folder" : "uploads-button";
    await press(info, place(page).locator(`[data-slot="${slot}"]`));
  }
  return opened;
}

/** Adds photos the way this person can, and waits until Google has them. Without Drive, nothing. */
async function addFiles(
  page: Page,
  info: TestInfo,
  who: WalkRole,
  names: string[],
): Promise<boolean> {
  if ((await place(page).locator('[data-slot="uploads-files-input"]').count()) === 0) {
    await expect(place(page)).toContainText("Google Drive");
    info.annotations.push({ type: "no Drive", description: "Google Drive isn't connected here" });
    return false;
  }
  await (await picker(page, info, who, "files")).setFiles(await photos(page, names));
  for (const name of names) await inDrive(page, name);
  return true;
}

/**
 * A file is in Drive: whoever does the work reads it on its row, an Admin has ↗ there. Where the card has
 * folded the row away ("3 more files"), nothing in the fold is still on its way or went wrong.
 */
async function inDrive(page: Page, name: string): Promise<void> {
  const row = fileRow(page, name);
  const said = row.getByText("In Drive").or(row.getByRole("link", { name: /^Open .+ in Drive$/ }));
  await expect(async () => {
    if ((await row.count()) > 0) await expect(said.first()).toBeVisible({ timeout: 100 });
    else {
      const folded = place(page).locator('[data-slot="uploads-more"]');
      await expect(folded).toHaveText(/^\d+ more files$/, { timeout: 100 });
    }
  }).toPass({ timeout: 60_000 });
}

/** ✕ on a file in Drive, answered; the message that says so, with its Put back. */
async function leaveOut(page: Page, info: TestInfo, name: string): Promise<Locator> {
  await press(info, fileRow(page, name).getByRole("button", { name: /^Leave out/ }));
  await press(info, question(page).getByRole("button", { name: "Leave it out" }));
  const message = page.locator("[data-sonner-toast]", { hasText: "Moved to Drive's trash" });
  await expect(message).toBeVisible();
  return message;
}

/** Files from the computer's own folder, held over the page and let go (a laptop). */
async function drop(page: Page, info: TestInfo, paths: string[]): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const drag = (type: "dragEnter" | "dragOver" | "drop") =>
    cdp.send("Input.dispatchDragEvent", {
      type,
      x: 400,
      y: 400,
      data: { items: [], files: paths, dragOperationsMask: 1 },
    });
  await drag("dragEnter");
  await drag("dragOver");
  const target = place(page).locator('[data-slot="uploads-drop"]');
  await expect(target).toHaveText("Drop to upload");
  await shot(page, info, "drop");
  await drag("drop");
  await expect(target).toHaveCount(0);
  await cdp.detach();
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
  if ((await place(page).locator('[data-slot="uploads-button"]').count()) === 0) {
    await expect(place(page)).toContainText("Google Drive");
    return;
  }
  await test.step("files of the Admin's own: asked where they are, picked, and in Drive", async () => {
    const [photo, roll] = ofAdmin(info);
    await addFiles(page, info, "admin", [photo!]);
    if (!roll) return;
    const day = await folderOf(page, info, "Admin day", [roll]);
    await (await picker(page, info, "admin", "folder")).setFiles(day);
    await inDrive(page, roll);
  });
  const row = place(page).locator('[data-slot="uploads-link-row"]');
  const sender = place(page).locator('[data-slot="uploads-sender"]', { hasText: SENDER });
  await test.step("an upload link: who can open what, made, copied, and a file sent by it", async () => {
    const link = await makeLink(page, info, "admin");
    await expect(row).toBeVisible();
    await shot(page, info, "link");
    await sendByLink(page, link, SENDER);
    await expect(sender).toBeVisible({ timeout: 60_000 });
  });
  await test.step("everyone has sent: Stop link tells the Crew member, and marks nothing done", async () => {
    await stopLink(page, info);
    await expect(sender).toBeVisible();
    await expect(status(page)).toHaveText("To do");
  });
  await test.step("another link, stopped without the tick: nobody is told", async () => {
    await makeLink(page, info, "admin");
    await press(info, sender.getByRole("button").first());
    await press(info, panel(page).locator('[data-slot="uploads-stop-link"]'));
    await press(info, question(page).getByRole("checkbox"));
    await press(info, question(page).getByRole("button", { name: "Stop link", exact: true }));
    await expect(question(page)).toBeHidden();
    await expect(panel(page).locator('[data-slot="uploads-stop-link"]')).toHaveCount(0);
    await closePanel(page);
    await expect(sender).toBeVisible();
    await expect(status(page)).toHaveText("To do");
  });
}

/** Everyone has finished: the one button, its question with the tick, and the link is over. */
async function stopLink(page: Page, info: TestInfo): Promise<void> {
  const end = place(page).locator('[data-slot="uploads-all-sent"]').getByRole("button");
  await expect(end).toHaveText(/^Stop link, tell .+$/, { timeout: 60_000 });
  await shot(page, info, "all-sent");
  await press(info, end);
  await expect(question(page).locator('[data-slot="uploads-tell"]')).toHaveText(
    /^Tell .+ the files are in$/,
  );
  await expect(question(page).getByRole("checkbox")).toBeChecked();
  await shot(page, info, "stop-link");
  await press(info, question(page).getByRole("button", { name: /^Stop link, tell / }));
  await expect(question(page)).toBeHidden();
  await expect(end).toHaveCount(0);
}

/**
 * An upload link, made and copied: its address. The Admin is asked "Where are the files now?" first; the
 * Owner, who isn't on the task, has this one way, so the tap makes it.
 */
async function makeLink(page: Page, info: TestInfo, who: WalkRole): Promise<string> {
  await press(info, place(page).locator('[data-slot="uploads-button"]'));
  const asked = page.locator('[data-slot="uploads-choice"]');
  if (who === "owner") await expect(asked).toHaveAttribute("data-step", "link");
  else {
    await expect(asked).toContainText("Where are the files now?");
    await expect(asked.locator('[data-slot="uploads-way"]')).toHaveCount(2);
    await expect(asked.getByRole("button", { name: "Upload files" })).toHaveAccessibleDescription(
      /The Crew can't open them\.$/,
    );
    await shot(page, info, "ways");
    await press(info, asked.getByRole("button", { name: "Create an upload link" }));
  }
  await expect(asked.locator('[data-slot="uploads-link-ready"]')).toHaveAttribute("data-ready", "");
  await press(info, asked.getByRole("button", { name: "Copy link" }));
  await expect(asked).toBeHidden();
  return page.evaluate(() => navigator.clipboard.readText());
}

/** Somebody outside, without an account: the link, a name, one photo, I'm done. */
async function sendByLink(page: Page, link: string, name: string): Promise<void> {
  const { pathname, hash } = new URL(link);
  const context = await page
    .context()
    .browser()!
    .newContext({ storageState: { cookies: [], origins: [] } });
  const outside = await context.newPage();
  await outside.goto(`${new URL(page.url()).origin}${pathname}${hash}`);
  await outside.getByLabel("Your name").fill(name);
  await outside.getByRole("button", { name: "Continue" }).click();
  await outside
    .locator('input[aria-label="Choose files"]')
    .setInputFiles(await photos(outside, ["walk-by-link.jpg"]));
  await outside.getByRole("button", { name: /^Upload / }).click();
  await expect(outside.locator('[data-slot="upload-received"]')).toContainText("received", {
    timeout: 60_000,
  });
  await outside.getByRole("button", { name: "I'm done" }).click();
  await expect(outside.locator('[data-slot="upload-thanks"]')).toContainText(`Thanks, ${name}`);
  await context.close();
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
  const added = await test.step("adds two files, leaves one out and puts it back", async () => {
    if (!(await addFiles(page, info, "staff", ["walk-1.jpg", "walk-2.jpg"]))) return false;
    // The Admin's files say whose they are. Whoever marks the task done may leave them out, never open them.
    for (const name of ofAdmin(info)) {
      await expect(fileRow(page, name)).toContainText(/ · In Drive$/);
      await expect(fileRow(page, name).getByRole("link")).toHaveCount(0);
    }
    // What came by the link is a number to the Crew, never a name.
    await expect(place(page).locator('[data-slot="uploads-received"]')).toContainText("1 file");
    await expect(place(page)).not.toContainText(SENDER);
    const message = await leaveOut(page, info, "walk-2.jpg");
    await press(info, message.getByRole("button", { name: "Put back" }));
    await inDrive(page, "walk-2.jpg");
    await shot(page, info, "files");
    return true;
  });
  let files = added ? ofAdmin(info).length + 2 : 0;
  if (added && isPhone(info)) {
    await test.step("leaves it out again and lets the message go: the panel puts it back", async () => {
      const message = await leaveOut(page, info, "walk-2.jpg");
      const out = place(page).locator('[data-slot="uploads-left-out"]');
      await expect(out).toContainText("1 left out");
      await expect(message).toBeHidden({ timeout: 15_000 });
      await press(info, out.getByRole("button"));
      await shot(page, info, "left-out");
      await press(info, panel(page).locator('[data-slot="uploads-put-back"]'));
      await expect(panel(page).locator('[data-slot="uploads-left-out-files"]')).toHaveCount(0);
      await closePanel(page);
      await inDrive(page, "walk-2.jpg");
      await expect(out).toHaveCount(0);
    });
  }
  if (added && !isPhone(info)) {
    files += await test.step("picks a folder", async () => {
      const roll = await folderOf(page, info, "Walk roll", ["walk-pick.jpg"]);
      await (await picker(page, info, "staff", "folder")).setFiles(roll);
      await inDrive(page, "walk-pick.jpg");
      return 1;
    });
    files += await test.step("drops two files, then a folder with a hidden one in it", async () => {
      const two = await folderOf(page, info, "Loose", ["walk-drop-1.jpg", "walk-drop-2.jpg"]);
      await drop(
        page,
        info,
        ["walk-drop-1.jpg", "walk-drop-2.jpg"].map((name) => join(two, name)),
      );
      // Both have their row at once, whatever Google is still doing.
      await expect(fileRow(page, "walk-drop-1.jpg")).toBeVisible();
      await expect(fileRow(page, "walk-drop-2.jpg")).toBeVisible();
      await drop(page, info, [
        await folderOf(page, info, "Walk day", ["walk-roll.jpg"], ".DS_Store"),
      ]);
      // Every file in the folder goes, the hidden one too: nothing is left out by itself.
      for (const name of ["walk-drop-1.jpg", "walk-drop-2.jpg", ".DS_Store", "walk-roll.jpg"]) {
        await inDrive(page, name);
      }
      return 4;
    });
    files +=
      await test.step("closes MaxOff while a big file is sent: it asks first, and staying finishes it", () =>
        closing(page, info));
  }
  await test.step("marks it done", () => markDone(page, info, files, NOTE));
  await shot(page, info, "handed-in");
}

/** A big file on a slow line, another screen of MaxOff, and the tab closed: the browser asks first. */
async function closing(page: Page, info: TestInfo): Promise<number> {
  const cdp = await page.context().newCDPSession(page);
  const line = (uploadThroughput: number) =>
    cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput,
    });
  const big = info.outputPath("walk-big.mov");
  await writeFile(big, Buffer.alloc(24 * 1024 * 1024, 7));
  const task = page.url();
  await cdp.send("Network.enable");
  await line(1.5 * 1024 * 1024);
  await place(page).locator('[data-slot="uploads-files-input"]').setInputFiles(big);
  await expect(fileRow(page, "walk-big.mov")).toContainText("Uploading");
  await expect(place(page).locator('[data-slot="uploads-keep-open"]')).toBeVisible();
  await press(info, page.getByRole("link", { name: "My Day" }).filter({ visible: true }).first());
  await expect(page).toHaveURL(/\/my-day$/);
  const asked = page.waitForEvent("dialog");
  await page.close({ runBeforeUnload: true });
  const dialog = await asked;
  expect(dialog.type()).toBe("beforeunload");
  await dialog.dismiss();
  await expect(page).toHaveURL(/\/my-day$/);
  await line(-1);
  await cdp.detach();
  await page.goBack();
  await expect(page).toHaveURL(task);
  await inDrive(page, "walk-big.mov");
  return 1;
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
    (await addFiles(page, info, "staff", ["walk-1-fixed.jpg"])) ? 1 : 0);
  await test.step("marks it done again", () => markDone(page, info, files, "No logo now."));
}

async function approve(page: Page, info: TestInfo): Promise<void> {
  await expect(place(page).locator('[data-slot="uploads-version"]')).toContainText("Sent back");
  await shot(page, info, "to-approve");
  await press(info, step(page, "Approve"));
  await press(info, question(page).getByRole("button", { name: "Approve task" }));
}

async function check(page: Page, info: TestInfo): Promise<void> {
  await approve(page, info);
  await expect(status(page)).toHaveText("Checked");
  await expect(standing(page)).toHaveText("Waiting for the Owner's approval");
  await shot(page, info, "approved");
}

async function finish(page: Page, info: TestInfo): Promise<void> {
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
  await test.step("reopened: the version before stays as it was handed in", async () => {
    await choose(page, info, "Reopen task");
    await reason(page, info, "One more look.", "Reopen task");
    await expect(status(page)).toHaveText("In progress");
    await expect(place(page).locator('[data-slot="uploads-version"]').first()).toContainText(
      "Reopened",
    );
  });
  // Whoever isn't on the task adds no files: for the Owner the upload link is the one way.
  if ((await place(page).locator('[data-slot="uploads-button"]').count()) > 0) {
    await test.step("the Owner's one way: an upload link, a file sent by it, Stop link", async () => {
      await expect(place(page).locator('[data-slot="uploads-files-input"]')).toHaveCount(0);
      await sendByLink(page, await makeLink(page, info, "owner"), SECOND_SENDER);
      // The alert is for the task's Admins, so the Owner's page reads itself as they come back to its window.
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      const sender = place(page).locator('[data-slot="uploads-sender"]', {
        hasText: SECOND_SENDER,
      });
      await expect(sender).toBeVisible({ timeout: 60_000 });
      await stopLink(page, info);
      await expect(sender).toBeVisible();
      await expect(status(page)).toHaveText("In progress");
    });
  }
  await test.step("cancelled: nothing is left open", async () => {
    await choose(page, info, "Cancel task");
    await reason(page, info, "The walk is finished.", "Cancel task");
    await expect(status(page)).toHaveText("Cancelled");
    await expect(page.locator('[data-slot="task-cancel-reason"]')).toContainText(
      "The walk is finished.",
    );
  });
  await shot(page, info, "cancelled");
}

const PARTS: [WalkRole, string, (page: Page, info: TestInfo) => Promise<void>][] = [
  ["admin", "the Admin makes the shoot, adds files, makes an upload link and stops it", makeIt],
  ["staff", "the Crew member adds files every way there is and marks it done", doIt],
  ["admin", "the Admin sends it back", sendBack],
  ["staff", "the Crew member adds the new version and marks it done again", doItAgain],
  ["admin", "the Admin approves", check],
  ["owner", "the Owner approves, reopens it, makes a link of their own, and cancels it", finish],
];

test.describe.configure({ mode: "serial" });
for (const [index, [role, does, walk]] of PARTS.entries()) {
  test.describe(`part ${index + 1}`, () => {
    test.use({ role });

    test(does, async ({ page }, info) => {
      test.setTimeout(240_000);
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      if (index === 0) await clear(page, info, titleOf(info));
      else if (!(await find(page, info, titleOf(info))))
        throw new Error("The walk's task isn't there.");
      await walk(page, info);
      expect(errors, "no script on the way threw").toEqual([]);
    });
  });
}
