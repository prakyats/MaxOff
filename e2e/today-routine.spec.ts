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
  serviceUpdate,
  storageStateFor,
} from "./helpers";
import { addISTDays, istInstant, istWeekday, systemClock, todayIST } from "../src/core/time";

/**
 * v3.2 "Today": the routine attendance days folded into one row, "‹n› days, all on time ·
 * Approve all…" (owner-approved spec `docs/handoff/one-truth-spec.md` §A), its confirm sheet (back
 * closes it, Cancel and Undo leave every day waiting) and the no-accidental-taps rules at 375 and
 * 430 px. A day folds only when it was on time against set hours (advisor review of #190, M5), so
 * this file runs in the working-hours projects (playwright.config.ts WORKING_HOURS_SPECS: alone,
 * after the rest, one test at a time, 1280 then 375 then 430 px), with the hours on for each test
 * and back off after it, as `working-hours.spec.ts`. Each project adds two people of its own, who
 * joined before today (the hours read leaves out a first day), with a routine day each; nothing here
 * approves a day for good.
 */

const PASSWORD = "today-routine-local-password";
const who = (info: TestInfo, n: 1 | 2) => `today-routine-${n}-${info.project.name}@maxoff.local`;
const nameOf = (info: TestInfo, n: 1 | 2) =>
  `Routine ${n === 1 ? "Ana" : "Ben"} (${info.project.name})`;
const isPhone = (info: TestInfo) => info.project.name !== "working-hours";

/** The weekly off (Saturday, Sunday, as `workingDay` in dashboards.spec) has no set hours. */
const weeklyOff = () => [0, 6].includes(istWeekday(todayIST()));

/** Two people of this project, each with today's day waiting: Present, started an hour ago. */
async function routineDays(info: TestInfo): Promise<string[]> {
  const ids: string[] = [];
  for (const n of [1, 2] as const) {
    const person = await inviteFixturePerson(who(info, n), nameOf(info, n));
    await acceptFixtureInvite(person.id, who(info, n), PASSWORD);
    // Joined before today: a first day has no set hours to be on time against.
    await serviceUpdate(`members?id=eq.${person.id}`, {
      joined_at: istInstant(addISTDays(todayIST(), -30), "10:00"),
    });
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

async function states(ids: readonly string[]): Promise<string[]> {
  const rows = await serviceSelect<{ state: string }>(
    `attendance_days?id=in.(${ids.join(",")})&select=state`,
  );
  return rows.map((row) => row.state);
}

/** The suite's settings: the switch off and the launch hours (as working-hours.spec's `hoursOff`). */
async function hoursOff(): Promise<void> {
  await serviceUpdate("org_settings?org_id=not.is.null", {
    working_hours_on: false,
    work_start_time: "10:00",
    work_end_time: "18:00",
    late_grace_minutes: 15,
  });
}

test.describe("v3.2 the Owner's Today: the routine days", () => {
  test.use({ storageState: storageStateFor("owner") });
  test.describe.configure({ mode: "serial" });

  test.beforeEach(async () => {
    test.skip(weeklyOff(), "no set hours on the weekly off: nothing folds");
    await serviceUpdate("org_settings?org_id=not.is.null", { working_hours_on: true });
  });

  test.afterEach(async ({}, info) => {
    await hoursOff();
    for (const n of [1, 2] as const) await removeFixturePerson(who(info, n));
  });

  test("with no set hours the days are not folded: each keeps its own row (M5)", async ({
    page,
  }, info) => {
    await routineDays(info);
    await hoursOff();
    await page.goto("/today");
    await hydrated(page);
    // Days on time by no set hours are not routine: no fold, so no "Approve all…".
    await expect(page.locator('[data-slot="routine-days-row"]')).toHaveCount(0);
    await expect(page.locator('[data-slot="routine-days-approve-all"]')).toHaveCount(0);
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
