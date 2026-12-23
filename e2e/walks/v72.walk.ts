import { expect, type Locator, type Page, test, type TestInfo } from "@playwright/test";

import { addISTDays, todayIST } from "../../src/core/time";
import { expectNoHorizontalScroll, expectSettled, hydrated, scrollByHand } from "../helpers";
import { type Api, asMember } from "./as-member";
import { HOME, justLooking } from "./role";
import { crewMember, dayWords, ownDay, plansAhead, waitingLates } from "./v72-items";

/**
 * v7.2 (Clear Late, Stay until for any day, the days ahead), walked as a person does on its branch preview,
 * as the walk's role (`WALK_ROLE`), at the laptop width and at 375 px, with real taps on the phone. It finds
 * what `v72-items.walk.ts` made. A day starts once and the Owner's own walk starts the Crew member's, so
 * this one stops at "Not now"; a Late it clears is put back with Undo, and a stay it sets is taken back.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const phone = (info: TestInfo) => info.project.name.startsWith("phone");
const press = async (page: Page, info: TestInfo, target: Locator) => {
  await expect(target).toBeVisible();
  await scrollByHand(page, target);
  await (phone(info) ? target.tap() : target.click());
};

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await hydrated(page);
  await expectSettled(page);
}

async function signedIn(page: Page, path = HOME): Promise<{ api: Api; errors: string[] }> {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await open(page, path);
  return { api: await asMember(page), errors };
}

test("Crew: no signal at Start day, then the late sheet from their phone", async ({
  page,
  context,
}, info) => {
  test.skip(ROLE !== "staff", "the Crew member's phone");
  const { api, errors } = await signedIn(page);
  await justLooking(page);
  const strip = page.locator('[data-slot="attendance-strip"]');
  await expect(strip.locator('[data-slot="attendance-stay-ahead"]')).toHaveText(
    /^Stay until \d{1,2}(:\d{2})? pm today$/,
  );
  const start = strip.getByRole("button", { name: /^Start day/ });

  await context.setOffline(true);
  await press(page, info, start);
  await expect(strip.locator('[data-slot="start-day-no-network"]')).toHaveText(
    "No network, tap again.",
  );
  await expectNoHorizontalScroll(page);
  await info.attach("no-network", { body: await page.screenshot(), contentType: "image/png" });

  await context.setOffline(false);
  await press(page, info, start);
  const sheet = page.locator('[data-slot="late-sheet"]');
  await expect(sheet).toContainText("From your phone");
  await expect(sheet.getByLabel("Reason (optional)")).toHaveValue(
    /^No network\. First tried \d{1,2}(:\d{2})? [ap]m \(phone time\)$/,
  );
  await info.attach("late-sheet", { body: await page.screenshot(), contentType: "image/png" });
  await press(page, info, sheet.getByRole("button", { name: "Not now" }));
  await expect(sheet).toBeHidden();
  expect((await ownDay(api))?.started_at ?? null, "nothing was started").toBeNull();
  expect(errors).toEqual([]);
});

test("Admin: their own day says Late; nothing to clear on any screen of theirs", async ({
  page,
}) => {
  test.skip(ROLE !== "admin", "the Admin's own screens");
  const { errors } = await signedIn(page);
  await expect(page.locator('[data-slot="attendance-strip"]')).toContainText(
    /Late \d+ min|Late \d+ h/,
  );
  for (const path of ["/today", "/approvals", "/leave/attendance"]) {
    await open(page, path);
    await expect(page.getByRole("button", { name: "Clear Late" })).toHaveCount(0);
    await expect(page.locator('[data-slot="day-no-network"]')).toHaveCount(0);
    await expectNoHorizontalScroll(page);
  }
  expect(errors).toEqual([]);
});

test("Owner: Clear Late and Undo, from the row", async ({ page }, info) => {
  test.skip(ROLE !== "owner", "the Owner decides");
  const { api, errors } = await signedIn(page, "/approvals?all=attendance");
  const [late] = await waitingLates(api);
  expect(late, "made by v72-items: run it as admin first").toBeTruthy();
  expect(late!.late_cleared_at, "an earlier walk left it cleared").toBeNull();
  const row = page
    .locator(`[data-slot="approval-row"][data-member="${late!.member_id}"]`)
    .filter({ has: page.locator('[data-slot="day-no-network"]') })
    .first();
  await expect(row.locator("[data-variant]")).toHaveText("Clear Late");
  await expect(row.locator('[data-slot="approval-detail"]')).toContainText("late");

  await press(page, info, row.locator('[data-slot="approval-row-open"]'));
  const panel = page.locator('[data-slot="review-sheet"]');
  await expect(panel).toContainText(
    /First tried\s*\d{1,2}(:\d{2})? [ap]m, no network \(phone time\)/,
  );
  await expect(panel).toContainText(/Started\s*\d{1,2}(:\d{2})? [ap]m · .+ late/);
  await expect(panel.getByRole("button", { name: "Correct…" })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Approve as late" })).toBeVisible();
  await expect(panel.locator('[data-variant="approve"]')).toHaveText("Clear Late");
  await info.attach("panel", { body: await page.screenshot(), contentType: "image/png" });
  await page.goBack();
  await expect(panel).toBeHidden();
  await expectNoHorizontalScroll(page);

  const rows = page.locator(`[data-slot="approval-row"][data-member="${late!.member_id}"]`);
  const marked = await rows.locator('[data-slot="day-no-network"]').count();
  await press(page, info, row.getByRole("button", { name: "Clear Late" }));
  await expect(page.getByText(/^Late cleared for /)).toBeVisible();
  await expect(rows.locator('[data-slot="day-no-network"]')).toHaveCount(marked - 1);
  const undo = page.getByRole("button", { name: "Undo" });
  await (phone(info) ? undo.tap() : undo.click());
  await expect(rows.locator('[data-slot="day-no-network"]')).toHaveCount(marked);
  await expect.poll(async () => (await waitingLates(api))[0]?.late_cleared_at).toBeNull();
  expect(errors).toEqual([]);
});

test("Owner: Stay until for a day ahead, set and taken back; the days ahead can be read", async ({
  page,
}, info) => {
  test.skip(ROLE !== "owner", "the Owner asks");
  test.setTimeout(90_000);
  const { api, errors } = await signedIn(page);
  const crew = await crewMember(api);
  const taken = (await plansAhead(api, crew)).map((plan) => plan.work_date);
  // The first working day from tomorrow without one.
  const off = await api<{ date: string }[]>(`holidays?date=gte.${todayIST()}&select=date`);
  const day = Array.from({ length: 14 }, (_, n) => addISTDays(todayIST(), n + 1)).find(
    (date) =>
      new Date(`${date}T00:00:00Z`).getUTCDay() !== 0 &&
      !taken.includes(date) &&
      !off.some((holiday) => holiday.date === date),
  )!;
  await open(page, `/people/${crew}`);
  await press(page, info, page.locator('[data-slot="person-menu"]'));
  await press(page, info, page.getByRole("menuitem", { name: "Stay until…" }));
  const sheet = page.locator('[data-slot="stay-until-sheet"]');
  await sheet.getByLabel("Day").fill(day);
  await sheet.getByLabel("Stay until").fill("20:30");
  await info.attach("stay-sheet", { body: await page.screenshot(), contentType: "image/png" });
  await press(page, info, sheet.getByRole("button", { name: "Set 8:30 pm" }));
  await expect(sheet).toBeHidden();
  const line = page
    .locator('[data-slot="person-stay"]')
    .getByRole("button", { name: `${dayWords(day)}: Stays until 8:30 pm` });
  await expect(line).toBeVisible();
  await expectNoHorizontalScroll(page);
  await press(page, info, line);
  await press(page, info, sheet.locator('[data-slot="stay-until-clear"]'));
  await expect(sheet).toBeHidden();
  await expect(line).toHaveCount(0);

  await open(page, `/people/${crew}/month`);
  const ahead = page.locator('[data-status="ahead"] > span');
  if ((await ahead.count()) > 0) await expect(ahead.last()).toHaveCSS("opacity", "0.6");
  await expectNoHorizontalScroll(page);
  await open(page, "/reports/end-of-day");
  const future = page.locator('[data-state="future"]');
  if ((await future.count()) > 0) await expect(future.last()).toHaveCSS("opacity", "0.6");
  await expectNoHorizontalScroll(page);
  expect(errors).toEqual([]);
});
