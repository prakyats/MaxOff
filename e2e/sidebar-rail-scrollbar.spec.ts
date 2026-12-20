import { expect, test } from "./fixtures";

import { addISTDays, istInstant, todayIST } from "../src/core/time";
import { SIDEBAR_COOKIE } from "../src/core/ui/shell/sidebar-state";

import {
  hydrated,
  memberIdOf,
  removeTasksTitled,
  rpcAs,
  storageStateFor,
  taskTypeId,
  USERS,
} from "./helpers";

/**
 * The laptop sidebar's rail in a very short window (owner's walk, 20 Dec 2026: at ~410 px the
 * list's scrollbar squeezed each row to 24 px and the count slid over the icon). Real scrollbars
 * that take width, as on a Windows laptop: headless Chromium hides them unless told not to, and
 * that is a launch option, so this check has its own file.
 */
test.use({
  storageState: storageStateFor("admin"),
  launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] },
});

test.describe("a very short window in the rail: the list scrolls, its rows keep their width (owner's walk)", () => {
  test.skip(({ isMobile }) => Boolean(isMobile), "the sidebar is the laptop's");
  // Real scrollbars that take width, as on the owner's Windows laptop (headless hides them).
  const PREFIX = "Rail short";

  test.beforeAll(async () => {
    await removeTasksTitled(PREFIX);
    const admin = await memberIdOf(USERS.admin.email);
    await rpcAs<string>(USERS.owner.email, USERS.owner.password, "task_create", {
      title: `${PREFIX} task`,
      description: null,
      task_type_id: await taskTypeId("Normal"),
      client_id: null,
      priority: "medium",
      due_at: istInstant(addISTDays(todayIST(), 20), "18:00"),
      assignee_ids: [admin],
      primary_owner_id: admin,
      approving_admin_id: null,
      stages: [],
    });
  });
  test.afterAll(async () => {
    await removeTasksTitled(PREFIX);
  });

  test("1280×410: every row as wide as in a tall window, the count on the icon's top-right, never over it", async ({
    page,
    baseURL,
  }) => {
    await page
      .context()
      .addCookies([{ name: SIDEBAR_COOKIE, value: "rail", url: baseURL ?? "http://localhost" }]);
    const rowWidths = () =>
      page
        .locator('[data-slot="sidebar"] nav[aria-label="Main"] [data-nav]')
        .evaluateAll((rows) => rows.map((row) => Math.round(row.getBoundingClientRect().width)));
    // The rail's rows in a tall window: what a short one must keep.
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/today");
    await hydrated(page);
    const tall = await rowWidths();
    expect(new Set(tall).size).toBe(1);
    await page.setViewportSize({ width: 1280, height: 410 });
    const list = page.locator('[data-slot="sidebar"]').locator('nav[aria-label="Main"]');
    expect(await list.evaluate((el) => el.scrollHeight > el.clientHeight), "the list scrolls").toBe(
      true,
    );
    expect(await rowWidths()).toEqual(tall);
    const row = list.locator('[data-nav="tasks"]');
    const badge = row.locator('[data-slot="nav-badge"]');
    await expect(badge).toBeVisible();
    const icon = await row.locator("svg").first().boundingBox();
    const disc = await badge.boundingBox();
    // To the right of the icon's middle and at its top: the corner, never across the glyph.
    expect(disc!.x).toBeGreaterThanOrEqual(icon!.x + icon!.width / 2);
    expect(disc!.y).toBeLessThanOrEqual(icon!.y);
    // Still scrollable to the last row.
    await list.evaluate((el) => (el.scrollTop = el.scrollHeight));
    await expect(list.locator("[data-nav]").last()).toBeInViewport();
  });
});
