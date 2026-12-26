import type { Page, Response } from "@playwright/test";

import { addISTDays, istInstant, todayIST } from "../src/core/time";

import { expect, test } from "./fixtures";

import {
  animationsSettled,
  hydrated,
  memberIdOf,
  removeTasksTitled,
  rpcAs,
  serviceDelete,
  storageStateFor,
  taskTypeId,
  USERS,
} from "./helpers";

/**
 * A part of the page whose code does not load (production, 20 Dec 2026: `/_next/static/chunks/*`
 * 404s from tabs opened before a deploy). The page still works, but what it loads by itself, after
 * the page (`AfterPage`, the live bell, pull-to-refresh) or on first use (the sidebar's tooltips),
 * asks for a chunk the new deployment no longer serves. Such a part never takes the page with it:
 * its loader tells the window, the app asks the server which build it runs, and another one turns
 * on "MaxOff was updated · Reload". Nothing reloads by itself (owner, 8 Dec).
 *
 * A dropped connection fails exactly the same way, so the other half matters as much: with no
 * deploy, nothing says MaxOff was updated. One dropped request for a part of the shared layout
 * (`PushSync`, the push band) used to replace the whole signed-in app with it (22 Dec 2026).
 *
 * The network plays both: the lazy chunks answer 404 as a new deployment does for the old build's
 * names, or are dropped, and `/api/deployment` names a newer build, or answers for real. The page's
 * own build id is the real one, never set by hand. The service worker is blocked so every chunk
 * request reaches the route. The spacing of the questions is unit-tested (`lost-parts.test.ts`).
 */
test.use({ storageState: storageStateFor("admin"), serviceWorkers: "block" });

/**
 * Parts Today loads by itself after the page, at the least. More than the two with a loader of their
 * own (the live bell, pull-to-refresh), so the count also proves that `AfterPage` reports its own.
 */
const LOST_ON_TODAY = 5;
const notice = (page: Page) => page.locator('[data-slot="app-updated"]');

/** The page is all there: the shell, and no screen saying something went wrong in its place. */
async function pageStays(page: Page): Promise<void> {
  await expect(page.locator('[data-slot="app-shell"]')).toBeVisible();
  await expect(page.locator('[data-slot="error-state"]')).toHaveCount(0);
  await expect(page).toHaveURL(/\/today$/);
}

/** Counts the lazy parts the page tells its window it lost. Call before the page opens. */
async function lostParts(page: Page): Promise<() => Promise<number>> {
  await page.addInitScript(() => {
    const seen = window as unknown as { __lostParts: number };
    seen.__lostParts = 0;
    window.addEventListener("maxoff:lazy-failed", () => seen.__lostParts++);
  });
  return () => page.evaluate(() => (window as unknown as { __lostParts: number }).__lostParts);
}

/** Keeps the window's own error events from the app, so only a loader's report reaches the notice. */
async function onlyLoadersReport(page: Page): Promise<void> {
  await page.addInitScript(() => {
    for (const type of ["error", "unhandledrejection"]) {
      window.addEventListener(type, (event) => {
        if (event.target === window) event.stopImmediatePropagation();
      });
    }
  });
}

/**
 * Fails every script chunk not named in the first document: "gone" as a deploy, or "dropped". Returns what brings
 * the connection back: a switch in the route, never `unroute`. A request leaving in the moment a route is taken away
 * is neither answered nor refused, and what waits for it waits for ever (run 51900730346, 26 Dec 2026).
 */
async function loseLazyChunks(page: Page, how: "gone" | "dropped"): Promise<() => void> {
  const shipped = new Set<string>();
  let lost = true;
  await page.route("**/*", async (route) => {
    if (!lost) return route.fallback();
    const request = route.request();
    if (request.resourceType() === "document") {
      const response = await route.fetch();
      const html = await response.text();
      for (const match of html.matchAll(/\/_next\/static\/chunks\/[^"'\s?]+\.js/g)) {
        shipped.add(match[0]);
      }
      return route.fulfill({ response, body: html });
    }
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/_next/static/chunks/") && path.endsWith(".js") && !shipped.has(path)) {
      if (how === "dropped") return route.abort("connectionreset");
      return route.fulfill({ status: 404, contentType: "text/plain", body: "Not found" });
    }
    return route.fallback();
  });
  return () => (lost = false);
}

/** After a deploy: the server runs another build than the one this tab was opened with. */
async function deployed(page: Page): Promise<void> {
  await page.route("**/api/deployment", (route) =>
    route.fulfill({ json: { id: "a-newer-build" } }),
  );
}

/** /today with everything it loads by itself in: only the sidebar's first hover asks for more. */
async function openToday(page: Page): Promise<void> {
  await page.goto("/today");
  await hydrated(page);
  await page.waitForLoadState("networkidle");
  await expect(notice(page)).toHaveCount(0);
}

test.describe("a lazy part's chunk from an older deploy: the notice, never a silent gap", () => {
  test("every part that loads by itself fails: the page stays, the notice shows, nothing reloads", async ({
    page,
  }) => {
    const lost = await lostParts(page);
    await onlyLoadersReport(page);
    await loseLazyChunks(page, "gone");
    await deployed(page);
    let documents = 0;
    page.on("request", (request) => {
      if (request.resourceType() === "document") documents++;
    });

    await page.goto("/today");
    await expect(notice(page)).toContainText("MaxOff was updated");
    await expect.poll(lost, "every part was lost").toBeGreaterThanOrEqual(LOST_ON_TODAY);
    await animationsSettled(page);
    await pageStays(page);
    expect(documents, "it never reloads by itself").toBe(1);
  });

  test("the sidebar's tooltips chunk fails on first hover: the notice shows", async ({
    page,
    isMobile,
  }) => {
    test.skip(Boolean(isMobile), "the sidebar is the laptop's");
    await openToday(page);
    await deployed(page);
    await page.route("**/_next/static/chunks/**", (route) =>
      route.fulfill({ status: 404, contentType: "text/plain", body: "Not found" }),
    );
    await page.locator("#app-sidebar").hover();
    await expect(notice(page)).toBeVisible();
  });

  test("lost offline, a deploy meanwhile: the notice comes with the connection, not before", async ({
    page,
    context,
    isMobile,
  }) => {
    test.skip(Boolean(isMobile), "the sidebar's tooltips are the laptop's");
    const lost = await lostParts(page);
    await openToday(page);
    await context.setOffline(true);
    await page.locator("#app-sidebar").hover();
    await expect.poll(lost, "the tooltips were lost").toBe(1);
    await animationsSettled(page);
    await expect(page.locator('[data-slot="offline-banner"]')).toBeVisible();
    await expect(notice(page)).toHaveCount(0);

    await deployed(page);
    await context.setOffline(false);
    await expect(notice(page)).toBeVisible();
  });
});

test.describe("every part that loads by itself lost to the connection, with no deploy", () => {
  for (const server of ["answers with this page's build", "does not answer"] as const) {
    test(`the page stays and never says MaxOff was updated: the server ${server}`, async ({
      page,
    }) => {
      const lost = await lostParts(page);
      let asked = 0;
      await page.route("**/api/deployment", (route) => {
        asked++;
        return server === "does not answer" ? route.fulfill({ status: 503 }) : route.fallback();
      });
      await loseLazyChunks(page, "dropped");
      await page.goto("/today");
      await hydrated(page);

      await expect.poll(lost, "every part was lost").toBeGreaterThanOrEqual(LOST_ON_TODAY);
      await expect.poll(() => asked, "the server was asked").toBeGreaterThan(0);
      await animationsSettled(page);
      await pageStays(page);
      await expect(notice(page)).toHaveCount(0);
      // One question for all of them (and at most the return check's own).
      expect(asked, "never one for each part").toBeLessThanOrEqual(2);
    });
  }
});

test("the push band's own file is lost: no band, the page stays, and only a new version is announced", async ({
  page,
}) => {
  // No working device, so the band is theirs to see, whatever another spec left behind.
  await serviceDelete(`push_subscriptions?member_id=eq.${await memberIdOf(USERS.admin.email)}`);
  const band = page.locator('[data-slot="push-banner"]');
  const scripts: Response[] = [];
  page.on("response", (response) => {
    if (response.url().includes("/_next/static/chunks/")) scripts.push(response);
  });
  await page.goto("/today");
  await hydrated(page);
  await expect(band).toBeVisible();

  // The band's own file is the one that names its slot. The page's HTML preloads it, so the tests
  // above count it as shipped and leave it alone.
  let own = "";
  const find = async () => {
    for (const script of scripts.splice(0)) {
      if ((await script.text()).includes("push-banner")) own = new URL(script.url()).pathname;
    }
    return own;
  };
  await expect.poll(find, "the band's own file").not.toBe("");
  await page.route(`**${own}*`, (route) => route.abort("connectionreset"));
  const lost = await lostParts(page);

  await page.goto("/today");
  await expect.poll(lost, "the band was lost").toBe(1);
  await expect(band).toHaveCount(0);
  await animationsSettled(page);
  await pageStays(page);
  await expect(notice(page)).toHaveCount(0);

  await deployed(page);
  await page.goto("/today");
  await expect(notice(page)).toBeVisible();
  await pageStays(page);
});

/**
 * Beside the work on a laptop (the final task page, 22 Dec 2026) the box to write in loads by itself
 * with every task opened, so losing it must not take the task with it.
 */
test("a task's message box is lost to the connection: the task stays, and the box comes by itself", async ({
  page,
}) => {
  const title = `Lost box ${test.info().project.name}`;
  await removeTasksTitled(title);
  const taskId = await rpcAs<string>(USERS.admin.email, USERS.admin.password, "task_create", {
    title,
    description: "The reel for the shop window.",
    task_type_id: await taskTypeId("Normal"),
    client_id: null,
    priority: "medium",
    due_at: istInstant(addISTDays(todayIST(), 40), "18:00"),
    assignee_ids: [await memberIdOf(USERS.staff.email)],
    primary_owner_id: await memberIdOf(USERS.staff.email),
    approving_admin_id: null,
  });
  const lost = await lostParts(page);
  const connectionBack = await loseLazyChunks(page, "dropped");
  await page.goto(`/tasks/${taskId}`);
  await hydrated(page);
  await expect.poll(lost, "the task's late parts were lost").toBeGreaterThan(0);
  await animationsSettled(page);
  await expect(page.locator('[data-slot="error-state"]')).toHaveCount(0);
  await expect(page.locator('[data-slot="task-brief"]')).toContainText("shop window");
  const field = page.getByRole("textbox", { name: "Message" });
  await expect(field).toHaveCount(0);
  await expect(notice(page)).toHaveCount(0);

  connectionBack();
  // A phone's box is in its chat, a tap away.
  const chat = page.locator('[data-slot="task-tab"][data-view-tab="chat"]:visible');
  if ((await chat.count()) > 0) await chat.click();
  // It is asked for again after 4 seconds, then after 15.
  await expect(field.filter({ visible: true })).toBeVisible({ timeout: 20_000 });
});
