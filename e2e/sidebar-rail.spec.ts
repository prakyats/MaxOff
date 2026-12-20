import { type Page } from "@playwright/test";

import { expect, test } from "./fixtures";

import { addISTDays, istInstant, todayIST } from "../src/core/time";
import { SIDEBAR_COOKIE } from "../src/core/ui/shell/sidebar-state";

import {
  expectBackStack,
  hydrated,
  memberIdOf,
  removeTasksTitled,
  rpcAs,
  runInstalled,
  type SessionRole,
  storageStateFor,
  taskTypeId,
  USERS,
} from "./helpers";

/**
 * The laptop sidebar's two widths (owner 20 Dec 2026): a slimmer full sidebar and an icon-only
 * rail behind a toggle at its foot, remembered per device in a cookie the server reads, so the
 * right width is drawn on the first byte. A view control: no history. Phones keep their bottom
 * bar, whatever the cookie says.
 */

const FULL_PX = 224;
const RAIL_PX = 64;
const TASK_PREFIX = "Rail badge";

const sidebar = (page: Page) => page.locator('[data-slot="sidebar"]');
const toggle = (page: Page) => page.locator('[data-slot="sidebar-toggle"]');
const tip = (page: Page) => page.locator('[data-slot="sidebar-tip"]');
const widthOf = async (page: Page, selector: string) =>
  Math.round((await page.locator(selector).boundingBox())?.width ?? -1);

async function setRail(page: Page, baseURL: string | undefined) {
  await page
    .context()
    .addCookies([{ name: SIDEBAR_COOKIE, value: "rail", url: baseURL ?? "http://localhost" }]);
}

async function cookieValue(page: Page): Promise<string | undefined> {
  const cookies = await page.context().cookies();
  return cookies.find((cookie) => cookie.name === SIDEBAR_COOKIE)?.value;
}

const ROLES: readonly { role: SessionRole; home: string; labels: readonly string[] }[] = [
  {
    role: "owner",
    home: "/today",
    labels: ["Today", "Approvals", "Clients", "Tasks", "Calendar", "People", "Reports", "Settings"],
  },
  {
    role: "admin",
    home: "/today",
    labels: [
      "Today",
      "Approvals",
      "Clients",
      "Tasks",
      "Calendar",
      "People",
      "Reports",
      "Attendance & leave",
      "Extra work & expenses",
      "Settings",
    ],
  },
  {
    role: "staff",
    home: "/my-day",
    labels: ["My Day", "Tasks", "Calendar", "Attendance & leave", "Extra work & expenses", "Me"],
  },
];

for (const { role, home, labels } of ROLES) {
  test.describe(`${role} on a laptop`, () => {
    test.skip(({ isMobile }) => Boolean(isMobile), "the sidebar is the laptop's");
    test.use({ storageState: storageStateFor(role) });

    for (const width of [1280, 1100]) {
      test(`collapses to the rail and back at ${width}px, remembered across a reload`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(home);
        await hydrated(page);
        const nav = sidebar(page);
        await expect(nav).toHaveAttribute("data-state", "full");

        // The slimmer full sidebar: every label whole, on one line.
        expect(await widthOf(page, '[data-slot="sidebar"]')).toBe(FULL_PX);
        for (const label of labels) {
          const text = nav.locator("[data-nav] > span.truncate").filter({ hasText: label });
          const fits = await text.evaluate(
            (element) =>
              element.scrollWidth <= element.clientWidth &&
              element.getBoundingClientRect().height < 24,
          );
          expect(fits, `"${label}" is whole on one line`).toBe(true);
        }
        const mainFull = await widthOf(page, "main");

        await expect(toggle(page)).toHaveAttribute("aria-expanded", "true");
        await expect(toggle(page)).toHaveAccessibleName("Collapse sidebar");
        const historyBefore = await page.evaluate(() => window.history.length);
        const url = page.url();
        await toggle(page).click();

        await expect(nav).toHaveAttribute("data-state", "rail");
        await expect.poll(() => widthOf(page, '[data-slot="sidebar"]')).toBe(RAIL_PX);
        await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
        await expect(toggle(page)).toHaveAccessibleName("Expand sidebar");
        // Each icon keeps its label as its name; the words themselves are not drawn.
        for (const label of labels) {
          // A count, when there is one, follows the label ("Approvals 3 waiting").
          const name = new RegExp(`^${label}( \\d+ waiting)?$`);
          await expect(nav.getByRole("link", { name })).toBeVisible();
        }
        await expect(nav.locator("[data-nav] > span.truncate").first()).toHaveCSS(
          "position",
          "absolute",
        );
        // The active item is still marked.
        await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
        await expect(nav.locator('[aria-current="page"]')).not.toHaveCSS(
          "background-color",
          "rgba(0, 0, 0, 0)",
        );
        // The page takes the freed width (up to its own cap).
        await expect
          .poll(() => widthOf(page, "main"))
          .toBe(Math.min(mainFull + FULL_PX - RAIL_PX, 1280));
        // A view control: same address, no history entry.
        expect(page.url()).toBe(url);
        expect(await page.evaluate(() => window.history.length)).toBe(historyBefore);
        expect(await cookieValue(page)).toBe("rail");

        // The server draws the rail on the next page: in its HTML, before any script.
        const html = await (await page.request.get(home)).text();
        expect(html).toMatch(/data-slot="sidebar" data-state="rail"/);
        await page.reload();
        await expect(nav).toHaveAttribute("data-state", "rail");
        expect(await widthOf(page, '[data-slot="sidebar"]')).toBe(RAIL_PX);

        await hydrated(page);
        await toggle(page).click();
        await expect(nav).toHaveAttribute("data-state", "full");
        await expect.poll(() => widthOf(page, '[data-slot="sidebar"]')).toBe(FULL_PX);
        expect(await cookieValue(page)).toBe("full");
        await page.reload();
        await expect(nav).toHaveAttribute("data-state", "full");
      });
    }

    test("a reload in the rail draws it at once: no width change, no layout shift", async ({
      page,
      baseURL,
    }) => {
      await setRail(page, baseURL);
      await page.addInitScript(() => {
        const record = window as unknown as {
          __railShifts: number;
          __railFirstWidth: number;
        };
        record.__railShifts = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as (PerformanceEntry & {
            value: number;
            hadRecentInput: boolean;
            sources?: { node?: Node | null }[];
          })[]) {
            const fromShell = (entry.sources ?? []).some(
              (source) =>
                source.node instanceof Element &&
                (source.node.closest('[data-slot="sidebar"]') !== null ||
                  source.node.matches("main") ||
                  source.node.matches('[data-slot="top-bar"]')),
            );
            if (!entry.hadRecentInput && fromShell) record.__railShifts += entry.value;
          }
        }).observe({ type: "layout-shift", buffered: true });
        document.addEventListener("DOMContentLoaded", () => {
          const aside = document.querySelector('[data-slot="sidebar"]');
          record.__railFirstWidth = aside ? Math.round(aside.getBoundingClientRect().width) : -1;
        });
      });
      await page.goto(home);
      await hydrated(page);
      await page.waitForLoadState("load");
      const first = await page.evaluate(
        () => (window as unknown as { __railFirstWidth: number }).__railFirstWidth,
      );
      expect(first, "the first paint is already the rail").toBe(RAIL_PX);
      expect(await widthOf(page, '[data-slot="sidebar"]')).toBe(RAIL_PX);
      const shifts = await page.evaluate(
        () => (window as unknown as { __railShifts: number }).__railShifts,
      );
      expect(shifts).toBe(0);
    });

    test("the rail's tooltips: on hover and keyboard focus, gone on Escape", async ({
      page,
      baseURL,
    }) => {
      await setRail(page, baseURL);
      await page.goto(home);
      await hydrated(page);
      const nav = sidebar(page);
      const second = labels[1] as string;
      const link = nav.locator(`[data-nav][data-tip="${second}"]`);
      // The tooltips load after the page: hover until the first one answers.
      await expect(async () => {
        await page.mouse.move(0, 0);
        await link.hover();
        await expect(tip(page)).toBeVisible({ timeout: 500 });
      }).toPass();
      await expect(tip(page)).toHaveText(second);
      const railRight = (await nav.boundingBox())?.width ?? 0;
      const tipBox = await tip(page).boundingBox();
      const linkBox = await link.boundingBox();
      expect(tipBox?.x ?? 0).toBeGreaterThanOrEqual(railRight);
      // Beside its icon.
      expect(
        Math.abs((tipBox?.y ?? 0) + (tipBox?.height ?? 0) / 2 - ((linkBox?.y ?? 0) + 20)),
      ).toBeLessThanOrEqual(2);
      await page.mouse.move(800, 400);
      await expect(tip(page)).toBeHidden();

      // Keyboard: the toggle, then back to Help.
      await toggle(page).focus();
      await page.keyboard.press("Shift+Tab");
      await expect(nav.locator('[data-slot="sidebar-help"]')).toBeFocused();
      await expect(tip(page)).toBeVisible();
      await expect(tip(page)).toHaveText("Help");
      await page.keyboard.press("Escape");
      await expect(tip(page)).toBeHidden();

      // Enter on the toggle expands it; no tooltips in the full sidebar.
      await toggle(page).focus();
      await page.keyboard.press("Enter");
      await expect(nav).toHaveAttribute("data-state", "full");
      await expect(toggle(page)).toBeFocused();
      await link.hover();
      await expect(tip(page)).toBeHidden();
    });

    test("installed: the toggle adds no history; back still leaves the screen", async ({
      page,
    }) => {
      await runInstalled(page);
      await page.goto(home);
      await hydrated(page);
      const nav = sidebar(page);
      const tasks = nav.locator('[data-nav="tasks"]');
      await tasks.click();
      await expect(page).toHaveURL(/\/tasks$/);
      await hydrated(page);
      const length = await page.evaluate(() => window.history.length);
      await toggle(page).click();
      await expect(nav).toHaveAttribute("data-state", "rail");
      await toggle(page).click();
      await expect(nav).toHaveAttribute("data-state", "full");
      await toggle(page).click();
      await expect(nav).toHaveAttribute("data-state", "rail");
      expect(await page.evaluate(() => window.history.length)).toBe(length);
      await expectBackStack(page, [{ url: new RegExp(`${home}$`) }]);
      // The rail stays: it is the device's, not the screen's.
      await expect(nav).toHaveAttribute("data-state", "rail");
    });
  });
}

test.describe("the rail's counts", () => {
  test.skip(({ isMobile }) => Boolean(isMobile), "the sidebar is the laptop's");
  test.use({ storageState: storageStateFor("staff") });

  test.beforeAll(async () => {
    await removeTasksTitled(TASK_PREFIX);
    const staff = await memberIdOf(USERS.staff.email);
    await rpcAs<string>(USERS.owner.email, USERS.owner.password, "task_create", {
      title: `${TASK_PREFIX} task`,
      description: null,
      task_type_id: await taskTypeId("Normal"),
      client_id: null,
      priority: "medium",
      due_at: istInstant(addISTDays(todayIST(), 20), "18:00"),
      assignee_ids: [staff],
      primary_owner_id: staff,
      approving_admin_id: null,
      stages: [],
    });
  });
  test.afterAll(async () => {
    await removeTasksTitled(TASK_PREFIX);
  });

  test("a count stays visible, as a disc on the icon's corner", async ({ page, baseURL }) => {
    await setRail(page, baseURL);
    await page.goto("/my-day");
    const link = sidebar(page).locator('[data-nav="tasks"]');
    const badge = link.locator('[data-slot="nav-badge"]');
    await expect(badge).toBeVisible();
    await expect(badge).toHaveCSS("position", "absolute");
    const linkBox = await link.boundingBox();
    const badgeBox = await badge.boundingBox();
    // Inside the rail, over the icon's top-right corner.
    expect((badgeBox?.x ?? 0) + (badgeBox?.width ?? 0)).toBeLessThanOrEqual(
      (linkBox?.x ?? 0) + (linkBox?.width ?? 0) + 1,
    );
    expect(badgeBox?.y ?? 0).toBeLessThanOrEqual((linkBox?.y ?? 0) + 4);
    await expect(link).toHaveAccessibleName(/^Tasks \d+ waiting$/);
  });
});

test.describe("phones keep their bottom bar", () => {
  test.skip(({ isMobile }) => !isMobile, "the phone's layout");
  test.use({ storageState: storageStateFor("owner") });

  test("the rail cookie changes nothing on a phone", async ({ page, baseURL }) => {
    await page.goto("/today");
    await hydrated(page);
    const bar = page.locator('[data-slot="bottom-nav"]');
    const before = await bar.boundingBox();
    const mainBefore = await page.locator("main").boundingBox();

    await setRail(page, baseURL);
    await page.reload();
    await hydrated(page);
    await expect(sidebar(page)).toBeHidden();
    await expect(bar).toBeVisible();
    expect(await bar.boundingBox()).toEqual(before);
    expect(await page.locator("main").boundingBox()).toEqual(mainBefore);
  });
});
