import { expect, type Locator, type Page, test, type TestInfo } from "@playwright/test";

import { addISTDays, formatIST, istDayStart, istInstant, todayIST } from "../../src/core/time";
import { expectAmountsWhole, expectOneRightEdge, expectSettled, hydrated } from "../helpers";
import { asMember } from "./as-member";
import { justLooking } from "./role";

/**
 * The steps of the Owner's walk of v4.10.2 that save something (docs/handoff/fix-taps-text-walk.md:
 * 2, 3, 4, 6 and 7), done for real on the preview before the Owner does them, and the look at
 * Revenue (8). Everything it uses is
 * its own, named "Walk <commit>", so the Owner's "WALK v4102" items stay as they are. Run it as
 * `staff` (asks for two days of leave), `owner` (steps 2, 3, 4, 7 and 8, and the tasks step 6 needs),
 * `staff` (step 6), and `owner` once more, which cancels what is left. A step already done is skipped.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const MARK = `Walk ${(process.env.GITHUB_SHA ?? "local").slice(0, 8)}`;
const like = `like.${encodeURIComponent(`${MARK}*`)}`;
/** A task after Mark done: with its approving Admin, or straight with the Owner when it has none. */
const HANDED_IN = /^(submitted|admin_approved)$/;
/** Google Drive, asked by the app for real, answers within this. */
const DRIVE_MS = 60_000;

const onPhone = (info: TestInfo) => info.project.name.startsWith("phone");
const card = (page: Page) => page.locator('[data-slot="handin-card"]');

async function press(target: Locator, info: TestInfo): Promise<void> {
  if (onPhone(info)) await target.tap();
  else await target.click();
}

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await hydrated(page);
  await expectSettled(page);
}

/** What a phone tells a page when the app is put away, or opened again. */
async function show(page: Page, state: "hidden" | "visible"): Promise<void> {
  await page.evaluate((value) => {
    Object.defineProperty(document, "visibilityState", { value, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  }, state);
}

type Request = { id: string; member_id: string; start_date: string; state: string };

/** The next day of leave this walk asked for that still waits, and its row on Approvals. */
async function waitingRequest(page: Page) {
  await open(page, "/approvals");
  const api = await asMember(page);
  const [request] = await api<Request[]>(
    `leave_requests?reason=${like}&state=eq.submitted&select=id,member_id,start_date,state&order=start_date&limit=1`,
  );
  test.skip(!request, "already decided, or not asked for yet: run this as staff first");
  const day = formatIST(istDayStart(request!.start_date), "d MMM yyyy");
  const row = page
    .locator('[data-slot="approval-group"][data-group="leave"] [data-slot="approval-row"]')
    .filter({ hasText: day });
  await expect(row).toHaveCount(1);
  const state = async () =>
    (await api<Request[]>(`leave_requests?id=eq.${request!.id}&select=state`))[0]?.state;
  return { row, state };
}

test.describe("as the Crew member", () => {
  test.skip(ROLE !== "staff", "the Crew member's own steps");

  test("two days of leave are asked for", async ({ page }, info) => {
    test.skip(onPhone(info), "asked for once");
    await page.goto("/leave");
    await hydrated(page);
    await justLooking(page);
    const api = await asMember(page);
    const asked = async () =>
      (await api<Request[]>(`leave_requests?reason=${like}&select=id`)).length;
    let refused = "";
    for (let day = 80; day < 130 && (await asked()) < 2; day += 1) {
      const date = addISTDays(todayIST(), day);
      await api("rpc/leave_submit", {
        type: "leave",
        start_date: date,
        end_date: date,
        reason: `${MARK} · the builder's own walk`,
      }).catch((error: Error) => (refused = error.message));
    }
    expect(await asked(), `two requests. ${refused}`).toBeGreaterThanOrEqual(2);
  });

  test("6. a photo added, left out, put back, and handed in with Mark done", async ({
    page,
  }, info) => {
    test.setTimeout(5 * DRIVE_MS);
    await page.goto("/tasks");
    await hydrated(page);
    await justLooking(page);
    const api = await asMember(page);
    const title = `${MARK} · Photo, ${info.project.name}`;
    const [task] = await api<{ id: string; state: string }[]>(
      `tasks?title=eq.${encodeURIComponent(title)}&state=in.(todo,in_progress)&select=id,state`,
    );
    test.skip(!task, "handed in already, or not made yet: run this as owner first");
    if (task!.state === "todo") {
      await api("rpc/task_acknowledge", { task_id: task!.id }).catch(() => null);
      await api("rpc/task_start", { task_id: task!.id });
    }
    await open(page, `/tasks/${task!.id}`);
    await expect(
      card(page).locator('[data-slot="handin-add"]'),
      "staging's Drive is connected, so files can be added",
    ).toBeVisible();
    const photo = await page.screenshot({ type: "jpeg", quality: 60 });
    await card(page)
      .locator('[data-slot="handin-file-input"]')
      .setInputFiles({ name: "walk.jpg", mimeType: "image/jpeg", buffer: photo });
    const file = card(page).locator('[data-slot="handin-file"]:visible', { hasText: "walk.jpg" });
    await expect(file).toContainText("In Drive", { timeout: DRIVE_MS });

    await press(file.getByRole("button", { name: /^Leave out/ }), info);
    const confirm = page.getByRole("alertdialog", { name: /^Leave out/ });
    await press(confirm.getByRole("button", { name: "Move to trash" }), info);
    const leftOut = card(page).locator('[data-slot="handin-show-all"]');
    await expect(leftOut).toHaveText("1 left out", { timeout: DRIVE_MS });
    await press(leftOut, info);
    await press(file.getByRole("button", { name: /^Put back/ }), info);
    await expect(file).toContainText("In Drive", { timeout: DRIVE_MS });
    await expect(leftOut).toHaveCount(0);

    await press(page.getByRole("button", { name: "Mark done" }).first(), info);
    const done = page.getByRole("dialog", { name: "Mark done" });
    await expect(done.locator('[data-slot="handin-done-line"]')).toContainText(
      "Hand-in v1 · 1 file",
    );
    await press(done.getByRole("button", { name: "Mark done", exact: true }), info);
    await expect
      .poll(
        async () =>
          (await api<{ state: string }[]>(`tasks?id=eq.${task!.id}&select=state`))[0]?.state,
      )
      .toMatch(HANDED_IN);
  });
});

test.describe("as the Owner", () => {
  test.skip(ROLE !== "owner", "the Owner's own steps");

  test("2. Approve one and put the app away at once: opened again, it is approved", async ({
    page,
  }, info) => {
    test.skip(!onPhone(info), "a phone's step");
    const { row, state } = await waitingRequest(page);
    await press(row.getByRole("button", { name: "Approve", exact: true }), info);
    await show(page, "hidden");
    await expect.poll(state).toBe("approved");
    await show(page, "visible");
    await open(page, "/approvals");
    await expect(row).toHaveCount(0);
  });

  test("3. Mark done on a deliverable, Undo: open again; Mark done once more: done", async ({
    page,
  }, info) => {
    await page.goto("/today");
    await hydrated(page);
    const api = await asMember(page);
    type Item = { id: string; state: string; name: string };
    const projects = () =>
      api<{ id: string; client_id: string }[]>(`projects?name=${like}&select=id,client_id`);
    if ((await projects()).length === 0) {
      const [client] = await api<{ id: string }[]>(
        "clients?state=eq.active&select=id&order=created_at&limit=1",
      );
      await api("rpc/project_create", {
        client_id: client!.id,
        name: `${MARK} · Reels`,
        recurrence: "monthly",
        stages: [],
        // One stays open, so the project isn't finished by the walk.
        items: ["laptop", "phone-375", "kept open"].map((size) => `${MARK} · Reel, ${size}`),
      });
    }
    const [project] = await projects();
    const name = `${MARK} · Reel, ${info.project.name}`;
    const item = async () =>
      (
        await api<Item[]>(`project_items?project_id=eq.${project!.id}&select=id,state,name:title`)
      ).find((one) => one.name === name);
    const before = await item();
    test.skip(before?.state === "approved", "done already");
    await open(page, `/clients/${project!.client_id}/projects/${project!.id}`);
    const row = page.locator('[data-slot="item-row"]').filter({ hasText: name });
    const markDone = row.getByRole("button", { name: "Mark done" });

    await press(markDone, info);
    await press(page.getByRole("button", { name: "Undo" }), info);
    await expect(page.getByText("Already sent")).toHaveCount(0);
    // Past the six seconds of the Undo: nothing was sent.
    await page.waitForTimeout(6_500);
    expect((await item())?.state).toBe(before?.state);
    await expect(markDone).toBeVisible();

    await press(markDone, info);
    await expect.poll(async () => (await item())?.state, { timeout: 15_000 }).toBe("approved");
    await page.reload();
    await hydrated(page);
    await expectSettled(page);
    await press(page.getByRole("button", { name: /^Done and closed/ }), info);
    await expect(row).toBeVisible();
    await expect(markDone).toHaveCount(0);
  });

  test("4. a chat message sent, and the next one typed straight away: the new words stay", async ({
    page,
  }, info) => {
    await page.goto("/today");
    await hydrated(page);
    const api = await asMember(page);
    const [crew] = await api<{ member_id: string }[]>(
      `leave_requests?reason=${like}&select=member_id&limit=1`,
    );
    test.skip(!crew, "run this as staff first");
    const [type] = await api<{ id: string }[]>(
      "task_types?has_handin=eq.true&kind=neq.event&archived_at=is.null&select=id&order=position&limit=1",
    );
    const title = `${MARK} · Photo, ${info.project.name}`;
    const tasks = () =>
      api<{ id: string; state: string }[]>(
        `tasks?title=eq.${encodeURIComponent(title)}&select=id,state`,
      );
    if ((await tasks()).length === 0) {
      await api("rpc/task_create", {
        title,
        description: null,
        task_type_id: type!.id,
        client_id: null,
        priority: "medium",
        due_at: istInstant(addISTDays(todayIST(), 3), "18:00"),
        assignee_ids: [crew!.member_id],
        primary_owner_id: crew!.member_id,
        approving_admin_id: null,
      });
    }
    const [task] = await tasks();
    test.skip(task!.state !== "todo", "handed in already");
    await open(page, `/tasks/${task!.id}`);
    await press(
      page.locator('[data-slot="task-tabs"]').getByRole("button", { name: /^Chat/ }),
      info,
    );
    const field = page.getByRole("textbox", { name: "Message" }).filter({ visible: true });
    const send = page.getByRole("button", { name: "Send" }).filter({ visible: true });
    const said = page.locator('[data-slot="task-comment"]:visible');
    const before = await said.count();
    await field.fill("The first message");
    await press(send, info);
    await field.pressSequentially("and the next one");
    await expect(said).toHaveCount(before + 1, { timeout: 15_000 });
    await expect(page.locator('[data-slot="task-comment-sending"]')).toHaveCount(0);
    await expect(said.last()).toContainText("The first message");
    await expect(field).toHaveValue("and the next one");
  });

  test("7. Approve the other one, then F5 at once: gone from the list, and approved", async ({
    page,
  }, info) => {
    test.skip(onPhone(info), "a laptop's step");
    const { row, state } = await waitingRequest(page);
    await press(row.getByRole("button", { name: "Approve", exact: true }), info);
    await page.reload();
    await expect(row).toHaveCount(0, { timeout: 10_000 });
    expect(await state()).toBe("approved");
  });

  test("8. Revenue: every amount is whole, and a list's amounts end in one line", async ({
    page,
  }, info) => {
    test.skip(onPhone(info), "a laptop's step");
    await open(page, "/reports/revenue");
    await expectAmountsWhole(page.locator("#main"));
    await expectOneRightEdge(page.locator('[data-slot="revenue-category-figure"]'));
    const clients = page.locator('[data-slot="revenue-client-figure"]');
    if ((await clients.count()) > 1) await expectOneRightEdge(clients);
  });

  test("afterwards: what this walk made is cancelled", async ({ page }, info) => {
    test.skip(!onPhone(info), "once, at the end");
    await page.goto("/today");
    await hydrated(page);
    const api = await asMember(page);
    const reason = "The builder's walk is over";
    const tasks = await api<{ id: string; state: string }[]>(
      `tasks?title=${like}&state=not.in.(completed,cancelled)&select=id,state`,
    );
    test.skip(
      tasks.length === 0 || tasks.some((task) => !HANDED_IN.test(task.state)),
      "not over yet, or put away already",
    );
    for (const { id } of tasks) await api("rpc/task_cancel", { task_id: id, reason });
    for (const { id } of await api<{ id: string }[]>(
      `projects?name=${like}&state=in.(open,in_progress)&select=id`,
    ))
      await api("rpc/project_cancel", { project_id: id, reason });
    for (const { id } of await api<Request[]>(
      `leave_requests?reason=${like}&state=eq.approved&select=id`,
    ))
      await api("rpc/leave_owner_cancel", { request_id: id, reason });
    const left = await api<{ id: string }[]>(
      `tasks?title=${like}&state=not.in.(completed,cancelled)&select=id`,
    );
    expect(left).toEqual([]);
  });
});
