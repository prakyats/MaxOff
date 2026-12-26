import { createHash } from "node:crypto";

import type { APIRequestContext, Browser, Page, TestInfo } from "@playwright/test";

import { encryptToken } from "../src/core/drive/token-crypto";
import { addISTDays, istInstant, systemClock, todayIST } from "../src/core/time";
import { E2E_DRIVE_TOKEN_KEY, FAKE_GOOGLE_URL } from "./fake-google-config";
import { expect, test } from "./fixtures";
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
  serviceRest,
  serviceSelect,
  serviceUpdate,
  storageStateFor,
  taskTypeId,
  uploadsReady,
  USERS,
} from "./helpers";

/**
 * Paste a Drive link (v5.5, WORKFLOWS §5D; the window and the card's rows approved by the owner): the link looked at
 * as it is pasted, what it can answer, its copy on the card and in the panel, and what each role sees of it. The
 * copier itself, story by story, is `drive-copy.spec.ts`; here the real every-minute route runs behind the page. It
 * needs the studio's Drive connection, one row per organisation, so it runs in the serial organisation-wide chain
 * (`WORKING_HOURS_SPECS`, playwright.config.ts). The pretend Google holds somebody else's folders.
 */
test.describe.configure({ mode: "serial" });

const owner = USERS.owner;
const admin = USERS.admin;
const crew = USERS.staff;
const CRON_SECRET = process.env.CRON_SECRET ?? "e2e-only-cron-secret-not-used-anywhere-else";
const ACCOUNT = "fake-account";
const FOLDER = "application/vnd.google-apps.folder";
const GB = 1024 ** 3;
const prefixOf = (info: TestInfo) => `PL ${info.project.name} `;

const steer = async (what: string, arg?: Record<string, unknown> | string | number) =>
  (
    await fetch(
      `${FAKE_GOOGLE_URL}/__fake/${what}${arg === undefined ? "" : `/${encodeURIComponent(typeof arg === "object" ? JSON.stringify(arg) : arg)}`}`,
    )
  ).json();

async function orgId(): Promise<string> {
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  return org!.id;
}

/** The studio's Drive, connected with permission for all of it, to the pretend Google; the copier runs. */
async function connectDrive(): Promise<void> {
  await steer("reset");
  await serviceDelete("drive_folders?id=not.is.null");
  await serviceDelete("drive_folder_claims?account_sub=not.is.null");
  await serviceDelete("drive_account?org_id=not.is.null");
  // The Owner hears of a full Drive once a day, whichever link it was: each story is a new day.
  await serviceDelete("notifications?kind=like.drive_link_*");
  const now = systemClock().toISOString();
  await serviceInsert("drive_account", {
    org_id: await orgId(),
    google_email: "studio-drive-test@example.com",
    google_sub: ACCOUNT,
    refresh_token_encrypted: await encryptToken("fake-refresh", E2E_DRIVE_TOKEN_KEY),
    state: "connected",
    scopes: ["https://www.googleapis.com/auth/drive"],
    connected_by: await memberIdOf(owner.email),
    connected_at: now,
    quota_total_bytes: 2_000_000_000_000,
    quota_used_bytes: 1_000_000_000_000,
    quota_checked_at: now,
    copier_ran_at: now,
  });
  await serviceInsert("drive_folders", {
    org_id: await orgId(),
    account_sub: ACCOUNT,
    kind: "root",
    drive_folder_id: "fake-root",
    name: "MaxOff",
  });
}

/** How full the studio's Drive is, at Google and as MaxOff last read it. */
async function driveUsed(bytes: number): Promise<void> {
  await steer("used", bytes);
  await serviceUpdate("drive_account?org_id=not.is.null", { quota_used_bytes: bytes });
}

let made = 0;
type Item = {
  parents?: string[];
  size?: number;
  open?: boolean;
  canCopy?: boolean;
  mimeType?: string;
};
/** Somebody else's file or folder at Google, open to anyone with its link unless it says not. */
async function theirs(name: string, item: Item = {}): Promise<string> {
  made += 1;
  const id = `theirs-${String(made).padStart(6, "0")}-${name.replace(/\W/g, "").slice(0, 20)}`;
  const size = item.size ?? 1_000 + made;
  await steer("add", {
    id,
    name,
    owner: "other",
    open: true,
    size,
    md5: createHash("md5").update(`${name}${size}`).digest("hex"),
    parents: [],
    ...item,
  });
  return id;
}
/** A folder of `files` clips, `locked` of them with copying turned off. */
async function shoot(name: string, files: number, locked = 0, item: Item = {}): Promise<string> {
  const folder = await theirs(name, { mimeType: FOLDER, size: 0, ...item });
  for (let index = 1; index <= files; index += 1)
    await theirs(`clip_${index}.mov`, { parents: [folder], canCopy: index > locked });
  return folder;
}
const folderUrl = (id: string) => `https://drive.google.com/drive/folders/${id}?usp=sharing`;
const fileUrl = (id: string) => `https://drive.google.com/file/d/${id}/view?usp=sharing`;

/** A task the Owner gives the seeded Crew member, the seeded Admin approving it, started. */
async function crewTask(info: TestInfo, name: string): Promise<string> {
  const crewId = await memberIdOf(crew.email);
  const id = await rpcAs<string>(owner.email, owner.password, "task_create", {
    title: `${prefixOf(info)}${name}`,
    description: null,
    task_type_id: await taskTypeId("Normal"),
    client_id: null,
    priority: "medium",
    due_at: istInstant(addISTDays(todayIST(), 3), "18:00"),
    assignee_ids: [crewId],
    primary_owner_id: crewId,
    approving_admin_id: await memberIdOf(admin.email),
  });
  await rpcAs(crew.email, crew.password, "task_acknowledge", { task_id: id });
  await rpcAs(crew.email, crew.password, "task_start", { task_id: id });
  return id;
}

/** A pasted link as it stands in the middle of its copy, or after it; `items` weren't copied. */
async function linkRow(
  taskId: string,
  patch: Record<string, unknown> = {},
  items: { name: string; kind?: string; reason: string }[] = [],
): Promise<string> {
  made += 1;
  const crewId = await memberIdOf(crew.email);
  const now = systemClock().toISOString();
  const org = await orgId();
  const { id } = await serviceInsert<{ id: string }>("drive_links", {
    org_id: org,
    task_id: taskId,
    version: 1,
    pasted_by: crewId,
    source_id: `seeded-link-${String(made).padStart(6, "0")}`,
    kind: "folder",
    name: "Shoot day 1",
    state: "copying",
    started_at: now,
    started_by: crewId,
    account_sub: ACCOUNT,
    drive_id: `seeded-copy-${made}-${taskId.slice(0, 8)}`,
    drive_name: "v1 - Shoot day 1",
    parent_drive_id: "fake-root",
    rounds_done: 1,
    files_total: 118,
    folders_total: 4,
    bytes_total: Math.round(64.2 * GB),
    files_copied: 34,
    bytes_copied: Math.round(18.2 * GB),
    next_at: null,
    ...patch,
  });
  for (const [index, item] of items.entries())
    await serviceInsert("drive_link_items", {
      org_id: org,
      link_id: id,
      kind: item.kind ?? "file",
      source_id: `seeded-item-${made}-${index}`,
      name: item.name,
      state: "refused",
      reason: item.reason,
    });
  return id;
}

/** Files of the Crew member's that are in Drive already. */
async function fileInDrive(taskId: string, files = 1): Promise<void> {
  const who = await memberIdOf(crew.email);
  const org = await orgId();
  const response = await serviceRest("handin_files", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(
      Array.from({ length: files }, (_, index) => ({
        org_id: org,
        task_id: taskId,
        version: 1,
        added_by: who,
        name: `photo ${index + 1}.jpg`,
        relative_path: "",
        size_bytes: 1_000_000,
        state: "done",
        account_sub: ACCOUNT,
        drive_file_id: `seeded-${taskId.slice(0, 8)}-${index + 1}`,
        done_at: systemClock().toISOString(),
        check_kind: "size_only",
      })),
    ),
  });
  expect(response.ok, await response.text()).toBe(true);
}

/** Who was told that the studio's Drive is too full. */
async function toldOfRoom(): Promise<string[]> {
  const told = await serviceSelect<{ recipient_id: string }>(
    "notifications?kind=eq.drive_link_no_room&select=recipient_id",
  );
  const ownerId = await memberIdOf(owner.email);
  return told.map((one) => (one.recipient_id === ownerId ? owner.email : one.recipient_id));
}

/** The every-minute job, once, as the Worker's timer calls it. */
async function minute(request: APIRequestContext): Promise<void> {
  const response = await request.post("/api/cron/drive-copy", {
    headers: { authorization: `Bearer ${CRON_SECRET}` },
    timeout: 60_000,
  });
  expect(response.ok(), await response.text()).toBe(true);
}
/** The page reads a copy again every 10 seconds; what follows from it is there soon after. */
const READ_AGAIN = { timeout: 15_000 };

const place = (page: Page) => page.locator('[data-slot="uploads-place"]');
const row = (page: Page) => place(page).locator('[data-slot="uploads-drive-link"]');
const wordOf = (page: Page) => row(page).locator('[data-slot="row-state"]');
const asked = (page: Page) => page.locator('[data-slot="uploads-choice"]');
const paste = (page: Page) => page.locator('[data-slot="uploads-paste"]');
const box = (page: Page) => page.getByLabel("Drive link", { exact: true });
const found = (page: Page) => paste(page).locator('[data-slot="uploads-found"]');
const startButton = (page: Page) => paste(page).locator('[data-slot="uploads-start-copy"]');
const tick = (page: Page) => paste(page).getByLabel("All files are in this folder");
const panel = (page: Page) => page.locator('[data-slot="uploads-details"]');
const detail = (page: Page) => panel(page).locator('[data-slot="uploads-drive-link-details"]');
const doneDialog = (page: Page) => page.locator('[data-slot="task-done-dialog"]');
const toastSaying = (page: Page, text: string) =>
  page.locator("[data-sonner-toast]", { hasText: text }).first();

async function openTask(page: Page, taskId: string): Promise<void> {
  await page.goto(`/tasks/${taskId}`);
  await uploadsReady(page);
}
/** The box to paste into, by the taps a person makes. */
async function openPaste(page: Page): Promise<void> {
  await place(page).locator('[data-slot="uploads-button"]').click();
  await asked(page).getByRole("button", { name: "Paste a Drive link" }).click();
  await expect(box(page)).toBeVisible();
}
/** The whole link at once, as a paste is. */
const pasteText = (page: Page, text: string) => box(page).fill(text);

async function openPanel(page: Page): Promise<void> {
  await row(page).locator("button.pressable-row").click();
  await expect(panel(page)).toBeVisible();
  await animationsSettled(page);
}
async function openMarkDone(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Mark done", exact: true }).click();
  await expect(doneDialog(page)).toBeVisible();
}
async function as(browser: Browser, role: SessionRole): Promise<Page> {
  const context = await browser.newContext({ storageState: storageStateFor(role) });
  return context.newPage();
}
/** Rules that don't change with the width are proven once. */
const wide = (page: Page) => (page.viewportSize()?.width ?? 0) >= 768;
const wideInfo = (info: TestInfo) => info.project.name === "working-hours";
/** Every tap's request takes this long to be answered, as on a slow line. */
const slowLine = (page: Page, ms: number) =>
  page.route("**/tasks/*", async (route) => {
    if (route.request().method() === "POST") await new Promise((go) => setTimeout(go, ms));
    await route.continue().catch(() => undefined);
  });
/** Nobody waits for it any more: Try again was taken, not only tapped. */
const notStuck = (linkId: string) =>
  expect
    .poll(async () => {
      const [one] = await serviceSelect<{ stuck_at: string | null }>(
        `drive_links?id=eq.${linkId}&select=stuck_at`,
      );
      return one?.stuck_at;
    })
    .toBeNull();
const isAmber = async (page: Page) =>
  (await wordOf(page).getAttribute("class"))?.includes("text-attention") ?? false;

test.beforeEach(async ({}, info) => {
  await connectDrive();
  await removeTasksTitled(prefixOf(info));
});
test.afterAll(async ({}, info) => {
  await serviceDelete("drive_folders?id=not.is.null");
  await serviceDelete("drive_folder_claims?account_sub=not.is.null");
  await serviceDelete("drive_account?org_id=not.is.null");
  await removeTasksTitled(prefixOf(info));
});

test.describe("the Crew", () => {
  test.use({ storageState: storageStateFor("staff") });

  test("paste, look, tick, copy: the row fills by itself, and Mark done waits for it", async ({
    page,
    request,
  }, info) => {
    const day = await shoot("Shoot day 1", 3);
    const taskId = await crewTask(info, "whole");
    await openTask(page, taskId);
    await expect(place(page)).toContainText("Upload your files, or paste a Drive link.");
    await place(page).getByRole("button", { name: "Uploads" }).click();
    // Two ways: the Crew never make an upload link.
    await expect(asked(page).locator('[data-slot="uploads-way"]')).toHaveCount(2);
    await asked(page).getByRole("button", { name: "Paste a Drive link" }).click();
    await expect(startButton(page)).toBeDisabled();
    await pasteText(page, folderUrl(day));

    // It is looked at as soon as it is there, and turns into what it is.
    await expect(found(page)).toContainText("Shoot day 1");
    await expect(found(page)).toContainText("3 files");
    await expect(startButton(page)).toHaveText("Copy 3 files");
    await expect(startButton(page)).toBeDisabled();
    await tick(page).click();
    await expectNoHorizontalScroll(page);
    await startButton(page).click();
    await expect(asked(page)).toBeHidden();
    await expect(toastSaying(page, "Copying 3 files. You can close MaxOff.")).toBeVisible();
    await expect(wordOf(page)).toHaveText("0 of 3 copied");

    await openMarkDone(page);
    const waits = "Shoot day 1 is still copying. Wait for it, or leave it out.";
    await expect(doneDialog(page).getByRole("status")).toHaveText(waits);
    await doneDialog(page).getByRole("button", { name: "Mark done" }).click();
    await expect(doneDialog(page)).toContainText(waits);
    expect(
      (await serviceSelect<{ state: string }>(`tasks?id=eq.${taskId}&select=state`))[0]!.state,
    ).toBe("in_progress");
    await doneDialog(page).getByRole("button", { name: "Cancel" }).click();

    // Nobody reloads: the card reads the copy itself, and a finished one says nothing more.
    await minute(request);
    await expect(wordOf(page)).toHaveText("3 files · In Drive", READ_AGAIN);
    await openMarkDone(page);
    await expect(doneDialog(page).getByRole("status")).toHaveCount(0, READ_AGAIN);
    await expect(doneDialog(page)).toContainText("3 files");

    // Nothing moves any more, and the page says what the card says: neither is read again.
    await page.waitForLoadState("networkidle");
    const reads: string[] = [];
    page.on("request", (one) => {
      const headers = one.headers();
      if (
        one.url().includes("/api/handin/versions") ||
        (headers.rsc && !headers["next-router-prefetch"])
      )
        reads.push(one.url());
    });
    await page.waitForTimeout(5_000);
    expect(reads).toEqual([]);
  });

  test("a link that isn't one, and one that is typed: said under the box, asked of nobody", async ({
    page,
  }, info) => {
    const file = await theirs("drone.mp4", { size: 12_000_000 });
    await openTask(page, await crewTask(info, "not a link"));
    await openPaste(page);
    for (const [text, said] of [
      ["https://we.tl/t-4KqSample", "This isn't a Google Drive link."],
      [
        "https://drive.google.com/drive/my-drive",
        "This opens a Drive page, not one file or folder.",
      ],
      [
        `${fileUrl("a".repeat(20))} ${fileUrl("b".repeat(20))}`,
        "There is more than one link here.",
      ],
    ] as const) {
      await pasteText(page, text);
      await expect(paste(page).getByRole("alert")).toContainText(said);
      await expect(startButton(page)).toBeDisabled();
      await box(page).fill("");
      await expect(paste(page).getByRole("alert")).toHaveCount(0);
    }
    // Nothing of these was put on the task.
    await expect(row(page)).toHaveCount(0);

    // Typed letter by letter, half a link is no mistake; Enter or the button has it looked at.
    await box(page).pressSequentially(fileUrl(file));
    await expect(paste(page).getByRole("alert")).toHaveCount(0);
    await expect(startButton(page)).toHaveText("Look at it");
    await box(page).press("Enter");
    await expect(found(page)).toContainText("drone.mp4");
    // One file needs no tick.
    await expect(tick(page)).toHaveCount(0);
    await expect(startButton(page)).toBeEnabled();
    await expect(startButton(page)).toHaveText("Copy the file");
  });

  test("a private link: ask the sender, check again once it opens, or have it copied by itself", async ({
    page,
    context,
    isMobile,
  }, info) => {
    const day = await shoot("Shoot day 2", 2, 0, { open: false });
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    // A phone's share sheet can't be opened by a test: what it is given is kept instead.
    await page.addInitScript(() => {
      const shared: string[] = [];
      Object.assign(window, { shared });
      navigator.share = async (data) => void shared.push(data?.text ?? "");
    });
    const taskId = await crewTask(info, "private");
    await openTask(page, taskId);
    await openPaste(page);
    await pasteText(page, folderUrl(day));
    await expect(found(page)).toContainText("This link is private");
    // Not even its name is known.
    await expect(paste(page)).not.toContainText("Shoot day 2");

    await paste(page).getByRole("button", { name: "Ask the sender" }).click();
    const message = isMobile
      ? await page.evaluate(() => (window as unknown as { shared: string[] }).shared[0])
      : await page.evaluate(() => navigator.clipboard.readText());
    expect(message).toContain('"Anyone with the link"');
    expect(message).toContain(day);

    await steer("change", { id: day, open: true });
    await paste(page).getByRole("button", { name: "Check again" }).click();
    await expect(found(page)).toContainText("Shoot day 2");
    await expect(found(page)).toContainText("2 files");

    // Taken out, nothing of it stays: it was never started.
    await paste(page).getByRole("button", { name: "Take this link out" }).click();
    await expect(box(page)).toBeVisible();
    await expect(box(page)).toHaveValue("");

    // Another one, closed too: started now, it is copied once it opens.
    const later = await shoot("Shoot day 3", 2, 0, { open: false });
    await pasteText(page, folderUrl(later));
    await expect(found(page)).toContainText("This link is private");
    await tick(page).click();
    await startButton(page).click();
    await expect(toastSaying(page, "It's copied once it opens.")).toBeVisible();
    await expect(wordOf(page)).toHaveText("Private");
    expect(await isAmber(page)).toBe(true);
    await expect(place(page)).not.toContainText("left out");
  });

  test("what can't be copied is said before the copy: some of it, all of it, or no room", async ({
    page,
  }, info) => {
    const mixed = await shoot("Mixed day", 5, 2);
    const stock = await theirs("stock.mov", { canCopy: false, size: 3_000_000 });
    const big = await theirs("archive.zip", { size: 20 * GB });
    await openTask(page, await crewTask(info, "cannot"));
    await openPaste(page);

    await pasteText(page, folderUrl(mixed));
    await expect(paste(page)).toContainText("2 of them can't be copied.");
    await expect(startButton(page)).toHaveText("Copy 3 files");
    await paste(page).getByRole("button", { name: "See which" }).click();
    const which = paste(page).locator('[data-slot="uploads-not-copied"]');
    await expect(which.getByRole("listitem")).toHaveCount(2);
    await expect(which).toContainText("clip_1.mov");
    await expect(which).toContainText("Its owner turned copying off");
    await paste(page).getByRole("button", { name: "Take this link out" }).click();

    await pasteText(page, fileUrl(stock));
    await expect(found(page)).toContainText("Its owner turned copying off");
    await expect(startButton(page)).toHaveText("Copy when it's allowed");
    await paste(page).getByRole("button", { name: "Take this link out" }).click();

    // A tenth of the studio's Drive always stays free: refused at once, and the Owner is told.
    await driveUsed(1_790_000_000_000);
    await pasteText(page, fileUrl(big));
    await expect(paste(page)).toContainText(
      "No room in the studio's Drive. The Owner has been told.",
    );
    await expect(startButton(page)).toHaveCount(0);
    expect(await toldOfRoom()).toEqual([owner.email]);
    // Room was made.
    await driveUsed(1_000_000_000_000);
    await paste(page).getByRole("button", { name: "Try again" }).click();
    await expect(startButton(page)).toHaveText("Copy the file");
  });

  test("Google takes its time: a link that doesn't fit is never offered to be copied", async ({
    page,
  }, info) => {
    test.skip(!wide(page), "once, at 1280: no width changes it");
    const big = await theirs("archive.zip", { size: 20 * GB });
    await openTask(page, await crewTask(info, "slow space"));
    await openPaste(page);
    await driveUsed(1_790_000_000_000);
    // Longer than the page waits between two reads: one falls after it was counted and before Google has said how
    // much room there is.
    await steer("slow", 2500);
    await pasteText(page, fileUrl(big));
    await expect(paste(page)).toContainText("No room in the studio's Drive.", { timeout: 20_000 });
  });

  test("closing the window loses nothing: the row says it isn't copied yet, and opens it again", async ({
    page,
  }, info) => {
    const day = await shoot("Shoot day 4", 2);
    await openTask(page, await crewTask(info, "later"));
    await openPaste(page);
    await pasteText(page, folderUrl(day));
    await expect(found(page)).toContainText("Shoot day 4");
    await asked(page).getByRole("button", { name: "Close" }).click();
    await expect(asked(page)).toBeHidden();
    await expect(wordOf(page)).toHaveText("2 files · Not copied yet");
    expect(await isAmber(page)).toBe(true);
    await openMarkDone(page);
    await expect(doneDialog(page).getByRole("status")).toHaveText(
      "Shoot day 4 hasn't been copied yet. Copy it, or leave it out.",
    );
    await doneDialog(page).getByRole("button", { name: "Cancel" }).click();

    await row(page).getByRole("button", { name: "Copy Shoot day 4" }).click();
    await expect(found(page)).toContainText("Shoot day 4");
    // Straight at the link: there is no question to go back to.
    await expect(paste(page).getByRole("button", { name: "Back" })).toHaveCount(0);
    await tick(page).click();
    await startButton(page).click();
    await expect(wordOf(page)).toHaveText("0 of 2 copied");

    // The same link again is the one that is there, never a second.
    await openPaste(page);
    await pasteText(page, folderUrl(day));
    await expect(paste(page).getByRole("button", { name: "Done" })).toBeVisible();
    await paste(page).getByRole("button", { name: "Done" }).click();
    await expect(row(page)).toHaveCount(1);
  });

  test("✕ asks once a copy has begun; what was left out can be put back", async ({
    page,
    request,
  }, info) => {
    const day = await shoot("Shoot day 5", 2);
    const taskId = await crewTask(info, "leave out");
    await openTask(page, taskId);
    await openPaste(page);
    await pasteText(page, folderUrl(day));
    await tick(page).click();
    await startButton(page).click();
    await expect(asked(page)).toBeHidden();
    await minute(request);
    await expect(wordOf(page)).toHaveText("2 files · In Drive", READ_AGAIN);

    await row(page).getByRole("button", { name: "Leave out Shoot day 5" }).click();
    const question = page.getByRole("alertdialog", { name: "Leave out Shoot day 5?" });
    await expect(question).toContainText("What was copied goes to Drive's trash.");
    await question.getByRole("button", { name: "Keep it" }).click();
    await expect(row(page)).toHaveCount(1);
    const leaveItOut = async () => {
      await row(page).getByRole("button", { name: "Leave out Shoot day 5" }).click();
      await question.getByRole("button", { name: "Leave it out" }).click();
      await expect(row(page)).toHaveCount(0);
    };
    // Google answers as across a real network, so Drive has the copy in its trash a moment after ✕. Only then
    // can it come back, and only then does the message offer it.
    await steer("slow", 1000);
    await leaveItOut();
    await toastSaying(page, "Shoot day 5 left out")
      .getByRole("button", { name: "Put back" })
      .click(READ_AGAIN);
    // Said once it is so, not at the tap.
    await expect(toastSaying(page, "Shoot day 5 is back")).toBeVisible(READ_AGAIN);
    expect(await row(page).count()).toBe(1);
    await steer("slow", 0);
    await expect(wordOf(page)).toHaveText("2 files · In Drive", READ_AGAIN);
    // Mark done knows it too: nothing is being put back any more.
    await openMarkDone(page);
    await expect(doneDialog(page).getByRole("status")).toHaveCount(0, READ_AGAIN);
    await expect(doneDialog(page)).toContainText("2 files");
    await doneDialog(page).getByRole("button", { name: "Cancel" }).click();

    await leaveItOut();
    const out = place(page).locator('[data-slot="uploads-left-out"]');
    await expect(out).toContainText("1 left out");
    await out.getByRole("button").click();
    await panel(page).getByRole("button", { name: "Put back Shoot day 5" }).click(READ_AGAIN);
    await minute(request);
    await expect(detail(page)).toContainText("2 files", READ_AGAIN);
    await expect(panel(page).locator('[data-slot="uploads-left-out-link"]')).toHaveCount(0);
  });

  test("a copy that waits, stopped or left something behind says so, and what helps", async ({
    page,
  }, info) => {
    const taskId = await crewTask(info, "trouble");
    const id = await linkRow(taskId, { problem: "daily_limit" });
    await openTask(page, taskId);
    await expect(wordOf(page)).toHaveText("34 of 118 · Paused by Google's daily limit");
    // It carries on by itself: nothing to do, and no colour.
    expect(await isAmber(page)).toBe(false);
    await openPanel(page);
    await expect(detail(page)).toContainText("34 of 118 files · 18.2 of 64.2 GB · You");
    await expect(detail(page)).toContainText("It carries on by itself.");
    await expect(detail(page).getByRole("button", { name: "Try again" })).toHaveCount(0);

    await serviceUpdate(`drive_links?id=eq.${id}`, {
      problem: null,
      stuck_at: systemClock().toISOString(),
    });
    await openTask(page, taskId);
    await expect(wordOf(page)).toHaveText("34 of 118 · Stuck");
    expect(await isAmber(page)).toBe(true);
    await openMarkDone(page);
    // It holds nobody up, and says what goes in.
    await expect(doneDialog(page)).toContainText(
      "Shoot day 1: 34 of 118 files are copied. Only those are handed in.",
    );
    await doneDialog(page).getByRole("button", { name: "Cancel" }).click();
    await openPanel(page);
    await detail(page).getByRole("button", { name: "Try again" }).click();
    await notStuck(id);
    await expect(detail(page).getByRole("button", { name: /^Try/ })).toHaveCount(0);

    await linkRow(
      taskId,
      {
        name: "Shoot day 2",
        state: "partly",
        files_total: 5,
        files_copied: 3,
        files_refused: 2,
        not_open: 1,
        done_at: systemClock().toISOString(),
      },
      [
        { name: "A004_C012.MP4", reason: "copy_off" },
        { name: "Shot list", kind: "shortcut", reason: "shortcut" },
      ],
    );
    await openTask(page, taskId);
    const partly = row(page).filter({ hasText: "Shoot day 2" });
    await expect(partly).toContainText("3 files in Drive · 3 not copied");
    await partly.locator("button.pressable-row").click();
    const more = detail(page).filter({ hasText: "Shoot day 2" });
    await more.getByRole("button", { name: "See which" }).click();
    await expect(more).toContainText("A004_C012.MP4");
    await expect(more).toContainText("A shortcut, not a file");
    await expect(more).toContainText("1 more isn't open to anyone with the link.");
    await expectNoHorizontalScroll(page);
  });

  test("a link that has begun: ✕ in the window only makes room for another", async ({
    page,
  }, info) => {
    test.skip(!wide(page), "once, at 1280: no width changes it");
    const taskId = await crewTask(info, "begun");
    const source = "seeded-begun-000000001";
    const id = await linkRow(taskId, {
      state: "done",
      files_copied: 118,
      bytes_copied: Math.round(64.2 * GB),
      done_at: systemClock().toISOString(),
      source_id: source,
    });
    await openTask(page, taskId);
    await openPaste(page);
    await pasteText(page, folderUrl(source));
    await expect(paste(page).getByRole("button", { name: "Done" })).toBeVisible();
    await paste(page).getByRole("button", { name: "Paste another link" }).click();
    await expect(box(page)).toBeFocused();
    await asked(page).getByRole("button", { name: "Close" }).click();
    await expect(wordOf(page)).toHaveText("118 files · In Drive");
    const [still] = await serviceSelect<{ state: string }>(`drive_links?id=eq.${id}&select=state`);
    expect(still?.state).toBe("done");
  });

  test("the last row taken out in the panel: neither it nor the window comes back by itself", async ({
    page,
  }, info) => {
    test.skip(!wide(page), "once, at 1280: no width changes it");
    const cut = await theirs("Shortcut to day 7", {
      mimeType: "application/vnd.google-apps.shortcut",
      size: 0,
    });
    const day = await shoot("Shoot day 7", 2);
    await openTask(page, await crewTask(info, "only a shortcut"));
    await openPaste(page);
    await pasteText(page, fileUrl(cut));
    await expect(found(page)).toContainText("A shortcut, not the folder");
    await asked(page).getByRole("button", { name: "Close" }).click();
    await openPanel(page);
    await detail(page)
      .getByRole("button", { name: /^Leave out/ })
      .click();
    await expect(place(page)).toHaveAttribute("data-empty", "");
    await expect(panel(page)).toHaveCount(0);
    await openPaste(page);
    await pasteText(page, folderUrl(day));
    await expect(found(page)).toContainText("Shoot day 7");
    await expect(row(page)).toHaveCount(1);
    await expect(panel(page)).toHaveCount(0);
  });

  test("counted, and then the room goes: it is still offered, and refused when it is copied", async ({
    page,
    request,
  }, info) => {
    test.skip(!wide(page), "once, at 1280: no width changes it");
    const big = await theirs("Big day", { mimeType: FOLDER, size: 0 });
    for (const name of ["a.mov", "b.mov"]) await theirs(name, { parents: [big], size: 20 * GB });
    const taskId = await crewTask(info, "room goes");
    await openTask(page, taskId);
    await openPaste(page);
    await pasteText(page, folderUrl(big));
    await expect(startButton(page)).toHaveText("Copy 2 files");
    await asked(page).getByRole("button", { name: "Close" }).click();
    await driveUsed(1_790_000_000_000);
    await openTask(page, taskId);
    await expect(wordOf(page)).toHaveText("2 files · Not copied yet");
    await row(page).getByRole("button", { name: "Copy Big day" }).click();
    await tick(page).click();
    await startButton(page).click();
    await expect(asked(page)).toBeHidden();
    await minute(request);
    await expect(wordOf(page)).toContainText("No room", READ_AGAIN);
    expect(await toldOfRoom()).toEqual([owner.email]);
  });

  test("on a slow line: one ✕ takes one link, and a window opened again stays open", async ({
    page,
  }, info) => {
    test.skip(!wide(page), "once, at 1280: no width changes it");
    const taskId = await crewTask(info, "slow line");
    const counted = { state: "ready", started_at: null, started_by: null, files_copied: 0 };
    const nothing = { bytes_copied: 0, drive_id: null, drive_name: null, parent_drive_id: null };
    for (const name of ["Day 1", "Day 2", "Day 3"])
      await linkRow(taskId, { ...counted, ...nothing, name });
    await openTask(page, taskId);
    await expect(row(page)).toHaveCount(3);
    await slowLine(page, 900);
    const cross = row(page).first().getByRole("button", { name: "Leave out Day 1" });
    const at = (await cross.boundingBox())!;
    const [x, y] = [at.x + at.width / 2, at.y + at.height / 2];
    await page.mouse.dblclick(x, y);
    await page.waitForTimeout(450);
    await page.mouse.click(x, y);
    // The list moves up under the finger with the answer: the next link's ✕ is there now.
    await expect(row(page)).toHaveCount(2);
    await page.mouse.click(x, y);
    await page.waitForTimeout(1200);
    await expect(row(page)).toHaveCount(2);
    expect(
      await serviceSelect<{ name: string }>(
        `drive_links?task_id=eq.${taskId}&state=eq.left_out&select=name`,
      ),
    ).toEqual([{ name: "Day 1" }]);

    // Started, closed by hand before the answer, opened again for another link: that one stays.
    await row(page).first().getByRole("button", { name: "Copy Day 2" }).click();
    await tick(page).click();
    await startButton(page).click();
    await asked(page).getByRole("button", { name: "Close" }).click();
    await expect(asked(page)).toBeHidden();
    await openPaste(page);
    await expect(toastSaying(page, "Copying 118 files")).toBeVisible();
    await page.waitForTimeout(300);
    await expect(box(page)).toBeVisible();
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });

  test("Drive goes while the page is open: Mark done waits for nothing, and says what goes in half", async ({
    page,
  }, info) => {
    test.skip(!wide(page), "once, at 1280: no width changes it");
    const taskId = await crewTask(info, "half way");
    await linkRow(taskId);
    await openTask(page, taskId);
    await expect(wordOf(page)).toHaveText("34 of 118 copied");
    await serviceUpdate("drive_account?org_id=not.is.null", { state: "needs_reconnect" });
    await expect(wordOf(page)).toHaveText("34 of 118 · Paused", READ_AGAIN);
    await openMarkDone(page);
    await expect(doneDialog(page).locator('[data-slot="uploads-done-short"]')).toHaveText(
      "Shoot day 1: 34 of 118 files are copied. Only those are handed in.",
      READ_AGAIN,
    );
    await expect(doneDialog(page).getByRole("status")).toHaveCount(0);
  });

  test("looked at again and still private: Mark done waits for nothing, however often it is tried", async ({
    page,
  }, info) => {
    test.skip(!wide(page), "once, at 1280: no width changes it");
    const day = await shoot("Shoot day 6", 2, 0, { open: false });
    await openTask(page, await crewTask(info, "still private"));
    await openPaste(page);
    await pasteText(page, folderUrl(day));
    await expect(found(page)).toContainText("This link is private");
    await asked(page).getByRole("button", { name: "Close" }).click();
    for (let time = 0; time < 2; time += 1) {
      await openPanel(page);
      const again = detail(page).getByRole("button", { name: "Check again" });
      await again.click();
      await expect(again).toBeEnabled();
      await expect(detail(page)).toContainText("MaxOff looks again every day.");
      await page.keyboard.press("Escape");
      await expect(panel(page)).toBeHidden();
      await openMarkDone(page);
      await expect(doneDialog(page).locator('[data-slot="uploads-done-short"]')).toHaveText(
        "Nothing of the Drive link is copied, so it isn't handed in.",
        READ_AGAIN,
      );
      await expect(doneDialog(page).getByRole("status")).toHaveCount(0);
      await doneDialog(page).getByRole("button", { name: "Cancel" }).click();
    }
  });

  test("somebody else has started it since: ✕ asks first, as for any copy", async ({
    page,
  }, info) => {
    test.skip(!wide(page), "once, at 1280: no width changes it");
    const day = await shoot("Shoot day 8", 2);
    const taskId = await crewTask(info, "two people");
    await openTask(page, taskId);
    await openPaste(page);
    await pasteText(page, folderUrl(day));
    await expect(found(page)).toContainText("Shoot day 8");
    await asked(page).getByRole("button", { name: "Close" }).click();
    await expect(wordOf(page)).toHaveText("2 files · Not copied yet");
    const link = async () =>
      (
        await serviceSelect<{ id: string; state: string }>(
          `drive_links?task_id=eq.${taskId}&select=id,state`,
        )
      )[0]!;
    // On another phone. A page with nothing on its way doesn't read itself again.
    await rpcAs(crew.email, crew.password, "drive_link_start", { p_link_id: (await link()).id });
    await row(page).getByRole("button", { name: "Leave out Shoot day 8" }).click();
    const question = page.getByRole("alertdialog", { name: "Leave out Shoot day 8?" });
    await expect(question).toContainText("The copy stops.");
    await question.getByRole("button", { name: "Keep it" }).click();
    await expect(wordOf(page)).toHaveText("0 of 2 copied");
    expect((await link()).state).not.toBe("left_out");
  });

  test("opened at one file, Enter copies it", async ({ page }, info) => {
    test.skip(!wide(page), "the keyboard is a laptop's");
    const file = await theirs("drone.mp4", { size: 12_000_000 });
    await openTask(page, await crewTask(info, "enter"));
    await openPaste(page);
    await pasteText(page, fileUrl(file));
    await expect(found(page)).toContainText("drone.mp4");
    await asked(page).getByRole("button", { name: "Close" }).click();
    await row(page).getByRole("button", { name: "Copy drone.mp4" }).click();
    await expect(startButton(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(asked(page)).toBeHidden();
    await expect(toastSaying(page, "Copying the file.")).toBeVisible();
  });

  test("the answer to a paste is lost: the link is there all the same; one that never arrived is forgotten with its words", async ({
    page,
  }, info) => {
    test.skip(!wide(page), "once, at 1280: no width changes it");
    const [day, other] = [await shoot("Shoot day 9", 2), await shoot("Shoot day 10", 2)];
    await openTask(page, await crewTask(info, "lost answer"));
    await openPaste(page);
    let lost: "the answer" | "the question" | null = "the answer";
    await page.route("**/tasks/*", async (route) => {
      if (route.request().method() !== "POST" || lost === null) return route.continue();
      if (lost === "the answer") await route.fetch();
      lost = null;
      await route.abort("connectionreset");
    });
    await pasteText(page, folderUrl(day));
    await expect(found(page)).toContainText("Shoot day 9", READ_AGAIN);
    await expect(row(page)).toHaveCount(1);
    await tick(page).click();
    await startButton(page).click();
    await expect(asked(page)).toBeHidden();

    await openPaste(page);
    lost = "the question";
    await pasteText(page, folderUrl(other));
    await expect(paste(page)).toContainText("Couldn't reach MaxOff");
    // Its Retry would send the first link, whatever is in the box by now.
    await box(page).fill("");
    await expect(paste(page)).not.toContainText("Couldn't reach MaxOff");
    await expect(row(page)).toHaveCount(1);
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });

  test("a wrong link pasted over another as long: what is wrong is said each time", async ({
    page,
    context,
  }, info) => {
    test.skip(!wide(page), "once, at 1280: no width changes it");
    await openTask(page, await crewTask(info, "pasted over"));
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await openPaste(page);
    for (const wrong of ["https://we.tl/t-sample4Kq", "https://we.tl/t-sample7Zx"]) {
      await page.evaluate((words) => navigator.clipboard.writeText(words), wrong);
      await box(page).press("ControlOrMeta+a");
      await box(page).press("ControlOrMeta+v");
      await expect(box(page)).toHaveValue(wrong);
      await expect(paste(page)).toContainText("This isn't a Google Drive link.");
    }
  });

  test("late is when the version was all there, never how long Google took", async ({
    page,
  }, info) => {
    const taskId = await crewTask(info, "on time");
    const pastedAt = new Date(systemClock().getTime() - 3 * 3_600_000).toISOString();
    await linkRow(taskId, {
      pasted_at: pastedAt,
      state: "done",
      files_copied: 118,
      done_at: systemClock().toISOString(),
    });
    // Due an hour ago, pasted two hours before that, copied just now.
    await serviceUpdate(`tasks?id=eq.${taskId}`, {
      due_at: new Date(systemClock().getTime() - 3_600_000).toISOString(),
    });
    await openTask(page, taskId);
    await openMarkDone(page);
    await expect(doneDialog(page)).toContainText("118 files");
    await expect(doneDialog(page).getByLabel("Why is it late?")).toHaveCount(0);
    await doneDialog(page).getByRole("button", { name: "Mark done" }).click();
    await expect(doneDialog(page)).toBeHidden();
    const [submission] = await serviceSelect<{ judged_at: string | null }>(
      `task_submissions?task_id=eq.${taskId}&select=judged_at`,
    );
    expect(Date.parse(submission!.judged_at!)).toBeLessThan(systemClock().getTime() - 3_600_000);
  });

  test("large text: the window and the rows fit a phone", async ({ page, isMobile }, info) => {
    test.skip(!isMobile, "a phone's");
    const day = await shoot("Shoot day with a rather long name 2026-12-22", 3, 1);
    const taskId = await crewTask(info, "large");
    await linkRow(taskId, { problem: "daily_limit" });
    await openTask(page, taskId);
    await page.addStyleTag({ content: "html{font-size:200% !important}" });
    await openPaste(page);
    await pasteText(page, folderUrl(day));
    await expect(paste(page)).toContainText("1 of them can't be copied.");
    await expectNoHorizontalScroll(page);
    const spill = await paste(page)
      .getByRole("button")
      .evaluateAll((buttons) =>
        buttons
          .filter((button) => button.scrollWidth - button.clientWidth > 1)
          .map((button) => button.textContent),
      );
    expect(spill, "buttons whose words don't fit in them").toEqual([]);
    await page.keyboard.press("Escape");
    await expect(paste(page)).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(asked(page)).toBeHidden();
    await expectNoHorizontalScroll(page);
  });

  test("installed: back closes the paste, the question, the panel, then leaves the task", async ({
    page,
    isMobile,
  }, info) => {
    test.skip(!isMobile, "the installed back gesture is a phone's (375 and 430 px)");
    const taskId = await crewTask(info, "back");
    const source = `seeded-back-${info.project.name}-00001`;
    await linkRow(taskId, { problem: "daily_limit", source_id: source });
    await runInstalled(page);
    await page.goto("/tasks");
    await hydrated(page);
    await openTask(page, taskId);
    const here = new RegExp(`/tasks/${taskId}$`);
    await openPaste(page);
    await expectBackStack(page, [{ closes: paste(page), url: here }]);
    await expect(asked(page)).toHaveAttribute("data-step", "choice");
    // Its own Back leaves no dead press behind.
    await asked(page).getByRole("button", { name: "Paste a Drive link" }).click();
    await paste(page).getByRole("button", { name: "Back" }).click();
    await expect(asked(page)).toHaveAttribute("data-step", "choice");
    await expectBackStack(page, [{ closes: asked(page), url: here }]);
    // Nor does Done, on a link that was pasted before.
    await openPaste(page);
    await pasteText(page, folderUrl(source));
    await paste(page).getByRole("button", { name: "Done" }).click();
    await expect(asked(page)).toBeHidden();
    await openPanel(page);
    await detail(page).getByRole("button", { name: "Leave out Shoot day 1" }).click();
    const question = page.getByRole("alertdialog", { name: "Leave out Shoot day 1?" });
    await expect(question).toBeVisible();
    await expectBackStack(page, [
      { closes: question, url: here },
      { closes: panel(page), url: here },
      { url: /\/tasks$/ },
    ]);
  });
});

test.describe("the others", () => {
  test("the Admin has all three ways; the Owner, not on the task, only looks and may try again", async ({
    browser,
  }, info) => {
    const taskId = await crewTask(info, "roles");
    const id = await linkRow(taskId, { stuck_at: systemClock().toISOString() });
    const boss = await as(browser, "admin");
    await openTask(boss, taskId);
    await boss.locator('[data-slot="uploads-button"]').first().click();
    await expect(asked(boss).locator('[data-slot="uploads-way"]')).toHaveCount(3);
    await boss.context().close();

    const top = await as(browser, "owner");
    await openTask(top, taskId);
    // A quiet word: it is for whoever pasted it to put right.
    await expect(wordOf(top)).toHaveText("Stuck");
    expect(await isAmber(top)).toBe(false);
    await expect(place(top).locator('[data-slot="uploads-leave-out-link"]')).toHaveCount(0);
    await place(top).getByRole("button", { name: "Create an upload link" }).click();
    // His one way starts at once: there is no question, and no paste.
    await expect(asked(top)).toHaveAttribute("data-step", "link");
    await asked(top).getByRole("button", { name: "Close" }).click();
    await openPanel(top);
    await expect(detail(top)).toContainText("34 of 118 files · 18.2 of 64.2 GB");
    await detail(top).getByRole("button", { name: "Try again" }).click();
    await notStuck(id);
    await expect(detail(top).getByRole("button", { name: /^Try/ })).toHaveCount(0);
    await top.context().close();
  });

  test("handed in: counted, one line to look at and to have redone, nothing to do with it", async ({
    browser,
  }, info) => {
    const taskId = await crewTask(info, "handed in");
    const copy = await theirs("v1 - Shoot day 1", {
      mimeType: FOLDER,
      size: 0,
      parents: ["fake-root"],
    });
    await linkRow(taskId, {
      state: "done",
      files_copied: 118,
      bytes_copied: Math.round(64.2 * GB),
      done_at: systemClock().toISOString(),
      drive_id: copy,
    });
    await rpcAs(crew.email, crew.password, "task_submit_done", { task_id: taskId });
    const boss = await as(browser, "admin");
    await openTask(boss, taskId);
    await expect(row(boss)).toContainText("Shoot day 1");
    await expect(place(boss).locator('[data-slot="uploads-button"]')).toHaveCount(0);
    await openPanel(boss);
    await expect(detail(boss)).toContainText("118 files · 64.2 GB");
    await expect(detail(boss).getByRole("button")).toHaveCount(0);
    await expect(
      detail(boss).getByRole("link", { name: "Open Shoot day 1 in Drive" }),
    ).toBeVisible();
    await boss.keyboard.press("Escape");
    await boss.getByRole("button", { name: "Request changes" }).first().click();
    await boss.getByLabel("v1 - Shoot day 1").click();
    await boss.getByLabel("What needs to change?").fill("Grade it warmer.");
    await boss.getByRole("dialog").getByRole("button", { name: "Request changes" }).click();
    await expect(boss.getByRole("dialog")).toHaveCount(0);
    const [redo] = await serviceSelect<{ drive_link_id: string | null }>(
      `handin_redo?task_id=eq.${taskId}&select=drive_link_id`,
    );
    expect(redo?.drive_link_id).not.toBeNull();
    await boss.context().close();

    // The Crew read what to do again, and the version is one tap in.
    const maker = await as(browser, "staff");
    await openTask(maker, taskId);
    await expect(place(maker)).toContainText("Grade it warmer.");
    await place(maker).locator('[data-slot="uploads-version"]').getByRole("button").click();
    await expect(detail(maker)).toContainText("To redo");
    await maker.context().close();
  });

  test("a wrong link taken out leaves nothing: handed in with a note only says so, now and once it is sent back", async ({
    browser,
  }, info) => {
    test.skip(!wideInfo(info), "once, at 1280: no width changes it");
    const taskId = await crewTask(info, "note only");
    const maker = await as(browser, "staff");
    await openTask(maker, taskId);
    await openPaste(maker);
    await pasteText(maker, folderUrl(await shoot("Wrong day", 1)));
    await expect(found(maker)).toContainText("Wrong day");
    await paste(maker).getByRole("button", { name: "Take this link out" }).click();
    await expect(box(maker)).toBeVisible();
    await rpcAs(crew.email, crew.password, "task_submit_done", {
      task_id: taskId,
      note: "It is on the drive in the office.",
    });
    await maker.context().close();

    const only = "Handed in with a note only.";
    const top = await as(browser, "owner");
    await openTask(top, taskId);
    await expect(place(top)).toContainText(only);
    await expect(place(top)).not.toContainText("No files yet");
    await rpcAs(admin.email, admin.password, "task_review", {
      task_id: taskId,
      decision: "rejected",
      reason: "Please upload it.",
    });
    await openTask(top, taskId);
    await place(top).locator('[data-slot="uploads-version"]').getByRole("button").click();
    await expect(panel(top)).toContainText(only);
    await expect(panel(top)).not.toContainText("no files");
    await top.context().close();
  });

  test("left out of version 1 with its trash still owed: after the send-back Try again is still there", async ({
    browser,
  }, info) => {
    test.skip(!wideInfo(info), "once, at 1280: no width changes it");
    const taskId = await crewTask(info, "owed");
    const now = systemClock().toISOString();
    await fileInDrive(taskId);
    await linkRow(taskId, {
      name: "Shoot day 4",
      state: "left_out",
      state_before: "copying",
      left_out_at: now,
      left_out_by: await memberIdOf(crew.email),
      cleanup: "trash",
      cleanup_by: await memberIdOf(crew.email),
      cleanup_failed_at: now,
      cleanup_error: "Drive did not answer.",
    });
    await rpcAs(crew.email, crew.password, "task_submit_done", { task_id: taskId });
    await rpcAs(admin.email, admin.password, "task_review", {
      task_id: taskId,
      decision: "rejected",
      reason: "One more.",
    });
    const maker = await as(browser, "staff");
    await openTask(maker, taskId);
    await place(maker).locator('[data-slot="uploads-version"]').getByRole("button").click();
    const out = panel(maker).locator('[data-slot="uploads-left-out-link"]');
    await expect(out).toContainText("Shoot day 4");
    await expect(out.getByRole("button", { name: /^Try again/ })).toBeVisible();
    await maker.context().close();
  });

  test("a task without a link asks for nothing more as it is marked done", async ({
    browser,
  }, info) => {
    test.skip(!wideInfo(info), "once, at 1280: no width changes it");
    const taskId = await crewTask(info, "no link");
    await fileInDrive(taskId);
    const maker = await as(browser, "staff");
    await openTask(maker, taskId);
    await maker.waitForLoadState("networkidle");
    const reads: string[] = [];
    maker.on("request", (one) => {
      if (one.url().includes("/api/handin/versions")) reads.push(one.url());
    });
    await openMarkDone(maker);
    await doneDialog(maker).getByRole("button", { name: "Mark done" }).click();
    await expect(maker.getByRole("button", { name: "Mark done", exact: true })).toHaveCount(0);
    // It would come two seconds later.
    await maker.waitForTimeout(4_000);
    expect(reads).toEqual([]);
    await maker.context().close();
  });

  test("a version that holds as many files as it can: Upload files isn't among the ways", async ({
    browser,
  }, info) => {
    test.skip(!wideInfo(info), "once, at 1280: no width changes it");
    const taskId = await crewTask(info, "full");
    await fileInDrive(taskId, 2000);
    const boss = await as(browser, "admin");
    await openTask(boss, taskId);
    await boss.locator('[data-slot="uploads-button"]').first().click();
    await expect(asked(boss).locator('[data-slot="uploads-way"]')).toHaveCount(2);
    await expect(asked(boss)).not.toContainText("Upload files");
    await boss.context().close();
  });

  test("handed in, and somebody removes the copy in Drive: a reviewer who opens the task is told", async ({
    browser,
  }, info) => {
    test.skip(info.project.name !== "working-hours", "once, at 1280: no width changes it");
    const taskId = await crewTask(info, "removed");
    // Nothing but a pasted link in it, and its copy is no longer at Google.
    await linkRow(taskId, {
      state: "done",
      files_copied: 118,
      bytes_copied: Math.round(64.2 * GB),
      done_at: systemClock().toISOString(),
    });
    await rpcAs(crew.email, crew.password, "task_submit_done", { task_id: taskId });
    const boss = await as(browser, "admin");
    await openTask(boss, taskId);
    await expect(wordOf(boss)).toHaveText("Removed in Drive", READ_AGAIN);
    await boss.context().close();
  });
});
