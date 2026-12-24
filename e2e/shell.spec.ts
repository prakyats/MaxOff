import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";

import {
  holdReads,
  hydrated,
  loseCode,
  openMyNotifications,
  openMyProfile,
  ownSession,
  storageStateFor,
  USERS,
} from "./helpers";

/**
 * The 0.3 shell, seen through the real sessions `auth.setup.ts` saved for each seeded role
 * (task 1.2 replaced the development-only preview cookie).
 */

test.describe("Owner on desktop", () => {
  test.skip(({ isMobile }) => Boolean(isMobile), "sidebar is desktop-only");
  test.use({ storageState: storageStateFor("owner") });

  test("an unknown route shows the 404 page", async ({ page }) => {
    const response = await page.goto("/this-route-does-not-exist");
    expect(response?.status()).toBe(404);
    // Next's route announcer is a second role=alert, so target the composite itself.
    await expect(page.locator('[data-slot="error-state"]')).toContainText("Page not found");
    await expect(page.getByRole("link", { name: "Go home" })).toBeVisible();
  });

  test("lands on Today and navigates through the sidebar", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/today$/);

    const sidebar = page.locator("[data-slot='sidebar']");
    await expect(sidebar).toBeVisible();
    for (const label of [
      "Today",
      "Calendar",
      "People",
      "Tasks",
      "Clients",
      "Approvals",
      "Reports",
      "Settings",
    ]) {
      await expect(sidebar.getByRole("link", { name: label })).toBeVisible();
    }

    await sidebar.getByRole("link", { name: "Clients" }).click();
    await expect(page).toHaveURL(/\/clients$/);
    await expect(page.getByRole("heading", { name: "Clients", exact: true })).toBeVisible();
    await expect(sidebar.getByRole("link", { name: "Clients" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  test("the theme toggle switches to dark and back", async ({ page }) => {
    await page.goto("/today");
    const html = page.locator("html");

    await page.getByRole("button", { name: "Change theme" }).click();
    await page.getByRole("menuitemradio", { name: "Dark" }).click();
    await expect(html).toHaveClass(/\bdark\b/);

    await page.getByRole("button", { name: "Change theme" }).click();
    await page.getByRole("menuitemradio", { name: "Light" }).click();
    await expect(html).not.toHaveClass(/\bdark\b/);
  });

  test("v3.4: the avatar opens Me in one click, which names the member; back returns", async ({
    page,
  }) => {
    await page.goto("/today");
    await hydrated(page);
    // Owner 2 Dec 2026: no account menu; the avatar is a plain link to Me, a 44 px target.
    await expect(page.getByRole("button", { name: "Account menu" })).toHaveCount(0);
    const me = page.locator('[data-slot="top-bar"]').getByRole("link", { name: "Me", exact: true });
    await expect(me).toHaveAttribute("href", "/me");
    const box = await me.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    await me.click();
    await expect(page).toHaveURL(/\/me$/);
    // Me carries the name and role the menu used to.
    await expect(page.locator("main")).toContainText("Prishit Shetty");
    await expect(page.locator("main")).toContainText("Owner");
    await page.goBack();
    await expect(page).toHaveURL(/\/today$/);
    // N2: Help (the guide) at the sidebar's foot; sign-out lives on Me, never in the header.
    await expect(page.locator('[data-slot="sidebar-help"]')).toHaveAttribute("href", "/me/guide");
    await expect(page.locator('[data-slot="top-bar"]').getByText(/Log out|Sign out/)).toHaveCount(
      0,
    );
  });
});

test.describe("permission guards", () => {
  test.skip(({ isMobile }) => Boolean(isMobile), "the same on every viewport");

  test.describe("as Staff", () => {
    test.use({ storageState: storageStateFor("staff") });

    test("Staff are sent to No access from management routes", async ({ page }) => {
      // Phase 7's client-work routes too (the 7B review's S3): each checks the key before any
      // read, so Crew get No access (403), never a 404 that would say whether the record exists.
      const project =
        "/clients/00000000-0000-4000-8000-000000000001/projects/00000000-0000-4000-8000-000000000002";
      for (const path of [
        "/clients",
        "/people",
        "/approvals",
        "/reports",
        "/settings",
        "/clients/items",
        "/clients/items/decide",
        "/settings/templates",
        project,
      ]) {
        await page.goto(path);
        await expect(page, `${path} for Staff`).toHaveURL(/\/forbidden(\?|$)/);
        // V5b-D (the approved pull-in sample): it names what was blocked and who it is for.
        await expect(page.locator('[data-slot="error-state"]')).toContainText(
          /are for the Owner|is for the Owner/,
        );
      }
      await page.goto("/clients");
      await expect(page.locator('[data-slot="error-state"]')).toContainText(
        "Clients are for the Owner and Admins",
      );
      // PP-crew-3 (V5b): the standard header, titled "No access", and the way back home.
      await expect(page.getByRole("heading", { name: "No access", level: 1 })).toBeVisible();
      const home = page.locator('[data-slot="forbidden-home"]');
      await expect(home).toHaveText("Back to My Day");
      await home.click();
      await expect(page).toHaveURL(/\/my-day$/);
      await page.goto("/tasks");
      await expect(page.getByRole("heading", { name: "My tasks", exact: true })).toBeVisible();
    });
  });

  test.describe("as an Admin", () => {
    test.use({ storageState: storageStateFor("admin") });

    test("an Admin opens the routes their keys allow", async ({ page }) => {
      for (const [path, heading] of [
        ["/people", "People"],
        ["/clients", "Clients"],
        ["/approvals", "Approvals"],
        ["/reports", "Reports"],
        ["/settings", "Settings"],
      ] as const) {
        await page.goto(path);
        await expect(page, `${path} for an Admin`).toHaveURL(new RegExp(`${path}$`));
        await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
      }
    });
  });
});

test.describe("Staff on a phone", () => {
  test.skip(({ isMobile }) => !isMobile, "bottom nav is phone-only");
  test.use({ storageState: storageStateFor("staff") });

  test("lands on My Day and uses the bottom nav", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/my-day$/);

    await expect(page.locator("[data-slot='sidebar']")).toBeHidden();
    const nav = page.locator("[data-slot='bottom-nav']");
    await expect(nav).toBeVisible();
    for (const label of ["My Day", "Tasks", "Calendar", "Leave", "Me"]) {
      await expect(nav.getByRole("link", { name: label })).toBeVisible();
    }

    await nav.getByRole("link", { name: "Me" }).click();
    await expect(page).toHaveURL(/\/me$/);
    await expect(nav.getByRole("link", { name: "Me" })).toHaveAttribute("aria-current", "page");
    await expect(page.locator('[data-slot="me-identity"]')).toContainText("Local Staff");
  });

  test("5B: Leave is a tab, Alerts the title bar's bell, Claims a row on Me", async ({ page }) => {
    await page.goto("/my-day");
    const nav = page.locator("[data-slot='bottom-nav']");
    await nav.getByRole("link", { name: "Leave" }).click();
    await expect(page).toHaveURL(/\/leave$/);
    await expect(nav.getByRole("link", { name: "Leave" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { name: "Attendance", level: 1 })).toBeVisible();
    const leaveTabs = page.locator('[data-slot="leave-tabs"] a');
    await expect(leaveTabs).toHaveText(["Leave requests", "Attendance"]);
    await expect(page.getByRole("button", { name: "Request leave" })).toBeVisible();

    // Me holds both own pages; Claims, its two tabs, and Me stays the current tab.
    await nav.getByRole("link", { name: "Me" }).click();
    await expect(page.locator('[data-slot="me-leave-link"]')).toBeVisible();
    await page.locator('[data-slot="me-work-link"]').click();
    await expect(page).toHaveURL(/\/leave\/extra-work$/);
    await expect(page.getByRole("heading", { name: "Claims", level: 1 })).toBeVisible();
    await expect(leaveTabs).toHaveText(["Extra work", "Expenses"]);
    await expect(nav.getByRole("link", { name: "Me" })).toHaveAttribute("aria-current", "page");
    await expect(nav.getByRole("link", { name: "Leave" })).not.toHaveAttribute("aria-current");
    await expect(page.getByRole("button", { name: "Request leave" })).toHaveCount(0);
    await page.locator('[data-slot="leave-tabs"]').getByRole("link", { name: "Expenses" }).click();
    await expect(page).toHaveURL(/\/leave\/expenses$/);
    await expect(nav.getByRole("link", { name: "Me" })).toHaveAttribute("aria-current", "page");

    // The bell in the title bar opens Alerts.
    await page.locator('[data-slot="header-bell"]:visible').click();
    await expect(page).toHaveURL(/\/notifications$/);
  });

  test("Me: a name and a value on each row, Sign out after them, the version last", async ({
    page,
  }) => {
    await page.goto("/me");
    await hydrated(page);
    await expect(page.locator('main [data-slot="me-identity"]')).toContainText("Crew");
    await expect(page.locator('main [data-slot="me-pages"] > a')).toHaveText([
      "Attendance",
      "Claims",
    ]);
    const settings = page.locator('main [data-slot="me-settings"]');
    await expect(settings.locator('[data-slot="me-notifications"]')).toContainText("Notifications");
    await expect(settings.locator('[data-slot="me-theme"]')).toContainText("Theme");
    const help = page.locator('main [data-slot="me-help"]');
    await expect(help.locator(":scope > a, :scope > button")).toHaveText([
      "How MaxOff worksStep-by-step help for your role",
      "Your information",
      "Reload app",
    ]);
    // One tap in: the devices and the test under Notifications, the email under the name.
    const notifications = await openMyNotifications(page);
    await expect(notifications.locator('[data-slot="push-device-row"]')).toBeVisible();
    await expect(notifications.locator('[data-slot="push-test"]')).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(notifications).toBeHidden();
    const profile = await openMyProfile(page);
    await expect(profile.locator('[data-slot="me-email"]')).toHaveText("staff@maxoff.local");
    await expect(profile.getByRole("button", { name: "Edit profile" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(profile).toBeHidden();
    // Sign out after them, a red outline (never solid); the version the very last line.
    const signOut = page.locator('[data-slot="me-sign-out"]');
    await expect(signOut).toHaveText("Sign out of this device");
    const box = async (selector: string) => (await page.locator(selector).boundingBox())?.y ?? 0;
    expect(await box('[data-slot="me-sign-out"]')).toBeGreaterThan(
      await box('[data-slot="me-help"]'),
    );
    const version = page.locator('[data-slot="app-version"]');
    await expect(version).toHaveText(/^Version \S/);
    expect(await box('[data-slot="app-version"]')).toBeGreaterThan(
      await box('[data-slot="me-sign-out"]'),
    );
    const fill = await signOut.evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(fill, "outline, not solid").toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
  });

  test.describe("Me's code lost on the way", () => {
    test.use({ serviceWorkers: "block" });

    test("a tap on Notifications says so, and the next one opens it", async ({ page }) => {
      const code = await loseCode(page, "push-test");
      await page.goto("/me");
      await hydrated(page);
      await code.asked();
      const row = page.locator('main [data-slot="me-notifications"]');
      const sheet = page.getByRole("dialog", { name: "Notifications" });
      await row.click();
      await expect(
        page.locator("[data-sonner-toast]", { hasText: "Couldn't reach MaxOff" }).first(),
      ).toBeVisible();
      await expect(sheet).toHaveCount(0);
      code.arrive();
      await row.click();
      await expect(sheet).toBeVisible();
    });
  });
});

test.describe("Staff on desktop (5B decision 5)", () => {
  test.skip(({ isMobile }) => isMobile, "the sidebar is desktop-only");
  test.use({ storageState: storageStateFor("staff") });

  test("the sidebar: My Day, Tasks, Calendar, Attendance, Claims, Me; the bell at the top", async ({
    page,
  }) => {
    await page.goto("/leave/expenses");
    const sidebar = page.locator("[data-slot='sidebar']");
    await expect(sidebar.locator("[data-nav] > span.truncate")).toHaveText([
      "My Day",
      "Tasks",
      "Calendar",
      "Attendance",
      "Claims",
      "Me",
    ]);
    // One current destination: the closest route, not Attendance above it.
    await expect(sidebar.locator('[aria-current="page"]')).toHaveCount(1);
    await expect(sidebar.locator('[data-nav="work"]')).toHaveAttribute("aria-current", "page");
    await expect(page.locator('[data-slot="top-bar-bell"]')).toBeVisible();
    await sidebar.locator('[data-nav="leave"]').click();
    await expect(page).toHaveURL(/\/leave$/);
    await expect(sidebar.locator('[data-nav="leave"]')).toHaveAttribute("aria-current", "page");
  });
});

test.describe("an Admin's Me (5B decision 7: their navigation is unchanged)", () => {
  test.use({ storageState: storageStateFor("admin") });

  test("keeps Attendance and gains Claims", async ({ page }) => {
    await page.goto("/me");
    await page.locator('[data-slot="me-leave-link"]').click();
    await expect(page).toHaveURL(/\/leave$/);
    await expect(page.locator('[data-slot="leave-tabs"] a')).toHaveText([
      "Leave requests",
      "Attendance",
    ]);
    await page.goto("/me");
    await page.locator('[data-slot="me-work-link"]').click();
    await expect(page).toHaveURL(/\/leave\/extra-work$/);
  });
});

/**
 * The last net when a page breaks, outside the shell (`(main)/not-found.tsx`, `(main)/error.tsx`): each way out
 * is tried, not only seen. The first uses the root layout's copy of Next's link code (`nav-progress.tsx`).
 */
test.describe("the root's own screens lead back into the app", () => {
  test.use({ storageState: storageStateFor("owner") });
  const state = '[data-slot="error-state"]';
  /** Outside the shell nothing sets `data-chrome`: the root layout's own progress bar is live. */
  const live = (page: Page) => expect(page.locator("html")).toHaveAttribute("data-nav-ready", "");

  test("a page that doesn't exist: Go home opens Today without reading the page again", async ({
    page,
  }) => {
    await page.goto("/this-route-does-not-exist");
    await expect(page.locator(state)).toContainText("Page not found");
    await live(page);
    await page.evaluate(() => Object.assign(window, { stayed: true }));
    await page.getByRole("link", { name: "Go home" }).click();
    await expect(page).toHaveURL(/\/today$/);
    await expect(page.locator('[data-slot="error-state"]')).toHaveCount(0);
    expect(await page.evaluate(() => "stayed" in window), "a move of the app, not a reload").toBe(
      true,
    );
  });

  for (const way of ["Go home", "Try again"] as const) {
    test(`the signed-in area that can't be read: the root's error screen, and ${way} once it can`, async ({
      page,
      reloadGuard,
    }) => {
      const session = await ownSession(page, USERS.owner.email, USERS.owner.password);
      // Who is signed in, read early with the shell and again by itself: neither answers.
      const failing = await Promise.all(
        ["/rest/v1/rpc/session_early", "/rest/v1/members"].map((path) =>
          holdReads(path, session, "jwt-expired"),
        ),
      );
      try {
        await page.goto("/people");
        await expect(page.locator(state)).toContainText("Try again");
        expect(
          failing.every((read) => read.caught()),
          "both reads were refused",
        ).toBe(true);
        await expect(page.locator('[data-slot="sidebar"], [data-slot="bottom-nav"]')).toHaveCount(
          0,
        );
        await live(page);
      } finally {
        for (const read of failing) read.release();
      }
      if (way === "Go home") {
        // A new load on purpose: a move of the app would keep the layout that failed.
        reloadGuard.allow(/\/(today)?$/);
        await page.getByRole("link", { name: way }).click();
      } else await page.getByRole("button", { name: way }).click();
      await expect(page).toHaveURL(way === "Go home" ? /\/today$/ : /\/people$/);
      await expect(page.locator(state)).toHaveCount(0);
      await hydrated(page);
    });
  }
});
