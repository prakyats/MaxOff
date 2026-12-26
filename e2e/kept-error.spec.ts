import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";

import {
  expectSettled,
  holdReads,
  hydrated,
  ownSession,
  storageStateFor,
  USERS,
  withoutLiveUpdates,
} from "./helpers";

/**
 * A page that ended in an error isn't what the menu or Back brings again (26 Dec 2026, from the Owner's walk of
 * v4.32.0). The router keeps such a page like any other, for 30 s and behind Back for good, so after a short
 * outage "This page couldn't load" came back although MaxOff was fine again (`(app)/error.tsx`).
 *
 * The outage is one read of the Owner's Today refused, in a session of the test's own (`session-expiry.spec`).
 */
test.use({ storageState: storageStateFor("owner") });

const READ = "/rest/v1/rpc/deliverables_behind";
const error = (page: Page) => page.locator('#main [data-slot="error-state"]');
const today = (page: Page) => page.locator('[data-slot="owner-today"]');
const tab = (page: Page, path: string) => page.locator(`a[href="${path}"]:visible`).first();

/** Notes whether the error is ever painted from here on. */
const watchError = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { errorSeen: boolean };
    w.errorSeen = false;
    const look = () => {
      w.errorSeen ||= document.querySelector('#main [data-slot="error-state"]') !== null;
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
const errorSeen = (page: Page) =>
  page.evaluate(() => (window as unknown as { errorSeen: boolean }).errorSeen);

/** Tasks, then Today while its read is refused: the error stands. Returns what ends the outage. */
async function outage(page: Page, opened: "by a tap" | "by its address", at = "/today") {
  // What others do beside this test would read the page again by itself.
  await withoutLiveUpdates(page);
  const session = await ownSession(page, USERS.owner.email, USERS.owner.password);
  await page.goto("/tasks");
  await hydrated(page);
  const refused = await holdReads(READ, session, "jwt-expired");
  if (opened === "by a tap") await tab(page, "/today").click();
  else await page.goto(at);
  await expect(error(page)).toBeVisible();
  await expect(page).toHaveURL((url) => url.pathname + url.search === at);
  await hydrated(page);
  return async () => {
    refused.release();
    await expect.poll(() => refused.active(), { message: "the read is answered again" }).toBe(0);
  };
}

/** Counts the router's own requests for a page from here on (no prefetch). */
function countReads(page: Page, path: string): () => number {
  let reads = 0;
  page.on("request", (request) => {
    const headers = request.headers();
    if (
      new URL(request.url()).pathname === path &&
      headers["rsc"] === "1" &&
      !headers["next-router-prefetch"]
    ) {
      reads += 1;
    }
  });
  return () => reads;
}

/** To Tasks by the menu, and until it stands. */
async function toTasks(page: Page) {
  await tab(page, "/tasks").click();
  await expect(page).toHaveURL(/\/tasks$/);
  await expectSettled(page);
  await expect(error(page)).toHaveCount(0);
}

for (const opened of ["by a tap", "by its address"] as const) {
  test(`Today opened ${opened} in an outage: the menu brings the page once MaxOff answers`, async ({
    page,
  }) => {
    const over = await outage(page, opened);
    try {
      await toTasks(page);
    } finally {
      await over();
    }
    await watchError(page);
    await tab(page, "/today").click();
    await expect(today(page)).toBeVisible();
    await expectSettled(page);
    expect(await errorSeen(page), "the old error is never shown").toBe(false);
    await expect(page).toHaveURL(/\/today$/);
  });
}

test("Back to a page that ended in an error brings the page, in one step", async ({ page }) => {
  const over = await outage(page, "by its address");
  try {
    await toTasks(page);
  } finally {
    await over();
  }
  const entries = await page.evaluate(() => history.length);
  await watchError(page);
  await page.goBack();
  await expect(today(page)).toBeVisible();
  await expectSettled(page);
  expect(await errorSeen(page), "the old error is never shown").toBe(false);
  await expect(page).toHaveURL(/\/today$/);
  expect(await page.evaluate(() => history.length)).toBe(entries);
});

test("still an outage: it is asked for once, then the error stands with Try again", async ({
  page,
}) => {
  const over = await outage(page, "by a tap");
  try {
    await toTasks(page);
    const asked = countReads(page, "/today");
    await tab(page, "/today").click();
    await expect.poll(asked).toBe(1);
    await expect(error(page)).toBeVisible();
    await expect(page.locator("html")).not.toHaveAttribute("data-nav-pending", /./);
    await page.waitForLoadState("networkidle");
    expect(asked(), "never again by itself").toBe(1);
  } finally {
    await over();
  }
  await error(page).getByRole("button", { name: "Try again" }).click();
  await expect(today(page)).toBeVisible();
  await expect(error(page)).toHaveCount(0);
});

test("no signal: the error stands, and the app isn't replaced", async ({ page, context }) => {
  const over = await outage(page, "by a tap");
  await over();
  await toTasks(page);
  await context.setOffline(true);
  await tab(page, "/today").click();
  await expect(error(page)).toBeVisible();
  await expect(tab(page, "/tasks")).toBeVisible();
  await context.setOffline(false);
  await error(page).getByRole("button", { name: "Try again" }).click();
  await expect(today(page)).toBeVisible();
});

/** The person's own row can't be read either, so neither can the frame around the pages. */
test("the whole database is down: the menu and the pages already seen stay", async ({ page }) => {
  await withoutLiveUpdates(page);
  const session = await ownSession(page, USERS.owner.email, USERS.owner.password);
  await page.goto("/tasks");
  await hydrated(page);
  await expectSettled(page);
  const refused = await Promise.all(
    [READ, "/rest/v1/rpc/session_early", "/rest/v1/members"].map((read) =>
      holdReads(read, session, "jwt-expired"),
    ),
  );
  try {
    await tab(page, "/today").click();
    await expect(error(page)).toBeVisible();
    await toTasks(page);
    const read = countReads(page, "/today");
    const answered = page.waitForResponse("**/api/notifications/unread");
    await tab(page, "/today").click();
    expect((await answered).ok()).toBe(false);
    await expect(error(page)).toBeVisible();
    await expect(tab(page, "/tasks")).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(read(), "nothing is read again").toBe(0);
    await toTasks(page);
  } finally {
    for (const each of refused) each.release();
  }
});

// The router's requests spell a query in their own way ("1%2C2"), the address bar as it was written.
test("an address spelled another way than the router's: asked for once as well", async ({
  page,
}) => {
  const over = await outage(page, "by its address", "/today?a=1,2");
  try {
    await toTasks(page);
    const asked = countReads(page, "/today");
    await page.goBack();
    await expect.poll(asked).toBe(1);
    await expect(error(page)).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(asked(), "never again by itself").toBe(1);
  } finally {
    await over();
  }
});

test("the page takes too long: the error with Try again is back, and the page still comes", async ({
  page,
}) => {
  const session = await ownSession(page, USERS.owner.email, USERS.owner.password);
  await withoutLiveUpdates(page);
  await page.goto("/tasks");
  await hydrated(page);
  const refused = await holdReads(READ, session, "jwt-expired");
  await tab(page, "/today").click();
  await expect(error(page)).toBeVisible();
  await toTasks(page);
  refused.release();
  await expect.poll(() => refused.active()).toBe(0);
  // The router's request itself hangs: the database's own limit doesn't end it.
  let letGo = () => {};
  const held = new Promise<void>((resolve) => (letGo = resolve));
  await page.route(
    (url) => url.pathname === "/today" && url.searchParams.has("_rsc"),
    async (route) => {
      if (!route.request().headers()["next-router-prefetch"]) await held;
      await route.fallback();
    },
  );
  await tab(page, "/today").click();
  await expect(error(page)).toHaveCount(0);
  await expect(error(page).getByRole("button", { name: "Try again" })).toBeVisible({
    timeout: 15_000,
  });
  letGo();
  await expect(today(page)).toBeVisible();
  await expect(error(page)).toHaveCount(0);
});

test("the same page under another query: its own answer is shown, not the old error", async ({
  page,
}) => {
  const over = await outage(page, "by its address", "/today?a=1");
  await over();
  await tab(page, "/today").click();
  await expect(page).toHaveURL(/\/today$/);
  await expect(today(page)).toBeVisible();
  await expect(error(page)).toHaveCount(0);
});

test("Back to an old error, more than 30 s on: the page is read once", async ({ page }) => {
  await page.clock.install();
  const over = await outage(page, "by a tap");
  await toTasks(page);
  await over();
  await page.clock.fastForward(40_000);
  await page.waitForLoadState("networkidle");
  const read = countReads(page, "/today");
  await page.goBack();
  await expect(today(page)).toBeVisible();
  await expectSettled(page);
  await page.clock.runFor(5_000);
  await page.waitForLoadState("networkidle");
  expect(read()).toBe(1);
});
