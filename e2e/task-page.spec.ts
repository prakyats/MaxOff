import { type Locator, type Page, type Request, type TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";

import { addISTDays, istInstant, istWeekday, systemClock, todayIST } from "../src/core/time";

import {
  dockTop,
  animationsSettled,
  closeKeyboard,
  expectBackStack,
  expectNoHorizontalScroll,
  expectSettled,
  holdReads,
  hydrated,
  inSoft,
  insertAs,
  memberIdOf,
  noFilesType,
  openApprovals,
  openKeyboard,
  ownSession,
  quietFill,
  removeClientFixture,
  removeTasksTitled,
  rpcAs,
  rpcRefusedAs,
  runInstalled,
  serviceInsert,
  serviceSelect,
  serviceUpdate,
  signIn,
  storageStateFor,
  taskTypeId,
  uploadsReady,
  USERS,
} from "./helpers";

/**
 * The task page as the owner reworked it (Kickoff 4 decisions 26–32, owner 2026-09-30) and in its
 * final layout (owner 22 Dec 2026, "Option B"): **only the next step** (Task Noted → Start work →
 * Mark done, one at a time; a sticky bar on a phone, hidden while the keyboard is open), the
 * reviewer's Approve and Request changes, a status that follows the answer at once, the views as a
 * **view control** (`?tab=` replaced, one back leaves the task whatever was chosen, nothing
 * switches by itself), a laptop's **two sides** (the work, and beside it the step over Details and
 * Chat, which take turns and never scroll away), **Chat** (the unread count, marking read per
 * member, the phone's full-height sheet with its composer above the keyboard, the large chat), the
 * lists' unread markers, **History** (the newest five, Show all, collapsed ticks), large text, and
 * installed back orders.
 *
 * The people are `tasks.spec`'s (`task-<kind>-<project>@maxoff.local`), on IST days of their own
 * (31 days out and later, never a day `tasks.spec`'s warnings count), each test with its own title
 * prefix, removed first, so the tests run in parallel and re-run without `pnpm db:reset`.
 */

const PASSWORD = "task-local-password";
const LABELS = { staff: "Staff", helper: "Helper", admin: "Admin" } as const;
type Kind = keyof typeof LABELS;

function person(kind: Kind, info: TestInfo) {
  return {
    email: `task-${kind}-${info.project.name}@maxoff.local`,
    name: `Test Task ${LABELS[kind]} (${info.project.name})`,
  };
}

/** A weekday (Mon–Fri) at least `offset` days from today, IST. */
function workingDay(offset: number): string {
  let day = addISTDays(todayIST(), offset);
  while (istWeekday(day) === 0 || istWeekday(day) === 6) day = addISTDays(day, 1);
  return day;
}

async function ownerCreates(args: {
  title: string;
  assignees: string[];
  primary: string;
  day: number;
  approver?: string | null;
  stages?: string[];
  description?: string | null;
  priority?: "low" | "medium" | "high" | "urgent";
  typeId?: string;
}): Promise<string> {
  return rpcAs<string>(USERS.owner.email, USERS.owner.password, "task_create", {
    title: args.title,
    description: args.description ?? null,
    task_type_id: args.typeId ?? (await taskTypeId("Normal")),
    client_id: null,
    priority: args.priority ?? "medium",
    due_at: istInstant(workingDay(args.day), "18:00"),
    assignee_ids: args.assignees,
    primary_owner_id: args.primary,
    approving_admin_id: args.approver ?? null,
    stages: args.stages ?? [],
  });
}

const step = (page: Page) => page.locator('[data-slot="task-next-step"]');
/** Where the task stands, while nothing waits for the reader: one line, wherever this screen has it. */
const standing = (page: Page) => page.locator('[data-slot="task-standing"]:visible');
/** The views' bar: a phone's, and a laptop's in one column. */
const tab = (page: Page, view: string) =>
  page.locator(`[data-slot="task-tab"][data-view-tab="${view}"]`);
/** A laptop's right side: Details and Chat take turns under the reader's step (owner 22 Dec 2026). */
const side = (page: Page, view: "details" | "chat") =>
  page.locator(`[data-slot="task-side-option"][data-side-view="${view}"]`);

/**
 * The task page sends read receipts in the background: the bell's (`/api/notifications/read-record`)
 * as it opens (kickoff 5 decision 4) and Chat's (`/api/tasks/read`) as Chat opens (decision 28),
 * plain requests since ARCHITECTURE §4.4, no longer server actions. They used to revalidate
 * the screen, and one answering while the view was being switched (`history.replaceState`) made
 * Next reload the page under the spec (5A review S4); since the owner's decision of 2026-10-01 no
 * read revalidates anything (`notifications.spec` proves the page is never reloaded). An action
 * still running at a test's end also raced the next repetition's cleanup (a `task_reads` row for
 * a task being deleted: 23503 → 409). So a spec lets the screen settle as a person would: every
 * server action and background call (`/api/`) this page sent has answered and the answer is
 * painted. Nothing is sent again; this only waits.
 */
const actionsInFlight = new WeakMap<Page, Set<Request>>();

function trackActions(page: Page): void {
  const pending = new Set<Request>();
  actionsInFlight.set(page, pending);
  page.on("request", (request) => {
    if (
      (request.method() === "POST" && request.headers()["next-action"]) ||
      new URL(request.url()).pathname.startsWith("/api/")
    ) {
      pending.add(request);
    }
  });
  // A new document (a reload, a back across a full load) ends the old one's requests: one still
  // out then never answers, and Chromium reports no failure for it. The new document's own
  // actions start after it has loaded (they are sent from effects).
  page.on("domcontentloaded", () => pending.clear());
  page.on("requestfinished", (request) => pending.delete(request));
  page.on("requestfailed", (request) => pending.delete(request));
}

async function receiptsSettled(page: Page): Promise<void> {
  const pending = actionsInFlight.get(page);
  expect(pending, "the page's server actions are tracked (beforeEach)").toBeTruthy();
  await expect
    .poll(() => pending!.size, { message: "every server action and background call answered" })
    .toBe(0);
  // The answer's re-render committed and painted.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

/**
 * The fixture's notifications about this task, read before the page opens: they are not what a
 * layout spec is about, and an unread one makes the page send the bell's receipt, whose read then
 * comes back as a Realtime event seconds later (it asks the server for the bell's count), in the
 * middle of a measurement (5A review S4).
 */
async function fixtureNotificationsRead(taskId: string): Promise<void> {
  await serviceUpdate(`notifications?entity_id=eq.${taskId}&read_at=is.null`, {
    read_at: systemClock().toISOString(),
  });
}

test.beforeEach(({ page }) => {
  trackActions(page);
});

test.afterEach(async ({ page }) => {
  // No read receipt outlives its test (the next repetition deletes the task it is about).
  if (!page.isClosed()) await receiptsSettled(page);
});

/**
 * The views' bar has hydrated: a tap on it is the app's from then on. And the read receipt the
 * page sent on opening has answered (see `receiptsSettled`).
 */
async function live(page: Page): Promise<void> {
  await expect(page.locator('[data-slot="task-tabs"]')).toHaveAttribute("data-live", "");
  await receiptsSettled(page);
}
const panel = (page: Page, view: string) => page.locator(`[data-slot="task-panel-${view}"]`);
const chatSheet = (page: Page) => page.locator('[data-slot="task-chat-sheet"]');
const historyRows = (page: Page) => page.locator('[data-slot="task-history-row"]:visible');
/** The header's History sheet (the one History pattern, v1.8 consistency sweep). */
const historySheet = (page: Page) =>
  page.locator('[data-slot="review-sheet"]:has([data-slot="history-sheet"])');
/** Opens the task's History from the header's clock. */
async function openHistory(page: Page): Promise<void> {
  await page.locator('[data-slot="history-open"]:visible').click();
  await expect(historySheet(page)).toBeVisible();
}
const phone = (page: Page) => (page.viewportSize()?.width ?? 1280) < 768;
/** The conversation in front of the reader: a phone opens it, a laptop has it beside the work. */
async function openChat(page: Page): Promise<Locator> {
  if (phone(page)) await tab(page, "chat").click();
  const chat = phone(page) ? chatSheet(page) : panel(page, "chat");
  await expect(chat).toBeVisible();
  return chat;
}

/** The page goes behind another tab or window, or comes back, as the browser tells it. */
async function tabIs(page: Page, state: "hidden" | "visible"): Promise<void> {
  await page.evaluate((next) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => next });
    document.dispatchEvent(new Event("visibilitychange"));
  }, state);
}

/** Signs in as one of the task people, on a clean cookie jar. */
async function as(page: Page, kind: Kind, info: TestInfo): Promise<void> {
  await page.context().clearCookies();
  await signIn(page, person(kind, info).email, PASSWORD);
}

test.describe("the task page, one step at a time (decision 26)", () => {
  test.skip(({ viewport }) => viewport?.width === 430, "the flows run at 375px and desktop");
  test.use({ storageState: { cookies: [], origins: [] } });

  test("Task Noted, then Start work, then Mark done; a sticky bar on a phone that steps aside for the keyboard", async ({
    page,
  }, info) => {
    const prefix = `Steps ${info.project.name} `;
    await removeTasksTitled(prefix);
    const staffId = await memberIdOf(person("staff", info).email);
    const taskId = await ownerCreates({
      title: `${prefix}reel`,
      assignees: [staffId],
      primary: staffId,
      day: 31,
      stages: ["Cut"],
    });
    await as(page, "staff", info);
    await page.goto(`/tasks/${taskId}`);
    await hydrated(page);
    await live(page);

    // Only the next step, the one solid button: nothing else is offered beside it, and no line
    // says again what the button says.
    await expect(step(page).getByRole("button")).toHaveCount(1);
    await expect(standing(page)).toHaveCount(0);
    await expect(step(page).getByRole("button", { name: "Task Noted" })).toHaveAttribute(
      "data-variant",
      "primary",
    );
    const bar = page.locator('[data-slot="sticky-actions"]');
    if (phone(page)) {
      // A sticky bar above the bottom bar (decision 32)…
      await expect(bar).toHaveCSS("position", "fixed");
      const box = await bar.boundingBox();
      // Directly on what is docked below it: the bottom bar, or the push band while it shows.
      expect(
        Math.abs((box?.y ?? 0) + (box?.height ?? 0) - (await dockTop(page))),
      ).toBeLessThanOrEqual(1);
      // …that steps aside while the keyboard is open, and comes back after.
      await openKeyboard(page, 320);
      await expect(bar).toBeHidden();
      await closeKeyboard(page);
      await expect(bar).toBeVisible();
    } else {
      // Tops the right side, in Approve's place: the right half of the row.
      await expect(bar).toHaveCSS("position", "static");
      const right = (await page.locator('[data-slot="task-side"]').boundingBox())!;
      const button = (await step(page).getByRole("button").boundingBox())!;
      expect(button.x + button.width).toBeCloseTo(right.x + right.width, 0);
      expect(button.x).toBeGreaterThan(right.x + right.width / 2);
    }
    // Mark done waits under ⋯ meanwhile (Done may come straight from To do).
    await page.getByRole("button", { name: "Task actions" }).click();
    await expect(page.getByRole("menuitem", { name: "Mark done" })).toBeVisible();
    await page.keyboard.press("Escape");

    await step(page).getByRole("button", { name: "Task Noted" }).click();
    await expect(step(page).getByRole("button", { name: "Start work" })).toBeVisible();
    await expect(step(page).getByRole("button")).toHaveCount(1);

    await step(page).getByRole("button", { name: "Start work" }).click();
    await expect(step(page).getByRole("button", { name: "Mark done" })).toBeVisible();
    // The colour plan (owner 2026-10-21): Mark done is the Forest green approve.
    await expect(step(page).getByRole("button", { name: "Mark done" })).toHaveAttribute(
      "data-variant",
      "approve",
    );
    await expect(page.locator('[data-slot="task-glance"]')).toContainText("In progress");
    // A Medium task says nothing about its priority: only High and Urgent show one (v4.7.2).
    await expect(page.locator('[data-slot="task-priority"]')).toHaveCount(0);

    await step(page).getByRole("button", { name: "Mark done" }).click();
    const done = page.locator('[data-slot="task-done-dialog"]');
    await done.getByRole("button", { name: "Mark done" }).click();
    await expect(done).toBeHidden();
    await expect(step(page)).toHaveCount(0);
    await expect(standing(page)).toHaveText("Waiting for the Owner's approval");
  });

  test("the reviewer lands on what was handed in: Approve the one solid action, Request changes a quiet outline", async ({
    page,
  }, info) => {
    const prefix = `Reviewer ${info.project.name} `;
    await removeTasksTitled(prefix);
    const staff = person("staff", info);
    const staffId = await memberIdOf(staff.email);
    const taskId = await ownerCreates({
      title: `${prefix}poster`,
      assignees: [staffId],
      primary: staffId,
      day: 32,
      stages: ["Layout"],
      description: "The spring poster.",
    });
    await rpcAs(staff.email, PASSWORD, "task_submit_done", {
      task_id: taskId,
      note: "Here: https://example.com/poster",
    });
    await page.context().clearCookies();
    await signIn(page, USERS.owner.email, USERS.owner.password);
    // From the Owner's Approvals row, as a reviewer meets it.
    await page.goto(`/tasks/${taskId}`);
    await expect(tab(page, "work")).toHaveAttribute("aria-current", "true");
    // What was handed in leads the work (decision 32): the files' place, then the words that came with
    // them, with who wrote them. This one came with a note only, and says so.
    const first = panel(page, "work").locator("> *").first();
    await expect(first.locator('[data-slot="uploads-place"]')).toHaveText(
      /^Handed in with a note only\. Test .+, .+ [ap]m$/,
    );
    const note = first.locator('[data-slot="task-hand-in-note"]');
    await expect(note).toHaveText(/^Test [^:]*: Here: https:\/\/example\.com\/poster$/);
    await expect(note.getByRole("link")).toHaveAttribute("href", "https://example.com/poster");
    // The colour plan (owner 2026-10-21): Approve is the Forest green approve, Request changes a
    // quiet outline (a second choice).
    await expect(step(page).getByRole("button", { name: "Approve" })).toHaveAttribute(
      "data-variant",
      "approve",
    );
    await expect(step(page).getByRole("button", { name: "Request changes" })).toHaveAttribute(
      "data-variant",
      "secondary",
    );
    await expect(page.locator('[data-variant="primary"]:visible')).toHaveCount(0);
    // Side by side, Approve on the right, and no line that says the same.
    const back = (await step(page).getByRole("button", { name: "Request changes" }).boundingBox())!;
    const approve = (await step(page).getByRole("button", { name: "Approve" }).boundingBox())!;
    expect(Math.round(approve.y)).toBe(Math.round(back.y));
    expect(approve.x).toBeGreaterThan(back.x + back.width);
    await expect(standing(page)).toHaveCount(0);
  });

  test('a reopened task keeps what was handed in as "Version 1 · Reopened", one tap in (B5)', async ({
    page,
  }, info) => {
    const prefix = `Reopened ${info.project.name} `;
    await removeTasksTitled(prefix);
    const staff = person("staff", info);
    const staffId = await memberIdOf(staff.email);
    const taskId = await ownerCreates({
      title: `${prefix}edit`,
      assignees: [staffId],
      primary: staffId,
      day: 33,
    });
    await rpcAs(staff.email, PASSWORD, "task_submit_done", { task_id: taskId, note: "First cut" });
    await rpcAs(USERS.owner.email, USERS.owner.password, "task_review", {
      task_id: taskId,
      decision: "approved",
    });
    await rpcAs(USERS.owner.email, USERS.owner.password, "task_reopen", {
      task_id: taskId,
      reason: "simple",
    });
    const day = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "short",
    }).format(systemClock());
    // The Owner and the Crew member see the same: it is earlier work now, not where the task stands.
    for (const who of [
      { email: USERS.owner.email, password: USERS.owner.password },
      { email: staff.email, password: PASSWORD },
    ]) {
      await page.context().clearCookies();
      await signIn(page, who.email, who.password);
      await page.goto(`/tasks/${taskId}?tab=work`);
      await uploadsReady(page);
      const version = panel(page, "work").locator('[data-slot="uploads-version"]');
      await expect(version).toHaveCount(1);
      await expect(version).toContainText("Version 1");
      await expect(version).toContainText("Reopened");
      await expect(page.getByText("First cut")).toHaveCount(0);
      // Why it is back leads the place of whoever works on it; the Owner wrote it.
      await expect(panel(page, "work").locator('[data-slot="uploads-asked"]')).toHaveText(
        who.email === staff.email ? ["Reopened: simple"] : [],
      );
      await version.getByRole("button").click();
      const earlier = page.locator('[data-slot="uploads-earlier"]');
      await expect(earlier).toContainText(`Reopened ${day}: simple`);
      await expect(earlier).toContainText("First cut");
      await page.keyboard.press("Escape");
      await expect(earlier).toBeHidden();
    }
  });

  test('on a task that takes no files, the note of before folds under "Handed in before · reopened …" (B5)', async ({
    page,
  }, info) => {
    const prefix = `Reopened call ${info.project.name} `;
    await removeTasksTitled(prefix);
    const staff = person("staff", info);
    const staffId = await memberIdOf(staff.email);
    const taskId = await ownerCreates({
      title: `${prefix}recap`,
      assignees: [staffId],
      primary: staffId,
      day: 33,
      typeId: await noFilesType(),
    });
    await rpcAs(staff.email, PASSWORD, "task_submit_done", { task_id: taskId, note: "First cut" });
    await rpcAs(USERS.owner.email, USERS.owner.password, "task_review", {
      task_id: taskId,
      decision: "approved",
    });
    await rpcAs(USERS.owner.email, USERS.owner.password, "task_reopen", {
      task_id: taskId,
      reason: "simple",
    });
    const day = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "short",
    }).format(systemClock());
    await page.context().clearCookies();
    await signIn(page, staff.email, PASSWORD);
    await page.goto(`/tasks/${taskId}?tab=work`);
    await hydrated(page);
    await expect(page.locator('[data-slot="uploads-place"]')).toHaveCount(0);
    const earlier = panel(page, "work").locator('[data-slot="task-hand-in-earlier"]');
    await expect(earlier.locator("summary")).toHaveText(
      `Handed in before · reopened ${day}: "simple"`,
    );
    await expect(earlier).not.toHaveAttribute("open", /.*/);
    await expect(earlier.getByText("First cut")).toBeHidden();
    await earlier.locator("summary").click();
    await expect(earlier.getByText("First cut")).toBeVisible();
    await expect(earlier).toContainText("Marked done by you,");
  });
});

/**
 * The owner's walk, 18 Dec 2026: after Approve the old status and its live buttons stayed 3 to 5
 * seconds, while the page was read again. The status now follows the server's own yes. The page's
 * one read is held here (`e2e/hold-proxy.ts`), so everything checked while it is held is on screen
 * **before** the refreshed page can be.
 */
test.describe("the status follows the answer at once (the owner's walk, 18 Dec 2026)", () => {
  test.skip(({ viewport }) => viewport?.width === 430, "the flows run at 375px and desktop");

  const chip = (page: Page) => page.locator('[data-slot="task-status"]');

  async function handedIn(prefix: string, info: TestInfo, day: number): Promise<string> {
    await removeTasksTitled(prefix);
    const staff = person("staff", info);
    const staffId = await memberIdOf(staff.email);
    const taskId = await ownerCreates({
      title: `${prefix}poster`,
      assignees: [staffId],
      primary: staffId,
      day,
    });
    await rpcAs(staff.email, PASSWORD, "task_submit_done", { task_id: taskId });
    await fixtureNotificationsRead(taskId);
    return taskId;
  }

  test.describe("the Owner", () => {
    test.use({ storageState: storageStateFor("owner") });

    for (const answer of ["Approve", "Request changes"] as const) {
      test(`${answer}: the new status, and nothing left to tap, while the page is still being read`, async ({
        page,
      }, info) => {
        const prefix = `At once ${answer} ${info.project.name} `;
        const taskId = await handedIn(prefix, info, answer === "Approve" ? 53 : 54);
        const session = await ownSession(page, USERS.owner.email, USERS.owner.password);
        await page.goto(`/tasks/${taskId}`);
        await hydrated(page);
        await live(page);
        await expect(chip(page)).toHaveText("Needs you");

        const read = await holdReads("/rest/v1/rpc/task_page", session);
        try {
          const dialog = page.getByRole(answer === "Approve" ? "alertdialog" : "dialog");
          await step(page).getByRole("button", { name: answer }).click();
          if (answer === "Approve") {
            await dialog.getByRole("button", { name: "Approve task" }).click();
          } else {
            await dialog.getByRole("textbox").fill("The date is wrong.");
            await dialog.getByRole("button", { name: "Request changes" }).click();
          }
          await expect(chip(page)).toHaveText(
            answer === "Approve" ? "Completed" : "Changes requested",
          );
          await expect(dialog).toHaveCount(0);
          await expect(step(page)).toHaveCount(0);
          await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);
          if (!phone(page)) {
            await expect(standing(page)).toHaveText(
              answer === "Approve" ? [] : [/^Back with Test/],
            );
          }
          // Before the refreshed page: its read has reached the proxy and waits there.
          await expect.poll(read.caught).toBe(true);
          await expect(chip(page)).toHaveAttribute(
            "data-answered",
            answer === "Approve" ? "approved" : "rejected",
          );
        } finally {
          read.release();
        }
        // The page itself then says the same.
        await expect(chip(page)).not.toHaveAttribute("data-answered", /.*/);
        await expect(chip(page)).toHaveText(
          answer === "Approve" ? "Completed" : "Changes requested",
        );
      });
    }
  });

  test.describe("an approving Admin", () => {
    test.use({ storageState: { cookies: [], origins: [] } });

    test("Approve's window keeps its own words while it closes over the refreshed page", async ({
      page,
    }, info) => {
      const prefix = `At once words ${info.project.name} `;
      await removeTasksTitled(prefix);
      const [staff, admin] = [person("staff", info), person("admin", info)];
      const staffId = await memberIdOf(staff.email);
      const taskId = await ownerCreates({
        title: `${prefix}poster`,
        assignees: [staffId],
        primary: staffId,
        approver: await memberIdOf(admin.email),
        day: 56,
      });
      await rpcAs(staff.email, PASSWORD, "task_submit_done", { task_id: taskId });
      await signIn(page, admin.email, PASSWORD);
      await page.goto(`/tasks/${taskId}`);
      await hydrated(page);
      // Its way out takes long enough here for the refreshed page to be in before it ends.
      await page.addStyleTag({
        content: `[role="alertdialog"][data-state="closed"] { animation-duration: 4s !important; }`,
      });
      await step(page).getByRole("button", { name: "Approve" }).click();
      const asked = page.locator('[role="alertdialog"]');
      const words = "It goes to the Owner for the final approval.";
      await expect(asked).toContainText(words);
      await asked.getByRole("button", { name: "Approve task" }).click();
      await expect(chip(page)).toHaveText("Checked");
      await expect(chip(page)).not.toHaveAttribute("data-answered", /.*/);
      await expect(asked).toHaveAttribute("data-state", "closed");
      await expect(asked).toContainText(words);
    });
  });

  test.describe("the Crew", () => {
    test.use({ storageState: storageStateFor("staff") });

    test("Mark done: with the reviewers at once; Task Noted keeps its spinner until the next step is there", async ({
      page,
    }, info) => {
      const prefix = `At once done ${info.project.name} `;
      await removeTasksTitled(prefix);
      const staffId = await memberIdOf(USERS.staff.email);
      const taskId = await ownerCreates({
        title: `${prefix}poster`,
        assignees: [staffId],
        primary: staffId,
        day: 55,
      });
      await fixtureNotificationsRead(taskId);
      const session = await ownSession(page, USERS.staff.email, USERS.staff.password);
      await page.goto(`/tasks/${taskId}`);
      await hydrated(page);
      await live(page);

      let read = await holdReads("/rest/v1/rpc/task_page", session);
      try {
        await step(page).getByRole("button", { name: "Task Noted" }).click();
        await expect.poll(read.caught).toBe(true);
        // Noted (the toast says so), and the button can't be tapped a second time meanwhile.
        await expect(page.getByText("Noted", { exact: true }).first()).toBeVisible();
        await expect(step(page).getByRole("button")).toHaveAttribute("aria-busy", "true");
      } finally {
        read.release();
      }
      await expect(step(page).getByRole("button", { name: "Start work" })).toBeVisible();
      await step(page).getByRole("button", { name: "Start work" }).click();
      await expect(step(page).getByRole("button", { name: "Mark done" })).toBeVisible();
      await receiptsSettled(page);

      read = await holdReads("/rest/v1/rpc/task_page", session);
      try {
        await step(page).getByRole("button", { name: "Mark done" }).click();
        const done = page.locator('[data-slot="task-done-dialog"]');
        await done.getByRole("button", { name: "Mark done" }).click();
        await expect(chip(page)).toHaveAttribute("data-answered", "done");
        await expect(done).toBeHidden();
        await expect(step(page)).toHaveCount(0);
        if (!phone(page)) {
          await expect(standing(page)).toHaveText("Waiting for the Owner's approval");
        }
        await expect.poll(read.caught).toBe(true);
      } finally {
        read.release();
      }
      await expect(chip(page)).not.toHaveAttribute("data-answered", /.*/);
      await expect(standing(page)).toHaveText("Waiting for the Owner's approval");
    });
  });
});

test.describe("the views are a view control (decisions 27, 32)", () => {
  test.skip(({ viewport }) => viewport?.width === 430, "the flows run at 375px and desktop");
  test.use({ storageState: { cookies: [], origins: [] } });

  test("the address keeps the view by replace; a refresh keeps it; one back leaves the task; nothing switches by itself", async ({
    page,
  }, info) => {
    const prefix = `Views ${info.project.name} `;
    await removeTasksTitled(prefix);
    const staffId = await memberIdOf(person("staff", info).email);
    const taskId = await ownerCreates({
      title: `${prefix}script`,
      assignees: [staffId],
      primary: staffId,
      day: 33,
      stages: ["Draft"],
    });
    await as(page, "staff", info);
    await page.goto("/tasks");
    await hydrated(page);
    // Opened from a list, a task lands on Work.
    await page.locator(`[data-slot="task-row"][data-task="${taskId}"] a`).click();
    await expect(page).toHaveURL(new RegExp(`/tasks/${taskId}$`));
    await live(page);
    await expect(panel(page, "work")).toBeVisible();

    // Details: a phone's view in place of the work, a laptop's in place of the chat (the work stays).
    const details = phone(page) ? tab(page, "details") : side(page, "details");
    const first = phone(page) ? tab(page, "work") : side(page, "chat");
    await expect(first).toHaveAttribute("aria-current", "true");
    await details.click();
    await expect(page).toHaveURL(new RegExp(`/tasks/${taskId}\\?tab=details$`));
    await expect(panel(page, "details")).toBeVisible();
    await expect(panel(page, "chat")).toBeHidden();
    await expect(panel(page, "work")).toBeVisible({ visible: !phone(page) });
    // The views never switch by themselves: an action's answer leaves the view where it is.
    await step(page).getByRole("button", { name: "Task Noted" }).click();
    await expect(step(page).getByRole("button", { name: "Start work" })).toBeVisible();
    await expect(details).toHaveAttribute("aria-current", "true");
    // The history is the header's History sheet, a layer over the view.
    await openHistory(page);
    await expect(historyRows(page).first()).toContainText("noted the task");
    await page.keyboard.press("Escape");
    await expect(historySheet(page)).toHaveCount(0);
    await expect(details).toHaveAttribute("aria-current", "true");

    // A refresh (or a shared link) keeps the view: the address holds it (written once the
    // router has nothing in flight, `view-address.ts`), and a reload lands on it.
    await expect(page).toHaveURL(new RegExp(`/tasks/${taskId}\\?tab=details$`));
    await page.reload();
    await expect(details).toHaveAttribute("aria-current", "true");
    await expect(panel(page, "details")).toBeVisible();
    await expect(panel(page, "chat")).toBeHidden();
    await live(page);
    await first.click();
    await expect(page).toHaveURL(new RegExp(`/tasks/${taskId}$`));
    await expect(panel(page, "work")).toBeVisible();
    await expect(panel(page, "details")).toBeHidden();

    // One back leaves the task, whatever was chosen.
    await details.click();
    await expect(panel(page, "details")).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/tasks$/);
  });

  test("a laptop has two sides: the work, and beside it the step over Details and Chat, which take turns", async ({
    page,
  }, info) => {
    test.skip(phone(page), "the laptop's layout");
    const prefix = `Columns ${info.project.name} `;
    await removeTasksTitled(prefix);
    const staffId = await memberIdOf(person("staff", info).email);
    const taskId = await ownerCreates({
      title: `${prefix}layout`,
      assignees: [staffId],
      primary: staffId,
      day: 34,
    });
    await as(page, "staff", info);
    await page.goto(`/tasks/${taskId}`);
    await hydrated(page);
    await live(page);
    // The browser tab names the task (v1.8 pull-in item 5), not "Task".
    await expect(page).toHaveTitle(`${prefix}layout · MaxOff`);
    const right = page.locator('[data-slot="task-side"]');
    await expect(right).toHaveCSS("position", "sticky");
    const work = (await panel(page, "work").boundingBox())!;
    const beside = (await right.boundingBox())!;
    expect(beside.x).toBeGreaterThan(work.x + work.width);
    // Chat first, with no tap; the views' bar is a phone's and one column's.
    await expect(page.locator('[data-slot="task-tabs"]')).toBeHidden();
    await expect(page.locator('[data-slot="task-side-option"]')).toHaveText(["Details", "Chat"]);
    await expect(side(page, "chat")).toHaveAttribute("aria-current", "true");
    await expect(panel(page, "chat").getByRole("textbox", { name: "Message" })).toBeVisible();
    await expect(panel(page, "details")).toBeHidden();
    // Nobody has written: only the box to write in, no tall empty panel and nothing to enlarge.
    await expect(page.locator('[data-slot="task-comments-empty"]')).toBeHidden();
    await expect(page.locator('[data-slot="task-chat-enlarge"]:visible')).toHaveCount(0);
    expect((await page.locator('[data-slot="task-conversation"]').boundingBox())!.height).toBe(
      (await page.locator('[data-slot="task-side-head"]').boundingBox())!.height +
        (await page.locator('[data-slot="task-chat-composer-row"]:visible').boundingBox())!.height +
        2,
    );

    // Details takes the chat's place: the people, each once, and the facts.
    await side(page, "details").click();
    await expect(page).toHaveURL(new RegExp(`\\?tab=details$`));
    await expect(panel(page, "chat")).toBeHidden();
    await expect(panel(page, "details")).toContainText(person("staff", info).name);
    await expect(panel(page, "details").locator('[data-slot="task-person"]')).toHaveCount(1);
    // A dot only for whoever hasn't noted it.
    await expect(panel(page, "details")).toContainText("Not noted");
    await expect(panel(page, "work")).toBeVisible();
    // Choosing never moves the step or the work.
    expect((await panel(page, "work").boundingBox())!).toEqual(work);

    await side(page, "chat").click();
    await expect(page).toHaveURL(new RegExp(`/tasks/${taskId}$`));
    await expect(panel(page, "chat")).toBeVisible();
    await expect(chatSheet(page)).toHaveCount(0);
  });
});

test.describe("a long title (the design gate, 23 Oct)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("a phone's bar holds it on one line with an ellipsis; the body shows it in full", async ({
    page,
  }, info) => {
    test.skip(!phone(page), "the phone's title bar");
    const prefix = `Long title ${info.project.name} `;
    await removeTasksTitled(prefix);
    const staffId = await memberIdOf(person("staff", info).email);
    const title = `${prefix}the brand film's second cut with the client's notes on colour and the music`;
    const taskId = await ownerCreates({ title, assignees: [staffId], primary: staffId, day: 34 });
    await as(page, "staff", info);
    await page.goto(`/tasks/${taskId}`);
    await hydrated(page);
    await live(page);
    const heading = page.locator('[data-slot="page-header"] h1');
    await expect(heading).toHaveText(title);
    const bar = await heading.evaluate((element) => ({
      lines:
        element.getBoundingClientRect().height / parseFloat(getComputedStyle(element).lineHeight),
      cut: element.scrollHeight > element.clientHeight,
    }));
    expect(Math.round(bar.lines), "one line").toBe(1);
    expect(bar.cut, "the title ends in an ellipsis").toBe(true);
    const full = page.locator('[data-slot="task-title-full"]');
    await expect(full).toBeVisible();
    expect(await full.evaluate((element) => getComputedStyle(element, "::before").content)).toBe(
      JSON.stringify(title),
    );
    expect((await full.boundingBox())?.height ?? 0, "wrapped, in full").toBeGreaterThan(40);
    await removeTasksTitled(prefix);
  });
});

test.describe("Chat and the unread comments (decision 28)", () => {
  test.skip(({ viewport }) => viewport?.width === 430, "the flows run at 375px and desktop");
  test.use({ storageState: { cookies: [], origins: [] } });

  test("another member's comment is new to each reader until they open Chat; one's own never is", async ({
    page,
  }, info) => {
    const prefix = `Unread ${info.project.name} `;
    await removeTasksTitled(prefix);
    const staff = person("staff", info);
    const helper = person("helper", info);
    const [staffId, helperId] = await Promise.all([
      memberIdOf(staff.email),
      memberIdOf(helper.email),
    ]);
    const taskId = await ownerCreates({
      title: `${prefix}teaser`,
      assignees: [staffId, helperId],
      primary: staffId,
      day: 35,
    });
    await insertAs(helper.email, PASSWORD, "task_comments", {
      task_id: taskId,
      body: "The music file is in the shared folder.",
    });
    // The writer's own comment is never new to them.
    const helperCounts = await rpcAs<{ task_id: string; unread: number }[]>(
      helper.email,
      PASSWORD,
      "task_unread_counts",
      { task_ids: [taskId] },
    );
    expect(helperCounts).toEqual([]);

    await as(page, "staff", info);
    await page.goto("/tasks");
    await hydrated(page);
    const row = page.locator(`[data-slot="task-row"][data-task="${taskId}"]`);
    await expect(row.locator('[data-slot="task-unread"]')).toHaveText(/1\s*1 new comment/);
    const unread = async () =>
      (
        await rpcAs<{ task_id: string }[]>(staff.email, PASSWORD, "task_unread_counts", {
          task_ids: [taskId],
        })
      ).length;
    const count = phone(page) ? tab(page, "chat") : side(page, "chat");
    if (!phone(page)) {
      // A laptop has the chat beside the work, so opening a task reads it (below). While Details has
      // its place (a refresh or a link keeps it there) the switch counts it, and nothing is read.
      await page.goto(`/tasks/${taskId}?tab=details`);
      await live(page);
      await expect(count).toHaveText("Chat · 1 new");
      expect(await unread()).toBe(1);
      await page.goto("/tasks");
      await hydrated(page);
      await expect(row.locator('[data-slot="task-unread"]')).toHaveText(/1\s*1 new comment/);
    }
    await row.locator("a").click();
    await live(page);
    if (phone(page)) await expect(count).toHaveText("Chat · 1 new");

    // Chat in front of the reader marks it read: the count goes at once, and stays gone.
    const chat = await openChat(page);
    // By their first name, as the chat names everyone.
    await expect(chat.locator('[data-slot="task-comment"]')).toContainText(
      helper.name.split(" ")[0] ?? "",
    );
    await expect(chat.locator('[data-slot="chat-new-line"]')).toHaveText("New");
    await expect(count).toHaveText("Chat");
    await expect.poll(unread).toBe(0);
    if (phone(page)) await page.goBack();
    await expect(chatSheet(page)).toBeHidden();

    // Staff's own reply is not new to them; to the helper it is.
    const composer = await openChat(page);
    await composer.getByRole("textbox", { name: "Message" }).fill("Got it, thanks.");
    // One solid commit per layer (decision 26, phase 4 review A-M1): Send is solid only in the
    // phone's sheet, its own layer; on a laptop it sits under the next step's solid button.
    await expect(composer.getByRole("button", { name: "Send" })).toHaveAttribute(
      "data-variant",
      phone(page) ? "primary" : "secondary",
    );
    await composer.getByRole("button", { name: "Send" }).click();
    await expect(composer.locator('[data-slot="task-comment"][data-own="true"]')).toContainText(
      "Got it, thanks.",
    );
    await expect(count).toHaveText("Chat");
    const counts = await rpcAs<{ task_id: string; unread: number }[]>(
      helper.email,
      PASSWORD,
      "task_unread_counts",
      { task_ids: [taskId] },
    );
    expect(counts).toEqual([{ task_id: taskId, unread: 1 }]);

    // Back on the list through the page's back control: the marker is gone for them.
    if (phone(page)) await page.goBack();
    await expect(chatSheet(page)).toBeHidden();
    await page.locator('[data-slot="page-back"]:visible').first().click();
    await expect(page).toHaveURL(/\/tasks$/);
    await expect(row).toBeVisible();
    await expect(row.locator('[data-slot="task-unread"]')).toHaveCount(0);
  });

  test("a task left open in the background marks nothing read; what came meanwhile is under New on return", async ({
    page,
  }, info) => {
    const prefix = `Behind ${info.project.name} `;
    await removeTasksTitled(prefix);
    const staff = person("staff", info);
    const helper = person("helper", info);
    const [staffId, helperId] = await Promise.all([
      memberIdOf(staff.email),
      memberIdOf(helper.email),
    ]);
    const taskId = await ownerCreates({
      title: `${prefix}teaser`,
      assignees: [staffId, helperId],
      primary: staffId,
      day: 36,
    });
    const says = (body: string) =>
      insertAs(helper.email, PASSWORD, "task_comments", { task_id: taskId, body });
    const unread = async () =>
      (
        await rpcAs<{ unread: number }[]>(staff.email, PASSWORD, "task_unread_counts", {
          task_ids: [taskId],
        })
      )[0]?.unread ?? 0;
    await says("The music file is in the shared folder.");
    await as(page, "staff", info);
    await page.goto(`/tasks/${taskId}`);
    await live(page);
    const chat = await openChat(page);
    await expect.poll(unread).toBe(0);

    await tabIs(page, "hidden");
    await expect(page.locator("html")).toHaveAttribute("data-live", "on");
    await says("Sent while the page was behind another window.");
    // The page is read again behind the scenes, and the message is in it.
    const missed = chat.locator('[data-slot="task-comment"]', { hasText: "behind another window" });
    await expect(missed).toHaveCount(1);
    await receiptsSettled(page);
    expect(await unread()).toBe(1);

    await tabIs(page, "visible");
    await expect(chat.locator('[data-slot="chat-new-line"]')).toBeInViewport();
    await expect(missed).toBeInViewport();
    await expect.poll(unread).toBe(0);
    if (phone(page)) await page.goBack();
  });

  test("keys: a laptop sends on Enter and Shift+Enter adds a line; a phone's Enter is a new line (§14.3 rule 1)", async ({
    page,
  }, info) => {
    const prefix = `Keys ${info.project.name} `;
    await removeTasksTitled(prefix);
    const staff = person("staff", info);
    const helper = person("helper", info);
    const [staffId, helperId] = await Promise.all([
      memberIdOf(staff.email),
      memberIdOf(helper.email),
    ]);
    const taskId = await ownerCreates({
      title: `${prefix}chat`,
      assignees: [staffId, helperId],
      primary: staffId,
      day: 41,
    });
    await fixtureNotificationsRead(taskId);

    await as(page, "staff", info);
    await page.goto(`/tasks/${taskId}`);
    await live(page);
    const chat = await openChat(page);
    const box = chat.getByRole("textbox", { name: "Message" });
    const own = chat.locator('[data-slot="task-comment"][data-own="true"]');
    const hint = chat.locator('[data-slot="composer-hint"]');
    await expect(box).toBeVisible();
    // Whom it reaches (22 Dec 2026), on one line, in the sample's raised bar.
    await expect(box).toHaveAttribute("placeholder", "Message everyone on this task…");
    expect((await box.boundingBox())?.height ?? 0, "one line").toBeLessThanOrEqual(48);
    const surfaces = await chat
      .locator('[data-slot="task-chat-composer-row"]')
      .evaluate((row) => [
        getComputedStyle(row).backgroundColor,
        getComputedStyle(row.querySelector("textarea") as HTMLElement).backgroundColor,
      ]);
    expect(surfaces[0], "the bar is raised above the field").not.toBe(surfaces[1]);

    if (phone(page)) {
      // Large text leaves no room for all of it on one line: the short words, and back.
      const text = (size: string) =>
        page.evaluate((to) => {
          document.documentElement.style.fontSize = to;
        }, size);
      await text("150%");
      await expect(box).toHaveAttribute("placeholder", "Message the task…");
      await text("");
      await expect(box).toHaveAttribute("placeholder", "Message everyone on this task…");
      // Touch: Enter is a new line and never sends; Send sends. No hint.
      expect(await page.evaluate(() => matchMedia("(any-pointer: coarse)").matches)).toBe(true);
      await box.click();
      await page.keyboard.type("First line");
      await page.keyboard.press("Enter");
      await page.keyboard.type("second line");
      await expect(box).toHaveValue("First line\nsecond line");
      await expect(own).toHaveCount(0);
      await expect(hint).toHaveCount(0);
      await chat.getByRole("button", { name: "Send" }).click();
      await expect(own).toHaveCount(1);
      await expect(own).toContainText("second line");
      await expect(box).toHaveValue("");
      await page.goBack();
      await expect(chatSheet(page)).toBeHidden();
      return;
    }

    // A laptop: Enter sends, Shift+Enter is a new line, and the hint says so while something is
    // being written, never under an empty field.
    expect(
      await page.evaluate(
        () =>
          matchMedia("(pointer: fine) and (hover: hover)").matches &&
          !matchMedia("(any-pointer: coarse)").matches,
      ),
    ).toBe(true);
    await expect(hint).toHaveCount(0);
    await box.click();
    // Nothing to send: Enter neither sends nor makes a line (and says nothing).
    await page.keyboard.press("Enter");
    await expect(box).toHaveValue("");
    await page.keyboard.type("   ");
    await page.keyboard.press("Enter");
    await expect(box).toHaveValue("   ");
    await expect(chat.getByText("Write something first.")).toHaveCount(0);
    await box.fill("");
    await page.keyboard.type("First line");
    await expect(hint).toHaveText("Enter to send · Shift+Enter for a new line");
    await page.keyboard.press("Shift+Enter");
    await page.keyboard.type("second line");
    await expect(box).toHaveValue("First line\nsecond line");
    await expect(own).toHaveCount(0);
    await page.keyboard.press("Enter");
    await expect(own).toHaveCount(1);
    await expect(own).toContainText("First line");
    await expect(own).toContainText("second line");
    // Sent once, emptied, and the focus stays in the composer for the next message.
    await expect(box).toHaveValue("");
    await expect(box).toBeFocused();
    await receiptsSettled(page);
    await expect(own).toHaveCount(1);
  });

  test("the marker is on All tasks and on Approvals' task rows too", async ({ page }, info) => {
    const prefix = `Markers ${info.project.name} `;
    await removeTasksTitled(prefix);
    const staff = person("staff", info);
    const staffId = await memberIdOf(staff.email);
    const taskId = await ownerCreates({
      title: `${prefix}banner`,
      assignees: [staffId],
      primary: staffId,
      day: 36,
    });
    await rpcAs(staff.email, PASSWORD, "task_submit_done", { task_id: taskId });
    await insertAs(staff.email, PASSWORD, "task_comments", {
      task_id: taskId,
      body: "Two sizes are in the note.",
    });

    await page.context().clearCookies();
    await signIn(page, USERS.owner.email, USERS.owner.password);
    await openApprovals(page);
    const approval = page.locator('[data-slot="approval-row"]', { hasText: `${prefix}banner` });
    await expect(approval.locator('[data-slot="task-unread"]')).toContainText("1 new comment");

    await page.goto("/tasks/all?state=review");
    const listed = page
      .locator('[data-slot="data-card"]:visible, [data-slot="table-row"]:visible')
      .filter({ hasText: `${prefix}banner` });
    await expect(listed.locator('[data-slot="task-unread"]')).toContainText("1 new comment");
  });
});

/**
 * Chat as a conversation (v1.8 V5b E, the approved sample `docs/design/v18-task-chat-sample.html`):
 * the latest 50 messages in their own scroller, day lines, grouped bubbles, the red "New" line it
 * opens at, "Load earlier" and "Jump to latest".
 */
test.describe("Chat as a conversation (v1.8 V5b E)", () => {
  test.skip(({ viewport }) => viewport?.width === 430, "the flows run at 375px and desktop");
  test.use({ storageState: { cookies: [], origins: [] } });

  /** A person's chat whose next send waits for `answer()`, as on a slow signal. */
  async function slowChat(page: Page, info: TestInfo, words: string) {
    const prefix = `${words} on ${info.project.name} `;
    await removeTasksTitled(prefix);
    const staffId = await memberIdOf(person("staff", info).email);
    const taskId = await ownerCreates({
      title: `${prefix}reel`,
      assignees: [staffId],
      primary: staffId,
      day: 48,
    });
    await as(page, "staff", info);
    let answer = () => {};
    const held = new Promise<void>((resolve) => {
      answer = resolve;
    });
    // One route from before the page opens, with a switch inside: turned on under an open page it can hold
    // a request that is just leaving (an alert marked read) for ever, on Chrome 153 (must-know).
    let holding = false;
    await page.route("**/*", async (route) => {
      if (holding && route.request().headers()["next-action"] !== undefined) await held;
      return route.fallback();
    });
    await page.goto(`/tasks/${taskId}?tab=chat`);
    await live(page);
    holding = true;
    const chat = phone(page) ? chatSheet(page) : panel(page, "chat");
    return {
      chat,
      field: chat.getByRole("textbox", { name: "Message" }),
      send: chat.getByRole("button", { name: "Send" }),
      sending: chat.locator('[data-slot="task-comment-sending"]'),
      answer,
    };
  }

  test("what is typed while a message is on its way stays in the box", async ({ page }, info) => {
    const { chat, field, send, sending, answer } = await slowChat(page, info, "Typed");
    await field.fill("On my way.");
    await send.click();
    await expect(sending).toContainText("On my way.");
    await field.fill("Ten minutes late");
    answer();
    await expect(chat.locator('[data-slot="task-comment"]')).toHaveCount(1);
    await expect(send).toBeEnabled();
    await expect(field, "the next message is still there").toHaveValue("Ten minutes late");
  });

  test("a refused message goes back to the box, above what was typed since", async ({
    page,
  }, info) => {
    const { chat, field, send, sending, answer } = await slowChat(page, info, "Refused");
    // Longer than the server takes, once the box's own limit is out of the way: a sure refusal.
    const refused = "On my way. ".repeat(500).trim();
    await field.evaluate((box) => box.removeAttribute("maxlength"));
    await field.fill(refused);
    await send.click();
    await expect(sending).toHaveCount(1);
    await field.fill("Ten minutes late");
    answer();
    await expect(chat.getByText("Keep it under 5000 characters.")).toBeVisible();
    await expect(sending).toHaveCount(0);
    await expect(field, "neither message is lost").toHaveValue(`${refused}\nTen minutes late`);
  });

  test("opens at the first unread under day lines; Load earlier keeps the place; Jump to latest", async ({
    page,
  }, info) => {
    const prefix = `Conversation ${info.project.name} `;
    await removeTasksTitled(prefix);
    const staff = person("staff", info);
    const helper = person("helper", info);
    const [staffId, helperId] = await Promise.all([
      memberIdOf(staff.email),
      memberIdOf(helper.email),
    ]);
    const taskId = await ownerCreates({
      title: `${prefix}reel`,
      assignees: [staffId, helperId],
      primary: staffId,
      day: 47,
    });
    // 52 of the helper's yesterday, a minute apart; today the Crew member's "Morning", then two
    // of the helper's. 55 in all: the page holds the latest 50, "Load earlier" the five before.
    const yesterday = addISTDays(todayIST(), -1);
    const earlier = Array.from({ length: 52 }, (_, index) => ({
      body: `Earlier ${String(index + 1).padStart(2, "0")}`,
      at: istInstant(yesterday, `10:${String(index).padStart(2, "0")}`),
    }));
    await postComments(helper.email, taskId, earlier);
    // Today's three sit just before now, never after it: fixed times (00:05 to 00:07) made the
    // fresh message below older than them in the first minutes after IST midnight, so it was not
    // the latest and Jump to latest never showed (CI, 2 Dec, 00:03 IST).
    const dayStart = Date.parse(istInstant(todayIST(), "00:00"));
    await expect
      .poll(() => systemClock().getTime() - dayStart, { message: "3 s into the IST day" })
      .toBeGreaterThan(3000);
    const base = Math.max(dayStart, systemClock().getTime() - 3 * 60_000);
    const todayAt = (second: number) => new Date(base + second * 1000).toISOString();
    await postComments(staff.email, taskId, [{ body: "Morning", at: todayAt(0) }]);
    await postComments(helper.email, taskId, [
      { body: "On it", at: todayAt(1) },
      { body: "Uploading now", at: todayAt(2) },
    ]);
    // The Crew member read up to their own "Morning": the helper's two after it are new.
    await rpcAs(staff.email, PASSWORD, "task_mark_read", {
      task_id: taskId,
      up_to: todayAt(0),
    });
    await fixtureNotificationsRead(taskId);

    await as(page, "staff", info);
    await page.goto(`/tasks/${taskId}?tab=chat`);
    await live(page);
    const chat = phone(page) ? chatSheet(page) : panel(page, "chat");
    await expect(chat).toBeVisible();
    const thread = chat.locator('[data-slot="task-chat-thread"]');
    const bubbles = chat.locator('[data-slot="task-comment"]');
    await expect(bubbles).toHaveCount(50);

    // Day lines, the grouping, and the "New" line where the unread start, in view on opening.
    await expect(chat.locator('[data-slot="chat-day"]')).toHaveText(["Yesterday", "Today"]);
    const newLine = chat.locator('[data-slot="chat-new-line"]');
    await expect(newLine).toHaveText("New");
    await expect(newLine).toBeInViewport();
    await expect(bubbles.first()).not.toBeInViewport();
    const groups = chat.locator('[data-slot="chat-group"]');
    await expect(groups).toHaveCount(3);
    await expect(groups.nth(1)).toHaveAttribute("data-own", "true");
    await expect(groups.nth(2).locator('[data-slot="task-comment"]')).toHaveText([
      /On it$/,
      /Uploading now$/,
    ]);
    // A bubble fits its text: "Morning" is a small one on the right.
    const own = (await groups.nth(1).locator('[data-slot="task-comment"]').boundingBox())!;
    const feed = (await thread.boundingBox())!;
    expect(own.width).toBeLessThan(feed.width / 2);
    expect(own.x + own.width).toBeGreaterThan(feed.x + feed.width / 2);

    // Load earlier, at the top: the five before; the message that was first stays in view.
    await thread.evaluate((node) => {
      node.scrollTop = 0;
    });
    await chat.locator('[data-slot="chat-load-earlier"]').click();
    await expect(bubbles).toHaveCount(55);
    await expect(chat.locator('[data-slot="chat-load-earlier"]')).toHaveCount(0);
    await expect(bubbles.filter({ hasText: "Earlier 06" })).toBeInViewport();
    await expect(bubbles.first()).toContainText("Earlier 01");

    // Another tab in front for a moment, and nothing new: the reader is where they were.
    const top = await thread.evaluate((node) => node.scrollTop);
    await tabIs(page, "hidden");
    await tabIs(page, "visible");
    expect(await thread.evaluate((node) => node.scrollTop)).toBe(top);

    // Scrolled up, a new message arrives (its notification re-reads the page): Jump to latest.
    await expect(page.locator("html")).toHaveAttribute("data-live", "on");
    await insertAs(helper.email, PASSWORD, "task_comments", {
      task_id: taskId,
      body: "Fresh from the edit suite",
    });
    const fresh = bubbles.filter({ hasText: "Fresh from the edit suite" });
    await expect(fresh).toHaveCount(1);
    await expect(fresh).not.toBeInViewport();
    const jump = chat.locator('[data-slot="chat-jump"]');
    await expect(jump).toHaveText("Jump to latest");
    await jump.click();
    await expect(fresh).toBeInViewport();
    await expect(jump).toHaveCount(0);
    await receiptsSettled(page);
    if (phone(page)) {
      await page.goBack();
      await expect(chatSheet(page)).toBeHidden();
    }
  });
});

/** Posts comments as one person, then sets their times (the API stamps "now"). */
async function postComments(
  email: string,
  taskId: string,
  rows: readonly { body: string; at: string }[],
): Promise<void> {
  for (const row of rows) {
    const comment = await insertAs<{ id: string }>(email, PASSWORD, "task_comments", {
      task_id: taskId,
      body: row.body,
    });
    await serviceUpdate(`task_comments?id=eq.${comment.id}`, { created_at: row.at });
  }
}

test.describe("History (decision 29; the header's History sheet since V5a)", () => {
  test.skip(({ viewport }) => viewport?.width === 430, "the flows run at 375px and desktop");
  test.use({ storageState: { cookies: [], origins: [] } });

  test("the newest five, Show all in place (no history), and ticks by one person in one line", async ({
    page,
  }, info) => {
    const prefix = `Activity ${info.project.name} `;
    await removeTasksTitled(prefix);
    const staffId = await memberIdOf(person("staff", info).email);
    const taskId = await ownerCreates({
      title: `${prefix}edit`,
      assignees: [staffId],
      primary: staffId,
      day: 37,
      stages: ["Cut", "Grade", "Mix", "Titles"],
    });
    await as(page, "staff", info);
    await page.goto("/tasks");
    await hydrated(page);
    await page.locator(`[data-slot="task-row"][data-task="${taskId}"] a`).click();
    await expect(page).toHaveURL(new RegExp(`/tasks/${taskId}$`));
    await live(page);
    for (const stage of ["Cut", "Grade", "Mix"]) {
      await page.getByRole("checkbox", { name: stage, exact: true }).click();
      await expect(
        page.locator('[data-slot="task-stage"]', { hasText: stage }).first(),
      ).toHaveAttribute("data-done", "true");
    }

    await openHistory(page);
    // Three ticks within ten minutes by the same person: one line (newest first). The reader's
    // own changes say "You" (v1.8 pull-in item 5).
    await expect(historyRows(page).first()).toContainText(`You ticked “Cut”, “Grade” and “Mix”`);
    // Created, assigned, four stages added, the ticks: more than five lines, five shown.
    await expect(historyRows(page)).toHaveCount(5);
    const all = page.locator('[data-slot="task-history-show-all"]');
    await expect(all).toHaveText(/^Show all \d+$/);
    const total = Number((await all.textContent())?.replace(/\D/g, ""));
    await all.click();
    await expect(historyRows(page)).toHaveCount(total);
    await expect(all).toHaveCount(0);
    await expect(historyRows(page).last()).toContainText("created the task");
    // Show all changed the sheet, not the page: back closes the sheet, the next leaves the task.
    await expect(page).toHaveURL(new RegExp(`/tasks/${taskId}$`));
    await expectBackStack(page, [
      { closes: historySheet(page), url: new RegExp(`/tasks/${taskId}$`) },
      { url: /\/tasks$/ },
    ]);
  });

  test("an old ?tab=activity link lands on Work with the History sheet open", async ({
    page,
  }, info) => {
    const prefix = `Old activity ${info.project.name} `;
    await removeTasksTitled(prefix);
    const staffId = await memberIdOf(person("staff", info).email);
    const taskId = await ownerCreates({
      title: `${prefix}link`,
      assignees: [staffId],
      primary: staffId,
      day: 37,
    });
    await as(page, "staff", info);
    await page.goto(`/tasks/${taskId}?tab=activity`);
    await live(page);
    await expect(historySheet(page)).toBeVisible();
    await expect(historyRows(page).last()).toContainText("created the task");
    await expect(tab(page, "work")).toHaveAttribute("aria-current", "true");
    // The address drops the old parameter (replaced).
    await expect(page).toHaveURL(new RegExp(`/tasks/${taskId}$`));
    await page.keyboard.press("Escape");
    await expect(historySheet(page)).toHaveCount(0);
  });
});

test.describe("the task page on a phone, installed: back closes each layer, one back leaves", () => {
  test.skip(({ isMobile }) => !isMobile, "the installed back gesture is a phone's");
  test.use({ storageState: { cookies: [], origins: [] } });

  test("every view, the Chat sheet with its composer above the keyboard, Show all and ⋯", async ({
    page,
  }, info) => {
    const prefix = `Installed ${info.project.name} `;
    await removeTasksTitled(prefix);
    const staff = person("staff", info);
    const helper = person("helper", info);
    const [staffId, helperId] = await Promise.all([
      memberIdOf(staff.email),
      memberIdOf(helper.email),
    ]);
    const taskId = await ownerCreates({
      title: `${prefix}vlog`,
      assignees: [staffId, helperId],
      primary: staffId,
      day: 38,
      // A history long enough to scroll the page well past the views' bar, at 430px too.
      stages: Array.from({ length: 14 }, (_, index) => `Stage ${index + 1}`),
    });
    await insertAs(helper.email, PASSWORD, "task_comments", {
      task_id: taskId,
      body: "Starting on the b-roll.",
    });
    await fixtureNotificationsRead(taskId);
    await runInstalled(page);
    await as(page, "staff", info);
    await page.goto("/my-day");
    // My Day has revealed what it streamed before the bar is tapped: a boundary still waiting for
    // its reveal when the router moves on is never swapped in, and its rows stay in the body,
    // hidden (`<div hidden id="S:…">`), so the Tasks row below would match twice.
    await expectSettled(page);
    await page.locator('[data-slot="bottom-nav"] [data-nav="tasks"]').click();
    await expect(page).toHaveURL(/\/tasks$/);
    await hydrated(page);
    await page.locator(`[data-slot="task-row"][data-task="${taskId}"] a`).click();
    const url = new RegExp(`/tasks/${taskId}(\\?tab=\\w+)?$`);
    await expect(page).toHaveURL(url);
    await hydrated(page);
    await live(page);

    // Every view: replaced, so each back below leaves from wherever it was.
    for (const view of ["details", "work"]) {
      await tab(page, view).click();
      await expect(tab(page, view)).toHaveAttribute("aria-current", "true");
    }
    // The History sheet (V5a) is a layer: Show all inside it, back closes it.
    await openHistory(page);
    const showAll = historySheet(page).locator('[data-slot="task-history-show-all"]');
    const lines = Number((await showAll.textContent())?.match(/\d+/)?.[0]);
    await showAll.click();
    // The whole history is on screen before it is scrolled, as a person sees it open first. A
    // Show all tapped while the view switch's own page request is still out (Next re-requests
    // the page for the new `?tab=`) can paint a few hundred ms later, and a scroll made before
    // that moved a page that was still short (PROGRESS Ideas (h): the gap of 101–104 px).
    await expect(historyRows(page)).toHaveCount(lines);
    await expectBackStack(page, [{ closes: historySheet(page), url }]);
    // Scrolled down the whole page (the 14 stages), the views' bar sticks right under the title
    // bar.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect
      .poll(async () => {
        const header = await page.locator('[data-slot="page-header"]:visible').boundingBox();
        const band = await page.locator('[data-slot="task-tabs-band"]').boundingBox();
        return header && band ? Math.round(band.y - (header.y + header.height)) : null;
      })
      .toBe(0);
    await expect(page.locator('[data-slot="task-tabs-band"]')).toBeInViewport();

    // The Chat sheet is a layer: full height, back closes it.
    await tab(page, "chat").click();
    const sheet = chatSheet(page);
    await expect(sheet).toBeVisible();
    // Chat's read receipt (the helper's comment) has answered before anything is measured.
    await receiptsSettled(page);
    // Measured once it has slid in.
    await animationsSettled(page);
    const viewport = page.viewportSize() as { width: number; height: number };
    const box = (await sheet.boundingBox()) as { y: number; height: number };
    expect(box.y).toBeLessThanOrEqual(24);
    expect(Math.round(box.y + box.height)).toBe(viewport.height);
    // The composer stays above the keyboard (visualViewport).
    await openKeyboard(page, 300);
    const composer = sheet.locator('[data-slot="task-chat-composer"]');
    await expect
      .poll(async () => {
        const rect = await composer.boundingBox();
        return rect ? Math.round(rect.y + rect.height) : Infinity;
      })
      .toBeLessThanOrEqual(viewport.height - 300);
    await expect(sheet.getByRole("heading", { name: "Chat" })).toBeInViewport();
    await closeKeyboard(page);
    await expectBackStack(page, [{ closes: sheet, url }]);
    await expect(tab(page, "work")).toHaveAttribute("aria-current", "true");

    // ⋯ and a dialog it opens are layers too.
    await page.getByRole("button", { name: "Task actions" }).click();
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    await expectBackStack(page, [{ closes: menu, url }]);
    await page.getByRole("button", { name: "Task actions" }).click();
    await page.getByRole("menuitem", { name: "Mark done" }).click();
    const done = page.locator('[data-slot="task-done-dialog"]');
    await expect(done).toBeVisible();
    await expectBackStack(page, [{ closes: done, url }]);

    // One back leaves the task for Tasks, then Tasks for home.
    await expectBackStack(page, [{ url: /\/tasks$/ }, { url: /\/my-day$/ }]);
  });

  test("arriving on the conversation opens the Chat sheet over Work; back closes it, then leaves", async ({
    page,
  }, info) => {
    const prefix = `Arrive ${info.project.name} `;
    await removeTasksTitled(prefix);
    const staffId = await memberIdOf(person("staff", info).email);
    const taskId = await ownerCreates({
      title: `${prefix}promo`,
      assignees: [staffId],
      primary: staffId,
      day: 39,
    });
    await runInstalled(page);
    await as(page, "staff", info);
    await page.goto("/tasks");
    await page.goto(`/tasks/${taskId}?tab=chat`);
    await live(page);
    await expect(chatSheet(page)).toBeVisible();
    await expect(tab(page, "work")).toHaveAttribute("aria-current", "true");
    await expect(chatSheet(page).locator('[data-slot="task-comments-empty"]')).toBeVisible();
    await expectBackStack(page, [
      { closes: chatSheet(page), url: new RegExp(`/tasks/${taskId}\\?tab=chat$`) },
      { url: /\/tasks$/ },
    ]);
  });

  test("Chat is a full-height view: ‹ returns to the task, the gesture too, then one back leaves", async ({
    page,
  }, info) => {
    const prefix = `Chat view ${info.project.name} `;
    await removeTasksTitled(prefix);
    const staffId = await memberIdOf(person("staff", info).email);
    const helper = person("helper", info);
    const taskId = await ownerCreates({
      title: `${prefix}promo`,
      assignees: [staffId, await memberIdOf(helper.email)],
      primary: staffId,
      day: 52,
    });
    await insertAs(helper.email, PASSWORD, "task_comments", {
      task_id: taskId,
      body: "The first cut is up.",
    });
    await fixtureNotificationsRead(taskId);
    await runInstalled(page);
    await as(page, "staff", info);
    await page.goto("/tasks");
    await page.goto(`/tasks/${taskId}`);
    const url = new RegExp(`/tasks/${taskId}(\\?tab=\\w+)?$`);
    await live(page);

    // Full height, its own title with ‹, the composer at its foot.
    await tab(page, "chat").click();
    const sheet = chatSheet(page);
    await expect(sheet).toBeVisible();
    await receiptsSettled(page);
    await animationsSettled(page);
    const viewport = page.viewportSize() as { width: number; height: number };
    const box = (await sheet.boundingBox()) as { y: number; height: number };
    expect(box.y).toBe(0);
    expect(Math.round(box.y + box.height)).toBe(viewport.height);
    await expect(sheet.getByRole("heading", { name: `${prefix}promo · Chat` })).toBeVisible();
    const composer = (await sheet.locator('[data-slot="task-chat-composer-row"]').boundingBox())!;
    expect(Math.round(composer.y + composer.height)).toBe(viewport.height);
    await expect(sheet.locator('[data-slot="task-comment"]')).toContainText("The first cut is up.");

    // ‹ returns to the task (the layer's own back), the gesture too, then back leaves.
    await sheet.getByRole("button", { name: "Back to the task" }).click();
    await expect(sheet).toBeHidden();
    await expect(page).toHaveURL(url);
    await tab(page, "chat").click();
    await expect(chatSheet(page)).toBeVisible();
    await expectBackStack(page, [{ closes: chatSheet(page), url }, { url: /\/tasks$/ }]);
  });
});

test.describe("the task page at large system text (decision 31)", () => {
  test.skip(({ isMobile }) => !isMobile, "phone widths");
  test.use({ storageState: storageStateFor("owner") });

  test("each view and the Chat sheet fit at 130% and 200%; the views' bar scrolls instead of squeezing", async ({
    page,
  }, info) => {
    const prefix = `Large views ${info.project.name} `;
    await removeTasksTitled(prefix);
    const staffId = await memberIdOf(person("staff", info).email);
    const helperId = await memberIdOf(person("helper", info).email);
    const taskId = await ownerCreates({
      title: `${prefix}a task title long enough to wrap in the title bar`,
      assignees: [staffId, helperId],
      primary: staffId,
      day: 40,
      stages: ["A stage with a long name that wraps", "Two"],
      description: "A brief with a link: https://example.com/a/rather/long/path/to/the/brief",
    });
    await insertAs(person("staff", info).email, PASSWORD, "task_comments", {
      task_id: taskId,
      body: "A comment long enough to wrap onto a second line on a small phone, surely.",
    });
    await fixtureNotificationsRead(taskId);
    await page.goto(`/tasks/${taskId}`);
    await hydrated(page);
    await live(page);
    const scale = async (percent: number) =>
      page.evaluate((value) => {
        document.documentElement.style.fontSize = value ? `${value}%` : "";
      }, percent);

    for (const view of ["work", "details"]) {
      await tab(page, view).click();
      for (const percent of [130, 200]) {
        await scale(percent);
        await expectNoHorizontalScroll(page);
      }
      await scale(0);
    }
    // The History sheet (V5a, was the Activity view) fits too.
    await openHistory(page);
    for (const percent of [130, 200]) {
      await scale(percent);
      await expectNoHorizontalScroll(page);
    }
    await scale(0);
    await page.keyboard.press("Escape");
    await expect(historySheet(page)).toHaveCount(0);
    // At 200% the views' bar is wider than the phone: it scrolls, its targets stay 44px.
    await scale(200);
    const bar = page.locator('[data-slot="task-tabs"]');
    await expect.poll(() => bar.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    for (const cell of await page.locator('[data-slot="task-tab"]:visible').all()) {
      await expect
        .poll(async () => (await cell.boundingBox())?.height ?? 0)
        .toBeGreaterThanOrEqual(44);
    }
    await scale(0);

    await tab(page, "chat").click();
    await expect(chatSheet(page)).toBeVisible();
    // Chat's read receipt (the Crew member's comment) has answered before anything is measured.
    await receiptsSettled(page);
    for (const percent of [130, 200]) {
      await scale(percent);
      await expectNoHorizontalScroll(page);
      await expect(chatSheet(page).getByRole("button", { name: "Send" })).toBeInViewport();
    }
    await scale(0);
  });
});

/**
 * The final task page (owner 22 Dec 2026): the person's job first, and quiet. What only some tasks
 * have shows only on those, and what someone else reads folds.
 */
test.describe("the first screen, drawn for whoever reads it", () => {
  test.skip(({ viewport }) => viewport?.width === 430, "the flows run at 375px and desktop");
  test.use({ storageState: { cookies: [], origins: [] } });

  test("a shoot says its day, time and place under its name, and the Crew whose work it is", async ({
    page,
  }, info) => {
    const prefix = `First line ${info.project.name} `;
    const clientName = `${prefix}client`;
    await removeTasksTitled(prefix);
    await removeClientFixture(clientName);
    const staff = person("staff", info);
    const staffId = await memberIdOf(staff.email);
    const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
    const client = await serviceInsert<{ id: string }>("clients", {
      org_id: org?.id,
      name: clientName,
      admin_id: await memberIdOf(USERS.admin.email),
    });
    await rpcAs(USERS.owner.email, USERS.owner.password, "client_activate", {
      client_id: client.id,
    });
    const type = await taskTypeId("Shoot / Site Visit");
    const day = workingDay(60);
    const shoot = (title: string, due: string) =>
      rpcAs<string>(USERS.owner.email, USERS.owner.password, "task_create", {
        title,
        description: null,
        task_type_id: type,
        client_id: client.id,
        priority: "medium",
        due_at: istInstant(day, due),
        event_date: day,
        event_start_at: istInstant(day, "10:00"),
        event_end_at: istInstant(day, "13:00"),
        location: "Hill Road",
        assignee_ids: [staffId],
        primary_owner_id: staffId,
        approving_admin_id: null,
      });
    const atTheEnd = await shoot(`${prefix}at the end`, "13:00");
    const later = await shoot(`${prefix}later`, "20:00");
    try {
      await as(page, "staff", info);
      await page.goto(`/tasks/${atTheEnd}`);
      await live(page);
      await expect(page.locator('[data-slot="task-event"]')).toHaveText(
        /^[A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2} · 10 am – 1 pm$/,
      );
      await expect(page.locator('[data-slot="task-place"]')).toHaveText("Place: Hill Road");
      // Due the moment it ends: said once.
      await expect(page.locator('[data-slot="task-deadline"]')).toHaveCount(0);
      await expect(page.locator('[data-slot="task-client"]')).toHaveText(`Client: ${clientName}`);
      // Another deadline says itself.
      await page.goto(`/tasks/${later}`);
      await live(page);
      await expect(page.locator('[data-slot="task-deadline"]')).toHaveText(
        /^Due .*8 pm · in \d+ days$/,
      );

      // The Owner has the client in Details, not on the first line.
      await page.context().clearCookies();
      await signIn(page, USERS.owner.email, USERS.owner.password);
      await page.goto(`/tasks/${atTheEnd}?tab=details`);
      await live(page);
      await expect(page.locator('[data-slot="task-event"]')).toBeVisible();
      await expect(page.locator('[data-slot="task-client"]')).toHaveCount(0);
      await expect(panel(page, "details")).toContainText(clientName);
      await receiptsSettled(page);
    } finally {
      await removeTasksTitled(prefix);
      await removeClientFixture(clientName);
    }
  });

  test("a long brief folds for the Owner, who opens it in place; the Crew always read all of it", async ({
    page,
  }, info) => {
    const prefix = `Brief ${info.project.name} `;
    await removeTasksTitled(prefix);
    const staffId = await memberIdOf(person("staff", info).email);
    const lines = Array.from({ length: 9 }, (_, index) => `Line ${index + 1} of the brief.`);
    const taskId = await ownerCreates({
      title: `${prefix}film`,
      assignees: [staffId],
      primary: staffId,
      day: 56,
      description: lines.join("\n"),
    });
    await fixtureNotificationsRead(taskId);
    const text = page.locator('[data-slot="task-brief-text"]');
    const height = async () => Math.round((await text.boundingBox())!.height);

    await as(page, "staff", info);
    await page.goto(`/tasks/${taskId}`);
    await live(page);
    await expect(page.getByRole("button", { name: "Show all" })).toHaveCount(0);
    expect(await height()).toBe(9 * 20);

    await page.context().clearCookies();
    await signIn(page, USERS.owner.email, USERS.owner.password);
    await page.goto("/tasks");
    await page.goto(`/tasks/${taskId}`);
    await live(page);
    expect(await height()).toBe(4 * 20);
    const all = page.locator('[data-slot="task-brief-more"]');
    await expect(all).toHaveText("Show all");
    await expect(all).toHaveAttribute("aria-expanded", "false");
    await all.click();
    expect(await height()).toBe(9 * 20);
    await expect(all).toHaveText("Show less");
    await all.click();
    expect(await height()).toBe(4 * 20);
    // Opened in place: a view control, so one back leaves the task (ARCHITECTURE §14.2 d).
    await all.click();
    await page.goBack();
    await expect(page).toHaveURL(/\/tasks$/);
  });

  test("a very long brief: Show less leaves the reader at its start; the keyboard never lands on a hidden link", async ({
    page,
  }, info) => {
    const prefix = `Long brief ${info.project.name} `;
    await removeTasksTitled(prefix);
    const staffId = await memberIdOf(person("staff", info).email);
    const admin = person("admin", info);
    const lines = Array.from({ length: 60 }, (_, index) => `Line ${index + 1} of the brief.`);
    // An Admin's page: the brief folds, and a long checklist under it keeps the page long.
    const taskId = await ownerCreates({
      title: `${prefix}film`,
      assignees: [staffId],
      primary: staffId,
      approver: await memberIdOf(admin.email),
      day: 56,
      description: `${lines.join("\n")}\nhttps://example.com/the-music`,
      stages: Array.from({ length: 30 }, (_, index) => `Stage ${index + 1}`),
    });
    await fixtureNotificationsRead(taskId);
    await as(page, "admin", info);
    await page.goto(`/tasks/${taskId}`);
    await live(page);
    const text = page.locator('[data-slot="task-brief-text"]');
    const more = page.locator('[data-slot="task-brief-more"]');
    await more.click();
    await expect(more).toHaveText("Show less");
    await more.evaluate((node) => node.scrollIntoView({ block: "center" }));
    await expect(page.getByRole("heading", { name: "Brief", exact: true })).not.toBeInViewport();
    await more.click();
    await expect(more).toHaveText("Show all");
    await expect(text).toBeInViewport({ ratio: 1 });

    // Its one link is on the last line: reached by the keyboard, the brief opens to it.
    await more.focus();
    await page.keyboard.press("Shift+Tab");
    await expect(text.getByRole("link")).toBeFocused();
    await expect(more).toHaveText("Show less");
    await expect(text.getByRole("link")).toBeInViewport();
  });

  test("a task with no stages shows none; the first one is added from ⋯, then the checklist has its own", async ({
    page,
  }, info) => {
    const prefix = `First stage ${info.project.name} `;
    await removeTasksTitled(prefix);
    const staffId = await memberIdOf(person("staff", info).email);
    const taskId = await ownerCreates({
      title: `${prefix}reel`,
      assignees: [staffId],
      primary: staffId,
      day: 57,
    });
    await fixtureNotificationsRead(taskId);
    await signIn(page, USERS.owner.email, USERS.owner.password);
    await page.goto(`/tasks/${taskId}`);
    await live(page);
    await expect(page.locator('[data-slot="task-stages"]')).toHaveCount(0);
    await page.getByRole("button", { name: "Task actions" }).click();
    await page.getByRole("menuitem", { name: "Add a stage" }).click();
    const dialog = page.locator('[data-slot="task-stage-dialog"]');
    await dialog.getByRole("textbox", { name: "Stage" }).fill("Rough cut");
    await dialog.getByRole("button", { name: "Add stage" }).click();
    await expect(dialog).toBeHidden();
    const stages = page.locator('[data-slot="task-stages"]');
    await expect(stages.locator("summary")).toHaveText(/Stages\s*0 of 1 done/);
    // Changing them by the keyboard: the button that swaps the row for the list keeps the focus, and
    // the row is open again after.
    await stages.locator("summary").click();
    await page.getByRole("button", { name: "Edit stages" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Done editing" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Edit stages" })).toBeFocused();
    // From now on it is the checklist's own Edit stages, and ⋯ is short again.
    await page.getByRole("button", { name: "Task actions" }).click();
    await expect(page.getByRole("menuitem", { name: "Edit task" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Add a stage" })).toHaveCount(0);
    await page.keyboard.press("Escape");
  });

  test("a finished task asks for nothing: its day, one row of stages, no count on Chat", async ({
    page,
  }, info) => {
    const prefix = `Finished ${info.project.name} `;
    await removeTasksTitled(prefix);
    const staff = person("staff", info);
    const staffId = await memberIdOf(staff.email);
    const taskId = await ownerCreates({
      title: `${prefix}reel`,
      assignees: [staffId],
      primary: staffId,
      day: 58,
      stages: ["Cut", "Export"],
    });
    await rpcAs(staff.email, PASSWORD, "task_submit_done", { task_id: taskId });
    await rpcAs(USERS.owner.email, USERS.owner.password, "task_review", {
      task_id: taskId,
      decision: "approved",
    });
    await insertAs(USERS.owner.email, USERS.owner.password, "task_comments", {
      task_id: taskId,
      body: "Lovely work.",
    });
    await fixtureNotificationsRead(taskId);
    await as(page, "staff", info);
    // With Details in its place, so the message stays unread while it is looked at.
    await page.goto(`/tasks/${taskId}?tab=details`);
    await live(page);
    await expect(phone(page) ? tab(page, "chat") : side(page, "chat")).toHaveText("Chat");
    await expect(step(page)).toHaveCount(0);
    await expect(standing(page)).toHaveCount(0);
    await expect(page.locator('[data-slot="task-now"]')).toBeHidden();
    await expect(page.locator('[data-slot="task-deadline"]')).toHaveCount(0);
    await expect(page.locator('[data-slot="task-completed-on"]')).toHaveText(
      /^\d{1,2} [A-Z][a-z]{2}$/,
    );
    if (phone(page)) await tab(page, "work").click();
    await expect(page.locator('[data-slot="task-stages"] summary')).toHaveText(
      /Stages\s*0 of 2 done/,
    );
    await expect(page.getByRole("button", { name: "Edit stages" })).toHaveCount(0);
  });
});

test.describe("before the app's code is there", () => {
  test.skip(({ viewport }) => viewport?.width === 430, "the flows run at 375px and desktop");
  // The service worker would hand the page its code from its own store.
  test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: "block" });

  test("the first paint is where everything stays: nothing is placed by a script", async ({
    page,
  }, info) => {
    const prefix = `First paint ${info.project.name} `;
    await removeTasksTitled(prefix);
    const staff = person("staff", info);
    const staffId = await memberIdOf(staff.email);
    const taskId = await ownerCreates({
      title: `${prefix}film`,
      assignees: [staffId],
      primary: staffId,
      day: 59,
      stages: ["Cut", "Export"],
      description: "One film, thirty seconds.",
    });
    await postComments(staff.email, taskId, [
      { body: "The first cut is up.", at: systemClock().toISOString() },
    ]);
    await fixtureNotificationsRead(taskId);
    await signIn(page, USERS.owner.email, USERS.owner.password);
    // Every part of the page that shows, where it is. Not how tall the right side is: a band at the
    // screen's foot (notifications off) comes with the app's own script, on every screen.
    const parts = () =>
      page.evaluate(() =>
        Object.fromEntries(
          [
            "task-summary",
            "task-glance",
            "task-deadline",
            "task-next-box",
            "task-tabs-band",
            "task-side",
            "task-now",
            "task-side-head",
            "task-conversation",
            "task-panel-work",
            "task-panel-chat",
            "task-panel-details",
            "task-brief",
            "task-stages",
          ].map((slot) => {
            const node = document.querySelector(`[data-slot="task-page"] [data-slot="${slot}"]`);
            const rect = node?.getClientRects()[0];
            return [
              slot,
              rect ? [rect.x, rect.y, rect.width].map((value) => Math.round(value)) : "not shown",
            ];
          }),
        ),
      );
    for (const query of ["", "?tab=details"]) {
      // The page as the server drew it, styles and all: the app's code never arrives, so no script
      // places anything.
      const code = /\/_next\/static\/chunks\/[^?]*\.js(\?|$)/;
      await page.route(code, (route) => route.abort());
      await page.goto(`/tasks/${taskId}${query}`);
      await expect(page.locator('[data-slot="task-page"]')).toBeVisible();
      await expect(page.locator('[data-slot="loading-task"]:visible')).toHaveCount(0);
      const drawn = await parts();
      // The chat is its outline until it can open at its place: never the oldest message first.
      if (!phone(page) && query === "") {
        await expect(panel(page, "chat").locator('[data-slot="loading-chat-day"]')).toBeVisible();
        await expect(page.locator('[data-slot="task-comment"]')).toHaveCount(0);
      }
      await page.unroute(code);
      await page.goto(`/tasks/${taskId}${query}`);
      await hydrated(page);
      await live(page);
      expect(await parts(), query || "as it lands").toEqual(drawn);
    }
  });
});

/** The checklist's stage names, in the order the page shows them, to tick or to read. */
async function stageOrder(page: Page): Promise<string[]> {
  return page.locator('[data-slot="task-stage-name"]').allTextContents();
}

/** A stage's row on the task page, by its name. */
const stageRow = (page: Page, name: string) =>
  page.locator('[data-slot="task-stage"]', { hasText: name });

/**
 * Drags the row `from` by its handle until the pointer is at `at` of the row `onto`'s height
 * (6b.18). A laptop's mouse drags at once; a phone's finger holds first: the long press is done
 * when the row lifts (`data-dragging`), so nothing here waits on a clock. Measures only visible
 * boxes and fails on a missing one.
 */
async function dragStage(page: Page, from: Locator, onto: Locator, at: number): Promise<void> {
  const handle = from.locator('[data-slot="reorder-handle"]');
  // In the middle of its scroller, as a person would have it, clear of a sticky footer or bar.
  await handle.evaluate((node) => node.scrollIntoView({ block: "center" }));
  const start = await handle.boundingBox();
  const target = await onto.boundingBox();
  expect(start, "the drag handle has a box").not.toBeNull();
  expect(target, "the target row has a box").not.toBeNull();
  const x = start!.x + start!.width / 2;
  const y = start!.y + start!.height / 2;
  const to = target!.y + target!.height * at;
  const indicator = page.locator('[data-slot="reorder-indicator"]:visible');
  if (!phone(page)) {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, to, { steps: 12 });
    await expect(indicator).toHaveCount(1);
    await page.mouse.up();
    return;
  }
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  // The long press: held still until the row lifts.
  await expect(from).toHaveAttribute("data-dragging", "");
  for (let move = 1; move <= 12; move += 1) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x, y: y + ((to - y) * move) / 12 }],
    });
  }
  await expect(indicator).toHaveCount(1);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

/** A task made by the test Admin (so they are its creator, within its edit scope). */
async function adminCreates(
  info: TestInfo,
  args: { title: string; assignees: string[]; primary: string; day: number; stages: string[] },
): Promise<string> {
  return rpcAs<string>(person("admin", info).email, PASSWORD, "task_create", {
    title: args.title,
    description: null,
    task_type_id: await taskTypeId("Normal"),
    client_id: null,
    priority: "medium",
    due_at: istInstant(workingDay(args.day), "18:00"),
    assignee_ids: args.assignees,
    primary_owner_id: args.primary,
    approving_admin_id: null,
    stages: args.stages,
  });
}

test.describe("drag to reorder a task's stages (6b.18, owner 2026-10-15: the editors, never Crew)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("the approving Admin drags a stage on an existing task: the tick stays, the order is saved, the history says so; the Crew on it get no handle", async ({
    page,
  }, info) => {
    const prefix = `Reorder ${info.project.name} `;
    await removeTasksTitled(prefix);
    const admin = person("admin", info);
    const [staffId, helperId, adminId] = await Promise.all([
      memberIdOf(person("staff", info).email),
      memberIdOf(person("helper", info).email),
      memberIdOf(admin.email),
    ]);
    const taskId = await ownerCreates({
      title: `${prefix}reel`,
      assignees: [staffId, helperId],
      primary: staffId,
      day: 42,
      approver: adminId,
      stages: ["Stage 1", "Stage 2", "Stage 3", "Stage 4"],
    });
    await fixtureNotificationsRead(taskId);
    // The helper is on the task (Crew): they tick, and see no handle and no ⋯ menu.
    await as(page, "helper", info);
    await page.goto(`/tasks/${taskId}`);
    await hydrated(page);
    await live(page);
    await expect(page.getByRole("button", { name: "Add stage" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Edit stages" })).toHaveCount(0);
    await page.getByRole("checkbox", { name: "Stage 1", exact: true }).click();
    await expect(stageRow(page, "Stage 1")).toHaveAttribute("data-done", "true");
    await receiptsSettled(page);
    await expect(page.locator('[data-slot="task-stage"]')).toHaveCount(4);
    await expect(page.locator('[data-slot="reorder-handle"]')).toHaveCount(0);
    await expect(page.locator('[data-slot="task-stage-menu"]')).toHaveCount(0);

    // The approving Admin (within the task's edit scope) has a 44 px handle on every row.
    await as(page, "admin", info);
    await page.goto(`/tasks/${taskId}`);
    await hydrated(page);
    await live(page);
    // They read who ticked what, and why the list isn't theirs to tick.
    await expect(stageRow(page, "Stage 1")).toContainText(
      `Ticked by ${person("helper", info).name}, `,
    );
    await expect(stageRow(page, "Stage 2")).not.toContainText("Ticked by");
    await expect(page.locator('[data-slot="task-stages-locked"]')).toHaveText(
      "The people on the task tick its stages.",
    );
    // v5.0 layout: the editors' controls sit behind "Edit stages" (a view control).
    await page.getByRole("button", { name: "Edit stages" }).click();
    await expect(page.locator('[data-slot="reorder-handle"]')).toHaveCount(4);
    const handle = stageRow(page, "Stage 4").locator('[data-slot="reorder-handle"]');
    const box = await handle.boundingBox();
    expect(box, "the handle has a box").not.toBeNull();
    expect(Math.round(box!.width)).toBe(44);
    expect(Math.round(box!.height)).toBe(44);

    // "Audio is for later": Stage 4 dragged up above Stage 2. No layout jump: the list keeps its
    // height through the drag, the new order and the saved one.
    const list = page.getByRole("list", { name: "Stages" });
    const before = await list.boundingBox();
    expect(before, "the list has a box").not.toBeNull();
    await dragStage(page, stageRow(page, "Stage 4"), stageRow(page, "Stage 2"), 0.2);
    await expect.poll(() => stageOrder(page)).toEqual(["Stage 1", "Stage 4", "Stage 2", "Stage 3"]);
    await receiptsSettled(page);
    const after = await list.boundingBox();
    expect(after, "the list has a box").not.toBeNull();
    expect(Math.round(after!.height)).toBe(Math.round(before!.height));
    await expect(stageRow(page, "Stage 1")).toHaveAttribute("data-done", "true");

    // Saved: in the database (the tick untouched) and after a reload.
    const saved = await serviceSelect<{ name: string; done_at: string | null }>(
      `task_stages?task_id=eq.${taskId}&select=name,done_at&order=position`,
    );
    expect(saved.map((stage) => stage.name)).toEqual(["Stage 1", "Stage 4", "Stage 2", "Stage 3"]);
    expect(saved.map((stage) => stage.done_at !== null)).toEqual([true, false, false, false]);
    await page.reload();
    await hydrated(page);
    await live(page);
    await expect.poll(() => stageOrder(page)).toEqual(["Stage 1", "Stage 4", "Stage 2", "Stage 3"]);
    await expect(stageRow(page, "Stage 1")).toHaveAttribute("data-done", "true");

    // Move down from the row's ⋯ menu: the keyboard and screen-reader way (a reload closes
    // "Edit stages": a view control, never kept in the address).
    await page.getByRole("button", { name: "Edit stages" }).click();
    await stageRow(page, "Stage 4").getByRole("button", { name: "Move Stage 4" }).click();
    await page.getByRole("menuitem", { name: "Move down" }).click();
    await expect.poll(() => stageOrder(page)).toEqual(["Stage 1", "Stage 2", "Stage 4", "Stage 3"]);
    await receiptsSettled(page);

    // The history: each move, by the Admin reading it ("You", v1.8 pull-in item 5), newest first.
    await openHistory(page);
    await expect(historyRows(page).first()).toContainText(
      `You moved the stage “Stage 4” to position 3 of 4`,
    );
    await expect(historyRows(page).nth(1)).toContainText(
      `You moved the stage “Stage 4” to position 2 of 4`,
    );
  });

  test("Crew never reorder: the database refuses an assignee, the primary owner and a Crew member not on the task; the Owner keeps the handle while the task is with its reviewers", async ({
    page,
  }, info) => {
    test.skip(info.project.name === "mobile-lg", "the flows run at 375px and desktop");
    const prefix = `Reorder locked ${info.project.name} `;
    await removeTasksTitled(prefix);
    const staff = person("staff", info);
    const helper = person("helper", info);
    const [staffId, helperId] = await Promise.all([
      memberIdOf(staff.email),
      memberIdOf(helper.email),
    ]);
    const handedIn = await ownerCreates({
      title: `${prefix}handed in`,
      assignees: [staffId, helperId],
      primary: staffId,
      day: 43,
      stages: ["Stage 1", "Stage 2"],
    });
    const notTheirs = await ownerCreates({
      title: `${prefix}not theirs`,
      assignees: [staffId],
      primary: staffId,
      day: 43,
      stages: ["Stage 1", "Stage 2"],
    });
    await rpcAs(staff.email, PASSWORD, "task_submit_done", { task_id: handedIn });
    await fixtureNotificationsRead(handedIn);

    const stagesOf = (taskId: string) =>
      serviceSelect<{ id: string }>(`task_stages?task_id=eq.${taskId}&select=id&order=position`);
    const [first] = await stagesOf(notTheirs);
    const refusedAssignee = await rpcRefusedAs(helper.email, PASSWORD, "task_stage_move", {
      task_id: handedIn,
      stage_id: (await stagesOf(handedIn))[1]!.id,
    });
    expect(refusedAssignee.message).toBe("FORBIDDEN");
    const refusedPrimary = await rpcRefusedAs(staff.email, PASSWORD, "task_stage_move", {
      task_id: notTheirs,
      stage_id: first!.id,
      after_stage_id: (await stagesOf(notTheirs))[1]!.id,
    });
    expect(refusedPrimary.message).toBe("FORBIDDEN");
    const refusedStranger = await rpcRefusedAs(helper.email, PASSWORD, "task_stage_move", {
      task_id: notTheirs,
      stage_id: first!.id,
    });
    expect(refusedStranger.message).toBe("NOT_FOUND");
    for (const taskId of [handedIn, notTheirs]) {
      const unchanged = await serviceSelect<{ name: string }>(
        `task_stages?task_id=eq.${taskId}&select=name&order=position`,
      );
      expect(unchanged.map((stage) => stage.name)).toEqual(["Stage 1", "Stage 2"]);
    }

    // The primary owner (Crew) sees the checklist with no handle and no ⋯ menu, before and after
    // handing in.
    await as(page, "staff", info);
    for (const taskId of [notTheirs, handedIn]) {
      await page.goto(`/tasks/${taskId}`);
      await hydrated(page);
      await live(page);
      await expect(page.locator('[data-slot="task-stage"]')).toHaveCount(2);
      await expect(page.locator('[data-slot="reorder-handle"]')).toHaveCount(0);
      await expect(page.locator('[data-slot="task-stage-menu"]')).toHaveCount(0);
    }

    // The Owner (the creator here) still has the handle and the menu while it is with the reviewers.
    await page.context().clearCookies();
    await signIn(page, USERS.owner.email, USERS.owner.password);
    await page.goto(`/tasks/${handedIn}`);
    await hydrated(page);
    await live(page);
    // The Owner's checklist is one row, "0 of 2 done"; the list and "Edit stages" are inside it.
    const fold = page.locator('[data-slot="task-stages"]');
    await expect(fold.locator("summary")).toHaveText(/Stages\s*0 of 2 done/);
    await expect(page.getByRole("button", { name: "Edit stages" })).toBeHidden();
    await fold.locator("summary").click();
    await expect.poll(() => stageOrder(page)).toEqual(["Stage 1", "Stage 2"]);
    await expect(fold.locator('[data-slot="task-stages-locked"]')).toHaveText(
      "Locked while it's with the reviewers. Chat stays open.",
    );
    await page.getByRole("button", { name: "Edit stages" }).click();
    await expect(page.locator('[data-slot="reorder-handle"]')).toHaveCount(2);
    await expect(page.locator('[data-slot="task-stage-menu"]')).toHaveCount(2);
  });

  test("installed on a phone: back closes a stage's ⋯ menu for the Admin who made the task, and the task stays", async ({
    page,
  }, info) => {
    test.skip(!phone(page), "the installed back gesture is a phone's");
    const prefix = `Reorder back ${info.project.name} `;
    await removeTasksTitled(prefix);
    const staffId = await memberIdOf(person("staff", info).email);
    const taskId = await adminCreates(info, {
      title: `${prefix}promo`,
      assignees: [staffId],
      primary: staffId,
      day: 44,
      stages: ["Stage 1", "Stage 2"],
    });
    await fixtureNotificationsRead(taskId);
    await runInstalled(page);
    await as(page, "admin", info);
    await page.goto("/today");
    await page.locator('[data-slot="bottom-nav"] [data-nav="tasks"]').click();
    await expect(page).toHaveURL(/\/tasks$/);
    await hydrated(page);
    await page.locator(`[data-slot="task-row"][data-task="${taskId}"] a`).click();
    const url = new RegExp(`/tasks/${taskId}$`);
    await expect(page).toHaveURL(url);
    await hydrated(page);
    await live(page);
    // v5.0 layout: the editors' controls sit behind "Edit stages" (a view control).
    await page.getByRole("button", { name: "Edit stages" }).click();

    await stageRow(page, "Stage 2").getByRole("button", { name: "Move Stage 2" }).click();
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Move down" })).toBeDisabled();
    await expectBackStack(page, [{ closes: menu, url }]);
    await expect.poll(() => stageOrder(page)).toEqual(["Stage 1", "Stage 2"]);
    await expectBackStack(page, [{ url: /\/tasks$/ }, { url: /\/today$/ }]);
  });
});

/**
 * The laptop's chat. **Beside the work** (the final task page, owner 22 Dec 2026, "Option B, but …
 * reduce the width"): the right side stays where it is while the page scrolls, the reader's step on
 * top, then the chat to the screen's foot with its composer in view; 38 % of the page's content, at
 * most 420 px. **In one column** (a window narrower than 50rem of content), as it was (task chat
 * height, owner 23 Oct 2026; `docs/design/v18-task-chat-height-sample.html`): the Work | Chat bar
 * sticks under the top bar as the header scrolls away, the task named beside it, and the panel
 * fills the screen under it. ⤢ enlarges the chat over the dimmed page either way (an overlay: back,
 * Esc and ✕ close it, the page and the reader's place in the chat where they were).
 */
test.describe("the laptop's chat", () => {
  test.skip(({ isMobile }) => Boolean(isMobile), "laptop only; a phone's is below");
  test.use({ storageState: storageStateFor("owner") });

  /** The top bar's foot: where the bar sticks: 56 px, or 68 in the laptop's look (ADR-0021). */
  const topBarFoot = async (page: Page) => {
    const bar = await box(page.locator('[data-slot="top-bar"]'));
    const foot = Math.round(bar.y + bar.height);
    expect(foot).toBe((await inSoft(page)) ? 68 : 56);
    return foot;
  };
  /**
   * The title has gone: off the screen, or in the laptop's look under the strip below the bell, which hides
   * all of it.
   */
  const expectTitleGone = async (page: Page, barFoot: number) => {
    const limit = (await inSoft(page)) ? barFoot : 0;
    await expect
      .poll(async () => {
        const title = await box(page.locator('[data-slot="page-header"] h1'));
        return title.y + title.height;
      })
      .toBeLessThanOrEqual(limit);
  };
  /** The page's foot padding under the panel. */
  const FOOT = 24;
  const band = (page: Page) => page.locator('[data-slot="task-tabs-band"]');
  const chatPanel = (page: Page) => page.locator('[data-slot="task-chat-panel"]');
  const box = async (locator: Locator) =>
    (await locator.boundingBox()) as { x: number; y: number; width: number; height: number };

  /** The bands fixed at the screen's foot (notifications off, offline) cover the page's end. */
  const bands = (page: Page) =>
    page.evaluate(() => {
      const style = getComputedStyle(document.documentElement);
      return (
        (Number.parseFloat(style.getPropertyValue("--app-offline-h")) || 0) +
        (Number.parseFloat(style.getPropertyValue("--app-push-h")) || 0)
      );
    });

  async function chatTask(info: TestInfo, prefix: string, day: number): Promise<string> {
    await removeTasksTitled(prefix);
    const staff = person("staff", info);
    const staffId = await memberIdOf(staff.email);
    const taskId = await ownerCreates({
      title: `${prefix}edit`,
      assignees: [staffId],
      primary: staffId,
      day,
      // Opened, the Owner's checklist makes the page longer than the screen.
      stages: Array.from({ length: 24 }, (_, index) => `Shot ${index + 1}`),
      // High, so the header shows its priority (only High and Urgent do, v4.7.2) and the layout
      // checks measure it.
      priority: "high",
    });
    await postComments(
      staff.email,
      taskId,
      Array.from({ length: 30 }, (_, index) => ({
        body: `Cut note ${index + 1}`,
        at: istInstant(addISTDays(todayIST(), -1), `11:${String(index).padStart(2, "0")}`),
      })),
    );
    await rpcAs(USERS.owner.email, USERS.owner.password, "task_mark_read", {
      task_id: taskId,
      up_to: istInstant(todayIST(), "00:00"),
    });
    await fixtureNotificationsRead(taskId);
    return taskId;
  }

  for (const size of [
    // Soft keeps its scrollbar's 14 px free on every page, so at 1280 the page has 1266 (as it always had
    // on a laptop whose scrollbar takes room).
    { width: 1280, height: 720, side: 392, soft: 387 },
    { width: 1440, height: 900, side: 420, soft: 420 },
  ]) {
    test(`${size.width}: beside the work the chat fills to the foot and stays there while the page scrolls`, async ({
      page,
    }, info) => {
      const prefix = `Space ${size.width} ${info.project.name} `;
      const taskId = await chatTask(info, prefix, 49 + (size.width === 1440 ? 1 : 0));
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.goto(`/tasks/${taskId}`);
      await hydrated(page);
      await live(page);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);

      // The priority and the deadline share the first line with the state.
      const priority = await box(page.locator('[data-slot="task-priority"]'));
      const deadline = await box(page.locator('[data-slot="task-deadline"]'));
      expect(
        Math.abs(priority.y + priority.height / 2 - (deadline.y + deadline.height / 2)),
      ).toBeLessThan(2);
      expect(deadline.x).toBeGreaterThan(priority.x + priority.width);

      // The right side, at the width the owner chose, from the page's top to its foot.
      const right = page.locator('[data-slot="task-side"]');
      const beside = await box(right);
      expect(Math.round(beside.width)).toBe((await inSoft(page)) ? size.soft : size.side);
      const foot = async () => {
        const rect = await box(right);
        return size.height - (await bands(page)) - FOOT - (rect.y + rect.height);
      };
      await expect.poll(foot).toBeGreaterThanOrEqual(-0.5);
      expect(await foot()).toBeLessThan(1);

      // Nothing waits for the Owner: one line on where it stands, and Remind beside it, an outline.
      // (Everyone in these specs is a "Test …", so the short name keeps more than the first.)
      await expect(standing(page)).toHaveText(/^Waiting for Test\b.* to note it$/);
      const remind = right.locator('[data-slot="task-remind"] button');
      await expect(remind).toHaveText(/^Remind /);
      await expect(remind).toHaveCSS("background-color", await quietFill(remind));
      const remindBox = await box(remind);
      expect(Math.round(remindBox.x + remindBox.width)).toBe(Math.round(beside.x + beside.width));

      // The switch and ⤢ (44 px, neutral, one of it) head the chat; its composer is in view.
      const enlarge = page.locator('[data-slot="task-chat-enlarge"]:visible');
      await expect(enlarge).toHaveCount(1);
      await expect(page.locator('[data-slot="task-side-head"]')).toContainText("Details");
      const enlargeBox = await box(enlarge);
      expect(enlargeBox.width).toBeGreaterThanOrEqual(44);
      expect(enlargeBox.height).toBeGreaterThanOrEqual(44);
      await expect(enlarge).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      const card = await box(page.locator('[data-slot="task-conversation"]'));
      expect(Math.round(card.x + card.width - (enlargeBox.x + enlargeBox.width))).toBe(7);
      const composer = panel(page, "chat").getByRole("textbox", { name: "Message" });
      await expect(composer).toBeInViewport();
      await expect(panel(page, "chat").getByText("Cut note 30")).toBeInViewport();
      const line = page.locator('[data-slot="task-tabs-context"]');
      await expect(line).toBeHidden();
      const work = await box(panel(page, "work"));

      // The page scrolled as far as it goes: the header has gone, the right side hasn't moved, and one
      // thin line over the work says which task this is and when it is due.
      await page.locator('[data-slot="task-stages"] summary').click();
      await page.mouse.move(beside.x - 40, 200);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const barFoot = await topBarFoot(page);
      await expectTitleGone(page, barFoot);
      expect(await box(right)).toEqual(beside);
      await expect(composer).toBeInViewport();
      await expect(line).toHaveText(new RegExp(`^${prefix}edit · in \\d+ days$`));
      const lineBox = await box(line);
      expect(Math.round(lineBox.y)).toBe(barFoot);
      expect(lineBox.height).toBeLessThanOrEqual(40);
      expect([lineBox.x, lineBox.width].map(Math.round)).toEqual(
        [work.x, work.width].map(Math.round),
      );
      await expect(page.locator('[data-slot="task-tabs"]')).toBeHidden();
      // Details takes the chat's place without moving anything else; ⤢ goes with the chat.
      const switchBox = await box(page.locator('[data-slot="task-side-switch"]'));
      await side(page, "details").click();
      await expect(panel(page, "details")).toBeInViewport();
      await expect(enlarge).toHaveCount(0);
      expect(await box(page.locator('[data-slot="task-side-switch"]'))).toEqual(switchBox);
      expect(await box(right)).toEqual(beside);
      await expect(page).toHaveURL(new RegExp(`/tasks/${taskId}\\?tab=details$`));
      await side(page, "chat").click();
      await expect(enlarge).toHaveCount(1);

      // Back at the top the header says it, and the line is gone.
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect(line).toBeHidden();
      expect(await box(panel(page, "work"))).toMatchObject({ x: work.x, y: work.y });
    });
  }

  test("a window with no room for both keeps one column: the bar sticks with the task's name, and the chat fills the screen under it", async ({
    page,
  }, info) => {
    const size = { width: 1024, height: 768 };
    const prefix = `One column ${info.project.name} `;
    const taskId = await chatTask(info, prefix, 48);
    await page.setViewportSize(size);
    // A full load in the middle of the walk puts the page back at its top, in the view's opening
    // state, and every measure after it reads that state (CI run 40050701307 shard 2). Counted, so
    // a recurrence says so instead of a height.
    let fullLoads = 0;
    page.on("load", () => {
      fullLoads += 1;
    });
    await page.goto(`/tasks/${taskId}`);
    await hydrated(page);
    await live(page);

    // It opens at the top, on Work; Details is under the work, and there is no switch for it.
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await expect(tab(page, "work")).toHaveAttribute("aria-current", "true");
    await expect(page.locator('[data-slot="task-tab"]:visible')).toHaveText(["Work", "Chat"]);
    await expect(page.locator('[data-slot="task-side-head"]')).toBeHidden();
    await expect(panel(page, "details")).toBeVisible();
    await expect(band(page)).toHaveAttribute("data-stuck", "false");
    await expect(page.locator('[data-slot="task-tabs-context"]')).toBeHidden();
    // Where it stands and Remind share a box over the work.
    const nextBox = await box(page.locator('[data-slot="task-now"]'));
    const remindBox = await box(page.locator('[data-slot="task-now"] [data-slot="task-remind"]'));
    expect(remindBox.y).toBeGreaterThanOrEqual(nextBox.y);
    expect(remindBox.y + remindBox.height).toBeLessThanOrEqual(nextBox.y + nextBox.height);
    expect(nextBox.y + nextBox.height).toBeLessThanOrEqual((await box(panel(page, "work"))).y);
    // On Work the bar holds only the views: no ⤢ (it is the chat head's, issue #89).
    const enlarge = page.locator('[data-slot="task-chat-enlarge"]:visible');
    await expect(enlarge).toHaveCount(0);

    // Chat: the tabs do not move; the panel runs to the screen's foot, the composer in view.
    const tabsOnWork = await box(page.locator('[data-slot="task-tabs"]'));
    await tab(page, "chat").click();
    await expect(panel(page, "chat")).toBeVisible();
    await receiptsSettled(page);
    expect(await box(page.locator('[data-slot="task-tabs"]'))).toEqual(tabsOnWork);
    // ⤢ sits in the chat panel's own head, at its right end beside the people.
    const head = chatPanel(page).locator('[data-slot="task-chat-head"]');
    await expect(head.locator('[data-slot="task-chat-enlarge"]')).toBeVisible();
    await expect(enlarge).toHaveCount(1);
    const enlargeBox = await box(enlarge);
    const headBox = await box(head);
    expect(Math.round(headBox.x + headBox.width - (enlargeBox.x + enlargeBox.width))).toBe(6);
    const bandBox = await box(band(page));
    // Whole pixels, rounded down (`chatSpace`): the foot is within a pixel of the page's own.
    const foot = async () => {
      const rect = await box(chatPanel(page));
      return size.height - (await bands(page)) - FOOT - (rect.y + rect.height);
    };
    // Never shorter than 320px: a short screen with a band at its foot scrolls the page instead
    // (the bar then sticks and the panel reaches the foot, below).
    const atMin = async () => Math.round((await box(chatPanel(page))).height) === 320;
    await expect.poll(async () => (await atMin()) || (await foot()) >= 0).toBe(true);
    if (!(await atMin())) {
      expect(await foot()).toBeLessThan(1);
      await expect(panel(page, "chat").getByRole("textbox", { name: "Message" })).toBeInViewport();
    }
    const composer = panel(page, "chat").getByRole("textbox", { name: "Message" });
    // Measured at the page's top, where it opens.
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    const opening = await box(chatPanel(page));

    // Scrolled until the panel's own place: the header has gone, the bar is stuck under the top bar
    // with the task named beside it, and the panel fills the screen under it.
    const barFoot = await topBarFoot(page);
    const reach = Math.ceil(opening.y - (barFoot + bandBox.height + 16));
    await page.mouse.move(size.width - 40, 200);
    await page.evaluate((top) => window.scrollTo(0, top), reach);
    await expect(band(page)).toHaveAttribute("data-stuck", "true");
    await expect.poll(async () => Math.round((await box(band(page))).y)).toBe(barFoot);
    const context = page.locator('[data-slot="task-tabs-context"]');
    await expect(context).toBeVisible();
    await expect(context).toContainText(`${prefix}edit · in `);
    expect(await box(page.locator('[data-slot="task-tabs"]'))).toMatchObject({ x: tabsOnWork.x });
    await expect(page.locator('[data-slot="task-chat-head-noted"]')).toHaveText(" · Not noted");
    await expect.poll(foot).toBeGreaterThanOrEqual(0);
    expect(await foot()).toBeLessThan(1);
    expect(fullLoads, "the page loaded once: no full load during the walk").toBe(1);
    expect((await box(chatPanel(page))).height).toBeGreaterThan(opening.height);
    await expect(composer).toBeInViewport();
    await expectTitleGone(page, barFoot);

    // Back at the top, the header is there again and the bar is not stuck.
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(band(page)).toHaveAttribute("data-stuck", "false");
    await expect(context).toBeHidden();
    await expect
      .poll(async () => Math.round((await box(chatPanel(page))).height))
      .toBe(Math.round(opening.height));

    // On Work the bar sticks too, and nothing switches by itself; ⤢ goes with the chat.
    await tab(page, "work").click();
    await expect(enlarge).toHaveCount(0);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(tab(page, "work")).toHaveAttribute("aria-current", "true");
    await expect(page).toHaveURL(new RegExp(`/tasks/${taskId}$`));
  });

  test("installed, ⤢ enlarges the chat over the dimmed page: back, Esc and ✕ close it where the page and the reader were; Details and Chat add no history", async ({
    page,
  }, info) => {
    const prefix = `Enlarge ${info.project.name} `;
    const taskId = await chatTask(info, prefix, 51);
    await runInstalled(page);
    // Drilled into from All tasks, found through its search: the Owner's Tasks tab shows only the
    // 15 soonest open tasks, and a run's other tasks fall due before this one (working day 51), so
    // on a shared database it was not on that first screen (the click timed out).
    await page.goto("/tasks/all");
    await hydrated(page);
    await page.getByRole("searchbox", { name: "Search tasks" }).fill(`${prefix}edit`);
    await page.locator(`a[href="/tasks/${taskId}"]`).filter({ visible: true }).first().click();
    const url = new RegExp(`/tasks/${taskId}$`);
    await expect(page).toHaveURL(url);
    await hydrated(page);
    await live(page);
    // Details and Chat are a view control: switching adds nothing to history, and coming back
    // finds the chat where it was left.
    const thread = panel(page, "chat").locator('[data-slot="task-chat-thread"]');
    const readTo = async (feed: Locator, note: number) => {
      await feed.evaluate((node, text) => {
        const bubble = [...node.querySelectorAll('[data-slot="task-comment"]')].find((one) =>
          one.textContent?.endsWith(text),
        ) as HTMLElement;
        node.scrollTop += bubble.getBoundingClientRect().top - node.getBoundingClientRect().top;
      }, `Cut note ${note}`);
    };
    /** The first message in view: where the reader is. */
    const reading = (feed: Locator) =>
      feed.evaluate((node) => {
        const top = node.getBoundingClientRect().top;
        const first = [...node.querySelectorAll('[data-slot="task-comment"]')].find(
          (one) => one.getBoundingClientRect().bottom > top + 4,
        );
        return first?.textContent?.match(/Cut note \d+/)?.[0] ?? null;
      });
    await readTo(thread, 8);
    expect(await reading(thread)).toBe("Cut note 8");
    await side(page, "details").click();
    await expect(panel(page, "chat")).toBeHidden();
    await side(page, "chat").click();
    await expect(panel(page, "chat")).toBeVisible();
    expect(await reading(thread)).toBe("Cut note 8");
    await receiptsSettled(page);
    // Longer than the screen, so there is a place on the page to keep. The list brings itself into view
    // as it opens, a moment after the tap: only then does the test scroll.
    const stages = page.locator('details[data-slot="task-stages"]');
    const opened = stages.evaluate(
      (node) =>
        new Promise((resolve) =>
          node.addEventListener("toggle", () => requestAnimationFrame(resolve), { once: true }),
        ),
    );
    await stages.locator("summary").click();
    await opened;

    const enlarged = page.locator('[data-slot="task-chat-enlarged"]');
    const enlarge = page.locator('[data-slot="task-chat-enlarge"]:visible');
    const scrollTo = async (top: number) => {
      await page.evaluate((y) => window.scrollTo(0, y), top);
      await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBe(top);
    };
    const scrollIs = (top: number) =>
      expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBe(top);
    // A close has settled once focus is back on ⤢ and the page's place restore (two frames after
    // the layer unmounts, while no person can scroll yet) has run: only then does the test scroll
    // again. PR #230's run 50455850081 scrolled sooner, so the first close's restore moved the
    // page under the second ⤢.
    const closeSettled = async () => {
      await expect(enlarge).toBeFocused();
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() =>
              requestAnimationFrame(() => requestAnimationFrame(resolve)),
            ),
          ),
      );
    };

    // ⤢: a large panel over the dimmed page, with the chat, its composer and ✕.
    await scrollTo(60);
    await enlarge.click();
    await expect(enlarged).toBeVisible();
    await animationsSettled(page);
    const viewport = page.viewportSize() as { width: number; height: number };
    const bigBox = await box(enlarged);
    expect(bigBox.height).toBeGreaterThan(viewport.height - 64);
    expect(bigBox.width).toBeGreaterThan(viewport.width * 0.7);
    await expect(enlarged.getByRole("heading")).toHaveText(
      // Whole, because the test people share a first name and its next letter (`nameShortener`).
      `${prefix}edit · chat with ${person("staff", info).name}`,
    );
    // The large chat opens where the reader was, never back at the latest.
    const bigThread = enlarged.locator('[data-slot="task-chat-thread"]');
    expect(await reading(bigThread)).toBe("Cut note 8");
    await expect(enlarged.getByRole("textbox", { name: "Message" })).toBeInViewport();
    await expect(page.locator('[data-slot="sheet-overlay"]')).toBeVisible();
    await expect(page).toHaveURL(url);

    // Back closes it, and the page is where it was.
    await expectBackStack(page, [{ closes: enlarged, url }]);
    await closeSettled();
    await scrollIs(60);
    await expect(panel(page, "chat").getByRole("textbox", { name: "Message" })).toBeVisible();
    expect(await reading(thread)).toBe("Cut note 8");

    // Esc closes it, as back would.
    await scrollTo(40);
    await enlarge.click();
    await expect(enlarged).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(enlarged).toBeHidden();
    // Focus returns to ⤢ at the chat's head.
    await closeSettled();
    await scrollIs(40);

    // ✕ closes it.
    await enlarge.click();
    await expect(enlarged).toBeVisible();
    await enlarged.locator('[data-slot="task-chat-enlarged-close"]').click();
    await expect(enlarged).toBeHidden();
    await closeSettled();
    await scrollIs(40);

    // A draft typed in the large chat is still there in the panel.
    await enlarge.click();
    await enlarged.getByRole("textbox", { name: "Message" }).fill("Draft from the big chat");
    await page.keyboard.press("Escape");
    await expect(enlarged).toBeHidden();
    await expect(panel(page, "chat").getByRole("textbox", { name: "Message" })).toHaveValue(
      "Draft from the big chat",
    );

    // No layer left behind and no view in history: one back leaves the task.
    await expectBackStack(page, [{ url: /\/tasks\/all$/ }]);
  });
});

/**
 * A phone's task page (task chat height, owner 23 Oct: "the phone task page and chat stay exactly
 * as they are today"; the final task page, 22 Dec: "phone layout unchanged, only calmer content"):
 * the first lines one under the other (the state chip and priority, the deadline, then where the
 * task stands, a plain line), Remind on its own row under it, the views' bar sticky under the
 * title bar as before, no ⤢ and no task name beside the tabs, and Chat the full-height view.
 */
test.describe("a phone's task page", () => {
  test.skip(({ isMobile }) => !isMobile, "the phone widths, 375 and 430");
  test.use({ storageState: storageStateFor("owner") });

  test("the first lines, Remind's row, the sticky views' bar and the full-height Chat", async ({
    page,
  }, info) => {
    const prefix = `Phone same ${info.project.name} `;
    await removeTasksTitled(prefix);
    const staff = person("staff", info);
    const staffId = await memberIdOf(staff.email);
    const taskId = await ownerCreates({
      title: `${prefix}reel`,
      assignees: [staffId],
      primary: staffId,
      day: 52,
      stages: Array.from({ length: 20 }, (_, index) => `Stage ${index + 1}`),
    });
    await insertAs(staff.email, PASSWORD, "task_comments", {
      task_id: taskId,
      body: "Uploading the first cut.",
    });
    await fixtureNotificationsRead(taskId);
    await page.goto(`/tasks/${taskId}`);
    await hydrated(page);
    await live(page);
    const viewport = page.viewportSize() as { width: number; height: number };
    const box = async (selector: string) =>
      (await page.locator(selector).first().boundingBox()) as {
        x: number;
        y: number;
        width: number;
        height: number;
      };

    // One under the other: the state chip and priority, the deadline (14px), where the task stands
    // (a plain line, no box), then Remind on its own row, a 44px outline.
    await expect(page.locator('[data-slot="task-meta"]')).toHaveCSS("display", "contents");
    await expect(page.locator('[data-slot="task-next-box"]')).toHaveCSS("display", "contents");
    await expect(page.locator('[data-slot="task-glance"] [data-status]')).toBeVisible();
    const glance = await box('[data-slot="task-glance"]');
    const deadline = await box('[data-slot="task-deadline"]');
    const stands = await box('[data-slot="task-next-box"] [data-slot="task-standing"]');
    const remind = await box('[data-slot="task-remind"] button');
    expect(Math.round(deadline.y - (glance.y + glance.height))).toBe(8);
    expect(Math.round(stands.y - (deadline.y + deadline.height))).toBe(8);
    expect(Math.round(remind.y - (stands.y + stands.height))).toBe(8);
    expect(Math.round(remind.x)).toBe(Math.round(stands.x));
    expect(remind.height).toBeGreaterThanOrEqual(44);
    await expect(page.locator('[data-slot="task-deadline"]')).toHaveCSS("font-size", "14px");
    await expect(standing(page)).toHaveText(/^Waiting for Test\b.* to note it$/);
    await expect(standing(page)).toHaveCSS("border-top-width", "0px");

    // No ⤢, no task name beside the tabs, and the bar is the phone's: sticky under the title bar,
    // full width, as before.
    await expect(page.locator('[data-slot="task-chat-enlarge"]:visible')).toHaveCount(0);
    await expect(page.locator('[data-slot="task-side-head"]')).toBeHidden();
    await expect(page.locator('[data-slot="task-tabs-context"]')).toBeHidden();
    const bandLocator = page.locator('[data-slot="task-tabs-band"]');
    await expect(bandLocator).toHaveCSS("position", "sticky");
    await expect(bandLocator).toHaveCSS("display", "block");
    await expect(bandLocator).toHaveAttribute("data-stuck", "false");
    expect(Math.round((await box('[data-slot="task-tabs-band"]')).width)).toBe(viewport.width);
    await expect(page.locator('[data-slot="task-tab"]:visible')).toHaveText([
      "Work",
      /^Chat/,
      "Details",
    ]);
    // The Owner's row of stages, opened, makes the page longer than the screen.
    await page.locator('[data-slot="task-stages"] summary').click();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect
      .poll(async () => {
        const header = await box('[data-slot="page-header"]');
        const band = await box('[data-slot="task-tabs-band"]');
        return Math.round(band.y - (header.y + header.height));
      })
      .toBe(0);
    await expect(bandLocator).toHaveAttribute("data-stuck", "false");
    await page.evaluate(() => window.scrollTo(0, 0));

    // Chat is the full-height view, as before; no laptop panel and no large chat.
    await tab(page, "chat").click();
    const sheet = chatSheet(page);
    await expect(sheet).toBeVisible();
    await receiptsSettled(page);
    await animationsSettled(page);
    const sheetBox = (await sheet.boundingBox()) as { y: number; height: number };
    expect(sheetBox.y).toBeLessThanOrEqual(24);
    expect(Math.round(sheetBox.y + sheetBox.height)).toBe(viewport.height);
    await expect(sheet.getByRole("heading", { name: `${prefix}reel · Chat` })).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Back to the task" })).toBeVisible();
    await expect(page.locator('[data-slot="task-chat-panel"]')).toBeHidden();
    await expect(page.locator('[data-slot="task-chat-enlarged"]')).toHaveCount(0);
    await page.goBack();
    await expect(sheet).toBeHidden();
  });
});
