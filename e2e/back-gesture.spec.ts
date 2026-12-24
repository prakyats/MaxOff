import { type Page } from "@playwright/test";

import { expect, test } from "./fixtures";

import {
  CONTINUE_BUTTON,
  animationsSettled,
  expectBackStack,
  expectNoHorizontalScroll,
  openPanel,
  openThresholdGroups,
  followAuthLink,
  hydrated,
  memberIdOf,
  openBilling,
  openItem,
  recoveryLinkFor,
  removeClientFixture,
  resetAttendanceAndLeave,
  rpcAs,
  pageLive,
  runInstalled,
  serviceInsert,
  serviceRest,
  serviceSelect,
  setPasswordFor,
  signIn,
  storageStateFor,
  startPrompt,
  USERS,
} from "./helpers";
import { addISTDays, todayIST } from "../src/core/time";

/**
 * Back behaves like an app, not a website (task 1.5, ARCHITECTURE §14.1).
 *
 * Two rules, scoped differently on purpose:
 * - **Overlays close on back, everywhere.** A dialog or sheet swallows the back gesture instead
 *   of letting it navigate the page underneath.
 * - **Tabs do not stack up history, when installed only.** Back from any top-level tab returns
 *   to the role's home tab. In a browser tab the normal web back/forward is left alone, which is
 *   what the second half of this file checks.
 */

test.describe("overlays close on back", () => {
  test.use({ storageState: storageStateFor("owner") });
  // These reach the overlays through the bottom bar and the card list, which are phone layouts.
  // The rule itself is not phone-only: the desktop case is the last test in this file.
  test.skip(({ isMobile }) => !isMobile, "phone triggers; desktop is covered separately");

  test("the More sheet goes, the page underneath stays", async ({ page }) => {
    await page.goto("/today");
    await pageLive(page);
    await page.locator('[data-slot="bottom-nav"] [data-nav="more"]').click();
    const sheet = page.locator('[data-slot="more-sheet"]');
    await expect(sheet).toBeVisible();

    // The whole point: we dismissed an overlay, we did not navigate.
    await expectBackStack(page, [{ closes: sheet, url: /\/today$/ }]);
  });

  test("a sheet handing off to a dialog keeps the dialog open", async ({ page }) => {
    // Deactivate closes the detail sheet and opens a confirm in the same commit. Pushing and
    // popping per overlay made the closing sheet's asynchronous back() swallow the dialog's
    // entry, and the dialog disappeared the instant it opened.
    await page.goto("/people");
    await page.getByRole("button", { name: "More for Local Staff" }).click();
    const sheet = page.locator('[data-slot="detail-sheet"]');
    await expect(sheet).toBeVisible();

    await sheet.getByRole("button", { name: "Deactivate" }).click();
    const confirm = page.locator('[data-slot="dialog-content"]');
    await expect(confirm).toBeVisible();
    await expect(sheet).toBeHidden();

    // One overlay is open, so one back closes it and leaves the page alone.
    await expectBackStack(page, [{ closes: confirm, url: /\/people$/ }]);
  });

  test("the detail sheet still closes on back after navigating from the More sheet", async ({
    page,
  }) => {
    // The exact path from the installed app: reach People *through* the More sheet, which is a
    // close-and-navigate, then open a card. The navigation buries the sheet's spent entry, and
    // a stale count meant the detail sheet pushed no entry of its own — so back navigated to
    // the previous tab and left the sheet sitting there.
    await page.goto("/today");
    await pageLive(page);
    await page.locator('[data-slot="bottom-nav"] [data-nav="more"]').click();
    await page
      .locator('[data-slot="more-sheet"]')
      .getByRole("link", { name: "People", exact: true })
      .click();
    await expect(page).toHaveURL(/\/people$/);

    await page.getByRole("button", { name: "More for Local Staff" }).click();
    const sheet = page.locator('[data-slot="detail-sheet"]');
    await expect(sheet).toBeVisible();

    await expectBackStack(page, [{ closes: sheet, url: /\/people$/ }]);
  });

  test("after dismissing by hand, back still gets you off the page", async ({ page }) => {
    await page.goto("/today");
    await pageLive(page);
    await page.locator('[data-slot="bottom-nav"] [data-nav="more"]').click();
    const sheet = page.locator('[data-slot="more-sheet"]');
    await expect(sheet).toBeVisible();

    await sheet.getByRole("button", { name: "Close" }).click();
    await expect(sheet).toBeHidden();
    // Its ✕ backs its entry out, as the back gesture would have (the v3.5 walk, 26 Nov 2026).
    await expect.poll(() => overlayMarker(page), { message: "no spent entry" }).toBeNull();

    // A later page on top (hydrated: its own first history write is not taken for the back's
    // navigation): one back press leaves it for /today, never swallowed.
    await page.goto("/calendar");
    // Back once the app is live: pressed while Next's hydration writes its history, the back was
    // taken for that write (fix-goback-guard).
    await hydrated(page);
    await expectBackStack(page, [{ url: /\/today$/ }]);
  });

  test("reopening and closing by its ✕ never stacks entries: the next back leaves", async ({
    page,
  }) => {
    await page.goto("/today");
    await pageLive(page);
    const more = page.locator('[data-slot="bottom-nav"] [data-nav="more"]');
    const sheet = page.locator('[data-slot="more-sheet"]');

    for (let i = 0; i < 3; i++) {
      await more.click();
      await expect(sheet).toBeVisible();
      await sheet.getByRole("button", { name: "Close" }).click();
      await expect(sheet).toBeHidden();
      // Each close backs its entry out: the page's own entry is the current one again.
      await expect.poll(() => overlayMarker(page), { message: "no spent entry" }).toBeNull();
    }

    // Three open/close cycles cost no back press at all: nothing stacked, nothing left behind,
    // so the very first back leaves /today (as after Escape or the back gesture).
    await page.goBack();
    await expect(page).not.toHaveURL(/\/today$/);
  });

  test("Escape closes the sheet as back would: no entry left behind (§14.3 rule 4)", async ({
    page,
  }) => {
    await page.goto("/today");
    await pageLive(page);
    const more = page.locator('[data-slot="bottom-nav"] [data-nav="more"]');
    const sheet = page.locator('[data-slot="more-sheet"]');

    for (let i = 0; i < 2; i++) {
      await more.click();
      await expect(sheet).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(sheet).toBeHidden();
      // Its entry was backed out: the page's own entry is the current one again.
      await expect.poll(() => overlayMarker(page), { message: "no spent entry" }).toBeNull();
    }

    // So the very next back leaves /today, as after the back gesture.
    await page.goBack();
    await expect(page).not.toHaveURL(/\/today$/);
  });

  test("on touch, opening a form dialog focuses no field: the keyboard stays down (§14.3 rule 5)", async ({
    page,
  }) => {
    // The Add holiday dialog's date field asks for `autoFocus`: a laptop's only.
    await page.goto("/settings/days-off");
    await hydrated(page);
    await page.getByRole("button", { name: "Add holiday" }).click();
    const dialog = page.getByRole("dialog", { name: "Add a holiday" });
    await expect(dialog).toBeVisible();
    await animationsSettled(page);
    expect(await page.evaluate(() => matchMedia("(any-pointer: coarse)").matches)).toBe(true);
    expect(await focusedField(page), "no field takes focus by itself on touch").toBeNull();
    // Focus stays inside the sheet (the trap holds), on the surface itself.
    expect(await page.evaluate(() => document.activeElement?.getAttribute("role"))).toBe("dialog");
  });
});

/** The overlay marker on the current history entry, or null on a page's own entry. */
function overlayMarker(page: Page): Promise<unknown> {
  return page.evaluate(
    () => (history.state as Record<string, unknown> | null)?.maxoffOverlay ?? null,
  );
}

/** The focused element when it is a field a person types in or picks from, else null. */
function focusedField(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const active = document.activeElement;
    if (!active?.matches('input, textarea, select, [role="combobox"]')) return null;
    return active.outerHTML.slice(0, 120);
  });
}

/**
 * The same rules in the installed app (the 2.3 fix, device-checked on a Galaxy S23 with gesture
 * navigation). Each case ends with one more back, to prove the overlay or view control left
 * nothing behind: that back navigates to wherever the member came from.
 */
test.describe("installed: overlays and view controls", () => {
  test.skip(({ isMobile }) => !isMobile, "the installed app is a phone");

  test.describe("as the Owner", () => {
    test.use({ storageState: storageStateFor("owner") });

    test("/people: back closes the detail sheet, the next back leaves", async ({ page }) => {
      await runInstalled(page);
      await page.goto("/today");
      await page.goto("/people");
      await page.getByRole("button", { name: "More for Local Staff" }).click();
      const sheet = page.locator('[data-slot="detail-sheet"]');
      await expect(sheet).toBeVisible();

      await expectBackStack(page, [{ closes: sheet, url: /\/people$/ }, { url: /\/today$/ }]);
    });

    test("/people through More: back closes the detail sheet", async ({ page }) => {
      await runInstalled(page);
      await page.goto("/today");
      await pageLive(page);
      await page.locator('[data-slot="bottom-nav"] [data-nav="more"]').click();
      await page
        .locator('[data-slot="more-sheet"]')
        .getByRole("link", { name: "People", exact: true })
        .click();
      await expect(page).toHaveURL(/\/people$/);
      await page.getByRole("button", { name: "More for Local Staff" }).click();
      const sheet = page.locator('[data-slot="detail-sheet"]');
      await expect(sheet).toBeVisible();

      await expectBackStack(page, [{ closes: sheet, url: /\/people$/ }]);
    });

    test("/settings/days-off: back closes the Add holiday dialog, the next back leaves", async ({
      page,
    }) => {
      await runInstalled(page);
      await page.goto("/settings");
      await page.goto("/settings/days-off");
      await page.getByRole("button", { name: "Add holiday" }).click();
      const dialog = page.getByRole("dialog", { name: "Add a holiday" });
      await expect(dialog).toBeVisible();

      await expectBackStack(page, [
        { closes: dialog, url: /\/settings\/days-off$/ },
        { url: /\/settings$/ },
      ]);
    });

    // The owner's v3.5 walk (26 Nov 2026, steps 8 and 22): a layer closed by its own button left
    // its entry behind, and the next back landed on the same screen doing nothing. Closed by its
    // way out (Cancel, ✕), by the backdrop or by its commit, it now goes as back would have.
    test("/settings/days-off: the Add holiday dialog closed by Cancel; the next back leaves", async ({
      page,
    }) => {
      await runInstalled(page);
      await page.goto("/settings");
      await page.goto("/settings/days-off");
      await hydrated(page);
      await page.getByRole("button", { name: "Add holiday" }).click();
      const dialog = page.getByRole("dialog", { name: "Add a holiday" });
      await expect(dialog).toBeVisible();
      await dialog.getByRole("button", { name: "Cancel" }).click();
      await expect(dialog).toBeHidden();
      await expect.poll(() => overlayMarker(page), { message: "no spent entry" }).toBeNull();

      await expectBackStack(page, [{ url: /\/settings$/ }]);
    });

    test("/settings/days-off: the Add holiday dialog closed by its ✕, then by the backdrop; the next back leaves", async ({
      page,
    }) => {
      await runInstalled(page);
      await page.goto("/settings");
      await page.goto("/settings/days-off");
      await hydrated(page);
      const dialog = page.getByRole("dialog", { name: "Add a holiday" });

      await page.getByRole("button", { name: "Add holiday" }).click();
      await expect(dialog).toBeVisible();
      await dialog.getByRole("button", { name: "Close", exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect.poll(() => overlayMarker(page), { message: "no spent entry (✕)" }).toBeNull();

      // A tap on the dimmed page above the bottom sheet.
      await page.getByRole("button", { name: "Add holiday" }).click();
      await expect(dialog).toBeVisible();
      await animationsSettled(page);
      await page.locator('[data-slot="dialog-overlay"]').click({ position: { x: 20, y: 20 } });
      await expect(dialog).toBeHidden();
      await expect
        .poll(() => overlayMarker(page), { message: "no spent entry (backdrop)" })
        .toBeNull();

      await expectBackStack(page, [{ url: /\/settings$/ }]);
    });

    test("/settings/thresholds: editing the quiet hours adds no history; back returns to Settings", async ({
      page,
    }) => {
      // 5B decision 6. Typed here, never saved: the window is the organisation's, and only the
      // serial push-cron project may move it (push-quiet.spec), so no push elsewhere is held.
      await runInstalled(page);
      await page.goto("/settings");
      await hydrated(page);
      await page.getByRole("link", { name: "Thresholds", exact: true }).click();
      await expect(page).toHaveURL(/\/settings\/thresholds$/);
      // 6b.6: the group opens in place (a view control): no history either.
      await openThresholdGroups(page, "Notifications");
      const from = page.getByLabel("Quiet from");
      const until = page.getByLabel("Quiet until");
      await expect(from).toHaveValue("22:00");
      await expect(until).toHaveValue("07:00");
      await from.fill("23:00");
      await until.fill("06:30");
      await expect(page).toHaveURL(/\/settings\/thresholds$/);

      await expectBackStack(page, [{ url: /\/settings$/ }]);
    });

    // v3.0: the Owner's reports are one drill-down under Reports; their period switch, pager and
    // custom range are view controls (§14.2 d): they replace the entry, so one back returns to
    // Reports and the next leaves it.
    for (const report of [
      { name: "Tasks by person", path: "/reports/people" },
      { name: "Where work is stuck", path: "/reports/stages" },
      { name: "Client work", path: "/reports/client-work" },
    ]) {
      test(`${report.path}: the period controls add no history; back returns to Reports`, async ({
        page,
      }) => {
        await runInstalled(page);
        await page.goto("/today");
        await page.goto("/reports");
        // v3.7: each report is opened from its landing card (the header link or a footer row).
        await hydrated(page);
        await page
          .locator(`[data-slot="reports-landing"] a[href="${report.path}"]`)
          .first()
          .click();
        await expect(page).toHaveURL(new RegExp(`${report.path}$`));
        const period = page.locator('[data-slot="report-period"]:visible');
        await hydrated(page);
        await period.getByRole("link", { name: "Month", exact: true }).click();
        await expect(page).toHaveURL(new RegExp(`${report.path}\\?period=month`));
        await page.getByRole("link", { name: "Previous month" }).click();
        await expect(page).toHaveURL(new RegExp(`${report.path}\\?period=month&at=`));
        await period.getByRole("link", { name: "Custom", exact: true }).click();
        await expect(page).toHaveURL(new RegExp(`${report.path}\\?from=`));
        await page.getByRole("button", { name: "Show" }).click();
        await expectNoHorizontalScroll(page);

        await expectBackStack(page, [{ url: /\/reports$/ }, { url: /\/today$/ }]);
      });
    }

    // v3.0 (owner 29 Nov 2026): Client work's By client · By Admin is a view control too.
    test("/reports/client-work: By Admin and back add no history; back returns to Reports", async ({
      page,
    }) => {
      await runInstalled(page);
      await page.goto("/today");
      await page.goto("/reports");
      await hydrated(page);
      await page.locator('[data-slot="landing-work-open"]').click();
      await expect(page).toHaveURL(/\/reports\/client-work$/);
      await hydrated(page);
      const views = page.locator('[data-slot="client-work-view"]:visible');
      await views.getByRole("link", { name: "By Admin" }).click();
      await expect(page).toHaveURL(/\/reports\/client-work\?period=month&at=[\d-]+&view=admin$/);
      await expect(page.locator('[data-slot="client-work-by-admin"]')).toBeVisible();
      await page.getByRole("link", { name: "Previous month" }).click();
      await expect(page).toHaveURL(/view=admin$/);
      await views.getByRole("link", { name: "By client" }).click();
      await expect(page.locator('[data-slot="client-work-report"]')).toBeVisible();
      await expectNoHorizontalScroll(page);
      await expectBackStack(page, [{ url: /\/reports$/ }, { url: /\/today$/ }]);
    });

    // v3.11: Tasks by person's Sort (Name · Open · Overdue) is a view control; it survives the pager.
    test("/reports/people: Sort and the pager add no history; back returns to Reports", async ({
      page,
    }) => {
      await runInstalled(page);
      await page.goto("/today");
      await page.goto("/reports");
      await hydrated(page);
      await page.locator('[data-slot="reports-landing"] a[href="/reports/people"]').first().click();
      await expect(page).toHaveURL(/\/reports\/people$/);
      await hydrated(page);
      const sort = page.locator('[data-slot="people-sort"]:visible');
      await sort.getByRole("link", { name: "Overdue", exact: true }).click();
      await expect(page).toHaveURL(/\/reports\/people\?period=month&at=[\d-]+&sort=overdue$/);
      await page.getByRole("link", { name: "Previous month" }).click();
      await expect(page).toHaveURL(/sort=overdue$/);
      await sort.getByRole("link", { name: "Open", exact: true }).click();
      await expect(page).toHaveURL(/sort=open$/);
      await sort.getByRole("link", { name: "Name", exact: true }).click();
      await expect(sort.getByRole("link", { name: "Name", exact: true })).toHaveAttribute(
        "aria-current",
        "page",
      );
      // The calm Reports (owner 23 Dec 2026): All numbers and back are view controls too.
      const numbers = page.locator('[data-slot="people-all"]:visible');
      await numbers.click();
      await expect(page).toHaveURL(/all=1$/);
      await expect(page.locator('[data-slot="person-facts"]').first()).toBeVisible();
      await sort.getByRole("link", { name: "Open", exact: true }).click();
      await expect(page).toHaveURL(/sort=open&all=1$/);
      await numbers.click();
      await expect(page).toHaveURL(/sort=open$/);
      await expect(page.locator('[data-slot="person-facts"]')).toHaveCount(0);
      await expectNoHorizontalScroll(page);
      await expectBackStack(page, [{ url: /\/reports$/ }, { url: /\/today$/ }]);
    });

    test("/settings/expenses: a tap on a row opens its form; back closes it, then leaves", async ({
      page,
    }) => {
      // Owner 23 Dec 2026: one tap instead of ⋯, then Rename. A seeded row; nothing is saved.
      await runInstalled(page);
      await page.goto("/settings");
      await page.goto("/settings/expenses");
      await hydrated(page);
      await page
        .locator('[data-slot="list-item"]', { hasText: "Travel" })
        .click({ position: { x: 24, y: 24 } });
      const form = page.getByRole("dialog", { name: "Rename Travel" });
      await expect(form).toBeVisible();
      await expectBackStack(page, [
        { closes: form, url: /\/settings\/expenses$/ },
        { url: /\/settings$/ },
      ]);
    });

    test("/settings/notifications: back returns to Settings", async ({ page }) => {
      // 5.4: a Settings screen with no overlay; "Can be reached" opens in place and adds no step.
      await runInstalled(page);
      await page.goto("/settings");
      await pageLive(page);
      // The section's row, not the bell (whose name is "Notifications" too).
      await page
        .locator('[data-slot="settings-section"]')
        .filter({ hasText: "Notifications" })
        .click();
      await expect(page).toHaveURL(/\/settings\/notifications$/);
      await expect(page.getByRole("heading", { name: "Can’t be reached" })).toBeVisible();

      await expectBackStack(page, [{ url: /\/settings$/ }]);
    });

    test("/settings/thresholds: back closes the open Default reminders, then returns to Settings", async ({
      page,
    }) => {
      // 5.3. Opened and looked at, never saved: the default is the organisation's.
      await runInstalled(page);
      await page.goto("/settings");
      await hydrated(page);
      await page.getByRole("link", { name: "Thresholds", exact: true }).click();
      await expect(page).toHaveURL(/\/settings\/thresholds$/);
      await openThresholdGroups(page, "Tasks");
      const summary = page.locator('[data-slot="reminder-summary"]');
      const rows = page.locator('[data-slot="reminder-row"]');
      expect((await summary.boundingBox())?.height).toBe(44);
      await summary.click();
      await expect(rows).not.toHaveCount(0);
      await expectNoHorizontalScroll(page);
      await page.goBack();
      await expect(rows).toHaveCount(0);
      await expect(page).toHaveURL(/\/settings\/thresholds$/);
      await expectBackStack(page, [{ url: /\/settings$/ }]);
    });

    test("/settings/task-types: in the Add dialog, back closes the open reminders, then the dialog", async ({
      page,
    }) => {
      await runInstalled(page);
      await page.goto("/settings");
      await hydrated(page);
      await page.getByRole("link", { name: "Task types", exact: true }).click();
      await expect(page).toHaveURL(/\/settings\/task-types$/);
      await page.getByRole("button", { name: "Add task type" }).click();
      const add = page.getByRole("dialog", { name: "Add a task type" });
      const summary = add.locator('[data-slot="reminder-summary"]');
      const rows = add.locator('[data-slot="reminder-row"]');
      expect((await summary.boundingBox())?.height).toBe(44);
      await summary.click();
      await expect(rows).toHaveCount(3);
      for (const scale of [130, 200]) {
        await page.evaluate((percent) => {
          document.documentElement.style.fontSize = `${percent}%`;
        }, scale);
        // A sheet's padding eases to the new text size (its footer's margin does not): measure
        // the settled layout, as every large-text check of a sheet does.
        await animationsSettled(page);
        await expectNoHorizontalScroll(page);
      }
      await page.evaluate(() => {
        document.documentElement.style.fontSize = "";
      });
      await page.goBack();
      await expect(rows).toHaveCount(0);
      await expect(add).toBeVisible();
      await expectBackStack(page, [
        { closes: add, url: /\/settings\/task-types$/ },
        { url: /\/settings$/ },
      ]);
    });

    test("a confirm handed off from the sheet: back closes it, the URL stays", async ({ page }) => {
      await runInstalled(page);
      await page.goto("/people");
      await page.getByRole("button", { name: "More for Local Staff" }).click();
      await page
        .locator('[data-slot="detail-sheet"]')
        .getByRole("button", { name: "Deactivate" })
        .click();
      const confirm = page.locator('[data-slot="dialog-content"]');
      await expect(confirm).toBeVisible();
      // The hand-off: choosing an action closes the sheet and opens the confirm in its place.
      await expect(page.locator('[data-slot="detail-sheet"]')).toBeHidden();

      await expectBackStack(page, [{ closes: confirm, url: /\/people$/ }]);
    });

    test("/settings/templates: the Owner's Delete confirm, handed off from a row's ⋯ sheet, closes on back (V5a 6b)", async ({
      page,
    }, info) => {
      const name = `Back delete (${info.project.name})`;
      await serviceRest(`project_templates?name=eq.${encodeURIComponent(name)}`, {
        method: "DELETE",
      });
      const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
      await serviceInsert("project_templates", {
        org_id: org?.id,
        name,
        recurrence: "one_time",
        created_by: await memberIdOf(USERS.owner.email),
      });
      await runInstalled(page);
      await page.goto("/settings");
      await page.goto("/settings/templates#projects");
      await hydrated(page);
      const row = page.locator('[data-slot="project-template"]', { hasText: name });
      await row.getByRole("button", { name: `Actions for ${name}` }).click();
      const sheet = page.locator('[data-slot="project-template-actions"]');
      await sheet.getByRole("button", { name: "Delete", exact: true }).click();
      const confirm = page.getByRole("alertdialog", { name: `Delete template “${name}”?` });
      await expect(confirm).toBeVisible();
      await expect(sheet).toBeHidden();
      await expect(confirm.getByRole("button", { name: `Delete ${name}` })).toBeEnabled();

      await expectBackStack(page, [
        { closes: confirm, url: /\/settings\/templates#projects$/ },
        { url: /\/settings$/ },
      ]);
      // Back changed nothing: the template is still there.
      const [kept] = await serviceSelect<{ deleted_at: string | null }>(
        `project_templates?name=eq.${encodeURIComponent(name)}&select=deleted_at`,
      );
      expect(kept?.deleted_at).toBeNull();
      await serviceRest(`project_templates?name=eq.${encodeURIComponent(name)}`, {
        method: "DELETE",
      });
    });

    test("/settings/job-titles: the Owner's Delete of an unused entry, handed off from a row's ⋯ sheet, closes on back (V5a 6c)", async ({
      page,
    }, info) => {
      const name = `Back unused (${info.project.name})`;
      await serviceRest(`list_items?list_key=eq.job_title&name=eq.${encodeURIComponent(name)}`, {
        method: "DELETE",
      });
      const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
      await serviceInsert("list_items", {
        org_id: org?.id,
        list_key: "job_title",
        name,
        position: "y9",
      });
      await runInstalled(page);
      await page.goto("/settings");
      await page.goto("/settings/job-titles");
      await hydrated(page);
      const row = page.locator('[data-slot="list-item"]', { hasText: name });
      await row.getByRole("button", { name: `Actions for ${name}` }).click();
      const sheet = page.getByRole("dialog", { name, exact: true });
      await sheet.getByRole("button", { name: "Delete", exact: true }).click();
      const confirm = page.getByRole("alertdialog", { name: `Delete job title “${name}”?` });
      await expect(confirm).toBeVisible();
      await expect(sheet).toBeHidden();
      // The check has answered: nothing ever used it.
      await expect(confirm.getByRole("button", { name: `Delete ${name}` })).toBeEnabled();

      await expectBackStack(page, [
        { closes: confirm, url: /\/settings\/job-titles$/ },
        { url: /\/settings$/ },
      ]);
      // Back changed nothing: the entry is still there.
      expect(
        await serviceSelect(
          `list_items?list_key=eq.job_title&name=eq.${encodeURIComponent(name)}&select=id`,
        ),
      ).toHaveLength(1);
      await serviceRest(`list_items?list_key=eq.job_title&name=eq.${encodeURIComponent(name)}`, {
        method: "DELETE",
      });
    });

    test("/settings/job-titles: the same Delete closed by its commit leaves no entry; the next back leaves (v3.5 walk)", async ({
      page,
    }, info) => {
      // A confirmation that runs a server action and then closes itself, with no navigation.
      const name = `Back committed (${info.project.name})`;
      const where = `list_items?list_key=eq.job_title&name=eq.${encodeURIComponent(name)}`;
      await serviceRest(where, { method: "DELETE" });
      const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
      await serviceInsert("list_items", {
        org_id: org?.id,
        list_key: "job_title",
        name,
        position: "y8",
      });
      try {
        await runInstalled(page);
        await page.goto("/settings");
        await page.goto("/settings/job-titles");
        await hydrated(page);
        const row = page.locator('[data-slot="list-item"]', { hasText: name });
        await row.getByRole("button", { name: `Actions for ${name}` }).click();
        const sheet = page.getByRole("dialog", { name, exact: true });
        await sheet.getByRole("button", { name: "Delete", exact: true }).click();
        const confirm = page.getByRole("alertdialog", { name: `Delete job title “${name}”?` });
        await expect(confirm).toBeVisible();
        const commit = confirm.getByRole("button", { name: `Delete ${name}` });
        await expect(commit).toBeEnabled();
        await commit.click();
        await expect(confirm).toBeHidden();
        await expect(row).toHaveCount(0);
        await expect.poll(() => overlayMarker(page), { message: "no spent entry" }).toBeNull();

        await expectBackStack(page, [{ url: /\/settings$/ }]);
      } finally {
        await serviceRest(where, { method: "DELETE" });
      }
    });
  });

  test.describe("as Staff", () => {
    test.use({ storageState: storageStateFor("staff") });

    /** My Day → the attendance strip: a real drill-down, so it pushes. */
    async function openLeave(page: Page) {
      await runInstalled(page);
      await page.goto("/my-day");
      await page.locator('[data-slot="attendance-strip"]').getByRole("link").click();
      await expect(page).toHaveURL(/\/leave\/attendance$/);
    }

    /** A view control: the URL follows, and the new view has rendered. */
    async function view(page: Page, name: string, url: RegExp) {
      await page.getByRole("link", { name, exact: true }).click();
      await expect(page).toHaveURL(url);
    }

    test("/leave: back closes a day's sheet, the next back returns to My Day", async ({ page }) => {
      await openLeave(page);
      const sheet = await openPanel(page.locator('[data-slot="own-day"]').first());

      await expectBackStack(page, [
        { closes: sheet, url: /\/leave\/attendance$/ },
        { url: /\/my-day$/ },
      ]);
    });

    test("/leave: tabs and months never add history; one back leaves", async ({ page }) => {
      await openLeave(page);
      await view(page, "Leave requests", /\/leave$/);
      await view(page, "Attendance", /\/leave\/attendance$/);
      await view(page, "Leave requests", /\/leave$/);
      await view(page, "Attendance", /\/leave\/attendance$/);
      // The seed dates everyone 40 days back, so there is always a previous month.
      await page.getByRole("link", { name: "Previous month" }).click();
      await expect(page).toHaveURL(/month=\d{4}-\d{2}$/);
      await page.getByRole("link", { name: "Next month" }).click();
      await expect(page.getByRole("link", { name: "Next month" })).toHaveCount(0);

      await expectBackStack(page, [{ url: /\/my-day$/ }]);
    });

    test("the Leave tab (5B): its tabs never add history; back returns to My Day, then leaves", async ({
      page,
    }) => {
      await runInstalled(page);
      await page.goto("/my-day");
      await page.locator('[data-slot="bottom-nav"] [data-nav="leave"]').click();
      await expect(page).toHaveURL(/\/leave$/);
      await view(page, "Attendance", /\/leave\/attendance$/);
      await view(page, "Leave requests", /\/leave$/);
      await view(page, "Attendance", /\/leave\/attendance$/);
      await expectBackStack(page, [{ url: /\/my-day$/ }, { url: /^about:blank$/ }]);
    });

    test("Me → Claims (5B): its tabs never add history; back returns to Me, then My Day", async ({
      page,
    }) => {
      await runInstalled(page);
      await page.goto("/my-day");
      await page.locator('[data-slot="bottom-nav"] [data-nav="me"]').click();
      await expect(page).toHaveURL(/\/me$/);
      // A row of Me is a real drill-down: it pushes.
      await page.locator('[data-slot="me-work-link"]').click();
      await expect(page).toHaveURL(/\/leave\/extra-work$/);
      await view(page, "Expenses", /\/leave\/expenses$/);
      await view(page, "Extra work", /\/leave\/extra-work$/);
      await view(page, "Expenses", /\/leave\/expenses$/);
      await expectBackStack(page, [{ url: /\/me$/ }, { url: /\/my-day$/ }]);
    });

    test("Me (V5b restructure): Attendance from My work pushes; the sign-out confirmation closes on back", async ({
      page,
    }) => {
      await runInstalled(page);
      await page.goto("/my-day");
      await page.locator('[data-slot="bottom-nav"] [data-nav="me"]').click();
      await expect(page).toHaveURL(/\/me$/);
      await page.locator('[data-slot="me-leave-link"]').click();
      await expect(page).toHaveURL(/\/leave$/);
      await page.goBack();
      await expect(page).toHaveURL(/\/me$/);
      await hydrated(page);
      // Sign out, last on Me, asks first; back closes the question and stays signed in on Me.
      await page.locator('[data-slot="me-sign-out"]').click();
      const confirm = page.getByRole("alertdialog", { name: "Sign out of this device?" });
      await expect(confirm).toBeVisible();
      await expectNoHorizontalScroll(page);
      await expectBackStack(page, [{ closes: confirm, url: /\/me$/ }, { url: /\/my-day$/ }]);
    });
  });
});

/**
 * §14.2 e: one-time screens are never in the back stack. After sign-in (with the Start-day
 * prompt answered or not), a recovery link's Continue page, set-password or a sign-out the app
 * lands with nothing of ours underneath, so one back leaves (Playwright's page starts on about:blank; the installed app
 * would close). Each phone project has its own seeded person, whose day is cleared first and
 * whose password is put back.
 */
test.describe("installed: sign-in, the prompt, recovery and sign-out leave the back stack", () => {
  test.skip(({ isMobile }) => !isMobile, "the installed app is a phone");
  test.describe.configure({ mode: "serial" });
  test.use({ storageState: { cookies: [], origins: [] } });

  const PASSWORD = "back-local-password";
  const PEOPLE: Record<string, { email: string; id: string }> = {
    mobile: { email: "back-mobile@maxoff.local", id: "20000000-0000-4000-8000-000000000016" },
    "mobile-lg": {
      email: "back-mobile-lg@maxoff.local",
      id: "20000000-0000-4000-8000-000000000017",
    },
  };
  const LEFT = { url: /^about:blank$/ };

  test("sign-in and Start day from the prompt: back from home leaves", async ({ page }, info) => {
    const who = PEOPLE[info.project.name]!;
    await resetAttendanceAndLeave(who.id);
    await runInstalled(page);
    await signIn(page, who.email, PASSWORD, { day: "stop" });
    await expect(page).toHaveURL(/\/my-day$/);
    // The prompt is a layer, not a page: back closes it and the next back leaves (§14.2 a, e).
    const prompt = startPrompt(page);
    await expect(prompt).toBeVisible();
    await expectBackStack(page, [{ closes: prompt, url: /\/my-day$/ }, LEFT]);
  });

  test("sign-in, prompt answered with Start day: back from home leaves", async ({ page }, info) => {
    const who = PEOPLE[info.project.name]!;
    await runInstalled(page);
    await signIn(page, who.email, PASSWORD);
    await expect(page).toHaveURL(/\/my-day$/);
    await expect(startPrompt(page)).toBeHidden();
    await expectBackStack(page, [LEFT]);
  });

  test("sign-in with the day settled: back from home leaves", async ({ page }, info) => {
    const who = PEOPLE[info.project.name]!;
    await runInstalled(page);
    await signIn(page, who.email, PASSWORD);
    await expect(page).toHaveURL(/\/my-day$/);
    await expectBackStack(page, [LEFT]);
  });

  test("sign-out: back from the sign-in page does not return to the app", async ({
    page,
  }, info) => {
    const who = PEOPLE[info.project.name]!;
    await runInstalled(page);
    await signIn(page, who.email, PASSWORD);
    // Me is a root (a bottom-bar tab): replace, so nothing of ours sits beneath the sign-in page.
    await page.locator('[data-slot="bottom-nav"] [data-nav="me"]').click();
    await expect(page).toHaveURL(/\/me$/);
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login\?reason=signed_out$/);
    await expectBackStack(page, [LEFT]);
  });

  test("a recovery link's Continue page and set-password: back from each leaves", async ({
    page,
  }, info) => {
    const who = PEOPLE[info.project.name]!;
    await runInstalled(page);
    try {
      const link = await recoveryLinkFor(who.email);
      // The Continue page (3cB review) is a one-time screen with nothing of ours beneath it: one
      // back leaves, and leaves the link unspent, since only Continue verifies it.
      await page.goto(link);
      await expect(page.getByRole("button", { name: CONTINUE_BUTTON })).toBeVisible();
      await expectBackStack(page, [LEFT]);

      await followAuthLink(page, link);
      await expect(page).toHaveURL(/\/set-password$/);
      const fresh = `back-new-${crypto.randomUUID().slice(0, 8)}`;
      await page.getByLabel("New password").fill(fresh);
      await page.getByLabel("Repeat it").fill(fresh);
      await page.getByRole("button", { name: "Save password and sign in" }).click();
      await expect(page).toHaveURL(/\/my-day$/);
      await expectBackStack(page, [LEFT]);
    } finally {
      await setPasswordFor(who.id, PASSWORD);
    }
  });
});

/** §14.2 a: a menu or a select is a layer; back closes it before anything under it. */
test.describe("installed: menus and selects close on back", () => {
  test.skip(({ isMobile }) => !isMobile, "the installed app is a phone");
  test.use({ storageState: storageStateFor("staff") });

  test("a select inside a dialog: the select sheet, then the dialog, then the page", async ({
    page,
  }) => {
    await runInstalled(page);
    await page.goto("/my-day");
    await page.goto("/leave");
    await page.getByRole("button", { name: "Request leave" }).click();
    const dialog = page.getByRole("dialog", { name: "Request leave" });
    await dialog.getByRole("combobox", { name: "Kind of leave" }).click();
    // On a phone the select is a nested bottom sheet, its own layer (3B review).
    const sheet = page.locator('[data-slot="select-sheet"]');
    await expect(sheet.getByRole("listbox", { name: "Kind of leave" })).toBeVisible();

    await expectBackStack(page, [
      { closes: sheet, url: /\/leave$/ },
      { closes: dialog, url: /\/leave$/ },
      { url: /\/my-day$/ },
    ]);
  });

  test("a menu: back closes it, the next back leaves", async ({ page }) => {
    await runInstalled(page);
    await page.goto("/my-day");
    await page.goto("/me");
    // A tap before React has hydrated the page reaches no handler, on any build (reproduced
    // with the CPU slowed 4-16x on main before 6A and on 6A alike; CI runs 37575602126 and
    // 37587912609): the menu is tapped once the app is running, as the other specs do.
    await hydrated(page);
    await page.getByRole("button", { name: "Change theme" }).click();
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();

    await expectBackStack(page, [{ closes: menu, url: /\/me$/ }, { url: /\/my-day$/ }]);
  });

  test("a menu tapped while its screen is still hydrating opens on that tap", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "mobile", "one phone width shows it; the CPU is slowed 8x");
    // A slow phone: the shell is live but the screen's own part hydrates on the tap. The theme
    // menu loads after the page (6.0, `AfterPage`): it must never swap its stand-in away inside
    // that tap (CI runs 37575602126 and 37587912609; 4 of 16 opened before the fix).
    await runInstalled(page);
    await page.goto("/my-day");
    const cpu = await page.context().newCDPSession(page);
    await cpu.send("Emulation.setCPUThrottlingRate", { rate: 8 });
    await page.goto("/me");
    await hydrated(page);
    await page.getByRole("button", { name: "Change theme" }).click();
    await expect(page.getByRole("menu")).toBeVisible();
    await cpu.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  });
});

/**
 * L5 (UX review 2026-10-21): a record's ⋯ menu is a bottom sheet on a phone, full width at the
 * bottom edge with the record's name on top and 44px rows; it is still the same layer, so back
 * closes it before the page (§14.2 a). 375 and 430.
 */
test.describe("installed: a ⋯ menu is a bottom sheet on a phone", () => {
  test.skip(({ isMobile }) => !isMobile, "the installed app is a phone");
  test.use({ storageState: storageStateFor("owner") });

  test("a person's ⋯: a full-width sheet at the bottom; back closes it, the next back leaves", async ({
    page,
  }) => {
    const staffId = await memberIdOf(USERS.staff.email);
    await runInstalled(page);
    await page.goto("/people");
    await page.goto(`/people/${staffId}`);
    await hydrated(page);
    await page.locator('[data-slot="person-menu"]').click();
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    await animationsSettled(page);
    const viewport = page.viewportSize()!;
    const box = (await menu.boundingBox())!;
    expect(Math.round(box.x)).toBe(0);
    expect(Math.round(box.width)).toBe(viewport.width);
    expect(Math.abs(box.y + box.height - viewport.height)).toBeLessThanOrEqual(1);
    await expect(menu.locator('[data-slot="menu-sheet-title"]')).toBeVisible();
    for (const item of await menu.getByRole("menuitem").all()) {
      expect((await item.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await expectNoHorizontalScroll(page);

    await expectBackStack(page, [
      { closes: menu, url: new RegExp(`/people/${staffId}$`) },
      { url: /\/people$/ },
    ]);
  });
});

/** §14.2 c: a page opened from More is a tab root: back goes to the home tab. */
test.describe("installed: More destinations are tab roots", () => {
  test.skip(({ isMobile }) => !isMobile, "the bottom bar is a phone layout");
  test.use({ storageState: storageStateFor("owner") });

  const openFromMore = async (page: Page, name: string) => {
    await pageLive(page);
    await page.locator('[data-slot="bottom-nav"] [data-nav="more"]').click();
    await page.locator('[data-slot="more-sheet"]').getByRole("link", { name, exact: true }).click();
  };
  const tapTab = async (page: Page, key: string, url: RegExp) => {
    await page.locator(`[data-slot="bottom-nav"] [data-nav="${key}"]`).click();
    await expect(page).toHaveURL(url);
  };

  test("from home: More → People, back lands on Today", async ({ page }) => {
    await runInstalled(page);
    await page.goto("/today");
    await openFromMore(page, "People");
    await expect(page).toHaveURL(/\/people$/);
    await expectBackStack(page, [{ url: /\/today$/ }]);
  });

  test("from another tab: More → People, back lands on Today, not the tab", async ({ page }) => {
    await runInstalled(page);
    await page.goto("/today");
    await tapTab(page, "calendar", /\/calendar$/);
    await openFromMore(page, "People");
    await expect(page).toHaveURL(/\/people$/);
    await expectBackStack(page, [{ url: /\/today$/ }]);
  });

  test("the profile row: More → Me, back lands on Today", async ({ page }) => {
    await runInstalled(page);
    await page.goto("/today");
    await tapTab(page, "calendar", /\/calendar$/);
    await openFromMore(page, "Me");
    await expect(page).toHaveURL(/\/me$/);
    await expectBackStack(page, [{ url: /\/today$/ }]);
  });

  test("Help (V5b, PP-phone-1): More → Help opens the guide over the page; back returns to it", async ({
    page,
  }) => {
    await runInstalled(page);
    await page.goto("/today");
    await tapTab(page, "calendar", /\/calendar$/);
    await page.locator('[data-slot="bottom-nav"] [data-nav="more"]').click();
    const sheet = page.locator('[data-slot="more-sheet"]');
    await sheet.locator('[data-slot="more-help"]').click();
    await expect(page).toHaveURL(/\/me\/guide$/);
    await expect(sheet).toBeHidden();
    // A drill-down: back goes to the screen the sheet was over, never a second More.
    await expectBackStack(page, [{ url: /\/calendar$/ }]);
    await expect(sheet).toBeHidden();
  });

  test("a fast double tap lands once, with Today underneath", async ({ page }) => {
    await runInstalled(page);
    await page.goto("/today");
    await tapTab(page, "calendar", /\/calendar$/);
    await page.locator('[data-slot="bottom-nav"] [data-nav="more"]').click();
    await page
      .locator('[data-slot="more-sheet"]')
      .getByRole("link", { name: "People", exact: true })
      .dblclick();
    await expect(page).toHaveURL(/\/people$/);
    await expect(page.locator('[data-slot="more-sheet"]')).toBeHidden();
    await expectBackStack(page, [{ url: /\/today$/ }]);
    // Nothing doubled underneath: the next back leaves the app's tabs.
    await page.goBack().catch(() => {});
    await expect(page).not.toHaveURL(/\/(people|calendar|today)$/);
  });
});

test.describe("tab history", () => {
  test.use({ storageState: storageStateFor("owner") });
  // The bottom bar only exists below `md`.
  test.skip(({ isMobile }) => !isMobile, "the bottom bar is a phone layout");

  /** Taps a tab and waits for it to land: `goBack()` would otherwise race the navigation. */
  const tapTab = async (page: Page, key: string, url: RegExp) => {
    await page.locator(`[data-slot="bottom-nav"] [data-nav="${key}"]`).click();
    await expect(page).toHaveURL(url);
  };

  test("installed: back from any tab returns to the home tab", async ({ page }) => {
    await runInstalled(page);
    await page.goto("/today");

    await tapTab(page, "calendar", /\/calendar$/);
    await tapTab(page, "approvals", /\/approvals$/);

    // Three tabs visited, one back to leave them all: the tabs replaced each other over home.
    await expectBackStack(page, [{ url: /\/today$/ }]);
  });

  test("installed: back on the home tab leaves the app's pages", async ({ page }) => {
    await runInstalled(page);
    await page.goto("/today");
    await tapTab(page, "calendar", /\/calendar$/);
    await expectBackStack(page, [{ url: /\/today$/ }]);

    // A browser cannot be asked "did the app close?", so assert the assertable half: there is
    // nothing of ours left to go back to, so back does not land on another tab.
    await page.goBack().catch(() => {});
    await expect(page).not.toHaveURL(/\/(calendar|approvals)$/);
  });

  test("installed: a detail route inside a tab still pushes", async ({ page }) => {
    await runInstalled(page);
    await page.goto("/settings");
    await hydrated(page);
    await page.getByRole("link", { name: /Job titles/ }).click();
    await expect(page).toHaveURL(/\/settings\/job-titles$/);

    // Only top-level tabs are rewritten, so a nested route still pushes. NOTE: this is a
    // settings sub-page, not a record detail page — the app has none yet. The real case
    // (back from a client page returns to the client list, not to Today) has to be verified
    // when 3.4 ships that route; see PROGRESS.
    await expectBackStack(page, [{ url: /\/settings$/ }]);
  });

  test("in a browser tab: back retraces every step, as on any website", async ({ page }) => {
    // No runInstalled() here — this is the control, and the reason the rule is gated on
    // display-mode rather than on screen width.
    await page.goto("/today");
    await tapTab(page, "calendar", /\/calendar$/);
    await tapTab(page, "approvals", /\/approvals$/);

    await expectBackStack(page, [{ url: /\/calendar$/ }, { url: /\/today$/ }]);
    // Forward still works too, which the installed rule deliberately gives up.
    await page.goForward();
    await expect(page).toHaveURL(/\/calendar$/);
  });
});

test.describe("on desktop too", () => {
  test.use({ storageState: storageStateFor("owner") });
  test.skip(({ isMobile }) => Boolean(isMobile), "the phone cases are above");

  test("back closes a dialog instead of leaving the page", async ({ page }) => {
    await page.goto("/people");
    await page.getByRole("button", { name: "Add person", exact: true }).click();
    const dialog = page.locator('[data-slot="dialog-content"]');
    await expect(dialog).toBeVisible();

    await expectBackStack(page, [{ closes: dialog, url: /\/people$/ }]);
  });

  test("keys on a laptop: the first field takes focus; Escape closes as back would (§14.3 rules 4, 5)", async ({
    page,
  }) => {
    await page.goto("/settings");
    await page.goto("/settings/days-off");
    await hydrated(page);
    expect(
      await page.evaluate(
        () =>
          matchMedia("(pointer: fine) and (hover: hover)").matches &&
          !matchMedia("(any-pointer: coarse)").matches,
      ),
    ).toBe(true);

    await page.getByRole("button", { name: "Add holiday" }).click();
    const dialog = page.getByRole("dialog", { name: "Add a holiday" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("Date")).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect.poll(() => overlayMarker(page), { message: "no spent entry" }).toBeNull();
    // One back leaves the page, as after the back gesture: nothing was left behind.
    await expectBackStack(page, [{ url: /\/settings$/ }]);

    // A dialog with no `autoFocus` of its own: its first field (Add person: the kind).
    await page.goto("/people");
    await hydrated(page);
    await page.getByRole("button", { name: "Add person", exact: true }).click();
    const add = page.locator('[data-slot="dialog-content"]');
    await expect(add).toBeVisible();
    await expect(add.getByRole("radio").first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(add).toBeHidden();
  });
});

/**
 * v2.0 X1b (owner bug 2026-11-05): on a phone, More → Appearance is a sheet of its own, never a
 * menu inside the More sheet. 375 and 430, installed.
 */
test.describe("installed: More → Appearance is its own sheet", () => {
  test.skip(({ isMobile }) => !isMobile, "the installed app is a phone");
  test.use({ storageState: storageStateFor("owner") });

  test("More → Appearance: a sheet over the More sheet; back closes it, then More, then leaves", async ({
    page,
  }) => {
    // v2.0 X1b (owner bug 2026-11-05): the chooser flashed and closed when it was a menu inside
    // the More sheet. Now its own layer: back closes it and leaves the More sheet open.
    await runInstalled(page);
    await page.goto("/tasks");
    await page.goto("/today");
    await hydrated(page);
    await page.locator('[data-slot="bottom-nav"] [data-nav="more"]').click();
    const more = page.locator('[data-slot="more-sheet"]');
    await expect(more).toBeVisible();
    // Every time an Appearance sheet leaves the page or closes, counted from before the tap.
    await page.evaluate(() => {
      const w = window as unknown as { appearanceCloses: number };
      w.appearanceCloses = 0;
      const sheet = () => document.querySelector('[data-slot="appearance-sheet"]');
      let open = false;
      new MutationObserver(() => {
        const now = sheet();
        const isOpen = now !== null && now.getAttribute("data-state") !== "closed";
        if (open && !isOpen) w.appearanceCloses += 1;
        open = isOpen;
      }).observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ["data-state"],
      });
    });
    await more.getByRole("button", { name: /^Appearance/ }).click();
    const appearance = page.locator('[data-slot="appearance-sheet"]');
    await expect(appearance).toBeVisible();
    // It stays open: no flash. The flash closed it within its own opening; once every animation
    // has run, it has not closed once (X5+, batch 4's sleeps: no fixed wait).
    await animationsSettled(page);
    await expect(appearance).toBeVisible();
    expect(
      await page.evaluate(
        () => (window as unknown as { appearanceCloses: number }).appearanceCloses,
      ),
      "the sheet never closed while opening",
    ).toBe(0);
    await page.goBack();
    await expect(appearance).toBeHidden();
    await expect(more).toBeVisible();
    await expect(page).toHaveURL(/\/today$/);
    await expectBackStack(page, [{ closes: more, url: /\/today$/ }, { url: /\/tasks$/ }]);
  });

  test("More → Appearance → Dark: the sheet closes, the app is dark, the back stack is unchanged (X5+ H6)", async ({
    page,
  }) => {
    await runInstalled(page);
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/tasks");
    await page.goto("/today");
    await hydrated(page);
    await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
    await page.locator('[data-slot="bottom-nav"] [data-nav="more"]').click();
    const more = page.locator('[data-slot="more-sheet"]');
    await expect(more).toBeVisible();
    await more.getByRole("button", { name: /^Appearance/ }).click();
    const appearance = page.locator('[data-slot="appearance-sheet"]');
    await expect(appearance).toBeVisible();
    await appearance.locator('[data-slot="appearance-option"][data-value="dark"]').click();
    // A choice applies and closes its sheet; the More sheet stays, and no history was added.
    await expect(appearance).toBeHidden();
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    await expect(more).toBeVisible();
    await expectBackStack(page, [{ closes: more, url: /\/today$/ }, { url: /\/tasks$/ }]);
  });

  test("More → Appearance → System follows the device's dark and light (X5+ H6)", async ({
    page,
  }) => {
    await runInstalled(page);
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/today");
    await hydrated(page);
    await page.locator('[data-slot="bottom-nav"] [data-nav="more"]').click();
    const more = page.locator('[data-slot="more-sheet"]');
    await more.getByRole("button", { name: /^Appearance/ }).click();
    const appearance = page.locator('[data-slot="appearance-sheet"]');
    // Light first, so System's dark is the device's, not a choice left over.
    await appearance.locator('[data-slot="appearance-option"][data-value="light"]').click();
    await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
    await more.getByRole("button", { name: /^Appearance/ }).click();
    await appearance.locator('[data-slot="appearance-option"][data-value="system"]').click();
    await expect(appearance).toBeHidden();
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    await page.emulateMedia({ colorScheme: "light" });
    await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
  });
});

test.describe("installed: the Owner's Billing sheets on a project (v2.1, 9.2)", () => {
  test.skip(({ isMobile }) => !isMobile, "the installed app is a phone");
  test.use({ storageState: storageStateFor("owner") });

  /** An Active client of the seeded Admin's with one project, named for the test's project. */
  async function billingProject(
    name: string,
    project: Record<string, unknown>,
  ): Promise<{ path: string; projectId: string }> {
    await removeClientFixture(name);
    const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
    const client = await serviceInsert<{ id: string }>("clients", {
      org_id: org?.id,
      name,
      admin_id: await memberIdOf(USERS.admin.email),
    });
    await rpcAs(USERS.owner.email, USERS.owner.password, "client_activate", {
      client_id: client.id,
    });
    const projectId = await rpcAs<string>(
      USERS.admin.email,
      USERS.admin.password,
      "project_create",
      { client_id: client.id, name: "Back billing", stages: [], ...project },
    );
    return { path: `/clients/${client.id}/projects/${projectId}`, projectId };
  }

  test("a retainer: back closes the amount, category and price sheets in turn, then leaves", async ({
    page,
  }, info) => {
    const name = `Back billing retainer (${info.project.name})`;
    const { path, projectId } = await billingProject(name, {
      recurrence: "monthly",
      items: ["Reel A"],
    });
    const [cycle] = await serviceSelect<{ id: string }>(
      `project_cycles?project_id=eq.${projectId}&select=id&limit=1`,
    );
    await rpcAs(USERS.admin.email, USERS.admin.password, "item_add", {
      cycle_id: cycle?.id,
      title: "Added reel",
    });
    const here = new RegExp(`${path}$`);
    await runInstalled(page);
    await page.goto("/today");
    await page.goto(path);
    await hydrated(page);
    const billing = await openBilling(page);

    await billing.getByRole("button", { name: "Set amount" }).click();
    const amount = page.getByRole("dialog", { name: "Set the amount" });
    await expect(amount).toBeVisible();
    await expectBackStack(page, [{ closes: amount, url: here }]);

    await billing.getByRole("button", { name: "Change the category" }).click();
    const category = page.getByRole("dialog", { name: "Change the category" });
    await expect(category).toBeVisible();
    await expectBackStack(page, [{ closes: category, url: here }]);

    await billing.getByRole("button", { name: "Set price of Added reel" }).click();
    const price = page.getByRole("dialog", { name: "Set the price" });
    await expect(price).toBeVisible();
    // Nothing was saved by backing out; the next back closes Billing, and one more leaves.
    await expectBackStack(page, [
      { closes: price, url: here },
      { closes: billing, url: here },
      { url: /\/today$/ },
    ]);
    const read = await rpcAs<{ billing: { cycle_amount: number | null; category: string } }>(
      USERS.owner.email,
      USERS.owner.password,
      "project_billing_read",
      { project_id: projectId },
    );
    expect(read.billing).toMatchObject({ cycle_amount: null, category: "retainer" });
    await removeClientFixture(name);
  });

  test("a month before the first amount: back closes Set this month's amount, then leaves", async ({
    page,
  }, info) => {
    const name = `Back billing earlier (${info.project.name})`;
    const { path, projectId } = await billingProject(name, {
      recurrence: "monthly",
      items: ["Reel A"],
    });
    await rpcAs(USERS.owner.email, USERS.owner.password, "billing_set_project", {
      project_id: projectId,
      amount: 40000,
      set_amount: true,
      category: null,
    });
    // Last month's cycle, from before the amount (inserted by the service role: no function
    // makes a past cycle).
    const [project] = await serviceSelect<{ org_id: string }>(
      `projects?id=eq.${projectId}&select=org_id`,
    );
    const end = addISTDays(`${todayIST().slice(0, 8)}01`, -1);
    const earlier = await serviceInsert<{ id: string }>("project_cycles", {
      org_id: project?.org_id,
      project_id: projectId,
      period_start: `${end.slice(0, 8)}01`,
      period_end: end,
      label: "Last month",
      generated_by: "schedule",
    });
    const there = `${path}?cycle=${earlier.id}`;
    await runInstalled(page);
    await page.goto("/today");
    await page.goto(there);
    await hydrated(page);
    const billing = await openBilling(page);

    await billing.getByRole("button", { name: "Set this month's amount" }).click();
    const amount = page.getByRole("dialog", { name: "Set this month's amount" });
    await expect(amount).toBeVisible();
    await amount.getByLabel("Amount (₹)").fill("25000");
    // Backing out saves nothing; the next back closes Billing, and one more leaves the project.
    await expectBackStack(page, [
      { closes: amount, url: new RegExp(`cycle=${earlier.id}$`) },
      { closes: billing, url: new RegExp(`cycle=${earlier.id}$`) },
      { url: /\/today$/ },
    ]);
    const read = await rpcAs<{ cycle: { amount: number | null } }>(
      USERS.owner.email,
      USERS.owner.password,
      "project_billing_read",
      { project_id: projectId, cycle_id: earlier.id },
    );
    expect(read.cycle.amount).toBeNull();
    await removeClientFixture(name);
  });

  test("a one-time project: back closes Record advance and Mark returned, then leaves", async ({
    page,
  }, info) => {
    const name = `Back billing one-time (${info.project.name})`;
    const { path, projectId } = await billingProject(name, {
      recurrence: "one_time",
      items: ["Film"],
      delivery_date: addISTDays(todayIST(), 10),
    });
    await rpcAs(USERS.owner.email, USERS.owner.password, "billing_set_project", {
      project_id: projectId,
      amount: 60000,
      set_amount: true,
      category: null,
    });
    await rpcAs(USERS.owner.email, USERS.owner.password, "advance_record", {
      project_id: projectId,
      amount: 20000,
      received_on: todayIST(),
      note: null,
    });
    const here = new RegExp(`${path}$`);
    await runInstalled(page);
    await page.goto("/today");
    await page.goto(path);
    await hydrated(page);
    const billing = await openBilling(page);

    await billing.getByRole("button", { name: "Record advance" }).click();
    const record = page.getByRole("dialog", { name: "Record an advance" });
    await expect(record).toBeVisible();
    await expectBackStack(page, [{ closes: record, url: here }]);

    await billing.getByRole("button", { name: "Mark returned: the advance of ₹20,000" }).click();
    const returned = page.getByRole("dialog", { name: "Mark the advance returned" });
    await expect(returned).toBeVisible();
    await expectBackStack(page, [
      { closes: returned, url: here },
      { closes: billing, url: here },
      { url: /\/today$/ },
    ]);
    // Backing out recorded and returned nothing.
    const read = await rpcAs<{ advances: { returned_on: string | null }[] }>(
      USERS.owner.email,
      USERS.owner.password,
      "project_billing_read",
      { project_id: projectId },
    );
    expect(read.advances).toEqual([expect.objectContaining({ returned_on: null })]);
    await removeClientFixture(name);
  });
});

test.describe("installed: a one-time project's last deliverable (v2.1, kickoff 9 R1)", () => {
  test.skip(({ isMobile }) => !isMobile, "the installed app is a phone");
  test.use({ storageState: storageStateFor("owner") });

  test('back closes "Complete the project too?" and nothing is marked; the next back leaves', async ({
    page,
  }, info) => {
    const name = `Back complete prompt (${info.project.name})`;
    await removeClientFixture(name);
    const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
    const client = await serviceInsert<{ id: string }>("clients", {
      org_id: org?.id,
      name,
      admin_id: await memberIdOf(USERS.admin.email),
    });
    await rpcAs(USERS.owner.email, USERS.owner.password, "client_activate", {
      client_id: client.id,
    });
    const projectId = await rpcAs<string>(
      USERS.admin.email,
      USERS.admin.password,
      "project_create",
      {
        client_id: client.id,
        name: "Back film",
        recurrence: "one_time",
        stages: [],
        items: ["Final cut"],
        delivery_date: addISTDays(todayIST(), 10),
      },
    );
    const path = `/clients/${client.id}/projects/${projectId}`;
    const here = new RegExp(`${path}$`);
    await runInstalled(page);
    await page.goto("/today");
    await page.goto(path);
    await hydrated(page);

    // The Owner's Mark done is in the deliverable: the panel gives way to the question.
    const panel = await openItem(page, "Final cut");
    await panel.getByRole("button", { name: "Mark done", exact: true }).click();
    const ask = page.getByRole("dialog", { name: "Complete the project too?" });
    await expect(ask).toBeVisible();
    await expectBackStack(page, [{ closes: ask, url: here }, { url: /\/today$/ }]);
    const [item] = await serviceSelect<{ state: string }>(
      `project_items?project_id=eq.${projectId}&select=state`,
    );
    expect(item?.state, "backing out marked nothing").toBe("open");
    const [project] = await serviceSelect<{ state: string }>(
      `projects?id=eq.${projectId}&select=state`,
    );
    expect(project?.state, "and completed nothing").toBe("open");
    await removeClientFixture(name);
  });
});
