import { expect, type Locator, type Page, test, type TestInfo } from "@playwright/test";

import {
  addISTDays,
  formatIST,
  type ISODate,
  istDayStart,
  istMonthEnd,
  todayIST,
} from "../../src/core/time";
import { compDateLabel } from "../../src/modules/leave/domain/credits";
import {
  animationsSettled,
  approvalRowOf,
  expectNoHorizontalScroll,
  expectPageOnTop,
  hydrated,
  openApprovals,
  phoneLooks,
  scrollByHand,
} from "../helpers";
import { HOME, justLooking } from "./role";
import { noteEvening, PERSON, practice } from "./v510";

/**
 * v5.1.0 "Use by", walked on the branch preview at the laptop width and at 375 px. Run it as `owner`; the Crew's side is a
 * practice person of the walk's own (`v510.ts`), signed in beside them. Afterwards `v510-clear`, as `owner`.
 *
 * 1. Grant: "Use by" with this month's end chosen first, next month's beside it. A day until next month's end.
 * 2. The person reads the chosen day in their message and on Attendance, asks for the first working day of next month; the
 *    Owner approves it in Approvals.
 * 3. A day for each month: "1 day by …, 1 day by …" for the Owner (Leave, Profile) and for the person (Attendance, Extra work,
 *    the leave form). A day asked for this month takes the one that ends first.
 * 4. An extra work note, Decide: "Use by" with a grant only; until next month's end; the person's note says it.
 * 5. Revoke takes a grant back. The guide has the choice (the Owner's two topics).
 */
const isPhone = (info: TestInfo) => info.project.name.startsWith("phone");
const walked = (info: TestInfo, what: string) =>
  process.stdout.write(`walk [${info.project.name}] ${what}\n`);
const tapper = (page: Page, info: TestInfo) => async (target: Locator) => {
  await scrollByHand(page, target);
  await (isPhone(info) ? target.tap() : target.click());
};
const thisEnd = istMonthEnd(todayIST());
const nextEnd = istMonthEnd(addISTDays(thisEnd, 1));
const short = (date: ISODate) => formatIST(istDayStart(date), "d MMM");
const both = `1 day by ${short(thisEnd)}, 1 day by ${short(nextEnd)}`;

test.beforeEach(async ({ page }) => {
  test.skip((process.env.WALK_ROLE ?? "owner") !== "owner", "run as the Owner");
  test.setTimeout(180_000);
  await page.goto(HOME);
  await hydrated(page);
  await justLooking(page);
});

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await hydrated(page);
  await justLooking(page);
}

/** Grant on the person's Leave tab, 1 day until `end`. */
async function grantDay(page: Page, info: TestInfo, id: string, end: ISODate): Promise<void> {
  const press = tapper(page, info);
  await open(page, `/people/${id}/leave`);
  await press(page.getByRole("button", { name: "Grant comp leave" }));
  const window_ = page.locator('[data-slot="grant-comp-leave-dialog"]');
  await expect(window_).toContainText("It can be used through a leave request you approve.");
  await animationsSettled(page);
  const options = window_.locator('[data-slot="use-by-option"]');
  await expect(options).toHaveText([short(thisEnd), short(nextEnd)]);
  await expect(options.nth(0).getByRole("radio")).toBeChecked();
  const [one, two] = [(await options.nth(0).boundingBox())!, (await options.nth(1).boundingBox())!];
  expect(one.y, "side by side").toBe(two.y);
  await press(window_.locator('[data-slot="grant-option"]').first());
  if (end === nextEnd) await press(options.nth(1));
  await expect(window_.getByRole("radio", { name: short(end) })).toBeChecked();
  await press(window_.getByRole("button", { name: "Grant 1 day" }));
  await expect(window_).toBeHidden();
}

/** Request leave, a day of comp leave on the first date offered from `from` on. */
async function askFor(page: Page, info: TestInfo, from: ISODate): Promise<ISODate | null> {
  const press = tapper(page, info);
  await open(page, "/leave");
  await press(page.getByRole("button", { name: "Request leave" }));
  const form = page.getByRole("dialog", { name: "Request leave" });
  await animationsSettled(page);
  await press(form.getByLabel("Kind of leave"));
  await press(page.getByRole("option", { name: "Comp leave (1 day)" }));
  await phoneLooks(page);
  await press(form.getByLabel("Date"));
  await expect(page.getByRole("option").first()).toBeVisible();
  const offered = await page.getByRole("option").allTextContents();
  const date = Array.from({ length: 31 }, (_, n) => addISTDays(from, n)).find(
    (day) => day <= nextEnd && offered.includes(compDateLabel(day)),
  );
  if (!date) return null;
  await press(page.getByRole("option", { name: compDateLabel(date), exact: true }));
  await phoneLooks(page);
  await press(form.getByRole("button", { name: "Request leave" }));
  await expect(form).toBeHidden();
  await expectPageOnTop(page);
  return date;
}

test("1, 2: a day until the end of next month, asked for and approved there", async ({
  page,
  browser,
}, info) => {
  const crew = await practice(page, browser);
  await grantDay(page, info, crew.id, nextEnd);
  await expect(page.locator('[data-slot="comp-balance"]')).toHaveText(
    `1 day · use by ${short(nextEnd)}`,
  );
  walked(info, `1. granted until ${short(nextEnd)}, this month's end was chosen first`);

  const [told] = await crew.api<{ title: string }[]>(
    "notifications?kind=eq.comp_leave_granted&select=title&order=created_at.desc&limit=1",
  );
  expect(told?.title).toBe(`Comp leave granted: 1 day · use by ${short(nextEnd)}`);
  const asked = await askFor(crew.page, info, addISTDays(thisEnd, 1));
  expect(asked, "a day of next month is offered").toBeTruthy();
  await openApprovals(page);
  const row = approvalRowOf(page, "leave", crew.id);
  const press = tapper(page, info);
  await press(row.locator('[data-slot="approval-row-open"]'));
  const sheet = page.locator('[data-slot="review-sheet"]');
  await expect(sheet).toContainText("Comp leave · 1 day");
  await animationsSettled(page);
  await press(sheet.getByRole("button", { name: /^Approve/ }));
  await expect
    .poll(
      async () =>
        (
          await crew.api<{ state: string }[]>(
            `leave_requests?start_date=eq.${asked}&state=neq.cancelled&select=state`,
          )
        )[0]?.state,
      { timeout: 20_000 },
    )
    .toBe("approved");
  walked(info, `2. told, asked for ${asked}, approved`);
  await crew.close();
});

test("3: a day for each month: each is said, and the one that ends first is used first", async ({
  page,
  browser,
}, info) => {
  const crew = await practice(page, browser);
  await grantDay(page, info, crew.id, nextEnd);
  await grantDay(page, info, crew.id, thisEnd);
  await expect(page.locator('[data-slot="comp-balance"]')).toHaveText(both);
  await expectNoHorizontalScroll(page);
  await open(page, `/people/${crew.id}`);
  await expect(page.locator('[data-slot="person-leave"]')).toContainText(both);
  await expectNoHorizontalScroll(page);
  await open(crew.page, "/leave/extra-work");
  await expect(crew.page.locator('[data-slot="comp-balance"]')).toHaveText(both);
  await expectNoHorizontalScroll(crew.page);
  await open(crew.page, "/leave");
  await expect(crew.page.locator('[data-slot="comp-leave-balance"]')).toContainText(both);
  await expectNoHorizontalScroll(crew.page);
  walked(info, `3. ${both}: the Owner's Leave and Profile, the person's Attendance and Extra work`);

  const asked = await askFor(crew.page, info, todayIST());
  if (!asked || asked > thisEnd) {
    walked(info, "3. NOT WALKED: no working day left this month to ask for");
  } else {
    await open(crew.page, "/leave/extra-work");
    await expect(crew.page.locator('[data-slot="comp-balance"]')).toHaveText(
      `1 day · use by ${short(nextEnd)}`,
    );
    walked(info, `3. ${asked} asked for: it takes the day that ends first`);
  }
  await crew.close();
});

test("4, 5: an extra work note until the end of next month; Revoke; the guide", async ({
  page,
  browser,
}, info) => {
  const crew = await practice(page, browser);
  const press = tapper(page, info);
  const noted = await noteEvening(crew.api, "Walk · late colour pass");
  if (!noted) {
    walked(info, "4. NOT WALKED: each of the last 8 days has a note of an earlier walk");
    await grantDay(page, info, crew.id, nextEnd);
  } else {
    await openApprovals(page);
    const row = approvalRowOf(page, "extra-work", crew.id);
    await press(row.locator('[data-slot="approval-row-open"]'));
    await animationsSettled(page);
    await press(
      page.locator('[data-slot="review-sheet"]').getByRole("button", { name: "Decide…" }),
    );
    const decide = page.locator('[data-slot="decide-note-dialog"]');
    await animationsSettled(page);
    await expect(decide).not.toContainText("expires");
    const useBy = decide.locator('[data-slot="use-by"]');
    await expect(useBy).toHaveCount(0);
    const options = decide.locator('[data-slot="decision-option"]');
    await press(options.filter({ hasText: "Grant 1 day of comp leave" }));
    await expect(useBy.getByRole("radio", { name: short(thisEnd) })).toBeChecked();
    await press(options.filter({ hasText: "No comp leave" }));
    await expect(useBy).toHaveCount(0);
    await press(options.filter({ hasText: "Grant 1 day of comp leave" }));
    await press(useBy.locator('[data-slot="use-by-option"]').nth(1));
    await expectNoHorizontalScroll(page);
    await press(decide.getByRole("button", { name: "Grant comp leave" }));
    await expect(decide).toBeHidden();
    await expect(row).toHaveCount(0);
    await open(crew.page, "/leave/extra-work");
    await expect(crew.page.locator('[data-slot="comp-balance"]')).toHaveText(
      `1 day · use by ${short(nextEnd)}`,
    );
    await tapper(crew.page, info)(crew.page.locator('[data-slot="extra-work-note"]').first());
    await expect(crew.page.locator('[data-slot="review-sheet"]')).toContainText(
      `use by ${short(nextEnd)}`,
    );
    walked(info, `4. Decide: the choice with a grant only; the note says ${short(nextEnd)}`);
  }

  await open(page, `/people/${crew.id}/leave`);
  await press(page.locator('[data-slot="comp-leave-open"]'));
  await animationsSettled(page);
  await press(
    page.locator('[data-slot="review-sheet"]').getByRole("button", { name: "Revoke" }).first(),
  );
  await page.getByLabel("Reason").fill("The walk is over");
  await press(page.getByRole("button", { name: "Revoke comp leave" }));
  await expect(page.locator('[data-slot="comp-credit"]').first()).toContainText("Revoked");
  await page.goBack();
  await expect(page.locator('[data-slot="comp-balance"]')).toHaveText("None");

  await open(page, "/me/guide");
  await page.locator('[data-slot="guide-search"]').fill("Use by");
  for (const topic of ["Turn extra work into comp leave", "Manage a person's leave"])
    await expect(page.locator("main").getByText(topic, { exact: true }).first()).toBeVisible();
  walked(info, `5. revoked, nothing left for ${PERSON.name}; the guide finds "Use by"`);
  await crew.close();
});
