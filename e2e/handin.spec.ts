import type { Page, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";

import { encryptToken } from "../src/core/drive/token-crypto";
import { addISTDays, istInstant, systemClock, todayIST } from "../src/core/time";

import { E2E_DRIVE_TOKEN_KEY, FAKE_GOOGLE_URL } from "./fake-google-config";

import {
  expectNoHorizontalScroll,
  hydrated,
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
  USERS,
} from "./helpers";

/**
 * v5.0 Hand in work, the screens (WORKFLOWS §5C; the sample `docs/design/v50-hand-in-sample.html`,
 * approved on autopilot #89 7162602164): the Hand-in panel on the task page for the Crew primary (the
 * open version, Add, Leave out, no Drive link), the reviewer (the version handed in, Open in Drive
 * and the version's folder, Q6), the Mark done sheet's line, the Approvals row's "v1 · 2 files",
 * and Drive needing a reconnect. Files are recorded rows (nothing reaches Google in the run): the
 * upload itself is v4.5's engine's, tested there. The Drive connection is one row per
 * organisation, so this file runs in the serial organisation-wide chain (playwright.config.ts
 * `WORKING_HOURS_SPECS`: 1280, then 375, then 430 px). Leave out's confirm is a layer: installed,
 * back closes it (ARCHITECTURE §14.2).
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

async function taskReady(page: Page) {
  await hydrated(page);
  await expect(page.locator('[data-slot="task-tabs"]')).toHaveAttribute("data-live", /.*/);
}

const card = (page: Page) => page.locator('[data-slot="handin-card"]');

test.describe("the Crew primary", () => {
  test.use({ storageState: storageStateFor("staff") });

  test("the open version: files in Drive, Add, Leave out (back closes its confirm), Mark done's line", async ({
    page,
  }, info) => {
    // The fake Google: Leave out moves a file in Drive to its trash (owner 18 Dec 2026).
    await connectFakeDrive();
    await removeTasksTitled(prefixOf(info));
    const taskId = await handinTask(`${prefixOf(info)}brand reel`);
    await fileInDrive(taskId, "C0041.MP4", 1_900_000_000, staff.email);
    await fileInDrive(taskId, "IMG_2210.HEIC", 3_200_000, staff.email);
    await started(taskId);
    await runInstalled(page);
    await page.goto("/my-day");
    await page.goto(`/tasks/${taskId}`);
    await taskReady(page);

    await expect(card(page).getByRole("heading", { name: "Hand-in" })).toBeVisible();
    await expect(card(page)).toContainText("v1 · not handed in yet");
    await expect(card(page).locator('[data-slot="handin-file"]:visible')).toHaveCount(2);
    await expect(card(page).locator('[data-slot="handin-file"]').first()).toContainText("In Drive");
    // Q6: the Crew never get a Drive link.
    await expect(card(page).locator('[data-slot="handin-open-file"]')).toHaveCount(0);
    await expect(card(page).locator('[data-slot="handin-add"]')).toBeVisible();
    await expectNoHorizontalScroll(page);

    // Leave out: a layer; back closes it and the task stays.
    await card(page).getByRole("button", { name: "Leave out IMG_2210.HEIC" }).click();
    const confirm = page.getByRole("alertdialog", { name: "Leave out IMG_2210.HEIC?" });
    await expect(confirm).toBeVisible();
    await expect(confirm).toContainText("moves to Drive's trash");
    await page.goBack();
    await expect(confirm).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`/tasks/${taskId}$`));

    await card(page).getByRole("button", { name: "Leave out IMG_2210.HEIC" }).click();
    await confirm.getByRole("button", { name: "Move to trash" }).click();
    await expect(confirm).toBeHidden();
    await expect(card(page).locator('[data-slot="handin-file"]:visible')).toHaveCount(1);
    await expect(card(page).locator('[data-slot="handin-show-all"]')).toHaveText("1 left out");
    const [row] = await serviceSelect<{ state: string }>(
      `handin_files?task_id=eq.${taskId}&name=eq.IMG_2210.HEIC&select=state`,
    );
    expect(row?.state).toBe("left_out");

    // Mark done says what is handed in.
    await page.getByRole("button", { name: "Mark done" }).first().click();
    const done = page.getByRole("dialog", { name: "Mark done" });
    await expect(done.locator('[data-slot="handin-done-line"]')).toContainText(
      "Hand-in v1 · 1 file",
    );
    await page.goBack();
    await expect(done).toBeHidden();
  });

  test("Drive needing a reconnect: no Add, the reason, Mark done still works", async ({
    page,
  }, info) => {
    await driveRow("needs_reconnect");
    await removeTasksTitled(prefixOf(info));
    const taskId = await handinTask(`${prefixOf(info)}menu photos`);
    await started(taskId);
    await page.goto(`/tasks/${taskId}`);
    await taskReady(page);
    await expect(card(page).locator('[data-slot="handin-drive-off"]')).toContainText(
      "Handing in files is off until the Owner reconnects Google Drive",
    );
    await expect(card(page).locator('[data-slot="handin-add"]')).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Mark done" }).first()).toBeVisible();
    await driveRow("connected");
  });
});

test.describe("Has hand-in, the Owner's per-type setting", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("turned off in Settings → Task types, its tasks show no Hand-in panel and still mark done", async ({
    page,
    browser,
  }, info) => {
    // v5.0 "Has hand-in" (owner 25 Nov 2026): on for every type to start with; the Owner turns it
    // off for a type with nothing to hand in.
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
    const box = edit.getByRole("checkbox", { name: "Has hand-in" });
    await expect(box).toBeChecked();
    await box.click();
    await edit.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Task type saved")).toBeVisible();
    await expect(row).toContainText("Normal · no hand-in");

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
      await taskReady(crewPage);
      await expect(crewPage.getByRole("button", { name: "Mark done" }).first()).toBeVisible();
      await expect(card(crewPage)).toHaveCount(0);
      await crewPage.getByRole("button", { name: "Mark done" }).first().click();
      const done = crewPage.getByRole("dialog", { name: "Mark done" });
      await expect(done).toBeVisible();
      await expect(done.locator('[data-slot="handin-done-line"]')).toHaveCount(0);
    } finally {
      await crew.close();
      await removeTasksTitled(prefixOf(info));
      await removeTaskTypesNamed(typeName);
    }
  });
});

test.describe("the approving Admin", () => {
  test.use({ storageState: storageStateFor("admin") });

  test("the version handed in: Open in Drive and the folder, and Approvals says v1 · 2 files", async ({
    page,
  }, info) => {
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

    await page.goto(`/tasks/${taskId}`);
    await taskReady(page);
    // v5.0 layout: the Hand-in panel's chip, then the version's own line.
    await expect(card(page)).toContainText("Handed in");
    await expect(card(page).locator('[data-slot="handin-version"]')).toContainText("v1 · ");
    await expect(card(page).locator('[data-slot="handin-version"]')).toContainText("2 files");
    const open = card(page).getByRole("link", { name: "Open C0061.MP4 in Drive" });
    await expect(open).toHaveAttribute("href", /^https:\/\/drive\.google\.com\/file\/d\/e2e-/);
    await expect(open).toHaveAttribute("target", "_blank");
    await expect(card(page).locator('[data-slot="handin-folder-link"]')).toHaveAttribute(
      "href",
      "https://drive.google.com/drive/folders/e2e-folder-v1",
    );
    // A risky type is flagged, never blocked (v4.5 Q13, Q4).
    await expect(
      card(page).locator('[data-slot="handin-file"]', { hasText: "preview.html" }),
    ).toContainText("Check before opening");
    await expect(card(page).locator('[data-slot="handin-add"]')).toHaveCount(0);
    await expectNoHorizontalScroll(page);
    // Request changes lists the version's files to tick for redo (owner 18 Dec 2026), then the reason.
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
});

test.describe("the Crew primary, uploading", () => {
  test.use({ storageState: storageStateFor("staff") });

  test("moving around MaxOff keeps an upload going; back on the task, the card shows it (fake Google)", async ({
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
    await taskReady(page);
    await expect(card(page).locator('[data-slot="handin-add"]')).toBeVisible();
    // A marker that a full reload would wipe.
    await page.evaluate(() => {
      (window as unknown as { __stay?: boolean }).__stay = true;
    });
    await card(page)
      .locator('[data-slot="handin-file-input"]')
      .setInputFiles({
        name: "long-take.mov",
        mimeType: "video/quicktime",
        buffer: Buffer.alloc(size, 7),
      });
    await sawFirst;
    await expect(card(page).locator('[data-slot="handin-keep-open"]')).toBeVisible();

    // Away to another screen inside MaxOff (a client navigation, the app's own link), then the
    // held chunk goes through.
    await page.locator('a[href="/my-day"]:visible').first().click();
    await expect(page).toHaveURL(/\/my-day$/);
    release();
    await expect.poll(() => finished, { message: "the upload finished while away" }).toBe(true);
    expect(received).toBe(size);

    // Back on the task (history back, still a client navigation): the card re-attaches to the
    // running engine and shows the file.
    await page.goBack();
    await taskReady(page);
    await expect(
      card(page).locator('[data-slot="handin-local-file"]', { hasText: "long-take.mov" }),
    ).toHaveAttribute("data-state", "done");
    expect(await page.evaluate(() => (window as unknown as { __stay?: boolean }).__stay)).toBe(
      true,
    );
  });
});

// =============================================================================================
// Owner 18 Dec 2026 (ADR-0010 amendment; WORKFLOWS §5C): Leave out frees the space, one task
// folder with "v‹n› - ‹name›", the files to redo, "Earlier versions". Against the fake Google
// (e2e/fake-google.ts): real sessions, real trash and moves, and refusals to retry.
// =============================================================================================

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

/** Adds files through the Hand-in panel's own picker and waits until each says In Drive. */
async function addThroughPanel(page: Page, files: { name: string; bytes: number }[]) {
  const input = card(page).locator('[data-slot="handin-file-input"]');
  await expect(input).toHaveCount(1);
  await input.setInputFiles(
    files.map((file) => ({
      name: file.name,
      mimeType: "image/jpeg",
      buffer: Buffer.alloc(file.bytes, file.name.length),
    })),
  );
}

/**
 * The live channel never opens on this page. A notification's live event (this task's own "New
 * task" can arrive a second late) re-reads the page, and a re-read that lands as the file starts
 * swaps the local row for the server's: what these tests check is the local row itself.
 */
async function withoutLiveUpdates(page: Page) {
  await page.routeWebSocket(/\/realtime\/v1\//, () => {});
}

async function inDrive(page: Page, name: string) {
  await expect(
    card(page).locator('[data-slot="handin-file"]', { hasText: name }).first(),
  ).toContainText("In Drive", { timeout: 20_000 });
}

test.describe("Leave out frees the space (owner 18 Dec, fake Google)", () => {
  test.use({ storageState: storageStateFor("staff") });

  test("one task folder, v1 - names; Leave out trashes, Put back restores, a refused trash is tried again", async ({
    page,
  }, info) => {
    await connectFakeDrive();
    await removeTasksTitled(prefixOf(info));
    const taskId = await handinTask(`${prefixOf(info)}trash`);
    await started(taskId);
    await page.goto(`/tasks/${taskId}`);
    await taskReady(page);

    await addThroughPanel(page, [
      { name: "photo1.jpg", bytes: 1200 },
      { name: "photo2.jpg", bytes: 1300 },
    ]);
    await inDrive(page, "v1 - photo1.jpg");
    await inDrive(page, "v1 - photo2.jpg");
    // One task folder: the files sit straight in it, named with their version; no v1 folder.
    const state = await fakeState();
    expect(state.files.map((f) => f.name)).toEqual(
      expect.arrayContaining(["v1 - photo1.jpg", "v1 - photo2.jpg"]),
    );
    expect(state.files.some((f) => f.name === "v1")).toBe(false);
    const one = await fakeFile("v1 - photo1.jpg");
    const two = await fakeFile("v1 - photo2.jpg");
    expect(one?.parents).toEqual(two?.parents);

    // Leave out a file in Drive: a red confirm, then Drive's trash.
    const row = card(page).locator('[data-slot="handin-file"]', { hasText: "v1 - photo2.jpg" });
    await row.getByRole("button", { name: "Leave out v1 - photo2.jpg" }).click();
    const confirm = page.getByRole("alertdialog", { name: "Leave out v1 - photo2.jpg?" });
    await expect(confirm).toContainText("moves to Drive's trash");
    await confirm.getByRole("button", { name: "Move to trash" }).click();
    await expect(
      page.locator("[data-sonner-toast]", {
        hasText: "Moved to Drive's trash. It can be restored there for 30 days.",
      }),
    ).toBeVisible();
    await expect.poll(async () => (await fakeFile("v1 - photo2.jpg"))?.trashed).toBe(true);

    // Put back, from the left-out list.
    await card(page).locator('[data-slot="handin-show-all"]').click();
    const left = card(page).locator('[data-slot="handin-file"]', { hasText: "v1 - photo2.jpg" });
    await expect(left.locator('[data-slot="handin-file-note"]')).toHaveText(
      "Moved to Drive's trash. It can be restored there for 30 days.",
    );
    await left.getByRole("button", { name: "Put back v1 - photo2.jpg" }).click();
    await expect.poll(async () => (await fakeFile("v1 - photo2.jpg"))?.trashed).toBe(false);
    await inDrive(page, "v1 - photo2.jpg");

    // Drive refuses the next trash: the file is kept, the row says so, Try again trashes it.
    await fakeGoogle("patch-fail/1");
    const again = card(page).locator('[data-slot="handin-file"]', { hasText: "v1 - photo2.jpg" });
    await again.getByRole("button", { name: "Leave out v1 - photo2.jpg" }).click();
    await page
      .getByRole("alertdialog", { name: "Leave out v1 - photo2.jpg?" })
      .getByRole("button", { name: "Move to trash" })
      .click();
    await expect(page.getByText(/Drive didn't move it to the trash/).first()).toBeVisible();
    expect((await fakeFile("v1 - photo2.jpg"))?.trashed).toBe(false);
    const failed = card(page).locator('[data-slot="handin-file"]:visible', {
      hasText: "v1 - photo2.jpg",
    });
    await expect(failed.locator('[data-slot="handin-file-note"]')).toHaveText(
      "Drive didn't move it to the trash yet.",
    );
    await failed.getByRole("button", { name: "Try again for v1 - photo2.jpg" }).click();
    await expect.poll(async () => (await fakeFile("v1 - photo2.jpg"))?.trashed).toBe(true);
    const [record] = await serviceSelect<{
      state: string;
      trashed_at: string | null;
      cleanup: string | null;
    }>(`handin_files?task_id=eq.${taskId}&name=eq.photo2.jpg&select=state,trashed_at,cleanup`);
    expect(record).toMatchObject({ state: "left_out", cleanup: null });
    expect(record?.trashed_at).not.toBeNull();
    expect((await fakeState()).files.find((f) => f.name === "v1 - photo1.jpg")?.trashed).toBe(
      false,
    );
  });

  test("Leave out while uploading stops it at once: the session is cancelled, nothing is kept, it never starts again", async ({
    page,
  }, info) => {
    test.skip(
      (page.viewportSize()?.width ?? 0) < 768,
      "once, at 1280: the same calls at every width",
    );
    await connectFakeDrive();
    await removeTasksTitled(prefixOf(info));
    const taskId = await handinTask(`${prefixOf(info)}cancel`);
    await started(taskId);
    await page.goto(`/tasks/${taskId}`);
    await taskReady(page);
    // A slow line: the 6 MB file is still on its way when it is left out.
    await fakeGoogle(`rate/${200 * 1024}`);
    await addThroughPanel(page, [{ name: "big.jpg", bytes: 6 * 1024 * 1024 }]);
    await expect
      .poll(async () => (await fakeState()).sessions.some((s) => s.name === "v1 - big.jpg"))
      .toBe(true);
    // Staying on the page (the owner's re-walk, 19 Dec: the adder's own row had no Leave out): the
    // row on its way has its Leave out. Its session is open at Google before the answer reaches the
    // page, so wait for the row to know its file (data-known): only then does Leave out confirm.
    // Once the card lists the file "Uploading", the adder hides its own row (v4.7.0, one row per
    // file) and the card's row carries the same Leave out, so either is the file's one row (CI run
    // 50492976015 shard 13: a re-read before the tap left it waiting for a row correctly gone).
    const row = card(page)
      .locator(
        '[data-slot="handin-local-file"][data-state="uploading"][data-known], [data-slot="handin-file"][data-state="uploading"]',
        { hasText: "big.jpg" },
      )
      .filter({ visible: true });
    await row.getByRole("button", { name: /^Leave out (v1 - )?big\.jpg$/ }).click();
    const confirm = page.getByRole("alertdialog", { name: /Leave out/ });
    await expect(confirm).toContainText("If it already reached Drive, it goes to Drive's trash");
    // One row for the file at every moment (the Owner's re-check, 19 Dec 2026: for about 1.5 s it
    // showed twice, "Uploading" and "Left out"): counted on every frame for 3 s from the tap.
    const most = page.evaluate(async () => {
      const rows = () =>
        [
          ...document.querySelectorAll(
            '[data-slot="handin-local-file"], [data-slot="handin-file"]',
          ),
        ].filter((row) => row.textContent?.includes("big.jpg") && row.checkVisibility()).length;
      let highest = 0;
      const end = performance.now() + 3000;
      while (performance.now() < end) {
        highest = Math.max(highest, rows());
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      return highest;
    });
    await confirm.getByRole("button", { name: "Stop and leave out" }).click();
    expect(await most).toBeLessThanOrEqual(1);
    await expect.poll(async () => (await fakeState()).cancelled).toContain("v1 - big.jpg");
    await fakeGoogle("rate/0");
    // Nothing kept, and the engine never opened a second session for it.
    await page.waitForTimeout(1500);
    const after = await fakeState();
    expect(after.files.some((f) => f.name.includes("big.jpg"))).toBe(false);
    expect(after.sessions.filter((s) => s.name === "v1 - big.jpg")).toHaveLength(0);
    const rows = await serviceSelect<{ state: string; cleanup: string | null }>(
      `handin_files?task_id=eq.${taskId}&select=state,cleanup`,
    );
    expect(rows).toEqual([{ state: "left_out", cleanup: null }]);
    // Out of the list being sent, and counted as left out (F4).
    await expect(
      card(page).locator('[data-slot="handin-local-file"]', { hasText: "big.jpg" }),
    ).toHaveCount(0);
    await expect(card(page).locator('[data-slot="handin-show-all"]')).toHaveText("1 left out");
    // A finish call that still arrives changes nothing in Drive.
    const [left] = await serviceSelect<{ id: string }>(
      `handin_files?task_id=eq.${taskId}&select=id`,
    );
    const folder = (await fakeState()).files.find((f) => f.id.startsWith("folder-"));
    const late = await page.request.post("/api/handin/finish", {
      data: { fileId: left!.id, driveFileId: folder!.id, localMd5: null },
      headers: { origin: new URL(page.url()).origin },
    });
    expect(await late.json()).toMatchObject({ ok: true, data: { state: "failed" } });
    expect((await fakeState()).files.filter((f) => f.trashed)).toEqual([]);
  });

  test("a refused Put back can be tapped again; a file gone from Drive stays left out, says so, and the task is marked done without it", async ({
    page,
  }, info) => {
    test.skip((page.viewportSize()?.width ?? 0) < 768, "once, at 1280");
    await connectFakeDrive();
    await removeTasksTitled(prefixOf(info));
    const taskId = await handinTask(`${prefixOf(info)}emptied`);
    await started(taskId);
    await page.goto(`/tasks/${taskId}`);
    await taskReady(page);
    await addThroughPanel(page, [
      { name: "kept.jpg", bytes: 1400 },
      { name: "gone.jpg", bytes: 1500 },
    ]);
    await inDrive(page, "v1 - kept.jpg");
    await inDrive(page, "v1 - gone.jpg");
    const row = card(page).locator('[data-slot="handin-file"]:visible', {
      hasText: "v1 - gone.jpg",
    });
    const leaveOut = async () => {
      await row.getByRole("button", { name: "Leave out v1 - gone.jpg" }).click();
      await page
        .getByRole("alertdialog", { name: "Leave out v1 - gone.jpg?" })
        .getByRole("button", { name: "Move to trash" })
        .click();
      await expect.poll(async () => (await fakeFile("v1 - gone.jpg"))?.trashed).toBe(true);
    };
    const note = row.locator('[data-slot="handin-file-note"]');
    const putBack = row.getByRole("button", { name: "Put back v1 - gone.jpg" });
    const toast = (text: string) => page.locator("[data-sonner-toast]", { hasText: text });

    // Drive refuses once: nothing changed, and Put back is still there.
    await leaveOut();
    await card(page).locator('[data-slot="handin-show-all"]').click();
    await fakeGoogle("patch-fail/1");
    await putBack.click();
    await expect(toast("Tap Put back to try again.")).toBeVisible();
    await expect(note).toHaveText("Drive didn't put it back.");
    await putBack.click();
    await expect.poll(async () => (await fakeFile("v1 - gone.jpg"))?.trashed).toBe(false);
    await inDrive(page, "v1 - gone.jpg");

    // Left out again, then somebody empties Drive's trash: there is nothing to put back.
    await leaveOut();
    await fakeGoogle(`remove/${(await fakeFile("v1 - gone.jpg"))!.id}`);
    await expect(card(page).locator('[data-slot="handin-show-all"]')).toBeVisible();
    if (!(await putBack.isVisible())) {
      await card(page).locator('[data-slot="handin-show-all"]').click();
    }
    await putBack.click();
    await expect(toast("is no longer in Drive, so it stays left out.")).toBeVisible();
    await expect(note).toHaveText("No longer in Drive, so it stays left out.");
    await expect(row.getByRole("button")).toHaveCount(0);

    // Added again on the same page, as the message says: a new file of the version.
    await expect(card(page).locator('[data-slot="handin-progress"]')).toContainText("1 of 1");
    await addThroughPanel(page, [{ name: "gone.jpg", bytes: 1500 }]);
    await inDrive(page, "v1 - gone (2).jpg");
    await expect(card(page).locator('[data-slot="handin-progress"]')).toContainText("2 of 2");
    await expect(note).toHaveText("No longer in Drive, so it stays left out.");

    // And the task is marked done with the two files that are there.
    await page.getByRole("button", { name: "Mark done" }).first().click();
    const done = page.getByRole("dialog", { name: "Mark done" });
    await expect(done.locator('[data-slot="handin-done-line"]')).toContainText(
      "Hand-in v1 · 2 files",
    );
    await done.getByRole("button", { name: "Mark done", exact: true }).click();
    await expect
      .poll(async () =>
        serviceSelect<{ state: string }>(`tasks?id=eq.${taskId}&select=state`).then(
          ([task]) => task?.state,
        ),
      )
      .toBe("submitted");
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
    await taskReady(page);
    await fakeGoogle("daily-limit/on");
    await addThroughPanel(page, [
      { name: "one.jpg", bytes: 1600 },
      { name: "two.jpg", bytes: 1700 },
    ]);
    const band = card(page).locator('[data-slot="handin-keep-open"]');
    await expect(band).toHaveAttribute("data-hold", "daily_limit", { timeout: 15_000 });
    await expect(band).toContainText(
      "Paused by Google's daily upload limit. Keep MaxOff open: the files carry on by themselves when Google allows it.",
    );
    const waiting = (name: string) =>
      card(page)
        .locator('[data-slot="handin-local-file"]:visible, [data-slot="handin-file"]:visible', {
          hasText: name,
        })
        .first();
    await expect(waiting("one.jpg")).toContainText("Waiting");
    await expect(waiting("two.jpg")).toContainText("Waiting");
    await expectNoHorizontalScroll(page);
    // Still part of the hand-in: Mark done waits for them, as for any file on its way.
    const rows = await serviceSelect<{ state: string }>(
      `handin_files?task_id=eq.${taskId}&select=state`,
    );
    expect(new Set(rows.map((row) => row.state))).toEqual(new Set(["uploading"]));

    // One is left out while it waits.
    await waiting("two.jpg")
      .getByRole("button", { name: /^Leave out (v1 - )?two\.jpg$/ })
      .click();
    await page
      .getByRole("alertdialog", { name: /Leave out/ })
      .getByRole("button", { name: "Stop and leave out" })
      .click();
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
    await expect(band).toHaveCount(0);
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
  /**
   * How each stands. Asked until it is so where a file was sent: the page says "In Drive" as soon as
   * Google has the file, and the server hears it a moment later.
   */
  const states = async (taskId: string) =>
    (await recorded(taskId)).map((file) => `${file.name} ${file.state}`);
  /** The hand-in files the fake Drive holds (its folders have other names). */
  const driveNames = async () =>
    (await fakeState()).files.map((file) => file.name).filter((name) => name.startsWith("v1 - "));

  test("a file left out on another device while it waits for Google stays out; chosen again, it goes", async ({
    page,
  }, info) => {
    test.skip(
      (page.viewportSize()?.width ?? 0) < 768,
      "once, at 1280: the same calls at every width",
    );
    await connectFakeDrive();
    await removeTasksTitled(prefixOf(info));
    const taskId = await handinTask(`${prefixOf(info)}elsewhere`);
    await started(taskId);
    await page.clock.install();
    await page.goto(`/tasks/${taskId}`);
    await taskReady(page);
    await fakeGoogle("daily-limit/on");
    await addThroughPanel(page, [
      { name: "stays-out.jpg", bytes: 1600 },
      { name: "again.jpg", bytes: 1700 },
    ]);
    const band = card(page).locator('[data-slot="handin-keep-open"]');
    await expect(band).toHaveAttribute("data-hold", "daily_limit", { timeout: 15_000 });
    await expect.poll(async () => (await recorded(taskId)).length).toBe(2);
    for (const { id } of await recorded(taskId)) {
      await rpcAs(staff.email, staff.password, "handin_file_left_out", { p_file_id: id });
    }

    // Back on this device, the page reads it, and one of the two is chosen again.
    await page.clock.fastForward("00:31");
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(card(page).locator('[data-slot="handin-show-all"]')).toHaveText("2 left out");
    await addThroughPanel(page, [{ name: "again.jpg", bytes: 1700 }]);

    await fakeGoogle("daily-limit/off");
    await page.clock.fastForward("15:30");
    // A new file of the version, so with a name of its own.
    await inDrive(page, "again (2).jpg");
    await expect(band).toHaveCount(0);
    expect(await driveNames()).toEqual(["v1 - again (2).jpg"]);
    await expect
      .poll(async () => (await states(taskId)).sort())
      .toEqual(["again.jpg done", "again.jpg left_out", "stays-out.jpg left_out"]);
  });

  test("left out as it asks Google once more after a wait: it stays out", async ({
    page,
  }, info) => {
    test.skip(
      (page.viewportSize()?.width ?? 0) < 768,
      "once, at 1280: the same calls at every width",
    );
    await connectFakeDrive();
    await removeTasksTitled(prefixOf(info));
    const taskId = await handinTask(`${prefixOf(info)}asks again`);
    await started(taskId);
    await page.clock.install();
    await page.goto(`/tasks/${taskId}`);
    await taskReady(page);
    await fakeGoogle("daily-limit/on");
    await addThroughPanel(page, [{ name: "late.jpg", bytes: 1600 }]);
    const band = card(page).locator('[data-slot="handin-keep-open"]');
    await expect(band).toHaveAttribute("data-hold", "daily_limit", { timeout: 15_000 });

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
    await card(page)
      .getByRole("button", { name: /^Leave out (v1 - )?late\.jpg$/ })
      .first()
      .click();
    await page
      .getByRole("alertdialog", { name: /Leave out/ })
      .getByRole("button", { name: "Stop and leave out" })
      .click();
    await expect.poll(async () => (await recorded(taskId))[0]?.state).toBe("left_out");
    const answer = page.waitForResponse("**/api/handin/start");
    deliver();
    await (await answer).finished();

    // An hour later Google allows it, and another file goes: the one left out doesn't.
    await fakeGoogle("daily-limit/off");
    await page.clock.fastForward("01:00:30");
    await addThroughPanel(page, [{ name: "next.jpg", bytes: 1700 }]);
    await inDrive(page, "next.jpg");
    await expect(band).toHaveCount(0);
    expect(await driveNames()).toEqual(["v1 - next.jpg"]);
    await expect.poll(() => states(taskId)).toEqual(["late.jpg left_out", "next.jpg done"]);
  });

  test("left out on another device in the middle of its upload: it stops and stays out", async ({
    page,
    browser,
  }, info) => {
    test.skip(
      (page.viewportSize()?.width ?? 0) < 768,
      "once, at 1280: the same calls at every width",
    );
    await connectFakeDrive();
    await removeTasksTitled(prefixOf(info));
    const taskId = await handinTask(`${prefixOf(info)}half way`);
    await started(taskId);
    await page.goto(`/tasks/${taskId}`);
    await taskReady(page);
    // A slow line, and a file of two chunks: the first is on its way when the file is left out.
    await fakeGoogle(`rate/${200 * 1024}`);
    await addThroughPanel(page, [{ name: "half.jpg", bytes: 9 * 1024 * 1024 }]);
    await expect
      .poll(async () => (await fakeState()).sessions.some((s) => s.name === "v1 - half.jpg"))
      .toBe(true);

    const otherDevice = await browser.newContext({ storageState: storageStateFor("staff") });
    const other = await otherDevice.newPage();
    await other.goto(`/tasks/${taskId}`);
    await taskReady(other);
    await card(other).getByRole("button", { name: "Leave out v1 - half.jpg" }).click();
    await other
      .getByRole("alertdialog", { name: /Leave out/ })
      .getByRole("button", { name: "Stop and leave out" })
      .click();
    await expect.poll(async () => (await fakeState()).cancelled).toContain("v1 - half.jpg");
    await otherDevice.close();
    await fakeGoogle("rate/0");

    // Here the next chunk finds its session gone: the page asks for the file again, and hears that
    // it was left out.
    await expect(card(page).locator('[data-slot="handin-show-all"]')).toHaveText("1 left out", {
      timeout: 20_000,
    });
    await expect(card(page).locator('[data-slot="handin-keep-open"]')).toHaveCount(0);
    expect(await driveNames()).toEqual([]);
    expect(await states(taskId)).toEqual(["half.jpg left_out"]);
  });

  test("Leave out from the list's own Uploading row: the file shows once at every moment, then counts as left out", async ({
    page,
  }, info) => {
    test.skip(
      (page.viewportSize()?.width ?? 0) < 768,
      "once, at 1280: the same calls at every width",
    );
    await connectFakeDrive();
    await removeTasksTitled(prefixOf(info));
    const taskId = await handinTask(`${prefixOf(info)}listed`);
    await started(taskId);
    await page.goto(`/tasks/${taskId}`);
    await taskReady(page);
    // A slow line: the small file lands first and the page re-reads, so the list shows the big one
    // "Uploading" (the Owner's re-check, 19 Dec 2026, where it then showed twice for a moment).
    await fakeGoogle(`rate/${200 * 1024}`);
    await addThroughPanel(page, [
      { name: "small.jpg", bytes: 64 * 1024 },
      { name: "big.jpg", bytes: 6 * 1024 * 1024 },
    ]);
    const listed = card(page).locator('[data-slot="handin-file"]', { hasText: "big.jpg" });
    await expect(listed).toContainText("Uploading", { timeout: 20_000 });
    await listed.getByRole("button", { name: "Leave out v1 - big.jpg" }).click();
    const confirm = page.getByRole("alertdialog", { name: /Leave out/ });
    await expect(confirm).toContainText("If it already reached Drive, it goes to Drive's trash");
    const most = page.evaluate(async () => {
      const rows = () =>
        [
          ...document.querySelectorAll(
            '[data-slot="handin-local-file"], [data-slot="handin-file"]',
          ),
        ].filter((row) => row.textContent?.includes("big.jpg") && row.checkVisibility()).length;
      let highest = 0;
      const end = performance.now() + 3000;
      while (performance.now() < end) {
        highest = Math.max(highest, rows());
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      return highest;
    });
    // Google answers the server's stop slowly, as on a real line: the page's re-read comes late.
    await fakeGoogle("slow/1500");
    await confirm.getByRole("button", { name: "Stop and leave out" }).click();
    // The row says "Left out" from the tap, not when the page re-reads it about 2 s later (the
    // Owner's re-check, 19 Dec 2026).
    await expect(
      listed.locator('[data-status] [data-slot="status-badge-label"]').first(),
    ).toHaveText("Left out", {
      timeout: 500,
    });
    // And its Leave out goes with it (the Owner's check, 19 Dec 2026: it stayed about 1.8 s).
    // (The element itself: the open confirm hides the page from the accessibility tree.)
    await expect(listed.locator('[data-slot="handin-leave-out"]')).toHaveCount(0, {
      timeout: 500,
    });
    expect(await most).toBeLessThanOrEqual(1);
    await fakeGoogle("slow/0");
    await expect.poll(async () => (await fakeState()).cancelled).toContain("v1 - big.jpg");
    await fakeGoogle("rate/0");
    // Out of the list being sent (its "Left out" row waits folded under "1 left out").
    await expect(
      card(page)
        .locator('[data-slot="handin-local-file"], [data-slot="handin-file"]', {
          hasText: "big.jpg",
        })
        .filter({ visible: true }),
    ).toHaveCount(0);
    await expect(card(page).locator('[data-slot="handin-show-all"]')).toHaveText("1 left out");
  });

  test("the row's Leave out is one button from adding to sending: a tap as the server answers is never lost", async ({
    page,
  }, info) => {
    test.skip(
      (page.viewportSize()?.width ?? 0) < 768,
      "once, at 1280: the same calls at every width",
    );
    await connectFakeDrive();
    await removeTasksTitled(prefixOf(info));
    const taskId = await handinTask(`${prefixOf(info)}onebutton`);
    await started(taskId);
    await withoutLiveUpdates(page);
    await page.goto(`/tasks/${taskId}`);
    await taskReady(page);
    // The start answer is on its way; the row's Leave out is already there.
    await fakeGoogle("slow/1500");
    await fakeGoogle(`rate/${200 * 1024}`);
    await addThroughPanel(page, [{ name: "swap.jpg", bytes: 6 * 1024 * 1024 }]);
    const early = card(page).locator('[data-slot="handin-local-file"]:not([data-known])', {
      hasText: "swap.jpg",
    });
    const before = await early.getByRole("button", { name: "Leave out swap.jpg" }).elementHandle();
    await fakeGoogle("slow/0");
    const known = card(page).locator('[data-slot="handin-local-file"][data-known]', {
      hasText: "swap.jpg",
    });
    await expect(known).toHaveCount(1);
    // The same button, not a new one put in its place as the file id arrived (the Owner's check,
    // 19 Dec 2026: a tap at that instant opened nothing).
    const after = await known.getByRole("button", { name: "Leave out swap.jpg" }).elementHandle();
    expect(await before!.evaluate((node, other) => node === other && node.isConnected, after)).toBe(
      true,
    );
    // Known now: it asks first.
    await known.getByRole("button", { name: "Leave out swap.jpg" }).click();
    const confirm = page.getByRole("alertdialog", { name: /Leave out/ });
    await confirm.getByRole("button", { name: "Stop and leave out" }).click();
    await expect.poll(async () => (await fakeState()).cancelled).toContain("v1 - swap.jpg");
    await fakeGoogle("rate/0");
  });

  test("Leave out before the file is known stops it at once, without a confirm: left out, nothing kept, no second session", async ({
    page,
  }, info) => {
    test.skip(
      (page.viewportSize()?.width ?? 0) < 768,
      "once, at 1280: the same calls at every width",
    );
    await connectFakeDrive();
    await removeTasksTitled(prefixOf(info));
    const taskId = await handinTask(`${prefixOf(info)}early`);
    await started(taskId);
    await withoutLiveUpdates(page);
    await page.goto(`/tasks/${taskId}`);
    await taskReady(page);
    // A slow network: every Google call answers late, so the start answer is still on its way.
    await fakeGoogle("slow/2500");
    await addThroughPanel(page, [{ name: "early.jpg", bytes: 1024 * 1024 }]);
    const row = card(page).locator('[data-slot="handin-local-file"]:not([data-known])', {
      hasText: "early.jpg",
    });
    await row.getByRole("button", { name: "Leave out early.jpg" }).click();
    // Nothing has been sent yet, so it stops at once: no confirm.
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
    await expect(
      card(page).locator('[data-slot="handin-local-file"]', { hasText: "early.jpg" }),
    ).toHaveCount(0);
    await expect(card(page).locator('[data-slot="handin-show-all"]')).toHaveText("1 left out");
  });

  /**
   * The owner's re-walk (19 Dec): a file left out while it still read "Uploading" had finished at
   * Google; the whole file stayed in Drive. Two orders, both against the fake Google, the browser's
   * finish call held back so the server still has the file as uploading.
   */
  async function finishedButUnknown(page: Page, taskId: string, name: string) {
    let finishBody: string | null = null;
    await page.route("**/api/handin/finish", async (route) => {
      finishBody = route.request().postData();
      await route.abort();
    });
    await page.goto(`/tasks/${taskId}`);
    await taskReady(page);
    await addThroughPanel(page, [{ name, bytes: 3000 }]);
    await expect
      .poll(async () => (await fakeState()).sessions.find((s) => s.name === `v1 - ${name}`)?.done)
      .toBe(true);
    await expect.poll(() => finishBody).not.toBeNull();
    await page.unroute("**/api/handin/finish");
    // A fresh page: this device no longer sends it; the server still has it as uploading.
    await page.reload();
    await taskReady(page);
    return finishBody as unknown as string;
  }

  async function leaveOutServerRow(page: Page, name: string) {
    const row = card(page).locator('[data-slot="handin-file"][data-state="uploading"]', {
      hasText: name,
    });
    await row.getByRole("button", { name: /Leave out/ }).click();
    await page
      .getByRole("alertdialog", { name: /Leave out/ })
      .getByRole("button", { name: "Stop and leave out" })
      .click();
  }

  test("left out after it finished at Google: the file goes to the trash, never 'nothing kept'", async ({
    page,
  }, info) => {
    test.skip((page.viewportSize()?.width ?? 0) < 768, "once, at 1280");
    await connectFakeDrive();
    await removeTasksTitled(prefixOf(info));
    const taskId = await handinTask(`${prefixOf(info)}finished`);
    await started(taskId);
    await finishedButUnknown(page, taskId, "done.jpg");
    await leaveOutServerRow(page, "done.jpg");
    await expect(
      page.locator("[data-sonner-toast]", {
        hasText: "Moved to Drive's trash. It can be restored there for 30 days.",
      }),
    ).toBeVisible();
    await expect.poll(async () => (await fakeFile("v1 - done.jpg"))?.trashed).toBe(true);
    const [record] = await serviceSelect<{ state: string; trashed_at: string | null }>(
      `handin_files?task_id=eq.${taskId}&select=state,trashed_at`,
    );
    expect(record?.state).toBe("left_out");
    expect(record?.trashed_at).not.toBeNull();
  });

  test("the last chunk lands while the cancel is on its way, then the late finish call: still trashed", async ({
    page,
  }, info) => {
    test.skip((page.viewportSize()?.width ?? 0) < 768, "once, at 1280");
    await connectFakeDrive();
    await removeTasksTitled(prefixOf(info));
    const taskId = await handinTask(`${prefixOf(info)}race`);
    await started(taskId);
    const finishBody = await finishedButUnknown(page, taskId, "race.jpg");
    // Somebody put the same file into that folder by hand: never taken for MaxOff's own.
    const landed = (await fakeFile("v1 - race.jpg"))!;
    const twin = { id: "by-hand", name: landed.name, size: landed.size, parents: landed.parents };
    await fakeGoogle(`add/${encodeURIComponent(JSON.stringify(twin))}`);
    // Google answers the status question as if still open: the Worker cancels, then checks the
    // folder and finds the file that landed.
    await fakeGoogle(`status-incomplete/${encodeURIComponent("v1 - race.jpg")}`);
    await leaveOutServerRow(page, "race.jpg");
    await expect.poll(async () => (await fakeState()).cancelled).toContain("v1 - race.jpg");
    await expect.poll(async () => (await fakeFile("v1 - race.jpg"))?.trashed).toBe(true);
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
    expect((await fakeFile("v1 - race.jpg"))?.trashed).toBe(true);
  });

  test("Google forgot the session and two files share its name and size: nothing trashed, 'check Drive'", async ({
    page,
  }, info) => {
    test.skip((page.viewportSize()?.width ?? 0) < 768, "once, at 1280");
    await connectFakeDrive();
    await removeTasksTitled(prefixOf(info));
    const taskId = await handinTask(`${prefixOf(info)}unsure`);
    await started(taskId);
    await finishedButUnknown(page, taskId, "dup.jpg");
    // The session forgotten (so the folder is asked), and a second file with the same name and size.
    await fakeGoogle(`forget-finished/${encodeURIComponent("v1 - dup.jpg")}`);
    await fakeGoogle(`copy/${encodeURIComponent("v1 - dup.jpg")}`);
    await leaveOutServerRow(page, "dup.jpg");
    await expect(page.locator("[data-sonner-toast]", { hasText: "Check Drive" })).toBeVisible();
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
    const row = card(page).locator('[data-slot="handin-file"]:visible', { hasText: "dup.jpg" });
    await expect(row.locator('[data-slot="handin-file-note"]')).toContainText("Check Drive");
    await expect(row.getByRole("button", { name: /Try again/ })).toHaveCount(0);
  });
});

test.describe("the files to redo and Earlier versions (owner 18 Dec, fake Google)", () => {
  test.use({ storageState: storageStateFor("admin") });

  test("the reviewer ticks a file; the Crew read it; the next hand-in moves it into Earlier versions (a refused move is retried)", async ({
    page,
    browser,
  }, info) => {
    await connectFakeDrive();
    await removeTasksTitled(prefixOf(info));
    const taskId = await handinTask(`${prefixOf(info)}redo`);
    await started(taskId);
    // The Crew add two photos through the panel and mark it done.
    const crew = await browser.newContext({ storageState: storageStateFor("staff") });
    const crewPage = await crew.newPage();
    await crewPage.goto(`/tasks/${taskId}`);
    await taskReady(crewPage);
    await addThroughPanel(crewPage, [
      { name: "photo1.jpg", bytes: 1100 },
      { name: "photo3.jpg", bytes: 1400 },
    ]);
    await inDrive(crewPage, "v1 - photo1.jpg");
    await inDrive(crewPage, "v1 - photo3.jpg");
    await rpcAs(staff.email, staff.password, "task_submit_done", { task_id: taskId, note: "v1" });

    // The approving Admin: Request changes lists v1's files to tick.
    const phone = (page.viewportSize()?.width ?? 0) < 768;
    if (phone) await runInstalled(page);
    await page.goto(`/tasks/${taskId}`);
    await taskReady(page);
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

    // The Crew see it named, and marked on v1; they redo it as v2 and mark it done.
    await crewPage.reload();
    await taskReady(crewPage);
    await expect(card(crewPage)).toContainText("Redo: v1 - photo3.jpg");
    await addThroughPanel(crewPage, [{ name: "photo3.jpg", bytes: 1500 }]);
    await inDrive(crewPage, "v2 - photo3.jpg");
    await rpcAs(staff.email, staff.password, "task_submit_done", { task_id: taskId });
    await crew.close();

    // Drive refuses the first move: the file stays, the panel says it is on its way; the next
    // look moves it into "Earlier versions".
    await fakeGoogle("patch-fail/1");
    await page.goto(`/tasks/${taskId}`);
    await taskReady(page);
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
      await taskReady(page);
      const earlier = (await fakeState()).files.find((f) => f.name === "Earlier versions");
      expect(earlier).toBeTruthy();
      expect((await fakeFile("v1 - photo3.jpg"))?.parents).toEqual([earlier!.id]);
    }).toPass({ timeout: 20_000 });
    // The task folder's top is the final set: v1 - photo1 and v2 - photo3.
    const top = (await fakeFile("v1 - photo1.jpg"))?.parents;
    expect((await fakeFile("v2 - photo3.jpg"))?.parents).toEqual(top);
    await page.reload();
    await taskReady(page);
    await page.locator('[data-slot="handin-version-option"]', { hasText: "v1" }).click();
    const moved = card(page).locator('[data-slot="handin-file"]:visible', {
      hasText: "v1 - photo3.jpg",
    });
    await expect(moved).toContainText("Redone in v2");
    await expect(moved.locator('[data-slot="handin-file-note"]')).toHaveText(
      'In "Earlier versions"',
    );
    await expect(card(page).locator('[data-slot="handin-folder-link"]').first()).toHaveText(
      /Open the folder in Drive/,
    );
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
    test.skip((page.viewportSize()?.width ?? 0) < 768, "once, at 1280");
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
      await taskReady(page);
      await addThroughPanel(page, [{ name: "theirs.jpg", bytes: 1500 }]);
      await inDrive(page, "v1 - theirs.jpg");
      const read = () =>
        serviceSelect<{ state: string; on_behalf_of: string; left_out_by: string | null }>(
          `handin_files?task_id=eq.${taskId}&select=state,on_behalf_of,left_out_by`,
        );
      expect(await read()).toEqual([
        { state: "done", on_behalf_of: freelancerId, left_out_by: null },
      ]);
      await card(page)
        .locator('[data-slot="handin-file"]:visible', { hasText: "theirs.jpg" })
        .getByRole("button", { name: /^Leave out/ })
        .click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Move to trash" }).click();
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
