import { type Page, type TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";

import { addISTDays, formatIST, istDayStart, todayIST } from "../src/core/time";

import {
  expectAmountsWhole,
  expectBackStack,
  expectNoHorizontalScroll,
  expectOneRightEdge,
  expectSettled,
  hydrated,
  memberIdOf,
  resetAttendanceAndLeave,
  resetExpenseClaims,
  runInstalled,
  serviceDelete,
  serviceInsert,
  serviceSelect,
  signIn,
  USERS,
} from "./helpers";

/**
 * The month summary (task 3b.4, PRODUCT §4.18, WORKFLOWS §2b; kickoff 3b decision 30): the Owner
 * reaches the team's month at More → Reports → Month, reads one person's row (days worked of the
 * working days, additional leave, a day waiting, approved expenses to pay), opens their month
 * (the Month tab of `/people/[id]`) and marks the month's approved claims paid. An Admin reaches
 * neither. Installed, the report and the person's month are drill-downs and the month switcher
 * and the tabs add no history (ARCHITECTURE §14.2 b, d).
 *
 * Runs in `desktop`, `mobile` (375px) and `mobile-lg` (430px), one seeded person per project
 * (`month-<project>@maxoff.local`) whose days and claims the spec arranges in **last month**
 * (always complete, and inside the pager: they joined 40 days ago).
 */

const person = (info: TestInfo) => `month-${info.project.name}@maxoff.local`;
const personName = (info: TestInfo) => `Test Month (${info.project.name})`;

/** `yyyy-MM` of last month, and a date in it. */
function lastMonth(): { month: string; day: (n: number) => string } {
  const firstOfThis = `${todayIST().slice(0, 7)}-01`;
  const month = addISTDays(firstOfThis, -1).slice(0, 7);
  return { month, day: (n) => `${month}-${String(n).padStart(2, "0")}` };
}

async function arrange(info: TestInfo): Promise<{ memberId: string; month: string }> {
  const memberId = await memberIdOf(person(info));
  const owner = await memberIdOf(USERS.owner.email);
  await resetExpenseClaims(memberId);
  await resetAttendanceAndLeave(memberId);
  const { month, day } = lastMonth();
  const decided = { decided_by: owner, decided_at: new Date(`${day(20)}T12:00:00Z`).toISOString() };
  const days: Array<Record<string, unknown>> = [
    { work_date: day(10), state: "approved", final_status: "present", ...decided },
    { work_date: day(11), state: "approved", final_status: "leave", ...decided },
    { work_date: day(12), state: "corrected", final_status: "absent", ...decided },
    { work_date: day(13), state: "pending_review", submitted_choice: "present" },
  ];
  for (const row of days) {
    await serviceInsert("attendance_days", { member_id: memberId, is_day_off: false, ...row });
  }
  const [travel] = await serviceSelect<{ id: string }>(
    "list_items?list_key=eq.expense_category&name=eq.Travel&archived_at=is.null&select=id",
  );
  for (const [amount, note] of [
    [300, "Bus to the site"],
    [120.5, "Parking"],
  ] as const) {
    await serviceInsert("expense_claims", {
      member_id: memberId,
      expense_date: day(10),
      amount,
      category_id: travel?.id,
      note,
      state: "approved",
      ...decided,
    });
  }
  return { memberId, month };
}

async function signInOwner(page: Page): Promise<void> {
  await page.context().clearCookies();
  await signIn(page, USERS.owner.email, USERS.owner.password);
}

test.describe.configure({ mode: "serial" });
test.use({ storageState: { cookies: [], origins: [] } });

test("no amount is ever cut on Month, and To pay ends on one edge, up to ₹99,99,998.50", async ({
  page,
}, info) => {
  const { memberId, month } = await arrange(info);
  const owner = await memberIdOf(USERS.owner.email);
  const [travel] = await serviceSelect<{ id: string }>(
    "list_items?list_key=eq.expense_category&name=eq.Travel&archived_at=is.null&select=id",
  );
  // One person with twelve approved claims that make ₹99,99,998.50.
  await resetExpenseClaims(memberId);
  for (const amount of [9_999_987.5, ...Array.from({ length: 11 }, () => 1)]) {
    await serviceInsert("expense_claims", {
      member_id: memberId,
      expense_date: lastMonth().day(9),
      amount,
      category_id: travel?.id,
      note: "largest",
      state: "approved",
      decided_by: owner,
      decided_at: new Date(`${lastMonth().day(20)}T12:00:00Z`).toISOString(),
    });
  }
  try {
    await signInOwner(page);
    await page.goto(`/reports/month?month=${month}`);
    await hydrated(page);
    await expectSettled(page);
    const pay = page
      .locator('[data-slot="month-expenses-person"]')
      .filter({ hasText: personName(info) });
    await expect(pay).toContainText("₹99,99,998.50 · 12 claims");
    const own = page.viewportSize()!;
    const widths =
      info.project.name === "desktop" ? [1024, 1100, 1280, 1366, 1440, 1920] : [own.width, 360];
    for (const width of widths) {
      await page.setViewportSize({ ...own, width });
      for (const slot of ["month-expenses", "team-month-people"]) {
        await expectAmountsWhole(page.locator(`[data-slot="${slot}"]`));
      }
      if (width >= 1280) {
        await expectOneRightEdge(page.locator('[data-slot="team-month-unpaid"]'));
      }
      await expectNoHorizontalScroll(page);
    }
  } finally {
    await resetExpenseClaims(memberId);
  }
});

test("the team's month, one person's month, and the month's claims marked paid", async ({
  page,
}, info) => {
  const { memberId, month } = await arrange(info);
  await signInOwner(page);

  // More → Reports → Month (the sidebar on a desktop).
  if (info.project.name.startsWith("mobile")) {
    await page.locator('[data-slot="bottom-nav"] [data-nav="more"]').click();
    await page
      .locator('[data-slot="more-sheet"]')
      .getByRole("link", { name: "Reports", exact: true })
      .click();
  } else {
    await page.goto("/reports");
  }
  await expect(page).toHaveURL(/\/reports$/);
  await page.locator('[data-slot="landing-team-open"]').click();
  await expect(page).toHaveURL(/\/reports\/month$/);

  // Last month, through the switcher: this person's row.
  await page.getByRole("link", { name: "Previous month" }).click();
  await expect(page).toHaveURL(new RegExp(`/reports/month\\?month=${month}$`));
  const row = page.locator('[data-slot="team-month-row"]').filter({ hasText: personName(info) });
  // The owner's declutter (3 Dec 2026): worked of the working days, the strip, and what is to pay;
  // leave, absence and the waiting day are on the strip, their counts on the person's month.
  await expect(row.locator('[data-slot="team-month-worked"]:visible')).toHaveText(/^1 of \d+$/);
  await expect(row.locator('[data-slot="day-strip"] [data-status="waiting"]')).toHaveCount(1);
  if (info.project.name === "desktop") {
    await expect(row.locator('[data-slot="team-month-unpaid"]')).toHaveText("₹420.50");
  } else {
    await expect(row.locator('[data-slot="team-month-meta"]')).toContainText("₹420.50 to pay");
  }

  // v3.12: Expenses to pay lists every approved, unpaid claim by person; Mark paid pays them all.
  const pay = page
    .locator('[data-slot="month-expenses-person"]')
    .filter({ hasText: personName(info) });
  await expect(pay).toContainText("₹420.50 · 2 claims");
  await pay.getByRole("button", { name: `Mark paid: ${personName(info)}` }).click();
  const sheet = page.getByRole("alertdialog", { name: `Pay ${personName(info)} ₹420.50?` });
  // Each claim with its month (owner, 3 Dec 2026).
  await expect(sheet.locator('[data-slot="month-expenses-sheet-claims"] li')).toHaveCount(2);
  await expect(sheet.locator('[data-slot="month-expenses-sheet-claims"]')).toContainText(
    formatIST(istDayStart(`${month}-01`), "MMMM yyyy"),
  );

  // Their month: the ring, the calendar, the boxes, and the claims.
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await row.getByRole("link").click();
  await expect(page).toHaveURL(new RegExp(`/people/${memberId}/month\\?month=${month}$`));
  const summary = page.locator('[data-slot="person-month"]');
  await expect(summary.locator('[data-slot="person-month-ring"]')).toHaveAttribute(
    "aria-label",
    /^1 of \d+ days worked$/,
  );
  await expect(summary.locator('[data-part="leave"] dd')).toHaveText("1");
  await expect(summary.locator('[data-part="absent"] dd')).toHaveText("1");
  await expect(summary.locator('[data-part="waiting"] dd')).toHaveText("1");
  // v3.15 M2 (owner, 17 Dec 2026): "Days away", the figure (leave + absent), with its parts.
  const away = summary.locator('[data-slot="person-month-additional"]');
  await expect(away.locator("b")).toHaveText("2");
  await expect(away).toContainText("Days away");
  await expect(away.locator('[data-part="detail"]')).toHaveText("1 leave + 1 absent");
  await expect(summary.locator('[data-slot="day-calendar"] [data-status="waiting"]')).toHaveCount(
    1,
  );
  const claims = page.locator('[data-slot="month-claims"]');
  await expect(claims.locator('[data-slot="unpaid-total"]')).toHaveText("₹420.50");
  await claims.getByRole("button", { name: "Mark paid" }).first().click();
  const confirm = page.getByRole("alertdialog", { name: "Mark 2 claims paid?" });
  await expect(confirm).toContainText("₹420.50");
  await confirm.getByLabel("Paid on").fill(addISTDays(todayIST(), 1));
  await confirm.getByRole("button", { name: "Mark 2 paid" }).click();
  await expect(confirm).toContainText("Pick a payment date up to today.");
  await confirm.getByLabel("Paid on").fill(todayIST());
  await confirm.getByRole("button", { name: "Mark 2 paid" }).click();
  await expect(confirm).toBeHidden();
  await expect(claims.locator('[data-slot="unpaid-total"]')).toHaveText("₹0");
  await expect(claims.locator('[data-slot="month-claim"][data-state="paid"]')).toHaveCount(2);

  // The member sees their claims paid.
  await page.context().clearCookies();
  await signIn(page, person(info), "month-local-password");
  await page.goto("/leave/expenses");
  await expect(page.locator("main section h2")).toHaveText(["Paid · 2"]);
  await expect(page.locator('[data-slot="expense-claim"]').first()).toContainText(
    `paid ${formatIST(istDayStart(todayIST()), "d MMM")}`,
  );
});

test("v4.5.2: one approved claim marked paid from its own row; the other stays to pay", async ({
  page,
}, info) => {
  const { memberId, month } = await arrange(info);
  await signInOwner(page);
  await page.goto(`/people/${memberId}/month?month=${month}`);
  await hydrated(page);
  const claims = page.locator('[data-slot="month-claims"]');
  await expect(claims.locator('[data-slot="unpaid-total"]')).toHaveText("₹420.50");
  const parking = claims.locator('[data-slot="month-claim"]', { hasText: "Parking" });
  const bus = claims.locator('[data-slot="month-claim"]', { hasText: "Bus to the site" });
  // Each approved row has its own secondary Mark paid; the top one stays the page's solid action.
  await expect(claims.locator('[data-slot="month-claim-mark-paid"]')).toHaveCount(2);
  await expect(parking.locator('[data-slot="month-claim-mark-paid"]')).toBeVisible();
  // The amount stays on screen beside the button, at every width (the claims sit under the
  // month card on a phone, so the row is brought into view first).
  await parking.scrollIntoViewIfNeeded();
  await expect(parking.getByText("₹120.50")).toBeInViewport({ ratio: 1 });
  const box = await parking.locator('[data-slot="month-claim-mark-paid"]').boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(info.project.name === "desktop" ? 32 : 44);
  await parking.locator('[data-slot="month-claim-mark-paid"]').click();
  const confirm = page.getByRole("alertdialog", { name: "Mark this claim paid?" });
  await expect(confirm).toContainText(`₹120.50 to ${personName(info)}`);
  await expect(confirm.getByLabel("Paid on")).toHaveValue(todayIST());
  await confirm.getByRole("button", { name: "Mark paid" }).click();
  await expect(confirm).toBeHidden();
  // Only that claim is paid; the total drops by exactly its amount; the other stays approved.
  await expect(claims.locator('[data-slot="unpaid-total"]')).toHaveText("₹300");
  await expect(parking).toHaveAttribute("data-state", "paid");
  await expect(bus).toHaveAttribute("data-state", "approved");
  await expect(parking.locator('[data-slot="month-claim-mark-paid"]')).toHaveCount(0);
  await expect(claims.locator('[data-slot="month-claim-mark-paid"]')).toHaveCount(1);
  const rows = await serviceSelect<{ note: string; state: string }>(
    `expense_claims?member_id=eq.${memberId}&select=note,state&order=note`,
  );
  expect(rows).toEqual([
    { note: "Bus to the site", state: "approved" },
    { note: "Parking", state: "paid" },
  ]);
});

test("an Admin reaches neither the team's month nor a person's", async ({ page }, info) => {
  const memberId = await memberIdOf(person(info));
  await signIn(page, USERS.admin.email, USERS.admin.password);
  await page.goto("/reports/month");
  await expect(page).toHaveURL(/\/forbidden(\?|$)/);
  await page.goto(`/people/${memberId}/month`);
  await expect(page).toHaveURL(/\/forbidden(\?|$)/);
  // Their Reports stays the placeholder.
  await page.goto("/reports");
  await expect(page.locator('[data-slot="report-link"]')).toHaveCount(0);
});

test.describe("installed: the report and the person's month are drill-downs", () => {
  test.skip(({ isMobile }) => !isMobile, "the installed app is a phone");

  test("the switcher and the tabs add nothing; back climbs one level at a time", async ({
    page,
  }, info) => {
    const { memberId, month } = await arrange(info);
    await runInstalled(page);
    await signInOwner(page);
    await page.goto("/reports");
    // A tap before hydration is a full document load (found by main's CI on 9a25f066, when the
    // installed app's first open re-fetched its chunks): the walk is about client navigation.
    await hydrated(page);
    await page.locator('[data-slot="landing-team-open"]').click();
    await expect(page).toHaveURL(/\/reports\/month$/);
    await page.getByRole("link", { name: "Previous month" }).click();
    await expect(page).toHaveURL(new RegExp(`/reports/month\\?month=${month}$`));
    await page
      .locator('[data-slot="team-month-row"]')
      .filter({ hasText: personName(info) })
      .getByRole("link")
      .click();
    await expect(page).toHaveURL(new RegExp(`/people/${memberId}/month\\?month=${month}$`));
    // Last month is behind this one: the switcher goes forward, then a tab.
    await page.getByRole("link", { name: "Next month" }).click();
    await expect(page).not.toHaveURL(new RegExp(`month=${month}`));
    await page.getByRole("link", { name: "Attendance", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/people/${memberId}/attendance`));
    await expectBackStack(page, [
      { url: new RegExp(`/reports/month\\?month=${month}$`) },
      { url: /\/reports$/ },
    ]);
  });

  test("back closes Mark paid on Month, then leaves Month", async ({ page }, info) => {
    await arrange(info);
    await runInstalled(page);
    await signInOwner(page);
    await page.goto("/reports");
    await hydrated(page);
    await page.locator('[data-slot="landing-team-open"]').click();
    await expect(page).toHaveURL(/\/reports\/month$/);
    await page
      .locator('[data-slot="month-expenses-person"]')
      .filter({ hasText: personName(info) })
      .getByRole("button", { name: `Mark paid: ${personName(info)}` })
      .click();
    const sheet = page.getByRole("alertdialog", { name: `Pay ${personName(info)} ₹420.50?` });
    await expect(sheet).toBeVisible();
    await expectBackStack(page, [
      { closes: sheet, url: /\/reports\/month$/ },
      { url: /\/reports$/ },
    ]);
  });

  test("a calendar day opens that day in Attendance; back closes it, then returns", async ({
    page,
  }, info) => {
    const { memberId, month } = await arrange(info);
    await runInstalled(page);
    await signInOwner(page);
    await page.goto("/people");
    await hydrated(page);
    await page.goto(`/people/${memberId}/month?month=${month}`);
    await hydrated(page);
    // Owner, 8 Dec: the day itself (the 10th, worked), its sheet open in the Attendance tab.
    await page.locator(`[data-slot="day-calendar"] [data-date="${month}-10"] a`).click();
    const day = page.locator('[data-slot="review-sheet"]');
    await expect(day).toBeVisible();
    // The address then drops `day`, so a reload never reopens it.
    await expect(page).toHaveURL(new RegExp(`/people/${memberId}/attendance\\?month=${month}$`));
    // Owner walk, 8 Dec: opening a day is a drill-down (§14.2 b): back closes the day, back
    // returns to the person's month, back leaves to People.
    await expectBackStack(page, [
      { closes: day, url: new RegExp(`/people/${memberId}/attendance`) },
      { url: new RegExp(`/people/${memberId}/month\\?month=${month}$`) },
      { url: /\/people$/ },
    ]);
  });

  test("the header's back from a day opened on the person's month returns to that month", async ({
    page,
  }, info) => {
    const { memberId, month } = await arrange(info);
    await runInstalled(page);
    await signInOwner(page);
    await page.goto("/reports");
    await hydrated(page);
    // Owner, 17 Dec: Reports → Month → a person → a day → back landed on People.
    await page.locator('[data-slot="landing-team-open"]').click();
    await expect(page).toHaveURL(/\/reports\/month$/);
    await page.getByRole("link", { name: "Previous month" }).click();
    await expect(page).toHaveURL(new RegExp(`/reports/month\\?month=${month}$`));
    await page
      .locator('[data-slot="team-month-row"]')
      .filter({ hasText: personName(info) })
      .getByRole("link")
      .click();
    const personMonth = new RegExp(`/people/${memberId}/month\\?month=${month}$`);
    await expect(page).toHaveURL(personMonth);
    const dayLink = page.locator(`[data-slot="day-calendar"] [data-date="${month}-10"] a`);
    await dayLink.scrollIntoViewIfNeeded();
    // Where the page stood at the tap itself: while a page still moves in it takes no tap, and `click`
    // then scrolls to find a place for it.
    const tappedAt = page.evaluate(
      () =>
        new Promise<number>((resolve) =>
          addEventListener("click", () => resolve(window.scrollY), { capture: true, once: true }),
        ),
    );
    await dayLink.click();
    const scrolled = await tappedAt;
    const day = page.locator('[data-slot="review-sheet"]');
    await expect(day).toBeVisible();
    // The day's sheet is the top layer: the gesture closes it, leaving Attendance.
    await page.goBack();
    await expect(day).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`/people/${memberId}/attendance`));
    // The header's back names the person's month and lands there, scroll kept.
    const back = page.locator('[data-slot="page-back"]:visible');
    await expect(back).toHaveAccessibleName("Back to Month");
    await back.click();
    await expect(page).toHaveURL(personMonth);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scrolled);
    // From the person's month, back still returns to Reports → Month, then Reports.
    await back.click();
    await expect(page).toHaveURL(new RegExp(`/reports/month\\?month=${month}$`));
    await expectBackStack(page, [{ url: /\/reports$/ }]);
  });

  test("+ n more opens everyone to pay; back closes it only", async ({ page }, info) => {
    await arrange(info);
    // Five people with an approved claim, whatever other specs left (removed afterwards).
    const staff = await serviceSelect<{ id: string }>(
      "members?role=in.(admin,staff)&select=id&order=id&limit=5",
    );
    const [travel] = await serviceSelect<{ id: string }>(
      "list_items?list_key=eq.expense_category&name=eq.Travel&archived_at=is.null&select=id",
    );
    const owner = await memberIdOf(USERS.owner.email);
    for (const member of staff) {
      await serviceInsert("expense_claims", {
        member_id: member.id,
        expense_date: lastMonth().day(9),
        amount: 50,
        category_id: travel?.id,
        note: "v312-more",
        state: "approved",
        decided_by: owner,
        decided_at: new Date(`${lastMonth().day(20)}T12:00:00Z`).toISOString(),
      });
    }
    try {
      await runInstalled(page);
      await signInOwner(page);
      await page.goto("/reports");
      await hydrated(page);
      await page.locator('[data-slot="landing-team-open"]').click();
      await expect(page).toHaveURL(/\/reports\/month$/);
      const card = page.locator('[data-slot="month-expenses"]');
      // The four drawn rows, then "+ n more".
      await expect(card.locator('[data-slot="month-expenses-person"]')).toHaveCount(4);
      // The words before and after the dot stand apart (owner, 24 Dec 2026).
      await expect(card.locator('[data-slot="month-expenses-count"]')).toHaveText(
        /^\d+ claims · \d+ from earlier months?$/,
      );
      const more = card.locator('[data-slot="month-expenses-more"]');
      await expect(more).toHaveText(/^\+ \d+ more$/);
      await more.click();
      const sheet = page.getByRole("dialog", { name: "Expenses to pay" });
      await expect(sheet.locator('[data-slot="month-expenses-person"]').nth(4)).toBeVisible();
      await expectBackStack(page, [
        { closes: sheet, url: /\/reports\/month$/ },
        { url: /\/reports$/ },
      ]);
    } finally {
      await serviceDelete("expense_claims?note=eq.v312-more");
    }
  });

  test("v4.5.2: back closes one claim's Mark paid, then leaves the person's month", async ({
    page,
  }, info) => {
    const { memberId, month } = await arrange(info);
    await runInstalled(page);
    await signInOwner(page);
    await page.goto("/people");
    await page.goto(`/people/${memberId}/month?month=${month}`);
    await hydrated(page);
    await page
      .locator('[data-slot="month-claim"]', { hasText: "Parking" })
      .locator('[data-slot="month-claim-mark-paid"]')
      .click();
    const confirm = page.getByRole("alertdialog", { name: "Mark this claim paid?" });
    await expect(confirm).toBeVisible();
    await expectBackStack(page, [
      { closes: confirm, url: new RegExp(`/people/${memberId}/month`) },
      { url: /\/people$/ },
    ]);
  });

  test("back closes Mark all paid, then leaves the person's month", async ({ page }, info) => {
    const { memberId, month } = await arrange(info);
    await runInstalled(page);
    await signInOwner(page);
    await page.goto("/people");
    await page.goto(`/people/${memberId}/month?month=${month}`);
    await page
      .locator('[data-slot="month-claims"]')
      .getByRole("button", { name: "Mark paid", exact: true })
      .first()
      .click();
    const confirm = page.getByRole("alertdialog", { name: "Mark 2 claims paid?" });
    await expect(confirm).toBeVisible();
    await expectBackStack(page, [
      { closes: confirm, url: new RegExp(`/people/${memberId}/month`) },
      { url: /\/people$/ },
    ]);
  });
});
