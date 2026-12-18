import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { Browser, Page, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";

import { encryptToken } from "../src/core/drive/token-crypto";
import { addISTDays, istInstant, systemClock, todayIST } from "../src/core/time";

import { E2E_DRIVE_TOKEN_KEY, FAKE_GOOGLE_URL } from "./fake-google-config";
import {
  expectBackStack,
  hydrated,
  memberIdOf,
  removeTasksTitled,
  rpcAs,
  runInstalled,
  serviceDelete,
  serviceInsert,
  serviceSelect,
  serviceUpdate,
  storageStateFor,
  taskTypeId,
  USERS,
} from "./helpers";

/**
 * The upload flows end to end against the e2e's fake Google (v4.5, security plan §7.3;
 * `e2e/fake-google.ts`): the browser sends real bytes in chunks to the fake's resumable sessions
 * and the server checks them there. Organisation-wide (the Drive connection), so it runs in the
 * serial chain (`WORKING_HOURS_SPECS`).
 */
test.describe.configure({ mode: "serial" });

const owner = USERS.owner;
const admin = USERS.admin;
const staff = USERS.staff;
const ACCOUNT = "fake-account";

const titleOf = (info: TestInfo, what: string) => `UF ${what} (${info.project.name})`;

async function fake(path: string): Promise<unknown> {
  const response = await fetch(`${FAKE_GOOGLE_URL}/__fake/${path}`);
  return response.json();
}

type FakeState = {
  /** Requests Google itself would have refused (the fake is strict; review 3). */
  violations: string[];
  sessions: { name: string; size: number; received: number; twice: number; done: boolean }[];
  files: {
    id: string;
    name: string;
    size: number;
    parents?: string[];
    trashed?: boolean;
    shared?: { type: string; role: string; discoverable: boolean }[];
  }[];
};

/** The studio's Drive, connected to the fake: a sealed refresh token, the root folder, a fresh quota. */
async function connectFakeDrive(): Promise<void> {
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  await serviceDelete("upload_folders?id=not.is.null");
  await serviceDelete("drive_folders?id=not.is.null");
  // The folder claims too: a claim "made" in an earlier test names a folder the reset fake no
  // longer has (the strict fake answers 404 for a folder made inside it).
  await serviceDelete("drive_folder_claims?account_sub=not.is.null");
  await serviceDelete("drive_account?org_id=not.is.null");
  await serviceInsert("drive_account", {
    org_id: org!.id,
    google_email: "test-drive@example.com",
    google_sub: ACCOUNT,
    refresh_token_encrypted: await encryptToken("fake-refresh", E2E_DRIVE_TOKEN_KEY),
    state: "connected",
    connected_by: await memberIdOf(owner.email),
    connected_at: systemClock().toISOString(),
    quota_total_bytes: 2_000_000_000_000,
    quota_used_bytes: 1_000_000_000_000,
    quota_checked_at: systemClock().toISOString(),
  });
  await serviceInsert("drive_folders", {
    org_id: org!.id,
    account_sub: ACCOUNT,
    kind: "root",
    drive_folder_id: "fake-root",
    name: "MaxOff",
  });
}

async function removeUploadTasks(title: string): Promise<void> {
  const tasks = await serviceSelect<{ id: string }>(
    `tasks?title=eq.${encodeURIComponent(title)}&select=id`,
  );
  if (tasks.length > 0) {
    const ids = `in.(${tasks.map((task) => task.id).join(",")})`;
    const links = await serviceSelect<{ id: string }>(`upload_links?task_id=${ids}&select=id`);
    if (links.length > 0) {
      await serviceDelete(`upload_alerts?link_id=in.(${links.map((l) => l.id).join(",")})`);
    }
    await serviceDelete(`upload_folders?id=not.is.null`);
    await serviceDelete(`upload_files?task_id=${ids}`);
    await serviceDelete(`upload_uploaders?task_id=${ids}`);
    await serviceDelete(`upload_links?task_id=${ids}`);
    await serviceDelete(`drive_folders?task_id=${ids}`);
  }
  await removeTasksTitled(title);
}

/** A task by the Admin, a link from its card; returns the task id and the link's path. */
async function linkFor(
  browser: Browser,
  info: TestInfo,
  what: string,
): Promise<{ taskId: string; link: string }> {
  const title = titleOf(info, what);
  await removeUploadTasks(title);
  const staffId = await memberIdOf(staff.email);
  const taskId = await rpcAs<string>(admin.email, admin.password, "task_create", {
    title,
    description: null,
    task_type_id: await taskTypeId("Normal"),
    client_id: null,
    priority: "medium",
    due_at: istInstant(addISTDays(todayIST(), 3), "18:00"),
    assignee_ids: [staffId],
    primary_owner_id: staffId,
    approving_admin_id: null,
    stages: ["Shoot"],
  });
  const context = await browser.newContext({
    storageState: storageStateFor("admin"),
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const page = await context.newPage();
  await page.goto(`/tasks/${taskId}`);
  await hydrated(page);
  const card = page.locator('[data-slot="uploads-card"][data-live]');
  await card.getByRole("button", { name: "Get upload link" }).click();
  // The card shows the link masked; Copy link copies it whole (walk, 10 Dec 2026).
  await expect(card.getByRole("button", { name: "Copy link" })).toBeVisible();
  await card.getByRole("button", { name: "Copy link" }).click();
  await expect(card.getByRole("button", { name: "Copied" })).toBeVisible();
  const url = new URL(await page.evaluate(() => navigator.clipboard.readText()));
  await context.close();
  return { taskId, link: `${url.pathname}${url.hash}` };
}

/** The uploader's page with a name typed: ready to choose files. */
async function asUploader(page: Page, link: string, name: string): Promise<void> {
  await page.goto(link);
  await page.getByLabel("Your name").fill(name);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.locator('[data-slot="upload-name"]')).toHaveText(name);
}

const bytes = (size: number, seed: number) =>
  Buffer.from(Array.from({ length: size }, (_, i) => (i * 31 + seed) & 0xff));

test.beforeEach(async () => {
  await serviceDelete("upload_rate_hits?bucket=not.is.null");
  await fake("reset");
  await connectFakeDrive();
});

test("files go to Google in chunks, each checked by the server; I'm done thanks the uploader", async ({
  browser,
  page,
}, info) => {
  const { taskId, link } = await linkFor(browser, info, "flow");
  await asUploader(page, link, "Sam");
  await page.locator('input[aria-label="Choose files"]').setInputFiles([
    { name: "clip-a.mov", mimeType: "video/quicktime", buffer: bytes(300_000, 1) },
    { name: "still-b.jpg", mimeType: "image/jpeg", buffer: bytes(40_000, 2) },
  ]);
  await page.getByRole("button", { name: "Upload 2 files" }).click();
  await expect(page.locator('[data-slot="upload-received"]')).toContainText("All 2 files received");
  await page.getByRole("button", { name: "I'm done" }).click();
  await expect(page.locator('[data-slot="upload-thanks"]')).toContainText("Thanks, Sam");

  const rows = await serviceSelect<{
    state: string;
    check_kind: string;
    md5_page: string;
    md5_drive: string;
  }>(`upload_files?task_id=eq.${taskId}&select=state,check_kind,md5_page,md5_drive`);
  expect(rows).toHaveLength(2);
  for (const row of rows) {
    expect(row).toMatchObject({ state: "done", check_kind: "md5" });
    expect(row.md5_page).toBe(row.md5_drive);
  }
  const state = (await fake("state")) as FakeState;
  expect(state.sessions.every((s) => s.done && s.twice === 0)).toBe(true);
  expect(state.violations).toEqual([]);
});

test("a connection lost mid-file: it carries on from Google's offset, no byte sent twice", async ({
  browser,
  page,
}, info) => {
  test.setTimeout(90_000);
  const { taskId, link } = await linkFor(browser, info, "resume");
  await asUploader(page, link, "Alex");
  // Two dropped chunk PUTs: the engine asks Google where it stands and sends only the rest.
  await fake("drop/2");
  await page.locator('input[aria-label="Choose files"]').setInputFiles([
    // Three 8 MiB chunks and a bit: several PUTs.
    {
      name: "long-take.mov",
      mimeType: "video/quicktime",
      buffer: bytes(25 * 1024 * 1024 + 123, 3),
    },
  ]);
  await page.getByRole("button", { name: "Upload 1 file" }).click();
  await expect(page.locator('[data-slot="upload-received"]')).toContainText("1 file received", {
    timeout: 60_000,
  });
  const state = (await fake("state")) as FakeState;
  expect(state.sessions).toEqual([
    expect.objectContaining({
      name: "long-take.mov",
      received: 25 * 1024 * 1024 + 123,
      twice: 0,
      done: true,
    }),
  ]);
  const [row] = await serviceSelect<{ state: string; md5_page: string; md5_drive: string }>(
    `upload_files?task_id=eq.${taskId}&select=state,md5_page,md5_drive`,
  );
  expect(row!.state).toBe("done");
  expect(row!.md5_page).toBe(row!.md5_drive);
});

test("Google's daily limit pauses new files (screen O); another device on the link sees none of them", async ({
  browser,
  page,
}, info) => {
  const { link } = await linkFor(browser, info, "limit");
  await asUploader(page, link, "Jordan");
  await page
    .locator('input[aria-label="Choose files"]')
    .setInputFiles([{ name: "first.jpg", mimeType: "image/jpeg", buffer: bytes(10_000, 4) }]);
  await page.getByRole("button", { name: "Upload 1 file" }).click();
  await expect(page.locator('[data-slot="upload-received"]')).toBeVisible();
  await page.getByRole("button", { name: "Send more files" }).click();

  await fake("daily-limit/on");
  await page
    .locator('input[aria-label="Choose files"]')
    .setInputFiles([{ name: "second.jpg", mimeType: "image/jpeg", buffer: bytes(10_000, 5) }]);
  await page.getByRole("button", { name: "Upload 1 file" }).click();
  await expect(page.locator('[data-slot="upload-banner"]')).toHaveAttribute(
    "data-banner",
    "daily_limit",
  );

  // Another browser (another device) with the same link: a name to type, no file of Jordan's.
  const other = await browser.newContext();
  const second = await other.newPage();
  await second.goto(link);
  await expect(second.getByLabel("Your name")).toBeVisible();
  await expect(second.getByText("first.jpg")).toHaveCount(0);
  await other.close();
});

test("a file deleted in Drive shows Removed in Drive on the uploader's sheet (Q7)", async ({
  browser,
  page,
}, info) => {
  const { taskId, link } = await linkFor(browser, info, "removed");
  await asUploader(page, link, "Rin");
  await page.locator('input[aria-label="Choose files"]').setInputFiles([
    { name: "gone.mov", mimeType: "video/quicktime", buffer: bytes(20_000, 6) },
    { name: "kept.mov", mimeType: "video/quicktime", buffer: bytes(20_000, 7) },
  ]);
  await page.getByRole("button", { name: "Upload 2 files" }).click();
  await expect(page.locator('[data-slot="upload-received"]')).toBeVisible();
  const [gone] = await serviceSelect<{ drive_file_id: string }>(
    `upload_files?task_id=eq.${taskId}&name=eq.gone.mov&select=drive_file_id`,
  );
  await fake(`remove/${encodeURIComponent(gone!.drive_file_id)}`);

  const context = await browser.newContext({ storageState: storageStateFor("admin") });
  const adminPage = await context.newPage();
  // The task page itself asks Google nothing (the check runs once a sheet is open).
  const before = ((await fake("state")) as FakeState).files.length;
  await adminPage.goto(`/tasks/${taskId}`);
  await hydrated(adminPage);
  await adminPage.locator('[data-slot="uploads-card"][data-live] [data-uploader="Rin"]').click();
  const sheet = adminPage.locator('[data-slot="uploader-sheet"]');
  // v4.5.1 G3: once the check marks it, the removed file moves behind its own button.
  const toggle = sheet.locator('[data-slot="uploader-removed-toggle"]');
  await expect(toggle).toHaveText("Show the 1 removed in Drive");
  await toggle.click();
  await expect(sheet.locator('[data-slot="uploader-file"]', { hasText: "gone.mov" })).toContainText(
    "Removed in Drive",
  );
  await expect(sheet.locator('[data-slot="uploader-file"]', { hasText: "kept.mov" })).toContainText(
    "Done",
  );
  expect(((await fake("state")) as FakeState).files.length).toBe(before);
  await context.close();
});

/** The tab hidden or shown, as a switch to another tab and back does it. */
async function setHidden(page: Page, hidden: boolean): Promise<void> {
  await page.evaluate((isHidden) => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => (isHidden ? "hidden" : "visible"),
    });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => isHidden });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
}

/** Bytes the fake Google has taken for the file `name`. */
async function receivedOf(name: string): Promise<number> {
  const state = (await fake("state")) as FakeState;
  return state.sessions.find((s) => s.name === name)?.received ?? 0;
}

const MiB = 1024 * 1024;

test.describe("'Carrying on' only after a real interruption (owner walk, 10 Dec 2026)", () => {
  test("a tab switch while bytes keep flowing shows no 'Carrying on'", async ({
    browser,
    page,
  }, info) => {
    test.setTimeout(90_000);
    const { link } = await linkFor(browser, info, "tab switch");
    await asUploader(page, link, "Tab");
    // Each chunk answers after 1.5 s: the file is still going when the tab comes back.
    await fake("slow/1500");
    await page
      .locator('input[aria-label="Choose files"]')
      .setInputFiles([
        { name: "tab.mov", mimeType: "video/quicktime", buffer: bytes(33 * MiB, 8) },
      ]);
    await page.getByRole("button", { name: "Upload 1 file" }).click();
    // The engine loads after the page: the interruption is tested once the file is on its way.
    await expect(page.locator('[data-slot="upload-file"][data-state="Uploading"]')).toBeVisible();
    await setHidden(page, true);
    // A chunk is confirmed while the tab is in the background: the upload never paused.
    await expect.poll(() => receivedOf("tab.mov"), { timeout: 20_000 }).toBeGreaterThan(8 * MiB);
    await setHidden(page, false);
    await expect(page.locator('[data-slot="upload-keep-open"]')).toBeVisible();
    await page.waitForTimeout(1_000);
    await expect(page.locator('[data-slot="upload-carrying-on"]')).toHaveCount(0);
    await fake("slow/0");
    await expect(page.locator('[data-slot="upload-received"]')).toContainText("1 file received", {
      timeout: 60_000,
    });
  });

  test("the page frozen while hidden (a locked phone) shows 'Carrying on'", async ({
    browser,
    page,
  }, info) => {
    test.setTimeout(90_000);
    const { link } = await linkFor(browser, info, "freeze");
    await asUploader(page, link, "Freeze");
    await fake("slow/1500");
    await page
      .locator('input[aria-label="Choose files"]')
      .setInputFiles([
        { name: "freeze.mov", mimeType: "video/quicktime", buffer: bytes(25 * MiB, 9) },
      ]);
    await page.getByRole("button", { name: "Upload 1 file" }).click();
    // The engine loads after the page: the interruption is tested once the file is on its way.
    await expect(page.locator('[data-slot="upload-file"][data-state="Uploading"]')).toBeVisible();
    await setHidden(page, true);
    await page.evaluate(() => {
      document.dispatchEvent(new Event("freeze"));
      document.dispatchEvent(new Event("resume"));
    });
    await setHidden(page, false);
    await expect(page.locator('[data-slot="upload-carrying-on"]')).toBeVisible();
    await fake("slow/0");
  });

  test("the connection dropped while hidden shows 'Carrying on', and the file still finishes", async ({
    browser,
    page,
  }, info) => {
    test.setTimeout(90_000);
    const { link } = await linkFor(browser, info, "offline hidden");
    await asUploader(page, link, "Offline");
    await fake("slow/1500");
    await page
      .locator('input[aria-label="Choose files"]')
      .setInputFiles([
        { name: "offline.mov", mimeType: "video/quicktime", buffer: bytes(25 * MiB, 10) },
      ]);
    await page.getByRole("button", { name: "Upload 1 file" }).click();
    // The engine loads after the page: the interruption is tested once the file is on its way.
    await expect(page.locator('[data-slot="upload-file"][data-state="Uploading"]')).toBeVisible();
    await setHidden(page, true);
    await page.context().setOffline(true);
    await page.context().setOffline(false);
    await setHidden(page, false);
    await expect(page.locator('[data-slot="upload-carrying-on"]')).toBeVisible();
    await fake("slow/0");
    await expect(page.locator('[data-slot="upload-received"]')).toContainText("1 file received", {
      timeout: 60_000,
    });
  });

  test("a queued file starts while the tab is hidden (no wait for the tab to come back)", async ({
    browser,
    page,
  }, info) => {
    test.setTimeout(90_000);
    const { link } = await linkFor(browser, info, "hidden start");
    await asUploader(page, link, "Queue");
    await fake("slow/300");
    // Two at a time: the third file waits for a free slot, which comes while hidden.
    await page.locator('input[aria-label="Choose files"]').setInputFiles([
      { name: "q-one.mov", mimeType: "video/quicktime", buffer: bytes(9 * MiB, 11) },
      { name: "q-two.mov", mimeType: "video/quicktime", buffer: bytes(9 * MiB, 12) },
      { name: "q-three.jpg", mimeType: "image/jpeg", buffer: bytes(100_000, 13) },
    ]);
    await page.getByRole("button", { name: "Upload 3 files" }).click();
    await setHidden(page, true);
    await expect
      .poll(
        async () =>
          ((await fake("state")) as FakeState).sessions.find((s) => s.name === "q-three.jpg")
            ?.done ?? false,
        { timeout: 30_000 },
      )
      .toBe(true);
    await setHidden(page, false);
    await expect(page.locator('[data-slot="upload-received"]')).toContainText(
      "All 3 files received",
      { timeout: 30_000 },
    );
  });
});

/** A shoot folder on disk: two real files and four hidden or system ones (owner, 10 Dec 2026). */
function shootFolder(): { root: string; shoot: string } {
  const root = mkdtempSync(join(tmpdir(), "maxoff-folder-"));
  const shoot = join(root, "Shoot");
  for (const dir of ["Day 1", ".git/objects/ab", "__MACOSX"]) {
    mkdirSync(join(shoot, dir), { recursive: true });
  }
  writeFileSync(join(shoot, "Day 1", "A001.jpg"), bytes(10_000, 1));
  writeFileSync(join(shoot, "A002.jpg"), bytes(10_000, 2));
  writeFileSync(join(shoot, ".DS_Store"), bytes(100, 3));
  writeFileSync(join(shoot, ".git", "objects", "ab", "cdef"), bytes(100, 4));
  writeFileSync(join(shoot, "__MACOSX", "._A001.jpg"), bytes(100, 5));
  writeFileSync(join(shoot, "Thumbs.db"), bytes(100, 6));
  return { root, shoot };
}

test.describe("big batches and folders (owner walk, 10 Dec 2026)", () => {
  test("the card counts the whole batch: files still to send show (walk fix F2)", async ({
    browser,
    page,
  }, info) => {
    test.setTimeout(90_000);
    const { taskId, link } = await linkFor(browser, info, "batch count");
    await asUploader(page, link, "Batch");
    // Each chunk answers after 4 s: six files open, the other four still to send.
    await fake("slow/4000");
    await page.locator('input[aria-label="Choose files"]').setInputFiles(
      Array.from({ length: 10 }, (_, i) => ({
        name: `b${i}.jpg`,
        mimeType: "image/jpeg",
        buffer: bytes(20_000, 40 + i),
      })),
    );
    await page.getByRole("button", { name: "Upload 10 files" }).click();
    const context = await browser.newContext({ storageState: storageStateFor("admin") });
    const adminPage = await context.newPage();
    await adminPage.goto(`/tasks/${taskId}`);
    await hydrated(adminPage);
    await expect(
      adminPage.locator('[data-slot="uploads-card"] [data-uploader="Batch"]'),
    ).toContainText(/of 10 done.*still to send/);
    await context.close();
    await fake("slow/0");
    await expect(page.locator('[data-slot="upload-received"]')).toContainText(
      "All 10 files received",
      { timeout: 60_000 },
    );
  });

  test("hidden and system files in a folder wait: See list, Back, Send these too", async ({
    browser,
    page,
  }, info) => {
    const { link } = await linkFor(browser, info, "hidden files");
    await asUploader(page, link, "Folder");
    const { root, shoot } = shootFolder();
    await page.locator('input[aria-label="Choose a folder"]').setInputFiles(shoot);

    const band = page.locator('[data-slot="upload-hidden"]');
    await expect(band).toContainText("4 hidden system files skipped");
    await expect(page.getByRole("button", { name: "Upload 2 files" })).toBeVisible();
    await band.getByRole("button", { name: "See list" }).click();
    const list = page.locator('[data-slot="upload-hidden-list"]');
    await expect(list).toContainText("Shoot/.git/objects/ab/cdef");
    await expect(list).toContainText("Shoot/Thumbs.db");
    await list.getByRole("button", { name: "Send these too" }).click();
    await expect(band).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Upload 6 files" })).toBeVisible();
    rmSync(root, { recursive: true, force: true });
  });

  test("the hidden files' list: back closes it, at a phone's size installed", async ({
    browser,
    page,
    isMobile,
  }, info) => {
    test.skip(!isMobile, "the installed back gesture is a phone's (375 and 430 px)");
    const { link } = await linkFor(browser, info, "hidden back");
    await runInstalled(page);
    await asUploader(page, link, "Back");
    const { root, shoot } = shootFolder();
    await page.locator('input[aria-label="Choose a folder"]').setInputFiles(shoot);
    await page
      .locator('[data-slot="upload-hidden"]')
      .getByRole("button", { name: "See list" })
      .click();
    const list = page.locator('[data-slot="upload-hidden-list"]');
    await expect(list).toContainText("Shoot/.DS_Store");
    await expectBackStack(page, [{ closes: list, url: /\/upload$/ }]);
    rmSync(root, { recursive: true, force: true });
  });

  test("parallel files into a new folder tree make each Drive folder once (walk, duplicate folders)", async ({
    browser,
    page,
  }, info) => {
    test.setTimeout(90_000);
    const { link } = await linkFor(browser, info, "one folder each");
    await asUploader(page, link, "Tree");
    // Slow Google: the six files open at once, all into folders that do not exist yet.
    await fake("slow/400");
    const root = mkdtempSync(join(tmpdir(), "maxoff-tree-"));
    const shoot = join(root, "Portfolio");
    for (const dir of ["src/a", "src/b", "public"])
      mkdirSync(join(shoot, dir), { recursive: true });
    [
      "src/a/1.jpg",
      "src/a/2.jpg",
      "src/b/3.jpg",
      "src/b/4.jpg",
      "public/5.jpg",
      "public/6.jpg",
    ].forEach((file, i) => writeFileSync(join(shoot, file), bytes(5_000, 80 + i)));
    await page.locator('input[aria-label="Choose a folder"]').setInputFiles(shoot);
    await page.getByRole("button", { name: "Upload 6 files" }).click();
    await expect(page.locator('[data-slot="upload-received"]')).toContainText(
      "All 6 files received",
      {
        timeout: 60_000,
      },
    );
    await fake("slow/0");
    const folders = ((await fake("state")) as FakeState).files.filter((f) =>
      f.id.startsWith("folder-"),
    );
    const places = folders.map((f) => `${f.parents?.[0] ?? ""}|${f.name}`);
    // Every level once: no "Portfolio" ×3, no task or month folder twice.
    expect(places.length).toBe(new Set(places).size);
    for (const name of ["Tree", "Portfolio", "src", "a", "b", "public"]) {
      expect(folders.filter((f) => f.name === name)).toHaveLength(1);
    }
    rmSync(root, { recursive: true, force: true });
  });

  test("after a reload: the whole batch is counted, and the same files again skip what arrived (R1)", async ({
    browser,
    page,
  }, info) => {
    test.setTimeout(120_000);
    const { link } = await linkFor(browser, info, "resume batch");
    await asUploader(page, link, "Resume");
    const chosen = Array.from({ length: 9 }, (_, i) => ({
      name: `r${i}.jpg`,
      mimeType: "image/jpeg",
      buffer: bytes(20_000, 60 + i),
    }));
    await fake("slow/2500");
    await page.locator('input[aria-label="Choose files"]').setInputFiles(chosen);
    await page.getByRole("button", { name: "Upload 9 files" }).click();
    // The first six arrive; the other three never start before the reload.
    await expect
      .poll(
        async () => ((await fake("state")) as FakeState).sessions.filter((s) => s.done).length,
        {
          timeout: 30_000,
        },
      )
      .toBeGreaterThanOrEqual(1);
    await fake("slow/0");
    page.once("dialog", (dialog) => void dialog.accept());
    await page.reload();
    const welcome = page.locator('[data-slot="upload-welcome"]');
    await expect(welcome).toContainText(/of 9 files arrived from this device/);
    await expect(welcome).toContainText("Choose the same folder or files again");
    const before = ((await fake("state")) as FakeState).sessions.filter((s) => s.done).length;
    await page.locator('input[aria-label="Choose files"]').setInputFiles(chosen);
    await page.getByRole("button", { name: "Upload 9 files" }).click();
    // The files whose arrival the server had recorded are skipped (and said so); a file whose done
    // report had not landed resumes its own session instead.
    await expect(page.locator('[data-slot="upload-received"]')).toContainText(
      /All 9 files received|\d+ sent · \d+ already received earlier/,
      {
        timeout: 60_000,
      },
    );
    const state = (await fake("state")) as FakeState;
    // Every file arrived once; nothing that had arrived was sent again.
    expect(new Set(state.sessions.filter((s) => s.done).map((s) => s.name)).size).toBe(9);
    expect(state.sessions.filter((s) => s.done).length).toBe(9);
    expect(before).toBeGreaterThanOrEqual(1);
  });
});

/**
 * The whole journey in one run (owner, 10 Dec 2026: "make sure everything related to the upload
 * link works seamlessly"): the Owner's link, a folder with hidden files, six at once, a reload
 * mid-way, the same folder again, I'm done, the card's totals, Removed in Drive, All files
 * received, the stopped link, and a new link that works.
 */
test("the whole journey: link, folder, reload, I'm done, Removed in Drive, received, new link", async ({
  browser,
  page,
}, info) => {
  test.setTimeout(180_000);
  const title = titleOf(info, "journey");
  await removeUploadTasks(title);
  const staffId = await memberIdOf(staff.email);
  const taskId = await rpcAs<string>(admin.email, admin.password, "task_create", {
    title,
    description: null,
    task_type_id: await taskTypeId("Normal"),
    client_id: null,
    priority: "medium",
    due_at: istInstant(addISTDays(todayIST(), 3), "18:00"),
    assignee_ids: [staffId],
    primary_owner_id: staffId,
    approving_admin_id: null,
    stages: ["Shoot"],
  });

  // 1. The Owner gets the link and copies it.
  const ownerContext = await browser.newContext({
    storageState: storageStateFor("owner"),
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const ownerPage = await ownerContext.newPage();
  await ownerPage.goto(`/tasks/${taskId}`);
  await hydrated(ownerPage);
  const card = ownerPage.locator('[data-slot="uploads-card"][data-live]');
  await card.getByRole("button", { name: "Get upload link" }).click();
  await expect(card.locator('[data-slot="uploads-link-url"]')).toHaveValue(/\/upload#…$/);
  // Nothing has arrived: no "All files received" yet.
  await expect(card.locator('[data-slot="uploads-received"]')).toHaveCount(0);
  await card.getByRole("button", { name: "Copy link" }).click();
  // The clipboard holds the link once the button says so (the write finishes after the tap).
  await expect(card.getByRole("button", { name: "Copied" })).toBeVisible();
  const first = new URL(await ownerPage.evaluate(() => navigator.clipboard.readText()));

  // 2. The freelancer names themself and picks a folder with hidden files.
  await asUploader(page, `${first.pathname}${first.hash}`, "Journey");
  const root = mkdtempSync(join(tmpdir(), "maxoff-journey-"));
  const shoot = join(root, "Shoot");
  mkdirSync(join(shoot, "Day 1"), { recursive: true });
  for (let i = 0; i < 10; i += 1) {
    writeFileSync(
      join(shoot, "Day 1", `J${String(i).padStart(3, "0")}.jpg`),
      bytes(20_000, 90 + i),
    );
  }
  writeFileSync(join(shoot, ".DS_Store"), bytes(100, 3));
  writeFileSync(join(shoot, "Thumbs.db"), bytes(100, 6));
  const chooseFolder = async () => {
    await page.locator('input[aria-label="Choose a folder"]').setInputFiles(shoot);
    const band = page.locator('[data-slot="upload-hidden"]');
    await expect(band).toContainText("2 hidden system files skipped");
    await band.getByRole("button", { name: "See list" }).click();
    const list = page.locator('[data-slot="upload-hidden-list"]');
    await expect(list).toContainText("Shoot/Thumbs.db");
    await list.getByRole("button", { name: "Send these too" }).click();
    await page.getByRole("button", { name: "Upload 12 files" }).click();
  };

  // 3. Six at once against a slow Google.
  await fake("slow/1500");
  await chooseFolder();
  await expect
    .poll(async () => ((await fake("state")) as FakeState).sessions.filter((s) => !s.done).length, {
      timeout: 30_000,
    })
    .toBe(6);

  // 4. A reload mid-way, then the same folder again: only the rest is sent. "Arrived" is MaxOff's
  // record of a file (the page's done report after Google's 200), not Google's 200 alone: a file
  // Google finished whose report the reload cut off is resumed and counts as sent again (CI
  // 48604146313 reloaded in that gap, so nothing was skipped).
  await expect
    .poll(
      async () =>
        (await serviceSelect(`upload_files?task_id=eq.${taskId}&state=eq.done&select=id`)).length,
      { timeout: 30_000 },
    )
    .toBeGreaterThanOrEqual(1);
  await fake("slow/0");
  page.once("dialog", (dialog) => void dialog.accept());
  await page.reload();
  await expect(page.locator('[data-slot="upload-welcome"]')).toContainText(
    /[1-9]\d* of 12 files arrived from this device/,
  );
  await chooseFolder();
  // The files that had arrived are skipped (Drive confirms them), and the screen says so.
  await expect(page.locator('[data-slot="upload-received"]')).toContainText(
    /^\d+ sent · \d+ already received earlier/,
    { timeout: 60_000 },
  );
  const sent = ((await fake("state")) as FakeState).sessions.filter((s) => s.done);
  expect(new Set(sent.map((s) => s.name)).size).toBe(12);
  expect(sent).toHaveLength(12);

  // 5. I'm done.
  await page.getByRole("button", { name: "I'm done" }).click();
  await expect(page.locator('[data-slot="upload-thanks"]')).toContainText("Thanks, Journey");

  // 6. The card's totals, then Removed in Drive on the sheet.
  await ownerPage.reload();
  await hydrated(ownerPage);
  await expect(card.locator('[data-slot="uploads-summary"]')).toContainText(
    "1 person · 12 of 12 files",
  );
  const row = card.locator('[data-uploader="Journey"]');
  await expect(row).toContainText("12 of 12 done");
  await expect(row).toContainText('Said "I\'m done"');
  const [gone] = await serviceSelect<{ drive_file_id: string }>(
    `upload_files?task_id=eq.${taskId}&name=eq.J000.jpg&select=drive_file_id`,
  );
  await fake(`remove/${encodeURIComponent(gone!.drive_file_id)}`);
  await row.click();
  const sheet = ownerPage.locator('[data-slot="uploader-sheet"]');
  await sheet.locator('[data-slot="uploader-removed-toggle"]').click();
  await expect(sheet.locator('[data-slot="uploader-file"]', { hasText: "J000.jpg" })).toContainText(
    "Removed in Drive",
  );
  await ownerPage.keyboard.press("Escape");
  await expect(sheet).toBeHidden();

  // 7. All files received stops the link.
  await card.locator('[data-slot="uploads-received"]').click();
  const confirm = ownerPage.getByRole("alertdialog");
  await confirm.getByRole("button", { name: /Files received|Received, mark Done/ }).click();
  await expect(card).toHaveAttribute("data-state", "stopped");
  await expect(card.locator('[data-slot="uploads-received"]')).toHaveCount(0);

  // 8. The old link no longer works; a new link does, and starts clean.
  const old = await browser.newContext();
  const oldPage = await old.newPage();
  await oldPage.goto(`${first.pathname}${first.hash}`);
  await expect(oldPage.locator('[data-slot="upload-bad"]')).toBeVisible();
  await old.close();
  // v5.0 layout: the stopped link's card is folded in the Hand-in panel; it opens in place.
  const fold = ownerPage.locator('details[data-slot="handin-uploads"]');
  await expect(fold.locator("summary")).toContainText("Link stopped");
  await fold.locator("summary").click();
  await card.getByRole("button", { name: "Make a new link" }).click();
  await ownerPage.getByRole("alertdialog").getByRole("button", { name: "Make a new link" }).click();
  await expect(card).toHaveAttribute("data-state", "active");
  await expect(card.locator('[data-slot="uploads-earlier"]')).toContainText("Journey");
  await expect(card.locator('[data-slot="uploads-uploaders"]')).toHaveCount(0);
  // Review 1, S13: the files already in still count, so All files received stays offered, and
  // the empty new link says where those files came from (owner's re-check).
  await expect(card.locator('[data-slot="uploads-received"]')).toBeVisible();
  await expect(card.locator('[data-slot="uploads-empty"]')).toContainText(
    /Nothing on this link yet · \d+ files? from the previous link/,
  );
  await expect(card.getByRole("button", { name: "Copy link" })).toBeVisible();
  await card.getByRole("button", { name: "Copy link" }).click();
  await expect(card.getByRole("button", { name: "Copied" })).toBeVisible();
  const second = new URL(await ownerPage.evaluate(() => navigator.clipboard.readText()));
  expect(second.hash).not.toBe(first.hash);
  const fresh = await browser.newContext();
  const freshPage = await fresh.newPage();
  await freshPage.goto(`${second.pathname}${second.hash}`);
  await expect(freshPage.getByLabel("Your name")).toBeVisible();
  await fresh.close();
  await ownerContext.close();
  rmSync(root, { recursive: true, force: true });
});

/** The task's link row id (service read). */
async function linkIdOf(taskId: string): Promise<string> {
  const [row] = await serviceSelect<{ id: string }>(
    `upload_links?task_id=eq.${taskId}&stopped_at=is.null&select=id`,
  );
  return row!.id;
}

test.describe("review 1 (10 Dec 2026)", () => {
  test("M1: a link stopped with files waiting blocks nothing; the new link opens from the same network", async ({
    browser,
    page,
    reloadGuard,
  }, info) => {
    test.setTimeout(120_000);
    const { taskId, link } = await linkFor(browser, info, "stop queued");
    await asUploader(page, link, "Queue");
    await fake("slow/3000");
    await page.locator('input[aria-label="Choose files"]').setInputFiles(
      Array.from({ length: 20 }, (_, i) => ({
        name: `q${i}.jpg`,
        mimeType: "image/jpeg",
        buffer: bytes(10_000, 120 + i),
      })),
    );
    await page.getByRole("button", { name: "Upload 20 files" }).click();
    await expect
      .poll(async () => ((await fake("state")) as FakeState).sessions.length, { timeout: 30_000 })
      .toBeGreaterThanOrEqual(1);
    await rpcAs(admin.email, admin.password, "upload_link_stop", {
      p_link_id: await linkIdOf(taskId),
    });
    await fake("slow/0");
    // The list shows its first rows; the files left after the stop may be below them.
    await expect(page.getByText("The studio has stopped this link")).toBeVisible({
      timeout: 60_000,
    });
    const rest = page.getByRole("button", { name: /^\+ \d+ more$/ });
    if (await rest.isVisible()) await rest.click();
    await expect(
      page.locator('[data-slot="upload-file"][data-state="Not sent"]').first(),
    ).toBeVisible({
      timeout: 60_000,
    });
    // Nothing counted against the network: no bad-link block.
    expect(await serviceSelect("upload_rate_hits?bucket=eq.bad_link&select=hits")).toHaveLength(0);
    // Another of the studio's links opens from the same network (no bad-link block on it).
    const fresh = await linkFor(browser, info, "stop queued new");
    // Pasted into the same tab, only the part after "#" changes: the page loads again on it.
    reloadGuard.allow(/\/upload(#.*)?$/);
    await page.goto(fresh.link);
    await expect(page.getByLabel("Your name")).toBeVisible();
  });

  test("M2: an empty file is skipped with a note and never holds back All received", async ({
    browser,
    page,
  }, info) => {
    const { link } = await linkFor(browser, info, "empty file");
    await asUploader(page, link, "Empty");
    await page.locator('input[aria-label="Choose files"]').setInputFiles([
      { name: "nothing.txt", mimeType: "text/plain", buffer: Buffer.alloc(0) },
      { name: "real.jpg", mimeType: "image/jpeg", buffer: bytes(10_000, 7) },
    ]);
    await expect(page.locator('[data-slot="upload-empty"]')).toContainText("1 empty file skipped");
    await page.getByRole("button", { name: "Upload 1 file" }).click();
    await expect(page.locator('[data-slot="upload-received"]')).toContainText("1 file received");
    await expect(page.getByRole("button", { name: "I'm done" })).toBeVisible();
  });

  test("M4: a done report that keeps failing is asked again past six tries, and the file arrives", async ({
    browser,
    page,
  }, info) => {
    test.setTimeout(240_000);
    const { link } = await linkFor(browser, info, "done retries");
    await asUploader(page, link, "Retry");
    let refused = 0;
    await page.route("**/api/upload/done", (route) => {
      if (refused < 7) {
        refused += 1;
        return route.abort("connectionreset");
      }
      return route.continue();
    });
    await page
      .locator('input[aria-label="Choose files"]')
      .setInputFiles([{ name: "late.jpg", mimeType: "image/jpeg", buffer: bytes(10_000, 9) }]);
    await page.getByRole("button", { name: "Upload 1 file" }).click();
    await expect(page.locator('[data-slot="upload-received"]')).toContainText("1 file received", {
      timeout: 220_000,
    });
    expect(refused).toBe(7);
  });

  test("S2: Not ‹name›? keeps this device's name until a new one registers; Back returns to it", async ({
    browser,
    page,
  }, info) => {
    const { link } = await linkFor(browser, info, "not name");
    await asUploader(page, link, "Sam");
    await page.getByRole("button", { name: "Not Sam? Use another name" }).click();
    await page.getByRole("button", { name: "Back, I'm Sam" }).click();
    await expect(page.locator('[data-slot="upload-name"]')).toHaveText("Sam");
    // A reload still knows Sam: the key was kept.
    await page.reload();
    await expect(page.locator('[data-slot="upload-name"]')).toHaveText("Sam");
    await page.getByRole("button", { name: "Not Sam? Use another name" }).click();
    await page.getByLabel("Your name").fill("Alex");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.locator('[data-slot="upload-name"]')).toHaveText("Alex");
  });

  test("S3: the Owner's Erase while the link works keeps the uploader's page knowing them", async ({
    browser,
    page,
  }, info) => {
    const { taskId, link } = await linkFor(browser, info, "erase open");
    await asUploader(page, link, "Rin");
    const [uploader] = await serviceSelect<{ id: string }>(
      `upload_uploaders?task_id=eq.${taskId}&select=id`,
    );
    await rpcAs(owner.email, owner.password, "upload_uploader_erase_network", {
      p_uploader_id: uploader!.id,
    });
    await page.reload();
    await expect(page.locator('[data-slot="upload-name"]')).toHaveText("Rin");
  });

  test("S4: I'm done after the link stopped thanks the uploader; nothing is lost", async ({
    browser,
    page,
  }, info) => {
    const { taskId, link } = await linkFor(browser, info, "done stopped");
    await asUploader(page, link, "Kai");
    await page
      .locator('input[aria-label="Choose files"]')
      .setInputFiles([{ name: "k.jpg", mimeType: "image/jpeg", buffer: bytes(10_000, 11) }]);
    await page.getByRole("button", { name: "Upload 1 file" }).click();
    await expect(page.locator('[data-slot="upload-received"]')).toBeVisible();
    await rpcAs(admin.email, admin.password, "upload_link_stop", {
      p_link_id: await linkIdOf(taskId),
    });
    await page.getByRole("button", { name: "I'm done" }).click();
    await expect(page.locator('[data-slot="upload-thanks"]')).toContainText("Thanks, Kai");
  });
});

test.describe("review 3 (10 Dec 2026): Google misbehaving, the strict fake", () => {
  test("a burst of 503s: the file waits, asks where it stands, and finishes with no byte twice", async ({
    browser,
    page,
  }, info) => {
    test.setTimeout(120_000);
    const { taskId, link } = await linkFor(browser, info, "5xx burst");
    await asUploader(page, link, "Burst");
    await fake("fail/4");
    const size = 17 * MiB + 77;
    await page
      .locator('input[aria-label="Choose files"]')
      .setInputFiles([{ name: "burst.mov", mimeType: "video/quicktime", buffer: bytes(size, 31) }]);
    await page.getByRole("button", { name: "Upload 1 file" }).click();
    await expect(page.locator('[data-slot="upload-received"]')).toContainText("1 file received", {
      timeout: 90_000,
    });
    const state = (await fake("state")) as FakeState;
    expect(state.violations).toEqual([]);
    expect(state.sessions).toEqual([
      expect.objectContaining({ name: "burst.mov", received: size, twice: 0, done: true }),
    ]);
    const [row] = await serviceSelect<{ state: string; md5_page: string; md5_drive: string }>(
      `upload_files?task_id=eq.${taskId}&select=state,md5_page,md5_drive`,
    );
    expect(row!.state).toBe("done");
    expect(row!.md5_page).toBe(row!.md5_drive);
  });

  test("Google loses the session mid-file (B6): a new one is opened, the file starts again and arrives whole", async ({
    browser,
    page,
  }, info) => {
    test.setTimeout(120_000);
    const { taskId, link } = await linkFor(browser, info, "session gone");
    await asUploader(page, link, "Gone");
    const size = 20 * MiB + 5;
    // A slow line, so the file is still mid-upload when Google forgets it.
    await fake(`rate/${4 * MiB}`);
    await page
      .locator('input[aria-label="Choose files"]')
      .setInputFiles([{ name: "lost.mov", mimeType: "video/quicktime", buffer: bytes(size, 41) }]);
    await page.getByRole("button", { name: "Upload 1 file" }).click();
    await expect
      .poll(
        async () =>
          ((await fake("state")) as FakeState).sessions.find((s) => s.name === "lost.mov")
            ?.received ?? 0,
        { timeout: 30_000 },
      )
      .toBeGreaterThan(0);
    await fake("forget-session/lost.mov");
    await fake("rate/0");
    await expect(page.locator('[data-slot="upload-received"]')).toContainText("1 file received", {
      timeout: 90_000,
    });
    const state = (await fake("state")) as FakeState;
    expect(state.violations).toEqual([]);
    // The forgotten session is gone; the new one holds the whole file.
    expect(state.sessions).toEqual([
      expect.objectContaining({ name: "lost.mov", received: size, done: true }),
    ]);
    const rows = await serviceSelect<{ state: string; md5_page: string; md5_drive: string }>(
      `upload_files?task_id=eq.${taskId}&select=state,md5_page,md5_drive`,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.state).toBe("done");
    expect(rows[0]!.md5_page).toBe(rows[0]!.md5_drive);
  });

  test("the same file chosen twice is sent once (B3)", async ({ browser, page }, info) => {
    const { taskId, link } = await linkFor(browser, info, "same twice");
    await asUploader(page, link, "Twice");
    const same = { name: "twice.jpg", mimeType: "image/jpeg", buffer: bytes(20_000, 51) };
    const input = page.locator('input[aria-label="Choose files"]');
    await input.setInputFiles([same]);
    await expect(page.getByRole("button", { name: "Upload 1 file" })).toBeVisible();
    // Chosen again before sending: still one file.
    await input.setInputFiles([same]);
    await page.getByRole("button", { name: "Upload 1 file" }).click();
    await expect(page.locator('[data-slot="upload-received"]')).toContainText("1 file received");
    const rows = await serviceSelect<{ state: string }>(
      `upload_files?task_id=eq.${taskId}&select=state`,
    );
    expect(rows).toEqual([{ state: "done" }]);
    const state = (await fake("state")) as FakeState;
    expect(state.sessions).toHaveLength(1);
    expect(state.violations).toEqual([]);
  });
});

test.describe("review 3, R3: a folder binned or deleted in Drive is made again", () => {
  /** A folder named `name` holding `file` (so the page sends `name/file`), on disk. */
  function folderWith(name: string, file: string, seed: number): string {
    const root = mkdtempSync(join(tmpdir(), "maxoff-r3-"));
    mkdirSync(join(root, name));
    writeFileSync(join(root, name, file), bytes(12_000, seed));
    return join(root, name);
  }

  async function firstFile(page: Page): Promise<{ uploaderFolder: string; taskFolder: string }> {
    await page
      .locator('input[aria-label="Choose files"]')
      .setInputFiles([{ name: "first.jpg", mimeType: "image/jpeg", buffer: bytes(12_000, 61) }]);
    await page.getByRole("button", { name: "Upload 1 file" }).click();
    await expect(page.locator('[data-slot="upload-received"]')).toBeVisible();
    const state = (await fake("state")) as FakeState;
    const first = state.files.find((f) => f.name === "first.jpg")!;
    const uploaderFolder = first.parents![0]!;
    const taskFolder = state.files.find((f) => f.id === uploaderFolder)!.parents![0]!;
    await page.getByRole("button", { name: "Send more files" }).click();
    return { uploaderFolder, taskFolder };
  }

  /** The folder names above a Drive file, nearest first. */
  function above(state: FakeState, id: string): string[] {
    const names: string[] = [];
    let at = state.files.find((f) => f.id === id)?.parents?.[0];
    while (at) {
      const folder = state.files.find((f) => f.id === at);
      if (!folder) break;
      names.push(folder.name);
      at = folder.parents?.[0];
    }
    return names;
  }

  test("a binned task folder: the next file lands in a fresh task folder, shared with its link", async ({
    browser,
    page,
  }, info) => {
    test.setTimeout(90_000);
    const { link } = await linkFor(browser, info, "binned task");
    await asUploader(page, link, "Bin");
    const { taskFolder } = await firstFile(page);
    await fake(`trash/${taskFolder}`);
    await page
      .locator('input[aria-label="Choose a folder"]')
      .setInputFiles(folderWith("Day 2", "second.jpg", 62));
    await page.getByRole("button", { name: "Upload 1 file" }).click();
    await expect(page.locator('[data-slot="upload-received"]')).toBeVisible({ timeout: 60_000 });
    const state = (await fake("state")) as FakeState;
    expect(state.violations).toEqual([]);
    const second = state.files.find((f) => f.name === "second.jpg")!;
    // Day 2 → Bin → the task folder made again, never the binned one.
    const parentOf = (id: string) =>
      state.files.find((f) => f.id === state.files.find((g) => g.id === id)!.parents![0])!;
    const fresh = parentOf(parentOf(parentOf(second.id).id).id);
    expect(above(state, second.id).slice(0, 2)).toEqual(["Day 2", "Bin"]);
    expect(fresh.id).not.toBe(taskFolder);
    expect(fresh.trashed).toBe(false);
    expect(fresh.shared).toEqual([{ type: "anyone", role: "reader", discoverable: false }]);
    // Named "DD - task" under the month "YYYY-MM", the IST day it was first made (owner, 10 Dec
    // 2026); remade, it keeps the name it had.
    const ist = todayIST();
    expect(fresh.name).toMatch(new RegExp(`^${ist.slice(8, 10)} - .*binned task`));
    expect(above(state, second.id)[3]).toBe(ist.slice(0, 7));
    expect(fresh.name).toBe(state.files.find((f) => f.id === taskFolder)!.name);
  });

  test("a deleted uploader folder is made again and the next file lands in it", async ({
    browser,
    page,
  }, info) => {
    test.setTimeout(90_000);
    const { link } = await linkFor(browser, info, "deleted folder");
    await asUploader(page, link, "Gone");
    const { uploaderFolder, taskFolder } = await firstFile(page);
    await fake(`remove/${uploaderFolder}`);
    await page
      .locator('input[aria-label="Choose a folder"]')
      .setInputFiles(folderWith("Day 3", "third.jpg", 63));
    await page.getByRole("button", { name: "Upload 1 file" }).click();
    await expect(page.locator('[data-slot="upload-received"]')).toBeVisible({ timeout: 60_000 });
    const state = (await fake("state")) as FakeState;
    expect(state.violations).toEqual([]);
    const third = state.files.find((f) => f.name === "third.jpg")!;
    const day3 = state.files.find((f) => f.id === third.parents![0])!;
    const gone = state.files.find((f) => f.id === day3.parents![0])!;
    // The uploader's folder made again, in the same task folder.
    expect(gone.id).not.toBe(uploaderFolder);
    expect(gone.name).toBe("Gone");
    expect(gone.parents![0]).toBe(taskFolder);
  });
});

test.describe("already sent only while Drive has the copy (owner's re-check walk, data loss)", () => {
  /** A folder "Me" with three photos, on disk. */
  function meFolder(): string {
    const root = mkdtempSync(join(tmpdir(), "maxoff-me-"));
    mkdirSync(join(root, "Me"));
    for (const n of [1, 2, 3])
      writeFileSync(join(root, "Me", `photo-${n}.jpg`), bytes(15_000, 80 + n));
    return join(root, "Me");
  }

  async function sendMe(page: Page, folder: string): Promise<void> {
    await page.locator('input[aria-label="Choose a folder"]').setInputFiles(folder);
    await page.getByRole("button", { name: "Upload 3 files" }).click();
  }

  test("a folder binned in Drive and chosen again: every file is sent again", async ({
    browser,
    page,
  }, info) => {
    test.setTimeout(90_000);
    const { taskId, link } = await linkFor(browser, info, "binned me");
    await asUploader(page, link, "Binned");
    const folder = meFolder();
    await sendMe(page, folder);
    await expect(page.locator('[data-slot="upload-received"]')).toContainText(
      "All 3 files received",
    );
    // The owner bins the folder the files went into, in Drive.
    const first = (await fake("state")) as FakeState;
    const photo = first.files.find((f) => f.name === "photo-1.jpg")!;
    await fake(`trash/${photo.parents![0]}`);
    await page.getByRole("button", { name: "Send more files" }).click();
    await sendMe(page, folder);
    // Nothing is skipped: Drive no longer has them; all three go again, into a fresh folder.
    await expect(page.locator('[data-slot="upload-received"]')).toContainText(
      "All 3 files received",
      { timeout: 60_000 },
    );
    const state = (await fake("state")) as FakeState;
    expect(state.violations).toEqual([]);
    // Three new copies, in a folder made again (the binned one keeps the old copies, in the bin).
    const binned = photo.parents![0];
    expect(
      state.files.filter((f) => f.name.startsWith("photo-") && f.parents?.[0] !== binned),
    ).toHaveLength(3);
    const rows = await serviceSelect<{ state: string }>(
      `upload_files?task_id=eq.${taskId}&select=state`,
    );
    // Three recorded Removed in Drive (history kept), three received again.
    expect(rows.filter((r) => r.state === "missing_in_drive")).toHaveLength(3);
    expect(rows.filter((r) => r.state === "done")).toHaveLength(3);
  });

  test("v4.5.1: a binned folder reads Removed in Drive for every file at once, and the card leaves them out", async ({
    browser,
    page,
    reloadGuard,
  }, info) => {
    test.setTimeout(120_000);
    const { taskId, link } = await linkFor(browser, info, "binned sheet");
    await asUploader(page, link, "Sheet");
    const folder = meFolder();
    await sendMe(page, folder);
    await expect(page.locator('[data-slot="upload-received"]')).toContainText(
      "All 3 files received",
    );
    // Two of the three were checked five minutes ago (an earlier look at the sheet): within the
    // 10-minute wait, so without v4.5.1 F1 they stayed "Done" beside the third's Removed.
    const files = await serviceSelect<{ id: string; name: string }>(
      `upload_files?task_id=eq.${taskId}&select=id,name&order=name`,
    );
    const fiveAgo = new Date(systemClock().getTime() - 5 * 60_000).toISOString();
    for (const file of files.slice(0, 2)) {
      await serviceUpdate(`upload_files?id=eq.${file.id}`, { drive_checked_at: fiveAgo });
    }
    const photo = ((await fake("state")) as FakeState).files.find((f) => f.name === "photo-1.jpg")!;
    await fake(`trash/${photo.parents![0]}`);

    const context = await browser.newContext({
      storageState: storageStateFor("admin"),
      permissions: ["clipboard-read", "clipboard-write"],
    });
    const adminPage = await context.newPage();
    await adminPage.goto(`/tasks/${taskId}`);
    await hydrated(adminPage);
    const card = adminPage.locator('[data-slot="uploads-card"][data-live]');
    await card.locator('[data-uploader="Sheet"]').click();
    const sheet = adminPage.locator('[data-slot="uploader-sheet"]');
    for (const name of ["photo-1.jpg", "photo-2.jpg", "photo-3.jpg"]) {
      await expect(sheet.locator('[data-slot="uploader-file"]', { hasText: name })).toContainText(
        "Removed in Drive",
      );
    }
    await expect(sheet.locator('[data-slot="uploader-file"]', { hasText: "Done" })).toHaveCount(0);
    await adminPage.keyboard.press("Escape");
    await expect(sheet).toBeHidden();

    // Sent again: the card counts the three received, not six, and names the removed ones apart.
    await page.getByRole("button", { name: "Send more files" }).click();
    await sendMe(page, folder);
    await expect(page.locator('[data-slot="upload-received"]')).toContainText(
      "All 3 files received",
      { timeout: 60_000 },
    );
    await adminPage.reload();
    await hydrated(adminPage);
    await expect(card.locator('[data-slot="uploads-summary"]')).toContainText(
      /^1 person · 3 of 3 files · [\d.]+ KB · 3 removed in Drive$/,
    );
    await expect(card.locator('[data-uploader="Sheet"]')).toContainText(
      "3 of 3 done · 3 removed in Drive",
    );

    // G3: the sheet lists the three received first; the removed three wait behind one button,
    // a view control with no history entry.
    await card.locator('[data-uploader="Sheet"]').click();
    await expect(sheet.locator('[data-slot="uploader-file"][data-state="done"]')).toHaveCount(3);
    await expect(
      sheet.locator('[data-slot="uploader-file"][data-state="missing_in_drive"]'),
    ).toHaveCount(0);
    const toggle = sheet.locator('[data-slot="uploader-removed-toggle"]');
    await expect(toggle).toHaveText("Show the 3 removed in Drive");
    const depth = await adminPage.evaluate(() => history.length);
    await toggle.click();
    await expect(
      sheet.locator('[data-slot="uploader-file"][data-state="missing_in_drive"]'),
    ).toHaveCount(3);
    await expect(toggle).toHaveText("Hide the 3 removed in Drive");
    expect(await adminPage.evaluate(() => history.length)).toBe(depth);
    await adminPage.keyboard.press("Escape");
    await expect(sheet).toBeHidden();

    // F7, F8: the same person sends one more file on a new link. The confirm and the closed card
    // count every link, one person, and leave the removed files out.
    await card.getByRole("button", { name: "Upload link actions" }).click();
    await adminPage.getByRole("menuitem", { name: "Make a new link" }).click();
    await adminPage
      .getByRole("alertdialog")
      .getByRole("button", { name: "Make a new link" })
      .click();
    await expect(card).toHaveAttribute("data-state", "active");
    await card.getByRole("button", { name: "Copy link" }).click();
    await expect(card.getByRole("button", { name: "Copied" })).toBeVisible();
    const next = new URL(await adminPage.evaluate(() => navigator.clipboard.readText()));
    // The new link pasted into the same tab: only the part after "#" changes, the page loads again.
    reloadGuard.allow(/\/upload(#.*)?$/);
    await page.goto(`${next.pathname}${next.hash}`);
    await page.getByLabel("Your name").fill("SHEET");
    await page.getByRole("button", { name: "Continue" }).click();
    await page
      .locator('input[aria-label="Choose files"]')
      .setInputFiles([{ name: "extra.jpg", mimeType: "image/jpeg", buffer: bytes(15_000, 99) }]);
    await page.getByRole("button", { name: "Upload 1 file" }).click();
    await expect(page.locator('[data-slot="upload-received"]')).toContainText("1 file received", {
      timeout: 60_000,
    });
    await adminPage.reload();
    await hydrated(adminPage);
    await card.locator('[data-slot="uploads-received"]').click();
    const confirm = adminPage.getByRole("alertdialog");
    // One person, named as typed on either link (the newest row comes first).
    await expect(confirm).toContainText(/4 files · [\d.]+ KB from sheet · 3 removed in Drive/i);
    await confirm.getByRole("button", { name: /Files received|Received, mark Done/ }).click();
    await expect(card).toHaveAttribute("data-state", "stopped");
    await expect(card).toContainText(/4 files · [\d.]+ KB from 1 person · 3 removed in Drive/);
    await context.close();
  });

  test("a file deleted in Drive is sent again; the others are already received", async ({
    browser,
    page,
  }, info) => {
    test.setTimeout(90_000);
    const { link } = await linkFor(browser, info, "deleted one");
    await asUploader(page, link, "Deleted");
    const folder = meFolder();
    await sendMe(page, folder);
    await expect(page.locator('[data-slot="upload-received"]')).toContainText(
      "All 3 files received",
    );
    const first = (await fake("state")) as FakeState;
    await fake(`remove/${first.files.find((f) => f.name === "photo-2.jpg")!.id}`);
    await page.getByRole("button", { name: "Send more files" }).click();
    await sendMe(page, folder);
    await expect(page.locator('[data-slot="upload-received"]')).toContainText(
      "1 sent · 2 already received earlier",
      { timeout: 60_000 },
    );
    const state = (await fake("state")) as FakeState;
    expect(state.violations).toEqual([]);
    expect(state.sessions.filter((s) => s.name === "photo-2.jpg" && s.done)).toHaveLength(2);
  });
});
