import type { Page } from "@playwright/test";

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
    };
  }, asked);

/** The screen's link in the app's own navigation: the phone's bar or the laptop's sidebar. */
const tab = (page: Page, href: string) =>
  page.locator(`nav a[href="${href}"]`).filter({ visible: true }).first();

test("a move names where from and its own request, which the browser timed; a back says so", async ({
  page,
}) => {
  const moves = await arrivals(page);
  await page.goto("/today");
  await hydrated(page);

  await tab(page, "/tasks").click();
  await expect(page).toHaveURL(/\/tasks$/);
  await expect(pageHeader(page)).toContainText("Tasks");
  await expect.poll(async () => (await moves()).length).toBe(1);
  const [tapped] = await moves();
  expect(tapped).toMatchObject({ from: "/today", to: "/tasks", history: false });
  expect(new URL(tapped!.asked).pathname).toBe("/tasks");
  // The two times rest on this record, and "cold" or "warm" on the header the proxy puts on it.
  await expect
    .poll(() => recordOf(page, tapped!.asked))
    .toMatchObject({ inOrder: true, says: expect.arrayContaining(["isolate"]) });

  await page.goBack();
  await expect(page).toHaveURL(/\/today$/);
  await expect.poll(async () => (await moves()).length).toBe(2);
  expect((await moves())[1]).toMatchObject({ from: "/tasks", to: "/today", history: true });
});
