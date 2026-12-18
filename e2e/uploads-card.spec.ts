import type { Page, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";

import { addISTDays, istInstant, systemClock, todayIST } from "../src/core/time";

import {
  expectBackStack,
  expectNoHorizontalScroll,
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
 * The Uploads card on a task's Work view (v4.5, WORKFLOWS §5B.1, §5B.3, §5B.5; the approved
 * sample §1, §5, §6). It needs the studio's Drive connection, one row per organisation, so this
 * file runs in the serial organisation-wide chain with drive-settings (`WORKING_HOURS_SPECS`,
 * playwright.config.ts). Nothing reaches Google: the stored token is a placeholder, the seeded
 * files were "checked in Drive" a moment ago (so the sheet's Drive check claims none of them),
 * and the link's key is the run's throwaway `UPLOAD_LINK_KEY`.
 */
test.describe.configure({ mode: "serial" });

const owner = USERS.owner;
const admin = USERS.admin;
const staff = USERS.staff;
const ACCOUNT = "e2e-account";
const LINK = /\/upload#[A-Za-z0-9_-]{43}$/;

const titleOf = (info: TestInfo, what: string) => `UL ${what} (${info.project.name})`;

/**
 * The tasks titled `title`, with their upload rows first (nothing is deleted in the app; a test's
 * own rows go, children before parents).
 */
async function removeUploadTasks(title: string): Promise<void> {
  const tasks = await serviceSelect<{ id: string }>(
    `tasks?title=eq.${encodeURIComponent(title)}&select=id`,
  );
  if (tasks.length > 0) {
    const ids = `in.(${tasks.map((task) => task.id).join(",")})`;
    const links = await serviceSelect<{ id: string }>(`upload_links?task_id=${ids}&select=id`);
    if (links.length > 0) {
      const linkIds = `in.(${links.map((link) => link.id).join(",")})`;
      await serviceDelete(`upload_alerts?link_id=${linkIds}`);
    }
    const uploaders = await serviceSelect<{ id: string }>(
      `upload_uploaders?task_id=${ids}&select=id`,
    );
    if (uploaders.length > 0) {
      await serviceDelete(
        `upload_folders?uploader_id=in.(${uploaders.map((u) => u.id).join(",")})`,
      );
    }
    await serviceDelete(`upload_files?task_id=${ids}`);
    await serviceDelete(`upload_uploaders?task_id=${ids}`);
    await serviceDelete(`upload_links?task_id=${ids}&renewed_from_id=not.is.null`);
    await serviceDelete(`upload_links?task_id=${ids}`);
  }
  await removeTasksTitled(title);
}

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
    refresh_token_encrypted: "v1.placeholder.placeholder",
    state: "connected",
    connected_by: await memberIdOf(owner.email),
    connected_at: systemClock().toISOString(),
  });
}

/** The Admin makes a task for the seeded Crew member: the Admin is its creator (Q1). */
async function adminTask(title: string, days = 3): Promise<string> {
  const staffId = await memberIdOf(staff.email);
  return rpcAs<string>(admin.email, admin.password, "task_create", {
    title,
    description: null,
    task_type_id: await taskTypeId("Normal"),
    client_id: null,
    priority: "medium",
    due_at: istInstant(addISTDays(todayIST(), days), "18:00"),
    assignee_ids: [staffId],
    primary_owner_id: staffId,
    approving_admin_id: null,
    stages: ["Shoot"],
  });
}

/** A link on the task, made by the Admin (unsealed: nobody uploads through it here). */
async function linkOn(taskId: string): Promise<string> {
  return rpcAs<string>(admin.email, admin.password, "upload_link_create", { p_task_id: taskId });
}

const minutesAgo = (minutes: number) =>
  new Date(systemClock().getTime() - minutes * 60_000).toISOString();

/**
 * Three uploaders, as on the sample's card: Sam (on the task, uploading), Alex (a new name, one
 * file stalled for 18 minutes, one received file since removed in Drive, a risky double name) and
 * Jordan (said "I'm done").
 */
async function seedUploaders(taskId: string, linkId: string): Promise<void> {
  const org = await orgId();
  const staffId = await memberIdOf(staff.email);
  const base = { org_id: org, link_id: linkId, task_id: taskId };
  const ids = await Promise.all(
    [
      {
        name: "Sam",
        name_key: "sam",
        folder_name: "Sam",
        on_task: true,
        matched_member_id: staffId,
      },
      {
        name: "Alex",
        name_key: "alex",
        folder_name: "Alex",
        device_label: "phone · Android",
        first_file_at: minutesAgo(40),
        last_activity_at: minutesAgo(18),
      },
      {
        name: "Jordan",
        name_key: "jordan",
        folder_name: "Jordan",
        said_done_at: minutesAgo(30),
        last_activity_at: minutesAgo(30),
      },
    ].map((row) =>
      serviceInsert<{ id: string }>("upload_uploaders", { ...base, ...row }).then((r) => r.id),
    ),
  );
  const [sam, alex, jordan] = ids as [string, string, string];
  const file = (uploader: string, row: Record<string, unknown>) => ({
    ...base,
    uploader_id: uploader,
    account_sub: ACCOUNT,
    drive_checked_at: systemClock().toISOString(),
    ...row,
  });
  const done = (uploader: string, name: string, size: number) =>
    file(uploader, {
      name,
      size_bytes: size,
      state: "done",
      drive_file_id: `drive-${uploader}-${name}`,
      done_at: minutesAgo(35),
      check_kind: "md5",
    });
  const files = [
    done(sam, "IMG_0419.MOV", 720_000_000),
    file(sam, {
      name: "IMG_0420.MOV",
      size_bytes: 980_000_000,
      state: "uploading",
      session_uri_encrypted: "v1.placeholder.placeholder",
      session_opened_at: minutesAgo(1),
      last_moved_at: minutesAgo(0),
      bytes_at_google: 410_000_000,
    }),
    done(alex, "VID_2026_1118_01.mp4", 2_100_000_000),
    file(alex, {
      name: "VID_2026_1118_02.mp4",
      size_bytes: 1_800_000_000,
      state: "missing_in_drive",
      drive_file_id: `drive-${alex}-removed`,
      done_at: minutesAgo(36),
      check_kind: "md5",
      missing_seen_at: minutesAgo(20),
    }),
    file(alex, {
      name: "VID_2026_1118_05.mp4",
      size_bytes: 1_400_000_000,
      state: "uploading",
      session_uri_encrypted: "v1.placeholder.placeholder",
      session_opened_at: minutesAgo(30),
      last_moved_at: minutesAgo(18),
      bytes_at_google: 500_000_000,
    }),
    file(alex, {
      name: "VID_2026_1118_06.mp4",
      size_bytes: 900_000_000,
      state: "failed",
      failed_reason: "gave_up",
      bytes_reported: 40_000_000,
    }),
    done(alex, "clip_final.mp4.exe", 312_000),
    done(jordan, "A001_C001.MP4", 3_200_000_000),
  ];
  for (const row of files) await serviceInsert("upload_files", row);
}

async function openTask(page: Page, taskId: string): Promise<void> {
  await page.goto(`/tasks/${taskId}`);
  await hydrated(page);
}

/** The card's own code arrives after the page (`UploadsCardLazy`): its controls answer then. */
async function cardLive(page: Page): Promise<void> {
  await expect(page.locator('[data-slot="uploads-card"][data-live]')).toBeVisible();
}

const card = (page: Page) => page.locator('[data-slot="uploads-card"]');

test.describe("the task's Admin", () => {
  test.use({ storageState: storageStateFor("admin") });

  test.beforeEach(async () => {
    await connectDrive();
  });

  test("no link yet: one outline Get upload link, then the link with Copy link", async ({
    page,
    context,
  }, info) => {
    const title = titleOf(info, "get");
    await removeUploadTasks(title);
    const taskId = await adminTask(title);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await openTask(page, taskId);
    await cardLive(page);

    const uploads = card(page);
    await expect(uploads).toHaveAttribute("data-state", "none");
    const get = uploads.getByRole("button", { name: "Get upload link" });
    // Never the page's solid action (the sample §1).
    await expect(get).toHaveAttribute("data-variant", "secondary");
    await expectNoHorizontalScroll(page);
    await get.click();

    await expect(uploads).toHaveAttribute("data-state", "active");
    await expect(uploads.locator('[data-slot="status-badge-label"]').first()).toHaveText(
      "Link active",
    );
    // Masked on screen (walk, 10 Dec 2026); Copy link copies it whole (below).
    await expect(uploads.locator('[data-slot="uploads-link-url"]')).toHaveValue(/\/upload#…$/);
    await expect(uploads.locator('[data-slot="uploads-empty"]')).toContainText(
      "Send the link to whoever has the files.",
    );

    await uploads.getByRole("button", { name: "Copy link" }).click();
    await expect(page.locator("[data-sonner-toast]", { hasText: "Link copied" })).toBeVisible();
    await expect(uploads.getByRole("button", { name: "Copied" })).toBeVisible();
    // sonner's styles come from its stylesheet, not injected from JS (v4.5, patches/sonner):
    // the toast still looks the same, in light and in dark.
    const toastLook = () =>
      page
        .locator("[data-sonner-toast]")
        .first()
        .evaluate((toast) => {
          const own = getComputedStyle(toast);
          const list = getComputedStyle(toast.closest("[data-sonner-toaster]")!);
          return {
            position: list.position,
            padding: own.paddingTop,
            background: own.backgroundColor,
            theme: toast.closest("[data-sonner-toaster]")!.getAttribute("data-sonner-theme"),
          };
        });
    const light = await toastLook();
    // The ✕ sits inside the toast, a 44 px target, never over the text above (walk, 10 Dec 2026).
    const closeInside = await page
      .locator("[data-sonner-toast]")
      .first()
      .evaluate((toast) => {
        const close = toast.querySelector("[data-close-button]")?.getBoundingClientRect();
        const box = toast.getBoundingClientRect();
        return (
          close !== undefined &&
          close.top >= box.top &&
          close.bottom <= box.bottom &&
          close.right <= box.right &&
          close.width >= 44
        );
      });
    expect(closeInside).toBe(true);
    expect(light).toMatchObject({ position: "fixed", padding: "16px", theme: "light" });
    expect(light.background).not.toBe("rgba(0, 0, 0, 0)");
    expect(
      await page.evaluate(() =>
        [...document.querySelectorAll("style")].some((s) =>
          s.textContent?.includes("[data-sonner-toaster]"),
        ),
      ),
      "no stylesheet injected from JS",
    ).toBe(false);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(LINK);
    // In dark, the same toast in its dark colours.
    await page.emulateMedia({ colorScheme: "dark" });
    await uploads.getByRole("button", { name: "Copy link" }).click();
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
    // A copy leaves a history row (who copied it, to trace a leak); the link itself never does.
    const link = await page.evaluate(() => navigator.clipboard.readText());
    const token = link.split("#")[1]!;
    const [row] = await serviceSelect<{ id: string }>(
      `upload_links?task_id=eq.${taskId}&select=id`,
    );
    const readHistory = () =>
      serviceSelect<{ action: string }>(
        `activity_log?entity=eq.upload_links&entity_id=eq.${row!.id}&select=action,diff,meta&order=at.asc`,
      );
    // Two copies (light, then dark for the toast check): each leaves its own row. The dark toast
    // check can pass on the first copy's toast (re-themed in place) before the second copy's
    // action has answered, so its row is waited for (PR #230 run 50344424714).
    await expect
      .poll(async () => (await readHistory()).map((entry) => entry.action))
      .toEqual(["created", "copied", "copied"]);
    const history = await readHistory();
    expect(JSON.stringify(history)).not.toContain(token);
  });

  test("uploaders: chips, files and data; a row opens that uploader's sheet", async ({
    page,
  }, info) => {
    const title = titleOf(info, "rows");
    await removeUploadTasks(title);
    const taskId = await adminTask(title);
    await seedUploaders(taskId, await linkOn(taskId));
    await openTask(page, taskId);
    await cardLive(page);

    const uploads = card(page);
    await expect(uploads.locator('[data-slot="uploads-summary"]')).toHaveText(
      // v4.5.1 F2: Alex's file removed in Drive is not received; it is named apart.
      "3 people · 4 of 7 files · 5.6 GB · 1 removed in Drive",
    );
    const alex = uploads.locator('[data-uploader="Alex"]');
    await expect(alex).toContainText("Stuck 18 min");
    // Owner, 10 Dec 2026: a name not on the task is never highlighted.
    await expect(alex).not.toContainText("Not on this task");
    // Its uploading file has had no bytes for 18 minutes: "not finished" (walk N2).
    await expect(alex).toContainText(
      "2 of 4 done · 1 not finished · 1 failed · 1 removed in Drive",
    );
    await expect(uploads.locator('[data-uploader="Sam"]')).toContainText("Uploading");
    await expect(uploads.locator('[data-uploader="Jordan"]')).toContainText('Said "I\'m done"');
    await expectNoHorizontalScroll(page);

    await alex.click();
    const sheet = page.locator('[data-slot="uploader-sheet"]');
    await expect(sheet.getByRole("heading", { name: "Alex · 5 files" })).toBeVisible();
    await expect(sheet.locator('[data-slot="uploader-line"]')).toContainText(
      "phone · Android. Name typed by the uploader, not checked.",
    );
    const removed = sheet.locator('[data-slot="uploader-file"]', {
      hasText: "VID_2026_1118_02.mp4",
    });
    // v4.5.1 G3: the removed file waits behind its own button, after the others.
    await expect(removed).toHaveCount(0);
    await sheet.locator('[data-slot="uploader-removed-toggle"]').click();
    await expect(removed).toHaveAttribute("data-state", "missing_in_drive");
    await expect(removed).toContainText("Removed in Drive");
    await expect(
      sheet.locator('[data-slot="uploader-file"]', { hasText: "clip_final.mp4.exe" }),
    ).toContainText("Check before opening");
    await expect(
      sheet.locator('[data-slot="uploader-file"]', { hasText: "VID_2026_1118_06.mp4" }),
    ).toContainText("Failed at 38.1 MB");
    // An Admin sees no IP: that is the Owner's (Q12).
    await expect(sheet.locator('[data-slot="uploader-network"]')).toHaveCount(0);
    // MaxOff has no Remove (Q7): a received file's ⋯ only opens it in Drive.
    // One action, so a direct button, not a ⋯ menu (walk, 10 Dec 2026).
    const open = sheet
      .locator('[data-slot="uploader-file"]', { hasText: "VID_2026_1118_01.mp4" })
      .getByRole("link", { name: "Open VID_2026_1118_01.mp4 in Drive" });
    await expect(open).toHaveAttribute("href", /^https:\/\/drive\.google\.com\/file\/d\//);
    // A full target: 44 px on a phone, 32 px with a mouse.
    expect((await open.boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(32);
  });

  test("Stop link: a named red confirm; the closed card offers Make a new link", async ({
    page,
    context,
  }, info) => {
    const title = titleOf(info, "stop");
    await removeUploadTasks(title);
    const taskId = await adminTask(title);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await rpcAs(admin.email, admin.password, "upload_link_create", { p_task_id: taskId });
    await openTask(page, taskId);
    await cardLive(page);

    const uploads = card(page);
    await uploads.getByRole("button", { name: "Upload link actions" }).click();
    await page.getByRole("menuitem", { name: "Stop link" }).click();
    const confirm = page.getByRole("alertdialog");
    await expect(confirm).toContainText("Files already received stay in the folder.");
    await confirm.getByRole("button", { name: "Stop the link" }).click();

    await expect(uploads).toHaveAttribute("data-state", "stopped");
    await expect(uploads.locator('[data-slot="uploads-closed"]')).toContainText("Stopped by you");
    // v5.0 layout: a stopped link's card folds to one row of the Hand-in panel ("Sent with the
    // upload link · Link stopped"); it opens in place, and Make a new link is inside.
    const fold = page.locator('details[data-slot="handin-uploads"]');
    await expect(fold.locator("summary")).toContainText("Link stopped");
    await fold.locator("summary").click();
    await uploads.getByRole("button", { name: "Make a new link" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Make a new link" }).click();
    await expect(uploads).toHaveAttribute("data-state", "active");
    await expect(uploads.locator('[data-slot="uploads-link-url"]')).toHaveValue(/\/upload#…$/);
    await uploads.getByRole("button", { name: "Copy link" }).click();
    await expect(uploads.getByRole("button", { name: "Copied" })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(LINK);
  });

  test("All files received with a Crew primary: the link stops and the primary is told", async ({
    page,
  }, info) => {
    const title = titleOf(info, "received");
    await removeUploadTasks(title);
    const taskId = await adminTask(title);
    await seedUploaders(taskId, await linkOn(taskId));
    await openTask(page, taskId);
    await cardLive(page);

    const uploads = card(page);
    // The Admin has no other next step here, so it is the page's one solid button: neutral, as
    // its sheet's commit only tells the primary owner (Forest is for a commit that marks Done).
    const received = page.locator('[data-slot="uploads-received"]');
    await expect(received).toHaveAttribute("data-variant", "strong");
    await received.click();
    const sheet = page.getByRole("alertdialog");
    await expect(sheet).toContainText(
      `(the task's primary owner) gets "Files received for ${title}: mark it done".`,
    );
    // Alex's file has had no bytes for 18 minutes: not finished, so only Sam's counts (walk N2).
    await expect(sheet).toContainText("1 file is still uploading from Sam.");
    await sheet.getByRole("button", { name: "Files received" }).click();

    await expect(uploads).toHaveAttribute("data-state", "stopped");
    await expect(uploads.locator('[data-slot="status-badge-label"]').first()).toHaveText(
      "All files received",
    );
    const [task] = await serviceSelect<{ state: string }>(`tasks?id=eq.${taskId}&select=state`);
    expect(task!.state).toBe("todo");
    const told = await serviceSelect<{ id: string }>(
      `notifications?kind=eq.upload_files_received&recipient_id=eq.${await memberIdOf(staff.email)}&entity_id=eq.${taskId}&select=id`,
    );
    expect(told).toHaveLength(1);
  });

  test("installed: back closes the uploader's sheet, then ⋯ and Stop's confirm", async ({
    page,
    isMobile,
  }, info) => {
    test.skip(!isMobile, "the installed back gesture is a phone's (375 and 430 px)");
    const title = titleOf(info, "back");
    await removeUploadTasks(title);
    const taskId = await adminTask(title);
    await seedUploaders(taskId, await linkOn(taskId));
    await runInstalled(page);
    await page.goto("/tasks");
    await page.goto(`/tasks/${taskId}`);
    await hydrated(page);
    await cardLive(page);

    await card(page).locator('[data-uploader="Sam"]').click();
    const sheet = page.locator('[data-slot="uploader-sheet"]');
    await expect(sheet).toBeVisible();
    await expectBackStack(page, [{ closes: sheet, url: new RegExp(`/tasks/${taskId}$`) }]);

    await card(page).getByRole("button", { name: "Upload link actions" }).click();
    await page.getByRole("menuitem", { name: "Stop link" }).click();
    const confirm = page.getByRole("alertdialog");
    await expect(confirm).toBeVisible();
    await expectBackStack(page, [
      { closes: confirm, url: new RegExp(`/tasks/${taskId}$`) },
      { url: /\/tasks$/ },
    ]);
  });

  test("installed: ⋯, Stop link, Keep it: one back leaves the task (walk B1)", async ({
    page,
    isMobile,
  }, info) => {
    test.skip(!isMobile, "the installed back gesture is a phone's (375 and 430 px)");
    const title = titleOf(info, "keep it");
    await removeUploadTasks(title);
    const taskId = await adminTask(title);
    await seedUploaders(taskId, await linkOn(taskId));
    await runInstalled(page);
    await page.goto("/tasks");
    await page.goto(`/tasks/${taskId}`);
    await hydrated(page);
    await cardLive(page);

    await card(page).getByRole("button", { name: "Upload link actions" }).click();
    await page.getByRole("menuitem", { name: "Stop link" }).click();
    const confirm = page.getByRole("alertdialog");
    await expect(confirm).toBeVisible();
    await confirm.getByRole("button", { name: "Keep it" }).click();
    await expect(confirm).toHaveCount(0);
    // The menu's and the confirm's entries are gone with them: the next back leaves the task.
    await expectBackStack(page, [{ url: /\/tasks$/ }]);
  });
});

test.describe("the Owner, on their own task", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("All files received also marks it Done: its sheet commits in Forest (ADR-0015)", async ({
    page,
  }, info) => {
    const title = titleOf(info, "own");
    await removeUploadTasks(title);
    const ownerId = await memberIdOf(owner.email);
    const taskId = await rpcAs<string>(owner.email, owner.password, "task_create", {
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
    const linkId = await rpcAs<string>(owner.email, owner.password, "upload_link_create", {
      p_task_id: taskId,
    });
    await seedUploaders(taskId, linkId);
    await openTask(page, taskId);
    await cardLive(page);

    // The task page's own Mark done is this layer's solid action, so the card's is the outline;
    // the sheet it opens commits in Forest, as it marks the task Done.
    const received = page.locator('[data-slot="uploads-received"]');
    await expect(received).toHaveAttribute("data-variant", "secondary");
    await received.click();
    const sheet = page.getByRole("alertdialog");
    await expect(sheet).toContainText(`completes ${title}`);
    await expect(sheet.getByRole("button", { name: "Received, mark Done" })).toHaveAttribute(
      "data-variant",
      "approve",
    );
    await sheet.getByRole("button", { name: "Not yet" }).click();
    await expect(sheet).toBeHidden();
  });
});

test.describe("review 1 (10 Dec 2026)", () => {
  test.use({ storageState: storageStateFor("admin") });

  test("S13: after Make a new link, All files received is there for the files already in", async ({
    page,
  }, info) => {
    const title = titleOf(info, "renewed");
    await removeUploadTasks(title);
    const taskId = await adminTask(title);
    await seedUploaders(taskId, await linkOn(taskId));
    await rpcAs(admin.email, admin.password, "upload_link_renew", { p_task_id: taskId });
    await openTask(page, taskId);
    await cardLive(page);
    await expect(card(page).locator('[data-slot="uploads-earlier"]')).toContainText("Sam");
    await expect(page.locator('[data-slot="uploads-received"]')).toBeVisible();
  });

  test("S15: installed, back closes Make a new link's confirm, then leaves the task", async ({
    page,
    isMobile,
  }, info) => {
    test.skip(!isMobile, "the installed back gesture is a phone's (375 and 430 px)");
    const title = titleOf(info, "renew back");
    await removeUploadTasks(title);
    const taskId = await adminTask(title);
    await linkOn(taskId);
    await runInstalled(page);
    await page.goto("/tasks");
    await page.goto(`/tasks/${taskId}`);
    await hydrated(page);
    await cardLive(page);
    await card(page).getByRole("button", { name: "Upload link actions" }).click();
    await page.getByRole("menuitem", { name: "Make a new link" }).click();
    const confirm = page.getByRole("alertdialog");
    await expect(confirm).toContainText("Make a new link?");
    await expectBackStack(page, [
      { closes: confirm, url: new RegExp(`/tasks/${taskId}$`) },
      { url: /\/tasks$/ },
    ]);
  });
});

test.describe("re-check walk step 9 (10 Dec 2026): the card's menu, its confirm, its way out", () => {
  test.use({ storageState: storageStateFor("admin") });

  for (const [item, out] of [
    ["Stop link", "Keep it"],
    ["Make a new link", "Cancel"],
  ] as const) {
    test(`⋯, ${item}, ${out} by a script's click: one back leaves the task`, async ({
      page,
      isMobile,
    }, info) => {
      test.skip(!isMobile, "the bottom menu and its back are a phone's (375 and 430 px)");
      const title = titleOf(info, `step 9 ${item}`);
      await removeUploadTasks(title);
      const taskId = await adminTask(title);
      await seedUploaders(taskId, await linkOn(taskId));
      // Arrived from the tasks list inside the app, as the walker did.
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
      await hydrated(page);
      await cardLive(page);
      await card(page).getByRole("button", { name: "Upload link actions" }).click();
      await page.getByRole("menuitem", { name: item }).click();
      const confirm = page.getByRole("alertdialog");
      await expect(confirm).toBeVisible();
      // A click a script sends (as an automation tool does): React closes the confirm just after
      // the click's dispatch, and its entry must still be backed out.
      await page.evaluate((label) => {
        const button = [...document.querySelectorAll('[role="alertdialog"] button')].find(
          (one) => one.textContent?.trim() === label,
        );
        (button as HTMLElement | undefined)?.click();
      }, out);
      await expect(confirm).toHaveCount(0);
      await expectBackStack(page, [{ url: /\/tasks$/ }]);
    });
  }
});

test.describe("review 1, the Owner (10 Dec 2026)", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("S15: installed, the late reason's dialog and Erase inside the sheet close with back", async ({
    page,
    isMobile,
  }, info) => {
    test.skip(!isMobile, "the installed back gesture is a phone's (375 and 430 px)");
    const title = titleOf(info, "late back");
    await removeUploadTasks(title);
    const ownerId = await memberIdOf(owner.email);
    const taskId = await rpcAs<string>(owner.email, owner.password, "task_create", {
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
    // Due yesterday, so All files received asks why it is late.
    await serviceUpdate(`tasks?id=eq.${taskId}`, {
      due_at: istInstant(addISTDays(todayIST(), -1), "18:00"),
    });
    const linkId = await rpcAs<string>(owner.email, owner.password, "upload_link_create", {
      p_task_id: taskId,
    });
    await seedUploaders(taskId, linkId);
    await runInstalled(page);
    await page.goto("/tasks");
    await page.goto(`/tasks/${taskId}`);
    await hydrated(page);
    await cardLive(page);

    await page.locator('[data-slot="uploads-received"]').click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog.getByLabel("Why is it late?")).toBeVisible();
    await expectBackStack(page, [{ closes: dialog, url: new RegExp(`/tasks/${taskId}$`) }]);

    await card(page).locator('[data-uploader="Sam"]').click();
    const sheet = page.locator('[data-slot="uploader-sheet"]');
    await sheet.locator('[data-slot="uploader-erase"]').click();
    const erase = page.getByRole("alertdialog");
    await expect(erase).toContainText("Erase this uploader's IP and device details?");
    await expectBackStack(page, [
      { closes: erase, url: new RegExp(`/tasks/${taskId}$`) },
      { closes: sheet, url: new RegExp(`/tasks/${taskId}$`) },
    ]);
  });
});

test.describe("who sees the card", () => {
  test("the Owner sees it on any task; the IP is the Owner's to see", async ({ browser }, info) => {
    await connectDrive();
    const title = titleOf(info, "owner");
    await removeUploadTasks(title);
    const taskId = await adminTask(title);
    const linkId = await linkOn(taskId);
    const u = await serviceInsert<{ id: string }>("upload_uploaders", {
      org_id: await orgId(),
      link_id: linkId,
      task_id: taskId,
      name: "Sam",
      name_key: "sam",
      folder_name: "Sam",
      ip: "203.0.113.7",
      user_agent: "Mozilla/5.0 (Linux; Android 14) Mobile",
      device_label: "phone · Android",
      // A row is shown once its person has a file or a declared batch (walk F4); CI run 48539620041.
      declared_files: 1,
    });
    const context = await browser.newContext({ storageState: storageStateFor("owner") });
    const page = await context.newPage();
    await openTask(page, taskId);
    await cardLive(page);
    await card(page).locator('[data-uploader="Sam"]').click();
    // The browser in words, its full description behind Details (walk, 10 Dec 2026).
    const network = page.locator('[data-slot="uploader-network"]');
    await expect(network).toContainText("IP 203.0.113.7 · Android");
    await expect(network.locator("summary")).toHaveText("Details");
    // Erase is a real button, confirmed by a named red one that says what it removes (ADR-0015).
    const erase = page.locator('[data-slot="uploader-erase"]');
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
    await confirm.getByRole("button", { name: "Keep it" }).click();
    await expect(confirm).toBeHidden();
    expect(u).toBeTruthy();
    await context.close();
  });

  test("Crew on the task see no card and no link", async ({ browser }, info) => {
    await connectDrive();
    const title = titleOf(info, "crew");
    await removeUploadTasks(title);
    const taskId = await adminTask(title);
    await linkOn(taskId);
    const context = await browser.newContext({ storageState: storageStateFor("staff") });
    const page = await context.newPage();
    await openTask(page, taskId);
    await expect(page.locator('[data-slot="task-page"]')).toBeVisible();
    await expect(card(page)).toHaveCount(0);
    await context.close();
  });
});

/**
 * Review 1, S16 (advisor: option (a), with this proof): the card leads Work for the Owner and the
 * task's Admins, and `tasks/[id]/loading.tsx` (which cannot know the role) draws no card. The
 * card's space is in the server's first paint, and the live card that takes over after the page
 * (`UploadsCardLazy`) is the same size, so nothing above or at the card moves when it arrives;
 * Crew, who get no card, see no movement either.
 */
test.describe("review 1, S16: the card arrives without moving the page", () => {
  /** Records, in the page, every layout shift and where things were when the card first showed. */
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
      // Streamed HTML lands hidden first: the card's first paint is when it has a size.
      const card = document.querySelector('[data-slot="uploads-card"]');
      if (!card || card.getBoundingClientRect().height === 0) return;
      store.__first = {
        summary: at("task-summary"),
        tabs: at("task-tabs-band"),
        card: at("uploads-card"),
        stage: at("task-stage"),
      };
      observer.disconnect();
    }).observe(document, { childList: true, subtree: true });
  };

  for (const role of ["owner", "admin"] as const) {
    test(`${role}: the card's first paint is its final place and size`, async ({
      browser,
    }, info) => {
      await connectDrive();
      const title = titleOf(info, `s16 ${role}`);
      await removeUploadTasks(title);
      const taskId = await adminTask(title);
      const linkId = await linkOn(taskId);
      await seedUploaders(taskId, linkId);
      const context = await browser.newContext({ storageState: storageStateFor(role) });
      const page = await context.newPage();
      await page.addInitScript(watch);
      await page.goto(`/tasks/${taskId}`);
      await hydrated(page);
      await cardLive(page);
      const { first, now, shifts } = await page.evaluate(() => {
        const store = window as unknown as {
          __shifts: { value: number; slots: string[] }[];
          __first: Record<string, { top: number; height: number } | null> | null;
          __at: (slot: string) => { top: number; height: number } | null;
        };
        return {
          first: store.__first,
          now: {
            summary: store.__at("task-summary"),
            tabs: store.__at("task-tabs-band"),
            card: store.__at("uploads-card"),
            stage: store.__at("task-stage"),
          },
          shifts: store.__shifts,
        };
      });
      expect(first?.card, "the card is in the first paint").toBeTruthy();
      for (const slot of ["summary", "tabs", "card", "stage"] as const) {
        expect(Math.abs((now[slot]?.top ?? -1) - (first?.[slot]?.top ?? -999)), slot).toBeLessThan(
          1,
        );
      }
      expect(Math.abs((now.card?.height ?? -1) - (first?.card?.height ?? -999))).toBeLessThan(1);
      // No layout shift touches the card or anything around it once the page is there.
      expect(shifts.filter((shift) => shift.value > 0.001)).toEqual([]);
      await context.close();
    });
  }

  test("Crew: no card, and nothing moves", async ({ browser }, info) => {
    await connectDrive();
    const title = titleOf(info, "s16 crew");
    await removeUploadTasks(title);
    const taskId = await adminTask(title);
    const linkId = await linkOn(taskId);
    await seedUploaders(taskId, linkId);
    const context = await browser.newContext({ storageState: storageStateFor("staff") });
    const page = await context.newPage();
    await page.addInitScript(watch);
    await page.goto(`/tasks/${taskId}`);
    await hydrated(page);
    await expect(page.locator('[data-slot="task-stage"]').first()).toBeVisible();
    await expect(card(page)).toHaveCount(0);
    const shifts = await page.evaluate(
      () => (window as unknown as { __shifts: { value: number }[] }).__shifts,
    );
    expect(shifts.filter((shift) => shift.value > 0.001)).toEqual([]);
    await context.close();
  });
});
