import type { Page } from "@playwright/test";

import { addISTDays, istInstant, todayIST } from "../src/core/time";
import { expect, test } from "./fixtures";
import {
  expectSettled,
  holdNextRefresh,
  hydrated,
  memberIdOf,
  removeClientFixture,
  rpcAs,
  serviceInsert,
  serviceSelect,
  storageStateFor,
  taskTypeId,
  USERS,
} from "./helpers";

/**
 * A window behind a ⋯ is there as soon as its code is (the owner's walk, 24 Dec 2026). After "Edit task" the menu
 * went and for 350 ms nothing was on the screen: React held the window back until 300 ms after its empty loading
 * boundary, its code long there (`core/ui/lazy/tap-part.tsx`).
 *
 * A stopwatch would turn red on a slow machine, so the clock is taken away instead: from the tap on, no timer of the
 * page runs. A window that waits for one never comes; one that doesn't comes all the same. How long the tap took is
 * in the report.
 */
const { owner, admin } = USERS;

test.use({ storageState: storageStateFor("owner"), serviceWorkers: "block" });
test.beforeEach(({}, info) => {
  test.skip(info.project.name === "mobile-lg", "a laptop and 375 px cover it");
});

type Held = { __hold?: boolean; __came?: { tap: number; window: number | null } };

async function open(page: Page, path: string): Promise<void> {
  await page.addInitScript(() => {
    const real = window.setTimeout;
    window.setTimeout = ((run: TimerHandler, wait = 0, ...rest: unknown[]) =>
      (window as Held).__hold && wait >= 16 ? 0 : real(run, wait, ...rest)) as typeof setTimeout;
  });
  await page.goto(path);
  await hydrated(page);
  await expectSettled(page);
  await page.waitForLoadState("networkidle");
}

/** No timer of the page runs from here on, and the next tap and the window after it are timed. */
async function hold(page: Page): Promise<void> {
  await page.evaluate(() => {
    const held = window as Held;
    held.__hold = true;
    const windows = () => document.querySelectorAll('[role="dialog"], [role="alertdialog"]').length;
    const before = windows();
    const onTap = () => {
      const came: Held["__came"] = (held.__came = { tap: performance.now(), window: null });
      const look = () => {
        if (windows() > before) came.window = performance.now();
        else requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    };
    addEventListener("click", onTap, { capture: true, once: true });
  });
}

/**
 * Opens the ⋯, reads it for a moment, then takes the page's timers away and picks `line`. `asked`: what else the page
 * asks for is there (never, while a test holds a request).
 */
async function pick(
  page: Page,
  more: string | RegExp,
  line: string,
  asked = () => page.waitForLoadState("networkidle"),
): Promise<void> {
  const opener =
    more === "item-more"
      ? page.locator('[data-slot="item-more"]')
      : page.getByRole("button", { name: more }).first();
  await opener.click();
  const item = page.getByRole("menuitem", { name: line, exact: true });
  await expect(item).toBeVisible();
  await asked();
  await hold(page);
  await item.click();
}

async function task(title: string): Promise<string> {
  const crew = await memberIdOf(USERS.staff.email);
  return rpcAs<string>(owner.email, owner.password, "task_create", {
    title,
    description: null,
    task_type_id: await taskTypeId("Normal"),
    client_id: null,
    priority: "medium",
    due_at: istInstant(addISTDays(todayIST(), 20), "18:00"),
    assignee_ids: [crew],
    primary_owner_id: crew,
    approving_admin_id: null,
  });
}
const cancel = (id: string) =>
  rpcAs(owner.email, owner.password, "task_cancel", { task_id: id, reason: "A test's" });

test("each window behind a ⋯ comes without waiting for a timer", async ({ page }, info) => {
  test.slow();
  const client = `At once ${info.project.name}`;
  await removeClientFixture(client);
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  const { id: clientId } = await serviceInsert<{ id: string }>("clients", {
    org_id: org?.id,
    name: client,
    admin_id: await memberIdOf(admin.email),
  });
  await rpcAs(owner.email, owner.password, "client_activate", { client_id: clientId });
  const project = await rpcAs<string>(admin.email, admin.password, "project_create", {
    client_id: clientId,
    name: "At once reels",
    recurrence: "monthly",
    stages: ["Script", "Shoot"],
    items: ["Reel 1"],
  });
  const [item] = await serviceSelect<{ id: string }>(
    `project_items?project_id=eq.${project}&select=id`,
  );
  const taskId = await task(client);
  const person = `/people/${await memberIdOf(USERS.staff.email)}`;
  const work = `/clients/${clientId}/projects/${project}`;

  for (const [path, more, line, name] of [
    [`/tasks/${taskId}`, "Task actions", "Edit task", "Edit task"],
    [`/tasks/${taskId}`, "Task actions", "Add a stage", "Add a stage"],
    [`/tasks/${taskId}`, "Task actions", "Change approver", "Change approver"],
    [person, /^Actions for /, "Change sign-in email", /^Change the sign-in for /],
    [person, /^Actions for /, "Deactivate", /^Deactivate /],
    [`/clients/${clientId}`, /^Actions for /, "Change who runs it", /^Change who runs /],
    [work, /^Actions for /, "Edit details", "Edit details"],
    [`${work}?item=${item!.id}`, "item-more", "Save as template", "Save as template"],
  ] as const) {
    await test.step(`${line} (${path.split("/")[1]})`, async () => {
      await open(page, path);
      await pick(page, more, line);
      // Soft: each window is looked at, also when one before it doesn't come.
      const box = page.getByRole("dialog", { name }).or(page.getByRole("alertdialog", { name }));
      await expect.soft(box).toBeVisible();
      const came = await page.evaluate(() => (window as Held).__came);
      info.annotations.push({
        type: "tap to window",
        description: `${line}: ${Math.round((came?.window ?? NaN) - (came?.tap ?? 0))} ms`,
      });
    });
  }
  await test.step("New project (the pointer or the keyboard on its button asks for it)", async () => {
    await open(page, `/clients/${clientId}`);
    const button = page.getByRole("button", { name: "New project" });
    await button.focus();
    await page.waitForLoadState("networkidle");
    await hold(page);
    await button.click();
    await expect.soft(page.getByRole("dialog", { name: /^New project/ })).toBeVisible();
    const came = await page.evaluate(() => (window as Held).__came);
    info.annotations.push({
      type: "tap to window",
      description: `New project: ${Math.round((came?.window ?? NaN) - (came?.tap ?? 0))} ms`,
    });
  });
  await cancel(taskId);
  await removeClientFixture(client);
});

test("Edit comes also while the page is being read again", async ({ page }, info) => {
  // The page is read again on coming back to it and with each new alert. React draws every transition under way
  // together, so a window drawn in one stood back until the server had answered (found by a reader, 24 Dec 2026).
  const taskId = await task(`At once again ${info.project.name}`);
  const path = `/tasks/${taskId}`;
  await open(page, path);
  // Its code and the day's answer come with the ⋯ the first time: they are here before the re-read is held.
  await page.getByRole("button", { name: "Task actions" }).click();
  await expect(page.getByRole("menuitem", { name: "Edit task" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.goBack();
  await expect(page.getByRole("menu")).toHaveCount(0);

  const again = await holdNextRefresh(page, path);
  try {
    await page.evaluate(() =>
      (window as unknown as { next: { router: { refresh: () => void } } }).next.router.refresh(),
    );
    await again.held;
    await pick(page, "Task actions", "Edit task", () => Promise.resolve());
    await expect(page.getByRole("dialog", { name: "Edit task" })).toBeVisible();
  } finally {
    again.release();
  }
  await cancel(taskId);
});

test("a window whose code can't be had says so on the page, as before", async ({ page }, info) => {
  const taskId = await task(`At once lost ${info.project.name}`);
  await open(page, `/tasks/${taskId}`);
  await page.getByRole("button", { name: "Task actions" }).click();
  await expect(page.getByRole("menuitem", { name: "Add a stage" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.route("**/_next/static/chunks/**", (route) => route.abort());
  await page.getByRole("menuitem", { name: "Add a stage" }).click();
  await expect(page.getByRole("button", { name: "Reload" }).first()).toBeVisible();
  await page.unroute("**/_next/static/chunks/**");
  await cancel(taskId);
});
