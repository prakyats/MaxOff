import type { Page, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";
import {
  acceptFixtureInvite,
  expectBackStack,
  hydrated,
  inviteFixturePerson,
  removeFixturePerson,
  runInstalled,
  serviceInsert,
  serviceSelect,
  storageStateFor,
} from "./helpers";
import { systemClock, todayIST } from "../src/core/time";

/**
 * v3.2 "Today" (owner-approved spec `docs/handoff/one-truth-spec.md` §A): the Owner's four blocks,
 * the one count shared with the Approvals badge, the routine days folded behind a confirm sheet
 * (back closes it, Cancel and Undo leave every day waiting), and the no-accidental-taps rules at
 * 375 and 430 px (every target at least 44 px tall, at least 12 px between two row buttons). The
 * Owner is shared by every project, so each project adds two people of its own with a routine day
 * each and asserts only about them; nothing here approves a day for good.
 */

const PASSWORD = "today-v32-local-password";
const who = (info: TestInfo, n: 1 | 2) => `today-v32-${n}-${info.project.name}@maxoff.local`;
const nameOf = (info: TestInfo, n: 1 | 2) =>
  `Routine ${n === 1 ? "Ana" : "Ben"} (${info.project.name})`;
const isPhone = (info: TestInfo) => info.project.name !== "desktop";

/** Two people of this project, each with today's routine day waiting (Present, started on time). */
async function routineDays(info: TestInfo): Promise<string[]> {
  const ids: string[] = [];
  for (const n of [1, 2] as const) {
    const person = await inviteFixturePerson(who(info, n), nameOf(info, n));
    await acceptFixtureInvite(person.id, who(info, n), PASSWORD);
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

async function cleanUp(info: TestInfo) {
  for (const n of [1, 2] as const) await removeFixturePerson(who(info, n));
}

async function states(ids: readonly string[]): Promise<string[]> {
  const rows = await serviceSelect<{ state: string }>(
    `attendance_days?id=in.(${ids.join(",")})&select=state`,
  );
  return rows.map((row) => row.state);
}

test.describe("v3.2 the Owner's Today", () => {
  test.use({ storageState: storageStateFor("owner") });
  test.describe.configure({ mode: "serial" });

  test.afterEach(async ({}, info) => {
    await cleanUp(info);
  });

  test("four blocks in order; Needs you's count is the Approvals badge's", async ({
    page,
  }, info) => {
    await routineDays(info);
    await page.goto("/today");
    await hydrated(page);
    const main = page.locator('[data-slot="owner-today"]');
    const order = await main
      .locator(
        '[data-slot="today-approvals"], [data-slot="today-attention"], [data-slot="today-attendance-card"]',
      )
      .evaluateAll((els) => els.map((el) => el.getAttribute("data-slot")));
    expect(order[0]).toBe("today-approvals");
    expect(order.at(-1)).toBe("today-attendance-card");
    // The old sections are gone (nothing appears twice).
    for (const gone of ["today-my-tasks", "today-tasks", "today-client-work", "today-risks"]) {
      await expect(page.locator(`[data-slot="${gone}"]`)).toHaveCount(0);
    }
    // One count: the heading's number and the Approvals badge (capped at 99+).
    const heading = await page.locator('[data-slot="today-approvals"] h2').first().textContent();
    const count = Number(/·\s*(\d+)/.exec(heading ?? "")?.[1]);
    // The badge's shown number (its screen-reader words, "5 waiting", follow it).
    const badge = /^\s*(\d+\+?)/.exec(
      (await page
        .locator('[data-nav="approvals"] [data-slot="nav-badge"]:visible')
        .first()
        .textContent()) ?? "",
    )?.[1];
    expect(count).toBeGreaterThanOrEqual(2);
    expect(badge).toBe(count > 99 ? "99+" : String(count));
    // Attendance: "In" counts a started day waiting for the Owner; never "Waiting · Present".
    const card = page.locator('[data-slot="today-attendance-card"]');
    await expect(card.locator('[data-slot="today-count"][data-bucket="in"]')).toContainText("In");
    await expect(card.locator('[data-slot="today-in-awaiting"]')).toContainText(
      /\d+ await your OK/,
    );
    await expect(card.locator('[data-slot="today-count"]')).toHaveCount(3);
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
