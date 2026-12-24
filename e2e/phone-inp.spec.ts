import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";

import { hydrated, storageStateFor } from "./helpers";
import { ranBetween, watchLateFrames } from "./late-frames";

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
 * Every test makes the same tap `ROUNDS` times, always, each on a freshly opened page, and the middle one is
 * judged: the CPU is slowed relative to this machine, whose own stutters put 3 to 10 of 100 single taps
 * over the limit with the usual one at 140 to 150 ms (24 Dec 2026). Every round is in the report.
 */
const MAX_INP_MS = 200;
const ROUNDS = 3;

type Role = "owner" | "admin" | "staff";
const TABS: Record<Role, string[]> = {
  owner: ["/today", "/approvals", "/tasks", "/clients", "/people"],
  admin: ["/today", "/approvals", "/tasks", "/clients", "/leave"],
  staff: ["/my-day", "/tasks", "/calendar", "/leave", "/me"],
};
const CPU_SLOWDOWN = 4;

/** One event of a tap: when it came, when its handlers ran, and how long until the next paint. */
type TapEvent = { id: number; ms: number; at: number; from: number; to: number };
type Collected = { __long: number[]; __events: TapEvent[] };

/** Starts collecting long tasks and interactions in the page (before any script runs). */
async function observe(page: Page): Promise<void> {
  await watchLateFrames(page);
  await page.addInitScript(() => {
    const w = window as unknown as Collected;
    w.__long = [];
    w.__events = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) w.__long.push(entry.duration);
    }).observe({ type: "longtask", buffered: true });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as PerformanceEventTiming[]) {
        if (!entry.interactionId) continue;
        w.__events.push({
          id: entry.interactionId,
          ms: entry.duration,
          at: entry.startTime,
          from: entry.processingStart,
          to: entry.processingEnd,
        });
      }
    }).observe({ type: "event", durationThreshold: 16, buffered: true } as PerformanceObserverInit);
  });
}

/** Forgets the interactions so far, so the next reading is the next tap's alone. */
async function forget(page: Page): Promise<void> {
  await page.evaluate(() => {
    (window as unknown as Collected).__events = [];
  });
}

async function read(page: Page) {
  return page.evaluate(() => {
    const w = window as unknown as Collected;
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
 * Where the last tap's slowest event spent its time, so a red says why by itself: before its
 * handlers ran (something else held the page), in them, and until the paint; then what ran.
 */
async function whyThisLong(page: Page): Promise<string> {
  const slowest = await page.evaluate(
    () => [...(window as unknown as Collected).__events].sort((a, b) => b.ms - a.ms)[0]!,
  );
  const { at, from, to, ms } = slowest;
  const spent = [from - at, to - from, at + ms - to].map(Math.round);
  return (
    `waited ${spent[0]} ms, handled ${spent[1]} ms, painted ${spent[2]} ms; ` +
    `ran: ${await ranBetween(page, at, at + ms)}`
  );
}

/**
 * The tap's INP once its Event Timing entry is in (X6 review): entries arrive after the next
 * paint, so a reading taken before then said 0 and passed without measuring anything. Waits for
 * at least one interaction since `forget`, and fails if none arrives.
 */
async function tapInp(page: Page, name: string): Promise<{ inp: number; why: string }> {
  await expect
    .poll(async () => (await read(page)).interactions, {
      message: `${name}: no Event Timing entry arrived for the tap`,
    })
    .toBeGreaterThan(0);
  return { inp: (await read(page)).inp, why: await whyThisLong(page) };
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
        const rounds: { name: string; inp: number; why: string }[][] = [];
        for (let round = 1; round <= ROUNDS; round += 1) {
          await page.goto(path);
          await hydrated(page);
          await expect(page.locator('[data-slot="loading-state"]')).toHaveCount(0);
          const load = await read(page);
          const bar = page.locator(`[data-slot="bottom-nav"] a[href="${next}"]`);
          const taps: { name: string; inp: number; why: string }[] = [];
          if ((await bar.count()) > 0) {
            await forget(page);
            await bar.first().tap();
            await page.waitForURL((url) => url.pathname === next, { timeout: 30_000 });
            await hydrated(page);
            taps.push({ name: "the tab", ...(await tapInp(page, "the tab")) });
          } else {
            await forget(page);
            await page.locator('[data-slot="bottom-nav"] button').first().tap();
            const row = page.locator(`[data-slot="more-sheet"] a[href="${next}"]`);
            await expect(row).toBeVisible();
            taps.push({ name: "More", ...(await tapInp(page, "More")) });
            await forget(page);
            await row.tap();
            await page.waitForURL((url) => url.pathname === next, { timeout: 30_000 });
            await hydrated(page);
            taps.push({ name: "the row", ...(await tapInp(page, "the row")) });
          }
          info.annotations.push({
            type: "phone-inp",
            description: `${path}: long tasks ${load.longTasks} (longest ${load.longestTask} ms, blocking ${load.blocking} ms); tap → ${next}: ${taps.map((tap) => `${tap.name} ${tap.inp} ms`).join(", ")} (CPU ×${CPU_SLOWDOWN})`,
          });
          for (const tap of taps) {
            info.annotations.push({
              type: "phone-inp why",
              description: `${tap.name}: ${tap.why}`,
            });
          }
          rounds.push(taps);
        }
        for (const [index, { name }] of rounds[0]!.entries()) {
          const same = rounds.map((taps) => taps[index]!);
          const told = same.map((tap) => tap.inp).join(", ");
          const middle = [...same].sort((a, b) => a.inp - b.inp)[Math.floor(ROUNDS / 2)]!;
          expect(
            middle.inp,
            `${path} → ${next}: ${name}'s INP, the middle of ${told} ms (${middle.why})`,
          ).toBeLessThanOrEqual(MAX_INP_MS);
        }
      });
    }
  });
}

/**
 * A row of More, without a stopwatch (fix-taps-text, 22 Dec 2026): the tap shows before the sheet
 * closes, and the sheet never waits for the next page.
 */
test.describe("a row of More answers the tap first", () => {
  test.skip(({ isMobile }) => !isMobile, "More is the phone's");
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
});
