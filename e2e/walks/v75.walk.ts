import { randomBytes } from "node:crypto";

import { expect, type Locator, type Page, test, type TestInfo } from "@playwright/test";

import { addISTDays, istInstant, todayIST } from "../../src/core/time";
import { navFor } from "../../src/core/ui/shell/nav";
import type { ShellRole } from "../../src/core/ui/shell/viewer";
import { hydrated } from "../helpers";
import { HOME, justLooking } from "./role";

/**
 * v7.5, first part, walked on its branch preview as the walk's role (docs/handoff/v75-protections.md):
 * sign in answers, every main screen opens, and the three things a person can meet: "You're signed
 * out" with their words kept, "Check the year." beside a date, and an upload link that takes many
 * files. Only the Owner's upload saves anything: one task of their own, closed at the end.
 */
const ROLE = (process.env.WALK_ROLE ?? "owner") as ShellRole;
const isPhone = (info: TestInfo) => info.project.name.startsWith("phone");
const press = (target: Locator, info: TestInfo) => (isPhone(info) ? target.tap() : target.click());
/** A day no plan is for, as a slip of the finger types it. */
const WRONG_YEAR = "2226-01-10";
const notice = (page: Page) => page.locator('[data-slot="signed-out-notice"]');

/** The page as its role meets it: ready, the start-day question answered with Just looking. */
async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await hydrated(page);
  await justLooking(page);
}

/** Request leave, filled in for a day two weeks away. */
async function leaveForm(page: Page, info: TestInfo): Promise<Locator> {
  await open(page, "/leave");
  await press(page.getByRole("button", { name: "Request leave" }), info);
  const form = page.getByRole("dialog", { name: "Request leave" });
  const day = addISTDays(todayIST(), 14);
  await form.getByLabel("First day").fill(day);
  await form.getByLabel("Last day").fill(day);
  await form.getByLabel("Reason").fill("Family trip");
  return form;
}

test("sign in answers somebody who isn't signed in", async ({ browser }, info) => {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByLabel("Email").fill("nobody@example.com");
  await page.getByLabel("Password", { exact: true }).fill("not-the-password");
  await press(page.getByRole("button", { name: "Sign in" }), info);
  await expect(page.locator('[data-slot="form-alert"]')).toContainText(
    "Email or password is incorrect.",
  );
  await context.close();
});

test("every main screen opens, and no script on the way throws", async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await open(page, "/");
  await expect(page).toHaveURL(new RegExp(`${HOME}$`));
  const screens = [...navFor(ROLE).map((item) => item.href), "/notifications", "/me", "/me/guide"];
  for (const path of screens) {
    await test.step(path, async () => {
      const answer = await page.goto(path);
      expect(answer?.status()).toBe(200);
      await hydrated(page);
      await expect(page.locator('[data-slot="app-shell"]')).toBeVisible();
      await expect(page.locator('[data-slot="loading-state"]')).toHaveCount(0);
      await expect(page.locator('[data-slot="error-state"]')).toHaveCount(0);
    });
  }
  expect(errors).toEqual([]);
});

test("a task and a client open by a tap, and back returns", async ({ page }, info) => {
  const lists = ROLE === "staff" ? ["/tasks"] : ["/tasks", "/clients"];
  for (const list of lists) {
    await open(page, list);
    const hrefs = await page
      .locator(`main a[href^="${list}/"]:visible`)
      .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
    const record = hrefs.find((href) => /\/[0-9a-f-]{36}$/.test(href));
    if (!record) continue;
    await press(page.locator(`main a[href="${record}"]:visible`).first(), info);
    await expect(page).toHaveURL(new RegExp(record));
    await hydrated(page);
    await expect(page.locator('[data-slot="error-state"]')).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${list}$`));
  }
});

test("the session ends with a form open: the words stay, the notice says why, Sign in comes back here", async ({
  page,
  context,
}, info) => {
  let words: Locator;
  let send: Locator;
  let typed: string;
  if (ROLE === "staff") {
    const form = await leaveForm(page, info);
    words = form.getByLabel("Reason");
    typed = "Family trip";
    send = form.getByRole("button", { name: "Request leave" });
  } else {
    await open(page, "/clients");
    await press(page.getByRole("button", { name: "New client" }), info);
    const form = page.getByRole("dialog", { name: "New client" });
    words = form.getByLabel("Client name");
    typed = "Walk: never saved";
    await words.fill(typed);
    send = form.getByRole("button", { name: "Create client" });
  }
  const path = new URL(page.url()).pathname;
  // This browser forgets its session, so nothing here can save.
  await context.clearCookies();
  await press(send, info);
  await expect(notice(page)).toContainText("You're signed out");
  await press(notice(page).getByText("You're signed out"), info);
  await expect(words).toHaveValue(typed);
  await page.screenshot({ path: info.outputPath("signed-out.png") });
  await press(notice(page).getByRole("button", { name: "Sign in" }), info);
  await expect(page).toHaveURL(new RegExp(`/login\\?next=${encodeURIComponent(path)}$`));
});

test("a date in the wrong year is refused beside the date, and the form stays", async ({
  page,
}, info) => {
  let form: Locator;
  if (ROLE === "owner") {
    await open(page, "/tasks");
    await press(page.getByRole("button", { name: "New task" }), info);
    form = page.locator('[data-slot="task-form-dialog"]');
    await press(form.locator('[data-field="task-type"]'), info);
    await press(page.getByRole("option").first(), info);
    await form.getByLabel(/^(Deadline|When)$/).fill(WRONG_YEAR);
    await press(form.getByRole("button", { name: "Create task" }), info);
  } else {
    form = await leaveForm(page, info);
    await form.getByLabel("First day").fill(WRONG_YEAR);
    await form.getByLabel("Last day").fill(WRONG_YEAR);
    await press(form.getByRole("button", { name: "Request leave" }), info);
  }
  await expect(form.getByText("Check the year.").first()).toBeVisible();
  await page.screenshot({ path: info.outputPath("check-the-year.png") });
});

test("an upload link takes forty files from a phone, and all of them arrive", async ({
  page,
  browser,
  context,
}, info) => {
  test.skip(ROLE !== "owner" || isPhone(info), "once, on the Owner's own task");
  test.setTimeout(6 * 60_000);
  const me = await member(page);
  const [type] = await me.read<{ id: string }>(
    "task_types?archived_at=is.null&kind=eq.normal&select=id&order=position.asc&limit=1",
  );
  // The Owner its only person, so nobody else is told.
  const taskId = await me.call<string>("task_create", {
    title: `Walk: forty files ${todayIST()}`,
    description: "Made by the release's walk (e2e/walks/v75.walk.ts). Safe to ignore.",
    task_type_id: type?.id,
    client_id: null,
    priority: "low",
    due_at: istInstant(addISTDays(todayIST(), 3), "18:00"),
    assignee_ids: [me.id],
    primary_owner_id: me.id,
    approving_admin_id: null,
    stages: [],
  });
  let received = false;
  try {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await open(page, `/tasks/${taskId}`);
    const card = page.locator('[data-slot="uploads-card"][data-live]');
    await card.getByRole("button", { name: "Get upload link" }).click();
    await card.getByRole("button", { name: "Copy link" }).click();
    await expect(card.getByRole("button", { name: "Copied" })).toBeVisible();
    const link = new URL(await page.evaluate(() => navigator.clipboard.readText()));
    process.stderr.write(`::add-mask::${link.hash.slice(1)}\n`);

    const phone = await browser.newContext({
      storageState: { cookies: [], origins: [] },
      viewport: { width: 375, height: 812 },
      hasTouch: true,
      isMobile: true,
    });
    const sender = await phone.newPage();
    // The link's secret part is set in the page, so no step of the report names it.
    await sender.goto("/upload");
    await sender.evaluate((hash) => {
      window.location.hash = hash;
      window.location.reload();
    }, link.hash);
    await sender.getByLabel("Your name").fill("Walk");
    await sender.getByRole("button", { name: "Continue" }).tap();
    await sender.locator('input[aria-label="Choose files"]').setInputFiles(
      Array.from({ length: 40 }, (_, index) => ({
        name: `clip-${String(index + 1).padStart(2, "0")}.mp4`,
        mimeType: "video/mp4",
        buffer: randomBytes(20_000 + index * 1_000),
      })),
    );
    await sender.getByRole("button", { name: "Upload 40 files" }).tap();
    await expect(sender.locator('[data-slot="upload-received"]')).toContainText("40", {
      timeout: 240_000,
    });
    await sender.screenshot({ path: info.outputPath("forty-files.png") });
    await sender.getByRole("button", { name: "I'm done" }).tap();
    await expect(sender.locator('[data-slot="upload-thanks"]')).toBeVisible();
    await phone.close();

    await open(page, `/tasks/${taskId}`);
    await expect(card).toContainText("40");
    await page.locator('[data-slot="uploads-received"]').click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: /Received, mark Done|Files received/ })
      .click();
    await expect(page.locator("main").getByText("Link stopped")).toBeVisible();
    received = true;
  } finally {
    // Never a live link or an open task left behind; what stopped the walk is what the report says.
    if (!received) {
      const reason = "The walk stopped";
      await me.call("task_cancel", { task_id: taskId, reason }).catch(() => undefined);
    }
  }
});

/** The walk's member, as the database sees them: their own session, from this browser's cookies. */
async function member(page: Page) {
  const parts = (await page.context().cookies())
    .filter((cookie) => /^sb-.*-auth-token(\.\d+)?$/.test(cookie.name))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }))
    .map((cookie) => decodeURIComponent(cookie.value))
    .join("");
  const session = JSON.parse(
    Buffer.from(parts.replace(/^base64-/, ""), "base64url").toString("utf8"),
  ) as { access_token: string; user: { id: string } };
  const ask = async <T>(path: string, init: RequestInit = {}): Promise<T> => {
    const answer = await fetch(`${process.env.SUPABASE_URL}/rest/v1/${path}`, {
      ...init,
      headers: {
        apikey: process.env.SUPABASE_PUBLISHABLE_KEY ?? "",
        authorization: `Bearer ${session.access_token}`,
        "content-type": "application/json",
      },
    });
    expect(answer.ok, `${path.split("?")[0]} answered ${answer.status}`).toBe(true);
    return (await answer.json().catch(() => null)) as T;
  };
  return {
    id: session.user.id,
    read: <T>(path: string) => ask<T[]>(path),
    call: <T>(name: string, args: Record<string, unknown>) =>
      ask<T>(`rpc/${name}`, { method: "POST", body: JSON.stringify(args) }),
  };
}
