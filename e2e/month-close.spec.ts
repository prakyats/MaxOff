import type { Locator, Page, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";
import {
  answerStartPrompt,
  expectBackStack,
  expectNoHorizontalScroll,
  expectSettled,
  holdReads,
  hydrated,
  memberIdOf,
  openBilling,
  ownSession,
  removeClientFixture,
  removeFixturePerson,
  removeMonthSnapshots,
  removeTasksTitled,
  rpcAs,
  rpcRefusedAs,
  runInstalled,
  serviceInsert,
  serviceSelect,
  serviceUpdate,
  storageStateFor,
  taskTypeId,
  USERS,
} from "./helpers";
import {
  addISTDays,
  formatIST,
  istDayStart,
  istInstant,
  systemClock,
  todayIST,
} from "../src/core/time";
import { monthReminderAction } from "../src/modules/revenue/domain/month-reminder";

/**
 * The Owner's close screen (v3.5 "Month close", U4; PRODUCT §4.13, WORKFLOWS §7): Revenue → an
 * ended month's "Close month" → what is still waiting → "Close ‹Month› with N things still
 * waiting" → its confirmation → "Closed 3 Oct · v1". An Admin reopens a deliverable of that month
 * (allowed: R2), the Owner sees it under "Changed since close" with who did it, and corrects it
 * with a note (v2); a second correction with nothing different is refused "Nothing changed.".
 * **Admins and Crew get the not-allowed page and learn nothing about the month** (PERMISSIONS
 * "Month close").
 *
 * A month is closed once for the whole organisation, so each project closes **its own** month,
 * months back where no other spec writes (desktop 3, 375 px 4, 430 px 5; the installed tests 6
 * and 7), opened again first and last (`removeMonthSnapshots`, fixtures only: production never
 * reopens a month). Each test makes a client of its own (named for the test and the project).
 */

const owner = USERS.owner;
const admin = USERS.admin;

const today = todayIST();
const thisMonth = `${today.slice(0, 8)}01`;
/** The first day of the month `back` months before this IST month. */
function monthsBack(back: number): string {
  let start = thisMonth;
  for (let step = 0; step < back; step += 1) start = `${addISTDays(start, -1).slice(0, 8)}01`;
  return start;
}
const longMonth = (start: string) => formatIST(istDayStart(start), "MMMM yyyy");
const shortMonth = (start: string) => formatIST(istDayStart(start), "MMMM");
const slug = (start: string) => start.slice(0, 7);
const closedToday = formatIST(istDayStart(today), "d MMM");

/** Each project's own month (a close is the organisation's, so the projects never share one). */
const OWN_MONTH: Record<string, number> = { desktop: 3, mobile: 4, "mobile-lg": 5 };
const INSTALLED_MONTH: Record<string, number> = { mobile: 6, "mobile-lg": 7 };
const ownMonth = (info: TestInfo, table: Record<string, number>) => {
  const back = table[info.project.name];
  expect(back, `a month of its own for ${info.project.name}`).toBeDefined();
  return monthsBack(back!);
};

const nameOf = (info: TestInfo, what: string) => `Close ${what} (${info.project.name})`;

/** The last day of the month starting `start`. */
function lastDay(start: string): string {
  const next = `${addISTDays(start, 40).slice(0, 8)}01`;
  return addISTDays(next, -1);
}

/**
 * A client with a priced month M: a retainer whose cycle of M (inserted by the service role, as
 * the billing and client-work specs make a past cycle) has two plan deliverables at ₹20,000 for
 * the month, one of them done. So M is priced (closeable), its undecided deliverable is waiting
 * (Carry decisions), and the done one has a value an Admin's reopen moves.
 */
async function closeFixture(name: string, month: string) {
  await removeClientFixture(name);
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  const client = await serviceInsert<{ id: string }>("clients", {
    org_id: org?.id,
    name,
    admin_id: await memberIdOf(admin.email),
  });
  await rpcAs(owner.email, owner.password, "client_activate", { client_id: client.id });
  const projectId = await rpcAs<string>(admin.email, admin.password, "project_create", {
    client_id: client.id,
    name: "Close reels",
    recurrence: "monthly",
    stages: [],
    items: ["Current reel"],
  });
  const cycle = await serviceInsert<{ id: string }>("project_cycles", {
    org_id: org?.id,
    project_id: projectId,
    period_start: month,
    period_end: lastDay(month),
    label: longMonth(month),
    generated_by: "schedule",
  });
  const items: Record<string, string> = {};
  for (const [position, title] of [
    ["a0", "Reel A"],
    ["a1", "Reel B"],
  ] as const) {
    const item = await serviceInsert<{ id: string }>("project_items", {
      org_id: org?.id,
      project_id: projectId,
      cycle_id: cycle.id,
      origin_cycle_id: cycle.id,
      title,
      position,
    });
    // Part of that month's plan (a row written outside the cycle's list counts as added).
    await serviceUpdate(`item_billing?item_id=eq.${item.id}`, { added: false });
    items[title] = item.id;
  }
  await rpcAs(owner.email, owner.password, "billing_set_cycle_amount", {
    cycle_id: cycle.id,
    amount: 20000,
  });
  await rpcAs(admin.email, admin.password, "item_mark_done", { item_id: items["Reel A"] });
  return { clientId: client.id, projectId, cycleId: cycle.id, items };
}

const screen = (page: Page) => page.locator('[data-slot="month-close"]');
const closeButton = (page: Page) => page.locator('[data-slot="month-close-button"]');
const closeDialog = (page: Page, month: string) =>
  page.getByRole("dialog", { name: `Close ${shortMonth(month)}?` });
const correctDialog = (page: Page, month: string) =>
  page.getByRole("dialog", { name: `Correct ${shortMonth(month)}` });

/** Revenue at month M, then its header's link to the close screen. */
async function openFromRevenue(page: Page, month: string, label: string | RegExp) {
  await page.goto(`/reports/revenue?month=${slug(month)}`);
  await hydrated(page);
  await expect(page.locator('[data-slot="revenue-month-label"]')).toHaveText(longMonth(month));
  const link = page.locator('[data-slot="revenue-close-link"]');
  await expect(link).toHaveText(label);
  await link.click();
  await expect(page).toHaveURL(new RegExp(`/reports/close/${slug(month)}$`));
  await hydrated(page);
  await expectSettled(page);
}

test.describe("the Owner closes and corrects a month", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("close with things waiting, Changed since close after an Admin's reopen, correct to v2, Nothing changed", async ({
    page,
  }, info) => {
    const month = ownMonth(info, OWN_MONTH);
    const client = nameOf(info, "flow");
    await removeMonthSnapshots(month);
    const made = await closeFixture(client, month);
    try {
      // This month has no link (it hasn't ended); an ended month says "Close month".
      await page.goto("/reports/revenue");
      await hydrated(page);
      await expect(page.locator('[data-slot="revenue-close-link"]')).toHaveCount(0);
      await openFromRevenue(page, month, "Close month");

      // The waiting list: counts in plain words, each opening where it is settled; no amount.
      await expect(page.getByRole("heading", { name: "Month close", level: 1 })).toBeVisible();
      await expect(page.locator('[data-slot="month-close-month"]')).toHaveText(longMonth(month));
      await expect(screen(page)).toHaveAttribute("data-state", "open");
      const carry = page.locator(
        '[data-slot="month-close-waiting-row"][data-kind="carryDecisions"]',
      );
      await expect(carry).toContainText("Carry decisions");
      await expect(carry).toContainText("Ended cycles with deliverables");
      await expect(carry).toHaveAttribute("href", "/clients/items/decide");
      const count = Number(
        await carry.locator('[data-slot="month-close-waiting-count"]').textContent(),
      );
      expect(count).toBeGreaterThanOrEqual(1);
      await expect(page.locator('[data-slot="month-close-not-blocking"]')).toBeVisible();
      await expect(page.locator('[data-slot="month-close-waiting"]')).not.toContainText("₹");
      await expect(closeButton(page)).toHaveText(
        new RegExp(`^Close ${shortMonth(month)} with \\d+ things? still waiting$`),
      );
      await expectNoHorizontalScroll(page);

      // Close: the confirmation, then Closed ‹today› · v1 and nothing moved yet.
      await closeButton(page).click();
      const confirm = closeDialog(page, month);
      await expect(confirm).toBeVisible();
      await expect(confirm.locator('[data-slot="month-close-dialog-later"]')).toHaveText(
        `Work due after ${formatIST(istDayStart(lastDay(month)), "d MMM")} stays in its own month.`,
      );
      await expect(confirm.locator('[data-slot="month-close-dialog-waiting"]')).toContainText(
        "still waiting",
      );
      await confirm
        .getByRole("button", { name: `Close ${shortMonth(month)}`, exact: true })
        .click();
      await expect(confirm).toBeHidden();
      await expect(screen(page)).toHaveAttribute("data-state", "closed");
      await expect(page.locator('[data-slot="month-close-closed"]')).toHaveText(
        `Closed ${closedToday} · v1`,
      );
      await expect(page.locator('[data-slot="month-close-version"]')).toHaveText(
        new RegExp(`^v1 · Closed ${closedToday}`),
      );
      await expect(page.locator('[data-slot="month-close-unchanged"]')).toContainText(
        "Nothing has moved.",
      );
      await expect(closeButton(page)).toHaveCount(0);

      // An Admin reopens the month's done deliverable (allowed after a close, R2).
      await rpcAs(admin.email, admin.password, "item_reopen", {
        item_id: made.items["Reel A"],
        reason: "Needs another pass",
      });
      const [adminRow] = await serviceSelect<{ full_name: string }>(
        `members?email=eq.${encodeURIComponent(admin.email)}&select=full_name`,
      );
      await page.reload();
      await hydrated(page);
      await expectSettled(page);
      await expectNoHorizontalScroll(page);
      const reel = page.locator('[data-slot="month-close-change"]', { hasText: "Reel A" });
      await expect(reel).toContainText("Reel A · Close reels");
      await expect(reel.locator('[data-slot="month-close-change-detail"]')).toHaveText(
        `Reopened by ${adminRow?.full_name}`,
      );
      await expect(
        reel.locator('[data-slot="month-close-change-figure"]', { hasText: "Achieved" }),
      ).toHaveText(/^Achieved ₹[\d,]+ → ₹0$/);
      // The cycle's own line moved too: no cause there, so no name; its amount stayed, so
      // "Figures changed", not "Amount changed".
      const cycleLine = page.locator('[data-slot="month-close-change"]', {
        hasText: `Close reels · ${client}`,
      });
      await expect(cycleLine.locator('[data-slot="month-close-change-detail"]')).toHaveText(
        "Figures changed",
      );
      // The month's totals that moved sit in one "Month total" row.
      const total = page.locator('[data-slot="month-close-total"]');
      await expect(total).toHaveCount(1);
      await expect(total).toContainText("Month total");
      await expect(
        total.locator('[data-slot="month-close-total-figure"]', { hasText: "Achieved" }),
      ).toHaveText(/^Achieved ₹[\d,]+ → ₹[\d,]+$/);
      // Still the saved report: the header still says v1.
      await expect(page.locator('[data-slot="month-close-closed"]')).toHaveText(
        `Closed ${closedToday} · v1`,
      );

      // Correct: the differences, the note's rule said inline, then v2 with the note.
      await page.locator('[data-slot="month-correct-button"]').click();
      const correct = correctDialog(page, month);
      await expect(correct).toBeVisible();
      await expect(
        correct.locator('[data-slot="month-close-change"]', { hasText: "Reel A" }),
      ).toBeVisible();
      const note = correct.getByRole("textbox", { name: "Why you're correcting it" });
      await note.fill("  too short ");
      await correct.getByRole("button", { name: "Save version 2" }).click();
      await expect(correct.locator('[data-slot="field-error"]')).toHaveText(
        "Write a note of 10 to 500 characters.",
      );
      await expect(note).toHaveAttribute("aria-invalid", "true");
      await expect(correct).toBeVisible();
      const reason = "Reel A was reopened after the close.";
      await note.fill(reason);
      await expect(correct.locator('[data-slot="field-error"]')).toHaveCount(0);
      await correct.getByRole("button", { name: "Save version 2" }).click();
      await expect(correct).toBeHidden();
      await expect(page.locator('[data-slot="month-close-closed"]')).toHaveText(
        `Closed ${closedToday} · v2`,
      );
      await expect(page.locator('[data-slot="month-close-version"]').first()).toContainText(
        `v2 · Corrected ${closedToday}`,
      );
      await expect(page.locator('[data-slot="month-close-version-note"]')).toHaveText(
        `Corrected: ${reason}`,
      );
      await expect(page.locator('[data-slot="month-close-unchanged"]')).toBeVisible();

      // Nothing different now: the function's refusal is said in the sheet, nothing is saved.
      await page.locator('[data-slot="month-correct-button"]').click();
      const again = correctDialog(page, month);
      await again
        .getByRole("textbox", { name: "Why you're correcting it" })
        .fill("Checking once more after the fix.");
      await again.getByRole("button", { name: "Save version 3" }).click();
      await expect(again.locator('[data-slot="form-alert"]')).toHaveText("Nothing changed.");
      await expect(again).toBeVisible();
      await again.getByRole("button", { name: "Cancel" }).click();
      await expect(again).toBeHidden();
      const versions = await serviceSelect<{ version: number }>(
        `month_snapshots?month=eq.${month}&select=version&order=version`,
      );
      expect(versions.map((row) => row.version)).toEqual([1, 2]);

      // Revenue's header now names the close; the header's back returns there (a sheet closed by
      // its own button leaves a spent entry, ARCHITECTURE §14.2, so the history back is the
      // installed test's, below).
      await page.locator('[data-slot="page-back"]:visible').click();
      await expect(page).toHaveURL(new RegExp(`/reports/revenue\\?month=${slug(month)}$`));
      await hydrated(page);
      await expect(page.locator('[data-slot="revenue-close-link"]')).toHaveText(
        `Closed ${closedToday} · v2`,
      );
    } finally {
      await removeMonthSnapshots(month);
      await removeClientFixture(client);
    }
  });

  test("a month that cannot be closed says why and has no button; a read that fails says so", async ({
    page,
  }) => {
    // This month has not ended.
    await page.goto(`/reports/close/${slug(thisMonth)}`);
    await hydrated(page);
    await expect(screen(page)).toHaveAttribute("data-state", "cannot");
    await expect(page.locator('[data-slot="month-close-reason"]')).toContainText(
      `${longMonth(thisMonth)} hasn't ended yet.`,
    );
    await expect(closeButton(page)).toHaveCount(0);
    // Long before anything was priced.
    await page.goto("/reports/close/2019-01");
    await hydrated(page);
    await expect(page.locator('[data-slot="month-close-reason"]')).toContainText(
      "Nothing to close.",
    );
    await expect(closeButton(page)).toHaveCount(0);
    // Not a month at all.
    await page.goto("/reports/close/2019-13");
    await expect(page.getByText("Page not found")).toBeVisible();
    await expect(screen(page)).toHaveCount(0);

    // The read fails (answered with an error at the proxy, for this test's own session).
    const session = await ownSession(page, owner.email, owner.password);
    const failing = await holdReads("/rest/v1/rpc/month_close_read", session, "jwt-expired");
    try {
      await page.goto(`/reports/close/${slug(monthsBack(9))}`);
      await hydrated(page);
      await expect(page.locator('[data-slot="month-close-error"]')).toContainText(
        "This month couldn't load.",
      );
      await expect(page.getByRole("heading", { name: "Month close", level: 1 })).toBeVisible();
      failing.release();
      await expect.poll(() => failing.active(), { message: "the read answers again" }).toBe(0);
      await page.getByRole("button", { name: "Try again" }).click();
      await expect(page.locator('[data-slot="month-close-error"]')).toHaveCount(0);
      await expect(page.locator('[data-slot="month-close-month"]')).toHaveText(
        longMonth(monthsBack(9)),
      );
    } finally {
      failing.release();
    }
  });
});

/** U5: each project's own month for the closed month on Revenue (none of the months above). */
const REVENUE_MONTH: Record<string, number> = { desktop: 8, mobile: 10, "mobile-lg": 11 };

test.describe("a closed month on the Revenue page (U5)", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("the saved figures after an Admin's change, Changed since close, billing at close and now, the money sheet's line", async ({
    page,
    browser,
  }, info) => {
    const month = ownMonth(info, REVENUE_MONTH);
    const client = nameOf(info, "revenue");
    await removeMonthSnapshots(month);
    const made = await closeFixture(client, month);
    // A deliverable added on top of the month's plan, not priced yet: its price sheet is a money sheet.
    const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
    await serviceInsert("project_items", {
      org_id: org?.id,
      project_id: made.projectId,
      cycle_id: made.cycleId,
      origin_cycle_id: made.cycleId,
      title: "Extra poster",
      position: "b0",
    });
    const projectPage = `/clients/${made.clientId}/projects/${made.projectId}?cycle=${made.cycleId}`;
    const card = page.locator('[data-slot="revenue-client"]', { hasText: client });
    // v3.12 (owner 8 Dec): a By client row opens the client's lines in a sheet.
    const lines = page.getByRole("dialog", { name: client });
    const line = lines.locator('[data-slot="revenue-line"]');
    const openLines = async () => {
      await card.click();
      await expect(lines).toBeVisible();
    };
    const closeLines = async () => {
      await page.keyboard.press("Escape");
      await expect(lines).toBeHidden();
    };
    const changed = page.locator('[data-slot="revenue-changed"]');
    const closedLine = `${shortMonth(month)} is closed. Its report changes only when you correct it.`;
    const priceSheet = page.getByRole("dialog", { name: "Set the price" });
    const priceRow = page.locator('[data-slot="billing-added-row"]', { hasText: "Extra poster" });
    // v2.5's sheets (advisor, v3.5): Adjust and Set value change the line's figures, Mark billed not.
    const adjustSheet = page.getByRole("dialog", { name: "Adjust achieved" });
    const adjustButton = page
      .locator('[data-slot="billing-adjust"]')
      .getByRole("button", { name: "Adjust achieved" });
    try {
      // Before the close: the money sheet has no closed line, and Revenue reads live.
      await page.goto(projectPage);
      await hydrated(page);
      await openBilling(page);
      await priceRow.getByRole("button", { name: "Set price of Extra poster" }).click();
      await expect(priceSheet).toBeVisible();
      await expect(priceSheet.locator('[data-slot="billing-closed-month"]')).toBeHidden();
      await priceSheet.getByRole("button", { name: "Cancel" }).click();
      await expect(priceSheet).toBeHidden();
      await adjustButton.click();
      await expect(adjustSheet).toBeVisible();
      await expect(adjustSheet.locator('[data-slot="billing-closed-month"]')).toBeHidden();
      await adjustSheet.getByRole("button", { name: "Cancel" }).click();
      await expect(adjustSheet).toBeHidden();
      await page.goto(`/reports/revenue?month=${slug(month)}`);
      await hydrated(page);
      await expect(page.locator('[data-slot="revenue"]')).not.toHaveAttribute("data-closed");
      // v2.5's Billed mark is on every line; an open month has nothing "at close".
      await openLines();
      await expect(line.locator('[data-slot="revenue-line-billing"]')).toHaveText("Not billed");
      await expect(line.locator('[data-slot="revenue-line-billing-at-close"]')).toHaveCount(0);
      await closeLines();
      // Its row in "Last 6 months" says it is not closed yet, in amber (the locked design, page 11).
      const monthRow = page
        .locator('[data-slot="revenue-month-row"]')
        .filter({ hasText: longMonth(month) });
      await expect(monthRow.locator('[data-slot="revenue-month-state"]')).toHaveText("Not closed");
      await expect(monthRow.locator('[data-slot="revenue-month-state"]')).toHaveAttribute(
        "data-state",
        "not-closed",
      );

      // Closed: the saved figures, one billing status, nothing moved.
      expect(await rpcAs<number>(owner.email, owner.password, "month_close", { month })).toBe(1);
      await page.reload();
      await hydrated(page);
      await expectSettled(page);
      await expect(page.locator('[data-slot="revenue"]')).toHaveAttribute("data-closed", "");
      await expect(page.locator('[data-slot="revenue-close-link"]')).toHaveText(
        `Closed ${closedToday} · v1`,
      );
      await expect(monthRow.locator('[data-slot="revenue-month-state"]')).toHaveText(
        `Closed ${closedToday} · v1`,
      );
      await openLines();
      await expect(line.locator('[data-slot="revenue-line-figure"]')).toHaveText("₹20,000");
      await expect(line.locator('[data-slot="revenue-line-achieved"]')).toHaveText(
        "₹10,000 achieved",
      );
      await expect(line.locator('[data-slot="revenue-line-billing"]')).toHaveText("Not billed");
      await expect(line.locator('[data-slot="revenue-line-billing-at-close"]')).toHaveCount(0);
      await closeLines();
      await expect(changed).toHaveCount(0);
      await expectNoHorizontalScroll(page);

      // An Admin reopens the done deliverable: the page still shows the saved report, and says
      // that the live figures moved.
      await rpcAs(admin.email, admin.password, "item_reopen", {
        item_id: made.items["Reel A"],
        reason: "Needs another pass",
      });
      // The Owner marks the month's cycle billed after the close.
      await rpcAs(owner.email, owner.password, "billing_mark", {
        cycle_ids: [made.cycleId],
        billed: true,
        billed_on: null,
        note: null,
      });
      await page.reload();
      await hydrated(page);
      await expectSettled(page);
      await openLines();
      await expect(line.locator('[data-slot="revenue-line-achieved"]')).toHaveText(
        "₹10,000 achieved",
      );
      // The Billed mark now (v2.5's), with the status at close beside it since they differ.
      await expect(line.locator('[data-slot="revenue-line-billing"]')).toHaveText(
        `Billed ${closedToday} · Not billed at close`,
      );
      await expect(line.locator('[data-slot="revenue-line-billing-at-close"]')).toHaveText(
        "· Not billed at close",
      );
      await closeLines();
      await expect(changed).toHaveText("Changed since close · See Month close");
      await expect(changed).toHaveAttribute("href", `/reports/close/${slug(month)}`);
      const [stored] = await serviceSelect<{ version: number }>(
        `month_snapshots?month=eq.${month}&select=version`,
      );
      expect(stored?.version, "the snapshot is not touched").toBe(1);
      await expectNoHorizontalScroll(page);
      await changed.click();
      await expect(page).toHaveURL(new RegExp(`/reports/close/${slug(month)}$`));
      await hydrated(page);
      await expect(page.locator('[data-slot="month-close-change"]').first()).toBeVisible();

      // The money sheet of a closed month says so, and saving still works.
      await page.goto(projectPage);
      await hydrated(page);
      await openBilling(page);
      await priceRow.getByRole("button", { name: "Set price of Extra poster" }).click();
      await expect(priceSheet.locator('[data-slot="billing-closed-month"]')).toHaveText(closedLine);
      await expectNoHorizontalScroll(page);
      await priceSheet.getByLabel("Price (₹)").fill("5000");
      await priceSheet.getByRole("button", { name: "Save price" }).click();
      await expect(priceSheet).toBeHidden();
      await expect(priceRow.locator('[data-slot="billing-price"]')).toHaveText("₹5,000");
      // Adjust and a planned deliverable's Set value say it too; a billing mark changes no figure
      // and does not (decision 10 applied to v2.5's sheets).
      await adjustButton.click();
      await expect(adjustSheet.locator('[data-slot="billing-closed-month"]')).toHaveText(
        closedLine,
      );
      await adjustSheet.getByRole("button", { name: "Cancel" }).click();
      await expect(adjustSheet).toBeHidden();
      const planned = page.locator('[data-slot="billing-planned"]');
      await planned.locator('[data-slot="billing-planned-toggle"]').click();
      await planned.getByRole("button", { name: "Set value of Reel B" }).click();
      const valueSheet = page.getByRole("dialog", { name: "Set the value" });
      await expect(valueSheet.locator('[data-slot="billing-closed-month"]')).toHaveText(closedLine);
      await expectNoHorizontalScroll(page);
      await valueSheet.getByRole("button", { name: "Cancel" }).click();
      await expect(valueSheet).toBeHidden();
      await page
        .locator('[data-slot="billing-billed"]')
        .getByRole("button", { name: "Mark not billed" })
        .click();
      const notBilledSheet = page.getByRole("dialog", { name: "Mark not billed" });
      await expect(notBilledSheet).toBeVisible();
      await expect(notBilledSheet.locator('[data-slot="billing-closed-month"]')).toBeHidden();
      await notBilledSheet.getByRole("button", { name: "Cancel" }).click();
      await expect(notBilledSheet).toBeHidden();
      // A retainer's "Change the amount" applies from the current cycle on (billing_set_project
      // writes the cycles ending today or later), never the closed month the page shows: the
      // sheet names that month and says nothing of the close (v3.5 walk, step 18), and saving leaves
      // the closed month's own amount and its saved report as they were.
      await rpcAs(owner.email, owner.password, "billing_set_project", {
        project_id: made.projectId,
        amount: 30000,
        set_amount: true,
        category: null,
      });
      await page.goto(projectPage);
      await hydrated(page);
      await openBilling(page);
      await page
        .locator('[data-slot="billing-amount"]')
        .getByRole("button", { name: "Change the amount" })
        .click();
      const amountSheet = page.getByRole("dialog", { name: "Change the amount" });
      await expect(amountSheet).toContainText(
        `Applies from ${formatIST(istDayStart(`${today.slice(0, 8)}01`), "MMMM")} on. Earlier months keep their amount.`,
      );
      // The sheet's closed line is a live region kept in place, hidden and empty when there is none.
      await expect(amountSheet.locator('[data-slot="billing-closed-month"]')).toBeHidden();
      await expect(amountSheet.locator('[data-slot="billing-closed-month"]')).toHaveText("");
      await amountSheet.getByLabel("Amount per month (₹)").fill("35000");
      await amountSheet.getByRole("button", { name: "Save amount" }).click();
      await expect(amountSheet).toBeHidden();
      const [cycleBilling] = await serviceSelect<{ cycle_amount: number | string }>(
        `cycle_billing?cycle_id=eq.${made.cycleId}&select=cycle_amount`,
      );
      expect(Number(cycleBilling?.cycle_amount), "the closed month's amount is unchanged").toBe(
        20000,
      );
      const snapshots = await serviceSelect<{ version: number }>(
        `month_snapshots?month=eq.${month}&select=version`,
      );
      expect(
        snapshots.map((row) => row.version),
        "its saved report is not touched",
      ).toEqual([1]);
      // Revenue still shows the saved Potential.
      await page.goto(`/reports/revenue?month=${slug(month)}`);
      await hydrated(page);
      await openLines();
      await expect(line.locator('[data-slot="revenue-line-figure"]')).toHaveText("₹20,000");
      await closeLines();
      await expect(changed).toBeVisible();

      // The client's Admin opens the same project: no Billing, no word of the close.
      const context = await browser.newContext({ storageState: storageStateFor("admin") });
      try {
        const adminPage = await context.newPage();
        for (const headers of [undefined, { RSC: "1" }]) {
          const answer = await adminPage.request.get(projectPage, {
            ...(headers ? { headers } : {}),
          });
          expect(answer.ok()).toBe(true);
          const body = await answer.text();
          for (const secret of [
            "is closed",
            "Closed ",
            "billing-closed-month",
            "project-billing",
          ]) {
            expect(body.includes(secret), `the Admin's answer holds no "${secret}"`).toBe(false);
          }
        }
        await adminPage.goto(`/reports/revenue?month=${slug(month)}`);
        await expect(adminPage).toHaveURL(/\/forbidden/);
      } finally {
        await context.close();
      }
    } finally {
      await removeMonthSnapshots(month);
      await removeClientFixture(client);
    }
  });
});

test.describe("installed: the close screen (§14.2)", () => {
  test.skip(({ isMobile }) => !isMobile, "the installed app is a phone");
  test.use({ storageState: storageStateFor("owner") });

  test("back closes the confirmation and the correction, then returns to Revenue, then Today", async ({
    page,
  }, info) => {
    const month = ownMonth(info, INSTALLED_MONTH);
    const client = nameOf(info, "installed");
    await removeMonthSnapshots(month);
    await closeFixture(client, month);
    try {
      await runInstalled(page);
      await page.goto("/today");
      await hydrated(page);
      await openFromRevenue(page, month, "Close month");

      // The confirmation is a bottom sheet; back closes it and stays on the close screen.
      await closeButton(page).click();
      const confirm = closeDialog(page, month);
      await expect(confirm).toBeVisible();
      const box = await confirm.boundingBox();
      const viewport = page.viewportSize();
      expect(Math.round((box?.y ?? 0) + (box?.height ?? 0))).toBeGreaterThanOrEqual(
        (viewport?.height ?? 0) - 2,
      );
      await expectBackStack(page, [
        { closes: confirm, url: new RegExp(`/reports/close/${slug(month)}$`) },
      ]);

      // Close for real, then the correction's sheet: back closes it too.
      await closeButton(page).click();
      await closeDialog(page, month)
        .getByRole("button", { name: `Close ${shortMonth(month)}`, exact: true })
        .click();
      await expect(screen(page)).toHaveAttribute("data-state", "closed");
      await page.locator('[data-slot="month-correct-button"]').click();
      const correct = correctDialog(page, month);
      await expect(correct).toBeVisible();
      await expectBackStack(page, [
        { closes: correct, url: new RegExp(`/reports/close/${slug(month)}$`) },
        { url: new RegExp(`/reports/revenue\\?month=${slug(month)}$`) },
        { url: /\/today$/ },
      ]);
    } finally {
      await removeMonthSnapshots(month);
      await removeClientFixture(client);
    }
  });
});

/**
 * A closed month stays as it was closed (owner 22 Dec 2026): Month, Tasks by person and Client work
 * show the rows the close saved, and a line with the month's name says so and opens the close
 * screen. Each project's own months, further back than any above.
 */
const REPORTS_MONTH: Record<string, number> = { desktop: 15, mobile: 16, "mobile-lg": 17 };
const REPORTS_BACK_MONTH: Record<string, number> = { mobile: 18, "mobile-lg": 19 };
/** Two years back, the pager's end: before any amount a spec sets, so it can never be closed. */
const UNPRICED_MONTH = 23;

/**
 * The three pages at a month, what each calls itself, and the words its header has only while its
 * figures are live (an open month's page reads as it always did; Tasks by person has none).
 */
const reportsAt = (month: string) => [
  { name: "Month", path: `/reports/month?month=${slug(month)}`, live: "IST month, live:" },
  { name: "Tasks by person", path: `/reports/people?period=month&at=${month}`, live: null },
  {
    name: "Client work",
    path: `/reports/client-work?period=month&at=${month}`,
    live: "on hold now.",
  },
];
/** The page's header says `live` on an open month, and not on a closed one. */
async function expectHeader(page: Page, live: string | null, closed: boolean) {
  const header = page.locator('[data-slot="page-header"]');
  if (live === null) await expect(header).toContainText("Days and leave are on Month.");
  else if (closed) await expect(header).not.toContainText(live);
  else await expect(header).toContainText(live);
}
const closedLink = (page: Page) => page.locator('[data-slot="closed-month-link"]');
/** The row with the month's name and its arrows. */
const pager = (page: Page) =>
  page.locator('[data-slot="leave-pager"], [data-slot="report-period"] > div').last();

/**
 * `closeFixture`'s client, and a Crew member of that month only (they joined on its 1st and left
 * on its last day, so no other month's team holds them): one day worked, one still waiting for the
 * Owner, one task handed in on time and one never handed in.
 */
async function reportsFixture(info: TestInfo, what: string, month: string) {
  const client = nameOf(info, what);
  const email = `closed-${what}-${info.project.name}@maxoff.local`;
  const person = `Nila ${what} (${info.project.name})`;
  // The project in brackets: the clean-up goes by the start of the title, and "mobile" starts
  // "mobile-lg".
  const task = `Closed ${what} (${info.project.name})`;
  const remove = async () => {
    await removeMonthSnapshots(month);
    await removeTasksTitled(task);
    await removeFixturePerson(email);
    await removeClientFixture(client);
  };
  await remove();
  const made = await closeFixture(client, month);
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  const ownerId = await memberIdOf(owner.email);
  const on = (day: number, time: string) => istInstant(addISTDays(month, day - 1), time);
  const { id: memberId } = await serviceInsert<{ id: string }>("members", {
    id: crypto.randomUUID(),
    org_id: org?.id,
    full_name: person,
    email,
    role: "staff",
    status: "deactivated",
    engagement: "permanent",
    joined_at: on(1, "09:00"),
    deactivated_at: istInstant(lastDay(month), "18:00"),
  });
  const decided = { state: "approved", final_status: "present", decided_by: ownerId };
  await serviceInsert("attendance_days", {
    member_id: memberId,
    work_date: addISTDays(month, 9),
    is_day_off: false,
    decided_at: on(11, "10:00"),
    ...decided,
  });
  const waiting = await serviceInsert<{ id: string }>("attendance_days", {
    member_id: memberId,
    work_date: addISTDays(month, 10),
    is_day_off: false,
    state: "pending_review",
    submitted_choice: "present",
  });
  const taskOf = async (title: string, fields: Record<string, unknown>) => {
    const { id } = await serviceInsert<{ id: string }>("tasks", {
      org_id: org?.id,
      title,
      task_type_id: await taskTypeId("Normal"),
      primary_owner_id: memberId,
      created_by: ownerId,
      ...fields,
    });
    await serviceInsert("task_assignees", {
      task_id: id,
      member_id: memberId,
      is_primary: true,
      assigned_at: on(9, "10:00"),
    });
    return id;
  };
  const taskId = await taskOf(task, {
    due_at: on(15, "18:00"),
    state: "completed",
    completed_at: on(14, "12:00"),
  });
  await serviceInsert("task_submissions", {
    task_id: taskId,
    submitted_by: memberId,
    at: on(13, "10:00"),
    version: 1,
  });
  const lateTask = `${task} never handed in`;
  const lateId = await taskOf(lateTask, { due_at: on(20, "18:00"), state: "in_progress" });
  return {
    client,
    person,
    lateTask,
    remove,
    /**
     * What moves each page after the close: the day decided, the one task opened again and the
     * other cancelled, and Reel A opened again.
     */
    async move() {
      await serviceUpdate(`attendance_days?id=eq.${waiting.id}`, {
        decided_at: systemClock().toISOString(),
        ...decided,
      });
      await serviceUpdate(`tasks?id=eq.${taskId}`, { state: "in_progress", completed_at: null });
      await serviceUpdate(`tasks?id=eq.${lateId}`, {
        state: "cancelled",
        cancelled_at: systemClock().toISOString(),
        cancelled_reason: "Not needed any more",
      });
      await rpcAs(admin.email, admin.password, "item_reopen", {
        item_id: made.items["Reel A"],
        reason: "Needs another pass",
      });
    },
  };
}

test.describe("a closed month on Month, Tasks by person and Client work", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("the saved figures stay until it is corrected; the line opens the close screen, whose Back returns", async ({
    page,
    isMobile,
  }, info) => {
    const month = ownMonth(info, REPORTS_MONTH);
    const made = await reportsFixture(info, "reports", month);
    const [team, people, clientWork] = reportsAt(month);
    const lateTask = page.locator('[data-slot="delay-row"]').filter({ hasText: made.lateTask });
    /** Each page, the fixture's own row on it, and what else a closed month says there. */
    const pages: {
      name: string;
      path: string;
      live: string | null;
      row: Locator;
      closed?: () => Promise<void>;
    }[] = [
      {
        ...team!,
        row: page.locator('[data-slot="team-month-row"]').filter({ hasText: made.person }),
        closed: async () => {
          await expect(page.locator('[data-slot="team-month-waiting-words"]')).toHaveText(
            "1 day not decided at close",
          );
          // The way to Approvals stays, as on an open month.
          await expect(page.locator('[data-slot="team-month-waiting"]')).toHaveAttribute(
            "href",
            /^\/approvals(\?|$)/,
          );
        },
      },
      {
        ...people!,
        row: page.locator('[data-slot="person-row"]').filter({ hasText: made.person }),
        closed: async () => {
          await expect(page.locator('[data-slot="late-counts"]')).toContainText("overdue at close");
          await expect(lateTask).toContainText(/overdue \d+ days/);
        },
      },
      {
        ...clientWork!,
        row: page.locator('[data-slot="by-client-row"]').filter({ hasText: made.client }),
      },
      {
        ...clientWork!,
        path: `${clientWork!.path}&view=admin`,
        row: page.locator('[data-slot="admin-work-client"]').filter({ hasText: made.client }),
      },
    ];
    /** All a row says on this screen: its words and figures, and its days' colours. */
    const says = async (row: Locator) => {
      const days = await row
        .locator("[data-day-strip] > i")
        .evaluateAll((cells) => cells.map((cell) => cell.getAttribute("data-status")).join(" "));
      return `${(await row.innerText()).replace(/\s+/g, " ").trim()} ${days}`.trim();
    };
    const open = async (path: string) => {
      await page.goto(path);
      await hydrated(page);
      await expectSettled(page);
    };
    try {
      // Before the close: no line, and what each page says then.
      const before: Record<string, { row: string; height: number }> = {};
      for (const { path, live, row } of pages) {
        await open(path);
        await expect(closedLink(page)).toHaveCount(0);
        await expectHeader(page, live, false);
        before[path] = {
          row: await says(row),
          height: (await pager(page).boundingBox())?.height ?? 0,
        };
      }

      // Closed, then things of that month move. The pages do not.
      expect(await rpcAs<number>(owner.email, owner.password, "month_close", { month })).toBe(1);
      await made.move();
      for (const { name, path, live, row, closed } of pages) {
        await open(path);
        expect(await says(row), `${path} as it was closed`).toBe(before[path]?.row);
        await expectHeader(page, live, true);
        await closed?.();
        const link = closedLink(page);
        await expect(link).toHaveText(`Closed ${closedToday} · saved figures`);
        await expectNoHorizontalScroll(page);
        // The page does not grow for the line; on a phone the whole middle of the row is its tap.
        expect((await pager(page).boundingBox())?.height, path).toBe(before[path]?.height);
        const middle = (await link.locator("xpath=..").boundingBox())!;
        if (isMobile) {
          expect(middle.height).toBeGreaterThanOrEqual(44);
          await page.mouse.click(middle.x + middle.width / 2, middle.y + 4);
        } else {
          await link.click();
        }
        await expect(page).toHaveURL(new RegExp(`/reports/close/${slug(month)}$`));
        await hydrated(page);
        const back = page.locator('[data-slot="page-back"]:visible');
        await expect(back).toHaveAccessibleName(isMobile ? `Back to ${name}` : name);
        await back.click();
        await expect(page).toHaveURL(new RegExp(`${path.replace("?", "\\?")}$`));
        await expect(closedLink(page)).toBeVisible();
      }
      // A custom range is always today's, the closed month's own dates included.
      await open(`/reports/people?from=${month}&to=${lastDay(month)}`);
      await expect(closedLink(page)).toHaveCount(0);
      expect(await says(pages[1]!.row)).not.toBe(before[pages[1]!.path]?.row);
      await expect(lateTask).toHaveCount(0);

      // Who moved, before the revenue lines, on the close screen and in the correction.
      await open(`/reports/close/${slug(month)}`);
      const moved = {
        team: ["Month", "Nila"],
        people: ["Tasks by person", "Nila"],
        client_work: ["Client work", made.client],
      };
      const expectMoved = async (scope: Locator | Page) => {
        for (const [report, [name, who]] of Object.entries(moved)) {
          const row = scope.locator(`[data-slot="month-close-report"][data-report="${report}"]`);
          await expect(row).toContainText(name!);
          await expect(row).toContainText(who!);
          await expect(row).not.toContainText("₹");
        }
      };
      await expectMoved(page);
      await expectNoHorizontalScroll(page);
      await page.locator('[data-slot="month-correct-button"]').click();
      const correct = correctDialog(page, month);
      await expectMoved(correct);
      await correct
        .getByRole("textbox", { name: "Why you're correcting it" })
        .fill("A day decided, a task and a reel opened again, a task cancelled.");
      await correct.getByRole("button", { name: "Save version 2" }).click();
      await expect(correct).toBeHidden();
      await expect(page.locator('[data-slot="month-close-unchanged"]')).toContainText(
        "Every report is as it was saved.",
      );

      // Corrected: the line says that day, and each page the figures of today.
      for (const { path, live, row } of pages) {
        await open(path);
        await expect(closedLink(page)).toHaveText(`Corrected ${closedToday} · saved figures`);
        await expectHeader(page, live, true);
        expect(await says(row), `${path} moved with the correction`).not.toBe(before[path]?.row);
        if (!isMobile) continue;
        // At 200% text the line wraps inside the row, never cut.
        await page.evaluate(() => {
          document.documentElement.style.fontSize = "200%";
        });
        const cut = await closedLink(page).evaluate(
          (link) => link.scrollWidth > link.clientWidth || link.scrollHeight > link.clientHeight,
        );
        expect(cut, `${path}: no word of the line is cut`).toBe(false);
        // A By Admin card's own "2 deliverables in April 2025" does not wrap at this size, on any
        // month (IDEAS, 22 Dec 2026).
        if (!path.includes("view=admin")) await expectNoHorizontalScroll(page);
      }
    } finally {
      await made.remove();
    }
  });

  test("a month from before the first amount has no line and reads as before", async ({ page }) => {
    const month = monthsBack(UNPRICED_MONTH);
    expect(
      await rpcAs(owner.email, owner.password, "month_saved_report", { month, report: "team" }),
      "it was never closed",
    ).toBeNull();
    for (const { name, path, live } of reportsAt(month)) {
      await page.goto(path);
      await hydrated(page);
      await expectSettled(page);
      await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
      await expectHeader(page, live, false);
      await expect(pager(page)).toContainText(longMonth(month));
      await expect(pager(page)).not.toContainText(/closed|figures/i);
      await expect(closedLink(page)).toHaveCount(0);
      await expectNoHorizontalScroll(page);
    }
  });
});

test.describe("installed: a closed month's line (§14.2)", () => {
  test.skip(({ isMobile }) => !isMobile, "the installed app is a phone");
  test.use({ storageState: storageStateFor("owner") });

  test("back returns from the close screen to each report, then Today", async ({ page }, info) => {
    const month = ownMonth(info, REPORTS_BACK_MONTH);
    const client = nameOf(info, "reports back");
    await removeMonthSnapshots(month);
    await closeFixture(client, month);
    try {
      await rpcAs(owner.email, owner.password, "month_close", { month });
      await runInstalled(page);
      for (const { path } of reportsAt(month)) {
        await page.goto("/today");
        await hydrated(page);
        await page.goto(path);
        await hydrated(page);
        await expectSettled(page);
        await closedLink(page).click();
        await expect(page).toHaveURL(new RegExp(`/reports/close/${slug(month)}$`));
        await hydrated(page);
        await expectBackStack(page, [
          { url: new RegExp(`${path.replace("?", "\\?")}$`) },
          { url: /\/today$/ },
        ]);
      }
    } finally {
      await removeMonthSnapshots(month);
      await removeClientFixture(client);
    }
  });
});

/**
 * The reminder on Reports (v3.5 U6; decision 19, Q9; WORKFLOWS §7.3): from the 6th of the month
 * after M, the oldest month from the first priced month on that is not closed. Each project prices
 * a month a year or more back (desktop 12, 375 px 13, 430 px 14), so the line always has one to
 * name (whatever day of the month this runs; the 5th / 6th boundary is pgTAP 167's, at explicit
 * instants). Another project's month, or a closed month's report tests above (15 to 19 months
 * back), can be older still while three workers run, so the line's month is asserted "at most this
 * one", and its words against the month it names.
 */
const REMINDER_MONTH: Record<string, number> = { desktop: 12, mobile: 13, "mobile-lg": 14 };
const reminderLine = (page: Page) => page.locator('[data-slot="report-month-close"]');
const reminderWords = (month: string) =>
  new RegExp(
    `^${monthReminderAction({ month, more: 0 }, today).slice("Close ".length)}( and \\d+ more months?)? (isn't|aren't) closed yet$`,
  );

test.describe("the month close reminder on Reports (U6)", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("the oldest month not closed, opening its close screen; closed, it leaves the line", async ({
    page,
    isMobile,
  }, info) => {
    const month = ownMonth(info, REMINDER_MONTH);
    const client = nameOf(info, "reminder");
    await removeMonthSnapshots(month);
    await closeFixture(client, month);
    try {
      if (isMobile) await runInstalled(page);
      await page.goto("/today");
      await hydrated(page);
      await page.goto("/reports");
      await hydrated(page);
      await expectSettled(page);
      const line = reminderLine(page);
      await expect(line).toBeVisible();
      const named = `${(await line.getAttribute("data-month")) ?? ""}-01`;
      expect(named <= month, `the line names ${named}, at most ${month}`).toBe(true);
      await expect(line.locator('[data-slot="report-month-close-text"]')).toHaveText(
        reminderWords(named),
      );
      // The row's words, then the page it opens; its whole name says the action too.
      await expect(line).toContainText("Month close");
      await expect(line).toHaveAttribute(
        "aria-label",
        new RegExp(`\\. ${monthReminderAction({ month: named, more: 0 }, today)}$`),
      );
      await expect(line).toHaveAttribute("href", `/reports/close/${slug(named)}`);
      await expect(line).not.toContainText("₹");
      await expectNoHorizontalScroll(page);
      const box = await line.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);

      // It opens that month's close screen; back returns to Reports, then Today (§14.2).
      await line.click();
      await expect(page).toHaveURL(new RegExp(`/reports/close/${slug(named)}$`));
      await hydrated(page);
      await expect(page.getByRole("heading", { name: "Month close", level: 1 })).toBeVisible();
      await expect(page.locator('[data-slot="month-close-month"]')).toHaveText(longMonth(named));
      await expectBackStack(page, [{ url: /\/reports$/ }, { url: /\/today$/ }]);

      // Closed, the month leaves the line: the next one comes up, or the line is gone.
      await rpcAs(owner.email, owner.password, "month_close", { month });
      await page.goto("/reports");
      await hydrated(page);
      await expectSettled(page);
      // The row stays in its box (advisor 3 Dec): the next month due, or the quiet row: the latest
      // closed month (opening its close screen), or nothing closed (opening Revenue).
      const after = reminderLine(page);
      await expect(after).toHaveCount(1);
      if ((await after.getAttribute("data-state")) === "quiet") {
        // The latest closed month (month_close_line), or nothing closed at all.
        await expect(after.locator('[data-slot="report-month-close-text"]')).toHaveText(
          /^(No month waiting to close|.+ closed \d{1,2} [A-Z][a-z]{2} · v\d+)$/,
        );
        await expect(after).toHaveAttribute("href", /^\/reports\/(close\/\d{4}-\d{2}|revenue)$/);
      } else {
        await expect(after).not.toHaveAttribute("data-month", slug(month));
      }
      expect((await after.boundingBox())?.height ?? 0).toBe(box?.height ?? -1);
      const next = await rpcAs<{ month: string; more: number } | null>(
        owner.email,
        owner.password,
        "month_close_reminder",
        {},
      );
      expect(next?.month ?? null).not.toBe(month);
    } finally {
      await removeMonthSnapshots(month);
      await removeClientFixture(client);
    }
  });
});

for (const role of ["admin", "staff"] as const) {
  test.describe(`${role === "admin" ? "An Admin" : "A Crew member"} and the close screen`, () => {
    test.use({ storageState: storageStateFor(role) });

    test("the not-allowed page, nothing of the month, and the read refused", async ({ page }) => {
      const user = USERS[role];
      const month = monthsBack(2);
      const refused = await rpcRefusedAs(user.email, user.password, "month_close_read", {
        month,
      });
      expect(refused.message).toBe("FORBIDDEN");
      expect(refused.details).toBe("Only the Owner sees a month's close.");
      const close = await rpcRefusedAs(user.email, user.password, "month_close", { month });
      expect(close.message).toBe("FORBIDDEN");
      // The saved reports (22 Dec 2026): one refusal, whichever is asked for.
      for (const report of ["team", "people", "client_work", "revenue"]) {
        const saved = await rpcRefusedAs(user.email, user.password, "month_saved_report", {
          month,
          report,
        });
        expect(saved.message).toBe("FORBIDDEN");
        expect(saved.details).toBe("Only the Owner sees which months are closed.");
      }

      await page.goto(`/reports/close/${slug(month)}`);
      await expect(page).toHaveURL(/\/forbidden/);
      await answerStartPrompt(page);
      await hydrated(page);
      await expect(screen(page)).toHaveCount(0);
      await expect(page.locator('[data-slot^="month-close"]')).toHaveCount(0);
      // A closed month's Revenue page (U5) and its three other reports are refused the same way.
      for (const path of [
        `/reports/revenue?month=${slug(month)}`,
        ...reportsAt(month).map((report) => report.path),
      ]) {
        await page.goto(path);
        await expect(page).toHaveURL(/\/forbidden/);
      }
      // Not a month at all answers the same way: nothing tells which months exist or are closed.
      await page.goto("/reports/close/2019-13");
      await expect(page).toHaveURL(/\/forbidden/);

      // The page's HTML and the router's payload hold nothing of the month's state.
      for (const headers of [undefined, { RSC: "1" }]) {
        const answer = await page.request.get(`/reports/close/${slug(month)}`, {
          ...(headers ? { headers } : {}),
          maxRedirects: 0,
        });
        const body = await answer.text();
        for (const secret of ["Closed ", "still waiting", "Still waiting", "₹", '"month-close"']) {
          expect(body.includes(secret), `the ${role}'s answer holds no "${secret}"`).toBe(false);
        }
      }
    });

    test("no month close reminder on Reports, in its HTML or payload; the read refused (U6)", async ({
      page,
    }, info) => {
      const user = USERS[role];
      // A priced month that is not closed (nine months back, where no other spec writes), so the
      // Owner would see the line: the Admin and Crew member must not.
      const month = monthsBack(9);
      const client = nameOf(info, `reminder ${role}`);
      await closeFixture(client, month);
      try {
        const refused = await rpcRefusedAs(user.email, user.password, "month_close_reminder", {});
        expect(refused.message).toBe("FORBIDDEN");
        expect(refused.details).toBe("Only the Owner sees which months are closed.");
        const line = await rpcRefusedAs(user.email, user.password, "month_close_line", {});
        expect(line.message).toBe("FORBIDDEN");
        await page.goto("/reports");
        if (role === "staff") {
          await expect(page).toHaveURL(/\/forbidden/);
        } else {
          await hydrated(page);
          await expectSettled(page);
        }
        await expect(reminderLine(page)).toHaveCount(0);
        for (const headers of [undefined, { RSC: "1" }]) {
          const answer = await page.request.get("/reports", {
            ...(headers ? { headers } : {}),
            maxRedirects: 0,
          });
          const body = await answer.text();
          for (const secret of ["closed yet", "report-month-close", "/reports/close/"]) {
            expect(body.includes(secret), `the ${role}'s Reports holds no "${secret}"`).toBe(false);
          }
        }
      } finally {
        await removeClientFixture(client);
      }
    });
  });
}
