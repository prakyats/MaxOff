import { expect, type Locator, type Page, test, type TestInfo } from "@playwright/test";

import { expectNoHorizontalScroll, hydrated, scrollByHand, scrollPlace } from "../helpers";
import { justLooking } from "./role";

/**
 * The calm Approvals (owner 22 Dec 2026), walked as a person does on its branch preview
 * (docs/handoff/calm-approvals-owner-walk-script.md), as the walk's role (`WALK_ROLE`: the Owner, or an
 * Admin, whose Approvals is as it was), at the laptop width and at 375 px, with real taps on the phone.
 * Staging's data is whatever it is, so the walk opens **every kind that waits**, checks what opens and
 * goes Back to the same place; it decides nothing and says how many of each kind it saw (kinds and
 * counts only: CI's logs are public). `approvals-calm.spec.ts` makes every kind and decides it.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const phone = (info: TestInfo) => info.project.name.startsWith("phone");
const press = (info: TestInfo, target: Locator) => (phone(info) ? target.tap() : target.click());
const sheet = (page: Page) => page.locator('[data-slot="review-sheet"]:visible').first();

function walked(info: TestInfo, what: string, rows: number): void {
  info.annotations.push({ type: "walked", description: `${what}: ${rows}` });
  process.stdout.write(`walk [${info.project.name}] ${what}: ${rows}\n`);
}

/** Opens a row's panel where it stands, checks it, then Back to the same place. */
async function openAndBack(
  page: Page,
  info: TestInfo,
  target: Locator,
  opened: () => Promise<void>,
): Promise<void> {
  const tapped = await scrollByHand(page, target);
  await press(info, target);
  await expect(sheet(page)).toBeVisible();
  await opened();
  await page.goBack();
  await expect(page.locator('[data-slot="review-sheet"]')).toBeHidden();
  await expect(page).toHaveURL(/\/approvals$/);
  await expect
    .poll(async () => Math.abs((await scrollPlace(page)) - tapped), {
      message: "Back returns to the same place",
    })
    .toBeLessThanOrEqual(2);
}

test("Approvals: every kind that waits, each opening what its line left out, and Back", async ({
  page,
}, info) => {
  test.skip(ROLE === "staff", "the Crew has no Approvals");
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/approvals");
  await hydrated(page);
  await expect(page.locator('[data-slot^="loading"]:visible')).toHaveCount(0);
  await justLooking(page);
  const main = page.locator("main");
  await expectNoHorizontalScroll(page);

  const groups = main.locator('[data-slot="approval-group"]');
  const seen: string[] = [];
  for (let at = 0; at < (await groups.count()); at += 1) {
    const group = groups.nth(at);
    const id = (await group.getAttribute("data-group")) ?? "";
    const waits = Number(await group.locator('[data-slot="approval-count"]').textContent());
    seen.push(id);
    walked(info, `Approvals, ${id}`, waits);
    if (ROLE === "admin") {
      // As it was: two actions a row.
      const row = group.locator('[data-slot="approval-row"]').first();
      await expect(row.getByRole("button", { name: "Review" })).toBeVisible();
      await expect(row.getByRole("button", { name: "Approve" })).toBeVisible();
      await openAndBack(page, info, row.getByRole("button", { name: "Review" }), async () => {
        await expect(sheet(page).locator('[data-slot="review-approve"]')).toBeVisible();
      });
      continue;
    }
    // Leaving early is decided on its row, and has no panel here.
    if (id.startsWith("early-leave")) continue;
    const rows = group.locator('[data-slot="approval-row"]');
    const all = group.locator('[data-slot="approval-show-all"]');
    if ((await all.count()) === 1) {
      await expect(rows).toHaveCount(3);
      const steps = await page.evaluate(() => history.length);
      await scrollByHand(page, all);
      await press(info, all);
      await expect(rows).toHaveCount(waits);
      expect(await page.evaluate(() => history.length)).toBe(steps);
    }
    await expect(rows.getByRole("button", { name: "Review", exact: true })).toHaveCount(0);
    await expect(rows.first().getByRole("button", { name: "Approve", exact: true })).toHaveCount(
      /^(extra-work|expenses)$/.test(id) ? 0 : 1,
    );
    await openAndBack(
      page,
      info,
      rows.first().locator('[data-slot="approval-row-open"]'),
      async () => {
        // The panel decides: its one solid button, or extra work's "Decide…".
        await expect(
          sheet(page).getByRole("button", {
            name: id === "extra-work" ? "Decide…" : "Approve",
            exact: true,
          }),
        ).toBeVisible();
      },
    );
  }
  if (seen.length === 0) {
    await expect(main).toContainText("Nothing waiting. You're clear.");
    walked(info, "Approvals, nothing waiting", 0);
  }
  expect(new Set(seen).size, "each kind has one group").toBe(seen.length);
  expect(errors, "no script error on the way").toEqual([]);
});
