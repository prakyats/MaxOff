import type { Page, Request } from "@playwright/test";

import { isAnswerTo, timedScreen } from "../src/core/observability/screen-speed";
import { systemClock } from "../src/core/time";
import { NAV_ARRIVED_EVENT, type NavArrival } from "../src/core/ui/navigation/attributes";
import { expect, test } from "./fixtures";
import { hydrated, pageHeader, storageStateFor } from "./helpers";

/**
 * Phone speed (ARCHITECTURE §18.4, `core/observability/screen-speed.ts`): what the app says about
 * a move, which the measure turns into two times. Sentry is off in CI (no DSN), so what is sent is
 * the unit tests' (through the real SDK); here is the half they cannot see: a real tap, a real
 * server answer, a real back.
 */
test.use({ storageState: storageStateFor("owner") });

type Seen = NavArrival & { to: string };

/** Every move the page reports, as the measure hears it. */
async function arrivals(page: Page): Promise<() => Promise<Seen[]>> {
  await page.addInitScript((name) => {
    const seen: Seen[] = [];
    Object.assign(window, { __arrivals: seen });
    window.addEventListener(name, (event) => {
      seen.push({ ...(event as CustomEvent<NavArrival>).detail, to: location.pathname });
    });
  }, NAV_ARRIVED_EVENT);
  return () => page.evaluate(() => (window as unknown as { __arrivals: Seen[] }).__arrivals);
}

/** The browser's own record of a request, by the address the move names, once it is complete. */
const recordOf = (page: Page, asked: string) =>
  page.evaluate((name) => {
    const [record] = performance.getEntriesByName(name) as PerformanceResourceTiming[];
    if (!record) return null;
    const { startTime, responseStart, responseEnd, serverTiming } = record;
    const says = serverTiming.map((timing) => timing.name);
    return {
      inOrder: 0 < startTime && startTime < responseStart && responseStart <= responseEnd,
      says,
      /** On the clock the move's own times are on. */
      onTheClock: {
        startTime: performance.timeOrigin + startTime,
        responseStart: performance.timeOrigin + responseStart,
        responseEnd: performance.timeOrigin + responseEnd,
      },
    };
  }, asked);

/** The router asking for a screen itself, not getting its outline ready ahead of a tap. */
const asksFor = (path: string) => (request: Request) =>
  request.headers()["rsc"] === "1" &&
  !request.headers()["next-router-prefetch"] &&
  new URL(request.url()).pathname === path;

/** Holds a screen's own request until it is let go, as on a connection that has stalled. */
async function stall(page: Page, path: string): Promise<() => void> {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(`**${path}?*`, async (route) => {
    if (asksFor(path)(route.request())) await held;
    await route.continue();
  });
  return release;
}

/** The screen's link in the app's own navigation: the phone's bar or the laptop's sidebar. */
const tab = (page: Page, href: string) =>
  page.locator(`nav a[href="${href}"]`).filter({ visible: true }).first();

test("a tap names its own request, which the browser timed; a back says it is one", async ({
  page,
}) => {
  const moves = await arrivals(page);
  await page.goto("/today");
  await hydrated(page);

  const before = systemClock().getTime();
  await tab(page, "/tasks").click();
  await expect(page).toHaveURL(/\/tasks$/);
  await expect(pageHeader(page)).toContainText("Tasks");
  await expect.poll(async () => (await moves()).length).toBe(1);
  const [tapped] = await moves();
  expect(tapped).toMatchObject({ from: "/today", to: "/tasks", history: false });
  expect(new URL(tapped!.asked).pathname).toBe("/tasks");
  // In order, on this machine's one clock: the test's own reading, the tap, its request.
  expect(tapped!.tappedAt, "this tap's time").toBeGreaterThanOrEqual(before);
  expect(tapped!.askedAt, "asked for after the tap").toBeGreaterThanOrEqual(tapped!.tappedAt);
  expect(tapped!.askedAt, "and by it").toBeLessThan(tapped!.tappedAt + 1_000);
  // The two times rest on this record, and "cold" or "warm" on the header the proxy puts on it.
  await expect
    .poll(() => recordOf(page, tapped!.asked))
    .toMatchObject({ inOrder: true, says: expect.arrayContaining(["isolate"]) });
  // It is found among others at its address by when it began, which is when the move says.
  const record = await recordOf(page, tapped!.asked);
  expect(isAnswerTo(record!.onTheClock, tapped!.askedAt), "its own record").toBe(true);

  await page.goBack();
  await expect(page).toHaveURL(/\/today$/);
  await expect.poll(async () => (await moves()).length).toBe(2);
  expect((await moves())[1]).toMatchObject({ from: "/tasks", to: "/today", history: true });
});

test("a screen opened again is timed by its own request; from the phone's memory it asks for nothing", async ({
  page,
}) => {
  const moves = await arrivals(page);
  // The records as the measure hears them (the faked clock's `performance` lists none).
  await page.addInitScript(() => {
    const names: string[] = [];
    Object.assign(window, { __records: names });
    new PerformanceObserver((list) =>
      names.push(...list.getEntries().map((entry) => entry.name)),
    ).observe({ type: "resource", buffered: true });
  });
  const records = (address: string) =>
    page.evaluate(
      (name) =>
        (window as unknown as { __records: string[] }).__records.filter((own) => own === name)
          .length,
      address,
    );
  await page.clock.install();
  await page.goto("/today");
  await hydrated(page);
  const visit = async (href: string) => {
    const before = (await moves()).length;
    await tab(page, href).click();
    await expect.poll(async () => (await moves()).length).toBe(before + 1);
    return (await moves())[before]!;
  };
  const first = await visit("/tasks");
  await visit("/today");
  // Within the router's 30 seconds: its own copy, and the request it names is the visit's before.
  const soon = await visit("/tasks");
  expect(soon.askedAt, "nothing asked for since the tap").toBeLessThan(soon.tappedAt);
  await visit("/today");
  await page.clock.fastForward(31_000);
  const later = await visit("/tasks");
  expect(later.askedAt, "asked for again").toBeGreaterThanOrEqual(later.tappedAt);
  // Often at the same address (Next names it by where it is asked from), so the measure tells the
  // records apart by when they began: each request has one of its own.
  const asked = [first, later].filter((move) => move.asked === later.asked).length;
  await expect.poll(() => records(later.asked)).toBeGreaterThanOrEqual(asked);
});

test("tapped again while it is on its way, a screen is timed from the first tap", async ({
  page,
}) => {
  const moves = await arrivals(page);
  await page.goto("/today");
  await hydrated(page);
  const release = await stall(page, "/tasks");
  const link = tab(page, "/tasks");
  const before = systemClock().getTime();
  await link.click();
  const between = systemClock().getTime();
  await page.waitForTimeout(400);
  await link.click({ noWaitAfter: true });
  release();
  await expect.poll(async () => (await moves()).length).toBeGreaterThan(0);
  const [tapped] = await moves();
  expect(tapped!.tappedAt).toBeGreaterThanOrEqual(before);
  expect(tapped!.tappedAt, "the first tap").toBeLessThanOrEqual(between);
});

test("opened from its icon, the app is timed as the screen it opens on", async ({ page }) => {
  await page.goto("/?source=pwa");
  await expect(page).toHaveURL(/\/today/);
  const load = await page.evaluate(() => {
    const [entry] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
    const { name, responseStart, domInteractive } = entry!;
    return {
      path: new URL(name).pathname,
      inOrder: 0 < responseStart && responseStart < domInteractive,
    };
  });
  // The front address sends everyone on: the browser's record is of the page they came to.
  expect(timedScreen(load.path)).toBe("/today");
  expect(load.inOrder).toBe(true);
});

test.describe("on a screen whose outline the bar waits on", () => {
  test.use({ storageState: storageStateFor("staff") });

  test("a tap on the outline is not a new move: it was left from, and when, the first says", async ({
    page,
  }) => {
    const moves = await arrivals(page);
    const release = await stall(page, "/me");
    await page.goto("/my-day");
    await hydrated(page);
    // The bar's screens get their outlines ready first: a tap before that waits for the server.
    await page.waitForLoadState("networkidle");

    await tab(page, "/me").click({ noWaitAfter: true });
    const between = systemClock().getTime();
    const skeleton = page.locator('main [data-slot="loading-state"]');
    await expect(skeleton).toBeVisible();
    await expect(page).toHaveURL(/\/me$/);
    await page.waitForTimeout(400);
    // Anywhere on it, and the same tab again: impatience, not a move.
    await skeleton.click({ position: { x: 4, y: 4 }, noWaitAfter: true });
    await tab(page, "/me").click({ noWaitAfter: true });
    release();
    await expect.poll(async () => (await moves()).length).toBe(1);
    const [tapped] = await moves();
    expect(tapped).toMatchObject({ from: "/my-day", to: "/me", history: false });
    expect(tapped!.tappedAt, "the first tap").toBeLessThanOrEqual(between);
  });
});
