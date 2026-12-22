import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";

import { hydrated, storageStateFor } from "./helpers";

/**
 * INP and long tasks on a phone profile (v2.0 X3 (c), the advisor on #89): each role's tabs at
 * 375 px with the CPU slowed 4× (a mid-range phone), measured in the page by the browser's own
 * Event Timing and Long Tasks entries: the long tasks while a tab loads, then the slowest
 * interaction of a tap into the next tab (its INP: input delay, handling and the next paint): on
 * the bottom bar, or for a route behind More, the tap that opens the sheet and the tap on its row,
 * each measured alone.
 *
 * **The gate is on (v2.0 X6, the advisor's batch 5):** each tap's INP is at most 200 ms (the web's
 * "good"), one test per tab and role; the load's long tasks are reported in the annotations.
 */
const MAX_INP_MS = 200;

type Role = "owner" | "admin" | "staff";
const TABS: Record<Role, string[]> = {
  owner: ["/today", "/approvals", "/tasks", "/clients", "/people"],
  admin: ["/today", "/approvals", "/tasks", "/clients", "/leave"],
  staff: ["/my-day", "/tasks", "/calendar", "/leave", "/me"],
};
const CPU_SLOWDOWN = 4;

/** Starts collecting long tasks and interactions in the page (before any script runs). */
async function observe(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __long: number[]; __events: { id: number; ms: number }[] };
    w.__long = [];
    w.__events = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) w.__long.push(entry.duration);
    }).observe({ type: "longtask", buffered: true });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as PerformanceEventTiming[]) {
        if (entry.interactionId) w.__events.push({ id: entry.interactionId, ms: entry.duration });
      }
    }).observe({ type: "event", durationThreshold: 16, buffered: true } as PerformanceObserverInit);
  });
}

/** Forgets the interactions so far, so the next reading is the next tap's alone. */
async function forget(page: Page): Promise<void> {
  await page.evaluate(() => {
    (window as unknown as { __events: unknown[] }).__events = [];
  });
}

async function read(page: Page) {
  return page.evaluate(() => {
    const w = window as unknown as { __long: number[]; __events: { id: number; ms: number }[] };
    const byInteraction = new Map<number, number>();
    for (const event of w.__events) {
      byInteraction.set(event.id, Math.max(byInteraction.get(event.id) ?? 0, event.ms));
    }
    return {
      longTasks: w.__long.length,
      longestTask: Math.round(Math.max(0, ...w.__long)),
      blocking: Math.round(w.__long.reduce((sum, ms) => sum + Math.max(0, ms - 50), 0)),
      inp: Math.round(Math.max(0, ...byInteraction.values())),
      interactions: byInteraction.size,
    };
  });
}

/**
 * The tap's INP once its Event Timing entry is in (X6 review): entries arrive after the next
 * paint, so a reading taken before then said 0 and passed without measuring anything. Waits for
 * at least one interaction since `forget`, and fails if none arrives.
 */
async function tapInp(page: Page, name: string): Promise<number> {
  await expect
    .poll(async () => (await read(page)).interactions, {
      message: `${name}: no Event Timing entry arrived for the tap`,
    })
    .toBeGreaterThan(0);
  return (await read(page)).inp;
}

for (const role of ["owner", "admin", "staff"] as const) {
  test.describe(`a phone's INP and long tasks, as ${role}`, () => {
    test.use({ storageState: storageStateFor(role) });
    const tabs = TABS[role];

    for (const [index, path] of tabs.entries()) {
      // A tap into the next tab (the first tab's after the last): on the bottom bar, or through More.
      const next = tabs[(index + 1) % tabs.length]!;
      test(`${path}, then a tap into ${next}: INP at most ${MAX_INP_MS} ms (${role})`, async ({
        page,
      }, info) => {
        test.skip(info.project.name !== "mobile", "a phone profile, 375 px");
        await observe(page);
        const cdp = await page.context().newCDPSession(page);
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU_SLOWDOWN });
        await page.goto(path);
        await hydrated(page);
        await expect(page.locator('[data-slot="loading-state"]')).toHaveCount(0);
        const load = await read(page);
        const bar = page.locator(`[data-slot="bottom-nav"] a[href="${next}"]`);
        const taps: { name: string; inp: number }[] = [];
        if ((await bar.count()) > 0) {
          await forget(page);
          await bar.first().tap();
          await page.waitForURL((url) => url.pathname === next, { timeout: 30_000 });
          await hydrated(page);
          taps.push({ name: "the tab", inp: await tapInp(page, "the tab") });
        } else {
          await forget(page);
          await page.locator('[data-slot="bottom-nav"] button').first().tap();
          const row = page.locator(`[data-slot="more-sheet"] a[href="${next}"]`);
          await expect(row).toBeVisible();
          taps.push({ name: "More", inp: await tapInp(page, "More") });
          await forget(page);
          await row.tap();
          await page.waitForURL((url) => url.pathname === next, { timeout: 30_000 });
          await hydrated(page);
          taps.push({ name: "the row", inp: await tapInp(page, "the row") });
        }
        info.annotations.push({
          type: "phone-inp",
          description: `${path}: long tasks ${load.longTasks} (longest ${load.longestTask} ms, blocking ${load.blocking} ms); tap → ${next}: ${taps.map((tap) => `${tap.name} ${tap.inp} ms`).join(", ")} (CPU ×${CPU_SLOWDOWN})`,
        });
        for (const tap of taps) {
          expect(tap.inp, `${path} → ${next}: ${tap.name}'s INP`).toBeLessThanOrEqual(MAX_INP_MS);
        }
      });
    }
  });
}

/**
 * What keeps those taps short, each on its own and without a stopwatch (fix-taps-text, 22 Dec 2026).
 */
test.describe("nothing heavy lands on a tap", () => {
  test.skip(({ isMobile }) => !isMobile, "the bottom bar and More are the phone's");
  test.use({ storageState: storageStateFor("owner") });
  // `page.route` must see the app's own requests, and every script it asks for.
  test.use({ serviceWorkers: "block" });

  /** More, open on Today, and its Clients row. */
  async function openMore(page: Page) {
    await page.goto("/today");
    await hydrated(page);
    await page.locator('[data-slot="bottom-nav"] button').first().tap();
    const sheet = page.locator('[data-slot="more-sheet"]');
    await expect(sheet).toHaveAttribute("data-state", "open");
    return { sheet, row: sheet.locator('a[href="/clients"]') };
  }

  test("a row of More: the tap paints first, then the sheet closes", async ({ page }) => {
    const { sheet, row } = await openMore(page);
    // The state of the sheet in the frame that paints the tap: asked for before the app's own click
    // handler runs, so it is read before anything that handler puts off to a later frame.
    await page.evaluate(() => {
      const w = window as unknown as { __painted?: string | null | undefined };
      window.addEventListener(
        "click",
        () =>
          requestAnimationFrame(() => {
            w.__painted ??= document
              .querySelector('[data-slot="more-sheet"]')
              ?.getAttribute("data-state");
          }),
        true,
      );
    });
    await row.tap();
    await page.waitForFunction(() => "__painted" in window);
    expect(
      await page.evaluate(() => (window as unknown as { __painted?: string | null }).__painted),
      "the sheet's exit is not in the tap's own frame",
    ).toBe("open");
    await expect(sheet).toHaveCount(0);
    await expect(page).toHaveURL(/\/clients$/);
  });

  test("a row of More on a slow connection: the sheet closes at once, the page follows", async ({
    page,
  }) => {
    let answer = () => {};
    const held = new Promise<void>((resolve) => {
      answer = resolve;
    });
    // Clients is not prefetched and its page does not answer: nothing can commit but the sheet.
    await page.route(/\/clients(\?|$)/, async (route) => {
      const headers = route.request().headers();
      if (headers["next-router-prefetch"] || headers["next-router-segment-prefetch"]) {
        await route.abort();
        return;
      }
      await held;
      await route.continue();
    });
    const { sheet, row } = await openMore(page);
    await row.tap();
    await expect(sheet).toHaveCount(0);
    await expect(page, "the page has not answered yet").toHaveURL(/\/today$/);
    answer();
    await expect(page).toHaveURL(/\/clients$/);
  });

  test("the live bell's code waits for its turn after the page, and still comes", async ({
    page,
  }) => {
    const chunk = realtimeChunk();
    // A page that is never idle: only a part's own deadline (`TURN_WAIT_MS`, 2 s) lets it load.
    // Both moments are the page's own (its clock, its mark), so a busy test run changes neither.
    await page.addInitScript(() => {
      window.requestIdleCallback = () => 0;
      new MutationObserver((_, observer) => {
        if (!document.documentElement.hasAttribute("data-chrome")) return;
        observer.disconnect();
        performance.mark("page-live");
      }).observe(document, { attributes: true, subtree: true, attributeFilter: ["data-chrome"] });
    });
    await page.goto("/today");
    const times = () =>
      page.evaluate((file) => {
        const starts = (entries: PerformanceEntryList) => entries.map((entry) => entry.startTime);
        return {
          live: starts(performance.getEntriesByName("page-live")),
          asked: starts(
            performance
              .getEntriesByType("resource")
              .filter((entry) => new URL(entry.name).pathname.endsWith(`/${file}`)),
          ),
        };
      }, chunk);
    await expect.poll(async () => (await times()).asked.length, { message: "never lost" }).toBe(1);
    const { live, asked } = await times();
    expect(live).toHaveLength(1);
    expect(asked[0]! - live[0]!, "well after the page's first second").toBeGreaterThan(1_000);
  });
});

/** The build's chunk that holds the Realtime client (named by the protocol's own word). */
function realtimeChunk(): string {
  const folder = join(process.cwd(), ".next", "static", "chunks");
  const found = readdirSync(folder).filter(
    (file) => file.endsWith(".js") && readFileSync(join(folder, file), "utf8").includes("phx_join"),
  );
  expect(found, "one chunk holds the Realtime client").toHaveLength(1);
  return found[0]!;
}
