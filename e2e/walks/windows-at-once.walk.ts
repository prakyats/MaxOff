import { expect, type Locator, type Page, test, type TestInfo } from "@playwright/test";

import { animationsSettled, hydrated } from "../helpers";

import { justLooking } from "./role";

/**
 * v4.22.1, windows come at once (24 Dec 2026), walked as a person does on the branch preview as the walk's role
 * (`WALK_ROLE`), at the laptop width and at 375 px, with real taps on the phone. It only looks: every window is
 * closed again with Back or Cancel, nothing is saved. Its log holds counts and times only. A step that meets nothing
 * to look at says 0: `windows-at-once.spec.ts` and `menu-one-tap.spec.ts` make their own.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const phone = (info: TestInfo) => info.project.name.startsWith("phone");
const press = (info: TestInfo, target: Locator) => (phone(info) ? target.tap() : target.click());
const walked = (info: TestInfo, what: string) =>
  process.stdout.write(`walk [${info.project.name}] ${what}\n`);

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await hydrated(page);
  await expect(page.locator('[data-slot^="loading"]:visible')).toHaveCount(0);
  await justLooking(page);
}

/** The addresses the page links to that look like `pattern`, each once. */
const links = async (page: Page, pattern: RegExp) => {
  const all = await page
    .locator("main a[href]")
    .evaluateAll((found) => found.map((link) => link.getAttribute("href") ?? ""));
  return [...new Set(all.map((href) => href.split("?")[0] ?? ""))].filter((href) =>
    pattern.test(href),
  );
};

type Seen = { menuGone: number | null; came: number | null };

/**
 * Picks `line` in the ⋯ and closes what it opened: how long nothing was on the screen, in ms (0: the window was there
 * before the menu was gone), or null when the ⋯ has no such line.
 */
async function pick(
  page: Page,
  info: TestInfo,
  more: Locator,
  line: string,
  inWindow?: (box: Locator) => Promise<void>,
): Promise<number | null> {
  await press(info, more);
  await expect(page.getByRole("menu")).toBeVisible();
  const item = page.getByRole("menuitem", { name: line, exact: true });
  if ((await item.count()) === 0) {
    await page.goBack();
    await expect(page.getByRole("menu")).toHaveCount(0);
    return null;
  }
  // Read for a moment, as a person does.
  await page.waitForTimeout(1200);
  await page.evaluate(() => {
    const seen: Seen = { menuGone: null, came: null };
    (window as { __seen?: Seen }).__seen = seen;
    const look = () => {
      const now = performance.now();
      if (!document.querySelector('[role="menu"]')) seen.menuGone ??= now;
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) seen.came ??= now;
      if (seen.menuGone === null || seen.came === null) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await press(info, item);
  const box = page.locator('[role="dialog"], [role="alertdialog"]').first();
  await expect(box).toBeVisible();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await animationsSettled(page);
  const seen = await page.evaluate(() => (window as { __seen?: Seen }).__seen);
  expect(
    await box.evaluate((el) => el.contains(document.activeElement)),
    `${line}: the focus is in the window`,
  ).toBe(true);
  await inWindow?.(box);
  const cancel = box.getByRole("button", { name: /^(Cancel|Keep .*)$/ });
  if ((await cancel.count()) > 0) await press(info, cancel.first());
  else await page.goBack();
  await expect(box).toBeHidden();
  expect(seen?.came, `${line}: the window was seen`).not.toBeNull();
  // The menu may still be fading when the window is there and read: then nothing was ever missing. (It counted from
  // the page's load instead, and called a window that came in 33 ms one of 2 to 4 s.)
  if (seen?.menuGone == null) {
    walked(info, `${line}: there before the menu was gone`);
    return 0;
  }
  return Math.max(0, Math.round((seen.came ?? 0) - seen.menuGone));
}

test("a person's ⋯: each window comes, the cursor is in it, Cancel changes nothing", async ({
  page,
}, info) => {
  test.skip(ROLE !== "owner", "the Owner's");
  await open(page, "/people");
  const [person] = await links(page, /^\/people\/[0-9a-f-]{36}$/);
  if (!person) return walked(info, "people: 0");
  await open(page, person);
  const more = page.getByRole("button", { name: /^Actions for / }).first();
  if ((await more.count()) === 0) return walked(info, "a person's ⋯: 0");
  const email = await pick(page, info, more, "Change sign-in email", async (box) => {
    if (phone(info)) return;
    // Typed straight away, without a click.
    await page.keyboard.type("typed");
    await expect(box.getByLabel("New address")).toHaveValue("typed");
  });
  const off = await pick(page, info, more, "Deactivate");
  walked(info, `a person's windows, nothing on the screen: ${email} ms, ${off} ms`);
});

test("a task's ⋯: Edit is there with the tap, and Cancel leaves the task as it was", async ({
  page,
}, info) => {
  test.skip(ROLE === "staff", "the Crew edit no task");
  test.setTimeout(120_000);
  await open(page, "/tasks/all");
  for (const task of (await links(page, /^\/tasks\/[0-9a-f-]{36}$/)).slice(0, 8)) {
    await open(page, task);
    const more = page.getByRole("button", { name: "Task actions" });
    if ((await more.count()) === 0) continue;
    const gap = await pick(page, info, more, "Edit task", async (box) => {
      await expect(box.getByRole("button", { name: "Save changes" })).toBeVisible();
    });
    if (gap === null) continue;
    // It was 300 ms at the least before: React's own hold.
    expect(gap, "nothing on the screen, ms").toBeLessThan(250);
    const approver = await pick(page, info, more, "Change approver");
    return walked(info, `Edit task, nothing on the screen: ${gap} ms; approver: ${approver} ms`);
  }
  walked(info, "tasks to edit: 0");
});

test("a project's and a client's ⋯", async ({ page }, info) => {
  test.skip(ROLE === "staff", "the Crew see no client");
  test.setTimeout(120_000);
  await open(page, "/clients");
  const [client] = await links(page, /^\/clients\/[0-9a-f-]{36}$/);
  if (!client) return walked(info, "clients: 0");
  await open(page, client);
  if (ROLE === "owner") {
    const more = page.locator('[data-slot="client-menu"]').first();
    const gap = await pick(page, info, more, "Change who runs it");
    walked(info, `a client's window, nothing on the screen: ${gap} ms`);
  }
  const [project] = await links(page, /^\/clients\/[0-9a-f-]{36}\/projects\/[0-9a-f-]{36}$/);
  if (!project) return walked(info, "projects: 0");
  await open(page, project);
  const more = page.getByRole("button", { name: /^Actions for / }).first();
  if ((await more.count()) === 0) return walked(info, "a project's ⋯: 0");
  const gap = await pick(page, info, more, "Edit details");
  walked(info, `a project's Edit details, nothing on the screen: ${gap} ms`);
});

test("All tasks' State filter on a laptop: no line breaks in two", async ({ page }, info) => {
  test.skip(phone(info), "a phone has its sheet");
  await open(page, "/tasks/all");
  const filter = page.getByRole("combobox", { name: "State" });
  if ((await filter.count()) === 0) return walked(info, "State filter: 0");
  await press(info, filter);
  const lines = page.getByRole("option");
  await expect(lines.first()).toBeVisible();
  const heights = await lines.evaluateAll((all) =>
    all.map((line) => Math.round(line.getBoundingClientRect().height)),
  );
  expect(new Set(heights).size, "one height").toBe(1);
  await page.keyboard.press("Escape");
  walked(info, `the State filter's lines, all of one height: ${heights.length}`);
});

test("Settings › Google Drive says what it said", async ({ page }, info) => {
  test.skip(ROLE !== "owner", "the Owner's");
  await open(page, "/settings/drive");
  await expect(page.getByRole("heading", { name: "Google Drive" }).first()).toBeVisible();
  const connected = await page.getByRole("heading", { name: "Connected" }).count();
  walked(info, `Google Drive connected: ${connected}`);
});
