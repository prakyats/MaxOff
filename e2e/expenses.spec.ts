import { type Locator, type Page, type TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";

import { addISTDays, todayIST } from "../src/core/time";

import {
  approvalRowOf,
  expectBackStack,
  hydrated,
  memberIdOf,
  openApprovals,
  openPanel,
  openReview,
  RED_PNG,
  resetAttendanceAndLeave,
  resetExpenseClaims,
  rpcAs,
  runInstalled,
  serviceSelect,
  signIn,
  USERS,
  phoneLooks,
} from "./helpers";

/**
 * Expense claims (task 3b.3, PRODUCT §4.18, WORKFLOWS §2a): a member claims from Attendance &
 * leave → Expenses (validation, a receipt needed above the Owner's amount, uploaded through
 * `core/storage`) and from End day's "Any expenses to claim today?" → Yes (several, then Done);
 * the Owner approves one and rejects one with a reason from Approvals → Expenses (review-only,
 * the receipt in the sheet); an Admin sees none of it; the member reads the outcomes and
 * withdraws the claim still waiting. Settings → Expenses: the Owner's categories and receipt
 * amount. Installed, every new layer closes on back (ARCHITECTURE §14.2 a).
 *
 * Runs in `desktop`, `mobile` (375px) and `mobile-lg` (430px), one seeded person per project
 * (`expense-<project>@maxoff.local`), reset at the start so it re-runs without `pnpm db:reset`.
 */

const PASSWORD = "expense-local-password";
const person = (info: TestInfo) => `expense-${info.project.name}@maxoff.local`;

function claimRows(page: Page): Locator {
  return page.locator('[data-slot="expense-claim"]');
}

/** The groups there are, by where the claims stand; only what is to be paid has a sum. */
function groupNames(page: Page): Locator {
  return page.locator("main section h2");
}

function claimDialog(page: Page): Locator {
  return page.locator('[data-slot="expense-claim-dialog"]');
}

async function pickCategory(page: Page, dialog: Locator, name: string): Promise<void> {
  await dialog.getByLabel("Category").click();
  await page.getByRole("option", { name, exact: true }).click();
}

async function signInOwner(page: Page): Promise<void> {
  await page.context().clearCookies();
  await signIn(page, USERS.owner.email, USERS.owner.password);
}

/** The person's claims on the Owner's Approvals. */
async function expenseRows(page: Page, info: TestInfo): Promise<Locator> {
  return approvalRowOf(page, "expenses", await memberIdOf(person(info)));
}

test.describe.configure({ mode: "serial" });
test.use({ storageState: { cookies: [], origins: [] } });

// One flow in three serial steps, each well inside the 30 s test limit. As one test it took
// ~18 s alone and 33–37 s with the three projects running it side by side on a 4-core machine
// (every step uniformly slower: the CPU is shared by three browsers, the server and the stack),
// on `main` (v1.5.1) as on phase 7. The steps share the person's rows, never a page.
test("claims from the Expenses tab: validation, a small one, a receipt above the amount", async ({
  page,
}, info) => {
  const email = person(info);
  const memberId = await memberIdOf(email);
  await resetExpenseClaims(memberId);
  await resetAttendanceAndLeave(memberId);

  // The member opens Attendance → Expenses: nothing yet.
  await signIn(page, email, PASSWORD);
  await page.goto("/leave/expenses");
  await expect(page.getByText("No expense claims yet")).toBeVisible();

  // A claim with nothing filled in: a message per field, nothing sent.
  await page.getByRole("button", { name: "Add expense" }).click();
  const dialog = claimDialog(page);
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Add claim" }).click();
  await expect(dialog.locator('[data-slot="field-error"]').first()).toContainText(
    "Enter the amount in rupees",
  );
  await expect(dialog).toContainText("Choose a category.");
  await expect(dialog).toContainText("Say what it was for.");

  // A small one: no receipt needed.
  await dialog.getByLabel("Amount (₹)").fill("250");
  await pickCategory(page, dialog, "Travel");
  await dialog.getByLabel("What was it for?").fill("Auto to the Koramangala shoot");
  await dialog.getByRole("button", { name: "Add claim" }).click();
  await expect(dialog).toBeHidden();
  await expect(claimRows(page)).toHaveCount(1);
  await expect(claimRows(page).first()).toContainText("₹250");
  await expect(claimRows(page).first().locator('[data-slot="waiting-sign"]')).toHaveText("Waiting");
  await expect(groupNames(page)).toHaveText(["Waiting for the Owner · 1"]);

  // Above the receipt amount: the photo is needed, then attached through storage.
  await page.getByRole("button", { name: "Add expense" }).click();
  await dialog.getByLabel("Amount (₹)").fill("1,200.50");
  await pickCategory(page, dialog, "Materials");
  await dialog.getByLabel("What was it for?").fill("Gaffer tape and gels");
  await dialog.getByRole("button", { name: "Add claim" }).click();
  await expect(dialog.locator('[data-slot="receipt-field"]')).toContainText(
    "Add a receipt photo: it's needed above ₹500",
  );
  await dialog
    .locator('[data-slot="receipt-input"]')
    .setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: RED_PNG });
  await expect(dialog.getByRole("img", { name: "The receipt you chose" })).toBeVisible();
  await dialog.getByRole("button", { name: "Add claim" }).click();
  await expect(dialog).toBeHidden();
  await expect(claimRows(page)).toHaveCount(2);
  await expect(page.getByText("₹1,200.50")).toBeVisible();
});

test('End day\'s "Any expenses to claim today?", and an Admin never sees a claim', async ({
  page,
}, info) => {
  const email = person(info);
  const dialog = claimDialog(page);
  // The day started in the step before (signIn answers a prompt only if one is up).
  await signIn(page, email, PASSWORD);

  // End day → "Any expenses to claim today?" → Yes: the form opens for today, takes one, Done.
  await page.goto("/my-day");
  await page
    .locator('[data-slot="attendance-strip"]')
    .getByRole("button", { name: "End day" })
    .click();
  const confirm = page.getByRole("alertdialog", { name: "End your day?" });
  await expect(confirm.getByRole("radio", { name: "No" })).toBeChecked();
  await confirm.getByRole("radio", { name: "Yes" }).check();
  await confirm.getByRole("button", { name: "End day, add expenses" }).click();
  await expect(confirm).toBeHidden();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Expenses to claim" })).toBeVisible();
  await dialog.getByLabel("Amount (₹)").fill("80");
  await pickCategory(page, dialog, "Food");
  await dialog.getByLabel("What was it for?").fill("Tea for the crew");
  // For yesterday: the day stays as chosen for the next one, and Done has nothing to ask about.
  await dialog.getByLabel("Date").fill(addISTDays(todayIST(), -1));
  await dialog.getByRole("button", { name: "Add claim" }).click();
  await expect(dialog.locator('[data-slot="claims-added"]')).toContainText("₹80 · Food");
  // Several per day: the form is empty again, ready for the next one.
  await expect(dialog.getByLabel("Amount (₹)")).toHaveValue("");
  // Typed since: that is asked about.
  await dialog.getByLabel("Amount (₹)").fill("5");
  await dialog.getByRole("button", { name: "Done" }).click();
  const question = page.getByRole("alertdialog", { name: "Discard this claim?" });
  await phoneLooks(page);
  await question.getByRole("button", { name: "Keep editing" }).click();
  await dialog.getByLabel("Amount (₹)").fill("");
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('[data-slot="attendance-strip"]')).toHaveAttribute(
    "data-kind",
    "ended",
  );

  // An Admin never sees anyone's claims: no Expenses group, and no way into the settings.
  await page.context().clearCookies();
  await signIn(page, USERS.admin.email, USERS.admin.password);
  await page.goto("/approvals");
  await expect(page.locator('[data-slot="approval-group"][data-group="expenses"]')).toHaveCount(0);
  await page.goto("/settings/expenses");
  await expect(page).toHaveURL(/\/forbidden(\?|$)/);
});

test("the Owner approves one and rejects one; the member reads them and withdraws the third", async ({
  page,
}, info) => {
  const email = person(info);

  // The Owner: three claims waiting in Approvals → Expenses (review-only).
  await signInOwner(page);
  await openApprovals(page);
  const rows = await expenseRows(page, info);
  await expect(rows).toHaveCount(3);
  await expect(rows.first().getByRole("button", { name: "Approve" })).toHaveCount(0);
  const withReceipt = rows.filter({ hasText: "₹1,200.50" });
  const sheet = await openReview(withReceipt);
  await expect(sheet).toContainText("Gaffer tape and gels");
  await expect(sheet.locator('[data-slot="file-image"]')).toBeVisible();
  await sheet.getByRole("button", { name: "Approve" }).click();
  await expect(sheet).toBeHidden();
  await expect(rows).toHaveCount(2);

  await openReview(rows.filter({ hasText: "₹250" }));
  await sheet.getByRole("button", { name: "Reject…" }).click();
  const reject = page.getByRole("dialog", { name: /Reject .*'s claim\?/ });
  await reject.getByLabel("Reason").fill("Use the company cab next time");
  await reject.getByRole("button", { name: "Reject claim" }).click();
  await expect(reject).toBeHidden();
  await expect(rows).toHaveCount(1);

  // The member reads the outcomes and withdraws the one still waiting.
  await page.context().clearCookies();
  await signIn(page, email, PASSWORD);
  await page.goto("/leave/expenses");
  // By where they stand: what is to be paid first, with its sum.
  await expect(claimRows(page)).toHaveCount(3);
  await expect(groupNames(page)).toHaveText([
    "To be paid · 1 · ₹1,200.50",
    "Waiting for the Owner · 1",
    "Rejected · 1",
  ]);
  if (!info.project.name.startsWith("mobile")) {
    // In a small window too the groups share their columns, however long a group's amounts are.
    const size = page.viewportSize();
    await page.setViewportSize({ width: 1024, height: 768 });
    const lefts = await claimRows(page)
      .locator('[data-slot="claim-detail"]')
      .evaluateAll((cells) => cells.map((cell) => Math.round(cell.getBoundingClientRect().left)));
    expect(new Set(lefts).size, `the claims' second column stands at ${lefts.join(", ")}`).toBe(1);
    if (size) await page.setViewportSize(size);
  }
  const approved = claimRows(page).filter({ hasText: "Gaffer tape and gels" });
  await expect(approved).toContainText("₹1,200.50");
  const panel = await openPanel(approved);
  await expect(panel).toContainText("Approved · not paid yet");
  // The receipt is there to look at, and the whole photo is one tap away.
  await expect(panel.getByRole("img", { name: "Your receipt" })).toBeVisible();
  await expect(panel.locator('[data-slot="receipt-link"]')).toHaveAttribute("target", "_blank");
  await expect(panel.getByRole("button", { name: "Withdraw" })).toHaveCount(0);
  await page.goBack();
  await expect(panel).toBeHidden();
  const rejected = claimRows(page).filter({ hasText: "Auto to the Koramangala shoot" });
  await expect(rejected).toContainText("Use the company cab next time");
  await openPanel(rejected);
  await expect(panel).toContainText("Rejected");
  await expect(panel).toContainText("No receipt photo.");
  await page.goBack();
  await expect(panel).toBeHidden();

  // Withdrawing asks first, then the claim goes behind the last line and its panel closes.
  await openPanel(claimRows(page).filter({ hasText: "Tea for the crew" }));
  await panel.getByRole("button", { name: "Withdraw" }).click();
  const withdraw = page.getByRole("alertdialog", { name: "Withdraw this claim?" });
  await withdraw.getByRole("button", { name: "Withdraw claim" }).click();
  await expect(withdraw).toBeHidden();
  await expect(panel).toBeHidden();
  await expect(groupNames(page)).toHaveText(["To be paid · 1 · ₹1,200.50", "Rejected · 1"]);
  // On its own, never in a group's card: the row says that it was taken back.
  const back = page.locator('[data-slot="claims-taken-back"]');
  const fold = back.locator('[data-slot="claims-withdrawn"]');
  await expect(fold).toHaveText("1 withdrawn");
  await fold.click();
  const taken = back.locator('[data-slot="expense-claim"]');
  await expect(taken).toHaveCount(1);
  await expect(taken).toContainText(/Tea for the crew.* · withdrawn/);
  await openPanel(taken);
  await expect(panel).toContainText("Withdrawn");
  await expect(panel.getByRole("button", { name: "Withdraw" })).toHaveCount(0);
});

test("Settings → Expenses: the Owner's categories and receipt amount", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one organization: the desktop project owns it");
  await signInOwner(page);
  await page.goto("/settings");
  await hydrated(page);
  await page.getByRole("link", { name: "Expenses" }).click();
  await expect(page).toHaveURL(/\/settings\/expenses$/);
  const list = page.locator('[data-slot="list-items"]');
  for (const name of ["Travel", "Food", "Materials", "Other"]) {
    await expect(list).toContainText(name);
  }
  // The receipt amount: changed and put back (the other projects' claims stay clear of both).
  const amount = page.getByLabel("Receipt photo needed above (₹)");
  await expect(amount).toHaveValue("500");
  await amount.fill("-4");
  await page.getByRole("button", { name: "Save receipt amount" }).click();
  await expect(page.locator('[data-slot="field-error"]')).toContainText("Enter an amount");
  await amount.fill("600");
  await page.getByRole("button", { name: "Save receipt amount" }).click();
  await expect(page.getByText("Receipt amount saved")).toBeVisible();
  await page.reload();
  await expect(amount).toHaveValue("600");
  await amount.fill("500");
  await page.getByRole("button", { name: "Save receipt amount" }).click();
  await expect(page.getByText("Receipt amount saved")).toBeVisible();
  await page.reload();
  await expect(amount).toHaveValue("500");
});

test("Approvals lists attendance, leave, extra work, then expenses (kickoff 3b decision 29)", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "the order is the same at every width");
  const email = person(info);
  const memberId = await memberIdOf(email);
  await resetExpenseClaims(memberId);
  await resetAttendanceAndLeave(memberId);
  // One row in each group, all this person's: the started day waits as Present, a leave
  // request, an overtime note and a claim.
  await signIn(page, email, PASSWORD);
  const today = todayIST();
  await rpcAs(email, PASSWORD, "leave_submit", {
    type: "leave",
    start_date: addISTDays(today, 20),
    end_date: addISTDays(today, 20),
  });
  await rpcAs(email, PASSWORD, "extra_work_note_submit", {
    kind: "overtime",
    work_date: today,
    note: "Late colour pass",
  });
  const [travel] = await serviceSelect<{ id: string }>(
    "list_items?list_key=eq.expense_category&name=eq.Travel&archived_at=is.null&select=id",
  );
  await rpcAs(email, PASSWORD, "expense_claim_submit", {
    expense_date: today,
    amount: 80,
    category_id: travel?.id,
    note: "Auto to the studio",
  });

  await signInOwner(page);
  await openApprovals(page);
  const groups = page.locator('[data-slot="approval-group"]');
  const member = await memberIdOf(person(info));
  await expect(groups.filter({ has: page.locator(`[data-member="${member}"]`) })).toHaveCount(4);
  const order = await groups.evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute("data-group")),
  );
  // Staff tasks (4.5) come after, when any wait for the Owner (other specs' tasks may).
  expect(order.filter((group) => group !== "tasks")).toEqual([
    "attendance",
    "leave",
    "extra-work",
    "expenses",
  ]);
  if (order.includes("tasks")) expect(order.at(-1)).toBe("tasks");
});

test.describe("installed: the back order of the claim form and the Owner's review", () => {
  test.skip(({ isMobile }) => !isMobile, "the installed app is a phone");

  test("back closes the category select, then the claim form, then leaves Expenses", async ({
    page,
  }, info) => {
    await runInstalled(page);
    await signIn(page, person(info), PASSWORD);
    await page.goto("/leave/expenses");
    await page.getByRole("button", { name: "Add expense" }).click();
    const dialog = claimDialog(page);
    await dialog.getByLabel("Category").click();
    const select = page.locator('[data-slot="select-sheet"]');
    await expect(select).toBeVisible();
    await expectBackStack(page, [
      { closes: select, url: /\/leave\/expenses$/ },
      { closes: dialog, url: /\/leave\/expenses$/ },
      { url: /\/my-day$/ },
    ]);
  });

  test("back closes the Withdraw confirmation, then the claim, then leaves Expenses", async ({
    page,
  }, info) => {
    await resetExpenseClaims(await memberIdOf(person(info)));
    await runInstalled(page);
    await signIn(page, person(info), PASSWORD);
    await page.goto("/leave/expenses");
    await page.getByRole("button", { name: "Add expense" }).click();
    const dialog = claimDialog(page);
    await dialog.getByLabel("Amount (₹)").fill("60");
    await pickCategory(page, dialog, "Food");
    await dialog.getByLabel("What was it for?").fill("Lunch at the shoot");
    await dialog.getByRole("button", { name: "Add claim" }).click();
    await expect(dialog).toBeHidden();
    // The form's commit backed its entry out, and the category select's (overlay-history, the
    // v3.5 walk): nothing is left behind, so the stack below is My Day, then Expenses.
    const claim = await openPanel(claimRows(page).first());
    await claim.getByRole("button", { name: "Withdraw" }).click();
    const withdraw = page.getByRole("alertdialog", { name: "Withdraw this claim?" });
    await expect(withdraw).toBeVisible();
    await expectBackStack(page, [
      { closes: withdraw, url: /\/leave\/expenses$/ },
      { closes: claim, url: /\/leave\/expenses$/ },
      { url: /\/my-day$/ },
    ]);
  });

  test("the tabs replace: one back from Expenses leaves Claims", async ({ page }, info) => {
    await runInstalled(page);
    await signIn(page, person(info), PASSWORD);
    await page.goto("/leave/extra-work");
    await page.getByRole("link", { name: "Expenses", exact: true }).click();
    await expect(page).toHaveURL(/\/leave\/expenses$/);
    await page.getByRole("link", { name: "Extra work", exact: true }).click();
    await expect(page).toHaveURL(/\/leave\/extra-work$/);
    await expectBackStack(page, [{ url: /\/my-day$/ }]);
  });

  test("End day's Yes opens the form; back closes it and stays on My Day", async ({
    page,
  }, info) => {
    await resetAttendanceAndLeave(await memberIdOf(person(info)));
    await runInstalled(page);
    await signIn(page, person(info), PASSWORD);
    await expect(page).toHaveURL(/\/my-day$/);
    await page
      .locator('[data-slot="attendance-strip"]')
      .getByRole("button", { name: "End day" })
      .click();
    const confirm = page.getByRole("alertdialog", { name: "End your day?" });
    await confirm.getByRole("radio", { name: "Yes" }).check();
    await confirm.getByRole("button", { name: "End day, add expenses" }).click();
    const dialog = claimDialog(page);
    await expect(dialog).toBeVisible();
    await page.goBack();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/\/my-day$/);
    await expect(page.locator('[data-slot="attendance-strip"]')).toHaveAttribute(
      "data-kind",
      "ended",
    );
  });

  test("Settings → Expenses: back closes a category's actions and its rename, then goes up", async ({
    page,
  }) => {
    await runInstalled(page);
    await signIn(page, USERS.owner.email, USERS.owner.password);
    await page.goto("/settings");
    await hydrated(page);
    await page.getByRole("link", { name: "Expenses" }).click();
    await expect(page).toHaveURL(/\/settings\/expenses$/);
    const actions = page.locator('[data-slot="list-item-actions"]');
    await page.getByRole("button", { name: "Actions for Travel" }).click();
    await expect(actions).toBeVisible();
    await expectBackStack(page, [{ closes: actions, url: /\/settings\/expenses$/ }]);
    await page.getByRole("button", { name: "Actions for Travel" }).click();
    await actions.getByRole("button", { name: "Rename" }).click();
    const rename = page.getByRole("dialog");
    await expect(rename).toBeVisible();
    await expectBackStack(page, [
      { closes: rename, url: /\/settings\/expenses$/ },
      { url: /\/settings$/ },
    ]);
  });

  test("back closes the reject dialog, then the review sheet, then leaves Approvals", async ({
    page,
  }, info) => {
    const memberId = await memberIdOf(person(info));
    await resetExpenseClaims(memberId);
    await runInstalled(page);
    await signIn(page, person(info), PASSWORD);
    await page.goto("/leave/expenses");
    await page.getByRole("button", { name: "Add expense" }).click();
    const dialog = claimDialog(page);
    await dialog.getByLabel("Amount (₹)").fill("40");
    await pickCategory(page, dialog, "Other");
    await dialog.getByLabel("What was it for?").fill("Parking at the venue");
    await dialog.getByRole("button", { name: "Add claim" }).click();
    await expect(dialog).toBeHidden();

    await signInOwner(page);
    await page.goto("/today");
    await openApprovals(page);
    const sheet = await openReview(await expenseRows(page, info));
    await sheet.getByRole("button", { name: "Reject…" }).click();
    const reject = page.getByRole("dialog", { name: /Reject .*'s claim\?/ });
    await expect(reject).toBeVisible();
    await expectBackStack(page, [
      { closes: reject, url: /\/approvals$/ },
      { closes: sheet, url: /\/approvals$/ },
      { url: /\/today$/ },
    ]);
  });
});

// v3.13 (owner 8 Dec 2026): Settings → Expenses → Pay day, the Owner's (one project: the organisation's
// setting is shared, so the parallel projects never race on it). A day outside 1–28 is refused with
// its message; a saved day reads back after a reload; the default is restored after.
test("v3.13: the Owner sets the pay day; a day outside 1 to 28 is refused", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "one project changes the shared setting");
  await signInOwner(page);
  await page.goto("/settings/expenses");
  const form = page.locator('[data-slot="pay-day-form"]');
  const field = form.getByLabel("Pay day: day of the month");
  const save = form.getByRole("button", { name: "Save pay day" });
  try {
    await field.fill("30");
    await save.click();
    await expect(form).toContainText("Pick a day from 1 to 28.");
    // The refused value stays to be corrected (owner walk, 8 Dec).
    await expect(field).toHaveValue("30");
    await field.fill("15");
    await save.click();
    await expect(page.getByText("Pay day saved")).toBeVisible();
    await page.reload();
    await expect(
      page.locator('[data-slot="pay-day-form"]').getByLabel("Pay day: day of the month"),
    ).toHaveValue("15");
  } finally {
    await page.goto("/settings/expenses");
    await page
      .locator('[data-slot="pay-day-form"]')
      .getByLabel("Pay day: day of the month")
      .fill("1");
    await page
      .locator('[data-slot="pay-day-form"]')
      .getByRole("button", { name: "Save pay day" })
      .click();
    await expect(page.getByText("Pay day saved")).toBeVisible();
  }
});
