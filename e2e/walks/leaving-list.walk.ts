import { expect, type Locator, type Page, test, type TestInfo } from "@playwright/test";

import { animationsSettled, hydrated, openTaskActions, scrollByHand, taskView } from "../helpers";
import { type Api, asMember } from "./as-member";
import { makeGone, makePeople, settlePeople, type WalkPeople } from "./leaving-list-people";
import { HOME } from "./role";

/**
 * "When somebody leaves" (owner 26 Dec 2026), walked as the Owner on the branch preview at the laptop
 * width and at 375 px, on people and tasks it makes itself and settles again. For an Admin who runs
 * clients it only looks: the window is opened and cancelled. Its log holds counts only.
 */
const walked = (info: TestInfo, what: string) =>
  process.stdout.write(`walk [${info.project.name}] ${what}\n`);

async function press(page: Page, info: TestInfo, target: Locator): Promise<void> {
  await scrollByHand(page, target);
  await (info.project.name.startsWith("phone") ? target.tap() : target.click());
}

async function openWindow(page: Page, info: TestInfo, id: string) {
  await page.goto(`/people/${id}`);
  await hydrated(page);
  return again(page, info);
}

async function again(page: Page, info: TestInfo) {
  await press(page, info, page.getByRole("button", { name: /^Actions for / }).first());
  await animationsSettled(page);
  await press(page, info, page.getByRole("menuitem", { name: "Deactivate" }));
  const window_ = page.getByRole("dialog", { name: /^Deactivate / });
  await expect(window_).toBeVisible();
  await expect(window_.locator('[data-slot$="-loading"]')).toHaveCount(0);
  await animationsSettled(page);
  return { window_, red: window_.getByRole("button", { name: /^Deactivate / }) };
}

async function choose(page: Page, info: TestInfo, control: Locator, name: string) {
  await press(page, info, control);
  await animationsSettled(page);
  await press(page, info, page.getByRole("option", { name, exact: true }));
  await animationsSettled(page);
}

/** Made and settled outside the walked steps' own time: on staging each call takes most of a second. */
test.describe("a person with three open tasks leaves", () => {
  test.describe.configure({ mode: "serial" });
  const markOf = (info: TestInfo) =>
    info.project.name.startsWith("phone") ? "script-phone" : "script-laptop";
  let api: Api;
  let made: WalkPeople;

  test("the practice people are there", async ({ page }, info) => {
    await page.goto(HOME);
    await hydrated(page);
    api = await asMember(page);
    made = await makePeople(api, markOf(info));
    expect(made.tasks).toHaveLength(3);
  });

  test("their tasks move with them, in one tap", async ({ page }, info) => {
    const mark = markOf(info);
    const taker = `Walk Taker ${mark}`;
    const { window_, red } = await openWindow(page, info, made.leaver);
    await expect(red).toBeDisabled();
    await expect(window_).toContainText(`${taker} is on “Walk ${mark} · Plan” too`);
    await choose(page, info, window_.getByLabel(/3 open tasks to$/), taker);
    await expect(red).toBeEnabled();
    await press(page, info, window_.getByRole("button", { name: "Choose per task" }));
    await expect(window_.locator('[data-slot="task-handover-list"] > li')).toHaveCount(3);
    await window_.evaluate((one) => one.scrollTo(0, 0));
    await expect(red).toBeInViewport({ ratio: 1 });
    await press(page, info, red);
    await expect(page.getByText("Deactivated · 3 tasks moved")).toBeVisible();
    const now = await api<{ primary_owner_id: string }[]>(
      `tasks?id=in.(${made.tasks.join(",")})&select=primary_owner_id`,
    );
    expect(now.map((task) => task.primary_owner_id)).toEqual(Array(3).fill(made.taker));
    walked(info, "3 tasks moved, the red button on the screen throughout");
  });

  test.afterAll(async ({}, info) => {
    if (api) await settlePeople(api, markOf(info));
  });
});

test("a task whose lead has left says so, and so does Edit task", async ({ page }, info) => {
  await page.goto(HOME);
  await hydrated(page);
  const api = await asMember(page);
  const mark = info.project.name.startsWith("phone") ? "script-phone" : "script-laptop";
  const gone = `Walk Gone ${mark}`;
  try {
    // Today's own call moves nothing: the task keeps somebody who has left.
    const task = await makeGone(api, mark);
    await page.goto(`/tasks/${task}`);
    await hydrated(page);
    await press(page, info, taskView(page, "details"));
    await expect(page.locator('[data-slot="task-person"]:visible')).toContainText(`${gone} · left`);
    // They led it: the task's own line says so.
    await expect(
      page.getByText(`${gone} has left. Choose who leads it.`).filter({ visible: true }),
    ).toHaveCount(1);
    await openTaskActions(page);
    await press(page, info, page.getByRole("menuitem", { name: "Edit task" }));
    await expect(page.locator('[data-slot="task-assignee"]')).toContainText(gone);
    walked(info, "left: on the task and in Edit task");
  } finally {
    await settlePeople(api, mark);
  }
});

test("an Admin who runs clients: the window is looked at, its choices kept, then cancelled", async ({
  page,
}, info) => {
  await page.goto(HOME);
  await hydrated(page);
  const api = await asMember(page);
  const clients = await api<{ admin_id: string; admin: { role: string; status: string } }[]>(
    "clients?admin_id=not.is.null&select=admin_id,admin:members!admin_id(role,status)&limit=200",
  );
  const id = clients.find(
    (one) => one.admin.role === "admin" && one.admin.status === "active",
  )?.admin_id;
  if (!id) return walked(info, "0 Admins run a client");
  const first = await openWindow(page, info, id);
  await expect(first.red).toBeDisabled();
  const reason = first.window_.getByLabel("Reason (optional)");
  await reason.fill("Only looking");
  const lines = first.window_.locator('[data-slot="still-waiting"] a');
  const early = lines.filter({ hasText: /^(Leaving early|Left early, not answered)/ });
  walked(info, `${await early.count()} lines about leaving early`);
  const count = await lines.count();
  if (count > 0) {
    await press(page, info, lines.first());
    await expect(first.window_).toBeHidden();
    // Their own tab took the page's place; another screen (Approvals) is left with Back.
    if (!page.url().includes(`/people/${id}`)) await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/people/${id}`));
    await hydrated(page);
    const back = await again(page, info);
    await expect(back.window_.getByLabel("Reason (optional)")).toHaveValue("Only looking");
  }
  await press(page, info, page.getByRole("button", { name: "Cancel" }));
  await expect(first.window_).toBeHidden();
  const forgotten = await again(page, info);
  await expect(forgotten.window_.getByLabel("Reason (optional)")).toHaveValue("");
  await press(page, info, page.getByRole("button", { name: "Cancel" }));
  const [still] = await api<{ status: string }[]>(`members?id=eq.${id}&select=status`);
  expect(still?.status).toBe("active");
  walked(info, `${count} lines still waiting; opened, came back, cancelled`);
});
