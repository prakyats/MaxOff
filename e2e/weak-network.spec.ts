import type { Locator, Page, Request, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";

import { addISTDays, istInstant, todayIST } from "../src/core/time";
import { NETWORK_ERROR_MESSAGE, SLOW_MESSAGE } from "../src/core/ui/action/network-error";
import {
  actionId,
  addTaskPeople,
  answerStartPrompt,
  asksForScreen,
  chooseClient,
  chooseTaskType,
  createFromNewProject,
  holdReads,
  hydrated,
  insertAs,
  memberIdOf,
  ownSession,
  pageHeader,
  removeClientFixture,
  removeRequestsTitled,
  removeTasksTitled,
  rpcAs,
  serviceRest,
  serviceSelect,
  storageStateFor,
  taskTypeId,
  taskView,
  USERS,
  withoutLiveUpdates,
  RED_PNG,
  personLooks,
  phoneLooks,
} from "./helpers";

/**
 * Weak network (v7.0 unit 2, "Reliable anywhere"; owner Q1 and Q3, 14 Nov 2026). A create made
 * often is repeat-safe: its form sends one request key per opening, so when the reply is lost after
 * MaxOff saved it (the phone's signal dropped on the way back), **Retry** is answered with what was
 * saved, never a second one. The reply is lost here exactly that way: the request reaches the
 * server, which answers, and the answer is thrown away before the page sees it.
 */
const ACTIONS = {
  suggestion: ["src/modules/tasks/actions/requests.ts", "createRequest"],
  task: ["src/modules/tasks/actions/tasks.ts", "createTask"],
  message: ["src/modules/tasks/actions/tasks.ts", "addTaskComment"],
  photo: ["src/core/storage/actions.ts", "beginUpload"],
  claim: ["src/modules/expenses/actions/claims.ts", "submitExpenseClaim"],
  leave: ["src/modules/leave/actions/leave.ts", "requestLeave"],
  ownersClient: ["src/modules/clients/actions/clients.ts", "createClient"],
  adminsClient: ["src/modules/clients/actions/clients.ts", "createOwnClient"],
  contact: ["src/modules/clients/actions/clients.ts", "createContact"],
  project: ["src/modules/client-work/actions/projects.ts", "createGroupedProject"],
  deliverable: ["src/modules/client-work/actions/items.ts", "addItem"],
} as const;

// A tap sent through the service worker never meets `page.route`, so its answer could not be lost.
test.use({ serviceWorkers: "block" });

const isCallTo = (name: keyof typeof ACTIONS) => {
  const [filename, exportedName] = ACTIONS[name];
  const id = actionId(filename, exportedName);
  return (request: Request) =>
    request.method() === "POST" && request.headers()["next-action"] === id;
};

/**
 * Loses the answer to the first call of `name`: after the server has made what was asked
 * (`saved`), or before the request ever got there. Later calls pass. Returns how many were sent. Its
 * route stays for the rest of the test: with none left Playwright stops looking, and a tap just after
 * the next one is added could slip past it.
 */
async function loseFirstReply(
  page: Page,
  name: keyof typeof ACTIONS,
  { saved }: { saved: boolean },
): Promise<() => number> {
  const isCall = isCallTo(name);
  let sent = 0;
  await page.route("**/*", async (route) => {
    if (!isCall(route.request())) return route.fallback();
    sent += 1;
    if (sent > 1) return route.fallback();
    if (saved) await route.fetch();
    return route.abort("internetdisconnected");
  });
  return () => sent;
}

/**
 * The open screen's own re-reads wait until the returned release: with the signal gone, nothing else
 * arrives either. One of them (somebody's notification asks for it) would bring a message whose
 * answer was lost, and then there is nothing left to retry.
 */
async function holdReReads(page: Page, path: string): Promise<() => void> {
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/*", async (route) => {
    if (asksForScreen(route.request(), path)) await released;
    return route.fallback();
  });
  return () => release();
}

/** Whether an element shows where it stands: not scrolled away, nor under a form's pinned buttons. */
const shows = (element: Locator) =>
  element.evaluate((node) => {
    const box = node.getBoundingClientRect();
    const top = document.elementFromPoint(
      box.left + Math.min(20, box.width / 2),
      box.top + box.height / 2,
    );
    return top !== null && (node.contains(top) || top.contains(node));
  });

/**
 * The line under the form after a lost reply, and its Retry. Both must show where the person is:
 * New task's were at the end of a long form, under its pinned buttons, so on a phone the tap seemed
 * to do nothing.
 */
async function retryAfterLostReply(scope: Locator): Promise<void> {
  const failed = scope.locator('[data-slot="action-failed"]');
  const retry = failed.getByRole("button", { name: "Retry" });
  await expect(failed).toContainText(NETWORK_ERROR_MESSAGE);
  await expect.poll(() => shows(failed.locator('[data-slot="form-alert"]'))).toBe(true);
  await expect.poll(() => shows(retry)).toBe(true);
  await retry.click();
}

/** A task of the seeded Crew member's own, for its chat. */
async function chatTask(info: TestInfo, what: string) {
  const prefix = named(info, `${what} `);
  await removeTasksTitled(prefix);
  const staffId = await memberIdOf(USERS.staff.email);
  const taskId = await rpcAs<string>(USERS.owner.email, USERS.owner.password, "task_create", {
    title: `${prefix}reel`,
    description: null,
    task_type_id: await taskTypeId("Normal"),
    client_id: null,
    priority: "medium",
    due_at: istInstant(addISTDays(todayIST(), 30), "18:00"),
    assignee_ids: [staffId],
    primary_owner_id: staffId,
  });
  return { taskId, prefix, staffId };
}

/** The question over a form whose answer never came: it says what is true, and "Close" closes. */
const mayBeSaved = (page: Page) =>
  page.getByRole("alertdialog", { name: "It may already be saved" });

async function openChat(page: Page, taskId: string) {
  await page.goto(`/tasks/${taskId}`);
  await hydrated(page);
  await expect(page.locator('[data-slot="task-tabs"]')).toHaveAttribute("data-live", "");
  // A phone's bar opens it; a laptop has it beside the work already.
  await taskView(page, "chat").click();
  const chat = page.locator(
    '[data-slot="task-chat-sheet"]:visible, [data-slot="task-panel-chat"]:visible',
  );
  return {
    chat,
    field: chat.getByRole("textbox", { name: "Message" }),
    send: chat.getByRole("button", { name: "Send" }),
    sending: chat.locator('[data-slot="task-comment-sending"]'),
  };
}

const messagesOn = async (taskId: string) =>
  (
    await serviceSelect<{ body: string }>(
      `task_comments?task_id=eq.${taskId}&select=body&order=created_at`,
    )
  ).map((message) => message.body);

const named = (info: TestInfo, what: string) => `Weak signal ${info.project.name} ${what}`;

test.beforeEach(({}, info) => {
  test.skip(!["desktop", "mobile"].includes(info.project.name), "1280 and 375");
});

test.describe("a create whose reply is lost, as Crew", () => {
  test.use({ storageState: storageStateFor("staff") });

  test("Retry sends the suggestion once: one suggestion, not two", async ({ page }, info) => {
    const title = named(info, "reel for the launch");
    await removeRequestsTitled(title);
    try {
      const sent = await loseFirstReply(page, "suggestion", { saved: true });
      await page.goto("/tasks");
      await hydrated(page);
      await page.locator('[data-slot="suggest-task"]:visible').click();
      const dialog = page.getByRole("dialog", { name: "Suggest a task" });
      await dialog.getByLabel("What needs doing").fill(title);
      await dialog.getByRole("button", { name: "Send suggestion" }).click();

      await expect(dialog.locator('[data-slot="action-failed"]')).toBeVisible();
      await expect(dialog.getByLabel("What needs doing")).toHaveValue(title);
      await retryAfterLostReply(dialog);
      await expect(page.getByText("Suggestion sent")).toBeVisible();
      await expect(dialog).toBeHidden();
      expect(sent(), "it was sent twice").toBe(2);

      const saved = await serviceSelect<{ id: string }>(
        `task_requests?title=eq.${encodeURIComponent(title)}&select=id`,
      );
      expect(saved, "one suggestion, not two").toHaveLength(1);
    } finally {
      await removeRequestsTitled(title);
    }
  });

  test("chat: a message is posted once and in order, and what is typed meanwhile stays", async ({
    page,
  }, info) => {
    const { taskId, prefix } = await chatTask(info, "order in chat");
    // With the signal gone nothing else arrives either: a re-read asked for by somebody's notification
    // would bring the message itself, or hold the next one behind it.
    await withoutLiveUpdates(page);
    try {
      const { chat, field, send, sending } = await openChat(page, taskId);

      // Typed while the one before is still on its way: its answer never clears it.
      const isMessage = isCallTo("message");
      let release = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route("**/*", async (route) => {
        if (isMessage(route.request())) await held;
        return route.fallback();
      });
      await field.fill("On my way.");
      await send.click();
      await expect(sending).toContainText("On my way.");
      await expect(chat).toContainText("Sending…");
      await field.fill("Ten minutes late");
      release();
      await expect(chat.locator('[data-slot="task-comment"]')).toHaveCount(1);
      await expect(send).toBeEnabled();
      await expect(field, "what was typed meanwhile stays").toHaveValue("Ten minutes late");

      // Saved, and its answer lost: it says so, and Retry does not post it again.
      const sent = await loseFirstReply(page, "message", { saved: true });
      await send.click();
      await expect(chat.locator('[data-slot="action-failed"]')).toBeVisible();
      await expect(chat, "nothing is being sent now").toContainText("Not sent yet");
      await expect(chat).not.toContainText("Sending…");
      await field.fill("Parking now");
      await retryAfterLostReply(chat);
      await expect(chat.locator('[data-slot="action-failed"]')).toHaveCount(0);
      await expect(sending).toHaveCount(0);
      await expect(field, "the next message stays").toHaveValue("Parking now");
      expect(sent(), "it was sent twice").toBe(2);
      expect(await messagesOn(taskId)).toEqual(["On my way.", "Ten minutes late"]);

      // Never got there, and the person sends the next one instead of Retry: both, in order.
      await loseFirstReply(page, "message", { saved: false });
      await send.click();
      await expect(chat.locator('[data-slot="action-failed"]')).toBeVisible();
      await field.fill("At the gate");
      await send.click();
      await expect(sending).toHaveCount(0);
      expect(await messagesOn(taskId)).toEqual([
        "On my way.",
        "Ten minutes late",
        "Parking now",
        "At the gate",
      ]);
    } finally {
      await removeTasksTitled(prefix);
    }
  });

  test("chat: a message whose answer was lost comes with the next one: nothing is left to retry", async ({
    page,
  }, info) => {
    const { taskId, prefix } = await chatTask(info, "arrives in chat");
    try {
      const { chat, field, send, sending } = await openChat(page, taskId);
      const failed = chat.locator('[data-slot="action-failed"]');
      const letIn = await holdReReads(page, `/tasks/${taskId}`);
      await loseFirstReply(page, "message", { saved: true });
      await field.fill("On my way.");
      await send.click();
      await expect(failed).toBeVisible();

      // The Owner writes: the chat reads itself again, and one's own message is in it, once.
      await insertAs(USERS.owner.email, USERS.owner.password, "task_comments", {
        task_id: taskId,
        body: "Call me when you are there.",
      });
      letIn();
      await expect(chat).toContainText("Call me when you are there.");
      await expect(failed).toHaveCount(0);
      await expect(sending).toHaveCount(0);
      await expect(chat.getByText("On my way.")).toHaveCount(1);
      expect(await messagesOn(taskId)).toEqual(["On my way.", "Call me when you are there."]);
    } finally {
      await removeTasksTitled(prefix);
    }
  });

  test("chat: closing it forgets no unsent message, and a refused one goes back into the box", async ({
    page,
    isMobile,
  }, info) => {
    const { taskId, prefix, staffId } = await chatTask(info, "kept in chat");
    try {
      const { chat, field, send, sending } = await openChat(page, taskId);
      if (isMobile) {
        // The phone's chat is a sheet: put away and opened again, the message and its Retry are there.
        await loseFirstReply(page, "message", { saved: false });
        await field.fill("On my way.");
        await send.click();
        await expect(chat.locator('[data-slot="action-failed"]')).toBeVisible();
        await page.goBack();
        await expect(chat).toHaveCount(0);
        await page.locator('[data-slot="task-tab"][data-view-tab="chat"]').click();
        await expect(sending).toContainText("On my way.");
        await retryAfterLostReply(chat);
        await expect(sending).toHaveCount(0);
        expect(await messagesOn(taskId)).toEqual(["On my way."]);
      }

      // Taken off the task while writing: the database refuses the message, and the words are kept.
      // The page's own re-read, which then finds the task gone, waits until that is seen.
      const letIn = await holdReReads(page, `/tasks/${taskId}`);
      const helper = await memberIdOf(`task-helper-${info.project.name}@maxoff.local`);
      expect(helper).not.toBe(staffId);
      await field.fill("Is the venue booked?");
      await rpcAs(USERS.owner.email, USERS.owner.password, "task_update_assignment", {
        task_id: taskId,
        changes: { assignee_ids: [helper], primary_owner_id: helper },
        warnings: [],
      });
      await send.click();
      await expect(field).toHaveValue("Is the venue booked?");
      await expect(sending).toHaveCount(0);
      letIn();
    } finally {
      await removeTasksTitled(prefix);
    }
  });

  test("an expense claim whose photo never went up was not sent, and the question says so", async ({
    page,
  }, info) => {
    const note = named(info, "cab");
    const removeClaims = () =>
      serviceRest(`expense_claims?note=eq.${encodeURIComponent(note)}`, { method: "DELETE" });
    await removeClaims();
    try {
      await page.goto("/leave/expenses");
      await answerStartPrompt(page);
      await hydrated(page);
      const dialog = page.locator('[data-slot="expense-claim-dialog"]');
      const failed = dialog.locator('[data-slot="action-failed"]');
      await page.getByRole("button", { name: "Add expense" }).click();
      await dialog.getByLabel("Amount (₹)").fill("90");
      await dialog.getByLabel("Category").click();
      await page.getByRole("option", { name: "Travel", exact: true }).click();
      await dialog.getByLabel("What was it for?").fill(note);
      await dialog
        .locator('[data-slot="receipt-input"]')
        .setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: RED_PNG });
      await loseFirstReply(page, "photo", { saved: false });
      await dialog.getByRole("button", { name: "Add claim" }).click();
      await expect(failed).toBeVisible();
      await dialog.getByRole("button", { name: "Cancel" }).click();
      const discard = page.getByRole("alertdialog", { name: "Discard this claim?" });
      await phoneLooks(page);
      await discard.getByRole("button", { name: "Keep editing" }).click();

      // The photo goes up now, and the claim's own answer is lost: that one may be saved.
      await loseFirstReply(page, "claim", { saved: true });
      await failed.getByRole("button", { name: "Retry" }).click();
      await expect(failed).toBeHidden();
      await expect(failed).toBeVisible();
      await dialog.getByRole("button", { name: "Cancel" }).click();
      await mayBeSaved(page).getByRole("button", { name: "Close" }).click();
      await expect(dialog).toBeHidden();
      await expect(page.getByText(note)).toBeVisible();
    } finally {
      await removeClaims();
    }
  });

  test("an expense claim: Retry claims the amount on the screen, once", async ({ page }, info) => {
    const note = named(info, "auto to the shoot");
    const claims = () =>
      serviceSelect<{ amount: number }>(
        `expense_claims?note=like.${encodeURIComponent(`${note}*`)}&select=amount`,
      );
    const removeClaims = () =>
      serviceRest(`expense_claims?note=like.${encodeURIComponent(`${note}*`)}`, {
        method: "DELETE",
      });
    await removeClaims();
    try {
      await page.goto("/leave/expenses");
      await answerStartPrompt(page);
      await hydrated(page);
      const dialog = page.locator('[data-slot="expense-claim-dialog"]');
      const amount = dialog.getByLabel("Amount (₹)");
      const fillIn = async (rupees: string, what: string) => {
        await page.getByRole("button", { name: "Add expense" }).click();
        await amount.fill(rupees);
        await dialog.getByLabel("Category").click();
        await page.getByRole("option", { name: "Travel", exact: true }).click();
        await dialog.getByLabel("What was it for?").fill(what);
      };

      // It never got there. The amount is put right before Retry: that is what is claimed.
      const lost = await loseFirstReply(page, "claim", { saved: false });
      await fillIn("480", `${note} 1`);
      await dialog.getByRole("button", { name: "Add claim" }).click();
      await expect(dialog.locator('[data-slot="action-failed"]')).toBeVisible();
      await amount.fill("48");
      await retryAfterLostReply(dialog);
      await expect(dialog).toBeHidden();
      expect(lost(), "it was sent twice").toBe(2);
      expect((await claims()).map((claim) => claim.amount)).toEqual([48]);

      // It was saved, and the amount changed after: never a second claim, and never "added" for
      // an amount that was not saved.
      await loseFirstReply(page, "claim", { saved: true });
      await fillIn("90", `${note} 2`);
      await dialog.getByRole("button", { name: "Add claim" }).click();
      await expect(dialog.locator('[data-slot="action-failed"]')).toBeVisible();
      await amount.fill("190");
      await retryAfterLostReply(dialog);
      await expect(dialog.locator('[data-slot="form-alert"]')).toContainText(
        "This was already saved, with the details it had the first time.",
      );
      // Back as it was sent, the Retry is the same claim: answered with the one already made.
      await amount.fill("90");
      await dialog.getByRole("button", { name: "Add claim" }).click();
      await expect(dialog).toBeHidden();
      expect((await claims()).map((claim) => claim.amount).sort((a, b) => a - b)).toEqual([48, 90]);
    } finally {
      await removeClaims();
    }
  });

  test("a claim whose answer was lost: closing its form says it may be saved, and the list tells", async ({
    page,
  }, info) => {
    const note = named(info, "tea at the shoot");
    const mine = `expense_claims?note=eq.${encodeURIComponent(note)}`;
    await serviceRest(mine, { method: "DELETE" });
    // Only the form's own re-read may bring the claim.
    await withoutLiveUpdates(page);
    try {
      await page.goto("/leave/expenses");
      await answerStartPrompt(page);
      await hydrated(page);
      await loseFirstReply(page, "claim", { saved: true });
      const dialog = page.locator('[data-slot="expense-claim-dialog"]');
      await page.getByRole("button", { name: "Add expense" }).click();
      await dialog.getByLabel("Amount (₹)").fill("65");
      await dialog.getByLabel("Category").click();
      await page.getByRole("option", { name: "Travel", exact: true }).click();
      await dialog.getByLabel("What was it for?").fill(note);
      await dialog.getByRole("button", { name: "Add claim" }).click();
      await expect(dialog.locator('[data-slot="action-failed"]')).toBeVisible();

      await dialog.getByRole("button", { name: "Cancel" }).click();
      const question = mayBeSaved(page);
      await expect(question).toContainText("MaxOff didn't answer. Send it again to be sure");
      await phoneLooks(page);
      await question.getByRole("button", { name: "Keep editing" }).click();
      await expect(dialog.getByLabel("Amount (₹)")).toHaveValue("65");
      // Cancel lies right where Keep editing was.
      await expect(question).toHaveCount(0);
      await personLooks(page);
      await dialog.getByRole("button", { name: "Cancel" }).click();
      await question.getByRole("button", { name: "Close" }).click();
      await expect(dialog).toBeHidden();
      await expect(page.locator("#main").getByText(note)).toBeVisible();
      expect(await serviceSelect(`${mine}&select=id`)).toHaveLength(1);
    } finally {
      await serviceRest(mine, { method: "DELETE" });
    }
  });

  test("a suggestion and a leave request whose answers were lost: closing says they may be there", async ({
    page,
  }, info) => {
    await loseFirstReply(page, "suggestion", { saved: false });
    await loseFirstReply(page, "leave", { saved: false });
    await page.goto("/tasks");
    await answerStartPrompt(page);
    await hydrated(page);
    await page.locator('[data-slot="suggest-task"]:visible').click();
    const suggestion = page.getByRole("dialog", { name: "Suggest a task" });
    await suggestion.getByLabel("What needs doing").fill(named(info, "never sent"));
    await suggestion.getByRole("button", { name: "Send suggestion" }).click();
    await expect(suggestion.locator('[data-slot="action-failed"]')).toBeVisible();
    await suggestion.getByRole("button", { name: "Cancel" }).click();
    await expect(mayBeSaved(page)).toContainText("Send it again to be sure, or close and check.");
    await mayBeSaved(page).getByRole("button", { name: "Close" }).click();
    await expect(suggestion).toBeHidden();
    await expect(page.locator('[data-slot="suggest-task"]:visible')).toBeVisible();

    await page.goto("/leave");
    await hydrated(page);
    await page.getByRole("button", { name: "Request leave" }).click();
    const leave = page.getByRole("dialog", { name: "Request leave" });
    // Nothing typed but the reason: the dates stand as they came.
    await leave.getByLabel("Reason").fill(named(info, "never sent"));
    await leave.getByRole("button", { name: "Request leave" }).click();
    await expect(leave.locator('[data-slot="action-failed"]')).toBeVisible();
    await leave.getByRole("button", { name: "Cancel" }).click();
    // Sent again it could be there twice: no "send it again".
    await expect(mayBeSaved(page)).toContainText("Close and check before you send it again.");
    await mayBeSaved(page).getByRole("button", { name: "Close" }).click();
    await expect(leave).toBeHidden();
  });

  test("chat: a database that never answers is no refusal: the message keeps its place, and is there once", async ({
    page,
  }, info) => {
    const { taskId, prefix } = await chatTask(info, "waits in chat");
    await withoutLiveUpdates(page);
    const session = await ownSession(page, USERS.staff.email, USERS.staff.password);
    const { chat, field, send, sending } = await openChat(page, taskId);
    const hold = await holdReads("/rest/v1/task_comments", session);
    try {
      await field.fill("On my way.");
      await send.click();
      await expect(chat.locator('[data-slot="action-failed"]')).toBeVisible({ timeout: 15_000 });
      await expect(sending).toContainText("On my way.");
      await expect(chat).toContainText("Not sent yet");
      await expect(field, "its words are not in the box, to be sent as a second one").toHaveValue(
        "",
      );
      hold.release();
      await expect.poll(() => hold.active()).toBe(0);
      await retryAfterLostReply(chat);
      await expect(sending).toHaveCount(0);
      expect(await messagesOn(taskId)).toEqual(["On my way."]);
    } finally {
      hold.release();
      await removeTasksTitled(prefix);
    }
  });

  test("a database that never answers: said after 8 s, given up after 10, and sent again once", async ({
    page,
  }, info) => {
    const title = named(info, "poster for the event");
    await removeRequestsTitled(title);
    const session = await ownSession(page, USERS.staff.email, USERS.staff.password);
    await page.goto("/tasks");
    await answerStartPrompt(page);
    await hydrated(page);
    const hold = await holdReads("/rest/v1/rpc/task_request_create_once", session);
    try {
      await page.locator('[data-slot="suggest-task"]:visible').click();
      const dialog = page.getByRole("dialog", { name: "Suggest a task" });
      await dialog.getByLabel("What needs doing").fill(title);
      await dialog.getByRole("button", { name: "Send suggestion" }).click();
      await expect(dialog.locator('[data-slot="action-slow"]')).toHaveText(SLOW_MESSAGE, {
        timeout: 10_000,
      });
      await expect(dialog.locator('[data-slot="form-alert"]')).toHaveText(
        "MaxOff took too long to answer, so it may or may not have been saved. Check before trying again.",
        { timeout: 10_000 },
      );
      hold.release();
      await expect.poll(() => hold.active()).toBe(0);
      await dialog.getByRole("button", { name: "Send suggestion" }).click();
      await expect(dialog).toBeHidden();
      expect(
        await serviceSelect(`task_requests?title=eq.${encodeURIComponent(title)}&select=id`),
      ).toHaveLength(1);
    } finally {
      hold.release();
      await removeRequestsTitled(title);
    }
  });
});

test.describe("a create whose reply is lost, as the Owner", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("New task: Retry opens the task already made", async ({ page }, info) => {
    const prefix = named(info, "task ");
    await removeTasksTitled(prefix);
    try {
      const sent = await loseFirstReply(page, "task", { saved: true });
      await page.goto("/tasks");
      await hydrated(page);
      await page.getByRole("button", { name: "New task" }).click();
      const dialog = page.locator('[data-slot="task-form-dialog"]');
      await chooseTaskType(page, dialog, "Normal");
      await dialog.getByLabel("Title").fill(`${prefix}reel`);
      await addTaskPeople(page, dialog, [`Test Task Staff (${info.project.name})`]);
      await dialog.getByLabel("Deadline").fill(addISTDays(todayIST(), 30));
      await chooseClient(page, dialog);
      await dialog.getByRole("button", { name: "Create task" }).click();
      await retryAfterLostReply(dialog);

      await expect(page).toHaveURL(/\/tasks\/[0-9a-f-]{36}$/);
      await expect(pageHeader(page)).toContainText(`${prefix}reel`);
      expect(sent(), "it was sent twice").toBe(2);
      const saved = await serviceSelect<{ id: string }>(
        `tasks?title=eq.${encodeURIComponent(`${prefix}reel`)}&select=id`,
      );
      expect(saved, "one task, not two").toHaveLength(1);
      expect(page.url()).toContain(saved[0]!.id);
    } finally {
      await removeTasksTitled(prefix);
    }
  });

  test("New task: a Retry after the deadline has passed says so, in sight, and sends nothing", async ({
    page,
  }, info) => {
    const sent = await loseFirstReply(page, "task", { saved: false });
    await page.goto("/tasks");
    await hydrated(page);
    await page.getByRole("button", { name: "New task" }).click();
    const dialog = page.locator('[data-slot="task-form-dialog"]');
    await chooseTaskType(page, dialog, "Normal");
    await dialog.getByLabel("Title").fill(named(info, "task too late"));
    await addTaskPeople(page, dialog, [`Test Task Staff (${info.project.name})`]);
    await dialog.getByLabel("Deadline").fill(addISTDays(todayIST(), 2));
    await chooseClient(page, dialog);
    await dialog.getByRole("button", { name: "Create task" }).click();
    await expect(dialog.locator('[data-slot="action-failed"]')).toBeVisible();
    await page.clock.setFixedTime(istInstant(addISTDays(todayIST(), 4), "12:00"));
    await retryAfterLostReply(dialog);
    const deadline = dialog.locator('[aria-invalid="true"]').first();
    await expect(deadline).toBeInViewport();
    await expect.poll(() => shows(deadline)).toBe(true);
    expect(sent(), "it was sent once").toBe(1);
  });

  test("New task: closed after a lost answer, it says it may be saved, also after Keep editing", async ({
    page,
  }, info) => {
    await loseFirstReply(page, "task", { saved: false });
    await page.goto("/tasks");
    await hydrated(page);
    await page.getByRole("button", { name: "New task" }).click();
    const dialog = page.locator('[data-slot="task-form-dialog"]');
    await chooseTaskType(page, dialog, "Normal");
    await dialog.getByLabel("Title").fill(named(info, "task never sent"));
    await addTaskPeople(page, dialog, [`Test Task Staff (${info.project.name})`]);
    await dialog.getByLabel("Deadline").fill(addISTDays(todayIST(), 30));
    await chooseClient(page, dialog);
    await dialog.getByRole("button", { name: "Create task" }).click();
    await expect(dialog.locator('[data-slot="action-failed"]')).toBeVisible();
    for (const answer of ["Keep editing", "Close"]) {
      await dialog.getByRole("button", { name: "Cancel" }).click();
      await expect(mayBeSaved(page)).toBeVisible();
      await phoneLooks(page);
      await mayBeSaved(page).getByRole("button", { name: answer }).click();
      await expect(mayBeSaved(page)).toHaveCount(0);
      // Cancel lies right where Keep editing was.
      if (answer === "Keep editing") await personLooks(page);
    }
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/\/tasks$/);
  });

  test("New client: Retry opens the client already made", async ({ page }, info) => {
    const name = named(info, "Owner's client");
    await removeClientFixture(name);
    try {
      const sent = await loseFirstReply(page, "ownersClient", { saved: true });
      await page.goto("/clients");
      await hydrated(page);
      await page.getByRole("button", { name: "New client" }).click();
      const sheet = page.getByRole("dialog", { name: "New client" });
      await sheet.getByLabel("Client name").fill(name);
      await sheet.getByRole("button", { name: "Create client" }).click();
      // The name's own rule must not refuse the repeat ("Another client already uses this name").
      await retryAfterLostReply(sheet);

      await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}$/);
      await expect(pageHeader(page)).toContainText(name);
      expect(sent(), "it was sent twice").toBe(2);
      expect(
        await serviceSelect(`clients?name=eq.${encodeURIComponent(name)}&select=id`),
      ).toHaveLength(1);
    } finally {
      await removeClientFixture(name);
    }
  });
});

test.describe("a create whose reply is lost, as an Admin", () => {
  test.use({ storageState: storageStateFor("admin") });

  test("New client, Add contact, New project and Add deliverable: one of each", async ({
    page,
  }, info) => {
    const name = named(info, "Admin's client");
    await removeClientFixture(name);
    const count = async (query: string) => (await serviceSelect(query)).length;
    try {
      await page.goto("/clients");
      await answerStartPrompt(page);
      await hydrated(page);
      const clientsSent = await loseFirstReply(page, "adminsClient", { saved: true });
      await page.getByRole("button", { name: "New client" }).click();
      const sheet = page.getByRole("dialog", { name: "New client" });
      await sheet.getByLabel("Client name").fill(name);
      await sheet.getByRole("button", { name: "Create client" }).click();
      await retryAfterLostReply(sheet);
      await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}$/);
      await expect(sheet).toBeHidden();
      const clientId = new URL(page.url()).pathname.split("/").pop()!;
      expect(clientsSent(), "the client was sent twice").toBe(2);
      expect(await count(`clients?name=eq.${encodeURIComponent(name)}&select=id`)).toBe(1);

      await page.goto(`/clients/${clientId}/about`);
      await hydrated(page);
      const contactsSent = await loseFirstReply(page, "contact", { saved: true });
      await page.getByRole("button", { name: "Add a contact" }).click();
      const contact = page.getByRole("dialog", { name: "Add a contact" });
      await contact.getByLabel("Name").fill("Meera Rao");
      await contact.getByRole("button", { name: "Add contact" }).click();
      await retryAfterLostReply(contact);
      await expect(contact).toBeHidden();
      expect(contactsSent(), "the contact was sent twice").toBe(2);
      expect(await count(`client_contacts?client_id=eq.${clientId}&select=id`)).toBe(1);

      await page.goto(`/clients/${clientId}`);
      await hydrated(page);
      const projectsSent = await loseFirstReply(page, "project", { saved: true });
      await page.getByRole("button", { name: "New project" }).click();
      const project = page.getByRole("dialog", { name: "New project" });
      await project.getByLabel("Project name").fill("Monthly reels");
      await createFromNewProject(project);
      await retryAfterLostReply(project);
      await expect(page).toHaveURL(new RegExp(`/clients/${clientId}/projects/[0-9a-f-]{36}$`));
      await expect(project).toBeHidden();
      expect(projectsSent(), "the project was sent twice").toBe(2);
      expect(await count(`projects?client_id=eq.${clientId}&select=id`)).toBe(1);
      const projectId = new URL(page.url()).pathname.split("/").pop()!;

      const itemsSent = await loseFirstReply(page, "deliverable", { saved: true });
      await page.getByRole("button", { name: "Add deliverable" }).click();
      const add = page.getByRole("dialog", { name: "Add a deliverable" });
      await add.getByLabel("Title").fill("Teaser");
      await add.getByLabel("Not sure yet").check();
      await add.getByRole("button", { name: "Add without a date" }).click();
      await retryAfterLostReply(add);
      await expect(add).toBeHidden();
      expect(itemsSent(), "the deliverable was sent twice").toBe(2);
      expect(
        await count(`project_items?project_id=eq.${projectId}&title=eq.Teaser&select=id`),
      ).toBe(1);
    } finally {
      await removeClientFixture(name);
    }
  });
});
