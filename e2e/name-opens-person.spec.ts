import type { Locator, Page, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";
import {
  acceptFixtureInvite,
  animationsSettled,
  approvalRowOf,
  hydrated,
  inviteFixturePerson,
  openReview,
  removeFixturePerson,
  runInstalled,
  serviceInsert,
  serviceSelect,
  storageStateFor,
  unfoldApprovals,
} from "./helpers";
import { addISTDays, istInstant, todayIST } from "../src/core/time";

/**
 * The name at the head of a window on the Owner's Approvals (and Today) opens that person's page
 * (owner 26 Dec 2026, `WindowPerson`): a waiting day, an extra-work note, a claim and a request for
 * leave. The window goes first, so Back finds the list with nothing open (ARCHITECTURE §14.2 a, b).
 */
test.use({ storageState: storageStateFor("owner") });
test.describe.configure({ mode: "serial" });

/** Long enough to wrap on a phone, in the title and in the line under it. */
const LONG = "Venkatanarasimharajuvaripeta Raghunathan Subramaniam";
const isPhone = (info: TestInfo) => info.project.name !== "desktop";
const mailOf = (info: TestInfo) => `name-opens-${info.project.name}@maxoff.local`;
let person = { id: "", name: "" };

test.beforeEach(async ({ page }, info) => {
  const today = todayIST();
  person = { id: "", name: info.title.includes("long name") ? LONG : "Nila Window" };
  await removeFixturePerson(mailOf(info));
  person.id = (await inviteFixturePerson(mailOf(info), person.name)).id;
  await acceptFixtureInvite(person.id, mailOf(info), "name-opens-local-password");
  await serviceInsert("attendance_days", {
    member_id: person.id,
    work_date: today,
    state: "pending_review",
    submitted_choice: "present",
    submitted_at: istInstant(today, "10:00"),
    started_at: istInstant(today, "10:00"),
    proposed_by_system: false,
  });
  await serviceInsert("extra_work_notes", {
    member_id: person.id,
    work_date: addISTDays(today, -1),
    kind: "overtime",
    duration_minutes: 60,
    note: "Late grade",
    state: "submitted",
  });
  await serviceInsert("leave_requests", {
    member_id: person.id,
    type: "leave",
    start_date: addISTDays(today, 30),
    end_date: addISTDays(today, 30),
    state: "submitted",
    source: "form",
  });
  const [category] = await serviceSelect<{ id: string }>(
    "list_items?list_key=eq.expense_category&archived_at=is.null&select=id&limit=1",
  );
  await serviceInsert("expense_claims", {
    member_id: person.id,
    expense_date: today,
    amount: 80,
    category_id: category?.id,
    note: "Auto to the studio",
    state: "submitted",
  });
  if (isPhone(info)) await runInstalled(page);
});
test.afterEach(async ({}, info) => {
  await removeFixturePerson(mailOf(info));
});

const nameIn = (sheet: Locator) => sheet.locator('[data-slot="window-person"]');

async function windowOf(page: Page, group: string): Promise<Locator> {
  await page.goto("/approvals");
  await hydrated(page);
  await unfoldApprovals(page);
  const sheet = await openReview(approvalRowOf(page, group, person.id));
  await expect(sheet).toBeVisible();
  return sheet;
}

/** The person's page stands; one Back, and the list it came from does, with no window. */
async function onTheirPageAndBack(page: Page, from: RegExp): Promise<void> {
  await expect(page).toHaveURL(new RegExp(`/people/${person.id}$`));
  await expect(page.locator("main").getByText(person.name).first()).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(from);
  await expect(page.locator('[data-slot="approval-row"]').first()).toBeVisible();
  await expect(page.locator('[data-slot="review-sheet"]')).toHaveCount(0);
}

for (const { group, what, title } of [
  { group: "attendance", what: "a waiting day", title: null },
  { group: "extra-work", what: "an extra-work note", title: null },
  { group: "expenses", what: "a claim", title: null },
  { group: "leave", what: "a request for leave", title: "Leave · 1 day" },
]) {
  test(`${what}: the name opens the person, and Back finds Approvals with no window`, async ({
    page,
  }, info) => {
    const sheet = await windowOf(page, group);
    const name = nameIn(sheet);
    await expect(name).toHaveText(person.name);
    // The window is called what it was: the arrow says nothing.
    await expect(
      page.getByRole("dialog", { name: title ?? person.name, exact: true }),
    ).toBeVisible();
    // Nothing gives the name the focus by itself.
    await expect(name).not.toBeFocused();
    if (isPhone(info)) await name.tap();
    else await name.click();
    await onTheirPageAndBack(page, /\/approvals$/);
  });
}

test("from Today too, and Back finds Today", async ({ page }, info) => {
  await page.goto("/today");
  await hydrated(page);
  const row = page.locator(`[data-slot="approval-row"][data-member="${person.id}"]`).first();
  // Today shows five at most; other tests' people may fill them.
  test.skip((await row.count()) === 0, "this person isn't among Today's five");
  const sheet = await openReview(row);
  await expect(nameIn(sheet)).toHaveText(person.name);
  if (isPhone(info)) await nameIn(sheet).tap();
  else await nameIn(sheet).click();
  await onTheirPageAndBack(page, /\/today$/);
});

test("a long name wraps, keeps its arrow and leaves the ✕ free; 44 px to tap on a phone", async ({
  page,
}, info) => {
  for (const group of ["attendance", "leave"]) {
    const sheet = await windowOf(page, group);
    // Not while it still comes in: every place is read from it standing.
    await animationsSettled(page);
    const name = nameIn(sheet);
    const close = sheet.getByRole("button", { name: "Close" });
    const box = (await name.boundingBox())!;
    const x = (await close.boundingBox())!;
    // The room to tap (`::after`) is what a tap there meets: read from the page itself.
    const reach = await name.evaluate((link) => {
      const rect = link.getBoundingClientRect();
      const meets = (px: number, py: number) => {
        const at = document.elementFromPoint(px, py);
        return at !== null && link.contains(at);
      };
      const middle = rect.left + Math.min(rect.width / 2, 40);
      let top = rect.top + rect.height / 2;
      let bottom = top;
      while (meets(middle, top - 1)) top -= 1;
      while (meets(middle, bottom + 1)) bottom += 1;
      return bottom - top;
    });
    if (isPhone(info)) expect(reach).toBeGreaterThanOrEqual(43);
    expect(box.x + box.width, "the name ends before the ✕").toBeLessThanOrEqual(x.x);
    expect(
      await close.evaluate((button) => {
        const rect = button.getBoundingClientRect();
        const at = document.elementFromPoint(rect.left + 2, rect.top + rect.height / 2);
        return at !== null && button.contains(at);
      }),
      "the ✕ has its whole room",
    ).toBe(true);
    // The arrow is on the last word's line, never on one of its own.
    const [word, arrow] = await name.evaluate((link) => {
      const last = link.querySelector("span")!;
      const range = document.createRange();
      range.selectNodeContents(last.firstChild!);
      return [
        range.getBoundingClientRect(),
        last.querySelector("svg")!.getBoundingClientRect(),
      ].map((rect) => rect.top + rect.height / 2);
    });
    expect(Math.abs(word! - arrow!)).toBeLessThan(8);
    await expect(sheet).toBeVisible();
  }
});

test("a claim whose Approve is on its way keeps its window: the name does nothing", async ({
  page,
}, info) => {
  const sheet = await windowOf(page, "expenses");
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/approvals*", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await held;
    await route.fallback();
  });
  await sheet.getByRole("button", { name: "Approve" }).click();
  await expect(sheet.getByRole("button", { name: "Approving…" })).toBeVisible();
  const name = nameIn(sheet);
  await expect(name).toHaveAttribute("aria-disabled", "true");
  // Held, it is no target to Playwright: tapped where it stands, as a finger would.
  if (isPhone(info)) await name.tap({ force: true });
  else await name.click({ force: true });
  await expect(sheet).toBeVisible();
  await expect(page).toHaveURL(/\/approvals$/);
  release();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/\/approvals$/);
});

/** As with every way off the page (`DelayedSends`): what waits out its Undo is sent, and says so. */
test("an approval still in its Undo is sent as the name is tapped, once", async ({
  page,
}, info) => {
  await page.goto("/approvals");
  await hydrated(page);
  await unfoldApprovals(page);
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/approvals/approve")) sent.push(request.url());
  });
  const day = approvalRowOf(page, "attendance", person.id);
  await day.getByRole("button", { name: "Approve" }).click();
  await expect(day).toHaveAttribute("data-state", "approved");
  expect(sent).toHaveLength(0);
  const sheet = await openReview(approvalRowOf(page, "leave", person.id));
  if (isPhone(info)) await nameIn(sheet).tap();
  else await nameIn(sheet).click();
  await expect(page).toHaveURL(new RegExp(`/people/${person.id}$`));
  await expect(page.getByRole("button", { name: "Undo" })).toHaveCount(0);
  await expect
    .poll(async () => {
      const [row] = await serviceSelect<{ state: string }>(
        `attendance_days?member_id=eq.${person.id}&select=state`,
      );
      return row?.state;
    })
    .toBe("approved");
  expect(sent).toHaveLength(1);
  await page.goBack();
  await expect(page).toHaveURL(/\/approvals$/);
  await expect(approvalRowOf(page, "leave", person.id)).toBeVisible();
  await expect(approvalRowOf(page, "attendance", person.id)).toHaveCount(0);
});

test("Ctrl and a click open a tab of its own; the window stays", async ({
  page,
  context,
}, info) => {
  test.skip(isPhone(info), "a mouse and a keyboard");
  const sheet = await windowOf(page, "attendance");
  const opened = context.waitForEvent("page");
  await nameIn(sheet).click({ modifiers: ["ControlOrMeta"] });
  const tab = await opened;
  await expect(tab).toHaveURL(new RegExp(`/people/${person.id}$`));
  await expect(sheet).toBeVisible();
  await expect(page).toHaveURL(/\/approvals$/);
  await tab.close();
});
