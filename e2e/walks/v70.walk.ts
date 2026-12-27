import { expect, type Locator, type Page, test } from "@playwright/test";

import { addISTDays, todayIST } from "../../src/core/time";
import {
  answerStartPrompt,
  chooseClient,
  chooseTaskType,
  closePeoplePicker,
  hideAndShow,
  hydrated,
  openPeoplePicker,
  pageHeader,
  taskView,
} from "../helpers";

/**
 * v7.0 "Reliable anywhere", its first release (a weak signal, nothing made twice), walked as a person
 * does on its branch preview (docs/handoff/v7.0-owner-walk-script.md), as the walk's role
 * (`WALK_ROLE`), at the laptop width and at 375 px. The answer to one tap is lost after MaxOff has
 * saved it, as a signal that drops on the way back loses it. Everything it makes is named
 * "WALK v7.0 · …" and is cancelled or withdrawn at the end.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const phone = (name: string) => name.startsWith("phone");
/** One walk's own things, told from an earlier walk's on the same database. */
const RUN = crypto.randomUUID().slice(0, 4);
const named = (what: string, project: string) => `WALK v7.0 · ${what} (${project} ${RUN})`;

async function press(locator: Locator, project: string): Promise<void> {
  if (phone(project)) await locator.tap();
  else await locator.click();
}

/** From here, the answer to the next thing sent never arrives; whatever is sent after it passes. */
async function loseTheNextAnswer(page: Page): Promise<() => number> {
  let sent = 0;
  await page.route("**/*", async (route) => {
    const request = route.request();
    const sends = request.method() === "POST" && request.headers()["next-action"] !== undefined;
    if (!sends) return route.fallback();
    sent += 1;
    if (sent > 1) return route.fallback();
    await route.fetch();
    return route.abort("internetdisconnected");
  });
  return () => sent;
}

async function retry(scope: Locator, project: string): Promise<void> {
  const failed = scope.locator('[data-slot="action-failed"]');
  await expect(failed).toContainText(
    "Couldn't reach MaxOff. Check your connection and try again.",
    {
      timeout: 15_000,
    },
  );
  await press(failed.getByRole("button", { name: "Retry" }), project);
}

/** How many times the words stand in the list on screen. */
const count = (page: Page, words: string) =>
  page.locator("main").getByText(words, { exact: true }).filter({ visible: true }).count();

/** Closed after a lost answer, the form says it may be saved; "Keep editing" brings all of it back. */
async function mayBeSaved(dialog: Locator, project: string) {
  const page = dialog.page();
  await expect(dialog.locator('[data-slot="action-failed"]')).toBeVisible({ timeout: 15_000 });
  await press(dialog.getByRole("button", { name: "Cancel" }), project);
  const ask = page.getByRole("alertdialog", { name: "It may already be saved" });
  await expect(ask).toContainText("Send it again to be sure, or close and check.");
  await press(ask.getByRole("button", { name: "Keep editing" }), project);
  await expect(ask).toBeHidden();
}

test("a new thing whose answer is lost: Retry finds the first one, and there is one", async ({
  page,
}, info) => {
  const project = info.project.name;
  await page.goto("/tasks");
  await answerStartPrompt(page);
  await hydrated(page);

  if (ROLE === "staff") {
    const title = named("suggestion", project);
    await press(page.locator('[data-slot="suggest-task"]:visible'), project);
    const dialog = page.getByRole("dialog", { name: "Suggest a task" });
    await dialog.getByLabel("What needs doing").fill(title);
    const sent = await loseTheNextAnswer(page);
    await press(dialog.getByRole("button", { name: "Send suggestion" }), project);
    await mayBeSaved(dialog, project);
    await retry(dialog, project);
    await expect(dialog).toBeHidden();
    expect(sent()).toBe(2);
    await page.unrouteAll({ behavior: "wait" });
    // Once in the list; withdrawn, so staging keeps no open one.
    await page.goto("/tasks/requests");
    await hydrated(page);
    await expect.poll(() => count(page, title)).toBe(1);
    const row = page.locator("main li, main article, main tr").filter({ hasText: title }).first();
    await press(row.getByRole("button", { name: "Withdraw" }), project);
    const confirm = page.getByRole("alertdialog", { name: "Withdraw your suggestion?" });
    await press(confirm.getByRole("button", { name: "Withdraw suggestion" }), project);
    await expect(confirm).toBeHidden();
    return;
  }

  const title = named("task", project);
  await press(page.getByRole("button", { name: "New task" }), project);
  const dialog = page.locator('[data-slot="task-form-dialog"]');
  await chooseTaskType(page, dialog, "Normal");
  await dialog.getByLabel("Title").fill(title);
  const picker = await openPeoplePicker(page, dialog);
  await picker.getByRole("checkbox").first().check();
  await closePeoplePicker(page);
  await dialog.getByLabel("Deadline").fill(addISTDays(todayIST(), 21));
  const sent = await loseTheNextAnswer(page);
  await chooseClient(page, dialog);
  await press(dialog.getByRole("button", { name: "Create task" }), project);
  await mayBeSaved(dialog, project);
  // This form is drawn anew after "Keep editing", with its words and its key: its own button sends it again.
  await press(dialog.getByRole("button", { name: "Create task" }), project);
  await expect(page).toHaveURL(/\/tasks\/[0-9a-f-]{36}$/, { timeout: 15_000 });
  await expect(pageHeader(page)).toContainText(title);
  expect(sent()).toBe(2);
  await page.unrouteAll({ behavior: "wait" });
  await hydrated(page);

  // Its chat: the next message, typed while the first is on its way, stays in the box.
  await expect(page.locator('[data-slot="task-tabs"]')).toHaveAttribute("data-live", "");
  await press(taskView(page, "chat"), project);
  const chat = page.locator(
    '[data-slot="task-chat-sheet"]:visible, [data-slot="task-panel-chat"]:visible',
  );
  const field = chat.getByRole("textbox", { name: "Message" });
  await field.fill("WALK one");
  await press(chat.getByRole("button", { name: "Send" }), project);
  await field.fill("WALK two");
  await expect(chat.locator('[data-slot="task-comment"]')).toHaveCount(1, { timeout: 15_000 });
  await expect(field).toHaveValue("WALK two");
  // Its answer lost: "Not sent yet", and Retry leaves it there once.
  const messages = await loseTheNextAnswer(page);
  await press(chat.getByRole("button", { name: "Send" }), project);
  await expect(chat.locator('[data-slot="action-failed"]')).toBeVisible({ timeout: 15_000 });
  await expect(chat).toContainText("Not sent yet");
  await retry(chat, project);
  await expect(chat.locator('[data-slot="task-comment"]')).toHaveCount(2, { timeout: 15_000 });
  await expect(chat).not.toContainText("Not sent yet");
  expect(messages()).toBe(2);
  await page.unrouteAll({ behavior: "wait" });
  if (phone(project)) await page.goBack();

  // Its ⋯, Edit, nothing changed, Cancel: one back leaves the task.
  await press(page.getByRole("button", { name: "Task actions" }), project);
  await press(page.getByRole("menuitem", { name: "Edit task" }), project);
  const edit = page.getByRole("dialog", { name: "Edit task" });
  await expect(edit).toBeVisible();
  await press(edit.getByRole("button", { name: "Cancel" }), project);
  await expect(edit).toBeHidden();
  await expect(page).toHaveURL(/\/tasks\/[0-9a-f-]{36}$/);
  await page.goBack();
  await expect(page).not.toHaveURL(/\/tasks\/[0-9a-f-]{36}/);
  await page.goForward();
  await expect(pageHeader(page)).toContainText(title);
  await hydrated(page);

  // Once in All tasks, then cancelled.
  await press(page.getByRole("button", { name: "Task actions" }), project);
  await press(page.getByRole("menuitem", { name: "Cancel task" }), project);
  const cancel = page.getByRole("dialog", { name: "Cancel this task?" });
  await cancel.getByRole("textbox").fill("The v7.0 walk's own task");
  await press(cancel.getByRole("button", { name: "Cancel task" }), project);
  await expect(cancel).toBeHidden();
  await page.goto(`/tasks/all?state=cancelled&q=${encodeURIComponent(title)}`);
  await hydrated(page);
  await expect.poll(() => count(page, title)).toBe(1);
});

/** The lists each role has that grow longer than a screen, the longest first. */
const LISTS: Record<string, readonly string[]> = {
  owner: ["/today/people", "/people", "/tasks/all", "/clients"],
  admin: ["/people", "/tasks/all", "/clients", "/notifications"],
  staff: ["/tasks", "/notifications"],
};

test("back returns to the place in a list", async ({ page }, info) => {
  // The phone is put away for a real half minute: longer than a test's usual limit by itself.
  test.slow();
  // A row far down the first of them that is longer than a screen and a half.
  const deep = async () => {
    for (const path of LISTS[ROLE] ?? []) {
      await page.goto(path);
      await answerStartPrompt(page);
      await hydrated(page);
      await page.waitForLoadState("networkidle");
      const found = await page.evaluate(() => {
        const rows = [
          ...document.querySelectorAll<HTMLAnchorElement>(
            "main li a[href], main tr a[href], main a[data-slot]",
          ),
        ].filter(
          (row) =>
            /^\/(people|tasks|clients)\/[0-9a-f-]{36}/.test(row.getAttribute("href") ?? "") &&
            row.getClientRects().length > 0,
        );
        const row = rows.find(
          (each) => each.getBoundingClientRect().top + window.scrollY > window.innerHeight * 1.5,
        );
        row?.setAttribute("data-walk-row", "");
        return row !== undefined;
      });
      if (found) return path;
    }
    return null;
  };
  const list = await deep();
  test.skip(list === null, "MANUAL: no list here is longer than a screen and a half");

  const row = page.locator("[data-walk-row]");
  await row.scrollIntoViewIfNeeded();
  const place = () => page.evaluate(() => Math.round(window.scrollY));
  const y = await place();
  await press(row, info.project.name);
  await expect(page).not.toHaveURL((url) => url.pathname === list);
  await hydrated(page);
  await page.waitForLoadState("networkidle");
  // Put away for half a minute: the screen is read again, and the list the phone kept is dropped.
  await page.waitForTimeout(31_000);
  await hideAndShow(page);
  await page.waitForLoadState("networkidle");
  await page.goBack();
  await expect(page).toHaveURL((url) => url.pathname === list);
  await expect.poll(place, { timeout: 15_000 }).toBeGreaterThan(y - 100);
  await page.waitForTimeout(2_000);
  expect(Math.abs((await place()) - y), "the list is where it was left").toBeLessThan(100);
});

/** A tab of the bottom bar, or the sidebar's link on a laptop. */
const tab = (page: Page, path: string) =>
  page.locator(`a[href="${path}"]`).filter({ visible: true }).first();

test("two quick backs are two", async ({ page }, info) => {
  const home = ROLE === "staff" ? "/my-day" : "/today";
  await page.goto(home);
  await answerStartPrompt(page);
  await hydrated(page);
  await press(tab(page, "/tasks"), info.project.name);
  await expect(page).toHaveURL(/\/tasks$/);
  await hydrated(page);
  const task = page.locator('main [data-slot="task-row"] a[href^="/tasks/"]').first();
  await task.or(page.locator('main [data-slot="empty-state"]')).first().waitFor();
  test.skip((await task.count()) === 0, "MANUAL: no task on this sign-in's Tasks");
  await press(task, info.project.name);
  await expect(page).toHaveURL(/\/tasks\/[0-9a-f-]{36}/);
  await page.evaluate(() => {
    window.history.back();
    window.setTimeout(() => window.history.back(), 80);
  });
  await expect(page).toHaveURL(new RegExp(`${home}$`), { timeout: 15_000 });
  await expect(pageHeader(page)).toContainText(ROLE === "staff" ? "My Day" : "Today");
});

test("a form asks before back loses what was typed", async ({ page }, info) => {
  const project = info.project.name;
  const crew = ROLE === "staff";
  await page.goto(crew ? "/leave" : "/clients");
  await answerStartPrompt(page);
  await hydrated(page);
  const opens = crew ? "Request leave" : "New client";
  const what = crew ? "leave request" : "client";
  await press(page.getByRole("button", { name: opens }).filter({ visible: true }).first(), project);
  const form = page.getByRole("dialog", { name: opens });
  const field = crew ? form.getByLabel("Reason (optional)") : form.getByLabel("Client name");
  await field.fill(named("typed, never sent", project));
  const ask = page.getByRole("alertdialog", { name: `Discard this ${what}?` });
  await page.goBack();
  await expect(ask).toBeVisible();
  await press(ask.getByRole("button", { name: "Keep editing" }), project);
  await expect(ask).toBeHidden();
  await expect(field).toHaveValue(named("typed, never sent", project));
  await page.goBack();
  await press(ask.getByRole("button", { name: `Discard ${what}` }), project);
  // At once: the form and its question are still stepping back in history.
  await press(tab(page, "/tasks"), project);
  await expect(page).toHaveURL(/\/tasks$/);
  await expect(form).toBeHidden();
  await expect(pageHeader(page)).toContainText(/tasks/i);
});

test("Approve from a review sheet, then Undo: one back leaves Approvals", async ({
  page,
}, info) => {
  test.skip(ROLE !== "owner", "the Owner's step");
  const project = info.project.name;
  await page.goto("/today");
  await answerStartPrompt(page);
  await hydrated(page);
  await press(tab(page, "/approvals"), project);
  await expect(page).toHaveURL(/\/approvals$/);
  await hydrated(page);
  await page.waitForLoadState("networkidle");
  const review = page
    .locator('[data-slot="approval-group"]:is([data-group="attendance"], [data-group="tasks"])')
    .locator('[data-slot="approval-row-open"]')
    .filter({ visible: true })
    .first();
  test.skip((await review.count()) === 0, "MANUAL: no day and no task waits in Approvals");
  await press(review, project);
  const sheet = page.locator('[data-slot="review-sheet"]');
  await press(sheet.locator('[data-slot="review-approve"]'), project);
  await expect(sheet).toBeHidden();
  // Undone inside its six seconds: nothing was approved.
  const undo = page.getByRole("button", { name: "Undo" });
  await press(undo, project);
  await expect(undo).toBeHidden();
  await page.goBack();
  await expect(page).toHaveURL(/\/today$/);
});

test("Help says what to do when the signal is weak", async ({ page }, info) => {
  await page.goto("/me/guide");
  await answerStartPrompt(page);
  await hydrated(page);
  await page.locator('[data-slot="guide-search"]').fill("signal");
  // A search opens what it finds when it finds little; otherwise the topic is tapped open.
  const topic = page
    .locator('[data-slot="guide-topic"]')
    .filter({ hasText: "When the signal is weak" });
  const toggle = topic.locator('[data-slot="guide-topic-toggle"]');
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute("aria-expanded")) !== "true")
    await press(toggle, info.project.name);
  await expect(topic).toContainText("Retry never makes a second copy.");
});
