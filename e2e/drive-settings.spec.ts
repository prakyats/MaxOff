import { type ChildProcess, spawn } from "node:child_process";

import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";

import { encryptToken } from "../src/core/drive/token-crypto";
import { addISTDays, istInstant, systemClock, todayIST } from "../src/core/time";

import { E2E_DRIVE_TOKEN_KEY, FAKE_GOOGLE_URL } from "./fake-google-config";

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
 * Settings → Google Drive (v4.0, ADR-0010, `drive.manage`). The connection is one row per
 * organisation, so this file runs in the serial organisation-wide chain
 * (`WORKING_HOURS_SPECS`, playwright.config.ts: 1280, then 375, then 430 px, one test at a time) and sets the row up
 * itself before each test. The run's server has throwaway Google settings, so the screen is
 * "set up"; nothing here ever reaches Google: Connect is checked by its redirect only, and the
 * stored tokens are placeholders the server cannot open (it never needs to).
 */
test.describe.configure({ mode: "serial" });

const CRON = { authorization: "Bearer e2e-only-cron-secret-not-used-anywhere-else" };
const ACCOUNT = "studio-drive-test@example.com";
const TB2 = 2 * 1024 ** 4; // Google's "2 TB" plan, in bytes

async function orgId(): Promise<string> {
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  return org!.id;
}

async function resetDrive(): Promise<void> {
  await serviceDelete("drive_account?org_id=not.is.null");
}

async function connectedDrive(
  state: "connected" | "needs_reconnect",
  usedBytes: number | null,
): Promise<void> {
  await resetDrive();
  await serviceInsert("drive_account", {
    org_id: await orgId(),
    google_email: ACCOUNT,
    google_sub: "e2e-account",
    refresh_token_encrypted: "v1.placeholder.placeholder",
    state,
    last_error: state === "needs_reconnect" ? "Token has been expired or revoked." : null,
    connected_by: await memberIdOf(USERS.owner.email),
    connected_at: new Date("2026-11-18T04:30:00Z").toISOString(),
    quota_total_bytes: usedBytes === null ? null : TB2,
    quota_used_bytes: usedBytes,
    quota_checked_at: usedBytes === null ? null : new Date("2026-11-18T03:35:00Z").toISOString(),
  });
}

test.describe("the Owner", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("not connected: one Connect, which leaves for Google with drive.file only", async ({
    page,
  }) => {
    await resetDrive();
    await page.goto("/settings/drive");
    await expect(page.getByRole("heading", { name: "Not connected" })).toBeVisible();
    const connect = page.getByRole("link", { name: "Connect Google Drive" });
    await expect(connect).toHaveAttribute("href", "/api/drive/connect");
    await expect(page.getByRole("button", { name: "Disconnect" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Reconnect" })).toHaveCount(0);
    // The heading alone names the state; the line under it starts with what to do (owner, 26 Nov).
    await expect(page.getByText(/^Connect the studio's Google account/)).toBeVisible();
    await expectNoHorizontalScroll(page);

    const start = await page.request.get("/api/drive/connect", { maxRedirects: 0 });
    expect(start.status()).toBe(303);
    const google = new URL(start.headers()["location"]!);
    expect(google.origin + google.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(google.searchParams.get("scope")).toBe("https://www.googleapis.com/auth/drive.file");
    expect(google.searchParams.get("access_type")).toBe("offline");
    expect(google.searchParams.get("redirect_uri")).toMatch(/\/api\/drive\/callback$/);
    expect(google.searchParams.get("state")).toMatch(/^[\w-]{40,}$/);
  });

  test("a callback without its own state is refused and says so", async ({ page }) => {
    await resetDrive();
    await page.goto("/api/drive/callback?state=forged&code=anything");
    await expect(page).toHaveURL(/\/settings\/drive\?drive=expired$/);
    await expect(page.locator('[data-slot="drive-outcome"]')).toContainText(
      "That sign-in took too long or came from another tab.",
    );
    await expect(page.getByRole("heading", { name: "Not connected" })).toBeVisible();
  });

  test("connected: the account, the space left, and Disconnect after a named red confirm", async ({
    page,
  }) => {
    // 85% used: the warning level.
    await connectedDrive("connected", Math.ceil(TB2 * 0.85));
    await page.goto("/settings/drive");
    await expect(page.getByRole("heading", { name: "Connected" })).toBeVisible();
    await expect(page.locator('[data-slot="drive-email"]')).toHaveText(ACCOUNT);
    const space = page.locator('[data-slot="drive-space"]');
    await expect(space).toContainText("307 GB free of 2 TB");
    await expect(space.getByRole("meter")).toHaveAttribute("aria-valuenow", "85");
    await expect(page.getByRole("link", { name: "Use another account" })).toBeVisible();
    // Reconnect is only for "Needs reconnecting" (v4.0 walk check 3).
    await expect(page.getByRole("link", { name: "Reconnect" })).toHaveCount(0);
    await expect(
      page.getByText(/^Files handed in on tasks and sent through upload links are saved in/),
    ).toBeVisible();
    await expectNoHorizontalScroll(page);

    await hydrated(page);
    await page.getByRole("button", { name: "Disconnect" }).click();
    const confirm = page.getByRole("alertdialog");
    await expect(confirm).toContainText("Everything already in Drive stays where it is.");
    await confirm.getByRole("button", { name: "Disconnect Drive" }).click();
    await expect(page.getByRole("heading", { name: "Not connected" })).toBeVisible();

    const [row] = await serviceSelect<{ state: string; refresh_token_encrypted: string | null }>(
      "drive_account?select=state,refresh_token_encrypted",
    );
    expect(row).toEqual({ state: "disconnected", refresh_token_encrypted: null });
  });

  test("needs reconnecting: says so, Reconnect is the one solid button", async ({ page }) => {
    await connectedDrive("needs_reconnect", null);
    await page.goto("/settings/drive");
    await expect(page.getByRole("heading", { name: "Needs reconnecting" })).toBeVisible();
    await expect(page.getByText("MaxOff can no longer reach this Google account.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Reconnect" })).toHaveAttribute(
      "data-variant",
      "primary",
    );
    await expect(page.locator('[data-slot="drive-space"]')).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Use another account" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Disconnect" })).toBeVisible();
  });

  test("coming back to the page shows the state now, without a reload", async ({ page }) => {
    // v4.0 walk check 1: a tab left open while Google ran elsewhere, or a page restored by Back
    // from Google, showed the old state until a reload.
    await resetDrive();
    await page.goto("/settings/drive");
    await expect(page.getByRole("heading", { name: "Not connected" })).toBeVisible();
    await hydrated(page);
    const entries = await page.evaluate(() => history.length);

    await connectedDrive("connected", 400_000_000_000);
    await page.evaluate(() =>
      window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })),
    );
    await expect(page.getByRole("heading", { name: "Connected" })).toBeVisible();

    await resetDrive();
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(page.getByRole("heading", { name: "Not connected" })).toBeVisible();
    expect(await page.evaluate(() => history.length)).toBe(entries);
  });

  test("installed: back from Google Drive returns to Settings, and closes Disconnect first", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "the installed back gesture is a phone's (375 and 430 px)");
    await connectedDrive("connected", 400_000_000_000);
    await runInstalled(page);
    await page.goto("/settings");
    await page
      .locator('[data-slot="settings-section"]')
      .filter({ hasText: "Google Drive" })
      .click();
    await expect(page).toHaveURL(/\/settings\/drive$/);
    await hydrated(page);
    await page.getByRole("button", { name: "Disconnect" }).click();
    const confirm = page.getByRole("alertdialog");
    await expect(confirm).toBeVisible();

    await expectBackStack(page, [
      { closes: confirm, url: /\/settings\/drive$/ },
      { url: /\/settings$/ },
    ]);
  });

  test("the daily space check runs for the cron only", async ({ page }) => {
    await resetDrive();
    expect((await page.request.post("/api/cron/drive-space-check")).status()).toBe(401);
    const run = await page.request.post("/api/cron/drive-space-check", { headers: CRON });
    expect(run.status()).toBe(200);
    const body = (await run.json()) as Record<string, unknown>;
    expect(body).toEqual({
      job: "drive_space_check",
      checked: 0,
      alerts: 0,
      needsReconnect: 0,
      failed: [],
      // v4.5: the daily "Removed in Drive" pass over upload-link files (none here).
      uploads: { checked: 0, removed: 0, restored: 0 },
      // v5.0: the daily "Removed in Drive" pass runs after it. With no Drive connected it reads
      // nothing (files other specs handed in are skipped, so their count is not pinned here).
      handin: { checked: 0, skipped: expect.any(Number) },
    });
  });
});

/**
 * The studio's own Google app (ADR-0020). The run's server hasn't got its settings, as production
 * hasn't until the Owner makes it, so everything above is what the Owner sees until then. Here a second
 * server runs the same build with them. Google's consent screen is stood in for: its address is
 * checked and its answer opened; the token and Drive calls go to the fake Google.
 */
test.describe("with the studio's own Google app set up", () => {
  test.use({ storageState: storageStateFor("owner") });
  const OWN_APP = "own-e2e.apps.googleusercontent.com";
  const MAIN_APP = "e2e-only.apps.googleusercontent.com";
  const PORT = 3077;
  const own = `http://localhost:${PORT}`;
  let server: ChildProcess | null = null;

  const fake = async (path: string) =>
    (await fetch(`${FAKE_GOOGLE_URL}/__fake/${path}`)).json() as Promise<{ tokenCalls: string[] }>;

  test.beforeAll(async () => {
    server = spawn(
      process.execPath,
      ["node_modules/next/dist/bin/next", "start", "--port", String(PORT)],
      {
        stdio: "ignore",
        env: {
          ...process.env,
          CRON_SECRET: "e2e-only-cron-secret-not-used-anywhere-else",
          GOOGLE_OAUTH_CLIENT_ID: MAIN_APP,
          GOOGLE_OAUTH_CLIENT_SECRET: "e2e-only-google-secret",
          GOOGLE_PERSONAL_CLIENT_ID: OWN_APP,
          GOOGLE_PERSONAL_CLIENT_SECRET: "e2e-only-own-google-secret",
          DRIVE_TOKEN_KEY: E2E_DRIVE_TOKEN_KEY,
          GOOGLE_API_ORIGIN_FOR_TESTS: FAKE_GOOGLE_URL,
        },
      },
    );
    await expect
      .poll(
        async () =>
          fetch(`${own}/offline`)
            .then((r) => r.status)
            .catch(() => 0),
        { timeout: 60_000 },
      )
      .toBe(200);
  });
  test.afterAll(() => {
    server?.kill();
  });

  /** Taps `button` on `origin`, checks Google's own address, and opens Google's answer there. */
  async function signIn(
    page: Page,
    origin: string,
    app: string,
    scope: string,
    button = "/api/drive/connect",
  ): Promise<void> {
    const start = await page.request.get(`${origin}${button}`, { maxRedirects: 0 });
    const google = new URL(start.headers()["location"]!);
    expect(google.origin).toBe("https://accounts.google.com");
    expect(google.searchParams.get("client_id")).toBe(app);
    expect(google.searchParams.get("scope")).toBe(`https://www.googleapis.com/auth/${scope}`);
    const state = google.searchParams.get("state");
    await page.goto(`${origin}/api/drive/callback?state=${state}&code=a-code`);
  }

  const connection = async () => {
    const [row] = await serviceSelect<{
      state: string;
      oauth_app: string;
      scopes: string[];
      root_folder_id: string;
    }>("drive_account?select=state,oauth_app,scopes,root_folder_id");
    return row;
  };

  const RECEIVED = "Drive settings received file";
  test.afterAll(async () => removeTasksTitled(RECEIVED));

  /** A file received by an upload link, in the connected account and still there: its id. */
  async function receivedFile(): Promise<string> {
    await removeTasksTitled(RECEIVED);
    const { email, password } = USERS.owner;
    const ownerId = await memberIdOf(email);
    const org_id = await orgId();
    const task_id = await rpcAs<string>(email, password, "task_create", {
      title: RECEIVED,
      description: null,
      task_type_id: await taskTypeId("Normal"),
      client_id: null,
      priority: "medium",
      due_at: istInstant(addISTDays(todayIST(), 3), "18:00"),
      assignee_ids: [ownerId],
      primary_owner_id: ownerId,
      approving_admin_id: null,
    });
    const link_id = await rpcAs<string>(email, password, "upload_link_create", {
      p_task_id: task_id,
    });
    const uploader = await serviceInsert<{ id: string }>("upload_uploaders", {
      org_id,
      link_id,
      task_id,
      name: "Sam",
      name_key: "sam",
      folder_name: "Sam",
    });
    const drive_file_id = `received-${task_id}`;
    const there = { id: drive_file_id, name: "clip.mp4", size: 1_000, parents: ["fake-root"] };
    await fake(`add/${encodeURIComponent(JSON.stringify(there))}`);
    const { id } = await serviceInsert<{ id: string }>("upload_files", {
      org_id,
      link_id,
      task_id,
      uploader_id: uploader.id,
      account_sub: "fake-account",
      name: there.name,
      size_bytes: there.size,
      state: "done",
      drive_file_id,
      done_at: systemClock().toISOString(),
      check_kind: "md5",
      version: 1,
    });
    return id;
  }

  test("asks for one reconnect, moves the same account, renews it through that app, and never goes back", async ({
    page,
  }) => {
    await fake("reset");
    await resetDrive();
    await serviceDelete("drive_folders?id=not.is.null");
    await serviceDelete("drive_folder_claims?account_sub=not.is.null");
    const org = await orgId();
    await serviceInsert("drive_account", {
      org_id: org,
      google_email: "test-drive@example.com",
      google_sub: "fake-account",
      refresh_token_encrypted: await encryptToken("fake-refresh", E2E_DRIVE_TOKEN_KEY),
      state: "connected",
      connected_by: await memberIdOf(USERS.owner.email),
      connected_at: systemClock().toISOString(),
      root_folder_id: "fake-root",
    });
    await serviceInsert("drive_folders", {
      org_id: org,
      account_sub: "fake-account",
      kind: "root",
      drive_folder_id: "fake-root",
      name: "MaxOff",
    });

    // The run's own server, without that app: nothing new.
    await page.goto("/settings/drive");
    await expect(page.getByRole("heading", { name: "Connected" })).toBeVisible();
    await expect(page.locator('[data-slot="drive-notice"]')).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Reconnect" })).toHaveCount(0);

    // With it: one reconnect, and what Google will ask.
    await page.goto(`${own}/settings/drive`);
    const notice = page.locator('[data-slot="drive-notice"]');
    await expect(notice).toContainText("Reconnect once, with this same Google account");
    await expect(notice).toContainText(
      "Google will ask to let MaxOff see, edit, create and delete all files in this Drive.",
    );
    await expect(page.getByRole("link", { name: "Reconnect" })).toHaveAttribute(
      "data-variant",
      "primary",
    );
    // Only the account that made that app can connect through it.
    await expect(page.getByRole("link", { name: "Use another account" })).toHaveCount(0);
    await expectNoHorizontalScroll(page);

    await signIn(page, own, OWN_APP, "drive");
    await expect(page.locator('[data-slot="drive-outcome"]')).toHaveText(
      "Google Drive is reconnected.",
    );
    await expect(page.locator('[data-slot="drive-through"]')).toHaveText(
      "Through the studio's own Google app.",
    );
    await expect(notice).toHaveCount(0);
    expect(await connection()).toEqual({
      state: "connected",
      oauth_app: "personal",
      scopes: ["https://www.googleapis.com/auth/drive"],
      // The folder the first app made is the one it goes on with.
      root_folder_id: "fake-root",
    });

    // Its access runs out: the renewal goes through the app that issued it, once, for both halves of the
    // daily check: the space, then the files received by link (one waits here, whoever ran before).
    const received = await receivedFile();
    await serviceUpdate("drive_account?org_id=not.is.null", {
      token_expires_at: `${addISTDays(todayIST(), -1)}T00:00:00Z`,
    });
    const run = await page.request.post(`${own}/api/cron/drive-space-check`, { headers: CRON });
    expect(await run.json()).toMatchObject({ checked: 1, needsReconnect: 0, failed: [] });
    expect((await fake("state")).tokenCalls).toEqual([`sign-in ${OWN_APP}`, `renewal ${OWN_APP}`]);
    const [looked] = await serviceSelect<{ state: string; drive_checked_at: string | null }>(
      `upload_files?id=eq.${received}&select=state,drive_checked_at`,
    );
    expect(looked).toEqual({ state: "done", drive_checked_at: expect.any(String) });

    // A server without that app's settings can't renew it, says so, and offers no sign-in...
    await page.goto("/settings/drive");
    await expect(notice).toContainText(
      "The settings of the Google app this account is connected through are missing on this environment",
    );
    await expect(page.locator('[data-slot="drive-actions"] a')).toHaveCount(0);
    // ...and one through the first app is refused, with the connection left as it is.
    await signIn(page, "", MAIN_APP, "drive.file");
    await expect(page.locator('[data-slot="drive-outcome"]')).toContainText(
      "This account was connected through the studio's own Google app",
    );
    expect(await connection()).toMatchObject({ state: "connected", oauth_app: "personal" });
    await resetDrive();
  });

  test("a Reconnect that comes back with another account changes nothing and names the one expected; Use another account still changes it", async ({
    page,
  }) => {
    await fake("reset");
    await connectedDrive("connected", TB2 / 2);
    const stored = () => serviceSelect<{ google_email: string }>("drive_account?select=*");
    const before = await stored();
    await page.goto(`${own}/settings/drive`);
    const reconnect = page.getByRole("link", { name: "Reconnect" });
    const href = (await reconnect.getAttribute("href"))!;
    // Google opens with the account in use chosen; the pretend one answers as somebody else.
    const start = await page.request.get(`${own}${href}`, { maxRedirects: 0 });
    const google = new URL(start.headers()["location"]!);
    expect(google.searchParams.get("login_hint")).toBe(ACCOUNT);
    await signIn(page, own, OWN_APP, "drive", href);
    const outcome = page.locator('[data-slot="drive-outcome"]');
    await expect(outcome).toHaveText(
      `That was another Google account, so nothing has changed. Reconnect with ${ACCOUNT}. If Google refuses it, the studio's Google app was made with a different account.`,
    );
    await expect(reconnect).toBeVisible();
    await expectNoHorizontalScroll(page);
    expect(await stored()).toEqual(before);

    // The first app, as on production until the studio's own is set up: changing on purpose works as it did.
    await page.goto("/settings/drive");
    const another = page.getByRole("link", { name: "Use another account" });
    await signIn(page, "", MAIN_APP, "drive.file", (await another.getAttribute("href"))!);
    await expect(outcome).toHaveText(
      "Now using the new Google account. Nothing was moved or deleted from the old one.",
    );
    expect((await stored())[0]!.google_email).not.toBe(ACCOUNT);
    await resetDrive();
  });
});

test.describe("Admins and Crew", () => {
  for (const role of ["admin", "staff"] as const) {
    test(`${role}: the screen and Connect are refused`, async ({ browser }) => {
      const context = await browser.newContext({ storageState: storageStateFor(role) });
      const page = await context.newPage();
      await page.goto("/settings/drive");
      await expect(page).toHaveURL(/\/forbidden(\?|$)/);
      const start = await page.request.get("/api/drive/connect", { maxRedirects: 0 });
      expect(start.headers()["location"]).toMatch(/\/forbidden\?for=drive\.manage$/);
      await context.close();
    });
  }
});
