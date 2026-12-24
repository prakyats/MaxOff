import type { Page } from "@playwright/test";

import { addISTDays, istInstant, todayIST } from "../src/core/time";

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

/**
 * A laptop's keyboard: what takes the focus is never behind something that floats (WCAG 2.4.11). The
 * browser scrolls a focused control only to the window's edge, where the top bar, the task's Work /
 * Chat bar or, zoomed to the phone's layout, the bottom bar lies over it. `globals.css` keeps room.
 */
test.use({ storageState: storageStateFor("owner") });
test.skip(({ isMobile }) => Boolean(isMobile), "a laptop's keyboard");

/** Presses `key` up to `presses` times; names each control of the page whose middle something covers. */
async function covered(page: Page, key: "Tab" | "Shift+Tab", presses: number) {
  const hidden: string[] = [];
  let met = 0;
  for (let press = 0; press < presses; press += 1) {
    await page.keyboard.press(key);
    const at = await page.evaluate(() => {
      const focus = document.activeElement;
      if (!focus?.closest("main")) return null;
      const box = focus.getClientRects()[0] ?? focus.getBoundingClientRect();
      const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return {
        name: (focus.getAttribute("aria-label") ?? focus.textContent ?? "").trim().slice(0, 40),
        seen: top !== null && (focus.contains(top) || top.contains(focus)),
      };
    });
    if (!at) continue;
    met += 1;
    if (!at.seen) hidden.push(at.name);
  }
  return { hidden, met };
}

const toTheFoot = (page: Page) =>
  page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));

test("Shift+Tab up a long page and the task page: never under the top bar or Work / Chat", async ({
  page,
}, info) => {
  // A 1920 px screen at 200 %.
  await page.setViewportSize({ width: 960, height: 540 });
  await page.goto("/me/guide");
  await hydrated(page);
  await toTheFoot(page);
  const guide = await covered(page, "Shift+Tab", 40);
  expect(guide.met).toBeGreaterThan(20);
  expect(guide.hidden).toEqual([]);

  // A list whose heading row sticks under the top bar as well, on a laptop's own width.
  await page.setViewportSize({ width: 1280, height: 420 });
  await page.goto("/people");
  await hydrated(page);
  await expect(page.locator("main tbody tr").first()).toBeVisible();
  await toTheFoot(page);
  const people = await covered(page, "Shift+Tab", 30);
  expect(people.met).toBeGreaterThan(8);
  expect(people.hidden).toEqual([]);
  await page.setViewportSize({ width: 960, height: 540 });

  const title = `Focus in sight (${info.project.name})`;
  await removeTasksTitled(title);
  const staff = await memberIdOf(USERS.staff.email);
  const id = await rpcAs<string>(USERS.owner.email, USERS.owner.password, "task_create", {
    title,
    description: Array.from({ length: 30 }, (_, line) => `Line ${line + 1}`).join("\n"),
    task_type_id: await taskTypeId("Normal"),
    client_id: null,
    priority: "medium",
    due_at: istInstant(addISTDays(todayIST(), 3), "18:00"),
    assignee_ids: [staff],
    primary_owner_id: staff,
    approving_admin_id: null,
    stages: ["Shoot", "Edit"],
  });
  await page.goto(`/tasks/${id}`);
  await hydrated(page);
  await expect(page.locator('[data-slot="task-tabs"]')).toBeVisible();
  await toTheFoot(page);
  const task = await covered(page, "Shift+Tab", 30);
  expect(task.met).toBeGreaterThan(5);
  expect(task.hidden).toEqual([]);

  // Two columns: the right side stands still while the page is scrolled, so Tab there moves nothing.
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.evaluate(() => window.scrollTo(0, 300));
  await page.keyboard.press("Tab");
  const moved = await page.evaluate(() => {
    const from = window.scrollY;
    const side = document.querySelector('[data-slot="task-side"]')!;
    const stops = [
      ...side.querySelectorAll<HTMLElement>("button:not(:disabled), a[href], textarea"),
    ].filter((one) => one.getClientRects().length > 0);
    return stops.map((one) => {
      one.focus();
      const by = window.scrollY - from;
      window.scrollTo(0, from);
      return by;
    });
  });
  expect(moved.length).toBeGreaterThan(1);
  expect(moved.filter((by) => by !== 0)).toEqual([]);
  await removeTasksTitled(title);
});

test("a 1280 px laptop at 200 %: Tab never stops behind the bottom bar or what floats over it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 640, height: 400 });
  for (const url of ["/calendar?view=month", "/me/guide", "/tasks"]) {
    await page.goto(url);
    await hydrated(page);
    const down = await covered(page, "Tab", 60);
    expect(down.met, url).toBeGreaterThan(5);
    expect(down.hidden, url).toEqual([]);
  }
});
