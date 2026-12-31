import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { Locator, Page, Route, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";

import { encryptToken } from "../src/core/drive/token-crypto";
import { addISTDays, istInstant, systemClock, todayIST } from "../src/core/time";

import { E2E_DRIVE_TOKEN_KEY, FAKE_GOOGLE_URL } from "./fake-google-config";

import {
  animationsSettled,
  expectBackStack,
  expectNoHorizontalScroll,
  hydrated,
  insertAs,
  memberIdOf,
  removeTaskTypesNamed,
  removeTasksTitled,
  rowAction,
  rpcAs,
  runInstalled,
  serviceDelete,
  serviceInsert,
  serviceSelect,
  signIn,
  storageStateFor,
  taskTypeId,
  uploadsReady,
  USERS,
} from "./helpers";

/**
 * The files people add to a task (v5.0 "Hand in work", WORKFLOWS §5C; one Uploads place since v5.5,
 * approved by the owner on 22 Dec 2026): what whoever does the work sees, adds and leaves out; what a
 * reviewer opens; Mark done's lines; the Approvals row's "v1 · 2 files"; Drive needing a reconnect; and
 * a file's one row from the pick to Drive, whatever re-reads the page meanwhile. Uploads run against
 * the fake Google (`e2e/fake-google.ts`); the other files are recorded rows. The upload link is
 * `uploads-card.spec.ts`. The Drive connection is one row per organisation, so this file runs in the
 * serial organisation-wide chain (playwright.config.ts `WORKING_HOURS_SPECS`: 1280, then 375, then
 * 430 px). ✕'s question and the panel are layers: installed, back closes them (ARCHITECTURE §14.2).
 */
test.describe.configure({ mode: "serial" });

const owner = USERS.owner;
const staff = USERS.staff;
const ACCOUNT = "e2e-handin-account";

const prefixOf = (info: TestInfo) => `HI ${info.project.name} `;

async function orgId(): Promise<string> {
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  return org!.id;
}

async function driveRow(state: "connected" | "needs_reconnect"): Promise<void> {
  await serviceDelete("drive_account?org_id=not.is.null");
  await serviceInsert("drive_account", {
    org_id: await orgId(),
    google_email: "studio-drive-test@example.com",
    google_sub: ACCOUNT,
    refresh_token_encrypted: "v1.placeholder.placeholder",
    state,
    connected_by: await memberIdOf(owner.email),
    connected_at: new Date("2026-11-18T04:30:00Z").toISOString(),
    quota_total_bytes: 2_000_000_000_000,
    quota_used_bytes: 1_000_000_000,
  });
}

/** A task the Owner gives the seeded Crew member, the seeded Admin approving it. */
async function handinTask(title: string): Promise<string> {
  const staffId = await memberIdOf(staff.email);
  return rpcAs<string>(owner.email, owner.password, "task_create", {
    title,
    description: null,
    task_type_id: await taskTypeId("Normal"),
    client_id: null,
    priority: "medium",
    due_at: istInstant(addISTDays(todayIST(), 3), "18:00"),
    assignee_ids: [staffId],
    primary_owner_id: staffId,
    approving_admin_id: await memberIdOf(USERS.admin.email),
  });
}

/** The Crew primary has noted and started it, so Mark done is the page's next step. */
async function started(taskId: string): Promise<void> {
  await rpcAs(staff.email, staff.password, "task_acknowledge", { task_id: taskId });
  await rpcAs(staff.email, staff.password, "task_start", { task_id: taskId });
}

/** A file already in Drive for the open version (what a finished upload leaves): the row, and the
 * file itself in the fake Drive, by the name MaxOff gives it there. */
async function fileInDrive(
  taskId: string,
  name: string,
  size: number,
  addedBy: string,
): Promise<void> {
  const parent = "e2e-folder-v1";
  const id = `e2e-${taskId.slice(0, 8)}-${name.replace(/\W/g, "")}`;
  for (const item of [
    { id: parent, name: "the task's folder", size: 0, parents: ["fake-root"] },
    { id, name: `v1 - ${name}`, size, parents: [parent] },
  ]) {
    await fakeGoogle(`add/${encodeURIComponent(JSON.stringify(item))}`);
  }
  await serviceInsert("handin_files", {
    org_id: await orgId(),
    task_id: taskId,
    version: 1,
    added_by: await memberIdOf(addedBy),
    name,
    relative_path: "",
    size_bytes: size,
    state: "done",
    account_sub: ACCOUNT,
    drive_parent_id: parent,
    drive_file_id: id,
    done_at: systemClock().toISOString(),
    check_kind: "size_only",
  });
}

// --- the fake Google (e2e/fake-google.ts): real sessions, trash and moves, and refusals ----------

const FAKE_ACCOUNT = "fake-account";

async function fakeGoogle(path: string): Promise<unknown> {
  const response = await fetch(`${FAKE_GOOGLE_URL}/__fake/${path}`);
  return response.json();
}

type FakeFile = { id: string; name: string; size: number; trashed: boolean; parents: string[] };
type FakeDriveState = {
  cancelled: string[];
  sessions: { name: string; done: boolean }[];
  files: FakeFile[];
};

const fakeState = () => fakeGoogle("state") as Promise<FakeDriveState>;
const fakeFile = async (name: string) => (await fakeState()).files.find((f) => f.name === name);
const trashed = async (name: string) => (await fakeFile(name))?.trashed;

/** The studio's Drive connected to the fake Google: a sealed refresh token and the root folder. */
async function connectFakeDrive(): Promise<void> {
  await fakeGoogle("reset");
  const org = await orgId();
  await serviceDelete("drive_folders?id=not.is.null");
  await serviceDelete("drive_folder_claims?account_sub=not.is.null");
  await serviceDelete("drive_account?org_id=not.is.null");
  await serviceInsert("drive_account", {
    org_id: org,
    google_email: "test-drive@example.com",
    google_sub: FAKE_ACCOUNT,
    refresh_token_encrypted: await encryptToken("fake-refresh", E2E_DRIVE_TOKEN_KEY),
    state: "connected",
    connected_by: await memberIdOf(owner.email),
    connected_at: systemClock().toISOString(),
    quota_total_bytes: 2_000_000_000_000,
    quota_used_bytes: 1_000_000_000_000,
    quota_checked_at: systemClock().toISOString(),
  });
  await serviceInsert("drive_folders", {
    org_id: org,
    account_sub: FAKE_ACCOUNT,
    kind: "root",
    drive_folder_id: "fake-root",
    name: "MaxOff",
  });
}

// --- the Uploads place ------------------------------------------------------------------------------

const place = (page: Page) => page.locator('[data-slot="uploads-place"]');
/** One file's row on the card, by the name it was added with. */
const fileRow = (page: Page, name: string) =>
  place(page).locator('[data-slot="uploads-file"]', { hasText: name });
const leaveButton = (page: Page, name: string) =>
  fileRow(page, name).getByRole("button", { name: `Leave out ${name}` });
const leftOutRow = (page: Page) => place(page).locator('[data-slot="uploads-left-out"]');
/** The panel behind the card's quiet rows, and a file's row in it, by its name in Drive. */
const panel = (page: Page) => page.locator('[data-slot="uploads-details"]');
const panelRow = (page: Page, name: string) =>
  panel(page).locator('[data-slot="uploads-file-details"]', { hasText: name });
const leftOutFile = (page: Page, name: string) =>
  panel(page).locator('[data-slot="uploads-left-out-file"]', { hasText: name });
const question = (page: Page, name: string) =>
  page.getByRole("alertdialog", { name: `Leave out ${name}?` });
const toastSaying = (page: Page, text: string | RegExp) =>
  page.locator("[data-sonner-toast]", { hasText: text }).first();
const doneWindow = (page: Page) => page.getByRole("dialog", { name: "Mark done" });
const wide = (page: Page) => (page.viewportSize()?.width ?? 0) >= 768;

/** Picks files through the card's own picker. */
async function addFiles(page: Page, files: { name: string; bytes: number; fill?: number }[]) {
  await place(page)
    .locator('[data-slot="uploads-files-input"]')
    .setInputFiles(
      files.map((file) => ({
        name: file.name,
        mimeType: "image/jpeg",
        buffer: Buffer.alloc(file.bytes, file.fill ?? file.name.length),
      })),
    );
}

/** Its row says In Drive: Google has it. MaxOff's own record says so a moment later (poll for it). */
async function inDrive(page: Page, name: string) {
  await expect(fileRow(page, name)).toContainText("In Drive", { timeout: 20_000 });
}

/** ✕ and its question, answered. */
async function leaveOut(page: Page, name: string) {
  await leaveButton(page, name).click();
  await question(page, name).getByRole("button", { name: "Leave it out" }).click();
  await expect(question(page, name)).toBeHidden();
}

/** The panel, from a file's own row (for whoever does the work the row holds ✕ and ↗ too). */
async function openRow(page: Page, name: string) {
  await fileRow(page, name).locator('[data-slot="row-open"]').click();
  await expect(panel(page)).toBeVisible();
}

async function openLeftOut(page: Page) {
  await leftOutRow(page).getByRole("button").click();
  await expect(panel(page)).toBeVisible();
}

async function closePanel(page: Page) {
  await page.keyboard.press("Escape");
  await expect(panel(page)).toBeHidden();
}

/** Counts a file's rows on every frame until it is asked: the fewest and the most there were. */
async function watchRows(page: Page, name: string) {
  const watching = await page.evaluateHandle((text) => {
    const seen = { fewest: Number.POSITIVE_INFINITY, most: 0, on: true };
    const look = () => {
      if (!seen.on) return;
      const rows = [...document.querySelectorAll('[data-slot="uploads-file"]')].filter(
        (row) => row.textContent?.includes(text) && row.checkVisibility(),
      ).length;
      seen.fewest = Math.min(seen.fewest, rows);
      seen.most = Math.max(seen.most, rows);
      requestAnimationFrame(look);
    };
    look();
    return seen;
  }, name);
  return () =>
    watching.evaluate((seen) => {
      seen.on = false;
      return { fewest: seen.fewest, most: seen.most };
    });
}

/**
 * Calls to `url` go to `how` until the answer is called; from then on they pass. The route itself stays: taken
 * away (`unroute`), Chrome 153 now and then never lets go of a request that is just leaving, any request of the
 * page, and here that is the next piece of a file (CI, 24 Dec 2026: "Uploading 2%" for good, nothing sent).
 */
async function cutOff(
  page: Page,
  url: string,
  how: (route: Route) => Promise<void>,
): Promise<() => void> {
  let on = true;
  await page.route(url, (route) => (on ? how(route) : route.fallback()));
  return () => {
    on = false;
  };
}

/** The page reads itself again (an RSC answer for this task that is no prefetch), once `because` ran. */
async function reRead(page: Page, taskId: string, because: () => Promise<unknown>) {
  const answer = page.waitForResponse(
    (response) =>
      response.request().headers()["rsc"] === "1" &&
      !response.request().headers()["next-router-prefetch"] &&
      new URL(response.url()).pathname === `/tasks/${taskId}`,
  );
  await because();
  await (await answer).finished();
}

test.describe("whoever does the work", () => {
  test.use({ storageState: storageStateFor("staff") });

  test("nothing in yet: one line and one button that opens the picker at once", async ({
    page,
  }, info) => {
    await connectFakeDrive();
    await removeTasksTitled(prefixOf(info));
    const taskId = await handinTask(`${prefixOf(info)}empty`);
    await started(taskId);
    await page.goto(`/tasks/${taskId}`);
    await uploadsReady(page);
    await expect(place(page)).toHaveText(/^No files yet\.(Pick a folder)?Upload files$/);
    await expectNoHorizontalScroll(page);
    // One way: no question, the picker itself.
    const chooser = page.waitForEvent("filechooser");
    await place(page).getByRole("button", { name: "Upload files" }).click();
    const picker = await chooser;
    expect(picker.isMultiple()).toBe(true);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await picker.setFiles([
      { name: "cover.jpg", mimeType: "image/jpeg", buffer: Buffer.alloc(1200, 1) },
    ]);
    await inDrive(page, "cover.jpg");
    await expect(place(page).getByRole("button", { name: "Add more" })).toBeVisible();
    // The same file again: said, not added twice.
    await addFiles(page, [{ name: "cover.jpg", bytes: 1200, fill: 1 }]);
    await expect(toastSaying(page, "cover.jpg is already in.")).toBeVisible();
    await expect(place(page).locator('[data-slot="uploads-file"]')).toHaveCount(1);
  });

  test("their files in full, ✕ and its question (back closes it), Mark done's line", async ({
    page,
  }, info) => {
    await connectFakeDrive();
    await removeTasksTitled(prefixOf(info));
    const taskId = await handinTask(`${prefixOf(info)}brand reel`);
    await fileInDrive(taskId, "C0041.MP4", 1_900_000_000, staff.email);
    await fileInDrive(taskId, "IMG_2210.HEIC", 3_200_000, staff.email);
    await started(taskId);
    await runInstalled(page);
    await page.goto("/my-day");
    await page.goto(`/tasks/${taskId}`);
    await uploadsReady(page);

    await expect(place(page).getByRole("heading", { name: "Uploads" })).toBeVisible();
    await expect(place(page).locator('[data-slot="uploads-file"]')).toHaveCount(2);
    await expect(fileRow(page, "C0041.MP4")).toContainText("1.8 GB · In Drive");
    // Q6: the Crew never get a Drive link.
    await expect(place(page).locator('a[href*="drive.google.com"]')).toHaveCount(0);
    await expectNoHorizontalScroll(page);
    // A tap on a file opens everything about it; back closes that, and the task stays.
    await openRow(page, "C0041.MP4");
    await expect(page.getByRole("dialog", { name: "Uploads" })).toContainText("2 files · 1.8 GB");
    await expect(panelRow(page, "C0041.MP4")).toContainText(/1\.8 GB · You · \d/);
    await expectBackStack(page, [{ closes: panel(page), url: new RegExp(`/tasks/${taskId}$`) }]);

    // The question is a layer: back closes it and the task stays.
    await leaveButton(page, "IMG_2210.HEIC").click();
    await expect(question(page, "IMG_2210.HEIC")).toContainText(
      "It goes to Drive's trash. You can put it back until the task is marked done.",
    );
    await page.goBack();
    await expect(question(page, "IMG_2210.HEIC")).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`/tasks/${taskId}$`));

    await leaveOut(page, "IMG_2210.HEIC");
    await expect(fileRow(page, "IMG_2210.HEIC")).toHaveCount(0);
    await expect(leftOutRow(page)).toHaveText("1 left out");
    const [row] = await serviceSelect<{ state: string }>(
      `handin_files?task_id=eq.${taskId}&name=eq.IMG_2210.HEIC&select=state`,
    );
    expect(row?.state).toBe("left_out");

    // The panel is one layer: back closes it, and the next back leaves the task.
    await openLeftOut(page);
    await expect(leftOutFile(page, "IMG_2210.HEIC")).toContainText(
      "3.1 MB · You · left out by you",
    );
    await expectBackStack(page, [{ closes: panel(page), url: new RegExp(`/tasks/${taskId}$`) }]);

    // Mark done says what goes with it.
    await page.getByRole("button", { name: "Mark done" }).first().click();
    await expect(doneWindow(page).locator('[data-slot="uploads-done"]')).toHaveText(
      "1 file1.8 GB · all in Drive",
    );
    await expectBackStack(page, [
      { closes: doneWindow(page), url: new RegExp(`/tasks/${taskId}$`) },
      { url: /\/my-day$/ },
    ]);
  });

  test("a colleague's file in brief; a stuck one says so, and Mark done stops waiting for it", async ({
    page,
  }, info) => {
    await driveRow("connected");
    await removeTasksTitled(prefixOf(info));
    const taskId = await handinTask(`${prefixOf(info)}together`);
    const coming = async (name: string, by: string, minutesAgo: number) => {
      const then = new Date(systemClock().getTime() - minutesAgo * 60_000).toISOString();
      return serviceInsert("handin_files", {
        org_id: await orgId(),
        task_id: taskId,
        version: 1,
        added_by: await memberIdOf(by),
        name,
        relative_path: "",
        size_bytes: 4_000_000,
        state: "uploading",
        account_sub: ACCOUNT,
        session_uri_encrypted: "v1.placeholder.placeholder",
        session_opened_at: then,
        last_moved_at: then,
        created_at: then,
        updated_at: then,
      });
    };
    await coming("hers.mov", USERS.admin.email, 1);
    await coming("mine.mov", staff.email, 16);
    await started(taskId);
    await page.goto(`/tasks/${taskId}`);
    await uploadsReady(page);
    await expect(fileRow(page, "hers.mov")).toContainText(/ · Uploading$/);
    await expect(fileRow(page, "mine.mov")).toContainText("Stuck · Add it again to finish it.");
    await page.getByRole("button", { name: "Mark done" }).first().click();
    await expect(doneWindow(page).locator('[data-slot="uploads-done"]')).toContainText(
      "is still uploading 1 file. Wait for it, or leave it out.",
    );
    // The stuck one would stay behind: said before it is marked done.
    await expect(doneWindow(page).locator('[data-slot="uploads-done-behind"]')).toHaveText(
      "1 file isn't in and won't be handed in.",
    );
  });

  test("Drive needing a reconnect: one quiet line, no button, and Mark done still works", async ({
    page,
  }, info) => {
    await driveRow("needs_reconnect");
    await removeTasksTitled(prefixOf(info));
    const taskId = await handinTask(`${prefixOf(info)}menu photos`);
    await started(taskId);
    await page.goto(`/tasks/${taskId}`);
    await uploadsReady(page);
    await expect(place(page)).toHaveText(
      "Uploads start again once the Owner reconnects Google Drive. You can still mark the task done.",
    );
    await expect(place(page).getByRole("button")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Mark done" }).first()).toBeVisible();
    await driveRow("connected");
  });
});

test.describe("Takes files, the Owner's per-type setting", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("turned off in Settings → Task types, its tasks have no Uploads and still mark done", async ({
    page,
    browser,
  }, info) => {
    // v5.0 "Has hand-in" (owner 25 Nov 2026), "Takes files" since v5.5: on for every type to start
    // with; the Owner turns it off for a type with nothing to add.
    await driveRow("connected");
    await removeTasksTitled(prefixOf(info));
    const typeName = `${prefixOf(info)}Call`;
    await removeTaskTypesNamed(typeName);
    await serviceInsert("task_types", {
      org_id: await orgId(),
      name: typeName,
      kind: "normal",
      position: "z9",
    });
    const [created] = await serviceSelect<{ id: string; has_handin: boolean }>(
      `task_types?name=eq.${encodeURIComponent(typeName)}&select=id,has_handin`,
    );
    expect(created?.has_handin).toBe(true);

    await page.goto("/settings/task-types");
    await hydrated(page);
    const row = page.locator('[data-slot="task-type"]', { hasText: typeName });
    // On a phone a Settings row's Edit sits in its ⋯ sheet (V2, P2).
    await rowAction(page, row, typeName, "Edit");
    const edit = page.getByRole("dialog", { name: `Edit ${typeName}` });
    const box = edit.getByRole("checkbox", { name: "Takes files" });
    await expect(box).toBeChecked();
    await box.click();
    await edit.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Task type saved")).toBeVisible();
    await expect(row).toContainText("Normal · no files");

    const staffId = await memberIdOf(staff.email);
    const taskId = await rpcAs<string>(owner.email, owner.password, "task_create", {
      title: `${prefixOf(info)}weekly call`,
      description: null,
      task_type_id: created?.id,
      client_id: null,
      priority: "medium",
      due_at: istInstant(addISTDays(todayIST(), 3), "18:00"),
      assignee_ids: [staffId],
      primary_owner_id: staffId,
      approving_admin_id: null,
    });
    await started(taskId);
    const crew = await browser.newContext({ storageState: storageStateFor("staff") });
    try {
      const crewPage = await crew.newPage();
      await crewPage.goto(`/tasks/${taskId}`);
      await hydrated(crewPage);
      await expect(crewPage.getByRole("button", { name: "Mark done" }).first()).toBeVisible();
      await expect(place(crewPage)).toHaveCount(0);
      await crewPage.getByRole("button", { name: "Mark done" }).first().click();
      await expect(doneWindow(crewPage)).toBeVisible();
      await expect(doneWindow(crewPage).locator('[data-slot="uploads-done"]')).toHaveCount(0);
    } finally {
      await crew.close();
      await removeTasksTitled(prefixOf(info));
      await removeTaskTypesNamed(typeName);
    }
  });
});

test.describe("the approving Admin", () => {
  test.use({ storageState: storageStateFor("admin") });

  test("what was handed in: names that open in Drive, the rest in the panel, and Approvals says v1 · 2 files", async ({
    page,
  }, info) => {
    await connectFakeDrive();
    await driveRow("connected");
    await removeTasksTitled(prefixOf(info));
    const title = `${prefixOf(info)}cafe reel`;
    const taskId = await handinTask(title);
    await fileInDrive(taskId, "C0061.MP4", 2_400_000_000, staff.email);
    await fileInDrive(taskId, "preview.html", 18_000, staff.email);
    await serviceInsert("handin_folders", {
      org_id: await orgId(),
      task_id: taskId,
      version: 1,
      account_sub: ACCOUNT,
      relative_path: "",
      drive_folder_id: "e2e-folder-v1",
    });
    await rpcAs(staff.email, staff.password, "task_submit_done", {
      task_id: taskId,
      note: "Final cut is C0061",
    });

    await runInstalled(page);
    await page.goto("/approvals");
    await page.goto(`/tasks/${taskId}`);
    await uploadsReady(page);
    // Names only, each opening in Drive from its own mark, a web page or program with a word of care;
    // nobody adds from Mark done on.
    await expect(place(page).locator('[data-slot="uploads-list"]')).toHaveText(
      /^C0061\.MP4preview\.htmlCheck before opening$/,
    );
    await expect(place(page).locator('[data-slot="uploads-button"]')).toHaveCount(0);
    const open = fileRow(page, "C0061.MP4").getByRole("link", {
      name: "Open C0061.MP4 in Drive",
    });
    await expect(open).toHaveAttribute("href", /^https:\/\/drive\.google\.com\/file\/d\/e2e-/);
    await expect(open).toHaveAttribute("target", "_blank");
    await expect(place(page).locator('[data-slot="uploads-folder"]')).toHaveAttribute(
      "href",
      "https://drive.google.com/drive/folders/e2e-folder-v1",
    );
    await expect(page.locator('[data-slot="task-hand-in-note"]')).toContainText(
      "Final cut is C0061",
    );
    await expectNoHorizontalScroll(page);

    // One tap in: who and when, sizes, and a program or web page flagged, never blocked (Q13, Q4).
    await fileRow(page, "C0061.MP4").getByRole("button").click();
    await expect(page.getByRole("dialog", { name: "Uploads" })).toContainText("2 files · 2.2 GB");
    await expect(panel(page)).toContainText(/Handed in by .+, \d{1,2} \w{3}, /);
    await expect(panelRow(page, "C0061.MP4")).toContainText("2.2 GB");
    await expect(panelRow(page, "preview.html")).toContainText("Check before opening");
    await expectBackStack(page, [
      { closes: panel(page), url: new RegExp(`/tasks/${taskId}$`) },
      { url: /\/approvals$/ },
    ]);

    // Request changes lists the version's files to tick for redo (owner 18 Dec 2026), then the reason.
    await page.goto(`/tasks/${taskId}`);
    await uploadsReady(page);
    await page.getByRole("button", { name: "Request changes" }).first().click();
    const reason = page.getByRole("dialog", { name: "Request changes" });
    await expect(reason.locator('[data-slot="task-redo-files"]')).toContainText(
      "Which files need redoing?",
    );
    await expect(reason.getByRole("checkbox")).toHaveCount(2);
    await expect(reason.getByRole("textbox")).toHaveAttribute("placeholder", "Say what to fix.");
    await expect(reason).toContainText("New files go into the next version.");
    await page.keyboard.press("Escape");
    await expect(reason).toBeHidden();

    await page.goto("/approvals");
    await expect(page.getByText(title)).toBeVisible();
    await expect(page.locator("body")).toContainText("v1 · 2 files");
  });

  test("a task of their own: each file opens in Drive from its row, a web page with a word of care, and a tap on the row says the rest", async ({
    page,
  }, info) => {
    await connectFakeDrive();
    await driveRow("connected");
    await removeTasksTitled(prefixOf(info));
    const adminId = await memberIdOf(USERS.admin.email);
    const taskId = await rpcAs<string>(owner.email, owner.password, "task_create", {
      title: `${prefixOf(info)}admin's own`,
      description: null,
      task_type_id: await taskTypeId("Normal"),
      client_id: null,
      priority: "medium",
      due_at: istInstant(addISTDays(todayIST(), 3), "18:00"),
      assignee_ids: [adminId],
      primary_owner_id: adminId,
      approving_admin_id: null,
    });
    await fileInDrive(taskId, "C0071.MP4", 2_400_000_000, USERS.admin.email);
    await fileInDrive(taskId, "preview.html", 18_000, USERS.admin.email);
    await page.goto(`/tasks/${taskId}`);
    await uploadsReady(page);
    await expect(fileRow(page, "C0071.MP4")).toContainText(/2\.2 GB · In Drive$/);
    await expect(fileRow(page, "preview.html")).toContainText(
      "18 KB · In Drive · Check before opening",
    );
    const open = fileRow(page, "C0071.MP4").getByRole("link", { name: "Open C0071.MP4 in Drive" });
    await expect(open).toHaveAttribute("href", /^https:\/\/drive\.google\.com\/file\/d\/e2e-/);
    await expect(open).toHaveAttribute("target", "_blank");
    // ✕ and ↗ side by side, in the row and in the panel: each a whole target, neither over the other.
    const apart = async (cross: Locator, elsewhere: Locator, least: number) => {
      const [a, b] = [(await cross.boundingBox())!, (await elsewhere.boundingBox())!];
      for (const { width, height } of [a, b])
        expect(Math.min(width, height)).toBeGreaterThanOrEqual(least);
      expect(a.x + a.width, "✕ ends where ↗ starts").toBeLessThanOrEqual(b.x + 0.5);
    };
    await apart(leaveButton(page, "C0071.MP4"), open, wide(page) ? 32 : 44);
    await expectNoHorizontalScroll(page);
    // ↗ and ✕ keep their own taps; the rest of the row opens the panel.
    await openRow(page, "C0071.MP4");
    await expect(panelRow(page, "C0071.MP4")).toContainText(/2\.2 GB · You · \d/);
    await animationsSettled(page);
    await apart(
      panelRow(page, "C0071.MP4").getByRole("button", { name: /^Leave out/ }),
      panelRow(page, "C0071.MP4").getByRole("link", { name: /in Drive$/ }),
      wide(page) ? 32 : 44,
    );
    await closePanel(page);
    await leaveButton(page, "C0071.MP4").click();
    await expect(question(page, "C0071.MP4")).toBeVisible();
  });

  test("a long list of files to redo is cut through a name, so it is seen to go on", async ({
    page,
  }, info) => {
    await connectFakeDrive();
    await driveRow("connected");
    await removeTasksTitled(prefixOf(info));
    const taskId = await handinTask(`${prefixOf(info)}seven files`);
    for (let n = 1; n <= 7; n += 1) {
      await fileInDrive(taskId, `photo-${n}.jpg`, 1_000 * n, staff.email);
    }
    await rpcAs(staff.email, staff.password, "task_submit_done", { task_id: taskId });
    await page.goto(`/tasks/${taskId}`);
    await uploadsReady(page);
    await page.getByRole("button", { name: "Request changes" }).first().click();
    const list = page
      .getByRole("dialog", { name: "Request changes" })
      .getByRole("list", { name: "Which files need redoing?" });
    await expect(list.getByRole("checkbox")).toHaveCount(7);
    // How much of the row at the list's lower edge is in sight.
    const seen = await list.evaluate((ul) => {
      const edge = ul.getBoundingClientRect().bottom;
      const rows = [...ul.children].map((row) => row.getBoundingClientRect());
      const cut = rows.find((row) => row.top < edge && row.bottom > edge + 1);
      return cut ? (edge - cut.top) / cut.height : 1;
    });
    expect(seen).toBeGreaterThan(0.25);
    expect(seen).toBeLessThan(0.75);
  });

  test("adds files too: under their own name, theirs to leave out and put back; the Crew read whose they are", async ({
    page,
    browser,
  }, info) => {
    await connectFakeDrive();
    await removeTasksTitled(prefixOf(info));
    const taskId = await handinTask(`${prefixOf(info)}admin adds`);
    const phone = !wide(page);
    if (phone) await runInstalled(page);
    await page.goto("/tasks");
    await page.goto(`/tasks/${taskId}`);
    await uploadsReady(page);
    await place(page).getByRole("button", { name: "Uploads" }).click();
    const asked = page.locator('[data-slot="uploads-choice"]');
    const chooser = page.waitForEvent("filechooser");
    await asked.getByRole("button", { name: "Upload files" }).click();
    await (
      await chooser
    ).setFiles([{ name: "logo.png", mimeType: "image/png", buffer: Buffer.alloc(1700, 3) }]);
    await expect(asked).toBeHidden();
    // Names only on an Admin's card: a word while it is on its way, none once it is in.
    const row = fileRow(page, "logo.png");
    await expect(row).toBeVisible();
    await expect(row.locator('[data-slot="row-state"]')).toHaveCount(0, { timeout: 20_000 });
    await expect(row.getByRole("link", { name: "Open logo.png in Drive" })).toBeVisible();

    // Everything else is in the panel, ✕ too; its question is a layer over the panel.
    await row.getByRole("button").click();
    const mine = panelRow(page, "logo.png");
    await expect(mine).toContainText("2 KB · You · ");
    const leave = mine.getByRole("button", { name: "Leave out logo.png" });
    await leave.click();
    await expect(question(page, "logo.png")).toBeVisible();
    if (phone) {
      await page.goBack();
      await expect(question(page, "logo.png")).toBeHidden();
      await expect(panel(page)).toBeVisible();
      await leave.click();
    }
    await question(page, "logo.png").getByRole("button", { name: "Leave it out" }).click();
    await expect.poll(() => trashed("v1 - logo.png")).toBe(true);
    await leftOutFile(page, "logo.png")
      .getByRole("button", { name: /^Put back/ })
      .click();
    await expect(mine).toBeVisible();
    await expect.poll(() => trashed("v1 - logo.png")).toBe(false);
    if (phone) {
      await expectBackStack(page, [
        { closes: panel(page), url: new RegExp(`/tasks/${taskId}$`) },
        { url: /\/tasks$/ },
      ]);
    }
    const [record] = await serviceSelect<{ added_by: string; on_behalf_of: string | null }>(
      `handin_files?task_id=eq.${taskId}&select=added_by,on_behalf_of`,
    );
    expect(record).toEqual({
      added_by: await memberIdOf(USERS.admin.email),
      on_behalf_of: null,
    });

    const crew = await browser.newContext({ storageState: storageStateFor("staff") });
    const crewPage = await crew.newPage();
    await crewPage.goto(`/tasks/${taskId}`);
    await uploadsReady(crewPage);
    await expect(fileRow(crewPage, "logo.png")).toContainText(/\S+ · In Drive/);
    await expect(fileRow(crewPage, "logo.png").getByRole("link")).toHaveCount(0);
    await crew.close();
  });

  test("the only file taken out in the panel: the panel goes, and doesn't come back by itself with the next one", async ({
    page,
  }, info) => {
    test.skip(!wide(page), "once, at 1280: the same at every width");
    await connectFakeDrive();
    await removeTasksTitled(prefixOf(info));
    await page.goto(`/tasks/${await handinTask(`${prefixOf(info)}emptied`)}`);
    await uploadsReady(page);
    await addFiles(page, [{ name: "nothing.jpg", bytes: 0 }]);
    await fileRow(page, "nothing.jpg").getByRole("button").click();
    const refused = panelRow(page, "nothing.jpg");
    await expect(refused).toContainText("This file is empty.");
    await refused.getByRole("button", { name: "Leave out nothing.jpg" }).click();
    await expect(place(page)).toHaveAttribute("data-empty", "");
    await expect(panel(page)).toHaveCount(0);
    await addFiles(page, [{ name: "logo.png", bytes: 1700 }]);
    await expect(
      fileRow(page, "logo.png").getByRole("link", { name: "Open logo.png in Drive" }),
    ).toBeVisible({ timeout: 20_000 });
    await expect(panel(page)).toHaveCount(0);
  });

  test("handed in without files: a reviewer is told so, in one line", async ({ page }, info) => {
    await driveRow("connected");
    await removeTasksTitled(prefixOf(info));
    const taskId = await handinTask(`${prefixOf(info)}captions`);
    await rpcAs(staff.email, staff.password, "task_submit_done", { task_id: taskId, note: "Done" });
    await page.goto(`/tasks/${taskId}`);
    await hydrated(page);
    // Who and when beside it, and it stays once the task is complete.
    const noted = /^Handed in with a note only\. .+, .+ [ap]m$/;
    await expect(place(page)).toHaveText(noted);
    for (const { email, password } of [USERS.admin, owner])
      await rpcAs(email, password, "task_review", { task_id: taskId, decision: "approved" });
    await page.goto(`/tasks/${taskId}`);
    await hydrated(page);
    await expect(place(page)).toHaveText(noted);

    // The only one there was is left out: it still says so, and who did it is one tap in.
    await connectFakeDrive();
    const emptied = await handinTask(`${prefixOf(info)}all left out`);
    await fileInDrive(emptied, "wrong.mp4", 5_000_000, staff.email);
    const [file] = await serviceSelect<{ id: string }>(
      `handin_files?task_id=eq.${emptied}&select=id`,
    );
    await rpcAs(staff.email, staff.password, "handin_file_left_out", { p_file_id: file!.id });
    await rpcAs(staff.email, staff.password, "task_submit_done", { task_id: emptied });
    await page.goto(`/tasks/${emptied}`);
    await uploadsReady(page);
    await expect(place(page)).toContainText(/Handed in without files\. .+ [ap]m1 left out/);
    await openLeftOut(page);
    await expect(leftOutFile(page, "wrong.mp4")).toContainText(/4\.8 MB · .+ · left out by /);
  });
});

test.describe("adding files (fake Google)", () => {
  test.use({ storageState: storageStateFor("staff") });

  /** The task open on its page, the fake Drive connected. */
  async function openTask(page: Page, info: TestInfo, title: string): Promise<string> {
    await connectFakeDrive();
    await removeTasksTitled(prefixOf(info));
    const taskId = await handinTask(`${prefixOf(info)}${title}`);
    await started(taskId);
    await page.goto(`/tasks/${taskId}`);
    await uploadsReady(page);
    return taskId;
  }

  test("moving around MaxOff keeps an upload going; back on the task, its row shows it", async ({
    page,
  }, info) => {
    await driveRow("connected");
    await removeTasksTitled(prefixOf(info));
    const taskId = await handinTask(`${prefixOf(info)}footage`);
    await started(taskId);

    // MaxOff's own calls answered here (the session is a fake Google address)…
    const FAKE =
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=e2e";
    const fileId = "00000000-0000-4000-8000-00000000e2e5";
    await page.route("**/api/handin/start", (route) =>
      route.fulfill({
        json: {
          ok: true,
          data: { kind: "open", fileId, version: 1, sessionUrl: FAKE, resumed: false },
        },
      }),
    );
    let finished = false;
    await page.route("**/api/handin/progress", (route) =>
      route.fulfill({ json: { ok: true, data: null } }),
    );
    await page.route("**/api/handin/finish", (route) => {
      finished = true;
      return route.fulfill({ json: { ok: true, data: { state: "done" } } });
    });
    // …and Google's side by a fake that holds the first chunk until the test lets it go.
    const size = 10 * 1024 * 1024;
    let received = 0;
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let firstChunk: () => void = () => undefined;
    const sawFirst = new Promise<void>((resolve) => {
      firstChunk = resolve;
    });
    const cors = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "*",
      "access-control-allow-methods": "PUT, POST, OPTIONS",
      "access-control-expose-headers": "range",
    };
    await page.route("https://www.googleapis.com/upload/**", async (route) => {
      const request = route.request();
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      const range = request.headers()["content-range"] ?? "";
      const chunk = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(range);
      if (!chunk) {
        // "How far did it get?"
        return route.fulfill({
          status: 308,
          headers: received > 0 ? { ...cors, range: `bytes=0-${received - 1}` } : cors,
        });
      }
      if (Number(chunk[1]) === 0) {
        firstChunk();
        await held;
      }
      received = Number(chunk[2]) + 1;
      if (received >= size) {
        return route.fulfill({
          status: 200,
          headers: cors,
          json: {
            id: "e2e-drive-file",
            name: "long-take.mov",
            size: String(size),
            mimeType: "video/quicktime",
          },
        });
      }
      return route.fulfill({ status: 308, headers: { ...cors, range: `bytes=0-${received - 1}` } });
    });

    await page.goto(`/tasks/${taskId}`);
    await uploadsReady(page);
    // A marker that a full reload would wipe.
    await page.evaluate(() => {
      (window as unknown as { __stay?: boolean }).__stay = true;
    });
    await addFiles(page, [{ name: "long-take.mov", bytes: size }]);
    await sawFirst;
    await expect(place(page).locator('[data-slot="uploads-keep-open"]')).toHaveText(
      "Keep MaxOff open until it's in.",
    );

    // Away to another screen inside MaxOff (a client navigation, the app's own link), then the
    // held chunk goes through.
    await page.locator('a[href="/my-day"]:visible').first().click();
    await expect(page).toHaveURL(/\/my-day$/);
    // Closing MaxOff would stop it, on this screen as on the task: the browser asks first.
    const closingAsks = () =>
      page.evaluate(() => !window.dispatchEvent(new Event("beforeunload", { cancelable: true })));
    expect(await closingAsks()).toBe(true);
    release();
    await expect.poll(() => finished, { message: "the upload finished while away" }).toBe(true);
    expect(received).toBe(size);
    // `finished` is set as the answer leaves: the page has it a moment later, and until then it still asks.
    await expect.poll(closingAsks, { message: "closing no longer asks" }).toBe(false);

    // Back on the task (history back, still a client navigation): the card finds the running engine
    // again and shows the file.
    await page.goBack();
    await uploadsReady(page);
    await expect(fileRow(page, "long-take.mov")).toHaveAttribute("data-state", "in");
    expect(await page.evaluate(() => (window as unknown as { __stay?: boolean }).__stay)).toBe(
      true,
    );
  });

  test("one row and one ✕ from the pick to Drive: notices re-read the page meanwhile, and no tap is lost", async ({
    page,
  }, info) => {
    const taskId = await openTask(page, info, "one row");
    // Notices reach this page from here on.
    await expect(page.locator("html")).toHaveAttribute("data-live", "on", { timeout: 20_000 });
    const noticed = (body: string) =>
      reRead(page, taskId, () =>
        insertAs(USERS.admin.email, USERS.admin.password, "task_comments", {
          task_id: taskId,
          body,
        }),
      );

    // MaxOff's answer and the line are both slow, so every step of the way can be seen.
    await fakeGoogle("slow/2000");
    await fakeGoogle(`rate/${200 * 1024}`);
    await addFiles(page, [{ name: "swap.mov", bytes: 6 * 1024 * 1024 }]);
    const row = fileRow(page, "swap.mov");
    await expect(row).toHaveCount(1);
    const rows = await watchRows(page, "swap.mov");
    const picked = (await leaveButton(page, "swap.mov").elementHandle())!;
    /** The very element that came with the pick: one put in its place would lose a tap on it. */
    const same = async () =>
      picked.evaluate(
        (first, now) => first === now && first.isConnected,
        await leaveButton(page, "swap.mov").elementHandle(),
      );

    // A notice before MaxOff has answered for the file, then the answer itself.
    await expect(row).not.toHaveAttribute("data-known", /.*/);
    await noticed("Is the end card in?");
    expect(await same()).toBe(true);
    await fakeGoogle("slow/0");
    await expect(row).toHaveAttribute("data-known", "");
    expect(await same()).toBe(true);

    // On its way: now the page's own read has the file too, and it is the same row.
    await expect(row).toContainText(/Uploading \d+%/);
    await noticed("And the music?");
    await expect(row).toContainText(/Uploading \d+%/);
    expect(await same()).toBe(true);

    // A finger on ✕ while the page re-reads itself: the tap still counts.
    const at = (await picked.boundingBox())!;
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await page.mouse.down();
    await noticed("Send it when you can.");
    await page.mouse.up();
    await expect(question(page, "swap.mov")).toContainText(
      "It won't be handed in. You can add it again.",
    );
    await question(page, "swap.mov").getByRole("button", { name: "Keep it" }).click();
    await expect(question(page, "swap.mov")).toBeHidden();

    // In Drive, then read again by the page: the same row to the end, never two and never none.
    await reRead(page, taskId, async () => {
      await fakeGoogle("rate/0");
      await inDrive(page, "swap.mov");
    });
    expect(await same()).toBe(true);
    expect(await rows()).toEqual({ fewest: 1, most: 1 });
  });

  test("one task folder, v1 - names; ✕ trashes, Put back restores, a refused trash is tried again", async ({
    page,
  }, info) => {
    const taskId = await openTask(page, info, "trash");
    await addFiles(page, [
      { name: "photo1.jpg", bytes: 1200 },
      { name: "photo2.jpg", bytes: 1300 },
    ]);
    await inDrive(page, "photo1.jpg");
    await inDrive(page, "photo2.jpg");
    // One task folder: the files sit straight in it, named with their version; no v1 folder.
    const state = await fakeState();
    expect(state.files.map((f) => f.name)).toEqual(
      expect.arrayContaining(["v1 - photo1.jpg", "v1 - photo2.jpg"]),
    );
    expect(state.files.some((f) => f.name === "v1")).toBe(false);
    const one = await fakeFile("v1 - photo1.jpg");
    const two = await fakeFile("v1 - photo2.jpg");
    expect(one?.parents).toEqual(two?.parents);

    // Left out: Drive's trash, and Put back is on the message itself.
    await leaveOut(page, "photo2.jpg");
    const said = toastSaying(page, "Moved to Drive's trash");
    await expect(said).toBeVisible();
    await expect.poll(() => trashed("v1 - photo2.jpg")).toBe(true);
    await said.getByRole("button", { name: "Put back" }).click();
    await expect.poll(() => trashed("v1 - photo2.jpg")).toBe(false);
    await inDrive(page, "photo2.jpg");

    // And in the panel, until the task is marked done.
    await leaveOut(page, "photo2.jpg");
    await expect.poll(() => trashed("v1 - photo2.jpg")).toBe(true);
    await openLeftOut(page);
    const left = leftOutFile(page, "v1 - photo2.jpg");
    const note = left.locator('[data-slot="row-note"]');
    await expect(note).toHaveText("In Drive's trash, where it can be restored for 30 days.");
    await left.getByRole("button", { name: "Put back v1 - photo2.jpg" }).click();
    await expect.poll(() => trashed("v1 - photo2.jpg")).toBe(false);
    await expect(panelRow(page, "v1 - photo2.jpg")).toBeVisible();
    await closePanel(page);

    // Drive refuses the next trash: the file is left out, its row says what is owed, Try again does it.
    await fakeGoogle("patch-fail/1");
    await leaveOut(page, "photo2.jpg");
    await expect(
      toastSaying(page, "Drive didn't move it to the trash. Try again on the file."),
    ).toBeVisible();
    expect(await trashed("v1 - photo2.jpg")).toBe(false);
    await openLeftOut(page);
    await expect(note).toHaveText("Drive didn't move it to the trash yet.");
    await left.getByRole("button", { name: "Try again: v1 - photo2.jpg" }).click();
    await expect.poll(() => trashed("v1 - photo2.jpg")).toBe(true);
    // The app writes it down a moment after Drive has moved the file.
    await expect
      .poll(async () => {
        const [record] = await serviceSelect<{
          state: string;
          trashed_at: string | null;
          cleanup: string | null;
        }>(`handin_files?task_id=eq.${taskId}&name=eq.photo2.jpg&select=state,trashed_at,cleanup`);
        return { ...record, trashed_at: record?.trashed_at != null };
      })
      .toEqual({ state: "left_out", trashed_at: true, cleanup: null });
    expect(await trashed("v1 - photo1.jpg")).toBe(false);
  });

  test("left out here and put back from another device: it shows here again", async ({
    page,
    context,
  }, info) => {
    test.skip(!wide(page), "once, at 1280: the same calls at every width");
    const taskId = await openTask(page, info, "elsewhere");
    await expect(page.locator("html")).toHaveAttribute("data-live", "on", { timeout: 20_000 });
    await addFiles(page, [{ name: "shared.jpg", bytes: 1250 }]);
    await inDrive(page, "shared.jpg");
    // The number comes with the tap, however long the page takes to read itself again.
    let answer = () => {};
    const slow = new Promise<void>((resolve) => (answer = resolve));
    await page.route(`**/tasks/${taskId}*`, async (route) => {
      const headers = route.request().headers();
      if (headers.rsc && !headers["next-router-prefetch"]) await slow;
      await route.fallback();
    });
    await leaveOut(page, "shared.jpg");
    await expect(leftOutRow(page)).toHaveText("1 left out");
    answer();
    await expect(leftOutRow(page)).toHaveText("1 left out");

    const other = await context.newPage();
    await other.goto(`/tasks/${taskId}`);
    await uploadsReady(other);
    await openLeftOut(other);
    await leftOutFile(other, "shared.jpg")
      .getByRole("button", { name: /^Put back/ })
      .click();
    await expect.poll(() => trashed("v1 - shared.jpg")).toBe(false);
    await other.close();

    await reRead(page, taskId, () =>
      insertAs(USERS.admin.email, USERS.admin.password, "task_comments", {
        task_id: taskId,
        body: "It was the right one.",
      }),
    );
    await inDrive(page, "shared.jpg");
    await expect(leftOutRow(page)).toHaveCount(0);
  });

  test("Leave out that never reached MaxOff: the question says so, and Keep it means the file goes on", async ({
    page,
  }, info) => {
    test.skip(!wide(page), "once, at 1280: the same calls at every width");
    const taskId = await openTask(page, info, "keep it");
    await fakeGoogle(`rate/${200 * 1024}`);
    await addFiles(page, [{ name: "keep.mov", bytes: 6 * 1024 * 1024 }]);
    await expect(fileRow(page, "keep.mov")).toContainText(/Uploading \d+%/);
    // The connection drops under the tap's own call.
    const back = await cutOff(page, "**/tasks/**", (route) =>
      route.request().headers()["next-action"] ? route.abort() : route.fallback(),
    );
    await leaveButton(page, "keep.mov").click();
    await question(page, "keep.mov").getByRole("button", { name: "Leave it out" }).click();
    await expect(question(page, "keep.mov").getByRole("alert")).toBeVisible();
    back();
    await question(page, "keep.mov").getByRole("button", { name: "Keep it" }).click();
    await expect(question(page, "keep.mov")).toBeHidden();
    await expect(fileRow(page, "keep.mov")).toContainText(/Uploading|Starting|Waiting/);
    await fakeGoogle("rate/0");
    await inDrive(page, "keep.mov");
    await expect
      .poll(() =>
        serviceSelect<{ state: string }>(`handin_files?task_id=eq.${taskId}&select=state`),
      )
      .toEqual([{ state: "done" }]);
  });

  test("✕ while a file uploads: it goes with the tap, its session is cancelled, nothing is kept", async ({
    page,
  }, info) => {
    test.skip(!wide(page), "once, at 1280: the same calls at every width");
    const taskId = await openTask(page, info, "cancel");
    // A slow line: the small file lands first and the page re-reads, so the server lists the big one
    // too (the Owner's re-check, 19 Dec 2026: it then showed twice for a moment).
    await fakeGoogle(`rate/${200 * 1024}`);
    await addFiles(page, [
      { name: "small.jpg", bytes: 64 * 1024 },
      { name: "big.jpg", bytes: 6 * 1024 * 1024 },
    ]);
    await inDrive(page, "small.jpg");
    await expect(fileRow(page, "big.jpg")).toContainText("Uploading");
    await leaveButton(page, "big.jpg").click();
    const rows = await watchRows(page, "big.jpg");
    // Google answers the server's stop slowly, as on a real line (it is asked three times): the page's
    // next read comes late.
    await fakeGoogle("slow/700");
    await question(page, "big.jpg").getByRole("button", { name: "Leave it out" }).click();
    // The row goes with the tap, not when the page re-reads it about 2 s later.
    await expect(fileRow(page, "big.jpg")).toHaveCount(0, { timeout: 500 });
    await expect(question(page, "big.jpg")).toBeHidden();
    await fakeGoogle("slow/0");
    await expect.poll(async () => (await fakeState()).cancelled).toContain("v1 - big.jpg");
    await fakeGoogle("rate/0");
    await expect(leftOutRow(page)).toHaveText("1 left out");
    expect((await rows()).most).toBe(1);

    // Nothing kept, and the engine never opened a second session for it.
    await page.waitForTimeout(1500);
    const after = await fakeState();
    expect(after.files.some((f) => f.name.includes("big.jpg"))).toBe(false);
    expect(after.sessions.filter((s) => s.name === "v1 - big.jpg")).toHaveLength(0);
    const read = () =>
      serviceSelect<{ id: string; state: string; cleanup: string | null }>(
        `handin_files?task_id=eq.${taskId}&name=eq.big.jpg&select=id,state,cleanup`,
      );
    const [record] = await read();
    expect(record).toMatchObject({ state: "left_out", cleanup: null });
    // A finish call that still arrives changes nothing in Drive.
    const folder = after.files.find((f) => f.id.startsWith("folder-"));
    const late = await page.request.post("/api/handin/finish", {
      data: { fileId: record!.id, driveFileId: folder!.id, localMd5: null },
      headers: { origin: new URL(page.url()).origin },
    });
    expect(await late.json()).toMatchObject({ ok: true, data: { state: "failed" } });
    expect((await fakeState()).files.filter((f) => f.trashed)).toEqual([]);

    // The same file picked again is a new one of the version.
    await addFiles(page, [{ name: "big.jpg", bytes: 6 * 1024 * 1024 }]);
    await inDrive(page, "big.jpg");
    await expect
      .poll(async () => (await read()).map((one) => one.state).sort())
      .toEqual(["done", "left_out"]);
  });

  test("✕ before MaxOff knows the file: it stops at once, with no question, and nothing is kept", async ({
    page,
  }, info) => {
    test.skip(!wide(page), "once, at 1280: the same calls at every width");
    const taskId = await openTask(page, info, "early");
    // Every Google call answers late, so the start answer is still on its way.
    await fakeGoogle("slow/2500");
    await addFiles(page, [{ name: "early.jpg", bytes: 1024 * 1024 }]);
    await expect(fileRow(page, "early.jpg")).not.toHaveAttribute("data-known", /.*/);
    await leaveButton(page, "early.jpg").click();
    await expect(fileRow(page, "early.jpg")).toHaveCount(0);
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await fakeGoogle("slow/0");
    // The session the server was opening is left out too, then cancelled at Google.
    await expect.poll(async () => (await fakeState()).cancelled).toContain("v1 - early.jpg");
    await expect
      .poll(async () =>
        serviceSelect<{ state: string; cleanup: string | null }>(
          `handin_files?task_id=eq.${taskId}&select=state,cleanup`,
        ),
      )
      .toEqual([{ state: "left_out", cleanup: null }]);
    await page.waitForTimeout(1500);
    const after = await fakeState();
    expect(after.files.some((f) => f.name.includes("early.jpg"))).toBe(false);
    expect(after.sessions.filter((s) => s.name === "v1 - early.jpg")).toHaveLength(0);
    await expect(leftOutRow(page)).toHaveText("1 left out");
  });

  test("no answer from MaxOff is no refusal: the file waits and goes by itself; a refused one has Try again", async ({
    page,
  }, info) => {
    const taskId = await openTask(page, info, "again");
    // The connection drops as the file is picked.
    const back = await cutOff(page, "**/api/handin/start", (route) => route.abort());
    await addFiles(page, [{ name: "patient.jpg", bytes: 1800 }]);
    await expect(fileRow(page, "patient.jpg")).toContainText("Waiting");
    back();
    await inDrive(page, "patient.jpg");

    // MaxOff says no for now: said in words, red, with Try again on the row.
    const room = await cutOff(page, "**/api/handin/start", (route) =>
      route.fulfill({ json: { ok: true, data: { kind: "refused", refused: "no_space" } } }),
    );
    await addFiles(page, [{ name: "refused.jpg", bytes: 1900 }]);
    const refused = fileRow(page, "refused.jpg");
    await expect(refused).toContainText(
      "Not added · The studio's Drive is nearly full. The Owner has been told.",
    );
    await expectNoHorizontalScroll(page);
    // MaxOff has no row for it: Mark done counts it all the same, from this device.
    await page.getByRole("button", { name: "Mark done" }).first().click();
    await expect(doneWindow(page).locator('[data-slot="uploads-done"]')).toHaveText(
      /^1 file isn't in and won't be handed in\.1 file\d+(\.\d+)? KB$/,
    );
    await page.keyboard.press("Escape");
    await expect(doneWindow(page)).toBeHidden();
    room();
    await refused.getByRole("button", { name: "Try again: refused.jpg" }).click();
    await inDrive(page, "refused.jpg");
    await expect
      .poll(() =>
        serviceSelect<{ name: string; state: string }>(
          `handin_files?task_id=eq.${taskId}&select=name,state&order=name`,
        ),
      )
      .toEqual([
        { name: "patient.jpg", state: "done" },
        { name: "refused.jpg", state: "done" },
      ]);
  });

  test("signing out with files on their way: it is said first, and the next person never sends them", async ({
    browser,
  }, info) => {
    // Its own sign-in: signing out would end the one the other stories share.
    const context = await browser.newContext(info.project.use as object);
    await context.clearCookies();
    const page = await context.newPage();
    await connectFakeDrive();
    await removeTasksTitled(prefixOf(info));
    const taskId = await handinTask(`${prefixOf(info)}shared laptop`);
    await started(taskId);
    // The page's own clock, to move minutes on without waiting for them.
    await page.clock.install();
    await signIn(page, staff.email, staff.password);
    await page.goto(`/tasks/${taskId}`);
    await uploadsReady(page);
    // Nothing starts yet: all of them wait on this device.
    const back = await cutOff(page, "**/api/handin/start", (route) => route.abort());
    await addFiles(page, [
      { name: "mine-1.jpg", bytes: 1800 },
      { name: "mine-2.jpg", bytes: 1900 },
    ]);
    await expect(fileRow(page, "mine-2.jpg")).toContainText("Waiting");
    // Inside MaxOff, as a person moves: loading a page anew would end them.
    await page.locator('a[href="/me"]:visible').first().click();
    await page.getByRole("button", { name: "Sign out" }).click();
    const confirm = page.getByRole("alertdialog", { name: "Sign out of this device?" });
    await expect(confirm.locator('[data-slot="logout-sending"]')).toHaveText(
      "Your files are still uploading. Signing out stops them: add them again to finish.",
    );
    await confirm.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login\?reason=signed_out$/);
    back();
    let asked = 0;
    page.on("request", (request) => {
      if (request.url().includes("/api/handin/")) asked += 1;
    });
    await page.getByLabel("Email").fill(USERS.admin.email);
    await page.getByLabel("Password", { exact: true }).fill(USERS.admin.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).not.toHaveURL(/\/login/);
    // A file that waits asks again within a minute: three pass, and nothing does.
    for (let minute = 0; minute < 3; minute += 1) {
      await page.clock.fastForward("01:00");
      await page.waitForTimeout(500);
    }
    expect(asked).toBe(0);
    expect(await serviceSelect(`handin_files?task_id=eq.${taskId}&select=id`)).toEqual([]);
    await context.close();
  });

  test("the signal drops just as a file gets in: the page isn't loaded again, and the rest goes on", async ({
    page,
    context,
  }, info) => {
    const taskId = await openTask(page, info, "signal");
    // A full page load would wipe this, or ask first.
    await page.evaluate(() => {
      (window as unknown as { __stay?: boolean }).__stay = true;
    });
    const asked: string[] = [];
    page.on("dialog", (dialog) => {
      asked.push(dialog.type());
      void dialog.dismiss().catch(() => undefined);
    });
    // The small one gets in, the big one is still on its way.
    await fakeGoogle(`rate/${200 * 1024}`);
    const settled = page.waitForResponse("**/api/handin/finish");
    await addFiles(page, [
      { name: "first.jpg", bytes: 64 * 1024 },
      { name: "second.jpg", bytes: 2 * 1024 * 1024 },
    ]);
    await settled;
    await context.setOffline(true);
    // Longer than the page waits before it reads itself again after a file's end.
    await page.waitForTimeout(3500);
    await expect(fileRow(page, "second.jpg")).toContainText("Waiting for a connection");
    await expect(fileRow(page, "first.jpg")).toContainText("In Drive");
    await context.setOffline(false);
    await fakeGoogle("rate/0");
    await inDrive(page, "second.jpg");
    expect(asked).toEqual([]);
    expect(await page.evaluate(() => (window as unknown as { __stay?: boolean }).__stay)).toBe(
      true,
    );
    await expect
      .poll(() =>
        serviceSelect<{ state: string }>(`handin_files?task_id=eq.${taskId}&select=state`),
      )
      .toEqual([{ state: "done" }, { state: "done" }]);
  });

  test("in Drive, another task, and back within seconds: the file is still on its task", async ({
    page,
  }, info) => {
    const taskId = await openTask(page, info, "back soon");
    const other = await handinTask(`${prefixOf(info)}other`);
    await started(other);
    await addFiles(page, [{ name: "quick.jpg", bytes: 2100 }]);
    await inDrive(page, "quick.jpg");
    // Away before the page has read itself again, then back to the page as it was.
    await page.evaluate(
      (path) =>
        (
          window as unknown as { next: { router: { push: (to: string) => void } } }
        ).next.router.push(path),
      `/tasks/${other}`,
    );
    await page.waitForURL(`**/tasks/${other}`);
    await uploadsReady(page);
    await expect(fileRow(page, "quick.jpg")).toHaveCount(0);
    await page.goBack();
    await page.waitForURL(`**/tasks/${taskId}`);
    await uploadsReady(page);
    await expect(fileRow(page, "quick.jpg")).toContainText("In Drive");
  });

  test("changes asked for, MaxOff never closed: the next version starts empty, and takes the same file again", async ({
    page,
  }, info) => {
    test.skip(!wide(page), "once, at 1280: the same calls at every width");
    const taskId = await openTask(page, info, "second version");
    await addFiles(page, [{ name: "first.jpg", bytes: 1600 }]);
    await inDrive(page, "first.jpg");
    await rpcAs(staff.email, staff.password, "task_submit_done", { task_id: taskId, note: null });
    await rpcAs(USERS.admin.email, USERS.admin.password, "task_review_files", {
      p_task_id: taskId,
      p_reason: "Once more",
      p_file_ids: [],
    });

    // Away to another screen, and back to the task through the menu: nothing is loaded anew.
    await page.locator('a[href="/my-day"]:visible').first().click();
    await expect(page).toHaveURL(/\/my-day$/);
    await page.locator('a[href="/tasks"]:visible').first().click();
    await expect(page).toHaveURL(/\/tasks$/);
    await page.locator(`a[href="/tasks/${taskId}"]:visible`).first().click();
    await uploadsReady(page);
    await expect(place(page)).toContainText("Once more");
    // Version 1's file is behind its own row, and none of it stands on the new one.
    await expect(fileRow(page, "first.jpg")).toHaveCount(0);
    await addFiles(page, [{ name: "first.jpg", bytes: 1600 }]);
    await inDrive(page, "first.jpg");
    await expect
      .poll(() =>
        serviceSelect<{ version: number; state: string }>(
          `handin_files?task_id=eq.${taskId}&select=version,state&order=version`,
        ),
      )
      .toEqual([
        { version: 1, state: "done" },
        { version: 2, state: "done" },
      ]);
    expect(await fakeFile("v2 - first.jpg")).toBeDefined();
  });

  test("a colleague got the same file in first: said by name, and theirs is there", async ({
    page,
  }, info) => {
    test.skip(!wide(page), "once, at 1280: the same calls at every width");
    const taskId = await openTask(page, info, "same file");
    // Behind this page, which still says there is nothing.
    await fileInDrive(taskId, "logo.png", 2300, USERS.admin.email);
    await expect(fileRow(page, "logo.png")).toHaveCount(0);
    await addFiles(page, [{ name: "logo.png", bytes: 2300 }]);
    await expect(toastSaying(page, "logo.png is already in.")).toBeVisible();
    await expect(fileRow(page, "logo.png")).toHaveAttribute("data-state", "in");
    expect(
      await serviceSelect<{ state: string }>(`handin_files?task_id=eq.${taskId}&select=state`),
    ).toEqual([{ state: "done" }]);
  });

  test("damaged on the way: the row says so, and adding it again sends it again", async ({
    page,
  }, info) => {
    const taskId = await openTask(page, info, "damaged");
    await fakeGoogle(`damage/${encodeURIComponent("v1 - clip.mp4")}`);
    await addFiles(page, [{ name: "clip.mp4", bytes: 5000 }]);
    await expect(fileRow(page, "clip.mp4")).toContainText(
      "Failed · It was damaged on the way. Add it again.",
      { timeout: 15_000 },
    );
    await expectNoHorizontalScroll(page);
    await addFiles(page, [{ name: "clip.mp4", bytes: 5000 }]);
    await expect
      .poll(
        () =>
          serviceSelect<{ state: string; failed_reason: string | null }>(
            `handin_files?task_id=eq.${taskId}&select=state,failed_reason`,
          ),
        { timeout: 15_000 },
      )
      .toEqual([{ state: "done", failed_reason: null }]);
    await inDrive(page, "clip.mp4");
    await expect(page.locator("[data-sonner-toast]", { hasText: "already in" })).toHaveCount(0);
    // The good one is in, and only then the damaged one goes to Drive's trash: its folder holds one file of that name.
    const [kept] = await serviceSelect<{ drive_file_id: string }>(
      `handin_files?task_id=eq.${taskId}&select=drive_file_id`,
    );
    await expect
      .poll(async () => {
        const { files } = await fakeState();
        const folder = files.find((file) => file.id === kept!.drive_file_id)!.parents[0]!;
        return files
          .filter((file) => file.parents.includes(folder))
          .map((file) => [file.name, file.trashed, file.id === kept!.drive_file_id]);
      })
      .toEqual([
        ["v1 - clip.mp4", true, false],
        ["v1 - clip.mp4", false, true],
      ]);
  });

  test("a double tap on a waiting file's ✕ takes that one only, not the next that moved under it", async ({
    page,
  }, info) => {
    await openTask(page, info, "double tap");
    // Every Google call answers late, so MaxOff knows neither yet: ✕ asks nothing.
    await fakeGoogle("slow/2500");
    await addFiles(page, [
      { name: "a-first.jpg", bytes: 2400 },
      { name: "b-second.jpg", bytes: 2500 },
    ]);
    await expect(fileRow(page, "b-second.jpg")).toBeVisible();
    await leaveButton(page, "a-first.jpg").dblclick();
    await expect(fileRow(page, "a-first.jpg")).toHaveCount(0);
    await fakeGoogle("slow/0");
    await inDrive(page, "b-second.jpg");
  });

  test("more than six at once, and ✕ on one that was starting: the others wait their turn and all get in", async ({
    page,
  }, info) => {
    test.skip(!wide(page), "once, at 1280: the same calls at every width");
    test.slow();
    const taskId = await openTask(page, info, "six");
    await fakeGoogle("slow/1500");
    const names = Array.from({ length: 8 }, (_, index) => `shot-${index + 1}.jpg`);
    await addFiles(
      page,
      names.map((name, index) => ({ name, bytes: 3000 + index })),
    );
    await leaveButton(page, "shot-1.jpg").click();
    const seen = await page.evaluateHandle(() => {
      const found = { refused: false };
      const look = () => {
        if (
          document.querySelector('[data-slot="uploads-list"]')?.textContent?.includes("Not added")
        )
          found.refused = true;
        requestAnimationFrame(look);
      };
      look();
      return found;
    });
    for (const name of names.slice(1)) {
      await expect
        .poll(
          async () =>
            (
              await serviceSelect<{ state: string }>(
                `handin_files?task_id=eq.${taskId}&name=eq.${name}&select=state`,
              )
            ).map((one) => one.state),
          { timeout: 40_000, message: name },
        )
        .toEqual(["done"]);
    }
    expect(await seen.evaluate((found) => found.refused)).toBe(false);
    await fakeGoogle("slow/0");
    await expect(place(page).locator('[data-slot="uploads-keep-open"]')).toHaveCount(0);
  });

  test("a folder dropped on the page: every file in it, its hidden ones too", async ({
    page,
  }, info) => {
    test.skip(!wide(page), "a phone has nothing to drop");
    const taskId = await openTask(page, info, "drop");
    const shoot = info.outputPath("Shoot day");
    await mkdir(join(shoot, "Cam B"), { recursive: true });
    await writeFile(join(shoot, "a-roll.mov"), Buffer.alloc(1500, 1));
    await writeFile(join(shoot, "Cam B", "b-roll.mov"), Buffer.alloc(1600, 2));
    await writeFile(join(shoot, ".DS_Store"), "x");
    // One the computer won't hand over (a path too long, no right to it): the browser says so on asking.
    await writeFile(join(shoot, "Cam B", "locked.mov"), "x");
    await page.evaluate(() => {
      const as = (entry: FileSystemEntry): FileSystemEntry => {
        const { name, isFile, isDirectory } = entry;
        if (name === "locked.mov") {
          const file = (_: unknown, no: (error: DOMException) => void) =>
            no(new DOMException("", "NotReadableError"));
          return { name, isFile, isDirectory, file } as unknown as FileSystemEntry;
        }
        if (isFile) return entry;
        const createReader = () => {
          const reader = (entry as FileSystemDirectoryEntry).createReader();
          return {
            readEntries: (ok: (entries: FileSystemEntry[]) => void, no: () => void) =>
              reader.readEntries((entries) => ok(entries.map(as)), no),
          };
        };
        return { name, isFile, isDirectory, createReader } as unknown as FileSystemEntry;
      };
      const get = DataTransferItem.prototype.webkitGetAsEntry;
      DataTransferItem.prototype.webkitGetAsEntry = function () {
        const entry = get.call(this);
        return entry && as(entry);
      };
    });

    const cdp = await page.context().newCDPSession(page);
    const drag = (type: "dragEnter" | "dragOver" | "drop") =>
      cdp.send("Input.dispatchDragEvent", {
        type,
        x: 400,
        y: 400,
        data: { items: [], files: [shoot], dragOperationsMask: 1 },
      });
    await drag("dragEnter");
    await drag("dragOver");
    await expect(place(page).locator('[data-slot="uploads-drop"]')).toHaveText("Drop to upload");
    await drag("drop");
    await expect(place(page).locator('[data-slot="uploads-drop"]')).toHaveCount(0);
    // Nothing of the team's own is left out by itself: whoever sees it is not to go takes it out.
    for (const name of [".DS_Store", "a-roll.mov", "b-roll.mov"]) await inDrive(page, name);
    await expect(
      toastSaying(page, "Couldn't read Cam B/locked.mov. Add it on its own."),
    ).toBeVisible();
    const rows = await serviceSelect<{ name: string; relative_path: string }>(
      `handin_files?task_id=eq.${taskId}&select=name,relative_path&order=name`,
    );
    expect(rows).toHaveLength(3);
    expect(rows).toEqual(
      expect.arrayContaining([
        { name: ".DS_Store", relative_path: "Shoot day" },
        { name: "a-roll.mov", relative_path: "Shoot day" },
        { name: "b-roll.mov", relative_path: "Shoot day/Cam B" },
      ]),
    );
  });

  test("a refused Put back can be tapped again; a file gone from Drive stays left out, says so, and the task is marked done without it", async ({
    page,
  }, info) => {
    test.skip(!wide(page), "once, at 1280");
    const taskId = await openTask(page, info, "emptied");
    await addFiles(page, [
      { name: "kept.jpg", bytes: 1400 },
      { name: "gone.jpg", bytes: 1500 },
    ]);
    await inDrive(page, "kept.jpg");
    await inDrive(page, "gone.jpg");
    const left = leftOutFile(page, "v1 - gone.jpg");
    const note = left.locator('[data-slot="row-note"]');
    const putBack = left.getByRole("button", { name: "Put back v1 - gone.jpg" });

    // Drive refuses once: nothing changed, and Put back is still there.
    await leaveOut(page, "gone.jpg");
    await expect.poll(() => trashed("v1 - gone.jpg")).toBe(true);
    await openLeftOut(page);
    await fakeGoogle("patch-fail/1");
    await putBack.click();
    await expect(toastSaying(page, "Tap Put back to try again.")).toBeVisible();
    await expect(note).toHaveText("Drive didn't put it back.");
    await putBack.click();
    await expect.poll(() => trashed("v1 - gone.jpg")).toBe(false);
    await expect(panelRow(page, "v1 - gone.jpg")).toBeVisible();
    await closePanel(page);

    // Left out again, then somebody empties Drive's trash: there is nothing to put back.
    await leaveOut(page, "gone.jpg");
    await expect.poll(() => trashed("v1 - gone.jpg")).toBe(true);
    await fakeGoogle(`remove/${(await fakeFile("v1 - gone.jpg"))!.id}`);
    await openLeftOut(page);
    await putBack.click();
    await expect(toastSaying(page, "is no longer in Drive, so it stays left out.")).toBeVisible();
    await expect(note).toHaveText("No longer in Drive, so it stays left out.");
    await expect(left.getByRole("button")).toHaveCount(0);
    await closePanel(page);

    // Added again on the same page, as the message says: a new file of the version.
    await addFiles(page, [{ name: "gone.jpg", bytes: 1500 }]);
    await inDrive(page, "gone.jpg");
    await expect.poll(() => trashed("v1 - gone (2).jpg")).toBe(false);
    await expect(leftOutRow(page)).toHaveText("1 left out");

    // And the task is marked done with the two files that are there.
    await page.getByRole("button", { name: "Mark done" }).first().click();
    await expect(doneWindow(page).locator('[data-slot="uploads-done"]')).toContainText("2 files");
    await doneWindow(page).getByRole("button", { name: "Mark done", exact: true }).click();
    await expect
      .poll(async () =>
        serviceSelect<{ state: string }>(`tasks?id=eq.${taskId}&select=state`).then(
          ([task]) => task?.state,
        ),
      )
      .toBe("submitted");
    // Closed: nothing to add or leave out, and whoever looks for the button is told what to do.
    await expect(place(page).locator('[data-slot="uploads-held"]')).toHaveText(
      "To add more, ask for changes.",
    );
    await expect(place(page).getByRole("button", { name: /^(Add more|Leave out)/ })).toHaveCount(0);
  });

  test("Google's daily limit: the files wait and start by themselves; one left out meanwhile never starts", async ({
    page,
  }, info) => {
    await connectFakeDrive();
    await removeTasksTitled(prefixOf(info));
    const taskId = await handinTask(`${prefixOf(info)}limit`);
    await started(taskId);
    // The page's own clock, to move 15 minutes on without waiting for them.
    await page.clock.install();
    await page.goto(`/tasks/${taskId}`);
    await uploadsReady(page);
    await fakeGoogle("daily-limit/on");
    await addFiles(page, [
      { name: "one.jpg", bytes: 1600 },
      { name: "two.jpg", bytes: 1700 },
    ]);
    const foot = place(page).locator('[data-slot="uploads-keep-open"]');
    await expect(foot).toHaveText(
      "Google's daily limit is reached. Keep MaxOff open: the files carry on by themselves. Or add them again later. 0 of 2 so far.",
      { timeout: 15_000 },
    );
    // Read out as it changes: the words, never the count.
    await expect(foot.getByRole("status")).toHaveText(
      "Google's daily limit is reached. Keep MaxOff open: the files carry on by themselves. Or add them again later.",
    );
    await expect(fileRow(page, "one.jpg")).toContainText("Waiting");
    await expect(fileRow(page, "two.jpg")).toContainText("Waiting");
    await expectNoHorizontalScroll(page);
    // On another device of theirs nothing carries on by itself: it says what to do.
    const other = await page.context().newPage();
    await other.goto(`/tasks/${taskId}`);
    await expect(fileRow(other, "one.jpg")).toContainText(
      "Waiting for Google · Add it again to carry on.",
    );
    await other.close();
    // Still part of the version: Mark done waits for them, as for any file on its way.
    const rows = await serviceSelect<{ state: string }>(
      `handin_files?task_id=eq.${taskId}&select=state`,
    );
    expect(new Set(rows.map((row) => row.state))).toEqual(new Set(["uploading"]));

    // One is left out while it waits.
    await leaveOut(page, "two.jpg");
    await expect
      .poll(async () =>
        serviceSelect<{ state: string }>(
          `handin_files?task_id=eq.${taskId}&name=eq.two.jpg&select=state`,
        ).then(([row]) => row?.state),
      )
      .toBe("left_out");

    // Google allows it again; 15 minutes later the page asks by itself.
    await fakeGoogle("daily-limit/off");
    await page.clock.fastForward("15:30");
    await inDrive(page, "one.jpg");
    await expect(foot).toHaveCount(0);
    const state = await fakeState();
    expect(state.files.map((file) => file.name).filter((name) => /one|two/.test(name))).toEqual([
      "v1 - one.jpg",
    ]);
  });

  /** A task's recorded files, in the order they were added. */
  const recorded = (taskId: string) =>
    serviceSelect<{ id: string; name: string; state: string }>(
      `handin_files?task_id=eq.${taskId}&select=id,name,state&order=created_at,name`,
    );
  const states = async (taskId: string) =>
    (await recorded(taskId)).map((file) => `${file.name} ${file.state}`);
  /** The task's files the fake Drive holds (its folders have other names). */
  const driveNames = async () =>
    (await fakeState()).files.map((file) => file.name).filter((name) => name.startsWith("v1 - "));

  /** The task open with Google's daily limit on, and the page's own clock to move on by hand. */
  async function openLimited(page: Page, info: TestInfo, title: string) {
    await connectFakeDrive();
    await removeTasksTitled(prefixOf(info));
    const taskId = await handinTask(`${prefixOf(info)}${title}`);
    await started(taskId);
    await page.clock.install();
    await page.goto(`/tasks/${taskId}`);
    await uploadsReady(page);
    await fakeGoogle("daily-limit/on");
    return { taskId, foot: place(page).locator('[data-slot="uploads-keep-open"]') };
  }

  test("left out on another device while it waits for Google: it stops here too; picked again, it goes", async ({
    page,
  }, info) => {
    test.skip(!wide(page), "once, at 1280: the same calls at every width");
    const { taskId, foot } = await openLimited(page, info, "elsewhere waits");
    await addFiles(page, [
      { name: "stays-out.jpg", bytes: 1600 },
      { name: "again.jpg", bytes: 1700 },
    ]);
    await expect(foot).toContainText("Google's daily limit is reached.", { timeout: 15_000 });
    await expect.poll(async () => (await recorded(taskId)).length).toBe(2);
    for (const { id } of await recorded(taskId)) {
      await rpcAs(staff.email, staff.password, "handin_file_left_out", { p_file_id: id });
    }

    // Back on this device, the page reads it: both are gone, and nothing here is on its way.
    await page.clock.fastForward("00:31");
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(leftOutRow(page)).toHaveText("2 left out");
    await expect(place(page).locator('[data-slot="uploads-file"]')).toHaveCount(0);
    await expect(foot).toHaveCount(0);

    await addFiles(page, [{ name: "again.jpg", bytes: 1700 }]);
    await expect(fileRow(page, "again.jpg")).toContainText("Waiting");
    await fakeGoogle("daily-limit/off");
    await page.clock.fastForward("15:30");
    await inDrive(page, "again.jpg");
    await expect(foot).toHaveCount(0);
    // A new file of the version, so with a name of its own in Drive.
    expect(await driveNames()).toEqual(["v1 - again (2).jpg"]);
    await expect
      .poll(async () => (await states(taskId)).sort())
      .toEqual(["again.jpg done", "again.jpg left_out", "stays-out.jpg left_out"]);
  });

  test("left out on another device before MaxOff's answer is here: it stays out, however often it is asked again", async ({
    page,
  }, info) => {
    test.skip(!wide(page), "once, at 1280: the same calls at every width");
    const { taskId, foot } = await openLimited(page, info, "elsewhere first");
    let answer!: () => void;
    const slow = new Promise<void>((resolve) => (answer = resolve));
    await page.route("**/api/handin/start", async (route) => {
      const response = await route.fetch();
      await slow;
      await route.fulfill({ response });
    });
    await addFiles(page, [{ name: "stays-out.jpg", bytes: 1600 }]);
    await expect.poll(async () => (await recorded(taskId)).length).toBe(1);
    const [known] = await recorded(taskId);
    await rpcAs(staff.email, staff.password, "handin_file_left_out", { p_file_id: known!.id });

    await page.clock.fastForward("00:31");
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(leftOutRow(page)).toHaveText("1 left out");
    answer();
    await expect(place(page).locator('[data-slot="uploads-file"]')).toHaveCount(0);
    await expect(foot).toHaveCount(0);
    // Asked again after 20 seconds without an answer, it didn't become a new file.
    expect(await states(taskId)).toEqual(["stays-out.jpg left_out"]);

    // Whoever wants it after all picks it again: that is a new file.
    await addFiles(page, [{ name: "stays-out.jpg", bytes: 1600 }]);
    await expect(fileRow(page, "stays-out.jpg")).toContainText("Waiting");
    await expect
      .poll(async () => (await states(taskId)).sort())
      .toEqual(["stays-out.jpg left_out", "stays-out.jpg uploading"]);
  });

  test("left out as it asks Google once more after a wait: it stays out", async ({
    page,
  }, info) => {
    test.skip(!wide(page), "once, at 1280: the same calls at every width");
    const { taskId, foot } = await openLimited(page, info, "asks again");
    await addFiles(page, [{ name: "late.jpg", bytes: 1600 }]);
    await expect(foot).toContainText("Google's daily limit is reached.", { timeout: 15_000 });

    // It asks again by itself. Google still takes nothing, and that answer is on its way…
    let deliver!: () => void;
    const delivered = new Promise<void>((resolve) => (deliver = resolve));
    let asked!: () => void;
    const asking = new Promise<void>((resolve) => (asked = resolve));
    await page.route("**/api/handin/start", async (route) => {
      const response = await route.fetch();
      asked();
      await delivered;
      await route.fulfill({ response });
    });
    await page.clock.fastForward("15:30");
    await asking;
    // …as the person leaves the file out.
    await leaveOut(page, "late.jpg");
    await expect.poll(() => states(taskId)).toEqual(["late.jpg left_out"]);
    const answer = page.waitForResponse("**/api/handin/start");
    deliver();
    await (await answer).finished();

    // An hour later Google allows it, and another file goes: the one left out doesn't.
    await fakeGoogle("daily-limit/off");
    await page.clock.fastForward("01:00:30");
    await addFiles(page, [{ name: "next.jpg", bytes: 1700 }]);
    await inDrive(page, "next.jpg");
    await expect(foot).toHaveCount(0);
    expect(await driveNames()).toEqual(["v1 - next.jpg"]);
    await expect.poll(() => states(taskId)).toEqual(["late.jpg left_out", "next.jpg done"]);
  });

  test("left out on another device in the middle of its upload: it stops here and stays out", async ({
    page,
    context,
  }, info) => {
    test.skip(!wide(page), "once, at 1280: the same calls at every width");
    const taskId = await openTask(page, info, "half way");
    // A slow line, and a file of two chunks: the first is on its way when the file is left out.
    await fakeGoogle(`rate/${200 * 1024}`);
    await addFiles(page, [{ name: "half.jpg", bytes: 9 * 1024 * 1024 }]);
    await expect
      .poll(async () => (await fakeState()).sessions.some((one) => one.name === "v1 - half.jpg"))
      .toBe(true);

    const other = await context.newPage();
    await other.goto(`/tasks/${taskId}`);
    await uploadsReady(other);
    await leaveOut(other, "half.jpg");
    await expect.poll(async () => (await fakeState()).cancelled).toContain("v1 - half.jpg");
    await other.close();
    await fakeGoogle("rate/0");

    // Here the next chunk finds its session gone: the page asks for the file again, and hears that it
    // was left out.
    await expect(leftOutRow(page)).toHaveText("1 left out", { timeout: 20_000 });
    await expect(fileRow(page, "half.jpg")).toHaveCount(0);
    await expect(place(page).locator('[data-slot="uploads-keep-open"]')).toHaveCount(0);
    expect(await driveNames()).toEqual([]);
    expect(await states(taskId)).toEqual(["half.jpg left_out"]);
  });

  /**
   * The owner's re-walk (19 Dec): a file left out while it still read "Uploading" had finished at
   * Google; the whole file stayed in Drive. Three orders, against the fake Google, the browser's
   * finish call held back so the server still has the file as uploading.
   */
  async function finishedButUnknown(page: Page, taskId: string, name: string) {
    let finishBody: string | null = null;
    const back = await cutOff(page, "**/api/handin/finish", async (route) => {
      finishBody = route.request().postData();
      await route.abort();
    });
    await addFiles(page, [{ name, bytes: 3000 }]);
    await expect
      .poll(async () => (await fakeState()).sessions.find((s) => s.name === `v1 - ${name}`)?.done)
      .toBe(true);
    await expect.poll(() => finishBody).not.toBeNull();
    // A fresh page: this device no longer sends it; the server still has it as uploading. The call is
    // held back until then, because a lost one is sent again.
    await page.reload();
    await uploadsReady(page);
    back();
    await expect(fileRow(page, name)).toHaveAttribute("data-state", "uploading");
    return finishBody as unknown as string;
  }

  test("left out after it finished at Google: the file goes to the trash, never 'nothing kept'", async ({
    page,
  }, info) => {
    test.skip(!wide(page), "once, at 1280");
    const taskId = await openTask(page, info, "finished");
    await finishedButUnknown(page, taskId, "done.jpg");
    await leaveOut(page, "done.jpg");
    await expect(toastSaying(page, "Moved to Drive's trash")).toBeVisible();
    await expect.poll(() => trashed("v1 - done.jpg")).toBe(true);
    const [record] = await serviceSelect<{ state: string; trashed_at: string | null }>(
      `handin_files?task_id=eq.${taskId}&select=state,trashed_at`,
    );
    expect(record?.state).toBe("left_out");
    expect(record?.trashed_at).not.toBeNull();
  });

  test("the last chunk lands while the cancel is on its way, then the late finish call: still trashed", async ({
    page,
  }, info) => {
    test.skip(!wide(page), "once, at 1280");
    const taskId = await openTask(page, info, "race");
    const finishBody = await finishedButUnknown(page, taskId, "race.jpg");
    // Somebody put the same file into that folder by hand: never taken for MaxOff's own.
    const landed = (await fakeFile("v1 - race.jpg"))!;
    const twin = { id: "by-hand", name: landed.name, size: landed.size, parents: landed.parents };
    await fakeGoogle(`add/${encodeURIComponent(JSON.stringify(twin))}`);
    // Google answers the status question as if still open: the Worker cancels, then checks the
    // folder and finds the file that landed.
    await fakeGoogle(`status-incomplete/${encodeURIComponent("v1 - race.jpg")}`);
    await leaveOut(page, "race.jpg");
    await expect.poll(async () => (await fakeState()).cancelled).toContain("v1 - race.jpg");
    await expect.poll(() => trashed("v1 - race.jpg")).toBe(true);
    expect((await fakeState()).files.find((f) => f.id === "by-hand")?.trashed).toBe(false);
    // The browser's finish call, late: the file stays left out and trashed.
    const late = await page.request.post("/api/handin/finish", {
      data: JSON.parse(finishBody) as unknown,
      headers: { origin: new URL(page.url()).origin },
    });
    expect(late.ok()).toBe(true);
    const [record] = await serviceSelect<{
      state: string;
      trashed_at: string | null;
      cleanup: string | null;
    }>(`handin_files?task_id=eq.${taskId}&select=state,trashed_at,cleanup`);
    expect(record).toMatchObject({ state: "left_out", cleanup: null });
    expect(record?.trashed_at).not.toBeNull();
    expect(await trashed("v1 - race.jpg")).toBe(true);
  });

  test("Google forgot the session and two files share its name and size: nothing trashed, 'check Drive'", async ({
    page,
  }, info) => {
    test.skip(!wide(page), "once, at 1280");
    const taskId = await openTask(page, info, "unsure");
    await finishedButUnknown(page, taskId, "dup.jpg");
    // The session forgotten (so the folder is asked), and a second file with the same name and size.
    await fakeGoogle(`forget-finished/${encodeURIComponent("v1 - dup.jpg")}`);
    await fakeGoogle(`copy/${encodeURIComponent("v1 - dup.jpg")}`);
    await leaveOut(page, "dup.jpg");
    await expect(toastSaying(page, "Check Drive")).toBeVisible();
    const named = (await fakeState()).files.filter((f) => f.name === "v1 - dup.jpg");
    expect(named).toHaveLength(2);
    expect(named.every((f) => !f.trashed)).toBe(true);
    const [record] = await serviceSelect<{
      state: string;
      trashed_at: string | null;
      cleanup_error: string | null;
    }>(`handin_files?task_id=eq.${taskId}&select=state,trashed_at,cleanup_error`);
    expect(record).toMatchObject({
      state: "left_out",
      trashed_at: null,
      cleanup_error: "check_drive",
    });
    // The row says so, with no Try again (it would find the same).
    await openLeftOut(page);
    const row = leftOutFile(page, "dup.jpg");
    await expect(row.locator('[data-slot="row-note"]')).toContainText("Check Drive");
    await expect(row.getByRole("button", { name: /Try again/ })).toHaveCount(0);
  });
});

test.describe("the files to redo and Earlier versions (owner 18 Dec, fake Google)", () => {
  test.use({ storageState: storageStateFor("admin") });

  test("the reviewer ticks a file; the Crew read why; the next version moves it into Earlier versions (a refused move is retried)", async ({
    page,
    browser,
  }, info) => {
    await connectFakeDrive();
    await removeTasksTitled(prefixOf(info));
    const taskId = await handinTask(`${prefixOf(info)}redo`);
    await started(taskId);
    // The Crew add two photos and mark it done.
    const crew = await browser.newContext({ storageState: storageStateFor("staff") });
    const crewPage = await crew.newPage();
    await crewPage.goto(`/tasks/${taskId}`);
    await uploadsReady(crewPage);
    await expect(crewPage.locator("html")).toHaveAttribute("data-live", "on", { timeout: 20_000 });
    await addFiles(crewPage, [
      { name: "photo1.jpg", bytes: 1100 },
      { name: "photo3.jpg", bytes: 1400 },
    ]);
    await inDrive(crewPage, "photo1.jpg");
    await inDrive(crewPage, "photo3.jpg");
    await rpcAs(staff.email, staff.password, "task_submit_done", { task_id: taskId, note: "v1" });

    // The approving Admin: Request changes lists v1's files to tick.
    const phone = !wide(page);
    if (phone) await runInstalled(page);
    await page.goto(`/tasks/${taskId}`);
    await uploadsReady(page);
    await page.getByRole("button", { name: "Request changes" }).first().click();
    const sheet = page.getByRole("dialog", { name: "Request changes" });
    await expect(sheet.locator('[data-slot="task-redo-files"]')).toContainText("v1 - photo1.jpg");
    if (phone) {
      // The sheet is a layer: back closes it and the task stays (ARCHITECTURE §14.2).
      await page.goBack();
      await expect(sheet).toBeHidden();
      await expect(page).toHaveURL(new RegExp(`/tasks/${taskId}$`));
      await page.getByRole("button", { name: "Request changes" }).first().click();
    }
    await sheet.getByRole("checkbox", { name: "v1 - photo3.jpg" }).check();
    await sheet.getByRole("textbox").fill("The third photo is blurred");
    await sheet.getByRole("button", { name: "Request changes" }).click();
    await expect(sheet).toBeHidden();
    const [review] = await serviceSelect<{ reason: string }>(
      `task_reviews?task_id=eq.${taskId}&select=reason&order=at.desc&limit=1`,
    );
    expect(review?.reason).toBe("The third photo is blurred\nRedo: v1 - photo3.jpg");
    // The task's folder opens as before, with nothing in version 2 yet.
    await expect(place(page).getByRole("heading")).toHaveText("Uploads v2");
    await expect(place(page).locator('[data-slot="uploads-folder"]')).toHaveAttribute(
      "href",
      /^https:\/\/drive\.google\.com\/drive\/folders\//,
    );

    // The Crew never left the page: it reads itself again. What was asked is at the top, version 1 is one
    // line, and version 2 is empty: nothing this device sent for version 1 is taken for a file of it.
    await expect(place(crewPage).getByRole("heading")).toHaveText("Uploads v2", {
      timeout: 15_000,
    });
    await expect(place(crewPage).locator('[data-slot="uploads-file"]')).toHaveCount(0);
    await expect(place(crewPage).locator('[data-slot="uploads-asked"]')).toContainText(
      /asked: The third photo is blurred\s*Redo: v1 - photo3\.jpg/,
    );
    const before = place(crewPage).locator('[data-slot="uploads-version"]');
    await expect(before).toHaveText("Version 1Sent back");
    await expectNoHorizontalScroll(crewPage);
    await before.getByRole("button").click();
    await expect(panel(crewPage).locator('[data-slot="uploads-earlier"]')).toContainText(
      /Handed in by .+, \d{1,2} \w{3}, .+ · 2 files · 2 KB/,
    );
    await expect(panelRow(crewPage, "v1 - photo3.jpg")).toContainText("To redo");
    await closePanel(crewPage);
    // The very same file again is a new one of version 2, never "already in".
    await addFiles(crewPage, [{ name: "photo3.jpg", bytes: 1400 }]);
    await inDrive(crewPage, "photo3.jpg");
    await expect.poll(() => trashed("v2 - photo3.jpg")).toBe(false);
    await rpcAs(staff.email, staff.password, "task_submit_done", { task_id: taskId });
    await crew.close();

    // Drive refuses the first move: the file stays, its row says it is on its way; the next look
    // moves it into "Earlier versions".
    await fakeGoogle("patch-fail/1");
    await page.goto(`/tasks/${taskId}`);
    await uploadsReady(page);
    await expect
      .poll(async () => {
        const [redo] = await serviceSelect<{
          move_failed_at: string | null;
          moved_at: string | null;
        }>(`handin_redo?task_id=eq.${taskId}&select=move_failed_at,moved_at`);
        return redo?.move_failed_at !== null || redo?.moved_at !== null;
      })
      .toBe(true);
    await expect(async () => {
      await page.reload();
      await uploadsReady(page);
      const earlier = (await fakeState()).files.find((f) => f.name === "Earlier versions");
      expect(earlier).toBeTruthy();
      expect((await fakeFile("v1 - photo3.jpg"))?.parents).toEqual([earlier!.id]);
    }).toPass({ timeout: 20_000 });
    // The task folder's top is the final set: v1 - photo1 and v2 - photo3.
    const top = (await fakeFile("v1 - photo1.jpg"))?.parents;
    expect((await fakeFile("v2 - photo3.jpg"))?.parents).toEqual(top);
    await page.reload();
    await uploadsReady(page);
    await place(page).locator('[data-slot="uploads-version"]').getByRole("button").click();
    const moved = panelRow(page, "v1 - photo3.jpg");
    await expect(moved).toContainText("Redone in v2");
    await expect(moved).toContainText('In "Earlier versions"');
    await expect(place(page).locator('[data-slot="uploads-folder"]')).toHaveCount(1);
  });
});

/**
 * The coordinator of a freelancer on the task, not on it themselves: what they add is the freelancer's,
 * and they can leave it out. While the freelancer only helps, and while the task is on hold (when
 * nobody may mark it done), the page sent both without the freelancer's name and both were refused.
 */
test.describe("a freelancer's coordinator who isn't on the task (fake Google)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  // The seeded pair (supabase/seed.sql).
  const coordinator = { email: "task-coord-desktop@maxoff.local", password: "task-local-password" };
  const freelancerId = "40000000-0000-4000-8000-000000000001";

  test("adds a file for them and leaves it out: when they only help, and on hold", async ({
    page,
  }, info) => {
    test.skip(!wide(page), "once, at 1280");
    await connectFakeDrive();
    await removeTasksTitled(prefixOf(info));
    const staffId = await memberIdOf(staff.email);
    const taskFor = async (title: string, primary: string, others: string[]) =>
      rpcAs<string>(owner.email, owner.password, "task_create", {
        title: `${prefixOf(info)}${title}`,
        description: null,
        task_type_id: await taskTypeId("Normal"),
        client_id: null,
        priority: "medium",
        due_at: istInstant(addISTDays(todayIST(), 3), "18:00"),
        assignee_ids: [primary, ...others],
        primary_owner_id: primary,
        approving_admin_id: await memberIdOf(USERS.admin.email),
      });
    const helping = await taskFor("helping", staffId, [freelancerId]);
    const held = await taskFor("held", freelancerId, []);
    await rpcAs(owner.email, owner.password, "task_hold", {
      task_id: held,
      reason: "The client moved the date.",
    });

    await signIn(page, coordinator.email, coordinator.password);
    for (const taskId of [helping, held]) {
      await page.goto(`/tasks/${taskId}`);
      await uploadsReady(page);
      await addFiles(page, [{ name: "theirs.jpg", bytes: 1500 }]);
      await inDrive(page, "theirs.jpg");
      const read = () =>
        serviceSelect<{ state: string; on_behalf_of: string; left_out_by: string | null }>(
          `handin_files?task_id=eq.${taskId}&select=state,on_behalf_of,left_out_by`,
        );
      await expect
        .poll(read)
        .toEqual([{ state: "done", on_behalf_of: freelancerId, left_out_by: null }]);
      await leaveOut(page, "theirs.jpg");
      // The page's own answer, before this test leaves the page: the row is written a moment earlier.
      await expect(
        page.locator("[data-sonner-toast]", { hasText: "Moved to Drive's trash" }),
      ).toBeVisible();
      await expect.poll(read).toEqual([
        {
          state: "left_out",
          on_behalf_of: freelancerId,
          left_out_by: await memberIdOf(coordinator.email),
        },
      ]);
    }
  });
});
