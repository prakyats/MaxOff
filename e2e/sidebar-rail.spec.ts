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
  inSoft,
} from "./helpers";

/**
 * The laptop sidebar's two widths (owner 20 Dec 2026): a slimmer full sidebar and an icon-only
 * rail behind a toggle at its foot, remembered per device in a cookie the server reads, so the
 * right width is drawn on the first byte. A view control: no history. Phones keep their bottom
 * bar, whatever the cookie says.
 */

/** Its half of the 14 px around a page in Soft: what is in it stands in its middle (owner, 25 Dec 2026). */
const SHARE_PX = 7;
/** Each role's full width (owner 20 Dec 2026): its own widest row with a "99+" count. */
const FULL_BY_ROLE = {
  owner: 184 + SHARE_PX,
  admin: 184 + SHARE_PX,
  staff: 156 + SHARE_PX,
} as const;
const RAIL_PX = 64 + SHARE_PX;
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
      "Attendance",
      "Claims",
      "Settings",
    ],
  },
  {
    role: "staff",
    home: "/my-day",
    labels: ["My Day", "Tasks", "Calendar", "Attendance", "Claims", "Me"],
  },
];

for (const { role, home, labels } of ROLES) {
  const FULL_PX = FULL_BY_ROLE[role];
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

    test("tooltips: the toggle's in both widths, each icon's in the rail; hover, keyboard, Escape", async ({
      page,
      baseURL,
    }) => {
      await page.goto(home);
      await hydrated(page);
      const nav = sidebar(page);
      // The full sidebar: the toggle says what it does and its shortcut (they load after the page).
      await expect(async () => {
        await page.mouse.move(800, 400);
        await toggle(page).hover();
        await expect(tip(page)).toBeVisible({ timeout: 500 });
      }).toPass();
      await expect(tip(page)).toHaveText("Collapse sidebar (Ctrl+\\)");
      const second = labels[1] as string;
      const link = nav.locator(`[data-nav][data-tip="${second}"]`);
      await link.hover();
      await expect(tip(page), "labels are drawn: no tooltip").toBeHidden();

      await setRail(page, baseURL);
      await page.reload();
      await hydrated(page);
      await expect(async () => {
        await page.mouse.move(800, 400);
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
      // The M mark turns into the expand icon on hover, with its tooltip.
      await toggle(page).hover();
      await expect(tip(page)).toHaveText("Expand sidebar (Ctrl+\\)");
      await expect(toggle(page).locator("svg.lucide-panel-left-open")).toHaveCSS("opacity", "1");
      await page.mouse.move(800, 400);
      await expect(tip(page)).toBeHidden();

      // Keyboard: from the toggle, Tab to the first icon.
      await toggle(page).focus();
      await page.keyboard.press("Tab");
      const first = nav.locator("[data-nav]").first();
      await expect(first).toBeFocused();
      await expect(tip(page)).toHaveText(labels[0] as string);
      await page.keyboard.press("Escape");
      await expect(tip(page)).toBeHidden();

      // Enter on the toggle expands it; focus stays on it.
      await toggle(page).focus();
      await page.keyboard.press("Enter");
      await expect(nav).toHaveAttribute("data-state", "full");
      await expect(toggle(page)).toBeFocused();
    });

    test("Ctrl+\\ toggles, but not while typing; icons and the M never move", async ({ page }) => {
      await page.goto(home);
      await hydrated(page);
      const nav = sidebar(page);
      // From the menu's own inner edge: in the laptop's look (ADR-0021) it floats, so it no longer
      // starts at the window's.
      const edge = () =>
        nav.evaluate((menu) => menu.getBoundingClientRect().x + (menu as HTMLElement).clientLeft);
      const iconsX = async () => {
        const from = await edge();
        const icons = await nav
          .locator("[data-nav] svg, [data-slot=sidebar-help] svg")
          .evaluateAll((all) => all.map((icon) => icon.getBoundingClientRect().x));
        return icons.map((x) => Math.round(x - from));
      };
      const markOf = async () => {
        const marks = page.locator('[data-slot="sidebar-head"] span[aria-hidden]').filter({
          hasText: "M",
          visible: true,
        });
        const box = await marks.first().boundingBox();
        return { x: Math.round((box?.x ?? -1) - (await edge())), y: Math.round(box?.y ?? -1) };
      };
      const fullIcons = await iconsX();
      const fullMark = await markOf();
      expect(new Set(fullIcons)).toEqual(new Set([24]));

      await page.keyboard.press("Control+Backslash");
      await expect(nav).toHaveAttribute("data-state", "rail");
      await expect.poll(() => widthOf(page, '[data-slot="sidebar"]')).toBe(RAIL_PX);
      expect(await iconsX()).toEqual(fullIcons);
      expect(await markOf()).toEqual(fullMark);
      // Centred in the rail: icons and the mark on its middle line.
      expect(fullMark.x + 14).toBe((RAIL_PX - SHARE_PX) / 2);

      // Typing a backslash in a field types it.
      await page.evaluate(() => {
        const field = document.createElement("input");
        field.id = "rail-typing";
        document.querySelector("main")?.prepend(field);
      });
      await page.locator("#rail-typing").focus();
      await page.keyboard.press("Control+Backslash");
      await page.waitForTimeout(500);
      await expect(nav).toHaveAttribute("data-state", "rail");
      await page.locator("#rail-typing").blur();

      await page.keyboard.press("Control+Backslash");
      await expect(nav).toHaveAttribute("data-state", "full");
      await expect.poll(() => widthOf(page, '[data-slot="sidebar"]')).toBe(FULL_PX);
    });

    test("the move: labels fade out before the width shrinks and in after it grows", async ({
      page,
    }) => {
      await page.goto(home);
      await hydrated(page);
      // The move is what is measured, not the page's start: the parts that load after the page took
      // its frames on a slow machine (22 Dec 2026, CPU ×4: 2 to 11 of them left; once they are in, 10
      // to 12).
      await page.waitForLoadState("networkidle");
      const nav = sidebar(page);
      // Every frame of one move: the width, the labels' opacity, any label taller than a line.
      const record = (direction: "rail" | "full") =>
        page.evaluate(async (target) => {
          const aside = document.querySelector<HTMLElement>('[data-slot="sidebar"]')!;
          const labels = [...aside.querySelectorAll<HTMLElement>("[data-nav] > span.truncate")];
          const frames: { width: number; opacity: number; wrapped: boolean }[] = [];
          aside.querySelector<HTMLElement>('[data-slot="sidebar-toggle"]')!.click();
          const start = performance.now();
          await new Promise<void>((resolve) => {
            const step = () => {
              frames.push({
                width: aside.getBoundingClientRect().width,
                // Only drawn labels: in the rail they are screen-reader text (sr-only).
                opacity: Math.max(
                  0,
                  ...labels
                    .filter((label) => getComputedStyle(label).position !== "absolute")
                    .map((label) => Number(getComputedStyle(label).opacity)),
                ),
                wrapped: labels.some(
                  (label) =>
                    getComputedStyle(label).position !== "absolute" &&
                    label.getBoundingClientRect().height > 24,
                ),
              });
              if (performance.now() - start < 700) requestAnimationFrame(step);
              else resolve();
            };
            requestAnimationFrame(step);
          });
          return { frames, state: aside.dataset["state"], target };
        }, direction);

      const collapse = await record("rail");
      expect(collapse.state).toBe("rail");
      const widths = collapse.frames.map((frame) => frame.width);
      // Never back.
      widths.forEach((width, index) => {
        if (index > 0) expect(width).toBeLessThanOrEqual((widths[index - 1] ?? width) + 0.5);
      });
      for (const frame of collapse.frames) {
        expect(frame.wrapped).toBe(false);
        if (frame.width < FULL_PX - 0.5) expect(frame.opacity).toBeLessThan(0.05);
      }
      await expect(nav).not.toHaveAttribute("data-quiet");

      const expand = await record("full");
      expect(expand.state).toBe("full");
      for (const frame of expand.frames) {
        expect(frame.wrapped).toBe(false);
        if (frame.width < FULL_PX - 0.5) expect(frame.opacity).toBeLessThan(0.05);
      }
      // And the labels are back once it has grown.
      expect(expand.frames.at(-1)?.opacity).toBe(1);

      // The width travels, it never jumps: the same move held at twelve steps of its own clock, each
      // step nearer its end than the one before. (A count of drawn frames measured the machine: five
      // here with no graphics chip, fewer in the laptop's look.)
      for (const [target, end] of [
        ["rail", RAIL_PX],
        ["full", FULL_PX],
      ] as const) {
        await expect(nav).not.toHaveAttribute("data-quiet");
        const steps = await page.evaluate(async () => {
          const aside = document.querySelector<HTMLElement>('[data-slot="sidebar"]')!;
          const widthMove = () =>
            aside
              .getAnimations()
              .find(
                (move) =>
                  move instanceof CSSTransition && move.transitionProperty === "--app-sidebar-w",
              );
          aside.querySelector<HTMLElement>('[data-slot="sidebar-toggle"]')!.click();
          const pressed = performance.now();
          while (!widthMove() && performance.now() - pressed < 2000)
            await new Promise(requestAnimationFrame);
          const move = widthMove();
          if (!move) return [];
          move.pause();
          const length = Number(move.effect?.getComputedTiming().duration);
          const at = Array.from({ length: 12 }, (_, step) => {
            move.currentTime = (length * step) / 12;
            return aside.getBoundingClientRect().width;
          });
          move.play();
          return at;
        });
        expect(steps, `${target}: the width moves`).toHaveLength(12);
        steps.forEach((width, index) => {
          if (index === 0) return;
          const before = steps[index - 1] ?? width;
          expect(Math.abs(width - end), `${target}, step ${index}`).toBeLessThan(
            Math.abs(before - end),
          );
        });
        await expect(nav).toHaveAttribute("data-state", target);
        await expect.poll(() => widthOf(page, '[data-slot="sidebar"]')).toBe(end);
      }
    });

    test("a window made narrower than Soft's: the menu and the page stand at once", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1024, height: 800 });
      await page.goto(home);
      await hydrated(page);
      await page.evaluate(() => {
        const places: string[] = [];
        Object.assign(window, { places });
        const read = () => {
          const menu = document.querySelector('[data-slot="sidebar"]')!.getBoundingClientRect();
          if (window.innerWidth === 768) places.push(menu.right.toFixed(1));
          requestAnimationFrame(read);
        };
        requestAnimationFrame(read);
      });
      await page.setViewportSize({ width: 768, height: 800 });
      const places = () => page.evaluate(() => (window as unknown as { places: string[] }).places);
      await expect.poll(async () => (await places()).length).toBeGreaterThan(20);
      expect([...new Set(await places())], "no glide where the look changes").toHaveLength(1);
    });

    test("with reduced motion the switch is instant", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(home);
      await hydrated(page);
      // Its behaviour loads on first use (a pointer in the sidebar): wait for it, then measure.
      await sidebar(page).hover();
      await expect(tip(page)).toBeAttached();
      const width = await page.evaluate(async () => {
        const aside = document.querySelector<HTMLElement>('[data-slot="sidebar"]')!;
        aside.querySelector<HTMLElement>('[data-slot="sidebar-toggle"]')!.click();
        await new Promise((resolve) => requestAnimationFrame(resolve));
        return aside.getBoundingClientRect().width;
      });
      expect(Math.round(width)).toBe(RAIL_PX);
      await toggle(page).click();
      await expect(sidebar(page)).toHaveAttribute("data-state", "full");
    });

    test("intact while the window is resized, in both widths; a phone width hands over to the bar", async ({
      page,
      baseURL,
    }) => {
      test.setTimeout(90_000);
      const nav = sidebar(page);
      const help = nav.locator('[data-slot="sidebar-help"]');
      const shape = () =>
        page.evaluate(() => {
          const aside = document.querySelector<HTMLElement>('[data-slot="sidebar"]')!;
          const box = (el: Element | null) => {
            const r = el?.getBoundingClientRect();
            return r
              ? [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]
              : null;
          };
          const labels = [...aside.querySelectorAll<HTMLElement>("[data-nav] > span.truncate")];
          return {
            width: Math.round(aside.getBoundingClientRect().width),
            toggle: box(aside.querySelector('[data-slot="sidebar-toggle"]')),
            first: box(aside.querySelector("[data-nav]")),
            help: box(aside.querySelector('[data-slot="sidebar-help"]')),
            overflow: aside.scrollWidth > aside.clientWidth,
            cut: labels.some(
              (label) =>
                getComputedStyle(label).position !== "absolute" &&
                (label.scrollWidth > label.clientWidth ||
                  label.getBoundingClientRect().height > 24),
            ),
          };
        });
      for (const state of ["full", "rail"] as const) {
        if (state === "rail") await setRail(page, baseURL);
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.goto(home);
        await hydrated(page);
        await expect(nav).toHaveAttribute("data-state", state);
        const first = await shape();
        expect(first.width).toBe(state === "rail" ? RAIL_PX : FULL_PX);
        for (const width of [1024, 800, 1440]) {
          await page.setViewportSize({ width, height: 900 });
          expect(await shape(), `${state} at ${width}px: the same sidebar`).toEqual(first);
        }
        // Below the laptop line the bottom bar takes over, whole; back up, the saved width returns.
        await page.setViewportSize({ width: 767, height: 900 });
        await expect(nav).toBeHidden();
        await expect(page.locator('[data-slot="bottom-nav"]')).toBeVisible();
        await page.setViewportSize({ width: 1440, height: 900 });
        await expect(nav).toBeVisible();
        await expect(page.locator('[data-slot="bottom-nav"]')).toBeHidden();
        expect(await shape()).toEqual(first);
        // A short window: Help stays pinned at the bottom, the list scrolls inside the sidebar.
        for (const height of [650, 480]) {
          await page.setViewportSize({ width: 1280, height });
          const short = await shape();
          expect(short.width).toBe(first.width);
          expect(short.overflow).toBe(false);
          await expect(help).toBeInViewport({ ratio: 1 });
          expect((short.help?.[1] ?? 0) + (short.help?.[3] ?? 0)).toBeLessThanOrEqual(height - 12);
          expect(short.first?.[1] ?? 0).toBeGreaterThanOrEqual(56);
          const list = nav.locator('nav[aria-label="Main"]');
          const scrolls = await list.evaluate((el) => el.scrollHeight > el.clientHeight);
          if (scrolls) {
            await list.evaluate((el) => (el.scrollTop = el.scrollHeight));
            await expect(nav.locator("[data-nav]").last()).toBeInViewport();
          }
          // Nothing from the list spills over Help.
          const listBottom = await list.evaluate((el) => el.getBoundingClientRect().bottom);
          expect(listBottom).toBeLessThanOrEqual((short.help?.[1] ?? 0) - 12 + 1);
        }
        expect((await shape()).cut, "no label cut or wrapped").toBe(false);
      }
    });

    test("larger and smaller text keep the sidebar whole and its icons on one line", async ({
      page,
    }) => {
      await page.goto(home);
      await hydrated(page);
      const nav = sidebar(page);
      for (const percent of [90, 125]) {
        await page.evaluate((p) => {
          document.documentElement.style.fontSize = `${p}%`;
        }, percent);
        const scale = percent / 100;
        await expect
          .poll(() => widthOf(page, '[data-slot="sidebar"]'))
          .toBe(Math.round(FULL_PX * scale));
        const cut = await nav
          .locator("[data-nav] > span.truncate")
          .evaluateAll((labels) => labels.some((label) => label.scrollWidth > label.clientWidth));
        expect(cut, `${percent}%: every label whole`).toBe(false);
        await expect(nav.locator('[data-slot="sidebar-help"]')).toBeInViewport();
      }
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

  test("a count stays visible, as a disc at the icon's corner, inside the rail", async ({
    page,
    baseURL,
  }) => {
    await setRail(page, baseURL);
    await page.goto("/my-day");
    const link = sidebar(page).locator('[data-nav="tasks"]');
    const badge = link.locator('[data-slot="nav-badge"]');
    await expect(badge).toBeVisible();
    await expect(badge).toHaveCSS("position", "absolute");
    const linkBox = await link.boundingBox();
    const badgeBox = await badge.boundingBox();
    const right = (badgeBox?.x ?? 0) + (badgeBox?.width ?? 0);
    if (await inSoft(page)) {
      // The laptop's look (owner, 24 Dec 2026): beside the icon, never over it, and inside the menu.
      const icon = await link.locator("svg").boundingBox();
      expect(badgeBox?.x ?? 0).toBeGreaterThanOrEqual((icon?.x ?? 0) + (icon?.width ?? 0) - 1);
      const menu = await sidebar(page).boundingBox();
      expect(right).toBeLessThanOrEqual((menu?.x ?? 0) + (menu?.width ?? 0) - 1);
    } else {
      // Inside the rail, over the icon's top-right corner.
      expect(right).toBeLessThanOrEqual((linkBox?.x ?? 0) + (linkBox?.width ?? 0) + 1);
    }
    expect(badgeBox?.y ?? 0).toBeLessThanOrEqual((linkBox?.y ?? 0) + 4);
    await expect(link).toHaveAccessibleName(/^Tasks \d+ waiting$/);
  });
});

test.describe("the first click answers at once, however slow the network (walk, 20 Dec 2026)", () => {
  test.skip(({ isMobile }) => Boolean(isMobile), "the sidebar is the laptop's");
  // The service worker would answer the chunks itself, out of `page.route`'s sight.
  test.use({ storageState: storageStateFor("owner"), serviceWorkers: "block" });

  test("with every later download held 3 s, the toggle and the shortcut still move the sidebar", async ({
    page,
  }) => {
    await page.goto("/today");
    await hydrated(page);
    // The preview's cold Worker took 5 s for the lazy chunk; the first click must not wait for it.
    await page.route("**/_next/static/chunks/*.js*", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 3_000));
      await route.continue();
    });
    const nav = sidebar(page);
    await toggle(page).click();
    await expect(nav).toHaveAttribute("data-state", "rail", { timeout: 1_000 });
    await page.keyboard.press("Control+Backslash");
    await expect(nav).toHaveAttribute("data-state", "full", { timeout: 1_000 });
  });
});

test.describe("the page's actions scroll under the top bar (v6.0 walk)", () => {
  test.skip(({ isMobile }) => Boolean(isMobile), "a laptop's header");
  test.use({ storageState: storageStateFor("staff") });

  for (const state of ["full", "rail"] as const) {
    test(`Attendance's Request leave never covers the bell or the photo (${state})`, async ({
      page,
      baseURL,
    }) => {
      if (state === "rail") await setRail(page, baseURL);
      await page.setViewportSize({ width: 1280, height: 600 });
      await page.goto("/leave");
      await hydrated(page);
      // Enough page to scroll the header under the top bar.
      await page.evaluate(() => {
        const spacer = document.createElement("div");
        spacer.style.height = "2000px";
        document.querySelector("main")?.append(spacer);
      });
      await page.mouse.move(700, 400);
      await page.mouse.wheel(0, 60);
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(40);
      for (const slot of ["top-bar-bell", "top-bar-me"]) {
        const hit = await page.locator(`[data-slot="${slot}"]`).evaluate((target) => {
          const box = target.getBoundingClientRect();
          const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
          return top !== null && target.contains(top);
        });
        expect(hit, `${slot} stays on top`).toBe(true);
      }
    });
  }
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
    // Its left edge and width (its height is the page's data, which other specs change).
    const mainAfter = await page.locator("main").boundingBox();
    expect({ x: mainAfter?.x, width: mainAfter?.width }).toEqual({
      x: mainBefore?.x,
      width: mainBefore?.width,
    });
  });
});

test.describe("the room beside the menu's lines", () => {
  test.use({ storageState: storageStateFor("owner") });
  test.skip(({ isMobile }) => Boolean(isMobile), "a laptop's menu");

  test("as much on their left, to the window's edge, as on their right, to the line", async ({
    page,
  }) => {
    await page.goto("/today");
    await hydrated(page);
    const rooms = () =>
      sidebar(page).evaluate((side) => {
        const end = side.getBoundingClientRect().right;
        return [...side.querySelectorAll('[data-nav], [data-slot="sidebar-help"]')].map((line) => {
          const box = line.getBoundingClientRect();
          return Math.round(box.left) - Math.round(end - box.right);
        });
      });
    for (const state of ["full", "rail"] as const) {
      await expect(sidebar(page)).toHaveAttribute("data-state", state);
      await expect
        .poll(async () => [...new Set(await rooms())], { message: `the ${state} menu` })
        .toEqual([0]);
      if (state === "full") await toggle(page).click();
    }
  });
});
