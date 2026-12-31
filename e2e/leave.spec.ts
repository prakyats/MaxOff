import { type Locator, type Page, type TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";

// The app's own IST clock (ADR-0008), so "today" here is the database's `app.today_ist()`.
import { addISTDays, formatIST, istDayStart, systemClock, todayIST } from "../src/core/time";
import { monthLabel, monthOf } from "../src/modules/attendance/domain/months";
import { ownLeaveDates } from "../src/modules/leave/domain/own-list";
import { leaveDates } from "../src/modules/leave/domain/requests";

import {
  animationsSettled,
  approvalRowOf,
  expectBackStack,
  expectNoHorizontalScroll,
  hydrated,
  openApprovals,
  openPanel,
  openReview,
  resetAttendanceAndLeave,
  rpcAs,
  runInstalled,
  serviceInsert,
  serviceSelect,
  signIn,
  storageStateFor,
  memberIdOf,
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

const OWNER_ID = "10000000-0000-4000-8000-000000000001";

const person = (info: TestInfo) => `leave-self-${info.project.name}@maxoff.local`;
const memberId = (info: TestInfo) => MEMBER_IDS[info.project.name] as string;
const isPhone = (info: TestInfo) => info.project.name.startsWith("mobile");
const inDays = (n: number) => addISTDays(todayIST(), n);

test.use({ storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: "serial" });

test.beforeAll(async ({}, info) => {
  await resetAttendanceAndLeave(memberId(info));
});

/** A request's row, at every width: its dates, what it is, where it stands. */
function row(page: Page, ...texts: string[]): Locator {
  let found = page.locator('[data-slot="leave-row"]');
  for (const text of texts) found = found.filter({ hasText: text });
  return found.first();
}

/** Opens a request and uses one of its panel's buttons (no row has one). */
async function act(page: Page, action: string, ...texts: string[]) {
  const panel = await openPanel(row(page, ...texts));
  await panel.getByRole("button", { name: action, exact: true }).click();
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

test("the question before a request is dropped: its red button is as high as Keep editing", async ({
  page,
}, info) => {
  test.skip(isPhone(info), "a laptop's row of buttons");
  await signIn(page, person(info), PASSWORD);
  await openLeave(page);
  await page.getByRole("button", { name: "Request leave" }).click();
  await fillLeave(page.getByRole("dialog"), { first: inDays(10), reason: "Half a thought" });
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  const ask = page.getByRole("alertdialog", { name: "Discard this leave request?" });
  await expect(ask).toBeVisible();
  await animationsSettled(page);
  // Its words fit; its hidden waiting words ("Discarding leave request…") don't.
  const [red, keep] = await Promise.all(
    ["Discard leave request", "Keep editing"].map((name) =>
      ask.getByRole("button", { name }).boundingBox(),
    ),
  );
  expect(red!.height).toBe(keep!.height);
});

test("request a range and a half day, the refusals, and withdraw", async ({ page }, info) => {
  await signIn(page, person(info), PASSWORD);
  await openLeave(page);
  await expect(page.getByText("No leave requests yet")).toBeVisible();
  // It leads with the balance strip (PP-crew-1, V5b): nothing taken this month, no comp leave.
  const balance = page.locator('[data-slot="leave-balance"]');
  await expect(balance.locator('[data-slot="leave-taken"]')).toHaveText(
    `Taken in ${formatIST(istDayStart(todayIST()), "MMMM")}, to today:0 days`,
  );
  await expect(balance.locator('[data-slot="comp-leave-balance"]')).toHaveText(
    "Comp leave:None · granted for extra work",
  );
  // One page of requests: no pager.
  await expect(page.locator('[data-slot="leave-pager"]')).toHaveCount(0);
  if (isPhone(info)) await expectFitsThePhone(page);

  // A three-day range.
  await page.getByRole("button", { name: "Request leave" }).click();
  const dialog = page.getByRole("dialog");
  await fillLeave(dialog, { first: inDays(10), last: inDays(12), reason: "Family trip" });
  await dialog.getByRole("button", { name: "Request leave" }).click();
  await expect(dialog).toBeHidden();
  await expect(row(page, "Leave · 3 days")).toContainText("Waiting");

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
  await expect(row(page, "Half day")).toContainText("Waiting");
  await act(page, "Withdraw", "Half day");
  await page.getByRole("alertdialog").getByRole("button", { name: "Withdraw request" }).click();
  // Taken back: its panel closes, and it goes behind the last line, which opens in place.
  await expect(page.locator('[data-slot="review-sheet"]')).toBeHidden();
  await expect(page.locator('[data-slot="leave-row"]')).toHaveCount(1);
  const fold = page.locator('[data-slot="leave-withdrawn"]');
  await expect(fold).toHaveText("1 withdrawn");
  await fold.click();
  await expect(row(page, "Half day")).toContainText("Withdrawn");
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
  await expect(row(page, "Leave · 3 days")).toContainText("Approved");

  // Ask for one more day.
  await act(page, "Change", "Leave · 3 days", "Approved");
  const dialog = page.getByRole("dialog", { name: "Change this leave" });
  await expect(dialog.getByLabel("Last day")).toHaveValue(inDays(12));
  await dialog.getByLabel("Last day").fill(inDays(13));
  await dialog.getByRole("button", { name: "Send change" }).click();
  await expect(dialog).toBeHidden();
  // Sent: the panel closes with its form, and the list says what waits.
  const panel = page.locator('[data-slot="review-sheet"]');
  await expect(panel).toBeHidden();
  await expect(row(page, "Leave · 4 days")).toContainText("Waiting");
  // One open change per request: the approved leave offers nothing while it waits.
  await openPanel(row(page, "Leave · 3 days", "Approved"));
  await expect(panel).toContainText("A change to this leave is waiting for the Owner.");
  await expect(panel.locator('[data-slot="review-sheet-actions"]')).toHaveCount(0);
  await page.goBack();
  await expect(panel).toBeHidden();

  // The Owner refuses it, with a reason the member sees.
  const change = await requestId(info, `state=eq.submitted&supersedes_id=eq.${range}`);
  await rpcAs(USERS.owner.email, USERS.owner.password, "leave_decide", {
    request_id: change,
    decision: "reject",
    reason: "Shoot that week",
  });
  await page.reload();
  const refused = row(page, "Leave · 4 days");
  await expect(refused).toContainText("Not approved");
  // On a laptop the row says why; its panel does at every width.
  // Beside it on a laptop: which leave it would have changed, and the Owner's reason.
  if (!isPhone(info))
    await expect(refused.locator('[data-slot="leave-row-state"]')).toHaveText(
      /^Not approved · Change of leave on .+ · Shoot that week$/,
    );
  await openPanel(refused);
  await expect(page.locator('[data-slot="leave-decision-note"]')).toHaveText(
    "The Owner's reason: Shoot that week",
  );
  await page.keyboard.press("Escape");
  // The panel closes through history (overlay-history); let it finish before the next tap.
  await expect(panel).toBeHidden();

  // Then ask to cancel the leave altogether.
  await act(page, "Ask to cancel", "Leave · 3 days", "Approved");
  const confirm = page.getByRole("alertdialog");
  await confirm.getByLabel("Reason (optional)").fill("Trip called off");
  await confirm.getByRole("button", { name: "Ask to cancel" }).click();
  await expect(confirm).toBeHidden();
  await expect(row(page, "Leave · 3 days", "Cancellation of this leave")).toContainText("Waiting");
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

  // A line a day: today's says Leave, and opens to how it came to that.
  const day = page.locator('[data-slot="own-day"]').first();
  await expect(day).toContainText("Today");
  await expect(day).toContainText("Leave");
  await openPanel(day);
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

  // The member's own list: the words are on the change's row and in its panel, and on no other.
  await signIn(page, as, PASSWORD);
  await page.goto("/leave");
  const panel = page.locator('[data-slot="review-sheet"]');
  const says = async (texts: [string, string]) => {
    const target = row(page, ...texts);
    const onRow = await target.innerText();
    await openPanel(target);
    const words = await panel.innerText();
    await page.goBack();
    await expect(panel).toBeHidden();
    return [onRow, words];
  };
  for (const words of await says(["Half day", "Waiting"]))
    expect(words).toContain(`Change of leave ${changed}`);
  for (const words of await says(["Leave · 4 days", "Waiting"]))
    expect(words).toContain("Cancellation of this leave");
  for (const [title, state] of [
    ["Leave · 3 days", "Approved"],
    ["Leave · 2 days", "Waiting"],
    ["Leave · 4 days", "Approved"],
  ] as [string, string][]) {
    for (const words of await says([title, state])) {
      expect(words, `${title}, ${state}`).not.toMatch(/Change of|Cancellation of/);
    }
  }

  // The Owner: what each asks for on its row, and in its panel the leave it changes or cancels.
  const context = await browser.newContext({ storageState: storageStateFor("owner") });
  const owner = await context.newPage();
  await openApprovals(owner);
  const waiting = approvalRowOf(owner, "leave", memberId(info));
  await expect(waiting).toHaveCount(3);
  for (const [line, fact] of [
    [/^Change to half day \(morning off\) · /, `Changes\nLeave ${changed}`],
    [/^Cancel leave · /, `Cancels\nLeave on ${leaveDates(inDays(50), inDays(53))}`],
    [/^[A-Z][a-z]{2} \d/, null],
  ] as const) {
    const lines = (await waiting.locator('[data-slot="approval-detail"]').allInnerTexts()).map(
      (text) => text.replace(/\s/g, " "),
    );
    const at = lines.findIndex((text) => line.test(text));
    expect(at, `${line} among ${lines.join(" | ")}`).toBeGreaterThanOrEqual(0);
    const sheet = await openReview(waiting.nth(at));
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

test("a refused change and leave the Owner set say so: beside where they stand on a laptop, and in their panel", async ({
  page,
}, info) => {
  await resetAttendanceAndLeave(memberId(info));
  const as = person(info);
  const approved = async (from: number, to: number) => {
    const id = await rpcAs<string>(as, PASSWORD, "leave_submit", {
      type: "leave",
      start_date: inDays(from),
      end_date: inDays(to),
    });
    await rpcAs(USERS.owner.email, USERS.owner.password, "leave_decide", {
      request_id: id,
      decision: "approve",
    });
    return id;
  };
  const change = await rpcAs<string>(as, PASSWORD, "leave_request_change", {
    request_id: await approved(40, 41),
    type: "leave",
    start_date: inDays(40),
    end_date: inDays(43),
  });
  await rpcAs(USERS.owner.email, USERS.owner.password, "leave_decide", {
    request_id: change,
    decision: "reject",
    reason: "Two shoots on the last day",
  });
  await rpcAs(USERS.owner.email, USERS.owner.password, "leave_owner_edit", {
    request_id: await approved(50, 51),
    type: "leave",
    start_date: inDays(50),
    end_date: inDays(50),
    reason: "One day is enough cover",
  });
  await signIn(page, as, PASSWORD);
  await page.goto("/leave");
  const about = `Change of leave on ${leaveDates(inDays(40), inDays(41))}`;
  const panel = page.locator('[data-slot="review-sheet"]');
  for (const [of, note, inPanel] of [
    [["Leave · 4 days", "Not approved"], [about, "Two shoots on the last day"], "Two shoots on"],
    [["Leave · 1 day", "Approved"], ["Set by the Owner", "One day is enough cover"], "One day is"],
  ] as [string[], string[], string][]) {
    const target = row(page, ...of);
    const beside = target.locator('[data-slot="leave-row-note"]');
    for (const words of note) await expect(beside).toContainText(words);
    await expect(beside).toBeVisible({ visible: !info.project.name.startsWith("mobile") });
    await openPanel(target);
    await expect(panel).toContainText(note[0]!);
    await expect(panel).toContainText(`The Owner's reason: ${inPanel}`);
    await page.goBack();
    await expect(panel).toBeHidden();
  }
  // On a phone the row itself still says which leave the refused change was about.
  await expect(row(page, "Leave · 4 days", "Not approved")).toContainText(about);
  await expectNoHorizontalScroll(page);
  // A small tablet or a narrow window: no room beside, so the same words stand under the dates.
  if (!isPhone(info)) {
    await page.setViewportSize({ width: 800, height: 900 });
    const under = (of: string) =>
      row(page, of, of === "Leave · 4 days" ? "Not approved" : "Approved").locator(
        '[data-slot="leave-row-more"]',
      );
    await expect(under("Leave · 4 days")).toBeVisible();
    await expect(under("Leave · 4 days")).toHaveText(" · Two shoots on the last day");
    await expect(under("Leave · 1 day")).toBeVisible();
    await expect(under("Leave · 1 day")).toHaveText(
      " · Set by the Owner · One day is enough cover",
    );
    await expect(page.locator('[data-slot="leave-row-note"]:visible')).toHaveCount(0);
    await expectNoHorizontalScroll(page);
  }
  await resetAttendanceAndLeave(memberId(info));
});

test("by date: what is coming, the nearest first, then what is past; the ones taken back fold", async ({
  page,
}, info) => {
  await resetAttendanceAndLeave(memberId(info));
  // Asked for in an order that has nothing to do with the dates (past leave can't be asked for).
  const asked = async (from: number, to: number, state: string, reason: string | null = null) => {
    const decided = state !== "submitted" && state !== "withdrawn";
    await serviceInsert("leave_requests", {
      member_id: memberId(info),
      type: "leave",
      start_date: inDays(from),
      end_date: inDays(to),
      state,
      source: "form",
      decided_by: decided ? OWNER_ID : null,
      decided_at: decided ? systemClock().toISOString() : null,
      decision_reason: reason,
    });
  };
  await asked(30, 31, "approved");
  await asked(-40, -38, "approved");
  await asked(12, 12, "withdrawn");
  await asked(6, 6, "submitted");
  await asked(-9, -9, "rejected", "Too many out that day");
  await asked(-1, 1, "approved");
  await asked(-20, -20, "withdrawn");

  await signIn(page, person(info), PASSWORD);
  await openLeave(page);
  const groups = page.locator("main section");
  await expect(groups.locator("h2")).toHaveText(["Coming up", "Past"]);
  const dates = (group: number) =>
    groups.nth(group).locator('[data-slot="leave-row-dates"]').allInnerTexts();
  const listed = (...days: [number, number][]) =>
    days.map(([from, to]) => ownLeaveDates(inDays(from), inDays(to)));
  // Leave being taken now is still coming up; an ordinary past one says nothing after what it was.
  expect(await dates(0)).toEqual(listed([-1, 1], [6, 6], [30, 31]));
  expect(await dates(1)).toEqual(listed([-9, -9], [-40, -38]));
  await expect(row(page, "Leave · 1 day", "Not approved")).toBeVisible();
  await expect(groups.nth(1).locator('[data-slot="leave-row-state"]').last()).toHaveText("");

  // The fold is a view: it opens in place and adds no history.
  const before = await page.evaluate(() => history.length);
  const fold = page.locator('[data-slot="leave-withdrawn"]');
  await expect(fold).toHaveText("2 withdrawn");
  await expect(fold).toHaveAttribute("aria-expanded", "false");
  await fold.click();
  await expect(fold).toHaveAttribute("aria-expanded", "true");
  expect(await dates(1)).toEqual(listed([-9, -9], [-40, -38], [12, 12], [-20, -20]));
  await fold.click();
  await expect(row(page, "Withdrawn")).toHaveCount(0);
  expect(await page.evaluate(() => history.length)).toBe(before);
  if (isPhone(info)) await expectFitsThePhone(page);

  // Past leave offers nothing: only the Owner can correct it, and its panel says so.
  const panel = await openPanel(groups.nth(1).locator('[data-slot="leave-row"]').last());
  await expect(panel).toContainText("Ask the Owner to correct it");
  await expect(panel.locator('[data-slot="review-sheet-actions"]')).toHaveCount(0);
  await page.goBack();
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL(/\/leave$/);
  await resetAttendanceAndLeave(memberId(info));
});

test("on a laptop the columns under Past are those under Coming up, however long a group's dates are", async ({
  page,
}, info) => {
  test.skip(isPhone(info), "the columns are the laptop's; a phone's rows stand in lines");
  await resetAttendanceAndLeave(memberId(info));
  const put = (startDate: string, endDate: string) =>
    serviceInsert("leave_requests", {
      member_id: memberId(info),
      type: "leave",
      start_date: startDate,
      end_date: endDate,
      state: "approved",
      source: "form",
      decided_by: OWNER_ID,
      decided_at: systemClock().toISOString(),
    });
  // One day ahead, and a past leave over the turn of a year: its dates name both years.
  const year = Number(todayIST().slice(0, 4));
  await put(inDays(5), inDays(5));
  await put(`${year - 2}-12-30`, `${year - 1}-01-02`);

  await signIn(page, person(info), PASSWORD);
  await openLeave(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  const groups = page.locator("main section");
  await expect(groups.locator("h2")).toHaveText(["Coming up", "Past"]);
  const lefts = (group: number) =>
    groups
      .nth(group)
      .locator('[data-slot="leave-row"]')
      .first()
      .evaluate((node) => {
        const dates = node.querySelector('[data-slot="leave-row-dates"]');
        const cells = [
          dates,
          dates?.nextElementSibling,
          node.querySelector(":scope svg:last-child"),
        ];
        cells.push(node.querySelector('[data-slot="leave-row-state"]'));
        return cells.map((cell) => Math.round(cell?.getBoundingClientRect().left ?? -1));
      });
  expect(await lefts(1)).toEqual(await lefts(0));
  await resetAttendanceAndLeave(memberId(info));
});

test("more than a page of leave: every page ends with all that was taken back, however many it holds", async ({
  page,
}, info) => {
  await resetAttendanceAndLeave(memberId(info));
  const put = (day: number, state: "approved" | "withdrawn") =>
    serviceInsert("leave_requests", {
      member_id: memberId(info),
      type: "leave",
      start_date: inDays(day),
      end_date: inDays(day),
      state,
      source: "form",
      decided_by: state === "approved" ? OWNER_ID : null,
      decided_at: state === "approved" ? systemClock().toISOString() : null,
    });
  // Twenty-one ahead and one past, so the first page has no Past; three taken back, one of a day ahead.
  await Promise.all([
    ...Array.from({ length: 21 }, (_, index) => put(index + 2, "approved")),
    put(-12, "approved"),
    put(30, "withdrawn"),
    put(-5, "withdrawn"),
    put(-25, "withdrawn"),
  ]);
  await signIn(page, person(info), PASSWORD);
  await page.goto("/leave");
  await hydrated(page);
  const rows = page.locator('[data-slot="leave-row"]');
  const fold = page.locator('[data-slot="leave-withdrawn"]');
  await expect(page.getByText("Page 1 of 2")).toBeVisible();
  await expect(rows).toHaveCount(20);
  // Not under "Past": nothing past is on this page, and one of them was for a day still to come.
  await expect(page.locator("main section h2")).toHaveText(["Coming up"]);
  await expect(fold).toHaveText("3 withdrawn");
  await fold.click();
  await expect(rows).toHaveCount(23);
  await expect(rows.filter({ hasText: "Withdrawn" })).toHaveCount(3);
  await expect(page.getByRole("link", { name: "Previous page" })).toHaveCount(0);
  await page.getByRole("link", { name: "Next page" }).click();
  await expect(page).toHaveURL(/\/leave\?page=2$/);
  await expect(page.locator("main section h2")).toHaveText(["Coming up", "Past"]);
  await expect(rows).toHaveCount(2);
  await expect(fold).toHaveText("3 withdrawn");
  await fold.click();
  await expect(rows).toHaveCount(5);
  await page.getByRole("link", { name: "Previous page" }).click();
  await expect(page).toHaveURL(/\/leave$/);
  await resetAttendanceAndLeave(memberId(info));
});

test("installed: back closes the question, then the panel, then leaves Attendance", async ({
  page,
}, info) => {
  await resetAttendanceAndLeave(memberId(info));
  await rpcAs(person(info), PASSWORD, "leave_submit", {
    type: "leave",
    start_date: inDays(5),
    end_date: inDays(5),
  });
  await runInstalled(page);
  await signIn(page, person(info), PASSWORD);
  const home = new URL(page.url()).pathname;
  await page.goto("/leave");
  await hydrated(page);
  const panel = await openPanel(row(page, "Waiting"));
  await panel.getByRole("button", { name: "Withdraw", exact: true }).click();
  const question = page.getByRole("alertdialog");
  await expect(question).toBeVisible();
  await expectBackStack(page, [
    { closes: question, url: /\/leave$/ },
    { closes: panel, url: /\/leave$/ },
    { url: new RegExp(`${home}$`) },
  ]);

  // A day's panel the same.
  await page.goto("/leave/attendance");
  await hydrated(page);
  const day = await openPanel(page.locator('[data-slot="own-day"]').first());
  await expectBackStack(page, [
    { closes: day, url: /\/leave\/attendance$/ },
    { url: new RegExp(`${home}$`) },
  ]);
  await resetAttendanceAndLeave(memberId(info));
});

// v7.5 G5 (advisor 2026-11-26): the Owner has no day or leave of their own, so an old My Day or
// Leave link takes them to their own screen, replacing the entry (back never bounces), not to No
// access. The permission is unchanged: they still hold no `attendance.self`.
const OWNER_INSTEAD = [
  { from: "/my-day", to: /\/today$/ },
  { from: "/leave", to: /\/approvals$/ },
  { from: "/leave/attendance", to: /\/today\/people$/ },
  { from: "/leave/expenses", to: /\/approvals$/ },
  { from: "/leave/extra-work", to: /\/approvals$/ },
] as const;
for (const { from, to } of OWNER_INSTEAD) {
  test(`the Owner has no leave of their own: ${from} takes them to their own screen`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ storageState: storageStateFor("owner") });
    const page = await context.newPage();
    await page.goto("/reports");
    await page.goto(from);
    await expect(page).toHaveURL(to);
    await expect(page.locator('[data-slot="page-header"]').first()).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/reports$/);
    await context.close();
  });
}

// Past the last page the read answers with no rows, and the page goes to the first.
test("a leave page past the last goes to the first: the member's own and the Owner's view", async ({
  browser,
}) => {
  const crew = await browser.newContext({ storageState: storageStateFor("staff") });
  const own = await crew.newPage();
  await own.goto("/leave?page=9999");
  await expect(own).toHaveURL(/\/leave$/);
  await expect(own.locator('[data-slot="page-header"]').first()).toContainText("Attendance");
  await crew.close();

  const id = await memberIdOf(USERS.staff.email);
  const owner = await browser.newContext({ storageState: storageStateFor("owner") });
  const person = await owner.newPage();
  await person.goto(`/people/${id}/leave?page=9999`);
  await expect(person).toHaveURL(new RegExp(`/people/${id}/leave$`));
  await expect(person.getByText("This page couldn't load")).toHaveCount(0);
  await owner.close();
});
