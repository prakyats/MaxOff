import { expect, type Locator, type Page, test, type TestInfo } from "@playwright/test";

import {
  expectNoHorizontalScroll,
  expectSettled,
  hydrated,
  scrollByHand,
  scrollPlace,
} from "../helpers";
import { type Api, asMember } from "./as-member";
import {
  ADMIN_CLAIM,
  ADMIN_LEAVE,
  APPROVED_LEAVE,
  claimOf,
  EVENING,
  eveningOf,
  leaveOf,
  PAID_CLAIM,
  REJECTED_CLAIM,
  TO_BE_PAID,
  WAITING_CLAIM,
  WAITING_LEAVE,
  type WalkRow,
  WHY_REJECTED,
  WITHDRAWN_CLAIM,
  WITHDRAWN_LEAVE,
} from "./calm-attendance-items";
import { HOME, justLooking } from "./role";

/**
 * The calm Attendance, Claims and Alerts (owner, 23 Dec 2026), walked as a person does on its branch
 * preview (docs/handoff/calm-attendance-owner-walk-script.md), as the walk's role (`WALK_ROLE`), at the
 * laptop width and at 375 px, with real taps on the phone. It finds what `calm-attendance-items.walk.ts`
 * made (as staff, admin, then owner), opens each kind of row, checks what the line left out, and goes Back
 * to the same place. It decides nothing. Records are found by their id: CI's logs are public.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const phone = (info: TestInfo) => info.project.name.startsWith("phone");
const press = (info: TestInfo, target: Locator) => (phone(info) ? target.tap() : target.click());
const panel = (page: Page) => page.locator('[data-slot="review-sheet"]:visible').first();
const row = (page: Page, slot: string, id: string) =>
  page.locator(`[data-hold-tap="${slot}:${id}"]`);

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await hydrated(page);
  await expectSettled(page);
  await justLooking(page);
}

/** Signed in, live and past "Started working?", with the member's own way to ask the database. */
async function start(page: Page): Promise<{ api: Api; errors: string[] }> {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await open(page, HOME);
  return { api: await asMember(page), errors };
}

/** The walk's own record; without one, the data was not made yet. */
async function ours(api: Api, path: string): Promise<string> {
  const [found] = await api<WalkRow[]>(path);
  expect(found, "made by calm-attendance-items: run it as staff, admin, then owner").toBeTruthy();
  return found!.id;
}

/** Opens a line where it stands, checks its panel, then Back to the same place. */
async function openAndBack(
  page: Page,
  info: TestInfo,
  target: Locator,
  opened: (sheet: Locator) => Promise<void>,
): Promise<void> {
  const home = page.url();
  const tapped = await scrollByHand(page, target);
  await press(info, target);
  await expect(panel(page)).toBeVisible();
  await opened(panel(page));
  await page.goBack();
  await expect(page.locator('[data-slot="review-sheet"]')).toBeHidden();
  expect(page.url()).toBe(home);
  await samePlace(page, tapped);
}

const samePlace = (page: Page, tapped: number) =>
  expect
    .poll(async () => Math.abs((await scrollPlace(page)) - tapped), {
      message: "Back returns to the same place",
    })
    .toBeLessThanOrEqual(2);

/** A line is one tap: nothing else on it can be pressed. */
async function noButtons(rows: Locator): Promise<void> {
  const inside = await rows.evaluateAll(
    (all) => all.filter((one) => one.querySelector("button, a, input") !== null).length,
  );
  expect(inside, "lines with a button on them").toBe(0);
}

/** Unfolds the list's last line, without a step in Back. */
async function unfold(page: Page, info: TestInfo, slot: string, hidden: Locator): Promise<void> {
  await expect(hidden).toHaveCount(0);
  const steps = await page.evaluate(() => history.length);
  const fold = page.locator(`[data-slot="${slot}"]`);
  await expect(fold).toHaveText(/^\d+ withdrawn$/);
  await scrollByHand(page, fold);
  await press(info, fold);
  await expect(hidden).toBeVisible();
  expect(await page.evaluate(() => history.length)).toBe(steps);
}

/** A question over a panel: Back closes it, and the panel is still there. */
async function asksAndBack(page: Page, info: TestInfo, button: string): Promise<void> {
  await press(info, panel(page).getByRole("button", { name: button, exact: true }));
  const question = page.locator('[role="alertdialog"]:visible, [role="dialog"]:visible').last();
  await expect(question.getByRole("heading")).toBeVisible();
  await expect(question).not.toHaveAttribute("data-slot", "review-sheet");
  await page.goBack();
  await expect(question.getByRole("button", { name: button, exact: true })).toBeVisible();
  await expect(panel(page)).toBeVisible();
}

test("Attendance › Leave requests: by date, each opening the rest and its buttons", async ({
  page,
}, info) => {
  test.skip(ROLE === "owner", "the Owner asks for no leave");
  test.setTimeout(120_000);
  const { api, errors } = await start(page);
  const waiting = await ours(api, leaveOf(ROLE === "staff" ? WAITING_LEAVE : ADMIN_LEAVE));
  await open(page, "/leave");
  await expectNoHorizontalScroll(page);
  const facts = page.locator('main [data-slot="leave-balance"]');
  await expect(facts).toContainText(/Taken in [A-Z][a-z]+, to today:/);
  await expect(facts).toContainText("Comp leave");
  await noButtons(page.locator('main [data-slot="leave-row"]'));

  const ahead = page.locator('section[data-slot="leave-ahead"]');
  if (!phone(info)) {
    await expect(ahead.locator('[data-slot="plain-names"]')).toContainText(/Dates.*Leave.*Status/);
  }
  const asked = row(page, "leave-row", waiting);
  await expect(asked.locator('[data-slot="waiting-sign"]')).toBeVisible();
  await openAndBack(page, info, asked, async (sheet) => {
    await expect(sheet).toContainText(ROLE === "staff" ? WAITING_LEAVE : ADMIN_LEAVE);
    await asksAndBack(page, info, "Withdraw");
  });

  if (ROLE === "staff") {
    const approved = await ours(api, leaveOf(APPROVED_LEAVE, "&state=eq.approved"));
    await expect(row(page, "leave-row", approved)).toContainText("Approved");
    // The nearest first: the one that waits is a month sooner.
    const order = await ahead
      .locator('[data-slot="leave-row"]')
      .evaluateAll((rows) => rows.map((one) => (one as HTMLElement).dataset.holdTap));
    expect(order.indexOf(`leave-row:${waiting}`)).toBeLessThan(
      order.indexOf(`leave-row:${approved}`),
    );
    await openAndBack(page, info, row(page, "leave-row", approved), async (sheet) => {
      await expect(sheet.getByRole("button", { name: "Ask to cancel", exact: true })).toBeVisible();
      await asksAndBack(page, info, "Change");
    });
    const takenBack = await ours(api, leaveOf(WITHDRAWN_LEAVE));
    await unfold(page, info, "leave-withdrawn", row(page, "leave-row", takenBack));
  }
  expect(errors, "no script error on the way").toEqual([]);
});

test("Attendance › Attendance: a line a day, and a note on a day of the last week", async ({
  page,
}, info) => {
  test.skip(ROLE === "owner", "the Owner has no attendance");
  test.setTimeout(120_000);
  const { errors } = await start(page);
  await open(page, "/leave");
  await press(
    info,
    page.locator('[data-slot="leave-tabs"]').getByRole("link", { name: "Attendance" }),
  );
  await expect(page).toHaveURL(/\/leave\/attendance$/);
  await expectSettled(page);
  await expectNoHorizontalScroll(page);
  const days = page.locator('[data-slot="own-day"]');
  test.skip((await days.count()) === 0, "nothing recorded this month yet");
  await noButtons(days);

  // The days that take a note are the last seven: the button is there on a laptop as on a phone.
  let offered = 0;
  for (let at = 0; at < Math.min(await days.count(), 7) && offered === 0; at += 1) {
    await openAndBack(page, info, days.nth(at), async (sheet) => {
      const add = sheet.getByRole("button", { name: /^(Add overtime note|I worked that day)$/ });
      if ((await add.count()) === 0) return;
      offered += 1;
      await press(info, add);
      const form = page.locator('[data-slot="extra-work-note-dialog"]');
      await expect(form).toBeVisible();
      await page.goBack();
      await expect(form).toBeHidden();
      await expect(sheet).toBeVisible();
    });
  }
  expect(offered, "a day of the last week offers a note").toBe(1);

  const steps = await page.evaluate(() => history.length);
  await press(info, page.getByRole("link", { name: "Previous month" }));
  await expect(page).toHaveURL(/month=/);
  expect(await page.evaluate(() => history.length)).toBe(steps);
  expect(errors, "no script error on the way").toEqual([]);
});

test("Claims › Extra work: comp leave on one line, and what the Owner answered", async ({
  page,
}, info) => {
  test.skip(ROLE !== "staff", "the evening is the Crew member's");
  const { api, errors } = await start(page);
  const evening = await ours(api, eveningOf());
  await open(page, "/leave/extra-work");
  await expectNoHorizontalScroll(page);
  await openAndBack(page, info, page.locator('[data-slot="comp-leave-open"]'), async (sheet) => {
    await expect(sheet.locator('[data-slot="comp-credit"]').first()).toBeVisible();
  });
  const note = row(page, "extra-work-note", evening);
  await expect(note).toContainText(EVENING);
  await expect(note).toContainText("1 comp leave granted");
  await openAndBack(page, info, note, async (sheet) => {
    await expect(sheet).toContainText(/1 comp leave granted · use by \d{1,2} [A-Z][a-z]{2}/);
  });
  expect(errors, "no script error on the way").toEqual([]);
});

test("Claims › Expenses: to be paid first, with its receipt; only their own", async ({
  page,
}, info) => {
  test.skip(ROLE === "owner", "the Owner's claims are on Approvals and Reports");
  test.setTimeout(120_000);
  const { api, errors } = await start(page);
  const claims = page.locator('[data-slot="expense-claim"]');
  await open(page, "/leave/expenses");
  await expectNoHorizontalScroll(page);
  await noButtons(claims);

  if (ROLE === "admin") {
    const own = await ours(api, claimOf(ADMIN_CLAIM));
    await expect(row(page, "expense-claim", own)).toBeVisible();
    // Another person's claim is nowhere, folded lines included.
    const notes = [TO_BE_PAID, WAITING_CLAIM, REJECTED_CLAIM, PAID_CLAIM, WITHDRAWN_CLAIM];
    for (const note of notes) {
      expect(await api<WalkRow[]>(claimOf(note)), "not even by asking").toEqual([]);
      await expect(claims.filter({ hasText: note })).toHaveCount(0);
    }
    return;
  }

  const heads = await page.locator("main section h2").allTextContents();
  const kinds = heads.map((head) => head.split(" · ")[0]!);
  const usual = ["To be paid", "Waiting for the Owner", "Rejected", "Paid"];
  expect(kinds).toEqual(usual.filter((kind) => kinds.includes(kind)));
  expect(heads[0]).toMatch(/^To be paid · \d+ · ₹[\d,.]+$/);

  const paidNext = await ours(api, claimOf(TO_BE_PAID));
  await openAndBack(page, info, row(page, "expense-claim", paidNext), async (sheet) => {
    const photo = sheet.getByRole("img", { name: "Your receipt" });
    await expect(photo).toBeVisible();
    await expect
      .poll(() => photo.evaluate((image) => (image as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);
  });
  await expect(row(page, "expense-claim", await ours(api, claimOf(REJECTED_CLAIM)))).toContainText(
    WHY_REJECTED,
  );
  await expect(row(page, "expense-claim", await ours(api, claimOf(PAID_CLAIM)))).toContainText(
    /paid \d{1,2} [A-Z][a-z]{2} \d{4}/,
  );
  const waits = await ours(api, claimOf(WAITING_CLAIM));
  await openAndBack(page, info, row(page, "expense-claim", waits), async () => {
    await asksAndBack(page, info, "Withdraw");
  });
  const twice = await ours(api, claimOf(WITHDRAWN_CLAIM));
  await unfold(page, info, "claims-withdrawn", row(page, "expense-claim", twice));
  expect(errors, "no script error on the way").toEqual([]);
});

test("Alerts: one row of controls; the Crew's whole, the Owner's and an Admin's a line each", async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  const { errors } = await start(page);
  await open(page, "/notifications");
  await expectNoHorizontalScroll(page);
  const bar = page.locator('main [data-slot="alerts-bar"]');
  const filter = page.getByRole("navigation", { name: "Show alerts" });
  // All, Unread and what stands at their right are one row.
  const [height, one] = await Promise.all([
    bar.evaluate((box) => box.getBoundingClientRect().height),
    filter.evaluate((box) => box.getBoundingClientRect().height),
  ]);
  expect(height).toBeLessThanOrEqual(one + 1);
  const steps = await page.evaluate(() => history.length);
  await press(info, filter.getByRole("link", { name: /^Unread/ }));
  await expect(page).toHaveURL(/show=unread/);
  await press(info, filter.getByRole("link", { name: "All", exact: true }));
  await expect(page).toHaveURL(/\/notifications$/);
  expect(await page.evaluate(() => history.length)).toBe(steps);
  await expectSettled(page);

  if (ROLE === "staff") {
    const cut = await page
      .locator('[data-slot="notification-body"]')
      .evaluateAll((all) => all.filter((one) => one.scrollHeight > one.clientHeight + 1).length);
    expect(cut, "alerts whose text is cut").toBe(0);
    expect(errors, "no script error on the way").toEqual([]);
    return;
  }

  if (ROLE === "owner") {
    // One person's claims of one day are one line, with the hourglass while one of them waits.
    const waits = page.locator('[data-slot="waiting-sign"]');
    const several = page
      .locator('[data-slot="notification-several"]')
      .filter({ hasText: /added \d+ expense claims/ })
      .filter({ has: waits })
      .first();
    await expect(several).toBeVisible();
    const before = await page.evaluate(() => history.length);
    await scrollByHand(page, several);
    await press(info, several.getByRole("button"));
    expect(await page.evaluate(() => history.length)).toBe(before);
    // Opened in place, right under it; the one that waits says so, and leads to Approvals.
    const inside = several.locator(
      'xpath=following-sibling::li[.//*[@data-slot="waiting-sign"]][1]',
    );
    await expect(inside).toBeVisible();
    const tapped = await scrollByHand(page, inside);
    await press(info, inside.getByRole("link").first());
    await expect(page).toHaveURL(/\/approvals/);
    await expectSettled(page);
    // As every alert (ARCHITECTURE §14.2 h): Back is the page above what it opened, then Alerts.
    await page.goBack();
    await expect(page).not.toHaveURL(/\/approvals/);
    if (!page.url().endsWith("/notifications")) {
      await expectSettled(page);
      await page.goBack();
    }
    await expect(page).toHaveURL(/\/notifications$/);
    await expect(inside).toBeVisible();
    await samePlace(page, tapped);
  }
  expect(errors, "no script error on the way").toEqual([]);
});

test("a person's leave and days, as the Owner sees them: as they were", async ({ page }, info) => {
  test.skip(ROLE !== "owner", "the Owner's view");
  const { api, errors } = await start(page);
  // The Crew member whose leave the walk made: their page has rows, and what the Owner does with them.
  const [asked] = await api<{ member_id: string }[]>(
    leaveOf(APPROVED_LEAVE, "&state=eq.approved").replace("select=id", "select=member_id"),
  );
  for (const [tab, live] of [
    ["leave", page.locator("main").getByRole("button", { name: /^Cancel/ })],
    [
      "attendance",
      page.locator('main [data-slot="history-note"]', { hasText: "Tap a day to correct it." }),
    ],
  ] as const) {
    await open(page, `/people/${asked!.member_id}/${tab}`);
    await expectNoHorizontalScroll(page);
    await expect(
      page.locator('main [data-slot="leave-row"], main [data-slot="own-day"]'),
    ).toHaveCount(0);
    // On a phone, a leave's buttons are in the card that is tapped open.
    if (tab === "leave" && phone(info)) {
      const approved = page.locator('main [data-slot="data-card"]', { hasText: "Approved" });
      await approved.getByRole("button").first().click();
      await expect(
        page
          .locator('[role="dialog"]')
          .getByRole("button", { name: /^Cancel/ })
          .first(),
      ).toBeVisible();
      await page.goBack();
      continue;
    }
    await expect(live.first()).toBeVisible();
  }
  expect(errors, "no script error on the way").toEqual([]);
});

test("Help says what these pages look like", async ({ page }) => {
  const { errors } = await start(page);
  const topic = { owner: "owner-bell", admin: "admin-alerts", staff: "attendance-tab" }[ROLE];
  await open(page, `/me/guide#${topic}`);
  const opened = page.locator(`[data-slot="guide-topic"][data-topic="${topic}"]`);
  await expect(opened.locator('[data-slot="guide-topic-body"]')).toBeVisible();
  expect(errors, "no script error on the way").toEqual([]);
});
