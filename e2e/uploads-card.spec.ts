import { randomBytes } from "node:crypto";

import type { Browser, Locator, Page, Route, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";

import { encryptToken } from "../src/core/drive/token-crypto";
import { addISTDays, istInstant, systemClock, todayIST } from "../src/core/time";

import { E2E_DRIVE_TOKEN_KEY } from "./fake-google-config";
import {
  animationsSettled,
  expectBackStack,
  expectNoHorizontalScroll,
  hydrated,
  memberIdOf,
  removeTasksTitled,
  rpcAs,
  runInstalled,
  type SessionRole,
  serviceDelete,
  serviceInsert,
  serviceSelect,
  serviceUpdate,
  storageStateFor,
  taskTypeId,
  uploadLinkBy,
  uploadsReady,
  USERS,
} from "./helpers";

/**
 * The upload link on a task's one Uploads place (v4.5, WORKFLOWS §5B; one place since v5.5, approved by
 * the owner on 22 Dec 2026): the question "Where are the files now?", making and copying the link, who
 * is sending and how far they are, its end, and what each role sees of it. Adding files oneself is
 * `handin.spec.ts`. It needs the studio's Drive connection, one row per organisation, so this file runs
 * in the serial organisation-wide chain (`WORKING_HOURS_SPECS`, playwright.config.ts). Nothing reaches
 * Google: nothing answers at its address here (making a link readies a folder there, and gives up
 * quietly), the seeded files were "checked in Drive" a moment ago (so the sheet's Drive check claims
 * none of them), and the link's key is the run's throwaway one.
 */
test.describe.configure({ mode: "serial" });

const owner = USERS.owner;
const admin = USERS.admin;
const staff = USERS.staff;
const ACCOUNT = "e2e-account";
const LINK = /\/upload#[A-Za-z0-9_-]{43}$/;

const titleOf = (info: TestInfo, what: string) => `UL ${what} (${info.project.name})`;

async function orgId(): Promise<string> {
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  return org!.id;
}

async function connectDrive(): Promise<void> {
  await serviceDelete("drive_account?org_id=not.is.null");
  await serviceInsert("drive_account", {
    org_id: await orgId(),
    google_email: "studio-drive-test@example.com",
    google_sub: ACCOUNT,
    // One the server can open: with any other, the first call to Google would say "reconnect".
    refresh_token_encrypted: await encryptToken("fake-refresh", E2E_DRIVE_TOKEN_KEY),
    state: "connected",
    connected_by: await memberIdOf(owner.email),
    connected_at: systemClock().toISOString(),
  });
}

/** The Admin makes a task for the seeded Crew member: the Admin is its creator (Q1) and checks it first. */
async function adminTask(title: string): Promise<string> {
  const staffId = await memberIdOf(staff.email);
  return rpcAs<string>(admin.email, admin.password, "task_create", {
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
}

/** The Owner's own task: they do it, so they have every way to add. */
async function ownersTask(title: string): Promise<string> {
  const ownerId = await memberIdOf(owner.email);
  return rpcAs<string>(owner.email, owner.password, "task_create", {
    title,
    description: null,
    task_type_id: await taskTypeId("Normal"),
    client_id: null,
    priority: "medium",
    due_at: istInstant(addISTDays(todayIST(), 3), "18:00"),
    assignee_ids: [ownerId],
    primary_owner_id: ownerId,
    approving_admin_id: null,
    stages: ["Shoot"],
  });
}

/**
 * A link made behind the page: it works for the card (the server's seal is what says so). Its address
 * belongs to no key, so the tests that copy one make it on the page.
 */
async function sealed(linkId: string): Promise<string> {
  await serviceUpdate(`upload_links?id=eq.${linkId}`, {
    token_hash: `\\x${randomBytes(32).toString("hex")}`,
  });
  return linkId;
}

const linkOn = async (taskId: string, by: { email: string; password: string } = admin) =>
  sealed(await rpcAs<string>(by.email, by.password, "upload_link_create", { p_task_id: taskId }));

const minutesAgo = (minutes: number) =>
  new Date(systemClock().getTime() - minutes * 60_000).toISOString();

const uploaderRow = async (taskId: string, linkId: string, row: Record<string, unknown>) =>
  serviceInsert<{ id: string }>("upload_uploaders", {
    org_id: await orgId(),
    link_id: linkId,
    task_id: taskId,
    ...row,
  }).then((one) => one.id);

const fileRow = async (
  taskId: string,
  linkId: string,
  uploader: string,
  row: Record<string, unknown>,
) =>
  serviceInsert("upload_files", {
    org_id: await orgId(),
    link_id: linkId,
    task_id: taskId,
    uploader_id: uploader,
    account_sub: ACCOUNT,
    drive_checked_at: systemClock().toISOString(),
    ...row,
  });

const inDrive = (uploader: string, name: string, size: number) => ({
  name,
  size_bytes: size,
  state: "done",
  drive_file_id: `drive-${uploader}-${name}`,
  done_at: minutesAgo(35),
  check_kind: "md5",
  // The server puts a file that arrives into the version open then.
  version: 1,
});

/**
 * Three senders: Sam (on the task, uploading), Alex (one file stalled for 18 minutes, one received file
 * since removed in Drive, a risky double name) and Jordan (said "I'm done").
 */
async function seedSenders(taskId: string, linkId: string): Promise<void> {
  const [sam, alex, jordan] = await Promise.all([
    uploaderRow(taskId, linkId, {
      name: "Sam",
      name_key: "sam",
      folder_name: "Sam",
      on_task: true,
      matched_member_id: await memberIdOf(staff.email),
    }),
    uploaderRow(taskId, linkId, {
      name: "Alex",
      name_key: "alex",
      folder_name: "Alex",
      device_label: "phone · Android",
      first_file_at: minutesAgo(40),
      last_activity_at: minutesAgo(18),
    }),
    uploaderRow(taskId, linkId, {
      name: "Jordan",
      name_key: "jordan",
      folder_name: "Jordan",
      said_done_at: minutesAgo(30),
      last_activity_at: minutesAgo(30),
    }),
  ]);
  const coming = (name: string, size: number, movedAgo: number, arrived: number) => ({
    name,
    size_bytes: size,
    state: "uploading",
    session_uri_encrypted: "v1.placeholder.placeholder",
    session_opened_at: minutesAgo(movedAgo + 1),
    last_moved_at: minutesAgo(movedAgo),
    bytes_at_google: arrived,
  });
  const files: [string, Record<string, unknown>][] = [
    [sam, inDrive(sam, "IMG_0419.MOV", 720_000_000)],
    [sam, coming("IMG_0420.MOV", 980_000_000, 0, 410_000_000)],
    [alex, inDrive(alex, "VID_2026_1118_01.mp4", 2_100_000_000)],
    [
      alex,
      {
        name: "VID_2026_1118_02.mp4",
        size_bytes: 1_800_000_000,
        state: "missing_in_drive",
        drive_file_id: `drive-${alex}-removed`,
        done_at: minutesAgo(36),
        check_kind: "md5",
        version: 1,
        missing_seen_at: minutesAgo(20),
      },
    ],
    [alex, coming("VID_2026_1118_05.mp4", 1_400_000_000, 18, 500_000_000)],
    [
      alex,
      {
        name: "VID_2026_1118_06.mp4",
        size_bytes: 900_000_000,
        state: "failed",
        failed_reason: "gave_up",
        bytes_reported: 40_000_000,
      },
    ],
    [alex, inDrive(alex, "clip_final.mp4.exe", 312_000)],
    [jordan, inDrive(jordan, "A001_C001.MP4", 3_200_000_000)],
  ];
  for (const [uploader, row] of files) await fileRow(taskId, linkId, uploader, row);
}

/** Two senders with nothing left to come, both said so. */
async function seedFinishedSenders(taskId: string, linkId: string): Promise<void> {
  for (const [name, file] of [
    ["Jordan", "A001_C001.MP4"],
    ["Kim", "drone.mov"],
  ] as const) {
    const id = await uploaderRow(taskId, linkId, {
      name,
      name_key: name.toLowerCase(),
      folder_name: name,
      said_done_at: minutesAgo(30),
      last_activity_at: minutesAgo(30),
    });
    await fileRow(taskId, linkId, id, inDrive(id, file, 1_600_000_000));
  }
}

const place = (page: Page) => page.locator('[data-slot="uploads-place"]');
const linkRow = (page: Page) => place(page).locator('[data-slot="uploads-link-row"]');
const sender = (page: Page, name: string) =>
  place(page).locator('[data-slot="uploads-sender"]', { hasText: name });
const wordOf = (page: Page, name: string) => sender(page, name).locator('[data-slot="row-state"]');
/** The question "Where are the files now?", and the link's own step in it. */
const asked = (page: Page) => page.locator('[data-slot="uploads-choice"]');
const linkStep = (page: Page) => asked(page).locator('[data-slot="uploads-link-ready"]');
/** The panel behind the card's rows, a sender in it, and a sender's own files. */
const panel = (page: Page) => page.locator('[data-slot="uploads-details"]');
const senderIn = (page: Page, name: string) =>
  panel(page).locator('[data-slot="uploads-sender-details"]', { hasText: name });
const sheet = (page: Page) => page.locator('[data-slot="uploader-sheet"]');
const stopQuestion = (page: Page) =>
  page.getByRole("alertdialog", { name: "Stop the upload link?" });
const toastSaying = (page: Page, text: string | RegExp) =>
  page.locator("[data-sonner-toast]", { hasText: text }).first();

async function openTask(page: Page, taskId: string): Promise<void> {
  await page.goto(`/tasks/${taskId}`);
  await uploadsReady(page);
}

/** The panel, from a sender's row. */
async function openPanel(page: Page, name = "Sam"): Promise<void> {
  await sender(page, name).getByRole("button").click();
  await expect(panel(page)).toBeVisible();
  await animationsSettled(page);
}

/** No two pieces of a row's text lie over each other (large text on a phone once put them there). */
async function expectRowsApart(rows: Locator): Promise<void> {
  const over = await rows.evaluateAll((items) => {
    type Piece = { text: string; left: number; right: number; top: number; bottom: number };
    const found: string[] = [];
    for (const row of items) {
      const pieces: Piece[] = [];
      const walk = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        const node = walk.currentNode;
        const parent = node.parentElement;
        const text = node.textContent?.trim() ?? "";
        const clip = parent?.getBoundingClientRect();
        // What only a screen reader meets has a box of one pixel.
        if (!parent || !clip || text === "" || clip.width <= 1 || !parent.checkVisibility())
          continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        // One piece a line: a text cut with "…" has two boxes on it, the whole and what shows of it.
        const lines = new Map([...range.getClientRects()].map((rect) => [rect.top, rect]));
        for (const rect of lines.values()) {
          pieces.push({
            text,
            left: Math.max(rect.left, clip.left),
            right: Math.min(rect.right, clip.right),
            top: rect.top,
            bottom: rect.bottom,
          });
        }
      }
      pieces.forEach((a, index) => {
        for (const b of pieces.slice(index + 1)) {
          const across = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const down = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (across > 2 && down > 6) found.push(`"${a.text}" and "${b.text}"`);
        }
      });
    }
    return found;
  });
  expect(over, "pieces of a row that lie over each other").toEqual([]);
}

const linksOf = (taskId: string) =>
  serviceSelect<{ id: string; stop_reason: string | null }>(
    `upload_links?task_id=eq.${taskId}&select=id,stop_reason&order=created_at.asc`,
  );
const toldReceived = async (taskId: string) =>
  serviceSelect<{ id: string }>(
    `notifications?kind=eq.upload_files_received&recipient_id=eq.${await memberIdOf(staff.email)}&entity_id=eq.${taskId}&select=id`,
  );

/** A file the Crew added on the task, in Drive, for that version. */
async function crewFile(taskId: string, version: number, name: string): Promise<void> {
  const folder = `v${version}-${taskId.slice(0, 8)}`;
  await serviceInsert("handin_files", {
    org_id: await orgId(),
    task_id: taskId,
    version,
    added_by: await memberIdOf(staff.email),
    name,
    relative_path: "",
    size_bytes: 9_000_000,
    state: "done",
    account_sub: ACCOUNT,
    drive_parent_id: folder,
    drive_file_id: `${folder}-${name}`,
    drive_name: `v${version} - ${name}`,
    drive_checked_at: systemClock().toISOString(),
    done_at: systemClock().toISOString(),
    check_kind: "md5",
  });
}

/** Sixty lines in the task's history, as sixty photos leave there: ten more than the page reads. */
async function manyInHistory(taskId: string): Promise<void> {
  const line = {
    org_id: await orgId(),
    actor_id: await memberIdOf(staff.email),
    entity: "tasks",
    entity_id: taskId,
    action: "handin_file_added",
  };
  for (let n = 0; n < 60; n += 1) await serviceInsert("activity_log", line);
}

/** The app's code waits until the answer is called: the page is what the server drew. */
async function holdCode(page: Page): Promise<() => Promise<void>> {
  const held: Route[] = [];
  let flow = false;
  await page.route(/\/_next\/static\/chunks\/.+\.js/, (route) => {
    if (flow) return route.fallback();
    held.push(route);
  });
  return async () => {
    flow = true;
    for (const route of held.splice(0)) await route.fallback();
  };
}

async function as(browser: Browser, role: SessionRole): Promise<Page> {
  const context = await browser.newContext({ storageState: storageStateFor(role) });
  return context.newPage();
}

test.beforeEach(async () => {
  await connectDrive();
});

// One of these is the shared Owner's own: left there, it puts a number on their Tasks tab for whatever runs next.
test.afterAll(async ({}, info) => {
  await removeTasksTitled(`UL *(${info.project.name})`);
});

test.describe("the task's Admin", () => {
  test.use({ storageState: storageStateFor("admin") });

  test("where are the files now: two ways; the link is made by the tap, copied, then copied again from its row", async ({
    page,
    context,
  }, info) => {
    const title = titleOf(info, "get");
    await removeTasksTitled(title);
    const taskId = await adminTask(title);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await openTask(page, taskId);

    await expect(place(page)).toHaveText("Upload files, or send someone a link.Uploads");
    const button = place(page).getByRole("button", { name: "Uploads" });
    // Never the page's solid action (ADR-0015).
    await expect(button).toHaveAttribute("data-variant", "secondary");
    await expectNoHorizontalScroll(page);
    await button.click();
    await expect(asked(page)).toContainText("Where are the files now?");
    await expect(asked(page).locator('[data-slot="uploads-way"]')).toHaveCount(2);
    // What an Admin adds is handed in, not given to the Crew (Q6): said where it is chosen.
    await expect(asked(page)).toContainText("The Crew can't open them.");
    await asked(page).getByRole("button", { name: "Create an upload link" }).click();
    await expect(linkStep(page)).toHaveAttribute("data-ready", "");
    await expect(linkStep(page)).toContainText("Ready to send");
    await expect(linkStep(page)).toContainText(
      "Anyone with it can send files. No login. Works until the task is done or cancelled, or you stop it.",
    );
    await expect(linkStep(page).locator('[data-slot="uploads-address"]')).toHaveCount(0);
    await linkStep(page).getByRole("button", { name: "Copy link" }).click();
    await expect(toastSaying(page, "Link copied")).toBeVisible();
    await expect(asked(page)).toBeHidden();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(link).toMatch(LINK);

    // sonner's styles come from its stylesheet, not injected from JS (v4.5, patches/sonner):
    // the toast still looks the same, in light and in dark.
    const light = await page
      .locator("[data-sonner-toast]")
      .first()
      .evaluate((toast) => {
        const own = getComputedStyle(toast);
        const list = toast.closest("[data-sonner-toaster]")!;
        // The ✕ sits inside the toast, a 44 px target, never over the text (walk, 10 Dec 2026).
        const close = toast.querySelector("[data-close-button]")?.getBoundingClientRect();
        const box = toast.getBoundingClientRect();
        return {
          position: getComputedStyle(list).position,
          padding: own.paddingTop,
          background: own.backgroundColor,
          theme: list.getAttribute("data-sonner-theme"),
          closeInside:
            close !== undefined &&
            close.top >= box.top &&
            close.bottom <= box.bottom &&
            close.right <= box.right &&
            close.width >= 44,
        };
      });
    expect(light).toMatchObject({
      position: "fixed",
      padding: "16px",
      theme: "light",
      closeInside: true,
    });
    expect(light.background).not.toBe("rgba(0, 0, 0, 0)");
    expect(
      await page.evaluate(() =>
        [...document.querySelectorAll("style")].some((s) =>
          s.textContent?.includes("[data-sonner-toaster]"),
        ),
      ),
      "no stylesheet injected from JS",
    ).toBe(false);

    // Until somebody sends, the link is a quiet row of its own with Copy link; never its address.
    await expect(linkRow(page)).toContainText("No files yet");
    await expect(place(page)).not.toContainText("/upload#");
    await expectNoHorizontalScroll(page);
    await page.emulateMedia({ colorScheme: "dark" });
    await linkRow(page).locator('[data-slot="uploads-copy-row"]').click();
    await expect(linkRow(page).locator('[data-slot="uploads-copy-row"]')).toHaveText("Copied");
    const dark = await page
      .locator('[data-sonner-toaster][data-sonner-theme="dark"] [data-sonner-toast]')
      .first()
      .evaluate((toast) => ({
        padding: getComputedStyle(toast).paddingTop,
        background: getComputedStyle(toast).backgroundColor,
      }));
    expect(dark.padding).toBe("16px");
    expect(dark.background).not.toBe(light.background);
    await page.emulateMedia({ colorScheme: "light" });

    // A task has one link at a time: asked again, the tap copies it and the question is over.
    await place(page).getByRole("button", { name: "Add more" }).click();
    await expect(asked(page)).toContainText("This task already has its link.");
    await asked(page).getByRole("button", { name: "Copy the upload link" }).click();
    await expect(asked(page)).toBeHidden();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);

    // Every copy leaves a history row (who copied it, to trace a leak); the link itself never does.
    const [row] = await linksOf(taskId);
    const readHistory = () =>
      serviceSelect<{ action: string }>(
        `activity_log?entity=eq.upload_links&entity_id=eq.${row!.id}&select=action,diff,meta&order=at.asc`,
      );
    await expect
      .poll(async () => (await readHistory()).map((entry) => entry.action))
      .toEqual(["created", "copied", "copied", "copied"]);
    expect(JSON.stringify(await readHistory())).not.toContain(link.split("#")[1]!);
  });

  test("the browser refuses to copy: the whole address is there to copy by hand", async ({
    page,
  }, info) => {
    const title = titleOf(info, "by hand");
    await removeTasksTitled(title);
    const taskId = await adminTask(title);
    await page.addInitScript(() => {
      const refuse = () => Promise.reject(new DOMException("Refused", "NotAllowedError"));
      Object.defineProperty(navigator.clipboard, "write", { value: refuse });
      Object.defineProperty(navigator.clipboard, "writeText", { value: refuse });
    });
    await openTask(page, taskId);
    await place(page).getByRole("button", { name: "Uploads" }).click();
    await asked(page).getByRole("button", { name: "Create an upload link" }).click();
    await linkStep(page).getByRole("button", { name: "Copy link" }).click();
    const address = linkStep(page).locator('[data-slot="uploads-address"]');
    await expect(address).toHaveValue(LINK);
    await expect(page.locator("[data-sonner-toast]")).toHaveCount(0);
    await expectNoHorizontalScroll(page);
    // Back to the question, then out; the row's own Copy link brings the address back.
    await linkStep(page).getByRole("button", { name: "Back" }).click();
    await expect(asked(page)).toHaveAttribute("data-step", "choice");
    await page.keyboard.press("Escape");
    await expect(asked(page)).toBeHidden();
    await linkRow(page).locator('[data-slot="uploads-copy-row"]').click();
    await expect(address).toHaveValue(LINK);
  });

  test("two people ask for it at once: whoever is second finds the task's one link", async ({
    page,
    browser,
    context,
  }, info) => {
    const title = titleOf(info, "both");
    await removeTasksTitled(title);
    const taskId = await adminTask(title);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await openTask(page, taskId);
    const first = await uploadLinkBy(browser, "owner", taskId);

    // The Admin's page has not heard of it yet.
    await place(page).getByRole("button", { name: "Uploads" }).click();
    await asked(page).getByRole("button", { name: "Create an upload link" }).click();
    await expect(linkStep(page)).toHaveAttribute("data-ready", "");
    await linkStep(page).getByRole("button", { name: "Copy link" }).click();
    await expect(toastSaying(page, "Link copied")).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(first);
    expect(await linksOf(taskId)).toHaveLength(1);
  });

  test("who is sending: a word only while something isn't in; the facts one tap in, the files one more", async ({
    page,
  }, info) => {
    const title = titleOf(info, "rows");
    await removeTasksTitled(title);
    const taskId = await adminTask(title);
    await seedSenders(taskId, await linkOn(taskId));
    await openTask(page, taskId);

    await expect(wordOf(page, "Sam")).toHaveText("Uploading");
    await expect(wordOf(page, "Alex")).toHaveText("Stuck");
    await expect(wordOf(page, "Jordan")).toHaveCount(0);
    // Their rows say there is a link, and Add more copies it; its end waits for everyone.
    await expect(linkRow(page)).toHaveCount(0);
    await expect(place(page).locator('[data-slot="uploads-all-sent"]')).toHaveCount(0);
    await expectNoHorizontalScroll(page);

    await openPanel(page, "Alex");
    // Alex's file removed in Drive is not received (v4.5.1 F2): 4 files, never 5.
    await expect(page.getByRole("dialog", { name: "Uploads" })).toContainText("4 files · 5.6 GB");
    // Everyone together, how long the link works, then each: what is in, on its way, stopped and failed.
    const whole = panel(page).locator('[data-slot="uploads-link-details"]');
    await expect(whole).toContainText(
      "3 people · 4 of 7 files · 5.6 GB · 1 removed in DriveWorks until the task is done or cancelled, or you stop it.",
    );
    await expect(senderIn(page, "Sam")).toContainText(
      /1 of 2 files · .+ · 1 in progress · just now/,
    );
    const alex = senderIn(page, "Alex");
    await expect(alex).toContainText(/2 of 4 files · .+ · 1 not finished · 1 failed/);
    await expect(alex).toContainText("1 failed · 1 removed in Drive · stuck 18 min");
    await expect(senderIn(page, "Jordan")).toContainText(
      '1 file · 3 GB · said "I\'m done" 30 min ago',
    );
    await expectNoHorizontalScroll(page);

    await alex.click();
    await expect(sheet(page).getByRole("heading", { name: "Alex · 5 files" })).toBeVisible();
    await expect(sheet(page).locator('[data-slot="uploader-line"]')).toContainText(
      "phone · Android. Name typed by the uploader, not checked.",
    );
    const file = (name: string) =>
      sheet(page).locator('[data-slot="uploader-file"]', { hasText: name });
    // v4.5.1 G3: the removed file waits behind its own button, after the others.
    await expect(file("VID_2026_1118_02.mp4")).toHaveCount(0);
    await sheet(page).locator('[data-slot="uploader-removed-toggle"]').click();
    await expect(file("VID_2026_1118_02.mp4")).toContainText("Removed in Drive");
    await expect(file("clip_final.mp4.exe")).toContainText("Check before opening");
    await expect(file("VID_2026_1118_06.mp4")).toContainText("Failed at 38.1 MB");
    // An Admin sees no IP: that is the Owner's (Q12).
    await expect(sheet(page).locator('[data-slot="uploader-network"]')).toHaveCount(0);
    // MaxOff has no Remove (Q7): a received file only opens in Drive, a full target.
    const open = file("VID_2026_1118_01.mp4").getByRole("link", {
      name: "Open VID_2026_1118_01.mp4 in Drive",
    });
    await expect(open).toHaveAttribute("href", /^https:\/\/drive\.google\.com\/file\/d\//);
    expect((await open.boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(32);
  });

  test("Stop link: asked first, and unticked nobody is told; then a new link can be made", async ({
    page,
    context,
  }, info) => {
    const title = titleOf(info, "stop");
    await removeTasksTitled(title);
    const taskId = await adminTask(title);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await seedSenders(taskId, await linkOn(taskId));
    await openTask(page, taskId);
    await openPanel(page);
    const stop = panel(page).locator('[data-slot="uploads-stop-link"]');
    await expect(stop).toHaveText(/^Stop link, tell \S+/);
    await stop.click();
    await expect(stopQuestion(page)).toContainText(
      "Nobody can send more files with it. Files already received stay in the folder.",
    );
    // Sam is in the middle of sending; what of Alex's stopped by itself is not.
    await expect(stopQuestion(page).locator('[data-slot="uploads-still-coming"]')).toHaveText(
      "1 file is still uploading from Sam. If it finishes, it's kept.",
    );
    const tick = stopQuestion(page).getByRole("checkbox", { name: /^Tell .+ the files are in$/ });
    await expect(tick).toBeChecked();
    await tick.click();
    await stopQuestion(page).getByRole("button", { name: "Stop link", exact: true }).click();
    await expect(toastSaying(page, "Link stopped")).toBeVisible();
    await expect(stopQuestion(page)).toBeHidden();

    // The panel says who stopped it; what came stays, and what never came is said on its sender.
    await expect(panel(page)).toContainText("Upload link, stopped");
    await expect(panel(page)).toContainText("Stopped by you");
    await expect(stop).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(panel(page)).toBeHidden();
    await expect(wordOf(page, "Sam")).toHaveText("1 not sent");
    expect((await linksOf(taskId)).map((one) => one.stop_reason)).toEqual(["stopped"]);
    expect(await toldReceived(taskId)).toHaveLength(0);

    // The task has no link now, so the question offers a new one.
    await place(page).getByRole("button", { name: "Add more" }).click();
    await asked(page).getByRole("button", { name: "Create an upload link" }).click();
    await linkStep(page).getByRole("button", { name: "Copy link" }).click();
    await expect(asked(page)).toBeHidden();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(LINK);
    // Whoever sent with the first one stays (review 1, S13).
    await expect(wordOf(page, "Sam")).toHaveText("1 not sent");
    expect((await linksOf(taskId)).map((one) => one.stop_reason)).toEqual(["stopped", null]);
  });

  test("somebody else stopped the link meanwhile: Copy and Stop say so, and it is gone from the card", async ({
    page,
  }, info) => {
    const title = titleOf(info, "stopped elsewhere");
    await removeTasksTitled(title);
    const taskId = await adminTask(title);
    const stopElsewhere = (linkId: string) =>
      rpcAs(owner.email, owner.password, "upload_link_stop", { p_link_id: linkId });
    const first = await linkOn(taskId);
    await openTask(page, taskId);
    await stopElsewhere(first);
    await linkRow(page).locator('[data-slot="uploads-copy-row"]').click();
    await expect(toastSaying(page, "This link was stopped and no longer works.")).toBeVisible();
    await expect(linkRow(page)).toHaveCount(0);
    // Nobody had used it: that there was one, and who stopped it, is still there to read.
    const stopped = place(page).locator('[data-slot="uploads-link-stopped"]');
    await expect(stopped).toHaveText("Upload linkStopped");
    await stopped.getByRole("button").click();
    await expect(panel(page)).toContainText("Upload link, stoppedNo files receivedStopped by ");
    await expect(panel(page)).toContainText("The link no longer works.");
    await page.keyboard.press("Escape");
    await expect(panel(page)).toBeHidden();

    // Stopped while the question is open, and the card already knows: the tap still has an answer.
    const second = await linkOn(taskId);
    await openTask(page, taskId);
    await linkRow(page).getByRole("button", { name: "Upload link" }).click();
    await expect(panel(page)).toBeVisible();
    await panel(page).locator('[data-slot="uploads-stop-link"]').click();
    await expect(stopQuestion(page)).toBeVisible();
    await stopElsewhere(second);
    // Coming back to MaxOff reads the card again, once it is a few seconds old.
    const read = page.waitForResponse("**/api/uploads/card?**").then(() => true);
    await expect
      .poll(
        async () => {
          await page.evaluate(() => window.dispatchEvent(new Event("focus")));
          return Promise.race([read, page.waitForTimeout(250).then(() => false)]);
        },
        { timeout: 15_000 },
      )
      .toBe(true);
    await stopQuestion(page).getByRole("button", { name: "Stop link", exact: true }).click();
    await expect(toastSaying(page, "This link is already stopped.")).toBeVisible();
    await expect(stopQuestion(page)).toBeHidden();
    await expect(linkRow(page)).toHaveCount(0);
    await expect(stopped).toBeVisible();
  });

  test("everyone has finished: the card's one solid button ends the link and tells whoever marks it done", async ({
    page,
  }, info) => {
    const title = titleOf(info, "received");
    await removeTasksTitled(title);
    const taskId = await adminTask(title);
    await seedFinishedSenders(taskId, await linkOn(taskId));
    await openTask(page, taskId);
    const end = place(page).locator('[data-slot="uploads-all-sent"]').getByRole("button");
    await expect(end).toHaveText(/^Stop link, tell \S+/);
    // Neutral, not Forest: it only tells them; marking it done stays theirs (ADR-0015).
    await expect(end).toHaveAttribute("data-variant", "strong");
    await expectNoHorizontalScroll(page);
    await end.click();
    await expect(stopQuestion(page).locator('[data-slot="uploads-still-coming"]')).toHaveCount(0);
    await stopQuestion(page)
      .getByRole("button", { name: /^Stop link, tell / })
      .click();
    await expect(toastSaying(page, /Link stopped\. .+ has been told\./)).toBeVisible();
    await expect(end).toHaveCount(0);
    await expect(sender(page, "Jordan")).toBeVisible();
    await expect(sender(page, "Kim")).toBeVisible();
    expect((await linksOf(taskId)).map((one) => one.stop_reason)).toEqual(["files_received"]);
    const [task] = await serviceSelect<{ state: string }>(`tasks?id=eq.${taskId}&select=state`);
    expect(task!.state).toBe("todo");
    expect(await toldReceived(taskId)).toHaveLength(1);
  });

  test("everyone has finished, on a page with a next step of its own: the end of the link is quiet", async ({
    page,
  }, info) => {
    const title = titleOf(info, "one solid");
    await removeTasksTitled(title);
    const [staffId, adminId] = await Promise.all([
      memberIdOf(staff.email),
      memberIdOf(admin.email),
    ]);
    // The Admin is on it too and has not noted it yet: that is the page's one solid button.
    const taskId = await rpcAs<string>(owner.email, owner.password, "task_create", {
      title,
      description: null,
      task_type_id: await taskTypeId("Normal"),
      client_id: null,
      priority: "medium",
      due_at: istInstant(addISTDays(todayIST(), 3), "18:00"),
      assignee_ids: [staffId, adminId],
      primary_owner_id: staffId,
      approving_admin_id: null,
      stages: ["Shoot"],
    });
    await seedFinishedSenders(taskId, await linkOn(taskId));
    await openTask(page, taskId);
    await expect(page.getByRole("button", { name: "Task Noted" }).first()).toBeVisible();
    await expect(
      place(page).locator('[data-slot="uploads-all-sent"]').getByRole("button"),
    ).toHaveAttribute("data-variant", "secondary");
  });

  test("sent back: what came by link and is to be redone is named, and a new link is for the corrected files only", async ({
    page,
  }, info) => {
    const title = titleOf(info, "corrected");
    await removeTasksTitled(title);
    const taskId = await adminTask(title);
    await seedFinishedSenders(taskId, await linkOn(taskId));
    await rpcAs(staff.email, staff.password, "task_submit_done", { task_id: taskId });
    // The Admin who made it checks it: files that came by the link are ticked like any other.
    await openTask(page, taskId);
    await expect(sender(page, "Kim")).toBeVisible();
    await page.getByRole("button", { name: "Request changes" }).first().click();
    const changes = page.getByRole("dialog", { name: "Request changes" });
    // By whose it is: two cameras name their files alike.
    await expect(changes.locator('[data-slot="task-redo-files"]')).toContainText(
      "Jordan - A001_C001.MP4",
    );
    await changes.getByRole("checkbox", { name: "Kim - drone.mov" }).check();
    await changes.getByRole("textbox").fill("The drone clip is shaky");
    await changes.getByRole("button", { name: "Request changes" }).click();
    await expect(changes).toBeHidden();

    const before = place(page).locator('[data-slot="uploads-version"]');
    await expect(before).toHaveText("Version 1Sent back");
    // Whoever sent for version 1 is one tap in, with the file to ask for again.
    await expect(sender(page, "Kim")).toHaveCount(0);
    await before.getByRole("button").click();
    await animationsSettled(page);
    const version = panel(page).locator('[data-slot="uploads-earlier"]');
    await expect(version).toContainText("The drone clip is shaky");
    await expect(version).toContainText(/Handed in by .+ · 2 files · 3 GB/);
    await expect(version).toContainText("2 files received by link2 people · 3 GB");
    // Marking it done stopped that link: said with the version it was for.
    await expect(version).toContainText("Stopped when the task was marked done, ");
    const redo = version.locator('[data-slot="uploads-file-details"]');
    await expect(redo).toHaveCount(1);
    await expect(redo).toContainText(/drone\.mov.*Kim.*To redo/);
    await animationsSettled(page);
    await expectNoHorizontalScroll(page);
    // Everyone who sent for it, and one tap further their files, each opening in Drive.
    await expect(version.locator('[data-slot="uploads-sender-details"]')).toHaveCount(2);
    await expect(senderIn(page, "Jordan")).toContainText('1 file · 1.5 GB · said "I\'m done"');
    await senderIn(page, "Kim").click();
    await expect(sheet(page).getByRole("heading", { name: "Kim · 1 file" })).toBeVisible();
    await expect(
      sheet(page).getByRole("link", { name: "Open drone.mov in Drive" }),
    ).toHaveAttribute("href", /^https:\/\/drive\.google\.com\/file\/d\//);
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toBeHidden();
    await expect(panel(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel(page)).toBeHidden();

    await place(page).getByRole("button", { name: "Add more" }).click();
    await asked(page).getByRole("button", { name: "Create an upload link" }).click();
    await expect(linkStep(page)).toHaveAttribute("data-ready", "");
    await expect(linkStep(page)).toContainText("Ask for the corrected files only.");
  });

  test("a link stopped and replaced while somebody is still sending: they stay, one tap from their files", async ({
    page,
  }, info) => {
    const title = titleOf(info, "replaced");
    await removeTasksTitled(title);
    const taskId = await adminTask(title);
    const first = await linkOn(taskId);
    const alex = await uploaderRow(taskId, first, {
      name: "Alex",
      name_key: "alex",
      folder_name: "Alex",
      last_activity_at: minutesAgo(1),
    });
    // Nothing of theirs is in yet, so no version names them.
    await fileRow(taskId, first, alex, {
      name: "VID_0001.mp4",
      size_bytes: 1_400_000_000,
      state: "uploading",
      session_uri_encrypted: "v1.placeholder.placeholder",
      session_opened_at: minutesAgo(3),
      last_moved_at: minutesAgo(1),
      bytes_at_google: 500_000_000,
    });
    await rpcAs(admin.email, admin.password, "upload_link_stop", { p_link_id: first });
    await linkOn(taskId);
    await openTask(page, taskId);
    await expect(sender(page, "Alex")).toBeVisible();
    await openPanel(page, "Alex");
    await senderIn(page, "Alex").click();
    await expect(sheet(page)).toContainText("VID_0001.mp4");
  });

  test.describe("the page's code late or lost", () => {
    // The service worker answers for the app's code by itself, past the route these hold.
    test.use({ serviceWorkers: "block" });

    test("the window's code is lost on the way: the tap says so, and the next one gets it", async ({
      page,
    }, info) => {
      const title = titleOf(info, "lost code");
      await removeTasksTitled(title);
      const taskId = await adminTask(title);
      let lose = true;
      let lost = 0;
      await page.route(/\/_next\/static\/chunks\/[^?]*\.js(\?|$)/, async (route) => {
        const answer = await route.fetch();
        // The one file that draws the question "Where are the files now?".
        if (!lose || !(await answer.text()).includes("uploads-choice"))
          return route.fulfill({ response: answer });
        lost += 1;
        return route.abort();
      });
      await openTask(page, taskId);
      await expect.poll(() => lost, { message: "asked for after the page" }).toBeGreaterThan(0);
      const button = place(page).getByRole("button", { name: "Uploads" });
      await button.click();
      await expect(toastSaying(page, "Couldn't reach MaxOff")).toBeVisible();
      await expect(asked(page)).toHaveCount(0);
      lose = false;
      await button.click();
      await expect(asked(page)).toBeVisible();
    });

    test("the questions' code is lost on the way: Stop link says so, and the next tap gets it", async ({
      page,
    }, info) => {
      const title = titleOf(info, "lost question");
      await removeTasksTitled(title);
      const taskId = await adminTask(title);
      await seedSenders(taskId, await linkOn(taskId));
      let lose = true;
      let lost = 0;
      await page.route(/\/_next\/static\/chunks\/[^?]*\.js(\?|$)/, async (route) => {
        const answer = await route.fetch();
        // The one file that asks before a file is left out or the link is stopped.
        if (!lose || !(await answer.text()).includes("Stop the upload link?"))
          return route.fulfill({ response: answer });
        lost += 1;
        return route.abort();
      });
      await openTask(page, taskId);
      await expect.poll(() => lost, { message: "asked for after the page" }).toBeGreaterThan(0);
      await openPanel(page);
      const stop = panel(page).locator('[data-slot="uploads-stop-link"]');
      await stop.click();
      await expect(toastSaying(page, "Couldn't reach MaxOff")).toBeVisible();
      await expect(stopQuestion(page)).toHaveCount(0);
      lose = false;
      await stop.click();
      await expect(stopQuestion(page), "asked for again").toBeVisible();
    });

    test("a tap before the page is alive opens the window once it is", async ({ page }, info) => {
      const title = titleOf(info, "early tap");
      await removeTasksTitled(title);
      const taskId = await adminTask(title);
      const release = await holdCode(page);
      await page.goto(`/tasks/${taskId}`, { waitUntil: "commit" });
      const button = place(page).getByRole("button", { name: "Uploads" });
      await expect(button).toBeVisible();
      await expect(button, "the tap lands before the page is alive").not.toHaveAttribute(
        "data-live",
      );
      const box = (await button.boundingBox())!;
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await release();
      await expect(asked(page)).toBeVisible();
    });
  });

  test("late, sent back, then cancelled: why is still said, and what there was of the next version", async ({
    page,
  }, info) => {
    const title = titleOf(info, "cancelled");
    await removeTasksTitled(title);
    const taskId = await adminTask(title);
    await crewFile(taskId, 1, "first.mp4");
    await serviceUpdate(`tasks?id=eq.${taskId}`, { due_at: minutesAgo(90) });
    await rpcAs(staff.email, staff.password, "task_submit_done", {
      task_id: taskId,
      late_reason: "The client was late",
    });
    await rpcAs(admin.email, admin.password, "task_review", {
      task_id: taskId,
      decision: "rejected",
      reason: "Cut it shorter",
    });
    // Each file added is a line of the task's history: more than the page reads.
    await manyInHistory(taskId);
    await openTask(page, taskId);
    await place(page).locator('[data-slot="uploads-version"]').getByRole("button").click();
    const versions = panel(page).locator('[data-slot="uploads-earlier"]');
    await expect(versions).toContainText("Late: The client was late");
    await expect(versions).toContainText(/Sent back by .+: Cut it shorter/);
    await crewFile(taskId, 2, "second.mp4");

    await rpcAs(owner.email, owner.password, "task_cancel", {
      task_id: taskId,
      reason: "The client stopped the job",
    });
    await openTask(page, taskId);
    await expect(place(page).locator('[data-slot="uploads-version"]')).toHaveText(
      "Version 2Not handed in",
    );
    await place(page).locator('[data-slot="uploads-version"]').getByRole("button").click();
    await expect(panel(page).locator('[data-slot="uploads-handed-in"]')).toContainText(
      /Handed in by .+Sent back by .+: Cut it shorter/,
    );
    await expect(versions).toContainText("Not handed in");
    await expect(versions).toContainText("second.mp4");
    // Its words are there while it still slides in; its width is read once it stands.
    await animationsSettled(page);
    await expectNoHorizontalScroll(page);
  });

  test("handed in without files, sent back, then cancelled: the line says why it came back", async ({
    page,
  }, info) => {
    const title = titleOf(info, "cancelled, no files");
    await removeTasksTitled(title);
    const taskId = await adminTask(title);
    await rpcAs(staff.email, staff.password, "task_submit_done", { task_id: taskId });
    const why = place(page).locator('[data-slot="uploads-came-back"]');
    await openTask(page, taskId);
    await expect(place(page)).toContainText("Handed in without files.");
    await expect(why).toBeHidden();

    await rpcAs(admin.email, admin.password, "task_review", {
      task_id: taskId,
      decision: "rejected",
      reason: "Add the photos",
    });
    await rpcAs(owner.email, owner.password, "task_cancel", {
      task_id: taskId,
      reason: "The client stopped the job",
    });
    await openTask(page, taskId);
    await expect(place(page)).toContainText("Handed in without files.");
    await expect(why).toHaveText(/^Sent back by .+: Add the photos$/);
    await expectNoHorizontalScroll(page);
  });

  test("a file that came after Mark done never changes how many a version handed in", async ({
    page,
  }, info) => {
    const title = titleOf(info, "after");
    await removeTasksTitled(title);
    const taskId = await adminTask(title);
    await crewFile(taskId, 1, "first.mp4");
    await rpcAs(staff.email, staff.password, "task_submit_done", { task_id: taskId });
    await crewFile(taskId, 1, "too-late.mp4");
    await rpcAs(admin.email, admin.password, "task_review", {
      task_id: taskId,
      decision: "rejected",
      reason: "Cut it shorter",
    });
    await openTask(page, taskId);
    await place(page).locator('[data-slot="uploads-version"]').getByRole("button").click();
    const version = panel(page).locator('[data-slot="uploads-earlier"]');
    await expect(version).toContainText(/Handed in by .+ · 1 file · 8\.6 MB/);
    await expect(
      version.locator('[data-slot="uploads-file-details"]', { hasText: "too-late.mp4" }),
    ).toContainText("Arrived after Mark done");
  });

  test("a link made with an older key: said so, and a new one takes its place", async ({
    page,
  }, info) => {
    const title = titleOf(info, "older key");
    await removeTasksTitled(title);
    const taskId = await adminTask(title);
    // Made, and never sealed with the key of now: it opens for nobody.
    const old = await rpcAs<string>(admin.email, admin.password, "upload_link_create", {
      p_task_id: taskId,
    });
    await openTask(page, taskId);
    const row = place(page).locator('[data-slot="uploads-link-old-key"]');
    await expect(row).toHaveText(
      "Upload linkThis link was made with an older key and no longer works. Make a new link.",
    );
    await expect(linkRow(page)).toHaveCount(0);
    await expectNoHorizontalScroll(page);
    await place(page).getByRole("button", { name: "Add more" }).click();
    await asked(page).getByRole("button", { name: "Create an upload link" }).click();
    await expect(linkStep(page)).toContainText("Ready to send");
    await expect(row).toHaveCount(0);
    const links = await linksOf(taskId);
    expect(links).toHaveLength(2);
    expect(links.map((link) => link.id)).toContain(old);
    await page.keyboard.press("Escape");
    await expect(linkRow(page)).toContainText("No files yet");
  });

  test("an older version with only a note says so in the panel", async ({ page }, info) => {
    const title = titleOf(info, "note only");
    await removeTasksTitled(title);
    const taskId = await adminTask(title);
    await rpcAs(staff.email, staff.password, "task_submit_done", {
      task_id: taskId,
      note: "The caption is in the brief",
    });
    await rpcAs(admin.email, admin.password, "task_review", {
      task_id: taskId,
      decision: "rejected",
      reason: "Shorter, please",
    });
    await openTask(page, taskId);
    await place(page).locator('[data-slot="uploads-version"]').getByRole("button").click();
    const version = panel(page).locator('[data-slot="uploads-earlier"]');
    await expect(version).toContainText(/Handed in with a note only\. .+ [ap]m/);
    await expect(version).toContainText("The caption is in the brief");
  });

  test("a link nobody used, and a version handed in with no files: both are said, also once the task is complete", async ({
    page,
  }, info) => {
    const title = titleOf(info, "unused");
    await removeTasksTitled(title);
    const taskId = await adminTask(title);
    await linkOn(taskId);
    await rpcAs(staff.email, staff.password, "task_submit_done", { task_id: taskId });
    const said = async () => {
      await openTask(page, taskId);
      await expect(place(page)).toHaveText(
        /^Uploads Handed in without files\. .+ [ap]mUpload linkStopped$/,
      );
      await place(page).getByRole("button", { name: "Upload link" }).click();
      await expect(panel(page)).toContainText("Stopped when the task was marked done, ");
      await page.keyboard.press("Escape");
      await expect(panel(page)).toBeHidden();
    };
    await said();
    await rpcAs(admin.email, admin.password, "task_review", {
      task_id: taskId,
      decision: "approved",
    });
    await rpcAs(owner.email, owner.password, "task_review", {
      task_id: taskId,
      decision: "approved",
    });
    await said();
  });

  test("version 2 handed in without the link: whoever sent for version 1 is not part of it", async ({
    page,
  }, info) => {
    const title = titleOf(info, "v2 alone");
    await removeTasksTitled(title);
    const taskId = await adminTask(title);
    await seedFinishedSenders(taskId, await linkOn(taskId));
    await rpcAs(staff.email, staff.password, "task_submit_done", { task_id: taskId });
    await rpcAs(admin.email, admin.password, "task_review", {
      task_id: taskId,
      decision: "rejected",
      reason: "Cut it shorter",
    });
    const folder = `v2-${taskId.slice(0, 8)}`;
    await serviceInsert("handin_files", {
      org_id: await orgId(),
      task_id: taskId,
      version: 2,
      added_by: await memberIdOf(staff.email),
      name: "shorter.mp4",
      relative_path: "",
      size_bytes: 9_000_000,
      state: "done",
      account_sub: ACCOUNT,
      drive_parent_id: folder,
      drive_file_id: `${folder}-file`,
      drive_name: "v2 - shorter.mp4",
      drive_checked_at: systemClock().toISOString(),
      done_at: minutesAgo(2),
      check_kind: "md5",
    });
    await rpcAs(staff.email, staff.password, "task_submit_done", { task_id: taskId });
    await openTask(page, taskId);
    await expect(place(page).getByRole("heading")).toHaveText("Uploads v2");
    await expect(place(page).locator('[data-slot="uploads-file"]')).toHaveCount(1);
    await expect(place(page).locator('[data-slot="uploads-sender"]')).toHaveCount(0);
    await place(page).locator('[data-slot="uploads-version"]').getByRole("button").click();
    await expect(page.getByRole("dialog", { name: "Uploads" })).toContainText("1 file · 8.6 MB");
    await expect(panel(page).locator('[data-slot="uploads-earlier"]')).toContainText(
      "2 files received by link",
    );
  });

  test("text at 130 % and 200 %: the card, the question, the panel and Stop's question all fit", async ({
    page,
    isMobile,
  }, info) => {
    test.skip(!isMobile, "large text is a phone's (375 and 430 px)");
    const title = titleOf(info, "large text");
    await removeTasksTitled(title);
    const taskId = await adminTask(title);
    const large = (percent: number) =>
      page.evaluate((size) => {
        document.documentElement.style.fontSize = `${size}%`;
      }, percent);
    const rows = place(page).locator('[data-slot="uploads-list"] > li');
    const longName = "Marigold_stills_graded_carousel_01_to_10_final_for_print.tif";
    for (const percent of [130, 200]) {
      // Nothing in yet, then the link in its own row.
      await openTask(page, taskId);
      await large(percent);
      await expectNoHorizontalScroll(page);
      await place(page).locator('[data-slot="uploads-button"]').click();
      await animationsSettled(page);
      await expectNoHorizontalScroll(page);
      await page.keyboard.press("Escape");
      if (percent === 130) await linkOn(taskId);
      await openTask(page, taskId);
      await large(percent);
      await expect(linkRow(page)).toBeVisible();
      await expectRowsApart(rows);
      await expectNoHorizontalScroll(page);
    }

    const [link] = await linksOf(taskId);
    await seedSenders(taskId, link!.id);
    const folder = `large-${taskId.slice(0, 8)}`;
    await serviceInsert("handin_files", {
      org_id: await orgId(),
      task_id: taskId,
      version: 1,
      added_by: await memberIdOf(admin.email),
      name: longName,
      relative_path: "",
      size_bytes: 640_000_000,
      state: "done",
      account_sub: ACCOUNT,
      drive_parent_id: folder,
      drive_file_id: `${folder}-file`,
      drive_name: `v1 - ${longName}`,
      drive_checked_at: systemClock().toISOString(),
      done_at: minutesAgo(5),
      check_kind: "md5",
    });
    for (const percent of [130, 200]) {
      await openTask(page, taskId);
      await large(percent);
      await expectRowsApart(rows);
      await expectNoHorizontalScroll(page);
      await openPanel(page);
      await expectRowsApart(panel(page).locator("li"));
      await expectNoHorizontalScroll(page);
      // ✕'s question names the file in full.
      await panel(page)
        .getByRole("button", { name: `Leave out ${longName}` })
        .click();
      const leave = page.getByRole("alertdialog", { name: `Leave out ${longName}?` });
      await animationsSettled(page);
      await expectNoHorizontalScroll(page);
      await leave.getByRole("button", { name: "Keep it" }).click();
      await panel(page).locator('[data-slot="uploads-stop-link"]').click();
      await animationsSettled(page);
      await expectNoHorizontalScroll(page);
      await stopQuestion(page).getByRole("button", { name: "Not yet" }).click();
      await expect(stopQuestion(page)).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(panel(page)).toBeHidden();
    }

    // Everyone has finished: the card's own button, and its question.
    await removeTasksTitled(title);
    const finished = await adminTask(title);
    await seedFinishedSenders(finished, await linkOn(finished));
    for (const percent of [130, 200]) {
      await openTask(page, finished);
      await large(percent);
      const end = place(page).locator('[data-slot="uploads-all-sent"]').getByRole("button");
      await expect(end).toBeVisible();
      await expectNoHorizontalScroll(page);
      // Its words stay inside it.
      expect(await end.evaluate((button) => button.scrollWidth - button.clientWidth)).toBe(0);
      await end.click();
      await animationsSettled(page);
      await expectNoHorizontalScroll(page);
      await stopQuestion(page).getByRole("button", { name: "Not yet" }).click();
      await expect(stopQuestion(page)).toHaveCount(0);
    }
  });

  test("installed: back closes the link's step, the question, then leaves the task", async ({
    page,
    context,
    isMobile,
  }, info) => {
    test.skip(!isMobile, "the installed back gesture is a phone's (375 and 430 px)");
    const title = titleOf(info, "back question");
    await removeTasksTitled(title);
    const taskId = await adminTask(title);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await runInstalled(page);
    await page.goto("/tasks");
    await openTask(page, taskId);
    await place(page).getByRole("button", { name: "Uploads" }).click();
    await asked(page).getByRole("button", { name: "Create an upload link" }).click();
    await expect(linkStep(page)).toHaveAttribute("data-ready", "");
    const here = new RegExp(`/tasks/${taskId}$`);
    await expectBackStack(page, [
      { closes: linkStep(page), url: here },
      { closes: asked(page), url: here },
      { url: /\/tasks$/ },
    ]);

    // Copied by the tap, the question's place in the history goes with it: no press of back is lost.
    await openTask(page, taskId);
    await place(page).getByRole("button", { name: "Add more" }).click();
    await asked(page).locator('[data-way="link"]').click();
    await expect(asked(page)).toBeHidden();
    await linkRow(page).getByRole("button").first().click();
    await expect(panel(page)).toBeVisible();
    await expectBackStack(page, [{ closes: panel(page), url: here }, { url: /\/tasks$/ }]);
  });

  test("installed: the link step's own Back button leaves no dead press behind", async ({
    page,
    isMobile,
  }, info) => {
    test.skip(!isMobile, "the installed back gesture is a phone's (375 and 430 px)");
    const title = titleOf(info, "back button");
    await removeTasksTitled(title);
    const taskId = await adminTask(title);
    await runInstalled(page);
    await page.goto("/tasks");
    await openTask(page, taskId);
    await place(page).getByRole("button", { name: "Uploads" }).click();
    await asked(page).getByRole("button", { name: "Create an upload link" }).click();
    await expect(linkStep(page)).toHaveAttribute("data-ready", "");
    const back = linkStep(page).getByRole("button", { name: "Back" });
    // A step back, beside the button it steps back from: outlined, never quiet text as a sheet's Cancel is.
    await expect(back).not.toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
    await back.click();
    await expect(asked(page)).toHaveAttribute("data-step", "choice");
    await expectBackStack(page, [
      { closes: asked(page), url: new RegExp(`/tasks/${taskId}$`) },
      { url: /\/tasks$/ },
    ]);
  });

  test("installed: back closes a sender's files, Stop's question, the panel, then leaves the task", async ({
    page,
    isMobile,
  }, info) => {
    test.skip(!isMobile, "the installed back gesture is a phone's (375 and 430 px)");
    const title = titleOf(info, "back panel");
    await removeTasksTitled(title);
    const taskId = await adminTask(title);
    await seedSenders(taskId, await linkOn(taskId));
    await runInstalled(page);
    await page.goto("/tasks");
    await openTask(page, taskId);
    const here = new RegExp(`/tasks/${taskId}$`);
    await openPanel(page);
    await senderIn(page, "Sam").click();
    await expect(sheet(page)).toBeVisible();
    await expectBackStack(page, [{ closes: sheet(page), url: here }]);
    await expect(panel(page)).toBeVisible();
    await panel(page).locator('[data-slot="uploads-stop-link"]').click();
    await expect(stopQuestion(page)).toBeVisible();
    await expectBackStack(page, [
      { closes: stopQuestion(page), url: here },
      { closes: panel(page), url: here },
      { url: /\/tasks$/ },
    ]);
  });

  test("Stop link, Not yet by a script's click: back closes the panel, one more leaves the task", async ({
    page,
    isMobile,
  }, info) => {
    test.skip(!isMobile, "the installed back gesture is a phone's (375 and 430 px)");
    const title = titleOf(info, "not yet");
    await removeTasksTitled(title);
    const taskId = await adminTask(title);
    await seedSenders(taskId, await linkOn(taskId));
    // Arrived from the tasks list inside the app (walk step 9, 10 Dec 2026).
    await page.goto("/tasks");
    await hydrated(page);
    await page.evaluate(
      (path) =>
        (
          window as unknown as { next: { router: { push: (to: string) => void } } }
        ).next.router.push(path),
      `/tasks/${taskId}`,
    );
    await page.waitForURL(`**/tasks/${taskId}`);
    await expect(sender(page, "Sam")).toBeVisible();
    await openPanel(page);
    await panel(page).locator('[data-slot="uploads-stop-link"]').click();
    await expect(stopQuestion(page)).toBeVisible();
    // A click a script sends (as an automation tool does): React closes the question just after the
    // click's dispatch, and its entry must still be backed out.
    await page.evaluate(() => {
      const button = [...document.querySelectorAll('[role="alertdialog"] button')].find(
        (one) => one.textContent?.trim() === "Not yet",
      );
      (button as HTMLElement | undefined)?.click();
    });
    await expect(stopQuestion(page)).toHaveCount(0);
    await expectBackStack(page, [
      { closes: panel(page), url: new RegExp(`/tasks/${taskId}$`) },
      { url: /\/tasks$/ },
    ]);
  });
});

test.describe("the Owner", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("not on the task: one button, the upload link, made at once; then its row and who sends", async ({
    page,
    context,
  }, info) => {
    const title = titleOf(info, "owner");
    await removeTasksTitled(title);
    const taskId = await adminTask(title);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await openTask(page, taskId);
    await expect(place(page)).toHaveText("No files yet.Create an upload link");
    await place(page).getByRole("button", { name: "Create an upload link" }).click();
    // One way, so no question before it and no Back in it.
    await expect(linkStep(page)).toHaveAttribute("data-ready", "");
    await expect(linkStep(page).getByRole("button", { name: "Back" })).toHaveCount(0);
    await linkStep(page).getByRole("button", { name: "Copy link" }).click();
    await expect(asked(page)).toBeHidden();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(LINK);
    await expect(linkRow(page)).toContainText("No files yet");
    await expect(place(page).getByRole("button", { name: "Add more" })).toHaveCount(0);

    const [link] = await linksOf(taskId);
    await seedSenders(taskId, link!.id);
    await openTask(page, taskId);
    await expect(wordOf(page, "Alex")).toHaveText("Stuck");
    await expect(linkRow(page).locator('[data-slot="uploads-copy-row"]')).toBeVisible();
    await expect(linkRow(page)).not.toContainText("No files yet");
    await expectNoHorizontalScroll(page);
  });

  test("Drive needs reconnecting: one line that takes them there, on a task they aren't on too", async ({
    page,
  }, info) => {
    const title = titleOf(info, "reconnect");
    await removeTasksTitled(title);
    const taskId = await adminTask(title);
    await serviceUpdate("drive_account?org_id=not.is.null", {
      state: "needs_reconnect",
      last_error: "Token has been expired or revoked.",
    });
    await openTask(page, taskId);
    await expect(place(page)).toHaveText("Google Drive needs reconnecting. Reconnect");
    await expect(place(page).getByRole("button")).toHaveCount(0);
    await expect(place(page).getByRole("link", { name: "Reconnect" })).toHaveAttribute(
      "href",
      "/settings/drive",
    );
  });

  test("on their own task: every way, and Stop link only stops the link", async ({
    page,
  }, info) => {
    const title = titleOf(info, "own");
    await removeTasksTitled(title);
    const taskId = await ownersTask(title);
    await openTask(page, taskId);
    await place(page).getByRole("button", { name: "Uploads" }).click();
    await expect(asked(page).locator('[data-slot="uploads-way"]')).toHaveCount(2);
    // Nobody on it but them: nothing to say about who can't open the files.
    await expect(asked(page)).not.toContainText("can't open them");
    await page.keyboard.press("Escape");
    await expect(asked(page)).toBeHidden();

    await seedFinishedSenders(taskId, await linkOn(taskId, owner));
    await openTask(page, taskId);
    // They mark it done themselves: nobody to tell, so no button of its own for that.
    await expect(place(page).locator('[data-slot="uploads-all-sent"]')).toHaveCount(0);
    await openPanel(page, "Jordan");
    await panel(page).getByRole("button", { name: "Stop link", exact: true }).click();
    await expect(stopQuestion(page).getByRole("checkbox")).toHaveCount(0);
    await stopQuestion(page).getByRole("button", { name: "Stop link", exact: true }).click();
    await expect(toastSaying(page, "Link stopped")).toBeVisible();
    const [task] = await serviceSelect<{ state: string }>(`tasks?id=eq.${taskId}&select=state`);
    expect(task!.state).not.toBe("completed");
  });

  test("a sender's IP address is the Owner's to see and to erase; back closes each layer", async ({
    page,
    isMobile,
  }, info) => {
    const title = titleOf(info, "ip");
    await removeTasksTitled(title);
    const taskId = await adminTask(title);
    await uploaderRow(taskId, await linkOn(taskId), {
      name: "Sam",
      name_key: "sam",
      folder_name: "Sam",
      ip: "203.0.113.7",
      user_agent: "Mozilla/5.0 (Linux; Android 14) Mobile",
      device_label: "phone · Android",
      // A row is shown once its person has a file or a declared batch (walk F4); CI run 48539620041.
      declared_files: 1,
    });
    if (isMobile) await runInstalled(page);
    await page.goto("/tasks");
    await openTask(page, taskId);
    await openPanel(page);
    await senderIn(page, "Sam").click();
    // The browser in words, its full description behind Details (walk, 10 Dec 2026).
    const network = sheet(page).locator('[data-slot="uploader-network"]');
    await expect(network).toContainText("IP 203.0.113.7 · Android");
    await expect(network.locator("summary")).toHaveText("Details");
    // Erase is a real button, confirmed by a named red one that says what it removes (ADR-0015).
    const erase = sheet(page).locator('[data-slot="uploader-erase"]');
    await expect(erase).toHaveAttribute("data-variant", "secondary");
    await erase.click();
    const confirm = page.getByRole("alertdialog");
    await expect(confirm).toContainText("Removes the IP address, browser and device");
    await expect(confirm).toContainText(
      "While the link still works, their own page still recognises them",
    );
    await expect(confirm.getByRole("button", { name: "Erase details" })).toHaveAttribute(
      "data-variant",
      "danger",
    );
    const here = new RegExp(`/tasks/${taskId}$`);
    await expectBackStack(page, [
      { closes: confirm, url: here },
      { closes: sheet(page), url: here },
      { closes: panel(page), url: here },
      { url: /\/tasks$/ },
    ]);
  });
});

test.describe("the Crew on the task", () => {
  test.use({ storageState: storageStateFor("staff") });

  test("only a number: how many came by the link, and that more are coming", async ({
    page,
  }, info) => {
    const title = titleOf(info, "crew");
    await removeTasksTitled(title);
    const taskId = await adminTask(title);
    const linkId = await linkOn(taskId);
    // A link nobody has used yet is not the Crew's to know about.
    await openTask(page, taskId);
    await expect(place(page).locator('[data-slot="uploads-received"]')).toHaveCount(0);
    await expect(place(page)).not.toContainText("link");

    await seedSenders(taskId, linkId);
    await openTask(page, taskId);
    const received = place(page).locator('[data-slot="uploads-received"]');
    await expect(received).toContainText("4 files received by link");
    await expect(received).toContainText("More are coming");
    // No name, no address, nothing to copy, stop or make; one tap in there is no more to it.
    await expect(place(page)).not.toContainText(/Sam|Alex|Jordan/);
    await expect(
      place(page).getByRole("button", { name: /copy|stop|create|upload link/i }),
    ).toHaveCount(0);
    await received.getByRole("button").click();
    await expect(panel(page)).toHaveText("4 files received by linkMore are coming");
    await page.keyboard.press("Escape");
    await expect(panel(page)).toBeHidden();
    await expect(place(page).getByRole("button", { name: "Add more" })).toBeVisible();
    await expectNoHorizontalScroll(page);
  });

  test.describe("the page's code late", () => {
    // The service worker answers for the app's code by itself, past the route these hold.
    test.use({ serviceWorkers: "block" });

    test("reopened, then fifty files and more: what the Owner asked still leads the card, and their button waits for the page", async ({
      page,
    }, info) => {
      const title = titleOf(info, "reopened");
      await removeTasksTitled(title);
      const taskId = await adminTask(title);
      await crewFile(taskId, 1, "first.mp4");
      await rpcAs(staff.email, staff.password, "task_submit_done", { task_id: taskId });
      for (const who of [admin, owner])
        await rpcAs(who.email, who.password, "task_review", {
          task_id: taskId,
          decision: "approved",
        });
      await rpcAs(owner.email, owner.password, "task_reopen", {
        task_id: taskId,
        reason: "Use the new logo",
      });
      await manyInHistory(taskId);
      const release = await holdCode(page);
      await page.goto(`/tasks/${taskId}`, { waitUntil: "commit" });
      await expect(place(page).locator('[data-slot="uploads-asked"]')).toHaveText(
        "Reopened: Use the new logo",
      );
      // Their picker opens only within a tap, so the button is no button yet until the page is alive.
      const add = place(page).getByRole("button", { name: "Add more" });
      await expect(add).toBeDisabled();
      await release();
      await expect(add).toBeEnabled();
      await expect(place(page).locator('[data-slot="uploads-version"]')).toHaveText(
        "Version 1Reopened",
      );
    });
  });

  test("handed in with nothing but files by the link: never said to be without files", async ({
    page,
  }, info) => {
    const title = titleOf(info, "crew by link");
    await removeTasksTitled(title);
    const taskId = await adminTask(title);
    await seedFinishedSenders(taskId, await linkOn(taskId));
    await rpcAs(staff.email, staff.password, "task_submit_done", { task_id: taskId });
    await openTask(page, taskId);
    await expect(place(page).locator('[data-slot="uploads-received"]')).toContainText(
      "2 files received by link",
    );
    await expect(place(page)).not.toContainText("without files");

    // Back with them, version 1 says who handed it in and when, and still how many came by the link: the
    // number they read a moment ago, and nothing else of it (the owner's walk, 24 Dec 2026).
    await rpcAs(admin.email, admin.password, "task_review", {
      task_id: taskId,
      decision: "rejected",
      reason: "The drone clip is shaky",
    });
    await openTask(page, taskId);
    await place(page).locator('[data-slot="uploads-version"]').getByRole("button").click();
    const before = panel(page).locator('[data-slot="uploads-earlier"]');
    await expect(before).toContainText(/Handed in by .+ (am|pm)/);
    await expect(before).toContainText("The drone clip is shaky");
    await expect(before).not.toContainText("no files");
    const byLink = before.getByRole("listitem").filter({ hasText: "received by link" });
    await expect(byLink).toHaveText("2 files received by link");
    await expect(before).not.toContainText(/Sam|Alex|Jordan|GB|MB/);
    // The version being made has none of its own.
    await page.keyboard.press("Escape");
    await expect(panel(page)).toBeHidden();
    await expect(place(page).locator('[data-slot="uploads-received"]')).toHaveCount(0);
  });
});

/**
 * Review 1, S16: the place leads the task's work, and `tasks/[id]/loading.tsx` cannot know who looks. Its
 * space is in the server's first paint, so nothing above or at it moves when its code arrives.
 */
test.describe("the place is there from the first paint and nothing moves", () => {
  /** Records, in the page, every layout shift and where things were when the place first showed. */
  const watch = () => {
    type Box = { top: number; height: number } | null;
    const at = (slot: string): Box => {
      const node = document.querySelector(`[data-slot="${slot}"]`);
      if (!node) return null;
      const rect = node.getBoundingClientRect();
      return { top: rect.top + window.scrollY, height: rect.height };
    };
    const store = window as unknown as {
      __shifts: { value: number; slots: string[] }[];
      __first: Record<string, Box> | null;
      __at: typeof at;
    };
    store.__shifts = [];
    store.__first = null;
    store.__at = at;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as unknown as {
        value: number;
        hadRecentInput: boolean;
        sources?: { node?: Node | null }[];
      }[]) {
        if (entry.hadRecentInput) continue;
        store.__shifts.push({
          value: entry.value,
          slots: (entry.sources ?? []).map((source) => {
            const node = source.node;
            const el = node instanceof Element ? node : (node?.parentElement ?? null);
            return el?.closest("[data-slot]")?.getAttribute("data-slot") ?? "?";
          }),
        });
      }
    }).observe({ type: "layout-shift", buffered: true });
    new MutationObserver((_, observer) => {
      // Streamed HTML lands hidden first: its first paint is when it has a size.
      const card = document.querySelector('[data-slot="uploads-place"]');
      if (!card || card.getBoundingClientRect().height === 0) return;
      store.__first = { place: at("uploads-place"), stage: at("task-stage") };
      observer.disconnect();
    }).observe(document, { childList: true, subtree: true });
  };

  for (const role of ["owner", "admin", "staff"] as const) {
    test(`${role}: its first paint is its final place and size`, async ({ browser }, info) => {
      const title = titleOf(info, `s16 ${role}`);
      await removeTasksTitled(title);
      const taskId = await adminTask(title);
      await seedSenders(taskId, await linkOn(taskId));
      const page = await as(browser, role);
      await page.addInitScript(watch);
      // The app's font is held back until everything else is there, as on a slow line.
      let fontIn = () => {};
      const held = new Promise<void>((resolve) => {
        fontIn = resolve;
      });
      await page.route(/\.woff2(\?|$)/, async (route) => {
        await held;
        await route.continue();
      });
      // A page's load waits for its font.
      await page.goto(`/tasks/${taskId}`, { waitUntil: "domcontentloaded" });
      await uploadsReady(page);
      const { first, now, shifts } = await page.evaluate(() => {
        const store = window as unknown as {
          __shifts: { value: number; slots: string[] }[];
          __first: Record<string, { top: number; height: number } | null> | null;
          __at: (slot: string) => { top: number; height: number } | null;
        };
        return {
          first: store.__first,
          now: { place: store.__at("uploads-place"), stage: store.__at("task-stage") },
          shifts: store.__shifts,
        };
      });
      expect(first?.place, "the place is in the first paint").toBeTruthy();
      for (const slot of ["place", "stage"] as const) {
        expect(Math.abs((now[slot]?.top ?? -1) - (first?.[slot]?.top ?? -999)), slot).toBeLessThan(
          1,
        );
      }
      expect(Math.abs((now.place?.height ?? -1) - (first?.place?.height ?? -999))).toBeLessThan(1);
      expect(shifts.filter((shift) => shift.value > 0.001)).toEqual([]);

      // With the font the words get their own width, so they may move sideways: nothing goes up or down for
      // it, and nothing grows.
      const standing = async () => {
        let last = "";
        await expect
          .poll(async () => {
            const before = last;
            last = JSON.stringify(
              await page.evaluate(() =>
                [...document.querySelectorAll<HTMLElement>("main [data-slot]")]
                  // An inline box is the letters' own, so another font's is another height; its line isn't.
                  .filter(
                    (node) =>
                      node.getClientRects().length > 0 &&
                      getComputedStyle(node).display !== "inline",
                  )
                  .map((node) => {
                    const { top, height } = node.getBoundingClientRect();
                    return `${node.dataset.slot}: ${Math.round(top + scrollY)}, ${Math.round(height)}`;
                  }),
              ),
            );
            return last === before;
          })
          .toBe(true);
        return JSON.parse(last) as string[];
      };
      // The chat box's code comes after the page, into the room its outline kept: the last part in.
      await expect(
        page.locator('main [data-slot="task-chat-composer-skeleton"]:visible'),
      ).toHaveCount(0);
      const before = await standing();
      expect(before.length).toBeGreaterThan(20);
      fontIn();
      await page.evaluate(() => document.fonts.ready);
      expect(await standing()).toEqual(before);
      await page.context().close();
    });
  }
});
