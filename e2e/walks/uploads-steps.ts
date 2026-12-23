import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { expect, type FileChooser, type Locator, type Page, type TestInfo } from "@playwright/test";

import type { WalkRole } from "./as-role";
import { place, press, question, shot, standing, status, step } from "./task-steps";

/** What walks of the Uploads place share: every way a file gets onto a task, by the taps a person makes. */

export const fileRow = (page: Page, name: string) =>
  place(page).locator('[data-slot="uploads-file"]', { hasText: name });

/** Real photos, each its own: what a camera leaves, only smaller. */
export async function photos(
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
export async function folderOf(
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
export async function picker(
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
export async function addFiles(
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
export async function inDrive(page: Page, name: string): Promise<void> {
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
export async function leaveOut(page: Page, info: TestInfo, name: string): Promise<Locator> {
  await press(info, fileRow(page, name).getByRole("button", { name: /^Leave out/ }));
  await press(info, question(page).getByRole("button", { name: "Leave it out" }));
  const message = page.locator("[data-sonner-toast]", { hasText: "Moved to Drive's trash" });
  await expect(message).toBeVisible();
  return message;
}

/** Files from the computer's own folder, held over the page and let go (a laptop). */
export async function drop(page: Page, info: TestInfo, paths: string[]): Promise<void> {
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
export async function markDone(
  page: Page,
  info: TestInfo,
  files: number,
  note: string,
): Promise<void> {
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

/** Everyone has finished: the one button, its question with the tick, and the link is over. */
export async function stopLink(page: Page, info: TestInfo): Promise<void> {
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
export async function makeLink(page: Page, info: TestInfo, who: WalkRole): Promise<string> {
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
export async function sendByLink(page: Page, link: string, name: string): Promise<void> {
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

/**
 * Back to MaxOff's window until somebody outside is there. The alert is for the task's Admins, so the Owner's
 * page reads itself on a return, at most every 5 seconds: opening the sender's window was one too, and may
 * have been just now.
 */
export async function comeBackTo(page: Page, sender: Locator): Promise<void> {
  await expect(async () => {
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(sender).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 60_000 });
}
