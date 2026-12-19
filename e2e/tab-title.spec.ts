import type { Page, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";
import {
  hydrated,
  memberIdOf,
  removeTasksTitled,
  rpcAs,
  storageStateFor,
  taskTypeId,
  USERS,
} from "./helpers";
import { addISTDays, istInstant, todayIST } from "../src/core/time";

/**
 * The tab's title while a task opens (the Owner's check, 19 Dec 2026). Opened from another task,
 * the tab said a page seen earlier ("All tasks", another task) until the task's data came. Now it
 * says "Task" meanwhile, then the task, at every frame.
 */
test.use({ storageState: storageStateFor("owner") });

async function task(info: TestInfo, title: string): Promise<string> {
  return rpcAs<string>(USERS.owner.email, USERS.owner.password, "task_create", {
    title,
    description: null,
    task_type_id: await taskTypeId("Normal"),
    client_id: null,
    priority: "medium",
    due_at: istInstant(addISTDays(todayIST(), 3), "18:00"),
    assignee_ids: [await memberIdOf(USERS.staff.email)],
    primary_owner_id: await memberIdOf(USERS.staff.email),
    approving_admin_id: null,
  });
}

/** Every title the tab shows for 3 s from now, with the address it showed it on. */
function titles(page: Page): Promise<{ title: string; path: string; screen: string }[]> {
  return page.evaluate(async () => {
    const seen: { title: string; path: string; screen: string }[] = [];
    const end = performance.now() + 3000;
    while (performance.now() < end) {
      // What the screen shows: a task page (by its title), the task's skeleton, or another page.
      const shown = document.querySelector<HTMLElement>(
        '#main [data-slot="task-title-full"][data-title]',
      );
      const screen = shown
        ? `task:${shown.dataset.title}`
        : document.querySelector('#main [data-slot="loading-task-tabs"]')
          ? "skeleton"
          : "other";
      const now = { title: document.title, path: window.location.pathname, screen };
      const last = seen[seen.length - 1];
      if (!last || last.title !== now.title || last.path !== now.path || last.screen !== now.screen)
        seen.push(now);
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    return seen;
  });
}

/** In the app, as a link or an alert does (Next's own router). */
function push(page: Page, href: string): Promise<void> {
  return page.evaluate(
    (to) =>
      (window as unknown as { next: { router: { push(h: string): void } } }).next.router.push(to),
    href,
  );
}

test("opening a task from another task: the tab says 'Task', then that task, never a page seen earlier", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "a tab title: one check is enough");
  const prefix = `Tab ${info.project.name} `;
  await removeTasksTitled(prefix);
  const a = await task(info, `${prefix}first`);
  const b = await task(info, `${prefix}second`);
  const names = new Map([
    [`/tasks/${a}`, `${prefix}first`],
    [`/tasks/${b}`, `${prefix}second`],
  ]);
  /**
   * While a task or its skeleton is on screen, the tab says "Task", the task of the address, or
   * the task on screen; never another page. A frame still showing the page tapped from (the router
   * keeps it until the task answers) may keep that page's title: it matches the screen.
   */
  const check = async (seen: Promise<{ title: string; path: string; screen: string }[]>) => {
    for (const step of await seen) {
      if (step.screen === "other") continue;
      const allowed = ["Task · MaxOff"];
      const own = names.get(step.path);
      if (own) allowed.push(`${own} · MaxOff`);
      if (step.screen.startsWith("task:")) allowed.push(`${step.screen.slice(5)} · MaxOff`);
      expect(allowed, JSON.stringify(step)).toContain(step.title);
    }
  };

  await page.goto("/tasks/all");
  await hydrated(page);
  // All tasks → A, in the app.
  let seen = titles(page);
  await push(page, `/tasks/${a}`);
  await check(seen);
  await expect(page).toHaveTitle(`${prefix}first · MaxOff`);

  // A → B, in the app: never "All tasks" or A's title on B's address.
  seen = titles(page);
  await push(page, `/tasks/${b}`);
  await check(seen);
  await expect(page).toHaveTitle(`${prefix}second · MaxOff`);

  // Back to A, forward to B.
  seen = titles(page);
  await page.goBack();
  await check(seen);
  await expect(page).toHaveTitle(`${prefix}first · MaxOff`);
  seen = titles(page);
  await page.goForward();
  await check(seen);
  await expect(page).toHaveTitle(`${prefix}second · MaxOff`);

  // A row tapped on All tasks (prefetched, as the team does), after both were opened.
  await push(page, "/tasks/all");
  await expect(page).toHaveTitle("All tasks · MaxOff");
  await page.getByRole("searchbox", { name: "Search tasks" }).fill(`${prefix}first`);
  const row = page.locator(`a[href="/tasks/${a}"]`).filter({ visible: true }).first();
  await expect(row).toBeVisible();
  seen = titles(page);
  await row.click();
  await check(seen);
  await expect(page).toHaveTitle(`${prefix}first · MaxOff`);
  await removeTasksTitled(prefix);
});

test("opening a lower row on All tasks after the rows were prefetched: the tab never names another listed task", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "a tab title: one check is enough");
  // The Owner's audit of the live app (19 Dec 2026): opening a task from All tasks showed the name
  // of a different task, never opened: a prefetched row's title, not only the page before.
  const prefix = `Tabrows ${info.project.name} `;
  await removeTasksTitled(prefix);
  const ids: string[] = [];
  for (let n = 1; n <= 6; n += 1) ids.push(await task(info, `${prefix}row ${n}`));
  const names = new Map(ids.map((id, n) => [`/tasks/${id}`, `${prefix}row ${n + 1}`]));

  await page.goto("/tasks/all");
  await hydrated(page);
  await page.getByRole("searchbox", { name: "Search tasks" }).fill(prefix);
  for (const id of ids) {
    await expect(
      page.locator(`a[href="/tasks/${id}"]`).filter({ visible: true }).first(),
    ).toBeVisible();
  }
  // Every row has been on screen long enough for its prefetch.
  await page.waitForTimeout(2000);
  const target = ids[4]!;
  const seen = titles(page);
  await page.locator(`a[href="/tasks/${target}"]`).filter({ visible: true }).first().click();
  const others = [...names.entries()]
    .filter(([path]) => path !== `/tasks/${target}`)
    .map(([, name]) => `${name} · MaxOff`);
  for (const step of await seen) {
    // Never another listed task's name, whatever is on screen.
    expect(others, JSON.stringify(step)).not.toContain(step.title);
    if (step.screen === "other") continue;
    const allowed = ["Task · MaxOff", `${names.get(`/tasks/${target}`)} · MaxOff`];
    if (step.screen.startsWith("task:")) allowed.push(`${step.screen.slice(5)} · MaxOff`);
    expect(allowed, JSON.stringify(step)).toContain(step.title);
  }
  await expect(page).toHaveTitle(`${names.get(`/tasks/${target}`)} · MaxOff`);
  await removeTasksTitled(prefix);
});

test("opening a task from an alert (/open), and back to it: the tab is never empty, 'Task' while it loads", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "a tab title: one check is enough");
  const prefix = `Tab alert ${info.project.name} `;
  await removeTasksTitled(prefix);
  const a = await task(info, `${prefix}first`);
  const full = `${prefix}first · MaxOff`;
  /** No frame has an empty tab; on the task's address, it says "Task" or the task (owner walk, 19 Dec). */
  const check = async (seen: Promise<{ title: string; path: string; screen: string }[]>) => {
    const steps = await seen;
    for (const step of steps) {
      expect(step.title, JSON.stringify(steps)).not.toBe("");
      if (step.path === `/tasks/${a}` || step.screen !== "other") {
        expect(["Task · MaxOff", full], JSON.stringify(steps)).toContain(step.title);
      }
    }
  };

  // The bell's history → an alert: the app's own /open entry, then the task over its list.
  await page.goto("/notifications");
  await hydrated(page);
  let seen = titles(page);
  await push(page, `/open?to=/tasks/${a}`);
  await check(seen);
  await expect(page).toHaveTitle(full);

  // To another page and back to the task.
  await push(page, "/tasks/all");
  await expect(page).toHaveTitle("All tasks · MaxOff");
  seen = titles(page);
  await page.goBack();
  await check(seen);
  await expect(page).toHaveTitle(full);

  // A push tap: the entry opened as a document load.
  seen = (async () => {
    await page.goto(`/open?to=/tasks/${a}`);
    return titles(page);
  })();
  await check(seen);
  await expect(page).toHaveTitle(full);
  await removeTasksTitled(prefix);
});
