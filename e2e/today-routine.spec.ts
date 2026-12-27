import type { Page, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";
import {
  acceptFixtureInvite,
  approvalRowOf,
  expectBackStack,
  holdNextRefresh,
  hydrated,
  inviteFixturePerson,
  openApprovals,
  removeFixturePerson,
  runInstalled,
  serviceInsert,
  serviceSelect,
  serviceUpdate,
  storageStateFor,
  unfoldApprovals,
  withoutLiveUpdates,
} from "./helpers";
import { addISTDays, istInstant, systemClock, todayIST } from "../src/core/time";

/**
 * v3.2 "Today": the routine attendance days folded into one row, "‹n› days, all on time ·
 * Approve all…" (owner-approved spec `docs/handoff/one-truth-spec.md` §A), its confirm sheet (back
 * closes it, Cancel and Undo leave every day waiting) and the no-accidental-taps rules at 375 and
 * 430 px. A day folds only when it was on time against set hours (advisor review of #190, M5), so
 * this file runs in the working-hours projects (playwright.config.ts WORKING_HOURS_SPECS: alone,
 * after the rest, one test at a time, 1280 then 375 then 430 px), with the hours on for each test
 * and back off after it, as `working-hours.spec.ts`. Each project adds two people of its own, who
 * joined before today (the hours read leaves out a first day), with a routine day each, and removes
 * them with their days.
 */

const PASSWORD = "today-routine-local-password";
const who = (info: TestInfo, n: 1 | 2) => `today-routine-${n}-${info.project.name}@maxoff.local`;
const nameOf = (info: TestInfo, n: 1 | 2) =>
  `Routine ${n === 1 ? "Ana" : "Ben"} (${info.project.name})`;
const isPhone = (info: TestInfo) => info.project.name !== "working-hours";

/** Two people of this project, each with today's day waiting: Present, started an hour ago. */
async function routineDays(info: TestInfo): Promise<string[]> {
  const ids: string[] = [];
  for (const n of [1, 2] as const) {
    const person = await inviteFixturePerson(who(info, n), nameOf(info, n));
    await acceptFixtureInvite(person.id, who(info, n), PASSWORD);
    // Joined before today: a first day has no set hours to be on time against.
    await serviceUpdate(`members?id=eq.${person.id}`, {
      joined_at: istInstant(addISTDays(todayIST(), -30), "10:00"),
    });
    const day = await serviceInsert<{ id: string }>("attendance_days", {
      member_id: person.id,
      work_date: todayIST(),
      state: "pending_review",
      submitted_choice: "present",
      submitted_at: systemClock().toISOString(),
      started_at: new Date(systemClock().getTime() - 60 * 60 * 1000).toISOString(),
      proposed_by_system: false,
    });
    ids.push(day.id);
  }
  return ids;
}

/** The routine row once its chunk has hydrated (a tap on the server's HTML reaches no handler). */
async function routineRow(page: Page) {
  const row = page.locator('[data-slot="routine-days-row"]');
  await expect(row).toHaveAttribute("data-ready", "");
  return row;
}

/** Today's "Approve all…", confirmed: its 6 s of Undo run. */
async function approveRoutine(page: Page) {
  await page.goto("/today");
  await hydrated(page);
  await (await routineRow(page)).locator('[data-slot="routine-days-approve-all"]').click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: /^Approve \d+ days$/ })
    .click();
  await expect(page.locator('[data-slot="routine-days-row"]')).toHaveAttribute(
    "data-state",
    "approved",
  );
}

async function memberOfDay(id: string): Promise<string> {
  const [day] = await serviceSelect<{ member_id: string }>(
    `attendance_days?id=eq.${id}&select=member_id`,
  );
  return day!.member_id;
}

async function states(ids: readonly string[]): Promise<string[]> {
  const rows = await serviceSelect<{ state: string }>(
    `attendance_days?id=in.(${ids.join(",")})&select=state`,
  );
  return rows.map((row) => row.state);
}

/** The suite's settings: the switch off and the launch hours (as working-hours.spec's `hoursOff`). */
async function hoursOff(): Promise<void> {
  await serviceUpdate("org_settings?org_id=not.is.null", {
    working_hours_on: false,
    work_start_time: "10:00",
    work_end_time: "18:00",
    late_grace_minutes: 15,
  });
}

test.describe("v3.2 the Owner's Today: the routine days", () => {
  test.use({ storageState: storageStateFor("owner") });
  test.describe.configure({ mode: "serial" });

  // Today is a working day here: the global setup pins it (e2e/calendar.ts `pinWorkingDay`).
  test.beforeEach(async () => {
    await serviceUpdate("org_settings?org_id=not.is.null", { working_hours_on: true });
  });

  test.afterEach(async ({}, info) => {
    await hoursOff();
    for (const n of [1, 2] as const) await removeFixturePerson(who(info, n));
  });

  test("with no set hours the days are not folded: each keeps its own row (M5)", async ({
    page,
  }, info) => {
    await routineDays(info);
    await hoursOff();
    await page.goto("/today");
    await hydrated(page);
    // Days on time by no set hours are not routine: no fold, so no "Approve all…".
    await expect(page.locator('[data-slot="routine-days-row"]')).toHaveCount(0);
    await expect(page.locator('[data-slot="routine-days-approve-all"]')).toHaveCount(0);
  });

  test("the routine days fold into one row; its sheet lists each person and start time; Cancel approves nothing", async ({
    page,
  }, info) => {
    const ids = await routineDays(info);
    await page.goto("/today");
    await hydrated(page);
    const row = await routineRow(page);
    await expect(row.locator('[data-slot="routine-days-label"]')).toHaveText(
      /\d+ days, all on time/,
    );
    // A tap on the row opens the same sheet: never an approval.
    await row.locator('[data-slot="routine-days-open"]').click();
    const sheet = page.getByRole("alertdialog");
    await expect(sheet).toContainText(/Approve \d+ attendance days\?/);
    const list = sheet.locator('[data-slot="routine-days-list"]');
    for (const n of [1, 2] as const) {
      await expect(list.getByText(nameOf(info, n))).toBeVisible();
    }
    await expect(list).toContainText("Started");
    await expect(sheet.getByRole("button", { name: /^Approve \d+ days$/ })).toBeVisible();
    await sheet.getByRole("button", { name: "Cancel" }).click();
    await expect(sheet).toBeHidden();
    expect(await states(ids)).toEqual(["pending_review", "pending_review"]);
  });

  test("Approve n days, then Undo within 6 s: every day still waits", async ({ page }, info) => {
    const ids = await routineDays(info);
    await page.goto("/today");
    await hydrated(page);
    await (await routineRow(page)).locator('[data-slot="routine-days-approve-all"]').click();
    const sheet = page.getByRole("alertdialog");
    await sheet.getByRole("button", { name: /^Approve \d+ days$/ }).click();
    await expect(page.locator('[data-slot="routine-days-row"]')).toHaveAttribute(
      "data-state",
      "approved",
    );
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.locator('[data-slot="routine-days-row"]')).toHaveAttribute(
      "data-state",
      "waiting",
    );
    // Past the 6 s the send would have gone: nothing went.
    await page.waitForTimeout(6500);
    expect(await states(ids)).toEqual(["pending_review", "pending_review"]);
  });

  test("Approve n days, then Approvals within the 6 s: its rows wait with them, and Undo takes all back", async ({
    page,
  }, info) => {
    const ids = await routineDays(info);
    await approveRoutine(page);
    await page.locator('a[href="/approvals"]').filter({ visible: true }).first().click();
    await expect(page).toHaveURL(/\/approvals$/);
    await unfoldApprovals(page);
    const row = approvalRowOf(page, "attendance", await memberOfDay(ids[0]!));
    // Offered again, its Approve gave an Undo of its own, which did nothing once the batch had gone.
    await expect(row).toHaveAttribute("data-state", "approved");
    await expect(row.locator('[data-slot="approval-approve"]')).toBeDisabled();
    await expect(page.locator('[data-slot="routine-approve-all"]')).toBeDisabled();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(row).toHaveAttribute("data-state", "waiting");
    await expect(page.locator('[data-slot="routine-approve-all"]')).toBeEnabled();
    await page.waitForTimeout(6500);
    expect(await states(ids)).toEqual(["pending_review", "pending_review"]);
  });

  test("Approve n days, then Tasks, and one answer is lost while the others take their time: said there, and the count is right", async ({
    page,
  }, info) => {
    const ids = await routineDays(info);
    await withoutLiveUpdates(page);
    let lost = false;
    await page.route("**/api/approvals/approve", async (route) => {
      if (!lost) {
        lost = true;
        return route.abort("connectionreset");
      }
      await new Promise((resolve) => setTimeout(resolve, 2_000));
      return route.fallback();
    });
    const badge = page.locator('a[href="/approvals"] [data-slot="nav-badge"]').first();
    await approveRoutine(page);
    const before = Number.parseInt((await badge.textContent()) ?? "", 10);
    await page.locator('a[href="/tasks"]').filter({ visible: true }).first().click();
    await expect(page).toHaveURL(/\/tasks$/);
    await expect(
      page.locator("[data-sonner-toast]").filter({ hasText: "Not every day was approved." }),
    ).toBeVisible({ timeout: 15_000 });
    expect((await states(ids)).filter((state) => state === "approved").length).toBeGreaterThan(0);
    await expect
      .poll(async () => Number.parseInt((await badge.textContent()) ?? "", 10))
      .toBeLessThan(before);
  });

  test("Approve n days, then the page is reloaded within 6 s: every day is approved", async ({
    page,
  }, info) => {
    const ids = await routineDays(info);
    await page.goto("/today");
    await hydrated(page);
    await (await routineRow(page)).locator('[data-slot="routine-days-approve-all"]').click();
    const sheet = page.getByRole("alertdialog");
    await sheet.getByRole("button", { name: /^Approve \d+ days$/ }).click();
    await expect(page.locator('[data-slot="routine-days-row"]')).toHaveAttribute(
      "data-state",
      "approved",
    );
    await page.reload();
    await expect.poll(() => states(ids)).toEqual(["approved", "approved"]);
  });

  test("no accidental taps: every target 44 px tall, 12 px between two row buttons", async ({
    page,
  }, info) => {
    test.skip(!isPhone(info), "the rule is checked at 375 and 430 px");
    await routineDays(info);
    await page.goto("/today");
    await hydrated(page);
    // Measured once the streamed blocks are in and live.
    await routineRow(page);
    const main = page.locator('[data-slot="owner-today"]:visible');
    const targets = main.locator("a:visible, button:visible");
    const n = await targets.count();
    expect(n).toBeGreaterThan(0);
    for (let i = 0; i < n; i += 1) {
      // The target a finger hits: a stretched opener (its ::after covers the row, `ListRow`) is
      // as tall as the box its ::after fills, the nearest positioned ancestor.
      const { height, name } = await targets.nth(i).evaluate((el) => {
        let target: Element = el;
        if (getComputedStyle(el, "::after").position === "absolute") {
          let up = el.parentElement;
          while (up && getComputedStyle(up).position === "static") up = up.parentElement;
          if (up) target = up;
        }
        return {
          height: target.getBoundingClientRect().height,
          name: `${el.getAttribute("data-slot") ?? el.tagName}: ${el.textContent?.trim() ?? ""}`,
        };
      });
      expect(height, `target ${i} (${name})`).toBeGreaterThanOrEqual(44);
    }
    // Two decision buttons are never side by side: one per row, rows at least 12 px apart.
    const buttons = await main
      .locator('[data-slot="today-approval-rows"] > li button:not([data-slot$="-open"])')
      .evaluateAll((els) =>
        els.map((el) => el.getBoundingClientRect()).map((r): [number, number] => [r.top, r.bottom]),
      );
    for (let i = 1; i < buttons.length; i += 1) {
      const [top] = buttons[i] ?? [0];
      const [, bottom] = buttons[i - 1] ?? [0, 0];
      expect((top ?? 0) - (bottom ?? 0), `gap above button ${i}`).toBeGreaterThanOrEqual(12);
    }
  });

  test("installed: back closes the Approve all sheet, then leaves Today; nothing is approved", async ({
    page,
  }, info) => {
    test.skip(!isPhone(info), "the installed app is a phone");
    const ids = await routineDays(info);
    await runInstalled(page);
    await page.goto("/tasks");
    await hydrated(page);
    await page.goto("/today");
    await hydrated(page);
    await (await routineRow(page)).locator('[data-slot="routine-days-approve-all"]').click();
    const sheet = page.getByRole("alertdialog");
    await expect(sheet).toBeVisible();
    await expectBackStack(page, [{ closes: sheet, url: /\/today$/ }]);
    expect(await states(ids)).toEqual(["pending_review", "pending_review"]);
  });
});

test.describe("v4.7.2 Approvals → Attendance: Approve all on-time days, as on Today", () => {
  test.use({ storageState: storageStateFor("owner") });
  test.describe.configure({ mode: "serial" });

  // Today is a working day here: the global setup pins it (e2e/calendar.ts `pinWorkingDay`).
  test.beforeEach(async () => {
    await serviceUpdate("org_settings?org_id=not.is.null", { working_hours_on: true });
  });

  test.afterEach(async ({}, info) => {
    await hoursOff();
    for (const n of [1, 2] as const) await removeFixturePerson(who(info, n));
  });

  test("only the on-time days go together; an exception stays its own row; Undo sends nothing", async ({
    page,
  }, info) => {
    const ids = await routineDays(info);
    // An exception for the same person: yesterday's proposed absence. Never in the batch.
    const [first] = await serviceSelect<{ member_id: string }>(
      `attendance_days?id=eq.${ids[0]}&select=member_id`,
    );
    const exception = await serviceInsert<{ id: string }>("attendance_days", {
      member_id: first?.member_id,
      work_date: addISTDays(todayIST(), -1),
      state: "pending_review",
      final_status: "absent",
      proposed_by_system: true,
    });
    await openApprovals(page);
    const group = page.locator('[data-slot="approval-group"][data-group="attendance"]');
    // No plain "Approve all…": only the on-time days' own button (the Owner's Today rule), quiet as
    // everything on the page is (owner 22 Dec 2026).
    await expect(group.getByRole("button", { name: /^Approve all/ })).toHaveCount(0);
    const all = group.locator('[data-slot="routine-approve-all"]');
    await expect(all).toHaveText(/^Approve \d+ on time…$/);
    await expect(all).toHaveAttribute("data-variant", "ghost");
    const members = await serviceSelect<{ id: string; member_id: string }>(
      `attendance_days?id=in.(${ids.join(",")})&select=id,member_id`,
    );
    const memberOf = (n: 1 | 2) => members.find((day) => day.id === ids[n - 1])!.member_id;
    const exceptionRow = approvalRowOf(page, "attendance", memberOf(1)).filter({
      hasText: "Absent",
    });
    await expect(exceptionRow.getByRole("button", { name: "Approve" })).toBeVisible();

    // The same sheet as Today's: each person and their start time.
    await all.click();
    const sheet = page.getByRole("alertdialog");
    await expect(sheet).toContainText(/Approve \d+ attendance days\?/);
    const list = sheet.locator('[data-slot="routine-days-list"]');
    for (const n of [1, 2] as const) await expect(list.getByText(nameOf(info, n))).toBeVisible();
    await expect(list).toContainText("Started");
    await sheet.getByRole("button", { name: /^Approve \d+ days$/ }).click();
    await expect(sheet).toBeHidden();
    const rowOf = (n: 1 | 2) =>
      approvalRowOf(page, "attendance", memberOf(n)).filter({ hasNotText: "Absent" });
    await expect(rowOf(1)).toHaveAttribute("data-state", "approved");
    await expect(rowOf(2)).toHaveAttribute("data-state", "approved");
    await expect(exceptionRow).toHaveAttribute("data-state", "waiting");

    // Undo within the 6 s: back to waiting, and past the 6 s nothing was sent.
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(rowOf(1)).toHaveAttribute("data-state", "waiting");
    await page.waitForTimeout(6500);
    expect(await states([...ids, exception.id])).toEqual([
      "pending_review",
      "pending_review",
      "pending_review",
    ]);

    // Again, and the page goes to the background (the batch sends at once): the on-time days are
    // approved, each by its own call; the exception still waits.
    await all.click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: /^Approve \d+ days$/ })
      .click();
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect.poll(() => states(ids)).toEqual(["approved", "approved"]);
    expect(await states([exception.id])).toEqual(["pending_review"]);
  });

  test("sent, and the list not read again yet: the days are not offered once more", async ({
    page,
  }, info) => {
    const ids = await routineDays(info);
    await withoutLiveUpdates(page);
    await openApprovals(page);
    const all = page.locator('[data-slot="routine-approve-all"]');
    await all.click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: /^Approve \d+ days$/ })
      .click();
    const refresh = await holdNextRefresh(page, "/approvals");
    await expect.poll(() => states(ids), { timeout: 10_000 }).toEqual(["approved", "approved"]);
    await refresh.held;
    await expect(all).toBeDisabled();
    refresh.release();
    await expect(approvalRowOf(page, "attendance", await memberOfDay(ids[0]!))).toHaveCount(0);
  });

  test("installed: back closes the on-time Approve all sheet on Approvals; nothing is approved", async ({
    page,
  }, info) => {
    test.skip(!isPhone(info), "the installed app is a phone");
    const ids = await routineDays(info);
    await runInstalled(page);
    await page.goto("/today");
    await hydrated(page);
    await page.goto("/approvals");
    await hydrated(page);
    await page
      .locator(
        '[data-slot="approval-group"][data-group="attendance"] [data-slot="routine-approve-all"]',
      )
      .click();
    const sheet = page.getByRole("alertdialog");
    await expect(sheet).toBeVisible();
    await expectBackStack(page, [{ closes: sheet, url: /\/approvals$/ }]);
    expect(await states(ids)).toEqual(["pending_review", "pending_review"]);
  });
});
