import type { Locator, Page } from "@playwright/test";

import { addISTDays, istInstant, todayIST } from "../src/core/time";

import { expect, test } from "./fixtures";
import {
  animationsSettled,
  expectNoHorizontalScroll,
  holdReads,
  hydrated,
  insertAs,
  memberIdOf,
  ownSession,
  rpcAs,
  serviceDelete,
  serviceInsert,
  serviceRest,
  serviceSelect,
  storageStateFor,
  USERS,
} from "./helpers";
import { wallClock } from "./run-state";
import { fingerTap, touchLaptop } from "./touch-laptop";

/**
 * The calm Settings (owner 23 Dec 2026):
 *
 * - **the line under each name** says what is set now, from one read the names never wait for;
 * - **a list's rows** open from anywhere on them, their icons on the row under the pointer or the
 *   keyboard, and always in view where nothing can point;
 * - **Notifications** says who can't be reached, then the emails the daily limit held back, then
 *   everyone else as one line.
 *
 * Its Back order in the installed app is in `back-gesture.spec.ts`; the outlines in `loading-screens.spec.ts`.
 */
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1280) < 768;
const section = (page: Page, name: string): Locator =>
  page.locator('[data-slot="settings-row"]', {
    has: page.getByRole("link", { name, exact: true }),
  });
const line = (page: Page, name: string) =>
  section(page, name).locator('[data-slot="settings-line"]');

/** A row every run has (seed.sql), so these checks change nothing. */
const ROW = "Travel";
const travel = (page: Page) => page.locator('[data-slot="list-item"]', { hasText: ROW });

test.describe("Settings: what is set now", () => {
  test.describe("the Owner", () => {
    test.use({ storageState: storageStateFor("owner") });

    test("each line says it; Help is last on a phone, beside the lists on a laptop", async ({
      page,
    }) => {
      await page.goto("/settings");
      await expect(line(page, "Days off & holidays")).toContainText(/day|and/);
      await expect(line(page, "Thresholds")).toHaveText(
        /^(Working hours off|\d.* – .+ · late after \d+ min)$/,
      );
      await expect(line(page, "Job titles")).toHaveText(/^(\d+ titles?|None yet)$/);
      await expect(line(page, "Task types")).toHaveText(/^\d+ types?$/);
      await expect(line(page, "Templates")).toHaveText(/^\d+ presets? · \d+ templates?$/);
      await expect(line(page, "Expenses")).toHaveText(
        /^Receipt .+ · pay day the \d+(st|nd|rd|th)$/,
      );
      // The seed's people never turned notifications on: somebody must act, so it is amber.
      const reached = line(page, "Notifications").locator('[data-slot="settings-value"]');
      await expect(reached).toHaveText(/^\d+ can’t be reached/);
      await expect(reached).toHaveAttribute("data-needs", "");
      // The link is named by the section alone.
      await expect(page.getByRole("link", { name: "Task types", exact: true })).toBeVisible();

      const help = (await page.locator('[data-slot="settings-help"]').boundingBox())!;
      const drive = (await section(page, "Google Drive").boundingBox())!;
      const expenses = (await section(page, "Expenses").boundingBox())!;
      if (isPhone(page)) {
        expect(help.y).toBeGreaterThan(drive.y + drive.height);
      } else {
        expect(help.x).toBeGreaterThan(expenses.x + expenses.width);
        expect(Math.abs(help.y - expenses.y)).toBeLessThanOrEqual(2);
      }
      await expectNoHorizontalScroll(page);
    });

    test("the names never wait for the lines, and still open when the lines are lost", async ({
      page,
    }, info) => {
      test.skip(info.project.name === "mobile-lg", "the flow runs at 1280 and 375px");
      const session = await ownSession(page, USERS.owner.email, USERS.owner.password);
      const read = "/rest/v1/rpc/settings_overview";
      const held = await holdReads(read, session);
      let top = 0;
      try {
        await page.goto("/settings", { waitUntil: "commit" });
        const link = page.getByRole("link", { name: "Templates", exact: true });
        await expect(link).toBeVisible();
        await expect.poll(() => held.caught()).toBe(true);
        await expect(page.locator('[data-slot="settings-value"]')).toHaveCount(0);
        top = (await link.boundingBox())!.y;
      } finally {
        held.release();
      }
      // The words arrive in the line's own place: nothing moves.
      await expect(line(page, "Templates")).toHaveText(/presets? · /);
      const settled = await page
        .getByRole("link", { name: "Templates", exact: true })
        .boundingBox();
      expect(settled!.y).toBe(top);

      const refused = await holdReads(read, session, "jwt-expired");
      try {
        await page.goto("/settings");
        await expect(page.locator('[data-slot="settings-lines-lost"]')).toContainText(
          "Couldn't load what is set now. Everything still opens.",
        );
        await expect(line(page, "Templates")).not.toBeEmpty();
      } finally {
        refused.release();
      }
      await expect.poll(() => refused.active()).toBe(0);
      await page.locator('[data-slot="settings-lines-retry"]').click();
      await expect(line(page, "Templates")).toHaveText(/presets? · /);
      await expect(page.locator('[data-slot="settings-lines-lost"]')).toHaveCount(0);
    });
  });

  test.describe("an Admin", () => {
    test.use({ storageState: storageStateFor("admin") });

    test("reads only their own sections' lines", async ({ page }) => {
      await page.goto("/settings");
      await expect(line(page, "Job titles")).toHaveText(/^(\d+ titles?|None yet)$/);
      await expect(line(page, "Templates")).toHaveText(/^\d+ presets? · \d+ templates?$/);
      await expect(page.locator('[data-slot="settings-section"]')).toHaveCount(4);
      await expect(page.locator('[data-slot="settings-list"]')).not.toContainText(/held back|₹/);
    });
  });
});

test.describe("a list's rows", () => {
  test.describe("the Owner", () => {
    test.use({ storageState: storageStateFor("owner") });

    test("a tap anywhere on a row opens its form", async ({ page }) => {
      await page.goto("/settings/expenses");
      await hydrated(page);
      await travel(page).click({ position: { x: 20, y: 20 } });
      const form = page.getByRole("dialog", { name: `Rename ${ROW}` });
      await expect(form.getByLabel("Name", { exact: true })).toHaveValue(ROW);
      await form.getByRole("button", { name: "Cancel" }).click();
      await expect(form).toBeHidden();
    });

    test("a laptop: the icons are on the row under the pointer or the keyboard only", async ({
      page,
      isMobile,
    }) => {
      test.skip(Boolean(isMobile), "a phone has the one ⋯");
      await page.goto("/settings/expenses");
      await hydrated(page);
      const row = travel(page);
      const icons = row.locator('[data-slot="row-icons"]');
      const sign = row.locator('[data-slot="row-sign"]');
      await page.mouse.move(2, 2);
      await expect(icons).toHaveCSS("opacity", "0");
      await expect(icons).toHaveCSS("pointer-events", "none");
      await expect(sign).toHaveCSS("opacity", "1");

      await row.hover({ position: { x: 20, y: 20 } });
      await expect(icons).toHaveCSS("opacity", "1");
      await expect(sign).toHaveCSS("opacity", "0");
      await page.mouse.move(2, 2);
      await expect(icons).toHaveCSS("opacity", "0");

      // The keyboard: the row first, then its icons, each in view while it is there; Enter opens the row.
      const opens = row.getByRole("button", { name: `Rename ${ROW}` });
      await opens.focus();
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Tab");
      await expect(opens).toBeFocused();
      await expect(icons).toHaveCSS("opacity", "1");
      await page.keyboard.press("Tab");
      await expect(row.locator('[data-slot="row-icons"] button:focus')).toHaveCount(1);
      await expect(icons).toHaveCSS("opacity", "1");
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Enter");
      await expect(page.getByRole("dialog", { name: `Rename ${ROW}` })).toBeVisible();
    });

    test("a phone: Move up and Move down in the row's ⋯, which stays open", async ({
      page,
    }, info) => {
      test.skip(info.project.name !== "mobile", "one list for everyone: once is enough");
      const name = "Moved on a phone";
      const where = `list_items?list_key=eq.expense_category&name=eq.${encodeURIComponent(name)}`;
      await serviceRest(where, { method: "DELETE" });
      const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
      await serviceInsert("list_items", {
        org_id: org?.id,
        list_key: "expense_category",
        name,
        position: "z9",
      });
      try {
        await page.goto("/settings/expenses");
        await hydrated(page);
        const rows = page.locator('[data-slot="list-item"]');
        await expect(rows.filter({ hasText: name })).toHaveCount(1);
        const at = async () =>
          (await rows.allTextContents()).findIndex((text) => text.startsWith(name));
        const start = await at();
        expect(start).toBeGreaterThan(0);
        await page.getByRole("button", { name: `Actions for ${name}` }).click();
        const sheet = page.getByRole("dialog", { name, exact: true });
        await sheet.getByRole("button", { name: "Move up" }).click();
        await expect.poll(at).toBe(start - 1);
        await expect(sheet).toBeVisible();
        await sheet.getByRole("button", { name: "Move down" }).click();
        await expect.poll(at).toBe(start);
      } finally {
        await serviceRest(where, { method: "DELETE" });
      }
    });

    test("where nothing can point (a tablet), every row keeps its icons", async ({
      browser,
    }, info) => {
      test.skip(info.project.name !== "desktop", "one check is enough");
      const context = await browser.newContext({
        storageState: storageStateFor("owner"),
        viewport: { width: 1024, height: 768 },
        hasTouch: true,
        isMobile: true,
      });
      const page = await context.newPage();
      await page.goto("/settings/task-types");
      const icons = page.locator('[data-slot="row-icons"]').first();
      await expect(icons).toHaveCSS("opacity", "1");
      await expect(icons).toHaveCSS("pointer-events", "auto");
      await expect(page.locator('[data-slot="row-sign"]').first()).toBeHidden();
      await expect(page.locator('[data-slot="row-menu"]').first()).toBeHidden();
      await context.close();
    });

    test("a laptop with a touchscreen: quiet for the mouse, a ⋯ for a finger, all of it for the keyboard", async ({
      playwright,
      launchOptions,
      baseURL,
    }, info) => {
      test.skip(info.project.name !== "desktop", "one check is enough");
      const browser = await touchLaptop(playwright.chromium, launchOptions);
      try {
        const context = await browser.newContext({
          baseURL: baseURL ?? "",
          storageState: storageStateFor("owner"),
          viewport: { width: 1280, height: 900 },
        });
        const page = await context.newPage();
        const tap = (target: Locator, at?: { x: number }) => fingerTap(page, target, at);

        await page.goto("/settings/task-types");
        await hydrated(page);
        expect(
          await page.evaluate(
            () =>
              matchMedia("(hover: hover) and (pointer: fine) and (any-pointer: coarse)").matches,
          ),
        ).toBe(true);
        const row = page.locator('li:has([data-slot="row-open"])').nth(1);
        const opens = row.locator('[data-slot="row-open"]');
        const name = ((await opens.getAttribute("aria-label")) ?? "").replace(/^Edit /, "");
        const icons = row.locator('[data-slot="row-icons"]');
        const menu = row.getByRole("button", { name: `Actions for ${name}` });
        const archive = row.getByRole("button", { name: `Archive ${name}` });
        const form = page.getByRole("dialog", { name: `Edit ${name}` });
        const sheet = page.getByRole("dialog", { name, exact: true });
        const closed = async () => {
          await page.goBack();
          await expect(page.getByRole("dialog")).toHaveCount(0);
          await expect(page.getByRole("alertdialog")).toHaveCount(0);
          await expect(page).toHaveURL(/\/settings\/task-types$/);
        };

        // Quiet, with a ⋯ of a finger's size where the icons are.
        await page.mouse.move(2, 2);
        await expect(icons).toHaveCSS("opacity", "0");
        await expect(menu).toBeVisible();
        expect(await menu.boundingBox()).toMatchObject({ width: 44, height: 44 });

        // A finger: the ⋯ has the five actions; anywhere else is the row, never an icon nobody saw.
        await tap(menu);
        for (const action of ["Move up", "Move down", "Edit", "Archive", "Delete"]) {
          const button = sheet.getByRole("button", { name: action, exact: true });
          await expect(button).toBeVisible();
          await animationsSettled(page);
          expect((await button.boundingBox())?.height, action).toBeGreaterThanOrEqual(44);
        }
        await closed();
        const hidden = await archive.boundingBox();
        await tap(row, { x: (hidden?.x ?? 0) + 8 });
        await expect(form).toBeVisible();
        await expect(page.getByRole("alertdialog")).toHaveCount(0);
        await closed();
        await tap(menu);
        await sheet.getByRole("button", { name: "Edit", exact: true }).click();
        await expect(form).toBeVisible();
        await closed();

        // The mouse: the icons under it, in the ⋯'s place; a finger may press the one it then sees.
        await page.mouse.move(2, 2);
        await row.hover({ position: { x: 20, y: 20 } });
        await expect(icons).toHaveCSS("opacity", "1");
        await expect(menu).toHaveCSS("opacity", "0");
        await tap(archive);
        await expect(page.getByRole("alertdialog")).toContainText(name);
        await closed();

        // The keyboard: the row, then its icons, then the next row; the ⋯ is no stop of its own.
        await tap(page.getByRole("heading", { level: 1 }));
        await opens.focus();
        await page.keyboard.press("Shift+Tab");
        await page.keyboard.press("Tab");
        await expect(opens).toBeFocused();
        await expect(icons).toHaveCSS("opacity", "1");
        for (const label of ["Move %s up", "Move %s down", "Archive %s", "Delete %s"]) {
          await page.keyboard.press("Tab");
          await expect(
            row.getByRole("button", { name: label.replace("%s", name), exact: true }),
          ).toBeFocused();
          await expect(icons).toHaveCSS("opacity", "1");
        }
        await page.keyboard.press("Tab");
        await expect(
          page.locator('li:has([data-slot="row-open"])').nth(2).locator('[data-slot="row-open"]'),
        ).toBeFocused();
      } finally {
        await browser.close();
      }
    });
  });

  test.describe("an Admin", () => {
    test.use({ storageState: storageStateFor("admin") });

    test("another person's template opens nothing but its Preview", async ({ page }, info) => {
      const name = `Calm preset (${info.project.name})`;
      const where = `stage_presets?name=eq.${encodeURIComponent(name)}`;
      await serviceRest(where, { method: "DELETE" });
      await insertAs(USERS.owner.email, USERS.owner.password, "stage_presets", {
        name,
        stages: ["Shoot"],
      });
      try {
        await page.goto("/settings/templates");
        const row = page.locator('[data-slot="stage-preset"]', { hasText: name });
        await expect(row.getByRole("button", { name: `Preview ${name}` })).toBeVisible();
        await expect(row.getByRole("button")).toHaveCount(1);
      } finally {
        await serviceRest(where, { method: "DELETE" });
      }
    });
  });
});

test.describe("Notifications as an Admin", () => {
  test.use({ storageState: storageStateFor("admin") });

  test("says nothing of the emails held back, and none of its calls is refused", async ({
    page,
  }) => {
    // What the page asks the database, asked as this Admin: `rpcAs` fails on a refusal.
    const { email, password } = USERS.admin;
    expect(await rpcAs(email, password, "emails_held_back", {})).toEqual([]);
    await rpcAs(email, password, "reachability_overview", {});
    await rpcAs(email, password, "settings_overview", {});
    await page.goto("/settings/notifications");
    await expect(page.getByRole("heading", { name: "Can’t be reached" })).toBeVisible();
    await expect(page.locator('[data-slot="held-emails"]')).toHaveCount(0);
    await expect(page.locator('[data-slot="held-emails-lost"]')).toHaveCount(0);
    await expect(page.locator('[data-slot="fold-reachable"]')).toHaveCount(0);
  });
});

test.describe("Notifications: the emails held back", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("when their read fails, who can't be reached stays", async ({ page }, info) => {
    test.skip(info.project.name === "mobile-lg", "the flow runs at 1280 and 375px");
    const session = await ownSession(page, USERS.owner.email, USERS.owner.password);
    const lost = await holdReads("/rest/v1/rpc/emails_held_back", session, "jwt-expired");
    try {
      await page.goto("/settings/notifications");
      await expect(page.locator('[data-slot="held-emails-lost"]')).toContainText(
        "Couldn’t load the emails held back.",
      );
      await expect(page.getByRole("heading", { name: "Can’t be reached" })).toBeVisible();
      await expect(page.locator('[data-slot="reachability-row"]').first()).toBeVisible();
    } finally {
      lost.release();
    }
    await expect.poll(() => lost.active()).toBe(0);
    await page.locator('[data-slot="held-emails-retry"]').click();
    await expect(page.locator('[data-slot="held-emails-lost"]')).toHaveCount(0);
  });

  test("named with their limit; the row opens Thresholds; Today doesn't say them", async ({
    page,
  }, info) => {
    const memberId = await memberIdOf(USERS.staff.email);
    const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
    const held = async (last_error: "member_cap" | "org_cap", created_at: string) => {
      const notice = await serviceInsert<{ id: string }>("notifications", {
        org_id: org!.id,
        recipient_id: memberId,
        kind: "end_day_reminder",
        title: `Held back for the calm Settings (${info.project.name})`,
        created_at,
      });
      await serviceInsert("notification_deliveries", {
        notification_id: notice.id,
        channel: "email",
        state: "skipped_cap",
        last_error,
        created_at,
      });
      return notice.id;
    };
    // One today by the per-person limit, one yesterday at noon by the email plan's.
    const made = [
      await held("member_cap", wallClock().toISOString()),
      await held(
        "org_cap",
        new Date(istInstant(addISTDays(todayIST(), -1), "12:00")).toISOString(),
      ),
    ];
    try {
      await page.goto("/settings");
      await expect(line(page, "Notifications")).toHaveText(
        /can’t be reached · [1-9]\d* emails? held back today$/,
      );
      await page.goto("/settings/notifications");
      const row = page.locator('[data-slot="held-emails-row"][data-day="today"]');
      await expect(row).toContainText(/[1-9]\d* emails? held back today/);
      await expect(row).toContainText(/by the per-person limit/i);
      await expect(row).toContainText("change it in Thresholds");
      const yesterday = page.locator('[data-slot="held-emails-row"][data-day="yesterday"]');
      await expect(yesterday).toContainText(/[1-9]\d* emails? held back yesterday/);
      await expect(yesterday).toContainText(/by the email plan's/i);
      await expect(yesterday).toContainText("can't be changed here");
      await expectNoHorizontalScroll(page);
      await row.click();
      await expect(page).toHaveURL(/\/settings\/thresholds$/);
      // The limit itself is there.
      const [limit] = await serviceSelect<{ email_daily_cap_per_member: number }>(
        "org_settings?select=email_daily_cap_per_member",
      );
      await expect(page.locator("main")).toContainText(
        `up to ${limit!.email_daily_cap_per_member} emails a day`,
      );
      // Its back control returns to where the row was, and says so.
      const back = page.locator('[data-slot="page-back"]:visible');
      await expect(back).toHaveAccessibleName(/Notifications/);
      await back.click();
      await expect(page).toHaveURL(/\/settings\/notifications$/);
      await page.goto("/today");
      await expect(page.locator('[data-slot="owner-today"]')).not.toContainText(/held back/);
    } finally {
      for (const id of made) {
        await serviceDelete(`notification_deliveries?notification_id=eq.${id}`);
        await serviceDelete(`notifications?id=eq.${id}`);
      }
    }
  });
});
