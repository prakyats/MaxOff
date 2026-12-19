import { expect, test } from "./fixtures";

import { addISTDays, istInstant, todayIST } from "../src/core/time";

import {
  removeTasksTitled,
  resetAttendanceAndLeave,
  rpcAs,
  serviceInsert,
  serviceSelect,
  storageStateFor,
  USERS,
} from "./helpers";

/**
 * "Approve all N" (task 2.4, WORKFLOWS §1 "Settled in 2.4"): a confirmation with the count, no
 * Undo, only the ids on screen, one call per row, and a clash reported on its own row, which
 * stays; the Staff tasks group's too (4.5, the Owner's final approvals, approve only). Approve all acts on **every** row of a group, other specs' rows included, so this file
 * runs in its own project (`owner-bulk`) after `desktop`, `mobile` and `mobile-lg` have finished.
 */

const PASSWORD = "review-local-password";
const A = { id: "20000000-0000-4000-8000-000000000027", email: "review-bulk-a@maxoff.local" };
const B = { id: "20000000-0000-4000-8000-000000000028", email: "review-bulk-b@maxoff.local" };
const inDays = (n: number) => addISTDays(todayIST(), n);

test.use({ storageState: storageStateFor("owner") });
test.describe.configure({ mode: "serial" });

let requestA = "";
let clashing = "";

test.beforeAll(async () => {
  for (const person of [A, B]) {
    await resetAttendanceAndLeave(person.id);
    await rpcAs(person.email, PASSWORD, "attendance_start_day", {});
  }
  requestA = await rpcAs<string>(A.email, PASSWORD, "leave_submit", {
    type: "leave",
    start_date: inDays(30),
    end_date: inDays(30),
  });
  // B asked for a day that the Owner has since covered with leave of their own: approving it
  // is CONFLICT (WORKFLOWS §2). No flow reaches this any more, so it is arranged directly.
  await serviceInsert("leave_requests", {
    member_id: B.id,
    type: "leave",
    start_date: inDays(31),
    end_date: inDays(31),
    state: "approved",
    source: "owner",
    decided_by: (await serviceSelect<{ id: string }>("members?role=eq.owner&select=id"))[0]?.id,
    decided_at: `${todayIST()}T00:00:00+05:30`,
  });
  clashing = (
    await serviceInsert<{ id: string }>("leave_requests", {
      member_id: B.id,
      type: "leave",
      start_date: inDays(31),
      end_date: inDays(31),
      state: "submitted",
      source: "form",
    })
  ).id;
});

test("Attendance has no plain Approve all: each day is decided on its own row (v4.7.2)", async ({
  page,
}) => {
  // Only on-time days go together, by Today's rule (today-routine.spec); with the hours off here
  // none is on time, so the group has no Approve all and each row keeps its own Approve.
  await page.goto("/approvals");
  const days = page.locator('[data-slot="approval-group"][data-group="attendance"]');
  await expect(days.locator('[data-slot="approval-row"]').first()).toBeVisible();
  await expect(days.getByRole("button", { name: /^Approve all \d+/ })).toHaveCount(0);
  await expect(days.locator('[data-slot="routine-approve-all"]')).toHaveCount(0);

  for (const person of [A, B]) {
    const [member] = await serviceSelect<{ full_name: string }>(
      `members?id=eq.${person.id}&select=full_name`,
    );
    await days
      .locator('[data-slot="approval-row"]')
      .filter({ hasText: member?.full_name ?? "" })
      .getByRole("button", { name: "Approve", exact: true })
      .click();
  }
  // The delayed sends go at once when the app goes to the background (as owner-review.spec).
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  for (const person of [A, B]) {
    await expect
      .poll(
        async () =>
          (
            await serviceSelect<{ state: string }>(
              `attendance_days?member_id=eq.${person.id}&work_date=eq.${todayIST()}&select=state`,
            )
          )[0]?.state,
      )
      .toBe("approved");
  }
});

test("Approve all requests: a clash stays on its row with the reason", async ({ page }) => {
  await page.goto("/approvals");
  const leave = page.locator('[data-slot="approval-group"][data-group="leave"]');
  await leave.getByRole("button", { name: /^Approve all \d+$/ }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: /^Approve \d+$/ })
    .click();
  await expect(page.getByText(/^\d+ approved · \d+ needs? review$/)).toBeVisible();

  const stays = leave
    .locator('[data-slot="approval-row"]')
    .filter({ hasText: "Test Review Bulk B" });
  await expect(stays).toHaveAttribute("data-state", "waiting");
  await expect(stays.locator('[data-slot="approval-error"]')).toContainText(
    "already covers these dates",
  );

  const [a] = await serviceSelect<{ state: string }>(
    `leave_requests?id=eq.${requestA}&select=state`,
  );
  const [b] = await serviceSelect<{ state: string }>(
    `leave_requests?id=eq.${clashing}&select=state`,
  );
  expect(a?.state).toBe("approved");
  expect(b?.state).toBe("submitted");
});

test("Approve all tasks: the Owner's final approvals, approve only, every one completed", async ({
  page,
}) => {
  // Two tasks the Owner gave Bulk A directly (no Admin step, kickoff 4 decision 5): handed in,
  // they wait for the Owner's approval.
  const [org] = await serviceSelect<{ id: string }>("task_types?name=eq.Normal&select=id");
  await removeTasksTitled("Bulk task ");
  const tasks: string[] = [];
  for (const n of [1, 2]) {
    const id = await rpcAs<string>(USERS.owner.email, USERS.owner.password, "task_create", {
      title: `Bulk task ${n}`,
      description: null,
      task_type_id: org?.id,
      client_id: null,
      priority: "medium",
      due_at: istInstant(inDays(40), "18:00"),
      assignee_ids: [A.id],
      primary_owner_id: A.id,
    });
    await rpcAs(A.email, PASSWORD, "task_submit_done", { task_id: id });
    tasks.push(id);
  }
  await page.goto("/approvals");
  const group = page.locator('[data-slot="approval-group"][data-group="tasks"]');
  await expect(group).toContainText("Bulk task 1");
  await group.getByRole("button", { name: /^Approve all \d+$/ }).click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText(/Approve all \d+ tasks\?/);
  await confirm.getByRole("button", { name: /^Approve \d+$/ }).click();
  await expect(confirm).toBeHidden();
  await expect(page.getByText(/^\d+ approved/)).toBeVisible();
  for (const id of tasks) {
    const [task] = await serviceSelect<{ state: string }>(`tasks?id=eq.${id}&select=state`);
    expect(task?.state).toBe("completed");
  }
  await removeTasksTitled("Bulk task ");
});
