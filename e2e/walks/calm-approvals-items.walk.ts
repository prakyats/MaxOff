import { expect, type Page, test } from "@playwright/test";

import {
  addISTDays,
  formatIST,
  istDayStart,
  istInstant,
  type ISODate,
  todayIST,
} from "../../src/core/time";
import { expectSettled, hydrated } from "../helpers";
import { type Api, asMember } from "./as-member";
import {
  CLAIM_FOR,
  CUT,
  FILES,
  LEAVE_REQUESTS,
  LEAVE_WHY,
  NOTE,
  OPEN,
  PLACE,
  TO_CHECK,
  VISIT,
  type WalkLeave,
  type WalkRow,
  type WalkTask,
  WITH_FILES,
  WORKED_ON,
} from "./calm-approvals-items";
import { justLooking } from "./role";

/**
 * What the Owner's walk of the calm Approvals needs on staging
 * (docs/handoff/calm-approvals-owner-walk-script.md), all of it named "WALK appr". Run it as `admin` (three
 * tasks for the test Crew member), as `owner` (a fourth, that asks for files), then as `staff`: that member
 * notes the two of their week, hands in the other two (one with two files, by the page's own Uploads) and
 * asks for five leaves, an expense and an overtime note. Each run makes only what is missing, through the
 * member's own session, so the app's own rules decide. `calm-approvals-clear.walk.ts` takes it all away.
 * People are found by their id and no amount is printed: CI's logs are public.
 */
const ROLE = process.env.WALK_ROLE ?? "admin";
/** Google Drive, asked by the app for real, answers within this. */
const DRIVE_MS = 60_000;
const today = todayIST();

test.beforeEach(({}, info) => {
  test.skip(info.project.name.startsWith("phone"), "made once, at the laptop width");
});

async function open(page: Page, path: string): Promise<Api> {
  await page.goto(path);
  await hydrated(page);
  await expectSettled(page);
  await justLooking(page);
  return asMember(page);
}

const first = async (api: Api, path: string) =>
  (await api<{ id: string }[]>(`${path}&select=id&limit=1`))[0]?.id ?? null;

/** The next day that is no Sunday, from `date`. */
const workday = (date: ISODate): ISODate =>
  formatIST(istDayStart(date), "EEE") === "Sun" ? addISTDays(date, 1) : date;

/** A task for the test Crew member (the first active one: the one the walks sign in as). */
async function make(api: Api, title: string, more: Record<string, unknown>): Promise<void> {
  if ((await api<WalkTask[]>(OPEN.tasks)).some((task) => task.title === title)) return;
  const crew = await first(api, "member_directory?role=eq.staff&status=eq.active&order=created_at");
  await api("rpc/task_create", {
    title,
    description: null,
    client_id: null,
    priority: "medium",
    assignee_ids: [crew],
    primary_owner_id: crew,
    approving_admin_id: null,
    ...more,
  });
}

test("the Admin's three tasks for the test Crew member", async ({ page }) => {
  test.skip(ROLE !== "admin", "made as the Admin");
  const api = await open(page, "/tasks");
  const visit = workday(addISTDays(today, 1));
  const cut = workday(addISTDays(visit, 1));
  const plain = await first(api, "task_types?kind=neq.event&archived_at=is.null&order=position");
  await make(api, VISIT, {
    task_type_id: await first(api, "task_types?kind=eq.event&archived_at=is.null&order=position"),
    client_id: await first(api, "clients?state=eq.active&order=created_at"),
    due_at: istInstant(visit, "17:00"),
    event_date: visit,
    event_start_at: istInstant(visit, "16:00"),
    event_end_at: istInstant(visit, "17:00"),
    location: PLACE,
  });
  await make(api, CUT, { task_type_id: plain, due_at: istInstant(cut, "18:00") });
  await make(api, TO_CHECK, {
    task_type_id: plain,
    due_at: istInstant(cut, "18:00"),
    approving_admin_id: await first(
      api,
      "member_directory?role=eq.admin&status=eq.active&order=created_at",
    ),
  });
  const titles = (await api<WalkTask[]>(OPEN.tasks)).map((task) => task.title);
  expect(titles).toEqual(expect.arrayContaining([VISIT, CUT, TO_CHECK]));
});

test("the Owner's task that asks for files", async ({ page }) => {
  test.skip(ROLE !== "owner", "made as the Owner");
  const api = await open(page, "/tasks");
  await make(api, WITH_FILES, {
    task_type_id: await first(
      api,
      "task_types?has_handin=eq.true&kind=neq.event&archived_at=is.null&order=position",
    ),
    due_at: istInstant(workday(addISTDays(today, 1)), "18:00"),
  });
  const titles = (await api<WalkTask[]>(OPEN.tasks)).map((task) => task.title);
  expect(titles).toContain(WITH_FILES);
});

test.describe("as the test Crew member", () => {
  test.skip(ROLE !== "staff", "the Crew member's own part");

  const taskOf = async (api: Api, title: string) => {
    const task = (await api<WalkTask[]>(OPEN.tasks)).find((one) => one.title === title);
    expect(task, `not made yet: run this as admin and as owner first (${title})`).toBeDefined();
    return task!;
  };
  const isIn = (task: WalkTask) => /^(submitted|admin_approved)$/.test(task.state);

  test("two tasks of the week noted, one handed in for the Admin", async ({ page }) => {
    const api = await open(page, "/tasks");
    for (const title of [VISIT, CUT, TO_CHECK]) {
      // Noted once: a second time is refused, and changes nothing.
      await api("rpc/task_acknowledge", { task_id: (await taskOf(api, title)).id }).catch(
        () => null,
      );
    }
    const check = await taskOf(api, TO_CHECK);
    if (check.state === "todo") await api("rpc/task_start", { task_id: check.id });
    if (!isIn(check)) await api("rpc/task_submit_done", { task_id: check.id, note: NOTE });
    expect(isIn(await taskOf(api, TO_CHECK))).toBe(true);
  });

  test("one handed in with two files, by the page's own Uploads", async ({ page }) => {
    test.setTimeout(4 * DRIVE_MS);
    const api = await open(page, "/tasks");
    const task = await taskOf(api, WITH_FILES);
    if (isIn(task)) return;
    if (task.state === "todo") {
      await api("rpc/task_acknowledge", { task_id: task.id }).catch(() => null);
      await api("rpc/task_start", { task_id: task.id });
    }
    await open(page, `/tasks/${task.id}`);
    const card = page.locator('[data-slot="handin-card"]');
    await expect(
      card.locator('[data-slot="handin-add"]'),
      "staging's Drive is connected, so files can be added",
    ).toBeVisible();
    const buffer = await page.screenshot({ type: "jpeg", quality: 60 });
    await card
      .locator('[data-slot="handin-file-input"]')
      .setInputFiles(FILES.map((name) => ({ name, mimeType: "image/jpeg", buffer })));
    for (const name of FILES) {
      await expect(
        card.locator('[data-slot="handin-file"]:visible', { hasText: name }),
      ).toContainText("In Drive", { timeout: DRIVE_MS });
    }
    await page.getByRole("button", { name: "Mark done" }).first().click();
    const done = page.getByRole("dialog", { name: "Mark done" });
    await expect(done.locator('[data-slot="handin-done-line"]')).toContainText("2 files");
    await done.getByLabel("Note (optional)").fill(NOTE);
    await done.getByRole("button", { name: "Mark done", exact: true }).click();
    await expect.poll(async () => isIn(await taskOf(api, WITH_FILES))).toBe(true);
  });

  test("five leaves, an expense and an overtime note wait for the Owner", async ({ page }) => {
    const api = await open(page, "/leave");
    const asked = () => api<WalkLeave[]>(OPEN.leave);
    // Far enough ahead to disturb nothing; a day that is refused (a day off, a leave already there)
    // gives way to the next. The first is for three days, so its line is a span.
    let refused = "";
    for (let day = 35; day < 95 && (await asked()).length < LEAVE_REQUESTS; day += 3) {
      const start = addISTDays(today, day);
      const long = !(await asked()).some((one) => one.start_date !== one.end_date);
      await api("rpc/leave_submit", {
        type: "leave",
        start_date: start,
        end_date: long ? addISTDays(start, 2) : start,
        reason: LEAVE_WHY,
      }).catch((error: Error) => (refused = error.message));
    }
    expect((await asked()).length, `leaves wait. ${refused}`).toBeGreaterThanOrEqual(
      LEAVE_REQUESTS,
    );

    const claims = () => api<WalkRow[]>(OPEN.claims);
    if ((await claims()).length === 0) {
      await api("rpc/expense_claim_submit", {
        expense_date: today,
        amount: 180,
        category_id: await first(
          api,
          "list_items?list_key=eq.expense_category&archived_at=is.null&order=position",
        ),
        note: CLAIM_FOR,
      });
    }
    expect((await claims()).length, "the expense waits").toBe(1);

    // One note a day: a day off, or one that has its note, gives way to the day before.
    const notes = () => api<WalkRow[]>(OPEN.notes);
    for (let ago = 1; ago <= 7 && (await notes()).length === 0; ago += 1) {
      await api("rpc/extra_work_note_submit", {
        kind: "overtime",
        work_date: addISTDays(today, -ago),
        duration_minutes: 120,
        note: WORKED_ON,
      }).catch((error: Error) => (refused = error.message));
    }
    expect((await notes()).length, `the overtime note waits. ${refused}`).toBe(1);
  });
});
