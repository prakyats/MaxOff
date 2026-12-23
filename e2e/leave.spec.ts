import { type Locator, type Page, type TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";

// The app's own IST clock (ADR-0008), so "today" here is the database's `app.today_ist()`.
import { addISTDays, todayIST } from "../src/core/time";
import { monthLabel, monthOf } from "../src/modules/attendance/domain/months";
import { leaveDates } from "../src/modules/leave/domain/requests";

import {
  animationsSettled,
  hydrated,
  resetAttendanceAndLeave,
  rpcAs,
  serviceSelect,
  signIn,
  storageStateFor,
  USERS,
} from "./helpers";

/**
 * Leave for employees (task 2.3, WORKFLOWS §2): request a range and a half day, the form's and
 * the database's refusals, withdraw, change and cancel approved leave, the Owner's reason on a
 * refusal, and the attendance history in the member's own words.
 *
 * Runs in `desktop`, `mobile` (375px) and `mobile-lg` (430px, as an Admin). Each project owns
 * one seeded person (`leave-self-<project>@…`) and clears that person's leave and attendance
 * first, so the spec re-runs without `pnpm db:reset`.
 */

const PASSWORD = "leave-local-password";
const MEMBER_IDS: Record<string, string> = {
  desktop: "20000000-0000-4000-8000-000000000013",
  mobile: "20000000-0000-4000-8000-000000000014",
  "mobile-lg": "20000000-0000-4000-8000-000000000015",
};

const person = (info: TestInfo) => `leave-self-${info.project.name}@maxoff.local`;
const memberId = (info: TestInfo) => MEMBER_IDS[info.project.name] as string;
const isPhone = (info: TestInfo) => info.project.name.startsWith("mobile");
const inDays = (n: number) => addISTDays(todayIST(), n);

test.use({ storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: "serial" });

test.beforeAll(async ({}, info) => {
  await resetAttendanceAndLeave(memberId(info));
});

/** A request's row: a table row on desktop, a card on a phone. */
function row(page: Page, info: TestInfo, ...texts: string[]): Locator {
  let found = isPhone(info) ? page.locator('[data-slot="data-card"]') : page.locator("tbody tr");
  for (const text of texts) found = found.filter({ hasText: text });
  return found.first();
}

/** Runs a row action: the row's own button on desktop, the detail sheet's on a phone. */
async function act(page: Page, info: TestInfo, action: string, ...texts: string[]) {
  const target = row(page, info, ...texts);
  if (isPhone(info)) {
    await target.click();
    await page.locator('[data-slot="detail-sheet"]').getByRole("button", { name: action }).click();
  } else {
    await target.getByRole("button", { name: action }).click();
  }
}

/** The home screen's attendance strip opens today's history; the Requests tab is one tap on. */
async function openLeave(page: Page) {
  await page.locator('[data-slot="attendance-strip"]').getByRole("link").click();
  await expect(page).toHaveURL(/\/leave\/attendance$/);
  await expect(page.getByRole("heading", { name: "Attendance" })).toBeVisible();
  await page.getByRole("link", { name: "Leave requests", exact: true }).click();
  await expect(page).toHaveURL(/\/leave$/);
}

async function fillLeave(
  dialog: Locator,
  { kind, first, last, reason }: { kind?: string; first: string; last?: string; reason?: string },
) {
  if (kind) {
    await dialog.getByRole("combobox", { name: "Kind of leave" }).click();
    await dialog.page().getByRole("option", { name: kind, exact: true }).click();
  }
  await dialog.getByLabel(kind === "Half day" ? "Date" : "First day").fill(first);
  if (last) await dialog.getByLabel("Last day").fill(last);
  if (reason) await dialog.getByLabel("Reason (optional)").fill(reason);
}

/** The mobile standard on the screen (ARCHITECTURE §14.1): 44px targets, no sideways scroll. */
async function expectFitsThePhone(page: Page) {
  // The tab just tapped is still easing back from its pressed scale: measure what stays.
  await animationsSettled(page);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  for (const target of await page.locator('[data-slot="leave-tabs"] a').all()) {
    expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  const fab = await page.getByRole("button", { name: "Request leave" }).boundingBox();
  expect(fab!.height).toBeGreaterThanOrEqual(44);
  expect(fab!.y + fab!.height).toBeLessThanOrEqual(page.viewportSize()!.height);
}

async function requestId(info: TestInfo, filter: string): Promise<string> {
  const rows = await serviceSelect<{ id: string }>(
    `leave_requests?member_id=eq.${memberId(info)}&${filter}&select=id&order=created_at.desc`,
  );
  expect(rows.length, filter).toBeGreaterThan(0);
  return rows[0]!.id;
}

test("request a range and a half day, the refusals, and withdraw", async ({ page }, info) => {
  await signIn(page, person(info), PASSWORD);
  await openLeave(page);
  await expect(page.getByText("No leave requests yet")).toBeVisible();
  // It leads with the balance strip (PP-crew-1, V5b): nothing taken this month, no comp leave.
  const balance = page.locator('[data-slot="leave-balance"]');
  await expect(balance.locator('[data-slot="leave-taken"]')).toContainText(
    "Leave taken this month0 days",
  );
  await expect(balance.locator('[data-slot="comp-leave-balance"]')).toContainText("None");
  // One page of requests: no pager.
  await expect(page.locator('[data-slot="leave-pager"]')).toHaveCount(0);
  if (isPhone(info)) await expectFitsThePhone(page);

  // A three-day range.
  await page.getByRole("button", { name: "Request leave" }).click();
  const dialog = page.getByRole("dialog");
  await fillLeave(dialog, { first: inDays(10), last: inDays(12), reason: "Family trip" });
  await dialog.getByRole("button", { name: "Request leave" }).click();
  await expect(dialog).toBeHidden();
  await expect(row(page, info, "Leave · 3 days")).toContainText("Waiting");

  // The form's own checks: a start in the past, a last day before the first.
  await page.getByRole("button", { name: "Request leave" }).click();
  await fillLeave(dialog, { first: inDays(-1), last: inDays(3) });
  await dialog.getByRole("button", { name: "Request leave" }).click();
  await expect(dialog.locator('[data-slot="field-error"]')).toHaveText(
    "Leave cannot start in the past.",
  );
  await fillLeave(dialog, { first: inDays(5), last: inDays(4) });
  // Picking a first day after the last moves the last day along; set it back by hand.
  await dialog.getByLabel("Last day").fill(inDays(4));
  await dialog.getByRole("button", { name: "Request leave" }).click();
  await expect(dialog.locator('[data-slot="field-error"]')).toHaveText(
    "The last day is before the first day.",
  );
  await fillLeave(dialog, { first: inDays(5), last: inDays(5 + 365) });
  await dialog.getByRole("button", { name: "Request leave" }).click();
  await expect(dialog.locator('[data-slot="field-error"]')).toHaveText(
    "Leave can cover at most 365 days.",
  );

  // The database's: a half day inside the waiting range.
  await fillLeave(dialog, { kind: "Half day", first: inDays(11) });
  await dialog.getByRole("button", { name: "Request half day" }).click();
  await expect(dialog.locator('[data-slot="form-alert"]')).toContainText(
    "You already have a request for these dates",
  );

  // A half day elsewhere, then withdrawn.
  await fillLeave(dialog, { kind: "Half day", first: inDays(20) });
  await dialog.getByRole("button", { name: "Request half day" }).click();
  await expect(dialog).toBeHidden();
  await expect(row(page, info, "Half day")).toContainText("Waiting");
  await act(page, info, "Withdraw", "Half day");
  await page.getByRole("alertdialog").getByRole("button", { name: "Withdraw request" }).click();
  await expect(row(page, info, "Half day")).toContainText("Withdrawn");
});

test("approved leave can be changed or cancelled; a refusal shows the Owner's reason", async ({
  page,
}, info) => {
  const range = await requestId(info, `state=eq.submitted&start_date=eq.${inDays(10)}`);
  await rpcAs(USERS.owner.email, USERS.owner.password, "leave_decide", {
    request_id: range,
    decision: "approve",
  });

  await signIn(page, person(info), PASSWORD);
  await openLeave(page);
  await expect(row(page, info, "Leave · 3 days")).toContainText("Approved");

  // Ask for one more day.
  await act(page, info, "Change", "Leave · 3 days", "Approved");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Last day")).toHaveValue(inDays(12));
  await dialog.getByLabel("Last day").fill(inDays(13));
  await dialog.getByRole("button", { name: "Send change" }).click();
  await expect(dialog).toBeHidden();
  await expect(row(page, info, "Leave · 4 days")).toContainText("Waiting");
  // One open change per request: the approved leave offers nothing while it waits.
  if (!isPhone(info)) {
    await expect(row(page, info, "Leave · 3 days", "Approved").getByRole("button")).toHaveCount(0);
  }

  // The Owner refuses it, with a reason the member sees.
  const change = await requestId(info, `state=eq.submitted&supersedes_id=eq.${range}`);
  await rpcAs(USERS.owner.email, USERS.owner.password, "leave_decide", {
    request_id: change,
    decision: "reject",
    reason: "Shoot that week",
  });
  await page.reload();
  const refused = row(page, info, "Leave · 4 days");
  await expect(refused).toContainText("Not approved");
  if (isPhone(info)) {
    await refused.click();
    await expect(page.locator('[data-slot="leave-decision-note"]')).toHaveText(
      "The Owner's reason: Shoot that week",
    );
    await page.keyboard.press("Escape");
    // The sheet closes through history (overlay-history); let it finish before the next tap.
    await expect(page.locator('[data-slot="detail-sheet"]')).toBeHidden();
  } else {
    await expect(refused).toContainText("The Owner's reason: Shoot that week");
  }

  // Then ask to cancel the leave altogether.
  await act(page, info, "Ask to cancel", "Leave · 3 days", "Approved");
  const confirm = page.getByRole("alertdialog");
  await confirm.getByLabel("Reason (optional)").fill("Trip called off");
  await confirm.getByRole("button", { name: "Ask to cancel" }).click();
  await expect(confirm).toBeHidden();
  if (!isPhone(info)) {
    await expect(row(page, info, "Cancellation of this leave")).toContainText("Waiting");
  }
  await expect(row(page, info, "Leave · 3 days", "Waiting")).toBeVisible();
});

test("the attendance history says how the day was recorded, in the member's words", async ({
  page,
}, info) => {
  // The day started (Present), then leave for today approved: the later leave wins (WORKFLOWS §1).
  await signIn(page, person(info), PASSWORD);
  const today = await rpcAs<string>(person(info), PASSWORD, "leave_submit", {
    type: "leave",
    start_date: todayIST(),
    end_date: todayIST(),
  });
  await rpcAs(USERS.owner.email, USERS.owner.password, "leave_decide", {
    request_id: today,
    decision: "approve",
  });

  await page.goto("/leave/attendance");
  await expect(page.locator('[data-slot="leave-tabs"] [aria-current="page"]')).toHaveText(
    "Attendance",
  );
  await expect(page.locator('[data-slot="leave-pager"]')).toContainText(
    monthLabel(monthOf(todayIST())),
  );
  await expect(page.getByRole("link", { name: "Next month" })).toHaveCount(0);

  const day = isPhone(info)
    ? page.locator('[data-slot="data-card"]').first()
    : page.locator("tbody tr").first();
  await expect(day).toContainText("Leave");
  await expect(day).toContainText("Your leave was approved");

  if (isPhone(info)) {
    await day.click();
  } else {
    await day.getByRole("button").first().click();
  }
  const timeline = page.locator('[data-slot="day-timeline"]').last();
  await expect(timeline).toContainText("You started your day");
  await expect(timeline).toContainText("Changed to leave: your leave request was approved");
  await expect(timeline).not.toContainText("corrected");
});

test("a change says which leave it changes, on the new request alone; a plain request and a cancellation read as they are", async ({
  page,
  browser,
}, info) => {
  await resetAttendanceAndLeave(memberId(info));
  const [member] = await serviceSelect<{ full_name: string }>(
    `members?id=eq.${memberId(info)}&select=full_name`,
  );
  const as = person(info);
  const ask = (from: number, to: number) =>
    rpcAs<string>(as, PASSWORD, "leave_submit", {
      type: "leave",
      start_date: inDays(from),
      end_date: inDays(to),
    });
  const approved = async (from: number, to: number) => {
    const id = await ask(from, to);
    await rpcAs(USERS.owner.email, USERS.owner.password, "leave_decide", {
      request_id: id,
      decision: "approve",
    });
    return id;
  };
  // Two days asked for and nothing else; three approved days, now asked to be one half day; four
  // approved days, asked to be cancelled.
  await ask(30, 31);
  await rpcAs(as, PASSWORD, "leave_request_change", {
    request_id: await approved(40, 42),
    type: "half_day",
    half: "morning",
    start_date: inDays(40),
    end_date: inDays(40),
  });
  await rpcAs(as, PASSWORD, "leave_request_change", {
    request_id: await approved(50, 53),
    cancel: true,
  });
  const changed = `on ${leaveDates(inDays(40), inDays(42))}`;

  // The member's own list: the words are on the change's card, and on no other.
  await signIn(page, as, PASSWORD);
  await page.goto("/leave");
  const says = async (texts: [string, string]) => {
    const target = row(page, info, ...texts);
    if (!isPhone(info)) return target.innerText();
    await target.click();
    const sheet = page.locator('[data-slot="detail-sheet"]');
    await expect(sheet).toBeVisible();
    const words = await sheet.innerText();
    await page.goBack();
    await expect(sheet).toBeHidden();
    return words;
  };
  expect(await says(["Half day", "Waiting"])).toContain(`Change of leave ${changed}`);
  expect(await says(["Leave · 4 days", "Waiting"])).toContain("Cancellation of this leave");
  for (const [title, state] of [
    ["Leave · 3 days", "Approved"],
    ["Leave · 2 days", "Waiting"],
    ["Leave · 4 days", "Approved"],
  ] as [string, string][]) {
    expect(await says([title, state]), `${title}, ${state}`).not.toMatch(
      /Change of|Cancellation of/,
    );
  }

  // The Owner: what each asks for, and in its panel the leave it changes or cancels.
  const context = await browser.newContext({ storageState: storageStateFor("owner") });
  const owner = await context.newPage();
  await owner.goto("/approvals");
  await hydrated(owner);
  const waiting = owner
    .locator('[data-slot="approval-group"][data-group="leave"] [data-slot="approval-row"]')
    .filter({ hasText: member!.full_name });
  await expect(waiting).toHaveCount(3);
  for (const [title, fact] of [
    ["Change to half day · morning off", `Changes\nLeave ${changed}`],
    ["Cancel leave · 4 days", `Cancels\nLeave on ${leaveDates(inDays(50), inDays(53))}`],
    ["Leave · 2 days", null],
  ] as const) {
    const asked = waiting.filter({
      has: owner.locator('[data-slot="approval-title"]', { hasText: new RegExp(`^${title}$`) }),
    });
    await asked.getByRole("button", { name: "Review" }).click();
    const sheet = owner.locator('[data-slot="review-sheet"]');
    await expect(sheet).toBeVisible();
    const words = (await sheet.innerText()).replace(/\n+/g, "\n");
    if (fact) expect(words).toContain(fact);
    else expect(words).not.toMatch(/Changes|Cancels/);
    await owner.goBack();
    await expect(sheet).toBeHidden();
  }
  await context.close();
  await resetAttendanceAndLeave(memberId(info));
});

test("the Owner has no leave of their own here", async ({ browser }) => {
  const context = await browser.newContext({ storageState: storageStateFor("owner") });
  const page = await context.newPage();
  await page.goto("/leave");
  await expect(page).toHaveURL(/\/forbidden/);
  await context.close();
});
