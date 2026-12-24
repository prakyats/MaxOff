import { expect, type Locator, type Page, test, type TestInfo } from "@playwright/test";

import { addISTDays, formatIST, istInstant, todayIST } from "../../src/core/time";
import { animationsSettled, expectNoHorizontalScroll, expectSettled, hydrated } from "../helpers";
import { asMember } from "./as-member";
import { justLooking } from "./role";

/**
 * The calm People pages (owner, 23 Dec 2026), walked as a person does on their branch preview, as the walk's
 * role (`WALK_ROLE`: `owner`, `admin` or `staff`), at the laptop width and at 375 px with real taps on the
 * phone. `calm-people-items` first: a Crew member has two days of leave waiting and a shoot tomorrow. At the
 * laptop width the Owner approves one and cancels it again; everything else only reads. Another walk's
 * requests may stand beside its own, so it finds its own by their name and never takes "the first" one. It
 * says what it met in kinds and counts only: CI's logs are public.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const like = encodeURIComponent("WALK people*");
const phone = (info: TestInfo) => info.project.name.startsWith("phone");
const press = (info: TestInfo, target: Locator) => (phone(info) ? target.tap() : target.click());

function walked(info: TestInfo, what: string): void {
  info.annotations.push({ type: "walked", description: what });
  process.stdout.write(`walk [${info.project.name}] ${what}\n`);
}

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await hydrated(page);
  await expectSettled(page);
  await justLooking(page);
}

async function arrived(page: Page, url: RegExp): Promise<void> {
  await expect(page).toHaveURL(url);
  await hydrated(page);
  await expectSettled(page);
}

/** The person the items were made for. */
async function theirId(page: Page): Promise<string> {
  const api = await asMember(page);
  const [asked] = await api<{ member_id: string }[]>(
    `leave_requests?reason=like.${like}&select=member_id&order=created_at.desc&limit=1`,
  );
  expect(asked, "run calm-people-items first, as staff and as owner").toBeDefined();
  return asked!.member_id;
}

/** The walk's own request that waits, and the day a row says for it ("5 Mar"). */
async function ownWaiting(page: Page): Promise<{ id: string; day: RegExp }> {
  const api = await asMember(page);
  const [asked] = await api<{ id: string; start_date: string }[]>(
    `leave_requests?reason=like.${like}&state=eq.submitted&select=id,start_date&order=start_date&limit=1`,
  );
  expect(asked, "a request of this walk waits: run calm-people-items as staff").toBeDefined();
  const day = formatIST(istInstant(asked!.start_date, "12:00"), "d MMM");
  return { id: asked!.id, day: new RegExp(`(?<!\\d)${day}`) };
}

// A page the browser throws away and draws again loses the tap in that moment.
test.beforeEach(async ({ page }) => {
  page.on("pageerror", (error) => {
    throw error;
  });
});

test("People: a status only when it is not Active; the orders; an Admin's bookings say who booked them", async ({
  page,
}, info) => {
  test.skip(ROLE === "staff", "the Crew have no People");
  await open(page, "/people");
  await expect(page.getByText("Active", { exact: true }).locator("visible=true")).toHaveCount(0);
  await expectNoHorizontalScroll(page);
  if (!phone(info)) {
    const words = page.locator('[data-slot="people-order"]');
    await expect(words).toHaveText(ROLE === "owner" ? "Name·Status·Joined" : "Name·Status");
    if (ROLE === "owner") {
      await words.getByRole("button", { name: "Order by joined" }).click();
      await expect(page.locator("tbody tr td:first-child p.text-xs").first()).toHaveText(
        /(joined|invited|added) \d{1,2} \w{3} \d{4}$/,
      );
      await words.getByRole("button", { name: "Order by name" }).click();
    }
  }
  if (ROLE === "admin") {
    const booked = page
      .locator('[data-slot="people-next"], [data-slot="people-today"][data-kind="booked"]')
      .locator("visible=true");
    for (const line of await booked.all()) await expect(line).toContainText("booked by");
    walked(info, `People: ${await booked.count()} bookings, each says who booked it`);
  }
  // A person opens, and Back returns.
  const person =
    ROLE === "owner"
      ? page.locator(`a[href="/people/${await theirId(page)}"]`).locator("visible=true")
      : page.locator('main a[href^="/people/"]').locator("visible=true").last();
  await press(info, person.first());
  await arrived(page, /\/people\/[0-9a-f-]{36}$/);
  await expect(page.locator('[data-slot="person-facts"]')).toBeVisible();
  if (ROLE === "admin") {
    await expect(page.getByRole("link", { name: "Leave", exact: true })).toHaveCount(0);
  }
  await page.goBack();
  await arrived(page, /\/people$/);
});

test("Everyone today: who is where, no filters, a tap opens their Attendance or their Leave", async ({
  page,
}, info) => {
  test.skip(ROLE !== "owner", "the Owner's");
  await open(page, "/today");
  await press(info, page.locator('[data-slot="today-attendance-row"]').getByRole("link"));
  await arrived(page, /\/today\/people$/);
  await expect(page.locator('[data-slot="people-filter"]')).toHaveCount(0);
  await expectNoHorizontalScroll(page);
  const rows = page.locator('[data-slot="board-row"], [data-slot="board-yesterday-row"]');
  const count = await rows.count();
  walked(info, `Everyone today: ${count} people`);
  if (count > 0) {
    await press(info, rows.first());
    await arrived(page, /\/people\/[0-9a-f-]{36}\/(attendance(\?.*)?|leave)$/);
    await page.goBack();
    await arrived(page, /\/today\/people$/);
  }
  // An old address with a filter opens the whole page.
  await open(page, "/today/people?group=absent");
  await expect(rows).toHaveCount(count);
});

test("a person: what needs the Owner first, their card, their leave decided there, their days, their month's tasks", async ({
  page,
}, info) => {
  test.skip(ROLE !== "owner", "the Owner's");
  test.setTimeout(120_000);
  const id = await theirId(page.context().pages()[0] ?? page).catch(async () => {
    await open(page, "/today");
    return theirId(page);
  });
  await open(page, `/people/${id}`);
  await expectNoHorizontalScroll(page);
  const own = await ownWaiting(page);
  const needs = page
    .locator('[data-slot="person-need"]')
    .filter({ hasText: "Leave" })
    .filter({ hasText: own.day });
  await expect(needs).toBeVisible();
  await expect(page.locator('[data-slot="person-leave"]')).toContainText("Comp leave:");

  // Edit in the card opens the form; Cancel closes it and nothing changed.
  const card = page.locator('[data-slot="person-profile"]');
  await press(info, card.getByRole("button", { name: "Edit" }));
  await expect(card.getByLabel("Full name")).toBeVisible();
  await press(info, page.getByRole("button", { name: "Cancel", exact: true }));
  await expect(card.getByLabel("Full name")).toHaveCount(0);

  await press(info, needs);
  await arrived(page, /\/leave$/);
  await expect(page).toHaveTitle(/ · Leave · MaxOff$/);
  const waiting = page.locator('[data-slot="approval-group"][data-group="leave"]');
  const row = waiting.locator('[data-slot="approval-row"]').filter({ hasText: own.day });
  const panel = page.locator('[data-slot="review-sheet"]');
  await press(info, row.locator('[data-slot="approval-row-open"]'));
  await expect(panel).toContainText("WALK people");
  await expect(panel.getByRole("button", { name: "Reject…" })).toBeVisible();
  await animationsSettled(page);
  await page.goBack();
  await expect(panel).toBeHidden();
  if (!phone(info)) {
    // Approved there (after its Undo), then cancelled again from the leave a tap opens.
    await row.getByRole("button", { name: "Approve" }).click();
    await expect(row).toHaveCount(0, { timeout: 15_000 });
    const coming = page.locator(`[data-slot="leave-row"][data-hold-tap="leave-row:${own.id}"]`);
    await expect(coming).toContainText("Approved", { timeout: 15_000 });
    await coming.click();
    await expect(panel).toContainText("WALK people");
    await panel.getByRole("button", { name: "Cancel leave" }).click();
    const dialog = page.locator('[data-slot="dialog-content"]');
    await dialog.getByLabel("Reason").fill("The walk is over");
    await dialog.getByRole("button", { name: "Cancel leave" }).click();
    await expect(dialog).toBeHidden();
    await expect(panel).toBeHidden();
    await expect(coming).toContainText("Cancelled");
    walked(info, "a day of leave approved and cancelled on the person's page");
  }
  await expectNoHorizontalScroll(page);

  await press(info, page.getByRole("link", { name: "Attendance", exact: true }));
  await arrived(page, /\/attendance$/);
  const days = page.locator('[data-slot="person-day"]');
  walked(info, `Attendance: ${await days.count()} days this month`);
  if ((await days.count()) > 0) {
    await press(info, days.first());
    await expect(panel).toBeVisible();
    await animationsSettled(page);
    await page.goBack();
    await expect(panel).toBeHidden();
  }
  await expectNoHorizontalScroll(page);

  await press(info, page.getByRole("link", { name: "Month", exact: true }));
  await arrived(page, /\/month$/);
  await press(info, page.locator('[data-slot="person-month-tasks"]'));
  await arrived(page, new RegExp(`/tasks/all\\?person=${id}$`));
  await press(info, page.locator('[data-slot="page-back"]:visible'));
  await arrived(page, new RegExp(`/people/${id}/month$`));
});

test("the day opened from the calendar's month: its lines, then who is booked and by whom", async ({
  page,
}, info) => {
  const tomorrow = addISTDays(todayIST(), 1);
  await open(page, `/calendar?date=${tomorrow}`);
  if (phone(info)) {
    await press(info, page.locator('button[data-slot="calendar-handle"]'));
    await expect(page.locator('[data-slot="calendar-phone"]')).toHaveAttribute("data-size", "3");
  }
  await press(
    info,
    page
      .locator(`[data-slot="calendar-day"][data-date="${tomorrow}"]`)
      .locator("visible=true")
      .first(),
  );
  const sheet = page.locator('[data-calendar="day-sheet"]');
  await expect(sheet).toBeVisible();
  await animationsSettled(page);
  if (ROLE !== "staff") {
    const booked = sheet.locator('[data-slot="calendar-booking"]');
    await expect(booked.first()).toContainText(/by \S/);
    await expect(sheet.getByRole("columnheader")).toHaveCount(0);
    walked(info, `tomorrow: ${await booked.count()} bookings, each with who made it`);
  } else {
    await expect(sheet.locator('[data-slot="calendar-booking"]')).toHaveCount(0);
  }
  await page.goBack();
  await expect(sheet).toBeHidden();
});
